import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '../models/password';

describe('identity password hashing', () => {
  it('creates a salted scrypt hash in the required format', async () => {
    const hash = await hashPassword('A strong password');

    expect(hash).toMatch(/^scrypt\$16384\$8\$1\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/);
  });

  it('creates different salts for repeated password hashing', async () => {
    const first = await hashPassword('same password');
    const second = await hashPassword('same password');

    expect(first).not.toBe(second);
  });

  it('verifies the correct password', async () => {
    const hash = await hashPassword('correct password');

    await expect(verifyPassword('correct password', hash)).resolves.toBe(true);
  });

  it('rejects an incorrect password', async () => {
    const hash = await hashPassword('correct password');

    await expect(verifyPassword('wrong password', hash)).resolves.toBe(false);
  });

  it('rejects malformed and plaintext hashes', async () => {
    await expect(verifyPassword('password', 'plaintext password')).resolves.toBe(false);
    await expect(verifyPassword('password', 'bcrypt$hash')).resolves.toBe(false);
    await expect(verifyPassword('password', null)).resolves.toBe(false);
  });

  it('rejects hashes with invalid scrypt parameters or lengths', async () => {
    await expect(
      verifyPassword(
        'password',
        'scrypt$1$8$1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      ),
    ).resolves.toBe(false);
  });

  it('uses no password fallback for missing hashes', async () => {
    await expect(verifyPassword('', undefined)).resolves.toBe(false);
  });
});
