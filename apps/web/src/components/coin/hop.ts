/** The coin picture travels from its card to the head of the coin page. Nothing waits for it: if the rectangle is old or missing, nothing moves. */
let from: { mint: string; r: DOMRect; at: number } | null = null;
export const leaveFrom = (mint: string, el: Element | null) => { if (el) from = { mint, r: el.getBoundingClientRect(), at: performance.now() }; };
export const arriveAt = (mint: string) => { const f = from; from = null; return f && f.mint === mint && performance.now() - f.at < 6000 ? f.r : null; };
