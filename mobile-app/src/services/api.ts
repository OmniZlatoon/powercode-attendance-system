import { Platform } from 'react-native';

const developmentHost = Platform.OS === 'android' ? '10.0.2.2' : 'localhost';

export const API_BASE_URL = `http://${developmentHost}:4000/api`;

export type ApiHealth = {
  status: 'ok';
  service: string;
};

export async function getApiHealth(): Promise<ApiHealth> {
  const response = await fetch(`${API_BASE_URL}/health`);
  if (!response.ok) {
    throw new Error(`API health check failed with HTTP ${response.status}`);
  }
  const body: unknown = await response.json();
  if (
    typeof body !== 'object' ||
    body === null ||
    !('status' in body) ||
    body.status !== 'ok' ||
    !('service' in body) ||
    typeof body.service !== 'string'
  ) {
    throw new Error('API health endpoint returned an unexpected response');
  }
  return { status: 'ok', service: body.service };
}
