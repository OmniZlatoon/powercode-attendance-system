export type DevicePlatform = 'ANDROID' | 'IOS';
export type DeviceStatus = 'ACTIVE' | 'INVALIDATED' | 'REVOKED' | 'UNSUPPORTED';

export interface BiometricDevice {
  id: string;
  matricule_number: string;
  platform: DevicePlatform;
  key_id: string;
  public_key_pem: string;
  security_level: string | null;
  status: DeviceStatus;
}
