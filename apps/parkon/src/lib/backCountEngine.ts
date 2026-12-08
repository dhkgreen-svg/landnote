/**
 * ============================================================================
 * backCountEngine.ts
 * 파키 앱 (PARKY APP) — (사)대한파크골프협회 및 클럽 표준 백카운트(Back Count) 순위 산정 엔진
 *
 * [핵심 4단계 표준 파이프라인 (기본값)]:
 *   1순위: 총 타수(totalScore) 오름차순
 *   2순위: 코스별 역순 9홀 합계 비교 (예: D코스 → C코스 → B코스 → A코스)
 *   [예외 옵션 ON 시 2.5순위]: 마지막 코스 백6(4~9번홀 합계) → 백3(7~9번홀 합계) 비교
 *   3순위: 마지막 코스의 9번 홀 → ... → 첫 코스의 1번 홀까지 1홀씩 역순 타수 비교
 *   4순위: 생년월일(birthDate) 연장자 우선 정렬 (정보 없거나 동일 시 공동 순위 T1, T2 부여)
 *
 * [샷건(동시 출발) 정규화 원칙]:
 *   출발 홀(playOrder / startCourseLetter / startHole)과 무관하게 반드시
 *   스코어카드 고정 순서(A→B→C→D 코스, 각 1~9번 홀) 배열로 정규화한 뒤 역산합니다.
 * ============================================================================
 */

export interface TournamentTieRule {
  /** 백6(마지막 코스 4~9번홀 합계)·백3(7~9번홀 합계) 구간 비교 포함 여부 (기본값: false) */
  includeBack6Back3: boolean;
  /** 끝까지 동타 시 생년월일(birthDate) 기준 연장자 우선 적용 여부 (기본값: true) */
  useSeniorPriority: boolean;
  /** 백카운트 미사용 — 총 타수 동타 시 전원 공동 순위(T1, T2 등) 처리 (기본값: false) */
  disableBackCount: boolean;
}

export const DEFAULT_TIE_RULE: TournamentTieRule = {
  includeBack6Back3: false,
  useSeniorPriority: true,
  disableBackCount: false,
};

export type PlayoffMethod = 'SUDDEN_DEATH' | 'NEAR_PIN' | 'COMMITTEE';

export interface PlayoffResolution {
  winnerPlayerId: string;
  winnerName: string;
  tiedScore: number;
  method: PlayoffMethod;
  note?: string;
  confirmedAt: string;
}

export interface PlayOrderSlot {
  course: string;
  hole: number; // 1..9
}

export interface BackCountPlayerInput {
  id: string;
  name: string;
  totalScore?: number;
  totalStrokes?: number;
  /** 홀 번호 기반 점수 맵 (예: { 1: 3, ..., 18: 4 } 또는 실제 코스 홀 번호 { 19: 3, ..., 36: 4 }) */
  scores?: Record<number, number>;
  /** 코스 기호별 1~9홀 점수 (예: { A: {1:3..9:4}, B: [3,4,3,4,3,4,4,3,5] }) */
  courseScores?: Record<string, Record<number, number> | number[]>;
  /** 코스 기호별 9홀 소계 (홀별 상세 없이 코스 합계만 기재된 경우 지원) */
  courseTotals?: Record<string, number>;
  /** 샷건(동시 출발) 시 플레이어가 실제로 돈 홀 순서 (예: ['C-4', ..., 'C-3'] 또는 [22..36, 1..21]) */
  playOrder?: Array<string | number | PlayOrderSlot>;
  /** playOrder 순서대로 기록된 타수 배열 (제공 시 고정 A→B→C→D 스코어카드로 자동 재정규화) */
  playedStrokes?: number[];
  /** 생년월일 (예: '1958-03-15', '19580315', '580315') — 연장자 우선 판정용 */
  birthDate?: string;
  /** 완주 홀 수 (미완주자 구분용, 선택) */
  holesCompleted?: number;
  /** 게스트 번외 여부 (선택) */
  isGuest?: boolean;
}

export type TieBreakStep =
  | 'PLAYOFF'
  | 'COURSE_SUM'
  | 'BACK6'
  | 'BACK3'
  | 'HOLE_BY_HOLE'
  | 'SENIOR'
  | 'CO_RANK';

