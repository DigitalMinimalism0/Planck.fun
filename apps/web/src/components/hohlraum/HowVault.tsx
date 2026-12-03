import { Dot } from '@/components/ui/Art';

/** How the vault works, in four steps. No client code, so the page shell can use it too. */
export function HowSteps() {
  return (
    <ol className="three vsteps">
      <li><Dot n="key" /><span><b>1. Make your key</b>Your quantum key comes from 24 secret words. Write them down.</span></li>
      <li><Dot n="coin" /><span><b>2. Put money in</b>Send SOL or tokens to your vault address.</span></li>
      <li><Dot n="vault" /><span><b>3. Take money out</b>Your quantum key signs. Your wallet only pays the small network fee.</span></li>
      <li><Dot n="time" /><span><b>4. Get a new vault</b>A vault works for one withdrawal. The site then gives you a new one, with a new address.</span></li>
    </ol>
  );
}

export function GoodToKnow() {
  return (
    <ul className="know">
      <li>Keep your 24 words safe. If you forget your password or change browsers, only they can get your money back.</li>
      <li>Anyone who has your 24 words can take the money. Never share them.</li>
      <li>After a withdrawal, the rest of that token and all SOL move to your new vault. Other tokens wait in the old one until you press Move.</li>
      <li>Money you take out is no longer protected by the vault.</li>
      <li>Nobody runs the vault: no admin, no pause, no fee. So nobody can undo a mistake either.</li>
    </ul>
  );
}
