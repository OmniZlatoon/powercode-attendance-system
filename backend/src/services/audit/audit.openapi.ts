import { plannedOperation } from '../../openapi/operation';

const errorResponse = (description: string) => ({
  description,
  content: {
    'application/json': {
      schema: { $ref: '#/components/schemas/ApiError' },
    },
  },
});

export const auditOpenApiSchemas = {
  AuditEvent: {
    type: 'object',
    additionalProperties: false,
    required: [
      'id',
      'actor_id',
      'actor_type',
      'device_id',
      'event_type',
      'outcome',
      'reason_code',
      'created_at',
    ],
    properties: {
      id: { type: 'string', pattern: '^[1-9][0-9]*$' },
      actor_id: { type: 'string' },
      actor_type: { type: 'string', enum: ['STUDENT', 'STAFF', 'SYSTEM'] },
      device_id: { type: 'string', pattern: '^[1-9][0-9]*$', nullable: true },
      event_type: { type: 'string' },
      outcome: { type: 'string' },
      reason_code: { type: 'string', nullable: true },
      created_at: { type: 'string', format: 'date-time' },
    },
  },
  AuditEventPage: {
    type: 'object',
    additionalProperties: false,
    required: ['items', 'pagination'],
    properties: {
      items: {
        type: 'array',
        items: { $ref: '#/components/schemas/AuditEvent' },
      },
      pagination: { $ref: '#/components/schemas/PageMetadata' },
    },
  },
};

const pageParameters = [
  {
    name: 'limit',
    in: 'query',
    required: false,
    schema: { type: 'integer', minimum: 1, maximum: 100, default: 50 },
  },
  {
    name: 'offset',
    in: 'query',
    required: false,
    schema: { type: 'integer', minimum: 0, default: 0 },
  },
];

export const auditOpenApiPaths = {
  '/audit': {
    get: {
      ...plannedOperation(
        'Audit',
        'listAuditEvents',
        'Inspect security audit events',
        'ADMIN_OR_SUPER_ADMIN',
      ),
      'x-contract-status': 'approved',
      description:
        'Returns audit event summaries only; metadata_json and sensitive telemetry are not exposed. ADMIN and SUPER_ADMIN access is server enforced.',
      parameters: pageParameters,
      responses: {
        '200': {
          description: 'The paginated audit event list.',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/AuditEventPage' },
            },
          },
        },
        '400': errorResponse('Pagination parameters are invalid.'),
        '401': errorResponse('A valid staff bearer token is required.'),
        '403': errorResponse('ADMIN or SUPER_ADMIN access is required.'),
        '501': errorResponse('Audit event listing is not implemented.'),
      },
    },
  },
};
