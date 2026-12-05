/** Screenshots of every page, desktop and mobile. tsx e2e/local/shots.mts <base url> <folder> [extra path…] */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const [base, dir, ...extra] = process.argv.slice(2);
fs.mkdirSync(dir, { recursive: true });
// ONLY=1 takes just the extra paths
const pages = process.env.ONLY ? extra : ['/', '/emit', '/hohlraum', '/measure', '/me', '/annalen', '/nothing-here', ...extra];
const browser = await chromium.launch();
for (const [size, o] of Object.entries({ desktop: { viewport: { width: 1440, height: 900 } }, mobile: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } })) {
  const ctx = await browser.newContext(o);
  for (const p of pages) {
    const page = await ctx.newPage(), errs: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
    page.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
    await page.goto(base + p, { waitUntil: 'load', timeout: 120_000 });
    await page.waitForTimeout(2500);
    await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' }); // the dev server's own badge
    // scroll through once so that everything that waits for the viewport is drawn
    await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } scrollTo(0, 0); });
    await page.waitForTimeout(800);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    const name = `${size}${p === '/' ? '-home' : p.replace(/\W+/g, '-').slice(0, 40)}`;
    await page.screenshot({ path: path.join(dir, `${name}.png`), fullPage: true });
    console.log(name, wide > 0 ? `OVERFLOW ${wide}px` : '', errs.length ? `errors: ${errs.join(' | ')}` : '');
    await page.close();
  }
  await ctx.close();
}
await browser.close();
