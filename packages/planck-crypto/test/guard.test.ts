import { beforeEach, describe, expect, it } from 'vitest';
import {
  decideSigning, JournalError, journalEntry, signWithdraw, SigningRefused, toHex, vaultSecrets, withdrawDigest, wotsVerify,
} from '../src/index';
import type { ChainBuffer, JournalEntry, SignWithdrawInput, WithdrawParams } from '../src/index';
import { wotsDigits, wotsSign } from '../src/wots';
import { flip, h, rng } from './util';

const MEMORY = Symbol.for('planck.fun/vault-guard/v1');
/** A page reload: the module's memory is gone. */
const restart = () => { delete (globalThis as any)[MEMORY]; };
beforeEach(restart);

const ME = 'MyWa11et';
const STRANGER = 'Stranger';
const entropy = h('guard');
const vault = vaultSecrets(entropy, 0);
const next = vaultSecrets(entropy, 1).vaultId;
const params = (n: number): WithdrawParams => ({
  programId: h('program'), vaultPda: h('pda'), recipient: h(`recipient${n}`), mint: new Uint8Array(32), amount: BigInt(1000 + n), nextVaultId: next,
});
const P = params(1);
const Q = params(2);
const id = (p: WithdrawParams) => toHex(withdrawDigest(p));
const realSig = (p: WithdrawParams) => wotsSign(vault.sk, vault.pub, withdrawDigest(p));

let serial = 0;
/** A buffer for `p` that holds the first `written` bytes of `sig`. The rest is zero, as on chain. */
function buffer(p: WithdrawParams, payer: string, written: number, sig?: Uint8Array): ChainBuffer {
  const data = new Uint8Array(2176);
  if (sig) data.set(sig.slice(0, written));
  return { address: `buffer${serial++}`, payer, recipient: p.recipient, mint: p.mint, amount: p.amount, next: p.nextVaultId, written, sig: data };
}

class Store {
  entry: JournalEntry | null = null;
  commits = 0;
  read = async () => { await tick(); return this.entry && { ...this.entry }; };
  /** Insert if absent, return what is stored. */
  commit = async (e: JournalEntry) => {
    await tick();
    this.commits++;
    this.entry ??= { ...e };
    return { ...this.entry };
  };
}
const tick = () => new Promise<void>((r) => setImmediate(r));

const request = (p: WithdrawParams, store: Store, extra: Partial<SignWithdrawInput> = {}): SignWithdrawInput => ({
  sk: vault.sk, pub: vault.pub, vaultId: vault.vaultId, params: p, buffers: [], ownPayer: ME,
  readJournal: store.read, commit: store.commit, ...extra,
});
const decide = (p: WithdrawParams, buffers: ChainBuffer[], journal: JournalEntry | JournalEntry[] | null = null, ownPayer: string | null = ME) =>
  decideSigning({ sk: vault.sk, pub: vault.pub, vaultId: vault.vaultId, params: p, buffers, journal, ownPayer });

