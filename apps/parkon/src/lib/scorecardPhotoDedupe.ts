// apps/parkon/src/lib/scorecardPhotoDedupe.ts
// 스코어카드 촬영 대기열 타입, 2단계 스마트 중복 판별(동일 이미지 + OCR 내용 비교) 및 IndexedDB 임시 초안 자동 복구 유틸리티

export interface StagedPhotoEntry {
  id: string;
  src: string;
  key: string;
}

export interface ScorecardSignature {
  sourceLabel: string;
  sourceType: 'SAVED_GROUP' | 'STAGED_PHOTO';
  photoKeys: string[];
  playerNames: string[];
  courseCodes: string[];
  holeScoreEntries: Record<string, Record<string, number>>;
  reportedTotals: Record<string, number>;
}

export interface StagedPhotoDuplicateMatch {
  matchedLabel: string;
  matchedType: 'SAVED_GROUP' | 'STAGED_PHOTO';
  reason: 'EXACT_IMAGE' | 'OCR_CONTENT';
}

const PLACEHOLDER_PLAYER_RE = /^(선수|동반자|플레이어|참가자|player|guest)\d*$/i;

function normalizeDedupePlayerName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw
    .replace(/\(본인\)/g, '')
    .replace(/\s+/g, '')
    .trim()
    .toLowerCase();
  if (!cleaned || PLACEHOLDER_PLAYER_RE.test(cleaned)) return '';
  return cleaned;
}

function normalizeCourseCodesList(rawCourses: unknown): string[] {
  if (!Array.isArray(rawCourses)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const c of rawCourses) {
    const code = String(c ?? '').trim().toUpperCase();
    if (!code || seen.has(code)) continue;
    seen.add(code);
    out.push(code);
  }
  return out;
}

function getConcreteCourseCodes(codes: string[]): string[] {
  return codes.filter((c) => Boolean(c) && !c.startsWith('ROW'));
}

function extractPlayerHoleMapFromOcr(
  player: any,
  detectedCourses: string[]
): Record<string, number> {
  const map: Record<string, number> = {};
  if (!player || typeof player !== 'object') return map;

  if (player.courseScores && typeof player.courseScores === 'object') {
    Object.entries(player.courseScores).forEach(([ck, hmap]: [string, any]) => {
      const code = String(ck).trim().toUpperCase();
      if (!code) return;
      if (Array.isArray(hmap)) {
        hmap.slice(0, 9).forEach((hv, idx) => {
          const sv = Number(hv);
          if (sv > 0) map[`${code}:${idx + 1}`] = sv;
        });
      } else if (hmap && typeof hmap === 'object') {
        Object.entries(hmap).forEach(([hk, hv]) => {
          const hn = Number(hk);
          const sv = Number(hv);
          if (hn >= 1 && hn <= 9 && sv > 0) map[`${code}:${hn}`] = sv;
        });
      }
    });
  }

  if (Object.keys(map).length === 0 && player.scores && typeof player.scores === 'object') {
    const concrete = getConcreteCourseCodes(detectedCourses);
    if (concrete.length > 0) {
      concrete.forEach((code, ci) => {
        for (let h = 1; h <= 9; h++) {
          const sv = Number(player.scores[ci * 9 + h]) || 0;
          if (sv > 0) map[`${code}:${h}`] = sv;
        }
      });
    } else {
      Object.entries(player.scores).forEach(([hk, hv]) => {
        const hn = Number(hk);
        const sv = Number(hv);
        if (hn > 0 && sv > 0) map[`FLAT:${hn}`] = sv;
      });
    }
  }

  return map;
}

function extractPlayerHoleMapFromSaved(
  player: any,
  groupCourses: string[]
): Record<string, number> {
  const map: Record<string, number> = {};
  if (!player || typeof player !== 'object') return map;

  if (player.allCourseScores && typeof player.allCourseScores === 'object') {
    Object.entries(player.allCourseScores).forEach(([ck, hmap]: [string, any]) => {
      const code = String(ck).trim().toUpperCase();
      if (!code || !hmap || typeof hmap !== 'object') return;
      Object.entries(hmap).forEach(([hk, hv]) => {
        const hn = Number(hk);
        const sv = Number(hv);
        if (hn >= 1 && hn <= 9 && sv > 0) map[`${code}:${hn}`] = sv;
      });
    });
  }

  if (Object.keys(map).length === 0 && player.scores && typeof player.scores === 'object') {
    const concrete = getConcreteCourseCodes(groupCourses);
    if (concrete.length > 0) {
      concrete.forEach((code, ci) => {
        for (let h = 1; h <= 9; h++) {
          const sv = Number(player.scores[ci * 9 + h]) || 0;
          if (sv > 0) map[`${code}:${h}`] = sv;
        }
      });
    } else {
      Object.entries(player.scores).forEach(([hk, hv]) => {
        const hn = Number(hk);
        const sv = Number(hv);
        if (hn > 0 && sv > 0) map[`FLAT:${hn}`] = sv;
      });
    }
  }

  return map;
}

