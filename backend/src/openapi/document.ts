import {
  academicOpenApiPaths,
  academicOpenApiSchemas,
} from '../services/academic/academic.openapi';
import {
  attendanceOpenApiPaths,
  attendanceOpenApiSchemas,
} from '../services/attendance/attendance.openapi';
import {
  auditOpenApiPaths,
  auditOpenApiSchemas,
} from '../services/audit/audit.openapi';
import {
  campusOpenApiPaths,
  campusOpenApiSchemas,
} from '../services/campus/campus.openapi';
import { devicesOpenApiPaths } from '../services/devices/devices.openapi';
import {
  identityOpenApiPaths,
  identityOpenApiSchemas,
} from '../services/identity/identity.openapi';
import { sessionsOpenApiPaths } from '../services/sessions/sessions.openapi';

export const openApiDocument = {
  openapi: '3.0.3',
  info: {
    title: 'PowerCode Classroom Attendance API',
    version: '0.1.0',
    description:
      'Single-process modular monolith API. Academic catalog and health endpoints are implemented; other SRS routes are visible as planned contracts and return HTTP 501 until implemented.',
  },
  servers: [{ url: '/api', description: 'Backend API' }],
  tags: [
    { name: 'Identity', description: 'Student and staff authentication and governance' },
    { name: 'Academic', description: 'Departments and course catalog' },
    { name: 'Campus', description: 'Lecture halls and approved campus Wi-Fi networks' },
    { name: 'Devices', description: 'Biometric device enrollment and revocation' },
    { name: 'Sessions', description: 'Lecturer attendance sessions and QR tokens' },
    { name: 'Attendance', description: 'Online, offline, review, and exception workflows' },
    { name: 'Audit', description: 'Append-only security audit records' },
    { name: 'Health', description: 'Liveness and readiness probes' },
  ],
  paths: {
    '/health': {
      get: {
        tags: ['Health'],
        operationId: 'getHealth',
        summary: 'Check API liveness',
        security: [],
        responses: {
          '200': { description: 'API process is healthy.' },
        },
      },
    },
    '/health/ready': {
      get: {
        tags: ['Health'],
        operationId: 'getReadiness',
        summary: 'Check API and database readiness',
        security: [],
        responses: {
          '200': { description: 'API and database are ready.' },
          '503': { description: 'Database is unavailable.' },
        },
      },
    },
    ...identityOpenApiPaths,
    ...academicOpenApiPaths,
    ...campusOpenApiPaths,
    ...devicesOpenApiPaths,
    ...sessionsOpenApiPaths,
    ...attendanceOpenApiPaths,
    ...auditOpenApiPaths,
  },
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
    schemas: {
      ...academicOpenApiSchemas,
      ...campusOpenApiSchemas,
      ...attendanceOpenApiSchemas,
      ...auditOpenApiSchemas,
      ...identityOpenApiSchemas,
      StudentProfile: {
        type: 'object',
        required: [
          'matricule_number',
          'fullname',
          'email',
          'department_id',
          'department_name',
          'level',
        ],
        properties: {
          matricule_number: {
            type: 'string',
            pattern: '^LMUI-[0-9]{2}-[0-9]{4}$',
          },
          fullname: { type: 'string' },
          email: { type: 'string', format: 'email' },
          department_id: { type: 'string' },
          department_name: { type: 'string' },
          level: { type: 'integer', enum: [200, 300, 400, 600] },
        },
      },
    },
  },
};
