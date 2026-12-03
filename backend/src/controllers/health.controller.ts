import type { Request, Response } from 'express';
import { checkDatabaseConnection } from '../services/health.service';

export function getHealth(_request: Request, response: Response): void {
  response.status(200).json({ status: 'ok', service: 'backend' });
}

export async function getReadiness(
  _request: Request,
  response: Response,
): Promise<void> {
  try {
    await checkDatabaseConnection();
    response.status(200).json({ status: 'ready', database: 'connected' });
  } catch (error) {
    console.error('Database readiness check failed', error);
    response.status(503).json({ status: 'unavailable', database: 'disconnected' });
  }
}
