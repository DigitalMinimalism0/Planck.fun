'use client';
import { diffractionPainter, type DiffractionOptions } from './paint/diffraction';
import { usePainter } from './react';

/** Ornament: decorative, hidden from assistive technology. */
export function Diffraction(o: DiffractionOptions) {
  const ref = usePainter(() => diffractionPainter(o), 1);
  return <canvas ref={ref} aria-hidden="true" className="bleed" />;
}
