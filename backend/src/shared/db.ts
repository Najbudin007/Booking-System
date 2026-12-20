import { Pool, type PoolClient } from 'pg';

// The default is the dev database from docker-compose.yml. Tests override it in vitest.config.ts.
export const pool = new Pool({
  connectionString: process.env.DATABASE_URL ?? 'postgres://tickets:tickets@localhost:5433/tickets',
});

// A transaction only exists on one connection, so every query inside `work` must use the
// client passed to it, never `pool.query`, which could run on a different connection.
export async function withTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    // Without this the pool runs out of connections and every later request hangs.
    client.release();
  }
}