export function buildSignatureFromRawOcrGroup(
  rawGroup: any,
  sourceLabel: string,
  photoKey: string
): ScorecardSignature {
  const courseCodes = normalizeCourseCodesList(rawGroup?.courses);
  const playerNames: string[] = [];
  const holeScoreEntries: Record<string, Record<string, number>> = {};
  const reportedTotals: Record<string, number> = {};

  const rawPlayers = Array.isArray(rawGroup?.players) ? rawGroup.players : [];
  for (const p of rawPlayers) {
    const normName = normalizeDedupePlayerName(p?.name);
    if (!normName) continue;
    if (!playerNames.includes(normName)) {
      playerNames.push(normName);
    }
    const holes = extractPlayerHoleMapFromOcr(p, courseCodes);
    if (Object.keys(holes).length > 0) {
      holeScoreEntries[normName] = { ...(holeScoreEntries[normName] || {}), ...holes };
    }
    const total = Number(p?.reportedTotal) || Number(p?.calculatedTotal) || 0;
    if (total > 0) {
      reportedTotals[normName] = total;
    }
  }

  return {
    sourceLabel,
    sourceType: 'STAGED_PHOTO',
    photoKeys: photoKey ? [photoKey] : [],
    playerNames,
    courseCodes: getConcreteCourseCodes(courseCodes),
    holeScoreEntries,
    reportedTotals,
  };
}

export function buildSignatureFromSavedGroup(
  group: {
    groupNumber: string;
    courses?: string[];
    detectedCourses?: string[];
    players: any[];
  },
  photoKeys: string[]
): ScorecardSignature {
  const detected = normalizeCourseCodesList(group.detectedCourses);
  const fallbackCourses = normalizeCourseCodesList(group.courses);
  const courseCodes = detected.length > 0 ? detected : fallbackCourses;

  const playerNames: string[] = [];
  const holeScoreEntries: Record<string, Record<string, number>> = {};
  const reportedTotals: Record<string, number> = {};

  for (const p of group.players || []) {
    const normName = normalizeDedupePlayerName(p?.name);
    if (!normName) continue;
    if (!playerNames.includes(normName)) {
      playerNames.push(normName);
    }
    const holes = extractPlayerHoleMapFromSaved(p, courseCodes);
    if (Object.keys(holes).length > 0) {
      holeScoreEntries[normName] = { ...(holeScoreEntries[normName] || {}), ...holes };
    }
    const total = Number(p?.rawPaperReportedTotal) || Number(p?.reportedTotal) || 0;
    if (total > 0) {
      reportedTotals[normName] = total;
    }
  }

  const label = group.groupNumber?.trim()
    ? `앞선 ${group.groupNumber.trim()}`
    : '앞선 조';

  return {
    sourceLabel: label,
    sourceType: 'SAVED_GROUP',
    photoKeys: photoKeys.filter(Boolean),
    playerNames,
    courseCodes: getConcreteCourseCodes(courseCodes),
    holeScoreEntries,
    reportedTotals,
  };
}

/**
 * 두 스코어카드 시그니처가 중복 촬영인지 2단계로 판정합니다.
 * - 1단계(EXACT_IMAGE): 이미지 해시 키가 동일
 * - 2단계(OCR_CONTENT): 선수 명단이 겹치고(>=65%), 서로 다른 코스(예: A·B vs C·D 전반/후반)가 아니며, 홀별 타수(>=72%) 또는 합계 타수가 일치
 */
