import {
  computeAgeFromBirthDate,
  DEFAULT_TIE_RULE,
  resolveFixedCourseOrder,
  sortLeaderboardWithBackCount,
  TournamentTieRule,
} from './backCountEngine';

export interface FoursomePlayerInfo {
  id: string;
  name: string;
  birthDate?: string;
  gender?: 'M' | 'F';
  isSeniorOverride?: boolean;
  isGuest?: boolean;
}

export interface FoursomeTeamEntry {
  teamId: string;
  groupId: string;
  groupNumber: string;
  teamName: string;
  clubName?: string;
  players: FoursomePlayerInfo[];
  scores: Record<number, number>;
  concededHoles?: Record<number, boolean>;
  holePars?: Record<number, number>;
  coursePar?: number;
  imageUrl?: string;
}

export interface FoursomeRankedRow {
  teamId: string;
  groupId: string;
  groupNumber: string;
  teamName: string;
  clubName?: string;
  players: FoursomePlayerInfo[];
  totalStrokes: number;
  parDiff: number;
  combinedAge: number | null;
  officialRank: number | null;
  displayRankLabel: string;
  hasScoreTie?: boolean;
  isCoRanked?: boolean;
  tieBreakReason?: string;
  decidingCourse?: string;
  decidingHole?: number;
  courses: string[];
  courseSums: Record<string, number>;
  fixedCourseHoles: Record<string, number[]>;
  backCourseScore: number;
  back6Sum: number;
  back3Sum: number;
  matchPoints?: number;
  wonHoles?: number;
  lostHoles?: number;
  halvedHoles?: number;
  netUp?: number;
  matchResultBadge?: string;
  opponentTeamName?: string;
  imageUrl?: string;
}

export interface ClubMatchStanding {
  clubName: string;
  totalPoints: number;
  wins: number;
  draws: number;
  losses: number;
  netUpSum: number;
  totalStrokes: number;
  teamCount: number;
}

export interface FoursomeRankOptions {
  selectedCourses: string[];
  totalHoles: number;
  tieRule?: TournamentTieRule;
  elderFirst?: boolean;
  holePars?: Record<number, number>;
}

function getHoleParDefault(holeNum: number, holePars?: Record<number, number>): number {
  const custom = holePars?.[holeNum];
  if (typeof custom === 'number' && custom >= 3 && custom <= 5) return custom;
  const hInCourse = ((holeNum - 1) % 9) + 1;
  if (hInCourse === 4 || hInCourse === 9) return 5;
  if (hInCourse === 1 || hInCourse === 6) return 3;
  return 4;
}

function normalizeRawHoleValue(
  rawVal: unknown,
  holeNum: number,
  substituteDoublePar: boolean,
  holePars?: Record<number, number>
): { score: number; conceded: boolean } {
  if (rawVal === null || rawVal === undefined) {
    return {
      score: substituteDoublePar ? getHoleParDefault(holeNum, holePars) * 2 : 0,
      conceded: true,
    };
  }
  const str = String(rawVal).trim().toUpperCase();
  if (str === '' || str === '-' || str === 'X' || str === '기권') {
    return {
      score: substituteDoublePar ? getHoleParDefault(holeNum, holePars) * 2 : 0,
      conceded: true,
    };
  }
  const num = Number(str);
  if (!Number.isFinite(num) || num <= 0) {
    return {
      score: substituteDoublePar ? getHoleParDefault(holeNum, holePars) * 2 : 0,
      conceded: true,
    };
  }
  return { score: Math.round(num), conceded: false };
}

function areHoleArraysIdentical(
  aScores: Record<number, number>,
  bScores: Record<number, number>,
  totalHoles: number
): boolean {
  let hasAny = false;
  for (let h = 1; h <= totalHoles; h++) {
    const av = Number(aScores[h] || 0);
    const bv = Number(bScores[h] || 0);
    if (av !== bv) return false;
    if (av > 0) hasAny = true;
  }
  return hasAny;
}

/**
 * 4인 1조 종이 스코어카드 행 목록에서 포섬 2개 팀(Team A, Team B)으로 자동 매핑/병합합니다.
 * - 타수가 기록된 행이 2줄이면 각각 Team A / Team B로 추출
 * - 4줄 모두 기록되어 있으나 상단 2줄과 하단 2줄의 홀별 타수 배열이 동일하면 중복 기입으로 판단해 2팀으로 자동 병합
 */
