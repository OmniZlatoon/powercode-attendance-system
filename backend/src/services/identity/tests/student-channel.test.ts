import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';

const app = createApp();

describe('student identity channel requirements', () => {
  it('treats student registration as planned', async () => {
    const response = await request(app)
      .post('/api/auth/student/register')
      .send({
        matricule_number: 'STU-001',
        fullname: 'Student One',
        email: 'student@example.edu',
        password: 'student password',
        department_id: 1,
        level: 400,
      });

    expect(response.status).toBe(501);
  });

  it('treats student login as planned', async () => {
    const response = await request(app)
      .post('/api/auth/student/login')
      .send({
        email: 'student@example.edu',
        password: 'student password',
      });

    expect(response.status).toBe(501);
  });

  it('does not expose passwords in planned responses', async () => {
    const response = await request(app)
      .post('/api/auth/student/register')
      .send({
        email: 'student@example.edu',
        password: 'PRIVATE-PASSWORD',
      });

    expect(JSON.stringify(response.body)).not.toContain('PRIVATE-PASSWORD');
  });

  it('requires separate student and staff channels', async () => {
    const studentRoute = await request(app)
      .post('/api/auth/student/login')
      .send({ matricule_number: 'STU-001' });
    const staffRoute = await request(app)
      .post('/api/auth/login')
      .send({ email: 'student@example.edu', password: 'student password' });

    expect(studentRoute.status).toBe(501);
    expect(staffRoute.status).not.toBe(200);
  });
});
