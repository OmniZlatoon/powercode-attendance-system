import { pool } from '../../../db/pool';

export async function checkDatabaseConnection(): Promise<void> {
  await pool.query('SELECT 1');
}
