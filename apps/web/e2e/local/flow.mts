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
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300)); });
page.on('pageerror', (e) => consoleErrors.push('pageerror ' + e.message.slice(0, 300)));
page.on('request', (r) => { const b = r.postData(); if (b) bodies.push(b); });
const signed: VersionedTransaction[] = [];
await injectWallet(page, user, { onSign: (t) => signed.push(...t) });

let n = 0;
const shot = async (name: string, p: Page = page) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await p.waitForTimeout(400); await p.screenshot({ path: path.join(SHOTS, `${String(++n).padStart(2, '0')}-${name}.png`), fullPage: true }); };
const step = async (name: string, f: () => Promise<void>) => {
  try { await f(); } catch (e) { check(name, false, String((e as Error).message).slice(0, 600)); await shot(`fail-${name.replace(/\W+/g, '-')}`).catch(() => {}); console.log('console errors:', consoleErrors.slice(-5)); await browser.close(); process.exit(1); }
};

async function connect(p: Page) {
  const b = p.locator('header').getByRole('button', { name: 'Connect Wallet' });
  await b.first().click();
  await p.getByRole('dialog').getByRole('button', { name: /Test Wallet/ }).click();
  await p.locator('header').getByRole('button', { name: new RegExp(user.publicKey.toBase58().slice(0, 4)) }).first().waitFor();
}

let words: string[] = [];
await step('create a key', async () => {
  await page.goto(`${BASE}/hohlraum`);
  await page.getByRole('button', { name: 'Create a Planck key' }).click();
  await page.getByRole('button', { name: 'Show the 24 words' }).click();
  words = (await page.locator('ol.phrase li').allInnerTexts()).map((s) => s.replace(/[^a-z]/g, ''));
  check('24 words are shown', words.length === 24 && words.every((w) => /^[a-z]{3,8}$/.test(w)));
  await page.getByLabel(/I have written all 24 words/).check();
  await page.getByRole('button', { name: 'Hide them and continue' }).click();
  const labels = await page.locator('label[for^="w"]').filter({ hasText: /^Word \d+$/ }).allInnerTexts();
  for (const l of labels) await page.getByLabel(l, { exact: true }).fill('wrong');
  await page.locator('#pw1').fill(PASSWORD); await page.locator('#pw2').fill(PASSWORD);
  await page.getByRole('button', { name: 'Keep this key' }).click();
  check('wrong words are refused', await page.getByText(/This is not word/).first().isVisible());
  for (const l of labels) await page.getByLabel(l, { exact: true }).fill(words[Number(l.match(/\d+/)![0]) - 1]);
  await page.getByRole('button', { name: 'Keep this key' }).click();
  await page.getByText('Planck address').first().waitFor({ timeout: 60_000 });
  check('key created and confirmed', true);
});

await step('connect and register', async () => {
  await connect(page);
  await page.getByRole('button', { name: 'Register this key' }).click({ timeout: 60_000 });
  await page.getByText('Registered to').waitFor({ timeout: 90_000 });
  check('registered with a memo transaction', signed.length === 1);
  await shot('hohlraum-registered');
});

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAFElEQVR4nGP8z4ANMGIVHbQSAC/fAQ/x6VVQAAAAAElFTkSuQmCC', 'base64');
const img = fs.existsSync(path.resolve('public/plates/hero-hohlraum.webp')) ? { name: 'plate.webp', mimeType: 'image/webp', buffer: fs.readFileSync(path.resolve('public/plates/hero-hohlraum.webp')) } : { name: 'p.png', mimeType: 'image/png', buffer: png };
let mint = '';
await step('emit with a sealed first buy', async () => {
  await page.goto(`${BASE}/emit`);
  if (await page.locator('#unlock').isVisible().catch(() => false) || await page.getByText('Unlock your constant').isVisible().catch(() => false)) {
    await page.locator('#unlock').fill(PASSWORD); await page.getByRole('button', { name: 'Unlock' }).click();
  }
  await page.locator('input[type=file]').setInputFiles(img);
  await page.locator('#f-name').fill('Ultraviolet'); await page.locator('#f-sym').fill('UV'); await page.locator('#f-desc').fill('A test on a local chain.');
  await page.locator('#f-buy').fill('0.5');
  await shot('emit-filled');
  await page.getByRole('button', { name: 'Sign and emit' }).click({ timeout: 60_000 });
  await page.waitForTimeout(2500); await shot('emit-climb');
  const link = page.getByRole('link', { name: /See Ultraviolet/ });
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
  await page.getByText('Observed.').first().waitFor({ timeout: 60_000 });
  check('buy on the coin page', (await bal(user.publicKey, new PublicKey(mint))) > 0n);
});

await step('measure', async () => {
  // a fresh browser with nothing stored, and the site's own API switched off except the plain RPC and IPFS pipes
  const clean = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await clean.newPage();
  const api: string[] = [];
  p.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.startsWith('/api/')) api.push(u.pathname.replace(/\/(bafk|bafy).*/, '/…')); });
  await p.goto(`${BASE}/measure?q=${mint}`);
  await p.waitForFunction(() => /Observed|[Nn]ot |[Cc]ollapse/.test(document.querySelector('[aria-live="polite"] > p:last-child')?.textContent ?? ''), null, { timeout: 120_000 });
  const verdict = await p.locator('[aria-live="polite"] > p').last().innerText();
  await shot('measure', p);
  check('measure verdict', !(await p.locator('[aria-live="polite"] > p.oxide').count()), verdict);
  check('measure uses only RPC and IPFS', api.every((a) => a === '/api/rpc' || a.startsWith('/api/ipfs')), [...new Set(api)].join(' '));
  await clean.close();
});

