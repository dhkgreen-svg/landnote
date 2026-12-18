'use client';

import React, { useEffect } from 'react';

export default function AppError({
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
    <div className="min-h-[70vh] flex items-center justify-center p-6 bg-stone-50">
      <div className="max-w-sm w-full bg-white rounded-3xl border border-stone-200 shadow-lg p-6 text-center space-y-4">
        <div className="text-3xl">⛳</div>
        <h2 className="text-base font-black text-stone-900">
          파키 앱 화면을 새로고침해 주세요
        </h2>
        <p className="text-xs text-stone-600 leading-relaxed">
          새 버전 업데이트 직후 이전 캐시와 충돌이 발생했습니다. 아래 버튼을 누르면 최신 화면으로 바로 복구됩니다.
        </p>
        {error?.message && (
          <p className="text-[10px] font-mono text-stone-400 bg-stone-100 rounded-xl px-3 py-2 break-all text-left">
            {error.message}
          </p>
        )}
        <div className="flex flex-col gap-2">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="flex-1 py-3 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-black cursor-pointer"
            >
              최신 버전 새로고침
            </button>
            <button
              type="button"
              onClick={() => reset()}
              className="px-4 py-3 rounded-2xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold cursor-pointer"
            >
              다시 시도
            </button>
          </div>
          <button
            type="button"
            onClick={async () => {
              try {
                if ('caches' in window) {
                  const keys = await caches.keys();
                  await Promise.all(keys.map((k) => caches.delete(k)));
                }
                if ('serviceWorker' in navigator) {
                  const regs = await navigator.serviceWorker.getRegistrations();
                  await Promise.all(regs.map((r) => r.unregister()));
                }
              } catch {}
              window.location.href = '/?source=pwa&v=' + Date.now();
            }}
            className="w-full py-2.5 rounded-2xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-xs font-black cursor-pointer"
          >
            🧹 앱 캐시 완전 비우고 다시 열기
          </button>
        </div>
      </div>
    </div>
  );
}
