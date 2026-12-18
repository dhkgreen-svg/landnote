// apps/parkon/src/lib/clubHallOfFame.ts
// 클럽 명예의 전당 통합 랭킹 산출 엔진 (평균 타수 · 대회 참여율 · 우승/입상 · 다이아몬드 티어)

import type { ClubChronicleTournament, ClubMember } from '@/types/club';
import { calculateTier, type UserDiamondTier } from '@/lib/courseBlockTier';
import { findDuplicateChronicleMap } from '@/lib/scorecardPhotoDedupe';

export type HallOfFameSortMode = 'AVG_SCORE' | 'ATTENDANCE' | 'WINS' | 'TIER';
export type HallOfFamePeriodFilter = 'ALL' | 'THIS_YEAR';
export type HallOfFameGenderFilter = 'ALL' | 'M' | 'F';

export interface ClubDiamondRankingEntry {
  rank: number;
  memberId: string;
  memberName: string;
  memberCode: string;
  role: string;
  customRoleName?: string;
  tier: UserDiamondTier;
  totalCompleted9Holes: number;
  tierTitle: string;
}

export interface ClubHallOfFameMemberStat {
  memberKey: string;
  memberId: string;
  memberName: string;
  memberCode: string;
  role: string;
  customRoleName?: string;
  gender?: 'M' | 'F';
  appearances: number;
  totalTournaments: number;
  attendanceRate: number;
  isPerfectAttendance: boolean;
  avgScore18: number | null;
  bestScore18: number | null;
  avgParDiff: number | null;
  isQualifiedForAvg: boolean;
  winCount: number;
  runnerUpCount: number;
  thirdCount: number;
  podiumCount: number;
  totalCompleted9Holes: number;
  tier: UserDiamondTier;
  tierTitle: string;
}

export interface ClubHallOfFameSummary {
  totalValidTournaments: number;
  minAppearancesForAvg: number;
  crowns: {
    avgKing: ClubHallOfFameMemberStat | null;
    attendanceKing: ClubHallOfFameMemberStat | null;
    winKing: ClubHallOfFameMemberStat | null;
    tierKing: ClubHallOfFameMemberStat | null;
  };
  lists: Record<HallOfFameSortMode, ClubHallOfFameMemberStat[]>;
}

const PLACEHOLDER_PLAYER_RE = /^(선수|동반자|플레이어|참가자|게스트|player|guest)\d*$/i;

function normalizeHallOfFameName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/\(본인\)/g, '')
    .replace(/\s+/g, '')
    .trim();
}

