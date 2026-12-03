import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { QUOTES } from '@/components/how/quotes';

it.each(Object.entries(QUOTES))('quote %s is the same as its file', (_, q) => {
  const all = readFileSync(resolve(__dirname, '../../..', q.file), 'utf8').replace(/\r\n/g, '\n').split('\n');
  expect(q.code).toBe(all.slice(q.lines[0] - 1, q.lines[1]).join('\n'));
});
