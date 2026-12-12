import type { Request, Response } from 'express';

export function notImplemented(_request: Request, response: Response): void {
  response.status(501).json({
    error: {
      code: 'NOT_IMPLEMENTED',
      message: 'This endpoint is specified by the SRS but is not implemented yet.',
    },
  });
}
