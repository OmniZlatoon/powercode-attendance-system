import { plannedOperation } from '../../openapi/operation';

export const auditOpenApiPaths = {
  '/audit': {
    get: plannedOperation(
      'Audit',
      'listAuditEvents',
      'Inspect security audit events',
      'ADMIN_OR_SUPER_ADMIN',
    ),
  },
};