export function convertGroupPlayersToFoursomeTeams(params: {
  groupId: string;
  groupNumber: string;
  players: Array<{
    id: string;
    name: string;
    partnerName?: string;
    clubName?: string;
    birthDate?: string;
    gender?: 'M' | 'F';
    isSeniorOverride?: boolean;
    isGuest?: boolean;
    scores: Record<number, any>;
    concededHoles?: Record<number, boolean>;
  }>;
  totalHoles: number;
  subMode: 'STROKE' | 'MATCH';
  holePars?: Record<number, number>;
  coursePar?: number;
  imageUrl?: string;
}): FoursomeTeamEntry[] {
  const { groupId, groupNumber, players, totalHoles, subMode, holePars, coursePar, imageUrl } = params;
  const isMatch = subMode === 'MATCH';

  const normalizePlayerRow = (p: (typeof players)[number]) => {
    const cleanScores: Record<number, number> = {};
    const conceded: Record<number, boolean> = { ...(p.concededHoles || {}) };
    let validCount = 0;
    let explicitConcededCount = Object.keys(p.concededHoles || {}).filter((k) => Boolean(p.concededHoles?.[Number(k)])).length;

    for (let h = 1; h <= totalHoles; h++) {
      const rawVal = p.scores?.[h];
      const alreadyConceded = Boolean(p.concededHoles?.[h]);
      if (alreadyConceded) {
        conceded[h] = true;
        cleanScores[h] = getHoleParDefault(h, holePars) * 2;
      } else {
        if (rawVal !== null && rawVal !== undefined) {
          const s = String(rawVal).trim().toUpperCase();
          if (s === '-' || s === 'X' || s === '기권') {
            explicitConcededCount += 1;
          }
        }
        // 포섬 총타수·홀매치 공통: 실제 출전 행 내 기권(X/-)/빈칸/0타 홀은 0타 역전 방지를 위해 더블파로 치환
        const res = normalizeRawHoleValue(rawVal, h, true, holePars);
        cleanScores[h] = res.score;
        if (res.conceded) conceded[h] = true;
        else validCount += 1;
      }
    }
    return { raw: p, cleanScores, conceded, validCount, explicitConcededCount };
  };

  void isMatch;
  const allRows = players.map(normalizePlayerRow);
  const isRowActive = (r: (typeof allRows)[number]) => r.validCount > 0 || r.explicitConcededCount > 0;
  const normalized = allRows.filter(isRowActive);
  if (normalized.length === 0) return [];

  const buildTeam = (
    idx: number,
    primary: (typeof normalized)[number],
    secondary?: (typeof normalized)[number]
  ): FoursomeTeamEntry => {
    const teamPlayers: FoursomePlayerInfo[] = [
      {
        id: primary.raw.id,
        name: primary.raw.name,
        birthDate: primary.raw.birthDate,
        gender: primary.raw.gender,
        isSeniorOverride: primary.raw.isSeniorOverride,
        isGuest: primary.raw.isGuest,
      },
    ];
    if (secondary) {
      teamPlayers.push({
        id: secondary.raw.id,
        name: secondary.raw.name,
        birthDate: secondary.raw.birthDate,
        gender: secondary.raw.gender,
        isSeniorOverride: secondary.raw.isSeniorOverride,
        isGuest: secondary.raw.isGuest,
      });
    } else if (primary.raw.partnerName?.trim()) {
      teamPlayers.push({
        id: `${primary.raw.id}_partner`,
        name: primary.raw.partnerName.trim(),
      });
    }

    const displayTeamName =
      teamPlayers.length >= 2
        ? `${teamPlayers[0].name}·${teamPlayers[1].name}`
        : teamPlayers[0]?.name || `${groupNumber} ${idx === 0 ? 'A팀' : 'B팀'}`;

    const mergedScores: Record<number, number> = {};
    const mergedConceded: Record<number, boolean> = {};
    for (let h = 1; h <= totalHoles; h++) {
      const pConceded = Boolean(primary.conceded[h]);
      const sHasReal = Boolean(secondary && isRowActive(secondary) && !secondary.conceded[h] && secondary.cleanScores[h] > 0);
      if (!pConceded && primary.cleanScores[h] > 0) {
        mergedScores[h] = primary.cleanScores[h];
      } else if (sHasReal && secondary) {
        mergedScores[h] = secondary.cleanScores[h];
      } else {
        mergedScores[h] = primary.cleanScores[h] || secondary?.cleanScores[h] || getHoleParDefault(h, holePars) * 2;
        mergedConceded[h] = true;
      }
    }

    return {
      teamId: `${groupId}_team_${idx + 1}`,
      groupId,
      groupNumber,
      teamName: displayTeamName,
      clubName: primary.raw.clubName || secondary?.raw.clubName,
      players: teamPlayers,
      scores: mergedScores,
      concededHoles: Object.keys(mergedConceded).length > 0 ? mergedConceded : undefined,
      holePars,
      coursePar,
      imageUrl,
    };
  };

  if (normalized.length === 1) {
    if (allRows.length >= 2 && !isRowActive(allRows[1]) && allRows[1].raw.name?.trim()) {
      return [buildTeam(0, normalized[0], allRows[1])];
    }
    return [buildTeam(0, normalized[0])];
  }
  if (normalized.length === 2) {
    // 4인 명단에서 1·3번째 줄에만 팀 점수를 적고 2·4번째 줄은 파트너 이름만 적은 경우 자동 페어링
    if (
      allRows.length === 4 &&
      isRowActive(allRows[0]) &&
      !isRowActive(allRows[1]) &&
      isRowActive(allRows[2]) &&
      !isRowActive(allRows[3])
    ) {
      return [buildTeam(0, allRows[0], allRows[1]), buildTeam(1, allRows[2], allRows[3])];
    }
    return [buildTeam(0, normalized[0]), buildTeam(1, normalized[1])];
  }
  if (normalized.length >= 4) {
    // 상단 2줄 동일 or 하단 2줄 동일 -> 각각 1팀으로 자동 병합 (미동일 시에도 2인 페어링)
    areHoleArraysIdentical(normalized[0].cleanScores, normalized[1].cleanScores, totalHoles);
    areHoleArraysIdentical(normalized[2].cleanScores, normalized[3].cleanScores, totalHoles);
    return [buildTeam(0, normalized[0], normalized[1]), buildTeam(1, normalized[2], normalized[3])];
  }
  // 3 rows
  return [buildTeam(0, normalized[0], normalized[1]), buildTeam(1, normalized[2])];
}