export function areScorecardSignaturesDuplicate(
  prev: ScorecardSignature,
  curr: ScorecardSignature
): 'EXACT_IMAGE' | 'OCR_CONTENT' | null {
  // Stage 1: Exact image file / dataUrl key match
  if (curr.photoKeys.length > 0 && prev.photoKeys.length > 0) {
    for (const k of curr.photoKeys) {
      if (k && prev.photoKeys.includes(k)) {
        return 'EXACT_IMAGE';
      }
    }
  }

  // Stage 2: OCR content comparison
  if (prev.playerNames.length === 0 || curr.playerNames.length === 0) {
    return null;
  }

  const matchedNames = curr.playerNames.filter((nm) => prev.playerNames.includes(nm));
  const minPlayerCount = Math.min(prev.playerNames.length, curr.playerNames.length);
  if (minPlayerCount === 0) return null;

  const hasEnoughMatchedPlayers =
    matchedNames.length >= 2 || (minPlayerCount === 1 && matchedNames.length === 1);
  if (!hasEnoughMatchedPlayers) return null;

  if (matchedNames.length / minPlayerCount < 0.65) {
    return null;
  }

  // CRITICAL Park Golf Front-9 / Back-9 protection:
  // If both cards explicitly carry concrete course codes and ZERO courses overlap (e.g. A·B vs C·D),
  // they are two halves of the same group's round — never treat as duplicate!
  const prevConcrete = getConcreteCourseCodes(prev.courseCodes);
  const currConcrete = getConcreteCourseCodes(curr.courseCodes);
  if (prevConcrete.length > 0 && currConcrete.length > 0) {
    const hasCourseOverlap = currConcrete.some((c) => prevConcrete.includes(c));
    if (!hasCourseOverlap) {
      return null;
    }
  }

  // Compare hole-by-hole scores across matched players
  let comparedHoles = 0;
  let matchingHoles = 0;
  for (const nm of matchedNames) {
    const prevHoles = prev.holeScoreEntries[nm] || {};
    const currHoles = curr.holeScoreEntries[nm] || {};
    for (const [holeKey, currScore] of Object.entries(currHoles)) {
      const prevScore = prevHoles[holeKey];
      if (typeof prevScore === 'number' && prevScore > 0 && currScore > 0) {
        comparedHoles += 1;
        if (prevScore === currScore) {
          matchingHoles += 1;
        }
      }
    }
  }

  if (comparedHoles >= 6) {
    return matchingHoles / comparedHoles >= 0.72 ? 'OCR_CONTENT' : null;
  }

  // Fallback for sparse / total-only cards when courses overlap or are unspecified
  let comparedTotals = 0;
  let matchingTotals = 0;
  for (const nm of matchedNames) {
    const pTotal = prev.reportedTotals[nm] || 0;
    const cTotal = curr.reportedTotals[nm] || 0;
    if (pTotal > 0 && cTotal > 0) {
      comparedTotals += 1;
      if (Math.abs(pTotal - cTotal) <= 1) {
        matchingTotals += 1;
      }
    }
  }

  const requiredTotals = Math.max(1, Math.ceil(matchedNames.length * 0.7));
  if (comparedTotals >= requiredTotals && matchingTotals / comparedTotals >= 0.7) {
    return 'OCR_CONTENT';
  }

  return null;
}

export function detectStagedPhotoDuplicates(
  stagedEntries: StagedPhotoEntry[],
  preOcrGroupsByKey: Record<string, any[] | undefined>,
  savedGroupSignatures: ScorecardSignature[],
  savedCountOffset: number
): Record<string, StagedPhotoDuplicateMatch> {
  const result: Record<string, StagedPhotoDuplicateMatch> = {};
  const acceptedStagedPool: ScorecardSignature[] = [];

  for (let idx = 0; idx < stagedEntries.length; idx += 1) {
    const entry = stagedEntries[idx];
    const stagedLabel = `${savedCountOffset + idx + 1}번장`;
    const rawGroups = preOcrGroupsByKey[entry.key];

    const currSigs: ScorecardSignature[] =
      Array.isArray(rawGroups) && rawGroups.length > 0
        ? rawGroups.map((rg) => buildSignatureFromRawOcrGroup(rg, stagedLabel, entry.key))
        : [
            {
              sourceLabel: stagedLabel,
              sourceType: 'STAGED_PHOTO',
              photoKeys: entry.key ? [entry.key] : [],
              playerNames: [],
              courseCodes: [],
              holeScoreEntries: {},
              reportedTotals: {},
            },
          ];

    let foundMatch: StagedPhotoDuplicateMatch | null = null;

    // 1. Check against previously saved groups first (earlier batches / already confirmed groups)
    for (const savedSig of savedGroupSignatures) {
      for (const currSig of currSigs) {
        const reason = areScorecardSignaturesDuplicate(savedSig, currSig);
        if (reason) {
          foundMatch = {
            matchedLabel: savedSig.sourceLabel,
            matchedType: 'SAVED_GROUP',
            reason,
          };
          break;
        }
      }
      if (foundMatch) break;
    }

    // 2. Check against earlier non-duplicate staged photos in the current batch
    if (!foundMatch) {
      for (const earlierSig of acceptedStagedPool) {
        for (const currSig of currSigs) {
          const reason = areScorecardSignaturesDuplicate(earlierSig, currSig);
          if (reason) {
            foundMatch = {
              matchedLabel: earlierSig.sourceLabel,
              matchedType: 'STAGED_PHOTO',
              reason,
            };
            break;
          }
        }
        if (foundMatch) break;
      }
    }

    if (foundMatch) {
      result[entry.id] = foundMatch;
    } else {
      acceptedStagedPool.push(...currSigs);
    }
  }

  return result;
}

