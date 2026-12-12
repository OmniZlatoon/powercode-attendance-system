export type SyncMode =
  | 'ONLINE_REALTIME'
  | 'OFFLINE_CAMPUS_SYNC'
  | 'MANUAL_EXCEPTION';

export type AttendanceStatus = 'PRESENT' | 'REVIEW_REQUIRED' | 'REJECTED';

export interface AttendanceRecord {
  id: string;
  matricule_number: string;
  session_id: string;
  sync_mode: SyncMode;
  signature_verified: boolean;
  gps_verified: boolean | null;
  wifi_verified: boolean | null;
  status: AttendanceStatus;
}