export function buildClubHallOfFameSummary(params: {
  chronicles: ClubChronicleTournament[];
  members: ClubMember[];
  diamondRankings: ClubDiamondRankingEntry[];
  periodFilter?: HallOfFamePeriodFilter;
  genderFilter?: HallOfFameGenderFilter;
  currentYear?: number;
}): ClubHallOfFameSummary {
  const {
    chronicles = [],
    members = [],
    diamondRankings = [],
    periodFilter = 'ALL',
    genderFilter = 'ALL',
    currentYear = new Date().getFullYear(),
  } = params;

  // 1. Filter out empty DRAFT chronicles & deduplicate identical scorecards across dates
  const nonEmptyChronicles = (chronicles || []).filter(
    (c) =>
      c &&
      Array.isArray(c.rankings) &&
      c.rankings.some((r) => Boolean(r?.playerName?.trim()) && !r?.isGuest)
  );
  const dupMap = findDuplicateChronicleMap(nonEmptyChronicles);
  const dedupedChronicles = nonEmptyChronicles.filter((c) => !(c.id in dupMap));

  const yearPrefix = String(currentYear);
  const validChronicles =
    periodFilter === 'THIS_YEAR'
      ? dedupedChronicles.filter((c) => (c.heldAt || '').trim().startsWith(yearPrefix))
      : dedupedChronicles;

  const totalValidTournaments = validChronicles.length;
  const minAppearancesForAvg = totalValidTournaments >= 3 ? 2 : 1;

  // 2. Seed accumulator map from active members + diamondRankings
  interface AccRecord {
    memberKey: string;
    memberId: string;
    memberName: string;
    memberCode: string;
    role: string;
    customRoleName?: string;
    gender?: 'M' | 'F';
    appearances: number;
    score18Sum: number;
    scoreCount: number;
    bestScore18: number | null;
    parDiffSum: number;
    parDiffCount: number;
    winCount: number;
    runnerUpCount: number;
    thirdCount: number;
    totalCompleted9Holes: number;
    tier: UserDiamondTier;
    tierTitle: string;
  }

  const diamondById = new Map<string, ClubDiamondRankingEntry>();
  const diamondByName = new Map<string, ClubDiamondRankingEntry>();
  for (const dr of diamondRankings) {
    diamondById.set(dr.memberId, dr);
    const key = normalizeHallOfFameName(dr.memberName);
    if (key) diamondByName.set(key, dr);
  }

  const accMap = new Map<string, AccRecord>();

  for (const m of members) {
    const key = normalizeHallOfFameName(m.name);
    if (!key || PLACEHOLDER_PLAYER_RE.test(key)) continue;
    const dr = diamondById.get(m.id) || diamondByName.get(key);
    const completed = dr?.totalCompleted9Holes ?? m.totalCompleted9Holes ?? 0;
    const tierObj = dr?.tier || calculateTier(completed);
    accMap.set(key, {
      memberKey: key,
      memberId: m.id,
      memberName: m.name.replace(/\(본인\)/g, '').trim(),
      memberCode: dr?.memberCode || m.memberCode || 'PKYA-0000',
      role: dr?.role || m.role || 'MEMBER',
      customRoleName: dr?.customRoleName ?? m.customRoleName,
      gender: m.gender,
      appearances: 0,
      score18Sum: 0,
      scoreCount: 0,
      bestScore18: null,
      parDiffSum: 0,
      parDiffCount: 0,
      winCount: 0,
      runnerUpCount: 0,
      thirdCount: 0,
      totalCompleted9Holes: completed,
      tier: tierObj,
      tierTitle: dr?.tierTitle || tierObj.nameKo,
    });
  }

  for (const dr of diamondRankings) {
    const key = normalizeHallOfFameName(dr.memberName);
    if (!key || PLACEHOLDER_PLAYER_RE.test(key) || accMap.has(key)) continue;
    accMap.set(key, {
      memberKey: key,
      memberId: dr.memberId,
      memberName: dr.memberName.replace(/\(본인\)/g, '').trim(),
      memberCode: dr.memberCode || 'PKYA-0000',
      role: dr.role || 'MEMBER',
      customRoleName: dr.customRoleName,
      gender: undefined,
      appearances: 0,
      score18Sum: 0,
      scoreCount: 0,
      bestScore18: null,
      parDiffSum: 0,
      parDiffCount: 0,
      winCount: 0,
      runnerUpCount: 0,
      thirdCount: 0,
      totalCompleted9Holes: dr.totalCompleted9Holes || 0,
      tier: dr.tier,
      tierTitle: dr.tierTitle || dr.tier.nameKo,
    });
  }

  // 3. Accumulate stats from each valid deduped tournament
  for (const chr of validChronicles) {
    const holes = Number(chr.totalHoles) > 0 ? Number(chr.totalHoles) : 18;
    const seenInTournament = new Set<string>();

    for (const r of chr.rankings || []) {
      if (!r || r.isGuest) continue;
      const key = normalizeHallOfFameName(r.playerName);
      if (!key || PLACEHOLDER_PLAYER_RE.test(key)) continue;
      if (seenInTournament.has(key)) continue;
      seenInTournament.add(key);

      let acc = accMap.get(key);
      if (!acc) {
        const tierObj = calculateTier(0);
        acc = {
          memberKey: key,
          memberId: r.playerId || `chr_${key}`,
          memberName: (r.playerName || '').replace(/\(본인\)/g, '').trim(),
          memberCode: '회원',
          role: 'MEMBER',
          gender: r.gender,
          appearances: 0,
          score18Sum: 0,
          scoreCount: 0,
          bestScore18: null,
          parDiffSum: 0,
          parDiffCount: 0,
          winCount: 0,
          runnerUpCount: 0,
          thirdCount: 0,
          totalCompleted9Holes: 0,
          tier: tierObj,
          tierTitle: tierObj.nameKo,
        };
        accMap.set(key, acc);
      } else if (!acc.gender && r.gender) {
        acc.gender = r.gender;
      }

      acc.appearances += 1;

      const strokes = Number(r.totalStrokes) || 0;
      if (strokes > 0) {
        const score18 = (strokes / holes) * 18;
        acc.score18Sum += score18;
        acc.scoreCount += 1;
        if (acc.bestScore18 === null || score18 < acc.bestScore18) {
          acc.bestScore18 = score18;
        }
        if (typeof r.parDiff === 'number' && !Number.isNaN(r.parDiff)) {
          acc.parDiffSum += (r.parDiff / holes) * 18;
          acc.parDiffCount += 1;
        }
      }

      if (r.rank === 1 || r.isWinner) {
        acc.winCount += 1;
      } else if (r.rank === 2) {
        acc.runnerUpCount += 1;
      } else if (r.rank === 3) {
        acc.thirdCount += 1;
      }
    }
  }

  // 4. Finalize metrics & apply gender filter
  const allStats: ClubHallOfFameMemberStat[] = [];
  for (const acc of Array.from(accMap.values())) {
    if (genderFilter !== 'ALL' && acc.gender !== genderFilter) {
      continue;
    }

    const avgScore18 =
      acc.scoreCount > 0 ? Math.round((acc.score18Sum / acc.scoreCount) * 10) / 10 : null;
    const bestScore18 =
      acc.bestScore18 !== null ? Math.round(acc.bestScore18 * 10) / 10 : null;
    const avgParDiff =
      acc.parDiffCount > 0 ? Math.round((acc.parDiffSum / acc.parDiffCount) * 10) / 10 : null;
    const attendanceRate =
      totalValidTournaments > 0
        ? Math.min(100, Math.round((acc.appearances / totalValidTournaments) * 100))
        : 0;
    const isPerfectAttendance =
      totalValidTournaments >= 2 && acc.appearances === totalValidTournaments;
    const isQualifiedForAvg = avgScore18 !== null && acc.appearances >= minAppearancesForAvg;
    const podiumCount = acc.winCount + acc.runnerUpCount + acc.thirdCount;

    allStats.push({
      memberKey: acc.memberKey,
      memberId: acc.memberId,
      memberName: acc.memberName,
      memberCode: acc.memberCode,
      role: acc.role,
      customRoleName: acc.customRoleName,
      gender: acc.gender,
      appearances: acc.appearances,
      totalTournaments: totalValidTournaments,
      attendanceRate,
      isPerfectAttendance,
      avgScore18,
      bestScore18,
      avgParDiff,
      isQualifiedForAvg,
      winCount: acc.winCount,
      runnerUpCount: acc.runnerUpCount,
      thirdCount: acc.thirdCount,
      podiumCount,
      totalCompleted9Holes: acc.totalCompleted9Holes,
      tier: acc.tier,
      tierTitle: acc.tierTitle,
    });
  }

  // 5. Build 4 sorted lists
  const avgScoreList = allStats
    .filter((s) => s.avgScore18 !== null)
    .sort((a, b) => {
      if (a.isQualifiedForAvg !== b.isQualifiedForAvg) {
        return a.isQualifiedForAvg ? -1 : 1;
      }
      const avgDiff = (a.avgScore18 ?? 999) - (b.avgScore18 ?? 999);
      if (avgDiff !== 0) return avgDiff;
      if (b.appearances !== a.appearances) return b.appearances - a.appearances;
      return a.memberName.localeCompare(b.memberName);
    });

  const attendanceList = allStats
    .filter((s) => s.appearances > 0)
    .sort((a, b) => {
      if (b.appearances !== a.appearances) return b.appearances - a.appearances;
      const aAvg = a.avgScore18 ?? 999;
      const bAvg = b.avgScore18 ?? 999;
      if (aAvg !== bAvg) return aAvg - bAvg;
      if (b.totalCompleted9Holes !== a.totalCompleted9Holes) {
        return b.totalCompleted9Holes - a.totalCompleted9Holes;
      }
      return a.memberName.localeCompare(b.memberName);
    });

  const winsList = allStats
    .filter((s) => s.podiumCount > 0)
    .sort((a, b) => {
      if (b.winCount !== a.winCount) return b.winCount - a.winCount;
      if (b.runnerUpCount !== a.runnerUpCount) return b.runnerUpCount - a.runnerUpCount;
      if (b.thirdCount !== a.thirdCount) return b.thirdCount - a.thirdCount;
      const aBest = a.bestScore18 ?? 999;
      const bBest = b.bestScore18 ?? 999;
      if (aBest !== bBest) return aBest - bBest;
      return a.memberName.localeCompare(b.memberName);
    });

  const tierList = [...allStats].sort((a, b) => {
    if (b.totalCompleted9Holes !== a.totalCompleted9Holes) {
      return b.totalCompleted9Holes - a.totalCompleted9Holes;
    }
    if (b.appearances !== a.appearances) return b.appearances - a.appearances;
    return a.memberName.localeCompare(b.memberName);
  });

  // 6. Pick 4 crowns
  const avgKing = avgScoreList.find((s) => s.isQualifiedForAvg) || avgScoreList[0] || null;
  const attendanceKing = attendanceList[0] || null;
  const winKing = winsList[0] || null;
  const tierKing = tierList.find((s) => s.totalCompleted9Holes > 0) || tierList[0] || null;

  return {
    totalValidTournaments,
    minAppearancesForAvg,
    crowns: {
      avgKing,
      attendanceKing,
      winKing,
      tierKing,
    },
    lists: {
      AVG_SCORE: avgScoreList,
      ATTENDANCE: attendanceList,
      WINS: winsList,
      TIER: tierList,
    },
  };
}
