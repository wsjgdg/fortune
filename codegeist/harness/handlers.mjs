// End-to-end handler test. Runs the four real handler exports through the @forge/api stand-in,
// so what is verified here is the same code path a deployed app runs.
//
//   node --import ./harness/register.mjs harness/handlers.mjs

import { findChangePrecedent, traceChangeIntent, briefAReview, recordDecision } from '../precedent/src/index.js';
import { calls } from './forge-stub.mjs';

const target = { workspace: 'acme', repository: 'payments-service' };
const changedPaths = 'src/billing/charge.ts, src/billing/retry.ts';

const failures = [];
const check = (label, cond, detail = '') => {
  if (!cond) failures.push(`${label}${detail ? ` — ${detail}` : ''}`);
};

function section(title) {
  process.stdout.write(`\n${'='.repeat(72)}\n${title}\n${'='.repeat(72)}\n`);
}

// ---------------------------------------------------------------------------
section('1. brief-a-review');
const brief = await briefAReview({ ...target, changedPaths, pullRequestId: '5810' });
check('brief returns ok', brief.ok === true, brief.error);
check('brief finds precedent', (brief.findings?.length ?? 0) >= 2);
check('brief cites PR ids', (brief.findings?.[0]?.prIds?.length ?? 0) >= 3);
check('brief includes coverage', Boolean(brief.coverage?.line));
check('brief includes intent', Boolean(brief.intent));
check('brief reports stats', typeof brief.stats?.commentsUsed === 'number');
process.stdout.write(`${brief.summary}\n`);
process.stdout.write(`\nfindings[0] keys: ${Object.keys(brief.findings?.[0] || {}).join(', ')}\n`);

// ---------------------------------------------------------------------------
section('2. find-change-precedent');
const found = await findChangePrecedent({ ...target, changedPaths });
check('precedent returns ok', found.ok === true, found.error);
check('precedent matches brief', found.findings?.length === brief.findings?.length);
process.stdout.write(`findings: ${found.findings?.length}\n`);
process.stdout.write(`top: [${found.findings?.[0]?.severity}] ${found.findings?.[0]?.objection?.slice(0, 80)}\n`);

// ---------------------------------------------------------------------------
section('3. trace-change-intent');
const traced = await traceChangeIntent({ ...target, pullRequestId: '5170' });
check('trace returns ok', traced.ok === true, traced.error);
check('trace states a goal', (traced.intent?.goal?.length ?? 0) >= 1);
check('trace extracts the issue key', traced.pullRequest?.issueKeys?.includes('PAY-1500'));
process.stdout.write(`${traced.summary}\n`);

// ---------------------------------------------------------------------------
section('4. record-decision');
const recorded = await recordDecision({
  ...target,
  pullRequestId: '5810',
  title: 'Retries reuse the original idempotency key',
  decision: 'The key is generated once at request entry and reused across retries, so a retried charge is the same charge.',
  issueKey: 'PAY-1920',
});
check('decision records ok', recorded.ok === true, recorded.error);
check('decision returns a comment id', Boolean(recorded.commentId));
process.stdout.write(`${recorded.summary}\n`);

// The write-back must now be excluded from objection mining.
const afterWrite = await findChangePrecedent({ ...target, changedPaths });
check(
  'decision record does not become an objection',
  !afterWrite.findings?.some((f) => /retries reuse the original/i.test(f.objection))
);

// ---------------------------------------------------------------------------
section('5. failure paths');
const noPaths = await findChangePrecedent({ ...target });
check('missing paths is rejected', noPaths.ok === false && /changedPaths is required/.test(noPaths.error));

const noWorkspace = await findChangePrecedent({ changedPaths });
check('missing workspace is rejected', noWorkspace.ok === false && /workspace/.test(noWorkspace.error));

const noInputs = await traceChangeIntent({ ...target });
check('trace without identifiers is rejected', noInputs.ok === false);

// ---------------------------------------------------------------------------
section('request log');
process.stdout.write(`${calls.length} Bitbucket calls\n`);
const unique = [...new Set(calls.map((c) => c.url.split('?')[0].replace(/\d+/g, ':id')))];
for (const u of unique) process.stdout.write(`  ${u}\n`);

// ---------------------------------------------------------------------------
if (failures.length) {
  process.stdout.write(`\nFAILED (${failures.length})\n`);
  for (const f of failures) process.stdout.write(`  ✗ ${f}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write('\nAll handler checks passed.\n');
}
