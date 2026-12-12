import 'dotenv/config';
import { resolve } from 'node:path';

interface MigrationRunnerOptions {
  databaseUrl: string;
  dir: string;
  direction: 'up';
  migrationsTable: string;
  migrationsSchema: string;
  createSchema: boolean;
  ignorePattern: string;
}

interface MigrationRunnerModule {
  runner(options: MigrationRunnerOptions): Promise<unknown[]>;
}

const migrationRunner = (
  require('node-pg-migrate') as MigrationRunnerModule
).runner;

export async function runMigrations(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL must be configured before running migrations.');
  }

  await migrationRunner({
    databaseUrl,
    dir: resolve(process.cwd(), 'src/db/migrations'),
    direction: 'up',
    migrationsTable: 'pgmigrations',
    migrationsSchema: 'public',
    createSchema: true,
    ignorePattern: 'Database_Schema_V1\\.2\\.sql',
  });
  console.log('Database migrations completed.');
}

if (require.main === module) {
  void runMigrations().catch((error: unknown) => {
    console.error('Database migration failed', error);
    process.exitCode = 1;
  });
}