export function getCombinedTeamAge(players: FoursomePlayerInfo[]): number | null {
  const ages = players
    .map((p) => computeAgeFromBirthDate(p.birthDate))
    .filter((a): a is number => a !== null);
  if (ages.length === 0) return null;
  return ages.reduce((sum, a) => sum + a, 0);
}

function buildBackCountHelpers(team: FoursomeTeamEntry, selectedCourses: string[], totalHoles: number, tieRule: TournamentTieRule) {
  const courses = resolveFixedCourseOrder({
    ...tieRule,
    courseOrder: selectedCourses,
    preserveCourseOrder: true,
  });
  const totalStrokes = Array.from({ length: totalHoles }, (_, i) => i + 1).reduce(
    (sum, h) => sum + (Number(team.scores[h]) || 0),
    0
  );
  const projectedCourseScores: Record<string, Record<number, number>> = {};
  courses.forEach((cCode, ci) => {
    const hmap: Record<number, number> = {};
    for (let h = 1; h <= 9; h++) {
      const sv = Number(team.scores[ci * 9 + h]) || 0;
      if (sv > 0) hmap[h] = sv;
    }
    if (Object.keys(hmap).length > 0) {
      projectedCourseScores[cCode] = hmap;
    }
  });
  const ranked = sortLeaderboardWithBackCount(
    [
      {
        id: team.teamId,
        name: team.teamName,
        totalScore: totalStrokes,
        scores: team.scores,
        courseScores: Object.keys(projectedCourseScores).length > 0 ? projectedCourseScores : undefined,
      },
    ],
    {
      ...tieRule,
      courseOrder: courses,
      preserveCourseOrder: true,
    }
  )[0];

  return {
    totalStrokes,
    courses: ranked?.courses || courses,
    courseSums: ranked?.courseSums || {},
    fixedCourseHoles: ranked?.fixedCourseHoles || {},
    backCourseScore: ranked?.lastCourseSum || 0,
    back6Sum: ranked?.back6Sum || 0,
    back3Sum: ranked?.back3Sum || 0,
  };
}

