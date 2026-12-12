import { plannedOperation } from '../../openapi/operation';

export const devicesOpenApiPaths = {
  '/biometric/devices/challenge': {
    post: plannedOperation(
      'Devices',
      'createDeviceChallenge',
      'Create a device enrollment challenge',
      'STUDENT',
    ),
  },
  '/biometric/devices': {
    post: plannedOperation(
      'Devices',
      'registerDevice',
      'Register a biometric device',
      'STUDENT',
    ),
  },
  '/biometric/devices/{id}': {
    delete: plannedOperation(
      'Devices',
      'revokeDevice',
      'Revoke a biometric device',
      'ADMIN_OR_SUPER_ADMIN',
      'id',
    ),
  },
};
