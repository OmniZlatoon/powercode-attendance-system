import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';

describe('campus OpenAPI contract', () => {
  it('documents hall and Wi-Fi management with access levels', async () => {
    const { body } = await request(createApp()).get('/api/openapi.json');

    expect(body.paths['/lecture-halls'].get['x-required-access']).toBe('STAFF');
    for (const [path, method] of [
      ['/lecture-halls', 'post'],
      ['/lecture-halls/{hall_id}', 'patch'],
      ['/lecture-halls/{hall_id}', 'delete'],
      ['/lecture-halls/{hall_id}/networks/{wifi_config_id}', 'post'],
      ['/wifi-configs', 'get'],
      ['/wifi-configs', 'post'],
      ['/wifi-configs/{wifi_config_id}', 'patch'],
      ['/wifi-configs/{wifi_config_id}', 'delete'],
    ]) {
      expect(body.paths[path][method]).toMatchObject({
        'x-required-access': 'ADMIN_OR_SUPER_ADMIN',
        'x-implementation-status': 'implemented',
      });
    }
    expect(body.components.schemas.LectureHallCreateRequest.properties.geofence_radius_m).toMatchObject({
      minimum: 10,
      maximum: 50,
    });
    expect(body.components.schemas.WifiConfigCreateRequest.required).toEqual(['ssid', 'bssids', 'cidrs']);
  });

  it('documents session opening by course and hall only', async () => {
    const { body } = await request(createApp()).get('/api/openapi.json');
    const schema = body.paths['/sessions'].post.requestBody.content['application/json'].schema;
    expect(schema.required).toEqual(['course_id', 'hall_id']);
    expect(Object.keys(schema.properties)).toEqual(['course_id', 'hall_id']);
  });

  it('resolves every schema reference in the document', async () => {
    const { body } = await request(createApp()).get('/api/openapi.json');
    const refs = JSON.stringify(body).match(/#\/components\/schemas\/[A-Za-z]+/g) ?? [];
    for (const ref of new Set(refs)) {
      expect(body.components.schemas).toHaveProperty(ref.split('/').pop() as string);
    }
  });
});