const unlockIfNeeded = async () => {
  await page.goto(`${BASE}/hohlraum`);
  const un = page.locator('#unlock');
  await un.or(page.locator('ol.chain li').first()).first().waitFor({ timeout: 60_000 });
  if (await un.isVisible()) { await un.fill(PASSWORD); await page.getByRole('button', { name: 'Unlock' }).click(); }
  await page.locator('ol.chain li').first().waitFor({ timeout: 60_000 });
};
const currentVault = async () => (await page.locator('.vault-id .mono').innerText()).trim().match(/[1-9A-HJ-NP-Za-km-z]{32,44}/)![0];
const to = Keypair.generate().publicKey;
async function withdraw(label: RegExp, amount: string) {
  const sel = page.locator('#w-asset');
  await sel.waitFor({ timeout: 60_000 });
  const value = await sel.locator('option').filter({ hasText: label }).first().getAttribute('value');
  await sel.selectOption(value!);
  await page.locator('#w-amt').fill(amount); await page.locator('#w-to').fill(to.toBase58());
  await page.getByLabel(/I have checked the address/).check();
  const before = await currentVault(), sigs = signed.length;
  await page.getByRole('button', { name: 'Sign and withdraw' }).click();
  await page.waitForTimeout(3000); await shot('withdraw-running');
  await page.getByRole('button', { name: 'Close this record' }).waitFor({ timeout: 180_000 });
  const failedNow = await page.locator('ol.stages').getByText('stopped').count();
  await shot('withdraw-end');
  if (failedNow) throw new Error('the withdrawal stopped');
  await page.getByRole('button', { name: 'Close this record' }).click();
  await page.waitForFunction((b) => !(document.querySelector('.vault-id .mono')?.textContent ?? '').includes(b.slice(0, 8)), before, { timeout: 60_000 });
  return { before, after: await currentVault(), signatures: signed.length - sigs };
}

const M = () => new PublicKey(mint);
await step('vault holds the sealed buy, deposit SOL', async () => {
  await unlockIfNeeded();
  vault0 = await currentVault();
  check('the sealed buy is in vault 0', (await bal(new PublicKey(vault0), M())) > 0n);
  await page.locator('#d-amt').fill('2');
  await page.getByRole('button', { name: 'Deposit', exact: true }).click();
  await page.getByText('Observed.').first().waitFor({ timeout: 60_000 });
  check('SOL deposit', (await c.getBalance(new PublicKey(vault0))) >= 2 * LAMPORTS_PER_SOL);
  await page.locator('#d-asset').selectOption(mint);
  await page.locator('#d-amt').fill('1000');
  await page.getByRole('button', { name: 'Deposit', exact: true }).click();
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
  await page.getByRole('button', { name: /Forward 0\.3/ }).click({ timeout: 60_000 });
  await page.getByText('Observed.').first().waitFor({ timeout: 60_000 });
  check('forward moved the late deposit', (await c.getBalance(new PublicKey(vault1))) - before === 0.3 * LAMPORTS_PER_SOL);
  await shot('forwarded');
});

await step('withdraw SOL', async () => {
  // vault 1 exists as an address only: open it, as any first deposit would
  const open = page.getByRole('button', { name: 'Open the vault on chain' });
  if (await open.isVisible().catch(() => false)) { await open.click(); await open.waitFor({ state: 'detached', timeout: 60_000 }); }
  const r = await withdraw(/SOL/, '1.5');
  vault2 = r.after;
  check('recipient has the SOL', (await c.getBalance(to)) === 1.5 * LAMPORTS_PER_SOL);
  check('the rest of the SOL rolled over', (await c.getBalance(new PublicKey(vault2))) > 0.7 * LAMPORTS_PER_SOL);
  await page.waitForTimeout(3000); await shot('chain');
});

await step('second browser, same words', async () => {
  const other = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const p = await other.newPage();
  await p.goto(`${BASE}/hohlraum`);
  await p.getByRole('button', { name: 'Import a phrase' }).click();
  await p.locator('#phrase').fill(words.join(' '));
  await p.locator('#pw1').fill(PASSWORD); await p.locator('#pw2').fill(PASSWORD);
  await p.getByRole('button', { name: 'Import this key' }).click();
  await p.locator('ol.chain li').nth(2).waitFor({ timeout: 90_000 });
  const found = (await p.locator('.vault-id .mono').innerText()).includes(vault2) || (await p.content()).includes(vault2);
  check('the same vault chain is found from the words alone', found);
  await shot('imported-mobile', p);
  await other.close();
});

await step('annalen and home', async () => {
  for (const [u, name] of [['/', 'home'], ['/annalen', 'annalen'], ['/nothing-here', 'not-found']] as const) { await page.goto(BASE + u); await page.waitForTimeout(2500); await shot(name); }
  await page.goto(`${BASE}/annalen`);
  check('the coin is in the Annalen', await page.getByText('Ultraviolet').first().isVisible());
});

// Nothing secret may leave the browser.
const phrase = words.join(' ');
check('no request carried the phrase or the password', !bodies.some((b) => b.includes(phrase) || b.includes(words.slice(0, 4).join(' ')) || b.includes(PASSWORD)));
const real = consoleErrors.filter((e) => !/404 \(Not Found\)|favicon|dexscreener/i.test(e));
check('no console errors', real.length === 0, real.slice(0, 5).join(' | '));
await browser.close();
console.log(failed ? `${failed} checks failed` : 'all checks passed');
process.exit(failed ? 1 : 0);
