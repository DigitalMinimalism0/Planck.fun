import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) { console.error('Set DATABASE_URL first. Nothing was changed.'); process.exit(1); }
  const here = path.dirname(fileURLToPath(import.meta.url));
  const sql = postgres(url, { max: 1, prepare: false });
  await migrate(drizzle(sql), { migrationsFolder: path.join(here, '../../drizzle') });
  await sql.end();
  console.log('Database is up to date.');
}
main().catch((e) => { console.error('Migration failed:', e?.message ?? e); process.exit(1); });
