import { sha256 } from '@noble/hashes/sha2.js';
import { base58 } from '@scure/base';
import { assertLen, concat, equal, fromHex, toHex, u64le, utf8 } from './bytes';
import { DOMAIN_WITHDRAW, LEN, N, SIG_LEN } from './constants';
import { JournalError, PlanckError } from './errors';
import type { Bytes, ChainBuffer, JournalEntry, SigningDecision, WithdrawParams, WorkerProgress } from './types';
import { wotsKeygen, wotsSign, wotsSignSteps, wotsVerify } from './wots';

export function withdrawDigest(p: WithdrawParams): Bytes {
  assertLen(p.programId, N, 'programId');
  assertLen(p.vaultPda, N, 'vaultPda');
  assertLen(p.recipient, N, 'recipient');
  assertLen(p.mint, N, 'mint');
  assertLen(p.nextVaultId, N, 'nextVaultId');
  return sha256(
    concat(utf8(DOMAIN_WITHDRAW), p.programId, p.vaultPda, p.recipient, p.mint, u64le(p.amount), p.nextVaultId),
  );
}

/** A buffer counts as holding signature bytes from here on: pub (32) and the first chain (32). */
const GENUINE_MIN = 2 * N;

export interface DecideInput {
  sk: Bytes; pub: Bytes; vaultId: Bytes;
  params: WithdrawParams;
  /** Every buffer on chain for this vault, whoever opened it. */
  buffers: readonly ChainBuffer[];
  /** The journal entry for this vault, or the whole journal. Entries of other vaults are skipped. */
  journal: JournalEntry | readonly JournalEntry[] | null;
  /** Connected wallet, base58. null when none is connected. */
  ownPayer: string | null;
}

type Pending = Omit<JournalEntry, 'at' | 'vaultId'>;

/** Text form used in the journal: ids and digests in hex, keys in base58. */
export function journalEntry(vaultId: Bytes, params: WithdrawParams, at: number = Date.now()): JournalEntry {
  return { vaultId: toHex(vaultId), ...pendingOf(params, withdrawDigest(params)), at };
}

function pendingOf(p: WithdrawParams, digest: Bytes): Pending {
  return {
    digest: toHex(digest), recipient: base58.encode(p.recipient), mint: base58.encode(p.mint),
    amount: p.amount.toString(), next: toHex(p.nextVaultId),
  };
}

function pendingOfEntry(e: JournalEntry): Pending {
  return { digest: e.digest, recipient: e.recipient, mint: e.mint, amount: e.amount, next: e.next };
}

function copyParams(p: WithdrawParams): WithdrawParams {
  return {
    programId: Uint8Array.from(p.programId), vaultPda: Uint8Array.from(p.vaultPda),
    recipient: Uint8Array.from(p.recipient), mint: Uint8Array.from(p.mint),
    amount: p.amount, nextVaultId: Uint8Array.from(p.nextVaultId),
  };
}

function copyBuffer(b: ChainBuffer): ChainBuffer {
  return {
    address: b.address, payer: b.payer, recipient: Uint8Array.from(b.recipient), mint: Uint8Array.from(b.mint),
    amount: b.amount, next: Uint8Array.from(b.next), written: b.written, sig: Uint8Array.from(b.sig),
  };
}

function assertSecrets(sk: Bytes, pub: Bytes, vaultId: Bytes): void {
  assertLen(vaultId, N, 'vaultId');
  if (!equal(wotsKeygen(sk, pub).vaultId, vaultId)) {
    throw new PlanckError('WrongVault', 'These secrets do not belong to this vault.');
  }
}

function assertNext(params: WithdrawParams, vaultId: Bytes): void {
  if (equal(params.nextVaultId, vaultId)) {
    throw new PlanckError('SameVault', 'The rest must go to a new vault, not back to the vault that signs.');
  }
}

interface Evidence { buffer: ChainBuffer; digest: Bytes }

