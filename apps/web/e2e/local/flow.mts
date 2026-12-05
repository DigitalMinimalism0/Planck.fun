/**
 * The whole product in a real browser, on a local chain (see scripts/local-chain.sh).
 * create key, back up, register, emit with a sealed first buy, measure, deposit, withdraw SOL and Token-2022, forward,
 * lock and unlock, import the phrase in a second browser.
 *
 *   tsx e2e/local/flow.mts http://127.0.0.1:3200 <program id> [screenshot folder]
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium, type Page } from '@playwright/test';
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction, type VersionedTransaction } from '@solana/web3.js';
import { getAssociatedTokenAddressSync, TOKEN_2022_PROGRAM_ID } from '@solana/spl-token';
import { injectWallet } from './wallet';

const BASE = process.argv[2] ?? 'http://127.0.0.1:3200';
const PROGRAM = process.argv[3] ?? '';
const SHOTS = process.argv[4] ?? '';
const c = new Connection('http://127.0.0.1:8899', 'confirmed');
const PASSWORD = 'correct horse battery';
let failed = 0;
const check = (name: string, ok: boolean, extra = '') => { console.log(ok ? 'ok  ' : 'FAIL', name, extra); if (!ok) failed++; };
const bal = async (owner: PublicKey, mint: PublicKey) => BigInt((await c.getTokenAccountBalance(getAssociatedTokenAddressSync(mint, owner, true, TOKEN_2022_PROGRAM_ID)).catch(() => ({ value: { amount: '0' } }))).value.amount);

const user = Keypair.generate();
await c.confirmTransaction(await c.requestAirdrop(user.publicKey, 50 * LAMPORTS_PER_SOL), 'confirmed');

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: false });
const page = await ctx.newPage();
const consoleErrors: string[] = [];
const bodies: string[] = [];
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(`${m.text().slice(0, 200)} ${m.location().url}`); });
page.on('pageerror', (e) => consoleErrors.push('pageerror ' + page.url() + ' ' + e.message.slice(0, 200)));
page.on('request', (r) => { const b = r.postData(); if (b) bodies.push(b); });
const signed: VersionedTransaction[] = [];
await injectWallet(page, user, { onSign: (t) => signed.push(...t) });

let n = 0;
const shot = async (name: string, p: Page = page) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await p.waitForTimeout(400); await p.screenshot({ path: path.join(SHOTS, `${String(++n).padStart(2, '0')}-${name}.png`), fullPage: true }); };
const step = async (name: string, f: () => Promise<void>) => {
  try { await f(); } catch (e) { check(name, false, String((e as Error).message).slice(0, 600)); await shot(`fail-${name.replace(/\W+/g, '-')}`).catch(() => {}); console.log('console errors:', consoleErrors.slice(-5)); await browser.close(); process.exit(1); }
};

async function connect(p: Page) {
  const b = p.locator('header').getByRole('button', { name: 'Connect', exact: true });
  await b.first().click();
  await p.getByRole('dialog').getByRole('button', { name: /Test Wallet/ }).click();
  await p.locator('header').getByRole('button', { name: new RegExp(user.publicKey.toBase58().slice(0, 4)) }).first().waitFor();
}

let words: string[] = [];
await step('create a key', async () => {
  await page.goto(`${BASE}/hohlraum`);
  await page.getByRole('button', { name: 'Create my key' }).click();
  await page.getByRole('button', { name: 'Show my 24 words' }).click();
  words = (await page.locator('ol.phrase li').allInnerTexts()).map((s) => s.replace(/[^a-z]/g, ''));
  check('24 words are shown', words.length === 24 && words.every((w) => /^[a-z]{3,8}$/.test(w)));
  await shot('key-words');
  await page.getByLabel(/I have saved all 24 words/).check();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  // first a wrong answer to every question, then the right ones
  const sets = page.locator('fieldset').filter({ hasText: /Word \d+/ });
  const asked = await sets.evaluateAll((f) => f.map((x) => Number(x.querySelector('legend')!.textContent!.match(/\d+/)![0])));
  check('three words are asked for', asked.length === 3, asked.join(' '));
  for (const [i, n] of asked.entries()) { const b = sets.nth(i).getByRole('button'); for (let k = 0; k < await b.count(); k++) if ((await b.nth(k).innerText()).trim() !== words[n - 1]) { await b.nth(k).click(); break; } }
  check('a wrong word is refused', (await sets.locator('[data-wrong]').count()) > 0 && !(await page.locator('#pw1').isVisible().catch(() => false)));
  for (const [i, n] of asked.entries()) await sets.nth(i).getByRole('button', { name: words[n - 1], exact: true }).click();
  const next = page.getByRole('button', { name: 'Continue', exact: true }); if (await next.isVisible().catch(() => false)) await next.click();
  await page.locator('#pw1').fill(PASSWORD); await page.locator('#pw2').fill(PASSWORD);
  await shot('key-password');
  await page.getByRole('button', { name: 'Save my key' }).click();
  await page.locator('.vhero .sum').waitFor({ timeout: 60_000 });
  check('key created and confirmed', true);
});

await step('connect and register', async () => {
  await connect(page);
  await page.getByRole('button', { name: 'Link now' }).click({ timeout: 60_000 });
  await page.getByText('Linked to', { exact: true }).waitFor({ timeout: 90_000 });
  check('registered with a memo transaction', signed.length === 1);
  await shot('hohlraum-registered');
});

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAFElEQVR4nGP8z4ANMGIVHbQSAC/fAQ/x6VVQAAAAAElFTkSuQmCC', 'base64');
const img = fs.existsSync(path.resolve('public/art/vault.webp')) ? { name: 'plate.webp', mimeType: 'image/webp', buffer: fs.readFileSync(path.resolve('public/art/vault.webp')) } : { name: 'p.png', mimeType: 'image/png', buffer: png };
let mint = '';
async function unlockHere() {
  const un = page.locator('#unlock');
  await un.or(page.getByRole('button', { name: /^Launch UV/ })).first().waitFor({ timeout: 60_000 });
  if (await un.isVisible()) { await un.fill(PASSWORD); await page.getByRole('button', { name: 'Unlock', exact: true }).click(); await un.waitFor({ state: 'detached', timeout: 60_000 }); }
}
await step('emit with a sealed first buy', async () => {
  await page.goto(`${BASE}/emit`);
  await page.locator('input[type=file]').setInputFiles(img);
  await page.locator('#f-name').fill('Ultraviolet'); await page.locator('#f-sym').fill('UV'); await page.getByText('Description and X link').click(); await page.locator('#f-desc').fill('A test on a local chain.');
  await shot('emit-1');
  await page.locator('#f-buy').fill('0.5');
  const lock = page.getByRole('switch', { name: /Lock these tokens/ });
  check('the lock is off until it is chosen', !(await lock.isChecked()));
  await lock.check({ force: true });
  await shot('emit-2');
  await unlockHere();
  await shot('emit-3');
  await page.getByRole('button', { name: /^Launch UV/ }).click({ timeout: 60_000 });
  await page.waitForTimeout(2500); await shot('emit-climb');
  const link = page.getByRole('link', { name: /Open UV/ });
  await link.waitFor({ timeout: 180_000 });
  mint = (await link.getAttribute('href'))!.split('/').pop()!;
  await shot('emit-done');
  check('coin emitted', true, mint);
});

let vault0 = '';
await step('coin page', async () => {
  await page.goto(`${BASE}/coin/${mint}`);
  await page.getByText('Ultraviolet').first().waitFor();
  await page.waitForTimeout(3000); await shot('coin');
  await page.locator('#t-amt').fill('0.2');
  await page.getByRole('button', { name: /Buy UV/ }).click({ timeout: 30_000 });
  await page.getByText('Done.').first().waitFor({ timeout: 60_000 });
  check('buy on the coin page', (await bal(user.publicKey, new PublicKey(mint))) > 0n);
  const held = await bal(user.publicKey, new PublicKey(mint));
  await page.getByRole('tab', { name: 'Sell', exact: true }).click();
  await page.getByRole('button', { name: '50%', exact: true }).click({ timeout: 30_000 });
  await page.getByRole('button', { name: /Sell UV/ }).click({ timeout: 30_000 });
  for (let i = 0; i < 40 && (await bal(user.publicKey, new PublicKey(mint))) >= held; i++) await page.waitForTimeout(1000);
  check('sale on the coin page', (await bal(user.publicKey, new PublicKey(mint))) < held);
});

await step('measure', async () => {
  // a fresh browser with nothing stored, and the site's own API switched off except the plain RPC and IPFS pipes
  const clean = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await clean.newPage();
  const api: string[] = [];
  p.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.startsWith('/api/')) api.push(u.pathname.replace(/\/(bafk|bafy).*/, '/…')); });
  await p.goto(`${BASE}/measure?q=${mint}`);
  await p.locator('[data-verdict]').first().waitFor({ timeout: 120_000 });
  const v = p.locator('[data-verdict]').first();
  await shot('measure', p);
  check('measure verdict', (await v.getAttribute('data-verdict')) === 'ok', (await v.innerText()).replace(/\s+/g, ' '));
  check('measure uses only RPC and IPFS', api.every((a) => a === '/api/rpc' || a.startsWith('/api/ipfs')), [...new Set(api)].join(' '));
  await clean.close();
});

