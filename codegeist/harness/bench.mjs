// Benchmarks the engine against corpora far larger than the fixture.
//
//   node --expose-gc --import ./harness/register.mjs harness/bench.mjs
//
// Two questions, because they fail differently:
//
//   1. Does the engine stay inside a function's budget as the repository grows? The engine is
//      pure, so this is measurable without a network — synthetic corpora at 200..2000 merged
//      pull requests, each with real objection text, so clustering does real work.
//
//   2. How many Bitbucket requests does a panel render actually cost, cold and warm? The path
//      index is the expensive half (one diffstat per pull request); the warm number is what a
//      reviewer sees on the second open, which is the common case.
//
// Numbers are printed, not asserted — a threshold in a benchmark turns into a test that fails
// on a slow machine and teaches nothing.

import { buildPrecedent } from '../precedent/src/lib/precedent.js';
import { prPanel } from '../precedent/src/index.js';
import { calls } from './forge-stub.mjs';

// ---------------------------------------------------------------------------
// A corpus generator, deterministic so two runs are comparable.

function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PATHS = [
  'src/billing/charge.ts',
  'src/billing/retry.ts',
  'src/billing/proration.ts',
  'src/billing/currency.ts',
  'src/billing/invoice.ts',
  'src/api/routes/charges.ts',
  'src/api/routes/refunds.ts',
  'src/api/middleware/auth.ts',
  'src/api/middleware/ratelimit.ts',
  'src/db/migrations/0042_ledger.sql',
  'src/db/repositories/ledger.ts',
  'src/workers/retry-worker.ts',
  'src/workers/webhook-worker.ts',
  'src/lib/idempotency.ts',
  'src/lib/money.ts',
  'web/src/checkout/PaymentForm.tsx',
  'web/src/checkout/Summary.tsx',
  'web/src/hooks/useCharge.ts',
];

// Objection families. Each family has paraphrases, so the clusterer has to match comments that
// say the same thing differently — the only case that matters.
const FAMILIES = [
  [
    'this needs to be idempotent — without an idempotency key a retry will double-charge',
    'no idempotency key on this path either, a retry double charges exactly like last time',
    'where is the idempotency key? a client retry here creates a second charge',
    'missing idempotency key means the retry worker double charges on timeout',
  ],
  [
    'why not extend the existing proration helper rather than a third implementation? they now disagree on rounding',
    'third proration implementation — the other two round differently, please extend the helper',
    'this re-implements proration instead of extending the helper, and the rounding differs',
  ],
  [
    'this fails when the amount is zero — the conversion divides by the rate without a guard',
    'zero amount divides by the rate and throws, needs a guard',
    'division by rate without a zero guard — this throws on a zero amount',
  ],
  [
    'nit: the money math has no rounding at the boundary, please round at the boundary before storing',
    'rounding happens after storage here, move it before the write',
    'no rounding at the boundary in the money math, this stores fractional cents',
  ],
  [
    'can you add a test for the timeout path? nothing covers what happens when the call hangs',
    'no test covers the timeout path, that is the one that broke last time',
    'please cover the hang/timeout branch with a test',
  ],
  [
    'this changes the public error contract — clients switch on `code`, not on the message',
    'error contract change: clients branch on code, so this message change is safe but the code change is not',
    'the error code is part of the contract, changing it breaks clients that switch on it',
  ],
  [
    'we already have a helper for this in src/lib, please use it instead of inlining the logic',
    'duplicated logic — the helper in src/lib does exactly this',
  ],
  [
    'this query is not indexed, it will table scan once the ledger grows',
    'no index on this column, the ledger scan will get slower every month',
  ],
];

const NOISE = [
  'thanks, updated',
  '+1',
  'done',
  'lgtm',
  'good catch',
  'fixed in the latest push',
  'agreed, will change',
];

const SEVERITY_TWEAKS = [
  (s) => s,
  (s) => s,
  (s) => s,
  (s) => `nit: ${s}`,
  (s) => `**blocking** ${s}`,
];

