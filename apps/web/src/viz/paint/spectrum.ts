/**
 * Colour of light, wavelengths in nanometres. CIE 1931 colour matching (Wyman, Sloan and Shirley's fit), moved into
 * sRGB by adding white until nothing is negative, then evened out in brightness and faded at the two ends.
 */
const lobe = (x: number, m: number, l: number, r: number) => { const t = (x - m) / (x < m ? l : r); return Math.exp(-0.5 * t * t); };
function compute(at: number): [number, number, number] {
  if (at < 376 || at > 785) return [0, 0, 0];
  const nm = Math.max(428, Math.min(672, at)); // the hue stops changing at the ends, only the brightness falls
  const X = 1.056 * lobe(nm, 599.8, 37.9, 31) + 0.362 * lobe(nm, 442, 16, 26.7) - 0.065 * lobe(nm, 501.1, 20.4, 26.2);
  const Y = 0.821 * lobe(nm, 568.8, 46.9, 40.5) + 0.286 * lobe(nm, 530.9, 16.3, 31.1);
  const Z = 1.217 * lobe(nm, 437, 11.8, 36) + 0.681 * lobe(nm, 459, 26, 13.8);
  let r = 3.2406 * X - 1.5372 * Y - 0.4986 * Z, g = -0.9689 * X + 1.8758 * Y + 0.0415 * Z, b = 0.0557 * X - 0.204 * Y + 1.057 * Z;
  const lift = -Math.min(0, r, g, b) * (nm < 490 ? 0.85 : nm < 565 ? 0.62 : Math.max(0.06, 0.62 - (nm - 565) / 70)); r = Math.max(0, r + lift); g = Math.max(0, g + lift); b = Math.max(0, b + lift);
  const m = Math.max(r, g, b, 1e-6);
  let k = 1; if (at < 435) k = 0.14 + 0.86 * Math.max(0, (at - 378) / 57); else if (at > 645) k = 0.1 + 0.9 * Math.max(0, (780 - at) / 135);
  const enc = (v: number) => { const c = (v / m) * k; return Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055)); };
  return [enc(r), enc(g), enc(b)];
}
const TABLE: [number, number, number][] = [];
export function wavelengthToRGB(nm: number): [number, number, number] {
  const i = Math.max(0, Math.min(1000, Math.round((nm - 360) * 2)));
  return (TABLE[i] ??= compute(360 + i / 2));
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
