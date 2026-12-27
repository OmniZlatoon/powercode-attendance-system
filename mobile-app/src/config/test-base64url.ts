/* eslint-disable no-bitwise -- base64 is defined in terms of bit groups */
const ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** Unpadded base64url of raw bytes, for building test fixtures. */
export function base64UrlFromBytes(bytes: number[]): string {
  let output = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const chunk =
      (bytes[index] << 16) |
      ((bytes[index + 1] ?? 0) << 8) |
      (bytes[index + 2] ?? 0);
    const characters = Math.min(4, Math.ceil(((bytes.length - index) * 8) / 6));
    for (let position = 0; position < characters; position += 1) {
      output += ALPHABET[(chunk >> (18 - position * 6)) & 63];
    }
  }
  return output;
}

/** Unpadded base64url of an ASCII string (e.g. JSON), for test fixtures. */
export function base64UrlFromAscii(value: string): string {
  return base64UrlFromBytes(
    Array.from(value, character => character.charCodeAt(0)),
  );
}
