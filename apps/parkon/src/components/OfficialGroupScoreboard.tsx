'use client';

import React from 'react';
import { AlertTriangle, CheckCircle2, Edit3 } from 'lucide-react';
import { Course, RoundSession } from '@/types/parkon';
import { generateScorecardImage, GeneratedScorecardResult } from '@/lib/scorecardImageGenerator';

export interface ScoreboardPlayerInput {
  id: string;
  name: string;
  gender: 'M' | 'F';
  isGuest: boolean;
  scores: Record<number, number>;
  concededHoles?: Record<number, boolean>;
  courseTotals?: Record<string, number>;
  paperCourseTotals?: Record<string, number>;
  allPaperCourseTotals?: Record<string, number>;
  reportedTotal: number;
  useDirectTotal?: boolean;
}

export function findPlayerSuspiciousHole(
  p: ScoreboardPlayerInput,
  courses: string[],
  course?: Course | null,
  holePars?: Record<number, number>
): number {
  const safeCourses = courses && courses.length > 0 ? courses : ['A', 'B'];
  for (let cIdx = 0; cIdx < safeCourses.length; cIdx++) {
    const cLetter = safeCourses[cIdx];
    const startH = cIdx * 9 + 1;
    let hSum = 0;
    for (let i = 0; i < 9; i++) hSum += Number(p.scores?.[startH + i]) || 0;
    const pSub = Number(p.paperCourseTotals?.[cLetter]) || 0;
    const cDiff = pSub > 0 && hSum > 0 ? hSum - pSub : 0;
    if (cDiff > 0) {
      // Look for unusually high read stroke (e.g. 4 misread as 8 or 9)
      let maxOutlierHole = startH;
      let maxExcess = -99;
      for (let i = 0; i < 9; i++) {
        const h = startH + i;
        const st = Number(p.scores?.[h]) || 0;
        const par = getStandardHolePar(h, course, safeCourses, holePars);
        const excess = st - par;
        if (st >= 6 && excess > maxExcess) {
          maxExcess = excess;
          maxOutlierHole = h;
        }
      }
      return maxOutlierHole;
    }
    if (cDiff < 0) {
      // Read lower than paper (e.g. 8 misread as 4 or 3, or missing hole)
      for (let i = 0; i < 9; i++) {
        const h = startH + i;
        if (!p.scores?.[h]) return h;
      }
      return startH;
    }
  }
  // Fallback when only total reportedTotal differs (no paperCourseTotals)
  const calcAll = getScoreboardPlayerTotal(p, safeCourses);
  const tDiff = calcAll - (Number(p.reportedTotal) || 0);
  if (tDiff > 0) {
    let bestH = 1;
    let maxSt = 0;
    const totalH = safeCourses.length * 9;
    for (let h = 1; h <= totalH; h++) {
      const st = Number(p.scores?.[h]) || 0;
      if (st > maxSt) {
        maxSt = st;
        bestH = h;
      }
    }
    return bestH;
  }
  return 1;
}

export function checkScoreboardPlayerMismatch(
  p: ScoreboardPlayerInput,
  courses: string[]
): {
  hasMismatch: boolean;
  calcTotal: number;
  expectedTotal: number;
  totalDiff: number;
  missingHolesCount?: number;
  courseDiffs: Array<{ course: string; holeSum: number; paperSub: number; diff: number }>;
} {
  const safeCourses = courses && courses.length > 0 ? courses : ['A', 'B'];
  const calcTotal = getScoreboardPlayerTotal(p, safeCourses);
  if (p.useDirectTotal || calcTotal <= 0) {
    return {
      hasMismatch: false,
      calcTotal,
      expectedTotal: Number(p.reportedTotal) || calcTotal,
      totalDiff: 0,
      missingHolesCount: 0,
      courseDiffs: [],
    };
  }
  const courseDiffs: Array<{ course: string; holeSum: number; paperSub: number; diff: number }> = [];
  let totalFilledHoles = 0;
  safeCourses.forEach((cLetter, cIdx) => {
    const startH = cIdx * 9 + 1;
    let hSum = 0;
    for (let i = 0; i < 9; i++) {
      const h = startH + i;
      const sv = Number(p.scores?.[h]) || 0;
      hSum += sv;
      if (sv > 0 || Boolean(p.concededHoles?.[h])) {
        totalFilledHoles += 1;
      }
    }
    const paperSub = Number(p.paperCourseTotals?.[cLetter] || p.allPaperCourseTotals?.[cLetter]) || 0;
    if (paperSub > 0 && hSum > 0 && hSum !== paperSub) {
      courseDiffs.push({ course: cLetter, holeSum: hSum, paperSub, diff: hSum - paperSub });
    }
  });

  const expectedHoleCount = safeCourses.length * 9;
  const missingHolesCount =
    totalFilledHoles > 0 && totalFilledHoles < expectedHoleCount ? expectedHoleCount - totalFilledHoles : 0;
  const expectedTotal = Number(p.reportedTotal) > 0 ? Number(p.reportedTotal) : calcTotal;
  const totalDiff = expectedTotal > 0 ? calcTotal - expectedTotal : 0;
  const hasMismatch = totalDiff !== 0 || courseDiffs.length > 0 || missingHolesCount > 0;
  return { hasMismatch, calcTotal, expectedTotal, totalDiff, missingHolesCount, courseDiffs };
}

