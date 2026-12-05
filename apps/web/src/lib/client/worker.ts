'use client';
import { createPlanckWorker, type PlanckWorker, type WorkerLike } from '@planck/crypto/worker-client';

const make = () => createPlanckWorker(
  () => new Worker(new URL('./planck.worker.ts', import.meta.url), { type: 'module' }) as unknown as WorkerLike,
);
let w: PlanckWorker | undefined, d: PlanckWorker | undefined;
export const planckWorker = () => (w ??= make());
/** Signs a coin while its form is still open. It is stopped whenever the form changes, so it shares its thread with nothing else. */
export const draftWorker = () => (d ??= make());
