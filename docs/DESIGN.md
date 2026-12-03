# Design direction

References: `design-references/`. The first design is kept under the git tag `first-design`.

## The look
**Grainy photographs of quantum objects, hairlines, and very large quiet serif type, printed on cool silver paper.**

- Paper `#DEE2E6` with a real paper texture and moving film grain. Ink `#0B0D12`. One accent: electric blue `#0F3FE0`.
- Black panels (`#08090C`) hold the spectrum colours. One cobalt halftone poster closes the home page and is the link picture.
- Type: Instrument Serif for headings, coin names and big numbers. Host Grotesk for everything people read or press.
  JetBrains Mono for addresses.
- Pictures are black ink multiplied onto the paper: wave rings (home), cavity (vault), three steps, electron cloud (404).
  Nine dot drawings serve as icons. All are made by `pnpm assets:gen`, with the prompts in `scripts/gen-assets.ts`.
- Coin images are redrawn as halftone dots. The real image appears on hover.
- Square corners, 1 px lines, double rules. No shadows, no gradient buttons, no glow.
- No widely spaced capital labels in corners.

## Use comes first
- It is a launchpad for everybody. Clear sections: Coins, Vault, Verify, How it works, and one button "Launch a coin".
- Plain words. "Quantum key", not "Planck key"; "Verify", not "Measure". Physics words live in pictures, not in buttons.
- One thing at a time: launching has three steps, the key has three steps.
- Every screen says what to do next. Errors say what happened and what to do.

## Always
- `prefers-reduced-motion`: static but complete. Text contrast at least 4.5:1.
- Lighthouse on a phone: 90 or more for performance and accessibility on every page.
