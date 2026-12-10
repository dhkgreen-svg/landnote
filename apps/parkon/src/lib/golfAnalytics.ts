'use client';

import type { Course, RoundSession } from '@/types/parkon';

export interface GolfRoundStats {
  holesPlayed: number;
  firHits: number;
  firTotal: number;
  firPercent: number | null;
  girHits: number;
  girTotal: number;
  girPercent: number | null;
  totalPutts: number;
  puttHoles: number;
  avgPutts: number | null;
  threePuttCount: number;
  par3Avg: number | null;
  par4Avg: number | null;
  par5Avg: number | null;
  birdieCount: number;
  eagleOrBetterCount: number;
  parSaveCount: number;
}

export function computeGolfRoundStats(
  session: RoundSession,
  course?: Course | null
): GolfRoundStats {
  const selfPlayer = session.players.find((p) => p.isSelf) || session.players[0];
  if (!selfPlayer) {
    return {
      holesPlayed: 0,
      firHits: 0,
      firTotal: 0,
      firPercent: null,
      girHits: 0,
      girTotal: 0,
      girPercent: null,
      totalPutts: 0,
      puttHoles: 0,
      avgPutts: null,
      threePuttCount: 0,
      par3Avg: null,
      par4Avg: null,
      par5Avg: null,
      birdieCount: 0,
      eagleOrBetterCount: 0,
      parSaveCount: 0,
    };
  }

  const getHolePar = (h: number): number => {
    const custom = session.customHolesMetadata?.find((m) => m.hole === h);
    if (custom?.par) return custom.par;
    const cm = course?.holesMetadata?.find((m) => m.hole === h);
    if (cm?.par) return cm.par;
    const std = [4, 4, 3, 5, 4, 3, 4, 4, 5, 4, 3, 4, 5, 4, 4, 3, 4, 5];
    return std[(h - 1) % 18] || 4;
  };

  let holesPlayed = 0;
  let firHits = 0;
  let firTotal = 0;
  let girHits = 0;
  let girTotal = 0;
  let totalPutts = 0;
  let puttHoles = 0;
  let threePuttCount = 0;
  let birdieCount = 0;
  let eagleOrBetterCount = 0;
  let parSaveCount = 0;
  const parBuckets: Record<number, number[]> = { 3: [], 4: [], 5: [] };

  const holeKeys = Object.keys(selfPlayer.scores || {})
    .map(Number)
    .filter((h) => Number.isFinite(h) && (selfPlayer.scores[h] || 0) > 0);

  holeKeys.forEach((h) => {
    const strokes = selfPlayer.scores[h];
    const par = getHolePar(h);
    holesPlayed += 1;
    if (parBuckets[par]) parBuckets[par].push(strokes);

    const diff = strokes - par;
    if (diff <= -2) eagleOrBetterCount += 1;
    else if (diff === -1) birdieCount += 1;
    else if (diff === 0) parSaveCount += 1;

    const tee = selfPlayer.teeShots?.[h];
    if (par >= 4 && tee) {
      firTotal += 1;
      if (tee === 'FAIRWAY') firHits += 1;
    }

    const putts = selfPlayer.putts?.[h];
    if (typeof putts === 'number') {
      puttHoles += 1;
      totalPutts += putts;
      if (putts >= 3) threePuttCount += 1;
      girTotal += 1;
      if (strokes - putts <= par - 2) girHits += 1;
    }
  });

  const avg = (arr: number[]) =>
    arr.length > 0 ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : null;

  return {
    holesPlayed,
    firHits,
    firTotal,
    firPercent: firTotal > 0 ? Math.round((firHits / firTotal) * 100) : null,
    girHits,
    girTotal,
    girPercent: girTotal > 0 ? Math.round((girHits / girTotal) * 100) : null,
    totalPutts,
    puttHoles,
    avgPutts: puttHoles > 0 ? Math.round((totalPutts / puttHoles) * 100) / 100 : null,
    threePuttCount,
    par3Avg: avg(parBuckets[3]),
    par4Avg: avg(parBuckets[4]),
    par5Avg: avg(parBuckets[5]),
    birdieCount,
    eagleOrBetterCount,
    parSaveCount,
  };
}

export interface GolfMilestoneBadge {
  id: string;
  icon: string;
  title: string;
  desc: string;
  unlocked: boolean;
}

export interface GolfHandicapSummary {
  totalGolfRounds: number;
  bestGross: number | null;
  avgGross: number | null;
  handicapIndex: number | null;
  totalBirdies: number;
  totalEagles: number;
  badges: GolfMilestoneBadge[];
}

