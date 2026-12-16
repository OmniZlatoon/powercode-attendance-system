import { describe, expect, it } from 'vitest';
import type {
  AttendanceRecord,
  AttendanceStatus,
  SyncMode,
} from '../models/attendance.model';

describe('attendance model types', () => {
  it('allows only the three documented sync modes', () => {
    const modes: SyncMode[] = [
      'ONLINE_REALTIME',
      'OFFLINE_CAMPUS_SYNC',
      'MANUAL_EXCEPTION',
    ];

    expect(modes).toHaveLength(3);
  });

  it('allows only the three documented attendance statuses', () => {
    const statuses: AttendanceStatus[] = [
      'PRESENT',
      'REVIEW_REQUIRED',
      'REJECTED',
    ];

    expect(statuses).toHaveLength(3);
  });

  it('defines the attendance record verification fields', () => {
    const record: AttendanceRecord = {
      id: '44',
      matricule_number: 'STU-001',
      session_id: '12',
      sync_mode: 'ONLINE_REALTIME',
      signature_verified: true,
      gps_verified: true,
      wifi_verified: true,
      status: 'PRESENT',
    };

    expect(record.signature_verified).toBe(true);
    expect(record.status).toBe('PRESENT');
  });

  it('allows GPS and Wi-Fi evidence to be null', () => {
    const record: AttendanceRecord = {
      id: '45',
      matricule_number: 'STU-002',
      session_id: '12',
      sync_mode: 'OFFLINE_CAMPUS_SYNC',
      signature_verified: true,
      gps_verified: null,
      wifi_verified: null,
      status: 'REVIEW_REQUIRED',
    };

    expect(record.gps_verified).toBeNull();
    expect(record.wifi_verified).toBeNull();
  });
});