/**
 * 특정 9홀 코스(A/B/C/D 중 1개)만 불일치인지 판별합니다.
 * - 코스별 종이 소계가 있으면 해당 코스 소계 vs 9홀 합계 비교 (틀린 코스만 노란색)
 * - 일부 코스만 소계가 있으면 나머지 코스 기대 소계를 역산해 불일치 코스만 특정
 * - 코스 소계는 모두 맞는데 총합 칸만 다르면 어느 코스인지 특정할 수 없으므로 전체 코스 노란색 (reason: TOTAL_ONLY)
 * - 코스 소계가 전혀 없고 총합만 다르면 놓치지 않도록 전체 코스 노란색 (reason: UNKNOWN)
 */
export function getCourseMismatchStatus(
  p: ScoreboardPlayerInput,
  courseLetter: string,
  courseIdx: number,
  courses: string[],
  course?: Course | null,
  holePars?: Record<number, number>
): {
  isBad: boolean;
  holeSum: number;
  paperSub: number;
  filledHoles: number;
  hasCourseSpecificSub: boolean;
  reason?: 'COURSE_SUB' | 'HOLE_COUNT' | 'TOTAL_ONLY' | 'INFERRED' | 'UNKNOWN';
} {
  const safeCourses = courses && courses.length > 0 ? courses : ['A', 'B'];
  const startH = courseIdx * 9 + 1;
  let holeSum = 0;
  let filledHoles = 0;
  for (let i = 0; i < 9; i++) {
    const h = startH + i;
    const sv = Number(p.scores?.[h]) || 0;
    holeSum += sv;
    if (sv > 0 || Boolean(p.concededHoles?.[h])) filledHoles += 1;
  }
  const hasAnyHoleScore = !p.useDirectTotal && Object.values(p.scores || {}).some((v) => (Number(v) || 0) > 0);
  const paperSub = Number(p.paperCourseTotals?.[courseLetter] || p.allPaperCourseTotals?.[courseLetter]) || 0;
  const hasCourseSpecificSub = paperSub > 0 && holeSum > 0;

  if (hasAnyHoleScore && filledHoles < 9) {
    return {
      isBad: true,
      holeSum,
      paperSub,
      filledHoles,
      hasCourseSpecificSub,
      reason: 'HOLE_COUNT',
    };
  }

  if (hasCourseSpecificSub) {
    if (paperSub !== holeSum) {
      return { isBad: true, holeSum, paperSub, filledHoles, hasCourseSpecificSub: true, reason: 'COURSE_SUB' };
    }
    // 이 코스 소계는 맞음. 단, 모든 코스 소계가 다 맞는데 총합 칸만 다르면 총합 칸 오기/오독 → 전체 코스 확인 필요
    const auditAll = checkScoreboardPlayerMismatch(p, safeCourses);
    const allCoursesHaveSub = safeCourses.every((cL, ci) => {
      const sub = Number(p.paperCourseTotals?.[cL] || p.allPaperCourseTotals?.[cL]) || 0;
      let hs = 0;
      for (let i = 0; i < 9; i++) hs += Number(p.scores?.[ci * 9 + 1 + i]) || 0;
      return sub > 0 && hs > 0;
    });
    if (auditAll.totalDiff !== 0 && auditAll.courseDiffs.length === 0 && allCoursesHaveSub) {
      return { isBad: true, holeSum, paperSub: 0, filledHoles, hasCourseSpecificSub: false, reason: 'TOTAL_ONLY' };
    }
    return { isBad: false, holeSum, paperSub, filledHoles, hasCourseSpecificSub: true };
  }

  const audit = checkScoreboardPlayerMismatch(p, safeCourses);
  if (!audit.hasMismatch) {
    return { isBad: false, holeSum, paperSub: 0, filledHoles, hasCourseSpecificSub: false };
  }

  if (audit.courseDiffs.length > 0) {
    return { isBad: false, holeSum, paperSub: 0, filledHoles, hasCourseSpecificSub: false };
  }

  // 다른 코스에는 종이 소계가 있고 이 코스만 없는 경우 -> 기대 소계 역산
  let knownSubSum = 0;
  let unknownCount = 0;
  safeCourses.forEach((cL) => {
    const sub = Number(p.paperCourseTotals?.[cL] || p.allPaperCourseTotals?.[cL]) || 0;
    if (sub > 0) knownSubSum += sub;
    else unknownCount += 1;
  });
  if (knownSubSum > 0 && unknownCount === 1 && audit.expectedTotal > knownSubSum) {
    const inferredPaperSub = audit.expectedTotal - knownSubSum;
    return {
      isBad: holeSum > 0 && holeSum !== inferredPaperSub,
      holeSum,
      paperSub: inferredPaperSub,
      filledHoles,
      hasCourseSpecificSub: true,
      reason: 'INFERRED',
    };
  }

  // 총타수만 불일치하고 코스별 종이 소계 데이터가 전혀 없을 때는 추측으로 잘못된 코스를 놓치지 않도록 전체 코스 노란색 표기
  return {
    isBad: true,
    holeSum,
    paperSub: 0,
    filledHoles,
    hasCourseSpecificSub: false,
    reason: 'UNKNOWN',
  };
}

