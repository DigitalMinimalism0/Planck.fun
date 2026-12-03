import { fieldLines, type Charge } from './paint/field-lines';

/** Server-rendered ornament. Oxide lines between two charges, drawn by a slightly unsteady hand. */
export function FieldLines({ charges = [{ x: 190, y: 200, q: 1 }, { x: 410, y: 200, q: -1 }], width = 600, height = 400, perCharge = 22, seed = 7, color = 'var(--oxide)', bodies = true, className }: {
  charges?: Charge[]; width?: number; height?: number; perCharge?: number; seed?: number; color?: string; bodies?: boolean; className?: string;
}) {
  const lines = fieldLines(charges, { box: [0, 0, width, height], perCharge, seed });
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className={className} aria-hidden="true" style={{ width: '100%', height: 'auto', overflow: 'hidden', display: 'block' }}>
      <g fill="none" stroke={color} strokeWidth="1.15" strokeLinejoin="round">{lines.map((l, i) => <path key={i} d={l.d} />)}</g>
      <g fill={color}>{lines.map((l, i) => l.arrow && <path key={i} d="M4.6 0 -4.2 -3 -2.2 0 -4.2 3Z" transform={`translate(${l.arrow.x.toFixed(1)} ${l.arrow.y.toFixed(1)}) rotate(${l.arrow.a.toFixed(1)})`} />)}</g>
      {bodies && charges.map((c, i) => (
        <g key={i}>
          <circle cx={c.x} cy={c.y} r="9" fill="var(--ink)" />
          <path d={c.q > 0 ? `M${c.x - 4} ${c.y}h8M${c.x} ${c.y - 4}v8` : `M${c.x - 4} ${c.y}h8`} stroke="var(--paper)" strokeWidth="1.3" />
        </g>
      ))}
    </svg>
  );
}
