// Runs the real scoring pipeline against the captured demo corpus, so the classifier and
// cluster thresholds can be tuned without a deploy. Refresh the corpus with
// `.browser/dump.mjs` after re-seeding.
import { readFile } from 'node:fs/promises';
import { buildPrecedent } from '../src/lib/precedent.js';
import { classifyComment } from '../src/lib/classify.js';

const corpus = JSON.parse(await readFile(new URL('./demo-corpus.json', import.meta.url), 'utf8'));

const verbose = process.argv.includes('--comments');

if (verbose) {
  for (const c of corpus.comments) {
    const k = classifyComment(c.text);
    console.log(
      `#${c.prId} ${c.path || '(thread)'} → ${k.category}/${k.severity} [${k.matched || '-'}]\n   ${c.text}\n`
    );
  }
}

const result = buildPrecedent({
  prs: corpus.prs,
  comments: corpus.comments.map((c) => ({ ...c, prId: Number(c.prId) })),
  changedPaths: corpus.changedPaths,
  now: Date.now(),
  lookbackDays: 540,
});

console.log('paths under review:', corpus.changedPaths.join(', '));
console.log('stats:', JSON.stringify(result.stats));
console.log(`findings: ${result.findings.length}`);
for (const f of result.findings) {
  console.log(
    `  [${f.category}/${f.severity}] prs=${f.prIds.join(',')} paths=${f.paths.join(',')} score=${f.score}\n    ${f.objection}`
  );
}
