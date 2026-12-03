/**
 * Build, test and deploy the hohlraum program.
 *
 *   pnpm program:build [--sync]      build the .so and the IDL; --sync writes the keypair's id into the sources
 *   pnpm program:test [filter]       Rust tests and client tests
 *   pnpm program:deploy [--yes-mainnet]
 *   pnpm program:reclaim [--yes-mainnet]   close what a stopped deploy left behind and get its SOL back
 *   pnpm program:verify              compare the deployed program with this source
 *   pnpm program:finalize --i-understand-this-is-irreversible
 *
 * On Windows the Solana tools run in WSL. Settings: SOLANA_CLUSTER (devnet | mainnet-beta),
 * DEPLOYER_KEYPAIR, RPC_URL or HELIUS_API_KEY or SOLANA_RPC_URL (mainnet only; the public RPC is too slow to deploy). RPC addresses may hold keys and are never printed.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(__dirname, '..');
const WSL = process.platform === 'win32';
const DISTRO = process.env.WSL_DISTRO ?? 'Ubuntu-24.04';
const LIB = join(ROOT, 'programs/hohlraum/src/lib.rs');
const SO = join(ROOT, 'target/deploy/hohlraum.so');
const IDL = join(ROOT, 'programs/hohlraum/idl/hohlraum.json');
const PLACEHOLDER = /declare_id!\("([1-9A-HJ-NP-Za-km-z]{32,44})"\)/;

const [command, ...args] = process.argv.slice(2);
const has = (flag: string) => args.includes(flag);

function die(text: string): never {
  console.error(`\nStopped: ${text}`);
  process.exit(1);
}

/** Path as the Linux tools see it. `~` is left to the Linux side. */
function linuxPath(p: string): string {
  if (p.startsWith('~')) return p;
  if (!WSL) return resolve(ROOT, p);
  if (p.startsWith('/')) return p;
  const full = resolve(ROOT, p).replace(/\\/g, '/');
  return `/mnt/${full[0].toLowerCase()}${full.slice(2)}`;
}

/** Runs scripts/program-wsl.sh. Values in `secret` travel through the environment, not the command line. */
function linux(argv: string[], o: { capture?: boolean; secret?: Record<string, string>; allowFail?: boolean } = {}): string {
  const script = `${linuxPath(ROOT)}/scripts/program-wsl.sh`;
  const env: NodeJS.ProcessEnv = { ...process.env, ...o.secret, MSYS_NO_PATHCONV: '1' };
  if (WSL && o.secret) env.WSLENV = [process.env.WSLENV, ...Object.keys(o.secret).map((k) => `${k}/u`)].filter(Boolean).join(':');
  const r = WSL
    ? spawnSync('wsl.exe', ['-d', DISTRO, '-u', 'root', '--exec', 'bash', script, ...argv], { env, encoding: 'utf8', stdio: ['ignore', o.capture ? 'pipe' : 'inherit', 'inherit'] })
    : spawnSync('bash', [script, ...argv], { env, encoding: 'utf8', stdio: ['ignore', o.capture ? 'pipe' : 'inherit', 'inherit'] });
  if (r.error) die(`could not start ${WSL ? 'WSL' : 'bash'}: ${r.error.message}`);
  if (r.status !== 0 && !o.allowFail) die(`"${argv[0]}" failed with code ${r.status}`);
  return (r.stdout ?? '').trim();
}

// ---------------------------------------------------------------- program id

const declaredId = () => readFileSync(LIB, 'utf8').match(PLACEHOLDER)?.[1] ?? die('no declare_id! in lib.rs');
/** Public key of target/deploy/hohlraum-keypair.json. The file itself is never read here. */
const keypairId = () => linux(['program-id'], { capture: true });

function writeId(id: string) {
  writeFileSync(LIB, readFileSync(LIB, 'utf8').replace(PLACEHOLDER, `declare_id!("${id}")`));
  const toml = join(ROOT, 'Anchor.toml');
  writeFileSync(toml, readFileSync(toml, 'utf8').replace(/^hohlraum = ".*"$/gm, `hohlraum = "${id}"`));
}

