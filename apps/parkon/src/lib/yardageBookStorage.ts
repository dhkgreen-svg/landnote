'use client';

export interface YardageStamp {
  id: string;
  type: 'OB' | 'BUNKER' | 'TEE_TARGET' | 'PUTT_SPOT' | 'SLOPE_LEFT' | 'SLOPE_RIGHT' | 'OBSTACLE';
  x: number; // normalized 0..1 relative to canvas width
  y: number; // normalized 0..1 relative to canvas height
}

export interface YardageStroke {
  points: { x: number; y: number }[]; // normalized 0..1
  color?: string;
  kind?: 'TRAJECTORY' | 'OB_LINE';
}

export type YardageHoleShape = 'STRAIGHT' | 'DOGLEG_LEFT' | 'DOGLEG_RIGHT';

export interface YardageHoleNote {
  id: string; // `${courseId}_${courseLetter}_${holeInCourse}`
  courseId: string;
  courseName: string;
  courseLetter: string;
  holeInCourse: number;
  holeNumber: number;
  par: 3 | 4 | 5;
  officialDistance: number;
  targetDistance: number;
  aimingPoint: string;
  targetScore: '버디 도전' | '파 세이브(3~4타)' | '안전 운영';
  turfType: '천연잔디' | '인조잔디';
  backSpace: '여유' | '없음(위험)';
  sideSpace: '여유' | '좁음';
  greenSpeed: '빠름(빙판)' | '보통' | '느림(까끌)';
  fairwayCondition: '양호' | '젖음/질퍽' | '맨땅 많음';
  memo: string;
  holeShape?: YardageHoleShape;
  recommendedClub?: '1W' | '3W' | 'U' | 'IRON'; // [일반골프] 티샷 추천 클럽
  golfCourseShape?: 'STRAIGHT' | 'DOGLEG_LEFT' | 'DOGLEG_RIGHT' | 'HAZARD_BUNKER'; // [일반골프] 코스 형태
  stimpSpeed?: string; // [일반골프] 그린 스피드 (예: '2.6m', '2.8m', '3.0m')
  pinPosition?: 'FRONT' | 'MIDDLE' | 'BACK'; // [일반골프] 핀 위치 (앞핀/중핀/뒤핀)
  sportType?: 'PARK' | 'GOLF';
  greenAngle?: number;
  doglegAngle?: number;
  doglegBendPoint?: 'EARLY' | 'MID' | 'LATE';
  strokes: YardageStroke[];
  stamps: YardageStamp[];
  drawingDataUrl: string;
  paperNotePhotoUrl?: string;
  visibility: 'PRIVATE' | 'CLUB_SHARED';
  ownerCode?: string;
  updatedAt: string;
}

const YARDAGE_STORAGE_PREFIX = 'parkon_yardage_book_v1';
const YARDAGE_AUTO_OPEN_KEY = 'parkon_yardage_auto_open_v1';
const YARDAGE_AUTO_CLOSE_SEC_KEY = 'parkon_yardage_auto_close_sec_v1';
const YARDAGE_DELETED_IDS_KEY = 'parkon_deleted_yardage_ids_v1';

function getActiveOwnerKey(): string {
  if (typeof window === 'undefined') return 'guest';
  try {
    const code =
      localStorage.getItem('parkon_member_code_v1') ||
      localStorage.getItem('parkon_member_code') ||
      '';
    const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
    return clean || 'guest';
  } catch {
    return 'guest';
  }
}

export function buildYardageNoteId(
  courseId: string,
  courseLetter: string,
  holeInCourse: number
): string {
  const safeCourse = (courseId || 'default').trim();
  const safeLetter = (courseLetter || 'A').trim().toUpperCase();
  return `${safeCourse}_${safeLetter}_${holeInCourse}`;
}

