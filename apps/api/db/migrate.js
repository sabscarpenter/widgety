// Applica al database i file SQL di db/migrations/ non ancora eseguiti, in ordine di nome.
// Quelli già applicati sono registrati nella tabella "schema_migrations".
// Ogni file gira in una transazione: se fallisce, non resta niente a metà.
//
// Uso:  node db/migrate.js           -> applica le migrazioni
//       node db/migrate.js --seed    -> esegue db/seed.sql (dati iniziali)
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import pg from 'pg';

const migrationsDir = join(import.meta.dirname, 'migrations');
const seedFile = join(import.meta.dirname, 'seed.sql');

async function runInTransaction(client, sql, after) {
  await client.query('BEGIN');
  try {
    await client.query(sql);
    if (after) await after();
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

async function migrate(client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name       text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);
  const { rows } = await client.query('SELECT name FROM schema_migrations');
  const applied = new Set(rows.map((r) => r.name));

  const files = (await readdir(migrationsDir)).filter((f) => f.endsWith('.sql')).sort();
  const pending = files.filter((f) => !applied.has(f));

  for (const file of pending) {
    const sql = await readFile(join(migrationsDir, file), 'utf8');
    await runInTransaction(client, sql, () =>
      client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]),
    );
    console.log(`Migrazione applicata: ${file}`);
  }
  if (pending.length === 0) console.log('Database aggiornato, nessuna migrazione da applicare.');
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  if (process.argv.includes('--seed')) {
    await runInTransaction(client, await readFile(seedFile, 'utf8'));
    console.log('Seed completato.');
  } else {
    await migrate(client);
  }
} finally {
  await client.end();
}
