/** How the vault works, in four steps. No client code, so the page shell can use it too. */
export function HowSteps() {
  return (
    <ol className="three">
      <li><span><b>Make your vault key</b>It comes from 24 secret words. Write them down.</span></li>
      <li><span><b>Put money in</b>Send SOL or tokens to your vault address.</span></li>
      <li><span><b>Take money out</b>Your vault key signs. Your wallet only pays the small network fee.</span></li>
      <li><span><b>Get a new vault</b>A vault works for one withdrawal. The site then gives you a new one, with a new address.</span></li>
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
