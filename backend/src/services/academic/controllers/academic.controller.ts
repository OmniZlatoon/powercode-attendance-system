import type { Request, Response } from 'express';
import { listDepartments } from '../models/academic.model';

export async function getDepartments(
  _request: Request,
  response: Response,
): Promise<void> {
  response.status(200).json({ data: await listDepartments() });
}