/**
 * May this vault sign `params`? Pure. The rules are in API.md. The evidence is ranked, and the strongest
 * rank that has any evidence decides:
 *
 *   1. the journal, unless a complete and valid signature for other parameters is already on chain
 *   2. complete signatures on chain. Nobody else can make one, so they are proof.
 *   3. partial signatures of ours in a buffer our own wallet opened
 *   4. partial signatures of ours in a stranger's buffer, and buffers our own wallet opened but has not filled
 *   5. a buffer that shows our `pub` but nothing we can match. `pub` is secret until a signature leaves the
 *      signer, so some signature is out there and we do not know which one: refuse.
 *
 * Ranks 2 and 3 exist because a stranger can copy the first chains of a published signature and look for
 * parameters that share their digits. Such a buffer must not block, or replace, the real one.
 */
export function decideSigning(input: DecideInput): SigningDecision {
  assertSecrets(input.sk, input.pub, input.vaultId);
  const digest = withdrawDigest(input.params);
  assertNext(input.params, input.vaultId);

  // Fixed-size account data. Any other shape is a decoding bug, and guessing here could hide a signature.
  for (const b of input.buffers) {
    assertLen(b.sig, SIG_LEN, 'buffer.sig');
    if (!Number.isInteger(b.written) || b.written < 0 || b.written > SIG_LEN) throw new RangeError('buffer.written is out of range');
  }

  const complete: Evidence[] = [];
  const ownPartial: Evidence[] = [];
  const weak: Evidence[] = [];
  const pubOnly: Evidence[] = [];
  for (const buffer of input.buffers) {
    const p: WithdrawParams = {
      programId: input.params.programId, vaultPda: input.params.vaultPda,
      recipient: buffer.recipient, mint: buffer.mint, amount: buffer.amount, nextVaultId: buffer.next,
    };
    const bufferDigest = withdrawDigest(p);
    const ev: Evidence = { buffer, digest: bufferDigest };
    const own = input.ownPayer !== null && buffer.payer === input.ownPayer;
    if (buffer.written >= GENUINE_MIN && matchesOurSignature(input.sk, input.pub, bufferDigest, buffer)) {
      if (buffer.written === SIG_LEN && wotsVerify(buffer.sig, bufferDigest, input.vaultId)) complete.push(ev);
      else if (own) ownPartial.push(ev);
      else weak.push(ev);
    } else if (own && buffer.written < GENUINE_MIN) {
      weak.push(ev);
    } else if (buffer.written >= N && equal(buffer.sig.slice(0, N), input.pub)) {
      pubOnly.push(ev);
    }
  }

  const refuse = (reason: string, pending: Pending): SigningDecision => ({ kind: 'refuse', reason, pending });
  const refuseBuffer = (reason: string, e: Evidence): SigningDecision =>
    refuse(reason, pendingOf(
      {
        ...input.params, recipient: e.buffer.recipient, mint: e.buffer.mint,
        amount: e.buffer.amount, nextVaultId: e.buffer.next,
      },
      e.digest,
    ));
  const same = (e: Evidence) => equal(e.digest, digest);
  const resumeBuffer = () => {
    const mine = [...complete, ...ownPartial, ...weak].filter(same);
    // The buffer to continue: one our wallet can write to, the fullest first.
    const ours = mine.filter((e) => e.buffer.payer === input.ownPayer).sort((a, b) => b.buffer.written - a.buffer.written);
    return ours[0]?.buffer ?? complete.find(same)?.buffer ?? null;
  };

  // 1. journal
  const vaultHex = toHex(input.vaultId);
  const all = input.journal === null ? [] : Array.isArray(input.journal) ? input.journal : [input.journal as JournalEntry];
  const entries = (all as JournalEntry[]).filter((e) => String(e.vaultId).toLowerCase() === vaultHex);
  const digestHex = toHex(digest);
  const otherEntry = entries.find((e) => String(e.digest).toLowerCase() !== digestHex);
  if (otherEntry) return refuse('This vault has already signed a different withdrawal.', pendingOfEntry(otherEntry));
  const completeOther = complete.find((e) => !same(e));
  if (completeOther) {
    return refuseBuffer('A signature for a different withdrawal from this vault is already on chain.', completeOther);
  }
  if (entries.length > 0) return { kind: 'resume', buffer: resumeBuffer() };

  // 2 to 4. buffers
  for (const [rank, reason] of [
    [complete, ''],
    [ownPartial, 'Part of a signature for a different withdrawal from this vault is already on chain.'],
    [weak, 'A different withdrawal from this vault has already been started.'],
  ] as const) {
    const other = rank.find((e) => !same(e));
    if (other) return refuseBuffer(reason, other);
    if (rank.length > 0) return { kind: 'resume', buffer: resumeBuffer() };
  }

  // 5. our pub is public, but we cannot tell what was signed
  if (pubOnly.length > 0) {
    return refuseBuffer(
      'This vault has signed something before, but the withdrawal it signed could not be found. The details shown here are not confirmed.',
      pubOnly[0],
    );
  }
  return { kind: 'sign' };
}

