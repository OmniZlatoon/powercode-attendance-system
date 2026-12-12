export type EndpointAccess =
  | 'PUBLIC'
  | 'AUTHENTICATED'
  | 'STUDENT'
  | 'STAFF'
  | 'STAFF_OR_STUDENT'
  | 'LECTURER'
  | 'ADMIN'
  | 'SUPER_ADMIN'
  | 'ADMIN_OR_SUPER_ADMIN'
  | 'LECTURER_OWNER_OR_ADMIN';

export function plannedOperation(
  tag: string,
  operationId: string,
  summary: string,
  access: EndpointAccess = 'AUTHENTICATED',
  pathParameter?: string,
) {
  return {
    tags: [tag],
    operationId,
    ...(pathParameter
      ? {
          parameters: [
            {
              name: pathParameter,
              in: 'path',
              required: true,
              schema: { type: 'string' },
            },
          ],
        }
      : {}),
    summary,
    description:
      'Specified in the SRS; implementation is pending. This endpoint currently returns HTTP 501.',
    security: access === 'PUBLIC' ? [] : [{ bearerAuth: [] }],
    'x-required-access': access,
    'x-implementation-status': 'planned',
    responses: {
      '401': { description: 'Authentication is required.' },
      '403': { description: 'The principal does not have permission.' },
      '501': {
        description: 'This endpoint has not been implemented.',
      },
    },
  };
}