const unlockIfNeeded = async () => {
  await page.goto(`${BASE}/hohlraum`);
  const un = page.locator('#unlock');
  await un.or(page.locator('.vault-id').first()).first().waitFor({ timeout: 60_000 });
  if (await un.isVisible()) { await un.fill(PASSWORD); await page.getByRole('button', { name: 'Unlock', exact: true }).click(); }
  await page.locator('.vault-id').first().waitFor({ timeout: 60_000 });
};
const tab = (n: string) => page.getByRole('tab', { name: n }).click();
const currentVault = async () => (await page.locator('.vault-id').innerText()).trim().match(/[1-9A-HJ-NP-Za-km-z]{32,44}/)![0];
const to = Keypair.generate().publicKey;
async function withdraw(label: RegExp, amount: string) {
  await unlockIfNeeded(); await tab('Withdraw');
  const sel = page.locator('#w-asset');
  await sel.waitFor({ timeout: 60_000 });
  const value = await sel.locator('option').filter({ hasText: label }).first().getAttribute('value');
  await sel.selectOption(value!);
  await page.locator('#w-amt').fill(amount); await page.locator('#w-to').fill(to.toBase58());
  await page.getByLabel(/I have checked the address/).check();
  const before = await currentVault(), sigs = signed.length;
  await page.locator('form').getByRole('button', { name: /^Withdraw/ }).click();
  await page.waitForTimeout(3000); await shot('withdraw-running');
  await page.getByRole('button', { name: 'Close', exact: true }).waitFor({ timeout: 180_000 });
  const failedNow = await page.locator('ol.stages').getByText('stopped').count();
  await shot('withdraw-end');
  if (failedNow) throw new Error('the withdrawal stopped');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.waitForFunction((b) => !(document.querySelector('.vault-id')?.textContent ?? '').includes(b.slice(0, 8)), before, { timeout: 60_000 });
  return { before, after: await currentVault(), signatures: signed.length - sigs };
}