export interface ScoreboardGroupInput {
  groupId: string;
  groupNumber: string;
  courseName: string;
  date: string;
  courses: string[];
  holePars?: Record<number, number>;
  imageUrl?: string;
  players: ScoreboardPlayerInput[];
}

const ALL_COURSE_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'];
const STANDARD_9_PARS = [3, 4, 3, 4, 3, 4, 4, 3, 5]; // 합계 Par 33

/**
 * 순차 홀 번호(1..totalHoles)를 선택된 코스 알파벳(예: ['B', 'C'] -> 10..27번 실제 홀)으로 변환하여
 * 구장 공식 제원(holesMetadata) 및 종이카드 판독 파수(holePars)를 정확히 매칭합니다.
 */
export function resolveRealCourseHoleNumber(seqHoleNum: number, courses?: string[]): number {
  const cIdx = Math.max(0, Math.floor((seqHoleNum - 1) / 9));
  const holeInCourse = ((seqHoleNum - 1) % 9) + 1;
  const letter = courses?.[cIdx] || ALL_COURSE_LETTERS[cIdx] || 'A';
  const letterOffset = Math.max(0, ALL_COURSE_LETTERS.indexOf(letter.toUpperCase()));
  return letterOffset * 9 + holeInCourse;
}

export function getStandardHolePar(
  holeNum: number,
  course?: Course | null,
  courses?: string[],
  holePars?: Record<number, number>
): number {
  const explicitPar = Number(holePars?.[holeNum]);
  if (explicitPar >= 3 && explicitPar <= 6) {
    return explicitPar;
  }
  const realHole = resolveRealCourseHoleNumber(holeNum, courses);
  const meta = course?.holesMetadata?.find((m) => Number(m.hole) === realHole);
  if (meta?.par && meta.par >= 3 && meta.par <= 6) return meta.par;
  return STANDARD_9_PARS[(holeNum - 1) % 9] || 3;
}