export interface BackCountRuleOptions extends Partial<TournamentTieRule> {
  /** 시합 지정 코스 배열 (예: ['A', 'B'], ['A', 'B', 'C', 'D'], ['F', 'G']) */
  courseOrder?: string[];
  /** 총 홀 수 (courseOrder 미지정 시 기본 코스 추론용: 9->A, 18->A~B, 27->A~C, 36->A~D) */
  totalHoles?: number;
  /** 코스 배열 순서를 알파벳 정렬하지 않고 전달된 그대로 유지할지 여부 (구미 F→G→A 순환 등 지원) */
  preserveCourseOrder?: boolean;
  /** 1위 동타 연장전(서든데스/니어핀) 수동 확정 정보 */
  playoffResolution?: PlayoffResolution | null;
  /** 게스트 시상 제외(번외) 처리 여부 */
  excludeGuestsFromAwards?: boolean;
}

export interface BackCountRankedPlayer<T extends BackCountPlayerInput = BackCountPlayerInput> {
  player: T;
  /** 숫자 순위 (동점 공동 순위 시 동일한 숫자 부여: 1, 1, 3... / 게스트 번외 시 null) */
  rank: number | null;
  /** 표준 순위 표기 코드 (공동 순위 시 'T1', 'T2', 단독 순위 시 '1', '2', 번외 시 '번외') */
  displayRank: string;
  /** 한국어 UI 표기 라벨 (공동 순위 시 'T1 (공동 1위)' 또는 'T1', 단독 시 '1위') */
  displayRankLabel: string;
  /** 최종 계산된 총 타수 */
  totalScore: number;
  /** 총 타수 기준 동타 그룹 소속 여부 */
  hasScoreTie: boolean;
  /** 최종적으로도 동률(공동 순위 T)인지 여부 */
  isCoRanked: boolean;
  /** 1위(최저타) 동타 그룹 소속 여부 */
  isFirstPlaceTieGroup: boolean;
  /** 1위 연장전(서든데스/니어핀) 수동 확정 우승자 여부 */
  isPlayoffWinner: boolean;
  /** 백카운트 판정 근거 배지 문자열 (예: 'D코스 27타 우세', '백6 18타 우세', 'B-8번홀 우세', '연장자 우세') */
  tieBreakReason?: string;
  /** 판정이 갈린 단계 식별자 */
  tieBreakStep?: TieBreakStep;
  /** 판정이 갈린 코스 기호 (예: 'D', 'B') */
  decidingCourse?: string;
  /** 판정이 갈린 코스 내 홀 번호 1~9 (예: 8 -> B-8번홀) */
  decidingHole?: number;
  /** 정규화된 고정 코스 순서 배열 (예: ['A', 'B', 'C', 'D']) */
  courses: string[];
  /** 코스별 9홀 합계 맵 (예: { A: 29, B: 28, C: 30, D: 27 }) */
  courseSums: Record<string, number>;
  /** 정규화된 스코어카드 고정 홀 배열 (각 코스 1~9번 홀 타수, 미입력 홀은 0) */
  fixedCourseHoles: Record<string, number[]>;
  /** 마지막 코스의 백6(4~9번홀) 합계 */
  back6Sum: number;
  /** 마지막 코스의 백3(7~9번홀) 합계 */
  back3Sum: number;
  /** 마지막 코스 9홀 합계 (하위 호환 요약 표기용) */
  lastCourseSum: number;
}

const CANONICAL_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'];

export function getPlayoffMethodLabel(method: PlayoffMethod): string {
  switch (method) {
    case 'SUDDEN_DEATH':
      return '서든데스';
    case 'NEAR_PIN':
      return '니어핀';
    case 'COMMITTEE':
      return '본부확정';
    default:
      return '연장전';
  }
}

/**
 * 생년월일 문자열을 YYYYMMDD 정수로 파싱합니다. (작을수록 연장자)
 * 예: '1958-03-15' -> 19580315, '580315' -> 19580315
 */
export function parseBirthDateToKey(raw?: string): number | null {
  if (!raw) return null;
  const digits = String(raw).replace(/\D/g, '');
  if (digits.length === 8) {
    const y = Number(digits.slice(0, 4));
    const m = Number(digits.slice(4, 6));
    const d = Number(digits.slice(6, 8));
    if (y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return y * 10000 + m * 100 + d;
    }
  }
  if (digits.length === 6) {
    const yy = Number(digits.slice(0, 2));
    const m = Number(digits.slice(2, 4));
    const d = Number(digits.slice(4, 6));
    const fullYear = yy >= 25 ? 1900 + yy : 2000 + yy;
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return fullYear * 10000 + m * 100 + d;
    }
  }
  return null;
}

/**
 * 생년월일로부터 나이(연 나이)를 계산합니다.
 */
export function computeAgeFromBirthDate(
  birthDate?: string,
  referenceYear = new Date().getFullYear()
): number | null {
  const key = parseBirthDateToKey(birthDate);
  if (!key) return null;
  const birthYear = Math.floor(key / 10000);
  if (birthYear < 1900 || birthYear > referenceYear) return null;
  return referenceYear - birthYear;
}

