import type { RequestHandler } from 'express';
import { verifyAccessToken } from '../models/access-token';
import type { StaffRole } from '../models/identity.model';

export function requireStaffRoles(...allowedRoles: StaffRole[]): RequestHandler {
  return (request, response, next) => {
    const authorization = request.get('authorization');
    if (!authorization?.startsWith('Bearer ')) {
      response.status(401).json({
        error: { code: 'AUTHENTICATION_REQUIRED', message: 'A bearer token is required.' },
      });
      return;
    }

    const claims = verifyAccessToken(authorization.slice('Bearer '.length));
    if (!claims) {
      response.status(401).json({
        error: { code: 'INVALID_TOKEN', message: 'The bearer token is invalid or expired.' },
      });
      return;
    }

    if (claims.principalType !== 'STAFF') {
      response.status(403).json({
        error: {
          code: 'STAFF_ACCESS_REQUIRED',
          message: 'Student accounts cannot access lecturer-web staff endpoints.',
        },
      });
      return;
    }

    if (!allowedRoles.includes(claims.role)) {
      response.status(403).json({
        error: { code: 'INSUFFICIENT_ROLE', message: 'This staff role is not permitted.' },
      });
      return;
    }

    response.locals.staffPrincipal = {
      staff_id: claims.staff_id,
      role: claims.role,
    };
    next();
  };
}

export function requireStaffOrStudent(): RequestHandler {
  return (request, response, next) => {
    const authorization = request.get('authorization');
    if (!authorization?.startsWith('Bearer ')) {
      response.status(401).json({
        error: { code: 'AUTHENTICATION_REQUIRED', message: 'A bearer token is required.' },
      });
      return;
    }

    const claims = verifyAccessToken(authorization.slice('Bearer '.length));
    if (!claims) {
      response.status(401).json({
        error: { code: 'INVALID_TOKEN', message: 'The bearer token is invalid or expired.' },
      });
      return;
    }

    response.locals.academicPrincipal = claims;
    next();
  };
}