export function getScoreboardPlayerTotal(p: ScoreboardPlayerInput, courses: string[]): number {
  if (p.useDirectTotal) {
    if (p.courseTotals && Object.keys(p.courseTotals).length > 0) {
      const sum = courses.reduce((acc, c) => acc + (Number(p.courseTotals?.[c]) || 0), 0);
      if (sum > 0) return sum;
    }
    return Number(p.reportedTotal) || 0;
  }
  const holeVals = Object.values(p.scores || {}).filter((v) => typeof v === 'number' && v > 0);
  if (holeVals.length > 0) {
    return holeVals.reduce((a, b) => a + b, 0);
  }
  return Number(p.reportedTotal) || 0;
}

/**
 * Convert a ScoreboardGroupInput into a standard RoundSession so we can reuse the
 * EXACT official 1080x1440 scorecardImageGenerator used in RoundScoreboardModal!
 */
export function buildRoundSessionFromGroup(
  group: ScoreboardGroupInput,
  options?: {
    id?: string;
    courseId?: string;
    course?: Course | null;
    titlePrefix?: string;
    isClubGroup?: boolean;
  }
): { session: RoundSession; course: Course } {
  const courses = group.courses && group.courses.length > 0 ? group.courses : ['A', 'B'];
  const totalHoles = courses.length * 9;
  const seqHoles = Array.from({ length: totalHoles }, (_, i) => i + 1);
  const realHoles = seqHoles.map((seqH) => resolveRealCourseHoleNumber(seqH, courses));
  const maxCourseLetterOffset = courses.reduce(
    (mx, c) => Math.max(mx, Math.max(0, ALL_COURSE_LETTERS.indexOf(c.toUpperCase()))),
    Math.max(0, courses.length - 1)
  );
  const fallbackTotalCourses = Math.max(courses.length, maxCourseLetterOffset + 1);

  const effectiveCourse: Course = options?.course || {
    id: options?.courseId || 'course_official_quick',
    name: options?.titlePrefix
      ? `${options.titlePrefix} (${group.groupNumber})`
      : options?.isClubGroup
      ? `${group.courseName} · ${group.groupNumber}`
      : group.courseName || '파크골프장',
    region: '',
    totalHoles: fallbackTotalCourses * 9,
    totalCourses: fallbackTotalCourses,
    isVerified: false,
    holesMetadata: Array.from({ length: fallbackTotalCourses * 9 }, (_, idx) => {
      const realH = idx + 1;
      const seqIdx = realHoles.indexOf(realH);
      const parVal =
        seqIdx !== -1
          ? getStandardHolePar(seqIdx + 1, null, courses, group.holePars)
          : STANDARD_9_PARS[idx % 9] || 3;
      return {
        hole: realH,
        par: parVal,
        distanceMeter: 0,
      };
    }),
  };

  const courseDisplayName = options?.isClubGroup
    ? `${group.courseName || '파크골프장'} · ${group.groupNumber}`
    : group.courseName || '파크골프장';

  const totalPar = seqHoles.reduce(
    (s, seqH) => s + getStandardHolePar(seqH, options?.course, courses, group.holePars),
    0
  );

  const players = (group.players || [])
    .filter((p) => p.name.trim())
    .map((p, idx) => {
      // Map sequential group scores (1..totalHoles) to real course hole numbers (e.g., B=10..18, C=19..27)
      const rawSeqScores: Record<number, number> = { ...(p.scores || {}) };
      const validSeqEntries = seqHoles
        .map((seqH) => ({ seqH, val: Number(rawSeqScores[seqH]) || 0 }))
        .filter((e) => e.val > 0);
      const tot = getScoreboardPlayerTotal(p, courses);

      const scoresMap: Record<number, number> = {};
      if (validSeqEntries.length > 0) {
        seqHoles.forEach((seqH, i) => {
          const v = Number(rawSeqScores[seqH]) || 0;
          if (v > 0) {
            scoresMap[realHoles[i]] = v;
          }
        });
      } else if (tot > 0) {
        const avg = Math.max(1, Math.floor(tot / totalHoles));
        let rem = tot - avg * totalHoles;
        realHoles.forEach((realH) => {
          const add = rem > 0 ? 1 : 0;
          if (rem > 0) rem -= 1;
          scoresMap[realH] = avg + add;
        });
      }

      const finalTotal =
        validSeqEntries.length > 0
          ? validSeqEntries.reduce((a, b) => a + b.val, 0)
          : tot;

      return {
        id: p.id || `p_${idx + 1}`,
        name: p.isGuest ? `${p.name.trim()} (게스트)` : p.name.trim(),
        isLeader: idx === 0,
        isSelf: idx === 0,
        isGuest: p.isGuest,
        scores: scoresMap,
        obCount: {},
        totalStrokes: finalTotal,
        totalParDiff: finalTotal - totalPar,
      };
    });

  const baseDate = group.date ? new Date(`${group.date}T09:00:00`) : new Date();
  const startedIso = Number.isNaN(baseDate.getTime()) ? new Date().toISOString() : baseDate.toISOString();
  const completedIso = new Date(new Date(startedIso).getTime() + 65 * 60 * 1000).toISOString();

  const session: RoundSession = {
    id: options?.id || `photo_round_${Date.now()}`,
    courseId: effectiveCourse.id,
    courseName: courseDisplayName,
    startedAt: startedIso,
    completedAt: completedIso,
    durationMinutes: 65,
    currentHole: totalHoles,
    totalHoles,
    selectedCourseLetters: courses,
    selectedHoleNumbers: realHoles,
    confirmedHoles: realHoles,
    players,
    status: 'COMPLETED',
    isOfficial: true,
    isGpsVerified: false,
    isFieldVerified: true,
    photos: group.imageUrl ? [group.imageUrl] : undefined,
  };

  return { session, course: { ...effectiveCourse, name: courseDisplayName } };
}