describe('decideSigning', () => {
  it('signs when there is nothing', () => expect(decide(P, [])).toEqual({ kind: 'sign' }));

  it('the journal wins: same resumes, different refuses and shows what is pending', () => {
    const j = journalEntry(vault.vaultId, P, 5);
    expect(decide(P, [], j)).toEqual({ kind: 'resume', buffer: null });
    const mine = buffer(P, ME, 0);
    expect(decide(P, [buffer(P, STRANGER, 900, realSig(P)), mine], j)).toEqual({ kind: 'resume', buffer: mine });
    const r = decide(Q, [], [journalEntry(h('other vault'), Q), j]);
    expect(r.kind).toBe('refuse');
    if (r.kind === 'refuse') {
      const { vaultId: _v, at: _a, ...pending } = j;
      expect(r.pending).toEqual(pending);
    }
    expect(decide(P, [], journalEntry(h('other vault'), Q)).kind).toBe('sign');
    expect(decide(P, [], { ...j, digest: 'broken' }).kind).toBe('refuse');
    expect(decide(P, [], { ...j, vaultId: j.vaultId.toUpperCase(), digest: j.digest.toUpperCase() }).kind).toBe('resume');
  });

  it.each([64, 65, 900, 2175, 2176])('a genuine buffer with %i bytes counts, whoever opened it', (w) => {
    for (const payer of [ME, STRANGER]) {
      expect(decide(P, [buffer(P, payer, w, realSig(P))]).kind).toBe('resume');
      expect(decide(Q, [buffer(P, payer, w, realSig(P))]).kind).toBe('refuse');
    }
  });

  it('our own unfilled buffer is intent, a stranger’s is noise', () => {
    for (const w of [0, 1, 63]) {
      const junk = new Uint8Array(2176).fill(7);
      expect(decide(P, [buffer(P, ME, w, junk)]).kind).toBe('resume');
      expect(decide(Q, [buffer(P, ME, w, junk)]).kind).toBe('refuse');
      expect(decide(Q, [buffer(P, STRANGER, w, junk)]).kind).toBe('sign');
      expect(decide(Q, [buffer(P, ME, w, junk)], null, null).kind).toBe('sign');
    }
  });

  it('strangers cannot freeze a fresh vault, with any number of buffers', () => {
    const r = rng(7);
    const noise = Array.from({ length: 200 }, (_, i) => {
      const junk = Uint8Array.from({ length: 2176 }, () => r.int(256));
      return buffer(params(100 + i), STRANGER, r.int(2177), r.int(2) ? junk : undefined);
    });
    noise.push(buffer(Q, ME, 2176, new Uint8Array(2176).fill(1))); // own wallet, but not our signature
    expect(decide(P, noise)).toEqual({ kind: 'sign' });
  });

  /** What a stranger can do with a published signature of `from`: parameters that share the first `n` digits or are above them. */
  function forge(from: WithdrawParams, chains: number): { p: WithdrawParams; sig: Uint8Array } {
    const want = wotsDigits(withdrawDigest(from));
    for (let i = 0; ; i++) {
      const p = { ...params(0), recipient: h(`thief${i}`) };
      const d = wotsDigits(withdrawDigest(p));
      if (want.slice(0, chains).every((x, k) => d[k] >= x)) {
        // Same bytes the stranger gets by walking the published chains forward.
        return { p, sig: realSig(p) };
      }
    }
  }

  it('a forged prefix cannot displace the real buffer once the journal is lost', () => {
    const f = forge(P, 6);
    const fake = buffer(f.p, STRANGER, 32 + 6 * 32, f.sig);
    for (const real of [buffer(P, ME, 900, realSig(P)), buffer(P, STRANGER, 2176, realSig(P))]) {
      for (const list of [[fake, real], [real, fake]]) {
        expect(decide(P, list).kind).toBe('resume');
        const r = decide(f.p, list);
        expect(r.kind === 'refuse' && r.pending.digest).toBe(id(P));
        expect(decide(Q, list).kind).toBe('refuse');
      }
    }
    expect(decide(P, [fake], journalEntry(vault.vaultId, P)).kind).toBe('resume');
  });

  it('two kinds of weak evidence that disagree refuse both', () => {
    const list = [buffer(P, STRANGER, 900, realSig(P)), buffer(Q, ME, 0)];
    expect(decide(P, list).kind).toBe('refuse');
    expect(decide(Q, list).kind).toBe('refuse');
  });

  it('refuses when our pub is public but nothing matches (broken data, or a wrong vaultPda)', () => {
    expect(decide(P, [buffer(P, STRANGER, 900, flip(realSig(P), 40))]).kind).toBe('refuse');
    expect(decide({ ...Q, vaultPda: h('wrong pda') }, [buffer(P, STRANGER, 900, realSig(P))]).kind).toBe('refuse');
    expect(decide({ ...P, programId: h('wrong program') }, [buffer(P, ME, 2176, realSig(P))]).kind).toBe('refuse');
  });

  it('a complete signature for something else beats the journal', () => {
    expect(decide(P, [buffer(Q, STRANGER, 2176, realSig(Q))], journalEntry(vault.vaultId, P)).kind).toBe('refuse');
  });

  it('a decoding bug throws, it is not read as noise', () => {
    const b = buffer(Q, STRANGER, 900, realSig(Q));
    expect(() => decide(P, [{ ...b, sig: b.sig.slice(0, 900) }])).toThrow();
    for (const written of [-1, 1.5, 2177, NaN]) expect(() => decide(P, [{ ...b, written }])).toThrow();
  });

  it('wrong secrets and the same vault as next are rejected', () => {
    expect(() => decideSigning({ ...vault, sk: h('x'), params: P, buffers: [], journal: null, ownPayer: ME })).toThrow(/secrets/);
    expect(() => decide({ ...P, nextVaultId: vault.vaultId }, [])).toThrow(/new vault/);
  });

  it('every result except the decision itself stays inside', () => {
    const r = JSON.stringify(decide(Q, [buffer(P, ME, 900, realSig(P))]).kind);
    expect(r).toBe('"refuse"');
    const full = decide(Q, [buffer(P, ME, 0)]);
    expect(Object.keys(full).sort()).toEqual(['kind', 'pending', 'reason']);
  });
});

