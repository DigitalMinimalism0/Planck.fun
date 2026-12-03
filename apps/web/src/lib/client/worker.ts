'use client';
import { createPlanckWorker, type PlanckWorker, type WorkerLike } from '@planck/crypto/worker-client';

let w: PlanckWorker | undefined;
export const planckWorker = () => (w ??= createPlanckWorker(
  () => new Worker(new URL('./planck.worker.ts', import.meta.url), { type: 'module' }) as unknown as WorkerLike,
));
