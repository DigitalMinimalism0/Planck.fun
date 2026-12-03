/** Colour of light. Wavelengths in nanometres. */
export function wavelengthToRGB(nm: number): [number, number, number] {
  let r = 0, g = 0, b = 0;
  if (nm >= 380 && nm < 440) { r = (440 - nm) / 60; b = 1; }
  else if (nm >= 440 && nm < 490) { g = (nm - 440) / 50; b = 1; }
  else if (nm >= 490 && nm < 510) { g = 1; b = (510 - nm) / 20; }
  else if (nm >= 510 && nm < 580) { r = (nm - 510) / 70; g = 1; }
  else if (nm >= 580 && nm < 645) { r = 1; g = (645 - nm) / 65; }
  else if (nm >= 645 && nm <= 780) { r = 1; }
  let k = 0;
  if (nm >= 380 && nm < 420) k = 0.3 + (0.7 * (nm - 380)) / 40;
  else if (nm >= 420 && nm <= 700) k = 1;
  else if (nm > 700 && nm <= 780) k = 0.3 + (0.7 * (780 - nm)) / 80;
  const c = (v: number) => Math.round(255 * Math.pow(v * k, 0.8));
  return [c(r), c(g), c(b)];
}
export const rgb = (nm: number, a = 1) => { const [r, g, b] = wavelengthToRGB(nm); return `rgba(${r},${g},${b},${a})`; };

const HC_K = 1.438776877e7; // hc/k in nm·K
/** Planck's law, relative. The 2hc² factor is dropped because every figure is scaled. */
export const planck = (nm: number, T: number) => 1 / (Math.pow(nm / 1000, 5) * (Math.exp(HC_K / (nm * T)) - 1));
/** Rayleigh–Jeans limit in the same units. */
export const rayleighJeans = (nm: number, T: number) => (nm * T) / HC_K / Math.pow(nm / 1000, 5);
export const wienPeak = (T: number) => 2.897771955e6 / T;

/** 24 h emissions set the resting temperature of Fig. 1. */
export const temperatureOf = (emitted24h: number) => Math.round(Math.min(8200, 3200 + 900 * Math.log2(1 + Math.max(0, emitted24h) / 4)));
/** Vault balance sets the colour temperature of the cavity. */
export const cavityTemperature = (sol: number) => Math.min(9000, 1700 + 1500 * Math.log10(1 + Math.max(0, sol) * 20));

/** Approximate colour of a black body, for strokes on dark ground. */
export function blackbodyRGB(T: number): [number, number, number] {
  let r = 0, g = 0, b = 0;
  for (let nm = 380; nm <= 780; nm += 10) { const p = planck(nm, T), c = wavelengthToRGB(nm); r += c[0] * p; g += c[1] * p; b += c[2] * p; }
  const m = Math.max(r, g, b) || 1;
  return [Math.round((255 * r) / m), Math.round((255 * g) / m), Math.round((255 * b) / m)];
}
