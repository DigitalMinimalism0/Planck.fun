/**
 * Clicks through a launch, a purchase, a sale, the checks and My coins on copies of BNB Chain and Robinhood Chain.
 * Needs the two anvil copies of evm.mts and a site that uses them:
 *   BSC_RPC_URL=http://127.0.0.1:8556 ROBINHOOD_RPC_URL=http://127.0.0.1:8557 NEXT_PUBLIC_PLANCK_LOCAL=1 next dev -p 3224
 *   pnpm exec tsx e2e/local/evm-ui.mts [folder for pictures] [bsc|robinhood]
 */
import path from 'node:path';
import { chromium, type Page } from '@playwright/test';
import { createPublicClient, createWalletClient, http, parseEther, toHex } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';

const BASE = process.env.BASE ?? 'http://localhost:3224', OUT = process.argv[2] && process.argv[2] !== '-' ? process.argv[2] : null;
const PORT: Record<number, number> = { 56: 8556, 4663: 8557 };
const account = privateKeyToAccount(generatePrivateKey());
const chain = (id: number) => ({ id, name: 'fork', nativeCurrency: { name: 'N', symbol: 'N', decimals: 18 }, rpcUrls: { default: { http: [`http://127.0.0.1:${PORT[id]}`] } } });
const pub = (id: number) => createPublicClient({ chain: chain(id), transport: http(undefined, { timeout: 120_000 }) });
for (const id of [56, 4663]) await pub(id).request({ method: 'anvil_setBalance' as any, params: [account.address, toHex(parseEther('20'))] as any });

let now = 1; // the wallet starts on another chain, so it has to switch
const asked: string[] = [];
async function wallet(method: string, params: any[]): Promise<any> {
  asked.push(method);
  switch (method) {
    case 'eth_requestAccounts': case 'eth_accounts': return [account.address];
    case 'eth_chainId': return toHex(now);
    case 'wallet_switchEthereumChain': now = Number(params[0].chainId); return null;
    case 'eth_sendTransaction': { const t = params[0]; return createWalletClient({ account, chain: chain(now), transport: http(undefined, { timeout: 120_000 }) }).sendTransaction({ to: t.to, data: t.data, value: BigInt(t.value), gas: BigInt(t.gas) }); }
    case 'eth_signTypedData_v4': { const d = JSON.parse(params[1]); delete d.types.EIP712Domain; return account.signTypedData(d); }
    default: throw new Error(`The test wallet does not know ${method}`);
  }
}
let failed = 0;
const ok = (name: string, yes: boolean, extra = '') => { console.log(`${yes ? 'ok  ' : 'FAIL'} ${name} ${extra}`); if (!yes) failed++; };

const browser = await chromium.launch(), ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page: Page = await ctx.newPage();
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
await page.exposeFunction('__wallet', wallet);
// as text: tsx would add a helper that the page does not know
await page.addInitScript(`(() => {
  const provider = { request: (a) => window.__wallet(a.method, a.params || []), on() {}, removeListener() {} };
  const tell = () => window.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail: { info: { uuid: 't', name: 'Test wallet', rdns: 'test.wallet', icon: '' }, provider } }));
  window.addEventListener('eip6963:requestProvider', tell); tell();
})()`);
const shot = async (n: string) => { if (OUT) await page.screenshot({ path: path.join(OUT, `${n}.png`), fullPage: true }); };

