/**
 * A made-up board for looking at the site without a chain: sixteen coins with pictures, trades and prices.
 * Nothing in it is real. With the pictures of demo-pics.py in <folder>/pics the coins look like coins; without them they get plain colours.
 *   tsx e2e/local/seed.mts <folder>      writes <folder>/pg, <folder>/ipfs and <folder>/markets.json
 * Then start the site with PLANCK_PGDATA=<folder>/pg PLANCK_IPFS_DIR=<folder>/ipfs PLANCK_DEMO=<folder>/markets.json
 */
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import bs58 from 'bs58';
import { cidV1Raw } from '@planck/crypto';
import * as schema from '../../src/db/schema';

const dir = path.resolve(process.argv[2] ?? '.tmp/demo');
const PLATFORM = '8RACdZYan15ngtKzE1FxeidbUQ3pCLnhCuN4tKEisdfL', WSOL = 'So11111111111111111111111111111111111111112', NATIVE = '0x0000000000000000000000000000000000000000';
type Chain = 'solana' | 'bsc' | 'robinhood';
// start and end of a curve in the native coin, roughly as on the three launchpads
const CURVE: Record<Chain, [number, number]> = { solana: [28, 410], bsc: [4.2, 68], robinhood: [1.4, 40] };

// name, ticker, picture, chain, hours old, how far it has come (0..1.2), signed, locked, platform coin, description
const COINS: [string, string, string, Chain, number, number, boolean, boolean, boolean, string][] = [
  ['Heisenbug', 'BUG', 'bug', 'solana', 0.2, 0.03, true, false, false, 'It only crashes when nobody is looking.'],
  ['Quack', 'QUACK', 'quack', 'solana', 0.7, 0.11, true, true, false, 'One duck. Many worlds.'],
  ['Feather', 'FTHR', 'fthr', 'robinhood', 1.6, 0.2, true, false, false, 'Light as a feather, signed like a vault.'],
  ['Banana Constant', 'BANA', 'bana', 'bsc', 2.5, 0.34, true, false, false, 'h = 6.626 × 10⁻³⁴ bananas.'],
  ['Pepe Quantum', 'PEPQ', 'pepq', 'solana', 4, 0.62, true, true, false, 'Both up and down until you look.'],
  ['Maybe', 'MAYBE', 'maybe', 'solana', 6, 0.08, false, false, true, ''],
  ['Planck Doge', 'PDOGE', 'pdoge', 'bsc', 9, 0.81, true, false, false, 'Much small. Very quantum.'],
  ['Qubit', 'QBIT', 'qbit', 'robinhood', 13, 0.45, true, false, false, 'Heads and tails at once.'],
  ['Moon Photon', 'PHOT', 'phot', 'solana', 19, 0.93, true, false, false, 'A photon that left for the moon.'],
  ['Schrödinger’s Cat', 'SCAT', 'scat', 'solana', 26, 0.27, true, true, false, 'Alive, and also not.'],
  ['Lattice', 'LATT', 'latt', 'bsc', 31, 0.16, true, false, false, ''],
  ['Wavefunction', 'WAVE', 'wave', 'solana', 44, 0.52, true, false, false, 'Collapses when you sell.'],
  ['Rocket Fuel', 'FUEL', 'fuel', 'solana', 70, 1.2, true, false, false, 'Graduated. Still burning.'],
  ['Tunnel Mole', 'MOLE', 'mole', 'robinhood', 90, 0.7, true, false, false, 'Goes through walls.'],
  ['Blackbody', 'BBODY', 'bbody', 'solana', 120, 0.05, false, false, true, ''],
  ['Golden Ratio', 'PHI', 'phi', 'bsc', 150, 1.2, true, false, false, '1.618 and counting.'],
];

// the same board every time
let seed = 20261205;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const bytes = (n: number) => Uint8Array.from({ length: n }, () => Math.floor(rnd() * 256));
const hex = (n: number) => Buffer.from(bytes(n)).toString('hex');
const sol = () => bs58.encode(bytes(32)), evm = (end = '') => `0x${hex(20).slice(0, 40 - end.length)}${end}`;

