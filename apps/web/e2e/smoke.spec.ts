import { expect, test, type Page } from '@playwright/test';

const PAGES = [
  { path: '/', title: /Planck/, text: ['Signed for the', 'Every coin here is signed', 'How a launch works', 'Make it', 'Keep it'] },
  { path: '/emit', title: /Launch a coin/, text: ['A chain, a picture, a name and a ticker.', 'on Flap', 'on Pons', 'Add picture', 'Your first buy', 'Quantum signature', 'Creator fees'] },
  { path: '/hohlraum', title: /Vault/, text: ['See how the vault works', 'Start with your vault key', 'Good to know', 'Create my key', 'I already have 24 words'] },
  { path: '/measure', title: /Verify/, text: ['Coin address or quantum address', 'What gets checked', 'The signature fits'] },
  { path: '/me', title: /My coins/, text: ['Your coins and fees', 'Look up any wallet', 'Coins you watch', 'What you earn as a creator'] },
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
  const signed = await page.getByText('Platform coin', { exact: true }).count() === 0; // platform coins may have no quantum signature
  for (const t of signed ? ['Trades', 'About', 'Quantum address', 'Price'] : ['Trades', 'Price']) await expect(page.locator('main').getByText(t, { exact: true }).first()).toBeVisible();
  if (signed) await expect(page.getByRole('heading', { name: /^Quantum signature/ })).toBeVisible();
  if (signed) await expect(page.getByRole('button', { name: 'Check it yourself' })).toBeVisible();
  for (const b of ['Watch', 'Share']) await expect(page.getByRole('button', { name: b, exact: true })).toBeVisible();
  expect(errors.filter((e) => !/status of (404|502|504)/.test(e))).toEqual([]);
});

/** The address of the first coin on the board, or null on an empty site. */
async function firstCoin(page: Page): Promise<string | null> {
  await page.goto('/');
  const first = page.locator('a[href^="/coin/"]').first();
  return (await first.count()) ? (await first.getAttribute('href'))!.split('/').pop()! : null;
}

test('the strip above the board says what is going on', async ({ page }) => {
  const mint = await firstCoin(page);
  test.skip(!mint, 'the database is empty');
  const strip = page.getByRole('region', { name: 'Right now' });
  await expect(strip).toContainText(/\d+ coins?/);
  await expect(strip.locator('a[href^="/coin/"]')).toBeVisible(); // the newest trade
});

