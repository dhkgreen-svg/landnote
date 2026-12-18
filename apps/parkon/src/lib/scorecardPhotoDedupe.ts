// apps/parkon/src/lib/scorecardPhotoDedupe.ts
// 스코어카드 촬영 대기열 타입, 2단계 스마트 중복 판별(동일 이미지 + OCR 내용 비교) 및 IndexedDB 임시 초안 자동 복구 유틸리티

export interface StagedPhotoEntry {
  id: string;
  src: string;
  key: string;
}

export interface ScorecardSignature {
  sourceLabel: string;
  sourceType: 'SAVED_GROUP' | 'STAGED_PHOTO' | 'PAST_CHRONICLE';
  photoKeys: string[];
  playerNames: string[];
  courseCodes: string[];
  holeScoreEntries: Record<string, Record<string, number>>;
  reportedTotals: Record<string, number>;
}

export interface StagedPhotoDuplicateMatch {
  matchedLabel: string;
  matchedType: 'SAVED_GROUP' | 'STAGED_PHOTO' | 'PAST_CHRONICLE';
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
 * 어두운 사진 OCR 오독으로 이름 1글자가 다르게 읽힌 경우(예: 홍길동 vs 홍길둥)도
 * 동일 선수로 매칭하기 위한 유사 이름 비교 유틸 (2글자 이하 이름은 완전 일치만 허용).
 */
function areFuzzyDedupeNamesEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length < 3 || b.length < 3) return false;
  if (Math.abs(a.length - b.length) > 1) return false;

  if (a.length === b.length) {
    let diff = 0;
    for (let i = 0; i < a.length; i += 1) {
      if (a[i] !== b[i]) {
        diff += 1;
        if (diff > 1) return false;
      }
    }
    return diff === 1;
  }

  // 길이 1 차이: 1글자 삽입/누락 허용
  const shorter = a.length < b.length ? a : b;
  const longer = a.length < b.length ? b : a;
  let si = 0;
  let li = 0;
  let skipped = false;
  while (si < shorter.length && li < longer.length) {
    if (shorter[si] === longer[li]) {
      si += 1;
      li += 1;
    } else if (!skipped) {
      skipped = true;
      li += 1;
    } else {
      return false;
    }
  }
  return true;
}

