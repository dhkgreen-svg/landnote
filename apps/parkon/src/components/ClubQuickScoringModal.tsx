'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSportMode } from '@/lib/sportMode';
import {
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  Image as ImageIcon,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
  UserPlus,
  Users,
  X,
  ZoomIn,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { ParkGolfClub, ClubChronicleTournament } from '@/types/club';
import { Course, HoleMetadata, RoundSession } from '@/types/parkon';
import { CourseSpecVerifyModal } from '@/components/CourseSpecVerifyModal';
import { CourseSearchModal } from '@/components/CourseSearchModal';
import { listHostBrands, upsertHostTournament } from '@/lib/hostStorage';
import { TournamentHostBrand } from '@/types/host';
import { ClubGameFeeModal } from '@/components/ClubGameFeeModal';
import { resolveCourseSpecStatus } from '@/lib/courseSpecShared';
import { matchesCourseAliases } from '@/lib/courseBigData';
import { ClubStorage, isEmptyClubChronicle } from '@/lib/clubStorage';
import { ParkOnStorage } from '@/lib/storage';
import { Search } from 'lucide-react';
import { useBackHandler } from '@/lib/backNavigation';
import {
  OfficialGroupScoreboard,
  buildRoundSessionFromGroup,
  checkScoreboardPlayerMismatch,
  generateOfficialGroupScoreboardImage,
  getCourseMismatchStatus,
  getStandardHolePar,
} from '@/components/OfficialGroupScoreboard';
import {
  DEFAULT_TIE_RULE,
  PlayoffResolution,
  TournamentTieRule,
  computeAgeFromBirthDate,
  isSeniorPlayer,
  sortLeaderboardWithBackCount,
} from '@/lib/backCountEngine';
import {
  cleanKoreanPersonName,
  computeKoreanNameJamoDistance,
  matchOcrNameToClubRoster,
} from '@/lib/koreanNameMatcher';
import {
  FirstPlacePlayoffModal,
  FirstPlaceTieBanner,
  TieBreakDetailModal,
  TieComparisonCandidate,
  TournamentTieRuleAccordion,
} from '@/components/BackCountRuleAndModals';
import {
  ClubMatchStanding,
  computeClubMatchStandings,
  convertGroupPlayersToFoursomeTeams,
  FoursomeRankedRow,
  FoursomeTeamEntry,
  rankFoursomeHoleMatch,
  rankFoursomeStroke,
} from '@/lib/foursomeEngine';
import {
  drawStandardNewPerioHolesForCourse,
  validateNewPerioCourseHoles,
} from '@/lib/newPerioSealer';
import {
  ScorecardScanCameraModal,
  enhanceDarkScorecardCanvas,
} from '@/components/ScorecardScanCameraModal';
import {
  ScorecardSignature,
  StagedPhotoDuplicateMatch,
  StagedPhotoEntry,
  buildSignatureFromSavedGroup,
  buildSignaturesFromPastChronicles,
  clearStagedPhotoDraft,
  detectStagedPhotoDuplicates,
  formatChronicleCourseTitle,
  loadStagedPhotoDraft,
  saveStagedPhotoDraft,
} from '@/lib/scorecardPhotoDedupe';

export interface QuickScorePlayer {
  id: string;
  name: string;
  partnerName?: string;
  clubName?: string;
  gender: 'M' | 'F';
  isGuest: boolean;
  scores: Record<number, number>; // 1..(courses.length*9) projected hole scores for active target courses
  concededHoles?: Record<number, boolean>; // 포섬 홀매치 기권/빈칸/X 처리 홀 기록
  courseTotals?: Record<string, number>; // projected subtotals for active target courses
  paperCourseTotals?: Record<string, number>; // projected WRITTEN subtotals read from paper per course
  allCourseScores?: Record<string, Record<number, number>>; // full raw scores per course code (e.g., F, G, A, B, C)
  allCourseTotals?: Record<string, number>; // full raw subtotals per course code
  allPaperCourseTotals?: Record<string, number>; // full raw WRITTEN paper subtotals per course code
  rawPaperReportedTotal?: number; // original total written on paper across all played courses
  reportedTotal: number;
  useDirectTotal?: boolean;
  birthDate?: string;
  isSeniorOverride?: boolean;
}

export interface QuickScoreGroup {
  groupId: string;
  groupNumber: string;
  courseName: string;
  date: string;
  courses: string[]; // active target courses used for scoring, e.g. ['F', 'G']
  detectedCourses?: string[]; // ALL courses detected across uploaded card(s), e.g. ['F', 'G', 'A', 'B', 'C']
  projectedSourceCourses?: string[]; // actual raw course/row keys mapped to each active target course slot
  holePars?: Record<number, number>;
  allCourseHolePars?: Record<string, Record<number, number>>;
  writingStyle?: 'ARABIC' | 'TALLY_AND_ARABIC_PAIR' | 'TALLY_ONLY';
  rawSheetRowLabels?: string[];
  ocrPatternNote?: string;
  rowMappingMode?: 'AUTO_SPARSE' | 'STRICT_LETTER';
  imageUrl?: string;
  imageUrls?: string[]; // ALL original scorecard photos merged for this group
  players: QuickScorePlayer[];
}

interface RankedStrokeRow {
  groupId: string;
  groupNumber: string;
  player: QuickScorePlayer;
  totalStrokes: number;
  grossStrokes?: number;
  newPerioNetScore?: number;
  newPerioHandicap?: number;
  parDiff: number;
  backCourseScore: number;
  lastHoleScores: number[];
  officialRank: number | null;
  displayRank: string;
  displayRankLabel: string;
  hasScoreTie?: boolean;
  isCoRanked?: boolean;
  isFirstPlaceTieGroup?: boolean;
  isPlayoffWinner?: boolean;
  tieBreakReason?: string;
  decidingCourse?: string;
  decidingHole?: number;
  courses: string[];
  courseSums: Record<string, number>;
  fixedCourseHoles: Record<string, number[]>;
  back6Sum: number;
  back3Sum: number;
  isGraceWinner?: boolean;
  prizeLabel?: string;
  groupImageUrl?: string;
}

interface ClubQuickScoringModalProps {
  isOpen: boolean;
  mode?: 'CLUB' | 'INDIVIDUAL' | 'OPEN_TOURNAMENT';
  club?: ParkGolfClub | null;
  defaultCourseName?: string;
  initialChronicle?: ClubChronicleTournament | null;
  onClose: () => void;
  onClubUpdated?: (updatedClub: ParkGolfClub) => void;
  onPersonalRoundSaved?: (round: RoundSession) => void;
  onShowToast?: (msg: string) => void;
}

import {
  BASE_ORIGINAL_TOURNAMENT_LIMIT,
  OpenTournamentOverflowPolicy,
  applyOpenTournamentOverflowChoiceAsync,
  deleteOpenTournamentRecordAsync,
  getOpenTournamentOverflowPolicy,
  hasTournamentOriginalPhotos,
  loadOpenTournamentRecordsAsync,
  loadOpenTournamentRecordsSync,
  setOpenTournamentOverflowPolicy,
  upsertOpenTournamentRecordAsync,
} from '@/lib/openTournamentStorage';

const COURSE_LETTERS = ['A', 'B', 'C', 'D'];
const ALL_COURSE_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];

function stripFacilitySuffix(raw: string): string {
  return (raw || '')
    .replace(/파크골프장|파크골프|구장/g, '')
    .replace(/\s+/g, '')
    .trim()
    .toLowerCase();
}

function findBestMatchedCourse(
  queryName: string,
  allCourses: Course[],
  explicitCourseId?: string
): Course | null {
  if (!allCourses || allCourses.length === 0) return null;
  if (explicitCourseId) {
    const byId = allCourses.find((c) => c.id === explicitCourseId);
    if (byId) return byId;
  }
  const cleanRaw = (queryName || '').trim();
  if (!cleanRaw || cleanRaw === '파크골프장') return null;

  const exact = allCourses.find((c) => c.name.trim() === cleanRaw);
  if (exact) return exact;

  const coreQuery = stripFacilitySuffix(cleanRaw);
  if (!coreQuery) return null;

  // 1) 핵심 구장명 완전 일치 (예: '해평파크골프장' -> '해평')
  const coreExact = allCourses.find((c) => stripFacilitySuffix(c.name) === coreQuery);
  if (coreExact) return coreExact;

  // 2) 후보 점수제 정밀 매칭 (예: '구미 동락파크골프장'이 '구미파크골프장' 대신 정확히 '동락파크골프장'에 매칭되도록 보장)
  let bestCandidate: Course | null = null;
  let bestScore = 0;

  for (const c of allCourses) {
    const cCore = stripFacilitySuffix(c.name);
    if (!cCore || cCore.length < 2) continue;
    const regTokens = (c.region || '')
      .replace(/(특별자치시|특별자치도|광역시|특별시|[시군구도])(?=\s|$)/g, ' ')
      .split(/\s+/)
      .map((t) => t.trim().toLowerCase())
      .filter((t) => t.length >= 2);

    let score = 0;
    // 지역명 + 핵심 구장명 결합 완전 일치 (예: '구미' + '동락' === '구미동락')
    for (const rt of regTokens) {
      if (coreQuery === `${rt}${cCore}`) {
        score = Math.max(score, 1000 + cCore.length);
      } else if (coreQuery.includes(rt) && coreQuery.includes(cCore) && rt !== cCore) {
        score = Math.max(score, 800 + cCore.length * 10);
      }
    }

    if (score === 0 && coreQuery.includes(cCore)) {
      // 쿼리에서 cCore를 뺀 잔여 글자가 단순 지역명인지, 아니면 다른 구장명('동락' 등)이 남아있는지 판별
      const leftover = coreQuery.replace(cCore, '').trim();
      const leftoverIsOnlyRegion = !leftover || regTokens.some((rt) => rt.includes(leftover) || leftover.includes(rt));
      score = leftoverIsOnlyRegion ? 500 + cCore.length * 10 : 150 + cCore.length;
    } else if (score === 0 && coreQuery.length >= 2 && cCore.includes(coreQuery)) {
      score = 200 - (cCore.length - coreQuery.length);
    }

    if (score > bestScore) {
      bestScore = score;
      bestCandidate = c;
    }
  }

  if (bestCandidate) return bestCandidate;

  const aliasMatch = allCourses.find((c) => matchesCourseAliases((c as any).aliases, coreQuery));
  return aliasMatch || null;
}

function getFacilityCourseLetters(course: Course | null): string[] {
  if (!course) return COURSE_LETTERS;
  const numCourses = Math.max(
    1,
    Math.min(
      ALL_COURSE_LETTERS.length,
      course.totalCourses || Math.round((course.totalHoles || 18) / 9) || 2
    )
  );
  return ALL_COURSE_LETTERS.slice(0, numCourses);
}

/**
 * OCR 응답 선수 1명의 '종이에 적힌 코스별 소계'만 추출합니다.
 * - 종이 소계는 AI가 실제로 읽은 paperCourseTotals만 인정합니다.
 * - 서버 courseTotals는 홀 합계로 채워진 값이라 종이 소계로 쓰면 항상 '일치'가 되어 노란색 검산이 무력화됩니다.
 * - allCourseTotals(홀 합계 보조값)는 비어 있는 코스만 보완합니다.
 */
export function extractOcrPaperCourseTotals(
  p: any,
  allCourseTotals: Record<string, number>
): Record<string, number> {
  const paperTotals: Record<string, number> = {};
  if (p?.paperCourseTotals && typeof p.paperCourseTotals === 'object') {
    Object.entries(p.paperCourseTotals).forEach(([ck, tv]) => {
      const code = String(ck).trim().toUpperCase();
      const numT = Number(tv) || 0;
      if (numT > 0) {
        paperTotals[code] = numT;
        if (!allCourseTotals[code]) allCourseTotals[code] = numT;
      }
    });
  }
  if (p?.courseTotals && typeof p.courseTotals === 'object') {
    Object.entries(p.courseTotals).forEach(([ck, tv]) => {
      const code = String(ck).trim().toUpperCase();
      const numT = Number(tv) || 0;
      if (numT > 0 && !allCourseTotals[code]) allCourseTotals[code] = numT;
    });
  }
  return paperTotals;
}

/**
 * 판독된 전체 다중 코스 데이터(예: F·G·A·B·C 5개 코스) 중에서
 * 시합 지정 코스(예: ['F', 'G'])만 핀셋 추출하여 1..(N*9) 스코어보드로 즉시 투영합니다.
 * 종이에 코스 알파벳이 안 적힌 경우(ROW1..ROW5 등)에는 순서대로 1·2번째 줄을 자동 매핑합니다.
 */
export function projectGroupToTargetCourses(
  group: QuickScoreGroup,
  targetCourses: string[]
): QuickScoreGroup {
  const effectiveTargets =
    Array.isArray(targetCourses) && targetCourses.length > 0 ? targetCourses : ['A', 'B'];
  const detected = group.detectedCourses || [];
  const hasMultiSource = group.players.some(
    (p) =>
      (p.allCourseScores && Object.keys(p.allCourseScores).length > 0) ||
      (p.allCourseTotals && Object.keys(p.allCourseTotals).length > 0)
  );
  if (!hasMultiSource || detected.length === 0) {
    return { ...group, courses: effectiveTargets };
  }

  // 실제 타수가 적힌 줄만 후보로 사용 (빈 줄 제외)
  const rowHasData = (k: string) =>
    group.players.some(
      (p) =>
        (p.allCourseScores?.[k] && Object.keys(p.allCourseScores[k]).length > 0) ||
        Number(p.allCourseTotals?.[k]) > 0
    );
  const populatedRows = detected.filter(rowHasData);
  const rowsPool = populatedRows.length > 0 ? populatedRows : detected;

  // 신뢰할 수 없는 줄 (예: 바를 정(正)자 획을 숫자로 잘못 읽은 줄):
  // - 홀 평균 2타 미만 (파크골프에서 사실상 불가능한 값)
  // - 같은 조 소계 기입자 과반(2명 이상 중 과반)이 종이 소계와 홀 합계가 불일치
  // - 1인 단독 기록 등 소계 기입자가 1명뿐인 다중 줄(3~4줄) 카드에서 정자 오인식으로 5타 이상 크게 어긋난 줄
  const isUnreliableRow = (k: string) => {
    let withData = 0;
    let withPaperSub = 0;
    let inconsistent = 0;
    let largeGapInconsistent = 0;
    let holeCnt = 0;
    let holeTotal = 0;
    group.players.forEach((p) => {
      const vals = Object.values(p.allCourseScores?.[k] || {})
        .map((v) => Number(v) || 0)
        .filter((v) => v > 0);
      if (vals.length === 0) return;
      withData += 1;
      const s = vals.reduce((a, b) => a + b, 0);
      holeCnt += vals.length;
      holeTotal += s;
      const paper = Number(p.allPaperCourseTotals?.[k]) || 0;
      if (paper > 0 && vals.length >= 9) {
        withPaperSub += 1;
        if (paper !== s) {
          inconsistent += 1;
          if (Math.abs(paper - s) >= 5) largeGapInconsistent += 1;
        }
      }
    });
    if (withData === 0) return false;
    const avg = holeCnt > 0 ? holeTotal / holeCnt : 0;
    if (avg < 2) return true;
    if (withPaperSub >= 2 && inconsistent * 2 > withPaperSub) return true;
    if (rowsPool.length > effectiveTargets.length && withPaperSub === 1 && largeGapInconsistent === 1) {
      return true;
    }
    return false;
  };
  const reliableRows = rowsPool.filter((k) => !isUnreliableRow(k));
  const pool = reliableRows.length >= effectiveTargets.length ? reliableRows : rowsPool;

  let resolvedSourceKeys: string[];
  if (group.rowMappingMode === 'STRICT_LETTER') {
    const anyExact = effectiveTargets.some((tc) => detected.includes(tc));
    resolvedSourceKeys = effectiveTargets.map((tc, idx) =>
      detected.includes(tc) ? tc : !anyExact ? detected[idx] || tc : tc
    );
  } else if (effectiveTargets.every((tc) => pool.includes(tc))) {
    // 시합 코스 글자가 종이에 모두 있음 (예: F·G·A·B·C 중 F·G 발췌)
    resolvedSourceKeys = [...effectiveTargets];
  } else if (pool.length === effectiveTargets.length || !effectiveTargets.some((tc) => pool.includes(tc))) {
    // 4줄(A/B/C/D) 카드에서 A·B 줄에 적고 C·D 시합 등: 위->아래 순서로 1:1 매핑
    resolvedSourceKeys = effectiveTargets.map((tc, idx) => pool[idx] || tc);
  } else {
    // 일부 글자만 맞고 줄 수가 다름: 맞는 글자는 그대로, 나머지는 남은 줄을 위에서부터 채움 (빈 코스 방지)
    const unused = pool.filter((k) => !effectiveTargets.includes(k));
    resolvedSourceKeys = effectiveTargets.map((tc) => (pool.includes(tc) ? tc : unused.shift() || tc));
  }

  const isExactSameCourseSet =
    rowsPool.length === effectiveTargets.length &&
    effectiveTargets.every((tc, idx) => resolvedSourceKeys[idx] === rowsPool[idx]);

  const nextHolePars: Record<number, number> = {};
  if (group.allCourseHolePars) {
    resolvedSourceKeys.forEach((srcKey, ci) => {
      const chp = group.allCourseHolePars?.[srcKey] || {};
      for (let h = 1; h <= 9; h++) {
        if (chp[h]) nextHolePars[ci * 9 + h] = chp[h];
      }
    });
  }

  const isSameCourseCountAsPaper = rowsPool.length === effectiveTargets.length;

  const nextPlayers: QuickScorePlayer[] = group.players.map((p) => {
    const nextScores: Record<number, number> = {};
    const nextCourseTotals: Record<string, number> = {};
    const nextPaperCourseTotals: Record<string, number> = {};

    resolvedSourceKeys.forEach((srcKey, ci) => {
      const targetCode = effectiveTargets[ci];
      const cHoles = p.allCourseScores?.[srcKey] || {};
      let holeSum = 0;
      let holeCnt = 0;
      for (let h = 1; h <= 9; h++) {
        const v = Number(cHoles[h]) || 0;
        if (v > 0) {
          nextScores[ci * 9 + h] = v;
          holeSum += v;
          holeCnt += 1;
        }
      }
      const subTot = holeCnt > 0 ? holeSum : Number(p.allCourseTotals?.[srcKey]) || 0;
      if (subTot > 0) {
        nextCourseTotals[targetCode] = subTot;
      }
      const writtenPaperSub = Number(p.allPaperCourseTotals?.[srcKey]) || 0;
      if (writtenPaperSub > 0) {
        nextPaperCourseTotals[targetCode] = writtenPaperSub;
      }
    });

    const hasProjectedHoles = Object.keys(nextScores).length > 0;
    const projectedSum = hasProjectedHoles
      ? Object.values(nextScores).reduce((a, b) => a + b, 0)
      : Object.values(nextCourseTotals).reduce((a, b) => a + b, 0);

    // 종이 기재 소계가 모든 선택 코스에 존재하면 그 합계를 우선 비교 기준(expectedTotal)으로 삼고,
    // 코스 개수가 동일한 카드(변칙 줄 A·C, B·D 포함)는 종이 총타수(rawPaperReportedTotal)를 절대 덮어쓰지 않음!
    const allTargetsHavePaperSub =
      effectiveTargets.length > 0 &&
      effectiveTargets.every((tc) => (nextPaperCourseTotals[tc] || 0) > 0);
    const paperSubSum = allTargetsHavePaperSub
      ? effectiveTargets.reduce((acc, tc) => acc + (nextPaperCourseTotals[tc] || 0), 0)
      : 0;

    const nextReportedTotal =
      isSameCourseCountAsPaper && Number(p.rawPaperReportedTotal) > 0
        ? Number(p.rawPaperReportedTotal)
        : paperSubSum > 0
        ? paperSubSum
        : isExactSameCourseSet
        ? Number(p.rawPaperReportedTotal) || projectedSum || p.reportedTotal
        : projectedSum > 0
        ? projectedSum
        : p.reportedTotal;

    return {
      ...p,
      scores: nextScores,
      courseTotals: Object.keys(nextCourseTotals).length > 0 ? nextCourseTotals : undefined,
      paperCourseTotals:
        Object.keys(nextPaperCourseTotals).length > 0 ? nextPaperCourseTotals : undefined,
      useDirectTotal: !hasProjectedHoles,
      reportedTotal: nextReportedTotal,
    };
  });

  return {
    ...group,
    courses: effectiveTargets,
    projectedSourceCourses: resolvedSourceKeys,
    holePars: Object.keys(nextHolePars).length > 0 ? nextHolePars : group.holePars,
    players: nextPlayers,
  };
}

function normalizeRosterPlayerName(raw: string): string {
  return String(raw || '')
    .replace(/\(게스트\)|\[게스트\]/g, '')
    .replace(/\s+/g, '')
    .trim();
}

/**
 * 한 조가 5개 코스(예: F·G·A·B + C)를 종이 2~5장에 나눠 찍어 올렸을 때,
 * 동반자 명단이 동일한 사진들을 별개의 조로 쪼개지 않고 1개 조로 자동 병합합니다.
 */
export function mergeSameRosterOcrGroups(
  existingGroups: QuickScoreGroup[],
  incomingGroups: QuickScoreGroup[],
  targetCourses: string[]
): { groups: QuickScoreGroup[]; mergedSheetCount: number } {
  const combined: QuickScoreGroup[] = existingGroups.map((g) => ({
    ...g,
    detectedCourses: g.detectedCourses ? [...g.detectedCourses] : [...g.courses],
    imageUrls: g.imageUrls ? [...g.imageUrls] : g.imageUrl ? [g.imageUrl] : [],
    players: g.players.map((p) => ({
      ...p,
      allCourseScores: p.allCourseScores ? { ...p.allCourseScores } : undefined,
      allCourseTotals: p.allCourseTotals ? { ...p.allCourseTotals } : undefined,
    })),
  }));

  let mergedSheetCount = 0;

  const isPlaceholderRosterName = (nm: string) =>
    /^(선수|동반자|플레이어|참가자|player|guest)\d*$/i.test(nm);

  for (const inc of incomingGroups) {
    const incNames = inc.players
      .map((p) => normalizeRosterPlayerName(p.name))
      .filter((nm) => Boolean(nm) && !isPlaceholderRosterName(nm));
    if (incNames.length === 0) {
      combined.push(inc);
      continue;
    }

    const incCoursesRaw = inc.detectedCourses || inc.courses || [];

    // Find matching group with >= 75% exact same real player roster AND continuation courses
    const matchIdx = combined.findIndex((acc) => {
      const accNames = acc.players
        .map((p) => normalizeRosterPlayerName(p.name))
        .filter((nm) => Boolean(nm) && !isPlaceholderRosterName(nm));
      if (accNames.length === 0) return false;
      if (Math.abs(accNames.length - incNames.length) > 1) return false;

      // 동일 코스(예: 둘 다 A·B코스) 별도 팀 카드가 합쳐지지 않도록, 신규 코스 또는 다중 코스(27홀+) 무표기 연장 줄일 때만 병합
      const accCoursesRaw = acc.detectedCourses || acc.courses || [];
      const hasNewCourseOrRow =
        incCoursesRaw.length === 0 ||
        incCoursesRaw.some((c) =>
          c.startsWith('ROW') ? targetCourses.length > accCoursesRaw.length : !accCoursesRaw.includes(c)
        );
      if (!hasNewCourseOrRow) return false;

      let matchedCnt = 0;
      for (const iname of incNames) {
        if (accNames.includes(iname)) {
          matchedCnt += 1;
        }
      }
      const minLen = Math.min(accNames.length, incNames.length);
      if (minLen < 2 && targetCourses.length <= accCoursesRaw.length) return false;
      return matchedCnt / minLen >= 0.75;
    });

    if (matchIdx === -1) {
      combined.push({
        ...inc,
        imageUrls: inc.imageUrls && inc.imageUrls.length > 0 ? inc.imageUrls : inc.imageUrl ? [inc.imageUrl] : [],
      });
      continue;
    }

    // Merge inc into combined[matchIdx]!
    mergedSheetCount += 1;
    const acc = combined[matchIdx];
    const accDetected = [...(acc.detectedCourses || acc.courses || [])];
    const incDetected = [...(inc.detectedCourses || inc.courses || [])];

    // Map incoming course keys (if unlabeled ROW1 collides with existing ROW1, re-key to next ROW index)
    const incKeyRemap: Record<string, string> = {};
    incDetected.forEach((rawKey) => {
      if (rawKey.startsWith('ROW') && accDetected.includes(rawKey)) {
        const nextRowKey = `ROW${accDetected.length + 1}`;
        incKeyRemap[rawKey] = nextRowKey;
        accDetected.push(nextRowKey);
      } else {
        incKeyRemap[rawKey] = rawKey;
        if (!accDetected.includes(rawKey)) {
          accDetected.push(rawKey);
        }
      }
    });

    const accNames = acc.players.map((p) => normalizeRosterPlayerName(p.name));
    const mergedPlayers = acc.players.map((ap, pIdx) => {
      const apNorm = normalizeRosterPlayerName(ap.name);
      const matchedIncPlayer =
        inc.players.find((ip) => normalizeRosterPlayerName(ip.name) === apNorm) ||
        inc.players.find((ip) => {
          const sim = findSimilarClubMember(normalizeRosterPlayerName(ip.name), [apNorm]);
          return Boolean(sim);
        }) ||
        inc.players[pIdx];

      if (!matchedIncPlayer) return ap;

      const nextAllScores: Record<string, Record<number, number>> = { ...(ap.allCourseScores || {}) };
      if (matchedIncPlayer.allCourseScores) {
        Object.entries(matchedIncPlayer.allCourseScores).forEach(([k, v]) => {
          const mappedK = incKeyRemap[k] || k;
          nextAllScores[mappedK] = { ...(nextAllScores[mappedK] || {}), ...v };
        });
      }

      const nextAllTotals: Record<string, number> = { ...(ap.allCourseTotals || {}) };
      if (matchedIncPlayer.allCourseTotals) {
        Object.entries(matchedIncPlayer.allCourseTotals).forEach(([k, v]) => {
          const mappedK = incKeyRemap[k] || k;
          if (v > 0) nextAllTotals[mappedK] = v;
        });
      }

      const nextAllPaperTotals: Record<string, number> = { ...(ap.allPaperCourseTotals || {}) };
      if (matchedIncPlayer.allPaperCourseTotals) {
        Object.entries(matchedIncPlayer.allPaperCourseTotals).forEach(([k, v]) => {
          const mappedK = incKeyRemap[k] || k;
          if (v > 0) nextAllPaperTotals[mappedK] = v;
        });
      }

      const nextRawPaperTotal =
        (Number(ap.rawPaperReportedTotal) || Number(ap.reportedTotal) || 0) +
        (Number(matchedIncPlayer.rawPaperReportedTotal) || Number(matchedIncPlayer.reportedTotal) || 0);

      return {
        ...ap,
        allCourseScores: nextAllScores,
        allCourseTotals: nextAllTotals,
        allPaperCourseTotals:
          Object.keys(nextAllPaperTotals).length > 0 ? nextAllPaperTotals : undefined,
        rawPaperReportedTotal: nextRawPaperTotal,
      };
    });

    // If inc had an extra 4th player that wasn't on acc yet, append them
    inc.players.forEach((ip) => {
      const ipNorm = normalizeRosterPlayerName(ip.name);
      if (ipNorm && !accNames.includes(ipNorm) && !findSimilarClubMember(ipNorm, accNames) && mergedPlayers.length < 6) {
        const remappedScores: Record<string, Record<number, number>> = {};
        Object.entries(ip.allCourseScores || {}).forEach(([k, v]) => {
          remappedScores[incKeyRemap[k] || k] = v;
        });
        const remappedTotals: Record<string, number> = {};
        Object.entries(ip.allCourseTotals || {}).forEach(([k, v]) => {
          remappedTotals[incKeyRemap[k] || k] = v;
        });
        mergedPlayers.push({
          ...ip,
          allCourseScores: remappedScores,
          allCourseTotals: remappedTotals,
        });
      }
    });

    const nextAllHolePars: Record<string, Record<number, number>> = { ...(acc.allCourseHolePars || {}) };
    if (inc.allCourseHolePars) {
      Object.entries(inc.allCourseHolePars).forEach(([k, v]) => {
        nextAllHolePars[incKeyRemap[k] || k] = v;
      });
    }

    const mergedImages = Array.from(
      new Set([
        ...(acc.imageUrls || (acc.imageUrl ? [acc.imageUrl] : [])),
        ...(inc.imageUrls || (inc.imageUrl ? [inc.imageUrl] : [])),
      ])
    );

    combined[matchIdx] = {
      ...acc,
      detectedCourses: accDetected,
      allCourseHolePars: Object.keys(nextAllHolePars).length > 0 ? nextAllHolePars : undefined,
      writingStyle: acc.writingStyle || inc.writingStyle,
      rawSheetRowLabels: accDetected,
      ocrPatternNote: acc.ocrPatternNote || inc.ocrPatternNote,
      rowMappingMode: acc.rowMappingMode || inc.rowMappingMode,
      imageUrl: mergedImages[0] || acc.imageUrl,
      imageUrls: mergedImages,
      players: mergedPlayers,
    };
  }

  // Renumber default group labels cleanly (1조, 2조, ..., N조) and project onto targetCourses
  const projected = combined.map((g, idx) => {
    const trimmed = g.groupNumber.trim();
    const cleanGroupNum = !trimmed || /\d+\s*조/.test(trimmed) ? `${idx + 1}조` : trimmed;
    return projectGroupToTargetCourses({ ...g, groupNumber: cleanGroupNum }, targetCourses);
  });

  return { groups: projected, mergedSheetCount };
}

function mergeHydratedGroupPhotos(
  currentGroups: QuickScoreGroup[],
  hydratedGroups: any[]
): QuickScoreGroup[] {
  if (!Array.isArray(currentGroups) || currentGroups.length === 0) return currentGroups;
  if (!Array.isArray(hydratedGroups) || hydratedGroups.length === 0) return currentGroups;
  const hasAnyGroupIdMatch = currentGroups.some(
    (g) => Boolean(g.groupId) && hydratedGroups.some((fg: any) => fg?.groupId && fg.groupId === g.groupId)
  );
  if (!hasAnyGroupIdMatch && currentGroups.length !== hydratedGroups.length) {
    return currentGroups;
  }
  let changed = false;
  const next = currentGroups.map((g) => {
    const byId = g.groupId
      ? hydratedGroups.find((fg: any) => fg?.groupId && fg.groupId === g.groupId)
      : undefined;
    const byUniqueNum =
      !byId &&
      currentGroups.filter((pg) => pg.groupNumber === g.groupNumber).length === 1 &&
      hydratedGroups.filter((fg: any) => fg?.groupNumber === g.groupNumber).length === 1
        ? hydratedGroups.find((fg: any) => fg?.groupNumber === g.groupNumber)
        : undefined;
    const match = byId || byUniqueNum;
    if (!match) return g;
    const nextImageUrl = g.imageUrl || match.imageUrl;
    const hydratedUrls: string[] = Array.isArray(match.imageUrls)
      ? match.imageUrls.filter(Boolean)
      : match.imageUrl
      ? [match.imageUrl]
      : [];
    const currentUrls: string[] = Array.isArray(g.imageUrls)
      ? g.imageUrls.filter(Boolean)
      : g.imageUrl
      ? [g.imageUrl]
      : [];
    const nextImageUrls =
      currentUrls.length >= hydratedUrls.length && currentUrls.length > 0
        ? g.imageUrls
        : hydratedUrls.length > 0
        ? hydratedUrls
        : g.imageUrls;
    if (!nextImageUrl || (nextImageUrl === g.imageUrl && nextImageUrls === g.imageUrls)) {
      return g;
    }
    changed = true;
    return {
      ...g,
      imageUrl: nextImageUrl,
      imageUrls: nextImageUrls,
    };
  });
  return changed ? next : currentGroups;
}

function getPlayerCalcTotal(p: QuickScorePlayer, courses: string[]): number {
  const numCourses = Math.max(1, courses.length);
  const maxHole = numCourses * 9;
  if (p.useDirectTotal) {
    if (p.courseTotals && Object.keys(p.courseTotals).length > 0) {
      const sum = courses.reduce((acc, c) => acc + (Number(p.courseTotals?.[c]) || 0), 0);
      if (sum > 0) return sum;
    }
    return Number(p.reportedTotal) || 0;
  }
  // 선택된 코스 범위(1 ~ maxHole) 내의 유효 홀 타수만 정확히 합산 (코스 축소 시 잔여 홀 오염 방지)
  let sum = 0;
  let count = 0;
  for (let h = 1; h <= maxHole; h++) {
    const v = Number(p.scores?.[h]) || 0;
    if (v > 0) {
      sum += v;
      count++;
    }
  }
  if (count > 0) return sum;
  return Number(p.reportedTotal) || 0;
}

// 대한파크골프협회 공식 백카운트: 역순 코스 합계(D->C->B->A) 비교 후 마지막 홀부터 1번 홀까지 역순 비교
// 홀별 점수 미입력자(0)는 999/99로 처리하여 실제 홀별 기입자를 부당하게 이기지 못하도록 방어
function getBackNineScore(
  p: QuickScorePlayer,
  courses: string[]
): { backSum: number; reverseCourseSums: number[]; reverseHoles: number[] } {
  const numCourses = Math.max(1, courses.length);
  const lastCourseLetter = courses[numCourses - 1] || 'B';
  if (p.useDirectTotal) {
    const revCourses = [...courses].reverse().map((c) => {
      const v = Number(p.courseTotals?.[c]) || 0;
      return v > 0 ? v : 999;
    });
    const lastVal = Number(p.courseTotals?.[lastCourseLetter]) || 0;
    return {
      backSum: lastVal > 0 ? lastVal : 999,
      reverseCourseSums: revCourses,
      reverseHoles: [],
    };
  }

  const reverseCourseSums: number[] = [];
  for (let ci = numCourses - 1; ci >= 0; ci--) {
    const cStart = ci * 9 + 1;
    const cEnd = (ci + 1) * 9;
    let cSum = 0;
    let cCnt = 0;
    for (let h = cStart; h <= cEnd; h++) {
      const v = Number(p.scores?.[h]) || 0;
      if (v > 0) {
        cSum += v;
        cCnt++;
      }
    }
    reverseCourseSums.push(cCnt === 9 ? cSum : 999);
  }

  const totalHoles = numCourses * 9;
  const revHoles: number[] = [];
  for (let h = totalHoles; h >= 1; h--) {
    const v = Number(p.scores?.[h]) || 0;
    revHoles.push(v > 0 ? v : 99);
  }

  return {
    backSum: reverseCourseSums[0] ?? 999,
    reverseCourseSums,
    reverseHoles: revHoles,
  };
}

function findSimilarClubMember(name: string, memberNames: string[]): string | null {
  const clean = cleanKoreanPersonName(name);
  if (!clean || clean.length < 2) return null;
  if (memberNames.includes(clean)) return null;
  let best: string | null = null;
  let bestDist = 1.6;
  for (const m of memberNames) {
    const cleanM = cleanKoreanPersonName(m);
    const dist = computeKoreanNameJamoDistance(clean, cleanM);
    if (dist > 0 && dist <= bestDist) {
      bestDist = dist;
      best = cleanM;
    }
  }
  return best;
}

function applyClubRosterPriorityToGroups(
  incomingGroups: QuickScoreGroup[],
  existingGroups: QuickScoreGroup[],
  rosterClub: ParkGolfClub | null | undefined
): { groups: QuickScoreGroup[]; correctedPairs: string[] } {
  const members = rosterClub?.members || [];
  if (!rosterClub || members.length === 0) {
    return { groups: incomingGroups, correctedPairs: [] };
  }

  // 1) 이미 정확히 일치하는 회원 이름을 먼저 선점하여, 다른 흘림체 선수가 중복 덮어쓰지 않도록 보호
  const usedMemberNames = new Set<string>();
  const rosterNameSet = new Set(members.map((m) => cleanKoreanPersonName(m.name)).filter(Boolean));
  [...existingGroups, ...incomingGroups].forEach((g) => {
    g.players.forEach((p) => {
      const cn = cleanKoreanPersonName(p.name);
      if (cn && rosterNameSet.has(cn)) {
        usedMemberNames.add(cn);
      }
    });
  });

  const correctedPairs: string[] = [];
  const nextGroups = incomingGroups.map((g) => ({
    ...g,
    players: g.players.map((p) => {
      if (p.isGuest) return p;
      const res = matchOcrNameToClubRoster(p.name, members, usedMemberNames);
      if (!res.matchedMember) return p;

      const targetCleanName = cleanKoreanPersonName(res.matchedMember.name);
      usedMemberNames.add(targetCleanName);
      if (res.isAutoCorrected && cleanKoreanPersonName(p.name) !== targetCleanName) {
        correctedPairs.push(`${p.name.trim()}➔${targetCleanName}`);
      }
      return {
        ...p,
        name: targetCleanName,
        gender: res.matchedMember.gender || p.gender,
        birthDate: p.birthDate || res.matchedMember.birthDate,
        isSeniorOverride:
          p.isSeniorOverride !== undefined ? p.isSeniorOverride : res.matchedMember.isSeniorOverride,
      };
    }),
  }));

  return { groups: nextGroups, correctedPairs };
}

function getPhotoOcrKey(dataUrl: string): string {
  if (!dataUrl) return '';
  const len = dataUrl.length;
  let h1 = 0x811c9dc5;
  const step = Math.max(1, Math.floor(len / 512));
  for (let i = 0; i < len; i += step) {
    h1 ^= dataUrl.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193);
  }
  return `${len}_${(h1 >>> 0).toString(36)}_${dataUrl.slice(-24)}`;
}

function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const renderToJpeg = (img: HTMLImageElement, cleanup?: () => void) => {
      try {
        // 1600px @ JPEG 0.82: 여백이 포함된 촬영본에서도 13열 스코어카드 칸별 고선명도 확보
        const maxDim = 1600;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w >= h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          cleanup?.();
          const fallbackReader = new FileReader();
          fallbackReader.onload = () => resolve(fallbackReader.result as string);
          fallbackReader.onerror = reject;
          fallbackReader.readAsDataURL(file);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        enhanceDarkScorecardCanvas(ctx, w, h);
        const out = canvas.toDataURL('image/jpeg', 0.82);
        cleanup?.();
        resolve(out);
      } catch (e) {
        cleanup?.();
        reject(e);
      }
    };

    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      const blobUrl = URL.createObjectURL(file);
      const cleanup = () => {
        try {
          URL.revokeObjectURL(blobUrl);
        } catch {}
      };
      const img = new Image();
      img.onload = () => renderToJpeg(img, cleanup);
      img.onerror = () => {
        cleanup();
        const reader = new FileReader();
        reader.onload = () => {
          const img2 = new Image();
          img2.onload = () => renderToJpeg(img2);
          img2.onerror = reject;
          img2.src = reader.result as string;
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
      };
      img.src = blobUrl;
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => renderToJpeg(img);
      img.onerror = reject;
      img.src = reader.result as string;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// 15~50개 조 대용량 보관 시 localStorage 5MB 한도 초과 방지용 경량 썸네일 생성 (장당 ~40KB)
function compressDataUrlForArchive(dataUrl: string): Promise<string> {
  return new Promise((resolve) => {
    if (!dataUrl || !dataUrl.startsWith('data:image/')) {
      resolve(dataUrl);
      return;
    }
    const img = new Image();
    img.onload = () => {
      const maxDim = 640;
      let w = img.width;
      let h = img.height;
      if (w > maxDim || h > maxDim) {
        if (w >= h) {
          h = Math.round((h * maxDim) / w);
          w = maxDim;
        } else {
          w = Math.round((w * maxDim) / h);
          h = maxDim;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/jpeg', 0.55));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function createSampleSvgPhoto(groupLabel: string, courseName: string, names: string[]): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="440" viewBox="0 0 800 440">
    <rect width="800" height="440" fill="#fefdf8"/>
    <rect x="20" y="20" width="760" height="400" rx="16" fill="#ffffff" stroke="#065f46" stroke-width="4"/>
    <rect x="20" y="20" width="760" height="64" rx="14" fill="#065f46"/>
    <text x="48" y="61" fill="#ffffff" font-family="sans-serif" font-size="24" font-weight="bold">⛳ ${courseName} · ${groupLabel} 종이 스코어카드 (샘플)</text>
    <text x="48" y="130" fill="#1c1917" font-family="sans-serif" font-size="20" font-weight="bold">참가 선수: ${names.join(' / ')}</text>
    <line x1="48" y1="155" x2="752" y2="155" stroke="#d6d3d1" stroke-width="2"/>
    <text x="48" y="205" fill="#047857" font-family="sans-serif" font-size="18" font-weight="bold">A코스 (1~9홀) · B코스 (10~18홀) 전통 스트로크 기록지</text>
    <text x="48" y="260" fill="#57534e" font-family="sans-serif" font-size="16">실제 현장에서는 종이 스코어카드를 카메라로 촬영하면</text>
    <text x="48" y="290" fill="#57534e" font-family="sans-serif" font-size="16">AI가 조별 이름 · 홀별 타수 · 총합계를 자동 판독하고 검산합니다.</text>
    <text x="48" y="365" fill="#b45309" font-family="sans-serif" font-size="16" font-weight="bold">PARKY APP · 공식 스코어보드 원본 아카이빙</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function ClubQuickScoringModal({
  isOpen,
  mode = 'CLUB',
  club = null,
  defaultCourseName,
  initialChronicle,
  onClose,
  onClubUpdated,
  onPersonalRoundSaved,
  onShowToast,
}: ClubQuickScoringModalProps) {
  const isOpenTournament = mode === 'OPEN_TOURNAMENT';
  const isIndividual = mode === 'INDIVIDUAL' || (!club && !isOpenTournament);
  const [rankingSubView, setRankingSubView] = useState<'GROUPS' | 'OVERALL'>(
    mode === 'OPEN_TOURNAMENT' ? 'OVERALL' : 'GROUPS'
  );
  const [openTournamentHistory, setOpenTournamentHistory] = useState<ClubChronicleTournament[]>([]);
  const [showPastHistoryPopup, setShowPastHistoryPopup] = useState<boolean>(false);
  const [showOverflowChoicePopup, setShowOverflowChoicePopup] = useState<boolean>(false);
  const [overflowPolicy, setOverflowPolicyState] = useState<OpenTournamentOverflowPolicy>('ASK');
  const [rememberOverflowChoice, setRememberOverflowChoice] = useState<boolean>(false);
  const [myJoinedClubs, setMyJoinedClubs] = useState<ParkGolfClub[]>([]);
  const [targetSyncClubId, setTargetSyncClubId] = useState<string>('');
  const [cardPreviewTitle, setCardPreviewTitle] = useState<string>('🏆 공식 스코어보드 (1080×1440)');
  const [step, setStep] = useState<'INPUT' | 'REVIEW' | 'RANKING'>('INPUT');
  const [inputPopupMode, setInputPopupMode] = useState<'PHOTO_SCOPE' | 'PHOTO' | 'MANUAL' | null>(null);
  const [eventTitle, setEventTitle] = useState<string>('');
  const [courseName, setCourseName] = useState<string>('');
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [showCourseSearchPopup, setShowCourseSearchPopup] = useState<boolean>(false);
  const [allCoursesList, setAllCoursesList] = useState<Course[]>([]);
  const [heldDate, setHeldDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [selectedCourses, setSelectedCourses] = useState<string[]>(['A', 'B']);
  const [activeChronicleId, setActiveChronicleId] = useState<string>('');
  const [autoSavedAt, setAutoSavedAt] = useState<string>('');
  const [confirmDeleteChronicle, setConfirmDeleteChronicle] = useState<boolean>(false);
  const lastAutoSavedHashRef = useRef<string>('');
  const isDeletedRef = useRef<boolean>(false);
  const activeChronicleIdRef = useRef<string>('');

  useEffect(() => {
    activeChronicleIdRef.current = activeChronicleId;
  }, [activeChronicleId]);

  // Photo staging before OCR
  const [stagedPhotos, setStagedPhotos] = useState<StagedPhotoEntry[]>([]);
  const [lastPhotoSource, setLastPhotoSource] = useState<'SCAN' | 'GALLERY'>('SCAN');
  const [isParsingOcr, setIsParsingOcr] = useState<boolean>(false);
  const [ocrProgress, setOcrProgress] = useState<{ done: number; total: number } | null>(null);
  const [ocrNotice, setOcrNotice] = useState<string>('');
  const [dupOverrideById, setDupOverrideById] = useState<Record<string, 'INCLUDE' | 'EXCLUDE'>>({});
  const [showBatchCheckpointPopup, setShowBatchCheckpointPopup] = useState<boolean>(false);
  const [checkpointDismissedAtCount, setCheckpointDismissedAtCount] = useState<number>(0);
  const [compressProgress, setCompressProgress] = useState<{ done: number; total: number } | null>(null);
  const [restoredDraftCount, setRestoredDraftCount] = useState<number>(0);
  const savedGroupPhotoKeysRef = useRef<Map<string, string[]>>(new Map());
  const draftHydratedScopeRef = useRef<string | null>(null);
  const stagedDraftScopeKey = isIndividual
    ? 'individual'
    : club
    ? `club:${club.id}`
    : 'open_tournament';

  // Parsed or manually entered groups
  const [groups, setGroups] = useState<QuickScoreGroup[]>([]);
  const [activeGroupIdx, setActiveGroupIdx] = useState<number>(0);
  const [activePhotoIndex, setActivePhotoIndex] = useState<number>(0);
  const [showOriginalPhotoPanel, setShowOriginalPhotoPanel] = useState<boolean>(true);

  // Manual quick entry draft
  const [manualName, setManualName] = useState<string>('');
  const [manualGender, setManualGender] = useState<'M' | 'F'>('M');
  const [manualIsGuest, setManualIsGuest] = useState<boolean>(false);
  const [manualTotal, setManualTotal] = useState<string>('60');

  // Ranking rules (100% Traditional Stroke Standard + New Perio + Foursome + Ranking Options Popup)
  const [sportMode] = useSportMode();
  const [scoringMethod, setScoringMethod] = useState<'STROKE' | 'NEW_PERIO' | 'FOURSOME'>('STROKE');
  const [foursomeSubMode, setFoursomeSubMode] = useState<'STROKE' | 'MATCH'>('STROKE');
  const [foursomeSeniorTieBreak, setFoursomeSeniorTieBreak] = useState<boolean>(true);
  const [newPerioMode, setNewPerioMode] = useState<'AUTO' | 'MANUAL'>('AUTO');
  const [newPerioHiddenHoles, setNewPerioHiddenHoles] = useState<Record<string, number[]>>({});
  const [divisionMode, setDivisionMode] = useState<'ALL' | 'GENDER' | 'SENIOR' | 'GENDER_SENIOR'>('ALL');
  const [seniorAgeThreshold, setSeniorAgeThreshold] = useState<number>(65);
  const [showRankingOptionsPopup, setShowRankingOptionsPopup] = useState<boolean>(false);
  const [tieRule, setTieRule] = useState<TournamentTieRule>({ ...DEFAULT_TIE_RULE });
  const [playoffResolution, setPlayoffResolution] = useState<PlayoffResolution | null>(null);
  const [tieDetailTargetScore, setTieDetailTargetScore] = useState<number | null>(null);
  const [showFirstPlacePlayoffModal, setShowFirstPlacePlayoffModal] = useState<boolean>(false);
  const useBackcount = !tieRule.disableBackCount;
  const setUseBackcount = (valOrFn: boolean | ((prev: boolean) => boolean)) => {
    setTieRule((prev) => {
      const curUse = !prev.disableBackCount;
      const nextUse = typeof valOrFn === 'function' ? valOrFn(curUse) : valOrFn;
      return { ...prev, disableBackCount: !nextUse };
    });
  };
  const [excludeGuestsFromAwards, setExcludeGuestsFromAwards] = useState<boolean>(true);
  const [graceWinnerName, setGraceWinnerName] = useState<string>('');
  const [autoRegisterProvisional, setAutoRegisterProvisional] = useState<boolean>(true);

  // 대규모(100~1,000명) 검수·탐색 필터 및 DOM 렌더링 경량화 상태
  const [reviewSearchQuery, setReviewSearchQuery] = useState<string>('');
  const [onlyMismatchGroups, setOnlyMismatchGroups] = useState<boolean>(false);
  const [rankingSearchQuery, setRankingSearchQuery] = useState<string>('');
  const [rankingRenderLimit, setRankingRenderLimit] = useState<number>(100);
  const [groupsRenderLimit, setGroupsRenderLimit] = useState<number>(30);
  const [isResultConfirmed, setIsResultConfirmed] = useState<boolean>(false);
  const [enteredFromHistory, setEnteredFromHistory] = useState<boolean>(false);
  const [visitedReviewStep, setVisitedReviewStep] = useState<boolean>(false);
  const [baseRankingSubView, setBaseRankingSubView] = useState<'GROUPS' | 'OVERALL'>('OVERALL');
  const [retryingGroupId, setRetryingGroupId] = useState<string | null>(null);

  useEffect(() => {
    if (step === 'REVIEW') {
      setVisitedReviewStep(true);
    } else if (step === 'INPUT') {
      setVisitedReviewStep(false);
    }
  }, [step]);
  const [showScanCamera, setShowScanCamera] = useState<boolean>(false);
  // 🏛️ 바탕화면 사진 분석 시 [그냥 일반 분석] vs [내 클럽 모임 분석 (회원명단 우선 자동교정)] 심플 모드
  const [ocrRosterMode, setOcrRosterMode] = useState<'GENERAL' | 'CLUB'>(club ? 'CLUB' : 'GENERAL');
  // ⚡ 촬영·선택 즉시 백그라운드 선발 판독(Pre-OCR) 캐시 & 4병렬 워커 풀 상태
  const [preOcrStatusMap, setPreOcrStatusMap] = useState<Record<string, 'LOADING' | 'DONE' | 'FAILED'>>({});
  const preOcrTaskMapRef = useRef<
    Map<
      string,
      {
        status: 'LOADING' | 'DONE' | 'FAILED';
        promise: Promise<{ ok: boolean; groups: any[] }>;
        groups?: any[];
      }
    >
  >(new Map());
  const preOcrActiveWorkersRef = useRef<number>(0);
  const preOcrWaitQueueRef = useRef<Array<() => void>>([]);
  const clearPreOcrCache = useCallback(() => {
    preOcrTaskMapRef.current.clear();
    preOcrWaitQueueRef.current = [];
    setPreOcrStatusMap({});
  }, []);

  // Popups (all wired with useBackHandler)
  const [editingPlayerCtx, setEditingPlayerCtx] = useState<{
    groupId: string;
    playerId: string;
    activeHole?: number;
  } | null>(null);
  const [editingPaperSubCtx, setEditingPaperSubCtx] = useState<{
    groupId: string;
    playerId: string;
    courseCode: string;
    courseIdx: number;
    draftValue: string;
  } | null>(null);
  useEffect(() => {
    if (!editingPlayerCtx) {
      setEditingPaperSubCtx(null);
    }
  }, [editingPlayerCtx]);
  const [zoomedPhotoUrl, setZoomedPhotoUrl] = useState<string | null>(null);
  const [zoomedPhotoGroupMeta, setZoomedPhotoGroupMeta] = useState<{
    groupNumber: string;
    playerNames: string[];
    urls: string[];
  } | null>(null);
  const [generatedCardUrl, setGeneratedCardUrl] = useState<string | null>(null);
  const [specVerifyCtx, setSpecVerifyCtx] = useState<{
    course: Course;
    initialHoles?: HoleMetadata[];
    initialCourses?: number;
    evidencePhotoUrl?: string;
  } | null>(null);
  const [isGeneratingCard, setIsGeneratingCard] = useState<boolean>(false);
  const [copiedSummary, setCopiedSummary] = useState<boolean>(false);
  const [savedArchiveMsg, setSavedArchiveMsg] = useState<string>('');
  const [showGameFeeModal, setShowGameFeeModal] = useState<boolean>(false);
  const [showHostPublishPopup, setShowHostPublishPopup] = useState<boolean>(false);
  const [hostBrandOptions, setHostBrandOptions] = useState<TournamentHostBrand[]>([]);
  const [targetHostSlug, setTargetHostSlug] = useState<string>('');
  const [hostPublishEdition, setHostPublishEdition] = useState<string>('제1회');
  const [hostPublishPin, setHostPublishPin] = useState<string>('');
  const [hostPublishMsg, setHostPublishMsg] = useState<string>('');
  const [hostPublishBusy, setHostPublishBusy] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bodyScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (bodyScrollRef.current) {
      bodyScrollRef.current.scrollTop = 0;
    }
  }, [step]);

  // 📱↔💻 클라우드 동기화 완료 시 오픈 시합 보관함 즉시 갱신
  useEffect(() => {
    if (!isOpen || !isOpenTournament || typeof window === 'undefined') return;
    const handleSyncRefresh = () => {
      loadOpenTournamentRecordsAsync()
        .then((fullRecords) => setOpenTournamentHistory(fullRecords))
        .catch(() => {});
    };
    window.addEventListener('parkon_open_tournaments_updated', handleSyncRefresh);
    window.addEventListener('parkon_member_synced', handleSyncRefresh);
    return () => {
      window.removeEventListener('parkon_open_tournaments_updated', handleSyncRefresh);
      window.removeEventListener('parkon_member_synced', handleSyncRefresh);
    };
  }, [isOpen, isOpenTournament]);

  // Reset cleanly when opened for a club, open tournament, or individual game (or hydrate from existing chronicle for edit/update!)
  useEffect(() => {
    if (isOpen && (isIndividual || isOpenTournament || club)) {
      const loadedCourses = ParkOnStorage.getAllCourses();
      setAllCoursesList(loadedCourses);
      if (isOpenTournament) {
        setOpenTournamentHistory(loadOpenTournamentRecordsSync());
        setOverflowPolicyState(getOpenTournamentOverflowPolicy());
        loadOpenTournamentRecordsAsync()
          .then((fullRecords) => setOpenTournamentHistory(fullRecords))
          .catch(() => {});
        try {
          const myIds = new Set(ClubStorage.getMyClubIds());
          const joined = ClubStorage.getAllClubs().filter((c) => myIds.has(c.id));
          setMyJoinedClubs(joined);
          setTargetSyncClubId((prev) => (prev && joined.some((c) => c.id === prev) ? prev : joined[0]?.id || ''));
        } catch {
          setMyJoinedClubs([]);
        }
      }
      isDeletedRef.current = false;
      setConfirmDeleteChronicle(false);
      setShowCourseSearchPopup(false);
      setShowPastHistoryPopup(false);
      setShowOverflowChoicePopup(false);
      setInputPopupMode(null);
      setStagedPhotos([]);
      clearPreOcrCache();
      setDupOverrideById({});
      setShowBatchCheckpointPopup(false);
      setCheckpointDismissedAtCount(0);
      setCompressProgress(null);
      setRestoredDraftCount(0);
      savedGroupPhotoKeysRef.current.clear();
      draftHydratedScopeRef.current = null;
      setOcrNotice('');
      setSavedArchiveMsg('');
      setEditingPlayerCtx(null);
      setEditingPaperSubCtx(null);
      setZoomedPhotoUrl(null);
      setZoomedPhotoGroupMeta(null);
      setGeneratedCardUrl(null);
      setReviewSearchQuery('');
      setOnlyMismatchGroups(false);
      setRankingSearchQuery('');
      setRankingRenderLimit(100);
      setGroupsRenderLimit(30);
      setEnteredFromHistory(false);
      setRetryingGroupId(null);
      setOcrRosterMode(club ? 'CLUB' : 'GENERAL');
      lastAutoSavedHashRef.current = '';

      if (initialChronicle) {
        activeChronicleIdRef.current = initialChronicle.id;
        setActiveChronicleId(initialChronicle.id);
        setEventTitle(initialChronicle.title || `${(club?.name || '나의 라운드')} 스트로크 채점`);
        const initCName = initialChronicle.courseName || club?.homeCourseName || '파크골프장';
        setCourseName(initCName);
        const matchedInit = findBestMatchedCourse(initCName, loadedCourses, initialChronicle.courseId);
        setSelectedCourseId(matchedInit?.id || '');
        setHeldDate(initialChronicle.heldAt || new Date().toISOString().split('T')[0]);
        const initFacilityLetters = getFacilityCourseLetters(matchedInit);
        const restoredCourses =
          initialChronicle.quickScoreSettings?.selectedCourses &&
          initialChronicle.quickScoreSettings.selectedCourses.length > 0
            ? initialChronicle.quickScoreSettings.selectedCourses
            : initFacilityLetters.slice(
                0,
                Math.max(1, Math.min(initFacilityLetters.length, Math.round((initialChronicle.totalHoles || 18) / 9)))
              );
        setSelectedCourses(restoredCourses);
        setScoringMethod(
          initialChronicle.quickScoreSettings?.scoringMethod ||
            (initialChronicle.gameMode === 'FOURSOME' || initialChronicle.gameMode?.includes('포섬')
              ? 'FOURSOME'
              : initialChronicle.gameMode === '신페리오'
              ? 'NEW_PERIO'
              : 'STROKE')
        );
        setFoursomeSubMode(initialChronicle.quickScoreSettings?.foursomeSubMode || 'STROKE');
        setFoursomeSeniorTieBreak(initialChronicle.quickScoreSettings?.foursomeSeniorTieBreak ?? true);
        setNewPerioMode(initialChronicle.quickScoreSettings?.newPerioMode || 'AUTO');
        setNewPerioHiddenHoles(initialChronicle.quickScoreSettings?.newPerioHiddenHoles || {});
        setDivisionMode(initialChronicle.quickScoreSettings?.divisionMode || 'ALL');
        if (typeof initialChronicle.quickScoreSettings?.seniorAgeThreshold === 'number') {
          setSeniorAgeThreshold(initialChronicle.quickScoreSettings.seniorAgeThreshold);
        } else {
          setSeniorAgeThreshold(65);
        }
        if (initialChronicle.quickScoreSettings?.tieRule) {
          setTieRule({ ...DEFAULT_TIE_RULE, ...initialChronicle.quickScoreSettings.tieRule });
        } else {
          setTieRule({
            ...DEFAULT_TIE_RULE,
            disableBackCount: !(initialChronicle.quickScoreSettings?.useBackcount ?? true),
          });
        }
        setPlayoffResolution(initialChronicle.quickScoreSettings?.playoffResolution || null);
        setExcludeGuestsFromAwards(initialChronicle.quickScoreSettings?.excludeGuestsFromAwards ?? true);
        setGraceWinnerName(initialChronicle.quickScoreSettings?.graceWinnerName || '');

        if (Array.isArray(initialChronicle.quickScoreGroups) && initialChronicle.quickScoreGroups.length > 0) {
          setGroups(initialChronicle.quickScoreGroups as QuickScoreGroup[]);
          // localStorage 용량 보호로 사진이 분리 보관된 경우 클럽 IDB 및 대문 시합보관함 IDB 양쪽에서 동일 ID 원본 사진 자동 링크 복원!
          const missingAnyPhoto = initialChronicle.quickScoreGroups.some((g: any) => !g?.imageUrl);
          if (missingAnyPhoto) {
            const targetId = initialChronicle.id;
            ClubStorage.hydrateChronicleFromIDB(targetId)
              .then(async (fullRec) => {
                if (isDeletedRef.current || activeChronicleIdRef.current !== targetId) return;
                if (fullRec?.quickScoreGroups && fullRec.quickScoreGroups.some((g: any) => Boolean(g?.imageUrl))) {
                  setGroups((prev) => mergeHydratedGroupPhotos(prev, fullRec.quickScoreGroups as any[]));
                }
                const stillMissing =
                  !fullRec?.quickScoreGroups ||
                  fullRec.quickScoreGroups.some((g: any) => !g?.imageUrl);
                if (!stillMissing) return;
                const openRecs = await loadOpenTournamentRecordsAsync();
                if (isDeletedRef.current || activeChronicleIdRef.current !== targetId) return;
                const linkedOpen = openRecs.find((r) => r.id === targetId);
                if (
                  linkedOpen?.quickScoreGroups &&
                  linkedOpen.quickScoreGroups.some((g: any) => Boolean(g?.imageUrl))
                ) {
                  setGroups((prev) => mergeHydratedGroupPhotos(prev, linkedOpen.quickScoreGroups as any[]));
                }
              })
              .catch(() => {});
          }
        } else {
          // 실시간 대회 룸(roomId) 출신 연대기라면 방에 저장된 실제 18홀 조별 타수를 우선 복원
          const linkedRoomId =
            initialChronicle.roomId ||
            (initialChronicle.id.startsWith('chronicle_')
              ? initialChronicle.id.replace(/^chronicle_/, '')
              : '');
          const matchedRoom = linkedRoomId
            ? ClubStorage.getAllRooms().find((rm) => rm.id === linkedRoomId)
            : undefined;

          if (matchedRoom && Array.isArray(matchedRoom.groups) && matchedRoom.groups.length > 0) {
            const roomCourses =
              Array.isArray(matchedRoom.selectedCourseLetters) && matchedRoom.selectedCourseLetters.length > 0
                ? matchedRoom.selectedCourseLetters
                : restoredCourses;
            const roomGroups: QuickScoreGroup[] = matchedRoom.groups
              .map((rg, gi) => ({
                groupId: `grp_room_${rg.groupNumber || gi + 1}`,
                groupNumber: `${rg.groupNumber || gi + 1}조`,
                courseName: initCName,
                date: initialChronicle.heldAt || new Date().toISOString().split('T')[0],
                courses: roomCourses,
                players: (rg.players || []).map((rp, pi) => {
                  const cleanScores: Record<number, number> = {};
                  let hSum = 0;
                  Object.entries(rp.scores || {}).forEach(([hk, hv]) => {
                    const hn = Number(hk);
                    const sv = Number(hv);
                    if (hn > 0 && sv > 0) {
                      cleanScores[hn] = sv;
                      hSum += sv;
                    }
                  });
                  return {
                    id: rp.id || `rp_${gi}_${pi}`,
                    name: rp.name,
                    gender: (rp as any).gender === 'F' ? ('F' as const) : ('M' as const),
                    isGuest: Boolean((rp as any).isGuest),
                    scores: cleanScores,
                    reportedTotal: hSum,
                    useDirectTotal: Object.keys(cleanScores).length === 0,
                  };
                }),
              }))
              .filter((g) => g.players.length > 0);
            setGroups(roomGroups);
          } else if (Array.isArray(initialChronicle.rankings) && initialChronicle.rankings.length > 0) {
            // Reconstruct editable groups from legacy chronicle rankings
            const byGroup = new Map<number, QuickScorePlayer[]>();
            initialChronicle.rankings.forEach((r, idx) => {
              const gNum = r.groupNumber || 1;
              const list = byGroup.get(gNum) || [];
              list.push({
                id: r.playerId || `rec_${idx}_${Date.now()}`,
                name: r.playerName,
                gender: r.gender || 'M',
                isGuest: Boolean(r.isGuest),
                scores: {},
                reportedTotal: r.totalStrokes || 60,
                useDirectTotal: true,
              });
              byGroup.set(gNum, list);
            });
            const rebuiltGroups: QuickScoreGroup[] = Array.from(byGroup.entries())
              .sort((a, b) => a[0] - b[0])
              .map(([gNum, players]) => {
                const photoMatch = initialChronicle.scorecardPhotos?.find((sp) => {
                  const cleanSp = String(sp.groupNumber || '').trim();
                  const spNum = parseInt(cleanSp.replace(/\D/g, ''), 10);
                  return cleanSp === `${gNum}조` || (!Number.isNaN(spNum) && spNum === gNum);
                });
                return {
                  groupId: `grp_rebuilt_${gNum}_${Date.now()}`,
                  groupNumber: `${gNum}조`,
                  courseName: initCName,
                  date: initialChronicle.heldAt || new Date().toISOString().split('T')[0],
                  courses: restoredCourses,
                  imageUrl: photoMatch?.imageUrl,
                  players,
                };
              });
            setGroups(rebuiltGroups);
          } else {
            setGroups([]);
          }
        }
        const initIsDraft = initialChronicle.quickScoreSettings?.recordStatus === 'DRAFT';
        setIsResultConfirmed(!initIsDraft);
        setVisitedReviewStep(Boolean(initIsDraft));
        setBaseRankingSubView('OVERALL');
        setRankingSubView('OVERALL');
        setActiveGroupIdx(0);
        setAutoSavedAt('불러옴');
        setStep(initIsDraft ? 'REVIEW' : 'RANKING');
      } else {
        setIsResultConfirmed(false);
        const m = new Date().getMonth() + 1;
        setActiveChronicleId(
          isIndividual
            ? `photo_round_${Date.now()}`
            : isOpenTournament
            ? `open_tourney_${Date.now()}`
            : `quick_stroke_${Date.now()}`
        );
        const savedHomeId = ParkOnStorage.getHomeCourseId();
        const savedHomeCourse = savedHomeId ? loadedCourses.find((c) => c.id === savedHomeId) : null;
        const formatSavedHome = (c: Course | null | undefined) => {
          if (!c) return '';
          if (c.sportType === 'GOLF' || sportMode === 'GOLF') return c.name;
          return `${c.name.replace(/파크골프장$/, '')}파크골프장`;
        };
        const defaultCourse =
          defaultCourseName ||
          club?.homeCourseName ||
          formatSavedHome(savedHomeCourse) ||
          (sportMode === 'GOLF' ? '남서울CC' : '구미 동락파크골프장');
        setCourseName(defaultCourse);
        setEventTitle(
          isIndividual
            ? `${m}월 사후 사진 라운드 기록`
            : defaultCourse && defaultCourse !== '파크골프장'
            ? `${defaultCourse} 성적표`
            : isOpenTournament
            ? `${m}월 ${sportMode === 'GOLF' ? '골프' : '파크골프'} 시합 성적표`
            : `${club?.name || '클럽'} ${m}월 스트로크 채점`
        );
        const matchedInit = findBestMatchedCourse(
          defaultCourse,
          loadedCourses,
          club?.homeCourseId || savedHomeCourse?.id
        );
        setSelectedCourseId(matchedInit?.id || '');
        const initFacilityLetters = getFacilityCourseLetters(matchedInit);
        const initSubView = isIndividual ? 'GROUPS' : 'OVERALL';
        setVisitedReviewStep(false);
        setBaseRankingSubView(initSubView);
        setRankingSubView(initSubView);
        setHeldDate(new Date().toISOString().split('T')[0]);
        setSelectedCourses(initFacilityLetters.slice(0, Math.min(2, initFacilityLetters.length)));
        setStep('INPUT');
        setInputPopupMode(null);
        setGroups([]);
        setActiveGroupIdx(0);
        setAutoSavedAt('');
        setGraceWinnerName('');
        setExcludeGuestsFromAwards(true);
        setTieRule({ ...DEFAULT_TIE_RULE });
        setPlayoffResolution(null);
        setScoringMethod('STROKE');
        setFoursomeSubMode('STROKE');
        setFoursomeSeniorTieBreak(true);
        setNewPerioMode('AUTO');
        setNewPerioHiddenHoles({});
        setDivisionMode('ALL');
        setSeniorAgeThreshold(65);
        setShowRankingOptionsPopup(false);
      }
    }
  }, [isOpen, isIndividual, isOpenTournament, club?.id, defaultCourseName, initialChronicle?.id]);

  const returnToPastHistoryList = useCallback(() => {
    setEnteredFromHistory(false);
    setStep('INPUT');
    if (isOpenTournament) {
      loadOpenTournamentRecordsAsync()
        .then((recs) => setOpenTournamentHistory(recs))
        .catch(() => setOpenTournamentHistory(loadOpenTournamentRecordsSync()));
      setShowPastHistoryPopup(true);
    }
  }, [isOpenTournament]);

  const handleBackFromRankingStep = useCallback(() => {
    if (!initialChronicle && visitedReviewStep) {
      // 결과 화면에서 점수 검수·수정 화면(REVIEW)으로 되돌아가면 다시 '집계 중(DRAFT)' 상태로 전환하여 중간 이탈 시 이어서 집계 보장
      setIsResultConfirmed(false);
      setStep('REVIEW');
      return;
    }
    if (enteredFromHistory) {
      returnToPastHistoryList();
      return;
    }
    if (initialChronicle) {
      onClose();
      return;
    }
    setStep('INPUT');
  }, [enteredFromHistory, initialChronicle, visitedReviewStep, onClose, returnToPastHistoryList]);

  const handleBackFromReviewStep = useCallback(() => {
    if (enteredFromHistory) {
      returnToPastHistoryList();
      return;
    }
    if (initialChronicle) {
      setStep('RANKING');
      return;
    }
    if (isOpenTournament) {
      loadOpenTournamentRecordsAsync()
        .then((recs) => setOpenTournamentHistory(recs))
        .catch(() => setOpenTournamentHistory(loadOpenTournamentRecordsSync()));
    }
    setStep('INPUT');
  }, [enteredFromHistory, initialChronicle, isOpenTournament, returnToPastHistoryList]);

  const handleHeaderBackOrClose = useCallback(() => {
    if (step === 'RANKING') {
      if (!isIndividual && rankingSubView !== baseRankingSubView) {
        setRankingSubView(baseRankingSubView);
        return;
      }
      handleBackFromRankingStep();
      return;
    }
    if (step === 'REVIEW') {
      handleBackFromReviewStep();
      return;
    }
    onClose();
  }, [step, isIndividual, rankingSubView, baseRankingSubView, handleBackFromRankingStep, handleBackFromReviewStep, onClose]);

  // 3-Layer Mobile Back Navigation (LIFO: sub-popups close first -> ranking subview -> step back -> past history / club chronicle list -> main modal)
  useBackHandler(Boolean(isOpen && (isIndividual || isOpenTournament || club)), onClose);
  useBackHandler(
    Boolean(isOpen && !initialChronicle && (step === 'REVIEW' || (step === 'RANKING' && visitedReviewStep))),
    handleBackFromReviewStep
  );
  useBackHandler(
    Boolean(
      isOpen &&
        (initialChronicle
          ? step === 'REVIEW' && initialChronicle.quickScoreSettings?.recordStatus !== 'DRAFT'
          : step === 'RANKING')
    ),
    initialChronicle ? () => setStep('RANKING') : handleBackFromRankingStep
  );
  useBackHandler(
    Boolean(isOpen && !isIndividual && step === 'RANKING' && rankingSubView !== baseRankingSubView),
    () => setRankingSubView(baseRankingSubView)
  );
  useBackHandler(Boolean(isOpen && inputPopupMode !== null), () => setInputPopupMode(null));
  useBackHandler(Boolean(isOpen && showCourseSearchPopup), () => setShowCourseSearchPopup(false));
  useBackHandler(Boolean(isOpen && showPastHistoryPopup), () => setShowPastHistoryPopup(false));
  useBackHandler(Boolean(isOpen && showOverflowChoicePopup), () => setShowOverflowChoicePopup(false));
  useBackHandler(Boolean(isOpen && showRankingOptionsPopup), () => setShowRankingOptionsPopup(false));
  useBackHandler(Boolean(isOpen && confirmDeleteChronicle), () => setConfirmDeleteChronicle(false));
  useBackHandler(Boolean(isOpen && editingPlayerCtx), () => setEditingPlayerCtx(null));
  useBackHandler(Boolean(isOpen && editingPaperSubCtx), () => setEditingPaperSubCtx(null));
  useBackHandler(Boolean(isOpen && generatedCardUrl), () => setGeneratedCardUrl(null));
  useBackHandler(Boolean(isOpen && showBatchCheckpointPopup), () => setShowBatchCheckpointPopup(false));
  useBackHandler(Boolean(isOpen && zoomedPhotoUrl), () => {
    setZoomedPhotoUrl(null);
    setZoomedPhotoGroupMeta(null);
  });
  useBackHandler(Boolean(isOpen && showHostPublishPopup), () => setShowHostPublishPopup(false));

  const matchedCourseObj = useMemo(
    () => findBestMatchedCourse(courseName, allCoursesList, selectedCourseId),
    [courseName, allCoursesList, selectedCourseId]
  );

  const availableCourseLetters = useMemo(
    () => getFacilityCourseLetters(matchedCourseObj),
    [matchedCourseObj]
  );

  // 구장 변경 시 해당 구장이 실제로 보유한 코스 범위로 선택 코스를 자동 정합화
  useEffect(() => {
    setSelectedCourses((prev) => {
      const valid = prev.filter((c) => availableCourseLetters.includes(c));
      if (valid.length === 0) {
        return availableCourseLetters.slice(0, Math.min(2, availableCourseLetters.length));
      }
      if (valid.length === prev.length) return prev;
      return valid;
    });
  }, [availableCourseLetters]);

  const handleSelectFacilityCourse = (course: Course) => {
    const isGolfC = course.sportType === 'GOLF' || sportMode === 'GOLF';
    const formattedName = isGolfC
      ? course.name
      : course.name.includes('파크골프')
      ? course.name
      : `${course.name}파크골프장`;
    setSelectedCourseId(course.id);
    setCourseName(formattedName);
    setEventTitle((prevTitle) => {
      const trimmed = (prevTitle || '').trim();
      const isGenericOrCourse =
        !trimmed ||
        trimmed.endsWith('성적표') ||
        trimmed.endsWith('스트로크 채점');
      return isGenericOrCourse ? `${formattedName} 성적표` : prevTitle;
    });
    const nextFacilityLetters = getFacilityCourseLetters(course);
    const nextSelected = nextFacilityLetters.slice(0, Math.min(2, nextFacilityLetters.length));
    setSelectedCourses(nextSelected);
    setGroups((prev) =>
      prev.map((g) => ({
        ...g,
        courseName: formattedName,
        courses: g.courses.filter((c) => nextFacilityLetters.includes(c)).length > 0
          ? g.courses.filter((c) => nextFacilityLetters.includes(c))
          : nextSelected,
      }))
    );
    setShowCourseSearchPopup(false);
  };

  const activeRosterClub = useMemo(() => {
    if (club) return club;
    if (isOpenTournament && ocrRosterMode === 'CLUB' && myJoinedClubs.length > 0) {
      return myJoinedClubs.find((c) => c.id === targetSyncClubId) || myJoinedClubs[0] || null;
    }
    return null;
  }, [club, isOpenTournament, ocrRosterMode, myJoinedClubs, targetSyncClubId]);

  const clubMemberNames = useMemo(
    () =>
      Array.from(
        new Set(
          (activeRosterClub?.members || [])
            .map((m) => cleanKoreanPersonName(m.name))
            .filter(Boolean)
        )
      ),
    [activeRosterClub]
  );
  const clubMemberNameSet = useMemo(() => new Set(clubMemberNames), [clubMemberNames]);

  const totalHolesCount = selectedCourses.length * 9;
  const standardPar = useMemo(() => {
    const seq = Array.from({ length: totalHolesCount }, (_, i) => i + 1);
    return seq.reduce((sum, seqH) => sum + getStandardHolePar(seqH, matchedCourseObj, selectedCourses), 0);
  }, [totalHolesCount, matchedCourseObj, selectedCourses]);

  const getCourseNineHolePars = useCallback(
    (courseCode: string, courseIdx: number): Record<number, number> => {
      const pars: Record<number, number> = {};
      for (let h = 1; h <= 9; h++) {
        pars[h] = getStandardHolePar(courseIdx * 9 + h, matchedCourseObj, selectedCourses, groups[0]?.holePars);
      }
      void courseCode;
      return pars;
    },
    [matchedCourseObj, selectedCourses, groups]
  );

  // 신페리오 최초 진입 또는 코스 변경 시, 아직 히든홀이 없는 코스만 1회 자동 추첨 (기존 추첨값 고정)
  useEffect(() => {
    if (scoringMethod !== 'NEW_PERIO') return;
    setNewPerioHiddenHoles((prev) => {
      let changed = false;
      const next = { ...prev };
      selectedCourses.forEach((cCode, cIdx) => {
        const key = String(cCode || '').trim().toUpperCase();
        if (!Array.isArray(next[key]) || next[key].length === 0) {
          next[key] = drawStandardNewPerioHolesForCourse(getCourseNineHolePars(key, cIdx));
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [scoringMethod, selectedCourses, getCourseNineHolePars]);

  const handleRerollNewPerioHoles = () => {
    const next: Record<string, number[]> = {};
    selectedCourses.forEach((cCode, cIdx) => {
      const key = String(cCode || '').trim().toUpperCase();
      next[key] = drawStandardNewPerioHolesForCourse(getCourseNineHolePars(key, cIdx));
    });
    setNewPerioHiddenHoles(next);
  };

  const handleToggleManualNewPerioHole = (courseKey: string, holeNum: number) => {
    setNewPerioHiddenHoles((prev) => {
      const cur = Array.isArray(prev[courseKey]) ? prev[courseKey] : [];
      const exists = cur.includes(holeNum);
      const updated = exists
        ? cur.filter((h) => h !== holeNum)
        : [...cur, holeNum].sort((a, b) => a - b);
      return { ...prev, [courseKey]: updated };
    });
  };

  // Compute Traditional Stroke Rankings (or optional New Perio) via KPGA 4-Stage sortLeaderboardWithBackCount
  const computeRankings = (
    filterGender?: 'M' | 'F',
    filterSenior?: boolean
  ): RankedStrokeRow[] => {
    const memberBirthMap = new Map<string, string>();
    const memberSeniorOverrideMap = new Map<string, boolean>();
    const rosterSources = [
      ...(club?.members || []),
      ...myJoinedClubs.flatMap((c) => c.members || []),
    ];
    rosterSources.forEach((m) => {
      const cleanName = (m.name || '').replace(/\(본인\)/g, '').trim();
      if (!cleanName) return;
      if (m.birthDate && !memberBirthMap.has(cleanName)) {
        memberBirthMap.set(cleanName, m.birthDate);
      }
      if (m.isSeniorOverride !== undefined && !memberSeniorOverrideMap.has(cleanName)) {
        memberSeniorOverrideMap.set(cleanName, m.isSeniorOverride);
      }
    });

    interface ScoringEntry {
      id: string;
      name: string;
      totalScore: number;
      grossScore: number;
      handicapVal?: number;
      scores: Record<number, number>;
      courseScores?: Record<string, Record<number, number>>;
      courseTotals?: Record<string, number>;
      birthDate?: string;
      isGuest: boolean;
      groupId: string;
      groupNumber: string;
      groupPar: number;
      groupImageUrl?: string;
      rawPlayer: QuickScorePlayer;
    }

    const inputs: ScoringEntry[] = [];
    groups.forEach((g) => {
      const gCourses = g.courses && g.courses.length > 0 ? g.courses : selectedCourses;
      const gSeq = Array.from({ length: gCourses.length * 9 }, (_, i) => i + 1);
      const gPar = gSeq.reduce(
        (sum, seqH) => sum + getStandardHolePar(seqH, matchedCourseObj, gCourses, g.holePars),
        0
      );
      g.players.forEach((p) => {
        if (!p.name.trim()) return;
        if (filterGender && p.gender !== filterGender) return;

        const cleanPName = p.name.replace(/\(본인\)/g, '').trim();
        const resolvedBirth = p.birthDate || memberBirthMap.get(cleanPName);
        const resolvedSeniorOverride =
          p.isSeniorOverride !== undefined
            ? p.isSeniorOverride
            : memberSeniorOverrideMap.get(cleanPName);
        if (filterSenior !== undefined) {
          const isSen = isSeniorPlayer(
            { birthDate: resolvedBirth, isSeniorOverride: resolvedSeniorOverride },
            seniorAgeThreshold
          );
          if (isSen !== filterSenior) return;
        }

        const grossTot = getPlayerCalcTotal(p, gCourses);
        let effScore = grossTot;
        let computedHdcp: number | undefined;

        // 보조 옵션: 신페리오(New Perio) 선택 시 코스당 지정된 6개 히든홀 기준 핸디캡 네트스코어 산출
        if (scoringMethod === 'NEW_PERIO' && grossTot > 0) {
          let hiddenSum = 0;
          let hiddenCount = 0;
          gCourses.forEach((cCode, ci) => {
            const key = String(cCode || '').trim().toUpperCase();
            const cHidden =
              Array.isArray(newPerioHiddenHoles[key]) && newPerioHiddenHoles[key].length > 0
                ? newPerioHiddenHoles[key]
                : [2, 3, 4, 6, 7, 8];
            cHidden.forEach((hi) => {
              const sv = Number(p.scores?.[ci * 9 + hi]) || 0;
              if (sv > 0) {
                hiddenSum += sv;
                hiddenCount += 1;
              }
            });
          });
          if (hiddenCount >= 6) {
            const scale = (gCourses.length * 9) / hiddenCount;
            const hdcp = Math.max(0, Number(((hiddenSum * scale - gPar) * 0.8).toFixed(1)));
            computedHdcp = hdcp;
            effScore = Number((grossTot - hdcp).toFixed(1));
          }
        }

        const projectedCourseScores: Record<string, Record<number, number>> = {};
        gCourses.forEach((cCode, ci) => {
          const hmap: Record<number, number> = {};
          for (let h = 1; h <= 9; h++) {
            const sv = Number(p.scores?.[ci * 9 + h]) || 0;
            if (sv > 0) hmap[h] = sv;
          }
          if (Object.keys(hmap).length > 0) {
            projectedCourseScores[cCode] = hmap;
          } else {
            const fromAll = p.allCourseScores?.[cCode];
            if (fromAll && Object.keys(fromAll).length > 0) {
              projectedCourseScores[cCode] = fromAll;
            }
          }
        });

        inputs.push({
          id: p.id,
          name: p.name,
          totalScore: effScore,
          grossScore: grossTot,
          handicapVal: computedHdcp,
          scores: p.scores || {},
          courseScores: Object.keys(projectedCourseScores).length > 0 ? projectedCourseScores : undefined,
          courseTotals: p.courseTotals,
          birthDate: resolvedBirth,
          isGuest: p.isGuest,
          groupId: g.groupId,
          groupNumber: g.groupNumber,
          groupPar: gPar,
          groupImageUrl: g.imageUrl,
          rawPlayer: {
            ...p,
            birthDate: resolvedBirth,
            isSeniorOverride: resolvedSeniorOverride,
          },
        });
      });
    });

    const sorted = sortLeaderboardWithBackCount(inputs, {
      ...tieRule,
      includeBack6Back3: tieRule.includeBack6Back3 || sportMode === 'GOLF' || matchedCourseObj?.sportType === 'GOLF',
      courseOrder: selectedCourses,
      preserveCourseOrder: true,
      excludeGuestsFromAwards,
      playoffResolution: !filterGender && filterSenior === undefined ? playoffResolution : null,
    });

    const graceNameTrim = graceWinnerName.trim();
    let awardSlot = 0;

    return sorted.map((r) => {
      let isGraceWinner = false;
      let prizeLabel: string | undefined;

      if (r.rank !== null) {
        if (graceNameTrim && r.player.name.trim() === graceNameTrim && r.rank === 1) {
          isGraceWinner = true;
          prizeLabel = '명예 메달리스트 (상품 승계)';
        } else if (r.isCoRanked) {
          const effRank = graceNameTrim ? r.rank - 1 : r.rank;
          if (effRank === 1 || (!graceNameTrim && r.rank === 1)) prizeLabel = '🏆 공동우승';
          else if (r.rank === 2) prizeLabel = '🥈 준우승';
          else if (r.rank === 3) prizeLabel = '🥉 3위';
        } else {
          awardSlot += 1;
          if (awardSlot === 1) prizeLabel = '🏆 우승';
          else if (awardSlot === 2) prizeLabel = '🥈 준우승';
          else if (awardSlot === 3) prizeLabel = '🥉 3위';
        }
      }

      return {
        groupId: r.player.groupId,
        groupNumber: r.player.groupNumber,
        player: r.player.rawPlayer,
        totalStrokes: r.totalScore,
        grossStrokes: r.player.grossScore ?? r.totalScore,
        newPerioNetScore: scoringMethod === 'NEW_PERIO' ? r.totalScore : undefined,
        newPerioHandicap: r.player.handicapVal,
        parDiff: Number((r.totalScore - r.player.groupPar).toFixed(1)),
        backCourseScore: r.lastCourseSum,
        lastHoleScores: [],
        officialRank: r.rank,
        displayRank: r.displayRank,
        displayRankLabel: r.displayRankLabel,
        hasScoreTie: r.hasScoreTie,
        isCoRanked: r.isCoRanked,
        isFirstPlaceTieGroup: r.isFirstPlaceTieGroup,
        isPlayoffWinner: r.isPlayoffWinner,
        tieBreakReason:
          scoringMethod === 'NEW_PERIO' && r.player.handicapVal !== undefined
            ? `네트 ${r.totalScore} (그로스 ${r.player.grossScore} - HD ${r.player.handicapVal})`
            : r.tieBreakReason,
        decidingCourse: r.decidingCourse,
        decidingHole: r.decidingHole,
        courses: r.courses,
        courseSums: r.courseSums,
        fixedCourseHoles: r.fixedCourseHoles,
        back6Sum: r.back6Sum,
        back3Sum: r.back3Sum,
        isGraceWinner,
        prizeLabel,
        groupImageUrl: r.player.groupImageUrl,
      };
    });
  };

  const rankingDeps = [
    groups,
    selectedCourses,
    matchedCourseObj,
    tieRule,
    playoffResolution,
    excludeGuestsFromAwards,
    graceWinnerName,
    club,
    myJoinedClubs,
    scoringMethod,
    newPerioHiddenHoles,
    seniorAgeThreshold,
  ];
  // 1,000명 대규모 대회 시 불필요한 9중 백카운트 재정렬을 차단하고 현재 선택된 부문(divisionMode)만 지연 계산
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const allRankings = useMemo(() => computeRankings(), rankingDeps);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const maleRankings = useMemo(
    () => (divisionMode === 'GENDER' ? computeRankings('M') : []),
    [...rankingDeps, divisionMode]
  );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const femaleRankings = useMemo(
    () => (divisionMode === 'GENDER' ? computeRankings('F') : []),
    [...rankingDeps, divisionMode]
  );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const seniorRankings = useMemo(
    () => (divisionMode === 'SENIOR' ? computeRankings(undefined, true) : []),
    [...rankingDeps, divisionMode]
  );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const generalRankings = useMemo(
    () => (divisionMode === 'SENIOR' ? computeRankings(undefined, false) : []),
    [...rankingDeps, divisionMode]
  );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const seniorMaleRankings = useMemo(
    () => (divisionMode === 'GENDER_SENIOR' ? computeRankings('M', true) : []),
    [...rankingDeps, divisionMode]
  );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const seniorFemaleRankings = useMemo(
    () => (divisionMode === 'GENDER_SENIOR' ? computeRankings('F', true) : []),
    [...rankingDeps, divisionMode]
  );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const generalMaleRankings = useMemo(
    () => (divisionMode === 'GENDER_SENIOR' ? computeRankings('M', false) : []),
    [...rankingDeps, divisionMode]
  );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const generalFemaleRankings = useMemo(
    () => (divisionMode === 'GENDER_SENIOR' ? computeRankings('F', false) : []),
    [...rankingDeps, divisionMode]
  );

  // 동명이인 감지 (대회 참가자 내 동명이인 또는 클럽 명부 내 동명이인 -> 시니어/일반부 수동 확인 안내)
  const duplicatePlayerNameSet = useMemo(() => {
    const gameCounts = new Map<string, number>();
    groups.forEach((g) => {
      g.players.forEach((p) => {
        const nm = p.name.replace(/\(본인\)/g, '').trim();
        if (nm) gameCounts.set(nm, (gameCounts.get(nm) || 0) + 1);
      });
    });
    const rosterCounts = new Map<string, number>();
    [...(club?.members || []), ...myJoinedClubs.flatMap((c) => c.members || [])].forEach((m) => {
      const nm = (m.name || '').replace(/\(본인\)/g, '').trim();
      if (nm) rosterCounts.set(nm, (rosterCounts.get(nm) || 0) + 1);
    });
    const dups = new Set<string>();
    gameCounts.forEach((cnt, nm) => {
      if (cnt >= 2 || (rosterCounts.get(nm) || 0) >= 2) dups.add(nm);
    });
    return dups;
  }, [groups, club, myJoinedClubs]);

  const rankingSections = useMemo(() => {
    const modeTag =
      scoringMethod === 'NEW_PERIO'
        ? '신페리오'
        : scoringMethod === 'FOURSOME'
        ? foursomeSubMode === 'MATCH'
          ? '포섬(홀매치)'
          : '포섬(총타수)'
        : '전통 스트로크';
    if (divisionMode === 'GENDER') {
      return [
        { title: `👨 남자부 순위 (${maleRankings.length}명)`, rows: maleRankings },
        { title: `👩 여자부 순위 (${femaleRankings.length}명)`, rows: femaleRankings },
      ];
    }
    if (divisionMode === 'SENIOR') {
      return [
        { title: `👴 시니어부 순위 (만 ${seniorAgeThreshold}세+ · ${seniorRankings.length}명)`, rows: seniorRankings },
        { title: `⛳ 일반부 순위 (${generalRankings.length}명)`, rows: generalRankings },
      ];
    }
    if (divisionMode === 'GENDER_SENIOR') {
      return [
        { title: `👴 시니어 남자부 (${seniorMaleRankings.length}명)`, rows: seniorMaleRankings },
        { title: `👵 시니어 여자부 (${seniorFemaleRankings.length}명)`, rows: seniorFemaleRankings },
        { title: `👨 일반 남자부 (${generalMaleRankings.length}명)`, rows: generalMaleRankings },
        { title: `👩 일반 여자부 (${generalFemaleRankings.length}명)`, rows: generalFemaleRankings },
      ];
    }
    return [{ title: `🏆 전체 ${modeTag} 순위 (${allRankings.length}명)`, rows: allRankings }];
  }, [
    divisionMode,
    scoringMethod,
    seniorAgeThreshold,
    allRankings,
    maleRankings,
    femaleRankings,
    seniorRankings,
    generalRankings,
    seniorMaleRankings,
    seniorFemaleRankings,
    generalMaleRankings,
    generalFemaleRankings,
    foursomeSubMode,
  ]);

  // 포섬(팀전) 팀 목록 & 순위 & 클럽 대항전 종합 전광판
  const foursomeTeams: FoursomeTeamEntry[] = useMemo(() => {
    if (scoringMethod !== 'FOURSOME') return [];
    const resolveMemberMeta = (p: QuickScorePlayer) => {
      let resolvedBirth = p.birthDate;
      let resolvedSenior = p.isSeniorOverride;
      if (!resolvedBirth || resolvedSenior === undefined) {
        const cleanName = p.name.trim();
        const memberPool = [...(club?.members || []), ...myJoinedClubs.flatMap((c) => c.members || [])];
        const found = memberPool.find((m) => m.name.trim() === cleanName);
        if (found) {
          if (!resolvedBirth && found.birthDate) resolvedBirth = found.birthDate;
          if (resolvedSenior === undefined && found.isSeniorOverride !== undefined) {
            resolvedSenior = found.isSeniorOverride;
          }
        }
      }
      return { resolvedBirth, resolvedSenior };
    };

    return groups.flatMap((g) => {
      const gCourses = g.courses && g.courses.length > 0 ? g.courses : selectedCourses;
      const gTotalHoles = gCourses.length * 9;
      const gHolePars: Record<number, number> = {};
      for (let h = 1; h <= gTotalHoles; h++) {
        gHolePars[h] = getStandardHolePar(h, matchedCourseObj, gCourses);
      }
      const gPar = Object.values(gHolePars).reduce((s, v) => s + v, 0);
      return convertGroupPlayersToFoursomeTeams({
        groupId: g.groupId,
        groupNumber: g.groupNumber,
        players: g.players.map((p) => {
          const { resolvedBirth, resolvedSenior } = resolveMemberMeta(p);
          return {
            ...p,
            birthDate: resolvedBirth,
            isSeniorOverride: resolvedSenior,
          };
        }),
        totalHoles: gTotalHoles,
        subMode: foursomeSubMode,
        holePars: gHolePars,
        coursePar: gPar,
        imageUrl: g.imageUrl,
      });
    });
  }, [scoringMethod, groups, selectedCourses, matchedCourseObj, foursomeSubMode, club, myJoinedClubs]);

  const foursomeRankings: FoursomeRankedRow[] = useMemo(() => {
    if (scoringMethod !== 'FOURSOME' || foursomeTeams.length === 0) return [];
    const opts = {
      selectedCourses,
      totalHoles: totalHolesCount,
      tieRule,
      elderFirst: foursomeSeniorTieBreak,
    };
    return foursomeSubMode === 'MATCH'
      ? rankFoursomeHoleMatch(foursomeTeams, opts)
      : rankFoursomeStroke(foursomeTeams, opts);
  }, [scoringMethod, foursomeTeams, selectedCourses, totalHolesCount, tieRule, foursomeSeniorTieBreak, foursomeSubMode]);

  const clubMatchStandings: ClubMatchStanding[] = useMemo(() => {
    if (scoringMethod !== 'FOURSOME') return [];
    return computeClubMatchStandings(foursomeRankings);
  }, [scoringMethod, foursomeRankings]);

  const unregisteredRegularPlayers = useMemo(() => {
    const seen = new Set<string>();
    const list: { name: string; gender: 'M' | 'F'; birthDate?: string; isSeniorOverride?: boolean }[] = [];
    groups.forEach((g) => {
      g.players.forEach((p) => {
        const clean = cleanKoreanPersonName(p.name);
        if (
          !clean ||
          clean.length < 2 ||
          p.isGuest ||
          /이름확인|^선수\d*$|^동반자\d*$|^게스트/i.test(clean)
        ) {
          return;
        }
        if (clubMemberNameSet.has(clean) || seen.has(clean)) return;
        seen.add(clean);
        list.push({
          name: clean,
          gender: p.gender,
          birthDate: p.birthDate,
          isSeniorOverride: p.isSeniorOverride,
        });
      });
    });
    return list;
  }, [groups, clubMemberNameSet]);

  const totalPlayersCount = useMemo(
    () => groups.reduce((acc, g) => acc + g.players.filter((p) => p.name.trim()).length, 0),
    [groups]
  );

  const mathErrorCount = useMemo(() => {
    let cnt = 0;
    groups.forEach((g) => {
      const gCourses = g.courses && g.courses.length > 0 ? g.courses : selectedCourses;
      g.players.forEach((p) => {
        if (checkScoreboardPlayerMismatch(p, gCourses).hasMismatch) cnt += 1;
      });
    });
    return cnt;
  }, [groups, selectedCourses]);

  const editingPlayerData = useMemo(() => {
    if (!editingPlayerCtx) return null;
    const g = groups.find((x) => x.groupId === editingPlayerCtx.groupId);
    const p = g?.players.find((x) => x.id === editingPlayerCtx.playerId);
    if (!g || !p) return null;
    return { group: g, player: p };
  }, [editingPlayerCtx, groups]);

  // RANKING 단계 진입 시 자동으로 확정(CONFIRMED) 상태로 승격
  useEffect(() => {
    if (isOpen && step === 'RANKING' && totalPlayersCount > 0) {
      setIsResultConfirmed(true);
    }
  }, [isOpen, step, totalPlayersCount]);

  // 📜 [수정 중 자동 임시보관 + 등수 확정 시 연대기 자동 등록]
  // - Step 2(수정·검수 중)에도 실시간으로 'DRAFT(수정·계산 중)' 상태로 자동 보관되어 실수로 창이 닫혀도 사진·수정내역 100% 유지!
  // - Step 3(결과 보기) 진입 시 'CONFIRMED(집계 완료)' 상태로 자동 승격!
  useEffect(() => {
    if (!isOpen || (step !== 'REVIEW' && step !== 'RANKING') || isDeletedRef.current) return;

    if (!isIndividual && (club || isOpenTournament)) {
      const hasAnyGroupContent = groups.some(
        (g) =>
          g.players.some((p) => Boolean(p.name.trim()) || Number(p.reportedTotal) > 0) ||
          Boolean(g.imageUrl) ||
          Boolean(g.imageUrls?.length)
      );
      const hasAnyExternalMeta = Boolean(
        generatedCardUrl ||
          initialChronicle?.awardCardUrl ||
          initialChronicle?.groupPhotoUrl ||
          initialChronicle?.eventPhotos?.length ||
          initialChronicle?.accountingItems?.length ||
          initialChronicle?.magazineStory?.trim()
      );
      if (!hasAnyGroupContent && !hasAnyExternalMeta) {
        if (club && activeChronicleId) {
          const cleaned = ClubStorage.deleteClubChronicle(club.id, activeChronicleId);
          if (cleaned && onClubUpdated) onClubUpdated(cleaned);
          setAutoSavedAt('');
          lastAutoSavedHashRef.current = '';
        }
        return;
      }
    }

    if (groups.length === 0) return;

    // STEP 2(점수 검수·수정 중)에 머물러 있으면 무조건 'DRAFT(집계 중)', STEP 3(결과 보기) 진입 시에만 'CONFIRMED(집계 완료)'
    const currentRecordStatus: 'DRAFT' | 'CONFIRMED' =
      step === 'RANKING' ? 'CONFIRMED' : 'DRAFT';
    const currentLastStep: 'REVIEW' | 'RANKING' = step === 'RANKING' ? 'RANKING' : 'REVIEW';

    if (isIndividual) {
      if (step !== 'RANKING' && totalPlayersCount === 0) return;
      const targetGroup = groups[0];
      if (!targetGroup || targetGroup.players.filter((p) => p.name.trim()).length === 0) return;
      const rid = activeChronicleId || `photo_round_${Date.now()}`;
      if (!activeChronicleId) setActiveChronicleId(rid);

      const fp = JSON.stringify({
        rid,
        courseName,
        heldDate,
        selectedCourses,
        currentRecordStatus,
        players: targetGroup.players.map((p) => [p.id, p.name, p.scores, p.reportedTotal, p.isGuest]),
      });
      if (fp === lastAutoSavedHashRef.current) return;
      lastAutoSavedHashRef.current = fp;

      const { session } = buildRoundSessionFromGroup(
        { ...targetGroup, courseName: courseName || targetGroup.courseName, date: heldDate, courses: selectedCourses },
        { id: rid, course: matchedCourseObj, courseId: matchedCourseObj?.id || 'course_photo_round', isClubGroup: false }
      );

      // Upsert into ParkOnStorage completed rounds cleanly
      try {
        const existingRounds = ParkOnStorage.getCompletedRounds();
        const withoutSame = existingRounds.filter((r) => r.id !== rid);
        localStorage.setItem('parkon_completed_rounds_v1', JSON.stringify([session, ...withoutSame].slice(0, 60)));
        window.dispatchEvent(new Event('storage'));
        window.dispatchEvent(new CustomEvent('parkon_profile_updated'));
      } catch {
        ParkOnStorage.saveCompletedRound(session);
      }

      const now = new Date();
      setAutoSavedAt(
        `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(
          now.getSeconds()
        ).padStart(2, '0')}`
      );
      if (step === 'RANKING') {
        onPersonalRoundSaved?.(session);
      }
      return;
    }

    if (!club && !isOpenTournament) return;
    const cid = activeChronicleId || (isOpenTournament ? `open_tourney_${Date.now()}` : `quick_stroke_${Date.now()}`);
    if (!activeChronicleId) setActiveChronicleId(cid);

    const isFoursomeMode = scoringMethod === 'FOURSOME' && foursomeRankings.length > 0;
    const officialTop = allRankings.filter((r) => r.officialRank !== null && !r.isGraceWinner);
    const winner = officialTop[0] || allRankings[0];
    if (!winner && !isFoursomeMode && currentRecordStatus === 'CONFIRMED') return;

    const fingerprint = JSON.stringify({
      cid,
      currentRecordStatus,
      currentLastStep,
      activeGroupIdx,
      eventTitle,
      courseName,
      heldDate,
      selectedCourses,
      scoringMethod,
      foursomeSubMode,
      foursomeSeniorTieBreak,
      newPerioMode,
      newPerioHiddenHoles,
      divisionMode,
      seniorAgeThreshold,
      useBackcount,
      excludeGuestsFromAwards,
      graceWinnerName,
      hasCard: Boolean(generatedCardUrl),
      groupSnap: groups.map((g) => [
        g.groupId,
        g.groupNumber,
        g.courses,
        g.players.map((p) => [
          p.id,
          p.name,
          p.gender,
          p.isGuest,
          p.isSeniorOverride,
          p.reportedTotal,
          p.paperCourseTotals,
          p.scores,
        ]),
      ]),
    });

    if (fingerprint === lastAutoSavedHashRef.current) return;
    lastAutoSavedHashRef.current = fingerprint;

    const scorecardPhotos = groups
      .filter((g) => Boolean(g.imageUrl))
      .map((g) => ({ groupNumber: g.groupNumber, imageUrl: g.imageUrl! }));

    const resolvedWinnerName = isFoursomeMode
      ? foursomeRankings[0].teamName
      : winner?.player.name || '수정·입력 중';
    const resolvedWinnerScore = isFoursomeMode
      ? foursomeRankings[0].totalStrokes
      : winner?.totalStrokes || 0;

    const chronicle: ClubChronicleTournament = {
      id: cid,
      clubId: club?.id || 'open_tournament',
      clubName: club?.name || '시합 성적 정리',
      title: eventTitle || `${club?.name || '파키'} 스트로크 시합`,
      heldAt: heldDate,
      courseId: selectedCourseId || club?.homeCourseId || 'course_custom',
      courseName: courseName || club?.homeCourseName || '파크골프장',
      totalHoles: totalHolesCount,
      gameMode:
        scoringMethod === 'FOURSOME'
          ? 'FOURSOME'
          : scoringMethod === 'NEW_PERIO'
          ? '신페리오'
          : '전통 스트로크',
      totalParticipants: totalPlayersCount,
      winnerName: resolvedWinnerName,
      winnerScore: resolvedWinnerScore,
      runnerUpName: isFoursomeMode ? foursomeRankings[1]?.teamName : officialTop[1]?.player.name,
      runnerUpScore: isFoursomeMode ? foursomeRankings[1]?.totalStrokes : officialTop[1]?.totalStrokes,
      thirdPlaceName: isFoursomeMode ? foursomeRankings[2]?.teamName : officialTop[2]?.player.name,
      thirdPlaceScore: isFoursomeMode ? foursomeRankings[2]?.totalStrokes : officialTop[2]?.totalStrokes,
      medalistName: isFoursomeMode ? foursomeRankings[0]?.teamName : allRankings[0]?.player.name,
      medalistScore: isFoursomeMode ? foursomeRankings[0]?.totalStrokes : allRankings[0]?.totalStrokes,
      awardCardUrl: generatedCardUrl || initialChronicle?.awardCardUrl || undefined,
      groupPhotoUrl: initialChronicle?.groupPhotoUrl || undefined,
      eventPhotos: initialChronicle?.eventPhotos || undefined,
      accountingItems: initialChronicle?.accountingItems || undefined,
      magazineStory: initialChronicle?.magazineStory || undefined,
      scorecardPhotos: scorecardPhotos.length > 0 ? scorecardPhotos : initialChronicle?.scorecardPhotos,
      quickScoreGroups: groups,
      quickScoreSettings: {
        recordStatus: currentRecordStatus,
        lastStep: currentLastStep,
        lastActiveGroupIdx: activeGroupIdx,
        scoringMethod,
        foursomeSubMode,
        foursomeSeniorTieBreak,
        newPerioMode,
        newPerioHiddenHoles,
        divisionMode,
        seniorAgeThreshold,
        useBackcount,
        tieRule,
        playoffResolution,
        excludeGuestsFromAwards,
        graceWinnerName,
        selectedCourses,
      },
      rankings: allRankings.map((r, i) => ({
        rank: r.officialRank ?? i + 1,
        playerId: r.player.id,
        playerName: r.player.name,
        groupNumber: parseInt(r.groupNumber.replace(/\D/g, ''), 10) || 1,
        totalStrokes: r.totalStrokes,
        parDiff: r.parDiff,
        isWinner: r.officialRank === 1,
        isGuest: r.player.isGuest,
        gender: r.player.gender,
        awards: r.prizeLabel ? [r.prizeLabel] : undefined,
      })),
      notes:
        currentRecordStatus === 'DRAFT'
          ? '✏️ 수정 · 계산 중 (자동 임시보관됨)'
          : `${scoringMethod === 'NEW_PERIO' ? '신페리오(네트)' : '전통 스트로크'} 자동 집계 (${
              useBackcount ? '백카운트 적용' : '공동순위'
            } · ${excludeGuestsFromAwards ? '게스트 시상 제외' : '게스트 포함'})`,
      archivedAt: new Date().toISOString(),
    };

    if (isEmptyClubChronicle(chronicle)) return;

    const now = new Date();
    const savedStamp = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(
      2,
      '0'
    )}:${String(now.getSeconds()).padStart(2, '0')}`;

    if (isOpenTournament && !club) {
      upsertOpenTournamentRecordAsync(chronicle)
        .then(({ records: nextHistory, needsOverflowChoice }) => {
          setOpenTournamentHistory(nextHistory);
          if (needsOverflowChoice) {
            setShowOverflowChoicePopup(true);
          }
        })
        .catch(() => {});
      setAutoSavedAt(savedStamp);
      return;
    }

    if (club) {
      const updatedClub = ClubStorage.saveQuickStrokeTournamentChronicle(club.id, chronicle);
      if (updatedClub) {
        setAutoSavedAt(savedStamp);
        if (onClubUpdated) onClubUpdated(updatedClub);
      }
    }
  }, [
    isOpen,
    isOpenTournament,
    club,
    step,
    activeChronicleId,
    eventTitle,
    courseName,
    heldDate,
    selectedCourses,
    scoringMethod,
    foursomeSubMode,
    foursomeSeniorTieBreak,
    newPerioMode,
    newPerioHiddenHoles,
    divisionMode,
    seniorAgeThreshold,
    useBackcount,
    excludeGuestsFromAwards,
    graceWinnerName,
    generatedCardUrl,
    allRankings,
    foursomeRankings,
    groups,
    activeGroupIdx,
    totalHolesCount,
    totalPlayersCount,
    isResultConfirmed,
  ]);

  const MAX_PARALLEL_OCR_WORKERS = 4;

  const acquireOcrWorkerSlot = (): Promise<void> => {
    if (preOcrActiveWorkersRef.current < MAX_PARALLEL_OCR_WORKERS) {
      preOcrActiveWorkersRef.current += 1;
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      preOcrWaitQueueRef.current.push(() => {
        preOcrActiveWorkersRef.current += 1;
        resolve();
      });
    });
  };

  const releaseOcrWorkerSlot = () => {
    preOcrActiveWorkersRef.current = Math.max(0, preOcrActiveWorkersRef.current - 1);
    const nextWaiter = preOcrWaitQueueRef.current.shift();
    if (nextWaiter) nextWaiter();
  };

  const requestSinglePhotoOcrApi = async (photoSrc: string): Promise<{ ok: boolean; groups: any[] }> => {
    await acquireOcrWorkerSlot();
    try {
      let data: any = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const res = await fetch('/api/scorecard/ocr', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              images: [photoSrc],
              clubMemberNames,
              strictMode: true,
              targetCourses: selectedCourses,
              courseNameHint: courseName,
            }),
          });
          if (res.status === 400) {
            return { ok: false, groups: [] };
          }
          if ((res.status === 429 || res.status === 503 || res.status >= 500) && attempt < 2) {
            const delayMs = (attempt === 0 ? 700 : 1600) + Math.floor(Math.random() * 250);
            await new Promise((r) => setTimeout(r, delayMs));
            continue;
          }
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          data = await res.json();
          break;
        } catch {
          if (attempt < 2) {
            const delayMs = (attempt === 0 ? 700 : 1600) + Math.floor(Math.random() * 250);
            await new Promise((r) => setTimeout(r, delayMs));
            continue;
          }
          return { ok: false, groups: [] };
        }
      }

      const rawGroups: any[] = Array.isArray(data?.groups) ? data.groups : [];
      const hasValidPlayers = rawGroups.some((g) => Array.isArray(g?.players) && g.players.length > 0);
      return { ok: hasValidPlayers, groups: rawGroups };
    } catch {
      return { ok: false, groups: [] };
    } finally {
      releaseOcrWorkerSlot();
    }
  };

  const getOrStartSinglePhotoOcr = (
    photoSrc: string,
    forceRetryIfFailed = false
  ): Promise<{ ok: boolean; groups: any[] }> => {
    const key = getPhotoOcrKey(photoSrc);
    const existing = preOcrTaskMapRef.current.get(key);
    if (existing) {
      if (existing.status === 'DONE' || existing.status === 'LOADING') {
        return existing.promise;
      }
      if (!forceRetryIfFailed) {
        return existing.promise;
      }
      preOcrTaskMapRef.current.delete(key);
    }

    setPreOcrStatusMap((prev) => ({ ...prev, [key]: 'LOADING' }));
    const taskRecord: {
      status: 'LOADING' | 'DONE' | 'FAILED';
      promise: Promise<{ ok: boolean; groups: any[] }>;
      groups?: any[];
    } = {
      status: 'LOADING',
      promise: Promise.resolve({ ok: false, groups: [] }),
    };

    const promise = requestSinglePhotoOcrApi(photoSrc).then((outcome) => {
      taskRecord.status = outcome.ok ? 'DONE' : 'FAILED';
      taskRecord.groups = outcome.groups;
      setPreOcrStatusMap((prev) => ({ ...prev, [key]: outcome.ok ? 'DONE' : 'FAILED' }));
      return outcome;
    });

    taskRecord.promise = promise;
    preOcrTaskMapRef.current.set(key, taskRecord);
    return promise;
  };

  const stagedPhotosCountRef = useRef<number>(0);
  stagedPhotosCountRef.current = stagedPhotos.length;
  const stagedPhotosRef = useRef<StagedPhotoEntry[]>([]);
  stagedPhotosRef.current = stagedPhotos;
  const prevRosterScopeRef = useRef<string>(`${ocrRosterMode}:${activeRosterClub?.id || ''}`);

  // 회원명단 우선 모드 또는 대상 클럽 변경 시 이전 선발 판독(Pre-OCR) 캐시를 무효화하고 대기 사진 재판독
  useEffect(() => {
    const nextScope = `${ocrRosterMode}:${activeRosterClub?.id || ''}`;
    if (prevRosterScopeRef.current === nextScope) return;
    prevRosterScopeRef.current = nextScope;
    if (stagedPhotosRef.current.length > 0) {
      clearPreOcrCache();
      stagedPhotosRef.current.forEach((entry) => {
        void getOrStartSinglePhotoOcr(entry.src, false);
      });
    }
  }, [ocrRosterMode, activeRosterClub?.id]);

  // 🔄 촬영 대기열(stagedPhotos) IndexedDB 자동 복구 & 자동 저장 (6시간 TTL)
  useEffect(() => {
    if (!isOpen || initialChronicle) return;
    let cancelled = false;
    const scopeKey = stagedDraftScopeKey;
    loadStagedPhotoDraft(scopeKey)
      .then((entries) => {
        if (cancelled) return;
        draftHydratedScopeRef.current = scopeKey;
        if (entries.length > 0 && stagedPhotosCountRef.current === 0) {
          setStagedPhotos(entries);
          setRestoredDraftCount(entries.length);
          entries.forEach((entry) => {
            void getOrStartSinglePhotoOcr(entry.src, false);
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          draftHydratedScopeRef.current = scopeKey;
        }
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, stagedDraftScopeKey, initialChronicle?.id]);

  useEffect(() => {
    if (!isOpen || initialChronicle) return;
    if (draftHydratedScopeRef.current !== stagedDraftScopeKey) return;
    void saveStagedPhotoDraft(stagedDraftScopeKey, stagedPhotos);
  }, [isOpen, stagedPhotos, stagedDraftScopeKey, initialChronicle]);

  // 2단계 스마트 중복 판별 (현재 세션 + 과거 저장 실록까지 포함해 동일 이미지·OCR 선수/코스/타수 비교, 전반·후반 세트 보호)
  const savedGroupSignatures = useMemo<ScorecardSignature[]>(() => {
    const currentSigs = groups.map((g) =>
      buildSignatureFromSavedGroup(g, savedGroupPhotoKeysRef.current.get(g.groupId) || [])
    );
    if (!isOpen || isIndividual) return currentSigs;
    const pastChronicles = club
      ? ClubStorage.getClubChronicles(club.id)
      : isOpenTournament
      ? openTournamentHistory
      : [];
    const pastSigs = buildSignaturesFromPastChronicles(pastChronicles, activeChronicleId);
    return [...currentSigs, ...pastSigs];
  }, [groups, isOpen, isIndividual, club, isOpenTournament, openTournamentHistory, activeChronicleId]);

  const duplicateInfoById = useMemo<Record<string, StagedPhotoDuplicateMatch>>(() => {
    const preOcrGroupsByKey: Record<string, any[] | undefined> = {};
    for (const entry of stagedPhotos) {
      const task = preOcrTaskMapRef.current.get(entry.key);
      if (task?.status === 'DONE' && Array.isArray(task.groups)) {
        preOcrGroupsByKey[entry.key] = task.groups;
      }
    }
    return detectStagedPhotoDuplicates(
      stagedPhotos,
      preOcrGroupsByKey,
      savedGroupSignatures,
      groups.length
    );
  }, [stagedPhotos, preOcrStatusMap, savedGroupSignatures, groups.length]);

  const effectiveStagedEntries = useMemo(
    () =>
      stagedPhotos.filter((e) => {
        const dupInfo = duplicateInfoById[e.id];
        if (!dupInfo) return true;
        const override = dupOverrideById[e.id];
        return dupInfo.matchedType === 'PAST_CHRONICLE'
          ? override !== 'EXCLUDE'
          : override === 'INCLUDE';
      }),
    [stagedPhotos, duplicateInfoById, dupOverrideById]
  );
  const pastChronicleDupWarningCount = effectiveStagedEntries.filter(
    (e) => duplicateInfoById[e.id]?.matchedType === 'PAST_CHRONICLE'
  ).length;
  const excludedDupCount = stagedPhotos.length - effectiveStagedEntries.length;
  const savedCount = groups.length;
  const totalEffectiveCount = savedCount + effectiveStagedEntries.length;
  const preDoneCount = effectiveStagedEntries.filter(
    (entry) => preOcrStatusMap[entry.key] === 'DONE'
  ).length;
  const preLoadingCount = effectiveStagedEntries.filter(
    (entry) => preOcrStatusMap[entry.key] === 'LOADING'
  ).length;

  if (!isOpen || (!isIndividual && !isOpenTournament && !club)) return null;

  const handleLoadSavedOpenTournament = (
    rec: ClubChronicleTournament,
    fromHistoryPopup = false,
    forceStep?: 'REVIEW' | 'RANKING'
  ) => {
    isDeletedRef.current = false;
    setConfirmDeleteChronicle(false);
    setEnteredFromHistory(fromHistoryPopup);
    const isDraft = forceStep ? forceStep === 'REVIEW' : rec.quickScoreSettings?.recordStatus === 'DRAFT';
    setIsResultConfirmed(!isDraft);
    activeChronicleIdRef.current = rec.id;
    setActiveChronicleId(rec.id);
    setEventTitle(rec.title || '파크골프 시합 성적표');
    const cName = rec.courseName || '파크골프장';
    setCourseName(cName);
    const matched = findBestMatchedCourse(cName, allCoursesList, rec.courseId);
    setSelectedCourseId(matched?.id || '');
    setHeldDate(rec.heldAt || new Date().toISOString().split('T')[0]);
    const facLetters = getFacilityCourseLetters(matched);
    const restoredCourses =
      rec.quickScoreSettings?.selectedCourses && rec.quickScoreSettings.selectedCourses.length > 0
        ? rec.quickScoreSettings.selectedCourses
        : facLetters.slice(0, Math.min(2, facLetters.length));
    setSelectedCourses(restoredCourses);
    setScoringMethod(
      rec.quickScoreSettings?.scoringMethod ||
        (rec.gameMode === 'FOURSOME' || rec.gameMode?.includes('포섬')
          ? 'FOURSOME'
          : rec.gameMode === '신페리오'
          ? 'NEW_PERIO'
          : 'STROKE')
    );
    setFoursomeSubMode(rec.quickScoreSettings?.foursomeSubMode || 'STROKE');
    setFoursomeSeniorTieBreak(rec.quickScoreSettings?.foursomeSeniorTieBreak ?? true);
    setNewPerioMode(rec.quickScoreSettings?.newPerioMode || 'AUTO');
    setNewPerioHiddenHoles(rec.quickScoreSettings?.newPerioHiddenHoles || {});
    setDivisionMode(rec.quickScoreSettings?.divisionMode || 'ALL');
    if (typeof rec.quickScoreSettings?.seniorAgeThreshold === 'number') {
      setSeniorAgeThreshold(rec.quickScoreSettings.seniorAgeThreshold);
    }
    if (rec.quickScoreSettings?.tieRule) {
      setTieRule({ ...DEFAULT_TIE_RULE, ...rec.quickScoreSettings.tieRule });
    } else {
      setTieRule({
        ...DEFAULT_TIE_RULE,
        disableBackCount: !(rec.quickScoreSettings?.useBackcount ?? true),
      });
    }
    setPlayoffResolution(rec.quickScoreSettings?.playoffResolution || null);
    setExcludeGuestsFromAwards(rec.quickScoreSettings?.excludeGuestsFromAwards ?? true);
    setGraceWinnerName(rec.quickScoreSettings?.graceWinnerName || '');
    if (Array.isArray(rec.quickScoreGroups) && rec.quickScoreGroups.length > 0) {
      setGroups(rec.quickScoreGroups as QuickScoreGroup[]);
      const hasMissingPhoto = rec.quickScoreGroups.some((g: any) => !g?.imageUrl);
      if (hasMissingPhoto && rec.id) {
        const targetId = rec.id;
        loadOpenTournamentRecordsAsync()
          .then((allRecs) => {
            if (isDeletedRef.current || activeChronicleIdRef.current !== targetId) return;
            const full = allRecs.find((r) => r.id === targetId);
            const hydratedGroups = full?.quickScoreGroups;
            if (!Array.isArray(hydratedGroups) || !hydratedGroups.some((fg: any) => Boolean(fg?.imageUrl))) {
              return;
            }
            setGroups((prev) => mergeHydratedGroupPhotos(prev, hydratedGroups as any[]));
          })
          .catch(() => {});
      }
    }
    const savedGroupCount = Array.isArray(rec.quickScoreGroups) ? rec.quickScoreGroups.length : 0;
    const restoredGroupIdx =
      isDraft && typeof rec.quickScoreSettings?.lastActiveGroupIdx === 'number' && savedGroupCount > 0
        ? Math.min(Math.max(0, rec.quickScoreSettings.lastActiveGroupIdx), savedGroupCount - 1)
        : 0;
    setActiveGroupIdx(restoredGroupIdx);
    setRankingSearchQuery('');
    setRankingRenderLimit(100);
    setGroupsRenderLimit(30);
    const nextStep = forceStep || (isDraft ? 'REVIEW' : 'RANKING');
    setVisitedReviewStep(nextStep === 'REVIEW');
    setBaseRankingSubView('OVERALL');
    setRankingSubView('OVERALL');
    setAutoSavedAt('불러옴');
    setStep(nextStep);
  };

  const handleSyncOpenTournamentToClub = () => {
    const targetClub = myJoinedClubs.find((c) => c.id === targetSyncClubId) || myJoinedClubs[0];
    if (!targetClub) {
      onShowToast?.('연동할 가입 클럽이 없습니다.');
      return;
    }
    const isFoursomeMode = scoringMethod === 'FOURSOME' && foursomeRankings.length > 0;
    const officialTop = allRankings.filter((r) => r.officialRank !== null && !r.isGraceWinner);
    const winner = officialTop[0] || allRankings[0];
    if (!winner && !isFoursomeMode) return;

    const scorecardPhotos = groups
      .filter((g) => Boolean(g.imageUrl))
      .map((g) => ({ groupNumber: g.groupNumber, imageUrl: g.imageUrl! }));
    const cid = activeChronicleId || `open_tourney_${Date.now()}`;
    const clubRec: ClubChronicleTournament = {
      id: cid,
      clubId: targetClub.id,
      clubName: targetClub.name,
      title: eventTitle || `${targetClub.name} 스트로크 시합`,
      heldAt: heldDate,
      courseId: selectedCourseId || targetClub.homeCourseId || 'course_custom',
      courseName: courseName || targetClub.homeCourseName || '파크골프장',
      totalHoles: totalHolesCount,
      gameMode:
        scoringMethod === 'FOURSOME'
          ? 'FOURSOME'
          : scoringMethod === 'NEW_PERIO'
          ? '신페리오'
          : '전통 스트로크',
      totalParticipants: totalPlayersCount,
      winnerName: isFoursomeMode ? foursomeRankings[0].teamName : winner.player.name,
      winnerScore: isFoursomeMode ? foursomeRankings[0].totalStrokes : winner.totalStrokes,
      runnerUpName: isFoursomeMode ? foursomeRankings[1]?.teamName : officialTop[1]?.player.name,
      runnerUpScore: isFoursomeMode ? foursomeRankings[1]?.totalStrokes : officialTop[1]?.totalStrokes,
      thirdPlaceName: isFoursomeMode ? foursomeRankings[2]?.teamName : officialTop[2]?.player.name,
      thirdPlaceScore: isFoursomeMode ? foursomeRankings[2]?.totalStrokes : officialTop[2]?.totalStrokes,
      medalistName: isFoursomeMode ? foursomeRankings[0]?.teamName : allRankings[0]?.player.name,
      medalistScore: isFoursomeMode ? foursomeRankings[0]?.totalStrokes : allRankings[0]?.totalStrokes,
      awardCardUrl: generatedCardUrl || undefined,
      scorecardPhotos: scorecardPhotos.length > 0 ? scorecardPhotos : undefined,
      quickScoreGroups: groups,
      quickScoreSettings: {
        scoringMethod,
        foursomeSubMode,
        foursomeSeniorTieBreak,
        newPerioMode,
        newPerioHiddenHoles,
        divisionMode,
        seniorAgeThreshold,
        useBackcount,
        tieRule,
        playoffResolution,
        excludeGuestsFromAwards,
        graceWinnerName,
        selectedCourses,
      },
      rankings: allRankings.map((r, i) => ({
        rank: r.officialRank ?? i + 1,
        playerId: r.player.id,
        playerName: r.player.name,
        groupNumber: parseInt(r.groupNumber.replace(/\D/g, ''), 10) || 1,
        totalStrokes: r.totalStrokes,
        parDiff: r.parDiff,
        isWinner: r.officialRank === 1,
        isGuest: r.player.isGuest,
        gender: r.player.gender,
        awards: r.prizeLabel ? [r.prizeLabel] : undefined,
      })),
      notes: `대문 시합 성적 정리에서 연동됨 (${useBackcount ? '백카운트 적용' : '공동순위'})`,
      rosterSynced: ClubStorage.isCurrentUserClubExecutive(targetClub),
      archivedAt: new Date().toISOString(),
    };
    let updated = ClubStorage.saveQuickStrokeTournamentChronicle(targetClub.id, clubRec);
    let autoAddedCount = 0;

    // 👑 [회장·총무 공동 자동 회원 등록]: 소속 회장 또는 총무가 공유할 때 게스트를 제외한 미등록 참가자를 회원 명부에 자동 등재!
    if (updated && ClubStorage.isCurrentUserClubExecutive(targetClub)) {
      const regularEntries = groups
        .flatMap((g) => g.players)
        .filter((p) => !p.isGuest && cleanKoreanPersonName(p.name).length >= 2)
        .map((p) => ({
          name: cleanKoreanPersonName(p.name),
          gender: p.gender,
          birthDate: p.birthDate,
          isSeniorOverride: p.isSeniorOverride,
        }));
      if (regularEntries.length > 0) {
        const regRes = ClubStorage.registerProvisionalMembers(targetClub.id, regularEntries);
        if (regRes.club) {
          updated = regRes.club;
          autoAddedCount = regRes.addedCount;
        }
      }
    }

    if (updated) {
      try {
        const myIds = new Set(ClubStorage.getMyClubIds());
        setMyJoinedClubs(ClubStorage.getAllClubs().filter((c) => myIds.has(c.id)));
      } catch {}
      if (onClubUpdated) onClubUpdated(updated);
      const msg =
        autoAddedCount > 0
          ? `✅ '${targetClub.name}' 대회 실록 저장 완료! (회장·총무 권한으로 신규 회원 ${autoAddedCount}명 명부 자동 등록됨)`
          : `✅ '${targetClub.name}' 대회 실록에 공식 성적표가 함께 저장되었습니다!`;
      setSavedArchiveMsg(msg);
      onShowToast?.(msg);
    }
  };

  const handleScanCapture = (croppedDataUrl: string) => {
    const entry: StagedPhotoEntry = {
      id: `sp_scan_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      src: croppedDataUrl,
      key: getPhotoOcrKey(croppedDataUrl),
    };
    setStagedPhotos((prev) => [...prev, entry]);
    void getOrStartSinglePhotoOcr(entry.src, false);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setOcrNotice('');
    const stagedBefore = stagedPhotosCountRef.current;
    let processedCount = 0;
    try {
      if (files.length > 1) {
        setCompressProgress({ done: 0, total: files.length });
      }
      // 🛡️ 2장씩 순차 안전 압축: 갤러리에서 20~30장 한꺼번에 선택해도 스마트폰 RAM 튕김 방지
      const CHUNK_SIZE = 2;
      for (let i = 0; i < files.length; i += CHUNK_SIZE) {
        const chunk = files.slice(i, i + CHUNK_SIZE);
        const compressedChunk = await Promise.all(chunk.map((f) => compressImageToDataUrl(f)));
        const chunkEntries: StagedPhotoEntry[] = compressedChunk.map((src, cIdx) => ({
          id: `sp_${Date.now()}_${i + cIdx}_${Math.random().toString(36).slice(2, 7)}`,
          src,
          key: getPhotoOcrKey(src),
        }));
        setStagedPhotos((prev) => [...prev, ...chunkEntries]);
        // ⚡ [속도 혁명 - 정확도 100% 유지]: 다음 사진을 찍거나 썸네일을 확인하는 동안 백그라운드에서 즉시 AI 선발 판독 시작!
        chunkEntries.forEach((entry) => {
          void getOrStartSinglePhotoOcr(entry.src, false);
        });
        processedCount += chunk.length;
        if (files.length > 1) {
          setCompressProgress({ done: processedCount, total: files.length });
        }
      }

      const nextTotalStaged = stagedBefore + processedCount;
      if (!isIndividual && nextTotalStaged >= 10 && nextTotalStaged >= checkpointDismissedAtCount + 10) {
        setShowBatchCheckpointPopup(true);
      }
    } catch (err) {
      console.error('Image compress error:', err);
      setOcrNotice('이미지 불러오기 중 오류가 발생했습니다. 다시 시도해 주세요.');
    } finally {
      setCompressProgress(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const mapServerGroupToClientGroup = (g: any, globalIdx: number, thumbUrl: string): QuickScoreGroup => {
    const detectedList: string[] =
      Array.isArray(g.courses) && g.courses.length > 0
        ? g.courses.map((c: any) => String(c).trim().toUpperCase()).filter(Boolean)
        : selectedCourses;

    const gPlayers: QuickScorePlayer[] = (g.players || []).map((p: any, pi: number) => {
      const allCScores: Record<string, Record<number, number>> = {};
      const allCTotals: Record<string, number> = {};

      if (p.courseScores && typeof p.courseScores === 'object') {
        Object.entries(p.courseScores).forEach(([ck, hmap]: [string, any]) => {
          const code = String(ck).trim().toUpperCase();
          const cleanHoles: Record<number, number> = {};
          if (Array.isArray(hmap)) {
            hmap.slice(0, 9).forEach((hv, idx) => {
              const sv = Number(hv);
              if (sv > 0) cleanHoles[idx + 1] = sv;
            });
          } else if (hmap && typeof hmap === 'object') {
            Object.entries(hmap).forEach(([hk, hv]) => {
              const hn = Number(hk);
              const sv = Number(hv);
              if (hn >= 1 && hn <= 9 && sv > 0) cleanHoles[hn] = sv;
            });
          }
          if (Object.keys(cleanHoles).length > 0) {
            allCScores[code] = cleanHoles;
            allCTotals[code] = Object.values(cleanHoles).reduce((a, b) => a + b, 0);
          }
        });
      } else if (p.scores && typeof p.scores === 'object') {
        detectedList.forEach((code, ci) => {
          const cleanHoles: Record<number, number> = {};
          for (let h = 1; h <= 9; h++) {
            const sv = Number(p.scores[ci * 9 + h]) || 0;
            if (sv > 0) cleanHoles[h] = sv;
          }
          if (Object.keys(cleanHoles).length > 0) {
            allCScores[code] = cleanHoles;
            allCTotals[code] = Object.values(cleanHoles).reduce((a, b) => a + b, 0);
          }
        });
      }

      const allPaperCTotals = extractOcrPaperCourseTotals(p, allCTotals);

      const rawConceded: Record<number, boolean> = {};
      if (p.scores && typeof p.scores === 'object') {
        Object.entries(p.scores).forEach(([hk, hv]) => {
          const hn = Number(hk);
          const s = String(hv ?? '').trim().toUpperCase();
          if (hn > 0 && (s === '-' || s === 'X' || s === '기권')) {
            rawConceded[hn] = true;
          }
        });
      }

      const rawPaperTotal = Number(p.reportedTotal) || Number(p.calculatedTotal) || 0;
      return {
        id: `qp_${Date.now()}_${globalIdx}_${pi}`,
        name: (p.name || '').trim() || `선수 ${pi + 1}`,
        clubName: typeof p.clubName === 'string' && p.clubName.trim() ? p.clubName.trim() : undefined,
        gender: p.gender === 'F' ? 'F' : 'M',
        isGuest: false,
        scores: p.scores || {},
        concededHoles: Object.keys(rawConceded).length > 0 ? rawConceded : undefined,
        courseTotals: Object.keys(allCTotals).length > 0 ? allCTotals : undefined,
        paperCourseTotals: Object.keys(allPaperCTotals).length > 0 ? allPaperCTotals : undefined,
        allCourseScores: Object.keys(allCScores).length > 0 ? allCScores : undefined,
        allCourseTotals: Object.keys(allCTotals).length > 0 ? allCTotals : undefined,
        allPaperCourseTotals: Object.keys(allPaperCTotals).length > 0 ? allPaperCTotals : undefined,
        rawPaperReportedTotal: rawPaperTotal,
        reportedTotal: rawPaperTotal,
        useDirectTotal: Object.keys(p.scores || {}).length === 0 && Object.keys(allCScores).length === 0,
      };
    });

    return {
      groupId: g.groupId || `grp_${Date.now()}_${globalIdx}`,
      groupNumber: g.groupNumber || `${globalIdx + 1}조`,
      courseName: courseName && courseName !== '파크골프장' ? courseName : g.courseName || courseName,
      date: g.date || heldDate,
      courses: selectedCourses,
      detectedCourses: detectedList,
      holePars: g.holePars,
      allCourseHolePars: g.courseHolePars,
      writingStyle: g.writingStyle,
      rawSheetRowLabels:
        Array.isArray(g.rawSheetRowLabels) && g.rawSheetRowLabels.length > 0
          ? g.rawSheetRowLabels
          : detectedList,
      ocrPatternNote: g.ocrPatternNote,
      rowMappingMode: 'AUTO_SPARSE' as const,
      imageUrl: thumbUrl,
      imageUrls: thumbUrl ? [thumbUrl] : [],
      players: gPlayers,
    };
  };

  const handleRetrySingleGroupOcr = async (targetGroupId: string) => {
    const targetGrp = groups.find((g) => g.groupId === targetGroupId);
    const photoSrc =
      (targetGrp?.imageUrls && targetGrp.imageUrls[activePhotoIndex]) || targetGrp?.imageUrl;
    if (!targetGrp || !photoSrc || retryingGroupId) return;

    setRetryingGroupId(targetGroupId);
    setOcrNotice('');
    try {
      const res = await fetch('/api/scorecard/ocr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          images: [photoSrc],
          clubMemberNames,
          strictMode: true,
          targetCourses: selectedCourses,
          courseNameHint: courseName,
        }),
      });
      if (!res.ok) {
        onShowToast?.(`재판독 응답 오류 (HTTP ${res.status})`);
        return;
      }
      const data = await res.json();
      const firstG = (data.groups || [])[0];
      if (!firstG || !Array.isArray(firstG.players) || firstG.players.length === 0) {
        setOcrNotice('⚠️ 사진 글씨가 흐려 자동 판독이 어렵습니다. 아래 [+ 선수 추가]로 직접 입력해 주세요.');
        return;
      }
      const grpIdx = groups.findIndex((g) => g.groupId === targetGroupId);
      const rawRebuilt = projectGroupToTargetCourses(
        {
          ...mapServerGroupToClientGroup(firstG, Math.max(0, grpIdx), photoSrc),
          groupId: targetGrp.groupId,
          groupNumber: targetGrp.groupNumber,
        },
        selectedCourses
      );
      const otherGroups = groups.filter((g) => g.groupId !== targetGroupId);
      const rosterApplied = applyClubRosterPriorityToGroups([rawRebuilt], otherGroups, activeRosterClub);
      const rebuilt = rosterApplied.groups[0] || rawRebuilt;
      setGroups((prev) => prev.map((g) => (g.groupId === targetGroupId ? rebuilt : g)));
      const corrText =
        rosterApplied.correctedPairs.length > 0
          ? ` · 회원명 교정(${rosterApplied.correctedPairs.join(', ')})`
          : '';
      setOcrNotice(
        `✅ ${targetGrp.groupNumber} 사진 재판독 완료 (${rebuilt.players.length}명 · ${selectedCourses.length * 9}홀${corrText})`
      );
      onShowToast?.(`✅ ${targetGrp.groupNumber} AI 재판독 성공 (${rebuilt.players.length}명)`);
    } catch {
      setOcrNotice('통신 오류로 재판독에 실패했습니다. 잠시 후 다시 눌러주세요.');
    } finally {
      setRetryingGroupId(null);
    }
  };

  const handleRunOcr = async (options?: { stayInPhotoPopup?: boolean } | React.MouseEvent) => {
    if (stagedPhotos.length === 0) return;
    const stayInPhotoPopup = Boolean(
      options && typeof options === 'object' && 'stayInPhotoPopup' in options && options.stayInPhotoPopup
    );
    const entriesToProcess = effectiveStagedEntries;
    const skippedDupCount = stagedPhotos.length - entriesToProcess.length;

    if (entriesToProcess.length === 0) {
      setStagedPhotos([]);
      clearPreOcrCache();
      setDupOverrideById({});
      setCheckpointDismissedAtCount(0);
      setRestoredDraftCount(0);
      setShowBatchCheckpointPopup(false);
      void clearStagedPhotoDraft(stagedDraftScopeKey);
      const dupMsg = `⚠️ 중복 사진 ${skippedDupCount}장을 모두 제외했습니다.`;
      setOcrNotice(dupMsg);
      onShowToast?.(dupMsg);
      if (!stayInPhotoPopup && groups.length > 0) {
        setInputPopupMode(null);
        setStep('REVIEW');
      }
      return;
    }

    setIsParsingOcr(true);
    setOcrNotice('');
    const photosSnapshot = [...entriesToProcess];
    const submittedPhotoCount = photosSnapshot.length;
    const initialDone = photosSnapshot.filter(
      (entry) => preOcrTaskMapRef.current.get(entry.key)?.status === 'DONE'
    ).length;
    setOcrProgress({ done: initialDone, total: submittedPhotoCount });
    if (groups.length === 0) {
      setIsResultConfirmed(false);
    }
    const warnings: string[] = [];
    const baseGroupIndex = groups.length;
    const thumbToPhotoKeyMap = new Map<string, string>();

    try {
      let finishedCount = initialDone;
      // ⚡ 1장 단위 4병렬 워커 풀 + 백그라운드 선발 판독(Pre-OCR) 즉시 재사용 (직렬 대기 제거!)
      const perPhotoGroupLists = await Promise.all(
        photosSnapshot.map(async (entry, photoIdx) => {
          const photoSrc = entry.src;
          const key = entry.key;
          const wasAlreadyDone = preOcrTaskMapRef.current.get(key)?.status === 'DONE';

          const thumbPromise =
            isOpenTournament && !club ? Promise.resolve(photoSrc) : compressDataUrlForArchive(photoSrc);

          const wasAlreadyFailed = preOcrTaskMapRef.current.get(key)?.status === 'FAILED';
          let outcome = await getOrStartSinglePhotoOcr(photoSrc, true);
          // 선발 판독 도중이던 요청이 0명으로 끝난 경우에만 확인 시점에 단독 1회 자동 재판독 보장
          if (!outcome.ok && !wasAlreadyFailed) {
            outcome = await getOrStartSinglePhotoOcr(photoSrc, true);
          }

          const thumbUrl = await thumbPromise;
          thumbToPhotoKeyMap.set(thumbUrl, key);
          if (!wasAlreadyDone) {
            finishedCount = Math.min(submittedPhotoCount, finishedCount + 1);
            setOcrProgress({ done: finishedCount, total: submittedPhotoCount });
          }

          if (!outcome.ok || outcome.groups.length === 0) {
            warnings.push(`${photoIdx + 1}번째 사진 자동 판독 실패 (상단 [이 사진 재판독] 가능)`);
            const fallbackRaw = outcome.groups[0] || {
              groupId: `group_manual_${Date.now()}_${photoIdx}`,
              groupNumber: `${baseGroupIndex + photoIdx + 1}조`,
              courseName: courseName || '파크골프장',
              date: heldDate,
              courses: selectedCourses,
              imageUrl: thumbUrl,
              players: [],
            };
            const mappedFallback = mapServerGroupToClientGroup(fallbackRaw, baseGroupIndex + photoIdx, thumbUrl);
            savedGroupPhotoKeysRef.current.set(mappedFallback.groupId, [key]);
            return [mappedFallback];
          }

          return outcome.groups.map((g: any, subIdx: number) => {
            const globalIdx = baseGroupIndex + photoIdx + subIdx;
            const rawLabel = String(g.groupNumber || '').trim();
            const cleanGroupNum =
              outcome.groups.length === 1 && (!rawLabel || /^1조$/.test(rawLabel))
                ? `${baseGroupIndex + photoIdx + 1}조`
                : rawLabel || `${baseGroupIndex + photoIdx + 1}조`;
            const mapped = mapServerGroupToClientGroup({ ...g, groupNumber: cleanGroupNum }, globalIdx, thumbUrl);
            savedGroupPhotoKeysRef.current.set(mapped.groupId, [key]);
            return mapped;
          });
        })
      );

      // 서로 다른 팀 사진이 동일 조 번호(기본값 1조 또는 중복 오판독 번호)로 충돌하지 않도록 고유 번호 보장
      const usedGroupLabels = new Set(groups.map((eg) => eg.groupNumber.trim()).filter(Boolean));
      const allParsedGroups: QuickScoreGroup[] = perPhotoGroupLists.flat().map((pg) => {
        let candidateLabel = (pg.groupNumber || '').trim();
        if (!candidateLabel || usedGroupLabels.has(candidateLabel)) {
          let seq = 1;
          while (usedGroupLabels.has(`${seq}조`)) seq += 1;
          candidateLabel = `${seq}조`;
        }
        usedGroupLabels.add(candidateLabel);
        return candidateLabel === pg.groupNumber ? pg : { ...pg, groupNumber: candidateLabel };
      });

      if (allParsedGroups.length > 0) {
        if (
          (!courseName || courseName === '파크골프장') &&
          allParsedGroups[0].courseName &&
          allParsedGroups[0].courseName !== '파크골프장'
        ) {
          setCourseName(allParsedGroups[0].courseName);
        }

        const rosterPriorityRes = applyClubRosterPriorityToGroups(allParsedGroups, groups, activeRosterClub);
        const mergeResult = mergeSameRosterOcrGroups(groups, rosterPriorityRes.groups, selectedCourses);

        // 병합된 조 포함 각 조의 원본 이미지 키 목록을 안전하게 보존 (다음 배치와 Stage-1 중복 대조용)
        mergeResult.groups.forEach((mg) => {
          const collected = new Set<string>(savedGroupPhotoKeysRef.current.get(mg.groupId) || []);
          const urls = mg.imageUrls && mg.imageUrls.length > 0 ? mg.imageUrls : mg.imageUrl ? [mg.imageUrl] : [];
          urls.forEach((u) => {
            const matchedKey = thumbToPhotoKeyMap.get(u);
            if (matchedKey) collected.add(matchedKey);
          });
          if (collected.size > 0) {
            savedGroupPhotoKeysRef.current.set(mg.groupId, Array.from(collected));
          }
        });

        setGroups(mergeResult.groups);
        setActiveGroupIdx(Math.min(baseGroupIndex, Math.max(0, mergeResult.groups.length - 1)));
        setActivePhotoIndex(0);
        setStagedPhotos([]);
        clearPreOcrCache();
        setDupOverrideById({});
        setCheckpointDismissedAtCount(0);
        setRestoredDraftCount(0);
        void clearStagedPhotoDraft(stagedDraftScopeKey);

        const totalRecognizedPlayers = mergeResult.groups.reduce(
          (acc, mg) => acc + mg.players.filter((p) => p.name.trim()).length,
          0
        );

        const extraCourseGroups = mergeResult.groups.filter(
          (mg) => (mg.detectedCourses?.length || 0) > selectedCourses.length
        );
        const tallyPairGroups = mergeResult.groups.filter(
          (mg) => mg.writingStyle === 'TALLY_AND_ARABIC_PAIR' || mg.writingStyle === 'TALLY_ONLY'
        );
        const sparseMappedGroups = mergeResult.groups.filter((mg) => {
          const det = mg.detectedCourses || [];
          const allMatched = selectedCourses.every((tc) => det.includes(tc));
          return !allMatched && det.length === selectedCourses.length && det.some((d, idx) => d !== selectedCourses[idx]);
        });
        const infoMessages: string[] = [
          `📸 사진 ${submittedPhotoCount}장 판독 ➔ 총 ${mergeResult.groups.length}개 조 · ${totalRecognizedPlayers}명 확인 (자동 임시보관됨)`,
          ...(skippedDupCount > 0 ? [`중복 ${skippedDupCount}장 자동 제외`] : []),
          ...warnings.slice(0, 2),
        ];
        if (rosterPriorityRes.correctedPairs.length > 0 && activeRosterClub) {
          infoMessages.push(
            `🏛️ ${activeRosterClub.name} 회원명 우선 교정 ${rosterPriorityRes.correctedPairs.length}명 (${rosterPriorityRes.correctedPairs.slice(0, 4).join(', ')})`
          );
        }
        if (mergeResult.mergedSheetCount > 0) {
          infoMessages.push(
            `✨ 동일 선수 명단 사진 ${mergeResult.mergedSheetCount + 1}장을 같은 조로 자동 합체했습니다`
          );
        }
        if (tallyPairGroups.length > 0) {
          infoMessages.push(
            `✍️ 바를 정(正)자·숫자 쌍 자동 판독 완료 (${tallyPairGroups.length}개 조 · 중복 합산 차단)`
          );
        }
        if (sparseMappedGroups.length > 0) {
          const sampleDet = sparseMappedGroups[0].detectedCourses?.join('·') || '';
          infoMessages.push(
            `🪄 변칙 줄(${sampleDet}) 기록을 시합 [${selectedCourses.join('·')}코스]로 자동 정렬했습니다`
          );
        }
        if (extraCourseGroups.length > 0) {
          const sampleDet = extraCourseGroups[0].detectedCourses?.join('·') || '';
          infoMessages.push(
            `🎯 전체 판독 코스(${sampleDet}) 중 시합 지정 [${selectedCourses.join('·')}코스]만 자동 발췌·채점되었습니다`
          );
        }

        setStep('REVIEW');
        setShowBatchCheckpointPopup(false);
        if (stayInPhotoPopup) {
          const stayMsg = `💾 앞선 ${submittedPhotoCount}장 임시 저장 완료! (누적 총 ${mergeResult.groups.length}장 · 이어서 촬영하세요)`;
          setOcrNotice(stayMsg);
          onShowToast?.(stayMsg);
        } else {
          setOcrNotice(infoMessages.join(' · '));
          setInputPopupMode(null);
        }
      } else {
        setOcrNotice('판독 결과가 없습니다. 사진을 다시 촬영하거나 직접 입력해 주세요.');
      }
    } catch (err) {
      console.error('OCR call failed:', err);
      setOcrNotice('통신 오류로 AI 판독에 실패했습니다. 잠시 후 다시 시도하거나 직접 입력해 주세요.');
    } finally {
      setIsParsingOcr(false);
      setOcrProgress(null);
    }
  };

  // Sample 2-group traditional stroke demo (includes 1 intentional math error + 1 external guest + 1 unregistered member)
  const handleLoadSampleGroups = () => {
    const cName = courseName || club?.homeCourseName || '구미 옥성파크골프장';
    const sample1: QuickScoreGroup = {
      groupId: `grp_sample_1_${Date.now()}`,
      groupNumber: '1조',
      courseName: cName,
      date: heldDate,
      courses: ['A', 'B'],
      imageUrl: createSampleSvgPhoto('1조', cName, ['김대희', '박영숙', '오송', '최외부']),
      players: [
        {
          id: 'sp_1',
          name: '김대희',
          gender: 'M',
          isGuest: false,
          scores: { 1: 3, 2: 3, 3: 4, 4: 3, 5: 3, 6: 4, 7: 3, 8: 3, 9: 3, 10: 3, 11: 3, 12: 3, 13: 4, 14: 3, 15: 3, 16: 3, 17: 3, 18: 3 },
          reportedTotal: 57,
        },
        {
          id: 'sp_2',
          name: '박영숙',
          gender: 'F',
          isGuest: false,
          scores: { 1: 3, 2: 4, 3: 3, 4: 4, 5: 3, 6: 3, 7: 3, 8: 4, 9: 3, 10: 3, 11: 3, 12: 3, 13: 3, 14: 3, 15: 3, 16: 4, 17: 3, 18: 3 },
          reportedTotal: 60, // 의도적 2타 검산 오차 (실제 합계 58타 -> 총무 1초 검수 체험!)
        },
        {
          id: 'sp_3',
          name: '오송',
          gender: 'M',
          isGuest: false,
          scores: { 1: 4, 2: 3, 3: 3, 4: 3, 5: 4, 6: 3, 7: 3, 8: 3, 9: 4, 10: 3, 11: 4, 12: 3, 13: 3, 14: 3, 15: 3, 16: 3, 17: 3, 18: 3 },
          reportedTotal: 58,
        },
        {
          id: 'sp_4',
          name: '최외부',
          gender: 'M',
          isGuest: true, // 외부 손님(게스트) — 55타지만 공식 시상에서 자동 번외 구분!
          scores: { 1: 3, 2: 3, 3: 3, 4: 3, 5: 3, 6: 3, 7: 3, 8: 3, 9: 3, 10: 3, 11: 3, 12: 3, 13: 3, 14: 3, 15: 3, 16: 3, 17: 3, 18: 4 },
          reportedTotal: 55,
        },
      ],
    };

    const sample2: QuickScoreGroup = {
      groupId: `grp_sample_2_${Date.now()}`,
      groupNumber: '2조',
      courseName: cName,
      date: heldDate,
      courses: ['A', 'B'],
      imageUrl: createSampleSvgPhoto('2조', cName, ['이순신', '김귀연', '윤종율']),
      players: [
        {
          id: 'sp_5',
          name: '이순신',
          gender: 'M',
          isGuest: false,
          scores: { 1: 3, 2: 3, 3: 3, 4: 4, 5: 3, 6: 3, 7: 3, 8: 3, 9: 3, 10: 3, 11: 3, 12: 4, 13: 3, 14: 3, 15: 4, 16: 3, 17: 3, 18: 3 },
          reportedTotal: 57, // 김대희(후반 28타)와 57타 동타 -> 후반 29타로 백카운트 2위!
        },
        {
          id: 'sp_6',
          name: '김귀연',
          gender: 'F',
          isGuest: false,
          scores: { 1: 4, 2: 3, 3: 4, 4: 3, 5: 3, 6: 4, 7: 3, 8: 3, 9: 3, 10: 3, 11: 4, 12: 3, 13: 3, 14: 4, 15: 3, 16: 3, 17: 3, 18: 3 },
          reportedTotal: 59,
        },
        {
          id: 'sp_7',
          name: '윤종율',
          gender: 'M',
          isGuest: false,
          scores: { 1: 4, 2: 4, 3: 3, 4: 4, 5: 3, 6: 4, 7: 3, 8: 4, 9: 3, 10: 3, 11: 4, 12: 3, 13: 4, 14: 3, 15: 3, 16: 4, 17: 3, 18: 3 },
          reportedTotal: 62,
        },
      ],
    };

    if (isIndividual) {
      const selfName = ParkOnStorage.getUserDisplayName();
      const myName = selfName && selfName !== '플레이어' && selfName !== '파크골퍼' ? selfName : '김대희';
      const indSample: QuickScoreGroup = {
        ...sample1,
        groupNumber: '우리 조',
        players: sample1.players.map((pl, idx) =>
          idx === 0 ? { ...pl, name: myName } : { ...pl, isGuest: false }
        ),
      };
      setGroups([indSample]);
      setSelectedCourses(['A', 'B']);
      setActiveGroupIdx(0);
      setOcrNotice('✨ 4인(18홀) 종이 스코어카드 샘플을 불러왔습니다. 선수 이름이나 홀 타수 칸을 탭하면 수정 팝업이 열립니다!');
      setStep('REVIEW');
      return;
    }
    setGroups([sample1, sample2]);
    setSelectedCourses(['A', 'B']);
    setActiveGroupIdx(0);
    setOcrNotice('✨ 2개 조(7명) 샘플 스코어카드를 불러왔습니다. 선수 이름·홀 칸을 탭하면 수정 팝업이 열립니다!');
    setStep('REVIEW');
  };

  const ensureManualGroupAndAddPlayer = (name: string, gender: 'M' | 'F', isGuest: boolean, totalVal: number) => {
    const clean = name.trim();
    if (!clean) return;
    const newPlayer: QuickScorePlayer = {
      id: `mp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: clean,
      gender,
      isGuest,
      scores: {},
      reportedTotal: Math.max(9, totalVal || 60),
      useDirectTotal: true,
    };

    setGroups((prev) => {
      if (prev.length === 0) {
        return [
          {
            groupId: `grp_manual_${Date.now()}`,
            groupNumber: '1조',
            courseName: courseName || club?.homeCourseName || '파크골프장',
            date: heldDate,
            courses: selectedCourses,
            players: [newPlayer],
          },
        ];
      }
      const next = [...prev];
      const targetIdx = Math.min(activeGroupIdx, next.length - 1);
      next[targetIdx] = {
        ...next[targetIdx],
        players: [...next[targetIdx].players, newPlayer],
      };
      return next;
    });
  };

  const updatePlayer = (groupId: string, playerId: string, updater: (p: QuickScorePlayer) => QuickScorePlayer) => {
    setGroups((prev) =>
      prev.map((g) =>
        g.groupId !== groupId
          ? g
          : { ...g, players: g.players.map((p) => (p.id === playerId ? updater(p) : p)) }
      )
    );
  };

  const applyCoursePaperSubtotal = (
    group: QuickScoreGroup,
    playerId: string,
    courseCode: string,
    courseIdx: number,
    nextPaperVal: number
  ) => {
    const clamped = Math.max(9, Math.min(120, Math.round(nextPaperVal)));
    const rawK = group.projectedSourceCourses?.[courseIdx] || courseCode;
    updatePlayer(group.groupId, playerId, (p) => {
      const nextSubs: Record<string, number> = {
        ...(p.paperCourseTotals || {}),
        [courseCode]: clamped,
      };
      const nextAllSubs: Record<string, number> = {
        ...(p.allPaperCourseTotals || {}),
        [courseCode]: clamped,
        [rawK]: clamped,
      };
      const sumAllSubs = group.courses.reduce(
        (acc, cc) => acc + (Number(nextSubs[cc] || nextAllSubs[cc]) || 0),
        0
      );
      const allCoursesHaveSub =
        group.courses.length > 0 &&
        group.courses.every((cc) => Number(nextSubs[cc] || nextAllSubs[cc]) > 0);
      return {
        ...p,
        paperCourseTotals: nextSubs,
        allPaperCourseTotals: nextAllSubs,
        ...(allCoursesHaveSub
          ? { reportedTotal: sumAllSubs, rawPaperReportedTotal: sumAllSubs }
          : {}),
      };
    });
  };

  const deletePlayer = (groupId: string, playerId: string) => {
    setGroups((prev) =>
      prev.map((g) =>
        g.groupId !== groupId ? g : { ...g, players: g.players.filter((p) => p.id !== playerId) }
      )
    );
    if (editingPlayerCtx?.playerId === playerId) setEditingPlayerCtx(null);
  };

  const addPlayerToGroup = (groupId: string) => {
    const newP: QuickScorePlayer = {
      id: `qp_add_${Date.now()}`,
      name: '',
      gender: 'M',
      isGuest: false,
      scores: {},
      reportedTotal: 60,
      useDirectTotal: true,
    };
    setGroups((prev) =>
      prev.map((g) => (g.groupId !== groupId ? g : { ...g, players: [...g.players, newP] }))
    );
    setEditingPlayerCtx({ groupId, playerId: newP.id });
  };

  const addEmptyGroup = () => {
    const nextNum = groups.length + 1;
    const newG: QuickScoreGroup = {
      groupId: `grp_new_${Date.now()}`,
      groupNumber: `${nextNum}조`,
      courseName: courseName || club?.homeCourseName || '파크골프장',
      date: heldDate,
      courses: selectedCourses,
      players: [],
    };
    setGroups((prev) => [...prev, newG]);
    setActiveGroupIdx(groups.length);
  };

  const openGroupOriginalPhotoZoom = (grp: QuickScoreGroup, initialIdx = 0) => {
    const urls =
      Array.isArray(grp.imageUrls) && grp.imageUrls.length > 0
        ? grp.imageUrls.filter(Boolean)
        : grp.imageUrl
        ? [grp.imageUrl]
        : [];
    if (urls.length === 0) {
      onShowToast?.(`${grp.groupNumber} 원본 스코어카드 사진이 아직 없습니다.`);
      return;
    }
    const safeIdx = Math.min(Math.max(0, initialIdx), urls.length - 1);
    const playerNames = grp.players.map((p) => p.name.trim()).filter(Boolean);
    setZoomedPhotoGroupMeta({
      groupNumber: grp.groupNumber,
      playerNames,
      urls,
    });
    setZoomedPhotoUrl(urls[safeIdx]);
  };

  // 🖼️ [대표님 지시] 개인·클럽 각 조별 100% 공식 양식(1080×1440 풀 홀별 스코어보드) 이미지 생성!
  const handleDeleteGroup = (groupId: string) => {
    const target = groups.find((g) => g.groupId === groupId);
    if (!target) return;
    const ok = window.confirm(
      `[${target.groupNumber}] 스코어보드를 정말 삭제하시겠습니까?\n삭제하면 이 조에 포함된 선수(${target.players.length}명)도 순위 집계에서 즉시 제외됩니다.`
    );
    if (!ok) return;
    const nextGroups = groups.filter((g) => g.groupId !== groupId);
    savedGroupPhotoKeysRef.current.delete(groupId);
    setGroups(nextGroups);
    setActiveGroupIdx((prev) => Math.min(prev, Math.max(0, nextGroups.length - 1)));
    if (nextGroups.length === 0 && step === 'RANKING') {
      setStep('REVIEW');
    }
    onShowToast?.(`🗑️ [${target.groupNumber}] 스코어보드를 삭제했습니다.`);
  };

  const handleGenerateOfficialGroupCard = async (targetGroup?: QuickScoreGroup) => {
    const grp = targetGroup || groups[activeGroupIdx] || groups[0];
    if (!grp) return;
    setIsGeneratingCard(true);
    try {
      const res = await generateOfficialGroupScoreboardImage(
        { ...grp, courseName: courseName || grp.courseName, date: heldDate, courses: grp.courses?.length ? grp.courses : selectedCourses },
        { course: matchedCourseObj, isClubGroup: !isIndividual }
      );
      if (res?.dataUrl) {
        setCardPreviewTitle(
          isIndividual
            ? `⛳ ${courseName || grp.courseName} 공식 스코어보드`
            : `⛳ ${grp.groupNumber} 공식 스코어보드 (${courseName || grp.courseName})`
        );
        setGeneratedCardUrl(res.dataUrl);
        onShowToast?.(
          isIndividual
            ? '🏆 공식 스코어보드 이미지(1080×1440)가 생성되었습니다!'
            : `🏆 ${grp.groupNumber} 공식 스코어보드 이미지(1080×1440)가 생성되었습니다!`
        );
      }
    } catch (e) {
      console.error('Official group scoreboard image failed:', e);
      onShowToast?.('공식 스코어보드 이미지 생성 중 오류가 발생했습니다.');
    } finally {
      setIsGeneratingCard(false);
    }
  };

  // Generate 1080p Overall Club Podium Summary PNG (supports Stroke / New Perio / Foursome / Senior Divisions)
  const handleGenerate1080pCard = async () => {
    const isFoursomeMode = scoringMethod === 'FOURSOME';
    const modeLabel = isFoursomeMode
      ? foursomeSubMode === 'MATCH'
        ? '포섬(팀 홀매치)'
        : '포섬(팀 총타수)'
      : scoringMethod === 'NEW_PERIO'
      ? '신페리오(네트)'
      : '전통 스트로크';
    setCardPreviewTitle(`🏆 전체 ${modeLabel} 종합 순위표`);
    setIsGeneratingCard(true);
    try {
      const canvas = document.createElement('canvas');
      const W = 1080;
      const MAX_CARD_ROWS = 120;
      const flatSectionRows = rankingSections.flatMap((sec) => sec.rows);
      const countForHeight = isFoursomeMode ? foursomeRankings.length : flatSectionRows.length;
      const hasTruncatedRows = countForHeight > MAX_CARD_ROWS;
      const H = Math.max(
        1280,
        560 + Math.min(countForHeight, MAX_CARD_ROWS) * 58 + (hasTruncatedRows ? 180 : 140)
      );
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Rich emerald-gold background
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, '#064e3b');
      grad.addColorStop(0.28, '#047857');
      grad.addColorStop(1, '#f5f5f4');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      // Header Banner
      ctx.fillStyle = '#fef3c7';
      ctx.font = 'bold 28px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`PARKY APP · 파키 앱 공식 ${modeLabel} 결과표`, W / 2, 74);

      ctx.fillStyle = '#ffffff';
      ctx.font = '900 48px sans-serif';
      ctx.fillText(eventTitle || `${club?.name || '파키'} 시합 성적표`, W / 2, 140);

      ctx.fillStyle = '#d1fae5';
      ctx.font = 'bold 26px sans-serif';
      ctx.fillText(
        `📍 ${courseName}   |   📅 ${heldDate}   |   🏌️ ${
          isFoursomeMode ? `${foursomeRankings.length}팀(${totalPlayersCount}명)` : `${totalPlayersCount}명`
        } 참가 (${totalHolesCount}홀)`,
        W / 2,
        192
      );

      // Top 3 Podium Cards
      const podiumEntries = isFoursomeMode
        ? foursomeRankings.slice(0, 3).map((fr) => ({
            name: fr.teamName,
            scoreText:
              foursomeSubMode === 'MATCH'
                ? `승점 ${fr.matchPoints ?? 0}점 (${fr.totalStrokes}타)`
                : `${fr.totalStrokes}타 (${fr.parDiff === 0 ? 'E' : fr.parDiff > 0 ? `+${fr.parDiff}` : fr.parDiff})`,
          }))
        : allRankings
            .filter((r) => r.officialRank !== null && !r.isGraceWinner)
            .slice(0, 3)
            .map((r) => {
              const diffStr = r.parDiff === 0 ? 'E' : r.parDiff > 0 ? `+${r.parDiff}` : `${r.parDiff}`;
              return {
                name: r.player.name,
                scoreText:
                  scoringMethod === 'NEW_PERIO' && r.newPerioNetScore !== undefined
                    ? `네트 ${r.newPerioNetScore.toFixed(1)} (${r.grossStrokes}타)`
                    : `${r.totalStrokes}타 (${diffStr})`,
              };
            });
      const podiumColors = ['#f59e0b', '#94a3b8', '#d97706'];
      const podiumLabels = ['🏆 1위 우승', '🥈 2위 준우승', '🥉 3위'];
      podiumEntries.forEach((entry, idx) => {
        const cardW = 300;
        const gap = 30;
        const startX = (W - (cardW * podiumEntries.length + gap * (podiumEntries.length - 1))) / 2;
        const x = startX + idx * (cardW + gap);
        const y = 230;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.roundRect(x, y, cardW, 175, 22);
        ctx.fill();
        ctx.strokeStyle = podiumColors[idx];
        ctx.lineWidth = 5;
        ctx.stroke();

        ctx.fillStyle = podiumColors[idx];
        ctx.font = '900 26px sans-serif';
        ctx.fillText(podiumLabels[idx], x + cardW / 2, y + 48);

        ctx.fillStyle = '#1c1917';
        ctx.font = '900 32px sans-serif';
        ctx.fillText(entry.name, x + cardW / 2, y + 104);

        ctx.fillStyle = '#047857';
        ctx.font = '900 26px sans-serif';
        ctx.fillText(entry.scoreText, x + cardW / 2, y + 150);
      });

      // Ranking Table Card
      const tableY = 435;
      const tableH = H - tableY - 95;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(48, tableY, W - 96, tableH, 26);
      ctx.fill();

      // Table Header
      ctx.fillStyle = '#065f46';
      ctx.beginPath();
      ctx.roundRect(48, tableY, W - 96, 62, [26, 26, 0, 0]);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 24px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('순위', 88, tableY + 40);
      ctx.fillText(isFoursomeMode ? '팀명' : '성명', 245, tableY + 40);
      ctx.fillText(isFoursomeMode ? '조 / 클럽' : '조 / 구분', 500, tableY + 40);
      ctx.textAlign = 'right';
      ctx.fillText(scoringMethod === 'NEW_PERIO' ? '네트(실타)' : '최종 성적', 825, tableY + 40);
      ctx.fillText('후반(백카운트)', 995, tableY + 40);

      if (isFoursomeMode) {
        foursomeRankings.slice(0, MAX_CARD_ROWS).forEach((fr, i) => {
          const ry = tableY + 62 + i * 56;
          if (i % 2 === 1) {
            ctx.fillStyle = '#f8fafc';
            ctx.fillRect(52, ry, W - 104, 56);
          }
          ctx.textAlign = 'left';
          ctx.fillStyle = fr.officialRank === 1 ? '#b45309' : '#1c1917';
          ctx.font = fr.officialRank && fr.officialRank <= 3 ? '900 24px sans-serif' : 'bold 22px sans-serif';
          ctx.fillText(fr.displayRankLabel, 88, ry + 37);
          ctx.fillText(fr.teamName, 245, ry + 37);
          ctx.fillStyle = '#57534e';
          ctx.font = 'bold 21px sans-serif';
          ctx.fillText(`${fr.groupNumber}${fr.clubName ? ` · ${fr.clubName}` : ''}`, 500, ry + 37);
          ctx.textAlign = 'right';
          ctx.fillStyle = '#065f46';
          ctx.font = '900 24px sans-serif';
          ctx.fillText(
            foursomeSubMode === 'MATCH'
              ? `${fr.matchPoints ?? 0}점 (${fr.totalStrokes}타)`
              : `${fr.totalStrokes}타`,
            825,
            ry + 37
          );
          ctx.fillStyle = '#64748b';
          ctx.font = 'bold 22px sans-serif';
          ctx.fillText(`${fr.backCourseScore}타`, 995, ry + 37);
        });
      } else {
        flatSectionRows.slice(0, MAX_CARD_ROWS).forEach((row, i) => {
          const ry = tableY + 62 + i * 56;
          if (i % 2 === 1) {
            ctx.fillStyle = '#f8fafc';
            ctx.fillRect(52, ry, W - 104, 56);
          }
          ctx.textAlign = 'left';
          ctx.fillStyle = row.officialRank === 1 ? '#b45309' : row.player.isGuest ? '#78716c' : '#1c1917';
          ctx.font = row.officialRank && row.officialRank <= 3 ? '900 25px sans-serif' : 'bold 23px sans-serif';
          ctx.fillText(row.displayRankLabel, 88, ry + 37);

          const nameLabel = row.player.isGuest ? `${row.player.name} [게스트]` : row.player.name;
          ctx.fillText(nameLabel, 245, ry + 37);

          ctx.fillStyle = '#57534e';
          ctx.font = 'bold 21px sans-serif';
          ctx.fillText(`${row.groupNumber} · ${row.player.gender === 'F' ? '여자' : '남자'}`, 500, ry + 37);

          ctx.textAlign = 'right';
          ctx.fillStyle = '#065f46';
          ctx.font = '900 25px sans-serif';
          ctx.fillText(
            scoringMethod === 'NEW_PERIO' && row.newPerioNetScore !== undefined
              ? `${row.newPerioNetScore.toFixed(1)} (${row.grossStrokes}타)`
              : `${row.totalStrokes}타`,
            825,
            ry + 37
          );

          ctx.fillStyle = '#64748b';
          ctx.font = 'bold 22px sans-serif';
          ctx.fillText(`${row.backCourseScore}타`, 995, ry + 37);
        });
      }

      // Footer watermark
      if (hasTruncatedRows) {
        ctx.textAlign = 'center';
        ctx.fillStyle = '#78716c';
        ctx.font = 'bold 20px sans-serif';
        ctx.fillText(
          `※ 상위 ${MAX_CARD_ROWS}명 표시 (총 ${countForHeight}명 전체 순위는 파키 앱에서 확인)`,
          W / 2,
          H - 72
        );
      }
      ctx.textAlign = 'center';
      ctx.fillStyle = '#44403c';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText(
        `파키 앱 (PARKY APP) · ${modeLabel} 공식 집계 (${useBackcount ? '백카운트 적용' : '동타 공동순위'})`,
        W / 2,
        H - 36
      );

      const url = canvas.toDataURL('image/png');
      setGeneratedCardUrl(url);
      onShowToast?.(`🏆 1080p 공식 ${modeLabel} 결과표 이미지가 생성되었습니다!`);
    } catch (e) {
      console.error('Card generation failed:', e);
      onShowToast?.('결과표 이미지 생성 중 오류가 발생했습니다.');
    } finally {
      setIsGeneratingCard(false);
    }
  };

  const triggerDownload = (dataUrl: string, filename: string) => {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleCopyKakaoText = async () => {
    const modeLabel =
      scoringMethod === 'FOURSOME'
        ? foursomeSubMode === 'MATCH'
          ? '포섬(홀매치)'
          : '포섬(총타수)'
        : scoringMethod === 'NEW_PERIO'
        ? '신페리오(네트)'
        : '전통 스트로크';
    const lines: string[] = [];
    lines.push(`⛳ [${eventTitle || (club?.name || '나의 라운드')}] ${modeLabel} 최종 순위`);
    lines.push(`📍 구장: ${courseName} (${selectedCourses.join('·')}코스 · ${totalHolesCount}홀)`);
    lines.push(
      `📅 일자: ${heldDate} · 참가 ${
        scoringMethod === 'FOURSOME' ? `${foursomeRankings.length}팀(${totalPlayersCount}명)` : `${totalPlayersCount}명`
      }`
    );
    if (useBackcount) lines.push(`📏 동타 처리: 백카운트(후반 코스 저타수 우선)`);
    lines.push('');

    if (scoringMethod === 'FOURSOME') {
      if (foursomeSubMode === 'MATCH' && clubMatchStandings.length > 0) {
        lines.push('🏟️ [클럽 대항전 종합 승점]');
        clubMatchStandings.forEach((cs, idx) => {
          lines.push(
            `${idx + 1}위 ${cs.clubName} — 승점 ${cs.totalPoints}점 (${cs.wins}승 ${cs.draws}무 ${cs.losses}패 · 합계 ${cs.totalStrokes}타)`
          );
        });
        lines.push('');
      }
      lines.push(`👥 [포섬 팀 순위 (${foursomeRankings.length}팀)]`);
      foursomeRankings.forEach((fr) => {
        const clubTag = fr.clubName ? ` [${fr.clubName}]` : '';
        if (foursomeSubMode === 'MATCH') {
          lines.push(
            `${fr.displayRankLabel} ${fr.teamName}${clubTag} — 승점 ${fr.matchPoints ?? 0}점 (${fr.matchResultBadge || ''} · ${fr.totalStrokes}타)`
          );
        } else {
          const diff = fr.parDiff === 0 ? 'E' : fr.parDiff > 0 ? `+${fr.parDiff}` : `${fr.parDiff}`;
          lines.push(`${fr.displayRankLabel} ${fr.teamName}${clubTag} — ${fr.totalStrokes}타 (${diff})`);
        }
      });
      lines.push('');
    } else {
      const formatList = (rows: RankedStrokeRow[], heading?: string) => {
        if (heading) lines.push(heading);
        rows.forEach((r) => {
          const diff = r.parDiff === 0 ? 'E' : r.parDiff > 0 ? `+${r.parDiff}` : `${r.parDiff}`;
          const badge = r.prizeLabel ? ` ${r.prizeLabel}` : '';
          const guestTag = r.player.isGuest ? ' [게스트]' : '';
          const scoreDesc =
            scoringMethod === 'NEW_PERIO' && r.newPerioNetScore !== undefined
              ? `네트 ${r.newPerioNetScore.toFixed(1)}점 (실타 ${r.grossStrokes ?? r.totalStrokes}타 · HD ${(r.newPerioHandicap ?? 0).toFixed(1)})`
              : `${r.totalStrokes}타 (${diff})`;
          lines.push(`${r.displayRankLabel} ${r.player.name}${guestTag} — ${scoreDesc}${badge}`);
        });
        lines.push('');
      };

      rankingSections.forEach((sec) => {
        formatList(sec.rows, `[${sec.title}]`);
      });
    }
    lines.push('✨ 파키 앱 (PARKY APP)으로 1초 집계됨');

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedSummary(true);
      onShowToast?.('📋 카톡·밴드용 순위표 텍스트가 복사되었습니다!');
      setTimeout(() => setCopiedSummary(false), 2500);
    } catch {
      onShowToast?.('클립보드 복사에 실패했습니다.');
    }
  };

  const handleSaveToClubChronicle = () => {
    if (!club) return;
    const isFoursomeMode = scoringMethod === 'FOURSOME' && foursomeRankings.length > 0;
    const officialTop = allRankings.filter((r) => r.officialRank !== null && !r.isGraceWinner);
    const winner = officialTop[0] || allRankings[0];
    if (!winner && !isFoursomeMode) {
      onShowToast?.('저장할 선수 기록이 없습니다.');
      return;
    }

    const scorecardPhotos = groups
      .filter((g) => Boolean(g.imageUrl))
      .map((g) => ({ groupNumber: g.groupNumber, imageUrl: g.imageUrl! }));

    const cid = activeChronicleId || `quick_stroke_${Date.now()}`;
    if (!activeChronicleId) setActiveChronicleId(cid);

    const chronicle: ClubChronicleTournament = {
      id: cid,
      clubId: club.id,
      clubName: (club?.name || '나의 라운드'),
      title: eventTitle || `${club?.name || '파키'} 스트로크 시합`,
      heldAt: heldDate,
      courseId: club?.homeCourseId || 'course_custom',
      courseName: courseName || club?.homeCourseName || '파크골프장',
      totalHoles: totalHolesCount,
      gameMode:
        scoringMethod === 'FOURSOME'
          ? 'FOURSOME'
          : scoringMethod === 'NEW_PERIO'
          ? '신페리오'
          : '전통 스트로크',
      totalParticipants: totalPlayersCount,
      winnerName: isFoursomeMode ? foursomeRankings[0].teamName : winner.player.name,
      winnerScore: isFoursomeMode ? foursomeRankings[0].totalStrokes : winner.totalStrokes,
      runnerUpName: isFoursomeMode ? foursomeRankings[1]?.teamName : officialTop[1]?.player.name,
      runnerUpScore: isFoursomeMode ? foursomeRankings[1]?.totalStrokes : officialTop[1]?.totalStrokes,
      thirdPlaceName: isFoursomeMode ? foursomeRankings[2]?.teamName : officialTop[2]?.player.name,
      thirdPlaceScore: isFoursomeMode ? foursomeRankings[2]?.totalStrokes : officialTop[2]?.totalStrokes,
      medalistName: isFoursomeMode ? foursomeRankings[0]?.teamName : allRankings[0]?.player.name,
      medalistScore: isFoursomeMode ? foursomeRankings[0]?.totalStrokes : allRankings[0]?.totalStrokes,
      awardCardUrl: generatedCardUrl || initialChronicle?.awardCardUrl || undefined,
      groupPhotoUrl: initialChronicle?.groupPhotoUrl || undefined,
      eventPhotos: initialChronicle?.eventPhotos || undefined,
      accountingItems: initialChronicle?.accountingItems || undefined,
      magazineStory: initialChronicle?.magazineStory || undefined,
      scorecardPhotos: scorecardPhotos.length > 0 ? scorecardPhotos : initialChronicle?.scorecardPhotos,
      quickScoreGroups: groups,
      quickScoreSettings: {
        scoringMethod,
        foursomeSubMode,
        foursomeSeniorTieBreak,
        newPerioMode,
        newPerioHiddenHoles,
        divisionMode,
        seniorAgeThreshold,
        useBackcount,
        tieRule,
        playoffResolution,
        excludeGuestsFromAwards,
        graceWinnerName,
        selectedCourses,
      },
      rankings: allRankings.map((r, i) => ({
        rank: r.officialRank ?? i + 1,
        playerId: r.player.id,
        playerName: r.player.name,
        groupNumber: parseInt(r.groupNumber.replace(/\D/g, ''), 10) || 1,
        totalStrokes: r.totalStrokes,
        parDiff: r.parDiff,
        isWinner: r.officialRank === 1,
        isGuest: r.player.isGuest,
        gender: r.player.gender,
        awards: r.prizeLabel ? [r.prizeLabel] : undefined,
      })),
      notes: `${scoringMethod === 'NEW_PERIO' ? '신페리오(네트)' : '전통 스트로크'} 자동 집계 (${
        useBackcount ? '백카운트 적용' : '공동순위'
      } · ${excludeGuestsFromAwards ? '게스트 시상 제외' : '게스트 포함'})`,
      rosterSynced: ClubStorage.isCurrentUserClubExecutive(club),
      archivedAt: new Date().toISOString(),
    };

    let updatedClub = ClubStorage.saveQuickStrokeTournamentChronicle(club.id, chronicle);
    let addedProvisional = 0;

    if (
      autoRegisterProvisional &&
      unregisteredRegularPlayers.length > 0 &&
      ClubStorage.isCurrentUserClubExecutive(club)
    ) {
      const regRes = ClubStorage.registerProvisionalMembers(club.id, unregisteredRegularPlayers);
      if (regRes.club) {
        updatedClub = regRes.club;
        addedProvisional = regRes.addedCount;
      }
    }

    if (updatedClub && onClubUpdated) {
      onClubUpdated(updatedClub);
    }

    const msg =
      addedProvisional > 0
        ? `✅ 클럽 연대기 & 원본 사진 저장 완료! 신규 정회원 ${addedProvisional}명 가등록됨 (회원관리에서 전화번호 입력 시 최종 확정)`
        : `✅ 클럽 영구 연대기 및 조별 원본 스코어카드 저장 완료!`;
    setSavedArchiveMsg(msg);
    onShowToast?.(msg);
  };

  const activeGroup = groups[Math.min(activeGroupIdx, Math.max(0, groups.length - 1))] || null;

  return (
    <div
      data-testid="club-quick-scoring-modal"
      className="fixed inset-0 z-[95] bg-black/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 animate-fadeIn"
    >
      <div className="bg-white w-full max-w-2xl max-h-[94vh] rounded-3xl shadow-2xl border-2 border-emerald-500 overflow-hidden flex flex-col">
        {/* Header (← 이전 & ✕ 모두 항상 직전 단계/목록으로 1단계씩 복귀!) */}
        <div className="px-4 py-3 bg-gradient-to-r from-emerald-900 via-emerald-800 to-teal-800 text-white flex items-center justify-between gap-2 shrink-0">
          {step !== 'INPUT' && (
            <button
              type="button"
              data-testid="btn-quick-scoring-header-back"
              onClick={handleHeaderBackOrClose}
              className="px-2.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-black cursor-pointer shrink-0 transition"
            >
              {step === 'RANKING' && !isIndividual && rankingSubView !== baseRankingSubView
                ? baseRankingSubView === 'OVERALL'
                  ? '← 전체 순위'
                  : '← 조별 보드'
                : enteredFromHistory || (Boolean(initialChronicle) && step === 'RANKING')
                ? '← 목록'
                : '← 이전'}
            </button>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <Camera className="w-4 h-4 text-amber-300 shrink-0" />
              <h3 className="font-black text-sm sm:text-base truncate">
                {isIndividual
                  ? '종이 스코어카드 사진 판독 · 연대기 등록'
                  : isOpenTournament
                  ? '이미지로 시합 성적 · 등수 바로 정리'
                  : '사진 판독 · 전통 스트로크 빠른 등수 계산기'}
              </h3>
            </div>
            <p className="text-[11px] text-emerald-200 font-bold truncate">
              {isIndividual
                ? '사진 촬영으로 사후 연대기 자동 등록 · 공식 스코어보드 저장'
                : isOpenTournament
                ? '클럽 개설 없이 여러 조 스코어카드 촬영 ➔ 백카운트 전체 등수표 즉시 완성'
                : `${club?.name || '클럽'} · 공고 없이 바로 채점 · 조별 공식 스코어보드 저장`}
            </p>
          </div>
          <button
            type="button"
            data-testid="btn-quick-scoring-header-close"
            onClick={handleHeaderBackOrClose}
            aria-label={step === 'INPUT' ? '닫기' : '이전 화면으로'}
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer shrink-0 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div ref={bodyScrollRef} className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-3.5 overscroll-contain">
          {/* ================================================================= */}
          {/* STEP 1: 촬영 / 빠른 입력                                            */}
          {/* ================================================================= */}
          {step === 'INPUT' && (
            <div className="space-y-3.5">
              {/* 시합 제목 / 구장 / 코스 선택 */}
              <div className="bg-stone-50 border border-stone-200 rounded-2xl p-3 space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <div className="flex items-center justify-between mb-1 gap-1">
                      <label className="text-[11px] font-black text-stone-700">시합/모임 제목</label>
                      {isOpenTournament && groups.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const m = new Date().getMonth() + 1;
                            setActiveChronicleId(`open_tourney_${Date.now()}`);
                            setEventTitle(
                              courseName && courseName !== '파크골프장'
                                ? `${courseName} 성적표`
                                : `${m}월 파크골프 시합 성적표`
                            );
                            setGroups([]);
                            setStagedPhotos([]);
                            clearPreOcrCache();
                            setDupOverrideById({});
                            setCheckpointDismissedAtCount(0);
                            setRestoredDraftCount(0);
                            setShowBatchCheckpointPopup(false);
                            savedGroupPhotoKeysRef.current.clear();
                            void clearStagedPhotoDraft(stagedDraftScopeKey);
                            setAutoSavedAt('');
                            setIsResultConfirmed(false);
                            setEnteredFromHistory(false);
                          }}
                          className="px-2 py-0.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-300 text-[10px] font-black text-indigo-800 cursor-pointer shrink-0"
                        >
                          + 새 시합 새로 시작
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      value={eventTitle}
                      onChange={(e) => setEventTitle(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-xs font-bold text-stone-900"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1 gap-1">
                      <label className="text-[11px] font-black text-stone-700">구장 선택 · 일자</label>
                      <button
                        type="button"
                        data-testid="btn-quick-scoring-select-course"
                        onClick={() => setShowCourseSearchPopup(true)}
                        className="px-2 py-0.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[10.5px] font-black flex items-center gap-1 cursor-pointer transition active:scale-95 shrink-0"
                      >
                        <Search className="w-3 h-3 text-amber-300" />
                        <span>전국 구장 선택</span>
                      </button>
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        data-testid="input-quick-scoring-course-name"
                        value={courseName}
                        onChange={(e) => {
                          setSelectedCourseId('');
                          setCourseName(e.target.value);
                        }}
                        placeholder="구장명 입력 또는 우측 [구장 선택]"
                        className="flex-1 min-w-0 px-2.5 py-2 bg-white border border-stone-300 rounded-xl text-xs font-bold text-stone-900"
                      />
                      <input
                        type="date"
                        value={heldDate}
                        onChange={(e) => setHeldDate(e.target.value)}
                        className="w-[124px] px-2 py-2 bg-white border border-stone-300 rounded-xl text-[11px] font-bold text-stone-900 shrink-0"
                      />
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-1 text-[10.5px] font-bold">
                      {matchedCourseObj ? (
                        <span
                          data-testid="quick-scoring-matched-course-info"
                          className="text-emerald-800 flex items-center gap-1 truncate"
                        >
                          <span>{sportMode === 'GOLF' || matchedCourseObj.sportType === 'GOLF' ? '🏌️' : '⛳'}</span>
                          <span className="truncate">
                            {matchedCourseObj.region ? `${matchedCourseObj.region} · ` : ''}
                            {matchedCourseObj.name} ({(matchedCourseObj.totalCourses || availableCourseLetters.length) * 9}홀 ·{' '}
                            {sportMode === 'GOLF' || matchedCourseObj.sportType === 'GOLF'
                              ? 'OUT / IN'
                              : availableCourseLetters.length === 1
                              ? 'A코스'
                              : `${availableCourseLetters[0]}~${availableCourseLetters[availableCourseLetters.length - 1]}코스`})
                          </span>
                        </span>
                      ) : (
                        <span className="text-stone-500">
                          💡 [전국 구장 선택]을 누르면 구장별 실제 보유 코스가 자동 적용됩니다
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between flex-wrap gap-2 pt-1 border-t border-stone-200/80">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[11px] font-black text-stone-800">
                      시합 적용 코스:{' '}
                      <span className="text-emerald-800">
                        {sportMode === 'GOLF' || matchedCourseObj?.sportType === 'GOLF'
                          ? selectedCourses.map((l) => (l === 'A' ? 'OUT' : l === 'B' ? 'IN' : `${l}코스`)).join('·')
                          : `${selectedCourses.join('·')}코스`}
                      </span>{' '}
                      ({totalHolesCount}홀 · 기준 Par {standardPar})
                    </span>
                    {availableCourseLetters.length >= 3 && selectedCourses.length > 1 && (
                      <button
                        type="button"
                        data-testid="btn-quick-course-reset-single"
                        onClick={() => {
                          const first = [selectedCourses[selectedCourses.length - 1] || availableCourseLetters[0]];
                          setSelectedCourses(first);
                          setGroups((gPrev) => gPrev.map((g) => projectGroupToTargetCourses(g, first)));
                        }}
                        className="px-1.5 py-0.5 rounded bg-stone-200/80 hover:bg-stone-300 text-[10px] font-bold text-stone-700 cursor-pointer"
                        title="선택 초기화 후 원하는 순서(예: F ➔ G)로 터치"
                      >
                        다시 선택
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5" data-testid="quick-scoring-course-letter-buttons">
                    {availableCourseLetters.map((letter) => {
                      const orderIdx = selectedCourses.indexOf(letter);
                      const active = orderIdx !== -1;
                      return (
                        <button
                          key={letter}
                          type="button"
                          data-testid={`btn-quick-course-${letter}`}
                          onClick={() => {
                            setSelectedCourses((prev) => {
                              const next = prev.includes(letter)
                                ? prev.length > 1
                                  ? prev.filter((c) => c !== letter)
                                  : prev
                                : [...prev, letter];
                              setGroups((gPrev) =>
                                gPrev.map((g) => projectGroupToTargetCourses(g, next))
                              );
                              return next;
                            });
                          }}
                          className={`px-2.5 py-1 rounded-lg text-xs font-black border cursor-pointer transition whitespace-nowrap ${
                            active
                              ? 'bg-emerald-700 text-white border-emerald-700 shadow-2xs'
                              : 'bg-white text-stone-600 border-stone-300 hover:border-emerald-400'
                          }`}
                        >
                          {sportMode === 'GOLF' || matchedCourseObj?.sportType === 'GOLF'
                            ? letter === 'A'
                              ? 'OUT'
                              : letter === 'B'
                              ? 'IN'
                              : `${letter}코스`
                            : `${letter}코스`}
                          {active ? (selectedCourses.length > 1 ? ` ${orderIdx + 1}` : ' ✓') : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* 🎯 [단계별 팝업 UX] 구장·코스 선택 후 버튼 클릭 시 전용 팝업창 오픈 */}
              <div className="space-y-2.5 pt-0.5">
                <div className="text-[11px] font-black text-stone-600 px-1">
                  {isOpenTournament
                    ? '구장·코스를 확인한 뒤 아래 메뉴를 선택하세요 (클릭 시 전용 팝업창 열림)'
                    : '구장·코스를 확인한 뒤 입력 방식을 선택하세요 (클릭 시 전용 창 열림)'}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    data-testid="btn-open-photo-input-popup"
                    onClick={() => {
                      // 시합 성적 정리 메인 메뉴에서 [스코어카드 사진 판독]을 새로 열 때는 이전 보관 시합과 섞이지 않도록 새 시합 세션으로 시작
                      if (isOpenTournament && groups.length > 0 && stagedPhotos.length === 0) {
                        const m = new Date().getMonth() + 1;
                        setActiveChronicleId(`open_tourney_${Date.now()}`);
                        setEventTitle(
                          courseName && courseName !== '파크골프장'
                            ? `${courseName} 성적표`
                            : `${m}월 파크골프 시합 성적표`
                        );
                        setGroups([]);
                        savedGroupPhotoKeysRef.current.clear();
                        setAutoSavedAt('');
                        setIsResultConfirmed(false);
                        setEnteredFromHistory(false);
                      }
                      if (club || isIndividual || myJoinedClubs.length === 0) {
                        setOcrRosterMode(club ? 'CLUB' : 'GENERAL');
                        setInputPopupMode('PHOTO');
                      } else {
                        setInputPopupMode('PHOTO_SCOPE');
                      }
                    }}
                    className="w-full p-3.5 rounded-2xl bg-gradient-to-r from-emerald-700 via-emerald-800 to-teal-800 hover:from-emerald-600 hover:to-teal-700 text-white shadow-md border-2 border-emerald-500/60 flex items-center justify-between gap-2 cursor-pointer active:scale-[0.98] transition text-left"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-10 h-10 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                        <Camera className="w-5 h-5 text-amber-300" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-black truncate">📸 스코어카드 사진 판독</div>
                        <div className="text-[11px] font-bold text-emerald-100 truncate">
                          {stagedPhotos.length > 0
                            ? `대기 중인 사진 ${stagedPhotos.length}장 이어서 판독`
                            : '스캔 촬영 · 갤러리 선택'}
                        </div>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-xl bg-amber-400 text-stone-950 text-[11px] font-black shrink-0 shadow-xs">
                      열기 ▶
                    </span>
                  </button>

                  {isOpenTournament ? (
                    <button
                      type="button"
                      data-testid="btn-open-past-tournament-history-popup"
                      onClick={() => {
                        loadOpenTournamentRecordsAsync()
                          .then((recs) => setOpenTournamentHistory(recs))
                          .catch(() => setOpenTournamentHistory(loadOpenTournamentRecordsSync()));
                        setShowPastHistoryPopup(true);
                      }}
                      className="w-full p-3.5 rounded-2xl bg-white hover:bg-indigo-50/70 text-stone-900 shadow-xs border-2 border-indigo-300 hover:border-indigo-500 flex items-center justify-between gap-2 cursor-pointer active:scale-[0.98] transition text-left"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-200 flex items-center justify-center shrink-0 text-lg">
                          📂
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-black text-indigo-950 truncate">
                            최근 정리한 시합 성적 다시 보기
                          </div>
                          <div className="text-[11px] font-bold text-stone-500 truncate">
                            {(() => {
                              if (openTournamentHistory.length === 0) return '집계 중인 작업 · 지난 시합 성적 확인';
                              const draftCnt = openTournamentHistory.filter(
                                (r) => r.quickScoreSettings?.recordStatus === 'DRAFT'
                              ).length;
                              const doneCnt = openTournamentHistory.length - draftCnt;
                              if (draftCnt > 0) {
                                return `⏳ 집계 중 ${draftCnt}건 · ✅ 완료 ${doneCnt}건 (눌러서 이어서 작업)`;
                              }
                              return `✅ 집계 완료 ${openTournamentHistory.length}건 자동 보관 중`;
                            })()}
                          </div>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-xl bg-indigo-700 text-white text-[11px] font-black shrink-0 shadow-xs">
                        열기 ▶
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      data-testid="btn-open-manual-input-popup"
                      onClick={() => setInputPopupMode('MANUAL')}
                      className="w-full p-3.5 rounded-2xl bg-white hover:bg-emerald-50/70 text-stone-900 shadow-xs border-2 border-stone-300 hover:border-emerald-500 flex items-center justify-between gap-2 cursor-pointer active:scale-[0.98] transition text-left"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
                          <Edit3 className="w-5 h-5 text-emerald-700" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-black truncate">✏️ 사진 없이 타수 입력</div>
                          <div className="text-[11px] font-bold text-stone-500 truncate">
                            {totalPlayersCount > 0
                              ? `현재 ${totalPlayersCount}명 입력됨 · 추가 입력`
                              : '이름 · 최종 타수 직접 추가'}
                          </div>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-xl bg-stone-900 text-white text-[11px] font-black shrink-0">
                        열기 ▶
                      </span>
                    </button>
                  )}
                </div>

                {ocrNotice && (
                  <div className="p-2.5 bg-amber-50 border border-amber-300 rounded-xl text-xs font-bold text-amber-950 text-left">
                    {ocrNotice}
                  </div>
                )}

                {/* 시합 성적 정리(isOpenTournament)는 [최근 정리한 시합 성적 다시 보기] 팝업에서 집계 중/완료 기록으로 바로 복귀하므로 하단 중복 버튼 숨김 */}
                {!isOpenTournament && totalPlayersCount > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setStep('REVIEW')}
                      className="w-full py-3 bg-emerald-100 hover:bg-emerald-200 text-emerald-950 font-black text-xs sm:text-sm rounded-2xl border border-emerald-400 shadow-2xs cursor-pointer"
                    >
                      ✏️ 입력된 {totalPlayersCount}명 점수 확인 · 수정하기 ▶
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!isIndividual) {
                          setBaseRankingSubView('OVERALL');
                          setRankingSubView('OVERALL');
                        }
                        setStep('RANKING');
                      }}
                      className="w-full py-3 bg-amber-400 hover:bg-amber-300 text-stone-950 font-black text-xs sm:text-sm rounded-2xl shadow-sm border border-amber-500 cursor-pointer"
                    >
                      🏆 결과 보기 ({totalPlayersCount}명 등수) ▶
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* STEP 2: 1초 검수 & 이름/타수/게스트 수정                            */}
          {/* ================================================================= */}
          {step === 'REVIEW' && (
            <div className="space-y-3">
              {ocrNotice && (
                <div className="p-2.5 bg-amber-50 border border-amber-300 rounded-xl text-xs font-bold text-amber-950">
                  {ocrNotice}
                </div>
              )}

              {/* 🚦 다중 조(예: 5개 팀) 일괄 업로드 시 전체 점검 요약 신호등 */}
              {groups.length > 1 && (() => {
                const groupErrStats = groups.map((g) => {
                  const gCourses = g.courses?.length ? g.courses : selectedCourses;
                  const badCnt = g.players.filter((p) => checkScoreboardPlayerMismatch(p, gCourses).hasMismatch).length;
                  return { groupNumber: g.groupNumber, badCnt };
                });
                const badGroups = groupErrStats.filter((x) => x.badCnt > 0);
                const totalBadPlayers = badGroups.reduce((s, x) => s + x.badCnt, 0);
                return badGroups.length > 0 ? (
                  <div
                    data-testid="all-groups-mismatch-summary"
                    className="px-3 py-2 bg-yellow-200 border-2 border-amber-500 rounded-xl text-xs font-black text-stone-950 flex items-center justify-between gap-2"
                  >
                    <span>
                      ⚠️ 전체 {groups.length}개 팀 중 <strong>{badGroups.length}개 팀({totalBadPlayers}명)</strong> 합계 점검 필요! (노란 탭 확인)
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-stone-950 text-amber-300 text-[10.5px] shrink-0">
                      {badGroups.map((b) => b.groupNumber).join('·')}
                    </span>
                  </div>
                ) : (
                  <div
                    data-testid="all-groups-matched-summary"
                    className="px-3 py-2 bg-emerald-50 border-2 border-emerald-500 rounded-xl text-xs font-black text-emerald-950 flex items-center justify-between gap-2"
                  >
                    <span>✅ 전체 {groups.length}개 팀 전원 홀 숫자 · 합계 100% 일치 완료!</span>
                    <span className="px-2 py-0.5 rounded-lg bg-emerald-600 text-white text-[10.5px] shrink-0">
                      전원 통과 ✓
                    </span>
                  </div>
                );
              })()}

              {/* 대규모 조 검수용: 선수·조 검색 & [!오차 조만 보기] 1초 필터 */}
              {(groups.length >= 3 || mathErrorCount > 0) && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  <div className="relative flex-1 min-w-[160px]">
                    <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      data-testid="input-review-player-search"
                      value={reviewSearchQuery}
                      onChange={(e) => {
                        const q = e.target.value;
                        setReviewSearchQuery(q);
                        const cleanQ = q.trim().toLowerCase();
                        if (cleanQ) {
                          const foundIdx = groups.findIndex(
                            (g) =>
                              g.groupNumber.toLowerCase().includes(cleanQ) ||
                              g.players.some((p) => p.name.toLowerCase().includes(cleanQ))
                          );
                          if (foundIdx >= 0) {
                            setActiveGroupIdx(foundIdx);
                            setActivePhotoIndex(0);
                          }
                        }
                      }}
                      placeholder="선수 성명 또는 조 번호(예: 25조) 빠른 이동"
                      className="w-full pl-8 pr-2.5 py-1.5 bg-white border border-stone-300 rounded-xl text-xs font-bold text-stone-900"
                    />
                  </div>
                  {mathErrorCount > 0 && (
                    <button
                      type="button"
                      data-testid="btn-filter-mismatch-groups"
                      onClick={() => {
                        const nextOnly = !onlyMismatchGroups;
                        setOnlyMismatchGroups(nextOnly);
                        if (nextOnly) {
                          const firstBadIdx = groups.findIndex((g) => {
                            const gCourses = g.courses?.length ? g.courses : selectedCourses;
                            return g.players.some((p) => checkScoreboardPlayerMismatch(p, gCourses).hasMismatch);
                          });
                          if (firstBadIdx >= 0) {
                            setActiveGroupIdx(firstBadIdx);
                            setActivePhotoIndex(0);
                          }
                        }
                      }}
                      className={`px-2.5 py-1.5 rounded-xl text-xs font-black border cursor-pointer shrink-0 transition ${
                        onlyMismatchGroups
                          ? 'bg-amber-500 border-stone-900 text-stone-950 shadow-2xs'
                          : 'bg-yellow-100 border-amber-400 text-amber-950 hover:bg-yellow-200'
                      }`}
                    >
                      {onlyMismatchGroups ? '⚠️ 오차 조만 보는 중 ✓' : `⚠️ 오차 조만 보기 (${mathErrorCount}명)`}
                    </button>
                  )}
                </div>
              )}

              {/* Group Tabs + Add Group */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {groups.map((g, idx) => {
                  const gCourses = g.courses?.length ? g.courses : selectedCourses;
                  const errCount = g.players.filter(
                    (p) => checkScoreboardPlayerMismatch(p, gCourses).hasMismatch
                  ).length;
                  const hasErr = errCount > 0;
                  const isActive = activeGroupIdx === idx;
                  const cleanQ = reviewSearchQuery.trim().toLowerCase();
                  if (onlyMismatchGroups && !hasErr && !isActive) return null;
                  if (
                    cleanQ &&
                    !isActive &&
                    !g.groupNumber.toLowerCase().includes(cleanQ) &&
                    !g.players.some((p) => p.name.toLowerCase().includes(cleanQ))
                  ) {
                    return null;
                  }
                  return (
                    <button
                      key={g.groupId}
                      type="button"
                      data-testid={`btn-group-tab-${idx}`}
                      onClick={() => {
                        setActiveGroupIdx(idx);
                        setActivePhotoIndex(0);
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black shrink-0 border-2 cursor-pointer flex items-center gap-1.5 transition ${
                        isActive && hasErr
                          ? 'bg-amber-500 text-stone-950 border-stone-950 shadow-xs'
                          : isActive
                          ? 'bg-emerald-800 text-white border-emerald-800 shadow-xs'
                          : hasErr
                          ? 'bg-yellow-200 text-stone-950 border-amber-500 hover:bg-yellow-300'
                          : 'bg-white text-stone-700 border-stone-300 hover:border-emerald-400'
                      }`}
                    >
                      <span>{g.groupNumber} ({g.players.length}명)</span>
                      {hasErr ? (
                        <span className="px-1.5 py-0.5 rounded-md bg-stone-950 text-amber-300 text-[10px] font-black leading-none">
                          ⚠️{errCount}명
                        </span>
                      ) : g.players.length > 0 ? (
                        <span
                          className={`text-[10px] font-black ${
                            isActive ? 'text-emerald-200' : 'text-emerald-700'
                          }`}
                        >
                          ✓
                        </span>
                      ) : null}
                    </button>
                  );
                })}
                <button
                  type="button"
                  data-testid="btn-step2-add-more-photos"
                  onClick={() => setInputPopupMode('PHOTO')}
                  title="추가 스코어카드 사진을 촬영하거나 앨범에서 선택해 이어서 판독합니다"
                  className="px-2.5 py-1.5 rounded-xl text-xs font-black bg-emerald-700 hover:bg-emerald-600 text-white border border-emerald-800 shrink-0 cursor-pointer flex items-center gap-1 shadow-2xs"
                >
                  <Plus className="w-3.5 h-3.5 text-amber-300 stroke-[3]" />
                  <span>사진 추가</span>
                </button>
                <button
                  type="button"
                  onClick={addEmptyGroup}
                  className="px-2.5 py-1.5 rounded-xl text-xs font-black bg-stone-100 hover:bg-stone-200 text-stone-700 border border-stone-300 shrink-0 cursor-pointer"
                >
                  + 빈 조
                </button>
              </div>

              {activeGroup && (
                <div className="space-y-3">
                  {/* 🎯 다중 코스(예: F·G·A·B·C 5개) · 바를 정(正)자 쌍 · 변칙 줄(A·C / B·D) 자동 정규화 배너 */}
                  {(() => {
                    const detected = activeGroup.detectedCourses || [];
                    const isTallySheet =
                      activeGroup.writingStyle === 'TALLY_AND_ARABIC_PAIR' ||
                      activeGroup.writingStyle === 'TALLY_ONLY';
                    const allTargetsMatched = selectedCourses.every((tc) => detected.includes(tc));
                    const isSparseMapped =
                      !allTargetsMatched &&
                      detected.length === selectedCourses.length &&
                      detected.some((c, i) => c !== selectedCourses[i]);
                    const hasExtraCourses =
                      detected.length > 1 &&
                      (detected.length > selectedCourses.length ||
                        detected.some((c, i) => c !== selectedCourses[i]));
                    if (!hasExtraCourses && !isTallySheet && !isSparseMapped) return null;

                    return (
                      <div
                        data-testid="multi-course-pinpoint-banner"
                        className="bg-emerald-50/95 border-2 border-emerald-400 rounded-2xl p-3 space-y-2 shadow-2xs"
                      >
                        {isTallySheet && (
                          <div
                            data-testid="badge-tally-arabic-ocr"
                            className="flex items-center justify-between gap-2 flex-wrap bg-amber-50 border border-amber-300 rounded-xl px-2.5 py-1.5"
                          >
                            <span className="text-[11px] font-black text-amber-950">
                              {activeGroup.writingStyle === 'TALLY_ONLY'
                                ? '✍️ 바를 정(正)자 획수를 아라비아 숫자로 자동 환산했습니다'
                                : '✍️ 바를 정(正)자 + 아라비아 숫자 쌍 판독 완료 (중복 합산 차단됨)'}
                            </span>
                            {activeGroup.ocrPatternNote && (
                              <span className="text-[10px] font-bold text-amber-800">
                                {activeGroup.ocrPatternNote}
                              </span>
                            )}
                          </div>
                        )}

                        {isSparseMapped && (
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span
                              data-testid="badge-sparse-row-mapped"
                              className="text-xs font-black text-emerald-950"
                            >
                              🪄 변칙 줄 자동 매칭: 용지 [{detected.join('·')}줄] ➔ 시합{' '}
                              <span className="text-emerald-700 underline">
                                [{selectedCourses.join('·')}코스 ({selectedCourses.length * 9}홀)]
                              </span>
                            </span>
                            <button
                              type="button"
                              data-testid="btn-toggle-sparse-row-mode"
                              onClick={() => {
                                const nextMode =
                                  activeGroup.rowMappingMode === 'STRICT_LETTER'
                                    ? 'AUTO_SPARSE'
                                    : 'STRICT_LETTER';
                                setGroups((gPrev) =>
                                  gPrev.map((g) =>
                                    g.groupId === activeGroup.groupId
                                      ? projectGroupToTargetCourses(
                                          { ...g, rowMappingMode: nextMode },
                                          selectedCourses
                                        )
                                      : g
                                  )
                                );
                              }}
                              className="px-2 py-0.5 rounded-lg bg-white hover:bg-emerald-100 border border-emerald-300 text-[10.5px] font-black text-emerald-900 cursor-pointer shrink-0"
                            >
                              {activeGroup.rowMappingMode === 'STRICT_LETTER'
                                ? '🪄 1·2번째 줄 자동 매칭'
                                : '인쇄 줄 알파벳 그대로 보기'}
                            </button>
                          </div>
                        )}

                        {!isSparseMapped && hasExtraCourses && (
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="text-xs font-black text-emerald-950">
                              🎯 카드 내 {detected.length}개 코스({detected.join('·')}) 중 시합 지정{' '}
                              <span className="text-emerald-700 underline">
                                [{selectedCourses.join('·')}코스 ({selectedCourses.length * 9}홀)]
                              </span>
                              만 발췌됨
                            </span>
                            {detected.length > selectedCourses.length && (
                              <button
                                type="button"
                                data-testid="btn-apply-all-detected-courses"
                                onClick={() => {
                                  const allDet = [...detected];
                                  setSelectedCourses(allDet);
                                  setGroups((gPrev) =>
                                    gPrev.map((g) => projectGroupToTargetCourses(g, allDet))
                                  );
                                }}
                                className="px-2 py-0.5 rounded-lg bg-white hover:bg-emerald-100 border border-emerald-300 text-[10.5px] font-black text-emerald-900 cursor-pointer shrink-0"
                              >
                                전체 {detected.length}개({detected.length * 9}홀) 모두 적용
                              </button>
                            )}
                          </div>
                        )}
                        {!isSparseMapped && detected.length > 1 && (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[10.5px] font-bold text-stone-600">판독된 코스 선택 전환:</span>
                          {detected.map((code, idx) => {
                            const orderIdx = selectedCourses.indexOf(code);
                            const isSelected = orderIdx !== -1;
                            const label = code.startsWith('ROW') ? `${idx + 1}번째 줄` : `${code}코스`;
                            return (
                              <button
                                key={code}
                                type="button"
                                data-testid={`btn-detected-course-chip-${code}`}
                                onClick={() => {
                                  setSelectedCourses((prev) => {
                                    const next = prev.includes(code)
                                      ? prev.length > 1
                                        ? prev.filter((c) => c !== code)
                                        : prev
                                      : [...prev, code];
                                    setGroups((gPrev) =>
                                      gPrev.map((g) => projectGroupToTargetCourses(g, next))
                                    );
                                    return next;
                                  });
                                }}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-black border cursor-pointer transition ${
                                  isSelected
                                    ? 'bg-emerald-700 text-white border-emerald-700 shadow-2xs'
                                    : 'bg-white text-stone-600 border-stone-300 hover:border-emerald-400'
                                }`}
                              >
                                {label}{isSelected ? ` ✓` : ''}
                              </button>
                            );
                          })}
                        </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Collapsible Original Scorecard Photo (supports multiple merged sheets!) */}
                  {activeGroup.imageUrl && (() => {
                    const groupPhotos =
                      activeGroup.imageUrls && activeGroup.imageUrls.length > 0
                        ? activeGroup.imageUrls
                        : [activeGroup.imageUrl];
                    const safePhotoIdx = Math.min(activePhotoIndex, groupPhotos.length - 1);
                    const currentPhotoSrc = groupPhotos[safePhotoIdx] || activeGroup.imageUrl;
                    return (
                      <div className="border-2 border-emerald-200 rounded-2xl overflow-hidden bg-stone-50">
                        <div className="px-3 py-2 bg-emerald-50 flex items-center justify-between gap-2 flex-wrap">
                          <span className="text-xs font-black text-emerald-950 flex items-center gap-1.5">
                            <ImageIcon className="w-3.5 h-3.5 text-emerald-700" />
                            <span>
                              {activeGroup.groupNumber} 원본 스코어카드
                              {groupPhotos.length > 1 ? ` (${groupPhotos.length}장 자동 병합됨)` : ' (비교 확인용)'}
                            </span>
                          </span>
                          <div className="flex items-center gap-1.5">
                            {groupPhotos.length > 1 &&
                              groupPhotos.map((_, pIdx) => (
                                <button
                                  key={pIdx}
                                  type="button"
                                  data-testid={`btn-switch-merged-photo-${pIdx + 1}`}
                                  onClick={() => setActivePhotoIndex(pIdx)}
                                  className={`px-2 py-1 rounded-lg text-[10px] font-black border cursor-pointer ${
                                    safePhotoIdx === pIdx
                                      ? 'bg-emerald-700 text-white border-emerald-700'
                                      : 'bg-white text-stone-700 border-stone-300'
                                  }`}
                                >
                                  사진 {pIdx + 1}
                                </button>
                              ))}
                            <button
                              type="button"
                              data-testid="btn-retry-group-ocr"
                              disabled={retryingGroupId === activeGroup.groupId}
                              onClick={() => handleRetrySingleGroupOcr(activeGroup.groupId)}
                              className="px-2 py-1 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 border border-amber-500 rounded-lg text-[10px] font-black text-stone-950 flex items-center gap-0.5 cursor-pointer"
                            >
                              <span>
                                {retryingGroupId === activeGroup.groupId ? '⏳ 재판독 중...' : '🔄 이 사진 AI 재판독'}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openGroupOriginalPhotoZoom(activeGroup, safePhotoIdx)}
                              className="px-2 py-1 bg-white border border-emerald-300 rounded-lg text-[10px] font-black text-emerald-800 flex items-center gap-0.5 cursor-pointer"
                            >
                              <ZoomIn className="w-3 h-3" />
                              <span>크게 보기</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setShowOriginalPhotoPanel((v) => !v)}
                              className="px-2 py-1 bg-white border border-stone-300 rounded-lg text-[10px] font-bold text-stone-700 flex items-center gap-0.5 cursor-pointer"
                            >
                              {showOriginalPhotoPanel ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                              <span>{showOriginalPhotoPanel ? '접기' : '펼치기'}</span>
                            </button>
                            <button
                              type="button"
                              data-testid="btn-delete-active-group"
                              onClick={() => handleDeleteGroup(activeGroup.groupId)}
                              className="px-2 py-1 bg-rose-50 hover:bg-rose-100 border border-rose-300 rounded-lg text-[10px] font-black text-rose-700 flex items-center gap-0.5 cursor-pointer"
                            >
                              <span>🗑️ 이 조 삭제</span>
                            </button>
                          </div>
                        </div>
                        {showOriginalPhotoPanel && (
                          <div
                            onClick={() => openGroupOriginalPhotoZoom(activeGroup, safePhotoIdx)}
                            className="p-2 flex justify-center cursor-zoom-in bg-stone-100"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={currentPhotoSrc}
                              alt={`${activeGroup.groupNumber} 원본`}
                              className="max-h-44 rounded-xl object-contain shadow-xs border border-stone-300"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* 💡 종이 스코어카드 파수 불일치 · 미점검 구장 1초 제원 제보 바 */}
                  {(() => {
                    const matched = matchedCourseObj;
                    if (!matched) return null;
                    const st = resolveCourseSpecStatus(matched);
                    const extractedPars = activeGroup.holePars || {};
                    const hasParDiff = Object.entries(extractedPars).some(([hStr, pVal]) => {
                      const dbHole = matched.holesMetadata?.find((hm) => Number(hm.hole) === Number(hStr));
                      return dbHole && Number(dbHole.par) !== Number(pVal);
                    });
                    if (st !== 'UNVERIFIED_TEMPLATE' && !hasParDiff) return null;

                    const mergedHoles: HoleMetadata[] | undefined = hasParDiff
                      ? (matched.holesMetadata || []).map((hm) =>
                          extractedPars[hm.hole]
                            ? { ...hm, par: extractedPars[hm.hole], isVerified: true }
                            : hm
                        )
                      : undefined;

                    return (
                      <div className="bg-amber-50 border border-amber-300 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-black text-amber-950 truncate">
                          {hasParDiff
                            ? `💡 종이 카드 파수가 '${matched.name}' DB와 다릅니다!`
                            : `⚠️ '${matched.name}' 구장 제원이 기본 추정치입니다`}
                        </span>
                        <button
                          type="button"
                          data-testid="btn-scorecard-report-course-spec"
                          onClick={() =>
                            setSpecVerifyCtx({
                              course: matched,
                              initialCourses: activeGroup.courses?.length || matched.totalCourses || 2,
                              initialHoles: mergedHoles,
                              evidencePhotoUrl: activeGroup.imageUrl,
                            })
                          }
                          className="px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[10.5px] font-black shrink-0 cursor-pointer whitespace-nowrap"
                        >
                          📸 실제 제원 제보
                        </button>
                      </div>
                    );
                  })()}

                  {/* 📋 [대표님 지시] 공식 스코어보드 양식(A/B코스 1H~9H) 그대로 표시 · 탭하면 수정 팝업 오픈! */}
                  <div className="space-y-2.5">
                    {activeGroup.players.length === 0 && (
                      <div
                        data-testid="empty-group-ocr-rescue-box"
                        className="p-3.5 bg-amber-50 border-2 border-amber-400 rounded-2xl flex items-center justify-between gap-2 flex-wrap"
                      >
                        <div className="text-xs font-black text-amber-950">
                          ⚠️ 이 사진에서 자동 인식된 선수가 없습니다. 우측 재판독 또는 아래 선수 추가를 눌러주세요.
                        </div>
                        {activeGroup.imageUrl && (
                          <button
                            type="button"
                            onClick={() => handleRetrySingleGroupOcr(activeGroup.groupId)}
                            disabled={retryingGroupId === activeGroup.groupId}
                            className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-black cursor-pointer shrink-0"
                          >
                            {retryingGroupId === activeGroup.groupId ? '⏳ 재판독 중...' : '🔄 이 사진 AI 다시 판독'}
                          </button>
                        )}
                      </div>
                    )}
                    <OfficialGroupScoreboard
                      group={{
                        ...activeGroup,
                        courseName: courseName || activeGroup.courseName,
                        courses: activeGroup.courses?.length ? activeGroup.courses : selectedCourses,
                      }}
                      course={matchedCourseObj}
                      showClubGroupHeader={!isIndividual}
                      onTapPlayer={(gId, pId, hNum) =>
                        setEditingPlayerCtx({ groupId: gId, playerId: pId, activeHole: hNum || 1 })
                      }
                      onFixMathMismatch={(gId, pId, calcTot) =>
                        updatePlayer(gId, pId, (p) => {
                          const syncedPaperSubs: Record<string, number> = { ...(p.paperCourseTotals || {}) };
                          const syncedAllPaperSubs: Record<string, number> = { ...(p.allPaperCourseTotals || {}) };
                          const gCourses = activeGroup.courses?.length ? activeGroup.courses : selectedCourses;
                          gCourses.forEach((cCode, cIdx) => {
                            let hSum = 0;
                            for (let i = 1; i <= 9; i++) hSum += Number(p.scores?.[cIdx * 9 + i]) || 0;
                            const rawK = activeGroup.projectedSourceCourses?.[cIdx] || cCode;
                            if (hSum > 0 && syncedPaperSubs[cCode]) syncedPaperSubs[cCode] = hSum;
                            if (hSum > 0 && syncedAllPaperSubs[rawK]) syncedAllPaperSubs[rawK] = hSum;
                          });
                          return {
                            ...p,
                            reportedTotal: calcTot,
                            rawPaperReportedTotal: calcTot,
                            paperCourseTotals:
                              Object.keys(syncedPaperSubs).length > 0 ? syncedPaperSubs : undefined,
                            allPaperCourseTotals:
                              Object.keys(syncedAllPaperSubs).length > 0 ? syncedAllPaperSubs : undefined,
                          };
                        })
                      }
                    />

                    <button
                      type="button"
                      onClick={() => addPlayerToGroup(activeGroup.groupId)}
                      className="w-full py-2.5 bg-stone-100 hover:bg-stone-200 text-stone-700 font-black text-xs rounded-xl border border-dashed border-stone-400 cursor-pointer flex items-center justify-center gap-1"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>+ {activeGroup.groupNumber}에 선수 추가</span>
                    </button>

                    <div
                      className={`grid gap-1.5 sm:gap-2 items-stretch ${
                        activeGroup.imageUrl
                          ? isIndividual
                            ? 'grid-cols-2'
                            : 'grid-cols-[1fr_1fr_auto]'
                          : isIndividual
                          ? 'grid-cols-1'
                          : 'grid-cols-[1fr_auto]'
                      }`}
                    >
                      {activeGroup.imageUrl && (
                        <button
                          type="button"
                          data-testid={`btn-step2-view-original-group-photo-${activeGroup.groupNumber}`}
                          onClick={() => openGroupOriginalPhotoZoom(activeGroup, 0)}
                          className="min-w-0 py-2.5 px-2 sm:px-3 bg-stone-900 hover:bg-stone-800 text-amber-300 font-black text-[11px] sm:text-xs leading-tight rounded-xl shadow-sm flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer text-center"
                        >
                          <ZoomIn className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-300 shrink-0" />
                          <span>📸 {activeGroup.groupNumber} 원본 종이 스코어카드 보기</span>
                        </button>
                      )}
                      <button
                        type="button"
                        data-testid={`btn-step2-save-official-group-img-${activeGroup.groupNumber}`}
                        disabled={isGeneratingCard}
                        onClick={() => handleGenerateOfficialGroupCard(activeGroup)}
                        className="min-w-0 py-2.5 px-2 sm:px-3 bg-gradient-to-r from-emerald-700 to-teal-700 hover:from-emerald-600 text-white font-black text-[11px] sm:text-xs leading-tight rounded-xl shadow-sm flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer text-center"
                      >
                        <ImageIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-300 shrink-0" />
                        <span>
                          {isGeneratingCard
                            ? '이미지 생성 중...'
                            : isIndividual
                            ? '🖼️ 공식 스코어보드 이미지 저장'
                            : `🖼️ ${activeGroup.groupNumber} 공식 스코어보드 이미지 저장`}
                        </span>
                      </button>
                      {!isIndividual && (
                        <button
                          type="button"
                          data-testid={`btn-step2-delete-scoreboard-group-${activeGroup.groupNumber}`}
                          onClick={() => handleDeleteGroup(activeGroup.groupId)}
                          className="py-2.5 px-2.5 sm:px-3 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 font-black text-[11px] sm:text-xs rounded-xl shadow-xs flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <span>🗑️ 이 조 삭제</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ================================================================= */}
          {/* STEP 3: 🏆 전통 스트로크 등수표 + 자동 연대기 등록 + 수정/삭제     */}
          {/* ================================================================= */}
          {step === 'RANKING' && (
            <div className="space-y-3.5">
              {/* 📋 [대표님 지시] 개인 = 공식 스코어보드 그대로 / 클럽 = 조별 공식 스코어보드 + 전체 순위표 듀얼 뷰 */}
              {!isIndividual && (
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    data-testid="btn-step3-view-groups"
                    onClick={() => setRankingSubView('GROUPS')}
                    className={`py-2 px-2 rounded-xl text-xs font-black border-2 cursor-pointer transition ${
                      rankingSubView === 'GROUPS'
                        ? 'bg-emerald-800 text-white border-emerald-800 shadow-sm'
                        : 'bg-white text-stone-700 border-stone-200'
                    }`}
                  >
                    📋 각 조별 공식 스코어보드 ({groups.length}개 조)
                  </button>
                  <button
                    type="button"
                    data-testid="btn-step3-view-overall"
                    onClick={() => {
                      setRankingSubView('OVERALL');
                      setShowRankingOptionsPopup(true);
                    }}
                    className={`py-2 px-2 rounded-xl text-xs font-black border-2 cursor-pointer transition ${
                      rankingSubView === 'OVERALL'
                        ? 'bg-amber-500 text-stone-950 border-amber-500 shadow-sm'
                        : 'bg-white text-stone-700 border-stone-200'
                    }`}
                  >
                    {scoringMethod === 'FOURSOME'
                      ? `🏆 포섬(${foursomeSubMode === 'MATCH' ? '홀매치' : '총타수'}) 순위 (${foursomeRankings.length}팀)`
                      : scoringMethod === 'NEW_PERIO'
                      ? `🏆 전체 신페리오 순위 (${allRankings.length}명)`
                      : `🏆 전체 순위 보기 (${allRankings.length}명)`}
                  </button>
                </div>
              )}

              {(isIndividual || rankingSubView === 'GROUPS') && (
                <div data-testid="step3-official-group-scoreboards" className="space-y-4">
                  {groups.slice(0, groupsRenderLimit).map((grp) => (
                    <div key={grp.groupId} className="space-y-2">
                      <OfficialGroupScoreboard
                        group={{
                          ...grp,
                          courseName: courseName || grp.courseName,
                          courses: grp.courses?.length ? grp.courses : selectedCourses,
                        }}
                        course={matchedCourseObj}
                        showClubGroupHeader={!isIndividual}
                        onTapPlayer={(gId, pId, hNum) =>
                          setEditingPlayerCtx({ groupId: gId, playerId: pId, activeHole: hNum || 1 })
                        }
                        onFixMathMismatch={(gId, pId, calcTot) =>
                          updatePlayer(gId, pId, (p) => {
                            const syncedPaperSubs: Record<string, number> = { ...(p.paperCourseTotals || {}) };
                            const syncedAllPaperSubs: Record<string, number> = { ...(p.allPaperCourseTotals || {}) };
                            const gCourses = grp.courses?.length ? grp.courses : selectedCourses;
                            gCourses.forEach((cCode, cIdx) => {
                              let hSum = 0;
                              for (let i = 1; i <= 9; i++) hSum += Number(p.scores?.[cIdx * 9 + i]) || 0;
                              const rawK = grp.projectedSourceCourses?.[cIdx] || cCode;
                              if (hSum > 0 && syncedPaperSubs[cCode]) syncedPaperSubs[cCode] = hSum;
                              if (hSum > 0 && syncedAllPaperSubs[rawK]) syncedAllPaperSubs[rawK] = hSum;
                            });
                            return {
                              ...p,
                              reportedTotal: calcTot,
                              rawPaperReportedTotal: calcTot,
                              paperCourseTotals:
                                Object.keys(syncedPaperSubs).length > 0 ? syncedPaperSubs : undefined,
                              allPaperCourseTotals:
                                Object.keys(syncedAllPaperSubs).length > 0 ? syncedAllPaperSubs : undefined,
                            };
                          })
                        }
                      />
                      <div
                        className={`grid gap-1.5 sm:gap-2 items-stretch ${
                          grp.imageUrl
                            ? isIndividual
                              ? 'grid-cols-2'
                              : 'grid-cols-[1fr_1fr_auto]'
                            : isIndividual
                            ? 'grid-cols-1'
                            : 'grid-cols-[1fr_auto]'
                        }`}
                      >
                        {grp.imageUrl && (
                          <button
                            type="button"
                            data-testid={`btn-view-original-group-photo-${grp.groupNumber}`}
                            onClick={() => openGroupOriginalPhotoZoom(grp, 0)}
                            className="min-w-0 py-2.5 px-2 sm:px-3 bg-stone-900 hover:bg-stone-800 text-amber-300 font-black text-[11px] sm:text-xs leading-tight rounded-xl shadow-sm flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer text-center"
                          >
                            <ZoomIn className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-300 shrink-0" />
                            <span>📸 {grp.groupNumber} 원본 종이 스코어카드 보기</span>
                          </button>
                        )}
                        <button
                          type="button"
                          data-testid={`btn-save-official-group-img-${grp.groupNumber}`}
                          disabled={isGeneratingCard}
                          onClick={() => handleGenerateOfficialGroupCard(grp)}
                          className="min-w-0 py-2.5 px-2 sm:px-3 bg-gradient-to-r from-emerald-700 to-teal-700 hover:from-emerald-600 text-white font-black text-[11px] sm:text-xs leading-tight rounded-xl shadow-sm flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer text-center"
                        >
                          <ImageIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-300 shrink-0" />
                          <span>
                            {isGeneratingCard
                              ? '공식 스코어보드 이미지 생성 중...'
                              : isIndividual
                              ? '🖼️ 공식 스코어보드 이미지 저장 (1080×1440 풀 양식)'
                              : `🖼️ ${grp.groupNumber} 공식 스코어보드 이미지 저장`}
                          </span>
                        </button>
                        {!isIndividual && (
                          <button
                            type="button"
                            data-testid={`btn-delete-scoreboard-group-${grp.groupNumber}`}
                            onClick={() => handleDeleteGroup(grp.groupId)}
                            className="py-2.5 px-2.5 sm:px-3 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 font-black text-[11px] sm:text-xs rounded-xl shadow-xs flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <span>🗑️ 이 조 삭제</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                  {groups.length > groupsRenderLimit && (
                    <div className="flex items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        data-testid="btn-load-more-groups"
                        onClick={() => setGroupsRenderLimit((prev) => prev + 30)}
                        className="px-3.5 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 border border-stone-300 text-xs font-black text-stone-800 cursor-pointer"
                      >
                        ▼ 다음 30개 조 더 보기 ({groupsRenderLimit}/{groups.length}개 조)
                      </button>
                      <button
                        type="button"
                        onClick={() => setGroupsRenderLimit(groups.length)}
                        className="px-3 py-2 rounded-xl bg-white hover:bg-stone-50 border border-stone-300 text-xs font-bold text-stone-600 cursor-pointer"
                      >
                        전체 펼치기
                      </button>
                    </div>
                  )}
                </div>
              )}

              {!isIndividual && rankingSubView === 'OVERALL' && totalPlayersCount >= 12 && (
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    data-testid="input-ranking-player-search"
                    value={rankingSearchQuery}
                    onChange={(e) => setRankingSearchQuery(e.target.value)}
                    placeholder={`선수 성명 · 조 번호 · 클럽명 빠른 검색 (총 ${totalPlayersCount}명)`}
                    className="w-full pl-8 pr-8 py-2 bg-white border-2 border-stone-200 focus:border-emerald-500 rounded-xl text-xs font-bold text-stone-900 outline-hidden"
                  />
                  {rankingSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setRankingSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-black text-stone-400 hover:text-stone-700 cursor-pointer"
                    >
                      ✕
                    </button>
                  )}
                </div>
              )}

              {!isIndividual && rankingSubView === 'OVERALL' && scoringMethod === 'FOURSOME' && (
                <div className="space-y-3">
                  {/* 클럽 대항전 종합 승점 합산 전광판 (홀매치 기준 & 소속 클럽명 지정 시 자동 노출) */}
                  {foursomeSubMode === 'MATCH' && clubMatchStandings.length > 0 && (
                    <div
                      data-testid="club-match-standings-board"
                      className="rounded-2xl border-2 border-indigo-300 bg-gradient-to-br from-indigo-950 via-indigo-900 to-slate-900 text-white p-3.5 shadow-md space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black text-amber-300">
                          🏟️ 클럽 대항전 종합 승점 합산 전광판
                        </span>
                        <span className="text-[10px] font-bold text-indigo-200">
                          {clubMatchStandings.map((c) => c.clubName).join(' vs ')}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {clubMatchStandings.map((cs, cIdx) => (
                          <div
                            key={cs.clubName}
                            className={`p-2.5 rounded-xl border flex items-center justify-between ${
                              cIdx === 0
                                ? 'bg-amber-400/15 border-amber-400/70'
                                : 'bg-white/10 border-white/15'
                            }`}
                          >
                            <div>
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-black text-amber-300">{cIdx + 1}위</span>
                                <span className="text-sm font-black text-white">{cs.clubName}</span>
                              </div>
                              <div className="text-[10px] text-indigo-200 font-bold mt-0.5">
                                {cs.teamCount}팀 · {cs.wins}승 {cs.draws}무 {cs.losses}패 · 득실 {cs.netUpSum >= 0 ? `+${cs.netUpSum}` : cs.netUpSum}UP
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="text-base font-black text-amber-300">{cs.totalPoints}점</div>
                              <div className="text-[10px] text-indigo-200 font-bold">합계 {cs.totalStrokes}타</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* 포섬(총타수 / 홀매치) 팀 순위표 */}
                  <div
                    data-testid="foursome-ranking-table"
                    className="border-2 border-indigo-200 rounded-2xl overflow-hidden bg-white"
                  >
                    <div className="px-3.5 py-2 bg-indigo-950 text-white text-xs font-black flex items-center justify-between gap-2">
                      <span>
                        👥 포섬 {foursomeSubMode === 'MATCH' ? '홀매치 승점' : '총타수'} 순위 ({foursomeRankings.length}팀)
                      </span>
                      <button
                        type="button"
                        data-testid="btn-open-ranking-options"
                        onClick={() => setShowRankingOptionsPopup(true)}
                        className="px-2 py-0.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-stone-950 text-[10px] font-black cursor-pointer transition shrink-0"
                      >
                        ⚙️ 등수 옵션
                      </button>
                    </div>
                    <div className="divide-y divide-stone-100">
                      {(() => {
                        const cleanQ = rankingSearchQuery.trim().toLowerCase();
                        const filteredFoursome = cleanQ
                          ? foursomeRankings.filter(
                              (fr) =>
                                fr.teamName.toLowerCase().includes(cleanQ) ||
                                fr.groupNumber.toLowerCase().includes(cleanQ) ||
                                (fr.clubName && fr.clubName.toLowerCase().includes(cleanQ))
                            )
                          : foursomeRankings;
                        const visibleFoursome = cleanQ
                          ? filteredFoursome
                          : filteredFoursome.slice(0, rankingRenderLimit);

                        if (filteredFoursome.length === 0) {
                          return (
                            <div className="p-4 text-center text-xs font-bold text-stone-500">
                              {cleanQ
                                ? `'${rankingSearchQuery}' 검색 결과와 일치하는 팀이 없습니다.`
                                : '입력된 포섬 팀 기록이 없습니다. 스코어카드 사진을 등록하거나 선수를 입력해 주세요.'}
                            </div>
                          );
                        }

                        return (
                          <>
                            {visibleFoursome.map((row) => (
                              <div
                                key={row.teamId}
                                data-testid={`foursome-row-${row.teamName}`}
                                className={`px-3 py-2.5 flex items-center justify-between gap-2 ${
                                  row.officialRank === 1 ? 'bg-amber-50/80' : 'bg-white'
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span
                                    className={`px-2 py-1 rounded-lg text-xs font-black shrink-0 ${
                                      row.officialRank === 1
                                        ? 'bg-amber-400 text-stone-950'
                                        : row.officialRank === 2
                                        ? 'bg-slate-200 text-slate-900'
                                        : row.officialRank === 3
                                        ? 'bg-orange-200 text-orange-950'
                                        : 'bg-stone-100 text-stone-700'
                                    }`}
                                  >
                                    {row.displayRankLabel}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1 flex-wrap">
                                      <span className="font-black text-sm text-stone-900 truncate">{row.teamName}</span>
                                      {row.clubName && (
                                        <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-900 border border-indigo-200">
                                          {row.clubName}
                                        </span>
                                      )}
                                      {foursomeSubMode === 'MATCH' && row.matchResultBadge && (
                                        <span
                                          className={`text-[10px] font-black px-1.5 py-0.5 rounded border ${
                                            (row.matchPoints ?? 0) === 3
                                              ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                                              : (row.matchPoints ?? 0) === 1
                                              ? 'bg-amber-100 text-amber-900 border-amber-300'
                                              : 'bg-rose-100 text-rose-900 border-rose-300'
                                          }`}
                                        >
                                          {row.matchResultBadge} · 승점 {row.matchPoints}점
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[10px] text-stone-500 font-bold">
                                      {row.groupNumber}
                                      {row.opponentTeamName ? ` vs ${row.opponentTeamName}` : ''}
                                      {` · 후반 ${row.backCourseScore}타`}
                                      {row.combinedAge !== null ? ` · 합산 ${row.combinedAge}세` : ''}
                                      {row.tieBreakReason ? ` · ${row.tieBreakReason}` : ''}
                                    </div>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  <div className="text-right">
                                    <div className="font-black text-base text-emerald-900 leading-tight">
                                      {row.totalStrokes}타
                                    </div>
                                    <div className="text-[10px] font-bold text-stone-500">
                                      {foursomeSubMode === 'MATCH'
                                        ? `${row.wonHoles ?? 0}승 ${row.halvedHoles ?? 0}무 ${row.lostHoles ?? 0}패`
                                        : `(${row.parDiff > 0 ? `+${row.parDiff}` : row.parDiff === 0 ? 'E' : row.parDiff})`}
                                    </div>
                                  </div>
                                  {row.players[0] && (
                                    <button
                                      type="button"
                                      data-testid={`btn-post-edit-${row.players[0].name}`}
                                      onClick={() =>
                                        setEditingPlayerCtx({
                                          groupId: row.groupId,
                                          playerId: row.players[0].id,
                                          activeHole: 1,
                                        })
                                      }
                                      className="px-2 py-1.5 bg-stone-100 hover:bg-emerald-100 text-stone-700 hover:text-emerald-900 border border-stone-300 rounded-lg text-[11px] font-black cursor-pointer"
                                    >
                                      ✏️ 수정
                                    </button>
                                  )}
                                </div>
                              </div>
                            ))}
                            {!cleanQ && filteredFoursome.length > rankingRenderLimit && (
                              <div className="p-2.5 bg-stone-50 flex items-center justify-center gap-2">
                                <button
                                  type="button"
                                  data-testid="btn-load-more-foursome-rankings"
                                  onClick={() => setRankingRenderLimit((prev) => prev + 100)}
                                  className="px-3.5 py-1.5 rounded-xl bg-white hover:bg-indigo-50 border border-indigo-300 text-xs font-black text-indigo-900 cursor-pointer"
                                >
                                  ▼ +100팀 더 보기 ({visibleFoursome.length}/{filteredFoursome.length}팀)
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setRankingRenderLimit(filteredFoursome.length)}
                                  className="px-3 py-1.5 rounded-xl bg-white hover:bg-stone-100 border border-stone-300 text-xs font-bold text-stone-600 cursor-pointer"
                                >
                                  전체 펼치기
                                </button>
                              </div>
                            )}
                          </>
                        );
                      })()}
                    </div>
                  </div>
                </div>
              )}

              {!isIndividual && rankingSubView === 'OVERALL' && scoringMethod !== 'FOURSOME' && (
                <>
              {/* 🏆 1위 동타 발생 시 안내 배너 & [1위 연장전 결과 입력] */}
              {divisionMode === 'ALL' &&
                (() => {
                  const firstTies = allRankings.filter((r) => r.isFirstPlaceTieGroup && r.totalStrokes > 0);
                  if (firstTies.length < 2) return null;
                  const candidates: TieComparisonCandidate[] = firstTies.map((ft) => ({
                    playerId: ft.player.id,
                    playerName: ft.player.name,
                    groupLabel: ft.groupNumber,
                    totalScore: ft.totalStrokes,
                    displayRankLabel: ft.displayRankLabel,
                    tieBreakReason: ft.tieBreakReason,
                    decidingCourse: ft.decidingCourse,
                    decidingHole: ft.decidingHole,
                    courses: ft.courses,
                    courseSums: ft.courseSums,
                    fixedCourseHoles: ft.fixedCourseHoles,
                    back6Sum: ft.back6Sum,
                    back3Sum: ft.back3Sum,
                    birthDate: ft.player.birthDate,
                    isPlayoffWinner: ft.isPlayoffWinner,
                  }));
                  return (
                    <FirstPlaceTieBanner
                      tiedScore={firstTies[0].totalStrokes}
                      tiedCandidates={candidates}
                      playoffResolution={playoffResolution}
                      canManage={true}
                      onOpenPlayoffModal={() => setShowFirstPlacePlayoffModal(true)}
                    />
                  );
                })()}

              {/* Ranking Tables (with 1-tap post-ranking edit!) */}
              {rankingSections.map((section, sectionIdx) => (
                <div key={section.title} className="border-2 border-stone-200 rounded-2xl overflow-hidden bg-white">
                  <div className="px-3.5 py-2 bg-stone-900 text-white text-xs font-black flex items-center justify-between gap-2">
                    <span>{section.title}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {sectionIdx === 0 && (
                        <button
                          type="button"
                          data-testid="btn-open-ranking-options"
                          onClick={() => setShowRankingOptionsPopup(true)}
                          className="px-2 py-0.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-stone-950 text-[10px] font-black cursor-pointer transition"
                        >
                          ⚙️ 등수 옵션
                        </button>
                      )}
                      <span className="text-[10px] text-amber-300 font-bold hidden sm:inline">
                        선수 줄 [✏️ 수정] 시 즉시 재정렬
                      </span>
                    </div>
                  </div>
                  <div className="divide-y divide-stone-100">
                    {(() => {
                      const cleanQ = rankingSearchQuery.trim().toLowerCase();
                      const filteredRows = cleanQ
                        ? section.rows.filter(
                            (r) =>
                              r.player.name.toLowerCase().includes(cleanQ) ||
                              r.groupNumber.toLowerCase().includes(cleanQ) ||
                              (r.player.clubName && r.player.clubName.toLowerCase().includes(cleanQ))
                          )
                        : section.rows;
                      const visibleRows = cleanQ ? filteredRows : filteredRows.slice(0, rankingRenderLimit);

                      if (filteredRows.length === 0) {
                        return (
                          <div className="p-4 text-center text-xs font-bold text-stone-500">
                            {cleanQ
                              ? `'${rankingSearchQuery}' 검색 결과와 일치하는 선수가 없습니다.`
                              : '해당 부문에 해당하는 참가 선수가 없습니다.'}
                          </div>
                        );
                      }

                      return (
                        <>
                          {visibleRows.map((row) => {
                            const diffStr =
                              row.parDiff === 0 ? 'E' : row.parDiff > 0 ? `+${row.parDiff}` : `${row.parDiff}`;
                            const cleanRowName = row.player.name.replace(/\(본인\)/g, '').trim();
                            const isDupName = duplicatePlayerNameSet.has(cleanRowName);
                            return (
                              <div
                                key={`${section.title}_${row.player.id}`}
                                data-testid={`ranking-row-${row.player.name}`}
                                className={`px-3 py-2.5 flex items-center justify-between gap-2 ${
                                  row.officialRank === 1
                                    ? 'bg-amber-50/80'
                                    : row.player.isGuest
                                    ? 'bg-stone-50'
                                    : 'bg-white'
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span
                                    className={`px-2 py-1 rounded-lg text-xs font-black shrink-0 ${
                                      row.officialRank === 1
                                        ? 'bg-amber-400 text-stone-950'
                                        : row.officialRank === 2
                                        ? 'bg-slate-200 text-slate-900'
                                        : row.officialRank === 3
                                        ? 'bg-orange-200 text-orange-950'
                                        : row.officialRank === null
                                        ? 'bg-stone-200 text-stone-600 text-[10px]'
                                        : 'bg-stone-100 text-stone-700'
                                    }`}
                                  >
                                    {row.displayRankLabel}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1 flex-wrap">
                                      <span className="font-black text-sm text-stone-900 truncate">
                                        {row.player.name}
                                      </span>
                                      {isDupName && (
                                        <span
                                          data-testid={`badge-dup-name-${row.player.name}`}
                                          className="text-[9.5px] font-black px-1.5 py-0.2 bg-purple-100 text-purple-900 border border-purple-300 rounded"
                                        >
                                          동명이인
                                        </span>
                                      )}
                                      {row.player.isGuest && (
                                        <span className="text-[10px] font-black px-1.5 py-0.2 bg-amber-100 text-amber-900 border border-amber-300 rounded">
                                          게스트
                                        </span>
                                      )}
                                      {row.prizeLabel && (
                                        <span className="text-[10px] font-black px-1.5 py-0.2 bg-emerald-100 text-emerald-900 rounded">
                                          {row.prizeLabel}
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[10px] text-stone-500 font-bold">
                                      {row.groupNumber} · {row.player.gender === 'F' ? '여' : '남'} · 후반 {row.backCourseScore}타
                                    </div>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  <div className="text-right">
                                    <div className="font-black text-base text-emerald-900 leading-tight">
                                      {scoringMethod === 'NEW_PERIO' && row.newPerioNetScore !== undefined
                                        ? `${row.newPerioNetScore.toFixed(1)}점`
                                        : `${row.totalStrokes}타`}
                                    </div>
                                    <div className="text-[10px] font-bold text-stone-500">
                                      {scoringMethod === 'NEW_PERIO' && row.newPerioNetScore !== undefined
                                        ? `실타 ${row.grossStrokes ?? row.totalStrokes}타 · HD ${(row.newPerioHandicap ?? 0).toFixed(1)}`
                                        : `(${diffStr})`}
                                    </div>
                                    {row.tieBreakReason && (
                                      <button
                                        type="button"
                                        data-testid={`quick-tie-badge-${row.player.name}`}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setTieDetailTargetScore(row.totalStrokes);
                                        }}
                                        className="mt-0.5 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-amber-100 hover:bg-amber-200 border border-amber-300 text-amber-950 text-[9.5px] font-black cursor-pointer"
                                      >
                                        <span>{row.tieBreakReason}</span>
                                        <span>🔍</span>
                                      </button>
                                    )}
                                  </div>
                                  <button
                                    type="button"
                                    data-testid={`btn-post-edit-${row.player.name}`}
                                    onClick={() =>
                                      setEditingPlayerCtx({
                                        groupId: row.groupId,
                                        playerId: row.player.id,
                                        activeHole: 1,
                                      })
                                    }
                                    className="px-2 py-1.5 bg-stone-100 hover:bg-emerald-100 text-stone-700 hover:text-emerald-900 border border-stone-300 rounded-lg text-[11px] font-black cursor-pointer"
                                  >
                                    ✏️ 수정
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                          {!cleanQ && filteredRows.length > rankingRenderLimit && (
                            <div className="p-2.5 bg-stone-50 flex items-center justify-center gap-2">
                              <button
                                type="button"
                                data-testid="btn-load-more-rankings"
                                onClick={() => setRankingRenderLimit((prev) => prev + 100)}
                                className="px-3.5 py-1.5 rounded-xl bg-white hover:bg-emerald-50 border border-emerald-300 text-xs font-black text-emerald-900 cursor-pointer"
                              >
                                ▼ +100명 더 보기 ({visibleRows.length}/{filteredRows.length}명)
                              </button>
                              <button
                                type="button"
                                onClick={() => setRankingRenderLimit(filteredRows.length)}
                                className="px-3 py-1.5 rounded-xl bg-white hover:bg-stone-100 border border-stone-300 text-xs font-bold text-stone-600 cursor-pointer"
                              >
                                전체 펼치기
                              </button>
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </div>
                </div>
              ))}

                </>
              )}

              {/* Unregistered Regular Members Provisional Auto-Add Notice (Only when inside a specific Club) */}
              {Boolean(club) && !isOpenTournament && !isIndividual && unregisteredRegularPlayers.length > 0 && (
                <div className="p-3 bg-indigo-50 border-2 border-indigo-200 rounded-2xl space-y-1.5">
                  <label className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoRegisterProvisional}
                      onChange={(e) => setAutoRegisterProvisional(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-indigo-600"
                    />
                    <div className="text-xs">
                      <div className="font-black text-indigo-950">
                        ✨ 미등록 정회원 {unregisteredRegularPlayers.length}명을 우리 클럽 명단에 가등록 (게스트 제외)
                      </div>
                      <div className="text-[11px] text-indigo-700 font-bold mt-0.5">
                        대상: {unregisteredRegularPlayers.map((u) => u.name).join(', ')} · 추후 회원관리에서{' '}
                        <strong className="underline">전화번호 입력 시 최종 확정</strong>됩니다.
                      </div>
                    </div>
                  </label>
                </div>
              )}

              {savedArchiveMsg && (
                <div
                  data-testid="quick-scoring-saved-banner"
                  className="p-3 bg-emerald-100 border-2 border-emerald-500 rounded-2xl text-xs font-black text-emerald-950"
                >
                  {savedArchiveMsg}
                </div>
              )}

              {/* Export & Archive Action Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  data-testid="btn-generate-1080p-card"
                  disabled={isGeneratingCard}
                  onClick={() => (isIndividual ? handleGenerateOfficialGroupCard(groups[0]) : handleGenerate1080pCard())}
                  className="sm:col-span-2 py-3 px-3 bg-gradient-to-r from-emerald-700 to-teal-700 hover:from-emerald-600 text-white font-black text-xs rounded-xl shadow-md flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Trophy className="w-4 h-4 text-amber-300" />
                  <span>
                    {isGeneratingCard
                      ? '이미지 생성 중...'
                      : isIndividual
                      ? '🖼️ 공식 스코어보드 저장'
                      : '🏆 전체 종합 순위표 이미지'}
                  </span>
                </button>

                {Boolean(club) && !isIndividual && !isOpenTournament && totalPlayersCount > 0 && (() => {
                  const latestFeeClub = club ? ClubStorage.getClubById(club.id) || club : null;
                  const existingFeeRec =
                    latestFeeClub?.chronicles?.find((c) => c.id === activeChronicleId)?.gameFeeRecord ||
                    (initialChronicle?.id === activeChronicleId ? initialChronicle.gameFeeRecord : undefined);
                  return (
                    <button
                      type="button"
                      data-testid="btn-open-quick-scoring-game-fee"
                      onClick={() => setShowGameFeeModal(true)}
                      className="sm:col-span-2 py-2.5 px-3 bg-sky-50 hover:bg-sky-100 text-sky-950 font-black text-xs rounded-xl border-2 border-sky-300 flex items-center justify-between gap-2 cursor-pointer shadow-2xs transition"
                    >
                      <span>💰 게임 참가비 수납 체크 (당일 출전 선수 · 회계 자동 반영)</span>
                      <span className="px-2 py-0.5 rounded-lg bg-sky-700 text-white text-[10.5px] font-black shrink-0">
                        {existingFeeRec
                          ? `${existingFeeRec.paidPlayerNames.length}/${totalPlayersCount}명 (+${existingFeeRec.totalCollected.toLocaleString()}원)`
                          : `체크하기 (${totalPlayersCount}명) ▶`}
                      </span>
                    </button>
                  );
                })()}

                {isOpenTournament && !club ? (
                  myJoinedClubs.length > 0 ? (
                    <div className="sm:col-span-2 p-2.5 bg-indigo-50 border border-indigo-200 rounded-2xl flex items-center justify-between gap-2 flex-wrap">
                      {myJoinedClubs.length > 1 ? (
                        <select
                          value={targetSyncClubId}
                          onChange={(e) => setTargetSyncClubId(e.target.value)}
                          className="px-2.5 py-1.5 bg-white border border-indigo-300 rounded-xl text-xs font-black text-indigo-950"
                        >
                          {myJoinedClubs.map((mc) => (
                            <option key={mc.id} value={mc.id}>
                              {mc.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-xs font-black text-indigo-950 px-1">
                          ⛳ 내 클럽 연동: {myJoinedClubs[0].name}
                        </span>
                      )}
                      <button
                        type="button"
                        data-testid="btn-sync-open-to-club"
                        onClick={handleSyncOpenTournamentToClub}
                        className="px-3 py-1.5 bg-indigo-700 hover:bg-indigo-800 text-white rounded-xl text-xs font-black cursor-pointer shrink-0"
                      >
                        📜 내 클럽 연대기에도 함께 저장
                      </button>
                    </div>
                  ) : null
                ) : !isIndividual && initialChronicle ? (
                  <button
                    type="button"
                    data-testid="btn-return-to-club-chronicle-list"
                    onClick={() => {
                      if (allRankings.length > 0 || foursomeRankings.length > 0) {
                        handleSaveToClubChronicle();
                      }
                      onClose();
                    }}
                    className="sm:col-span-2 py-3.5 px-4 bg-stone-900 hover:bg-black text-white font-black text-sm rounded-2xl shadow-lg flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span>← 대회 실록 목록으로 돌아가기 (자동 저장됨)</span>
                  </button>
                ) : !isIndividual ? (
                  <button
                    type="button"
                    data-testid="btn-save-club-chronicle"
                    onClick={handleSaveToClubChronicle}
                    className="sm:col-span-2 py-3.5 px-4 bg-stone-900 hover:bg-black text-white font-black text-sm rounded-2xl shadow-lg flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Save className="w-4 h-4 text-amber-300" />
                    <span>
                      📜 클럽 연대기 + 조별 원본 사진 확정
                      {autoRegisterProvisional && unregisteredRegularPlayers.length > 0
                        ? ` (+ 신규 ${unregisteredRegularPlayers.length}명 가등록)`
                        : ''}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid="btn-finish-personal-chronicle"
                    onClick={onClose}
                    className="sm:col-span-2 py-3.5 px-4 bg-stone-900 hover:bg-black text-white font-black text-sm rounded-2xl shadow-lg flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span>✓ 나의 파크골프 연대기 등록 완료 (닫기)</span>
                  </button>
                )}
              </div>

              {/* 📜 자동 저장 상태 & 기록 삭제 바 (제일 아래 배치 · 클릭 시 재확인 팝업) */}
              <div
                data-testid="auto-chronicle-status-bar"
                className="px-3 py-2.5 bg-emerald-50/90 border border-emerald-300 rounded-2xl flex items-center justify-between gap-2 flex-wrap"
              >
                <div className="flex items-center gap-1.5 text-[11px] font-black text-emerald-950">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>
                    {isIndividual
                      ? '나의 파크골프 연대기에 자동 등록됨'
                      : isOpenTournament
                      ? '시합 성적 보관함에 자동 저장됨'
                      : '클럽 연대기에 자동 등록됨'}
                    {autoSavedAt ? ` (${autoSavedAt})` : ''} · 수정 시 실시간 반영
                  </span>
                </div>
                <button
                  type="button"
                  data-testid="btn-delete-active-chronicle"
                  onClick={() => setConfirmDeleteChronicle(true)}
                  className="px-3 py-1.5 bg-white hover:bg-rose-50 text-rose-600 border border-rose-300 rounded-xl text-[11px] font-black flex items-center gap-1 cursor-pointer shrink-0 shadow-2xs transition active:scale-95"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isOpenTournament ? '기록 삭제' : '연대기 삭제'}</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* 📌 STEP 2 하단 고정 바: 실시간 임시보관 안내 & [결과 보기] 버튼 상시 노출 */}
        {step === 'REVIEW' && (
          <div className="p-3 bg-white border-t-2 border-stone-200 shrink-0 space-y-1.5 shadow-[0_-4px_12px_rgba(0,0,0,0.06)]">
            <div className="flex items-center justify-between gap-2 px-1 text-[11px] font-bold text-stone-700">
              <span className="truncate">
                💾 <b>수정 내용 자동 보관 중</b>{autoSavedAt ? ` (${autoSavedAt})` : ''} · 닫혀도 지난 시합 다시보기에서 이어서 수정
              </span>
              {groups.length > 0 && (
                <span className="font-black text-emerald-800 shrink-0">
                  {groups.length}개 조 · {totalPlayersCount}명
                </span>
              )}
            </div>
            <button
              type="button"
              data-testid="btn-go-to-stroke-ranking"
              disabled={totalPlayersCount === 0}
              onClick={() => {
                setIsResultConfirmed(true);
                if (!isIndividual) {
                  setBaseRankingSubView('OVERALL');
                  setRankingSubView('OVERALL');
                }
                setStep('RANKING');
              }}
              className="w-full py-3.5 bg-gradient-to-r from-amber-400 via-amber-500 to-amber-400 hover:from-amber-300 text-stone-950 font-black text-sm sm:text-base rounded-2xl shadow-md border-2 border-amber-600/40 cursor-pointer transition active:scale-[0.99] flex items-center justify-center gap-2"
            >
              <Trophy className="w-5 h-5 text-stone-950 shrink-0" />
              <span>
                {isIndividual
                  ? `결과 보기 (${totalPlayersCount}명 등수 · 스코어보드 확정) ▶`
                  : `결과 보기 (${groups.length}개 조 · 총 ${totalPlayersCount}명 등수표) ▶`}
              </span>
            </button>
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* SUB-MODAL 1: 1-Tap Player Name / Hole Score / Total Editor            */}
      {/* ===================================================================== */}
      {editingPlayerData && (
        <div
          data-testid="quick-player-editor-modal"
          className="fixed inset-0 z-[105] bg-black/75 flex items-center justify-center p-3 animate-fadeIn"
        >
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl border-2 border-emerald-500 overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-4 py-3 bg-emerald-900 text-white flex items-center justify-between">
              <div className="font-black text-sm">
                ✏️ 이름 · 타수 1초 수정 ({editingPlayerData.group.groupNumber})
              </div>
              <div className="flex items-center gap-1.5">
                {editingPlayerData.group.imageUrl && (
                  <button
                    type="button"
                    onClick={() => openGroupOriginalPhotoZoom(editingPlayerData.group, 0)}
                    className="px-2.5 py-1 bg-amber-400 hover:bg-amber-300 text-stone-950 rounded-lg text-[11px] font-black cursor-pointer whitespace-nowrap shrink-0"
                  >
                    📸 원본
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setEditingPlayerCtx(null)}
                  className="w-7 h-7 rounded-full bg-white/20 text-white flex items-center justify-center cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="p-4 space-y-3 overflow-y-auto">
              {/* Name + Gender + Guest */}
              <div className="space-y-1.5">
                <label className="text-xs font-black text-stone-700">선수 성명 &amp; 구분</label>
                <div className="flex gap-1 items-center">
                  <input
                    type="text"
                    data-testid="input-editor-player-name"
                    value={editingPlayerData.player.name}
                    onChange={(e) =>
                      updatePlayer(editingPlayerData.group.groupId, editingPlayerData.player.id, (p) => ({
                        ...p,
                        name: e.target.value,
                      }))
                    }
                    className="flex-1 min-w-0 px-2.5 py-2 bg-stone-50 border-2 border-stone-300 rounded-xl text-sm font-black text-stone-900 focus:border-emerald-600 outline-hidden"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updatePlayer(editingPlayerData.group.groupId, editingPlayerData.player.id, (p) => ({
                        ...p,
                        gender: p.gender === 'M' ? 'F' : 'M',
                      }))
                    }
                    className={`px-2 py-2 rounded-xl text-xs font-black border cursor-pointer whitespace-nowrap shrink-0 ${
                      editingPlayerData.player.gender === 'F'
                        ? 'bg-pink-50 border-pink-300 text-pink-700'
                        : 'bg-blue-50 border-blue-300 text-blue-700'
                    }`}
                  >
                    {editingPlayerData.player.gender === 'F' ? '여자' : '남자'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updatePlayer(editingPlayerData.group.groupId, editingPlayerData.player.id, (p) => ({
                        ...p,
                        isGuest: !p.isGuest,
                      }))
                    }
                    className={`px-2 py-2 rounded-xl text-xs font-black border cursor-pointer whitespace-nowrap shrink-0 ${
                      editingPlayerData.player.isGuest
                        ? 'bg-amber-400 border-amber-500 text-stone-950'
                        : 'bg-stone-100 border-stone-300 text-stone-600'
                    }`}
                  >
                    {editingPlayerData.player.isGuest ? '게스트✓' : '정회원'}
                  </button>
                  {(() => {
                    const ep = editingPlayerData.player;
                    const cleanName = ep.name.replace(/\(본인\)/g, '').trim();
                    const memberPool = [...(club?.members || []), ...myJoinedClubs.flatMap((c) => c.members || [])];
                    const matchedMem = memberPool.find((m) => m.name.trim() === cleanName);
                    const effBirth = ep.birthDate || matchedMem?.birthDate;
                    const effOverride =
                      ep.isSeniorOverride !== undefined ? ep.isSeniorOverride : matchedMem?.isSeniorOverride;
                    const isSen = isSeniorPlayer(
                      { birthDate: effBirth, isSeniorOverride: effOverride },
                      seniorAgeThreshold
                    );
                    return (
                      <button
                        type="button"
                        data-testid="btn-editor-toggle-senior"
                        onClick={() =>
                          updatePlayer(editingPlayerData.group.groupId, ep.id, (p) => ({
                            ...p,
                            isSeniorOverride: !isSen,
                          }))
                        }
                        className={`px-2 py-2 rounded-xl text-xs font-black border cursor-pointer whitespace-nowrap shrink-0 ${
                          isSen
                            ? 'bg-amber-500 border-amber-600 text-stone-950 shadow-2xs'
                            : 'bg-stone-100 border-stone-300 text-stone-600'
                        }`}
                      >
                        {isSen ? '시니어✓' : '일반부'}
                      </button>
                    );
                  })()}
                </div>
                {duplicatePlayerNameSet.has(editingPlayerData.player.name.replace(/\(본인\)/g, '').trim()) && (
                  <div
                    data-testid="editor-dup-name-notice"
                    className="text-[11px] font-bold text-purple-900 bg-purple-50 border border-purple-200 rounded-xl px-2.5 py-1.5"
                  >
                    👥 동명이인 참가자가 있습니다. 우측 <b>[일반부 / 시니어✓]</b> 구분이 맞는지 확인해 주세요.
                  </div>
                )}
              </div>

              {scoringMethod === 'FOURSOME' && (
                <div className="flex items-center justify-between gap-2 bg-indigo-50 border border-indigo-200 rounded-xl px-3 py-2">
                  <span className="text-[11px] font-black text-indigo-950 shrink-0">
                    🏟️ 소속 클럽명 (포섬 대항전)
                  </span>
                  <input
                    type="text"
                    data-testid="input-editor-player-clubname"
                    value={editingPlayerData.player.clubName || ''}
                    onChange={(e) =>
                      updatePlayer(editingPlayerData.group.groupId, editingPlayerData.player.id, (p) => ({
                        ...p,
                        clubName: e.target.value,
                      }))
                    }
                    placeholder="예: A클럽"
                    className="w-32 px-2 py-1 bg-white border border-indigo-300 rounded-lg text-xs font-bold text-stone-900 text-right"
                  />
                </div>
              )}

              {/* 상단: 홀별 합계 vs 기준 총타수(종이 카드) 실시간 비교 관리 */}
              {(() => {
                const totalHoleCount = editingPlayerData.group.courses.length * 9;
                const holeVals = Object.values(editingPlayerData.player.scores || {}).filter(
                  (v) => typeof v === 'number' && v > 0
                );
                const hasHoleScores = holeVals.length > 0;
                const holeSum = holeVals.reduce((a, b) => a + b, 0);
                const targetTotal =
                  Number(editingPlayerData.player.reportedTotal) > 0
                    ? Number(editingPlayerData.player.reportedTotal)
                    : holeSum;
                const diff = hasHoleScores ? holeSum - targetTotal : 0;
                const isMatched = !hasHoleScores || diff === 0;
                const selectedHole = Math.min(totalHoleCount, Math.max(1, editingPlayerCtx?.activeHole || 1));
                const courseIdx = Math.floor((selectedHole - 1) / 9);
                const courseLetter = editingPlayerData.group.courses[courseIdx] || COURSE_LETTERS[courseIdx] || 'A';
                const holeInCourse = ((selectedHole - 1) % 9) + 1;
                const selectedHoleScore = Number(editingPlayerData.player.scores?.[selectedHole]) || 3;

                const adjustSelectedHole = (delta: number) => {
                  updatePlayer(editingPlayerData.group.groupId, editingPlayerData.player.id, (p) => {
                    const prevVal = Number(p.scores?.[selectedHole]) || 3;
                    const nextVal = Math.max(1, Math.min(12, prevVal + delta));
                    const nextScores = { ...(p.scores || {}), [selectedHole]: nextVal };
                    const nextSum = Object.values(nextScores).reduce((a, b) => a + (Number(b) || 0), 0);
                    const det = editingPlayerData.group.detectedCourses || [];
                    const grpCourses = editingPlayerData.group.courses || [];
                    const isSparseEdit =
                      editingPlayerData.group.rowMappingMode !== 'STRICT_LETTER' &&
                      !grpCourses.every((tc) => det.includes(tc)) &&
                      det.length === grpCourses.length;
                    const rawKey =
                      editingPlayerData.group.projectedSourceCourses?.[courseIdx] ||
                      (isSparseEdit ? det[courseIdx] || courseLetter : courseLetter);
                    const updatedRawCourseHoles = {
                      ...(p.allCourseScores?.[rawKey] || {}),
                      [holeInCourse]: nextVal,
                    };
                    let updatedRawCourseSum = 0;
                    for (let hi = 1; hi <= 9; hi++) {
                      updatedRawCourseSum += Number(updatedRawCourseHoles[hi]) || 0;
                    }
                    const nextAllCourseScores = p.allCourseScores
                      ? {
                          ...p.allCourseScores,
                          [rawKey]: updatedRawCourseHoles,
                        }
                      : undefined;
                    const nextAllCourseTotals =
                      p.allCourseTotals && updatedRawCourseSum > 0
                        ? { ...p.allCourseTotals, [rawKey]: updatedRawCourseSum }
                        : p.allCourseTotals;
                    const nextCourseTotals = p.courseTotals
                      ? {
                          ...p.courseTotals,
                          [courseLetter]: Array.from(
                            { length: 9 },
                            (_, i) => Number(nextScores[courseIdx * 9 + i + 1]) || 0
                          ).reduce((a, b) => a + b, 0),
                        }
                      : undefined;
                    return {
                      ...p,
                      useDirectTotal: false,
                      scores: nextScores,
                      courseTotals: nextCourseTotals,
                      allCourseScores: nextAllCourseScores,
                      allCourseTotals: nextAllCourseTotals,
                      // 기준 총타수(reportedTotal)는 유지하여 홀별 합계와 실시간 비교 가능!
                      reportedTotal: Number(p.reportedTotal) > 0 ? Number(p.reportedTotal) : nextSum,
                    };
                  });
                };

                const editorAudit = checkScoreboardPlayerMismatch(
                  editingPlayerData.player,
                  editingPlayerData.group.courses
                );
                const isAuditClean = !editorAudit.hasMismatch && isMatched;

                return (
                  <>
                    {/* 중간: 코스별(9홀씩) 구분된 홀 선택 그리드 */}
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-black text-stone-800 whitespace-nowrap">
                          홀별 타수 선택 (9홀씩 구분)
                        </span>
                        <span className="text-[10.5px] font-bold text-stone-500 whitespace-nowrap">
                          선택 홀을 아래 − / + 로 조정
                        </span>
                      </div>

                      <div className="space-y-2" data-testid="editor-courses-9hole-sections">
                        {editingPlayerData.group.courses.map((cCode, cIdx) => {
                          const startH = cIdx * 9 + 1;
                          const endH = startH + 8;
                          const cStatus = getCourseMismatchStatus(
                            editingPlayerData.player,
                            cCode,
                            cIdx,
                            editingPlayerData.group.courses,
                            matchedCourseObj,
                            editingPlayerData.group.holePars
                          );
                          const cSum = cStatus.holeSum;
                          const pSub = cStatus.paperSub;
                          const cBad = cStatus.isBad;

                          return (
                            <div
                              key={`${cCode}_${cIdx}`}
                              data-testid={`editor-9hole-section-${cCode}`}
                              data-mismatch={cBad ? 'true' : 'false'}
                              className={`rounded-2xl p-2.5 border-2 space-y-2 ${
                                cBad
                                  ? 'bg-yellow-100/90 border-amber-400'
                                  : 'bg-stone-50/90 border-stone-200'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 px-0.5">
                                <span className="text-[11px] font-black text-emerald-950 flex items-center gap-1">
                                  <span>⛳</span>
                                  <span>
                                    {cCode}코스 ({startH}~{endH}번홀)
                                  </span>
                                </span>
                                <button
                                  type="button"
                                  data-testid={`btn-edit-paper-subtotal-${cCode}`}
                                  aria-label={`${cCode}코스 종이 소계 수정`}
                                  onClick={() =>
                                    setEditingPaperSubCtx({
                                      groupId: editingPlayerData.group.groupId,
                                      playerId: editingPlayerData.player.id,
                                      courseCode: cCode,
                                      courseIdx: cIdx,
                                      draftValue: String(pSub > 0 ? pSub : cSum > 0 ? cSum : 33),
                                    })
                                  }
                                  className={`text-[11px] font-black px-2 py-1 rounded-lg inline-flex items-center gap-1 cursor-pointer active:scale-95 transition shadow-2xs ${
                                    cBad
                                      ? 'bg-rose-100 hover:bg-rose-200 text-rose-700 border border-rose-400'
                                      : 'bg-emerald-100 hover:bg-emerald-200 text-emerald-900 border border-emerald-300'
                                  }`}
                                >
                                  <span>
                                    {cBad ? '⚠️ ' : ''}
                                    소계 {cSum > 0 ? `${cSum}타` : '-'}
                                    {cBad
                                      ? cStatus.reason === 'HOLE_COUNT'
                                        ? ` · ${cStatus.filledHoles}/9홀만 인식됨 (빈 홀 확인)`
                                        : cStatus.reason === 'TOTAL_ONLY'
                                        ? ' · 총합 칸 확인'
                                        : pSub > 0
                                        ? ` ≠ 종이 ${pSub}타`
                                        : ' · 오인식 의심'
                                      : pSub > 0
                                      ? ' ✓'
                                      : ''}
                                  </span>
                                  <span className="text-[10px] opacity-85" aria-hidden="true">
                                    ✏️
                                  </span>
                                </button>
                              </div>

                              <div className="grid grid-cols-5 gap-1.5">
                                {Array.from({ length: 9 }, (_, i) => {
                                  const h = startH + i;
                                  const holeInSeg = i + 1;
                                  const isSelected = selectedHole === h;
                                  const val = editingPlayerData.player.scores?.[h];
                                  return (
                                    <button
                                      key={h}
                                      type="button"
                                      data-testid={`btn-select-hole-${h}`}
                                      onClick={() =>
                                        setEditingPlayerCtx((prev) =>
                                          prev ? { ...prev, activeHole: h } : prev
                                        )
                                      }
                                      className={`py-1.5 rounded-xl border-2 text-center cursor-pointer transition ${
                                        isSelected
                                          ? 'bg-emerald-700 border-emerald-700 text-white shadow-sm'
                                          : 'bg-white border-stone-200 text-stone-800 hover:border-emerald-300'
                                      }`}
                                    >
                                      <div
                                        className={`text-[9px] font-bold leading-tight ${
                                          isSelected ? 'text-emerald-200' : 'text-stone-500'
                                        }`}
                                      >
                                        {cCode}-{holeInSeg}
                                        <span className="opacity-75"> ({h}H)</span>
                                      </div>
                                      <div className="text-sm font-black leading-tight mt-0.5">
                                        {val || '-'}
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* 하단: 선택한 홀 타수 ± 조정 패널 (기존 1~8타 버튼 대체) */}
                      <div
                        data-testid="hole-stepper-panel"
                        className="mt-2 bg-gradient-to-br from-emerald-50 via-white to-teal-50 border-2 border-emerald-400 rounded-2xl p-3 space-y-2.5 shadow-2xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-700 text-white text-xs font-black">
                            <span>⛳ {selectedHole}번홀 ({courseLetter}-{holeInCourse})</span>
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              data-testid="btn-prev-hole"
                              disabled={selectedHole <= 1}
                              onClick={() =>
                                setEditingPlayerCtx((prev) =>
                                  prev ? { ...prev, activeHole: Math.max(1, selectedHole - 1) } : prev
                                )
                              }
                              className="px-2.5 py-1 rounded-lg bg-white border border-stone-300 text-[11px] font-black text-stone-700 disabled:opacity-40 cursor-pointer hover:bg-stone-100"
                            >
                              ◀ 이전홀
                            </button>
                            <button
                              type="button"
                              data-testid="btn-next-hole"
                              disabled={selectedHole >= totalHoleCount}
                              onClick={() =>
                                setEditingPlayerCtx((prev) =>
                                  prev ? { ...prev, activeHole: Math.min(totalHoleCount, selectedHole + 1) } : prev
                                )
                              }
                              className="px-2.5 py-1 rounded-lg bg-white border border-stone-300 text-[11px] font-black text-stone-700 disabled:opacity-40 cursor-pointer hover:bg-stone-100"
                            >
                              다음홀 ▶
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-3 items-center gap-2.5">
                          <button
                            type="button"
                            data-testid="btn-hole-minus"
                            onClick={() => adjustSelectedHole(-1)}
                            className="py-3.5 rounded-2xl bg-white hover:bg-rose-50 active:scale-95 border-2 border-rose-300 text-rose-700 font-black text-2xl shadow-xs cursor-pointer transition flex items-center justify-center"
                            aria-label="선택 홀 1타 빼기"
                          >
                            −
                          </button>

                          <div className="text-center bg-white rounded-2xl py-2 border-2 border-emerald-200">
                            <div
                              data-testid="selected-hole-stroke-value"
                              className="text-2xl font-black text-emerald-950 leading-tight"
                            >
                              {editingPlayerData.player.scores?.[selectedHole] ? `${selectedHoleScore}타` : '-'}
                            </div>
                            <div className="text-[10px] font-bold text-stone-500 mt-0.5">
                              선택 홀 타수
                            </div>
                          </div>

                          <button
                            type="button"
                            data-testid="btn-hole-plus"
                            onClick={() => adjustSelectedHole(1)}
                            className="py-3.5 rounded-2xl bg-emerald-700 hover:bg-emerald-800 active:scale-95 border-2 border-emerald-700 text-white font-black text-2xl shadow-xs cursor-pointer transition flex items-center justify-center"
                            aria-label="선택 홀 1타 더하기"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* 제일 아래: 홀별 합계 vs 기준 총타수 비교 검산 패널 */}
                    <div
                      data-testid="editor-bottom-compare-panel"
                      className={`border-2 rounded-2xl p-3 space-y-2.5 ${
                        isAuditClean
                          ? 'bg-emerald-50 border-emerald-400'
                          : 'bg-yellow-100 border-amber-500'
                      }`}
                    >
                      <div className="grid grid-cols-2 gap-2">
                        <div className="bg-white rounded-xl p-2.5 border border-stone-300 text-center">
                          <div className="text-[10.5px] font-black text-stone-500">홀별 합계 (자동)</div>
                          <div
                            data-testid="editor-hole-sum-value"
                            className={`text-xl font-black mt-0.5 ${
                              isAuditClean ? 'text-emerald-800' : 'text-rose-700'
                            }`}
                          >
                            {hasHoleScores ? `${holeSum}타` : '-'}
                          </div>
                        </div>

                        <div className="bg-white rounded-xl p-2 border border-emerald-200 text-center flex flex-col justify-between">
                          <div className="text-[10.5px] font-black text-stone-500">기준 총타수 (카드 기재)</div>
                          <div className="flex items-center justify-center gap-1.5 mt-0.5">
                            <button
                              type="button"
                              data-testid="btn-editor-total-minus"
                              onClick={() => {
                                updatePlayer(editingPlayerData.group.groupId, editingPlayerData.player.id, (p) => ({
                                  ...p,
                                  useDirectTotal: !hasHoleScores,
                                  reportedTotal: Math.max(9, targetTotal - 1),
                                }));
                              }}
                              className="w-7 h-7 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-400 font-black text-base text-emerald-900 cursor-pointer flex items-center justify-center active:scale-95"
                            >
                              −
                            </button>
                            <span
                              data-testid="editor-total-value"
                              className="min-w-[44px] text-center text-lg font-black text-stone-900"
                            >
                              {targetTotal}타
                            </span>
                            <button
                              type="button"
                              data-testid="btn-editor-total-plus"
                              onClick={() => {
                                updatePlayer(editingPlayerData.group.groupId, editingPlayerData.player.id, (p) => ({
                                  ...p,
                                  useDirectTotal: !hasHoleScores,
                                  reportedTotal: targetTotal + 1,
                                }));
                              }}
                              className="w-7 h-7 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-400 font-black text-base text-emerald-900 cursor-pointer flex items-center justify-center active:scale-95"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      </div>

                      {hasHoleScores && (
                        <div className="space-y-1.5">
                          <div
                            data-testid="editor-total-compare-bar"
                            className={`rounded-xl px-3 py-2 text-[11px] font-black flex items-center justify-between gap-2 ${
                              isAuditClean
                                ? 'bg-emerald-700 text-white'
                                : 'bg-yellow-200 border-2 border-amber-600 text-stone-950'
                            }`}
                          >
                            <span className="truncate">
                              {isAuditClean
                                ? `✅ 완벽 일치! 홀합 ${holeSum}타 = 종이 ${targetTotal}타`
                                : diff !== 0
                                ? `⚠️ 합계 불일치 (${diff > 0 ? `+${diff}` : diff}타 차이: 홀합 ${holeSum} ≠ 종이 ${targetTotal})`
                                : `⚠️ 코스별 소계 불일치 확인 필요`}
                            </span>
                            {!isAuditClean && (
                              <button
                                type="button"
                                data-testid="btn-sync-target-to-holesum"
                                onClick={() =>
                                  updatePlayer(editingPlayerData.group.groupId, editingPlayerData.player.id, (p) => {
                                    const syncedSubs: Record<string, number> = { ...(p.paperCourseTotals || {}) };
                                    const syncedAllSubs: Record<string, number> = { ...(p.allPaperCourseTotals || {}) };
                                    editingPlayerData.group.courses.forEach((cCode, cIdx) => {
                                      let s = 0;
                                      for (let i = 1; i <= 9; i++) s += Number(p.scores?.[cIdx * 9 + i]) || 0;
                                      const rawK = editingPlayerData.group.projectedSourceCourses?.[cIdx] || cCode;
                                      if (s > 0) {
                                        syncedSubs[cCode] = s;
                                        syncedAllSubs[cCode] = s;
                                        syncedAllSubs[rawK] = s;
                                      }
                                    });
                                    return {
                                      ...p,
                                      useDirectTotal: false,
                                      reportedTotal: holeSum,
                                      rawPaperReportedTotal: holeSum,
                                      paperCourseTotals:
                                        Object.keys(syncedSubs).length > 0 ? syncedSubs : undefined,
                                      allPaperCourseTotals:
                                        Object.keys(syncedAllSubs).length > 0 ? syncedAllSubs : undefined,
                                    };
                                  })
                                }
                                className="px-2.5 py-1 rounded-lg bg-stone-950 hover:bg-stone-800 text-amber-300 text-[10.5px] font-black shrink-0 cursor-pointer whitespace-nowrap"
                              >
                                홀합({holeSum}타) 맞음 확정
                              </button>
                            )}
                          </div>

                          {editingPlayerData.group.courses.length > 1 && (
                            <div className="space-y-1.5">
                              <div className="grid grid-cols-2 gap-1.5">
                                {editingPlayerData.group.courses.map((cCode, cIdx) => {
                                  let cSum = 0;
                                  for (let i = 1; i <= 9; i++) {
                                    cSum += Number(editingPlayerData.player.scores?.[cIdx * 9 + i]) || 0;
                                  }
                                  const pSub =
                                    Number(
                                      editingPlayerData.player.paperCourseTotals?.[cCode] ||
                                        editingPlayerData.player.allPaperCourseTotals?.[cCode]
                                    ) || 0;
                                  const cBad = pSub > 0 && cSum > 0 && pSub !== cSum;
                                  const adjustPaperSub = (delta: number) => {
                                    updatePlayer(editingPlayerData.group.groupId, editingPlayerData.player.id, (p) => {
                                      const rawK = editingPlayerData.group.projectedSourceCourses?.[cIdx] || cCode;
                                      const base =
                                        Number(p.paperCourseTotals?.[cCode] || p.allPaperCourseTotals?.[rawK] || p.allPaperCourseTotals?.[cCode]) ||
                                        cSum ||
                                        33;
                                      const nextVal = Math.max(9, base + delta);
                                      const nextSubs = { ...(p.paperCourseTotals || {}), [cCode]: nextVal };
                                      const nextAllSubs = { ...(p.allPaperCourseTotals || {}), [cCode]: nextVal, [rawK]: nextVal };
                                      const sumAllSubs = editingPlayerData.group.courses.reduce(
                                        (acc, cc) => acc + (Number(nextSubs[cc] || nextAllSubs[cc]) || 0),
                                        0
                                      );
                                      const allCoursesHaveSub = editingPlayerData.group.courses.every(
                                        (cc) => Number(nextSubs[cc] || nextAllSubs[cc]) > 0
                                      );
                                      return {
                                        ...p,
                                        paperCourseTotals: nextSubs,
                                        allPaperCourseTotals: nextAllSubs,
                                        reportedTotal: allCoursesHaveSub ? sumAllSubs : p.reportedTotal,
                                      };
                                    });
                                  };
                                  return (
                                    <div
                                      key={cCode}
                                      className={`px-2 py-1.5 rounded-xl border text-[10.5px] font-black flex items-center justify-between gap-1 ${
                                        cBad
                                          ? 'bg-amber-300 border-amber-700 text-stone-950'
                                          : 'bg-white border-emerald-300 text-emerald-900'
                                      }`}
                                    >
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setEditingPlayerCtx((prev) =>
                                            prev ? { ...prev, activeHole: cIdx * 9 + 1 } : prev
                                          )
                                        }
                                        className="text-left cursor-pointer truncate"
                                      >
                                        <div>{cCode}코스 홀합 {cSum}타</div>
                                        <div className="text-[9.5px] opacity-85">
                                          {pSub > 0 ? `종이 ${pSub}타` : '종이소계 미입력'}
                                        </div>
                                      </button>
                                      <div className="flex items-center gap-0.5 shrink-0">
                                        <button
                                          type="button"
                                          data-testid={`btn-paper-sub-minus-${cCode}`}
                                          onClick={() => adjustPaperSub(-1)}
                                          className="w-5 h-5 rounded bg-white/90 border border-stone-300 text-stone-800 flex items-center justify-center cursor-pointer"
                                        >
                                          −
                                        </button>
                                        <button
                                          type="button"
                                          data-testid={`btn-paper-sub-plus-${cCode}`}
                                          onClick={() => adjustPaperSub(1)}
                                          className="w-5 h-5 rounded bg-white/90 border border-stone-300 text-stone-800 flex items-center justify-center cursor-pointer"
                                        >
                                          +
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </>
                );
              })()}

              {!isIndividual && (() => {
                const sim = findSimilarClubMember(editingPlayerData.player.name, clubMemberNames);
                if (!sim) return null;
                return (
                  <div className="flex items-center gap-1.5 text-xs bg-emerald-50 border border-emerald-200 rounded-xl p-2">
                    <span className="font-bold text-stone-600">클럽 명단 추천:</span>
                    <button
                      type="button"
                      onClick={() =>
                        updatePlayer(editingPlayerData.group.groupId, editingPlayerData.player.id, (p) => ({
                          ...p,
                          name: sim,
                        }))
                      }
                      className="px-2.5 py-1 bg-emerald-700 text-white font-black rounded-lg text-xs cursor-pointer"
                    >
                      &lsquo;{sim}&rsquo; 님으로 교정
                    </button>
                  </div>
                );
              })()}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => deletePlayer(editingPlayerData.group.groupId, editingPlayerData.player.id)}
                  className="px-3.5 py-3 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 font-black text-xs rounded-xl cursor-pointer shrink-0"
                >
                  🗑️ 삭제
                </button>
                <button
                  type="button"
                  data-testid="btn-editor-confirm-done"
                  onClick={() => setEditingPlayerCtx(null)}
                  className="flex-1 py-3 bg-emerald-700 hover:bg-emerald-800 text-white font-black text-sm rounded-xl cursor-pointer shadow-md"
                >
                  ✓ 수정 완료 (즉시 반영)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUB-MODAL 1-B: 9-Hole Paper Subtotal 1-Second Editor (Top-Anchored)   */}
      {/* ===================================================================== */}
      {editingPaperSubCtx && editingPlayerData && (() => {
        const { courseCode, courseIdx, draftValue } = editingPaperSubCtx;
        const cStatus = getCourseMismatchStatus(
          editingPlayerData.player,
          courseCode,
          courseIdx,
          editingPlayerData.group.courses,
          matchedCourseObj,
          editingPlayerData.group.holePars
        );
        const cSum = cStatus.holeSum;
        const pSub = cStatus.paperSub;
        const parsedDraft = parseInt(draftValue, 10);
        const safeDraftNum = Number.isFinite(parsedDraft)
          ? Math.max(9, Math.min(120, parsedDraft))
          : pSub > 0
          ? pSub
          : cSum > 0
          ? cSum
          : 33;
        const diffVal = cSum > 0 && pSub > 0 ? cSum - pSub : 0;

        return (
          <div
            data-testid="paper-subtotal-editor-modal"
            className="fixed inset-0 z-[110] bg-black/75 flex items-start justify-center p-0 sm:px-4 sm:pt-0 sm:pb-4 animate-fadeIn"
            onClick={() => setEditingPaperSubCtx(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white w-full max-w-md rounded-t-none rounded-b-3xl shadow-2xl border-b-2 sm:border-x-2 border-emerald-500 overflow-hidden max-h-[94dvh] flex flex-col"
            >
              <div className="px-3.5 pb-3 pt-[max(0.875rem,env(safe-area-inset-top))] bg-emerald-900 text-white flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    data-testid="btn-paper-sub-modal-back"
                    onClick={() => setEditingPaperSubCtx(null)}
                    className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-black cursor-pointer shrink-0 transition"
                  >
                    ← 이전
                  </button>
                  <div className="min-w-0">
                    <div className="font-black text-sm truncate">
                      ✏️ {courseCode}코스 종이 소계 수정
                    </div>
                    <div className="text-[11px] font-bold text-emerald-200 truncate">
                      {editingPlayerData.group.groupNumber} · {editingPlayerData.player.name}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {editingPlayerData.group.imageUrl && (
                    <button
                      type="button"
                      data-testid="btn-paper-sub-modal-original"
                      onClick={() => openGroupOriginalPhotoZoom(editingPlayerData.group, 0)}
                      className="px-2.5 py-1 bg-amber-400 hover:bg-amber-300 text-stone-950 rounded-lg text-[11px] font-black cursor-pointer whitespace-nowrap shrink-0"
                    >
                      📸 원본
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="닫기"
                    onClick={() => setEditingPaperSubCtx(null)}
                    className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="p-4 space-y-3.5 overflow-y-auto">
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3 text-center">
                    <div className="text-[11px] font-bold text-emerald-800">
                      {courseCode}코스 9홀 합계
                    </div>
                    <div className="text-2xl font-black text-emerald-950 mt-0.5">
                      {cSum > 0 ? `${cSum}타` : '-'}
                    </div>
                  </div>
                  <div
                    className={`rounded-2xl border p-3 text-center ${
                      cStatus.isBad
                        ? 'bg-rose-50 border-rose-300'
                        : 'bg-stone-50 border-stone-200'
                    }`}
                  >
                    <div
                      className={`text-[11px] font-bold ${
                        cStatus.isBad ? 'text-rose-700' : 'text-stone-600'
                      }`}
                    >
                      AI가 읽은 종이 숫자
                    </div>
                    <div
                      className={`text-2xl font-black mt-0.5 ${
                        cStatus.isBad ? 'text-rose-700' : 'text-stone-900'
                      }`}
                    >
                      {pSub > 0 ? `${pSub}타` : '미입력'}
                    </div>
                  </div>
                </div>

                {cStatus.isBad && diffVal !== 0 && (
                  <div className="rounded-xl bg-amber-50 border border-amber-300 px-3 py-2 text-xs font-bold text-amber-950 leading-relaxed">
                    💡 9개 홀 타수가 모두 맞고 <strong>종이 소계 숫자만 AI가 잘못 읽었다면</strong> 아래 녹색 버튼을 한 번만 누르면 바로 흰색(정상)으로 확정됩니다.
                  </div>
                )}

                {cSum > 0 && (
                  <button
                    type="button"
                    data-testid="btn-confirm-paper-sub-equals-holesum"
                    onClick={() => {
                      applyCoursePaperSubtotal(
                        editingPlayerData.group,
                        editingPlayerData.player.id,
                        courseCode,
                        courseIdx,
                        cSum
                      );
                      onShowToast?.(`✅ ${courseCode}코스 종이 소계를 ${cSum}타로 맞췄습니다.`);
                      setEditingPaperSubCtx(null);
                    }}
                    className="w-full py-3.5 px-3 bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-500 hover:to-teal-600 text-white font-black text-xs sm:text-sm rounded-2xl shadow-md cursor-pointer active:scale-[0.99] transition"
                  >
                    ✅ 홀 합계({cSum}타)가 맞음 — 종이 숫자도 {cSum}타로 맞추기
                  </button>
                )}

                <div className="rounded-2xl bg-stone-50 border border-stone-200 p-3 space-y-2.5">
                  <div className="text-xs font-black text-stone-800">
                    종이에 실제로 적힌 {courseCode}코스 숫자 직접 수정
                  </div>
                  <div className="flex items-center justify-center gap-2">
                    <button
                      type="button"
                      data-testid="btn-modal-paper-sub-minus"
                      onClick={() =>
                        setEditingPaperSubCtx((prev) =>
                          prev
                            ? {
                                ...prev,
                                draftValue: String(Math.max(9, safeDraftNum - 1)),
                              }
                            : prev
                        )
                      }
                      className="w-11 h-11 rounded-xl bg-white hover:bg-stone-100 border-2 border-stone-300 text-stone-900 font-black text-xl flex items-center justify-center cursor-pointer active:scale-95"
                    >
                      −
                    </button>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={9}
                      max={120}
                      data-testid="input-modal-paper-sub"
                      value={draftValue}
                      onChange={(e) => {
                        const raw = e.target.value.replace(/[^\d]/g, '').slice(0, 3);
                        setEditingPaperSubCtx((prev) =>
                          prev ? { ...prev, draftValue: raw } : prev
                        );
                      }}
                      className="w-24 h-11 text-center text-xl font-black text-stone-950 bg-white border-2 border-emerald-400 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    <button
                      type="button"
                      data-testid="btn-modal-paper-sub-plus"
                      onClick={() =>
                        setEditingPaperSubCtx((prev) =>
                          prev
                            ? {
                                ...prev,
                                draftValue: String(Math.min(120, safeDraftNum + 1)),
                              }
                            : prev
                        )
                      }
                      className="w-11 h-11 rounded-xl bg-white hover:bg-stone-100 border-2 border-stone-300 text-stone-900 font-black text-xl flex items-center justify-center cursor-pointer active:scale-95"
                    >
                      +
                    </button>
                  </div>
                  <button
                    type="button"
                    data-testid="btn-save-modal-paper-sub"
                    onClick={() => {
                      applyCoursePaperSubtotal(
                        editingPlayerData.group,
                        editingPlayerData.player.id,
                        courseCode,
                        courseIdx,
                        safeDraftNum
                      );
                      onShowToast?.(`💾 ${courseCode}코스 종이 숫자를 ${safeDraftNum}타로 저장했습니다.`);
                      setEditingPaperSubCtx(null);
                    }}
                    className="w-full py-2.5 px-3 bg-stone-900 hover:bg-stone-800 text-amber-300 font-black text-xs sm:text-sm rounded-xl cursor-pointer active:scale-[0.99] transition"
                  >
                    💾 종이 숫자 {safeDraftNum}타로 저장
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ===================================================================== */}
      {/* SUB-MODAL 2: Fullscreen Original Scorecard Photo Zoom                 */}
      {/* ===================================================================== */}
      {zoomedPhotoUrl && (
        <div
          onClick={() => {
            setZoomedPhotoUrl(null);
            setZoomedPhotoGroupMeta(null);
          }}
          className="fixed inset-0 z-[115] bg-black/90 flex flex-col items-center justify-center p-3 gap-2.5"
        >
          <div className="w-full max-w-2xl flex flex-col gap-2 text-white">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-black truncate">
                  {zoomedPhotoGroupMeta
                    ? `📸 ${zoomedPhotoGroupMeta.groupNumber} 원본 스코어카드`
                    : '📸 원본 스코어카드 확대 보기'}
                </div>
                {zoomedPhotoGroupMeta && zoomedPhotoGroupMeta.playerNames.length > 0 && (
                  <div className="text-[11px] text-amber-300 font-bold truncate">
                    팀 확인: {zoomedPhotoGroupMeta.playerNames.join(' · ')}
                  </div>
                )}
              </div>
              <div className="flex gap-2 shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const fileLabel = zoomedPhotoGroupMeta?.groupNumber
                      ? `${zoomedPhotoGroupMeta.groupNumber}_`
                      : 'original_';
                    triggerDownload(zoomedPhotoUrl, `scorecard_${fileLabel}${heldDate}.jpg`);
                  }}
                  className="px-3 py-1.5 bg-emerald-600 rounded-lg text-xs font-black flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>원본 저장</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setZoomedPhotoUrl(null);
                    setZoomedPhotoGroupMeta(null);
                  }}
                  className="px-3 py-1.5 bg-white/20 rounded-lg text-xs font-black cursor-pointer whitespace-nowrap"
                >
                  닫기 ✕
                </button>
              </div>
            </div>
            {zoomedPhotoGroupMeta && zoomedPhotoGroupMeta.urls.length > 1 && (
              <div className="flex items-center gap-1.5 flex-wrap">
                {zoomedPhotoGroupMeta.urls.map((u, idx) => (
                  <button
                    key={`${idx}-${u.slice(0, 24)}`}
                    type="button"
                    data-testid={`btn-zoom-switch-photo-${idx + 1}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setZoomedPhotoUrl(u);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-black border cursor-pointer transition ${
                      zoomedPhotoUrl === u
                        ? 'bg-amber-400 text-stone-950 border-amber-300'
                        : 'bg-white/10 text-white border-white/30 hover:bg-white/20'
                    }`}
                  >
                    사진 {idx + 1}
                  </button>
                ))}
              </div>
            )}
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={zoomedPhotoUrl}
            alt={
              zoomedPhotoGroupMeta
                ? `${zoomedPhotoGroupMeta.groupNumber} 원본 스코어카드`
                : '원본 스코어카드'
            }
            onClick={(e) => e.stopPropagation()}
            className="max-h-[80vh] max-w-full rounded-2xl object-contain border border-white/20"
          />
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUB-MODAL 3: 1080p Generated Award Card Preview & Download            */}
      {/* ===================================================================== */}
      {generatedCardUrl && (
        <div
          data-testid="generated-1080p-card-modal"
          className="fixed inset-0 z-[115] bg-black/85 flex items-center justify-center p-3"
        >
          <div className="bg-white w-full max-w-md rounded-3xl overflow-hidden shadow-2xl border-2 border-amber-400 flex flex-col max-h-[92vh]">
            <div className="px-4 py-3 bg-emerald-900 text-white flex items-center justify-between">
              <span className="font-black text-sm truncate">{cardPreviewTitle}</span>
              <button
                type="button"
                onClick={() => setGeneratedCardUrl(null)}
                className="w-7 h-7 rounded-full bg-white/20 flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            </div>
            {!isIndividual && groups.length > 0 && (
              <div className="px-3 py-2 bg-stone-50 border-b border-stone-200 flex items-center gap-1.5 overflow-x-auto">
                {groups.map((grp) => (
                  <button
                    key={grp.groupId}
                    type="button"
                    onClick={() => handleGenerateOfficialGroupCard(grp)}
                    className="px-2.5 py-1 bg-white hover:bg-emerald-50 border border-emerald-300 text-emerald-900 rounded-lg text-[11px] font-black shrink-0 cursor-pointer"
                  >
                    📋 {grp.groupNumber} 공식표
                  </button>
                ))}
                <button
                  type="button"
                  onClick={handleGenerate1080pCard}
                  className="px-2.5 py-1 bg-amber-100 hover:bg-amber-200 border border-amber-400 text-amber-950 rounded-lg text-[11px] font-black shrink-0 cursor-pointer"
                >
                  🏆 전체 순위표
                </button>
              </div>
            )}
            <div className="p-3 overflow-y-auto bg-stone-100 flex justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={generatedCardUrl}
                alt="공식 결과표"
                className="w-full rounded-xl shadow-md border border-stone-300"
              />
            </div>
            <div className="p-3 bg-white border-t border-stone-200 flex gap-2">
              <button
                type="button"
                onClick={() =>
                  triggerDownload(generatedCardUrl, `${(club?.name || '나의 라운드')}_스트로크결과표_${heldDate}.png`)
                }
                className="flex-1 py-3 bg-emerald-700 hover:bg-emerald-800 text-white font-black text-xs rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>이미지 저장 (PNG)</span>
              </button>
              <button
                type="button"
                onClick={() => setGeneratedCardUrl(null)}
                className="px-4 py-3 bg-stone-200 text-stone-800 font-black text-xs rounded-xl cursor-pointer"
              >
                닫기
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUB-POPUP 0: 📸 스코어카드 사진 판독(카메라·갤러리) / ✏️ 직접 타수 입력 전용 팝업창 */}
      {/* ===================================================================== */}
      {inputPopupMode !== null && (
        <div
          data-testid="quick-input-method-popup"
          className="fixed inset-0 z-[102] bg-black/75 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 animate-fadeIn"
        >
          <div className="bg-white w-full max-w-lg max-h-[90vh] rounded-3xl shadow-2xl border-2 border-emerald-500 overflow-hidden flex flex-col">
            {/* Header with [← 이전] and [✕ 닫기] */}
            <div className="px-4 py-3 bg-gradient-to-r from-emerald-900 via-emerald-800 to-teal-800 text-white flex items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                data-testid="btn-back-from-input-popup"
                onClick={() => setInputPopupMode(null)}
                className="px-2.5 py-1 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-black cursor-pointer shrink-0 transition"
              >
                ← 이전
              </button>
              <div className="min-w-0 flex-1 text-center">
                <h4 className="font-black text-sm truncate">
                  {inputPopupMode === 'PHOTO_SCOPE'
                    ? '🏛️ 클럽 모임 확인'
                    : inputPopupMode === 'PHOTO'
                    ? '📸 스코어카드 사진 판독'
                    : '✏️ 사진 없이 타수 직접 입력'}
                </h4>
                <p className="text-[10.5px] font-bold text-emerald-200 truncate">
                  {courseName || '파크골프장'} · {selectedCourses.join('·')}코스 ({totalHolesCount}홀)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInputPopupMode(null)}
                aria-label="닫기"
                className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer shrink-0 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Popup Body */}
            <div className="p-4 overflow-y-auto space-y-3.5 overscroll-contain">
              {inputPopupMode === 'PHOTO_SCOPE' ? (
                <div data-testid="photo-scope-confirm-step" className="space-y-3.5 text-center py-2">
                  {myJoinedClubs.length === 1 ? (
                    <>
                      <div className="p-4 rounded-2xl bg-emerald-50 border-2 border-emerald-200 space-y-1.5">
                        <div className="text-2xl">🏛️</div>
                        <h5 className="text-base sm:text-lg font-black text-emerald-950">
                          ‘{myJoinedClubs[0].name}’ 클럽 모임 성적표인가요?
                        </h5>
                        <p className="text-xs font-bold text-emerald-800 leading-relaxed">
                          클럽 모임으로 선택하면 회원 명단({myJoinedClubs[0].members?.length || 0}명)으로 흘림체 이름을 자동 교정해 더 정확하게 판독합니다.
                        </p>
                      </div>
                      <div className="space-y-2.5">
                        <button
                          type="button"
                          data-testid="btn-scope-confirm-single-club"
                          onClick={() => {
                            setTargetSyncClubId(myJoinedClubs[0].id);
                            setOcrRosterMode('CLUB');
                            setInputPopupMode('PHOTO');
                          }}
                          className="w-full py-4 px-4 rounded-2xl bg-gradient-to-r from-emerald-700 to-teal-700 hover:from-emerald-600 hover:to-teal-600 text-white font-black text-sm sm:text-base shadow-md cursor-pointer active:scale-[0.98] transition"
                        >
                          ✅ 네, ‘{myJoinedClubs[0].name}’ 모임입니다
                        </button>
                        <button
                          type="button"
                          data-testid="btn-scope-choose-general"
                          onClick={() => {
                            setOcrRosterMode('GENERAL');
                            setInputPopupMode('PHOTO');
                          }}
                          className="w-full py-3.5 px-4 rounded-2xl bg-stone-100 hover:bg-stone-200 text-stone-800 border border-stone-300 font-black text-xs sm:text-sm cursor-pointer transition"
                        >
                          🌐 아니오, 일반(친선) 촬영입니다
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="p-4 rounded-2xl bg-emerald-50 border-2 border-emerald-200 space-y-1">
                        <div className="text-2xl">🏛️</div>
                        <h5 className="text-base sm:text-lg font-black text-emerald-950">
                          어느 클럽 모임의 성적표인가요?
                        </h5>
                        <p className="text-xs font-bold text-emerald-800">
                          클럽을 선택하면 해당 클럽 회원 명단으로 이름을 자동 교정합니다.
                        </p>
                      </div>
                      <div className="space-y-2 max-h-[45vh] overflow-y-auto pr-0.5">
                        {myJoinedClubs.map((mc) => (
                          <button
                            key={mc.id}
                            type="button"
                            data-testid={`btn-scope-select-club-${mc.id}`}
                            onClick={() => {
                              setTargetSyncClubId(mc.id);
                              setOcrRosterMode('CLUB');
                              setInputPopupMode('PHOTO');
                            }}
                            className="w-full py-3.5 px-4 rounded-2xl bg-emerald-700 hover:bg-emerald-600 text-white font-black text-sm shadow-sm flex items-center justify-between gap-2 cursor-pointer active:scale-[0.98] transition"
                          >
                            <span className="truncate">🏛️ {mc.name}</span>
                            <span className="text-[11px] font-bold text-emerald-200 shrink-0">
                              회원 {mc.members?.length || 0}명 ➔
                            </span>
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        data-testid="btn-scope-choose-general"
                        onClick={() => {
                          setOcrRosterMode('GENERAL');
                          setInputPopupMode('PHOTO');
                        }}
                        className="w-full py-3.5 px-4 rounded-2xl bg-stone-100 hover:bg-stone-200 text-stone-800 border border-stone-300 font-black text-xs sm:text-sm cursor-pointer transition"
                      >
                        🌐 클럽 모임 아님 · 그냥 일반 촬영
                      </button>
                    </>
                  )}
                </div>
              ) : inputPopupMode === 'PHOTO' ? (
                <div className="space-y-3 text-center">
                  {/* 🏛️ 바탕화면 사진 판독 전용: [🌐 그냥 일반 분석] vs [🏛️ 내 클럽 모임 분석 (회원명단 우선 자동교정)] 심플 2버튼 */}
                  {isOpenTournament && !club && myJoinedClubs.length > 0 && (
                    <div
                      data-testid="ocr-roster-mode-bar"
                      className="p-2 bg-stone-100 border border-stone-200 rounded-2xl space-y-1.5 text-left"
                    >
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          data-testid="btn-ocr-mode-general"
                          onClick={() => setOcrRosterMode('GENERAL')}
                          className={`py-2 px-2.5 rounded-xl text-xs font-black transition cursor-pointer text-center ${
                            ocrRosterMode === 'GENERAL'
                              ? 'bg-stone-900 text-white shadow-xs'
                              : 'bg-white text-stone-600 border border-stone-200 hover:bg-stone-50'
                          }`}
                        >
                          🌐 그냥 일반 분석
                        </button>
                        <button
                          type="button"
                          data-testid="btn-ocr-mode-club"
                          onClick={() => setOcrRosterMode('CLUB')}
                          className={`py-2 px-2.5 rounded-xl text-xs font-black transition cursor-pointer text-center truncate ${
                            ocrRosterMode === 'CLUB'
                              ? 'bg-emerald-700 text-white shadow-xs ring-2 ring-emerald-300'
                              : 'bg-white text-emerald-900 border border-emerald-200 hover:bg-emerald-50'
                          }`}
                        >
                          🏛️ 클럽 모임 ({(myJoinedClubs.find((c) => c.id === targetSyncClubId) || myJoinedClubs[0]).name})
                        </button>
                      </div>
                      {ocrRosterMode === 'CLUB' && (
                        <div className="flex items-center justify-between gap-2 px-1 text-[11px] font-bold text-emerald-900">
                          <span className="truncate">
                            ✓ 회원 명단({clubMemberNames.length}명) 우선 적용 · 흘림체 이름 자동 교정
                          </span>
                          {myJoinedClubs.length > 1 && (
                            <select
                              data-testid="select-ocr-roster-club"
                              value={targetSyncClubId}
                              onChange={(e) => setTargetSyncClubId(e.target.value)}
                              className="px-2 py-0.5 bg-white border border-emerald-300 rounded-lg text-[11px] font-black text-emerald-950 shrink-0"
                            >
                              {myJoinedClubs.map((mc) => (
                                <option key={mc.id} value={mc.id}>
                                  {mc.name}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* 🖼️ 갤러리(앨범) 다중 선택 전용 */}
                  <input
                    ref={fileInputRef}
                    data-testid="input-quick-scoring-gallery"
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleFileChange}
                    className="hidden"
                  />

                  {stagedPhotos.length === 0 ? (
                    <div className="space-y-3">
                      {!isIndividual && savedCount > 0 && (
                        <div
                          data-testid="photo-staging-dashboard"
                          className="bg-emerald-950 text-white rounded-2xl p-3.5 shadow-md border border-emerald-700 text-left space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <div className="text-[11px] font-bold text-emerald-300">📊 촬영 현황 계기판</div>
                              <div className="text-base sm:text-lg font-black text-white">
                                📸 지금까지 총 {savedCount}장 저장됨
                              </div>
                            </div>
                            <button
                              type="button"
                              data-testid="btn-go-review-from-empty-dashboard"
                              onClick={() => {
                                setInputPopupMode(null);
                                setStep('REVIEW');
                              }}
                              className="px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 text-xs font-black cursor-pointer shrink-0 shadow-xs"
                            >
                              📊 {savedCount}장 결과 보기
                            </button>
                          </div>
                          <p className="text-[11px] font-bold text-emerald-100">
                            다음 {savedCount + 1}번째 사진부터 이어서 촬영하세요 (앞선 {savedCount}장과 중복 자동 체크)
                          </p>
                        </div>
                      )}

                      <div className="bg-emerald-50/80 border-2 border-dashed border-emerald-400 rounded-2xl p-4 space-y-3">
                        <div className="space-y-1">
                          <p className="text-sm font-black text-emerald-950">
                            {isIndividual
                              ? '스코어카드 사진을 스캔하거나 갤러리에서 선택하세요'
                              : '네모 스캔으로 연속 촬영하거나 갤러리에서 한꺼번에 선택하세요'}
                          </p>
                          <p className="text-[11px] text-emerald-800 font-bold">
                            찍는 즉시 AI가 미리 읽고 중복 촬영까지 자동 체크합니다 (10장마다 안전 임시저장 안내)
                          </p>
                        </div>

                        <button
                          type="button"
                          data-testid="btn-quick-scoring-scan-guide"
                          onClick={() => {
                            setLastPhotoSource('SCAN');
                            setShowScanCamera(true);
                          }}
                          className="w-full py-3.5 px-3 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-stone-950 font-black text-xs sm:text-sm rounded-xl shadow-md flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition"
                        >
                          <Camera className="w-4 h-4 shrink-0" />
                          <span>📐 네모 가이드 스캔 촬영 (가로 4:3 · 세로 3:4 자동 크롭)</span>
                        </button>

                        <button
                          type="button"
                          data-testid="btn-quick-scoring-gallery"
                          onClick={() => {
                            setLastPhotoSource('GALLERY');
                            fileInputRef.current?.click();
                          }}
                          className="w-full py-3.5 px-3 bg-gradient-to-r from-teal-700 to-cyan-800 hover:from-teal-600 hover:to-cyan-700 text-white font-black text-xs sm:text-sm rounded-xl shadow-md flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition whitespace-nowrap"
                        >
                          <ImageIcon className="w-4 h-4 text-amber-300 shrink-0" />
                          <span>갤러리에서 선택</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3 text-left">
                      {/* 📊 통합 촬영 현황 계기판 (기존 초록 요약 바 + 노란 경고 박스 통합) */}
                      <div
                        data-testid="photo-staging-dashboard"
                        className="bg-gradient-to-br from-emerald-950 via-emerald-900 to-teal-900 text-white rounded-2xl p-3.5 shadow-md border border-emerald-600/60 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[10.5px] font-bold text-emerald-300">📊 촬영 현황 계기판</div>
                            <div className="text-base sm:text-lg font-black tracking-tight text-white">
                              📸 지금까지 총 <span className="text-amber-300">{totalEffectiveCount}</span>장 촬영됨
                            </div>
                            {(savedCount > 0 || excludedDupCount > 0) && (
                              <div className="text-[11px] font-bold text-emerald-100 mt-0.5">
                                {savedCount > 0
                                  ? `앞선 저장 ${savedCount}장 + 지금 대기 ${effectiveStagedEntries.length}장`
                                  : `대기 ${effectiveStagedEntries.length}장`}
                                {excludedDupCount > 0
                                  ? ` · 총 ${savedCount + stagedPhotos.length}장 중 중복 ${excludedDupCount}장 자동 제외`
                                  : ''}
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            data-testid="btn-clear-all-staged-photos"
                            onClick={() => {
                              clearPreOcrCache();
                              setStagedPhotos([]);
                              setDupOverrideById({});
                              setCheckpointDismissedAtCount(0);
                              setRestoredDraftCount(0);
                              setShowBatchCheckpointPopup(false);
                              void clearStagedPhotoDraft(stagedDraftScopeKey);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 border border-rose-300/40 text-[11px] font-black text-rose-200 cursor-pointer shrink-0 transition"
                          >
                            전체 비우기
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-black">
                          <span className="px-2 py-0.5 rounded-full bg-emerald-600/80 border border-emerald-400/40 text-white">
                            ✅ 판독완료 {preDoneCount}장
                          </span>
                          {preLoadingCount > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-400 text-stone-950">
                              ⚡ AI 읽는 중 {preLoadingCount}장
                            </span>
                          )}
                          {compressProgress && (
                            <span className="px-2 py-0.5 rounded-full bg-sky-400 text-stone-950">
                              📦 최적화 중 ({compressProgress.done}/{compressProgress.total})
                            </span>
                          )}
                          {excludedDupCount > 0 && (
                            <span
                              data-testid="badge-dashboard-dup-count"
                              className="px-2 py-0.5 rounded-full bg-orange-500 text-white"
                            >
                              ⚠️ 중복 {excludedDupCount}장 제외
                            </span>
                          )}
                          {pastChronicleDupWarningCount > 0 && (
                            <span
                              data-testid="badge-dashboard-past-dup-warning"
                              className="px-2 py-0.5 rounded-full bg-amber-400 text-stone-950"
                            >
                              ⚠️ 기존 실록 중복 {pastChronicleDupWarningCount}장 (진행 가능)
                            </span>
                          )}
                          {restoredDraftCount > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-white/15 border border-white/25 text-emerald-100">
                              🔄 직전 촬영 복구됨
                            </span>
                          )}
                        </div>
                      </div>

                      {/* 썸네일 이미지 + 바로 옆 [ + ] 추가 버튼 그리드 */}
                      <div
                        data-testid="staged-photos-plus-grid"
                        className="grid grid-cols-3 gap-2.5"
                      >
                        {stagedPhotos.map((entry, idx) => {
                          const preSt = preOcrStatusMap[entry.key];
                          const dupInfo = duplicateInfoById[entry.id];
                          const override = dupOverrideById[entry.id];
                          const isExcludedDup = Boolean(
                            dupInfo &&
                              (dupInfo.matchedType === 'PAST_CHRONICLE'
                                ? override === 'EXCLUDE'
                                : override !== 'INCLUDE')
                          );
                          const isPastChronicleWarning = Boolean(
                            dupInfo && dupInfo.matchedType === 'PAST_CHRONICLE' && !isExcludedDup
                          );
                          const isSameSessionForceIncluded = Boolean(
                            dupInfo && dupInfo.matchedType !== 'PAST_CHRONICLE' && !isExcludedDup
                          );
                          const displayNum = savedCount + idx + 1;

                          return (
                            <div
                              key={entry.id}
                              data-testid={`staged-photo-item-${idx}`}
                              onClick={() => {
                                setZoomedPhotoGroupMeta(null);
                                setZoomedPhotoUrl(entry.src);
                              }}
                              className={`relative rounded-2xl overflow-hidden border-2 bg-stone-900 aspect-[4/3] shadow-xs cursor-pointer group ${
                                isExcludedDup || isPastChronicleWarning
                                  ? 'border-amber-500 ring-2 ring-amber-300/70'
                                  : 'border-emerald-500'
                              }`}
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={entry.src}
                                alt={`${displayNum}번 스코어카드`}
                                className={`w-full h-full object-cover ${isExcludedDup ? 'opacity-55' : ''}`}
                              />
                              <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 bg-emerald-950/90 text-amber-300 text-[10px] font-black rounded-md border border-amber-400/40">
                                {displayNum}번장
                              </span>

                              {isExcludedDup && dupInfo ? (
                                <div
                                  data-testid={`staged-photo-dup-badge-${idx}`}
                                  onClick={(e) => e.stopPropagation()}
                                  className="absolute bottom-1 left-1 right-1 px-1.5 py-1 rounded-lg bg-amber-500/95 text-stone-950 text-[9px] font-black flex items-center justify-between gap-1 shadow-xs"
                                >
                                  <span className="truncate">
                                    ⚠️ {dupInfo.matchedLabel} 중복 (제외)
                                  </span>
                                  <button
                                    type="button"
                                    data-testid={`btn-toggle-dup-include-${idx}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setDupOverrideById((prev) => ({ ...prev, [entry.id]: 'INCLUDE' }));
                                    }}
                                    className="px-1.5 py-0.5 rounded bg-stone-950 text-white text-[8.5px] font-black shrink-0 cursor-pointer"
                                  >
                                    포함
                                  </button>
                                </div>
                              ) : isPastChronicleWarning && dupInfo ? (
                                <div
                                  data-testid={`staged-photo-dup-badge-${idx}`}
                                  onClick={(e) => e.stopPropagation()}
                                  className="absolute bottom-1 left-1 right-1 px-1.5 py-1 rounded-lg bg-amber-400/95 text-stone-950 text-[9px] font-black flex items-center justify-between gap-1 shadow-xs"
                                >
                                  <span className="truncate">
                                    ⚠️ {dupInfo.matchedLabel} 중복
                                  </span>
                                  <button
                                    type="button"
                                    data-testid={`btn-toggle-dup-include-${idx}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setDupOverrideById((prev) => ({ ...prev, [entry.id]: 'EXCLUDE' }));
                                    }}
                                    className="px-1.5 py-0.5 rounded bg-stone-950 text-white text-[8.5px] font-black shrink-0 cursor-pointer"
                                  >
                                    제외
                                  </button>
                                </div>
                              ) : isSameSessionForceIncluded ? (
                                <div
                                  data-testid={`staged-photo-dup-badge-${idx}`}
                                  onClick={(e) => e.stopPropagation()}
                                  className="absolute bottom-1 left-1 right-1 px-1.5 py-1 rounded-lg bg-emerald-700/95 text-white text-[9px] font-black flex items-center justify-between gap-1 shadow-xs"
                                >
                                  <span className="truncate">✅ 포함됨 (중복 해제)</span>
                                  <button
                                    type="button"
                                    data-testid={`btn-toggle-dup-include-${idx}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setDupOverrideById((prev) => ({ ...prev, [entry.id]: 'EXCLUDE' }));
                                    }}
                                    className="px-1.5 py-0.5 rounded bg-white/20 text-white text-[8.5px] font-black shrink-0 cursor-pointer"
                                  >
                                    제외
                                  </button>
                                </div>
                              ) : (
                                preSt && (
                                  <span
                                    data-testid={`staged-photo-ocr-status-${idx}`}
                                    className={`absolute bottom-1.5 left-1.5 right-1.5 px-1.5 py-0.5 rounded-md text-[9.5px] font-black text-center truncate shadow-2xs ${
                                      preSt === 'DONE'
                                        ? 'bg-emerald-600/95 text-white border border-emerald-300/60'
                                        : preSt === 'LOADING'
                                        ? 'bg-amber-400/95 text-stone-950 border border-amber-600/40'
                                        : 'bg-stone-800/90 text-amber-200'
                                    }`}
                                  >
                                    {preSt === 'DONE'
                                      ? '✅ 미리 판독완료'
                                      : preSt === 'LOADING'
                                      ? '⚡ AI 미리 읽는중'
                                      : '대기 중'}
                                  </span>
                                )
                              )}

                              <button
                                type="button"
                                data-testid={`btn-remove-staged-photo-${idx}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setStagedPhotos((prev) => prev.filter((item) => item.id !== entry.id));
                                  setDupOverrideById((prev) => {
                                    if (!(entry.id in prev)) return prev;
                                    const next = { ...prev };
                                    delete next[entry.id];
                                    return next;
                                  });
                                }}
                                className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center text-xs font-black cursor-pointer shadow-xs"
                                aria-label={`${displayNum}번 사진 삭제`}
                              >
                                ✕
                              </button>
                            </div>
                          );
                        })}

                        {/* ➕ 방금 찍은 이미지 바로 옆 플러스(+) 추가 카드 */}
                        <div
                          data-testid="tile-add-more-staged-photo"
                          className="rounded-2xl border-2 border-dashed border-emerald-500 bg-emerald-50/90 hover:bg-emerald-100/90 aspect-[4/3] flex flex-col justify-between overflow-hidden shadow-2xs transition"
                        >
                          <button
                            type="button"
                            data-testid="btn-add-more-staged-photo"
                            disabled={isParsingOcr}
                            onClick={() => {
                              if (lastPhotoSource === 'GALLERY') {
                                fileInputRef.current?.click();
                              } else {
                                setShowScanCamera(true);
                              }
                            }}
                            className="flex-1 w-full flex flex-col items-center justify-center gap-0.5 px-1 pt-1.5 cursor-pointer active:scale-95 transition"
                          >
                            <span className="w-8 h-8 rounded-full bg-emerald-700 text-white flex items-center justify-center shadow-xs">
                              <Plus className="w-5 h-5 stroke-[3]" />
                            </span>
                            <span className="text-[11px] font-black text-emerald-950 leading-tight mt-0.5">
                              + 1장 더 추가
                            </span>
                          </button>

                          {/* 하단 스캔/앨범 즉시 전환 미니 바 */}
                          <div className="grid grid-cols-2 border-t border-emerald-300/80 bg-white/90 text-[10px] font-black">
                            <button
                              type="button"
                              data-testid="btn-plus-scan-guide"
                              disabled={isParsingOcr}
                              onClick={(e) => {
                                e.stopPropagation();
                                setLastPhotoSource('SCAN');
                                setShowScanCamera(true);
                              }}
                              className={`py-1.5 px-1 flex items-center justify-center gap-0.5 cursor-pointer transition truncate ${
                                lastPhotoSource === 'SCAN'
                                  ? 'bg-amber-400 text-stone-950'
                                  : 'text-amber-900 bg-amber-50/90 hover:bg-amber-100'
                              }`}
                            >
                              📐 스캔
                            </button>
                            <button
                              type="button"
                              data-testid="btn-plus-gallery"
                              disabled={isParsingOcr}
                              onClick={(e) => {
                                e.stopPropagation();
                                setLastPhotoSource('GALLERY');
                                fileInputRef.current?.click();
                              }}
                              className={`py-1.5 px-1 border-l border-emerald-200 flex items-center justify-center gap-0.5 cursor-pointer transition ${
                                lastPhotoSource === 'GALLERY'
                                  ? 'bg-teal-700 text-white'
                                  : 'text-teal-900 hover:bg-teal-50'
                              }`}
                            >
                              <span>🖼️ 앨범</span>
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* ✅ 다 넣고 난 뒤 누르는 하단 [확인] 버튼 */}
                      <button
                        type="button"
                        data-testid="btn-run-quick-ocr"
                        disabled={isParsingOcr}
                        onClick={() => void handleRunOcr()}
                        className="w-full py-3.5 px-4 bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-500 hover:to-teal-600 disabled:opacity-50 text-white font-black rounded-2xl shadow-lg cursor-pointer transition active:scale-[0.99] flex flex-col items-center justify-center gap-0.5 border-2 border-emerald-400/50"
                      >
                        {isParsingOcr ? (
                          <div className="flex items-center gap-2 text-base">
                            <Sparkles className="w-5 h-5 text-amber-300 animate-spin" />
                            <span>
                              {ocrProgress
                                ? `AI 스코어카드 분석 중... (${ocrProgress.done} / ${ocrProgress.total}장)`
                                : `${effectiveStagedEntries.length}장 스코어카드 분석 중...`}
                            </span>
                          </div>
                        ) : (
                          <>
                            <div className="flex items-center gap-1.5 text-sm sm:text-base font-black">
                              <Check className="w-5 h-5 text-amber-300 stroke-[3] shrink-0" />
                              <span>
                                {excludedDupCount > 0
                                  ? `확인 · 중복 ${excludedDupCount}장 제외, 총 ${totalEffectiveCount}장 결과 보기`
                                  : `확인 · 지금까지 ${totalEffectiveCount}장의 사진이 있습니다`}
                              </span>
                            </div>
                            <span className="text-[11px] font-bold text-emerald-100">
                              {effectiveStagedEntries.length === 0
                                ? `중복 사진 ${excludedDupCount}장 정리하기`
                                : preDoneCount === effectiveStagedEntries.length
                                ? '모두 미리 판독 완료 · 누르면 바로 결과 열기 ⚡'
                                : preDoneCount > 0
                                ? `${effectiveStagedEntries.length}장 중 ${preDoneCount}장 미리 완료 · 누르면 바로 분석`
                                : '고속 AI 분석 후 결과표 열기'}
                            </span>
                          </>
                        )}
                      </button>
                    </div>
                  )}

                  {ocrNotice && (
                    <div className="p-2.5 bg-amber-50 border border-amber-300 rounded-xl text-xs font-bold text-amber-950 text-left">
                      {ocrNotice}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-stone-900">
                      ⚡ 참가자 이름 &amp; 최종 타수 빠른 추가 (기본 정회원 · 손님만 게스트 체크)
                    </span>
                    <span className="text-[11px] font-black text-emerald-700">현재 {totalPlayersCount}명</span>
                  </div>

                  {/* Quick Club Member Chips */}
                  {(club?.members || []) && (club?.members || []).length > 0 && (
                    <div className="space-y-1">
                      <span className="text-[10px] font-bold text-stone-500">우리 클럽 회원 원터치 선택:</span>
                      <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                        {(club?.members || []).slice(0, 24).map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              setManualName(m.name);
                              setManualGender(m.gender || 'M');
                              setManualIsGuest(false);
                            }}
                            className="px-2.5 py-1 bg-stone-100 hover:bg-emerald-100 border border-stone-200 rounded-lg text-[11px] font-bold text-stone-800 cursor-pointer"
                          >
                            + {m.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-12 gap-1.5 items-center">
                    <input
                      type="text"
                      data-testid="input-quick-manual-name"
                      value={manualName}
                      onChange={(e) => setManualName(e.target.value)}
                      placeholder="성명 (예: 홍길동)"
                      className="col-span-5 px-2.5 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-xs font-black text-stone-900"
                    />
                    <input
                      type="number"
                      data-testid="input-quick-manual-total"
                      value={manualTotal}
                      onChange={(e) => setManualTotal(e.target.value)}
                      placeholder="타수"
                      className="col-span-3 px-2 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-xs font-black text-center text-emerald-900"
                    />
                    <button
                      type="button"
                      onClick={() => setManualGender((g) => (g === 'M' ? 'F' : 'M'))}
                      className={`col-span-2 py-2.5 rounded-xl text-xs font-black border cursor-pointer ${
                        manualGender === 'F'
                          ? 'bg-pink-50 border-pink-300 text-pink-700'
                          : 'bg-blue-50 border-blue-300 text-blue-700'
                      }`}
                    >
                      {manualGender === 'F' ? '여' : '남'}
                    </button>
                    <button
                      type="button"
                      data-testid="btn-quick-manual-guest-toggle"
                      onClick={() => setManualIsGuest((v) => !v)}
                      className={`col-span-2 py-2.5 rounded-xl text-[11px] font-black border cursor-pointer ${
                        manualIsGuest
                          ? 'bg-amber-400 border-amber-500 text-stone-950'
                          : 'bg-stone-100 border-stone-300 text-stone-500'
                      }`}
                    >
                      {manualIsGuest ? '게스트✓' : '정회원'}
                    </button>
                  </div>

                  <button
                    type="button"
                    data-testid="btn-quick-manual-add"
                    onClick={() => {
                      if (!manualName.trim()) return;
                      ensureManualGroupAndAddPlayer(
                        manualName,
                        manualGender,
                        manualIsGuest,
                        parseInt(manualTotal, 10) || 60
                      );
                      setManualName('');
                      setManualIsGuest(false);
                    }}
                    className="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-black text-xs rounded-xl cursor-pointer flex items-center justify-center gap-1"
                  >
                    <Plus className="w-4 h-4" />
                    <span>명단에 추가</span>
                  </button>

                  {totalPlayersCount > 0 && (
                    <button
                      type="button"
                      data-testid="btn-manual-popup-go-review"
                      onClick={() => {
                        setInputPopupMode(null);
                        setStep('REVIEW');
                      }}
                      className="w-full py-3 bg-amber-400 hover:bg-amber-300 text-stone-950 font-black text-sm rounded-xl shadow-sm cursor-pointer"
                    >
                      입력된 {totalPlayersCount}명 검수 &amp; 등수표 보기 ▶
                    </button>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => setInputPopupMode(null)}
                className="w-full py-2.5 bg-stone-100 hover:bg-stone-200 text-stone-700 font-black text-xs rounded-xl cursor-pointer"
              >
                {step === 'REVIEW' || groups.length > 0
                  ? '← 이전 (점수 검수 화면)'
                  : '← 이전 (구장 · 코스 설정 화면)'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SUB-POPUP 0-B: 💾 10장 도달 시 자동 안전 임시 저장 및 이어찍기 권유 팝업 */}
      {showBatchCheckpointPopup && (
        <div
          data-testid="batch-checkpoint-popup"
          className="fixed inset-0 z-[105] bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 animate-fadeIn"
          onClick={() => setShowBatchCheckpointPopup(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-md rounded-3xl shadow-2xl border-2 border-emerald-500 overflow-hidden animate-scaleUp"
          >
            <div className="px-4 py-3 bg-gradient-to-r from-emerald-900 to-teal-800 text-white flex items-center justify-between gap-2">
              <h4 className="font-black text-sm truncate">
                💾 {effectiveStagedEntries.length}장 촬영 완료 · 중간 저장 안내
              </h4>
              <button
                type="button"
                onClick={() => setShowBatchCheckpointPopup(false)}
                aria-label="닫기"
                className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3.5 text-left">
              <p className="text-xs sm:text-sm font-bold text-stone-800 leading-relaxed">
                지금까지 찍은 <strong className="text-emerald-800">{effectiveStagedEntries.length}장</strong>을 안전하게 임시 저장한 뒤,{' '}
                <strong className="text-emerald-800">{totalEffectiveCount + 1}번째</strong> 사진부터 이어서 촬영하시는 것을 권장합니다.
              </p>
              <p className="text-[11px] font-bold text-stone-600">
                ※ 앞선 사진과의 중복 촬영도 계속 자동으로 체크됩니다.
              </p>
              <div className="flex flex-wrap gap-1.5 text-[11px] font-black">
                <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300">
                  유효 {effectiveStagedEntries.length}장
                </span>
                {excludedDupCount > 0 && (
                  <span className="px-2.5 py-1 rounded-full bg-orange-100 text-orange-900 border border-orange-300">
                    중복 {excludedDupCount}장 제외
                  </span>
                )}
                <span className="px-2.5 py-1 rounded-full bg-stone-100 text-stone-900 border border-stone-300">
                  누적 총 {totalEffectiveCount}장
                </span>
              </div>

              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  data-testid="btn-checkpoint-save-continue"
                  disabled={isParsingOcr}
                  onClick={() => void handleRunOcr({ stayInPhotoPopup: true })}
                  className="w-full py-3.5 px-3 bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-500 hover:to-teal-600 disabled:opacity-50 text-white font-black text-xs sm:text-sm rounded-2xl shadow-md cursor-pointer transition"
                >
                  ✅ {effectiveStagedEntries.length}장 임시 저장하고 이어서 촬영하기
                </button>
                <button
                  type="button"
                  data-testid="btn-checkpoint-save-review"
                  disabled={isParsingOcr}
                  onClick={() => void handleRunOcr({ stayInPhotoPopup: false })}
                  className="w-full py-3 px-3 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-stone-950 font-black text-xs sm:text-sm rounded-2xl shadow-xs cursor-pointer transition"
                >
                  📊 지금 총 {totalEffectiveCount}장 결과 바로 보기
                </button>
                <button
                  type="button"
                  data-testid="btn-checkpoint-dismiss"
                  onClick={() => {
                    setCheckpointDismissedAtCount(stagedPhotos.length);
                    setShowBatchCheckpointPopup(false);
                  }}
                  className="w-full py-2.5 px-3 bg-stone-100 hover:bg-stone-200 text-stone-700 font-black text-xs rounded-xl cursor-pointer transition"
                >
                  그냥 이대로 계속 찍기
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUB-POPUP: 전국 400+ 파크골프장 검색·선택 (선택 시 구장별 보유 코스 자동 반영) */}
      <CourseSearchModal
        isOpen={showCourseSearchPopup}
        onClose={() => setShowCourseSearchPopup(false)}
        onSelectCourse={(c) => {
          const updatedCourses = ParkOnStorage.getAllCourses();
          setAllCoursesList(updatedCourses);
          handleSelectFacilityCourse(c);
        }}
      />

      {/* SUB-POPUP: 동타자 코스별 합계 & 역순 홀 상세 비교 팝업 */}
      <TieBreakDetailModal
        isOpen={tieDetailTargetScore !== null}
        onClose={() => setTieDetailTargetScore(null)}
        tiedScore={tieDetailTargetScore || 0}
        tieRule={tieRule}
        candidates={allRankings
          .filter((r) => r.totalStrokes === tieDetailTargetScore)
          .map((ft) => ({
            playerId: ft.player.id,
            playerName: ft.player.name,
            groupLabel: ft.groupNumber,
            totalScore: ft.totalStrokes,
            displayRankLabel: ft.displayRankLabel,
            tieBreakReason: ft.tieBreakReason,
            decidingCourse: ft.decidingCourse,
            decidingHole: ft.decidingHole,
            courses: ft.courses,
            courseSums: ft.courseSums,
            fixedCourseHoles: ft.fixedCourseHoles,
            back6Sum: ft.back6Sum,
            back3Sum: ft.back3Sum,
            birthDate: ft.player.birthDate,
            isPlayoffWinner: ft.isPlayoffWinner,
          }))}
      />

      {/* SUB-POPUP: 1위 동타 연장전(서든데스/니어핀) 결과 입력 모달 */}
      <FirstPlacePlayoffModal
        isOpen={showFirstPlacePlayoffModal}
        onClose={() => setShowFirstPlacePlayoffModal(false)}
        tiedScore={allRankings.find((r) => r.isFirstPlaceTieGroup && r.totalStrokes > 0)?.totalStrokes || 0}
        currentResolution={playoffResolution}
        candidates={allRankings
          .filter((r) => r.isFirstPlaceTieGroup && r.totalStrokes > 0)
          .map((ft) => ({
            playerId: ft.player.id,
            playerName: ft.player.name,
            groupLabel: ft.groupNumber,
            totalScore: ft.totalStrokes,
            displayRankLabel: ft.displayRankLabel,
            tieBreakReason: ft.tieBreakReason,
            decidingCourse: ft.decidingCourse,
            decidingHole: ft.decidingHole,
            courses: ft.courses,
            courseSums: ft.courseSums,
            fixedCourseHoles: ft.fixedCourseHoles,
            back6Sum: ft.back6Sum,
            back3Sum: ft.back3Sum,
            birthDate: ft.player.birthDate,
            isPlayoffWinner: ft.isPlayoffWinner,
          }))}
        onConfirmWinner={(res) => {
          setPlayoffResolution(res);
          onShowToast?.(`🏆 1위 연장전 결과 '${res.winnerName}' 단독 우승으로 확정되었습니다!`);
        }}
        onResetPlayoff={() => {
          setPlayoffResolution(null);
          onShowToast?.('표준 백카운트 기준 순위로 복원되었습니다.');
        }}
      />

      {/* SUB-POPUP: 📂 최근 정리한 시합 성적 다시 보기 전용 팝업 모달 */}
      {showPastHistoryPopup && (
        <div
          data-testid="past-tournament-history-popup"
          className="fixed inset-0 z-[103] bg-black/75 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 animate-fadeIn"
          onClick={() => setShowPastHistoryPopup(false)}
        >
          <div
            className="bg-white w-full max-w-lg max-h-[88vh] rounded-3xl shadow-2xl border-2 border-indigo-400 overflow-hidden flex flex-col animate-scaleUp"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header with [← 이전] and [✕ 닫기] */}
            <div className="px-4 py-3 bg-gradient-to-r from-indigo-950 via-indigo-900 to-slate-900 text-white flex items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                data-testid="btn-back-from-history-popup"
                onClick={() => setShowPastHistoryPopup(false)}
                className="px-2.5 py-1 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-black cursor-pointer shrink-0 transition"
              >
                ← 이전
              </button>
              <div className="min-w-0 flex-1 text-center">
                <h4 className="font-black text-sm truncate">📂 지난 시합 성적 다시 보기</h4>
                <p className="text-[10.5px] font-bold text-indigo-200 truncate">
                  기본 {BASE_ORIGINAL_TOURNAMENT_LIMIT}건 원본 100% 보장 · 현재 {openTournamentHistory.length}건 보관 중
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPastHistoryPopup(false)}
                aria-label="닫기"
                className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer shrink-0 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* 30건 원본 보장 안내 & 이후 유저 선택 설정 바 */}
            <div className="px-4 py-2 bg-indigo-50 border-b border-indigo-200 flex items-center justify-between gap-2 shrink-0 flex-wrap">
              <span className="text-[11px] font-black text-indigo-950">
                📸 1~{BASE_ORIGINAL_TOURNAMENT_LIMIT}건은 원본 사진 그대로 보관 · 그 이후는 직접 선택
              </span>
              <button
                type="button"
                data-testid="btn-open-overflow-policy-from-history"
                onClick={() => {
                  setRememberOverflowChoice(overflowPolicy !== 'ASK');
                  setShowOverflowChoicePopup(true);
                }}
                className="px-2.5 py-1 rounded-lg bg-white hover:bg-indigo-100 border border-indigo-300 text-[10.5px] font-black text-indigo-900 cursor-pointer transition shrink-0"
              >
                ⚙️ {BASE_ORIGINAL_TOURNAMENT_LIMIT}건 이후:{' '}
                {overflowPolicy === 'KEEP_ALL_ORIGINAL'
                  ? '계속 원본 보관'
                  : overflowPolicy === 'KEEP_SCORES_ONLY_AFTER_30'
                  ? '이전은 등수만 보관'
                  : overflowPolicy === 'KEEP_LATEST_30'
                  ? '최신 30건만 유지'
                  : '그때그때 직접 선택'}
              </button>
            </div>

            {/* Body */}
            <div className="p-4 overflow-y-auto flex-1 space-y-2.5 overscroll-contain">
              {openTournamentHistory.length === 0 ? (
                <div className="p-8 text-center bg-stone-50 border-2 border-dashed border-stone-300 rounded-2xl space-y-2">
                  <div className="text-3xl">📭</div>
                  <div className="text-sm font-black text-stone-800">
                    아직 보관된 지난 시합 성적이 없습니다
                  </div>
                  <p className="text-xs font-medium text-stone-500 leading-relaxed">
                    스코어카드 사진을 넣어 <b>[결과 보기]</b>를 진행하시면<br />
                    우선 <b>{BASE_ORIGINAL_TOURNAMENT_LIMIT}건까지 원본 그대로</b> 자동 보관됩니다.
                  </p>
                </div>
              ) : (
                [...openTournamentHistory]
                  .sort((a, b) => {
                    const aDraft = a.quickScoreSettings?.recordStatus === 'DRAFT' ? 0 : 1;
                    const bDraft = b.quickScoreSettings?.recordStatus === 'DRAFT' ? 0 : 1;
                    return aDraft - bDraft;
                  })
                  .map((rec, idx) => {
                  const hasOriginal = hasTournamentOriginalPhotos(rec);
                  const isDraftRec = rec.quickScoreSettings?.recordStatus === 'DRAFT';
                  const savedGroupIdx = rec.quickScoreSettings?.lastActiveGroupIdx ?? 0;
                  return (
                    <div
                      key={rec.id}
                      data-testid={`past-tournament-history-item-${idx}`}
                      className={`flex items-center justify-between gap-2.5 rounded-2xl p-3 transition shadow-2xs border-2 ${
                        isDraftRec
                          ? 'bg-amber-50/85 hover:bg-amber-100/75 border-amber-400'
                          : 'bg-indigo-50/45 hover:bg-indigo-50 border-indigo-200'
                      }`}
                    >
                      <button
                        type="button"
                        data-testid={`btn-load-open-tournament-${idx}`}
                        onClick={() => {
                          handleLoadSavedOpenTournament(rec, true);
                          setShowPastHistoryPopup(false);
                        }}
                        className="flex-1 min-w-0 text-left cursor-pointer space-y-1"
                      >
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {isDraftRec ? (
                            <span
                              data-testid="badge-history-status-draft"
                              className="px-2 py-0.5 rounded-lg bg-amber-500 text-stone-950 text-[10.5px] font-black shrink-0"
                            >
                              ⏳ 집계 중 (수정 중)
                            </span>
                          ) : (
                            <span
                              data-testid="badge-history-status-confirmed"
                              className="px-2 py-0.5 rounded-lg bg-emerald-700 text-white text-[10.5px] font-black shrink-0"
                            >
                              ✅ 집계 완료
                            </span>
                          )}
                          <span className="text-xs sm:text-sm font-black text-stone-900 truncate">
                            {formatChronicleCourseTitle(rec)}
                          </span>
                          {!isDraftRec && rec.winnerScore > 0 && (
                            <span className="px-2 py-0.5 rounded-lg bg-amber-300/90 text-stone-950 text-[10.5px] font-black shrink-0">
                              🏆 1위 {rec.winnerName} {rec.winnerScore}타
                            </span>
                          )}
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[9.5px] font-black shrink-0 border ${
                              hasOriginal
                                ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                                : 'bg-stone-100 text-stone-600 border-stone-300'
                            }`}
                          >
                            {hasOriginal ? '📸 원본 보관' : '📝 등수표 보관'}
                          </span>
                        </div>
                        <div className="text-[11px] font-bold text-stone-600 truncate">
                          📅 {rec.heldAt} · ⛳ {rec.courseName} · 👥 참가 {rec.totalParticipants}명
                          {rec.totalHoles ? ` (${rec.totalHoles}홀)` : ''}
                          {isDraftRec ? ` · ${savedGroupIdx + 1}조 작업 위치 자동 복귀` : ''}
                        </div>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {!isDraftRec && Array.isArray(rec.quickScoreGroups) && rec.quickScoreGroups.length > 0 && (
                          <button
                            type="button"
                            data-testid={`btn-edit-open-tournament-${idx}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleLoadSavedOpenTournament(rec, true, 'REVIEW');
                              setShowPastHistoryPopup(false);
                            }}
                            className="px-2.5 py-2 rounded-xl text-[11px] font-black bg-white hover:bg-emerald-50 text-emerald-900 border border-emerald-300 cursor-pointer transition active:scale-95"
                            title="스코어판 점수 다시 수정"
                          >
                            ✏️ 수정
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            handleLoadSavedOpenTournament(rec, true);
                            setShowPastHistoryPopup(false);
                          }}
                          className={`px-3 py-2 rounded-xl text-xs font-black cursor-pointer transition active:scale-95 shadow-xs ${
                            isDraftRec
                              ? 'bg-amber-500 hover:bg-amber-400 text-stone-950'
                              : 'bg-indigo-700 hover:bg-indigo-800 text-white'
                          }`}
                        >
                          {isDraftRec ? '이어서 집계 ▶' : '결과 보기 ▶'}
                        </button>
                        <button
                          type="button"
                          data-testid={`btn-delete-open-tournament-${idx}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (window.confirm(`'${rec.title}' 기록을 보관함에서 삭제하시겠습니까?`)) {
                              deleteOpenTournamentRecordAsync(rec.id)
                                .then((updated) => setOpenTournamentHistory(updated))
                                .catch(() => {});
                              if (activeChronicleId === rec.id) {
                                setGroups([]);
                                setAutoSavedAt('');
                              }
                            }
                          }}
                          className="p-2 rounded-xl bg-white hover:bg-rose-50 text-stone-400 hover:text-rose-600 border border-stone-200 hover:border-rose-300 cursor-pointer transition active:scale-95"
                          title="기록 삭제"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer */}
            <div className="p-3 bg-stone-50 border-t border-stone-200 shrink-0">
              <button
                type="button"
                onClick={() => setShowPastHistoryPopup(false)}
                className="w-full py-3 bg-stone-800 hover:bg-stone-700 text-white font-black text-xs sm:text-sm rounded-2xl cursor-pointer transition active:scale-[0.99]"
              >
                ← 이전으로 (닫기)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SUB-POPUP: 기록 영구 삭제 재확인 모달 */}
      {confirmDeleteChronicle && (
        <div
          className="fixed inset-0 z-[10065] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setConfirmDeleteChronicle(false)}
        >
          <div
            data-testid="delete-chronicle-confirm-popup"
            className="bg-white w-full max-w-sm rounded-3xl overflow-hidden shadow-2xl border-2 border-rose-200 p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-black text-stone-900">
                  {isOpenTournament ? '시합 기록을 정말 삭제할까요?' : '연대기 기록을 정말 삭제할까요?'}
                </h3>
                <p className="text-xs text-stone-600 font-medium mt-1 leading-relaxed">
                  &ldquo;{eventTitle || courseName}&rdquo; 기록이 보관함에서 영구 삭제되며, 삭제 후에는 되돌릴 수 없습니다.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                data-testid="btn-cancel-delete-chronicle"
                onClick={() => setConfirmDeleteChronicle(false)}
                className="py-2.5 px-3 bg-stone-100 hover:bg-stone-200 text-stone-800 font-black text-xs rounded-xl cursor-pointer transition"
              >
                취소 (유지하기)
              </button>
              <button
                type="button"
                data-testid="btn-confirm-delete-active-chronicle"
                onClick={() => {
                  if (!activeChronicleId) return;
                  isDeletedRef.current = true;
                  setConfirmDeleteChronicle(false);
                  if (isIndividual) {
                    ParkOnStorage.deleteCompletedRound(activeChronicleId);
                    window.dispatchEvent(new Event('storage'));
                    onShowToast?.('🗑️ 해당 라운드가 나의 연대기에서 삭제되었습니다.');
                  } else if (isOpenTournament && !club) {
                    deleteOpenTournamentRecordAsync(activeChronicleId)
                      .then((updated) => setOpenTournamentHistory(updated))
                      .catch(() => {});
                    onShowToast?.('🗑️ 정리한 시합 성적 기록이 삭제되었습니다.');
                  } else if (club) {
                    const updated = ClubStorage.deleteClubChronicle(club.id, activeChronicleId);
                    if (updated && onClubUpdated) onClubUpdated(updated);
                    onShowToast?.('🗑️ 해당 시합 기록이 클럽 연대기에서 삭제되었습니다.');
                  }
                  if (enteredFromHistory) {
                    setGroups([]);
                    setAutoSavedAt('');
                    returnToPastHistoryList();
                  } else if (initialChronicle) {
                    onClose();
                  } else {
                    setGroups([]);
                    setAutoSavedAt('');
                    setIsResultConfirmed(false);
                    setStep('INPUT');
                  }
                }}
                className="py-2.5 px-3 bg-rose-600 hover:bg-rose-700 text-white font-black text-xs rounded-xl shadow-md cursor-pointer transition active:scale-95"
              >
                🗑️ 삭제 확정
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SUB-POPUP: 등수 매기는 옵션 선택 (경기방식 · 남녀/시니어 · 게스트 · 백카운트 · 독식방지) */}
      {showRankingOptionsPopup && (
        <div
          className="fixed inset-0 z-[10055] bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowRankingOptionsPopup(false)}
        >
          <div
            data-testid="ranking-options-popup"
            className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl border border-stone-200 flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="bg-gradient-to-r from-emerald-900 to-teal-800 text-white px-4 py-3.5 flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-black flex items-center gap-1.5">
                  <span>⚙️ 등수 매기는 옵션 선택</span>
                </h3>
                <p className="text-[11px] text-emerald-100/90 mt-0.5">
                  경기 방식·부문 구분·게스트·동타 기준 선택 후 순위표를 확인합니다
                </p>
              </div>
              <button
                type="button"
                data-testid="btn-close-ranking-options"
                onClick={() => setShowRankingOptionsPopup(false)}
                className="px-2.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-black cursor-pointer shrink-0 transition"
              >
                ✕ 닫기
              </button>
            </div>

            {/* Body */}
            <div className="p-4 overflow-y-auto space-y-4">
              {/* 1. 경기 방식 */}
              <div className="space-y-2">
                <div className="text-xs font-black text-stone-800">1. 경기 방식 선택</div>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    data-testid="opt-scoring-stroke"
                    onClick={() => setScoringMethod('STROKE')}
                    className={`p-2 rounded-xl border-2 text-left cursor-pointer transition ${
                      scoringMethod === 'STROKE'
                        ? 'bg-emerald-800 text-white border-emerald-800 shadow-sm'
                        : 'bg-white text-stone-700 border-stone-200 hover:border-emerald-300'
                    }`}
                  >
                    <div className="text-[11px] font-black">⛳ 스트로크</div>
                    <div
                      className={`text-[9.5px] mt-0.5 leading-tight ${
                        scoringMethod === 'STROKE' ? 'text-emerald-100' : 'text-stone-500'
                      }`}
                    >
                      기본 · 저타수순
                    </div>
                  </button>
                  <button
                    type="button"
                    data-testid="opt-scoring-newperio"
                    onClick={() => setScoringMethod('NEW_PERIO')}
                    className={`p-2 rounded-xl border-2 text-left cursor-pointer transition ${
                      scoringMethod === 'NEW_PERIO'
                        ? 'bg-emerald-800 text-white border-emerald-800 shadow-sm'
                        : 'bg-white text-stone-700 border-stone-200 hover:border-emerald-300'
                    }`}
                  >
                    <div className="text-[11px] font-black">🎲 신페리오</div>
                    <div
                      className={`text-[9.5px] mt-0.5 leading-tight ${
                        scoringMethod === 'NEW_PERIO' ? 'text-emerald-100' : 'text-stone-500'
                      }`}
                    >
                      핸디캡 네트점수
                    </div>
                  </button>
                  <button
                    type="button"
                    data-testid="opt-scoring-foursome"
                    onClick={() => setScoringMethod('FOURSOME')}
                    className={`p-2 rounded-xl border-2 text-left cursor-pointer transition ${
                      scoringMethod === 'FOURSOME'
                        ? 'bg-indigo-700 text-white border-indigo-800 shadow-sm'
                        : 'bg-white text-stone-700 border-stone-200 hover:border-indigo-300'
                    }`}
                  >
                    <div className="text-[11px] font-black">👥 포섬(팀전)</div>
                    <div
                      className={`text-[9.5px] mt-0.5 leading-tight ${
                        scoringMethod === 'FOURSOME' ? 'text-indigo-100' : 'text-stone-500'
                      }`}
                    >
                      2인1팀 · 총타/매치
                    </div>
                  </button>
                </div>

                {scoringMethod === 'NEW_PERIO' && (
                  <div
                    data-testid="new-perio-subpanel"
                    className="p-3 rounded-xl bg-emerald-50/90 border border-emerald-200 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-black text-emerald-950">
                        🎲 신페리오 세부 설정 (코스당 히든홀 6홀)
                      </span>
                      {newPerioMode === 'AUTO' && (
                        <button
                          type="button"
                          data-testid="btn-reroll-newperio-holes"
                          onClick={handleRerollNewPerioHoles}
                          className="px-2 py-1 rounded-lg bg-white hover:bg-emerald-100 text-emerald-900 border border-emerald-300 text-[10.5px] font-black cursor-pointer transition active:scale-95"
                        >
                          🔄 재추첨
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        data-testid="opt-newperio-auto"
                        onClick={() => setNewPerioMode('AUTO')}
                        className={`p-2 rounded-lg border text-left cursor-pointer transition ${
                          newPerioMode === 'AUTO'
                            ? 'bg-amber-400 text-stone-950 border-amber-500 shadow-xs'
                            : 'bg-white text-stone-700 border-stone-200'
                        }`}
                      >
                        <div className="text-[11px] font-black">🎲 자동 추첨 (코스당 6홀)</div>
                        <div
                          className={`text-[9.5px] mt-0.5 ${
                            newPerioMode === 'AUTO' ? 'text-stone-800 font-bold' : 'text-stone-500'
                          }`}
                        >
                          파3×3 + 파4×2 + 파5×1 (파22)
                        </div>
                      </button>
                      <button
                        type="button"
                        data-testid="opt-newperio-manual"
                        onClick={() => setNewPerioMode('MANUAL')}
                        className={`p-2 rounded-lg border text-left cursor-pointer transition ${
                          newPerioMode === 'MANUAL'
                            ? 'bg-amber-400 text-stone-950 border-amber-500 shadow-xs'
                            : 'bg-white text-stone-700 border-stone-200'
                        }`}
                      >
                        <div className="text-[11px] font-black">✋ 수동 선택 (본부 지정)</div>
                        <div
                          className={`text-[9.5px] mt-0.5 ${
                            newPerioMode === 'MANUAL' ? 'text-stone-800 font-bold' : 'text-stone-500'
                          }`}
                        >
                          코스별 1~9홀 직접 터치 지정
                        </div>
                      </button>
                    </div>

                    {/* 코스별 추첨/수동 히든홀 목록 & 실시간 파22 검증 배지 */}
                    <div className="space-y-2">
                      {selectedCourses.map((cCode, cIdx) => {
                        const key = String(cCode || '').trim().toUpperCase();
                        const pars = getCourseNineHolePars(key, cIdx);
                        const chosen = Array.isArray(newPerioHiddenHoles[key]) ? newPerioHiddenHoles[key] : [];
                        const check = validateNewPerioCourseHoles(chosen, pars);

                        return (
                          <div
                            key={key}
                            data-testid={`newperio-course-box-${key}`}
                            className="p-2 rounded-xl bg-white border border-emerald-200 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-black text-stone-800">
                                ⛳ {key}코스 히든홀
                              </span>
                              <span
                                data-testid={`newperio-badge-${key}`}
                                className={`px-2 py-0.5 rounded-md text-[10px] font-black border ${
                                  check.isValid
                                    ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                                    : 'bg-amber-100 text-amber-900 border-amber-300'
                                }`}
                              >
                                {check.label}
                              </span>
                            </div>

                            {newPerioMode === 'AUTO' ? (
                              <div
                                data-testid={`newperio-auto-list-${key}`}
                                className="flex flex-wrap gap-1"
                              >
                                {chosen.map((h) => (
                                  <span
                                    key={h}
                                    className="px-2 py-0.5 rounded-md bg-emerald-800 text-white text-[10px] font-black"
                                  >
                                    {h}홀(P{pars[h] || 4})
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <div className="grid grid-cols-5 sm:grid-cols-9 gap-1">
                                {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((h) => {
                                  const selected = chosen.includes(h);
                                  return (
                                    <button
                                      key={h}
                                      type="button"
                                      data-testid={`newperio-manual-hole-${key}-${h}`}
                                      onClick={() => handleToggleManualNewPerioHole(key, h)}
                                      className={`py-1 px-1 rounded-lg text-[10px] font-black border cursor-pointer transition ${
                                        selected
                                          ? 'bg-emerald-800 text-white border-emerald-900 shadow-2xs'
                                          : 'bg-stone-50 text-stone-600 border-stone-200 hover:border-emerald-300'
                                      }`}
                                    >
                                      {h}H(P{pars[h] || 4})
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {scoringMethod === 'FOURSOME' && (
                  <div
                    data-testid="foursome-submode-panel"
                    className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200 space-y-2"
                  >
                    <div className="text-[11px] font-black text-indigo-950">포섬 세부 채점 기준</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        data-testid="opt-foursome-stroke"
                        onClick={() => setFoursomeSubMode('STROKE')}
                        className={`p-2 rounded-lg border text-left cursor-pointer transition ${
                          foursomeSubMode === 'STROKE'
                            ? 'bg-indigo-700 text-white border-indigo-800 shadow-xs'
                            : 'bg-white text-stone-700 border-stone-200'
                        }`}
                      >
                        <div className="text-[11px] font-black">① 총타수 기준 (기본)</div>
                        <div
                          className={`text-[9.5px] mt-0.5 ${
                            foursomeSubMode === 'STROKE' ? 'text-indigo-100' : 'text-stone-500'
                          }`}
                        >
                          팀 홀 타수 합산 최저타순
                        </div>
                      </button>
                      <button
                        type="button"
                        data-testid="opt-foursome-match"
                        onClick={() => setFoursomeSubMode('MATCH')}
                        className={`p-2 rounded-lg border text-left cursor-pointer transition ${
                          foursomeSubMode === 'MATCH'
                            ? 'bg-indigo-700 text-white border-indigo-800 shadow-xs'
                            : 'bg-white text-stone-700 border-stone-200'
                        }`}
                      >
                        <div className="text-[11px] font-black">② 홀매치 기준</div>
                        <div
                          className={`text-[9.5px] mt-0.5 ${
                            foursomeSubMode === 'MATCH' ? 'text-indigo-100' : 'text-stone-500'
                          }`}
                        >
                          같은 조 맞대결 승점(3·1·0)
                        </div>
                      </button>
                    </div>
                    <button
                      type="button"
                      data-testid="opt-foursome-elder-toggle"
                      onClick={() => setFoursomeSeniorTieBreak((v) => !v)}
                      className={`w-full px-2.5 py-1.5 rounded-lg text-[11px] font-black border text-left cursor-pointer transition ${
                        foursomeSeniorTieBreak
                          ? 'bg-amber-100 text-amber-950 border-amber-300'
                          : 'bg-white text-stone-600 border-stone-200'
                      }`}
                    >
                      {foursomeSeniorTieBreak
                        ? '✓ 동타·동점 시 팀 합산 연장자 우선 적용 (기본 ON)'
                        : '동타·동점 시 공동 순위 처리 (연장자 우선 OFF)'}
                    </button>
                  </div>
                )}
              </div>

              {/* 2. 부문 구분 (통합 / 남녀 / 시니어 / 남녀+시니어) */}
              <div className="space-y-1.5">
                <div className="text-xs font-black text-stone-800">2. 부문 구분 (남녀 · 시니어부)</div>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { key: 'ALL', label: '🏆 통합 순위', desc: '전체 참가자 1개 순위표', testId: 'opt-div-all' },
                    { key: 'GENDER', label: '👫 남·여 분리', desc: '남자부 / 여자부 각각 시상', testId: 'opt-div-gender' },
                    { key: 'SENIOR', label: '👴 시니어부 분리', desc: '일반부 / 시니어부 분리', testId: 'opt-div-senior' },
                    {
                      key: 'GENDER_SENIOR',
                      label: '🏅 남·여 + 시니어',
                      desc: '남/여 일반부 · 시니어부',
                      testId: 'opt-div-gender-senior',
                    },
                  ].map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      data-testid={opt.testId}
                      onClick={() => setDivisionMode(opt.key as typeof divisionMode)}
                      className={`p-2.5 rounded-xl border-2 text-left cursor-pointer transition ${
                        divisionMode === opt.key
                          ? 'bg-amber-400 text-stone-950 border-amber-500 shadow-sm'
                          : 'bg-white text-stone-700 border-stone-200 hover:border-amber-300'
                      }`}
                    >
                      <div className="text-xs font-black">{opt.label}</div>
                      <div
                        className={`text-[10px] mt-0.5 ${
                          divisionMode === opt.key ? 'text-stone-800 font-bold' : 'text-stone-500'
                        }`}
                      >
                        {opt.desc}
                      </div>
                    </button>
                  ))}
                </div>

                {(divisionMode === 'SENIOR' || divisionMode === 'GENDER_SENIOR') && (
                  <div className="mt-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-2 flex-wrap">
                    <div>
                      <div className="text-[11px] font-black text-amber-950">시니어부 연령 기준</div>
                      <div className="text-[10px] text-amber-800">
                        클럽 회원 생년월일·시니어 지정이 자동 반영됩니다
                      </div>
                    </div>
                    <div className="flex gap-1">
                      {[60, 65, 70].map((age) => (
                        <button
                          key={age}
                          type="button"
                          data-testid={`opt-senior-age-${age}`}
                          onClick={() => setSeniorAgeThreshold(age)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-black border cursor-pointer ${
                            seniorAgeThreshold === age
                              ? 'bg-amber-500 text-stone-950 border-amber-600'
                              : 'bg-white text-stone-700 border-stone-300'
                          }`}
                        >
                          {age}세+
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* 3. 게스트 구분 */}
              <div className="space-y-1.5">
                <div className="text-xs font-black text-stone-800">3. 게스트 구분</div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    data-testid="opt-guest-exclude"
                    onClick={() => setExcludeGuestsFromAwards(true)}
                    className={`px-3 py-2 rounded-xl text-xs font-black border-2 cursor-pointer transition ${
                      excludeGuestsFromAwards
                        ? 'bg-amber-400 text-stone-950 border-amber-500'
                        : 'bg-white text-stone-700 border-stone-200'
                    }`}
                  >
                    ✓ 게스트 시상 제외 (번외)
                  </button>
                  <button
                    type="button"
                    data-testid="opt-guest-include"
                    onClick={() => setExcludeGuestsFromAwards(false)}
                    className={`px-3 py-2 rounded-xl text-xs font-black border-2 cursor-pointer transition ${
                      !excludeGuestsFromAwards
                        ? 'bg-emerald-800 text-white border-emerald-800'
                        : 'bg-white text-stone-700 border-stone-200'
                    }`}
                  >
                    게스트 포함 전체 등수
                  </button>
                </div>
              </div>

              {/* 4. 동타 기준 (백카운트) & 직전 우승자 독식방지 */}
              <div className="space-y-2 pt-1 border-t border-stone-200">
                <div className="text-xs font-black text-stone-800">4. 동타 처리 및 독식방지</div>
                <TournamentTieRuleAccordion value={tieRule} onChange={setTieRule} compact />
                <div className="flex items-center gap-1.5 pt-1">
                  <span className="text-[11px] font-bold text-stone-600 shrink-0">🛡️ 직전 우승자 독식방지:</span>
                  <input
                    type="text"
                    value={graceWinnerName}
                    onChange={(e) => setGraceWinnerName(e.target.value)}
                    placeholder="성명 입력 시 1위 상품 차순위 승계 (선택)"
                    className="flex-1 px-2.5 py-1.5 bg-stone-50 border border-stone-300 rounded-xl text-xs font-bold"
                  />
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="p-3 bg-stone-50 border-t border-stone-200 shrink-0">
              <button
                type="button"
                data-testid="btn-apply-ranking-options"
                onClick={() => setShowRankingOptionsPopup(false)}
                className="w-full py-3 bg-emerald-800 hover:bg-emerald-700 text-white font-black text-sm rounded-2xl cursor-pointer transition shadow-md active:scale-[0.99]"
              >
                ✓ 선택 옵션 적용 · 순위표 보기
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SUB-POPUP: 📦 기본 원본 보관 30건 이후 유저 직접 선택 팝업 모달 */}
      {showOverflowChoicePopup && (
        <div
          data-testid="overflow-30-choice-popup"
          className="fixed inset-0 z-[105] bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 animate-fadeIn"
          onClick={() => setShowOverflowChoicePopup(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-3xl shadow-2xl border-2 border-amber-400 overflow-hidden flex flex-col animate-scaleUp"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-4 py-3 bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-400 text-stone-950 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowOverflowChoicePopup(false)}
                className="px-2.5 py-1 rounded-xl bg-stone-950/10 hover:bg-stone-950/20 text-stone-950 text-xs font-black cursor-pointer shrink-0"
              >
                ← 이전
              </button>
              <div className="min-w-0 flex-1 text-center">
                <h4 className="font-black text-sm truncate">
                  📦 기본 {BASE_ORIGINAL_TOURNAMENT_LIMIT}건 이후 보관 방식 선택
                </h4>
                <p className="text-[10.5px] font-bold text-stone-800 truncate">
                  현재 총 {openTournamentHistory.length}건 (1~{BASE_ORIGINAL_TOURNAMENT_LIMIT}건은 원본 100% 보장)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowOverflowChoicePopup(false)}
                aria-label="닫기"
                className="w-8 h-8 rounded-full bg-stone-950/10 hover:bg-stone-950/20 text-stone-950 flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Choices */}
            <div className="p-4 space-y-2.5">
              <p className="text-xs font-bold text-stone-700 leading-relaxed">
                기본 <b>{BASE_ORIGINAL_TOURNAMENT_LIMIT}건 원본 보관</b> 기준 이후의 지난 시합 기록을 어떻게 관리할지 원하시는 방식을 선택해 주세요.
              </p>

              {/* 선택 1: 원본 그대로 계속 추가 보관 */}
              <button
                type="button"
                data-testid="btn-overflow-choice-keep-all-original"
                onClick={() => {
                  applyOpenTournamentOverflowChoiceAsync('KEEP_ALL_ORIGINAL', rememberOverflowChoice)
                    .then((updated) => {
                      setOpenTournamentHistory(updated);
                      setOverflowPolicyState(getOpenTournamentOverflowPolicy());
                      setShowOverflowChoicePopup(false);
                      onShowToast?.('📸 30건 이후도 원본 사진 그대로 계속 누적 보관됩니다!');
                    })
                    .catch(() => {});
                }}
                className="w-full p-3.5 rounded-2xl border-2 border-emerald-500 bg-emerald-50/70 hover:bg-emerald-100 text-left space-y-1 cursor-pointer transition active:scale-[0.99]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-black text-emerald-950">
                    📸 원본 그대로 계속 추가 보관
                  </span>
                  <span className="px-2 py-0.5 rounded-lg bg-emerald-700 text-white text-[10px] font-black shrink-0">
                    삭제 없음
                  </span>
                </div>
                <p className="text-[11px] font-medium text-emerald-900/85">
                  31번째 이후 시합도 삭제하지 않고 원본 스코어카드 사진과 등수표를 모두 그대로 보관합니다.
                </p>
              </button>

              {/* 선택 2: 30건 이전 오래된 시합은 점수·등수만 남기기 */}
              <button
                type="button"
                data-testid="btn-overflow-choice-strip-old-photos"
                onClick={() => {
                  applyOpenTournamentOverflowChoiceAsync('KEEP_SCORES_ONLY_AFTER_30', rememberOverflowChoice)
                    .then((updated) => {
                      setOpenTournamentHistory(updated);
                      setOverflowPolicyState(getOpenTournamentOverflowPolicy());
                      setShowOverflowChoicePopup(false);
                      onShowToast?.('📝 최신 30건은 원본 유지, 이전 기록은 등수표만 가볍게 보존했습니다!');
                    })
                    .catch(() => {});
                }}
                className="w-full p-3.5 rounded-2xl border-2 border-indigo-300 bg-indigo-50/60 hover:bg-indigo-100/80 text-left space-y-1 cursor-pointer transition active:scale-[0.99]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-black text-indigo-950">
                    📝 최신 30건 원본 유지 · 이전은 등수표만 남기기
                  </span>
                  <span className="px-2 py-0.5 rounded-lg bg-indigo-700 text-white text-[10px] font-black shrink-0">
                    용량 절약
                  </span>
                </div>
                <p className="text-[11px] font-medium text-indigo-900/85">
                  최신 30건은 원본 사진을 100% 유지하고, 31번째 이후 오래된 기록만 사진을 비워 등수표·타수를 영구 보존합니다.
                </p>
              </button>

              {/* 선택 3: 가장 오래된 기록 자동 정리 (최신 30건만 유지) */}
              <button
                type="button"
                data-testid="btn-overflow-choice-trim-30"
                onClick={() => {
                  applyOpenTournamentOverflowChoiceAsync('KEEP_LATEST_30', rememberOverflowChoice)
                    .then((updated) => {
                      setOpenTournamentHistory(updated);
                      setOverflowPolicyState(getOpenTournamentOverflowPolicy());
                      setShowOverflowChoicePopup(false);
                      onShowToast?.('🗂️ 최신 30건 원본 시합만 깔끔하게 유지되었습니다!');
                    })
                    .catch(() => {});
                }}
                className="w-full p-3.5 rounded-2xl border-2 border-stone-300 bg-stone-50 hover:bg-stone-100 text-left space-y-1 cursor-pointer transition active:scale-[0.99]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-black text-stone-900">
                    🗂️ 최신 30건 원본만 유지 (오래된 순 자동 정리)
                  </span>
                </div>
                <p className="text-[11px] font-medium text-stone-600">
                  30건을 초과한 가장 오래된 시합부터 비워 항상 최신 30건 원본만 깔끔하게 유지합니다.
                </p>
              </button>

              {/* 선택 4: 보관함 목록 열어서 직접 골라 삭제 */}
              <button
                type="button"
                data-testid="btn-overflow-choice-manual-pick"
                onClick={() => {
                  setOpenTournamentOverflowPolicy('ASK');
                  setOverflowPolicyState('ASK');
                  setShowOverflowChoicePopup(false);
                  setShowPastHistoryPopup(true);
                }}
                className="w-full py-2.5 px-3 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-xs font-black text-stone-800 cursor-pointer transition text-center"
              >
                📂 지난 시합 목록을 열어서 필요 없는 기록만 직접 골라 삭제하기 ▶
              </button>

              {/* 다음부터 자동 적용 체크 */}
              <label className="flex items-center gap-2 pt-1 px-1 cursor-pointer select-none">
                <input
                  type="checkbox"
                  data-testid="chk-remember-overflow-choice"
                  checked={rememberOverflowChoice}
                  onChange={(e) => setRememberOverflowChoice(e.target.checked)}
                  className="w-4 h-4 accent-emerald-700"
                />
                <span className="text-[11px] font-bold text-stone-700">
                  다음부터도 이 선택을 기본 설정으로 자동 적용 (보관함 내 ⚙️ 설정에서 언제든 변경 가능)
                </span>
              </label>
            </div>
          </div>
        </div>
      )}

      {/* SUB-POPUP: 게임 참가비 수납 체크 (회계 장부 자동 반영) */}
      {Boolean(club) && (() => {
        const latestClubForFee = club ? ClubStorage.getClubById(club.id) || club : null;
        if (!latestClubForFee) return null;
        const playerNamesList = groups.flatMap((g) =>
          g.players.map((p) => p.name.trim()).filter(Boolean)
        );
        const existingFeeRec =
          latestClubForFee.chronicles?.find((c) => c.id === activeChronicleId)?.gameFeeRecord ||
          (initialChronicle?.id === activeChronicleId ? initialChronicle.gameFeeRecord : undefined);
        const effectiveGameId = activeChronicleId || `quick_stroke_${heldDate || Date.now()}`;
        return (
          <ClubGameFeeModal
            isOpen={showGameFeeModal}
            onClose={() => setShowGameFeeModal(false)}
            club={latestClubForFee}
            gameId={effectiveGameId}
            gameTitle={eventTitle || `${latestClubForFee.name} 시합`}
            gameDate={heldDate || new Date().toISOString().slice(0, 10)}
            playerNames={playerNamesList}
            initialFeePerPlayer={existingFeeRec?.feePerPlayer}
            initialPaidNames={existingFeeRec?.paidPlayerNames}
            onSaved={({ club: updClub, totalCollected, paidCount }) => {
              onClubUpdated?.(updClub);
              onShowToast?.(
                `💰 게임 참가비 ${paidCount}명 (+${totalCollected.toLocaleString()}원)이 '${updClub.name}' 회계 장부에 자동 반영되었습니다.`
              );
            }}
          />
        );
      })()}

      {/* SUB-POPUP: 종이 스코어카드 기반 구장 제원(코스수·파수) 제보 */}
      <CourseSpecVerifyModal
        isOpen={Boolean(specVerifyCtx)}
        course={specVerifyCtx?.course || null}
        initialSource="SCORECARD_DIFF"
        initialTotalCourses={specVerifyCtx?.initialCourses}
        initialHolesMetadata={specVerifyCtx?.initialHoles}
        initialEvidencePhotoUrl={specVerifyCtx?.evidencePhotoUrl}
        onClose={() => setSpecVerifyCtx(null)}
        onUpdated={(updatedCourse, msg) => {
          setAllCoursesList(ParkOnStorage.getAllCourses());
          if (updatedCourse) {
            setSelectedCourseId(updatedCourse.id);
          }
          onShowToast?.(msg);
          setSpecVerifyCtx(null);
        }}
      />

      {/* SUB-POPUP: 🎙️ 오픈 시합 ➔ 주최자(/host/[slug]) 연대기 발행 팝업 */}
      {showHostPublishPopup && (
        <div
          data-testid="modal-host-publish-from-scoring"
          onClick={() => setShowHostPublishPopup(false)}
          className="fixed inset-0 z-[130] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl w-full max-w-sm shadow-2xl border-2 border-amber-400 overflow-hidden"
          >
            <div className="px-4 py-3 bg-emerald-900 text-white flex items-center justify-between">
              <button
                type="button"
                onClick={() => setShowHostPublishPopup(false)}
                className="px-2 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-black cursor-pointer"
              >
                ← 이전
              </button>
              <span className="font-black text-sm">🎙️ 주최자 연대기에 발행</span>
              <button
                type="button"
                onClick={() => setShowHostPublishPopup(false)}
                className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-xs cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div>
                <label className="font-black text-stone-700 block mb-1">대상 주최자 브랜드관</label>
                {hostBrandOptions.length > 0 ? (
                  <select
                    value={targetHostSlug}
                    onChange={(e) => setTargetHostSlug(e.target.value)}
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl font-black"
                  >
                    {hostBrandOptions.map((hb) => (
                      <option key={hb.slug} value={hb.slug}>
                        {hb.brandName} (/host/{hb.slug})
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={targetHostSlug}
                    onChange={(e) => setTargetHostSlug(e.target.value)}
                    placeholder="예: junior-tv"
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl font-black"
                  />
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-black text-stone-700 block mb-1">회차 라벨</label>
                  <input
                    type="text"
                    value={hostPublishEdition}
                    onChange={(e) => setHostPublishEdition(e.target.value)}
                    placeholder="제1회"
                    className="w-full px-2.5 py-2 bg-stone-50 border border-stone-300 rounded-xl font-black"
                  />
                </div>
                <div>
                  <label className="font-black text-stone-700 block mb-1">주최자/스태프 PIN *</label>
                  <input
                    type="password"
                    inputMode="numeric"
                    value={hostPublishPin}
                    onChange={(e) => setHostPublishPin(e.target.value)}
                    placeholder="PIN 입력"
                    className="w-full px-2.5 py-2 bg-stone-50 border border-stone-300 rounded-xl font-mono font-black"
                  />
                </div>
              </div>

              {hostPublishMsg && (
                <p className="p-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 font-bold text-center">
                  {hostPublishMsg}
                </p>
              )}

              <button
                type="button"
                disabled={hostPublishBusy}
                onClick={async () => {
                  const cleanSlug = targetHostSlug.trim().toLowerCase();
                  if (!cleanSlug || !hostPublishPin.trim()) {
                    setHostPublishMsg('대상 주최자와 PIN 번호를 입력해 주세요.');
                    return;
                  }
                  setHostPublishBusy(true);
                  const entries = allRankings.map((r, idx) => ({
                    id: `sb_${Date.now()}_${idx}`,
                    rank: r.officialRank ?? idx + 1,
                    playerName: r.player.name,
                    groupNumber: r.groupNumber,
                    gender: r.player.gender,
                    totalScore: r.totalStrokes,
                  }));
                  const now = new Date().toISOString();
                  const res = await upsertHostTournament(cleanSlug, hostPublishPin.trim(), {
                    id: activeChronicleId || `ht_sb_${Date.now()}`,
                    hostSlug: cleanSlug,
                    editionLabel: hostPublishEdition.trim() || '공식 대회',
                    title: eventTitle || `${courseName || '파크골프장'} 오픈 대회`,
                    heldAt: heldDate || now.slice(0, 10),
                    courseName: courseName || '파크골프장',
                    totalParticipants: entries.length,
                    winnerName: entries[0]?.playerName || '미정',
                    winnerScore: entries[0]?.totalScore || 0,
                    sourceType: 'SCOREBOARD',
                    hasDetailedEntries: entries.length > 0,
                    entries,
                    createdAt: now,
                    updatedAt: now,
                  });
                  setHostPublishBusy(false);
                  if (!res.ok) {
                    setHostPublishMsg(res.message || '발행에 실패했습니다.');
                    return;
                  }
                  onShowToast?.(`✅ '${cleanSlug}' 주최자 연대기에 ${entries.length}명 성적이 발행되었습니다!`);
                  setShowHostPublishPopup(false);
                }}
                className="w-full py-3 rounded-2xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-black text-xs cursor-pointer"
              >
                {hostPublishBusy ? '발행 중...' : `✓ ${allRankings.length}명 연대기에 즉시 발행`}
              </button>
            </div>
          </div>
        </div>
      )}
      <ScorecardScanCameraModal
        isOpen={showScanCamera}
        onClose={() => setShowScanCamera(false)}
        onCapture={handleScanCapture}
        onFallbackCamera={() => {
          setLastPhotoSource('GALLERY');
          fileInputRef.current?.click();
        }}
        existingCount={savedCount + stagedPhotos.length}
      />
    </div>
  );
}
