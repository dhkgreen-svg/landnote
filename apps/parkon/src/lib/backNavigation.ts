'use client';

import { useEffect, useRef, useState } from 'react';

type BackEntry = {
  id: string;
  order: number;
  onBack: () => void;
};

const backStack: BackEntry[] = [];
let idSeq = 0;
let orderSeq = 0;
const listeners = new Set<() => void>();

let inAppRouteStack: string[] = [];
let pendingFallbackReplace = false;

function normalizePath(pathname: string): string {
  const clean = (pathname || '/').split('?')[0].split('#')[0];
  return clean || '/';
}

function notifyStackChange() {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore listener errors
    }
  });
}

export function allocateBackOrder(): number {
  return ++orderSeq;
}

export function pushBackHandler(onBack: () => void, order?: number): string {
  const id = `parky_back_${++idSeq}`;
  const entryOrder = typeof order === 'number' && order > 0 ? order : ++orderSeq;
  const insertIdx = backStack.findIndex((entry) => entry.order > entryOrder);
  if (insertIdx === -1) {
    backStack.push({ id, order: entryOrder, onBack });
  } else {
    backStack.splice(insertIdx, 0, { id, order: entryOrder, onBack });
  }
  notifyStackChange();
  return id;
}

export function removeBackHandler(id: string) {
  const idx = backStack.findIndex((entry) => entry.id === id);
  if (idx !== -1) {
    backStack.splice(idx, 1);
    notifyStackChange();
  }
}

export function popAndRunBackHandler(): boolean {
  const top = backStack.pop();
  if (!top) return false;
  notifyStackChange();
  try {
    top.onBack();
  } catch {
    // ignore callback errors
  }
  return true;
}

export function getBackStackSize(): number {
  return backStack.length;
}

export function subscribeBackStack(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function initInAppRoute(pathname: string) {
  inAppRouteStack = [normalizePath(pathname)];
}

export function recordInAppRouteChange(
  nextPathname: string,
  mode: 'push' | 'pop' | 'replace'
) {
  const p = normalizePath(nextPathname);
  if (inAppRouteStack.length === 0) {
    inAppRouteStack = [p];
    return;
  }
  if (mode === 'replace') {
    inAppRouteStack[inAppRouteStack.length - 1] = p;
    return;
  }
  if (mode === 'pop') {
    if (inAppRouteStack.length > 1 && inAppRouteStack[inAppRouteStack.length - 2] === p) {
      inAppRouteStack.pop();
    } else {
      const idx = inAppRouteStack.lastIndexOf(p);
      if (idx !== -1) {
        inAppRouteStack = inAppRouteStack.slice(0, idx + 1);
      } else {
        inAppRouteStack = [p];
      }
    }
    return;
  }
  if (inAppRouteStack[inAppRouteStack.length - 1] !== p) {
    inAppRouteStack.push(p);
    if (inAppRouteStack.length > 50) {
      inAppRouteStack = inAppRouteStack.slice(-50);
    }
  }
}

export function getInAppDepth(): number {
  return Math.max(0, inAppRouteStack.length - 1);
}

export function markPendingFallbackReplace() {
  pendingFallbackReplace = true;
}

export function consumePendingFallbackReplace(): boolean {
  const v = pendingFallbackReplace;
  pendingFallbackReplace = false;
  return v;
}

export function getCurrentRouteGuardDepth(
  expectedPath?: string,
  expectedMountId?: string
): number {
  if (typeof window === 'undefined') return 0;
  const state = window.history.state;
  if (!state || typeof state !== 'object' || state.__parkyGuard !== true) return 0;
  if (expectedPath && state.__parkyPath !== expectedPath) return 0;
  if (expectedMountId && state.__parkyMountId !== expectedMountId) return 0;
  return typeof state.__parkyDepth === 'number' && Number.isFinite(state.__parkyDepth)
    ? Math.max(0, state.__parkyDepth)
    : 0;
}

export function getSmartFallbackPath(pathname: string): string {
  const p = normalizePath(pathname);
  if (p.startsWith('/club/')) return '/club';
  if (p.startsWith('/guide/')) return '/guide';
  if (p.startsWith('/admin/')) return '/admin';
  if (p === '/rules/official') return '/rules';
  return '/';
}

/**
 * Navigates strictly 1 step back:
 * 1) If any modal/popup/in-page view handler is stacked, closes/pops only the topmost layer.
 * 2) If there is an in-app previous route in history, steps back cleanly (unwinding leftover guards).
 * 3) If opened directly on a subpage (inAppDepth === 0), replaces to the logical parent fallback without exiting or creating a forward loop.
 */
export function navigateBackOneStep(
  router: { back: () => void; replace: (href: string) => void },
  fallbackHref?: string
): void {
  if (getBackStackSize() > 0) {
    popAndRunBackHandler();
    return;
  }
  if (typeof window === 'undefined') return;
  const nowPath = window.location.pathname || '/';
  const targetFallback = fallbackHref || getSmartFallbackPath(nowPath);

  if (getInAppDepth() > 0) {
    const depth = getCurrentRouteGuardDepth(nowPath);
    const steps = depth + 1;
    if (window.history.length > steps) {
      window.history.go(-steps);
      return;
    }
  }

  markPendingFallbackReplace();
  recordInAppRouteChange(targetFallback, 'replace');
  router.replace(targetFallback);
}

/**
 * Registers a LIFO back-button handler whenever `active` is true.
 * Preserves registration order and automatically re-arms if `onBack` keeps `active` true
 * (e.g., round exit confirmation or multi-step in-page history).
 */
export function useBackHandler(active: boolean, onBack: () => void) {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;
  const orderRef = useRef<number>(0);
  const [rearmSeq, setRearmSeq] = useState(0);

  if (!active) {
    orderRef.current = 0;
  } else if (orderRef.current === 0) {
    orderRef.current = allocateBackOrder();
  }

  useEffect(() => {
    if (!active) return;
    const order = orderRef.current || allocateBackOrder();
    orderRef.current = order;
    const id = pushBackHandler(() => {
      onBackRef.current();
      setRearmSeq((s) => s + 1);
    }, order);
    return () => {
      removeBackHandler(id);
    };
  }, [active, rearmSeq]);
}