/**
 * 두 스코어카드 시그니처가 중복 촬영인지 2단계로 판정합니다.
 * - 1단계(EXACT_IMAGE): 이미지 해시 키가 동일
 * - 2단계(OCR_CONTENT): 선수 명단(1글자 오차 유사 이름 포함)이 겹치고(>=65%), 서로 다른 코스(예: A·B vs C·D 전반/후반)가 아니며, 홀별 타수(>=70%) 또는 합계 타수가 일치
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

  // Stage 2: OCR content comparison (with 1-char fuzzy name matching for dark-photo typos)
  if (prev.playerNames.length === 0 || curr.playerNames.length === 0) {
    return null;
  }

  const matchedPairs: Array<{ prevName: string; currName: string }> = [];
  const usedPrev = new Set<string>();
  // 완전 일치 우선 매칭
  for (const cName of curr.playerNames) {
    if (prev.playerNames.includes(cName) && !usedPrev.has(cName)) {
      usedPrev.add(cName);
      matchedPairs.push({ prevName: cName, currName: cName });
    }
  }
  // 미매칭 이름에 대해 1글자 오차 유사 이름 매칭
  for (const cName of curr.playerNames) {
    if (matchedPairs.some((p) => p.currName === cName)) continue;
    const fuzzy = prev.playerNames.find(
      (pName) => !usedPrev.has(pName) && areFuzzyDedupeNamesEqual(pName, cName)
    );
    if (fuzzy) {
      usedPrev.add(fuzzy);
      matchedPairs.push({ prevName: fuzzy, currName: cName });
    }
  }

  const minPlayerCount = Math.min(prev.playerNames.length, curr.playerNames.length);
  if (minPlayerCount === 0) return null;

  const hasEnoughMatchedPlayers =
    matchedPairs.length >= 2 || (minPlayerCount === 1 && matchedPairs.length === 1);
  if (!hasEnoughMatchedPlayers) return null;

  if (matchedPairs.length / minPlayerCount < 0.65) {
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
  for (const pair of matchedPairs) {
    const prevHoles = prev.holeScoreEntries[pair.prevName] || {};
    const currHoles = curr.holeScoreEntries[pair.currName] || {};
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
    return matchingHoles / comparedHoles >= 0.7 ? 'OCR_CONTENT' : null;
  }

  // Fallback for sparse / total-only cards when courses overlap or are unspecified
  let comparedTotals = 0;
  let matchingTotals = 0;
  for (const pair of matchedPairs) {
    const pTotal = prev.reportedTotals[pair.prevName] || 0;
    const cTotal = curr.reportedTotals[pair.currName] || 0;
    if (pTotal > 0 && cTotal > 0) {
      comparedTotals += 1;
      if (Math.abs(pTotal - cTotal) <= 1) {
        matchingTotals += 1;
      }
    }
  }

  const requiredTotals = Math.max(1, Math.ceil(matchedPairs.length * 0.7));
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

    const currentSessionSavedSigs = savedGroupSignatures.filter(
      (s) => s.sourceType !== 'PAST_CHRONICLE'
    );
    const pastChronicleSigs = savedGroupSignatures.filter(
      (s) => s.sourceType === 'PAST_CHRONICLE'
    );

    // 1. Check against current-session previously saved groups (e.g. earlier 10-photo batch)
    for (const savedSig of currentSessionSavedSigs) {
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

    // 3. Check against past chronicles (warning only — testing/re-scan allowed!)
    if (!foundMatch) {
      for (const pastSig of pastChronicleSigs) {
        for (const currSig of currSigs) {
          const reason = areScorecardSignaturesDuplicate(pastSig, currSig);
          if (reason) {
            foundMatch = {
              matchedLabel: pastSig.sourceLabel,
              matchedType: 'PAST_CHRONICLE',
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
      // If it only matched a past chronicle (allowed for re-scan/testing), still add to pool so
      // shooting the same card twice within this session catches the 2nd shot as STAGED_PHOTO.
      if (foundMatch.matchedType === 'PAST_CHRONICLE') {
        acceptedStagedPool.push(...currSigs);
      }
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

// =====================================================================
// 대회 실록(연대기) 구장명 중심 제목 포맷 & 실록 간 중복 감지 유틸리티
// =====================================================================

function formatShortKoreanDate(heldAt?: string, isJapanese = false): string {
  const clean = (heldAt || '').replace(/[^0-9]/g, '');
  if (clean.length >= 8) {
    const m = parseInt(clean.slice(4, 6), 10);
    const d = parseInt(clean.slice(6, 8), 10);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return isJapanese ? `${m}月${d}日` : `${m}월 ${d}일`;
    }
  }
  if (clean.length >= 6) {
    const m = parseInt(clean.slice(4, 6), 10);
    if (m >= 1 && m <= 12) {
      return isJapanese ? `${m}月` : `${m}월`;
    }
  }
  return heldAt || '';
}

function isSpecificCourseName(courseName?: string): boolean {
  const clean = (courseName || '').trim();
  if (!clean) return false;
  return !['파크골프장', '골프장', '구장 미지정'].includes(clean);
}

/**
 * 대회 실록 한 줄 제목을 'YYYY년 M월 D일 구장명 성적표' 형식으로 포맷합니다.
 * 기존 '파크골프 시합 성적표' / '스트로크 채점' 등 일반 기본 제목도 실제 구장명으로 자동 표시합니다.
 */
export function formatChronicleCourseTitle(
  chr: { heldAt?: string; title?: string; courseName?: string },
  isJapanese = false
): string {
  const cleanDigits = (chr.heldAt || '').replace(/[^0-9]/g, '');
  let dateLabel = chr.heldAt || '';
  let monthNum = 0;
  if (cleanDigits.length >= 6) {
    const y = cleanDigits.slice(0, 4);
    const m = parseInt(cleanDigits.slice(4, 6), 10);
    monthNum = m;
    const d = cleanDigits.length >= 8 ? parseInt(cleanDigits.slice(6, 8), 10) : 0;
    if (isJapanese) {
      dateLabel = d >= 1 ? `${y}年${m}月${d}日` : `${y}年${m}月`;
    } else {
      dateLabel = d >= 1 ? `${y}년 ${m}월 ${d}일` : `${y}년 ${m}월`;
    }
  }

  const courseName = (chr.courseName || '').trim();
  const hasSpecificCourse = isSpecificCourseName(courseName);

  let rawTitle = (chr.title || '').trim();
  if (!isJapanese && monthNum > 0 && rawTitle.startsWith(`${monthNum}월 `)) {
    rawTitle = rawTitle.slice(`${monthNum}월 `.length).trim();
  }
  // '나우골프 12월 스트로크 채점' 등에서 중간 '12월 ' 제거 후 기본 제목 판별
  const normalizedTitle =
    monthNum > 0 ? rawTitle.replace(new RegExp(`\\s*${monthNum}월\\s+`), ' ').trim() : rawTitle;

  const isGenericDefaultTitle =
    !normalizedTitle ||
    /^(?:.*?\s+)?(?:파크골프|골프)?\s*(?:시합\s*성적표|스트로크\s*채점|정기\s*대회|사후\s*사진\s*라운드\s*기록)$/i.test(
      normalizedTitle
    );

  if (hasSpecificCourse) {
    if (isGenericDefaultTitle) {
      const suffix = isJapanese ? '成績表' : '성적표';
      return dateLabel ? `${dateLabel} ${courseName} ${suffix}` : `${courseName} ${suffix}`;
    }
    const courseBase = courseName.replace(/파크골프장$/, '').trim();
    const alreadyIncludesCourse =
      rawTitle.includes(courseName) || (courseBase.length >= 2 && rawTitle.includes(courseBase));
    if (alreadyIncludesCourse) {
      return dateLabel ? `${dateLabel} ${rawTitle}` : rawTitle;
    }
    return dateLabel ? `${dateLabel} ${courseName} · ${rawTitle}` : `${courseName} · ${rawTitle}`;
  }

  const fallbackTitle = rawTitle || (isJapanese ? '大会成績表' : '시합 성적표');
  return dateLabel ? `${dateLabel} ${fallbackTitle}` : fallbackTitle;
}

