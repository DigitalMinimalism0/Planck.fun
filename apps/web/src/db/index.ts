import path from 'node:path';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import * as schema from './schema';

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
const g = globalThis as unknown as { __planckDb?: Promise<Db> };

/** Postgres when DATABASE_URL is set. Locally, an embedded Postgres in .pgdata. In production without a URL: an error. */
export function db(): Promise<Db> {
  return (g.__planckDb ??= open().catch((e) => { g.__planckDb = undefined; throw e; }));
}

async function open(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const [{ default: postgres }, { drizzle }] = await Promise.all([import('postgres'), import('drizzle-orm/postgres-js')]);
    // prepare:false keeps this working behind transaction poolers (Supabase, Neon).
    return drizzle(postgres(url, { prepare: false, max: 5 }), { schema }) as unknown as Db;
  }
  if (process.env.NEXT_PUBLIC_PLANCK_LOCAL !== '1') throw new Error('DATABASE_URL is not set');
  const [{ PGlite }, { drizzle }, { migrate }, fs] = await Promise.all([
    import('@electric-sql/pglite'), import('drizzle-orm/pglite'), import('drizzle-orm/pglite/migrator'), import('node:fs'),
  ]);
  const dir = process.env.PLANCK_PGDATA || path.join(process.cwd(), '.pgdata');
  fs.mkdirSync(dir, { recursive: true });
  const d = drizzle(new PGlite(dir), { schema });
  await migrate(d, { migrationsFolder: path.join(process.cwd(), 'drizzle') });
  return d as unknown as Db;
}
export { schema };
