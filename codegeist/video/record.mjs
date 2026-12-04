// Records the demo by walking the staged tabs on a clock that is locked to the narration timeline.
//
// The capture start is not guessed: ffmpeg's first -progress line reports how much it has already
// recorded, so the wall-clock instant it began is recoverable to within a frame. Every visual cue
// is then scheduled as an absolute offset from that instant, which is what keeps the scrolls landing
// on the sentences they illustrate.
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const DIR = 'C:/Users/sibop/Desktop/self-earn-test/codegeist/video';
const { total } = JSON.parse(readFileSync(`${DIR}/timeline.json`, 'utf8'));

const LEAD = 1.8; // silent head before the first word, also absorbs ffmpeg's spin-up
const TAIL = 1.6; // hold the last frame after the last word

const ROOT = 'https://bitbucket.org/precedent-demo/payments-service/pull-requests';
const TAB = {
  open: `${ROOT}/5/diff`,
  panel: `${ROOT}/5`,
  proof2: `${ROOT}/2/diff`,
  proof1: `${ROOT}/1/activity`,
  corpus: `${ROOT}/?state=MERGED`,
  other: `${ROOT}/3`,
};

// Absolute cue list, in seconds from the start of the recording. Measured facts behind the numbers:
// the diff and PR-list pages are shorter than the viewport (no scroll), the panel pages scroll to
// ~641px, and PR #1's comment only appears on /activity at scrollTop 659.
const SHOTS = [
  { at: 0.0, tab: 'open', scroll: 0 },
  { at: 9.6, tab: 'proof2', scroll: 0 },

  { at: 15.93, tab: 'panel', scroll: 300 },
  { at: 20.5, tab: 'panel', scroll: 332 },
  { at: 27.0, tab: 'panel', scroll: 358 },
  { at: 34.0, tab: 'panel', scroll: 388 },

  { at: 39.88, tab: 'proof2', scroll: 0 },
  { at: 51.5, tab: 'proof1', scroll: 659 },
  { at: 61.5, tab: 'panel', scroll: 352 },

  { at: 68.12, tab: 'corpus', scroll: 0 },
  { at: 79.5, tab: 'panel', scroll: 320 },
  { at: 86.0, tab: 'panel', scroll: 366 },
  { at: 93.0, tab: 'panel', scroll: 410 },

  { at: 99.93, tab: 'other', scroll: 240 },
  { at: 104.0, tab: 'other', scroll: 300 },
].map((s) => ({ ...s, at: s.at + LEAD }));

const END = LEAD + total + TAIL;

const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
const ctx = browser.contexts()[0];

const pageFor = (tab) => {
  const url = TAB[tab];
  const exact = (p) => p.url().replace(/\/$/, '') === url.replace(/\/$/, '');
  return ctx.pages().find(exact);
};

// Resolve every tab up front; a missing tab means the capture would show the wrong page.
const pages = {};
for (const tab of Object.keys(TAB)) {
  const p = pageFor(tab);
  if (!p) {
    console.error(`MISSING TAB ${tab} ${TAB[tab]}`);
    process.exit(1);
  }
  pages[tab] = p;
}
console.log('tabs ok:', Object.keys(pages).join(', '));

// bringToFront() is a no-op over connectOverCDP — the page scrolls but never becomes the visible
// tab, so the recording kept showing whichever tab was already on screen. Activating the target on a
// browser-level session does switch it, and visibilityState confirms the switch actually landed.
const bs = await browser.newBrowserCDPSession();
const targetFor = async (url) => {
  const { targetInfos } = await bs.send('Target.getTargets');
  const want = url.replace(/\/$/, '');
  return targetInfos.find((t) => t.type === 'page' && t.url.replace(/\/$/, '') === want);
};
const showTab = async (tab) => {
  const t = await targetFor(TAB[tab]);
  if (!t) throw new Error(`no target for ${tab}`);
  for (let attempt = 0; attempt < 3; attempt++) {
    await bs.send('Target.activateTarget', { targetId: t.targetId });
    for (let i = 0; i < 6; i++) {
      await new Promise((r) => setTimeout(r, 60));
      const state = await pages[tab].evaluate(() => document.visibilityState).catch(() => 'gone');
      if (state === 'visible') return true;
    }
  }
  return false;
};

const setScroll = (page, y) =>
  page.evaluate((target) => {
    const scrollers = [...document.querySelectorAll('div')].filter((el) => {
      const cs = getComputedStyle(el);
      return /(auto|scroll)/.test(cs.overflowY) && el.scrollHeight - el.clientHeight > 100;
    });
    const main = scrollers.sort((a, b) => b.scrollHeight - a.scrollHeight)[0] || document.scrollingElement;
    main.scrollTop = target;
    return main.scrollTop;
  }, y);

// Put the window fullscreen before the camera rolls, and park the first frame.
await showTab('open');
const cdp = await pages.open.context().newCDPSession(pages.open);
const { targetInfo } = await cdp.send('Target.getTargetInfo');
const { windowId } = await cdp.send('Browser.getWindowForTarget', { targetId: targetInfo.targetId });
await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'fullscreen' } });
await setScroll(pages.open, 0);
await new Promise((r) => setTimeout(r, 2500));

const out = `${DIR}/raw.mp4`;
const ff = spawn('ffmpeg', [
  '-y', '-loglevel', 'error',
  '-f', 'gdigrab', '-framerate', '30', '-draw_mouse', '0', '-i', 'desktop',
  '-vf', 'scale=1920:-2:flags=lanczos',
  '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p',
  '-progress', 'pipe:1', '-nostats',
  out,
]);

// Wait for the first progress report to learn when the capture actually began.
const start = await new Promise((resolve, reject) => {
  let buf = '';
  const timer = setTimeout(() => reject(new Error('ffmpeg produced no progress in 15s')), 15000);
  ff.stdout.on('data', (chunk) => {
    buf += chunk.toString();
    const m = buf.match(/out_time_us=(\d+)/);
    if (!m) return;
    clearTimeout(timer);
    resolve(Date.now() - Number(m[1]) / 1000);
  });
  ff.on('error', reject);
});
console.log(`capture began; timeline origin set (lead ${LEAD}s, total ${END.toFixed(2)}s)`);

const sleepUntil = async (abs) => {
  const ms = start + abs * 1000 - Date.now();
  if (ms > 0) await new Promise((r) => setTimeout(r, ms));
};

let last = null;
for (const shot of SHOTS) {
  await sleepUntil(shot.at);
  try {
    let visible = true;
    if (shot.tab !== last) {
      visible = await showTab(shot.tab);
      last = shot.tab;
    }
    const actual = await setScroll(pages[shot.tab], shot.scroll);
    const drift = ((Date.now() - start) / 1000 - shot.at).toFixed(2);
    console.log(
      `  t=${shot.at.toFixed(1).padStart(6)} ${shot.tab.padEnd(7)} scroll=${actual} drift=${drift}s` +
        (visible ? '' : '  NOT VISIBLE'),
    );
  } catch (e) {
    console.error(`  cue ${shot.at}s ${shot.tab} failed: ${e.message}`);
  }
}

await sleepUntil(END);
ff.stdin.write('q');
await new Promise((r) => ff.on('exit', r));
console.log('recording stopped');

const seconds = (Date.now() - start) / 1000;
writeFileSync(`${DIR}/capture.json`, JSON.stringify({ lead: LEAD, end: END, elapsed: +seconds.toFixed(2) }, null, 2));
console.log(`elapsed ${seconds.toFixed(2)}s (wanted ${END.toFixed(2)}s)`);
process.exit(0);
