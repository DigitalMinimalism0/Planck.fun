/** The signed digest as a strip of 64 cells, one per hex digit. Change one letter of the coin and every cell changes. */
export function Sig({ digest, rows = 1, label = 'Strip drawn from the signed digest' }: { digest: string; rows?: 1 | 2 | 4; label?: string }) {
  const cols = 64 / rows;
  return (
    <svg className="sig" viewBox={`0 0 ${cols} ${rows}`} preserveAspectRatio="none" shapeRendering="crispEdges" role="img" aria-label={label}>
      {[...digest.padEnd(64, '0').slice(0, 64)].map((c, i) => { const v = parseInt(c, 16) || 0; return v > 1 ? <rect key={i} x={i % cols} y={Math.floor(i / cols)} width={0.86} height={rows > 1 ? 0.86 : 1} opacity={v / 15} /> : null; })}
    </svg>
  );
}

/** A picture for a coin whose image is missing: eight by eight cells, mirrored, from the digest. */
export function Pixels({ digest, label }: { digest: string; label: string }) {
  const d = digest.padEnd(64, '0');
  return (
    <svg className="pixels" viewBox="0 0 8 8" shapeRendering="crispEdges" role="img" aria-label={label} width="100%" height="100%">
      {Array.from({ length: 32 }, (_, i) => { const x = i % 4, y = Math.floor(i / 4), v = parseInt(d[i], 16) || 0; return v < 6 ? null : <g key={i} opacity={0.3 + (v / 15) * 0.7}><rect x={x} y={y} width={1} height={1} /><rect x={7 - x} y={y} width={1} height={1} /></g>; })}
    </svg>
  );
}
