'use client';

import { useEffect, useState } from 'react';
import type {
  Course,
  GolfHoleShape,
  GolfRecommendedClub,
  GolfTeeBox,
  GolfTeeShotResult,
  HoleMetadata,
  RoundSession,
  SportMode,
} from '@/types/parkon';

const SPORT_MODE_KEY = 'parkon_sport_mode_v1';
const SPORT_MODE_EVENT = 'parkon_sport_mode_changed';

export function getSportMode(): SportMode {
  if (typeof window === 'undefined') return 'PARK';
  try {
    const val = localStorage.getItem(SPORT_MODE_KEY);
    return val === 'GOLF' ? 'GOLF' : 'PARK';
  } catch {
    return 'PARK';
  }
}

export function setSportMode(mode: SportMode): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SPORT_MODE_KEY, mode);
    window.dispatchEvent(new CustomEvent(SPORT_MODE_EVENT, { detail: mode }));
  } catch {}
}

export function useSportMode(): [SportMode, (mode: SportMode) => void] {
  const [mode, setModeState] = useState<SportMode>('PARK');

  useEffect(() => {
    setModeState(getSportMode());
    const onCustom = (e: Event) => {
      const custom = e as CustomEvent<SportMode>;
      setModeState(custom.detail === 'GOLF' ? 'GOLF' : 'PARK');
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === SPORT_MODE_KEY) {
        setModeState(e.newValue === 'GOLF' ? 'GOLF' : 'PARK');
      }
    };
    window.addEventListener(SPORT_MODE_EVENT, onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(SPORT_MODE_EVENT, onCustom);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const update = (next: SportMode) => {
    setSportMode(next);
    setModeState(next);
  };

  return [mode, update];
}

export interface TeeBoxOption {
  id: GolfTeeBox;
  label: string;
  shortLabel: string;
  dotClass: string;
  badgeClass: string;
}

export const TEE_BOX_OPTIONS: TeeBoxOption[] = [
  {
    id: 'BLACK',
    label: '블랙 티',
    shortLabel: '블랙',
    dotClass: 'bg-slate-900 border-slate-600',
    badgeClass: 'bg-slate-900 text-white border-slate-700',
  },
  {
    id: 'BLUE',
    label: '블루 티',
    shortLabel: '블루',
    dotClass: 'bg-blue-600 border-blue-400',
    badgeClass: 'bg-blue-700 text-white border-blue-500',
  },
  {
    id: 'WHITE',
    label: '화이트 티 (기본)',
    shortLabel: '화이트(기본)',
    dotClass: 'bg-white border-slate-400',
    badgeClass: 'bg-white text-slate-900 border-slate-300',
  },
  {
    id: 'SILVER',
    label: '실버 티 (시니어)',
    shortLabel: '실버(시니어)',
    dotClass: 'bg-slate-300 border-slate-500',
    badgeClass: 'bg-slate-200 text-slate-900 border-slate-400',
  },
  {
    id: 'RED',
    label: '레드 티 (레이디)',
    shortLabel: '레드(레이디)',
    dotClass: 'bg-rose-500 border-rose-300',
    badgeClass: 'bg-rose-600 text-white border-rose-400',
  },
];

export const TEE_SHOT_OPTIONS: { id: GolfTeeShotResult; label: string; short: string; badgeClass: string }[] = [
  { id: 'FAIRWAY', label: '페어웨이 안착', short: '페어웨이', badgeClass: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50' },
  { id: 'ROUGH_LEFT', label: '좌측 러프', short: '좌러프', badgeClass: 'bg-amber-500/20 text-amber-200 border-amber-400/50' },
  { id: 'ROUGH_RIGHT', label: '우측 러프', short: '우러프', badgeClass: 'bg-amber-500/20 text-amber-200 border-amber-400/50' },
  { id: 'OB_HAZARD', label: 'OB / 해저드', short: 'OB/해저드', badgeClass: 'bg-rose-500/25 text-rose-200 border-rose-400/60' },
];

export const GOLF_CLUB_OPTIONS: { id: GolfRecommendedClub; label: string }[] = [
  { id: '1W', label: '1W 드라이버' },
  { id: '3W', label: '3W 우드' },
  { id: 'U', label: 'U 유틸리티' },
  { id: 'IRON', label: '아이언' },
];

export const GOLF_SHAPE_OPTIONS: { id: GolfHoleShape; label: string }[] = [
  { id: 'STRAIGHT', label: '일자형' },
  { id: 'DOGLEG_LEFT', label: '좌도그레그' },
  { id: 'DOGLEG_RIGHT', label: '우도그레그' },
  { id: 'HAZARD_BUNKER', label: '해저드/벙커 주의' },
];

export function generateStandardGolf18Holes(): HoleMetadata[] {
  // OUT (1~9H) = 36, IN (10~18H) = 36, Total = 72
  const pars = [4, 4, 3, 5, 4, 3, 4, 4, 5, 4, 3, 4, 5, 4, 4, 3, 4, 5];
  const dists = [355, 380, 155, 495, 370, 165, 390, 360, 510, 365, 160, 385, 505, 375, 395, 170, 370, 515];
  return pars.map((par, idx) => ({
    hole: idx + 1,
    par,
    distanceMeter: dists[idx] || 360,
    isVerified: true,
    tip: idx < 9 ? `OUT ${idx + 1}번 홀 · 페어웨이 중앙 공략` : `IN ${idx + 1}번 홀 · 그린 경사 확인`,
  }));
}

export const DEFAULT_GOLF_COURSES: Course[] = [
  {
    id: 'golf-course-parky-cc',
    name: '파키 컨트리클럽 (18홀)',
    region: '전국 필드 구장',
    sportType: 'GOLF',
    totalCourses: 2,
    totalHoles: 18,
    isVerified: true,
    description: 'OUT(1~9홀) / IN(10~18홀) 총 18홀 · Par 72 표준 정규 필드 코스',
    holesMetadata: generateStandardGolf18Holes(),
  },
  {
    id: 'golf-course-screen-golfzon',
    name: '스크린골프 (골프존·카카오VX)',
    region: '전국 스크린 매장',
    sportType: 'GOLF',
    totalCourses: 2,
    totalHoles: 18,
    isVerified: true,
    description: '실내 스크린골프 18홀 · Par 72 표준 스코어 기록용',
    holesMetadata: generateStandardGolf18Holes(),
  },
];

export function getGolfHoleLabel(holeNumber: number): string {
  if (holeNumber <= 9) return `OUT ${holeNumber}홀`;
  return `IN ${holeNumber}홀`;
}

export function isRegularGolfSession(session?: Partial<RoundSession> | null, course?: Partial<Course> | null): boolean {
  if (session?.sportType === 'GOLF') return true;
  if (course?.sportType === 'GOLF') return true;
  return false;
}

export interface SkinsHoleResult {
  hole: number;
  winnerId: string | null;
  winnerName: string | null;
  skinsWon: number;
  carryOverAfter: number;
}

export interface SkinsSummary {
  totalSkinsAwarded: number;
  remainingCarryOver: number;
  byPlayer: { playerId: string; playerName: string; skins: number; holes: number[] }[];
  holes: SkinsHoleResult[];
}

export function computeGolfSkins(session: RoundSession): SkinsSummary {
  const activePlayers = session.players.filter((p) => !p.isOut);
  const playerMap = new Map<string, { playerId: string; playerName: string; skins: number; holes: number[] }>();
  activePlayers.forEach((p) => {
    playerMap.set(p.id, { playerId: p.id, playerName: p.name, skins: 0, holes: [] });
  });

  const maxHole = Math.max(
    18,
    session.totalHoles || 18,
    ...activePlayers.flatMap((p) => Object.keys(p.scores || {}).map(Number))
  );

  let carry = 0;
  let totalSkinsAwarded = 0;
  const holes: SkinsHoleResult[] = [];

  for (let h = 1; h <= maxHole; h++) {
    const holeScores = activePlayers
      .map((p) => ({ player: p, score: p.scores?.[h] }))
      .filter((x): x is { player: (typeof activePlayers)[number]; score: number } => typeof x.score === 'number' && x.score > 0);

    if (holeScores.length < 2) continue;

    const minScore = Math.min(...holeScores.map((x) => x.score));
    const winners = holeScores.filter((x) => x.score === minScore);

    if (winners.length === 1) {
      const won = 1 + carry;
      carry = 0;
      totalSkinsAwarded += won;
      const w = winners[0].player;
      const entry = playerMap.get(w.id);
      if (entry) {
        entry.skins += won;
        entry.holes.push(h);
      }
      holes.push({
        hole: h,
        winnerId: w.id,
        winnerName: w.name,
        skinsWon: won,
        carryOverAfter: 0,
      });
    } else {
      carry += 1;
      holes.push({
        hole: h,
        winnerId: null,
        winnerName: null,
        skinsWon: 0,
        carryOverAfter: carry,
      });
    }
  }

  return {
    totalSkinsAwarded,
    remainingCarryOver: carry,
    byPlayer: Array.from(playerMap.values()).sort((a, b) => b.skins - a.skins),
    holes,
  };
}

export interface Golf18NewPerioPlayerInput {
  id: string;
  name: string;
  scores: Record<number, number>; // 1..18
}

export interface Golf18NewPerioRankedPlayer {
  rank: number;
  id: string;
  name: string;
  grossTotal: number;
  outTotal: number; // 1..9
  inTotal: number;  // 10..18
  last6Total: number; // 13..18
  last3Total: number; // 16..18
  hiddenSum: number;
  handicap: number;
  netScore: number;
  tieBreakerNote: string;
}

// 18홀 공인 신페리오(12개 히든홀) + 백카운트(IN -> 13~18 -> 16~18 -> 18홀 역순)
export function computeGolf18NewPerioAndBackcount(
  players: Golf18NewPerioPlayerInput[],
  hiddenHoles: number[] = [1, 3, 4, 6, 8, 9, 10, 12, 13, 15, 17, 18],
  parTotal = 72
): { hiddenHoles: number[]; rankings: Golf18NewPerioRankedPlayer[] } {
  const validHidden = hiddenHoles.slice(0, 12);
  const sumRange = (scores: Record<number, number>, start: number, end: number) => {
    let s = 0;
    for (let h = start; h <= end; h++) s += Number(scores[h] || 0);
    return s;
  };

  const rows = players.map((p) => {
    const outTotal = sumRange(p.scores, 1, 9);
    const inTotal = sumRange(p.scores, 10, 18);
    const grossTotal = outTotal + inTotal;
    const last6Total = sumRange(p.scores, 13, 18);
    const last3Total = sumRange(p.scores, 16, 18);
    const hiddenSum = validHidden.reduce((acc, h) => acc + Number(p.scores[h] || 0), 0);
    const rawHandicap = (hiddenSum * 1.5 - parTotal) * 0.8;
    const handicap = Math.round(rawHandicap * 10) / 10;
    const netScore = Math.round((grossTotal - handicap) * 10) / 10;
    return {
      ...p,
      grossTotal,
      outTotal,
      inTotal,
      last6Total,
      last3Total,
      hiddenSum,
      handicap,
      netScore,
    };
  });

  rows.sort((a, b) => {
    if (a.netScore !== b.netScore) return a.netScore - b.netScore;
    if (a.inTotal !== b.inTotal) return a.inTotal - b.inTotal;
    if (a.last6Total !== b.last6Total) return a.last6Total - b.last6Total;
    if (a.last3Total !== b.last3Total) return a.last3Total - b.last3Total;
    for (let h = 18; h >= 1; h--) {
      const sa = Number(a.scores[h] || 0);
      const sb = Number(b.scores[h] || 0);
      if (sa !== sb) return sa - sb;
    }
    return 0;
  });

  const rankings: Golf18NewPerioRankedPlayer[] = rows.map((r, idx) => {
    let tieBreakerNote = '네트 스코어 순';
    if (idx > 0 && rows[idx - 1].netScore === r.netScore) {
      const prev = rows[idx - 1];
      if (prev.inTotal !== r.inTotal) tieBreakerNote = `백카운트 IN(10~18H: ${r.inTotal}타)`;
      else if (prev.last6Total !== r.last6Total) tieBreakerNote = `백카운트 13~18H(${r.last6Total}타)`;
      else if (prev.last3Total !== r.last3Total) tieBreakerNote = `백카운트 16~18H(${r.last3Total}타)`;
      else tieBreakerNote = '백카운트 18번 홀 역순';
    }
    return {
      rank: idx + 1,
      id: r.id,
      name: r.name,
      grossTotal: r.grossTotal,
      outTotal: r.outTotal,
      inTotal: r.inTotal,
      last6Total: r.last6Total,
      last3Total: r.last3Total,
      hiddenSum: r.hiddenSum,
      handicap: r.handicap,
      netScore: r.netScore,
      tieBreakerNote,
    };
  });

  return { hiddenHoles: validHidden, rankings };
}
