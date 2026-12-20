import { readFileSync } from 'node:fs';
import { Client } from 'pg';

// Hard-coded rather than read from DATABASE_URL, so this file can never wipe the dev database.
export const testDatabaseUrl = 'postgres://tickets:tickets@localhost:5433/tickets_test';

// Vitest calls this once before any test file runs. Rebuilding from scratch every run means
// tests never depend on rows left behind by an earlier run.
export async function setup(): Promise<void> {
  const schema = readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8');
  const seed = readFileSync(new URL('../db/seed.sql', import.meta.url), 'utf8');

  const client = new Client({ connectionString: testDatabaseUrl });
  await client.connect();
  try {
    await client.query('DROP SCHEMA public CASCADE');
    await client.query('CREATE SCHEMA public');
    await client.query(schema);
    await client.query(seed);
  } finally {
    await client.end();
  }
}
