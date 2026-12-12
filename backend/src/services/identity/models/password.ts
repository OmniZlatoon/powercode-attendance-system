import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const SALT_LENGTH = 16;
const KEY_LENGTH = 64;
const DUMMY_SALT = Buffer.alloc(SALT_LENGTH, 0x5a);
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_OPTIONS = {
  N: SCRYPT_N,
  r: SCRYPT_R,
  p: SCRYPT_P,
  maxmem: 64 * 1024 * 1024,
};

function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_LENGTH, SCRYPT_OPTIONS, (error, key) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(key);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_LENGTH);
  const key = await deriveKey(password, salt);
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('base64url')}$${key.toString('base64url')}`;
}

export async function verifyPassword(
  password: string,
  storedHash: string | null | undefined,
): Promise<boolean> {
  const parts = storedHash?.split('$');
  const validFormat =
    parts?.length === 6 &&
    parts[0] === 'scrypt' &&
    parts[1] === String(SCRYPT_N) &&
    parts[2] === String(SCRYPT_R) &&
    parts[3] === String(SCRYPT_P) &&
    /^[A-Za-z0-9_-]+$/.test(parts[4]) &&
    /^[A-Za-z0-9_-]+$/.test(parts[5]);
  const salt = validFormat ? Buffer.from(parts[4], 'base64url') : DUMMY_SALT;
  const expected = validFormat
    ? Buffer.from(parts[5], 'base64url')
    : Buffer.alloc(KEY_LENGTH);
  const hasValidLengths =
    validFormat && salt.length === SALT_LENGTH && expected.length === KEY_LENGTH;
  const key = await deriveKey(password, hasValidLengths ? salt : DUMMY_SALT);
  const matches = timingSafeEqual(key, hasValidLengths ? expected : Buffer.alloc(KEY_LENGTH));

  return Boolean(hasValidLengths && matches);
}