test('a coin can be watched without a wallet', async ({ page }) => {
  const mint = await firstCoin(page);
  test.skip(!mint, 'the database is empty');
  await page.goto(`/coin/${mint}`);
  await page.getByRole('button', { name: 'Watch', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Watching' })).toHaveAttribute('aria-pressed', 'true');
  await page.goto('/');
  await page.getByTitle('Only the coins you watch').click();
  await expect(page.locator('.coins > a')).toHaveCount(1);
  await page.goto('/me');
  await expect(page.locator('section', { has: page.getByRole('heading', { name: 'Coins you watch' }) }).locator('a[href^="/coin/"]')).toHaveCount(1, { timeout: 30_000 });
});

test('a shared coin has a picture of its own', async ({ page, request }) => {
  const mint = await firstCoin(page);
  test.skip(!mint, 'the database is empty');
  await page.goto(`/coin/${mint}`);
  const og = await page.locator('meta[property="og:image"]').getAttribute('content');
  expect(og).toContain(`/coin/${mint}/opengraph-image`);
  const r = await request.get(`/coin/${mint}/opengraph-image`);
  expect(r.status()).toBe(200);
  expect(r.headers()['content-type']).toBe('image/png');
  expect((await r.body()).length).toBeGreaterThan(10_000);
});

test('the browser signs a trial without a wallet', async ({ page }) => {
  await page.goto('/emit');
  await page.getByLabel('Name', { exact: true }).fill('Ultraviolet', { timeout: 30_000 });
  await page.getByLabel('Ticker', { exact: true }).fill('UV');
  await expect(page.getByText('Your browser can sign')).toBeVisible({ timeout: 90_000 });
  await expect(page.getByText(/trial signature in [\d.]+ s: 7,856 bytes/)).toBeVisible();
});

test('one letter changes the whole strip', async ({ page }) => {
  await page.goto('/');
  const cells = page.locator('.play-sig svg');
  const before = await cells.innerHTML();
  await page.getByLabel('Try it: change one letter').fill('Ultraviolex');
  await expect.poll(() => cells.innerHTML()).not.toBe(before);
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

test('the vault demo runs without a wallet', async ({ page }) => {
  const errors = await watch(page);
  await page.goto('/hohlraum');
  for (const b of ['Put 4 SOL in the vault', 'A thief steals your wallet', 'The thief tries to take the 4 SOL']) await page.getByRole('button', { name: b }).click({ timeout: 30_000 });
  await expect(page.locator('.demo-say')).toContainText('Refused');
  for (const b of ['You take out 1 SOL with your vault key', 'Try the same signature again']) await page.getByRole('button', { name: b }).click();
  await expect(page.locator('.demo-say')).toContainText('works only once');
  await page.getByRole('button', { name: 'Start over' }).click();
  await expect(page.getByRole('button', { name: 'Put 4 SOL in the vault' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('any wallet can be looked up without connecting', async ({ page }) => {
  await page.goto('/me');
  const box = page.getByLabel('Wallet address');
  await box.fill('hello', { timeout: 30_000 });
  await page.getByRole('button', { name: 'Look up' }).click();
  await expect(page.getByText('That is not a wallet address.')).toBeVisible();
  await box.fill('0x' + '1'.repeat(40));
  await page.getByRole('button', { name: 'Look up' }).click();
  await expect(page.getByText(/Launched by/)).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveURL(/wallet=0x1{40}/);
});

test('the chains show their own marks', async ({ page }) => {
  await page.goto('/emit');
  for (const f of ['solana.svg', 'bnb.svg', 'robinhood.png']) await expect(page.locator(`img.chainicon[src="/chains/${f}"]`).first()).toBeVisible({ timeout: 30_000 });
});

test('a launch asks for a wallet, never for a key', async ({ page }) => {
  await page.goto('/emit');
  await page.getByLabel('Name', { exact: true }).fill('Ultraviolet', { timeout: 30_000 });
  await expect(page.getByText('24 words')).toHaveCount(0);
  await page.locator('main').getByRole('button', { name: 'Connect wallet' }).click();
  await expect(page.getByRole('dialog').getByText('Connect a wallet')).toBeVisible();
});

test('a pair can be searched and picked', async ({ page }) => {
  await page.goto('/emit');
  await page.getByRole('button', { name: /pairs$|^More$/ }).click({ timeout: 30_000 });
  await page.getByRole('dialog').getByRole('searchbox').fill('sol');
  await page.getByRole('dialog').getByRole('button', { name: /^SOL Solana/ }).click();
  await expect(page.getByText('Your coin trades against SOL.')).toBeVisible();
});

test('each chain has its own form, and a wallet dialog that says which wallets fit', async ({ page }) => {
  const errors = await watch(page);
  await page.goto('/emit');
  await expect(page.getByText(/^\d+ pairs?$/).first()).toBeVisible({ timeout: 30_000 }); // one pair when the chain cannot be reached
  for (const [name, coin, about] of [['BNB Chain', 'BNB', 'Trade tax for you'], ['Robinhood Chain', 'ETH', 'Trade tax for you']]) {
    await page.getByRole('radio', { name: new RegExp(name) }).or(page.getByRole('button', { name: new RegExp(name) })).first().click();
    await expect(page.getByText(about)).toBeVisible();
    await expect(page.locator('.amount b')).toHaveText(coin);
    await expect(page.getByText('Your coin trades against SOL.')).toHaveCount(0);
  }
  await page.locator('main').getByRole('button', { name: 'Connect wallet' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(errors).toEqual([]);
});

test('the board can be narrowed to one chain', async ({ page }) => {
  await page.goto('/?chain=robinhood');
  await expect(page.getByRole('button', { name: 'Robinhood Chain' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'All chains' }).click();
  await expect(page.getByRole('button', { name: 'All chains' })).toHaveAttribute('aria-pressed', 'true');
});

test('a chain proxy only reads', async ({ request }) => {
  const r = await request.post('/api/evm/bsc', { data: { id: 1, method: 'eth_sendRawTransaction', params: ['0x'] } });
  expect(r.status()).toBe(403);
  expect((await request.post('/api/evm/solana', { data: { id: 1, method: 'eth_chainId' } })).status()).toBe(404);
});

test('reduced motion still shows everything', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors = await watch(page);
  await page.goto('/');
  await expect(page.locator('h1')).toBeVisible();
  await expect(page.getByText('How a launch works')).toBeVisible();
  expect(errors).toEqual([]);
});