function checkId(sync: boolean): string {
  const want = keypairId();
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(want)) die('could not read target/deploy/hohlraum-keypair.json');
  const have = declaredId();
  if (want === have) return want;
  if (!sync) die(`declare_id! is ${have}, but target/deploy/hohlraum-keypair.json is ${want}. Run "pnpm program:build --sync" to use the keypair's id.`);
  writeId(want);
  console.log(`declare_id! and Anchor.toml now say ${want}`);
  return want;
}

// ---------------------------------------------------------------- cluster

function readDotEnv(): Record<string, string> {
  const file = join(ROOT, '.env');
  if (!existsSync(file)) return {};
  return Object.fromEntries(readFileSync(file, 'utf8').split(/\r?\n/)
    .map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/)).filter((m) => m !== null)
    .map((m) => [m[1], m[2].replace(/\s+#.*$/, '').replace(/^(["'])(.*)\1$/, '$2')]));
}
const dotEnv = readDotEnv();
const setting = (name: string) => process.env[name] || dotEnv[name] || '';

function cluster() {
  const name = setting('SOLANA_CLUSTER');
  if (name !== 'devnet' && name !== 'mainnet-beta') die('set SOLANA_CLUSTER to devnet or mainnet-beta');
  const url = name === 'devnet' ? 'https://api.devnet.solana.com' : setting('RPC_URL') || (setting('HELIUS_API_KEY') && `https://mainnet.helius-rpc.com/?api-key=${setting('HELIUS_API_KEY')}`) || setting('SOLANA_RPC_URL');
  if (!url) die('set RPC_URL, HELIUS_API_KEY or SOLANA_RPC_URL for mainnet');
  return { name, url };
}

/** Goes through curl on the Linux side, which uses the proxy; Node on Windows does not. */
function rpc<T>(url: string, method: string, params: unknown[]): T {
  const out = linux(['rpc', JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })], { capture: true, secret: { PLANCK_RPC: url }, allowFail: true });
  let j: { result?: T; error?: { message: string } };
  try { j = JSON.parse(out); } catch { die(`the RPC did not answer ${method}`); }
  if (j.error) die(`${method}: ${j.error.message}`);
  return j.result as T;
}

const sol = (lamports: number) => `${(lamports / 1e9).toFixed(6)} SOL`;

/** Sets NAME=value in .env, keeping everything else as it is. */
function setDotEnv(values: Record<string, string>) {
  const file = join(ROOT, '.env');
  let text = existsSync(file) ? readFileSync(file, 'utf8') : '';
  for (const [k, v] of Object.entries(values)) {
    const line = new RegExp(`^${k}=.*$`, 'm');
    text = line.test(text) ? text.replace(line, `${k}=${v}`) : `${text}${text && !text.endsWith('\n') ? '\n' : ''}${k}=${v}\n`;
  }
  writeFileSync(file, text);
}

function deployerPath(): string {
  return linuxPath(setting('DEPLOYER_KEYPAIR') || die('set DEPLOYER_KEYPAIR to the path of the deployer keypair'));
}

// ---------------------------------------------------------------- commands

function build() {
  checkId(has('--sync'));
  linux(['build']);
  console.log(`Built ${SO} (${readFileSync(SO).length} bytes)`);
}

function test() {
  checkId(false);
  linux(['test', ...args]);
  const r = spawnSync('pnpm', ['--filter', '@planck/hohlraum-client', 'test'], { cwd: ROOT, stdio: 'inherit', shell: WSL });
  if (r.status !== 0) die('the client tests failed');
}