// =====================================================================
// IndexedDB Staged Photo Draft Auto-Recovery (6-hour TTL)
// =====================================================================
const STAGED_DRAFT_DB_NAME = 'parkon_staged_ocr_draft_v1';
const STAGED_DRAFT_DB_VERSION = 1;
const STAGED_DRAFT_STORE_NAME = 'drafts';
const STAGED_DRAFT_TTL_MS = 6 * 60 * 60 * 1000;

interface StoredStagedDraftRecord {
  scopeKey: string;
  entries: StagedPhotoEntry[];
  updatedAt: number;
}

function openStagedDraftDB(): Promise<IDBDatabase> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.reject(new Error('IndexedDB unavailable'));
  }
  return new Promise((resolve, reject) => {
    try {
      const req = window.indexedDB.open(STAGED_DRAFT_DB_NAME, STAGED_DRAFT_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STAGED_DRAFT_STORE_NAME)) {
          db.createObjectStore(STAGED_DRAFT_STORE_NAME, { keyPath: 'scopeKey' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
    } catch (err) {
      reject(err);
    }
  });
}

export async function saveStagedPhotoDraft(
  scopeKey: string,
  entries: StagedPhotoEntry[]
): Promise<void> {
  if (!scopeKey) return;
  try {
    const db = await openStagedDraftDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STAGED_DRAFT_STORE_NAME, 'readwrite');
      const store = tx.objectStore(STAGED_DRAFT_STORE_NAME);
      if (entries.length === 0) {
        store.delete(scopeKey);
      } else {
        const record: StoredStagedDraftRecord = {
          scopeKey,
          entries,
          updatedAt: Date.now(),
        };
        store.put(record);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
    db.close();
  } catch {
    // Graceful no-op in SSR or private browsing
  }
}

export async function loadStagedPhotoDraft(scopeKey: string): Promise<StagedPhotoEntry[]> {
  if (!scopeKey) return [];
  try {
    const db = await openStagedDraftDB();
    const record = await new Promise<StoredStagedDraftRecord | undefined>((resolve) => {
      const tx = db.transaction(STAGED_DRAFT_STORE_NAME, 'readonly');
      const store = tx.objectStore(STAGED_DRAFT_STORE_NAME);
      const req = store.get(scopeKey);
      req.onsuccess = () => resolve(req.result as StoredStagedDraftRecord | undefined);
      req.onerror = () => resolve(undefined);
    });
    db.close();
    if (!record || !Array.isArray(record.entries) || record.entries.length === 0) {
      return [];
    }
    if (Date.now() - (record.updatedAt || 0) > STAGED_DRAFT_TTL_MS) {
      void clearStagedPhotoDraft(scopeKey);
      return [];
    }
    return record.entries.filter(
      (e) => Boolean(e && typeof e.id === 'string' && typeof e.src === 'string' && typeof e.key === 'string')
    );
  } catch {
    return [];
  }
}

export async function clearStagedPhotoDraft(scopeKey: string): Promise<void> {
  if (!scopeKey) return;
  try {
    const db = await openStagedDraftDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STAGED_DRAFT_STORE_NAME, 'readwrite');
      const store = tx.objectStore(STAGED_DRAFT_STORE_NAME);
      store.delete(scopeKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
    db.close();
  } catch {
    // Graceful no-op
  }
}