/** Compares against our own deterministic signature. The candidate never leaves this function. */
function matchesOurSignature(sk: Bytes, pub: Bytes, digest: Bytes, buffer: ChainBuffer): boolean {
  // Most foreign buffers fail here, without computing 67 chains.
  if (!equal(buffer.sig.slice(0, N), pub)) return false;
  const candidate = wotsSign(sk, pub, digest);
  const ok = equal(candidate.slice(0, buffer.written), buffer.sig.slice(0, buffer.written));
  candidate.fill(0);
  return ok;
}

export class SigningRefused extends PlanckError {
  readonly decision: Extract<SigningDecision, { kind: 'refuse' }>;
  constructor(decision: Extract<SigningDecision, { kind: 'refuse' }>) {
    super('SigningRefused', decision.reason);
    this.decision = decision;
  }
}

export interface SignWithdrawInput extends Omit<DecideInput, 'journal'> {
  /** What the caller showed the user. If given, it must equal the digest rebuilt from `params`. */
  digest?: Bytes;
  /** Reads the journal entry of this vault from storage. Called inside the lock, before and after `commit`. */
  readJournal(): Promise<JournalEntry | null>;
  /**
   * Stores the entry and resolves once it is durable. It must be insert-if-absent in ONE transaction, and
   * return the entry that is stored afterwards (the older one if there was one). That is what makes two
   * browser tabs safe. If it throws, nothing is signed.
   */
  commit(entry: JournalEntry): Promise<JournalEntry>;
  /** Called and awaited once per finished chain, so the UI can set the pace. It never sees chain values. */
  onProgress?(p: Extract<WorkerProgress, { stage: 'wots-chain' }>): void | Promise<void>;
}

export interface SignedWithdraw {
  /** 2176 bytes, pub ‖ 67 chains. */
  signature: Bytes;
  digest: Bytes;
  decision: Exclude<SigningDecision, { kind: 'refuse' }>;
  entry: JournalEntry;
}

/** Shared by every copy of this module in the page, so bundling it twice does not give two memories. */
interface GuardMemory { signed: Map<string, JournalEntry>; locks: Map<string, Promise<void>> }
const MEMORY = Symbol.for('planck.fun/vault-guard/v1');

function memory(): GuardMemory {
  const g = globalThis as unknown as Record<symbol, GuardMemory | undefined>;
  return (g[MEMORY] ??= { signed: new Map(), locks: new Map() });
}

async function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const { locks } = memory();
  const before = locks.get(key) ?? Promise.resolve();
  let release!: () => void;
  const mine = new Promise<void>((r) => { release = r; });
  const tail = before.then(() => mine);
  locks.set(key, tail);
  await before;
  try {
    return await fn();
  } finally {
    release();
    if (locks.get(key) === tail) locks.delete(key);
  }
}

