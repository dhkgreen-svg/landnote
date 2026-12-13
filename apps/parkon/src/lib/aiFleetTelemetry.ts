'use client';

import type { GolfHoleShape, GolfRecommendedClub, GolfTeeBox, GolfTeeShotResult, SportMode } from '@/types/parkon';
import { getSavedMemberCode } from '@/lib/memberCodeUtils';

export type AiTelemetryEventType =
  | 'COURSE_SPEC_CHANGE'
  | 'HOLE_STRATEGY_STATS'
  | 'FIELD_CONDITION_REPORT'
  | 'OCR_CORRECTION';

export interface AiTelemetryEmitInput {
  sportType: SportMode;
  eventType: AiTelemetryEventType;
  courseId: string;
  courseName: string;
  payload: Record<string, unknown>;
}

export interface AiRewardNotification {
  id: string;
  message: string;
  creditsDelta: number;
  courseName?: string;
  createdAt: string;
  read?: boolean;
}

export interface CourseMasterOtaState {
  courseId: string;
  courseName: string;
  sportType: SportMode;
  totalCourses?: number;
  holesMetadata?: Array<{ hole: number; par: number; distanceMeter: number; tip?: string }>;
  teeBoxSpecs?: Record<string, Record<number, number>>; // teeBox -> holeNumber -> distanceMeter
  smartCaddyTips?: Record<number, {
    hole: number;
    avgDistanceMeter?: number;
    recommendedClub?: GolfRecommendedClub | string;
    holeShape?: GolfHoleShape | string;
    hazardRisk?: string;
    avgScore?: number;
    obRatePct?: number;
    sampleCount: number;
    summaryTip: string;
  }>;
  todayCondition?: {
    status: string;
    greenSpeed?: string;
    summary: string;
    hasPhoto?: boolean;
    updatedAt: string;
  };
  otaVersion: number;
  updatedAt: string;
}

const OPT_IN_STORAGE_KEY = 'parkon_ai_telemetry_optin_v1';
const CREDITS_STORAGE_KEY = 'parkon_ai_scan_credits_v1';
const NOTIFICATIONS_STORAGE_KEY = 'parkon_ai_reward_notifications_v1';

/** 개인정보 보호: 비공개 메모 원문 등 PII/사적 텍스트 키는 클라이언트 전송 전 완전 제거 */
const FORBIDDEN_PRIVATE_KEYS = new Set([
  'memo',
  'privateMemo',
  'private_memo',
  'paperNotePhotoUrl',
  'noteText',
  'rawMemo',
  'phone',
  'email',
]);

export function sanitizeTelemetryPayload(payload: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(payload || {})) {
    if (FORBIDDEN_PRIVATE_KEYS.has(k)) continue;
    if (v === undefined) continue;
    clean[k] = v;
  }
  return clean;
}

/** 기본 활성(true), 사용자가 언제든 해제 가능 */
export function isTelemetryOptIn(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return localStorage.getItem(OPT_IN_STORAGE_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function setTelemetryOptIn(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(OPT_IN_STORAGE_KEY, enabled ? 'true' : 'false');
    window.dispatchEvent(new CustomEvent('parkon_ai_optin_changed', { detail: enabled }));
  } catch {}
}

export function getLocalAiScanCredits(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = Number(localStorage.getItem(CREDITS_STORAGE_KEY) || '0');
    return Number.isFinite(raw) && raw >= 0 ? raw : 0;
  } catch {
    return 0;
  }
}

export function setLocalAiScanCredits(credits: number): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(CREDITS_STORAGE_KEY, String(Math.max(0, Math.floor(credits))));
    window.dispatchEvent(new CustomEvent('parkon_ai_credits_updated', { detail: credits }));
  } catch {}
}

export function getLocalRewardNotifications(): AiRewardNotification[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(NOTIFICATIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** 서버에서 내 무료 AI 스캔권 & 승인 보상 알림 동기화 */
export async function syncAiScanCreditsFromServer(): Promise<{ credits: number; notifications: AiRewardNotification[] }> {
  if (typeof window === 'undefined') return { credits: 0, notifications: [] };
  const memberCode = getSavedMemberCode();
  try {
    const res = await fetch(`/api/ai-fleet/telemetry?memberCode=${encodeURIComponent(memberCode)}`, {
      cache: 'no-store',
    });
    if (!res.ok) return { credits: getLocalAiScanCredits(), notifications: getLocalRewardNotifications() };
    const data = await res.json();
    const serverCredits = typeof data?.credits === 'number' ? data.credits : 0;
    const notifications = Array.isArray(data?.notifications) ? data.notifications : [];
    setLocalAiScanCredits(serverCredits);
    try {
      localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, JSON.stringify(notifications));
    } catch {}
    return { credits: serverCredits, notifications };
  } catch {
    return { credits: getLocalAiScanCredits(), notifications: getLocalRewardNotifications() };
  }
}

/** 비차단 AI 텔레메트리 큐 적재 (Opt-in OFF 시 즉시 무시) */
export async function emitAiTelemetry(input: AiTelemetryEmitInput): Promise<{ ok: boolean; skipped?: boolean; id?: string }> {
  if (typeof window === 'undefined') return { ok: false, skipped: true };
  if (!isTelemetryOptIn()) {
    return { ok: true, skipped: true };
  }

  const memberCode = getSavedMemberCode();
  const cleanPayload = sanitizeTelemetryPayload(input.payload);

  try {
    const res = await fetch('/api/ai-fleet/telemetry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        sportType: input.sportType === 'GOLF' ? 'GOLF' : 'PARK',
        eventType: input.eventType,
        courseId: input.courseId,
        courseName: input.courseName,
        memberCode,
        payload: cleanPayload,
      }),
    });
    if (!res.ok) return { ok: false };
    const data = await res.json();
    return { ok: true, id: data?.item?.id };
  } catch {
    return { ok: false };
  }
}

/** 특정 구장의 최신 OTA 마스터 상태 (AI 스마트 캐디 공략 팁 + 오늘의 구장 상태 + 티박스 전장) 조회 */
export async function fetchCourseMasterOta(courseId: string): Promise<CourseMasterOtaState | null> {
  if (!courseId) return null;
  try {
    const res = await fetch(`/api/ai-fleet/telemetry?courseId=${encodeURIComponent(courseId)}`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.courseMaster || null;
  } catch {
    return null;
  }
}

export type { GolfHoleShape, GolfRecommendedClub, GolfTeeBox, GolfTeeShotResult };