export async function generateOfficialGroupScoreboardImage(
  group: ScoreboardGroupInput,
  options?: { course?: Course | null; isClubGroup?: boolean }
): Promise<GeneratedScorecardResult | null> {
  const { session, course } = buildRoundSessionFromGroup(group, {
    course: options?.course,
    isClubGroup: options?.isClubGroup,
  });
  return generateScorecardImage({
    round: session,
    course,
    selectedCourseLetters: group.courses && group.courses.length > 0 ? group.courses : ['A', 'B'],
  });
}

function renderOfficialScoreBadge(stroke: number | undefined, par: number, onYellowRow = false) {
  if (!stroke || stroke <= 0) {
    return <span className="text-stone-300 font-bold text-xs">-</span>;
  }
  const diff = stroke - par;
  if (stroke === 1) {
    // Hole-in-One: crown + double gold/red circle
    return (
      <span className="inline-flex items-center justify-center w-6 h-6 rounded-full border-2 border-amber-500 ring-1 ring-rose-500 bg-amber-50 text-rose-700 font-black text-xs">
        1
      </span>
    );
  }
  if (diff <= -2) {
    // Eagle / Albatross: double red circle
    return (
      <span className="inline-flex items-center justify-center w-6 h-6 rounded-full border-2 border-rose-500 ring-1 ring-rose-300 bg-rose-50 text-rose-700 font-black text-xs">
        {stroke}
      </span>
    );
  }
  if (diff === -1) {
    // Birdie: single red circle
    return (
      <span className="inline-flex items-center justify-center w-6 h-6 rounded-full border-[1.5px] border-rose-500 text-rose-600 font-black text-xs">
        {stroke}
      </span>
    );
  }
  if (diff === 0) {
    // Par: clean light rounded box (transparent blend on yellow highlight bar so the yellow bar stays seamless!)
    return (
      <span
        className={`inline-flex items-center justify-center w-6 h-6 rounded-md font-black text-xs ${
          onYellowRow ? 'bg-yellow-300/60 text-stone-950' : 'bg-stone-100 text-stone-800'
        }`}
      >
        {stroke}
      </span>
    );
  }
  // Bogey+: bordered square
  return (
    <span
      className={`inline-flex items-center justify-center w-6 h-6 rounded-sm border-[1.5px] font-black text-xs ${
        onYellowRow ? 'border-stone-700 text-stone-950' : 'border-stone-500 text-stone-900'
      }`}
    >
      {stroke}
    </span>
  );
}

