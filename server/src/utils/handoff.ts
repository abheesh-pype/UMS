// @ts-nocheck
// A university's website signs a user in, then sends them to the app with a one-time code.
import crypto from 'crypto';
import jwt from 'jsonwebtoken';

// Deliberately not JWT_SECRET: a handoff code must never be accepted as a session token.
const secret = () => crypto.createHmac('sha256', process.env.JWT_SECRET || 'secret').update('site-handoff').digest('hex');

const LIFETIME_SECONDS = 60;
// The server runs as a single process, so used codes are remembered in memory
const used = new Map<string, number>();

export const createHandoffCode = (userId: string) =>
  jwt.sign({ sub: userId }, secret(), { expiresIn: LIFETIME_SECONDS, jwtid: crypto.randomUUID() });

/** Returns the user ID once; null if the code is invalid, expired or already used. */
export const redeemHandoffCode = (code: unknown): string | null => {
  try {
    const { sub, jti } = jwt.verify(String(code), secret()) as jwt.JwtPayload;
    const now = Date.now();
    for (const [id, expires] of used) if (expires < now) used.delete(id);
    if (!sub || !jti || used.has(jti)) return null;
    used.set(jti, now + LIFETIME_SECONDS * 1000);
    return sub;
  } catch {
    return null;
  }
};
