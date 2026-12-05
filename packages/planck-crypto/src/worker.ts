import { slhSign, slhVerify } from './emit';
import { mineSalt } from './evm';
import { slhKeygen } from './key';
import type { WorkerRequest, WorkerResponse } from './protocol';
import { openSealed, sealEntropy } from './storage';

/** Runs one request. Exported so it can be tested without a Worker. */
export async function handleRequest(req: WorkerRequest): Promise<WorkerResponse> {
  const start = performance.now();
  try {
    const result = await run(req);
    return { id: req.id, ok: true, result, ms: performance.now() - start };
  } catch (e) {
    const code = e && typeof e === 'object' && 'code' in e ? String(e.code) : 'Error';
    return { id: req.id, ok: false, error: { code, message: e instanceof Error ? e.message : String(e) } };
  }
}

function run(req: WorkerRequest) {
  switch (req.op) {
    case 'slhKeygen': return slhKeygen(req.args.entropy);
    case 'slhSign': return slhSign(req.args.message, req.args.secretKey);
    case 'slhVerify': return slhVerify(req.args.sig, req.args.message, req.args.publicKey);
    case 'mine': return mineSalt(req.args);
    case 'seal': return sealEntropy(req.args.entropy, req.args.password);
    case 'open': return openSealed(req.args.sealed, req.args.password);
    default: throw new Error('unknown request');
  }
}

// Only listen inside a real worker. Importing this file in a page or in Node does nothing.
declare const WorkerGlobalScope: (new () => unknown) | undefined;
if (typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope) {
  const scope = globalThis as unknown as {
    onmessage: ((e: MessageEvent<WorkerRequest>) => void) | null;
    postMessage(message: WorkerResponse): void;
  };
  // One at a time, in order: argon2 is async and two runs would need 128 MiB at once.
  let queue: Promise<void> = Promise.resolve();
  scope.onmessage = (e) => {
    const req = e.data;
    if (!req || typeof req !== 'object' || typeof req.id !== 'number') return;
    queue = queue.then(async () => scope.postMessage(await handleRequest(req)));
  };
}
