// One-off: is the UI in English now, does the Forge panel mount, and does the promo popup block the
// sidebar? Screenshots /5 and /5/diff so the answer is visible rather than assumed.
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';

const OUT = 'C:/Users/sibop/Desktop/self-earn-test/codegeist/video/frames';
mkdirSync(OUT, { recursive: true });

const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
const ctx = browser.contexts()[0];
const page = ctx.pages()[0] || (await ctx.newPage());

const shots = [
  ['lang-check-5', 'https://bitbucket.org/precedent-demo/payments-service/pull-requests/5'],
  ['lang-check-diff', 'https://bitbucket.org/precedent-demo/payments-service/pull-requests/5/diff'],
];

for (const [key, url] of shots) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(9000);

  const state = await page.evaluate(() => {
    // Dismiss the "give your agent Bitbucket context" promo if it is covering the sidebar.
    let dismissed = false;
    for (const el of document.querySelectorAll('[aria-label], button')) {
      const label = (el.getAttribute('aria-label') || el.textContent || '').trim();
      if (/^(Dismiss|关闭|Close)$/i.test(label)) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          el.click();
          dismissed = true;
          break;
        }
      }
    }
    const nav = document.body.innerText.slice(0, 300);
    const frames = [...document.querySelectorAll('iframe')].map((f) => {
      const r = f.getBoundingClientRect();
      return { top: Math.round(r.top), h: Math.round(r.height), w: Math.round(r.width) };
    });
    return { dismissed, frames, nav: nav.replace(/\s+/g, ' ').slice(0, 220) };
  });
  await page.waitForTimeout(2500);

  const cdp = await page.context().newCDPSession(page);
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`${OUT}/${key}.png`, Buffer.from(data, 'base64'));
  await cdp.detach().catch(() => {});
  console.log(`\n${key}  dismissed=${state.dismissed} frames=${JSON.stringify(state.frames)}`);
  console.log('  text:', state.nav);
}

process.exit(0);
