/**
 * Bonding progress as the ladder of a harmonic oscillator: equal rungs, E = n·hν, nothing in between.
 * Plain SVG, so the plates on the home page need no script for it.
 */
export function EnergyLevels({ progress, graduated, rungs = 10, width = 46, height = 92, labels = false }: { progress: number | null; graduated: boolean; rungs?: number; width?: number; height?: number; labels?: boolean }) {
  const n = graduated ? rungs : Math.min(rungs - 1, Math.floor((progress ?? 0) * rungs)), pad = 6, left = labels ? 34 : 0;
  const y = (k: number) => Math.round((height - pad - ((height - pad * 2) * k) / rungs) * 2) / 2 + 0.25;
  const x0 = left, x1 = left + (width - left), cx = (x0 + x1) / 2;
  const text = progress === null ? 'Bonding progress could not be read' : graduated ? 'Graduated: the top level' : `Bonding progress: level ${n} of ${rungs}, ${Math.round(progress * 100)} percent`;
  return (
    <svg className="lv" viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="img" aria-label={text} style={{ overflow: 'visible' }}>
      {Array.from({ length: rungs + 1 }, (_, k) => (
        <g key={k}>
          <line x1={x0} x2={x1} y1={y(k)} y2={y(k)} stroke="currentColor" strokeWidth={k <= n && progress !== null ? 1.6 : 0.6} opacity={k <= n && progress !== null ? 1 : 0.5} strokeDasharray={progress === null ? '2 3' : undefined} />
          {k === rungs && <line x1={x0} x2={x1} y1={y(k) - 3} y2={y(k) - 3} stroke="currentColor" strokeWidth={0.6} opacity={0.7} />}
          {labels && <text x={x0 - 10} y={y(k) + 4} fontSize="12" textAnchor="end" fill="currentColor" fontFamily="var(--mono)" opacity={k === n ? 1 : 0.75}>{k}</text>}
        </g>
      ))}
      {progress !== null && <>
        {n > 0 && <path d={`M${cx} ${y(n - 1)}V${y(n) + 7}`} stroke="var(--oxide)" strokeWidth="1.1" fill="none" />}
        <circle cx={cx} cy={y(n)} r={labels ? 6 : 3.6} fill={graduated ? 'currentColor' : 'var(--oxide)'} />
      </>}
    </svg>
  );
}