interface OfficialGroupScoreboardProps {
  group: ScoreboardGroupInput;
  course?: Course | null;
  showClubGroupHeader?: boolean;
  onTapPlayer: (groupId: string, playerId: string, holeNum?: number) => void;
  onFixMathMismatch?: (groupId: string, playerId: string, calcTotal: number) => void;
}

/**
 * 파키 앱 공식 스코어보드 표 (RoundScoreboardModal 100% 동일 양식)
 * - 코스별 9홀 카드 (A코스 1H~9H, B코스 10H~18H, ...)
 * - 인라인 입력 없이 깔끔한 공식 표로 보여주고, 선수/홀 칸을 탭하면 수정 팝업 오픈!
 */
export function OfficialGroupScoreboard({
  group,
  course,
  showClubGroupHeader = false,
  onTapPlayer,
  onFixMathMismatch,
}: OfficialGroupScoreboardProps) {
  const courses = group.courses && group.courses.length > 0 ? group.courses : ['A', 'B'];

  // Sort players by Traditional Stroke (lowest first) for clean rank medals inside group
  const sortedPlayers = [...(group.players || [])].sort(
    (a, b) => getScoreboardPlayerTotal(a, courses) - getScoreboardPlayerTotal(b, courses)
  );

  // Check math & course subtotal mismatches for this group
  const playerAudits = new Map(
    (group.players || []).map((p) => [p.id, checkScoreboardPlayerMismatch(p, courses)])
  );
  const mismatches = (group.players || [])
    .map((p) => {
      const audit = playerAudits.get(p.id)!;
      return audit.hasMismatch ? { player: p, audit } : null;
    })
    .filter(Boolean) as {
    player: ScoreboardPlayerInput;
    audit: ReturnType<typeof checkScoreboardPlayerMismatch>;
  }[];

  const validPlayersCount = (group.players || []).filter((p) => p.name.trim()).length;

  return (
    <div data-testid={`official-group-scoreboard-${group.groupNumber}`} className="space-y-3">
      {showClubGroupHeader && (
        <div className="flex items-center justify-between px-1">
          <div className="text-xs font-black text-emerald-950 flex items-center gap-1.5">
            <span className="px-2 py-0.5 bg-emerald-800 text-white rounded-lg">{group.groupNumber}</span>
            <span>{group.courseName} 공식 스코어보드</span>
          </div>
          <span className="text-[10px] font-bold text-stone-500">선수 · 홀 칸 터치 시 수정 팝업</span>
        </div>
      )}

      {/* 🚦 불일치 선수가 있을 때만 간결한 1줄 노란 안내 표시 (일치 선수는 아무 장식 없이 그대로 유지!) */}
      {mismatches.length > 0 && (
        <div
          data-testid="group-yellow-mismatch-banner"
          className="px-3 py-2 bg-yellow-200 border-2 border-amber-500 rounded-xl flex items-center justify-between gap-2"
        >
          <span className="text-xs font-black text-stone-950 flex items-center gap-1.5 min-w-0">
            <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
            <span className="truncate">
              {group.groupNumber} {validPlayersCount}명 중 <span className="text-red-600 underline">{mismatches.length}명 합계 불일치</span> · 노란색 줄을 눌러 확인하세요
            </span>
          </span>
          {mismatches.length === 1 && onFixMathMismatch && (
            <button
              type="button"
              onClick={() => onFixMathMismatch(group.groupId, mismatches[0].player.id, mismatches[0].audit.calcTotal)}
              className="px-2 py-0.5 bg-white border border-amber-600 rounded-lg text-[10px] font-black text-stone-900 shrink-0 cursor-pointer"
            >
              {mismatches[0].audit.calcTotal}타 맞음
            </button>
          )}
        </div>
      )}

      {/* Official Course-by-Course 9-Hole Cards (Matching RoundScoreboardModal!) */}
      {courses.map((courseLetter, cIdx) => {
        const startHole = cIdx * 9 + 1;
        const holeNums = Array.from({ length: 9 }, (_, i) => startHole + i);
        const coursePar = holeNums.reduce(
          (s, h) => s + getStandardHolePar(h, course, courses, group.holePars),
          0
        );

        // Count how many players have mismatch on THIS specific course
        const courseMismatchPlayers = sortedPlayers.filter(
          (p) => getCourseMismatchStatus(p, courseLetter, cIdx, courses, course, group.holePars).isBad
        );

        return (
          <div
            key={`${group.groupId}_${courseLetter}`}
            className="bg-white border-2 border-stone-200 rounded-2xl overflow-hidden shadow-2xs"
          >
            {/* Course Card Header */}
            <div className="px-3 py-2 bg-stone-50 border-b border-stone-200 flex items-center justify-between gap-2">
              <span className="text-xs font-black text-emerald-900 flex items-center gap-1">
                <span>⛳</span>
                <span>
                  {courseLetter}코스 (기준 Par {coursePar})
                </span>
              </span>
              {courseMismatchPlayers.length > 0 ? (
                <span
                  data-testid={`course-mismatch-badge-${courseLetter}`}
                  className="text-[10.5px] font-black px-2.5 py-0.5 rounded-full bg-yellow-300 text-red-700 border border-amber-500"
                >
                  ⚠️ {courseMismatchPlayers.length}명 합계 불일치
                </span>
              ) : (
                <span
                  data-testid={`course-matched-badge-${courseLetter}`}
                  className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800"
                >
                  9홀 · 탭하여 수정
                </span>
              )}
            </div>

            {/* Scrollable Official 9-Hole Grid */}
            <div className="overflow-x-auto">
              <table className="w-full text-center border-collapse min-w-[348px]">
                <thead>
                  <tr className="bg-stone-50/70 border-b border-stone-200 text-[10px] text-stone-500">
                    <th className="py-1.5 px-1.5 text-left font-black text-stone-700 sticky left-0 bg-stone-50 z-10 min-w-[82px]">
                      선수
                    </th>
                    {holeNums.map((h, i) => (
                      <th key={h} className="py-1 px-0.5 font-black text-stone-700">
                        <div>{i + 1}H</div>
                        <div className="text-[9px] font-bold text-stone-400">
                          P{getStandardHolePar(h, course, courses, group.holePars)}
                        </div>
                      </th>
                    ))}
                    <th className="py-1.5 px-1 font-black text-emerald-900 bg-emerald-50/60 min-w-[42px]">
                      계
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200">
                  {sortedPlayers.map((p, pIdx) => {
                    const holeSum = holeNums.reduce((s, h) => s + (Number(p.scores?.[h]) || 0), 0);
                    const totalAll = getScoreboardPlayerTotal(p, courses);
                    const courseVal =
                      holeSum > 0
                        ? holeSum
                        : p.courseTotals?.[courseLetter] ||
                          (courses.length === 1 ? totalAll : Math.round(totalAll / courses.length));
                    const rankMedal = pIdx === 0 ? '🥇' : pIdx === 1 ? '🥈' : pIdx === 2 ? '🥉' : `${pIdx + 1}`;
                    const audit = playerAudits.get(p.id)!;
                    const courseStatus = getCourseMismatchStatus(
                      p,
                      courseLetter,
                      cIdx,
                      courses,
                      course,
                      group.holePars
                    );
                    const paperSub = courseStatus.paperSub;
                    const hasCourseSpecificSub = courseStatus.hasCourseSpecificSub;
                    const isThisCourseBad = courseStatus.isBad;
                    const effectiveDiff = hasCourseSpecificSub ? holeSum - paperSub : audit.totalDiff;
                    const targetJumpHole = isThisCourseBad
                      ? findPlayerSuspiciousHole(p, courses, course, group.holePars)
                      : startHole;

                    return (
                      <tr
                        key={p.id}
                        data-testid={`scoreboard-player-row-${p.name}`}
                        data-mismatch={isThisCourseBad ? 'true' : 'false'}
                        className={`transition ${
                          isThisCourseBad
                            ? 'bg-[#FEF08A] hover:bg-yellow-300'
                            : p.isGuest
                            ? 'bg-amber-50/40 hover:bg-emerald-50/40'
                            : 'bg-white hover:bg-emerald-50/40'
                        }`}
                      >
                        {/* Tappable Player Name Cell -> 일치 선수는 원래 그대로 깔끔, 불일치 선수만 전체 노란색 바 + 빨간 합계 */}
                        <td
                          onClick={() => onTapPlayer(group.groupId, p.id, targetJumpHole)}
                          className={`py-2 px-1.5 text-left sticky left-0 z-10 cursor-pointer border-r ${
                            isThisCourseBad
                              ? 'bg-[#FEF08A] border-l-4 border-l-red-600 border-r-amber-300'
                              : p.isGuest
                              ? 'bg-amber-50/80 border-r-stone-100'
                              : 'bg-white border-r-stone-100'
                          }`}
                        >
                          <div className="flex items-center gap-1">
                            <span className="text-[11px] shrink-0">{rankMedal}</span>
                            <span className="font-black text-xs text-stone-950 whitespace-nowrap">
                              {p.name || '미입력'}
                            </span>
                            <Edit3
                              className={`w-2.5 h-2.5 shrink-0 ${
                                isThisCourseBad ? 'text-red-600' : 'text-emerald-600'
                              }`}
                            />
                          </div>
                          <div className="flex items-center gap-1 mt-0.5">
                            {p.isGuest && (
                              <span className="text-[8.5px] font-black px-1 bg-amber-300 text-stone-950 rounded">
                                게스트
                              </span>
                            )}
                            {audit.hasMismatch ? (
                              <span
                                data-testid={`badge-row-check-needed-${p.name}`}
                                className="text-[10px] font-black text-red-600 whitespace-nowrap"
                              >
                                총 {totalAll}타(종이{audit.expectedTotal})
                              </span>
                            ) : (
                              <span
                                data-testid={`badge-row-matched-${p.name}`}
                                className="text-[9px] font-bold text-emerald-700 whitespace-nowrap"
                              >
                                총 {totalAll}타
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Tappable 9 Hole Cells -> Seamless yellow bar across all 9 holes when mismatched */}
                        {holeNums.map((h) => {
                          const par = getStandardHolePar(h, course, courses, group.holePars);
                          const st = p.scores?.[h];
                          const isSuspectCell =
                            isThisCourseBad &&
                            ((effectiveDiff > 0 && Number(st) >= Math.max(6, par + 2)) ||
                              (effectiveDiff < 0 && (!st || Number(st) <= 1)));
                          return (
                            <td
                              key={h}
                              onClick={() => onTapPlayer(group.groupId, p.id, h)}
                              className={`py-1.5 px-0.5 cursor-pointer active:bg-emerald-100 ${
                                isSuspectCell
                                  ? 'bg-yellow-300 ring-2 ring-inset ring-red-500'
                                  : ''
                              }`}
                            >
                              {renderOfficialScoreBadge(st, par, isThisCourseBad)}
                            </td>
                          );
                        })}

                        {/* Course Subtotal Cell -> Bold RED sum number on yellow bar when mismatched, normal clean style when matched! */}
                        <td
                          data-testid={`course-sum-cell-${courseLetter}-${p.name}`}
                          onClick={() => onTapPlayer(group.groupId, p.id, targetJumpHole)}
                          className={`py-1.5 px-1 font-black cursor-pointer ${
                            isThisCourseBad
                              ? 'bg-[#FEF08A] text-red-600 text-sm border-l border-amber-300'
                              : 'text-xs text-emerald-950 bg-emerald-50/40'
                          }`}
                        >
                          <div className="leading-tight">{courseVal}</div>
                          {isThisCourseBad && hasCourseSpecificSub && (
                            <div className="text-[9px] font-black text-red-700 leading-none mt-0.5 whitespace-nowrap">
                              ({paperSub})
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}

      {/* Official Symbol Legend (Matching RoundScoreboardModal!) */}
      <div className="px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl flex items-center justify-center flex-wrap gap-x-3 gap-y-1 text-[10px] font-bold text-stone-600">
        <span>👑① 홀인원</span>
        <span className="text-rose-600">◎ 이글(-2)</span>
        <span className="text-rose-600">○ 버디(-1)</span>
        <span>▪ 파(0)</span>
        <span>□ 보기(+1)</span>
        {mismatches.length === 0 && (
          <span className="text-emerald-700 font-black flex items-center gap-0.5">
            <CheckCircle2 className="w-3 h-3" />
            검산 일치
          </span>
        )}
      </div>
    </div>
  );
}
