'use client';

import React, { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  consumePendingFallbackReplace,
  getBackStackSize,
  getCurrentRouteGuardDepth,
  getInAppDepth,
  getSmartFallbackPath,
  initInAppRoute,
  popAndRunBackHandler,
  recordInAppRouteChange,
  subscribeBackStack,
} from '@/lib/backNavigation';

const EXIT_TOAST_DURATION_MS = 2200;
const SAME_TAP_PUSH_LOCK_MS = 25;

function hasActiveUserGesture(): boolean {
  if (typeof navigator === 'undefined') return false;
  if ('userActivation' in navigator) {
    return Boolean(
      (navigator as Navigator & { userActivation?: { isActive?: boolean } }).userActivation?.isActive
    );
  }
  return true;
}

function getVisibleFixedOverlays(): HTMLElement[] {
  if (typeof document === 'undefined') return [];
  const candidates = Array.from(document.querySelectorAll<HTMLElement>('div.fixed.inset-0'));
  return candidates.filter((el) => {
    const testId = el.getAttribute('data-testid');
    if (
      testId === 'back-exit-toast' ||
      testId === 'glove-voice-jumbo-idle' ||
      el.getAttribute('data-back-ignore') === 'true'
    ) {
      return false;
    }
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.pointerEvents === 'none') {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width >= window.innerWidth * 0.6 && rect.height >= window.innerHeight * 0.5;
  });
}

function tryCloseTopDomModal(): boolean {
  const overlays = getVisibleFixedOverlays();
  if (overlays.length === 0) return false;

  // Pick topmost overlay by highest z-index, then DOM order
  const sorted = [...overlays].sort((a, b) => {
    const za = parseInt(window.getComputedStyle(a).zIndex || '0', 10) || 0;
    const zb = parseInt(window.getComputedStyle(b).zIndex || '0', 10) || 0;
    return za - zb;
  });
  const topOverlay = sorted[sorted.length - 1];
  const buttons = Array.from(topOverlay.querySelectorAll<HTMLButtonElement>('button:not([disabled])'));

  // Priority 1: Explicit close/back button (✕ / ← / aria-label / title / lucide-x / chevron-left)
  const explicitClose = buttons.find((btn) => {
    const txt = (btn.innerText || btn.textContent || '').trim();
    const aria = (btn.getAttribute('aria-label') || '').trim();
    const title = (btn.getAttribute('title') || '').trim();
    const hasXIcon = Boolean(btn.querySelector('svg.lucide-x'));
    const hasBackIcon = Boolean(btn.querySelector('svg.lucide-chevron-left, svg.lucide-arrow-left'));
    return (
      txt === '✕' ||
      txt === '×' ||
      txt === 'X' ||
      aria.includes('닫기') ||
      aria.includes('이전') ||
      title.includes('닫기') ||
      title.includes('이전') ||
      (hasXIcon && (txt.length <= 6 || txt.includes('닫기'))) ||
      (hasBackIcon &&
        (txt.length === 0 || txt.includes('이전') || txt.includes('돌아가기') || txt.includes('뒤로')))
    );
  });
  if (explicitClose) {
    explicitClose.click();
    return true;
  }

  // Priority 2: Bottom footer "닫기" / "이전으로" / "돌아가기" / "취소" / step-back buttons
  const textClose = buttons.find((btn) => {
    const txt = (btn.innerText || btn.textContent || '').trim();
    return (
      txt === '닫기' ||
      txt === '창 닫기' ||
      txt === '취소' ||
      txt === '확인 및 닫기' ||
      txt === '이전' ||
      txt === '이전으로' ||
      txt === '← 이전' ||
      txt === '← 이전으로' ||
      txt === '← 목록' ||
      txt === '← 전체 순위' ||
      txt === '← 조별 보드' ||
      txt === '< 이전으로' ||
      txt === '돌아가기'
    );
  });
  if (textClose) {
    textClose.click();
    return true;
  }

  return false;
}