function compareBackCountPair(
  a: FoursomeRankedRow,
  b: FoursomeRankedRow
): number {
  const order = a.courses.length > 0 ? a.courses : b.courses;
  for (let i = order.length - 1; i >= 0; i--) {
    const c = order[i];
    const diff = (a.courseSums[c] || 0) - (b.courseSums[c] || 0);
    if (diff !== 0) return diff;
  }
  for (let i = order.length - 1; i >= 0; i--) {
    const c = order[i];
    const aHoles = a.fixedCourseHoles[c] || [];
    const bHoles = b.fixedCourseHoles[c] || [];
    const maxLen = Math.max(aHoles.length, bHoles.length);
    for (let h = maxLen - 1; h >= 0; h--) {
      const diff = (aHoles[h] || 0) - (bHoles[h] || 0);
      if (diff !== 0) return diff;
    }
  }
  return 0;
}

/**
 * [포섬 - 총타수 기준] 순위 산정:
 * 1. 팀 총타수 오름차순
 * 2. 표준 백카운트 비교 (백6/백3 예외는 기본 OFF)
 * 3. 연장자 우선 (기본 ON, 팀원 생년월일 합산 나이 많은 팀 우선, 미입력 시 공동 순위)
 */
export function rankFoursomeStroke(
  teams: FoursomeTeamEntry[],
  options: FoursomeRankOptions
): FoursomeRankedRow[] {
  const tieRule: TournamentTieRule = {
    ...DEFAULT_TIE_RULE,
    ...(options.tieRule || {}),
  };
  const elderFirst = options.elderFirst ?? true;

  const rows: FoursomeRankedRow[] = teams.map((team) => {
    const bc = buildBackCountHelpers(team, options.selectedCourses, options.totalHoles, tieRule);
    const par = team.coursePar || options.totalHoles * 4 - (options.totalHoles === 18 ? 6 : 3);
    return {
      teamId: team.teamId,
      groupId: team.groupId,
      groupNumber: team.groupNumber,
      teamName: team.teamName,
      clubName: team.clubName,
      players: team.players,
      totalStrokes: bc.totalStrokes,
      parDiff: bc.totalStrokes - par,
      combinedAge: getCombinedTeamAge(team.players),
      officialRank: 1,
      displayRankLabel: '1위',
      courses: bc.courses,
      courseSums: bc.courseSums,
      fixedCourseHoles: bc.fixedCourseHoles,
      backCourseScore: bc.backCourseScore,
      back6Sum: bc.back6Sum,
      back3Sum: bc.back3Sum,
      imageUrl: team.imageUrl,
    };
  });

  rows.sort((a, b) => {
    if (a.totalStrokes !== b.totalStrokes) return a.totalStrokes - b.totalStrokes;
    const bcDiff = compareBackCountPair(a, b);
    if (bcDiff !== 0) return bcDiff;
    if (elderFirst && a.combinedAge !== null && b.combinedAge !== null && a.combinedAge !== b.combinedAge) {
      return b.combinedAge - a.combinedAge;
    }
    return a.teamName.localeCompare(b.teamName, 'ko');
  });

  for (let i = 0; i < rows.length; i++) {
    if (i === 0) {
      rows[i].officialRank = 1;
      rows[i].displayRankLabel = '1위';
      continue;
    }
    const prev = rows[i - 1];
    const curr = rows[i];
    const sameTotal = prev.totalStrokes === curr.totalStrokes;
    const sameBack = compareBackCountPair(prev, curr) === 0;
    const bothHaveAges = prev.combinedAge !== null && curr.combinedAge !== null;
    const sameAge = elderFirst ? (bothHaveAges ? prev.combinedAge === curr.combinedAge : true) : true;

    if (sameTotal && sameBack && sameAge) {
      curr.officialRank = prev.officialRank;
      curr.displayRankLabel = `${prev.officialRank}위 (공동)`;
      prev.displayRankLabel = `${prev.officialRank}위 (공동)`;
      curr.isCoRanked = true;
      prev.isCoRanked = true;
    } else {
      curr.officialRank = i + 1;
      curr.displayRankLabel = `${i + 1}위`;
      if (sameTotal) {
        curr.hasScoreTie = true;
        prev.hasScoreTie = true;
        curr.tieBreakReason = !sameBack
          ? '백카운트 차순위'
          : elderFirst && bothHaveAges
          ? `합산연령(${curr.combinedAge}세)`
          : undefined;
      }
    }
  }

  return rows;
}

