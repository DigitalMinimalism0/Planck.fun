# Design direction

Earlier designs are in the git history. The first one has the tag `first-design`.

## The look
**One cobalt, printed in pixels.** Photographs of hands and light, turned into a grid of cobalt cells, on a white and
lavender mosaic.

- Colours: cobalt `#1B1FB0`, mid `#6870E8`, pale `#F0F1FF`, page `#F2F3FE`, white cards with a 1 px border, ink `#0C0E2B`.
  Green and red mean up and down, amber means a warning. Nothing else has a colour.
- Type: Inter Tight for everything people read. Geist Mono for numbers, buttons and the menu. Capitals only on buttons
  and in the menu, never widely spaced.
- Pictures: greyscale sources in `apps/web/art`, turned into prints by `python apps/web/art/make.py`. The same script
  makes the mosaic, the icons and the mark. One cell of a print is 3 px. Prints are shown 1:1 where the layout allows.
- The hero is a live WebGL print, 420 px high so that the board starts on the first screen. Without WebGL, without a
  graphics chip, or with reduced motion, it is the still picture.
- The mark is a P made of squares. One square leaves its corner.
- The strip of cells on every coin is drawn from the digest that was signed.
- Corners 4 to 8 px. Soft shadows only under cards. No gradients on buttons, no glow.

## Use comes first
- The column is 1120 px wide at most. The launch page is 1000 px. Nothing runs from edge to edge.
- The board sits right under the hero. Cards are dense: picture, name, pair, market cap, progress.
- The chain is the first choice on the launch page. The last one used is kept. A coin shows its chain as a small round
  icon, the same one everywhere. Only these icons and pair icons bring in other colours.
- Launching is one page and one button. A connected wallet is enough. The signature is made while the form is filled in.
- The vault key appears only in the Vault, or when somebody chooses to lock a first buy.
- Plain words: Launch, My coins, Vault, Verify. Errors say what happened and what to do.

## Most visitors never connect a wallet
Every page must show what it is for before any wallet is asked for.

- Home: a strip under the hero with the totals and the newest trade, then the board. A signed coin has a small check
  after its name. Below the board, "Every coin here is signed" lets people type a name and watch the cells change.
- Coin page: trade box and chart first, then the proof ("Quantum signature") beside them. On a phone the order is
  trade, chart, progress, numbers, proof, trades, about.
- Watching a coin needs no wallet. The star is on every card and coin page. The list lives in the browser and shows on
  the board (the star filter) and on My coins.
- A shared coin has its own picture: cobalt, the coin's image, name, market cap and the strip of its signature.
- Launch: before a wallet is connected the browser makes a trial signature and says how long it took.
- Vault and Verify start with a worked example, not with a form.
- Dialogs close with the cross, with Escape and with a click outside.

## Always
- `prefers-reduced-motion`: static but complete. Text contrast at least 4.5:1.
- Lighthouse on a phone: 90 or more for performance and accessibility on every page.
