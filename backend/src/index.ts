import 'dotenv/config';
import { createApp } from './app';
import { pool } from './db/pool';

const port = Number(process.env.PORT ?? 4000);
const app = createApp();

const server = app.listen(port, '0.0.0.0', () => {
  console.log(`PowerCode Attendance API listening on port ${port}`);
});

function shutdown(signal: string): void {
  console.log(`Received ${signal}; shutting down API`);
  server.close(() => {
    void pool.end().then(() => process.exit(0));
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