/**
 * [포섬 - 홀매치 기준] 순위 산정:
 * 같은 조(groupId) 내 두 팀의 홀별 타수(X/빈칸은 상대 승 + 더블파 치환) 비교 후:
 * 1. 매치 승점 내림차순 (승 3점 / 무 1점 / 패 0점)
 * 2. 홀 득실차(netUp = 이긴 홀 - 진 홀) 내림차순
 * 3. 다승 홀 수(wonHoles) 내림차순
 * 4. 팀 총타수 오름차순
 * 5. 표준 백카운트 비교 -> 팀 합산 연장자 우선
 */
export function rankFoursomeHoleMatch(
  teams: FoursomeTeamEntry[],
  options: FoursomeRankOptions
): FoursomeRankedRow[] {
  const tieRule: TournamentTieRule = {
    ...DEFAULT_TIE_RULE,
    ...(options.tieRule || {}),
  };
  const elderFirst = options.elderFirst ?? true;

  // Group teams by groupId
  const byGroup = new Map<string, FoursomeTeamEntry[]>();
  teams.forEach((t) => {
    const arr = byGroup.get(t.groupId) || [];
    arr.push(t);
    byGroup.set(t.groupId, arr);
  });

  const matchMetaMap = new Map<
    string,
    {
      matchPoints: number;
      wonHoles: number;
      lostHoles: number;
      halvedHoles: number;
      netUp: number;
      matchResultBadge: string;
      opponentTeamName?: string;
    }
  >();

  byGroup.forEach((pair) => {
    if (pair.length < 2) {
      const solo = pair[0];
      matchMetaMap.set(solo.teamId, {
        matchPoints: 1,
        wonHoles: 0,
        lostHoles: 0,
        halvedHoles: options.totalHoles,
        netUp: 0,
        matchResultBadge: '부전/단독(AS)',
      });
      return;
    }

    const teamA = pair[0];
    const teamB = pair[1];
    let aWon = 0;
    let bWon = 0;
    let halved = 0;

    for (let h = 1; h <= options.totalHoles; h++) {
      const aConceded = Boolean(teamA.concededHoles?.[h]);
      const bConceded = Boolean(teamB.concededHoles?.[h]);
      if (aConceded && !bConceded) {
        bWon += 1;
      } else if (bConceded && !aConceded) {
        aWon += 1;
      } else if (aConceded && bConceded) {
        halved += 1;
      } else {
        const aScore = Number(teamA.scores[h] || 0);
        const bScore = Number(teamB.scores[h] || 0);
        if (aScore < bScore) aWon += 1;
        else if (bScore < aScore) bWon += 1;
        else halved += 1;
      }
    }

    const aNet = aWon - bWon;
    const bNet = bWon - aWon;

    const makeBadge = (net: number) => {
      if (net > 0) return `${net}UP 승`;
      if (net < 0) return `${Math.abs(net)}DN 패`;
      return '무승부(AS)';
    };

    matchMetaMap.set(teamA.teamId, {
      matchPoints: aNet > 0 ? 3 : aNet === 0 ? 1 : 0,
      wonHoles: aWon,
      lostHoles: bWon,
      halvedHoles: halved,
      netUp: aNet,
      matchResultBadge: makeBadge(aNet),
      opponentTeamName: teamB.teamName,
    });
    matchMetaMap.set(teamB.teamId, {
      matchPoints: bNet > 0 ? 3 : bNet === 0 ? 1 : 0,
      wonHoles: bWon,
      lostHoles: aWon,
      halvedHoles: halved,
      netUp: bNet,
      matchResultBadge: makeBadge(bNet),
      opponentTeamName: teamA.teamName,
    });
  });

  const rows: FoursomeRankedRow[] = teams.map((team) => {
    const bc = buildBackCountHelpers(team, options.selectedCourses, options.totalHoles, tieRule);
    const par = team.coursePar || options.totalHoles * 4 - (options.totalHoles === 18 ? 6 : 3);
    const meta = matchMetaMap.get(team.teamId) || {
      matchPoints: 0,
      wonHoles: 0,
      lostHoles: 0,
      halvedHoles: 0,
      netUp: 0,
      matchResultBadge: '무승부(AS)',
    };

    return {
      teamId: team.teamId,
      groupId: team.groupId,
      groupNumber: team.groupNumber,
      teamName: team.teamName,
      clubName: team.clubName,
      players: team.players,
      totalStrokes: bc.totalStrokes,
      parDiff: bc.totalStrokes - par,
      combinedAge: getCombinedTeamAge(team.players),
      officialRank: 1,
      displayRankLabel: '1위',
      courses: bc.courses,
      courseSums: bc.courseSums,
      fixedCourseHoles: bc.fixedCourseHoles,
      backCourseScore: bc.backCourseScore,
      back6Sum: bc.back6Sum,
      back3Sum: bc.back3Sum,
      ...meta,
      imageUrl: team.imageUrl,
    };
  });

  rows.sort((a, b) => {
    if ((b.matchPoints ?? 0) !== (a.matchPoints ?? 0)) return (b.matchPoints ?? 0) - (a.matchPoints ?? 0);
    if ((b.netUp ?? 0) !== (a.netUp ?? 0)) return (b.netUp ?? 0) - (a.netUp ?? 0);
    if ((b.wonHoles ?? 0) !== (a.wonHoles ?? 0)) return (b.wonHoles ?? 0) - (a.wonHoles ?? 0);
    if (a.totalStrokes !== b.totalStrokes) return a.totalStrokes - b.totalStrokes;
    const bcDiff = compareBackCountPair(a, b);
    if (bcDiff !== 0) return bcDiff;
    if (elderFirst && a.combinedAge !== null && b.combinedAge !== null && a.combinedAge !== b.combinedAge) {
      return b.combinedAge - a.combinedAge;
    }
    return a.teamName.localeCompare(b.teamName, 'ko');
  });

  for (let i = 0; i < rows.length; i++) {
    if (i === 0) {
      rows[i].officialRank = 1;
      rows[i].displayRankLabel = '1위';
      continue;
    }
    const prev = rows[i - 1];
    const curr = rows[i];
    const samePrimary =
      prev.matchPoints === curr.matchPoints &&
      prev.netUp === curr.netUp &&
      prev.wonHoles === curr.wonHoles &&
      prev.totalStrokes === curr.totalStrokes &&
      compareBackCountPair(prev, curr) === 0;
    const bothHaveAges = prev.combinedAge !== null && curr.combinedAge !== null;
    const sameAge = elderFirst ? (bothHaveAges ? prev.combinedAge === curr.combinedAge : true) : true;

    if (samePrimary && sameAge) {
      curr.officialRank = prev.officialRank;
      curr.displayRankLabel = `${prev.officialRank}위 (공동)`;
      prev.displayRankLabel = `${prev.officialRank}위 (공동)`;
      curr.isCoRanked = true;
      prev.isCoRanked = true;
    } else {
      curr.officialRank = i + 1;
      curr.displayRankLabel = `${i + 1}위`;
    }
  }

  return rows;
}

