// Local harness. Runs the real engine — the same modules the Forge functions import — over
// a captured Bitbucket payload, so the output can be inspected without deploying.
//
//   node codegeist/harness/run.mjs
//   node codegeist/harness/run.mjs --pr 5810
//
// This doubles as the test suite: the assertions at the bottom fail the process if the
// classifier or the clustering regress.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { normalizePr, normalizeComment } from '../precedent/src/lib/normalize.js';
import { buildPrecedent, mineIntentFromHistory } from '../precedent/src/lib/precedent.js';
import { composeBrief, scoreCoverage } from '../precedent/src/lib/brief.js';
import { extractIntent, categoryHistogram, classifyComment } from '../precedent/src/lib/classify.js';

const here = dirname(fileURLToPath(import.meta.url));
const fixturePath = join(here, 'fixtures', 'payments-service.json');
const fixture = JSON.parse(readFileSync(fixturePath, 'utf8'));

const args = process.argv.slice(2);
const prArgIndex = args.indexOf('--pr');
const targetPrId = prArgIndex >= 0 ? String(args[prArgIndex + 1]) : '5810';

const prs = fixture.pullrequests.map(normalizePr);
const comments = fixture.comments.map((c) => normalizeComment(c, c.prId));

// The change under review.
const targetPr = prs.find((p) => p.id === targetPrId);
const changedPaths = targetPr ? targetPr.files : ['src/billing/charge.ts', 'src/billing/retry.ts'];

const now = Date.parse('2026-12-03T10:00:00Z');

// ---------------------------------------------------------------------------
// 1. Precedent for the paths under review
// ---------------------------------------------------------------------------
const precedent = buildPrecedent({ prs, comments, changedPaths, now, lookbackDays: 540 });

// ---------------------------------------------------------------------------
// 2. Intent trace from the pull request itself
// ---------------------------------------------------------------------------
const prComments = comments.filter((c) => c.prId === targetPrId && !c.deleted && !c.isPrecedentRecord);
const intent = {
  ...extractIntent({
    primary: targetPr?.description || '',
    thread: prComments.map((c) => ({ text: c.text, source: `#${c.prId} ${c.authorName}` })),
  }),
  subject: targetPr ? `#${targetPr.id} ${targetPr.title}` : null,
};

// If this change says nothing about why it exists, surface the last time someone did say why
// about these same files. That is the line a reviewer would otherwise wait four hours for.
intent.historical = mineIntentFromHistory({
  prs,
  comments,
  changedPaths,
  excludePrIds: [targetPrId],
  now,
});

// ---------------------------------------------------------------------------
// 3. Coverage of the description we are about to post
// ---------------------------------------------------------------------------
const coverage = scoreCoverage(targetPr?.description || '');

const summary = composeBrief({
  precedent,
  intent,
  coverage,
  subject: { repository: `${fixture.workspace}/${fixture.repository}`, changedPaths },
  usedComments: comments.filter((c) => !c.deleted && !c.isPrecedentRecord),
});

process.stdout.write(`${summary}\n`);

// ---------------------------------------------------------------------------
// Diagnostics
// ---------------------------------------------------------------------------
const h = categoryHistogram(comments.filter((c) => !c.deleted && !c.isPrecedentRecord));
process.stdout.write(`\n${'='.repeat(72)}\nDIAGNOSTICS\n${'='.repeat(72)}\n`);
process.stdout.write(
  `corpus: ${prs.length} PRs, ${comments.length} comments, ${h.total} substantive after noise filter\n`
);
process.stdout.write(`classification: ${JSON.stringify(h.counts)}\n`);
process.stdout.write(`stats: ${JSON.stringify(precedent.stats)}\n`);
process.stdout.write(`findings kept: ${precedent.findings.length}\n\n`);
for (const f of precedent.findings) {
  process.stdout.write(
    `  ${f.severity.padEnd(9)} ${String(f.prCount).padStart(2)}×  score ${String(f.score).padStart(6)}  ${f.category.padEnd(13)} ${f.objection.slice(0, 70)}\n`
  );
}

// ---------------------------------------------------------------------------
// Assertions — the engine must not silently stop working.
// ---------------------------------------------------------------------------
const failures = [];
const expect = (label, cond) => {
  if (!cond) failures.push(label);
};

const idempotency = precedent.findings.find((f) => /idempot|double/i.test(f.objection));
expect('idempotency objection is found', Boolean(idempotency));
expect('idempotency objection is blocking', idempotency?.severity === 'blocking');
expect('idempotency objection recurs across PRs', (idempotency?.prCount ?? 0) >= 3);
expect('idempotency objection cites PR ids', (idempotency?.prIds?.length ?? 0) >= 3);

const proration = precedent.findings.find((f) => /proration helper|extend the existing/i.test(f.objection));
expect('proration-reuse objection is found', Boolean(proration));
expect('proration-reuse is an alternative', proration?.category === 'alternative');

expect('noise comments are dropped', h.counts.noise === undefined);
expect('deleted comment excluded', !comments.find((c) => c.id === '90030' && !c.deleted));
expect(
  'decision record excluded from objections',
  !precedent.findings.some((f) => f.prIds.includes('4601') && /retries carry the original/i.test(f.objection))
);
expect('classifier reads blocking intent', classifyComment('this will double-charge on retry').severity !== 'nit');
expect('coverage flags missing risk', coverage.missing.includes('risk') || coverage.missing.includes('test'));

if (failures.length) {
  process.stdout.write(`\nFAILED (${failures.length})\n`);
  for (const f of failures) process.stdout.write(`  ✗ ${f}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write('\nAll assertions passed.\n');
}
