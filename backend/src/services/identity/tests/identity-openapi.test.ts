import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';

const app = createApp();

describe('identity OpenAPI contract', () => {
  it('documents staff login as implemented', async () => {
    const response = await request(app).get('/api/openapi.json');

    expect(response.status).toBe(200);
    expect(response.body.paths['/auth/login'].post).toMatchObject({
      operationId: 'loginStaff',
      'x-required-access': 'PUBLIC',
      'x-implementation-status': 'implemented',
    });
  });

  it('documents staff creation as implemented with role matrix access', async () => {
    const response = await request(app).get('/api/openapi.json');

    expect(response.body.paths['/staff'].post).toMatchObject({
      operationId: 'createStaff',
      'x-required-access': 'ADMIN_OR_SUPER_ADMIN',
      'x-implementation-status': 'implemented',
    });
  });

  it('documents student registration and login as implemented', async () => {
    const response = await request(app).get('/api/openapi.json');

    expect(response.body.paths['/auth/student/register'].post['x-implementation-status']).toBe(
      'implemented',
    );
    expect(response.body.paths['/auth/student/login'].post['x-implementation-status']).toBe(
      'implemented',
    );
  });

  it('documents the biometric challenge and proof-based sign-in contract', async () => {
    const response = await request(app).get('/api/openapi.json');

    expect(
      response.body.paths['/auth/student/biometric/challenge'].post,
    ).toMatchObject({
      operationId: 'createStudentBiometricLoginChallenge',
      'x-required-access': 'PUBLIC',
      'x-implementation-status': 'implemented',
    });
    expect(
      response.body.paths['/auth/student/biometric/login'].post,
    ).toMatchObject({
      operationId: 'loginStudentWithBiometrics',
      'x-required-access': 'PUBLIC',
      'x-implementation-status': 'implemented',
    });
    expect(
      response.body.paths['/auth/student/biometric/login'].post.description,
    ).toContain('server verifies key possession');
  });

  it('documents staff listing and role updates', async () => {
    const response = await request(app).get('/api/openapi.json');

    expect(response.body.paths['/staff'].get['x-required-access']).toBe('SUPER_ADMIN');
    expect(response.body.paths['/staff'].get['x-contract-status']).toBe('approved');
    expect(response.body.paths['/staff/{staff_id}/role'].patch['x-required-access']).toBe(
      'SUPER_ADMIN',
    );
    expect(
      response.body.paths['/staff/{staff_id}/role'].patch.requestBody.content[
        'application/json'
      ].schema,
    ).toEqual({ $ref: '#/components/schemas/StaffRoleUpdateRequest' });
    expect(response.body.paths['/staff'].get['x-implementation-status']).toBe('implemented');
    expect(response.body.paths['/staff'].get.responses).not.toHaveProperty('501');
    expect(
      response.body.paths['/staff'].get.parameters.map((p: { name: string }) => p.name),
    ).toEqual(['limit', 'offset', 'role']);
    expect(response.body.components.schemas.StaffSummary.properties).not.toHaveProperty(
      'password',
    );
  });

  it('documents SUPER_ADMIN student listing, lookup, and deletion', async () => {
    const response = await request(app).get('/api/openapi.json');

    expect(response.body.paths['/students'].get).toMatchObject({
      operationId: 'listStudents',
      'x-required-access': 'SUPER_ADMIN',
      'x-implementation-status': 'implemented',
    });
    expect(response.body.paths['/students/{matricule_number}'].get).toMatchObject({
      operationId: 'getStudent',
      'x-required-access': 'SUPER_ADMIN',
      'x-implementation-status': 'implemented',
    });
    expect(response.body.paths['/students/{matricule_number}'].delete).toMatchObject({
      operationId: 'deleteStudent',
      'x-required-access': 'SUPER_ADMIN',
      'x-implementation-status': 'implemented',
    });
    expect(
      response.body.paths['/students/{matricule_number}'].delete.description,
    ).toContain('attendance records. Immutable audit events are preserved.');
    expect(
      response.body.components.schemas.StudentAdminSummary.properties,
    ).not.toHaveProperty('password');
  });

  it('does not document a deprecated staff login route', async () => {
    const response = await request(app).get('/api/openapi.json');

    expect(response.body.paths).not.toHaveProperty('/auth/staff/login');
  });
});