export function computeGolfHandicapAndBadges(rounds: RoundSession[]): GolfHandicapSummary {
  const golfRounds = rounds.filter((r) => r.sportType === 'GOLF' && r.status === 'COMPLETED');
  const diffs: number[] = [];
  const grosses: number[] = [];
  let totalBirdies = 0;
  let totalEagles = 0;

  const stdPars = [4, 4, 3, 5, 4, 3, 4, 4, 5, 4, 3, 4, 5, 4, 4, 3, 4, 5];

  golfRounds.forEach((r) => {
    const me = r.players?.find((p) => p.isSelf) || r.players?.[0];
    if (!me) return;
    const scoreVals = Object.entries(me.scores || {}).filter(([, v]) => typeof v === 'number' && v > 0);
    const gross = me.totalStrokes > 0 ? me.totalStrokes : scoreVals.reduce((a, [, v]) => a + v, 0);
    if (gross > 0) {
      grosses.push(gross);
      diffs.push(gross - 72);
    }
    scoreVals.forEach(([hStr, strokes]) => {
      const h = Number(hStr);
      const par = stdPars[(h - 1) % 18] || 4;
      if (strokes - par <= -2) totalEagles += 1;
      else if (strokes - par === -1) totalBirdies += 1;
    });
  });

  const bestGross = grosses.length > 0 ? Math.min(...grosses) : null;
  const avgGross =
    grosses.length > 0 ? Math.round((grosses.reduce((a, b) => a + b, 0) / grosses.length) * 10) / 10 : null;

  let handicapIndex: number | null = null;
  if (diffs.length > 0) {
    const recent = diffs.slice(0, 10);
    const sorted = [...recent].sort((a, b) => a - b);
    const takeCount = Math.max(1, Math.ceil(sorted.length * 0.4));
    const bestAvgDiff = sorted.slice(0, takeCount).reduce((a, b) => a + b, 0) / takeCount;
    handicapIndex = Math.max(0, Math.min(36, Math.round(bestAvgDiff * 0.96 * 10) / 10));
  }

  const badges: GolfMilestoneBadge[] = [
    {
      id: 'FIRST_BIRDIE',
      icon: '🐦',
      title: '첫 버디',
      desc: '일반골프 버디 기록 달성',
      unlocked: totalBirdies > 0,
    },
    {
      id: 'FIRST_EAGLE',
      icon: '🦅',
      title: '이글/홀인원',
      desc: '이글(-2) 이상 대기록',
      unlocked: totalEagles > 0,
    },
    {
      id: 'BREAK_90',
      icon: '🔥',
      title: '90돌이 탈출',
      desc: '18홀 89타 이하 달성',
      unlocked: bestGross !== null && bestGross <= 89,
    },
    {
      id: 'SINGLE_79',
      icon: '👑',
      title: '싱글 골퍼',
      desc: '18홀 79타 이하 달성',
      unlocked: bestGross !== null && bestGross <= 79,
    },
    {
      id: 'EVEN_OR_UNDER',
      icon: '🏆',
      title: '이븐/언더파',
      desc: '18홀 72타 이하 마스터',
      unlocked: bestGross !== null && bestGross <= 72,
    },
  ];

  return {
    totalGolfRounds: golfRounds.length,
    bestGross,
    avgGross,
    handicapIndex,
    totalBirdies,
    totalEagles,
    badges,
  };
}

// ==========================================
// 내 골프백 (My Bag) 클럽별 비거리 관리
// ==========================================
export interface GolfBagClub {
  id: string;
  label: string;
  meters: number;
}

export const DEFAULT_GOLF_BAG: GolfBagClub[] = [
  { id: '1W', label: '1W 드라이버', meters: 210 },
  { id: '3W', label: '3W 우드', meters: 185 },
  { id: 'U', label: 'U 유틸리티', meters: 170 },
  { id: '5I', label: '5번 아이언', meters: 160 },
  { id: '6I', label: '6번 아이언', meters: 150 },
  { id: '7I', label: '7번 아이언', meters: 140 },
  { id: '8I', label: '8번 아이언', meters: 130 },
  { id: '9I', label: '9번 아이언', meters: 120 },
  { id: 'PW', label: 'PW 피칭', meters: 110 },
  { id: 'AW', label: 'AW 어프로치', meters: 95 },
  { id: 'SW', label: 'SW 샌드', meters: 80 },
];

const MY_BAG_KEY = 'parkon_golf_my_bag_v1';

export const MyBagStorage = {
  getBag(): GolfBagClub[] {
    if (typeof window === 'undefined') return DEFAULT_GOLF_BAG;
    try {
      const raw = localStorage.getItem(MY_BAG_KEY);
      if (!raw) return DEFAULT_GOLF_BAG;
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_GOLF_BAG;
    } catch {
      return DEFAULT_GOLF_BAG;
    }
  },
  saveBag(clubs: GolfBagClub[]): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(MY_BAG_KEY, JSON.stringify(clubs));
    } catch {}
  },
};

