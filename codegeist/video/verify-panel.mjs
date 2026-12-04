// End-to-end check of the deployed panel, against the real Bitbucket UI.
//
//   node video/verify-panel.mjs
//
// Answers four questions with the running app rather than with the source:
//   1. does the panel render at all, and does it show the skeleton first?
//   2. are the cited pull request numbers real links to the right place?
//   3. does a finding expand into its source comments?
//   4. does "Not applicable here" survive a reload, and does undo put it back?
//
// Writes screenshots to video/check/ so the answer is visible, not just asserted.

import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';

const OUT = 'C:/Users/sibop/Desktop/self-earn-test/codegeist/video/check';
mkdirSync(OUT, { recursive: true });

// The asset name the repository says should be live. Hashed by build.mjs, so a mismatch means
// the page is running a different build than the source.
const BUNDLE = readFileSync(
  'C:/Users/sibop/Desktop/self-earn-test/codegeist/precedent/src/static/index.html',
  'utf8',
).match(/src="(app\.[^"]+\.js)"/)[1];

const URL = 'https://bitbucket.org/precedent-demo/payments-service/pull-requests/5/overview';
const results = [];
const check = (label, ok, detail = '') => {
  results.push({ label, ok, detail });
  process.stdout.write(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}\n`);
};

const browser = await chromium.connectOverCDP('http://127.0.0.1:9222', { timeout: 120000 });
const ctx = browser.contexts()[0];
const page = ctx.pages()[0];
const cdp = await ctx.newCDPSession(page);

// Forge serves UI assets with `cache-control: immutable, max-age=20d`. Without this the browser
// keeps the bundle it first saw, and a deployed fix is indistinguishable from a broken one —
// which is exactly the failure this check exists to catch, so it must not be able to cause it.
await cdp.send('Network.enable');
await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });

async function shot(name) {
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(data, 'base64'));
}

const withTimeout = (promise, ms, fallback) =>
  Promise.race([
    promise.catch(() => fallback),
    new Promise((r) => setTimeout(() => r(fallback), ms)),
  ]);

/** The Custom UI iframe. Found by content, not by URL: the module URL carries a cache hash. */
async function appFrame(timeoutMs = 120000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    for (const frame of page.frames()) {
      const text = await withTimeout(
        frame.evaluate(() => document.getElementById('root')?.innerText || ''),
        2000,
        '',
      );
      if (/Already raised here|Scanning up to|Nobody has raised/.test(text)) return frame;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return null;
}

async function open(url) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
  return appFrame();
}

/**
 * Waits for the resolver to finish, not for a fixed delay. The skeleton renders `.item` divs
 * too, so "how many findings" is only meaningful once `.ghost` is gone and the count has held
 * still — reading it early is how a passing build looks broken.
 */
async function settled(frame, timeoutMs = 90000) {
  const deadline = Date.now() + timeoutMs;
  let last = -1;
  let stable = 0;
  while (Date.now() < deadline) {
    const state = await withTimeout(
      frame.evaluate(() => ({
        ghosts: document.querySelectorAll('.ghost').length,
        items: document.querySelectorAll('.item').length,
      })),
      2000,
      null,
    );
    if (state && state.ghosts === 0) {
      if (state.items === last) stable += 1;
      else {
        stable = 0;
        last = state.items;
      }
      if (stable >= 2) return state.items;
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  return null;
}

// ---------------------------------------------------------------------------
process.stdout.write(`\n1. render\n`);
let frame = await open(URL);
check('panel mounts on the pull request overview', Boolean(frame));
if (!frame) {
  await shot('panel-missing');
  process.exit(1);
}

// Start from a clean state: a previous run may have left a dismissal behind, and the counts
// below are only meaningful against the undismissed panel.
await settled(frame);
if (await frame.locator('details.hidden').count()) {
  await frame.evaluate(() => document.querySelector('details.hidden > summary')?.click());
  await page.waitForTimeout(400);
  for (let i = 0; i < 5; i++) {
    const clicked = await frame.evaluate(() => {
      const btn = [...document.querySelectorAll('button.act')].find((b) =>
        b.textContent.includes('Bring it back'),
      );
      btn?.click();
      return Boolean(btn);
    });
    if (!clicked) break;
    await page.waitForTimeout(1200);
  }
  frame = await open(URL);
  check('started from a clean state', Boolean(frame));
}

// The skeleton is only on screen while the resolver runs, so this is a race: on a warm cache
// the answer arrives before the first poll. Reported as information rather than a check —
// the deterministic proof of the skeleton is the local preview (`?state=skeleton`), and a
// check that fails when the app is fast is a check that will be deleted, not fixed.
const sawSkeleton = /Scanning up to \d+ merged pull requests/.test(
  await frame.evaluate(() => document.getElementById('root').innerText),
);
process.stdout.write(
  sawSkeleton
    ? '     skeleton was on screen while the resolver ran\n'
    : '     resolver answered before the first poll — skeleton not observed here\n',
);

// Name the bundle on screen. If this is an old hash, everything below is measuring the wrong
// build, and that has to be visible rather than inferred.
const loaded = await frame.evaluate(() => ({
  scripts: [...document.querySelectorAll('script[src]')].map((s) => s.src.split('/').pop()),
  buttons: [...document.querySelectorAll('button')].map((b) => b.textContent.trim()),
}));
process.stdout.write(`     bundle: ${loaded.scripts.join(', ')}\n`);
check(
  'the deployed bundle is the one in the repository',
  loaded.scripts.some((s) => s === BUNDLE),
  `expected ${BUNDLE}`,
);

// ---------------------------------------------------------------------------
process.stdout.write(`\n2. citations\n`);
const before = await settled(frame);
check('the panel finished rendering', before !== null, `${before} findings`);
const links = await frame.evaluate(() =>
  [...document.querySelectorAll('a.ref')].map((a) => ({
    text: a.textContent,
    href: a.href,
  })),
);
check('pull request ids are links', links.length > 0, `${links.length} links`);
check(
  'every link points at a pull request in this repository',
  links.every((l) => /^https:\/\/bitbucket\.org\/precedent-demo\/payments-service\/pull-requests\/\d+$/.test(l.href)),
  links.map((l) => l.text).join(' '),
);

// ---------------------------------------------------------------------------
process.stdout.write(`\n3. evidence\n`);
const evidence = await frame.evaluate(() => {
  const details = [...document.querySelectorAll('details.evidence')];
  const open = details.filter((d) => d.open);
  return {
    count: details.length,
    open: open.length,
    quotes: document.querySelectorAll('blockquote.quote').length,
    terms: [...document.querySelectorAll('.term')].map((t) => t.textContent),
    summary: details[0]?.querySelector('summary')?.textContent || '',
  };
});
check('each finding has an evidence block', evidence.count > 0, `${evidence.count} blocks`);
check('the first one is open by default', evidence.open >= 1);
check('it contains the source comments', evidence.quotes > 0, `${evidence.quotes} quotes`);
check('it names the matched term', evidence.terms.length > 0, evidence.terms[0] || '');

// Expanding a collapsed one is the interaction a reader actually performs. Dispatched in-page
// rather than by coordinate: the iframe is resized to its content, so the second block sits
// outside the frame's own viewport and a synthetic mouse click misses it.
const openBefore = await frame.evaluate(
  () => document.querySelectorAll('details.evidence[open]').length,
);
const hadClosed = await frame.evaluate(() => {
  const d = document.querySelector('details.evidence:not([open])');
  d?.querySelector('summary')?.click();
  return Boolean(d);
});
await page.waitForTimeout(400);
const openAfter = await frame.evaluate(
  () => document.querySelectorAll('details.evidence[open]').length,
);
check(
  'a collapsed block opens on click',
  hadClosed && openAfter === openBefore + 1,
  `${openBefore} → ${openAfter} open`,
);

await shot('panel-live');

// ---------------------------------------------------------------------------
process.stdout.write(`\n4. feedback loop\n`);
const firstDismiss = frame.locator('button.act', { hasText: 'Not applicable here' }).first();
check('a finding offers "Not applicable here"', (await firstDismiss.count()) > 0);
await firstDismiss.click();

let marked = false;
for (let i = 0; i < 60 && !marked; i++) {
  marked = await frame
    .evaluate(() => /Marked not applicable/.test(document.getElementById('root').innerText))
    .catch(() => false);
  if (!marked) await page.waitForTimeout(250);
}
check('dismissing reports back in place', marked);

// The reload is the real test: the verdict has to outlive the page.
const frame2 = await open(URL);
check('panel re-renders after reload', Boolean(frame2));
const after = await settled(frame2);
const hiddenLabel = await frame2.evaluate(
  () => document.querySelector('.hidden > summary')?.textContent || '',
);
check(
  'the dismissed finding is gone from the list',
  after === before - 1,
  `${before} → ${after}`,
);
check(
  'and it is reported as dismissed rather than silently dropped',
  /marked not applicable/.test(hiddenLabel),
  hiddenLabel,
);
await shot('panel-dismissed');

// Put it back, so the demo state is the one the video shows.
await frame2.evaluate(() =>
  document.querySelector('details.hidden > summary')?.click(),
);
await page.waitForTimeout(400);
await frame2.evaluate(() =>
  [...document.querySelectorAll('button.act')]
    .find((b) => b.textContent.includes('Bring it back'))
    ?.click(),
);
await page.waitForTimeout(1500);

const frame3 = await open(URL);
await settled(frame3);
const restored = await frame3.evaluate(() => ({
  items: document.querySelectorAll('.item').length,
  hidden: document.querySelectorAll('details.hidden').length,
}));
check(
  'undo restores it',
  restored.items === before && restored.hidden === 0,
  `${restored.items} items, ${restored.hidden} hidden blocks`,
);

// ---------------------------------------------------------------------------
const failed = results.filter((r) => !r.ok);
process.stdout.write(
  `\n${results.length - failed.length}/${results.length} checks passed\n` +
    (failed.length ? failed.map((f) => `  ✗ ${f.label}\n`).join('') : ''),
);
process.exitCode = failed.length ? 1 : 0;
