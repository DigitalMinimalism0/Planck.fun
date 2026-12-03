'use client';
import type { SpectralLine } from '@planck/crypto';
import { signaturePainter } from './paint/signature';
import { useLive, usePainter } from './react';

/** Lines are computed on the server (or lazily on /emit), so this file never pulls in the crypto package. */
export function SpectralSignature({ digest, lines, scale, quiet, label }: { digest: string; lines: SpectralLine[]; scale?: boolean; quiet?: boolean; label?: string }) {
  const live = useLive({ digest, lines, scale, quiet });
  const ref = usePainter(() => signaturePainter(() => live.current));
  return <canvas ref={ref} role="img" aria-label={label ?? `Spectral signature: ${lines.length} emission lines drawn from digest ${digest.slice(0, 12)}`} />;
}
