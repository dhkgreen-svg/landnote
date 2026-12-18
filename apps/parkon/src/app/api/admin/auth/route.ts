import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_SESSION_COOKIE,
  checkRateLimit,
  createAdminSessionToken,
  isAdminRequest,
  verifyAdminPin,
} from '@/lib/serverAdminAuth';

export async function GET(req: NextRequest) {
  return NextResponse.json({ authenticated: isAdminRequest(req) });
}

export async function POST(req: NextRequest) {
  const rl = checkRateLimit(req, 'admin-auth', 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `너무 많은 로그인 시도입니다. ${rl.retryAfterSec}초 후 다시 시도해 주세요.` },
      { status: 429 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const pin = String(body?.pin || '').trim();
  if (!verifyAdminPin(pin)) {
    return NextResponse.json(
      { authenticated: false, error: '인증 실패: 잘못된 관리자 암호입니다.' },
      { status: 401 }
    );
  }

  const token = createAdminSessionToken();
  const res = NextResponse.json({ authenticated: true });
  res.cookies.set(ADMIN_SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 12 * 60 * 60,
  });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ authenticated: false });
  res.cookies.set(ADMIN_SESSION_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
  return res;
}
