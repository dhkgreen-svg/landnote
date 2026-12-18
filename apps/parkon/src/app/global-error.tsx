'use client';

import React, { useEffect } from 'react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    const msg = String(error?.message || error?.name || '');
    const isChunkErr = /ChunkLoadError|Loading chunk .* failed|Failed to fetch dynamically imported module/i.test(msg);
    if (isChunkErr && typeof window !== 'undefined') {
      try {
        const last = Number(sessionStorage.getItem('parky_chunk_reload_at') || 0);
        if (Date.now() - last > 15000) {
          sessionStorage.setItem('parky_chunk_reload_at', String(Date.now()));
          window.location.reload();
        }
      } catch {}
    }
  }, [error]);

  return (
    <html lang="ko">
      <body style={{ margin: 0, fontFamily: 'sans-serif', background: '#fafaf9', color: '#1c1917' }}>
        <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <div style={{ maxWidth: 360, width: '100%', background: '#fff', borderRadius: 24, padding: 24, textAlign: 'center', boxShadow: '0 10px 30px rgba(0,0,0,0.08)' }}>
            <div style={{ fontSize: 32, marginBottom: 8 }}>⛳</div>
            <h2 style={{ fontSize: 16, fontWeight: 900, margin: '0 0 8px' }}>파키 앱 최신 버전 업데이트</h2>
            <p style={{ fontSize: 13, color: '#57534e', lineHeight: 1.5, margin: '0 0 16px' }}>
              앱이 방금 업데이트되어 화면 새로고침이 필요합니다.
            </p>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                onClick={() => window.location.reload()}
                style={{ flex: 1, padding: '12px 16px', borderRadius: 14, border: 'none', background: '#047857', color: '#fff', fontWeight: 800, fontSize: 13, cursor: 'pointer' }}
              >
                새로고침
              </button>
              <button
                type="button"
                onClick={() => reset()}
                style={{ padding: '12px 16px', borderRadius: 14, border: 'none', background: '#f5f5f4', color: '#44403c', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}
              >
                다시 시도
              </button>
            </div>
          </div>
        </div>
      </body>
    </html>
  );
}
