import { sha256 } from '@noble/hashes/sha2.js';
import { assertLen, concat, fromHex, u32be, utf8 } from './bytes';
import { DOMAIN_SPECTRUM, N } from './constants';

/** One emission line. wavelength and width are in nm. */
export interface SpectralLine { wavelength: number; intensity: number; width: number }

/**
 * The visual signature of a digest: 14 to 22 lines, sorted by wavelength, always the same for the same digest.
 * The random stream is SHA256(domain ‖ digest ‖ u32be(0)) ‖ SHA256(domain ‖ digest ‖ u32be(1)) ‖ …
 */
export function spectralLines(digestHex: string): SpectralLine[] {
  const digest = fromHex(digestHex);
  assertLen(digest, N, 'digest');
  let block = new Uint8Array(0) as Uint8Array;
  let at = 0;
  let counter = 0;
  const byte = () => {
    if (at === block.length) {
      block = sha256(concat(utf8(DOMAIN_SPECTRUM), digest, u32be(counter++)));
      at = 0;
    }
    return block[at++];
  };
  /** Uniform in [0, 1], 16 bits. */
  const unit = () => (byte() * 256 + byte()) / 65535;

  const count = 14 + (byte() % 9);
  const lines: SpectralLine[] = [];
  for (let i = 0; i < count; i++) {
    lines.push({ wavelength: 385 + unit() * 360, intensity: 0.15 + unit() * 0.85, width: 0.4 + unit() * 2 });
  }
  return lines.sort((a, b) => a.wavelength - b.wavelength);
}