/**
 * 과거 저장된 연대기/시합 목록에서 촬영 단계 중복 대조용 ScorecardSignature 목록을 생성합니다.
 */
export function buildSignaturesFromPastChronicles(
  chronicles: Array<{
    id: string;
    heldAt?: string;
    title?: string;
    courseName?: string;
    quickScoreSettings?: { selectedCourses?: string[] };
    rankings?: any[];
    quickScoreGroups?: any[];
  }>,
  excludeChronicleId?: string
): ScorecardSignature[] {
  const sigs: ScorecardSignature[] = [];
  for (const chr of chronicles || []) {
    if (!chr || (excludeChronicleId && chr.id === excludeChronicleId)) continue;
    const shortDate = formatShortKoreanDate(chr.heldAt);
    const label = shortDate ? `${shortDate} 실록` : '기존 실록';

    if (Array.isArray(chr.quickScoreGroups) && chr.quickScoreGroups.length > 0) {
      let pushedAnyGroup = false;
      for (const g of chr.quickScoreGroups) {
        if (!g || !Array.isArray(g.players) || g.players.length === 0) continue;
        const gSig = buildSignatureFromSavedGroup(g, []);
        if (gSig.playerNames.length > 0) {
          sigs.push({ ...gSig, sourceLabel: label, sourceType: 'PAST_CHRONICLE' });
          pushedAnyGroup = true;
        }
      }
      if (pushedAnyGroup) continue;
    }

    if (Array.isArray(chr.rankings) && chr.rankings.length > 0) {
      const playerNames: string[] = [];
      const reportedTotals: Record<string, number> = {};
      for (const r of chr.rankings) {
        const nm = normalizeDedupePlayerName(r?.playerName);
        if (!nm) continue;
        if (!playerNames.includes(nm)) playerNames.push(nm);
        const tot = Number(r?.totalStrokes) || 0;
        if (tot > 0) reportedTotals[nm] = tot;
      }
      if (playerNames.length > 0) {
        sigs.push({
          sourceLabel: label,
          sourceType: 'PAST_CHRONICLE',
          photoKeys: [],
          playerNames,
          courseCodes: getConcreteCourseCodes(
            normalizeCourseCodesList(chr.quickScoreSettings?.selectedCourses)
          ),
          holeScoreEntries: {},
          reportedTotals,
        });
      }
    }
  }
  return sigs;
}

export interface DuplicateChronicleInfo {
  originalId: string;
  originalDateLabel: string;
  originalTitle: string;
}

