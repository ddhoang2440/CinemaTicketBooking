import knex, { type Knex } from 'knex';
import { env } from './env.js';

let dbInstance: Knex | null = null;

/**
 * Returns the Knex configuration scoped strictly to the "payment" schema (D-04 Revised).
 */
export function getDbConfig(): Knex.Config {
  const connectionUrl =
    process.env.DATABASE_URL && process.env.DATABASE_URL.length > 0
      ? process.env.DATABASE_URL
      : env.DATABASE_URL;

  return {
    client: 'pg',
    connection: connectionUrl,
    searchPath: [env.DB_SCHEMA],
    pool: {
      min: 0,
      max: 10,
    },
  };
}

export function getDb(): Knex {
  if (!dbInstance) {
    dbInstance = knex(getDbConfig());
  }
  return dbInstance;
}

export async function closeDb(): Promise<void> {
  if (dbInstance) {
    await dbInstance.destroy();
    dbInstance = null;
  }
}
