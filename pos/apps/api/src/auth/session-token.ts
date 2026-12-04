import { createHash, randomBytes } from 'node:crypto';

export const SESSION_COOKIE = 'sid';

/** Token acak 256-bit untuk cookie. */
export function newSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

/** Yang disimpan di database hanya hash-nya. */
export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
