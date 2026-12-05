import { BadSealedKey, PlanckError, WorkerStopped, WorkerTimeout, WrongPassword } from './errors';
import type { WorkerOp, WorkerOps, WorkerRequest, WorkerResponse } from './protocol';
import type { Bytes, SealedKey, SlhKeys, WorkerProgress } from './types';

/** The part of Worker that is used, so tests and Node can pass something else. */
export interface WorkerLike {
  onmessage: ((e: MessageEvent) => void) | null;
  onerror: ((e: ErrorEvent) => void) | null;
  onmessageerror: ((e: MessageEvent) => void) | null;
  postMessage(message: unknown): void;
  terminate(): void;
}

export type OnProgress = (p: WorkerProgress) => void;

export interface PlanckWorker {
  slhKeygen(entropy: Bytes, onProgress?: OnProgress): Promise<SlhKeys>;
  slhSign(message: Bytes, secretKey: Bytes, onProgress?: OnProgress): Promise<Bytes>;
  slhVerify(sig: Bytes, message: Bytes, publicKey: Bytes): Promise<boolean>;
  /** Finds a salt whose token address has the wanted ending. */
  mineSalt(o: WorkerOps['mine']['args']): Promise<WorkerOps['mine']['result']>;
  sealEntropy(entropy: Bytes, password: string): Promise<SealedKey>;
  openSealed(sealed: SealedKey, password: string): Promise<Bytes>;
  /** Stops the worker and rejects what is running. The next call starts a new worker. */
  terminate(): void;
}

/** Limits are wide: an old phone can be 20 times slower than a desktop. */
const TIMEOUT_MS: Record<WorkerOp, number> = {
  slhKeygen: 60_000, slhSign: 300_000, slhVerify: 30_000, mine: 120_000, seal: 180_000, open: 120_000,
};

/** First guess for a desktop, replaced by the real speed of this device after the first run. */
const GUESS_MS = { slhKeygen: 150, slhSign: 1_200 };
/** Signing takes about this many times as long as keygen. Used until the first signature was measured. */
const SIGN_PER_KEYGEN = GUESS_MS.slhSign / GUESS_MS.slhKeygen;
const TICK_MS = 100;

/**
 * @param factory `() => new Worker(new URL('@planck/crypto/worker', import.meta.url), { type: 'module' })`.
 *   The call has to be written in the app, so that the bundler sees it.
 */
export function createPlanckWorker(factory: () => WorkerLike, timeouts: Partial<Record<WorkerOp, number>> = {}): PlanckWorker {
  interface Job { op: WorkerOp; resolve(v: unknown): void; reject(e: Error): void; stop(): void }
  let worker: WorkerLike | null = null;
  let nextId = 1;
  const jobs = new Map<number, Job>();
  const measured: Partial<Record<WorkerOp, number>> = {};

  function kill(error: Error): void {
    const w = worker;
    worker = null;
    if (w) {
      w.onmessage = w.onerror = w.onmessageerror = null;
      w.terminate();
    }
    const open = [...jobs.values()];
    jobs.clear();
    for (const j of open) {
      j.stop();
      j.reject(error);
    }
  }

  function start(): WorkerLike {
    if (worker) return worker;
    const w = factory();
    worker = w;
    w.onmessage = (e) => {
      const res = e.data as WorkerResponse;
      const job = res && jobs.get(res.id);
      if (!job) return;
      jobs.delete(res.id);
      if (res.ok) measured[job.op] = res.ms;
      job.stop();
      if (res.ok) job.resolve(res.result);
      else job.reject(revive(res.error));
    };
    w.onerror = (e) => kill(new WorkerStopped(e?.message || 'The worker failed to load or crashed.'));
    w.onmessageerror = () => kill(new WorkerStopped('A worker message could not be read.'));
    return w;
  }

  function expectedMs(op: 'slhKeygen' | 'slhSign'): number {
    if (measured[op]) return measured[op];
    if (op === 'slhSign' && measured.slhKeygen) return measured.slhKeygen * SIGN_PER_KEYGEN;
    return GUESS_MS[op];
  }

  function call<K extends WorkerOp>(op: K, args: WorkerOps[K]['args'], onProgress?: OnProgress): Promise<WorkerOps[K]['result']> {
    return new Promise((resolve, reject) => {
      const id = nextId++;
      const ms = timeouts[op] ?? TIMEOUT_MS[op];
      const timer = setTimeout(() => kill(new WorkerTimeout(op, ms)), ms);
      let ticker: ReturnType<typeof setInterval> | undefined;
      const stage = op === 'slhKeygen' ? 'slh-keygen' : 'slh-sign';
      if (onProgress && (op === 'slhKeygen' || op === 'slhSign')) {
        // noble reports no progress inside an SLH operation, and the worker is busy while it runs. So this
        // fraction is an estimate from the elapsed time and the measured speed of this device. It slows
        // down near the end and only says 1 once the result is here.
        const t0 = performance.now();
        const expected = expectedMs(op);
        onProgress({ stage, fraction: 0 });
        ticker = setInterval(() => onProgress({ stage, fraction: estimate((performance.now() - t0) / expected) }), TICK_MS);
      }
      const stop = () => {
        clearTimeout(timer);
        clearInterval(ticker);
      };
      jobs.set(id, {
        op, stop, reject,
        resolve: (v) => {
          if (ticker !== undefined) onProgress?.({ stage, fraction: 1 });
          resolve(v as WorkerOps[K]['result']);
        },
      });
      try {
        start().postMessage({ id, op, args } as WorkerRequest);
      } catch (e) {
        jobs.delete(id);
        stop();
        reject(e instanceof Error ? e : new Error(String(e)));
      }
    });
  }

  return {
    slhKeygen: (entropy, onProgress) => call('slhKeygen', { entropy }, onProgress),
    slhSign: (message, secretKey, onProgress) => call('slhSign', { message, secretKey }, onProgress),
    slhVerify: (sig, message, publicKey) => call('slhVerify', { sig, message, publicKey }),
    mineSalt: (o) => call('mine', o),
    sealEntropy: (entropy, password) => call('seal', { entropy, password }),
    openSealed: (sealed, password) => call('open', { sealed, password }),
    terminate: () => kill(new WorkerStopped('The worker was stopped.')),
  };
}

/** Straight up to 90 %, then ever slower, never above 99 %. */
export function estimate(ratio: number): number {
  if (!(ratio > 0)) return 0;
  return ratio < 0.9 ? ratio : 0.9 + 0.09 * (1 - Math.exp(-(ratio - 0.9) * 2));
}

/** Errors lose their class on the way out of a worker. Give it back, so `instanceof WrongPassword` works. */
function revive(e: { code: string; message: string }): Error {
  if (e.code === 'WrongPassword') return new WrongPassword();
  if (e.code === 'BadSealedKey') {
    const err = new BadSealedKey('');
    err.message = e.message;
    return err;
  }
  return new PlanckError(e.code, e.message);
}