async function run(id: 'bsc' | 'robinhood', label: string, coin: string, tax: boolean) {
  const n = `${label} ${Date.now().toString(36).slice(-4)}`, sym = id === 'bsc' ? 'FLPT' : 'PNST';
  await page.goto(`${BASE}/emit`, { waitUntil: 'load' });
  await page.getByRole('radio', { name: new RegExp(label) }).click({ timeout: 60_000 });
  await page.locator('input[type=file]').setInputFiles(path.resolve('public/icon-512.png'));
  await page.getByLabel('Name', { exact: true }).fill(n);
  await page.getByLabel('Ticker', { exact: true }).fill(sym);
  await page.getByLabel(/Your first buy/).fill('0.05');
  if (tax) await page.getByRole('radio', { name: '3%' }).click();
  await page.waitForTimeout(700);
  ok(`${id}: the first buy is announced`, await page.getByText(/of the supply/).isVisible());
  if (await page.locator('main').getByRole('button', { name: 'Connect wallet' }).isVisible()) {
    await page.locator('main').getByRole('button', { name: 'Connect wallet' }).click();
    await shot(`${id}-wallet`);
    await page.getByRole('button', { name: /Test wallet/ }).click();
  }
  await page.getByText('Quantum signature ready').waitFor({ timeout: 90_000 });
  await shot(`${id}-form`);
  await page.getByRole('button', { name: `Launch ${sym}` }).click();
  await page.getByRole('heading', { name: new RegExp(`${n} is live|The launch stopped`) }).or(page.getByText('The launch stopped')).first().waitFor({ timeout: 150_000 });
  await shot(`${id}-done`);
  const live = await page.getByRole('heading', { name: `${n} is live` }).isVisible();
  ok(`${id}: launched`, live, live ? '' : (await page.locator('.run').innerText()).slice(0, 300));
  if (!live) return;
  ok(`${id}: listed`, await page.getByText('Your coin is live.').isVisible(), await page.locator('.run-b .dim').first().innerText());
  await page.getByRole('link', { name: `Open ${sym}` }).click();
  await page.waitForURL(/\/coin\/0x/, { timeout: 60_000 });
  const mint = page.url().split('/').pop()!;
  await page.locator('#t-amt').fill('0.02', { timeout: 60_000 });
  await page.locator('.dl dd', { hasText: sym }).first().waitFor({ timeout: 30_000 });
  await page.getByRole('button', { name: `Buy ${sym}` }).click();
  await page.locator('aside').getByText('See the transaction').or(page.locator('aside .err')).first().waitFor({ timeout: 90_000 });
  ok(`${id}: bought`, await page.getByText('See the transaction').isVisible(), (await page.locator('aside .err').allInnerTexts()).join());
  await page.getByRole('tab', { name: 'Sell' }).click();
  await page.waitForTimeout(2500);
  await page.getByRole('button', { name: '50%' }).click();
  await page.locator('.dl dd', { hasText: coin }).first().waitFor({ timeout: 30_000 });
  await page.getByRole('button', { name: `Sell ${sym}` }).click();
  await page.locator('aside').getByText('See the transaction').or(page.locator('aside .err')).first().waitFor({ timeout: 90_000 });
  ok(`${id}: sold`, await page.getByText('See the transaction').isVisible(), (await page.locator('aside .err').allInnerTexts()).join());
  for (let i = 0; i < 3; i++) await pub(id === 'bsc' ? 56 : 4663).request({ method: 'evm_mine' as any, params: [] as any });
  await page.waitForTimeout(8000);
  await page.reload(); await page.locator('.trades tbody tr').first().waitFor({ timeout: 60_000 }).catch(() => {});
  await page.waitForTimeout(11_000);
  ok(`${id}: three trades listed`, (await page.locator('.trades tbody tr').count()) === 3, (await page.locator('.trades tbody').innerText().catch(() => 'none')).replace(/\s+/g, ' '));
  await page.getByRole('button', { name: 'Check it yourself' }).click();
  await page.locator('[data-verdict]').first().waitFor({ timeout: 90_000 });
  ok(`${id}: verified`, (await page.locator('[data-verdict]').first().getAttribute('data-verdict')) === 'ok', (await page.locator('.record').innerText()).replace(/\s+/g, ' ').slice(-300));
  await shot(`${id}-coin`);
  const commit = await page.evaluate(async (m) => (await (await fetch(`/api/proof/${m}`)).json()).proof as string, mint).then((c) => page.evaluate(async (x) => ((await (await fetch(`/api/ipfs/${x}`)).json()).planck.salt as string).slice(0, 48), c));
  const r = await page.request.get(`${BASE}/c/${commit}`, { maxRedirects: 0 });
  ok(`${id}: the link on chain leads to the coin`, (r.headers().location ?? '').endsWith(`/coin/${mint}`), r.headers().location);
}
try {
  if (process.argv[3] !== 'robinhood') await run('bsc', 'BNB Chain', 'BNB', false);
  if (process.argv[3] !== 'robinhood') await run('bsc', 'BNB Chain', 'BNB', true);
  if (process.argv[3] !== 'bsc') await run('robinhood', 'Robinhood Chain', 'ETH', true);
  await page.goto(`${BASE}/me`); await page.getByText('Launched by you').waitFor({ timeout: 60_000 }); await page.locator('.coins .coin').first().waitFor({ timeout: 60_000 }).catch(() => {}); await shot('me');
  ok('My coins lists them', (await page.locator('.coins .coin').count()) >= 1, String(await page.locator('.coins .coin').count()));
  await page.goto(`${BASE}/?chain=bsc`); await page.locator('.coins .coin').first().waitFor({ timeout: 60_000 }).catch(() => {}); await page.waitForTimeout(2000); await shot('board');
  console.log('asked of the wallet:', [...new Set(asked)].join(', '));
} catch (e) { failed++; console.log('FAIL', String(e).slice(0, 600)); await shot('crash'); }
console.log('page errors:', [...new Set(errors)].slice(0, 8));
await browser.close();
console.log(failed ? `${failed} failed` : 'all good');
process.exit(failed ? 1 : 0);
