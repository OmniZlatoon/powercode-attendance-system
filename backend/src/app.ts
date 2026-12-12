import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { openApiDocument } from './openapi/document';
import { academicRoutes } from './services/academic/routes/academic.routes';
import { attendanceRoutes } from './services/attendance/routes/attendance.routes';
import { auditRoutes } from './services/audit/routes/audit.routes';
import { devicesRoutes } from './services/devices/routes/devices.routes';
import { healthRoutes } from './services/health/routes/health.routes';
import { identityRoutes } from './services/identity/routes/identity.routes';
import { sessionsRoutes } from './services/sessions/routes/sessions.routes';

export function createApp() {
  const app = express();
  const allowedOrigin = process.env.ALLOWED_ORIGIN ?? 'http://localhost:5173';
  const swaggerEnabled =
    process.env.SWAGGER_ENABLED === 'true' ||
    (process.env.SWAGGER_ENABLED !== 'false' && process.env.NODE_ENV !== 'production');

  app.disable('x-powered-by');
  app.set('trust proxy', process.env.TRUST_PROXY === 'true' ? 1 : false);
  app.use(cors({ origin: allowedOrigin }));

  if (swaggerEnabled) {
    app.use(
      '/api/docs',
      helmet({ contentSecurityPolicy: false }),
      swaggerUi.serve,
      swaggerUi.setup(openApiDocument, {
        customCss: '',
        swaggerOptions: {
          validatorUrl: null,
          persistAuthorization: false,
        },
      }),
    );
  }

  app.use(helmet());
  app.use(express.json({ limit: '1mb' }));
  if (swaggerEnabled) {
    app.get('/api/openapi.json', (_request, response) => {
      response.json(openApiDocument);
    });
  }
  app.use('/api', identityRoutes);
  app.use('/api', academicRoutes);
  app.use('/api', devicesRoutes);
  app.use('/api', sessionsRoutes);
  app.use('/api', attendanceRoutes);
  app.use('/api', auditRoutes);
  app.use('/api', healthRoutes);
  app.use((_request, response) => {
    response.status(404).json({ error: 'Not found' });
  });
  app.use(
    (
      error: unknown,
      _request: express.Request,
      response: express.Response,
      _next: express.NextFunction,
    ) => {
      const errorStatus =
        typeof error === 'object' &&
        error !== null &&
        'status' in error &&
        typeof error.status === 'number'
          ? error.status
          : 500;
      const status = errorStatus >= 400 && errorStatus < 500 ? errorStatus : 500;
      console.error('Unhandled API request error', {
        type: error instanceof Error ? error.name : 'UnknownError',
        status,
      });
      response.status(status).json({
        error: {
          code: status === 500 ? 'INTERNAL_SERVER_ERROR' : 'BAD_REQUEST',
          message:
            status === 500
              ? 'An unexpected error occurred.'
              : 'The request could not be processed.',
        },
      });
    },
  );

  return app;
}