/**
 * 생년월일 또는 수동 시니어부 지정 여부를 바탕으로 시니어부 해당 여부를 판정합니다.
 */
export function isSeniorPlayer(
  params: { birthDate?: string; isSeniorOverride?: boolean },
  seniorAgeThreshold = 65
): boolean {
  if (params.isSeniorOverride !== undefined) return params.isSeniorOverride;
  const age = computeAgeFromBirthDate(params.birthDate);
  return age !== null && age >= seniorAgeThreshold;
}

/**
 * 대회 지정 코스 목록을 스코어카드 고정 순서(기본 A→B→C→D)로 결정합니다.
 */
export function resolveFixedCourseOrder(options?: BackCountRuleOptions): string[] {
  const raw = options?.courseOrder?.map((c) => String(c).trim().toUpperCase()).filter(Boolean) || [];
  if (raw.length > 0) {
    if (options?.preserveCourseOrder) {
      return raw;
    }
    const allStandard = raw.every((c) => CANONICAL_LETTERS.includes(c));
    if (allStandard) {
      return [...raw].sort((a, b) => CANONICAL_LETTERS.indexOf(a) - CANONICAL_LETTERS.indexOf(b));
    }
    return raw;
  }
  const totalHoles = options?.totalHoles && options.totalHoles > 0 ? options.totalHoles : 18;
  const count = Math.max(1, Math.min(CANONICAL_LETTERS.length, Math.round(totalHoles / 9)));
  return CANONICAL_LETTERS.slice(0, count);
}

function parsePlayOrderSlot(
  slot: string | number | PlayOrderSlot,
  fixedCourses: string[]
): PlayOrderSlot | null {
  if (typeof slot === 'object' && slot !== null && 'course' in slot) {
    const c = String(slot.course).trim().toUpperCase();
    const h = Number(slot.hole);
    if (c && h >= 1 && h <= 9) return { course: c, hole: h };
    return null;
  }
  if (typeof slot === 'number') {
    if (slot <= 0) return null;
    const cIdx = Math.floor((slot - 1) / 9);
    const hole = ((slot - 1) % 9) + 1;
    const course = CANONICAL_LETTERS[cIdx] || fixedCourses[cIdx];
    return course ? { course, hole } : null;
  }
  const s = String(slot).trim().toUpperCase();
  const match = s.match(/^([A-L])\s*[-_:]?\s*([1-9])$/);
  if (match) {
    return { course: match[1], hole: Number(match[2]) };
  }
  const num = Number(s);
  if (!Number.isNaN(num) && num > 0) {
    return parsePlayOrderSlot(num, fixedCourses);
  }
  return null;
}

/**
 * 샷건(동시 출발) 및 다양한 점수 포맷을 스코어카드 고정 순서(A→B→C→D, 각 1~9홀)로 정규화합니다.
 */
