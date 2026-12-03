import { Pool } from 'pg';

const connectionString =
  process.env.DATABASE_URL ??
  'postgresql://powercode_dev:local_dev_only@localhost:5432/powercode_attendance';

export const pool = new Pool({ connectionString });
