import { expect, test, type Page } from '@playwright/test';

const PAGES = [
  { path: '/', title: /Planck/, text: ['Launch a coin,', 'Lock it in a vault', 'All coins', 'Three steps to your coin', 'Make yours.'] },
  { path: '/emit', title: /Launch a coin/, text: ['Three steps, about two minutes.', 'Choose an image', 'Sign and launch', 'How it looks on the board'] },
  { path: '/hohlraum', title: /Vault/, text: ['Start with your quantum key', 'Good to know', 'Create my key', 'I already have 24 words'] },
  { path: '/measure', title: /Verify/, text: ['Coin address or quantum address', 'What gets checked'] },
  { path: '/annalen', title: /How it works/, text: ['Part 1: Sign a coin', 'Part 2: Use the vault', 'Read the source', 'Two things you get', 'Questions', 'Protocol', 'withdraw_token', 'What this does not protect'] },
];

/** Every console error and uncaught exception on the page. Third-party frames are blocked. */
async function watch(page: Page) {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route(/dexscreener\.com/, (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  return errors;
}

for (const width of [1440, 375]) {
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height: width < 600 ? 812 : 900 } });
    for (const p of PAGES) {
      test(p.path, async ({ page }) => {
        const errors = await watch(page);
        await page.goto(p.path);
        await expect(page).toHaveTitle(p.title);
        for (const t of p.text) await expect(page.locator('main').getByText(t).first()).toBeVisible({ timeout: 30_000 });
        await expect(page.locator('h1')).toHaveCount(1);
        await expect(page.locator('footer')).toContainText('6.626 070 15');
        await expect(page.locator('footer')).toContainText('J');
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        await page.waitForTimeout(1200);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 'sideways scroll').toBeLessThanOrEqual(0);
        expect(errors).toEqual([]);
      });
    }
  });
}

test('every static canvas is drawn after a fast scroll', async ({ page }) => {
  await page.goto('/annalen');
  await page.waitForLoadState('networkidle');
  await page.locator('.wots canvas').scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  const inked = await page.locator('.wots canvas').evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 60) n++;
    return n;
  });
  expect(inked).toBeGreaterThan(500);
});

test('a coin that does not exist is a 404', async ({ page }) => {
  const r = await page.goto('/coin/11111111111111111111111111111111');
  expect(r?.status()).toBe(404);
  await expect(page.locator('h1')).toContainText('The measurement');
});

test('an unknown address is a 404', async ({ page }) => {
  const r = await page.goto('/no-such-page');
  expect(r?.status()).toBe(404);
  await expect(page.locator('h1')).toHaveText(/The measurement\s*collapsed\./);
  await page.getByRole('link', { name: 'Back to all coins' }).click();
  await expect(page).toHaveURL(/\/$/);
});

test('the coin page, when a coin exists', async ({ page }) => {
  const errors = await watch(page);
  await page.goto('/');
  const first = page.locator('a[href^="/coin/"]').first();
  test.skip(await first.count() === 0, 'the database is empty');
  await page.goto((await first.getAttribute('href'))!);
  for (const t of ['Quantum signature', 'Trades', 'About', 'Quantum address', 'Price']) await expect(page.locator('main').getByText(t, { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Check it yourself' })).toBeVisible();
  expect(errors.filter((e) => !/status of (404|502|504)/.test(e))).toEqual([]);
});

test('the search finds nothing politely', async ({ page }) => {
  await page.goto('/');
  const q = page.getByRole('searchbox');
  await q.fill('zzzz-no-such-coin');
  await expect(page.getByText(/No coin matches/)).toBeVisible({ timeout: 15_000 });
});

test('a key is made step by step', async ({ page }) => {
  const errors = await watch(page);
  await page.goto('/hohlraum');
  await page.getByRole('button', { name: 'Create my key' }).click({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Show my 24 words' }).click();
  await expect(page.locator('ol.phrase li')).toHaveCount(24);
  await expect(page.getByRole('button', { name: 'Continue' })).toBeDisabled();
  await page.getByLabel(/I have saved all 24 words/).check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator('fieldset')).toHaveCount(3);
  await expect(page.locator('ol.phrase')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('reduced motion still shows everything', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors = await watch(page);
  await page.goto('/');
  await expect(page.locator('h1')).toBeVisible();
  await expect(page.getByText('adds heat.')).toBeVisible();
  expect(errors).toEqual([]);
});