export function normalizeFixedScorecard(
  player: BackCountPlayerInput,
  fixedCourses: string[]
): {
  fixedCourseHoles: Record<string, number[]>;
  courseSums: Record<string, number>;
  back6Sum: number;
  back3Sum: number;
  lastCourseSum: number;
  calculatedTotal: number;
  hasAllHoleDetails: boolean;
} {
  const fixedCourseHoles: Record<string, number[]> = {};
  const courseSums: Record<string, number> = {};
  fixedCourses.forEach((c) => {
    fixedCourseHoles[c] = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    courseSums[c] = 0;
  });

  // 1) 샷건 playOrder + playedStrokes가 명시된 경우 고정 슬롯(Course, 1..9)으로 역매핑
  if (Array.isArray(player.playOrder) && player.playOrder.length > 0) {
    player.playOrder.forEach((slotRaw, idx) => {
      const parsed = parsePlayOrderSlot(slotRaw, fixedCourses);
      if (!parsed || !fixedCourseHoles[parsed.course]) return;
      const stroke =
        Array.isArray(player.playedStrokes) && typeof player.playedStrokes[idx] === 'number'
          ? player.playedStrokes[idx]
          : typeof player.scores?.[idx + 1] === 'number'
          ? player.scores[idx + 1]
          : 0;
      if (stroke > 0) {
        fixedCourseHoles[parsed.course][parsed.hole - 1] = stroke;
      }
    });
  }

  // 2) courseScores 맵/배열이 있는 경우 반영
  if (player.courseScores && typeof player.courseScores === 'object') {
    Object.entries(player.courseScores).forEach(([rawKey, val]) => {
      const code = String(rawKey).replace(/코스/g, '').trim().toUpperCase();
      if (!fixedCourseHoles[code]) return;
      if (Array.isArray(val)) {
        val.slice(0, 9).forEach((s, i) => {
          const n = Number(s);
          if (n > 0) fixedCourseHoles[code][i] = n;
        });
      } else if (val && typeof val === 'object') {
        Object.entries(val).forEach(([hk, hv]) => {
          const h = Number(hk);
          const n = Number(hv);
          if (h >= 1 && h <= 9 && n > 0) {
            fixedCourseHoles[code][h - 1] = n;
          }
        });
      }
    });
  }

  // 3) scores(전역 홀 번호 1..63 또는 순차 1..N*9)에서 비어 있는 고정 홀 채우기
  const pScores = player.scores;
  if (pScores && typeof pScores === 'object' && (!player.playOrder || player.playOrder.length === 0)) {
    const totalSeqHoles = fixedCourses.length * 9;
    const hasScoresInFirst9 = Array.from({ length: 9 }, (_, i) => Number(pScores[i + 1]) || 0).some((v) => v > 0);
    const hasScoresBeyondSeq = Object.entries(pScores).some(
      ([k, v]) => Number(k) > totalSeqHoles && (Number(v) || 0) > 0
    );
    // A코스가 포함되지 않은 시합(예: ['B','C'], ['B','D'])인데 1~9번 키에 점수가 있고 N*9 초과 키가 없다면 100% 순차(1..N*9) 맵임
    const isPureSequentialMap = !fixedCourses.includes('A') && hasScoresInFirst9 && !hasScoresBeyondSeq;

    fixedCourses.forEach((code, seqCourseIdx) => {
      const canonicalIdx = CANONICAL_LETTERS.indexOf(code);
      const realStartHole = canonicalIdx >= 0 ? canonicalIdx * 9 + 1 : seqCourseIdx * 9 + 1;
      const seqStartHole = seqCourseIdx * 9 + 1;

      // 먼저 실제 코스 고유 홀 번호(예: C코스=19..27, D코스=28..36)에 데이터가 있는지 확인 (단, 순차 전용 맵이면 오매칭 차단)
      let hasRealBlockScores = false;
      if (!isPureSequentialMap) {
        for (let i = 0; i < 9; i++) {
          if ((Number(pScores[realStartHole + i]) || 0) > 0) {
            hasRealBlockScores = true;
            break;
          }
        }
      }

      for (let i = 0; i < 9; i++) {
        if (fixedCourseHoles[code][i] > 0) continue;
        const primaryVal = !isPureSequentialMap ? Number(pScores[realStartHole + i]) || 0 : 0;
        const fallbackSeqVal = !hasRealBlockScores ? Number(pScores[seqStartHole + i]) || 0 : 0;
        const chosen = primaryVal > 0 ? primaryVal : fallbackSeqVal;
        if (chosen > 0) {
          fixedCourseHoles[code][i] = chosen;
        }
      }
    });
  }

  // 4) 코스별 9홀 합계 산출 (홀 상세가 없으면 courseTotals 보조 활용)
  let totalFilledHoles = 0;
  let totalCoursesWithSum = 0;
  fixedCourses.forEach((code) => {
    const holes = fixedCourseHoles[code];
    const filled = holes.filter((v) => v > 0);
    totalFilledHoles += filled.length;
    const holeSum = filled.reduce((acc, v) => acc + v, 0);
    const explicitCourseTot = Number(player.courseTotals?.[code]) || 0;
    const finalCourseSum = holeSum > 0 ? holeSum : explicitCourseTot;
    courseSums[code] = finalCourseSum;
    if (finalCourseSum > 0) totalCoursesWithSum += 1;
  });

  const lastCourse = fixedCourses[fixedCourses.length - 1] || 'A';
  const lastHoles = fixedCourseHoles[lastCourse] || [0, 0, 0, 0, 0, 0, 0, 0, 0];
  // 백6 = 마지막 코스 4~9번 홀(인덱스 3..8), 백3 = 마지막 코스 7~9번 홀(인덱스 6..8)
  const back6Filled = lastHoles.slice(3, 9).filter((v) => v > 0);
  const back3Filled = lastHoles.slice(6, 9).filter((v) => v > 0);
  const back6Sum = back6Filled.length === 6 ? back6Filled.reduce((a, b) => a + b, 0) : 0;
  const back3Sum = back3Filled.length === 3 ? back3Filled.reduce((a, b) => a + b, 0) : 0;
  const lastCourseSum = courseSums[lastCourse] || 0;

  const sumOfCourses = Object.values(courseSums).reduce((a, b) => a + b, 0);
  const explicitTotal = Number(player.totalScore ?? player.totalStrokes ?? 0) || 0;
  const calculatedTotal =
    totalCoursesWithSum === fixedCourses.length && sumOfCourses > 0
      ? sumOfCourses
      : explicitTotal > 0
      ? explicitTotal
      : sumOfCourses;

  return {
    fixedCourseHoles,
    courseSums,
    back6Sum,
    back3Sum,
    lastCourseSum,
    calculatedTotal,
    hasAllHoleDetails: totalFilledHoles === fixedCourses.length * 9,
  };
}

