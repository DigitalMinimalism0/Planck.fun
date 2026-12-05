import type { Bytes, SealedKey, SlhKeys, WorkerProgress } from './types';

/** What the worker can do. wots signing is fast and stays with signWithdraw on the main thread. */
export interface WorkerOps {
  slhKeygen: { args: { entropy: Bytes }; result: SlhKeys };
  slhSign: { args: { message: Bytes; secretKey: Bytes }; result: Bytes };
  slhVerify: { args: { sig: Bytes; message: Bytes; publicKey: Bytes }; result: boolean };
  mine: { args: { commit: Bytes; deployer: Bytes; initCodeHash: Bytes; suffix: string }; result: { salt: Bytes; address: Bytes; tries: number } };
  seal: { args: { entropy: Bytes; password: string }; result: SealedKey };
  open: { args: { sealed: SealedKey; password: string }; result: Bytes };
}
export type WorkerOp = keyof WorkerOps;

export type WorkerRequest = { [K in WorkerOp]: { id: number; op: K; args: WorkerOps[K]['args'] } }[WorkerOp];

export type WorkerResponse =
  | { id: number; ok: true; result: WorkerOps[WorkerOp]['result']; ms: number }
  | { id: number; ok: false; error: { code: string; message: string } };

export type { WorkerProgress };
