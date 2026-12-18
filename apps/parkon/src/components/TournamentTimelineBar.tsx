'use client';

import React from 'react';
import { Check, ArrowRight } from 'lucide-react';
import { ClubEventRoom } from '@/types/club';

export interface TimelineStepDef {
  key: 'CREATED' | 'GROUPED' | 'PRELIM_1' | 'PRELIM_2' | 'FINAL' | 'ARCHIVED';
  label: string;
}

export function getTournamentTimelineSteps(room: ClubEventRoom): TimelineStepDef[] {
  if (room.tournamentFormat !== 'PRELIM_FINAL') {
    return [
      { key: 'CREATED', label: '① 개설' },
      { key: 'GROUPED', label: '② 조 편성' },
      { key: 'FINAL', label: '③ 경기·채점' },
      { key: 'ARCHIVED', label: '④ 시상·연대기' },
    ];
  }
  if (room.prelimRoundCount === 2) {
    return [
      { key: 'CREATED', label: '① 개설' },
      { key: 'GROUPED', label: '② 조 편성' },
      { key: 'PRELIM_1', label: '③ 1차 예선' },
      { key: 'PRELIM_2', label: '④ 2차 예선' },
      { key: 'FINAL', label: '⑤ 결선' },
      { key: 'ARCHIVED', label: '⑥ 시상·연대기' },
    ];
  }
  return [
    { key: 'CREATED', label: '① 개설' },
    { key: 'GROUPED', label: '② 조 편성' },
    { key: 'PRELIM_1', label: '③ 예선' },
    { key: 'FINAL', label: '④ 결선' },
    { key: 'ARCHIVED', label: '⑤ 시상·연대기' },
  ];
}

export function resolveCurrentTimelineIndex(room: ClubEventRoom, steps: TimelineStepDef[]): number {
  if (room.status === 'FINISHED' || room.timelineStage === 'ARCHIVED') {
    return steps.length - 1;
  }

  const hasFinalGroups = (room.groups || []).some((g) => g.stage === 'FINAL');
  const hasPrelim2Groups = (room.groups || []).some((g) => g.stage === 'PRELIM_2');
  const isGrouped = Boolean(
    room.groupingConfirmed ||
      room.groupingStatus === 'CONFIRMED' ||
      room.status === 'GROUPED' ||
      room.status === 'PLAYING'
  );
  const hasScores = (room.groups || []).some((g) =>
    (g.players || []).some((p) => (p.totalStrokes || 0) > 0)
  );

  let derivedKey: TimelineStepDef['key'] = 'CREATED';
  if (hasFinalGroups || room.timelineStage === 'FINAL') {
    derivedKey = 'FINAL';
  } else if (hasPrelim2Groups || room.timelineStage === 'PRELIM_2') {
    derivedKey = 'PRELIM_2';
  } else if (
    room.tournamentFormat === 'PRELIM_FINAL' &&
    (room.timelineStage === 'PRELIM_1' || (isGrouped && (room.status === 'PLAYING' || hasScores)))
  ) {
    derivedKey = 'PRELIM_1';
  } else if (room.tournamentFormat !== 'PRELIM_FINAL' && (room.status === 'PLAYING' || hasScores)) {
    derivedKey = 'FINAL';
  } else if (isGrouped || room.timelineStage === 'GROUPED') {
    derivedKey = room.tournamentFormat === 'PRELIM_FINAL' ? 'PRELIM_1' : 'GROUPED';
  } else {
    derivedKey = 'GROUPED';
  }

  const idx = steps.findIndex((s) => s.key === derivedKey);
  return idx >= 0 ? idx : 0;
}