/**
 * The only way to get a withdrawal signature. Order: check the secrets, decide, write the journal and wait
 * for it, read the journal back, and only then compute and return the signature.
 *
 * Limit: if the journal AND this page's memory are both lost after a signature was returned, and nothing
 * about it is on chain, no code can know it existed. So open the buffer on chain BEFORE calling this.
 */
export async function signWithdraw(input: SignWithdrawInput): Promise<SignedWithdraw> {
  // Own copies, read once: nothing the caller changes during an await can change what is signed.
  const sk = Uint8Array.from(input.sk);
  const pub = Uint8Array.from(input.pub);
  const vaultId = Uint8Array.from(input.vaultId);
  const params = copyParams(input.params);
  const buffers = [...input.buffers].map(copyBuffer);
  const ownPayer = input.ownPayer;
  const expected = input.digest ? Uint8Array.from(input.digest) : null;
  const onProgress = input.onProgress?.bind(input);
  const readJournal = input.readJournal.bind(input);
  const commit = input.commit.bind(input);

  try {
    assertSecrets(sk, pub, vaultId);
    const digest = withdrawDigest(params);
    assertNext(params, vaultId);
    if (expected && !equal(expected, digest)) {
      throw new PlanckError('DigestMismatch', 'The digest does not match the withdrawal.');
    }
    const key = toHex(vaultId);

    const { decision, stored } = await withLock(key, async () => {
      const { signed } = memory();
      const journal = [signed.get(key), await read(readJournal)].filter((e): e is JournalEntry => !!e);
      for (const e of journal) checkEntryVault(e, key);
      const decision = decideSigning({ sk, pub, vaultId, params, buffers, journal, ownPayer });
      if (decision.kind === 'refuse') throw new SigningRefused(decision);

      const entry = journalEntry(vaultId, params);
      let stored: JournalEntry;
      try {
        stored = await commit({ ...entry });
      } catch (e) {
        throw new JournalError(`the journal could not be written (${e instanceof Error ? e.message : 'unknown error'})`);
      }
      const back = await read(readJournal);
      for (const e of [stored, back]) {
        if (!e) throw new JournalError('the journal entry is not there after writing it');
        checkEntryVault(e, key);
        if (String(e.digest).toLowerCase() !== entry.digest) {
          throw new SigningRefused({
            kind: 'refuse', reason: 'This vault has already signed a different withdrawal.', pending: pendingOfEntry(e),
          });
        }
      }

      // From here on this page remembers the digest, even if the journal is deleted.
      signed.set(key, entry);
      return { decision, stored };
    });

    // Outside the lock, so a slow progress callback cannot block a retry. The digest is fixed by now.
    const steps = wotsSignSteps(sk, pub, digest);
    for (;;) {
      const step = steps.next();
      if (step.done) {
        const signature = step.value;
        if (!wotsVerify(signature, digest, vaultId)) throw new PlanckError('BadSignature', 'The signature did not check out.');
        return { signature, digest, decision, entry: { ...stored } };
      }
      await onProgress?.({ stage: 'wots-chain', chain: step.value, of: LEN });
    }
  } finally {
    sk.fill(0);
  }
}

async function read(readJournal: () => Promise<JournalEntry | null>): Promise<JournalEntry | null> {
  try {
    return (await readJournal()) ?? null;
  } catch (e) {
    throw new JournalError(`the journal could not be read (${e instanceof Error ? e.message : 'unknown error'})`);
  }
}

/** An entry of another vault here means the storage is mixed up. Skipping it could hide the right one. */
function checkEntryVault(e: JournalEntry, key: string): void {
  if (String(e.vaultId).toLowerCase() !== key) throw new JournalError('the journal returned the entry of another vault');
}
