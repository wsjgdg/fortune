// Polls for the needle, scrolls it into view, screenshots. Activity feeds hydrate slowly, so a fixed
// wait is not enough.
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';

const [url, needle, key] = process.argv.slice(2);
const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
const ctx = browser.contexts()[0];
const page =
  ctx.pages().find((p) => p.url().replace(/\/$/, '') === url.replace(/\/$/, '')) || (await ctx.newPage());
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });

const locate = (n) => {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    const idx = node.nodeValue.toLowerCase().indexOf(n.toLowerCase());
    if (idx < 0) continue;
    const r = document.createRange();
    r.setStart(node, idx);
    r.setEnd(node, idx + n.length);
    const rect = r.getBoundingClientRect();
    return { found: true, top: Math.round(rect.top) };
  }
  return { found: false };
};

let info = { found: false };
for (let i = 0; i < 20; i++) {
  await page.waitForTimeout(1500);
  info = await page.evaluate(locate, needle);
  if (info.found && info.top > 120 && info.top < 760) break;
  if (info.found) {
    await page.evaluate((n) => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const idx = node.nodeValue.toLowerCase().indexOf(n.toLowerCase());
        if (idx < 0) continue;
        node.parentElement.scrollIntoView({ block: 'center' });
        return;
      }
    }, needle);
  }
}

const after = await page.evaluate(() => {
  const scrollers = [...document.querySelectorAll('div')]
    .filter((el) => {
      const cs = getComputedStyle(el);
      return /(auto|scroll)/.test(cs.overflowY) && el.scrollHeight - el.clientHeight > 60;
    })
    .sort((a, b) => b.scrollHeight - b.clientHeight - (a.scrollHeight - a.clientHeight));
  return {
    scrollTop: scrollers[0]?.scrollTop ?? null,
    max: scrollers[0] ? scrollers[0].scrollHeight - scrollers[0].clientHeight : 0,
  };
});

const cdp = await page.context().newCDPSession(page);
const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
writeFileSync(`C:/Users/sibop/Desktop/self-earn-test/codegeist/video/frames/${key}.png`, Buffer.from(data, 'base64'));
await cdp.detach().catch(() => {});
console.log(key, JSON.stringify(info), JSON.stringify(after));
process.exit(0);