function makeCorpus({ prs: prCount, commentsPerPr, seed = 42 }) {
  const rnd = mulberry32(seed);
  const now = Date.parse('2026-12-01T00:00:00Z');
  const DAY = 86400000;
  const prs = [];
  const comments = [];
  let commentId = 1;

  for (let i = 0; i < prCount; i++) {
    const id = 4000 + i;
    const age = Math.floor(rnd() * 540);
    const updatedOn = new Date(now - age * DAY).toISOString();
    const files = [];
    const fileCount = 1 + Math.floor(rnd() * 3);
    for (let f = 0; f < fileCount; f++) {
      files.push(PATHS[Math.floor(rnd() * PATHS.length)]);
    }

    prs.push({
      id,
      title: `Change ${id}`,
      description: rnd() > 0.5 ? 'Refactor of the billing path.' : '',
      state: 'MERGED',
      files: [...new Set(files)],
      updatedOn,
      createdOn: updatedOn,
      authorName: 'dev',
      issueKeys: [],
      url: `https://bitbucket.org/acme/payments-service/pull-requests/${id}`,
    });

    for (let c = 0; c < commentsPerPr; c++) {
      const isNoise = rnd() < 0.35;
      let text;
      if (isNoise) {
        text = NOISE[Math.floor(rnd() * NOISE.length)];
      } else {
        const family = FAMILIES[Math.floor(rnd() * FAMILIES.length)];
        const line = family[Math.floor(rnd() * family.length)];
        text = SEVERITY_TWEAKS[Math.floor(rnd() * SEVERITY_TWEAKS.length)](line);
      }
      const inline = rnd() > 0.3;
      comments.push({
        id: commentId++,
        prId: id,
        text,
        path: inline ? prs[i].files[Math.floor(rnd() * prs[i].files.length)] : null,
        createdOn: updatedOn,
        authorName: 'reviewer',
        deleted: false,
        isPrecedentRecord: false,
      });
    }
  }

  return { prs, comments };
}

const changedPaths = ['src/billing/charge.ts', 'src/billing/retry.ts', 'src/lib/idempotency.ts'];

function heapMB() {
  if (global.gc) global.gc();
  return process.memoryUsage().heapUsed / 1048576;
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

// ---------------------------------------------------------------------------
process.stdout.write('\nENGINE · buildPrecedent over a synthetic corpus\n');
process.stdout.write(
  'prs'.padStart(6) +
    'comments'.padStart(10) +
    'median ms'.padStart(11) +
    'findings'.padStart(10) +
    'used'.padStart(7) +
    'heap Δ MB'.padStart(11) +
    '\n',
);

const SIZES = [
  { prs: 30, commentsPerPr: 10, note: 'what the panel asks for' },
  { prs: 60, commentsPerPr: 10, note: 'what the MCP tool asks for' },
  { prs: 150, commentsPerPr: 10, note: 'scanLimit cap — the ceiling' },
  { prs: 500, commentsPerPr: 10, note: 'beyond anything the app requests' },
  { prs: 2000, commentsPerPr: 10, note: 'beyond anything the app requests' },
];

for (const size of SIZES) {
  const corpus = makeCorpus(size);
  const before = heapMB();
  const times = [];
  let last = null;

  for (let run = 0; run < 3; run++) {
    const t0 = performance.now();
    last = buildPrecedent({
      prs: corpus.prs,
      comments: corpus.comments,
      changedPaths,
      now: Date.parse('2026-12-01T00:00:00Z'),
      lookbackDays: 540,
    });
    times.push(performance.now() - t0);
  }

  const after = heapMB();
  process.stdout.write(
    String(size.prs).padStart(6) +
      String(corpus.comments.length).padStart(10) +
      median(times).toFixed(1).padStart(11) +
      String(last.findings.length).padStart(10) +
      String(last.stats.commentsUsed).padStart(7) +
      (after - before).toFixed(1).padStart(11) +
      `   ${size.note}\n`,
  );
}

// ---------------------------------------------------------------------------
process.stdout.write('\nPANEL · prPanel end to end through the stub, cold then warm\n');

async function panelRun(label) {
  const startIndex = calls.length;
  const t0 = performance.now();
  const data = await prPanel({
    call: { payload: { repositoryUuid: 'repo-uuid', pullRequestId: 5810, scanLimit: 30 } },
    context: { workspaceId: 'ws-uuid', extension: {} },
  });
  const ms = performance.now() - t0;
  const used = calls.length - startIndex;
  if (!data.ok) throw new Error(data.error);
  process.stdout.write(
    `${label.padEnd(6)} ${ms.toFixed(0).padStart(6)} ms   ${String(used).padStart(3)} requests   ` +
      `${data.stats.pullRequestsScanned} PRs · ${data.stats.commentsUsed} comments used · ` +
      `${data.findings.length} findings\n`,
  );
  return used;
}

const cold = await panelRun('cold');
const warm = await panelRun('warm');
process.stdout.write(
  `\nthe path index saves ${cold - warm} diffstat requests on the second open ` +
    `(${Math.round((1 - warm / cold) * 100)}% fewer)\n`,
);
