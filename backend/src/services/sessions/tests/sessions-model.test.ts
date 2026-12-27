import { describe, expect, it } from 'vitest';
import type {
  AttendanceSession,
  SessionStatus,
} from '../models/sessions.model';

describe('session model', () => {
  it('allows only open and closed session statuses', () => {
    const statuses: SessionStatus[] = ['OPEN', 'CLOSED'];

    expect(statuses).toEqual(['OPEN', 'CLOSED']);
  });

  it('defines a session with its hall, copied geofence, owner, and status', () => {
    const session: AttendanceSession = {
      id: '12',
      course_id: '400',
      staff_id: '20',
      room_lat: 4.156,
      room_lng: 9.231,
      geofence_radius_m: 13,
      wifi_subnet: null,
      hall_id: '3',
      hall_name: 'Hall A',
      status: 'OPEN',
    };

    expect(session.hall_id).toBe('3');
    expect(session.staff_id).toBe('20');
    expect(session.status).toBe('OPEN');
  });

  it('represents a session opened before lecture halls', () => {
    const session: AttendanceSession = {
      id: '13',
      course_id: '401',
      staff_id: '21',
      room_lat: 4.157,
      room_lng: 9.232,
      geofence_radius_m: 30,
      wifi_subnet: '10.20.0.0/16',
      hall_id: null,
      hall_name: null,
      status: 'CLOSED',
    };

    expect(session.hall_id).toBeNull();
  });
});