export function recommendClubForDistance(
  meters: number,
  bag: GolfBagClub[] = DEFAULT_GOLF_BAG
): GolfBagClub | null {
  if (!meters || meters <= 0 || bag.length === 0) return null;
  let best = bag[0];
  let bestDiff = Math.abs(bag[0].meters - meters);
  for (const c of bag) {
    const diff = Math.abs(c.meters - meters);
    if (diff < bestDiff) {
      best = c;
      bestDiff = diff;
    }
  }
  return best;
}

// ==========================================
// 한국형 타당 · 배판 · 1/N 비용 정산기
// ==========================================
export interface BettingSettlementInput {
  perStrokeAmount: number; // 예: 1000원
  enableDoubleBoard: boolean; // 배판(동타·버디·트리플 이상 시 다음 홀 2배)
  greenFeePerPerson: number;
  cartFeeTotal: number;
  caddyFeeTotal: number;
}

export interface PlayerBettingBalance {
  playerId: string;
  playerName: string;
  strokeNetAmount: number; // +면 수령, -면 지급
  costShare: number;
  totalPayableOrReceivable: number; // 비용 포함 최종 정산액
}

export function computeGolfBettingAndCostSettlement(
  session: RoundSession,
  input: BettingSettlementInput,
  course?: Course | null
): {
  balances: PlayerBettingBalance[];
  doubleHolesCount: number;
  perPersonSharedCost: number;
} {
  const players = session.players.filter((p) => !p.isOut);
  const n = players.length;
  const sharedCost =
    n > 0
      ? Math.round((input.greenFeePerPerson * n + input.cartFeeTotal + input.caddyFeeTotal) / n)
      : 0;

  if (n < 2) {
    return {
      balances: players.map((p) => ({
        playerId: p.id,
        playerName: p.name,
        strokeNetAmount: 0,
        costShare: sharedCost,
        totalPayableOrReceivable: -sharedCost,
      })),
      doubleHolesCount: 0,
      perPersonSharedCost: sharedCost,
    };
  }

  const netMap = new Map<string, number>();
  players.forEach((p) => netMap.set(p.id, 0));

  const getHolePar = (h: number) => {
    const m = course?.holesMetadata?.find((hm) => hm.hole === h);
    if (m?.par) return m.par;
    const std = [4, 4, 3, 5, 4, 3, 4, 4, 5, 4, 3, 4, 5, 4, 4, 3, 4, 5];
    return std[(h - 1) % 18] || 4;
  };

  const maxHole = Math.max(
    18,
    session.totalHoles || 18,
    ...players.flatMap((p) => Object.keys(p.scores || {}).map(Number))
  );

  let nextMultiplier = 1;
  let doubleHolesCount = 0;

  for (let h = 1; h <= maxHole; h++) {
    const holeEntries = players
      .map((p) => ({ id: p.id, score: p.scores?.[h] }))
      .filter((x): x is { id: string; score: number } => typeof x.score === 'number' && x.score > 0);
    if (holeEntries.length < 2) continue;

    const mult = input.enableDoubleBoard ? nextMultiplier : 1;
    if (mult > 1) doubleHolesCount += 1;

    // Pairwise stroke diff * perStrokeAmount * mult
    for (let i = 0; i < holeEntries.length; i++) {
      for (let j = i + 1; j < holeEntries.length; j++) {
        const a = holeEntries[i];
        const b = holeEntries[j];
        const diff = b.score - a.score; // positive => a beat b
        const amt = diff * input.perStrokeAmount * mult;
        netMap.set(a.id, (netMap.get(a.id) || 0) + amt);
        netMap.set(b.id, (netMap.get(b.id) || 0) - amt);
      }
    }

    if (input.enableDoubleBoard) {
      const par = getHolePar(h);
      const minS = Math.min(...holeEntries.map((x) => x.score));
      const minCount = holeEntries.filter((x) => x.score === minS).length;
      const hasBirdie = holeEntries.some((x) => x.score <= par - 1);
      const hasTripleOrWorse = holeEntries.some((x) => x.score >= par + 3);
      nextMultiplier = minCount === holeEntries.length || hasBirdie || hasTripleOrWorse ? 2 : 1;
    }
  }

  return {
    balances: players.map((p) => {
      const net = Math.round(netMap.get(p.id) || 0);
      return {
        playerId: p.id,
        playerName: p.name,
        strokeNetAmount: net,
        costShare: sharedCost,
        totalPayableOrReceivable: net - sharedCost,
      };
    }),
    doubleHolesCount,
    perPersonSharedCost: sharedCost,
  };
}
