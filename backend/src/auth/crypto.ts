import { Algorithm, hash, verify } from '@node-rs/argon2';
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { jwtVerify, SignJWT } from 'jose';

import { config } from '../config.js';

// OWASP-recommended Argon2id parameters (19 MiB, 2 iterations, 1 lane).
const ARGON2_OPTIONS = { algorithm: Algorithm.Argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 };

export const hashPassword = (password: string) => hash(password, ARGON2_OPTIONS);

export async function verifyPassword(passwordHash: string, password: string) {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

/** Burns the same time as a real verification, so unknown emails can't be detected by timing. */
let dummyHash: Promise<string> | null = null;
export async function verifyDummyPassword(password: string) {
  dummyHash ??= hashPassword('stayhail-timing-equaliser');
  await verifyPassword(await dummyHash, password);
  return false;
}

const jwtKey = new TextEncoder().encode(config.JWT_SECRET);
const ISSUER = 'stayhail-api';
const AUDIENCE = 'stayhail';

export async function signAccessToken(user: { id: string; email: string | null }) {
  return new SignJWT({ role: 'authenticated', email: user.email ?? undefined })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(user.id)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${config.ACCESS_TOKEN_TTL_SECONDS}s`)
    .sign(jwtKey);
}

export async function verifyAccessToken(token: string) {
  const { payload } = await jwtVerify(token, jwtKey, { issuer: ISSUER, audience: AUDIENCE, algorithms: ['HS256'] });
  if (!payload.sub || payload.role !== 'authenticated') throw new Error('invalid token');
  return { userId: payload.sub, email: (payload.email as string | undefined) ?? null };
}

/** Short-lived token granting read access to one private file (used for <img src>/links). */
export async function signFileToken(bucket: string, name: string, ttlSeconds = 300) {
  return new SignJWT({ b: bucket, n: name })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuer(ISSUER)
    .setAudience('stayhail-file')
    .setExpirationTime(`${ttlSeconds}s`)
    .sign(jwtKey);
}

export async function verifyFileToken(token: string) {
  const { payload } = await jwtVerify(token, jwtKey, { issuer: ISSUER, audience: 'stayhail-file', algorithms: ['HS256'] });
  return { bucket: String(payload.b), name: String(payload.n) };
}

export const newRefreshToken = () => randomBytes(32).toString('base64url');
export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

export const newOneTimeCode = () => randomInt(0, 1_000_000).toString().padStart(6, '0');
export const hashOneTimeCode = (userId: string, purpose: string, code: string) =>
  createHmac('sha256', config.OTP_SECRET).update(`${userId}:${purpose}:${code}`).digest('hex');

export function safeEqualHex(a: string, b: string) {
  const ab = Buffer.from(a, 'hex');
  const bb = Buffer.from(b, 'hex');
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}
