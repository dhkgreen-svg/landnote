'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { navigateBackOneStep } from '@/lib/backNavigation';

interface PageBackButtonProps {
  fallbackHref?: string;
  className?: string;
  title?: string;
  children: React.ReactNode;
  'data-testid'?: string;
}

/**
 * Renders a standardized 1-step back button that returns strictly to the immediately
 * preceding popup/step/in-app page, or replaces to `fallbackHref` on direct entry.
 */
export function PageBackButton({
  fallbackHref,
  className,
  title,
  children,
  'data-testid': testId,
}: PageBackButtonProps) {
  const router = useRouter();
  return (
    <button
      type="button"
      data-testid={testId}
      title={title}
      onClick={() => navigateBackOneStep(router, fallbackHref)}
      className={`cursor-pointer ${className || ''}`}
    >
      {children}
    </button>
  );
}