describe('signWithdraw', () => {
  it('signs, after the journal entry is stored, and reports 67 chains', async () => {
    const store = new Store();
    const chains: number[] = [];
    let journalAtFirstChain: JournalEntry | null = null;
    const s = await signWithdraw(request(P, store, {
      digest: withdrawDigest(P),
      onProgress: async (p) => { journalAtFirstChain ??= store.entry; chains.push(p.chain); await tick(); },
    }));
    expect(journalAtFirstChain!.digest).toBe(id(P));
    expect(chains).toEqual(Array.from({ length: 67 }, (_, i) => i));
    expect(wotsVerify(s.signature, withdrawDigest(P), vault.vaultId)).toBe(true);
    expect(s.decision).toEqual({ kind: 'sign' });
    expect(s.entry).toEqual(store.entry);
    expect(vault.sk).toEqual(vaultSecrets(entropy, 0).sk); // the caller's secret is untouched

    const again = await signWithdraw(request(P, store));
    expect(again.decision.kind).toBe('resume');
    expect(toHex(again.signature)).toBe(toHex(s.signature));
    await expect(signWithdraw(request(Q, store))).rejects.toBeInstanceOf(SigningRefused);
  });

  it('rejects wrong secrets, a wrong digest, the same next vault and bad amounts before writing', async () => {
    const store = new Store();
    await expect(signWithdraw(request(P, store, { sk: h('x') }))).rejects.toThrow(/secrets/);
    await expect(signWithdraw(request(P, store, { vaultId: next }))).rejects.toThrow(/secrets/);
    await expect(signWithdraw(request(P, store, { digest: withdrawDigest(Q) }))).rejects.toThrow(/digest/);
    await expect(signWithdraw(request({ ...P, nextVaultId: vault.vaultId }, store))).rejects.toThrow(/new vault/);
    await expect(signWithdraw(request({ ...P, amount: 1n << 64n }, store))).rejects.toThrow();
    expect(store.commits).toBe(0);
  });

  it('no signature without a durable journal entry', async () => {
    const fail = async () => { throw new Error('disk full'); };
    const bad: Partial<SignWithdrawInput>[] = [
      { commit: fail }, { readJournal: fail }, { commit: async () => undefined as any },
      { commit: async (e) => e, readJournal: async () => null },
      { commit: async () => journalEntry(h('other'), P) },
      { readJournal: async () => journalEntry(h('other'), P) },
    ];
    for (const b of bad) {
      const chains: number[] = [];
      await expect(signWithdraw(request(P, new Store(), { ...b, onProgress: (p) => { chains.push(p.chain); } }))).rejects.toBeInstanceOf(JournalError);
      expect(chains).toEqual([]);
    }
    // Nothing left the signer, so the vault is still free.
    expect((await signWithdraw(request(Q, new Store()))).decision.kind).toBe('sign');
  });

  it('changing the inputs during commit does not change what is signed', async () => {
    const store = new Store();
    const p = { ...P, recipient: P.recipient.slice() };
    const pub = vault.pub.slice();
    const input = request(p, store, { pub });
    const commit = store.commit;
    input.commit = async (e) => {
      const r = await commit(e);
      p.recipient.set(Q.recipient);
      p.amount = Q.amount;
      pub.fill(0);
      input.params = Q;
      return r;
    };
    const s = await signWithdraw(input);
    expect(toHex(s.digest)).toBe(id(P));
    expect(wotsVerify(s.signature, withdrawDigest(P), vault.vaultId)).toBe(true);
    expect(wotsVerify(s.signature, withdrawDigest(Q), vault.vaultId)).toBe(false);
  });

  it('concurrent calls for different withdrawals: one wins', async () => {
    const store = new Store();
    const results = await Promise.allSettled([P, Q, params(3), P, Q].map((p) => signWithdraw(request(p, store))));
    const ok = results.filter((r) => r.status === 'fulfilled').map((r) => toHex((r as any).value.digest));
    expect([...new Set(ok)]).toEqual([id(P)]);
    expect(ok).toHaveLength(2);
    for (const r of results) if (r.status === 'rejected') expect(r.reason).toBeInstanceOf(SigningRefused);
  });

  it('changing the inputs while the journal is read does not split the journal from the signature', async () => {
    const store = new Store();
    const p = { ...P, recipient: P.recipient.slice() };
    const s = await signWithdraw(request(p, store, {
      readJournal: async () => { p.recipient.set(Q.recipient); p.amount = Q.amount; return store.read(); },
    }));
    expect(toHex(s.digest)).toBe(id(P));
    expect(store.entry!.digest).toBe(id(P));
  });

  it('commit reports an older entry: refused, even if the read afterwards looks fine', async () => {
    let reads = 0;
    const older = journalEntry(vault.vaultId, Q);
    await expect(signWithdraw(request(P, new Store(), {
      commit: async () => older,
      readJournal: async () => (reads++ === 0 ? null : journalEntry(vault.vaultId, P)),
    }))).rejects.toBeInstanceOf(SigningRefused);
  });

  it('two calls at once, each with its own empty journal: one wins', async () => {
    const results = await Promise.allSettled([signWithdraw(request(P, new Store())), signWithdraw(request(Q, new Store()))]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  });

  it('two tabs (separate memory, shared journal): one wins', async () => {
    for (let i = 0; i < 20; i++) {
      restart();
      const store = new Store();
      const a = signWithdraw(request(P, store));
      restart();
      const b = signWithdraw(request(Q, store));
      const results = await Promise.allSettled([a, b]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    }
  });

  it('crash between commit and send: the same withdrawal continues, another is refused', async () => {
    const store = new Store();
    await expect(signWithdraw(request(P, store, { onProgress: () => { throw new Error('crash'); } }))).rejects.toThrow('crash');
    restart();
    await expect(signWithdraw(request(Q, store))).rejects.toBeInstanceOf(SigningRefused);
    expect((await signWithdraw(request(P, store))).decision.kind).toBe('resume');
  });

  it('journal lost while the page is open: memory still refuses', async () => {
    const store = new Store();
    await signWithdraw(request(P, store));
    store.entry = null;
    await expect(signWithdraw(request(Q, store))).rejects.toBeInstanceOf(SigningRefused);
    expect((await signWithdraw(request(P, store))).decision.kind).toBe('resume');
    expect(store.entry!.digest).toBe(id(P));
  });

  it('journal and memory lost: the buffer opened before signing still refuses', async () => {
    const store = new Store();
    await signWithdraw(request(P, store, { buffers: [buffer(P, ME, 0)] }));
    restart();
    await expect(signWithdraw(request(Q, new Store(), { buffers: [buffer(P, ME, 0)] }))).rejects.toBeInstanceOf(SigningRefused);
  });

  it('KNOWN LIMIT: journal and memory lost and nothing on chain, then a second signature cannot be stopped', async () => {
    await signWithdraw(request(P, new Store()));
    restart();
    expect((await signWithdraw(request(Q, new Store()))).decision.kind).toBe('sign');
  });
});

describe('random sequences never release two digests', () => {
  /**
   * The model keeps the one rule the app must keep: open our own buffer on chain before signing, with the
   * same wallet, and do not cancel it. Everything else is random: calls at once, page reloads, lost
   * journals, failed writes, crashes, partial writes, and strangers who copy what is public.
   */
  async function run(seed: number, steps: number): Promise<number> {
    restart();
    const r = rng(seed);
    const released = new Set<string>();
    let chain: ChainBuffer[] = [];
    let store = new Store();
    let publicBytes: { p: WithdrawParams; written: number } | null = null;
    const running: Promise<unknown>[] = [];

    const attempt = (p: WithdrawParams) => {
      const s = store;
      const crash = r.next() < 0.15;
      const failWrite = r.next() < 0.1;
      running.push((async () => {
        const base = { sk: vault.sk, pub: vault.pub, vaultId: vault.vaultId, params: p, ownPayer: ME };
        try {
          if (decideSigning({ ...base, buffers: chain, journal: await s.read() }).kind === 'refuse') return;
          if (!chain.some((b) => b.payer === ME && toHex(b.recipient) === toHex(p.recipient))) {
            chain = [...chain, buffer(p, ME, 0)];
          }
          await tick();
          const out = await signWithdraw({
            ...base, buffers: chain, readJournal: s.read,
            commit: failWrite ? async (e) => { await s.commit(e); throw new Error('write failed late'); } : s.commit,
            onProgress: crash ? () => { throw new Error('crash'); } : undefined,
          });
          released.add(toHex(out.digest));
          if (!wotsVerify(out.signature, out.digest, vault.vaultId)) throw new Error('bad signature');
          const written = r.pick([0, 32, 64, 500, 900, 2176]);
          chain = chain.map((b) => (b.payer === ME && toHex(b.recipient) === toHex(p.recipient) && written > b.written
            ? { ...buffer(p, ME, written, out.signature), address: b.address } : b));
          if (written > 0) publicBytes = { p, written };
        } catch (e) {
          const expected = e instanceof SigningRefused || e instanceof JournalError || (e as Error).message === 'crash';
          if (!expected) throw e;
        }
      })());
    };

    for (let i = 0; i < steps; i++) {
      const x = r.next();
      if (x < 0.4) attempt(params(r.next() < 0.75 ? 0 : r.int(4)));
      else if (x < 0.5) { attempt(params(r.int(4))); attempt(params(r.int(4))); }
      else if (x < 0.6) await Promise.all(running.splice(0));
      else if (x < 0.7) { await Promise.all(running.splice(0)); restart(); }
      else if (x < 0.78) { await Promise.all(running.splice(0)); store = new Store(); }
      else if (x < 0.84) { await Promise.all(running.splice(0)); store = new Store(); restart(); }
      else if (x < 0.9) chain = [...chain, buffer(params(r.int(4)), STRANGER, r.int(2177), Uint8Array.from({ length: 2176 }, () => r.int(256)))];
      else if (publicBytes) {
        // A stranger copies a part of what is public, into a buffer for any parameters.
        const { p, written } = publicBytes as { p: WithdrawParams; written: number };
        chain = [...chain, buffer(r.next() < 0.5 ? p : params(r.int(6)), STRANGER, r.int(written + 1), realSig(p))];
      } else await tick();
    }
    await Promise.all(running);
    expect(released.size, `seed ${seed}`).toBeLessThanOrEqual(1);
    return released.size;
  }

  it('300 random sequences', async () => {
    let signedRuns = 0;
    for (let seed = 1; seed <= 300; seed++) signedRuns += await run(seed, 25);
    expect(signedRuns).toBeGreaterThan(150); // the test is worth nothing if nothing is ever signed
  });

  it('300 random sequences in one page, with the journal deleted at any moment and no buffer opened first', async () => {
    let signedRuns = 0;
    for (let seed = 1; seed <= 300; seed++) {
      restart();
      const r = rng(1000 + seed);
      const released = new Set<string>();
      const store = new Store();
      const running: Promise<unknown>[] = [];
      for (let i = 0; i < 15; i++) {
        if (r.next() < 0.6) {
          running.push(signWithdraw(request(params(r.int(4)), store)).then((s) => { released.add(toHex(s.digest)); }, (e) => {
            if (!(e instanceof SigningRefused || e instanceof JournalError)) throw e;
          }));
        } else if (r.next() < 0.5) store.entry = null;
        else await tick();
      }
      await Promise.all(running);
      expect(released.size, `seed ${seed}`).toBeLessThanOrEqual(1);
      signedRuns += released.size;
    }
    expect(signedRuns).toBeGreaterThan(200);
  });
});
