'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, RotateCcw, Trophy, X } from 'lucide-react';
import { useBackHandler } from '@/lib/backNavigation';
import {
  DEFAULT_TIE_RULE,
  PlayoffMethod,
  PlayoffResolution,
  TournamentTieRule,
  getPlayoffMethodLabel,
} from '@/lib/backCountEngine';

// ============================================================================
// 1. 대회 개설/수정 화면용 — 기본 노출 안내 + [예외 규정 설정 ▾] 접이식 컴포넌트
// ============================================================================
interface TournamentTieRuleAccordionProps {
  value: TournamentTieRule;
  onChange: (next: TournamentTieRule) => void;
  compact?: boolean;
}

export function TournamentTieRuleAccordion({
  value,
  onChange,
  compact = false,
}: TournamentTieRuleAccordionProps) {
  const [isExpanded, setIsExpanded] = useState<boolean>(false);

  const rule: TournamentTieRule = {
    includeBack6Back3: value?.includeBack6Back3 ?? DEFAULT_TIE_RULE.includeBack6Back3,
    useSeniorPriority: value?.useSeniorPriority ?? DEFAULT_TIE_RULE.useSeniorPriority,
    disableBackCount: value?.disableBackCount ?? DEFAULT_TIE_RULE.disableBackCount,
  };

  const isModified =
    rule.includeBack6Back3 !== DEFAULT_TIE_RULE.includeBack6Back3 ||
    rule.useSeniorPriority !== DEFAULT_TIE_RULE.useSeniorPriority ||
    rule.disableBackCount !== DEFAULT_TIE_RULE.disableBackCount;

  const activeSummaryText = rule.disableBackCount
    ? '예외 적용 중: 백카운트 미사용 (동타 전원 공동 순위 T1, T2 표기)'
    : `표준 백카운트 (${
        rule.includeBack6Back3 ? '코스 역순 합계 → 백6·백3 → 마지막 홀부터 역순' : '코스 역순 합계 → 마지막 홀부터 역순'
      }${rule.useSeniorPriority ? ' → 연장자순' : ' → 공동순위'})`;

  return (
    <div
      data-testid="tournament-tie-rule-section"
      className={`rounded-2xl border ${
        isModified ? 'border-amber-400 bg-amber-50/50' : 'border-stone-200 bg-stone-50/90'
      } ${compact ? 'p-2.5' : 'p-3'} space-y-2 transition`}
    >
      {/* 기본 표시 영역 */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-[11px] sm:text-xs font-black text-stone-900 leading-snug">
            동타 순위 기준: 표준 백카운트 (코스 역순 합계 → 마지막 홀부터 역순 → 연장자순)
          </div>
          {isModified && (
            <div className="text-[10.5px] font-black text-amber-800 mt-0.5">{activeSummaryText}</div>
          )}
        </div>
        <button
          type="button"
          data-testid="btn-toggle-tie-rule-accordion"
          onClick={() => setIsExpanded((v) => !v)}
          className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-stone-100 border border-stone-300 text-stone-800 text-[11px] font-black shrink-0 flex items-center gap-1 cursor-pointer shadow-2xs transition"
        >
          <span>예외 규정 설정</span>
          {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* [예외 규정 설정] 펼침 옵션 3종 */}
      {isExpanded && (
        <div
          data-testid="tie-rule-accordion-panel"
          className="pt-2 border-t border-stone-200 space-y-2 animate-fadeIn"
        >
          {/* 옵션 1: 백6·백3 구간 비교 포함 (기본 OFF) */}
          <label
            className={`flex items-start gap-2.5 p-2.5 rounded-xl border bg-white cursor-pointer transition ${
              rule.disableBackCount ? 'opacity-50' : 'hover:border-emerald-400 border-stone-200'
            }`}
          >
            <input
              type="checkbox"
              data-testid="chk-tie-include-back6-back3"
              disabled={rule.disableBackCount}
              checked={rule.includeBack6Back3}
              onChange={(e) => onChange({ ...rule, includeBack6Back3: e.target.checked })}
              className="mt-0.5 w-4 h-4 accent-emerald-700 shrink-0"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs font-black text-stone-900">백6·백3 구간 비교 포함</span>
                <span className="text-[9.5px] font-bold px-1.5 py-0.2 rounded bg-stone-100 text-stone-600">
                  기본 OFF
                </span>
              </div>
              <p className="text-[10.5px] font-medium text-stone-600 mt-0.5 leading-snug">
                2순위(코스 역순 합계)와 3순위(1홀씩 역순) 사이에 마지막 코스의 4~9번 홀 합계(백6) → 7~9번 홀 합계(백3) 비교를 추가합니다.
              </p>
            </div>
          </label>

          {/* 옵션 2: 끝까지 동타 시 연장자 우선 적용 (기본 ON) */}
          <label
            className={`flex items-start gap-2.5 p-2.5 rounded-xl border bg-white cursor-pointer transition ${
              rule.disableBackCount ? 'opacity-50' : 'hover:border-emerald-400 border-stone-200'
            }`}
          >
            <input
              type="checkbox"
              data-testid="chk-tie-senior-priority"
              disabled={rule.disableBackCount}
              checked={rule.useSeniorPriority}
              onChange={(e) => onChange({ ...rule, useSeniorPriority: e.target.checked })}
              className="mt-0.5 w-4 h-4 accent-emerald-700 shrink-0"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs font-black text-stone-900">끝까지 동타 시 연장자 우선 적용</span>
                <span className="text-[9.5px] font-bold px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800">
                  기본 ON
                </span>
              </div>
              <p className="text-[10.5px] font-medium text-stone-600 mt-0.5 leading-snug">
                해제(OFF) 시 생년월일 연장자 우선을 적용하지 않고 공동 순위(T1, T2 등)로 처리합니다.
              </p>
            </div>
          </label>

          {/* 옵션 3: 백카운트 미사용 (동타 전원 공동 순위) (기본 OFF) */}
          <label className="flex items-start gap-2.5 p-2.5 rounded-xl border border-stone-200 hover:border-amber-400 bg-white cursor-pointer transition">
            <input
              type="checkbox"
              data-testid="chk-tie-disable-backcount"
              checked={rule.disableBackCount}
              onChange={(e) => onChange({ ...rule, disableBackCount: e.target.checked })}
              className="mt-0.5 w-4 h-4 accent-amber-600 shrink-0"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs font-black text-stone-900">백카운트 미사용 (동타 전원 공동 순위)</span>
                <span className="text-[9.5px] font-bold px-1.5 py-0.2 rounded bg-stone-100 text-stone-600">
                  기본 OFF
                </span>
              </div>
              <p className="text-[10.5px] font-medium text-stone-600 mt-0.5 leading-snug">
                체크(ON) 시 백카운트를 건너뛰고 총 타수가 같으면 모두 공동 순위(T1, T2 등)로 표기합니다.
              </p>
            </div>
          </label>

          {isModified && (
            <div className="flex justify-end pt-0.5">
              <button
                type="button"
                onClick={() => onChange({ ...DEFAULT_TIE_RULE })}
                className="px-2.5 py-1 rounded-lg bg-stone-200 hover:bg-stone-300 text-stone-800 text-[10.5px] font-black flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>표준 기본값으로 복원</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 2. 1위(우승) 동타 발생 안내 배너 + [1위 연장전 결과 입력] 버튼
// ============================================================================
export interface TieComparisonCandidate {
  playerId: string;
  playerName: string;
  groupLabel: string;
  totalScore: number;
  displayRankLabel: string;
  tieBreakReason?: string;
  decidingCourse?: string;
  decidingHole?: number;
  courses: string[];
  courseSums: Record<string, number>;
  fixedCourseHoles: Record<string, number[]>;
  back6Sum: number;
  back3Sum: number;
  birthDate?: string;
  isPlayoffWinner?: boolean;
}

interface FirstPlaceTieBannerProps {
  tiedScore: number;
  tiedCandidates: TieComparisonCandidate[];
  playoffResolution?: PlayoffResolution | null;
  canManage?: boolean;
  onOpenPlayoffModal: () => void;
}

export function FirstPlaceTieBanner({
  tiedScore,
  tiedCandidates,
  playoffResolution,
  canManage = true,
  onOpenPlayoffModal,
}: FirstPlaceTieBannerProps) {
  if (tiedCandidates.length < 2) return null;

  if (playoffResolution && playoffResolution.winnerPlayerId) {
    return (
      <div
        data-testid="first-place-playoff-confirmed-banner"
        className="p-3 rounded-2xl bg-gradient-to-r from-emerald-50 via-amber-50/70 to-emerald-50 border-2 border-emerald-500 flex items-center justify-between gap-2.5 flex-wrap shadow-2xs"
      >
        <div className="flex items-start gap-2 min-w-0 flex-1">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <div className="text-xs font-black text-emerald-950">
              🏆 1위 연장전 최종 확정: {playoffResolution.winnerName} 단독 우승 (
              {getPlayoffMethodLabel(playoffResolution.method)}
              {playoffResolution.note ? ` · ${playoffResolution.note}` : ''})
            </div>
            <div className="text-[10.5px] font-bold text-stone-600 mt-0.5">
              최저타 {tiedScore}타 동타 ({tiedCandidates.map((c) => c.playerName).join(', ')}) 중 연장전 결과 반영됨
            </div>
          </div>
        </div>
        {canManage && (
          <button
            type="button"
            data-testid="btn-open-first-place-playoff"
            onClick={onOpenPlayoffModal}
            className="px-3 py-1.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-[11px] font-black shrink-0 cursor-pointer"
          >
            1위 연장전 결과 수정
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      data-testid="first-place-tie-banner"
      className="p-3 rounded-2xl bg-amber-50 border-2 border-amber-400 flex items-center justify-between gap-2.5 flex-wrap shadow-2xs"
    >
      <div className="flex items-start gap-2 min-w-0 flex-1">
        <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <div className="min-w-0">
          <div className="text-xs font-black text-amber-950 leading-snug">
            1위 동타 발생: 대회 요강에 따라 연장전(서든데스/니어핀) 진행 시 최종 순위를 수동 확정할 수 있습니다.
          </div>
          <div className="text-[10.5px] font-bold text-amber-800 mt-0.5">
            현재 {tiedScore}타 동타 {tiedCandidates.length}명 ({tiedCandidates.map((c) => c.playerName).join(', ')}) · 백카운트 임시 순위 표시 중
          </div>
        </div>
      </div>
      {canManage && (
        <button
          type="button"
          data-testid="btn-open-first-place-playoff"
          onClick={onOpenPlayoffModal}
          className="px-3 py-2 rounded-xl bg-stone-900 hover:bg-black text-amber-300 text-xs font-black shrink-0 cursor-pointer shadow-xs whitespace-nowrap"
        >
          1위 연장전 결과 입력
        </button>
      )}
    </div>
  );
}

// ============================================================================
// 3. 동타 상세 비교 팝업 (코스 역순 합계 + 백6·백3 + 역순 홀별 비교표)
// ============================================================================
interface TieBreakDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  tiedScore: number;
  candidates: TieComparisonCandidate[];
  tieRule?: TournamentTieRule;
}

export function TieBreakDetailModal({
  isOpen,
  onClose,
  tiedScore,
  candidates,
  tieRule,
}: TieBreakDetailModalProps) {
  useBackHandler(isOpen, onClose);

  if (!isOpen || candidates.length === 0) return null;

  const courses = candidates[0]?.courses || ['A', 'B'];
  const reversedCourses = [...courses].reverse();
  const lastCourse = courses[courses.length - 1] || 'B';
  const showBack6Back3 = Boolean(tieRule?.includeBack6Back3);
  const anyBirthDate = candidates.some((c) => Boolean(c.birthDate));

  // 하이라이트용 결정적 승부 코스·홀 탐색
  const primaryDecision = candidates.find((c) => c.decidingCourse || c.tieBreakReason);

  return (
    <div
      data-testid="tie-break-detail-modal"
      className="fixed inset-0 z-[130] bg-black/75 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 animate-fadeIn"
    >
      <div className="bg-white w-full max-w-xl max-h-[90vh] rounded-3xl shadow-2xl border-2 border-emerald-500 overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-4 py-3 bg-gradient-to-r from-stone-900 via-emerald-950 to-stone-900 text-white flex items-center justify-between shrink-0">
          <div className="min-w-0">
            <div className="text-sm font-black truncate">
              🔍 {tiedScore}타 동타자 백카운트 상세 비교표 ({candidates.length}명)
            </div>
            <div className="text-[10.5px] font-bold text-amber-300 truncate">
              코스 역순({reversedCourses.map((c) => `${c}코스`).join(' → ')}) 및 9번홀 → 1번홀 역순 대조
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 sm:p-4 overflow-y-auto space-y-3.5 text-xs">
          {/* 요약 판정 결과 카드 */}
          <div className="space-y-1.5">
            {candidates.map((c) => (
              <div
                key={c.playerId}
                className="px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="px-2 py-0.5 rounded-lg bg-emerald-800 text-white font-black text-[11px] shrink-0">
                    {c.displayRankLabel}
                  </span>
                  <span className="font-black text-stone-900 truncate">{c.playerName}</span>
                  <span className="text-[10.5px] font-bold text-stone-500 shrink-0">({c.groupLabel})</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {c.tieBreakReason && (
                    <span className="px-2 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-amber-950 text-[10.5px] font-black">
                      {c.tieBreakReason}
                    </span>
                  )}
                  <span className="font-black text-emerald-900">{c.totalScore}타</span>
                </div>
              </div>
            ))}
          </div>

          {/* 1. 코스별 역순 합계 비교표 */}
          <div className="border border-stone-200 rounded-2xl overflow-hidden">
            <div className="px-3 py-2 bg-emerald-900 text-white font-black text-[11px] flex items-center justify-between">
              <span>① 코스별 9홀 합계 역순 비교 ({reversedCourses.map((c) => `${c}코스`).join(' → ')})</span>
              <span className="text-[10px] text-amber-300">적은 타수 우세</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-center border-collapse">
                <thead>
                  <tr className="bg-stone-100 border-b border-stone-200 text-[10.5px] font-black text-stone-700">
                    <th className="py-1.5 px-2.5 text-left">선수</th>
                    {reversedCourses.map((cCode) => (
                      <th key={cCode} className="py-1.5 px-2">
                        {cCode}코스
                      </th>
                    ))}
                    {showBack6Back3 && (
                      <>
                        <th className="py-1.5 px-2 bg-amber-50 text-amber-900">{lastCourse} 백6(4~9H)</th>
                        <th className="py-1.5 px-2 bg-amber-50 text-amber-900">{lastCourse} 백3(7~9H)</th>
                      </>
                    )}
                    {anyBirthDate && <th className="py-1.5 px-2">생년월일</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {candidates.map((cand) => (
                    <tr key={cand.playerId} className="bg-white">
                      <td className="py-2 px-2.5 text-left font-black text-stone-900 whitespace-nowrap">
                        {cand.displayRankLabel} {cand.playerName}
                      </td>
                      {reversedCourses.map((cCode) => {
                        const val = cand.courseSums[cCode] || 0;
                        const minVal = Math.min(
                          ...candidates.map((x) => (x.courseSums[cCode] > 0 ? x.courseSums[cCode] : 999))
                        );
                        const maxVal = Math.max(...candidates.map((x) => x.courseSums[cCode] || 0));
                        const isBest = val > 0 && val === minVal && minVal !== maxVal;
                        return (
                          <td
                            key={cCode}
                            className={`py-2 px-2 font-black ${
                              isBest ? 'bg-emerald-50 text-emerald-800' : 'text-stone-700'
                            }`}
                          >
                            {val > 0 ? `${val}타` : '-'}
                          </td>
                        );
                      })}
                      {showBack6Back3 && (
                        <>
                          <td className="py-2 px-2 font-black text-amber-950 bg-amber-50/40">
                            {cand.back6Sum > 0 ? `${cand.back6Sum}타` : '-'}
                          </td>
                          <td className="py-2 px-2 font-black text-amber-950 bg-amber-50/40">
                            {cand.back3Sum > 0 ? `${cand.back3Sum}타` : '-'}
                          </td>
                        </>
                      )}
                      {anyBirthDate && (
                        <td className="py-2 px-2 font-bold text-stone-600 whitespace-nowrap">
                          {cand.birthDate || '-'}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* 2. 마지막 홀(9H)부터 1홀씩 역순 비교표 */}
          <div className="space-y-2.5">
            <div className="text-[11px] font-black text-stone-800 px-0.5">
              ② 마지막 홀부터 1홀씩 역순 비교 (9번 홀 → 1번 홀)
            </div>
            {reversedCourses.map((cCode) => {
              const reverseHoleIndices = [8, 7, 6, 5, 4, 3, 2, 1, 0]; // 9H -> 1H
              return (
                <div key={cCode} className="border border-stone-200 rounded-2xl overflow-hidden">
                  <div className="px-3 py-1.5 bg-stone-100 border-b border-stone-200 text-[11px] font-black text-stone-800 flex items-center justify-between">
                    <span>⛳ {cCode}코스 역순 (9번홀 → 1번홀)</span>
                    {primaryDecision?.decidingCourse === cCode && primaryDecision?.decidingHole && (
                      <span className="px-2 py-0.5 rounded bg-amber-400 text-stone-950 text-[10px] font-black">
                        ⚡ 승부처: {cCode}-{primaryDecision.decidingHole}번홀
                      </span>
                    )}
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-center border-collapse min-w-[340px]">
                      <thead>
                        <tr className="bg-stone-50 border-b border-stone-200 text-[10px] font-black text-stone-600">
                          <th className="py-1 px-2 text-left sticky left-0 bg-stone-50">선수</th>
                          {reverseHoleIndices.map((hIdx) => {
                            const holeNum = hIdx + 1;
                            const isDecidingCol =
                              primaryDecision?.decidingCourse === cCode &&
                              primaryDecision?.decidingHole === holeNum;
                            return (
                              <th
                                key={holeNum}
                                className={`py-1 px-1 ${
                                  isDecidingCol ? 'bg-amber-200 text-stone-950' : ''
                                }`}
                              >
                                {holeNum}H
                              </th>
                            );
                          })}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {candidates.map((cand) => {
                          const holes = cand.fixedCourseHoles[cCode] || [];
                          return (
                            <tr key={cand.playerId} className="bg-white">
                              <td className="py-1.5 px-2 text-left font-black text-[11px] text-stone-900 sticky left-0 bg-white whitespace-nowrap">
                                {cand.playerName}
                              </td>
                              {reverseHoleIndices.map((hIdx) => {
                                const holeNum = hIdx + 1;
                                const stroke = holes[hIdx] || 0;
                                const isDecidingCol =
                                  primaryDecision?.decidingCourse === cCode &&
                                  primaryDecision?.decidingHole === holeNum;
                                return (
                                  <td
                                    key={holeNum}
                                    className={`py-1.5 px-1 font-black text-[11px] ${
                                      isDecidingCol
                                        ? 'bg-amber-100 text-emerald-950 ring-1 ring-inset ring-amber-400'
                                        : 'text-stone-700'
                                    }`}
                                  >
                                    {stroke > 0 ? stroke : '-'}
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full py-3 rounded-2xl bg-stone-900 hover:bg-black text-white font-black text-xs cursor-pointer"
          >
            확인 완료 (닫기)
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 4. 1위(우승) 연장전(서든데스/니어핀) 결과 입력 모달
// ============================================================================
interface FirstPlacePlayoffModalProps {
  isOpen: boolean;
  onClose: () => void;
  tiedScore: number;
  candidates: TieComparisonCandidate[];
  currentResolution?: PlayoffResolution | null;
  onConfirmWinner: (resolution: PlayoffResolution) => void;
  onResetPlayoff?: () => void;
}

export function FirstPlacePlayoffModal({
  isOpen,
  onClose,
  tiedScore,
  candidates,
  currentResolution,
  onConfirmWinner,
  onResetPlayoff,
}: FirstPlacePlayoffModalProps) {
  const [selectedWinnerId, setSelectedWinnerId] = useState<string>('');
  const [method, setMethod] = useState<PlayoffMethod>('SUDDEN_DEATH');
  const [note, setNote] = useState<string>('');

  useEffect(() => {
    if (isOpen && candidates.length > 0) {
      setSelectedWinnerId(currentResolution?.winnerPlayerId || candidates[0].playerId);
      setMethod(currentResolution?.method || 'SUDDEN_DEATH');
      setNote(currentResolution?.note || '');
    }
  }, [isOpen, candidates, currentResolution]);

  useBackHandler(isOpen, onClose);

  if (!isOpen || candidates.length < 2) return null;

  const handleConfirm = () => {
    const winner = candidates.find((c) => c.playerId === selectedWinnerId) || candidates[0];
    if (!winner) return;
    onConfirmWinner({
      winnerPlayerId: winner.playerId,
      winnerName: winner.playerName,
      tiedScore,
      method,
      note: note.trim() || undefined,
      confirmedAt: new Date().toISOString(),
    });
    onClose();
  };

  return (
    <div
      data-testid="first-place-playoff-modal"
      className="fixed inset-0 z-[135] bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 animate-fadeIn"
    >
      <div className="bg-white w-full max-w-md max-h-[90vh] rounded-3xl shadow-2xl border-2 border-amber-500 overflow-hidden flex flex-col">
        <div className="px-4 py-3 bg-gradient-to-r from-amber-600 via-amber-500 to-yellow-500 text-stone-950 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <Trophy className="w-4 h-4 shrink-0" />
            <h3 className="font-black text-sm truncate">1위 연장전(서든데스/니어핀) 결과 입력</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="w-8 h-8 rounded-full bg-black/10 hover:bg-black/20 text-stone-950 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-3.5 text-xs">
          <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 font-bold leading-snug">
            최저타 <strong>{tiedScore}타</strong> 동타자 {candidates.length}명 중 연장전 승자를 선택하면 최종 <strong>단독 1위(우승)</strong>로 확정되며, 나머지 동타자는 백카운트 순서대로 2위 이하에 배치됩니다.
          </div>

          {/* 1. 연장전 판정 방식 */}
          <div className="space-y-1.5">
            <label className="font-black text-stone-800 block">① 연장전 진행 방식</label>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { key: 'SUDDEN_DEATH' as const, label: '⚡ 서든데스' },
                  { key: 'NEAR_PIN' as const, label: '🎯 니어핀' },
                  { key: 'COMMITTEE' as const, label: '📋 본부확정' },
                ]
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  data-testid={`btn-playoff-method-${opt.key}`}
                  onClick={() => setMethod(opt.key)}
                  className={`py-2 px-2 rounded-xl font-black text-[11px] border cursor-pointer transition ${
                    method === opt.key
                      ? 'bg-stone-900 text-amber-300 border-stone-900 shadow-xs'
                      : 'bg-stone-50 text-stone-700 border-stone-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* 2. 연장전 최종 우승자 선택 */}
          <div className="space-y-1.5">
            <label className="font-black text-stone-800 block">② 연장전 승리(최종 1위) 선수 선택</label>
            <div className="space-y-1.5">
              {candidates.map((cand) => {
                const active = selectedWinnerId === cand.playerId;
                return (
                  <button
                    key={cand.playerId}
                    type="button"
                    data-testid={`btn-select-playoff-winner-${cand.playerName}`}
                    onClick={() => setSelectedWinnerId(cand.playerId)}
                    className={`w-full p-3 rounded-2xl border-2 text-left flex items-center justify-between gap-2 cursor-pointer transition ${
                      active
                        ? 'border-emerald-600 bg-emerald-50/80 shadow-xs'
                        : 'border-stone-200 bg-white hover:bg-stone-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-black text-sm text-stone-900 flex items-center gap-1.5">
                        <span>{cand.playerName}</span>
                        <span className="text-[10.5px] font-bold text-stone-500">({cand.groupLabel})</span>
                      </div>
                      <div className="text-[10.5px] font-bold text-stone-500 mt-0.5">
                        총 {cand.totalScore}타
                        {cand.tieBreakReason ? ` · ${cand.tieBreakReason}` : ''}
                      </div>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-xl text-[11px] font-black shrink-0 ${
                        active ? 'bg-emerald-700 text-white' : 'bg-stone-100 text-stone-600'
                      }`}
                    >
                      {active ? '✓ 우승 선택됨' : '선택'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. 연장전 메모 (선택) */}
          <div className="space-y-1">
            <label className="font-black text-stone-800 block">③ 연장전 결과 메모 (선택)</label>
            <input
              type="text"
              data-testid="input-playoff-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="예: A-1번홀 서든데스 버디 승 / 니어핀 1.2m 승"
              className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-stone-50 font-bold text-stone-900"
            />
          </div>

          <div className="space-y-2 pt-1">
            <button
              type="button"
              data-testid="btn-confirm-first-place-playoff"
              onClick={handleConfirm}
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-800 to-teal-800 hover:from-emerald-700 text-white font-black text-sm shadow-md cursor-pointer"
            >
              🏆 선택한 선수를 최종 1위(우승)로 확정
            </button>
            {currentResolution && onResetPlayoff && (
              <button
                type="button"
                data-testid="btn-reset-first-place-playoff"
                onClick={() => {
                  onResetPlayoff();
                  onClose();
                }}
                className="w-full py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-black text-xs cursor-pointer"
              >
                연장전 확정 해제 (표준 백카운트 임시순위로 복원)
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
