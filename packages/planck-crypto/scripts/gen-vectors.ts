import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildVectors } from './vectors';

const dir = fileURLToPath(new URL('../vectors/', import.meta.url));
mkdirSync(dir, { recursive: true });
for (const [name, text] of Object.entries(buildVectors())) {
  writeFileSync(dir + name, text, 'utf8');
  console.log(name, text.length);
}
