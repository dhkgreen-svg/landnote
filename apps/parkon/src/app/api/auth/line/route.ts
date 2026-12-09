import { NextRequest, NextResponse } from 'next/server';

const LINE_CHANNEL_ID = process.env.LINE_CHANNEL_ID || process.env.NEXT_PUBLIC_LINE_CHANNEL_ID || '';
const LINE_CHANNEL_SECRET = process.env.LINE_CHANNEL_SECRET || '';

/**
 * GET /api/auth/line
 * 1) ?action=status : LINE OAuth 환경변수 설정 여부 확인
 * 2) ?code=...       : LINE Login v2.1 OAuth 콜백 처리 후 클라이언트에 프로필 전달
 * 3) 기본 호출       : LINE 공식 OAuth 인증 화면으로 리다이렉트
 */
export async function GET(req: NextRequest) {
  const { searchParams, origin } = new URL(req.url);
  const action = searchParams.get('action');

  if (action === 'status') {
    return NextResponse.json({
      configured: Boolean(LINE_CHANNEL_ID && LINE_CHANNEL_SECRET),
    });
  }

  const code = searchParams.get('code');
  const errorParam = searchParams.get('error');

  if (errorParam) {
    return NextResponse.redirect(`${origin}/?line_auth_error=${encodeURIComponent(errorParam)}`);
  }

  if (!LINE_CHANNEL_ID || !LINE_CHANNEL_SECRET) {
    return NextResponse.redirect(`${origin}/?line_auth_error=not_configured`);
  }

  const redirectUri = `${origin}/api/auth/line`;

  // 콜백: authorization code -> access token -> LINE profile
  if (code) {
    try {
      const tokenBody = new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
        client_id: LINE_CHANNEL_ID,
        client_secret: LINE_CHANNEL_SECRET,
      });

      const tokenRes = await fetch('https://api.line.me/oauth2/v2.1/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: tokenBody.toString(),
      });

      if (!tokenRes.ok) {
        return NextResponse.redirect(`${origin}/?line_auth_error=token_exchange_failed`);
      }

      const tokenJson = await tokenRes.json();
      const accessToken = tokenJson?.access_token;
      if (!accessToken) {
        return NextResponse.redirect(`${origin}/?line_auth_error=missing_token`);
      }

      const profRes = await fetch('https://api.line.me/v2/profile', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!profRes.ok) {
        return NextResponse.redirect(`${origin}/?line_auth_error=profile_failed`);
      }

      const prof = await profRes.json();
      const payload = encodeURIComponent(
        JSON.stringify({
          provider: 'line',
          userId: String(prof.userId || ''),
          displayName: String(prof.displayName || 'プレーヤー'),
          pictureUrl: String(prof.pictureUrl || ''),
        })
      );
      return NextResponse.redirect(`${origin}/?line_auth_profile=${payload}`);
    } catch {
      return NextResponse.redirect(`${origin}/?line_auth_error=unexpected`);
    }
  }

  // OAuth 시작
  const state = Math.random().toString(36).slice(2, 14);
  const authUrl = new URL('https://access.line.me/oauth2/v2.1/authorize');
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('client_id', LINE_CHANNEL_ID);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('scope', 'profile openid');

  return NextResponse.redirect(authUrl.toString());
}
