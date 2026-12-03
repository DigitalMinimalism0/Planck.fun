import { Ink } from '@/components/ui/Art';

const STEPS: [string, string][] = [
  ['Describe it', 'Pick an image, a name and a ticker. You see your coin as you type.'],
  ['Choose a first buy', 'Optional. The tokens you buy can go straight into your vault, where everyone can see them.'],
  ['Sign and launch', 'Your quantum key signs the coin, your wallet approves it, and it is live on pump.fun.'],
];

export function HowFigures({ as: H = 'h3', eager }: { as?: 'h2' | 'h3'; eager?: boolean }) {
  return <ol className="how" style={{ padding: 0, margin: 0 }}>{STEPS.map(([t, p], i) => <li key={t}><div className="fig"><Ink n={`step-${i + 1}`} w={560} h={560} eager={eager && i === 0} /></div><H>{i + 1}. {t}</H><p>{p}</p></li>)}</ol>;
}
