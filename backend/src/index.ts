import 'dotenv/config';
import { createApp } from './app';
import { pool } from './db/pool';
import { runMigrations } from './db/migrate';
import { parseCampusWifiBaseline } from './services/attendance/models/campus-baseline';
import { validateCampusWifiBaseline } from './services/attendance/models/campus-network.model';

const port = Number(process.env.PORT ?? 4000);

async function start(): Promise<void> {
  const app = createApp();
  const campusBaseline = parseCampusWifiBaseline();
  if (!campusBaseline && process.env.NODE_ENV === 'production') {
    throw new Error('CAMPUS_WIFI_BASELINE_JSON must be configured in production.');
  }

  if (campusBaseline) await validateCampusWifiBaseline(campusBaseline);
  await runMigrations();
  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`PowerCode Attendance API listening on port ${port}`);
  });

  let isShuttingDown = false;
  const shutdown = (signal: string): void => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    console.log(`Received ${signal}; shutting down API`);
    server.close((error) => {
      if (error) {
        console.error('HTTP server shutdown failed', error);
        process.exitCode = 1;
      }
      void pool.end().catch((poolError: unknown) => {
        console.error('Database pool shutdown failed', poolError);
        process.exitCode = 1;
      });
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

void start().catch((error: unknown) => {
  console.error('Backend startup failed', error);
  process.exitCode = 1;
});
