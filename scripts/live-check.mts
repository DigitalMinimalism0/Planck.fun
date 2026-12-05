/**
 * Looks at a running site from the outside and says what works. It reads only: no wallet, no transaction.
 *
 *   pnpm live:check                          the real site, https://www.planck.fun
 *   pnpm live:check https://some.other.url   another copy, for example one deployment on Vercel
 *
 * It ends with code 1 when something a visitor needs is broken. Lines marked "note" do not count.
 */
process.removeAllListeners('warning'); // the proxy helper's "experimental" notice is noise here
await import('./dev-proxy.mjs');

const PROGRAM = 'EyQscuZ7F51wuLUSk1Ht64VfAqoF4YY1QqjRx3S1Go2U';
const site = (process.argv[2] || 'https://www.planck.fun').replace(/\/+$/, '');
let bad = 0;
const ok = (what: string, more = '') => console.log(`  ok    ${what}${more ? `  (${more})` : ''}`);
const fail = (what: string, why: string) => { bad++; console.log(`  FAIL  ${what}: ${why}`); };
const note = (what: string) => console.log(`  note  ${what}`);
const get = (path: string, init?: RequestInit) => fetch(site + path, { redirect: 'follow', signal: AbortSignal.timeout(40_000), ...init });
const post = (path: string, body: unknown) => get(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
async function check(what: string, run: () => Promise<string | void>) {
  try { ok(what, (await run()) || ''); } catch (e) { fail(what, e instanceof Error ? e.message : String(e)); }
}
const must = (cond: unknown, why: string) => { if (!cond) throw new Error(why); };

console.log(`\nChecking ${site}\n`);

let home = '';
await check('the home page answers', async () => {
  const r = await get('/');
  if (r.status === 503 && r.headers.get('x-vercel-error') === 'DEPLOYMENT_PAUSED') throw new Error('the project is paused on Vercel. Resume it under Settings, then run this again');
  must(r.ok, `status ${r.status}`);
  home = await r.text();
  must(home.includes('Signed for the'), 'the page does not look like Planck.fun');
});
if (!home) { console.log('\nThe site does not answer, so nothing else was checked.\n'); process.exit(1); }

await check('this is the version with three chains', async () => { must(home.includes('BNB Chain') && home.includes('Robinhood Chain'), 'the home page names only one chain: an old version is live'); });

for (const [path, text] of [['/emit', 'Launch a coin'], ['/hohlraum', 'Vault'], ['/measure', 'Verify'], ['/me', 'My coins'], ['/annalen', 'How it works'], ['/robots.txt', 'Sitemap'], ['/sitemap.xml', '<urlset']] as const) {
  await check(path, async () => { const r = await get(path); must(r.ok, `status ${r.status}`); must((await r.text()).includes(text), `"${text}" is missing`); });
}

await check('links point at this address (NEXT_PUBLIC_SITE_URL)', async () => {
  const og = /<meta property="og:image" content="([^"]+)"/.exec(home)?.[1] ?? '';
  must(og, 'the home page has no share picture');
  if (/^https?:\/\/(127\.0\.0\.1|localhost)[:/]/.test(site)) return 'not compared on this machine';
  must(new URL(og).origin === new URL(site).origin, `the share picture is at ${new URL(og).origin}. NEXT_PUBLIC_SITE_URL is wrong, and Robinhood Chain coins would carry that address for good`);
  const r = await get(new URL(og).pathname); must(r.ok && (r.headers.get('content-type') ?? '').startsWith('image/'), `the share picture answers ${r.status}`);
});

await check('Solana node, through /api/rpc', async () => {
  const r = await post('/api/rpc', { jsonrpc: '2.0', id: 1, method: 'getSlot' }), j: any = await r.json().catch(() => null);
  must(r.ok && typeof j?.result === 'number', j?.error?.message ?? `status ${r.status}`);
  return `slot ${j.result}`;
});
await check('the vault program is on chain', async () => {
  const info = async (address: string, opts: object) => { const r = await post('/api/rpc', { jsonrpc: '2.0', id: 1, method: 'getAccountInfo', params: [address, opts] }), j: any = await r.json().catch(() => null); must(!j?.error, j?.error?.message ?? ''); return j?.result?.value; };
  const program = await info(PROGRAM, { encoding: 'jsonParsed' });
  must(program?.executable === true, 'the account is not a program');
  // A closed program keeps this account, still marked executable. Only its code account is gone.
  const code = program?.data?.parsed?.info?.programData;
  must(typeof code === 'string', 'the program names no code account');
  must(await info(code, { encoding: 'base64', dataSlice: { offset: 0, length: 0 } }), 'the program was closed: its code account is gone. It has to be deployed again at a new address');
});
await check('the site uses this vault program', async () => {
  const chunks = [...new Set([...home.matchAll(/\/_next\/static\/chunks\/[^"]+\.js/g)].map((m) => m[0]))];
  for (const c of chunks) if ((await (await get(c)).text()).includes(PROGRAM)) return;
  throw new Error(`the site was built with another NEXT_PUBLIC_HOHLRAUM_PROGRAM_ID than ${PROGRAM}`);
});
for (const [chain, id] of [['bsc', 56], ['robinhood', 4663]] as const) {
  await check(`${chain} node, through /api/evm/${chain}`, async () => {
    const r = await post(`/api/evm/${chain}`, { jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] }), j: any = await r.json().catch(() => null);
    must(r.ok && Number(j?.result) === id, j?.error?.message ?? `status ${r.status}, chain ${j?.result}`);
    const b: any = await (await post(`/api/evm/${chain}`, { jsonrpc: '2.0', id: 1, method: 'eth_blockNumber', params: [] })).json().catch(() => null);
    must(Number(b?.result) > 0, 'no block number');
    return `block ${Number(b.result)}`;
  });
}
await check('pairs for a launch', async () => {
  const r = await get('/api/quotes'), j: any = await r.json().catch(() => null);
  must(r.ok && Array.isArray(j?.pairs) && j.pairs.length > 0, `status ${r.status}`);
  if (j.pairs.length === 1) note('only SOL is offered as a pair: the Solana node gave no list');
  return `${j.pairs.length} pairs`;
});

// The database answered, or the home page would not have rendered. A coin shows that reading one works too.
const mint = /href="\/coin\/([^"/]+)"/.exec(home)?.[1];
if (!mint) note('no coin on the board yet, so the coin page and its share picture were not checked');
else {
  await check('a coin page', async () => { const r = await get(`/coin/${mint}`); must(r.ok, `status ${r.status}`); must((await r.text()).includes('Trades'), 'the page is incomplete'); });
  await check('its share picture', async () => {
    const r = await get(`/coin/${mint}/opengraph-image`); must(r.ok, `status ${r.status}`);
    must(r.headers.get('content-type') === 'image/png', `it is ${r.headers.get('content-type')}`);
    return `${Math.round((await r.arrayBuffer()).byteLength / 1024)} kB`;
  });
  await check('its trades', async () => { const r = await get(`/api/trades/${mint}`); must(r.ok, `status ${r.status}`); });
}

await check('an unknown page is a 404', async () => { const r = await get('/no-such-page'); must(r.status === 404, `status ${r.status}`); });

console.log(bad ? `\n${bad} thing${bad === 1 ? '' : 's'} to fix.\n` : '\nEverything a visitor needs works.\n');
process.exit(bad ? 1 : 0);
