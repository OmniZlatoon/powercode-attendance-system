import type { RequestHandler } from 'express';
import { verifyAccessToken } from '../models/access-token';

export const requireStudent: RequestHandler = (request, response, next) => {
  const authorization = request.get('authorization');
  const tokenMatch = authorization?.match(/^Bearer ([^\s]+)$/i);
  if (!tokenMatch) {
    response.status(401).json({
      error: { code: 'AUTHENTICATION_REQUIRED', message: 'A bearer token is required.' },
    });
    return;
  }

  const claims = verifyAccessToken(tokenMatch[1]);
  if (!claims) {
    response.status(401).json({
      error: { code: 'INVALID_TOKEN', message: 'The bearer token is invalid or expired.' },
    });
    return;
  }

  if (claims.principalType !== 'STUDENT') {
    response.status(403).json({
      error: {
        code: 'STUDENT_ACCESS_REQUIRED',
        message: 'A student account is required for this endpoint.',
      },
    });
    return;
  }

  response.locals.studentPrincipal = {
    matricule_number: claims.matricule_number,
  };
  next();
};
