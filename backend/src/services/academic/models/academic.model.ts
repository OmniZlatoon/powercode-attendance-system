import { pool } from '../../../db/pool';

export interface Department {
  dept_id: string;
  dept_name: string;
}

export interface Course {
  course_id: string;
  course_name: string;
  course_code: string;
}

export async function listDepartments(): Promise<Department[]> {
  const result = await pool.query<Department>(
    'SELECT dept_id, dept_name FROM academic.departments ORDER BY dept_name',
  );
  return result.rows;
}