export function TournamentTimelineBar({
  room,
  compact = false,
  isOrganizer = false,
  onGoGrouping,
  onPromoteToPrelim2,
  onPromoteToFinal,
  onOpenScoreboard,
  onFinishTournament,
}: {
  room: ClubEventRoom;
  compact?: boolean;
  isOrganizer?: boolean;
  onGoGrouping?: () => void;
  onPromoteToPrelim2?: () => void;
  onPromoteToFinal?: () => void;
  onOpenScoreboard?: () => void;
  onFinishTournament?: () => void;
}) {
  const steps = getTournamentTimelineSteps(room);
  const activeIdx = resolveCurrentTimelineIndex(room, steps);
  const currentStep = steps[activeIdx];
  const isFinished = room.status === 'FINISHED' || room.timelineStage === 'ARCHIVED';

  if (compact) {
    return (
      <div
        data-testid={`tournament-timeline-compact-${room.id}`}
        className="bg-stone-50/90 border border-stone-200 rounded-xl p-2 space-y-1.5"
      >
        <div className="flex items-center justify-between text-[10px] font-black text-stone-600">
          <span>🧭 대회 진행 타임라인</span>
          <span className="text-purple-800">{currentStep?.label} 진행 중</span>
        </div>
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
          {steps.map((st, idx) => {
            const done = isFinished ? true : idx < activeIdx;
            const current = !isFinished && idx === activeIdx;
            return (
              <React.Fragment key={st.key}>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-black whitespace-nowrap shrink-0 border ${
                    done
                      ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                      : current
                      ? 'bg-purple-700 text-white border-purple-800 shadow-2xs'
                      : 'bg-white text-stone-400 border-stone-200'
                  }`}
                >
                  {done ? '✓ ' : ''}
                  {st.label}
                </span>
                {idx < steps.length - 1 && (
                  <span className="text-stone-300 text-[10px] font-bold shrink-0">➔</span>
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>
    );
  }

  let guidanceText = '순서대로 단계를 진행해 대회를 운영하세요.';
  let nextActionLabel = '';
  let nextActionHandler: (() => void) | undefined;

  if (isFinished) {
    guidanceText = '모든 라운드와 시상이 종료되어 연대기 기록으로 보존되었습니다.';
  } else if (currentStep?.key === 'CREATED' || currentStep?.key === 'GROUPED') {
    guidanceText = '참가자 명단(클럽·엑셀)을 불러오고 조 편성을 확정한 뒤 경기를 시작하세요.';
    if (onGoGrouping) {
      nextActionLabel = '👥 조 편성 · 확정하기';
      nextActionHandler = onGoGrouping;
    }
  } else if (currentStep?.key === 'PRELIM_1') {
    if (room.prelimRoundCount === 2) {
      guidanceText = `1차 예선 채점이 끝나면 상위 ${room.advanceTopN || 4}명을 선발해 2차 예선 조를 자동 편성하세요.`;
      if (onPromoteToPrelim2) {
        nextActionLabel = `🔥 1차 예선 마감 ➔ 2차 예선 진출자 선발`;
        nextActionHandler = onPromoteToPrelim2;
      }
    } else {
      guidanceText = `예선 채점이 끝나면 상위 ${room.advanceTopN || 4}명을 자동 추출해 결선 조를 편성하세요.`;
      if (onPromoteToFinal) {
        nextActionLabel = `🏆 예선 마감 ➔ 결선 진출자 자동 편성`;
        nextActionHandler = onPromoteToFinal;
      }
    }
  } else if (currentStep?.key === 'PRELIM_2') {
    guidanceText = `2차 예선 채점이 끝나면 상위 ${room.prelim2AdvanceTopN || room.advanceTopN || 8}명을 결선 조에 자동 배정하세요.`;
    if (onPromoteToFinal) {
      nextActionLabel = `🏆 2차 예선 마감 ➔ 결선 진출자 선발`;
      nextActionHandler = onPromoteToFinal;
    }
  } else if (currentStep?.key === 'FINAL') {
    guidanceText = '실시간 점수 입력 또는 스코어카드 사진 판독을 마친 뒤 대회를 공식 마감하세요.';
    if (onFinishTournament) {
      nextActionLabel = '🏁 경기 마감 · 시상 & 연대기 확정';
      nextActionHandler = onFinishTournament;
    } else if (onOpenScoreboard) {
      nextActionLabel = '📊 실시간 종합 순위표 보기';
      nextActionHandler = onOpenScoreboard;
    }
  }

  return (
    <section
      data-testid="tournament-timeline-full"
      className="bg-white border-2 border-purple-200 rounded-2xl p-3 shadow-xs space-y-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-black text-purple-950">🧭 대회 단계별 운영 타임라인</span>
        <span className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-900 text-[10.5px] font-black">
          {isFinished ? '✅ 전체 완료' : `현재: ${currentStep?.label}`}
        </span>
      </div>

      <div className="flex items-center gap-1 overflow-x-auto pb-1">
        {steps.map((st, idx) => {
          const done = isFinished ? true : idx < activeIdx;
          const current = !isFinished && idx === activeIdx;
          return (
            <React.Fragment key={st.key}>
              <button
                type="button"
                onClick={() => {
                  if (st.key === 'GROUPED') onGoGrouping?.();
                  else if (st.key === 'FINAL' || st.key === 'PRELIM_1' || st.key === 'PRELIM_2') {
                    onOpenScoreboard?.();
                  }
                }}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black whitespace-nowrap shrink-0 border flex items-center gap-1 cursor-pointer transition ${
                  done
                    ? 'bg-emerald-600 text-white border-emerald-700'
                    : current
                    ? 'bg-purple-700 text-white border-purple-900 ring-2 ring-purple-300 shadow-xs'
                    : 'bg-stone-50 text-stone-500 border-stone-200'
                }`}
              >
                {done && <Check className="w-3 h-3" />}
                <span>{st.label}</span>
              </button>
              {idx < steps.length - 1 && (
                <ArrowRight className="w-3 h-3 text-stone-300 shrink-0" />
              )}
            </React.Fragment>
          );
        })}
      </div>

      <div className="bg-purple-50/75 border border-purple-200 rounded-xl p-2.5 flex items-center justify-between gap-2 flex-wrap">
        <p className="text-[11px] font-bold text-purple-950 flex-1 min-w-[180px] leading-snug">
          💡 {guidanceText}
        </p>
        {isOrganizer && nextActionLabel && nextActionHandler && (
          <button
            type="button"
            data-testid="btn-timeline-next-action"
            onClick={nextActionHandler}
            className="px-3 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-[11px] font-black shadow-xs cursor-pointer shrink-0 transition active:scale-95"
          >
            {nextActionLabel}
          </button>
        )}
      </div>
    </section>
  );
}
