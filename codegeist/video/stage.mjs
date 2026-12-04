// Stages the four frames the demo needs, then screenshots each one so the framing can be checked
// before anything gets recorded.
//
// Two corrections over prep.mjs: the window never scrolls (docH == winH), so scrolling has to drive
// the inner container; and PR #1's comment lives on /activity, not /diff.
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT = 'C:/Users/sibop/Desktop/self-earn-test/codegeist/video/frames';
mkdirSync(OUT, { recursive: true });

const ROOT = 'https://bitbucket.org/precedent-demo/payments-service';
const SHOTS = [
  { key: 'open', url: `${ROOT}/pull-requests/5/diff`, marker: 'Harden the charge retry path' },
  { key: 'panel', url: `${ROOT}/pull-requests/5`, marker: 'retry' },
  { key: 'proof2', url: `${ROOT}/pull-requests/2/diff`, marker: 'double-charges' },
  { key: 'proof1', url: `${ROOT}/pull-requests/1/activity`, marker: 'charged twice' },
  { key: 'corpus', url: `${ROOT}/pull-requests/?state=MERGED`, marker: 'Proration' },
  { key: 'other', url: `${ROOT}/pull-requests/3`, marker: 'Proration' },
];

// The scrollable container that actually holds the page body, plus the offset of the marker inside
// it. Returns everything the driver needs to place a frame deterministically.
const POSITION = (needle) => {
  const scrollers = [...document.querySelectorAll('div')].filter((el) => {
    const cs = getComputedStyle(el);
    return /(auto|scroll)/.test(cs.overflowY) && el.scrollHeight - el.clientHeight > 100;
  });
  const main = scrollers.sort((a, b) => b.scrollHeight - a.scrollHeight)[0] || document.scrollingElement;

  let markerTop = null;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node;
  while (node = walker.nextNode()) {
    const i = node.nodeValue.toLowerCase().indexOf(needle.toLowerCase());
    if (i < 0) continue;
    const r = document.createRange();
    r.setStart(node, i);
    r.setEnd(node, i + needle.length);
    const rect = r.getBoundingClientRect();
    const box = main.getBoundingClientRect();
    markerTop = Math.round(rect.top - box.top + main.scrollTop);
    break;
  }
  return {
    maxScroll: main.scrollHeight - main.clientHeight,
    height: main.clientHeight,
    markerTop,
    scrollTop: main.scrollTop,
  };
};

const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
const ctx = browser.contexts()[0];

for (const p of ctx.pages()) {
  if (!/bitbucket\.org\/precedent-demo/.test(p.url())) await p.close().catch(() => {});
}

for (const shot of SHOTS) {
  const norm = (u) => new URL(u).pathname.replace(/\/$/, '');
  const want = norm(shot.url);
  const page = ctx.pages().find((p) => p.url().startsWith('http') && norm(p.url()) === want) || (await ctx.newPage());
  await page.goto(shot.url, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(4500);

  const info = await page.evaluate(POSITION, shot.marker);
  // Put the marker a third of the way down; clamp to the container.
  const target = info.markerTop == null ? 0 : Math.max(0, Math.min(info.maxScroll, info.markerTop - Math.round(info.height / 3)));
  await page.evaluate((y) => {
    const scrollers = [...document.querySelectorAll('div')].filter((el) => {
      const cs = getComputedStyle(el);
      return /(auto|scroll)/.test(cs.overflowY) && el.scrollHeight - el.clientHeight > 100;
    });
    const main = scrollers.sort((a, b) => b.scrollHeight - a.scrollHeight)[0] || document.scrollingElement;
    main.scrollTop = y;
  }, target);
  await page.waitForTimeout(1500);

  const now = await page.evaluate(POSITION, shot.marker);
  // page.screenshot() hangs waiting on the page's animation/font state over CDP; the raw command
  // does not.
  const cdp = await page.context().newCDPSession(page);
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(OUT, `${shot.key}.png`), Buffer.from(data, 'base64'));
  await cdp.detach().catch(() => {});
  console.log(
    `${shot.key.padEnd(7)} marker=${info.markerTop == null ? 'MISSING' : info.markerTop}` +
      ` maxScroll=${info.maxScroll} wanted=${target} actual=${now.scrollTop}`,
  );
}

// Hand the panel page back to the front with the panel in view, so the human can see the stage.
const panel = ctx.pages().find((p) => /pull-requests\/5$/.test(p.url()));
if (panel) {
  await panel.bringToFront();
  await panel.evaluate(() => {
    const scrollers = [...document.querySelectorAll('div')].filter((el) => {
      const cs = getComputedStyle(el);
      return /(auto|scroll)/.test(cs.overflowY) && el.scrollHeight - el.clientHeight > 100;
    });
    const main = scrollers.sort((a, b) => b.scrollHeight - a.scrollHeight)[0];
    if (main) main.scrollTop = 380;
  });
}
console.log('tabs staged:', ctx.pages().map((p) => p.url().slice(-34)).join(' | '));
process.exit(0);
