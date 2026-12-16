import { describe, expect, it, vi } from 'vitest';
import { allocateStudentMatricule } from '../src/services/identity/models/student-matricule.model';

describe('annual student matricule allocation', () => {
  it('uses the UTC calendar year and the approved LMUI-YY-NNNN format', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ last_number: 7 }] });
    const matricule = await allocateStudentMatricule(
      { query } as never,
      new Date('2026-12-31T23:30:00-03:00'),
    );

    expect(matricule).toBe('LMUI-27-0007');
    expect(query.mock.calls[0][1]).toEqual([27, 9999]);
  });

  it('atomically increments the yearly counter and stops at its four-digit limit', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ last_number: 9999 }] });
    await expect(
      allocateStudentMatricule(
        { query } as never,
        new Date('2026-05-01T12:00:00Z'),
      ),
    ).resolves.toBe('LMUI-26-9999');
    expect(String(query.mock.calls[0][0])).toContain('ON CONFLICT (year_suffix) DO UPDATE');
    expect(String(query.mock.calls[0][0])).toContain('last_number < $2');

    query.mockResolvedValueOnce({ rows: [] });
    await expect(
      allocateStudentMatricule(
        { query } as never,
        new Date('2026-05-01T12:00:00Z'),
      ),
    ).rejects.toMatchObject({ name: 'MatriculeCapacityError' });
  });
});