/**
 * 클럽 대항전 종합 승점 합산 전광판 데이터 산출 (소속 클럽명이 지정된 팀 대상)
 */
export function computeClubMatchStandings(rows: FoursomeRankedRow[]): ClubMatchStanding[] {
  const map = new Map<string, ClubMatchStanding>();
  rows.forEach((r) => {
    const club = r.clubName?.trim();
    if (!club) return;
    const prev = map.get(club) || {
      clubName: club,
      totalPoints: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      netUpSum: 0,
      totalStrokes: 0,
      teamCount: 0,
    };
    const pts = r.matchPoints ?? 0;
    map.set(club, {
      clubName: club,
      totalPoints: prev.totalPoints + pts,
      wins: prev.wins + (pts === 3 ? 1 : 0),
      draws: prev.draws + (pts === 1 ? 1 : 0),
      losses: prev.losses + (pts === 0 ? 1 : 0),
      netUpSum: prev.netUpSum + (r.netUp ?? 0),
      totalStrokes: prev.totalStrokes + r.totalStrokes,
      teamCount: prev.teamCount + 1,
    });
  });

  return Array.from(map.values()).sort((a, b) => {
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
    if (b.netUpSum !== a.netUpSum) return b.netUpSum - a.netUpSum;
    if (b.wins !== a.wins) return b.wins - a.wins;
    return a.totalStrokes - b.totalStrokes;
  });
}
