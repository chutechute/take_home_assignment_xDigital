import pg from "pg";
import { SCHEMA_SQL, SEED_SQL } from "./schema.js";

export type Db = pg.Pool;

export function createPool(connectionString: string): Db {
  return new pg.Pool({ connectionString });
}

/** Creates the tables (if missing) and inserts the seed developers and skills. */
export async function migrate(db: Db): Promise<void> {
  await db.query(SCHEMA_SQL);
  await db.query(SEED_SQL);
}
