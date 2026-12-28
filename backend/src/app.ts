import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { parseAllowedOrigins } from './config/allowed-origins';
import { parseRateLimitConfig } from './config/rate-limits';
import { parseTrustedProxyCidrs } from './config/trusted-proxies';
import { HttpError } from './middleware/http-error';
import { createRateLimiters } from './middleware/rate-limit';
import { openApiDocument } from './openapi/document';
import { academicRoutes } from './services/academic/routes/academic.routes';
import { attendanceRoutes } from './services/attendance/routes/attendance.routes';
import { auditRoutes } from './services/audit/routes/audit.routes';
import { campusRoutes } from './services/campus/routes/campus.routes';
import { devicesRoutes } from './services/devices/routes/devices.routes';
import { healthRoutes } from './services/health/routes/health.routes';
import { identityRoutes } from './services/identity/routes/identity.routes';
import { sessionsRoutes } from './services/sessions/routes/sessions.routes';

export function createApp() {
  const app = express();
  const allowedOrigins = parseAllowedOrigins(
    process.env.ALLOWED_ORIGINS ?? process.env.ALLOWED_ORIGIN,
  );
  const swaggerEnabled =
    process.env.SWAGGER_ENABLED === 'true' ||
    (process.env.SWAGGER_ENABLED !== 'false' && process.env.NODE_ENV !== 'production');
  const trustedProxyCidrs = parseTrustedProxyCidrs(process.env.TRUSTED_PROXY_CIDRS);
  const rateLimiters = createRateLimiters(parseRateLimitConfig());

  if (process.env.TRUST_PROXY === 'true' && trustedProxyCidrs.length === 0) {
    throw new Error(
      'TRUST_PROXY=true is not sufficient; configure explicit TRUSTED_PROXY_CIDRS.',
    );
  }

  app.disable('x-powered-by');
  app.set('trust proxy', trustedProxyCidrs.length > 0 ? trustedProxyCidrs : false);
  app.use(cors({ origin: allowedOrigins }));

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

  app.use(
    helmet({
      strictTransportSecurity:
        process.env.NODE_ENV === 'production'
          ? {
              maxAge: 31_536_000,
              includeSubDomains: true,
              preload: true,
            }
          : false,
    }),
  );
  app.use('/api', rateLimiters.api);
  app.use(express.json({ limit: '1mb' }));
  app.post('/api/auth/student/register', rateLimiters.auth);
  app.post('/api/auth/student/login', rateLimiters.auth);
  app.post('/api/auth/student/biometric/challenge', rateLimiters.auth);
  app.post('/api/auth/student/biometric/login', rateLimiters.auth);
  app.post('/api/auth/login', rateLimiters.auth);
  app.post('/api/biometric/devices/challenge', rateLimiters.auth);
  app.post('/api/biometric/devices', rateLimiters.auth);
  if (swaggerEnabled) {
    app.get('/api/openapi.json', (_request, response) => {
      response.json(openApiDocument);
    });
  }
  app.use('/api', identityRoutes);
  app.use('/api', academicRoutes);
  app.use('/api', campusRoutes);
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
      request: express.Request,
      response: express.Response,
      _next: express.NextFunction,
    ) => {
      if (error instanceof HttpError) {
        console.error('API request rejected', {
          code: error.code,
          status: error.status,
        });
        response.status(error.status).json({
          error: {
            code: error.code,
            message: error.publicMessage,
          },
        });
        return;
      }

      const errorStatus =
        typeof error === 'object' &&
        error !== null &&
        'status' in error &&
        typeof error.status === 'number'
          ? error.status
          : 500;
      const status = errorStatus >= 400 && errorStatus < 500 ? errorStatus : 500;
      const route = request.route
        ? `${request.baseUrl}${String(request.route.path)}`
        : undefined;
      const errorCode =
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        typeof error.code === 'string'
          ? error.code
          : undefined;
      console.error('Unhandled API request error', {
        type: error instanceof Error ? error.name : 'UnknownError',
        status,
        ...(process.env.NODE_ENV === 'production' || !route
          ? {}
          : {
              method: request.method,
              route,
              ...(errorCode ? { errorCode } : {}),
            }),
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
