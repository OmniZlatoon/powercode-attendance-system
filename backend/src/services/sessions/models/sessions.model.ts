export type SessionStatus = 'OPEN' | 'CLOSED';

export interface AttendanceSession {
  id: string;
  course_id: string;
  staff_id: string;
  room_lat: number;
  room_lng: number;
  geofence_radius_m: number;
  wifi_subnet: string | null;
  status: SessionStatus;
}