interface InternalPreparedEntry<T extends BackCountPlayerInput> {
  player: T;
  origIdx: number;
  totalScore: number;
  courses: string[];
  fixedCourseHoles: Record<string, number[]>;
  courseSums: Record<string, number>;
  back6Sum: number;
  back3Sum: number;
  lastCourseSum: number;
  birthKey: number | null;
}

interface PairComparisonOutcome {
  diff: number; // < 0 means 'a' wins (ranks higher), > 0 means 'b' wins, 0 means exact tie
  step?: TieBreakStep;
  winnerReason?: string;
  loserReason?: string;
  decidingCourse?: string;
  decidingHole?: number;
}

/**
 * 동일 총타수(totalScore)를 가진 두 선수를 백카운트 파이프라인(2~3순위)으로 비교합니다.
 * (4순위 생년월일 비교는 동일 홀 스코어 버킷 단위로 추이성을 보장하며 별도 수행)
 */
function compareScorecardBackCount<T extends BackCountPlayerInput>(
  a: InternalPreparedEntry<T>,
  b: InternalPreparedEntry<T>,
  rule: TournamentTieRule
): PairComparisonOutcome {
  if (rule.disableBackCount) {
    return { diff: 0 };
  }

  const courses = a.courses;
  // 2순위: 코스별 역순 합계 (예: D코스 → C코스 → B코스 → A코스)
  for (let ci = courses.length - 1; ci >= 0; ci--) {
    const code = courses[ci];
    const aSum = a.courseSums[code] || 0;
    const bSum = b.courseSums[code] || 0;
    if (aSum > 0 && bSum > 0 && aSum !== bSum) {
      const winnerSum = Math.min(aSum, bSum);
      const loserSum = Math.max(aSum, bSum);
      return {
        diff: aSum - bSum,
        step: 'COURSE_SUM',
        winnerReason: `${code}코스 ${winnerSum}타 우세`,
        loserReason: `${code}코스 ${loserSum}타`,
        decidingCourse: code,
      };
    }
  }

  // [예외 옵션 ON]: 2순위와 3순위 사이에 마지막 코스 백6(4~9홀) → 백3(7~9홀) 비교 삽입
  if (rule.includeBack6Back3 && courses.length > 0) {
    const lastCourse = courses[courses.length - 1];
    if (a.back6Sum > 0 && b.back6Sum > 0 && a.back6Sum !== b.back6Sum) {
      const win6 = Math.min(a.back6Sum, b.back6Sum);
      const lose6 = Math.max(a.back6Sum, b.back6Sum);
      return {
        diff: a.back6Sum - b.back6Sum,
        step: 'BACK6',
        winnerReason: `백6 ${win6}타 우세`,
        loserReason: `백6 ${lose6}타`,
        decidingCourse: lastCourse,
      };
    }
    if (a.back3Sum > 0 && b.back3Sum > 0 && a.back3Sum !== b.back3Sum) {
      const win3 = Math.min(a.back3Sum, b.back3Sum);
      const lose3 = Math.max(a.back3Sum, b.back3Sum);
      return {
        diff: a.back3Sum - b.back3Sum,
        step: 'BACK3',
        winnerReason: `백3 ${win3}타 우세`,
        loserReason: `백3 ${lose3}타`,
        decidingCourse: lastCourse,
      };
    }
  }

  // 3순위: 마지막 코스의 9번 홀 → 8번 홀 → ... → 첫 코스의 1번 홀까지 1홀씩 역순 비교
  for (let ci = courses.length - 1; ci >= 0; ci--) {
    const code = courses[ci];
    const aHoles = a.fixedCourseHoles[code] || [];
    const bHoles = b.fixedCourseHoles[code] || [];
    for (let hi = 8; hi >= 0; hi--) {
      const ah = aHoles[hi] || 0;
      const bh = bHoles[hi] || 0;
      if (ah > 0 && bh > 0 && ah !== bh) {
        return {
          diff: ah - bh,
          step: 'HOLE_BY_HOLE',
          winnerReason: `${code}-${hi + 1}번홀 우세`,
          loserReason: `${code}-${hi + 1}번홀 열세`,
          decidingCourse: code,
          decidingHole: hi + 1,
        };
      }
    }
  }

  return { diff: 0 };
}

/**
 * 두 선수의 최종 타이브레이크 비교 (2~3순위 + 4순위 연장자 우선 포함)
 */