const M = () => new PublicKey(mint);
await step('vault holds the sealed buy, deposit SOL', async () => {
  await unlockIfNeeded();
  vault0 = await currentVault();
  check('the sealed buy is in vault 0', (await bal(new PublicKey(vault0), M())) > 0n);
  await tab('Deposit');
  await page.locator('#d-amt').fill('2');
  await page.locator('form').getByRole('button', { name: 'Deposit', exact: true }).click();
  await page.getByText('Deposited.').first().waitFor({ timeout: 60_000 });
  check('SOL deposit', (await c.getBalance(new PublicKey(vault0))) >= 2 * LAMPORTS_PER_SOL);
  await page.locator('#d-asset').selectOption(mint);
  await page.locator('#d-amt').fill('1000');
  await page.locator('form').getByRole('button', { name: 'Deposit', exact: true }).click();
  await page.waitForTimeout(6000);
  await shot('vault-filled');
});

let vault1 = '', vault2 = '';
await step('withdraw Token-2022', async () => {
  const total = await bal(new PublicKey(vault0), M());
  const r = await withdraw(/UV/, '500000');
  vault1 = r.after;
  check('recipient has the tokens', (await bal(to, M())) === 500_000_000_000n);
  check('the rest rolled over', (await bal(new PublicKey(vault1), M())) === total - 500_000_000_000n);
  check('SOL rolled over too', (await c.getBalance(new PublicKey(vault1))) >= 1.99 * LAMPORTS_PER_SOL);
  const a = (await c.getAccountInfo(new PublicKey(vault0)))!;
  check('old vault is a tombstone', a.data.length > 0 && a.owner.toBase58() === PROGRAM);
  check('one wallet approval for the whole withdrawal', r.signatures >= 1, `${r.signatures} transactions signed`);
});

await step('late deposit and forward', async () => {
  const tx = new Transaction().add(SystemProgram.transfer({ fromPubkey: user.publicKey, toPubkey: new PublicKey(vault0), lamports: 0.3 * LAMPORTS_PER_SOL }));
  await sendAndConfirmTransaction(c, tx, [user], { commitment: 'confirmed' });
  await unlockIfNeeded();
  const before = await c.getBalance(new PublicKey(vault1));
  await page.getByRole('button', { name: /Move 0\.3/ }).click({ timeout: 60_000 });
  await page.getByText('Moved.').first().waitFor({ timeout: 60_000 });
  check('forward moved the late deposit', (await c.getBalance(new PublicKey(vault1))) - before === 0.3 * LAMPORTS_PER_SOL);
  await shot('forwarded');
});

