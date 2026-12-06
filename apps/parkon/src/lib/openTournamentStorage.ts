import { ClubChronicleTournament } from '@/types/club';

export const BASE_ORIGINAL_TOURNAMENT_LIMIT = 30;
export const OPEN_TOURNAMENTS_STORAGE_KEY = 'parkon_open_tournaments_v1';
export const OPEN_TOURNAMENTS_POLICY_KEY = 'parkon_open_tournaments_policy_v1';
export const OPEN_TOURNAMENTS_DELETED_KEY = 'parkon_deleted_open_tournaments_v1';

function triggerCloudOpenTournamentSync(): void {
  if (typeof window === 'undefined') return;
  setTimeout(() => {
    import('./memberCodeUtils')
      .then((m) => {
        if (m && typeof m.syncMemberDataToCloud === 'function') {
          m.syncMemberDataToCloud(true).catch(() => {});
        }
      })
      .catch(() => {});
  }, 50);
}

export function getDeletedOpenTournamentIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(OPEN_TOURNAMENTS_DELETED_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function saveDeletedOpenTournamentIds(ids: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(OPEN_TOURNAMENTS_DELETED_KEY, JSON.stringify(Array.from(new Set(ids)).slice(0, 200)));
  } catch {}
}

const IDB_NAME = 'parky_open_tournaments_db';
const IDB_VERSION = 1;
const IDB_STORE = 'open_tournaments';

export type OpenTournamentOverflowPolicy =
  | 'ASK'
  | 'KEEP_ALL_ORIGINAL'
  | 'KEEP_SCORES_ONLY_AFTER_30'
  | 'KEEP_LATEST_30';

interface StoredTournamentEnvelope {
  id: string;
  orderIdx: number;
  record: ClubChronicleTournament;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function isIDBAvailable(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openTournamentDB(): Promise<IDBDatabase> {
  if (!isIDBAvailable()) {
    return Promise.reject(new Error('IndexedDB unavailable'));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null;
        reject(req.error);
      };
    } catch (err) {
      dbPromise = null;
      reject(err);
    }
  });

  return dbPromise;
}

export function getOpenTournamentOverflowPolicy(): OpenTournamentOverflowPolicy {
  if (typeof window === 'undefined') return 'ASK';
  try {
    const raw = localStorage.getItem(OPEN_TOURNAMENTS_POLICY_KEY);
    if (
      raw === 'KEEP_ALL_ORIGINAL' ||
      raw === 'KEEP_SCORES_ONLY_AFTER_30' ||
      raw === 'KEEP_LATEST_30' ||
      raw === 'ASK'
    ) {
      return raw;
    }
    return 'ASK';
  } catch {
    return 'ASK';
  }
}

export function setOpenTournamentOverflowPolicy(policy: OpenTournamentOverflowPolicy): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(OPEN_TOURNAMENTS_POLICY_KEY, policy);
  } catch {}
}

export function hasTournamentOriginalPhotos(item: ClubChronicleTournament): boolean {
  if (item.scorecardPhotos && item.scorecardPhotos.length > 0) return true;
  if (
    Array.isArray(item.quickScoreGroups) &&
    item.quickScoreGroups.some(
      (g: any) => Boolean(g?.imageUrl || (Array.isArray(g?.imageUrls) && g.imageUrls.length > 0))
    )
  ) {
    return true;
  }
  return Boolean(item.awardCardUrl);
}

export function stripTournamentHeavyImages(item: ClubChronicleTournament): ClubChronicleTournament {
  return {
    ...item,
    awardCardUrl: undefined,
    scorecardPhotos: undefined,
    quickScoreGroups: Array.isArray(item.quickScoreGroups)
      ? item.quickScoreGroups.map((g: any) => ({ ...g, imageUrl: undefined, imageUrls: undefined }))
      : item.quickScoreGroups,
  };
}

/**
 * 빠른 초기 화면 표시용 동기 조회 (localStorage 미러)
 */