function deploy() {
  const { name, url } = cluster();
  const keypair = deployerPath();
  const id = checkId(false);
  if (!existsSync(SO)) die('no target/deploy/hohlraum.so. Run "pnpm program:build" first.');
  if (JSON.parse(readFileSync(IDL, 'utf8')).address !== id) die('the build is older than declare_id!. Run "pnpm program:build" again.');

  const size = readFileSync(SO).length;
  const deployer = linux(['pubkey', keypair], { capture: true });
  const rent = (n: number) => rpc<number>(url, 'getMinimumBalanceForRentExemption', [n]);
  // Program account (36 bytes) and program data (45 bytes + code). An upgrade needs about as much
  // for a moment and gets it back.
  const keep = rent(36) + rent(45 + size);
  const balance = (rpc<{ value: number }>(url, 'getBalance', [deployer])).value;
  const live = (rpc<{ value: unknown }>(url, 'getAccountInfo', [id, { encoding: 'base64', dataSlice: { offset: 0, length: 0 } }])).value;
  const need = keep + 10_000_000; // and 0.01 SOL for fees

  console.log(`Cluster        ${name}`);
  console.log(`RPC            ${new URL(url).host}`);
  console.log(`Program id     ${id} (${live ? 'already there: this is an upgrade' : 'new'})`);
  console.log(`Program size   ${size} bytes`);
  console.log(`Estimated rent ${sol(keep)} stays locked; about ${sol(need)} needed in the wallet`);
  console.log(`Deployer       ${deployer}, balance ${sol(balance)}`);

  if (name === 'mainnet-beta' && !has('--yes-mainnet')) die('mainnet needs the flag --yes-mainnet. Nothing was sent.');
  if (balance < need) die('the deployer does not hold enough SOL. Nothing was sent.');

  linux(['deploy', keypair], { secret: { PLANCK_RPC: url } });
  setDotEnv({ NEXT_PUBLIC_HOHLRAUM_PROGRAM_ID: id, SOLANA_CLUSTER: name });
  const toml = join(ROOT, 'Anchor.toml');
  const text = readFileSync(toml, 'utf8'), section = name === 'devnet' ? '[programs.devnet]' : '[programs.mainnet]';
  if (!text.includes(section)) writeFileSync(toml, text.replace('[provider]', `${section}\nhohlraum = "${id}"\n\n[provider]`));
  console.log(`Deployed. Program id written to .env and Anchor.toml.`);
}

function reclaim() {
  const { name, url } = cluster();
  const keypair = deployerPath();
  console.log(`Closes the unfinished deploy buffers of ${linux(['pubkey', keypair], { capture: true })} on ${name} and returns their SOL to it.`);
  if (name === 'mainnet-beta' && !has('--yes-mainnet')) die('mainnet needs the flag --yes-mainnet. Nothing was sent.');
  linux(['reclaim', keypair], { secret: { PLANCK_RPC: url } });
}

function verify() {
  const { name, url } = cluster();
  const id = declaredId();
  const u = name === 'devnet' ? '-u https://api.devnet.solana.com' : '-u "$RPC_URL"';
  const repo = args.find((a) => a.startsWith('--repo='))?.slice(7) ?? '<https://github.com/you/planck.fun>';
  console.log(`Commands:
  solana-verify get-executable-hash target/deploy/hohlraum.so
  solana-verify ${u} get-program-hash ${id}
  solana-verify ${u} verify-from-repo --program-id ${id} ${repo} --library-name hohlraum --mount-path programs/hohlraum

The last one rebuilds in Docker, writes the result on chain and needs the upgrade authority. Run it by hand.
It only matches a program that was also built in Docker: solana-verify build --library-name hohlraum
`);
  if (linux(['has', 'solana-verify'], { capture: true, allowFail: true }) !== 'yes')
    die('solana-verify is not installed. In WSL: cargo install solana-verify --locked');
  const hash = (out: string) => out.match(/[0-9a-f]{64}/)?.[0] ?? die('solana-verify gave no hash');
  const local = hash(linux(['local-hash'], { capture: true }));
  const live = hash(linux(['program-hash', id], { capture: true, secret: { PLANCK_RPC: url } }));
  console.log(`Local build  ${local}\nOn ${name}  ${live}`);
  if (local !== live) die('the hashes differ');
  console.log('The hashes match.');
}

function finalize() {
  const { name, url } = cluster();
  const id = checkId(false);
  const keypair = deployerPath();
  console.log(`This removes the upgrade authority of ${id} on ${name}.
After that nobody can ever change or fix the program, and its rent is locked for good.
Run "pnpm program:verify" first, and do this only after an audit.

  solana program set-upgrade-authority ${id} --final --upgrade-authority <deployer>
`);
  if (!has('--i-understand-this-is-irreversible')) die('needs the flag --i-understand-this-is-irreversible. Nothing was sent.');
  linux(['finalize', id, keypair], { secret: { PLANCK_RPC: url } });
}

switch (command) {
  case 'build': build(); break;
  case 'test': test(); break;
  case 'deploy': deploy(); break;
  case 'reclaim': reclaim(); break;
  case 'verify': verify(); break;
  case 'finalize': finalize(); break;
  default: die('use build, test, deploy, reclaim, verify or finalize');
}
