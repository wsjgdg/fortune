// Records the demo from the page's own render stream instead of the desktop.
//
// Desktop capture was the wrong instrument: gdigrab grabs whatever window is on top, and the window
// on top while these commands run is the IDE, so the whole take was 114 seconds of the wrong
// application. Page.startScreencast reads the compositor instead — no occlusion, no window chrome,
// and every frame carries an epoch timestamp, which makes the narration sync exact rather than
// approximate.
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const DIR = 'C:/Users/sibop/Desktop/self-earn-test/codegeist/video';
const CAST = join(DIR, 'cast');
rmSync(CAST, { recursive: true, force: true });
mkdirSync(CAST, { recursive: true });

const { total } = JSON.parse(readFileSync(`${DIR}/timeline.json`, 'utf8'));
const LEAD = 1.8; // silent head before the first word
const TAIL = 2.0; // hold the last frame

const ROOT = 'https://bitbucket.org/precedent-demo/payments-service/pull-requests';
const TAB = {
  open: `${ROOT}/5/diff`,
  panel: `${ROOT}/5`,
  proof2: `${ROOT}/2/diff`,
  proof1: `${ROOT}/1/activity`,
  corpus: `${ROOT}/?state=MERGED`,
  other: `${ROOT}/3`,
};

// Cue list in seconds from the first captured frame.
const SHOTS = [
  { at: 0.0, tab: 'open', scroll: 0 },
  { at: 9.6, tab: 'proof2', scroll: 0 },

  { at: 15.93, tab: 'panel', scroll: 300 },
  { at: 20.5, tab: 'panel', scroll: 332 },
  { at: 27.0, tab: 'panel', scroll: 358 },
  { at: 34.0, tab: 'panel', scroll: 388 },

  { at: 39.88, tab: 'proof2', scroll: 0 },
  { at: 51.5, tab: 'proof1', scroll: 659 },
  { at: 61.5, tab: 'panel', scroll: 320 },

  { at: 68.12, tab: 'corpus', scroll: 0 },
  { at: 79.5, tab: 'panel', scroll: 320 },
  { at: 86.0, tab: 'panel', scroll: 330 },
  { at: 93.0, tab: 'panel', scroll: 345 },

  { at: 99.93, tab: 'other', scroll: 240 },
  { at: 104.0, tab: 'other', scroll: 300 },
].map((s) => ({ ...s, at: s.at + LEAD }));

const END = LEAD + total + TAIL;

const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
const bs = await browser.newBrowserCDPSession();
const ctx = browser.contexts()[0];

const pages = {};
for (const tab of Object.keys(TAB)) {
  const want = TAB[tab].replace(/\/$/, '');
  const p = ctx.pages().find((x) => x.url().replace(/\/$/, '') === want);
  if (!p) {
    console.error(`MISSING TAB ${tab} ${TAB[tab]}`);
    process.exit(1);
  }
  pages[tab] = p;
}
console.log('tabs ok:', Object.keys(pages).join(', '));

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
    for (let i = 0; i < 8; i++) {
      await new Promise((r) => setTimeout(r, 50));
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
      return /(auto|scroll)/.test(cs.overflowY) && el.scrollHeight - el.clientHeight > 60;
    });
    const main = scrollers.sort((a, b) => b.scrollHeight - b.clientHeight - (a.scrollHeight - a.clientHeight))[0];
    if (main) main.scrollTop = target;
    // A one-pixel bounce guarantees a paint even when the position does not change, so every cue
    // yields at least one frame at its own timestamp.
    if (main) {
      const at = main.scrollTop;
      main.scrollTop = at + 1;
      main.scrollTop = at;
    }
    return main ? main.scrollTop : 0;
  }, y);

// --- frame collection
const frames = []; // { buf, ts }
let seq = 0;
const sessions = new Map();

const startCast = async (tab) => {
  if (sessions.has(tab)) {
    const s = sessions.get(tab);
    await s.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: 1920, maxHeight: 1200, everyNthFrame: 1 });
    return s;
  }
  const s = await pages[tab].context().newCDPSession(pages[tab]);
  s.on('Page.screencastFrame', (f) => {
    seq += 1;
    frames.push({ buf: Buffer.from(f.data, 'base64'), ts: f.metadata.timestamp });
    s.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
  });
  await s.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: 1920, maxHeight: 1200, everyNthFrame: 1 });
  sessions.set(tab, s);
  return s;
};
const stopCast = async (tab) => {
  const s = sessions.get(tab);
  if (s) await s.send('Page.stopScreencast').catch(() => {});
};

// --- run
await showTab('open');
await setScroll(pages.open, 0);
await new Promise((r) => setTimeout(r, 1200));

let current = 'open';
await startCast('open');

// The origin is the first frame's own timestamp, so video t=0 is exactly frame 0.
const origin = await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('no screencast frame in 10s')), 10000);
  const tick = setInterval(() => {
    if (frames.length) {
      clearInterval(tick);
      clearTimeout(timer);
      resolve(frames[0].ts);
    }
  }, 30);
});
console.log(`origin set; recording ${END.toFixed(2)}s`);

const sleepUntil = async (abs) => {
  const ms = origin * 1000 + abs * 1000 - Date.now();
  if (ms > 0) await new Promise((r) => setTimeout(r, ms));
};

for (const shot of SHOTS) {
  await sleepUntil(shot.at);
  try {
    if (shot.tab !== current) {
      await stopCast(current);
      const visible = await showTab(shot.tab);
      current = shot.tab;
      await startCast(shot.tab);
      if (!visible) console.log(`  WARN ${shot.tab} not reported visible`);
    }
    const actual = await setScroll(pages[shot.tab], shot.scroll);
    const drift = (Date.now() / 1000 - origin - shot.at).toFixed(2);
    console.log(`  t=${shot.at.toFixed(1).padStart(6)} ${shot.tab.padEnd(7)} scroll=${actual} drift=${drift}s frames=${frames.length}`);
  } catch (e) {
    console.error(`  cue ${shot.at}s ${shot.tab} failed: ${e.message}`);
  }
}

await sleepUntil(END);
await stopCast(current);
console.log(`captured ${frames.length} frames`);

// --- write frames and build the concat timeline
frames.sort((a, b) => a.ts - b.ts);
const files = frames.map((f, i) => {
  const name = `f${String(i).padStart(5, '0')}.jpg`;
  writeFileSync(join(CAST, name), f.buf);
  return { name, ts: f.ts };
});

const lines = [];
for (let i = 0; i < files.length; i++) {
  const next = i + 1 < files.length ? files[i + 1].ts : origin + END;
  const dur = Math.max(0.033, next - files[i].ts);
  lines.push(`file '${files[i].name}'`, `duration ${dur.toFixed(3)}`);
}
lines.push(`file '${files[files.length - 1].name}'`);
writeFileSync(join(CAST, 'list.txt'), lines.join('\n'));
writeFileSync(join(DIR, 'capture.json'), JSON.stringify({ origin, lead: LEAD, end: END, frames: files.length }, null, 2));
console.log('frame list written');
process.exit(0);