export function loadOpenTournamentRecordsSync(): ClubChronicleTournament[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(OPEN_TOURNAMENTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalStorageMirror(records: ClubChronicleTournament[], idbStoredOriginals = true): void {
  if (typeof window === 'undefined') return;
  // IndexedDB 저장 성공 시 localStorage에는 빠른 목록 조회용 경량 미러만 저장하여 5MB 한도를 완벽 보호!
  if (!idbStoredOriginals) {
    try {
      localStorage.setItem(OPEN_TOURNAMENTS_STORAGE_KEY, JSON.stringify(records));
      return;
    } catch {}
  }
  try {
    const lightMirror = records.map((item, idx) =>
      idx >= 2 ? stripTournamentHeavyImages(item) : item
    );
    localStorage.setItem(OPEN_TOURNAMENTS_STORAGE_KEY, JSON.stringify(lightMirror));
  } catch {
    try {
      const scoresOnlyMirror = records.map((item) => stripTournamentHeavyImages(item));
      localStorage.setItem(OPEN_TOURNAMENTS_STORAGE_KEY, JSON.stringify(scoresOnlyMirror));
    } catch {}
  }
}

async function readAllFromIDB(): Promise<ClubChronicleTournament[] | null> {
  if (!isIDBAvailable()) return null;
  try {
    const db = await openTournamentDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = (req.result || []) as StoredTournamentEnvelope[];
        rows.sort((a, b) => (a.orderIdx ?? 0) - (b.orderIdx ?? 0));
        resolve(rows.map((r) => r.record).filter(Boolean));
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function writeAllToIDB(records: ClubChronicleTournament[]): Promise<boolean> {
  if (!isIDBAvailable()) return false;
  try {
    const db = await openTournamentDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.clear();
      records.forEach((record, idx) => {
        store.put({ id: record.id, orderIdx: idx, record } as StoredTournamentEnvelope);
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch (err) {
    console.warn('[openTournamentStorage] IndexedDB write fallback:', err);
    return false;
  }
}

/**
 * 전체 시합 보관 목록 비동기 로드 (IndexedDB 원본 사진 100% 복원 + 기존 localStorage 자동 마이그레이션)
 */
export async function loadOpenTournamentRecordsAsync(): Promise<ClubChronicleTournament[]> {
  const syncList = loadOpenTournamentRecordsSync();
  const idbList = await readAllFromIDB();

  if (!idbList || idbList.length === 0) {
    if (syncList.length > 0) {
      await writeAllToIDB(syncList);
    }
    return syncList;
  }

  // 만약 테스트/외부에서 localStorage에만 새로 주입된 항목이 있으면 병합 보존
  const idbMap = new Map(idbList.map((item) => [item.id, item]));
  let mergedChanged = false;
  const merged = [...idbList];
  syncList.forEach((sItem) => {
    if (!idbMap.has(sItem.id)) {
      merged.push(sItem);
      mergedChanged = true;
    }
  });
  if (mergedChanged) {
    await writeAllToIDB(merged);
  }
  return merged;
}

export async function persistOpenTournamentRecordsAsync(
  records: ClubChronicleTournament[]
): Promise<ClubChronicleTournament[]> {
  const idbOk = await writeAllToIDB(records);
  saveLocalStorageMirror(records, idbOk);
  return records;
}

/**
 * 시합 성적 저장 (1~30건은 무조건 원본 100% 보관 · 31건째부터는 유저 선택 정책 적용)
 */
export async function upsertOpenTournamentRecordAsync(
  rec: ClubChronicleTournament
): Promise<{
  records: ClubChronicleTournament[];
  needsOverflowChoice: boolean;
}> {
  const existing = await loadOpenTournamentRecordsAsync();
  const wasAlreadySaved = existing.some((x) => x.id === rec.id);
  const rawNext = [rec, ...existing.filter((x) => x.id !== rec.id)];

  // 1~30건 이하일 때: 무조건 원본 스코어카드 사진 포함 100% 그대로 보관!
  if (rawNext.length <= BASE_ORIGINAL_TOURNAMENT_LIMIT) {
    const saved = await persistOpenTournamentRecordsAsync(rawNext);
    triggerCloudOpenTournamentSync();
    return { records: saved, needsOverflowChoice: false };
  }

  // 31건 이상(> 30건)일 때: 유저 설정 정책 확인
  const policy = getOpenTournamentOverflowPolicy();

  if (policy === 'KEEP_ALL_ORIGINAL') {
    const saved = await persistOpenTournamentRecordsAsync(rawNext);
    triggerCloudOpenTournamentSync();
    return { records: saved, needsOverflowChoice: false };
  }

  if (policy === 'KEEP_SCORES_ONLY_AFTER_30') {
    const processed = rawNext.map((item, idx) =>
      idx < BASE_ORIGINAL_TOURNAMENT_LIMIT ? item : stripTournamentHeavyImages(item)
    );
    const saved = await persistOpenTournamentRecordsAsync(processed);
    triggerCloudOpenTournamentSync();
    return { records: saved, needsOverflowChoice: false };
  }

  if (policy === 'KEEP_LATEST_30') {
    const trimmed = rawNext.slice(0, BASE_ORIGINAL_TOURNAMENT_LIMIT);
    const saved = await persistOpenTournamentRecordsAsync(trimmed);
    triggerCloudOpenTournamentSync();
    return { records: saved, needsOverflowChoice: false };
  }

  // 기본('ASK'): 절대 임의 삭제하지 않고 일단 원본 그대로 모두 안전 저장한 뒤 유저 선택창 호출!
  const saved = await persistOpenTournamentRecordsAsync(rawNext);
  triggerCloudOpenTournamentSync();
  return {
    records: saved,
    needsOverflowChoice: !wasAlreadySaved,
  };
}

/**
 * 30건 초과 시 유저가 선택한 보관 방식 즉시 적용
 */
export async function applyOpenTournamentOverflowChoiceAsync(
  choice: Exclude<OpenTournamentOverflowPolicy, 'ASK'>,
  rememberChoice: boolean
): Promise<ClubChronicleTournament[]> {
  if (rememberChoice) {
    setOpenTournamentOverflowPolicy(choice);
  } else {
    setOpenTournamentOverflowPolicy('ASK');
  }

  const current = await loadOpenTournamentRecordsAsync();
  if (current.length <= BASE_ORIGINAL_TOURNAMENT_LIMIT) {
    return current;
  }

  if (choice === 'KEEP_ALL_ORIGINAL') {
    return persistOpenTournamentRecordsAsync(current);
  }

  if (choice === 'KEEP_SCORES_ONLY_AFTER_30') {
    const next = current.map((item, idx) =>
      idx < BASE_ORIGINAL_TOURNAMENT_LIMIT ? item : stripTournamentHeavyImages(item)
    );
    return persistOpenTournamentRecordsAsync(next);
  }

  // KEEP_LATEST_30
  const trimmed = current.slice(0, BASE_ORIGINAL_TOURNAMENT_LIMIT);
  const res = await persistOpenTournamentRecordsAsync(trimmed);
  triggerCloudOpenTournamentSync();
  return res;
}

export async function deleteOpenTournamentRecordAsync(
  id: string
): Promise<ClubChronicleTournament[]> {
  const existing = await loadOpenTournamentRecordsAsync();
  const next = existing.filter((x) => x.id !== id);
  const delIds = getDeletedOpenTournamentIds();
  if (!delIds.includes(id)) {
    saveDeletedOpenTournamentIds([...delIds, id]);
  }
  const saved = await persistOpenTournamentRecordsAsync(next);
  triggerCloudOpenTournamentSync();
  return saved;
}

/**
 * 클라우드 복원 시 서버에 저장된 오픈 시합 기록과 로컬 기기 기록(원본 사진 포함)을 무손실 병합합니다.
 */
export async function mergeCloudOpenTournamentsAsync(
  cloudRecords: ClubChronicleTournament[] = [],
  cloudDeletedIds: string[] = []
): Promise<{ merged: ClubChronicleTournament[]; hasUnsyncedLocal: boolean }> {
  const localRecords = await loadOpenTournamentRecordsAsync();
  const deletedSet = new Set<string>([
    ...getDeletedOpenTournamentIds(),
    ...(Array.isArray(cloudDeletedIds) ? cloudDeletedIds : []),
  ]);
  saveDeletedOpenTournamentIds(Array.from(deletedSet));

  const cloudIds = new Set(cloudRecords.map((r) => r?.id).filter(Boolean));
  let hasUnsyncedLocal = false;
  const map = new Map<string, ClubChronicleTournament>();

  cloudRecords.forEach((rec) => {
    if (!rec || !rec.id || deletedSet.has(rec.id)) return;
    map.set(rec.id, rec);
  });

  localRecords.forEach((localRec) => {
    if (!localRec || !localRec.id || deletedSet.has(localRec.id)) return;
    if (!cloudIds.has(localRec.id)) hasUnsyncedLocal = true;
    const prevCloud = map.get(localRec.id);
    if (!prevCloud) {
      map.set(localRec.id, localRec);
    } else {
      const tLocal = new Date(localRec.archivedAt || localRec.heldAt || 0).getTime();
      const tCloud = new Date(prevCloud.archivedAt || prevCloud.heldAt || 0).getTime();
      const winner = tLocal >= tCloud ? localRec : prevCloud;
      // 로컬에만 원본 스코어카드 사진이 있는 경우 사진 보존
      map.set(localRec.id, {
        ...winner,
        scorecardPhotos: winner.scorecardPhotos || localRec.scorecardPhotos,
        awardCardUrl: winner.awardCardUrl || localRec.awardCardUrl,
      });
    }
  });

  const merged = Array.from(map.values()).sort((a, b) => {
    const ta = new Date(a.archivedAt || a.heldAt || 0).getTime();
    const tb = new Date(b.archivedAt || b.heldAt || 0).getTime();
    return tb - ta;
  });

  await persistOpenTournamentRecordsAsync(merged);
  return { merged, hasUnsyncedLocal };
}
