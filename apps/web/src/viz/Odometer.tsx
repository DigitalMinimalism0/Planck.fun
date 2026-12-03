/** Mechanical digits. Plain text for assistive technology, wheels for the eye. */
export function Odometer({ value }: { value: string }) {
  const chars = value.split('');
  return (
    <span className="num">
      <span className="sr-only">{value}</span>
      <span className="odo" aria-hidden="true">
        {chars.map((c, i) => {
          const k = chars.length - i;
          if (!/\d/.test(c)) return <span key={k}>{c}</span>;
          return <span key={k}><i style={{ transform: `translateY(-${Number(c)}em)` }}>{Array.from({ length: 10 }, (_, d) => <b key={d}>{d}</b>)}</i></span>;
        })}
      </span>
    </span>
  );
}