function buildUnifiedChronicleSignature(chr: {
  id: string;
  heldAt?: string;
  quickScoreSettings?: { selectedCourses?: string[] };
  rankings?: any[];
  quickScoreGroups?: any[];
}): ScorecardSignature {
  const playerNames: string[] = [];
  const courseCodeSet = new Set<string>();
  const holeScoreEntries: Record<string, Record<string, number>> = {};
  const reportedTotals: Record<string, number> = {};

  if (Array.isArray(chr.quickScoreGroups)) {
    for (const g of chr.quickScoreGroups) {
      if (!g) continue;
      const gSig = buildSignatureFromSavedGroup(g, []);
      for (const cc of gSig.courseCodes) courseCodeSet.add(cc);
      for (const nm of gSig.playerNames) {
        if (!playerNames.includes(nm)) playerNames.push(nm);
        if (gSig.holeScoreEntries[nm]) {
          holeScoreEntries[nm] = { ...(holeScoreEntries[nm] || {}), ...gSig.holeScoreEntries[nm] };
        }
        if (gSig.reportedTotals[nm] && !reportedTotals[nm]) {
          reportedTotals[nm] = gSig.reportedTotals[nm];
        }
      }
    }
  }

  for (const sc of normalizeCourseCodesList(chr.quickScoreSettings?.selectedCourses)) {
    if (!sc.startsWith('ROW')) courseCodeSet.add(sc);
  }

  if (Array.isArray(chr.rankings)) {
    for (const r of chr.rankings) {
      const nm = normalizeDedupePlayerName(r?.playerName);
      if (!nm) continue;
      if (!playerNames.includes(nm)) playerNames.push(nm);
      const tot = Number(r?.totalStrokes) || 0;
      if (tot > 0 && !reportedTotals[nm]) {
        reportedTotals[nm] = tot;
      }
    }
  }

  return {
    sourceLabel: chr.id,
    sourceType: 'SAVED_GROUP',
    photoKeys: [],
    playerNames,
    courseCodes: Array.from(courseCodeSet),
    holeScoreEntries,
    reportedTotals,
  };
}

/**
 * 대회 실록 목록 내에서 같은 스코어카드를 다른 날짜/중복으로 여러 번 등록한 중복 기록을 찾아냅니다.
 * 우선순위(확정 완료 > 참가자 수 많음 > 사진 포함 > 더 이른 날짜)에 따라 원본 1건은 유지하고 나머지를 중복으로 표시합니다.
 */
export function findDuplicateChronicleMap(
  chronicles: Array<{
    id: string;
    heldAt?: string;
    title?: string;
    courseName?: string;
    archivedAt?: string;
    rankings?: any[];
    quickScoreGroups?: any[];
    quickScoreSettings?: { recordStatus?: string; selectedCourses?: string[] };
    groupPhotoUrl?: string;
    awardCardUrl?: string;
    scorecardPhotos?: any[];
  }>,
  isJapanese = false
): Record<string, DuplicateChronicleInfo> {
  const dupMap: Record<string, DuplicateChronicleInfo> = {};
  if (!Array.isArray(chronicles) || chronicles.length < 2) return dupMap;

  const items = chronicles.map((chr) => {
    const sig = buildUnifiedChronicleSignature(chr);
    const isConfirmed = chr.quickScoreSettings?.recordStatus !== 'DRAFT' ? 1 : 0;
    const hasPhotos =
      Boolean(chr.groupPhotoUrl || chr.awardCardUrl) ||
      (Array.isArray(chr.scorecardPhotos) && chr.scorecardPhotos.length > 0) ||
      (Array.isArray(chr.quickScoreGroups) &&
        chr.quickScoreGroups.some((g: any) => Boolean(g?.imageUrl)))
        ? 1
        : 0;
    return { chr, sig, isConfirmed, hasPhotos };
  });

  // Keep the earliest chronological record as the canonical original (tie-broken by CONFIRMED > players > photos > archivedAt)
  const ordered = [...items].sort((a, b) => {
    const dateCmp = (a.chr.heldAt || '').localeCompare(b.chr.heldAt || '');
    if (dateCmp !== 0) return dateCmp;
    if (b.isConfirmed !== a.isConfirmed) return b.isConfirmed - a.isConfirmed;
    if (b.sig.playerNames.length !== a.sig.playerNames.length) {
      return b.sig.playerNames.length - a.sig.playerNames.length;
    }
    if (b.hasPhotos !== a.hasPhotos) return b.hasPhotos - a.hasPhotos;
    return (a.chr.archivedAt || '').localeCompare(b.chr.archivedAt || '');
  });

  const accepted: typeof ordered = [];
  for (const item of ordered) {
    if (item.sig.playerNames.length === 0) continue;
    const matchedOrig = accepted.find((acc) =>
      Boolean(areScorecardSignaturesDuplicate(acc.sig, item.sig))
    );
    if (matchedOrig) {
      dupMap[item.chr.id] = {
        originalId: matchedOrig.chr.id,
        originalDateLabel: formatShortKoreanDate(matchedOrig.chr.heldAt, isJapanese),
        originalTitle: formatChronicleCourseTitle(matchedOrig.chr, isJapanese),
      };
    } else {
      accepted.push(item);
    }
  }

  return dupMap;
}
