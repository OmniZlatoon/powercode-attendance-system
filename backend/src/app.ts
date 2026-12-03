import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { healthRoutes } from './routes/health.routes';

export function createApp() {
  const app = express();
  const allowedOrigin = process.env.ALLOWED_ORIGIN ?? 'http://localhost:5173';

  app.disable('x-powered-by');
  app.set('trust proxy', process.env.TRUST_PROXY === 'true' ? 1 : false);
  app.use(helmet());
  app.use(cors({ origin: allowedOrigin }));
  app.use(express.json({ limit: '1mb' }));
  app.use('/api', healthRoutes);
  app.use((_request, response) => {
    response.status(404).json({ error: 'Not found' });
  });

  return app;
}