export const YardageBookStorage = {
  getStorageKey(): string {
    return `${YARDAGE_STORAGE_PREFIX}_${getActiveOwnerKey()}`;
  },

  getAllNotes(): Record<string, YardageHoleNote> {
    if (typeof window === 'undefined') return {};
    try {
      const raw = localStorage.getItem(this.getStorageKey());
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
      // Fallback check guest bucket if user just logged in
      const guestRaw = localStorage.getItem(`${YARDAGE_STORAGE_PREFIX}_guest`);
      if (guestRaw && this.getStorageKey() !== `${YARDAGE_STORAGE_PREFIX}_guest`) {
        const parsedGuest = JSON.parse(guestRaw);
        if (parsedGuest && typeof parsedGuest === 'object') return parsedGuest;
      }
      return {};
    } catch {
      return {};
    }
  },

  getNote(
    courseId: string,
    courseLetter: string,
    holeInCourse: number
  ): YardageHoleNote | null {
    const all = this.getAllNotes();
    const id = buildYardageNoteId(courseId, courseLetter, holeInCourse);
    return all[id] || null;
  },

  hasNote(
    courseId: string,
    courseLetter: string,
    holeInCourse: number
  ): boolean {
    return Boolean(this.getNote(courseId, courseLetter, holeInCourse));
  },

  saveNote(note: YardageHoleNote): void {
    if (typeof window === 'undefined') return;
    try {
      const all = this.getAllNotes();
      all[note.id] = {
        ...note,
        ownerCode: getActiveOwnerKey(),
        updatedAt: new Date().toISOString(),
      };
      localStorage.setItem(this.getStorageKey(), JSON.stringify(all));
      // Remove from deleted set if previously deleted
      try {
        const delSet = new Set(this.getDeletedNoteIds());
        if (delSet.delete(note.id)) {
          localStorage.setItem(YARDAGE_DELETED_IDS_KEY, JSON.stringify(Array.from(delSet)));
        }
      } catch {}
      window.dispatchEvent(new CustomEvent('parkon_yardage_updated', { detail: { id: note.id } }));
      import('./memberCodeUtils').then((m) => m.syncMemberDataToCloud(true)).catch(() => {});
    } catch (e) {
      console.error('Failed to save yardage note:', e);
    }
  },

  getDeletedNoteIds(): string[] {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(YARDAGE_DELETED_IDS_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  },

  mergeCloudNotes(cloudNotes?: Record<string, YardageHoleNote>, cloudDeletedIds?: string[]): boolean {
    if (typeof window === 'undefined') return false;
    try {
      const localNotes = this.getAllNotes();
      const localDeleted = this.getDeletedNoteIds();
      const mergedDeleted = new Set<string>([...localDeleted, ...(Array.isArray(cloudDeletedIds) ? cloudDeletedIds : [])]);
      const merged: Record<string, YardageHoleNote> = {};
      let hasUnsyncedLocal = false;
      if (cloudNotes && typeof cloudNotes === 'object') {
        Object.entries(cloudNotes).forEach(([id, note]) => {
          if (note && id && !mergedDeleted.has(id)) merged[id] = note;
        });
      }
      Object.entries(localNotes).forEach(([id, localNote]) => {
        if (!localNote || !id || mergedDeleted.has(id)) return;
        const cloudNote = merged[id];
        if (!cloudNote) {
          merged[id] = localNote;
          hasUnsyncedLocal = true;
        } else {
          const tLocal = new Date(localNote.updatedAt || 0).getTime();
          const tCloud = new Date(cloudNote.updatedAt || 0).getTime();
          if (tLocal >= tCloud) {
            merged[id] = localNote;
            if (tLocal > tCloud) hasUnsyncedLocal = true;
          }
        }
      });
      localStorage.setItem(YARDAGE_DELETED_IDS_KEY, JSON.stringify(Array.from(mergedDeleted)));
      localStorage.setItem(this.getStorageKey(), JSON.stringify(merged));
      window.dispatchEvent(new CustomEvent('parkon_yardage_updated'));
      return hasUnsyncedLocal;
    } catch {
      return false;
    }
  },

  deleteNote(
    courseId: string,
    courseLetter: string,
    holeInCourse: number
  ): void {
    if (typeof window === 'undefined') return;
    try {
      const all = this.getAllNotes();
      const id = buildYardageNoteId(courseId, courseLetter, holeInCourse);
      const delSet = new Set(this.getDeletedNoteIds());
      delSet.add(id);
      localStorage.setItem(YARDAGE_DELETED_IDS_KEY, JSON.stringify(Array.from(delSet)));
      if (all[id]) {
        delete all[id];
        localStorage.setItem(this.getStorageKey(), JSON.stringify(all));
        window.dispatchEvent(new CustomEvent('parkon_yardage_updated', { detail: { id } }));
      }
      import('./memberCodeUtils').then((m) => m.syncMemberDataToCloud(true)).catch(() => {});
    } catch {}
  },

  getAutoOpenInRound(): boolean {
    if (typeof window === 'undefined') return true;
    try {
      return localStorage.getItem(YARDAGE_AUTO_OPEN_KEY) !== 'false';
    } catch {
      return true;
    }
  },

  setAutoOpenInRound(enabled: boolean): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(YARDAGE_AUTO_OPEN_KEY, enabled ? 'true' : 'false');
      window.dispatchEvent(new Event('parkon_yardage_updated'));
    } catch {}
  },

  getAutoCloseSeconds(): number {
    if (typeof window === 'undefined') return 45;
    try {
      const raw = localStorage.getItem(YARDAGE_AUTO_CLOSE_SEC_KEY);
      if (raw === null) return 45;
      const num = Number(raw);
      return [0, 15, 30, 45].includes(num) ? num : 45;
    } catch {
      return 45;
    }
  },

  setAutoCloseSeconds(seconds: number): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(YARDAGE_AUTO_CLOSE_SEC_KEY, String(seconds));
      window.dispatchEvent(new Event('parkon_yardage_updated'));
    } catch {}
  },
};
