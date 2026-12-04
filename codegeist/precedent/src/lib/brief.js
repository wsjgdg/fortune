// Composition. Turns structured findings into the block a reviewer (or an agent) can act on,
// and scores a PR description against the five things reviewers ask for.

import { categoryHistogram, CATEGORY } from './classify.js';

const SEV_LABEL = { blocking: 'BLOCKING', question: 'QUESTION', nit: 'NIT' };

const COVERAGE_GROUPS = {
  why: {
    label: 'why this exists',
    pattern: /\b(so that|in order to|because|so we can|fixes|closes|resolves|PAY-\d+|[A-Z][A-Z0-9]+-\d+|the goal)\b/i,
  },
  what: { label: 'what changed', minLength: 160 },
  risk: { label: 'risk / blast radius', pattern: /\b(risk|impact|breaking|migration|rollback|backwards?[-\s]?compat|deprecat)/i },
  test: { label: 'how it was verified', pattern: /\b(test|spec|coverage|verified|manually (tested|checked)|unit|integration)/i },
  rollout: { label: 'rollout plan', pattern: /\b(flag|gradual|staged|canary|deploy|monitor|behind a)\b/i },
};

/** @returns {{covered: string[], missing: string[], line: string}} */
export function scoreCoverage(description) {
  const text = String(description || '');
  const covered = [];
  const missing = [];

  for (const [key, group] of Object.entries(COVERAGE_GROUPS)) {
    const ok = group.minLength ? text.trim().length >= group.minLength : group.pattern.test(text);
    if (ok) covered.push(key);
    else missing.push(key);
  }

  const line = Object.keys(COVERAGE_GROUPS)
    .map((k) => `${k} ${covered.includes(k) ? '✓' : '✗'}`)
    .join('  ');

  return { covered, missing, line };
}

function findingBlock(f, index) {
  const head = `[${SEV_LABEL[f.severity]} · ${f.prCount} PR${f.prCount === 1 ? '' : 's'}] ${firstLine(f.objection)}`;
  const lines = [`${index}. ${head}`];
  const volume = f.commentCount > f.prCount ? `${f.prCount} PRs, ${f.commentCount} comments` : `${f.prCount} PRs`;
  lines.push(`   Raised on ${volume} · ${f.firstSeen} → ${f.lastSeen} · ${f.prIds.map((id) => `#${id}`).join(', ')}`);
  if (f.paths.length) lines.push(`   Files: ${f.paths.slice(0, 4).join(', ')}`);
  lines.push(`   → ${f.check}`);
  return lines.join('\n');
}

function firstLine(text) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  const cut = s.length > 96 ? `${s.slice(0, 95)}…` : s;
  return cut;
}

/**
 * Intent-only rendering, for trace-change-intent. Deliberately does not include the objection
 * list: a tool that answers "why does this exist" should not bury the answer under unrelated
 * precedent.
 */
export function composeIntentTrace(intent) {
  const out = [];
  out.push(`INTENT TRACE · ${intent.subject || 'linked work item'}`);
  out.push('-'.repeat(72));

  const push = (label, items) => {
    if (!items || !items.length) return false;
    out.push(`  ${label.padEnd(10)}: ${items[0].text}`);
    items.slice(1).forEach((x) => out.push(`  ${' '.repeat(10)}  ${x.text}`));
    return true;
  };

  const hasGoal = push('Goal', intent.goal);
  push('Decided', intent.decisions);
  push('Rejected', intent.rejected);
  push('Open', intent.open);

  if (!hasGoal) {
    if (intent.historical && intent.historical.length) {
      out.push('  Goal      : not stated here. Nearest prior statement of intent for these files:');
      for (const h of intent.historical) {
        out.push(`              "${h.text}"`);
        out.push(`              — #${h.prId} ${h.title}, ${h.on}`);
      }
    } else {
      out.push('  Goal      : nothing stated, and no prior pull request states one either.');
    }
  }

  const collected = ['goal', 'decisions', 'rejected', 'open'].filter((k) => intent[k]?.length).length;
  if (collected === 0 && !intent.historical?.length) {
    out.push('  The discussion never states a goal. That is itself the finding.');
  }

  return out.join('\n');
}
/**
 * The full pre-review brief.
 *
 * @param {object} input
 * @param {object} input.precedent  output of buildPrecedent
 * @param {object} [input.intent]   output of extractIntent (+ .historical)
 * @param {object} [input.coverage] output of scoreCoverage
 * @param {object} input.subject    { repository, changedPaths }
 * @param {Array} [input.usedComments] for the taxonomy histogram
 */
export function composeBrief({ precedent, intent, coverage, subject, usedComments = [] }) {
  const out = [];
  const { findings, stats } = precedent;

  out.push(
    `PRECEDENT BRIEF · ${subject.repository} · ${subject.changedPaths.length} path(s) · ` +
      `${stats.pullRequestsWithReviewHistory ?? stats.pullRequestsMatched}/${stats.pullRequestsScanned} historical PRs carried review history`
  );
  out.push('-'.repeat(72));

  if (!findings.length) {
    out.push('No recurring objections found for these paths in the lookback window.');
    out.push('That is not the same as "nothing to check" — it can mean nobody has reviewed this area twice.');
  } else {
    out.push(`${findings.length} recurring objection(s), ranked by recurrence × recency × severity:\n`);
    findings.slice(0, 8).forEach((f, i) => out.push(findingBlock(f, i + 1)));
  }

  if (intent) {
    out.push('');
    out.push(`INTENT TRACE · ${intent.subject || 'linked work item'}`);
    const push = (label, items) => {
      if (!items || !items.length) return;
      out.push(`  ${label.padEnd(10)}: ${items[0].text}`);
      items.slice(1).forEach((x) => out.push(`  ${' '.repeat(10)}  ${x.text}`));
    };
    push('Goal', intent.goal);
    push('Decided', intent.decisions);
    push('Rejected', intent.rejected);
    push('Open', intent.open);

    if (!intent.goal.length) {
      if (intent.historical && intent.historical.length) {
        out.push('  Goal      : not stated in this change. Nearest prior statement of intent for these files:');
        for (const h of intent.historical) {
          out.push(`              "${h.text}"`);
          out.push(`              — #${h.prId} ${h.title}, ${h.on}`);
        }
      } else {
        out.push('  Goal      : nothing extractable, and no prior pull request states one either.');
      }
    }
    if (!intent.goal.length && !intent.decisions.length && !intent.historical?.length) {
      out.push('  The thread never states a goal. That is itself the finding.');
    }
  }

  if (coverage) {
    out.push('');
    out.push(`COVERAGE  ${coverage.line}`);
    if (coverage.missing.length) {
      out.push(`  Gaps before you ask for review: ${coverage.missing.join(', ')}`);
    }
  }

  if (usedComments.length) {
    const h = categoryHistogram(usedComments);
    if (h.total >= 10) {
      out.push('');
      out.push(
        `YOUR TEAM'S REVIEW SHAPE (${h.total} comments)  ` +
          Object.entries(h.pct)
            .sort((a, b) => b[1] - a[1])
            .map(([k, v]) => `${k} ${v}%`)
            .join(' · ')
      );
      const intentShare = (h.pct[CATEGORY.clarification] || 0) + (h.pct[CATEGORY.alternative] || 0);
      if (intentShare >= 25) {
        out.push(
          `  ${intentShare}% of review effort here goes to reconstructing context, not to ` +
            `inspecting the diff. Bacchelli & Bird measured 33% across four Microsoft projects.`
        );
      }
    }
  }

  return out.join('\n');
}