export function BackNavigationProvider() {
  const pathname = usePathname();
  const router = useRouter();
  const [showExitToast, setShowExitToast] = useState(false);

  const lastPathRef = useRef<string>(pathname || '/');
  const inAppDepthRef = useRef<number>(0);
  const initialMountRef = useRef<boolean>(true);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isExitWindowOpenRef = useRef<boolean>(false);
  const steppingPastStaleGuardRef = useRef<boolean>(false);
  const isHandlingPopStateRef = useRef<boolean>(false);
  const lastGesturePushAtRef = useRef<number>(0);
  const mountSessionIdRef = useRef<string>(`m_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const prevStackSizeRef = useRef<number>(0);

  const clearExitToast = () => {
    if (exitTimerRef.current) {
      clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
    isExitWindowOpenRef.current = false;
    setShowExitToast(false);
  };

  /**
   * Pushes a depth-tracked guard entry onto browser history.
   *
   * Chromium History Manipulation Intervention rules:
   * - Never call pushState without userActivation.isActive === true while a route has depth > 0
   *   or during initial mount / popstate reactions, or Chrome marks entries as skippable.
   * - At most 1 guard push per physical tap (25ms lock prevents label->input / Enter->click double push).
   */
  const pushRouteGuard = (allowUnactivatedAtZero = false): boolean => {
    if (typeof window === 'undefined') return false;
    try {
      const nowPath = window.location.pathname || '/';
      const curDepth = getCurrentRouteGuardDepth(nowPath, mountSessionIdRef.current);
      const bypassActivation = allowUnactivatedAtZero && curDepth === 0;

      if (!bypassActivation) {
        if (isHandlingPopStateRef.current) return false;
        if (!hasActiveUserGesture()) return false;
        if (Date.now() - lastGesturePushAtRef.current < SAME_TAP_PUSH_LOCK_MS) return false;
      }

      const currentState =
        window.history.state && typeof window.history.state === 'object'
          ? window.history.state
          : {};
      const nextDepth = curDepth + 1;

      window.history.pushState(
        {
          ...currentState,
          __parkyGuard: true,
          __parkyMountId: mountSessionIdRef.current,
          __parkyPath: nowPath,
          __parkyDepth: nextDepth,
          __parkyGuardSeq: Date.now() + Math.random(),
        },
        '',
        window.location.href
      );
      lastGesturePushAtRef.current = Date.now();
      return true;
    } catch {
      return false;
    }
  };

  // Track route changes without poisoning Entry 0 via unactivated pushState on mount
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const currentPath = pathname || window.location.pathname || '/';

    if (initialMountRef.current) {
      initialMountRef.current = false;
      lastPathRef.current = currentPath;
      initInAppRoute(currentPath);
      inAppDepthRef.current = getInAppDepth();
      return;
    }

    if (currentPath !== lastPathRef.current) {
      const wasReplace = consumePendingFallbackReplace();
      if (steppingPastStaleGuardRef.current || wasReplace) {
        steppingPastStaleGuardRef.current = false;
        recordInAppRouteChange(currentPath, 'replace');
      } else {
        recordInAppRouteChange(currentPath, 'push');
      }
      inAppDepthRef.current = getInAppDepth();
      lastPathRef.current = currentPath;
    }

    clearExitToast();
  }, [pathname]);

  // Clear exit toast when a modal registers, and push a single guard ONLY when user-activated at depth 0
  useEffect(() => {
    const unsubscribe = subscribeBackStack(() => {
      const nextSize = getBackStackSize();
      const grew = nextSize > prevStackSizeRef.current;
      prevStackSizeRef.current = nextSize;
      if (nextSize > 0) {
        clearExitToast();
        if (grew && !isHandlingPopStateRef.current && hasActiveUserGesture()) {
          const nowPath = window.location.pathname || '/';
          if (getCurrentRouteGuardDepth(nowPath, mountSessionIdRef.current) === 0) {
            pushRouteGuard(false);
          }
        }
      }
    });
    return unsubscribe;
  }, []);

  // Harvest real user activation (capture-phase click / keydown only — NEVER touch pointerdown!)
  // Builds a small reservoir of 100%-Chromium-verified non-skippable history stops (max 1 per tap).
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleTrustedGesture = (e: Event) => {
      if (!e.isTrusted) return;
      if (e.type === 'keydown') {
        const ke = e as KeyboardEvent;
        if (ke.key === 'Escape' || ke.key === 'Shift' || ke.key === 'Control' || ke.key === 'Alt' || ke.key === 'Meta') {
          return;
        }
        if (ke.key === 'Enter' || ke.key === ' ') {
          const target = ke.target as HTMLElement | null;
          if (target?.closest('button, a, input, select, textarea, [role="button"]')) {
            return;
          }
        }
      }

      if (e.type === 'click') {
        const me = e as MouseEvent;
        if (me.metaKey || me.ctrlKey || me.shiftKey || me.altKey || me.button !== 0) {
          // Non-standard link interaction
        } else {
          const anchor = (me.target as HTMLElement | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
          if (anchor && !anchor.hasAttribute('download') && anchor.target !== '_blank') {
            try {
              const targetUrl = new URL(anchor.href, window.location.href);
              if (
                targetUrl.origin === window.location.origin &&
                targetUrl.pathname !== window.location.pathname
              ) {
                // Let Next.js <Link> consume this clean user activation for the real route transition
                return;
              }
            } catch {
              // ignore malformed href
            }
          }
        }
      }

      if (isExitWindowOpenRef.current) {
        clearExitToast();
      }

      const nowPath = window.location.pathname || '/';
      const curDepth = getCurrentRouteGuardDepth(nowPath, mountSessionIdRef.current);
      const desiredDepth = Math.min(8, Math.max(getBackStackSize() + getVisibleFixedOverlays().length + 2, 3));
      if (curDepth < desiredDepth) {
        pushRouteGuard(false);
      }
    };

    window.addEventListener('click', handleTrustedGesture, true);
    window.addEventListener('keydown', handleTrustedGesture, true);
    return () => {
      window.removeEventListener('click', handleTrustedGesture, true);
      window.removeEventListener('keydown', handleTrustedGesture, true);
    };
  }, []);

  // Global popstate listener for Android/browser back button
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handlePopState = () => {
      isHandlingPopStateRef.current = true;
      try {
        const nowPath = window.location.pathname || '/';
        const prevPath = lastPathRef.current;

        // Case 1: Real route navigation (e.g. /courses -> /)
        if (nowPath !== prevPath) {
          lastPathRef.current = nowPath;
          recordInAppRouteChange(nowPath, 'pop');
          inAppDepthRef.current = getInAppDepth();
          steppingPastStaleGuardRef.current = false;
          if (nowPath === '/') {
            setTimeout(() => {
              if (
                window.location.pathname === '/' &&
                getCurrentRouteGuardDepth('/', mountSessionIdRef.current) === 0 &&
                !isExitWindowOpenRef.current
              ) {
                pushRouteGuard(true);
              }
            }, 0);
          }
          return;
        }

        // Case 2: Same path (one of our __parkyGuard sentinels was just popped)
        // 2-A: Close topmost registered modal/popup first (LIFO)
        if (getBackStackSize() > 0) {
          popAndRunBackHandler();
          if (
            getBackStackSize() === 0 &&
            nowPath === '/' &&
            getCurrentRouteGuardDepth('/', mountSessionIdRef.current) === 0 &&
            !isExitWindowOpenRef.current
          ) {
            pushRouteGuard(true);
          }
          return;
        }

        // 2-A-Fallback: Universal safety net for any inline fixed-inset-0 modal anywhere in the app
        if (tryCloseTopDomModal()) {
          if (
            nowPath === '/' &&
            getCurrentRouteGuardDepth('/', mountSessionIdRef.current) === 0 &&
            !isExitWindowOpenRef.current
          ) {
            pushRouteGuard(true);
          }
          return;
        }

        // 2-B: No modal open on Home screen -> 2.2-second double-back exit confirmation
        if (nowPath === '/') {
          const remDepth = getCurrentRouteGuardDepth('/', mountSessionIdRef.current);
          if (isExitWindowOpenRef.current) {
            // Second back press within window -> unwind all remaining Home guards + Entry 0 atomically
            setTimeout(() => {
              window.history.go(-(remDepth + 1));
            }, 0);
            return;
          }
          isExitWindowOpenRef.current = true;
          setShowExitToast(true);
          if (remDepth === 0) {
            pushRouteGuard(true);
          }
          if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
          exitTimerRef.current = setTimeout(() => {
            isExitWindowOpenRef.current = false;
            setShowExitToast(false);
            if (
              window.location.pathname === '/' &&
              getCurrentRouteGuardDepth('/', mountSessionIdRef.current) === 0
            ) {
              pushRouteGuard(true);
            }
          }, EXIT_TOAST_DURATION_MS);
          return;
        }

        // 2-C: No modal open on a sub-page
        const remDepth = getCurrentRouteGuardDepth(nowPath, mountSessionIdRef.current);
        if (inAppDepthRef.current === 0) {
          // Direct entry (share link / bookmark) -> safely go to logical parent fallback instead of closing app
          const targetFallback = getSmartFallbackPath(nowPath);
          steppingPastStaleGuardRef.current = true;
          recordInAppRouteChange(targetFallback, 'replace');
          inAppDepthRef.current = getInAppDepth();
          setTimeout(() => {
            router.replace(targetFallback);
          }, 0);
          return;
        }

        // Arrived from another in-app page -> unwind all same-route guards in 1 atomic jump
        const steps = remDepth + 1;
        steppingPastStaleGuardRef.current = true;
        if (window.history.length > steps) {
          setTimeout(() => {
            window.history.go(-steps);
          }, 0);
        } else {
          const targetFallback = getSmartFallbackPath(nowPath);
          recordInAppRouteChange(targetFallback, 'replace');
          inAppDepthRef.current = getInAppDepth();
          setTimeout(() => {
            router.replace(targetFallback);
          }, 0);
        }
      } finally {
        setTimeout(() => {
          isHandlingPopStateRef.current = false;
        }, 0);
      }
    };

    window.addEventListener('popstate', handlePopState);

    const handleEscapeKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || e.defaultPrevented) return;
      if (getBackStackSize() > 0) {
        e.preventDefault();
        e.stopPropagation();
        popAndRunBackHandler();
        return;
      }
      if (tryCloseTopDomModal()) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', handleEscapeKey, true);

    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('keydown', handleEscapeKey, true);
      if (exitTimerRef.current) {
        clearTimeout(exitTimerRef.current);
      }
    };
  }, [router]);

  if (!showExitToast) return null;

  return (
    <div
      data-testid="back-exit-toast"
      style={{ backgroundColor: 'rgba(24, 24, 27, 0.94)' }}
      className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[9999] px-5 py-3 rounded-full text-white text-sm font-black shadow-2xl border border-white/20 whitespace-nowrap pointer-events-none"
    >
      뒤로가기를 한 번 더 누르면 앱이 종료됩니다
    </div>
  );
}
