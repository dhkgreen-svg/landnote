import crypto from 'node:crypto';
import { NextRequest } from 'next/server';

export const ADMIN_SESSION_COOKIE = 'parky_admin_session';

function getAdminPinSecret(): string {
  return process.env.PARKY_ADMIN_PIN || process.env.ADMIN_PIN || '768517';
}

function getSigningKey(): string {
  return process.env.ADMIN_SESSION_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || `parky-sec-${getAdminPinSecret()}`;
}

export function verifyAdminPin(pin: string): boolean {
  const expected = getAdminPinSecret();
  if (!pin || pin.length !== expected.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(pin, 'utf8'), Buffer.from(expected, 'utf8'));
  } catch {
    return false;
  }
}

export function createAdminSessionToken(ttlMs = 12 * 60 * 60 * 1000): string {
  const exp = String(Date.now() + ttlMs);
  const sig = crypto.createHmac('sha256', getSigningKey()).update(exp).digest('hex');
  return `${exp}.${sig}`;
}

export function verifyAdminSessionToken(token?: string | null): boolean {
  if (!token || !token.includes('.')) return false;
  const [expStr, sig] = token.split('.');
  const exp = Number(expStr);
  if (!expStr || !sig || Number.isNaN(exp) || Date.now() > exp) return false;
  const expectedSig = crypto.createHmac('sha256', getSigningKey()).update(expStr).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(sig, 'utf8'), Buffer.from(expectedSig, 'utf8'));
  } catch {
    return false;
  }
}

export function isAdminRequest(req: NextRequest): boolean {
  const cookieToken = req.cookies.get(ADMIN_SESSION_COOKIE)?.value;
  if (verifyAdminSessionToken(cookieToken)) return true;

  const headerPin = req.headers.get('x-admin-pin') || '';
  if (headerPin && verifyAdminPin(headerPin)) return true;

  // Backward-compatible fallback for explicit server/CLI calls using ?pin=
  const queryPin = req.nextUrl?.searchParams?.get('pin') || '';
  if (queryPin && verifyAdminPin(queryPin)) return true;

  return false;
}

// Lightweight in-memory sliding-window rate limiter to protect Gemini/OCR APIs from abuse
type RateBucket = { count: number; resetAt: number };

function getRateMap(): Map<string, RateBucket> {
  const g = globalThis as any;
  if (!g.__parkyRateLimitMap) {
    g.__parkyRateLimitMap = new Map<string, RateBucket>();
  }
  return g.__parkyRateLimitMap;
}

export function getClientIp(req: NextRequest): string {
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) return fwd.split(',')[0].trim();
  return req.headers.get('x-real-ip') || 'unknown';
}

export function checkRateLimit(
  req: NextRequest,
  bucketName: string,
  maxRequests = 20,
  windowMs = 60_000
): { allowed: boolean; remaining: number; retryAfterSec: number } {
  const ip = getClientIp(req);
  const key = `${bucketName}:${ip}`;
  const map = getRateMap();
  const now = Date.now();

  if (map.size > 5000) {
    map.forEach((v, k) => {
      if (v.resetAt <= now) map.delete(k);
    });
  }

  const cur = map.get(key);
  if (!cur || cur.resetAt <= now) {
    map.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: maxRequests - 1, retryAfterSec: 0 };
  }

  if (cur.count >= maxRequests) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec: Math.max(1, Math.ceil((cur.resetAt - now) / 1000)),
    };
  }

  cur.count += 1;
  return { allowed: true, remaining: maxRequests - cur.count, retryAfterSec: 0 };
}
