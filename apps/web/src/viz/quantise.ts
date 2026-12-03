/** Re-draw a word in whole squares, aligned with the real text beneath it. */
export function quantiseWord(canvas: HTMLCanvasElement, el: HTMLElement, text: string, cell: number) {
  const cs = getComputedStyle(el), fs = parseFloat(cs.fontSize), W = el.offsetWidth, L = el.offsetHeight, pad = Math.ceil(fs * 0.32), dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = W + pad * 2, h = L + pad * 2;
  canvas.style.cssText = `left:${-pad}px;top:${-pad}px;width:${w}px;height:${h}px`;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const off = document.createElement('canvas'); off.width = w; off.height = h;
  const o = off.getContext('2d', { willReadFrequently: true })!;
  o.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  (o as unknown as { letterSpacing: string }).letterSpacing = cs.letterSpacing;
  const m = o.measureText(text), asc = m.fontBoundingBoxAscent, des = m.fontBoundingBoxDescent;
  o.fillStyle = '#000'; o.textBaseline = 'alphabetic'; o.fillText(text, pad, pad + (L - (asc + des)) / 2 + asc);
  const d = o.getImageData(0, 0, w, h).data, c = canvas.getContext('2d')!;
  c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h); c.fillStyle = cs.getPropertyValue('--quantum-ink').trim() || '#17140F';
  const s = Math.max(1, Math.floor(cell / 5));
  for (let y = 0; y < h; y += cell) for (let x = 0; x < w; x += cell) {
    let sum = 0, n = 0;
    for (let yy = y; yy < Math.min(h, y + cell); yy += s) for (let xx = x; xx < Math.min(w, x + cell); xx += s) { sum += d[(yy * w + xx) * 4 + 3]; n++; }
    if (n && sum / n > 108) c.fillRect(x, y, cell, cell);
  }
}