/** A square of two colours, as a PNG, for when the real pictures are not there. */
function plain(n = 96): Buffer {
  const a = [...bytes(3)], b = [...bytes(3)], row = n * 3 + 1, raw = Buffer.alloc(row * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let i = 0; i < 3; i++) raw[y * row + 1 + x * 3 + i] = Math.round(a[i] + ((b[i] - a[i]) * (x + y)) / (2 * n - 2));
  const chunk = (type: string, data: Buffer) => { const body = Buffer.concat([Buffer.from(type), data]), len = Buffer.alloc(4), crc = Buffer.alloc(4); len.writeUInt32BE(data.length); crc.writeUInt32BE(zlib.crc32(body) >>> 0); return Buffer.concat([len, body, crc]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(n, 0); head.writeUInt32BE(n, 4); head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

fs.rmSync(path.join(dir, 'pg'), { recursive: true, force: true });
fs.mkdirSync(path.join(dir, 'ipfs'), { recursive: true });
const d = drizzle(new PGlite(path.join(dir, 'pg')), { schema });
await migrate(d, { migrationsFolder: path.resolve('drizzle') });

const now = Date.now(), markets: Record<string, unknown> = {};
const traders = { solana: Array.from({ length: 40 }, sol), bsc: Array.from({ length: 40 }, () => evm()), robinhood: Array.from({ length: 40 }, () => evm()) };
for (const [name, symbol, pic, chain, hours, far, signed, locked, platform, description] of COINS) {
  const file = path.join(dir, 'pics', `${pic}.png`), png = fs.existsSync(file) ? fs.readFileSync(file) : plain(), cid = cidV1Raw(png);
  fs.writeFileSync(path.join(dir, 'ipfs', cid), png); fs.writeFileSync(path.join(dir, 'ipfs', `${cid}.type`), 'image/png');
  const mint = chain === 'solana' ? sol() : evm(chain === 'bsc' ? '8888' : ''), creator = platform ? PLATFORM : chain === 'solana' ? sol() : evm();
  const born = now - hours * 3_600_000, tx = () => (chain === 'solana' ? bs58.encode(bytes(64)) : `0x${hex(32)}`);
  await d.insert(schema.coins).values({
    mint, chain, salt: chain === 'solana' ? null : `0x${hex(32)}`, name, symbol, description, image: `ipfs://${cid}`, metadataUri: `ipfs://${cidV1Raw(bytes(40))}`, creator,
    planckAddress: signed ? `h1${bs58.encode(bytes(20))}` : '', slhPk: signed ? hex(32) : '', digest: signed ? hex(32) : createHash('sha256').update(mint).digest('hex'),
    twitter: null, signature: tx(), slot: 300_000_000 + Math.floor(rnd() * 1e6), vaultPda: locked ? sol() : null, sealedAmount: locked ? String(Math.floor((8 + rnd() * 30) * 1e12)) : null, createdAt: new Date(born),
  });
  // a walk from the start of the curve to where the coin is now
  const [lo, hi] = CURVE[chain], end = lo + (hi - lo) * far, n = Math.round(14 + far * 220 + rnd() * 30), rows = [];
  let cap = lo;
  for (let i = 0; i < n; i++) {
    const t = (i + 1) / n, want = lo + (end - lo) * t ** 1.4, next = Math.max(lo * 0.9, want * (1 + (rnd() - 0.5) * 0.22)), side = next >= cap ? 'buy' : 'sell';
    cap = next;
    const amount = (0.02 + rnd() ** 3 * 2.4) * (chain === 'solana' ? 1 : chain === 'bsc' ? 0.12 : 0.03);
    rows.push({ signature: tx(), mint, slot: 300_000_000 + i, at: new Date(born + (now - born) * (1 - (1 - t) ** 1.6)), side, trader: i === 0 ? creator : traders[chain][Math.floor(rnd() * 40)], lamports: Math.round(amount * 1e9), tokens: Math.round((amount / cap) * 1e15) });
  }
  await d.insert(schema.trades).values(rows);
  markets[mint] = { marketCap: cap, marketCapUsd: null, price: cap / 1e9, quoteMint: chain === 'solana' ? WSOL : NATIVE, progress: chain === 'robinhood' ? null : Math.min(1, far), graduated: chain !== 'robinhood' && far >= 1 };
  console.log(chain.padEnd(10), symbol.padEnd(6), mint);
}
fs.writeFileSync(path.join(dir, 'markets.json'), JSON.stringify(markets, null, 1));
await (d as unknown as { $client: PGlite }).$client.close();
console.log('Seeded', COINS.length, 'coins in', dir);