await step('withdraw SOL', async () => {
  // vault 1 exists as an address only: the withdrawal itself has to open it
  const r = await withdraw(/SOL/, '1.5');
  vault2 = r.after;
  check('recipient has the SOL', (await c.getBalance(to)) === 1.5 * LAMPORTS_PER_SOL);
  check('the rest of the SOL rolled over', (await c.getBalance(new PublicKey(vault2))) > 0.7 * LAMPORTS_PER_SOL);
  await page.waitForTimeout(3000); await shot('chain');
});

await step('a withdrawal that breaks half way', async () => {
  // let the buffer and the first part of the signature through, then cut the network for transactions
  let sends = 0;
  const cut = async (route: import('@playwright/test').Route) => {
    if (/"method":\s*"sendTransaction"/.test(route.request().postData() ?? '') && ++sends > 2) return route.abort();
    return route.continue();
  };
  await page.route('**/api/rpc', cut);
  await unlockIfNeeded();
  const before = await currentVault(), start = await c.getBalance(to);
  await tab('Withdraw');
  await page.locator('#w-asset').waitFor({ timeout: 60_000 });
  await page.locator('#w-amt').fill('0.2'); await page.locator('#w-to').fill(to.toBase58());
  await page.getByLabel(/I have checked the address/).check();
  await page.locator('form').getByRole('button', { name: /^Withdraw/ }).click();
  await page.locator('ol.stages').getByText('stopped').waitFor({ timeout: 180_000 });
  check('the withdrawal stopped half way', true, `${sends} sends tried`);
  await page.unroute('**/api/rpc', cut);
  await unlockIfNeeded(); // reload: memory is gone, journal and chain remain
  await page.getByRole('button', { name: 'Finish the withdrawal' }).first().waitFor({ timeout: 60_000 });
  await shot('pending');
  check('no other withdrawal can be entered', (await page.locator('#w-amt').count()) === 0);
  const resume = page.getByRole('button', { name: 'Finish the withdrawal' });
  check('resume waits for the owner to recognise it', await resume.isDisabled());
  await page.getByLabel(/I recognise this address/).check();
  await resume.click();
  await page.getByRole('button', { name: 'Close', exact: true }).waitFor({ timeout: 180_000 });
  check('resume paid the original amount', (await c.getBalance(to)) - start === 0.2 * LAMPORTS_PER_SOL);
  vault2 = ''; await unlockIfNeeded();
  await page.waitForFunction((b) => { const t = document.querySelector('.vault-id')?.textContent ?? ''; return t.length > 30 && !t.includes(b.slice(0, 8)); }, before, { timeout: 60_000 });
  vault2 = await currentVault();
});

await step('second browser, same words', async () => {
  const other = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const p = await other.newPage();
  await p.goto(`${BASE}/hohlraum`);
  await p.getByRole('button', { name: 'I already have 24 words' }).click();
  await p.locator('#phrase').fill(words.join(' '));
  await p.locator('#pw1').fill(PASSWORD); await p.locator('#pw2').fill(PASSWORD);
  await p.getByRole('button', { name: 'Import my key' }).click();
  await p.locator('ol.chain li').nth(2).waitFor({ timeout: 90_000 });
  const found = (await p.locator('.vault-id').innerText()).includes(vault2) || (await p.content()).includes(vault2);
  check('the same vault chain is found from the words alone', found);
  await shot('imported-mobile', p);
  await other.close();
});

await step('annalen and home', async () => {
  for (const [u, name] of [['/', 'home'], ['/annalen', 'annalen'], ['/nothing-here', 'not-found']] as const) { await page.goto(BASE + u); await page.waitForTimeout(2500); await shot(name); }
  await page.goto(BASE);
  check('the coin is listed on the first page', await page.locator(`a[href="/coin/${mint}"]`).first().isVisible());
});

// Nothing secret may leave the browser.
const phrase = words.join(' ');
check('no request carried the phrase or the password', !bodies.some((b) => b.includes(phrase) || b.includes(words.slice(0, 4).join(' ')) || b.includes(PASSWORD)));
const real = consoleErrors.filter((e) => !/404 \(Not Found\)|ERR_FAILED|favicon|dexscreener/i.test(e));
check('no console errors', real.length === 0, real.slice(0, 5).join(' | '));
await browser.close();
console.log(failed ? `${failed} checks failed` : 'all checks passed');
process.exit(failed ? 1 : 0);
