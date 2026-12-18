'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  CheckCircle2,
  Cpu,
  Database,
  Radio,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Award,
  XCircle,
} from 'lucide-react';
import type { AiFleetProposal, AiTelemetryQueueItem } from '@/lib/aiFleetServer';
import type { CourseMasterOtaState } from '@/lib/aiFleetTelemetry';
import { PageBackButton } from '@/components/PageBackButton';

interface FleetDashboardSummary {
  totalQueue: number;
  pendingQueue: number;
  parkQueueCount: number;
  golfQueueCount: number;
  pendingProposals: number;
  approvedProposals: number;
  otaCoursesCount: number;
  totalCreditsAwarded: number;
}

export default function AdminAiFleetPage() {
  const [queue, setQueue] = useState<AiTelemetryQueueItem[]>([]);
  const [proposals, setProposals] = useState<AiFleetProposal[]>([]);
  const [coursesMaster, setCoursesMaster] = useState<CourseMasterOtaState[]>([]);
  const [summary, setSummary] = useState<FleetDashboardSummary | null>(null);
  const [sportFilter, setSportFilter] = useState<'ALL' | 'PARK' | 'GOLF'>('ALL');
  const [loading, setLoading] = useState<boolean>(true);
  const [batchRunning, setBatchRunning] = useState<boolean>(false);
  const [actionId, setActionId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [authRequired, setAuthRequired] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/ai-fleet/admin', { cache: 'no-store' });
      if (res.status === 401) {
        setAuthRequired(true);
        return;
      }
      const data = await res.json();
      if (data?.success) {
        setAuthRequired(false);
        setQueue(data.queue || []);
        setProposals(data.proposals || []);
        setCoursesMaster(data.coursesMaster || []);
        setSummary(data.summary || null);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinInput.trim()) return;
    setAuthSubmitting(true);
    setAuthError(null);
    try {
      const res = await fetch('/api/admin/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: pinInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setAuthError(data?.error || '관리자 PIN이 올바르지 않습니다.');
        return;
      }
      setPinInput('');
      setAuthRequired(false);
      await loadDashboard();
    } catch {
      setAuthError('인증 요청 중 오류가 발생했습니다.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleRunBatch = async () => {
    setBatchRunning(true);
    try {
      const res = await fetch('/api/ai-fleet/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'RUN_AI_BATCH' }),
      });
      const data = await res.json();
      if (data?.success) {
        setQueue(data.queue || []);
        setProposals(data.proposals || []);
        setCoursesMaster(data.coursesMaster || []);
        setSummary(data.summary || null);
        setToast(
          `🤖 Gemini AI 교차 검증 완료: 대기 데이터 ${data.processedCount || 0}건 정제 ➔ 신규 제안서 ${
            (data.createdProposals || []).length
          }건 생성`
        );
      }
    } finally {
      setBatchRunning(false);
    }
  };

  const handleReviewProposal = async (proposalId: string, action: 'APPROVE_OTA' | 'REJECT') => {
    setActionId(proposalId);
    try {
      const res = await fetch('/api/ai-fleet/admin', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ proposalId, action }),
      });
      const data = await res.json();
      if (data?.success) {
        setQueue(data.queue || []);
        setProposals(data.proposals || []);
        setCoursesMaster(data.coursesMaster || []);
        setSummary(data.summary || null);
        if (action === 'APPROVE_OTA') {
          const codes = (data.awardedMemberCodes || []) as string[];
          setToast(
            `🚀 OTA 마스터 DB 즉시 반영 완료! ${
              codes.length > 0 ? `(기여자 ${codes.join(', ')} 감사 알림 발송)` : ''
            }`
          );
        } else {
          setToast('제안서를 반려 처리했습니다.');
        }
      }
    } finally {
      setActionId(null);
    }
  };

  const filteredProposals = proposals.filter((p) => sportFilter === 'ALL' || p.sportType === sportFilter);
  const filteredQueue = queue.filter((q) => sportFilter === 'ALL' || q.sportType === sportFilter);

  const eventLabel = (type: string) => {
    switch (type) {
      case 'COURSE_SPEC_CHANGE':
        return '구장 제원 · 코스 변경';
      case 'HOLE_STRATEGY_STATS':
        return '집단지성 홀별 공략 통계';
      case 'FIELD_CONDITION_REPORT':
        return '실시간 현장 상태 제보';
      case 'OCR_CORRECTION':
        return '스코어카드 OCR 보정 학습';
      default:
        return type;
    }
  };

  if (authRequired) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4">
        <div className="w-full max-w-sm bg-slate-900 border border-emerald-500/40 rounded-3xl p-6 space-y-4 shadow-2xl">
          <div className="flex items-center justify-between">
            <PageBackButton
              fallbackHref="/admin"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-black transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>관제 홈</span>
            </PageBackButton>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 text-[11px] font-black">
              관리자 인증 필요
            </span>
          </div>
          <div className="space-y-1">
            <h1 className="text-lg font-black flex items-center gap-2">
              <Radio className="w-5 h-5 text-emerald-400" />
              <span>AI 플릿 관제 인증</span>
            </h1>
            <p className="text-xs text-slate-300">
              AI 플릿 텔레메트리 및 OTA 배포 관제는 관리자 PIN 인증 후 이용할 수 있습니다.
            </p>
          </div>
          <form onSubmit={handleAdminLogin} className="space-y-3">
            <input
              type="password"
              inputMode="numeric"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="관리자 PIN 입력"
              className="w-full px-4 py-3 rounded-2xl bg-slate-950 border border-slate-700 focus:border-emerald-400 outline-none text-sm font-bold tracking-widest text-center"
              autoFocus
            />
            {authError && (
              <p className="text-xs text-rose-400 font-bold text-center">{authError}</p>
            )}
            <button
              type="submit"
              disabled={authSubmitting || !pinInput.trim()}
              className="w-full py-3 rounded-2xl bg-gradient-to-r from-emerald-500 to-sky-500 hover:from-emerald-400 hover:to-sky-400 text-white font-black text-sm disabled:opacity-50 cursor-pointer"
            >
              {authSubmitting ? '인증 확인 중...' : '인증 후 관제 열기'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-white p-4 sm:p-6">
      <div className="max-w-5xl mx-auto space-y-5">
        {/* 상단 헤더 */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-emerald-950 via-slate-900 to-sky-950 border border-emerald-500/40 rounded-3xl p-4 sm:p-5 shadow-xl">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <PageBackButton
                fallbackHref="/admin"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-black transition"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>관제 홈</span>
              </PageBackButton>
              <span className="px-2.5 py-0.5 rounded-full bg-sky-500/20 border border-sky-400/50 text-sky-200 text-[11px] font-black">
                Tesla-Style AI Fleet OTA
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight flex items-center gap-2">
              <Radio className="w-6 h-6 text-emerald-400" />
              <span>AI 플릿 자가 진화 & 원클릭 OTA 배포 관제</span>
            </h1>
            <p className="text-xs text-slate-300">
              파크골프(PARK) · 일반골프(GOLF) 유저 익명 텔레메트리를 Gemini AI로 교차 검증한 뒤, 원클릭으로 전체 앱에 실시간 반영합니다.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadDashboard}
              disabled={loading}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-black flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>새로고침</span>
            </button>
            <button
              type="button"
              data-testid="btn-run-ai-fleet-batch"
              onClick={handleRunBatch}
              disabled={batchRunning}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-500 hover:from-sky-400 hover:to-indigo-400 text-white text-xs sm:text-sm font-black flex items-center gap-1.5 shadow-lg cursor-pointer disabled:opacity-60"
            >
              <Cpu className={`w-4 h-4 ${batchRunning ? 'animate-spin' : ''}`} />
              <span>{batchRunning ? 'AI 교차 검증 중...' : '🤖 Gemini AI 교차검증 실행'}</span>
            </button>
          </div>
        </div>

        {toast && (
          <div
            data-testid="ai-fleet-admin-toast"
            className="rounded-2xl px-4 py-3 bg-emerald-900/90 border border-emerald-400/60 text-emerald-100 text-xs sm:text-sm font-black flex items-center justify-between gap-2 shadow-lg"
          >
            <span>{toast}</span>
            <button type="button" onClick={() => setToast(null)} className="text-xs underline cursor-pointer">
              닫기
            </button>
          </div>
        )}

        {/* 요약 KPI */}
        {summary && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-2xl bg-slate-900 border border-slate-800 p-3.5">
              <div className="text-[11px] font-bold text-slate-400">수집 대기 큐 (PARK / GOLF)</div>
              <div className="text-2xl font-black text-amber-300 mt-1">
                {summary.pendingQueue}
                <span className="text-xs text-slate-400 font-bold ml-1.5">
                  ({summary.parkQueueCount} / {summary.golfQueueCount})
                </span>
              </div>
            </div>
            <div className="rounded-2xl bg-slate-900 border border-slate-800 p-3.5">
              <div className="text-[11px] font-bold text-slate-400">승인 대기 AI 제안서</div>
              <div className="text-2xl font-black text-sky-300 mt-1">{summary.pendingProposals}건</div>
            </div>
            <div className="rounded-2xl bg-slate-900 border border-slate-800 p-3.5">
              <div className="text-[11px] font-bold text-slate-400">OTA 반영 완료 구장</div>
              <div className="text-2xl font-black text-emerald-400 mt-1">{summary.otaCoursesCount}곳</div>
            </div>
            <div className="rounded-2xl bg-slate-900 border border-slate-800 p-3.5">
              <div className="text-[11px] font-bold text-slate-400">승인된 회원 기여 건수</div>
              <div className="text-2xl font-black text-yellow-300 mt-1 flex items-center gap-1.5">
                <Award className="w-5 h-5" />
                <span>{summary.totalCreditsAwarded}건</span>
              </div>
            </div>
          </div>
        )}

        {/* 종목 필터 */}
        <div className="flex items-center gap-2">
          {(['ALL', 'PARK', 'GOLF'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setSportFilter(f)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-black border cursor-pointer transition ${
                sportFilter === f
                  ? 'bg-emerald-600 text-white border-emerald-400'
                  : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
              }`}
            >
              {f === 'ALL' ? '전체 종목' : f === 'PARK' ? '⛳ 파크골프 (PARK)' : '🏌️ 일반골프 (GOLF)'}
            </button>
          ))}
        </div>

        {/* 섹션 1: Gemini AI 교차 검증 제안서 목록 */}
        <div className="space-y-3">
          <h2 className="text-base font-black flex items-center gap-2 text-sky-200">
            <Sparkles className="w-4 h-4 text-sky-400" />
            <span>AI 업데이트 제안서 ({filteredProposals.length}건)</span>
          </h2>

          {filteredProposals.length === 0 ? (
            <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-6 text-center text-xs text-slate-400">
              아직 생성된 AI 제안서가 없습니다. 상단의 <strong>[🤖 Gemini AI 교차검증 실행]</strong> 버튼을 눌러 대기 중인 텔레메트리를 정제하세요.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredProposals.map((p) => (
                <div
                  key={p.id}
                  data-testid={`ai-proposal-card-${p.id}`}
                  className="rounded-2xl bg-slate-900 border border-slate-700/80 p-4 space-y-3 shadow-md"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10.5px] font-black ${
                          p.sportType === 'GOLF'
                            ? 'bg-teal-500/20 text-teal-200 border border-teal-400/50'
                            : 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/50'
                        }`}
                      >
                        {p.sportType === 'GOLF' ? '🏌️ 일반골프' : '⛳ 파크골프'}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-200 text-[10.5px] font-bold border border-slate-700">
                        {eventLabel(p.eventType)}
                      </span>
                      <span className="font-black text-sm text-white">{p.courseName}</span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-sky-500/20 text-sky-200 border border-sky-400/40 text-xs font-black">
                        AI 신뢰도 {p.confidenceScore}%
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-black ${
                          p.status === 'APPROVED'
                            ? 'bg-emerald-600 text-white'
                            : p.status === 'REJECTED'
                            ? 'bg-rose-600 text-white'
                            : 'bg-amber-400 text-stone-950'
                        }`}
                      >
                        {p.status === 'APPROVED' ? 'OTA 반영 완료' : p.status === 'REJECTED' ? '반려됨' : '승인 대기'}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-3 text-xs text-slate-200 leading-relaxed">
                    {p.aiSummary}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                    <span>
                      병합 표본 {p.sourceTelemetryIds.length}건 · 기여 회원:{' '}
                      {p.contributorCodes.length > 0 ? p.contributorCodes.join(', ') : '익명'}
                    </span>

                    {p.status === 'PENDING_REVIEW' && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleReviewProposal(p.id, 'REJECT')}
                          disabled={actionId === p.id}
                          className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-rose-900/60 border border-slate-700 text-slate-300 text-xs font-black flex items-center gap-1 cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>반려</span>
                        </button>
                        <button
                          type="button"
                          data-testid={`btn-approve-ota-${p.id}`}
                          onClick={() => handleReviewProposal(p.id, 'APPROVE_OTA')}
                          disabled={actionId === p.id}
                          className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-white text-xs font-black flex items-center gap-1.5 shadow-md cursor-pointer"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>승인 및 전체 앱 즉시 반영</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 섹션 2: OTA 반영된 courses_master 현황 */}
        <div className="space-y-2.5">
          <h2 className="text-base font-black flex items-center gap-2 text-emerald-300">
            <ShieldCheck className="w-4 h-4" />
            <span>구장 마스터 DB (`courses_master` OTA 반영 현황 · {coursesMaster.length}곳)</span>
          </h2>
          {coursesMaster.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {coursesMaster.map((cm) => (
                <div key={cm.courseId} className="rounded-2xl bg-slate-900 border border-emerald-500/40 p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-black text-sm text-white">{cm.courseName}</span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10.5px] font-black">
                      OTA v{cm.otaVersion}
                    </span>
                  </div>
                  {cm.todayCondition && (
                    <div className="text-xs text-amber-200 font-bold">🌱 상태: {cm.todayCondition.summary}</div>
                  )}
                  {cm.smartCaddyTips && Object.keys(cm.smartCaddyTips).length > 0 && (
                    <div className="text-[11px] text-sky-200">
                      🤖 AI 공략 팁 {Object.keys(cm.smartCaddyTips).length}개 홀 반영됨
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 섹션 3: 최근 Edge Telemetry Queue 로그 */}
        <div className="space-y-2.5 pb-10">
          <h2 className="text-base font-black flex items-center gap-2 text-slate-300">
            <Database className="w-4 h-4" />
            <span>Edge Telemetry Queue ({filteredQueue.length}건)</span>
          </h2>
          <div className="rounded-2xl bg-slate-900 border border-slate-800 divide-y divide-slate-800 max-h-80 overflow-y-auto">
            {filteredQueue.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-500">수집된 텔레메트리가 없습니다.</div>
            ) : (
              filteredQueue.slice(0, 30).map((q) => (
                <div key={q.id} className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] font-black text-emerald-300">
                      {q.sportType}
                    </span>
                    <span className="font-bold text-white truncate">{q.courseName}</span>
                    <span className="text-slate-400">{eventLabel(q.eventType)}</span>
                  </div>
                  <div className="flex items-center gap-2 text-[10.5px]">
                    <span className="text-slate-400">{q.memberCode || '익명'}</span>
                    <span className="px-2 py-0.5 rounded-full bg-slate-800 text-amber-200 font-bold">{q.status}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