function compareFinalPair<T extends BackCountPlayerInput>(
  a: InternalPreparedEntry<T>,
  b: InternalPreparedEntry<T>,
  rule: TournamentTieRule,
  canUseSeniorInBucket: boolean
): PairComparisonOutcome {
  const cardOutcome = compareScorecardBackCount(a, b, rule);
  if (cardOutcome.diff !== 0) return cardOutcome;

  if (!rule.disableBackCount && rule.useSeniorPriority && canUseSeniorInBucket) {
    if (a.birthKey !== null && b.birthKey !== null && a.birthKey !== b.birthKey) {
      return {
        diff: a.birthKey - b.birthKey, // 생년월일 숫자가 작을수록 연장자(상위)
        step: 'SENIOR',
        winnerReason: '연장자 우세',
        loserReason: '연소자 차순위',
      };
    }
  }

  return { diff: 0, step: 'CO_RANK' };
}

/**
 * (사)대한파크골프협회 및 클럽 표준 백카운트 순위 산정 순수 함수
 * - 입력 배열을 변형(mutate)하지 않고 순위·공동순위(T1/T2)·판정 근거(tieBreakReason)가 포함된 새 배열을 반환합니다.
 */
export function sortLeaderboardWithBackCount<T extends BackCountPlayerInput>(
  players: T[],
  ruleOptions?: BackCountRuleOptions
): BackCountRankedPlayer<T>[] {
  const rule: TournamentTieRule = {
    includeBack6Back3: ruleOptions?.includeBack6Back3 ?? DEFAULT_TIE_RULE.includeBack6Back3,
    useSeniorPriority: ruleOptions?.useSeniorPriority ?? DEFAULT_TIE_RULE.useSeniorPriority,
    disableBackCount: ruleOptions?.disableBackCount ?? DEFAULT_TIE_RULE.disableBackCount,
  };
  const fixedCourses = resolveFixedCourseOrder(ruleOptions);
  const excludeGuests = Boolean(ruleOptions?.excludeGuestsFromAwards);
  const playoff = ruleOptions?.playoffResolution || null;

  const prepared: InternalPreparedEntry<T>[] = (players || []).map((p, idx) => {
    const norm = normalizeFixedScorecard(p, fixedCourses);
    return {
      player: p,
      origIdx: idx,
      totalScore: norm.calculatedTotal,
      courses: fixedCourses,
      fixedCourseHoles: norm.fixedCourseHoles,
      courseSums: norm.courseSums,
      back6Sum: norm.back6Sum,
      back3Sum: norm.back3Sum,
      lastCourseSum: norm.lastCourseSum,
      birthKey: parseBirthDateToKey(p.birthDate),
    };
  });

  const activeOfficial = prepared.filter(
    (e) => e.totalScore > 0 && !(excludeGuests && e.player.isGuest)
  );
  const unstartedOfficial = prepared.filter(
    (e) => e.totalScore <= 0 && !(excludeGuests && e.player.isGuest)
  );
  const excludedGuests = excludeGuests ? prepared.filter((e) => Boolean(e.player.isGuest)) : [];

  // 총타수별 그룹화 (1순위: totalScore 오름차순)
  const scoreBucketsMap = new Map<number, InternalPreparedEntry<T>[]>();
  activeOfficial.forEach((entry) => {
    const bucket = scoreBucketsMap.get(entry.totalScore) || [];
    bucket.push(entry);
    scoreBucketsMap.set(entry.totalScore, bucket);
  });

  const sortedScores = Array.from(scoreBucketsMap.keys()).sort((a, b) => a - b);
  const lowestOfficialScore = sortedScores.length > 0 ? sortedScores[0] : null;
  const firstPlaceBucketCount =
    lowestOfficialScore !== null ? (scoreBucketsMap.get(lowestOfficialScore)?.length || 0) : 0;
  const hasFirstPlaceTie = firstPlaceBucketCount >= 2;

  const rankedResults: BackCountRankedPlayer<T>[] = [];
  let nextPosition = 1; // 표준 골프 등수 카운터 (예: T1이 2명이면 다음 선수는 3위)

  sortedScores.forEach((scoreVal) => {
    const rawBucket = [...(scoreBucketsMap.get(scoreVal) || [])];
    const isFirstTieBucket = scoreVal === lowestOfficialScore && rawBucket.length >= 2;

    // 1) 먼저 스코어카드 기준(2~3순위)으로 정렬
    rawBucket.sort((a, b) => {
      const cmp = compareScorecardBackCount(a, b, rule);
      if (cmp.diff !== 0) return cmp.diff;
      return a.origIdx - b.origIdx;
    });

    // 2) 스코어카드 홀 배열까지 완전히 동일한 서브-버킷 내에서 4순위(연장자 우선) 정렬
    //    (해당 서브-버킷 전원이 유효한 생년월일을 보유한 경우에만 연장자 비교 수행 -> 추이성 보장 & 미기재자 공동순위 부여)
    const orderedBucket: InternalPreparedEntry<T>[] = [];
    const subBucketCanUseSenior = new Map<InternalPreparedEntry<T>, boolean>();

    let i = 0;
    while (i < rawBucket.length) {
      let j = i + 1;
      while (j < rawBucket.length && compareScorecardBackCount(rawBucket[i], rawBucket[j], rule).diff === 0) {
        j++;
      }
      const sub = rawBucket.slice(i, j);
      const allHaveBirth = sub.length >= 2 && sub.every((x) => x.birthKey !== null);
      if (!rule.disableBackCount && rule.useSeniorPriority && allHaveBirth) {
        sub.sort((a, b) => (a.birthKey! - b.birthKey!) || (a.origIdx - b.origIdx));
      }
      sub.forEach((x) => subBucketCanUseSenior.set(x, allHaveBirth));
      orderedBucket.push(...sub);
      i = j;
    }

    // 3) 1위 동타 연장전(서든데스/니어핀) 수동 확정자가 이 1위 동타 버킷 안에 존재하면 최상단(단독 1위)으로 승격!
    let activePlayoffWinner: InternalPreparedEntry<T> | null = null;
    if (
      isFirstTieBucket &&
      playoff &&
      playoff.winnerPlayerId &&
      (playoff.tiedScore === scoreVal || !playoff.tiedScore)
    ) {
      const wIdx = orderedBucket.findIndex((x) => x.player.id === playoff.winnerPlayerId);
      if (wIdx >= 0) {
        activePlayoffWinner = orderedBucket[wIdx];
        orderedBucket.splice(wIdx, 1);
      }
    }

    // 3-A) 연장전 수동 확정 1위 먼저 푸시
    if (activePlayoffWinner && playoff) {
      const methodLabel = getPlayoffMethodLabel(playoff.method);
      rankedResults.push({
        player: activePlayoffWinner.player,
        rank: 1,
        displayRank: '1',
        displayRankLabel: '1위',
        totalScore: activePlayoffWinner.totalScore,
        hasScoreTie: true,
        isCoRanked: false,
        isFirstPlaceTieGroup: true,
        isPlayoffWinner: true,
        tieBreakReason: `연장전 우승 (${methodLabel})`,
        tieBreakStep: 'PLAYOFF',
        courses: fixedCourses,
        courseSums: activePlayoffWinner.courseSums,
        fixedCourseHoles: activePlayoffWinner.fixedCourseHoles,
        back6Sum: activePlayoffWinner.back6Sum,
        back3Sum: activePlayoffWinner.back3Sum,
        lastCourseSum: activePlayoffWinner.lastCourseSum,
      });
      nextPosition += 1;
    }

    // 4) 버킷 내 나머지 선수들을 최종 동률 그룹(equivalence classes)으로 묶어 순위(1, 2 / T1, T2) 및 판정 근거 배지 생성
    let k = 0;
    while (k < orderedBucket.length) {
      let m = k + 1;
      while (m < orderedBucket.length) {
        const prev = orderedBucket[m - 1];
        const curr = orderedBucket[m];
        const canSenior = Boolean(subBucketCanUseSenior.get(prev) && subBucketCanUseSenior.get(curr));
        const outcome = compareFinalPair(prev, curr, rule, canSenior);
        if (outcome.diff !== 0) break;
        m++;
      }

      const tiedSlice = orderedBucket.slice(k, m);
      const assignedRank = nextPosition;
      const isCoRanked = tiedSlice.length >= 2;
      const totalInSameScore = rawBucket.length;

      // 바로 아래 순위 그룹의 첫 선수와 비교해 '왜 내가 이겼는지(우세 사유)' 추출!
      const nextDiffEntry = m < orderedBucket.length ? orderedBucket[m] : null;
      const prevDiffEntry = k > 0 ? orderedBucket[k - 1] : null;

      let reasonText: string | undefined;
      let reasonStep: TieBreakStep | undefined;
      let decidingCourse: string | undefined;
      let decidingHole: number | undefined;

      if (totalInSameScore >= 2) {
        if (nextDiffEntry) {
          const sampleSelf = tiedSlice[0];
          const canSenior = Boolean(subBucketCanUseSenior.get(sampleSelf) && subBucketCanUseSenior.get(nextDiffEntry));
          const winCmp = compareFinalPair(sampleSelf, nextDiffEntry, rule, canSenior);
          reasonText = isCoRanked
            ? `공동 ${assignedRank}위 (${winCmp.winnerReason || '동률'})`
            : winCmp.winnerReason;
          reasonStep = winCmp.step;
          decidingCourse = winCmp.decidingCourse;
          decidingHole = winCmp.decidingHole;
        } else if (isCoRanked) {
          reasonText = rule.disableBackCount ? '동타 공동순위' : `공동 ${assignedRank}위`;
          reasonStep = 'CO_RANK';
        } else if (prevDiffEntry) {
          // 동타 그룹의 마지막 주자: 바로 위 선수에게 어떤 기준에서 밀렸는지 투명하게 안내
          const sampleSelf = tiedSlice[0];
          const canSenior = Boolean(subBucketCanUseSenior.get(prevDiffEntry) && subBucketCanUseSenior.get(sampleSelf));
          const loseCmp = compareFinalPair(prevDiffEntry, sampleSelf, rule, canSenior);
          reasonText = loseCmp.loserReason ? `동타 차순위 (${loseCmp.loserReason})` : '백카운트 차순위';
          reasonStep = loseCmp.step;
          decidingCourse = loseCmp.decidingCourse;
          decidingHole = loseCmp.decidingHole;
        } else if (activePlayoffWinner) {
          reasonText = '연장전 준우승';
          reasonStep = 'PLAYOFF';
        }
      }

      tiedSlice.forEach((item) => {
        rankedResults.push({
          player: item.player,
          rank: assignedRank,
          displayRank: isCoRanked ? `T${assignedRank}` : `${assignedRank}`,
          displayRankLabel: isCoRanked ? `T${assignedRank}` : `${assignedRank}위`,
          totalScore: item.totalScore,
          hasScoreTie: totalInSameScore >= 2,
          isCoRanked,
          isFirstPlaceTieGroup: isFirstTieBucket,
          isPlayoffWinner: false,
          tieBreakReason: reasonText,
          tieBreakStep: reasonStep,
          decidingCourse,
          decidingHole,
          courses: fixedCourses,
          courseSums: item.courseSums,
          fixedCourseHoles: item.fixedCourseHoles,
          back6Sum: item.back6Sum,
          back3Sum: item.back3Sum,
          lastCourseSum: item.lastCourseSum,
        });
      });

      nextPosition += tiedSlice.length;
      k = m;
    }
  });

  // 미출발(0타) 선수 하단 배치
  unstartedOfficial.forEach((item) => {
    rankedResults.push({
      player: item.player,
      rank: nextPosition,
      displayRank: '-',
      displayRankLabel: '대기',
      totalScore: 0,
      hasScoreTie: false,
      isCoRanked: false,
      isFirstPlaceTieGroup: false,
      isPlayoffWinner: false,
      courses: fixedCourses,
      courseSums: item.courseSums,
      fixedCourseHoles: item.fixedCourseHoles,
      back6Sum: 0,
      back3Sum: 0,
      lastCourseSum: 0,
    });
  });

  // 시상 제외 게스트 번외 하단 배치 (총타수 오름차순)
  excludedGuests
    .sort((a, b) => (a.totalScore || 999) - (b.totalScore || 999))
    .forEach((item) => {
      rankedResults.push({
        player: item.player,
        rank: null,
        displayRank: '번외',
        displayRankLabel: '번외(게스트)',
        totalScore: item.totalScore,
        hasScoreTie: false,
        isCoRanked: false,
        isFirstPlaceTieGroup: false,
        isPlayoffWinner: false,
        courses: fixedCourses,
        courseSums: item.courseSums,
        fixedCourseHoles: item.fixedCourseHoles,
        back6Sum: item.back6Sum,
        back3Sum: item.back3Sum,
        lastCourseSum: item.lastCourseSum,
      });
    });

  void hasFirstPlaceTie;
  return rankedResults;
}

/**
 * 정렬된 리더보드에서 1위(최저타) 동타 발생 여부 및 대상 선수 목록을 추출합니다.
 */
export function detectFirstPlaceTie<T extends BackCountPlayerInput>(
  ranked: BackCountRankedPlayer<T>[]
): {
  hasFirstPlaceTie: boolean;
  tiedScore: number | null;
  tiedPlayers: BackCountRankedPlayer<T>[];
} {
  const coLeaders = ranked.filter((r) => r.isFirstPlaceTieGroup && r.totalScore > 0);
  if (coLeaders.length < 2) {
    return { hasFirstPlaceTie: false, tiedScore: null, tiedPlayers: [] };
  }
  return {
    hasFirstPlaceTie: true,
    tiedScore: coLeaders[0].totalScore,
    tiedPlayers: coLeaders,
  };
}
