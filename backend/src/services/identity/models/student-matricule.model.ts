import type { PoolClient } from 'pg';

const MATRICULE_COUNTER_LIMIT = 9999;

export class MatriculeCapacityError extends Error {
  constructor() {
    super('The annual student matricule range is exhausted.');
    this.name = 'MatriculeCapacityError';
  }
}

export async function allocateStudentMatricule(
  client: Pick<PoolClient, 'query'>,
  at = new Date(),
): Promise<string> {
  if (!Number.isFinite(at.getTime())) {
    throw new Error('A valid date is required to allocate a student matricule.');
  }

  const yearSuffix = at.getUTCFullYear() % 100;
  const result = await client.query<{ last_number: number }>(
    `INSERT INTO identity.student_matricule_counters (year_suffix, last_number)
     VALUES ($1, 1)
     ON CONFLICT (year_suffix) DO UPDATE
       SET last_number = identity.student_matricule_counters.last_number + 1
       WHERE identity.student_matricule_counters.last_number < $2
     RETURNING last_number`,
    [yearSuffix, MATRICULE_COUNTER_LIMIT],
  );
  const lastNumber = result.rows[0]?.last_number;

  if (!Number.isInteger(lastNumber) || lastNumber < 1 || lastNumber > MATRICULE_COUNTER_LIMIT) {
    throw new MatriculeCapacityError();
  }

  return `LMUI-${String(yearSuffix).padStart(2, '0')}-${String(lastNumber).padStart(4, '0')}`;
}
