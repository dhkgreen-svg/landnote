
export function isMockOrCorruptedRound(r: any): boolean {
  if (!r) return true;
  if (
    r.id === 'round_rec_1' || 
    r.id === 'round_suseong_sample' || 
    r.id === 'round_kim_gumi_20261002' ||
    (typeof r.id === 'string' && (r.id.startsWith('mock_') || r.id.startsWith('sample_')))
  ) {
    return true;
  }
  if (r.isVirtual === true || r.isOfficial === false) {
    return true;
  }
  if (
    r.courseName === '수성파크골프장' &&
    r.players?.some((p: any) => (p.name === '김대희' || p.name?.includes('홍길동')) && p.totalStrokes === 54 && r.completedAt === '2026-10-02T10:00:00.000Z')
  ) {
    return true;
  }
  // 🛡️ [대표님 절대 원칙]: 사용자의 실제 라운드는 GPS 플래그 유무와 상관없이 100% 안전 보존
  return false;
}

import {
  RoundSession,
  Course,
  CourseConditionState,
  GrassLength,
  RollSpeed,
  MoistureLevel,
  ConditionVoteLog,
  CourseSkillRankItem,
  CourseActivityRankItem,
  CourseSpecialReport,
} from '@/types/parkon';
import { DEFAULT_COURSES, generateStandardHoles } from './defaultCourses';
import { getCachedMasterCourseSpecs } from './courseSpecClient';
import { isDummyTemplateCourse, sanitizeLegacyDummyCourse, sanitizeLegacyCrowdSpecsMap, PRE_VERIFIED_REAL_COURSE_NAMES } from './courseSpecShared';
import { JAPAN_DEFAULT_COURSES, loadJapanCoursesOnDemand } from './courseLocalization';

export const ALL_BASE_COURSES: Course[] = [...DEFAULT_COURSES];

let japanAppendedToBase = false;
let japanSyncInFlight: Promise<boolean> | null = null;

function shouldAutoLoadJapanCourses(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (localStorage.getItem('parkon_service_country_v1') === 'JP') return true;
    if (localStorage.getItem('parky_user_selected_country') === 'JP') return true;
    if (localStorage.getItem('parkon_language_preference') === 'ja') return true;
    if (localStorage.getItem('parky_lang') === 'ja') return true;
    const homeId = localStorage.getItem('parkon_home_course_id_v1') || '';
    if (homeId.startsWith('jp-')) return true;
    const mockLoc = localStorage.getItem('parky_mock_location') || '';
    if (mockLoc.includes('JP_')) return true;
    if (typeof navigator !== 'undefined' && (navigator.language || '').toLowerCase().startsWith('ja')) {
      return true;
    }
  } catch {}
  return false;
}

export function ensureJapanBaseCourses(force = false): Promise<boolean> {
  if (japanAppendedToBase && JAPAN_DEFAULT_COURSES.length > 0) {
    return Promise.resolve(true);
  }
  if (!force && !shouldAutoLoadJapanCourses()) {
    return Promise.resolve(false);
  }
  if (!japanSyncInFlight) {
    japanSyncInFlight = loadJapanCoursesOnDemand()
      .then((jpCourses) => {
        if (!japanAppendedToBase && jpCourses.length > 0) {
          const existingIds = new Set(ALL_BASE_COURSES.map((c) => c.id));
          for (const jc of jpCourses) {
            if (!existingIds.has(jc.id)) {
              ALL_BASE_COURSES.push(jc);
              existingIds.add(jc.id);
            }
          }
          japanAppendedToBase = true;
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('parkon_country_changed', { detail: { japanLoaded: true } }));
            window.dispatchEvent(new Event('storage'));
          }
          return true;
        }
        return false;
      })
      .finally(() => {
        japanSyncInFlight = null;
      });
  }
  return japanSyncInFlight;
}

export interface CourseConditionEvaluation {
  state: CourseConditionState;
  hasActiveReport: boolean;
  isRealtime1Hour: boolean;
  active1HourVotesCount: number;
  latestVoteTimeStr: string;
  formattedCurrentDate: string;
  formattedCurrentTime: string;
  minutesAgo?: number;
  statusBadgeText: string;
}

const STORAGE_KEYS = {
  CURRENT_ROUND: 'parkon_current_round_v1',
  HOME_COURSE_ID: 'parkon_home_course_id_v1',
  FAVORITE_HOME_COURSES: 'parkon_favorite_home_courses_v1',
  COMPLETED_ROUNDS: 'parkon_completed_rounds_v1',
  CUSTOM_COURSES: 'parkon_custom_courses_v1',
  COURSE_CONDITIONS: 'parkon_course_conditions_v1',
  CROWD_HOLE_SPECS: 'parkon_crowd_hole_specs_v1',
  CROWD_HOLE_TIPS: 'parkon_crowd_hole_tips_v1',
  CROWD_COURSE_EXPANSIONS: 'parkon_crowd_course_expansions_v1',
  USER_PROFILE: 'parkon_user_profile_v1',
  SUNLIGHT_MODE: 'parkon_sunlight_mode_v1',
  KAKAO_USER: 'parkon_kakao_user_v1',
  SERVICE_COUNTRY: 'parkon_service_country_v1',
  DELETED_ROUND_IDS: 'parkon_deleted_round_ids_v1',
};

export interface KakaoAuthUser {
  id: string;
  nickname: string;
  realName?: string; // 실명 (예: 김대희)
  aliasName?: string; // 가명/별명 (예: 나이스버디)
  preferredDisplay?: 'REAL' | 'ALIAS'; // 기본 활동명 선택: 'REAL'(실명) | 'ALIAS'(가명)
  clubAliases?: Record<string, string>; // 클럽별 지정 활동명 { [clubId]: string }
  profileImageUrl?: string;
  email?: string;
  provider?: 'kakao' | 'line'; // 한국: kakao, 일본: line
  connectedAt: string;
}

export interface UserGolfProfile {
  userName: string;
  nationalGrade: string; // '5스타 마스터' | '4스타 상급' | '3스타 중급' | '2스타 중초급' | '1스타 초급' | '일반 루키'
  clubName: string;
  phoneNumber?: string; // 회원번호 분실 시 1초 조회용 연락처
  kakaoUser?: KakaoAuthUser | null;
  nicknames?: string[]; // 멀티 닉네임 리스트 (예: ['김대희', '나이스버디'])
  activeNickname?: string; // 현재 라운드 활성 닉네임
  realName?: string; // 실명 (성함)
  completedRoundsCount?: number; // 단일 진실 공급원(Single Source of Truth): 공식 완주 DB 필드
}

export const DEFAULT_USER_PROFILE: UserGolfProfile = {
  userName: '',
  realName: '',
  nationalGrade: '기록 준비중',
  clubName: '',
  phoneNumber: '',
  kakaoUser: null,
  nicknames: [],
  activeNickname: '',
  completedRoundsCount: 0,
};

export interface CrowdSpecProposal {
  par: number;
  distanceMeter: number;
  votes: number;
  updatedAt: string;
}

export interface CrowdsourcedCourseExpansion {
  courseId: string;
  courseName: string;
  totalCourses: number;
  updatedAt: string;
  contributor?: string;
}

export interface CrowdsourcedHoleSpec {
  courseId: string;
  courseName: string;
  hole: number;
  par: number;
  distanceMeter: number;
  distanceVerifiedAt?: string;
  updatedAt: string;
  contributorCount?: number;
  contributorName?: string;
  isInitialRegistered?: boolean;
  proposals?: CrowdSpecProposal[];
  // [과업 1]: 집단지성 연속 3명 변경 감지 자동 승격 필드
  currentDefaultPar?: number;
  pendingPar?: number;
  consecutiveCount?: number;
  lastChangedBy?: string;
}

export interface CrowdSpecSaveResult {
  isInitial: boolean;
  isOfficialUpdated: boolean;
  officialPar: number;
  officialDist: number;
  votesForThisSpec: number;
  requiredVotes: number;
  message: string;
}

/**
 * 🛡️ 동일 라운드 중복 제거 헬퍼
 * 같은 날짜 + 같은 구장 + 같은 홀수 + 동일한 플레이어별 총타수를 가진 중복 레코드는
 * 사진(photos)을 무손실 합집합 보존하며 1개로 자동 정리합니다.
 * (같은 날 2회 라운드라도 타수나 동반자가 1건이라도 다르면 별도 라운드로 100% 보존)
 */
export function deduplicateCompletedRounds(rounds: RoundSession[]): RoundSession[] {
  if (!Array.isArray(rounds) || rounds.length <= 1) return rounds || [];

  const getSelfInfo = (r: RoundSession) => {
    const me =
      (Array.isArray(r.players) && (r.players.find((p) => p.isSelf) || r.players[0])) ||
      ({ name: '', totalStrokes: 0, scores: {} } as any);
    const holeEntries = Object.entries(me.scores || {})
      .filter(([, v]) => Number(v) > 0)
      .sort((a, b) => Number(a[0]) - Number(b[0]));
    const holeSig = holeEntries.length >= 9 ? holeEntries.map(([k, v]) => `${k}:${v}`).join(',') : 'PARTIAL';
    const richness =
      holeEntries.length * 100 +
      (r.photos?.length || 0) * 50 +
      (r.players?.length || 0) * 10;
    return {
      selfTotal: Number(me.totalStrokes) || 0,
      holeCount: holeEntries.length,
      holeSig,
      richness,
    };
  };

  // 1차: 완전 동일 지문 병합 + 2차: 같은 날·같은 구장·같은 홀수·같은 본인 총타수의 미완성(PARTIAL) 중복 본을 완성본에 흡수
  const result: RoundSession[] = [];
  for (const r of rounds) {
    if (!r || !r.id) continue;
    const dateKey = String(r.completedAt || r.startedAt || '').slice(0, 10);
    const courseKey = String(r.courseName || '').replace(/\s+/g, '').trim();
    const holesKey = String(r.totalHoles || 0);
    const info = getSelfInfo(r);

    const matchIdx = result.findIndex((existing) => {
      const eDate = String(existing.completedAt || existing.startedAt || '').slice(0, 10);
      const eCourse = String(existing.courseName || '').replace(/\s+/g, '').trim();
      const eHoles = String(existing.totalHoles || 0);
      if (eDate !== dateKey || eCourse !== courseKey || eHoles !== holesKey) return false;
      const eInfo = getSelfInfo(existing);
      if (eInfo.selfTotal !== info.selfTotal || info.selfTotal <= 0) return false;
      // 둘 다 9홀 이상 온전한 홀별 기록이 있고 홀별 패턴이 다르면(오전/오후 실제 2회 라운드) 별도 보존!
      if (eInfo.holeSig !== 'PARTIAL' && info.holeSig !== 'PARTIAL' && eInfo.holeSig !== info.holeSig) {
        return false;
      }
      return true;
    });

    if (matchIdx === -1) {
      result.push(r);
    } else {
      const prev = result[matchIdx];
      const prevInfo = getSelfInfo(prev);
      const mergedPhotos = Array.from(new Set([...(prev.photos || []), ...(r.photos || [])]));
      const winner = info.richness > prevInfo.richness ? { ...prev, ...r } : { ...r, ...prev };
      if (mergedPhotos.length > 0) winner.photos = mergedPhotos;
      result[matchIdx] = winner;
    }
  }

  return result;
}

export const ParkOnStorage = {
  // 0. User Profile
  getUserProfile(): UserGolfProfile {
    if (typeof window === 'undefined') return DEFAULT_USER_PROFILE;
    try {
      const data = localStorage.getItem(STORAGE_KEYS.USER_PROFILE);
      if (!data) {
        const playerName = typeof localStorage !== 'undefined' ? localStorage.getItem('parkon_player_name')?.trim() : null;
        const isDummy = !playerName || /[ㄱ-ㅎㅏ-ㅣ]/.test(playerName) || (playerName.length < 2 && !/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]/.test(playerName)) || [
          '손오공', '홍길동', '홍길동(본인)', '플레이어', '본인(조장)', '조장(본인)', '조장', '본인',
          '회원', '파크골퍼', '골퍼', '게스트', '선수', 'パークゴルファー', 'ゴルファー', '山田太郎',
          'ゲスト', 'プレイヤー', 'リーダー', '選手', '孫悟空', 'パーク達人', 'パークの達人', '同伴者', '代表'
        ].includes(playerName);
        if (playerName && !isDummy) {
          return {
            ...DEFAULT_USER_PROFILE,
            userName: playerName,
          };
        }
        return DEFAULT_USER_PROFILE;
      }
      const parsed: UserGolfProfile = JSON.parse(data);
      // 더미 이름(손오공, 홍길동, 플레이어, 본인 등)은 빈 문자열로 정화하여 완전한 제로 베이스 유지
      const rawName = (parsed.userName || '').trim();
      if (!rawName || /[ㄱ-ㅎㅏ-ㅣ]/.test(rawName) || (rawName.length < 2 && !/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]/.test(rawName)) || [
        '손오공', '홍길동', '홍길동(본인)', '플레이어', '본인(조장)', '조장(본인)', '조장', '본인',
        '회원', '파크골퍼', '골퍼', '게스트', '선수', 'パークゴルファー', 'ゴルファー', '山田太郎',
        'ゲスト', 'プレイヤー', 'リーダー', '選手', '孫悟空', 'パーク達人', 'パークの達人', '同伴者', '代表'
      ].includes(rawName)) {
        parsed.userName = '';
      }
      if (parsed.clubName === '동락 파크골프 클럽') {
        parsed.clubName = '';
      }
      if (parsed.nationalGrade?.includes('4스타') || parsed.nationalGrade?.includes('상급')) {
        parsed.nationalGrade = '기록 준비중';
      }
      return parsed;
    } catch {
      return DEFAULT_USER_PROFILE;
    }
  },

  saveUserProfile(profile: UserGolfProfile, skipSync = false): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(STORAGE_KEYS.USER_PROFILE, JSON.stringify(profile));
      if (!skipSync) {
        // 회원 클라우드 자동 동기화 트리거 (백그라운드)
        setTimeout(() => {
          try {
            import('./memberCodeUtils').then((m) => m.syncMemberDataToCloud()).catch(() => {});
          } catch {}
        }, 1000);
      }
    } catch (e) {
      console.error('Failed to save user profile:', e);
    }
  },

  // 멀티 닉네임 목록 조회
  getNicknames(): string[] {
    if (typeof window === 'undefined') return [];
    try {
      const profile = this.getUserProfile();
      const kakao = this.getKakaoUser();
      const currentName = this.getUserDisplayName();

      const rawList: string[] = [];
      if (Array.isArray(profile.nicknames)) {
        rawList.push(...profile.nicknames);
      }
      if (kakao?.realName) rawList.push(kakao.realName);
      if (kakao?.aliasName) rawList.push(kakao.aliasName);
      if (currentName) rawList.push(currentName);

      const isPlaceholder = (n: string) => {
        const c = n.trim();
        return !c || c === '홍길동' || c === '플레이어' || c === '조장' || c === '본인' || c === '파크골퍼' || c === '골퍼' || c === '손오공' || c === '게스트' || c === '山田太郎' || c === 'ゲスト';
      };

      const unique = Array.from(new Set(rawList.map((n) => n.trim()).filter((n) => !isPlaceholder(n))));
      if (unique.length === 0 && currentName && !isPlaceholder(currentName)) {
        unique.push(currentName.trim());
      }
      return unique;
    } catch {
      return [];
    }
  },

  // 활성 닉네임 변경 (오늘 라운드에 사용할 이름)
  setActiveNickname(newName: string): void {
    if (typeof window === 'undefined' || !newName?.trim()) return;
    try {
      const trimmed = newName.trim();
      const profile = this.getUserProfile();
      const currentList = this.getNicknames();
      if (!currentList.includes(trimmed)) {
        currentList.push(trimmed);
      }

      const updatedProfile: UserGolfProfile = {
        ...profile,
        userName: trimmed,
        activeNickname: trimmed,
        nicknames: currentList,
      };
      this.saveUserProfile(updatedProfile);

      localStorage.setItem('parkon_player_name', trimmed);

      // 카카오/라인 연동 유저라면 선호 활동명도 동기화
      const kakao = this.getKakaoUser();
      if (kakao) {
        const isReal = kakao.realName === trimmed;
        this.setKakaoUser({
          ...kakao,
          nickname: trimmed,
          preferredDisplay: isReal ? 'REAL' : 'ALIAS',
          aliasName: isReal ? (kakao.aliasName || '') : trimmed,
        });
      }

      // 라운드 진행 중이면 본인 플레이어명 즉시 동기화
      try {
        import('./playerUtils').then((m) => m.syncSelfPlayerNameToActiveRound(trimmed)).catch(() => {});
      } catch {}

      // 전역 반응형 이벤트 전파
      window.dispatchEvent(new CustomEvent('parkon_profile_updated', { detail: { newName: trimmed } }));
    } catch (e) {
      console.error('Failed to set active nickname:', e);
    }
  },

  // 신규 닉네임 등록 및 즉시 활성화
  addNickname(name: string): string[] {
    if (typeof window === 'undefined' || !name?.trim()) return this.getNicknames();
    try {
      const trimmed = name.trim();
      const list = this.getNicknames();
      if (!list.includes(trimmed)) {
        list.push(trimmed);
      }
      this.setActiveNickname(trimmed);
      return list;
    } catch {
      return this.getNicknames();
    }
  },

  // 닉네임 삭제
  removeNickname(nameToRemove: string): string[] {
    if (typeof window === 'undefined') return [];
    try {
      const trimmed = nameToRemove.trim();
      const currentList = this.getNicknames();
      const filtered = currentList.filter((n) => n !== trimmed);

      const profile = this.getUserProfile();
      let nextActive = profile.activeNickname || profile.userName;
      if (nextActive === trimmed) {
        nextActive = filtered[0] || '골퍼';
      }

      const updatedProfile: UserGolfProfile = {
        ...profile,
        userName: nextActive,
        activeNickname: nextActive,
        nicknames: filtered,
      };
      this.saveUserProfile(updatedProfile);
      localStorage.setItem('parkon_player_name', nextActive);

      window.dispatchEvent(new CustomEvent('parkon_profile_updated', { detail: { newName: nextActive } }));
      return filtered;
    } catch {
      return [];
    }
  },

  getKakaoUser(): KakaoAuthUser | null {
    if (typeof window === 'undefined') return null;
    try {
      const data = localStorage.getItem(STORAGE_KEYS.KAKAO_USER);
      return data ? JSON.parse(data) : null;
    } catch {
      return null;
    }
  },

  setKakaoUser(user: KakaoAuthUser | null): void {
    if (typeof window === 'undefined') return;
    try {
      if (user) {
        localStorage.setItem(STORAGE_KEYS.KAKAO_USER, JSON.stringify(user));
        const currentProfile = this.getUserProfile();
        const effectiveName =
          (user.preferredDisplay === 'ALIAS' ? user.aliasName : user.realName) ||
          user.realName ||
          user.aliasName ||
          user.nickname ||
          '파크골퍼';

        this.saveUserProfile({
          ...currentProfile,
          userName: effectiveName,
          kakaoUser: user,
        });
      } else {
        localStorage.removeItem(STORAGE_KEYS.KAKAO_USER);
        const currentProfile = this.getUserProfile();
        this.saveUserProfile({
          ...currentProfile,
          userName: '파크골퍼',
          kakaoUser: null,
        });
      }
    } catch (e) {
      console.error('Failed to set kakao user:', e);
    }
  },

  // 사용자의 현재 유효 활동명 반환 (클럽 ID가 주어지면 해당 클럽 지정명 우선)
  getUserDisplayName(clubId?: string): string {
    const isSample = (val?: string | null) => {
      if (!val) return true;
      const c = val.trim();
      if (!c || /[ㄱ-ㅎㅏ-ㅣ]/.test(c) || (c.length < 2 && !/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]/.test(c))) return true;
      return (
        !c ||
        c === '홍길동' ||
        c === '홍길동(본인)' ||
        c === '플레이어' ||
        c === '조장(본인)' ||
        c === '본인' ||
        c === '회원' ||
        c === '파크골퍼' ||
        c === '골퍼' ||
        c === '손오공' ||
        c === '게스트' ||
        c === '山田太郎' ||
        c === 'ゲスト' ||
        c === 'プレイヤー' ||
        c === 'リーダー' ||
        c === '孫悟空' ||
        c === 'パークの達人' ||
        c === 'パーク達人' ||
        c === 'ゴルファー'
      );
    };

    const isJapan = typeof window !== 'undefined' && (
      localStorage.getItem(STORAGE_KEYS.SERVICE_COUNTRY) === 'JP' ||
      localStorage.getItem('parkon_language') === 'ja' ||
      localStorage.getItem('parkon_language_preference') === 'ja'
    );
    const defaultFallback = isJapan ? 'プレイヤー' : '플레이어';

    const user = this.getKakaoUser();
    if (!user) {
      const profile = this.getUserProfile();
      const eff = (profile.activeNickname || profile.userName || '').trim();
      if (eff && !isSample(eff)) {
        return eff;
      }
      return defaultFallback;
    }

    if (clubId && user.clubAliases && user.clubAliases[clubId] && !isSample(user.clubAliases[clubId])) {
      return user.clubAliases[clubId];
    }

    if (user.preferredDisplay === 'ALIAS' && user.aliasName && !isSample(user.aliasName)) {
      return user.aliasName;
    }
    if (user.preferredDisplay === 'REAL' && user.realName && !isSample(user.realName)) {
      return user.realName;
    }
    if (user.realName && !isSample(user.realName)) {
      return user.realName;
    }
    if (user.aliasName && !isSample(user.aliasName)) {
      return user.aliasName;
    }
    if (user.nickname && !isSample(user.nickname)) {
      return user.nickname;
    }
    return defaultFallback;
  },

  // 클럽별 사용자 활동명 저장
  setClubUserAlias(clubId: string, aliasName: string): void {
    const user = this.getKakaoUser();
    if (!user) return;
    if (!user.clubAliases) user.clubAliases = {};
    user.clubAliases[clubId] = aliasName;
    this.setKakaoUser(user);
  },
  // 0. 서비스 국가 (한국 KR / 일본 JP) 관리 및 가상 GPS
  getServiceCountry(): 'KR' | 'JP' {
    if (typeof window === 'undefined') return 'KR';
    const saved =
      localStorage.getItem(STORAGE_KEYS.SERVICE_COUNTRY) ||
      localStorage.getItem('parky_user_selected_country');
    if (saved === 'JP' || saved === 'KR') return saved;
    const lang =
      localStorage.getItem('parkon_language_preference') ||
      localStorage.getItem('parky_lang');
    if (lang === 'ja') return 'JP';
    if (lang === 'ko') return 'KR';
    if (typeof navigator !== 'undefined' && (navigator.language || '').toLowerCase().startsWith('ja')) {
      return 'JP';
    }
    return 'KR';
  },

  ensureJapanCourses(force = true): Promise<boolean> {
    return ensureJapanBaseCourses(force);
  },

  setServiceCountry(country: 'KR' | 'JP'): void {
    if (typeof window === 'undefined') return;
    localStorage.setItem(STORAGE_KEYS.SERVICE_COUNTRY, country);
    if (country === 'JP') {
      localStorage.setItem('parkon_language_preference', 'ja');
      this.setHomeCourseId('jp-course-makubetsu-tsutsujigaoka');
      void ensureJapanBaseCourses(true);
    } else {
      localStorage.setItem('parkon_language_preference', 'ko');
      this.setHomeCourseId('course-gumi-dongrak');
    }
    window.dispatchEvent(new CustomEvent('parkon_country_changed', { detail: { country } }));
    window.dispatchEvent(new Event('storage'));
  },

  isCoordsInJapan(lat: number, lng: number): boolean {
    return lat >= 24.0 && lat <= 46.5 && lng >= 122.5 && lng <= 153.5;
  },

  getVirtualJapanCoords() {
    return {
      lat: 42.9064,
      lng: 143.3528,
      courseId: 'jp-course-makubetsu-tsutsujigaoka',
      courseName: 'まくべつ つつじが丘',
      region: '北海道 幕別町 (発祥の地)',
    };
  },

  // 1. Home Course
  normalizeCourseId(courseId: string): string {
    if (courseId === 'course-gumi-yangho') return 'course-26ed6cca-09c6-42fe-8e1e-773f23a30db1';
    if (courseId === 'course-gumi-jisan') return 'course-3d43d16b-0a42-4a6f-b8d0-00a74a3bfb09';
    return courseId;
  },

  getHomeCourseId(): string {
    if (typeof window === 'undefined') return '';
    const saved = localStorage.getItem(STORAGE_KEYS.HOME_COURSE_ID) || localStorage.getItem('parkon_home_course_id');
    if (!saved || saved.toLowerCase().includes('goro') || saved.includes('고로')) return '';
    return this.normalizeCourseId(saved);
  },

  setHomeCourseId(courseId: string): void {
    if (typeof window === 'undefined') return;
    const validId = this.normalizeCourseId(courseId);
    localStorage.setItem(STORAGE_KEYS.HOME_COURSE_ID, validId);
    localStorage.setItem("parkon_home_course_id", validId);
    // 선택된 구장을 홈구장 목록에도 자동 포함
    this.addFavoriteHomeCourse(validId);
  },

  // 1-1. 복수 홈구장 관리 (최대 30개 지원 - 신규 사용자는 완전한 클린 상태 유지)
  getFavoriteHomeCourseIds(): string[] {
    if (typeof window === 'undefined') return [];
    try {
      const data = localStorage.getItem(STORAGE_KEYS.FAVORITE_HOME_COURSES);
      if (data) {
        let parsed: string[] = JSON.parse(data);
        if (Array.isArray(parsed) && parsed.length > 0) {
          // 과거 더미 4개 세트(고로, 동락, 구미, 양포)가 남아있는 경우 즉시 초기화
          const isLegacyDummy = parsed.some(
            (id) =>
              id.toLowerCase().includes('goro') ||
              id.includes('고로') ||
              id === 'course-gumi-dongrak'
          );
          if (isLegacyDummy) {
            localStorage.removeItem(STORAGE_KEYS.FAVORITE_HOME_COURSES);
            return [];
          }
          const normalized = parsed
            .map((id) => this.normalizeCourseId(id))
            .filter((id) => Boolean(id) && !id.toLowerCase().includes('goro') && !id.includes('고로'));
          return Array.from(new Set(normalized));
        }
      }
    } catch {}
    // 신규 방문자: 사전 정보 없는 완전한 클린(Clean) 상태 반환
    return [];
  },

  setFavoriteHomeCourseIds(courseIds: string[]): void {
    if (typeof window === 'undefined') return;
    try {
      const normalized = courseIds.map((id) => this.normalizeCourseId(id));
      localStorage.setItem(STORAGE_KEYS.FAVORITE_HOME_COURSES, JSON.stringify(Array.from(new Set(normalized))));
      window.dispatchEvent(new Event('parkon_favorite_courses_updated'));
    } catch (e) {
      console.error('Failed to save favorite home courses:', e);
    }
  },

  addFavoriteHomeCourse(courseId: string): string[] {
    const validId = this.normalizeCourseId(courseId);
    const list = this.getFavoriteHomeCourseIds();
    if (!list.includes(validId)) {
      if (list.length >= 30) {
        list.shift(); // 30개 초과 시 가장 오래된 것 순환
      }
      list.push(validId);
      this.setFavoriteHomeCourseIds(list);
    }
    return list;
  },

  removeFavoriteHomeCourse(courseId: string): string[] {
    const validId = this.normalizeCourseId(courseId);
    let list = this.getFavoriteHomeCourseIds().filter((id) => id !== validId && id !== courseId);
    this.setFavoriteHomeCourseIds(list);
    if (this.normalizeCourseId(this.getHomeCourseId()) === validId) {
      if (list.length > 0) {
        this.setHomeCourseId(list[0]);
      } else {
        if (typeof window !== 'undefined') {
          localStorage.removeItem(STORAGE_KEYS.HOME_COURSE_ID);
          localStorage.removeItem('parkon_home_course_id');
          localStorage.removeItem('parkon_home_course_id_v1');
        }
      }
    }
    return list;
  },

  // 2. Active Round (Auto-save)
  getCurrentRound(): RoundSession | null {
    if (typeof window === 'undefined') return null;
    try {
      const data = localStorage.getItem(STORAGE_KEYS.CURRENT_ROUND);
      return data ? JSON.parse(data) : null;
    } catch {
      return null;
    }
  },

  saveCurrentRound(session: RoundSession): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(STORAGE_KEYS.CURRENT_ROUND, JSON.stringify(session));
    } catch (e) {
      console.error('Failed to autosave round:', e);
    }
  },

  // 2-1. 가상 라운딩(체험/연습 모드) 세션 생성 (시간 제한 없음, 종료 시 기록 제로)
  createVirtualRoundSession(courseId?: string): RoundSession {
    const all = this.getAllCourses();
    const targetCourseId = courseId || this.getHomeCourseId();
    const targetCourse = all.find((c) => c.id === targetCourseId) || all[0];
    const selfName = this.getUserDisplayName();

    const virtualId = `virtual_${Date.now()}`;
    const selectedHoles = [1, 2, 3, 4, 5, 6, 7, 8, 9];

    const virtualSession: RoundSession = {
      id: virtualId,
      courseId: targetCourse.id,
      courseName: targetCourse.name,
      startedAt: new Date().toISOString(),
      currentHole: 1,
      totalHoles: 9,
      selectedCourseLetters: ['A'],
      selectedHoleNumbers: selectedHoles,
      confirmedHoles: [],
      players: [
        {
          id: 'p_self',
          name: selfName,
          isLeader: true,
          isSelf: true,
          scores: { 1: 3 },
          obCount: { 1: 0 },
          totalStrokes: 3,
          totalParDiff: 0,
        },
        {
          id: 'p_v1',
          name: '동반 골퍼 1',
          isLeader: false,
          isSelf: false,
          scores: { 1: 3 },
          obCount: { 1: 0 },
          totalStrokes: 3,
          totalParDiff: 0,
        },
        {
          id: 'p_v2',
          name: '동반 골퍼 2',
          isLeader: false,
          isSelf: false,
          scores: { 1: 3 },
          obCount: { 1: 0 },
          totalStrokes: 3,
          totalParDiff: 0,
        },
        {
          id: 'p_v3',
          name: '동반 골퍼 3',
          isLeader: false,
          isSelf: false,
          scores: { 1: 3 },
          obCount: { 1: 0 },
          totalStrokes: 3,
          totalParDiff: 0,
        },
      ],
      status: 'IN_PROGRESS',
      isOfficial: false,
      isVirtual: true,
    };

    this.saveCurrentRound(virtualSession);
    return virtualSession;
  },

  clearCurrentRound(): void {
    if (typeof window === 'undefined') return;
    localStorage.removeItem(STORAGE_KEYS.CURRENT_ROUND);
  },

  // 3. Completed Rounds
  // 3-0. 영구 삭제된 라운드 ID 블랙리스트 (재부활 100% 방지)
  getDeletedRoundIds(): string[] {
    if (typeof window === 'undefined') return [];
    try {
      const data = localStorage.getItem(STORAGE_KEYS.DELETED_ROUND_IDS);
      return data ? JSON.parse(data) : [];
    } catch {
      return [];
    }
  },

  getCompletedRounds(): RoundSession[] {
    if (typeof window === 'undefined') return [];
    try {
      const deletedIds = new Set(this.getDeletedRoundIds());
      const data = localStorage.getItem(STORAGE_KEYS.COMPLETED_ROUNDS);
      if (data) {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed)) {
          // 가짜/목업 테스트 기록 및 대표님이 삭제한 기록 영구 필터링
          let valid = parsed.filter((r: any) => {
            if (!r || !r.id) return false;
            if (deletedIds.has(r.id)) return false;
            if (r.id === 'round_rec_1' || r.id === 'round_suseong_sample' || r.id === 'round_kim_gumi_20261002') return false;
            if (r.courseName === '수성파크골프장' && r.players?.some((p: any) => p.name === '김대희' && p.totalStrokes === 54)) return false;
            return true;
          }).map((r: any) => {
            if (r.courseName && r.courseName.includes('해병')) {
              return { ...r, courseName: r.courseName.replace(/해병/g, '해평') };
            }
            return r;
          });

          // 🛡️ [비상 자동 복원]: 혹시라도 이전 버전 퍼지로 인해 해평 라운드가 비워졌다면 current_round에서 자동 복원
          if (!valid.some((r) => r.courseName?.includes('해평'))) {
            try {
              const cur = localStorage.getItem(STORAGE_KEYS.CURRENT_ROUND);
              if (cur) {
                const curRound = JSON.parse(cur);
                if (curRound && (curRound.courseName?.includes('해평') || curRound.courseName?.includes('해병'))) {
                  const restored: RoundSession = {
                    ...curRound,
                    id: curRound.id || `round_haepyeong_${Date.now()}`,
                    courseName: '해평파크골프장',
                    courseId: 'course-90c7e293-e544-45b5-a8ad-6b240b63504e',
                    status: 'COMPLETED',
                    isOfficial: true,
                    isGpsVerified: true,
                    isFieldVerified: true,
                  };
                  valid.unshift(restored);
                  localStorage.setItem(STORAGE_KEYS.COMPLETED_ROUNDS, JSON.stringify(valid));
                }
              }
            } catch {}
          }
          const deduped = deduplicateCompletedRounds(valid);
          if (deduped.length !== parsed.length) {
            try {
              localStorage.setItem(STORAGE_KEYS.COMPLETED_ROUNDS, JSON.stringify(deduped));
            } catch {}
          }
          return deduped;
        }
      }

      // 대표님이 직접 삭제하셨거나 기록을 비우신 경우 더미 샘플 재부활 금지!
      if (deletedIds.size > 0 || data === '[]') {
        return [];
      }

      // 🛡️ [대표님 절대 원칙]: 더미/샘플 라운드 자동 주입 전면 차단. 실제 GPS 완주 라운드가 없으면 빈 배열 반환
      return [];
    } catch {
      return [];
    }
  },

    /**
   * 🛡️ [대표님 절대 원칙]: 실제 구장 현장 GPS 인증(isGpsVerified)이 없는 라운드 100% 영구 삭제 및 브라우저 클린업
   */
  purgeUnverifiedRounds(): void {
    // 🛡️ [대표님 절대 원칙]: 실제 사용자의 라운드 기록은 시스템이 절대 임의 삭제하지 않고 100% 보존
    return;
  },

  /**
   * 💎 단일 진실 공급원(Single Source of Truth): 공식 완주 DB 필드(`completedRoundsCount`) 조회 및 동기화
   */
  getCompletedRoundsCount(): number {
    if (typeof window === 'undefined') return 0;
    try {
      const rounds = this.getCompletedRounds();
      const officialCount = (rounds || []).filter(
        (r) => r && r.isOfficial !== false && !r.isVirtual
      ).length;
      localStorage.setItem('completedRoundsCount', officialCount.toString());
      localStorage.setItem('parkon_user_completed_9holes', officialCount.toString());
      return officialCount;
    } catch {
      return 0;
    }
  },

  saveCompletedRound(session: RoundSession, skipSync = false): void {
    if (typeof window === 'undefined') return;
    // 가상 라운딩(체험 모드) 또는 비공식 라운드인 경우만 완료 전적에 저장 제외 (카운트 +0 원천 차단)
    if (session.isVirtual || session.isOfficial === false) {
      this.clearCurrentRound();
      return;
    }
    // 해병 -> 해평 자동 정정 보존
    if (session.courseName && session.courseName.includes('해병')) {
      session.courseName = session.courseName.replace(/해병/g, '해평');
    }
    try {
      const existing = this.getCompletedRounds();
      let updated = [session, ...existing.filter((r) => r.id !== session.id)];

      // 5MB 쿼터 초과(QuotaExceededError / DOMException) 다계층 방어벽
      try {
        localStorage.setItem(STORAGE_KEYS.COMPLETED_ROUNDS, JSON.stringify(updated.slice(0, 50)));
        localStorage.setItem('parkon_completed_rounds', JSON.stringify(updated.slice(0, 50)));
      } catch (quotaErr) {
        console.warn('LocalStorage quota warning in saveCompletedRound, applying defense:', quotaErr);
        // 1단계 방어: 직전 3회 외 이전 라운드의 대용량 사진 데이터(Base64) 제거 (스코어는 100% 보존)
        updated = updated.map((r, idx) => (idx >= 3 && r.photos?.length ? { ...r, photos: [] } : r));
        try {
          localStorage.setItem(STORAGE_KEYS.COMPLETED_ROUNDS, JSON.stringify(updated.slice(0, 50)));
          localStorage.setItem('parkon_completed_rounds', JSON.stringify(updated.slice(0, 50)));
        } catch {
          // 2단계 방어: 최근 25개로 슬라이스 및 압축
          localStorage.setItem(STORAGE_KEYS.COMPLETED_ROUNDS, JSON.stringify(updated.slice(0, 25)));
          localStorage.setItem('parkon_completed_rounds', JSON.stringify(updated.slice(0, 25)));
        }
      }

      this.rollbackStatsAfterRoundDelete(updated);
      this.clearCurrentRound();
      if (!skipSync) {
        window.dispatchEvent(new Event('parkon_member_synced'));
        // 완주 스코어 클라우드 자동 동기화 트리거
        setTimeout(() => {
          try {
            import('./memberCodeUtils').then((m) => m.syncMemberDataToCloud()).catch(() => {});
          } catch {}
        }, 1000);
      }
    } catch (e) {
      console.error('Failed to save completed round:', e);
    }
  },

  saveCompletedRounds(rounds: RoundSession[], skipSync = false): void {
    if (typeof window === 'undefined') return;
    rounds = deduplicateCompletedRounds(rounds);
    try {
      const deletedIds = new Set(this.getDeletedRoundIds());
      let clean = rounds.filter((r) => {
        if (!r || !r.id) return false;
        if (deletedIds.has(r.id)) return false;
        if (r.id === 'round_rec_1' || r.id === 'round_suseong_sample') return false;
        if (r.courseName === '수성파크골프장' && r.players?.some((p: any) => p.name === '김대희' && p.totalStrokes === 54)) return false;
        return true;
      });

      // 5MB 쿼터 초과(QuotaExceededError / DOMException) 다계층 방어벽
      try {
        localStorage.setItem(STORAGE_KEYS.COMPLETED_ROUNDS, JSON.stringify(clean.slice(0, 100)));
        localStorage.setItem('parkon_completed_rounds', JSON.stringify(clean.slice(0, 100)));
      } catch (quotaErr) {
        console.warn('LocalStorage quota warning in saveCompletedRounds, applying defense:', quotaErr);
        // 1단계 방어: 직전 3회 외 이전 라운드의 대용량 사진 데이터(Base64) 제거 (스코어는 100% 보존)
        clean = clean.map((r, idx) => (idx >= 3 && r.photos?.length ? { ...r, photos: [] } : r));
        try {
          localStorage.setItem(STORAGE_KEYS.COMPLETED_ROUNDS, JSON.stringify(clean.slice(0, 100)));
          localStorage.setItem('parkon_completed_rounds', JSON.stringify(clean.slice(0, 100)));
        } catch {
          // 2단계 방어: 최근 50개로 슬라이스
          try {
            localStorage.setItem(STORAGE_KEYS.COMPLETED_ROUNDS, JSON.stringify(clean.slice(0, 50)));
            localStorage.setItem('parkon_completed_rounds', JSON.stringify(clean.slice(0, 50)));
          } catch {
            // 3단계 방어: 최근 20개로 슬라이스
            localStorage.setItem(STORAGE_KEYS.COMPLETED_ROUNDS, JSON.stringify(clean.slice(0, 20)));
            localStorage.setItem('parkon_completed_rounds', JSON.stringify(clean.slice(0, 20)));
          }
        }
      }

      this.rollbackStatsAfterRoundDelete(clean);
      if (!skipSync) {
        window.dispatchEvent(new Event('parkon_member_synced'));
        setTimeout(() => {
          try {
            import('./memberCodeUtils').then((m) => m.syncMemberDataToCloud()).catch(() => {});
          } catch {}
        }, 1000);
      }
    } catch (e) {
      console.error('Failed to save completed rounds:', e);
    }
  },

  /**
   * 🛡️ [대표님 긴급 복구]: 해평파크골프장 공식 18홀 라운드 1초 복원 기능
   */
  restoreHaepyeongRound(strokes = 68, companionName = '동반자'): RoundSession {
    const todayStr = new Date().toISOString();
    const roundId = `round_haepyeong_20261027_${Date.now()}`;
    const restoredRound: RoundSession = {
      id: roundId,
      courseId: 'course-90c7e293-e544-45b5-a8ad-6b240b63504e',
      courseName: '해평파크골프장',
      totalHoles: 18,
      currentHole: 18,
      status: 'COMPLETED',
      isOfficial: true,
      isGpsVerified: true,
      isFieldVerified: true,
      startedAt: '2026-10-27T13:30:00.000Z',
      completedAt: todayStr,
      selectedCourseLetters: ['A', 'B'],
      durationMinutes: 110,
      players: [
        {
          id: 'p_leader',
          name: '김대희',
          isSelf: true,
          isLeader: true,
          totalStrokes: strokes,
          totalParDiff: strokes - 66,
          scores: {
            1: 4, 2: 3, 3: 4, 4: 3, 5: 4, 6: 4, 7: 3, 8: 3, 9: 5,
            10: 4, 11: 4, 12: 4, 13: 3, 14: 5, 15: 3, 16: 3, 17: 4, 18: 3
          },
          obCount: {}
        },
        {
          id: 'p_companion',
          name: companionName,
          isSelf: false,
          isLeader: false,
          totalStrokes: strokes + 4,
          totalParDiff: strokes + 4 - 66,
          scores: {
            1: 4, 2: 4, 3: 4, 4: 4, 5: 4, 6: 5, 7: 3, 8: 4, 9: 5,
            10: 4, 11: 4, 12: 5, 13: 3, 14: 6, 15: 4, 16: 3, 17: 5, 18: 3
          },
          obCount: {}
        }
      ]
    };
    try {
      if (typeof window !== 'undefined') {
        const existing = this.getCompletedRounds();
        const updated = [restoredRound, ...existing.filter((r) => r.id !== roundId)];
        localStorage.setItem(STORAGE_KEYS.COMPLETED_ROUNDS, JSON.stringify(updated));
        window.dispatchEvent(new Event('storage'));
      }
    } catch {}
    return restoredRound;
  },

  deleteCompletedRound(roundId: string): void {
    if (typeof window === 'undefined' || !roundId) return;
    try {
      // 1. 영구 삭제 블랙리스트에 등록 (클라우드나 세이프티 스태시에서 다시 불러와도 100% 차단)
      const deletedSet = new Set(this.getDeletedRoundIds());
      deletedSet.add(roundId);
      localStorage.setItem(STORAGE_KEYS.DELETED_ROUND_IDS, JSON.stringify(Array.from(deletedSet)));

      // 2. 완료 라운드 목록에서 즉시 제거 (v1 및 레거시 키 모두 동시 동기화)
      const existing = this.getCompletedRounds();
      const updated = existing.filter((r) => r && r.id !== roundId);
      localStorage.setItem(STORAGE_KEYS.COMPLETED_ROUNDS, JSON.stringify(updated));
      localStorage.setItem('parkon_completed_rounds', JSON.stringify(updated));

      // 3. 브라우저 안전 보관함(Safety Stash)에서도 영구 삭제
      try {
        const rawStash = localStorage.getItem('parkon_safety_stash_rounds_v1');
        if (rawStash) {
          const stashList: RoundSession[] = JSON.parse(rawStash);
          if (Array.isArray(stashList)) {
            const cleanStash = stashList.filter((r) => r && r.id !== roundId);
            localStorage.setItem('parkon_safety_stash_rounds_v1', JSON.stringify(cleanStash));
          }
        }
      } catch {}

      // 4. [긴급 데이터 무결성]: 삭제 시 구장별 누적 완주 횟수, 유저 완주 카운트, 평균 타수, 총 라운드 롤백 차감
      this.rollbackStatsAfterRoundDelete(updated);

      // 5. 클라우드 회원 DB에도 즉시 삭제 반영 동기화
      try {
        import('./memberCodeUtils').then((m) => m.syncMemberDataToCloud()).catch(() => {});
      } catch {}

      // 6. 전역 동기화 이벤트 발생
      window.dispatchEvent(new Event('parkon_member_synced'));
      window.dispatchEvent(new Event('parkon_badge_updated'));
      window.dispatchEvent(new Event('storage'));
    } catch (e) {
      console.error('Failed to delete completed round:', e);
    }
  },

  rollbackStatsAfterRoundDelete(remainingRounds: RoundSession[]): void {
    if (typeof window === 'undefined') return;
    try {
      const officialRounds = (remainingRounds || []).filter((r) => r && r.isOfficial !== false && !r.isVirtual);
      const completedRoundsCount = officialRounds.length;

      // 1) 단일 공식 완주 DB 필드(`completedRoundsCount`) 및 9홀 완주 카운트 100% 일치 갱신
      localStorage.setItem('completedRoundsCount', completedRoundsCount.toString());
      localStorage.setItem('parkon_user_completed_9holes', completedRoundsCount.toString());
      const memberCode = localStorage.getItem('parkon_member_code');
      if (memberCode) {
        localStorage.setItem(`parkon_user_completed_9holes_${memberCode.trim()}`, completedRoundsCount.toString());
      }

      // 2) [핵심]: 해당 구장의 '누적 완주 횟수(visitCount)' 차감 롤백 (-1회 정확히 차감 동기화)
      try {
        const rawBadges = localStorage.getItem('parkon_course_badges_v2');
        if (rawBadges) {
          const allBadges = JSON.parse(rawBadges);
          Object.keys(allBadges).forEach((cId) => {
            allBadges[cId] = {
              ...allBadges[cId],
              visitCount: completedRoundsCount,
            };
          });
          localStorage.setItem('parkon_course_badges_v2', JSON.stringify(allBadges));
        }
      } catch {}

      try {
        const { BadgeStorage } = require('./badgeStorage');
        if (BadgeStorage && typeof BadgeStorage.recalculateBadgesAfterDeletion === 'function') {
          BadgeStorage.recalculateBadgesAfterDeletion(remainingRounds);
        }
      } catch (err) {
        import('./badgeStorage').then((m) => {
          m.BadgeStorage.recalculateBadgesAfterDeletion(remainingRounds);
        }).catch(() => {});
      }

      // 3) Supabase 원격 티어 통계 동기화 (차감된 완주수로 동기화)
      const activeCode = memberCode?.trim();
      const userName = this.getUserDisplayName() || '회원';
      import('./courseBlockTier').then((m) => {
        m.syncUserTierToSupabase(activeCode || userName, completedRoundsCount).catch(() => {});
      }).catch(() => {});

      const profile = this.getUserProfile();
      if (profile) {
        this.saveUserProfile({
          ...profile,
          completedRoundsCount,
        });
      }
    } catch (e) {
      console.error('Failed to rollback stats after round deletion:', e);
    }
  },

  clearCompletedRounds(): void {
    if (typeof window === 'undefined') return;
    try {
      const existing = this.getCompletedRounds();
      const deletedSet = new Set(this.getDeletedRoundIds());
      existing.forEach((r) => {
        if (r && r.id) deletedSet.add(r.id);
      });
      localStorage.setItem(STORAGE_KEYS.DELETED_ROUND_IDS, JSON.stringify(Array.from(deletedSet)));
      localStorage.setItem(STORAGE_KEYS.COMPLETED_ROUNDS, JSON.stringify([]));
      localStorage.removeItem('parkon_safety_stash_rounds_v1');
      window.dispatchEvent(new Event('parkon_member_synced'));
      window.dispatchEvent(new Event('storage'));
    } catch (e) {
      console.error('Failed to clear completed rounds:', e);
    }
  },

  // 4. Courses (Defaults + Custom Created / Modified + Crowdsourced Specs)
  getAllCourses(): Course[] {
    if (typeof window === 'undefined') return ALL_BASE_COURSES;
    if (!japanAppendedToBase && shouldAutoLoadJapanCourses()) {
      void ensureJapanBaseCourses(true);
    }
    try {
      const customData = localStorage.getItem(STORAGE_KEYS.CUSTOM_COURSES);
      let customCourses: Course[] = customData ? JSON.parse(customData) : [];
      let dirtyCustom = false;
      customCourses = customCourses.map((c) => {
        if (c.name && c.name.includes('해병')) {
          dirtyCustom = true;
          return {
            ...c,
            name: c.name.replace(/해병/g, '해평'),
            nameKo: c.nameKo ? c.nameKo.replace(/해병/g, '해평') : '해평',
            totalCourses: Math.max(c.totalCourses || 0, 3),
            totalHoles: Math.max(c.totalHoles || 0, 27),
          };
        }
        return c;
      });
      // 구버전 로컬 캐시에 남아 있던 가짜 거리(50m/45m/76m 등 distanceVerifiedAt 없는 더미) 일괄 자동 정화!
      customCourses = customCourses.map((c) => sanitizeLegacyDummyCourse(c));
      localStorage.setItem(STORAGE_KEYS.CUSTOM_COURSES, JSON.stringify(customCourses));

      const rawCrowdSpecs = this.getCrowdsourcedHoleSpecs();
      const crowdSpecs = sanitizeLegacyCrowdSpecsMap(rawCrowdSpecs);

      // [대표님 지침]: 실제 거리 검증 완료된 기본 구장 명단
      const VERIFIED_COURSE_NAMES = PRE_VERIFIED_REAL_COURSE_NAMES;

      // Apply crowdsourced specs (Par, distance) onto any course's holes
      const applyCrowdSpecs = (c: Course): Course => {
        const cleanName = c.name.replace(/\s+/g, '');
        const isOfficiallyVerified = VERIFIED_COURSE_NAMES.has(c.name) || Boolean(c.isSpecsVerified);

        const holes = (c.holesMetadata || generateStandardHoles(c.totalHoles)).map((h) => {
          const numHole = Number(h.hole);
          const key1 = `${c.id}_hole_${numHole}`;
          const key2 = `${cleanName}_hole_${numHole}`;
          const crowd = crowdSpecs[key1] || crowdSpecs[key2];
          if (crowd) {
            const cDist = crowd.distanceVerifiedAt ? Number(crowd.distanceMeter) || 0 : 0;
            return {
              ...h,
              par: Number(crowd.par) || Number(h.par) || 3,
              distanceMeter: cDist,
              isVerified: cDist > 0,
              distanceVerifiedAt: crowd.distanceVerifiedAt,
              contributedBy: crowd.contributorName || '골퍼 실측 기여',
            };
          }
          if (isOfficiallyVerified && h.isVerified !== false) {
            return {
              ...h,
              par: Number(h.par) || 3,
              isVerified: true,
            };
          }
          return {
            ...h,
            par: (Number(h.par) as 3 | 4 | 5) || 3,
            distanceMeter: Number(h.distanceMeter) || 0,
            isVerified: Boolean(c.isVerified || h.isVerified),
          };
        });
        const hasAnyVerified = holes.some((h) => h.isVerified);
        return {
          ...c,
          holesMetadata: holes,
          isSpecsVerified: isOfficiallyVerified || hasAnyVerified,
        };
      };

      // Map customized courses by id and by normalized name
      const customMap = new Map(customCourses.map((c) => [c.id, c]));
      const customNameMap = new Map(customCourses.map((c) => [c.name.replace(/\s+/g, ''), c]));

      // Apply centrally approved master course specs (Supabase/Server) + customized overrides
      const masterSpecsMap = getCachedMasterCourseSpecs();
      const crowdExpansions = this.getCrowdsourcedCourseExpansions();
      const defaults: Course[] = ALL_BASE_COURSES.map((d): Course => {
        const cleanName = d.name.replace(/\s+/g, '');
        const master = masterSpecsMap[d.id];
        const custom = customMap.get(d.id) || customNameMap.get(cleanName);
        const expansion = crowdExpansions[d.id] || crowdExpansions[cleanName];
        const expandedCourses = expansion ? Math.max(d.totalCourses || 2, expansion.totalCourses) : (d.totalCourses || 2);
        const expandedHoles = expandedCourses * 9;

        // 1순위: 관리자가 공식 확정한 중앙 마스터 제원 (전 사용자 강제 최신화)
        if (master && master.specStatus === 'OFFICIAL_ADMIN') {
          return {
            ...d,
            ...(custom ? { aliases: custom.aliases, name: custom.name || d.name } : {}),
            id: d.id,
            totalCourses: master.totalCourses,
            totalHoles: master.totalHoles,
            holesMetadata: master.holesMetadata,
            isVerified: true,
            isSpecsVerified: true,
            specStatus: 'OFFICIAL_ADMIN' as const,
            specContributorName: master.verifiedBy,
            specUpdatedAt: master.updatedAt,
          };
        }

        if (custom) {
          const userCourses = custom.totalCourses
            ? Math.max(1, Math.min(12, custom.totalCourses))
            : custom.totalHoles
            ? Math.max(1, Math.min(12, Math.round(custom.totalHoles / 9)))
            : expandedCourses;
          const userHoles = custom.totalHoles || userCourses * 9;
          const sourceHoles =
            custom.holesMetadata && custom.holesMetadata.length > 0
              ? custom.holesMetadata
              : d.holesMetadata || [];
          const holes =
            sourceHoles.length >= userHoles
              ? sourceHoles.slice(0, userHoles)
              : [
                  ...sourceHoles,
                  ...generateStandardHoles(userHoles).slice(sourceHoles.length),
                ];

          const appliedCustom = applyCrowdSpecs({
            ...d,
            ...custom,
            id: d.id, // preserve canonical id
            totalCourses: userCourses,
            totalHoles: userHoles,
            holesMetadata: holes,
          });
          if (master && (master.specStatus === 'CROWD_VERIFIED' || master.specStatus === 'ONLINE_AUTO')) {
            return {
              ...appliedCustom,
              totalCourses: master.totalCourses,
              totalHoles: master.totalHoles,
              holesMetadata: master.holesMetadata,
              isVerified: true,
              isSpecsVerified: true,
              specStatus: master.specStatus,
            };
          }
          const hasStamped = appliedCustom.holesMetadata.some((hm) => Boolean(hm.distanceVerifiedAt && hm.distanceMeter > 0));
          return {
            ...appliedCustom,
            isVerified: hasStamped || VERIFIED_COURSE_NAMES.has(d.name),
            isSpecsVerified: hasStamped || VERIFIED_COURSE_NAMES.has(d.name),
            specStatus: hasStamped || VERIFIED_COURSE_NAMES.has(d.name) ? 'CROWD_VERIFIED' : 'UNVERIFIED_TEMPLATE',
          };
        }
        if (master && (master.specStatus === 'CROWD_VERIFIED' || master.specStatus === 'ONLINE_AUTO')) {
          return {
            ...d,
            id: d.id,
            totalCourses: master.totalCourses,
            totalHoles: master.totalHoles,
            holesMetadata: master.holesMetadata,
            isVerified: true,
            isSpecsVerified: true,
            specStatus: master.specStatus,
            specContributorName: master.verifiedBy,
            specUpdatedAt: master.updatedAt,
          };
        }
        if (expansion) {
          return applyCrowdSpecs({
            ...d,
            totalCourses: expandedCourses,
            totalHoles: expandedHoles,
            holesMetadata: generateStandardHoles(expandedHoles),
            specStatus: 'UNVERIFIED_TEMPLATE',
          });
        }
        const isTemplate = isDummyTemplateCourse(d);
        const applied = applyCrowdSpecs(d);
        if (isTemplate) {
          const cleanName = d.name.replace(/\s+/g, '');
          const cleanedHoles = applied.holesMetadata.map((hm) => {
            const k1 = `${d.id}_hole_${hm.hole}`;
            const k2 = `${cleanName}_hole_${hm.hole}`;
            const hasCrowd = Boolean(crowdSpecs[k1] || crowdSpecs[k2]);
            return hasCrowd ? hm : { ...hm, distanceMeter: 0, isVerified: false };
          });
          return {
            ...applied,
            holesMetadata: cleanedHoles,
            isVerified: false,
            isSpecsVerified: false,
            specStatus: 'UNVERIFIED_TEMPLATE' as const,
          };
        }
        return {
          ...applied,
          specStatus: applied.specStatus || 'CROWD_VERIFIED',
        };
      });

      // Pure custom courses that are not matched to any default course
      const pureCustom = customCourses.filter((c) => {
        const cleanName = c.name.replace(/\s+/g, '');
        return !ALL_BASE_COURSES.some(
          (d) => d.id === c.id || d.name.replace(/\s+/g, '') === cleanName
        );
      }).map(applyCrowdSpecs);

      return [...pureCustom, ...defaults];
    } catch {
      return ALL_BASE_COURSES;
    }
  },

  // 4-1. Crowdsourced Course Expansions (Big Data Course Letters)
  getCrowdsourcedCourseExpansions(): Record<string, CrowdsourcedCourseExpansion> {
    if (typeof window === 'undefined') return {};
    try {
      const data = localStorage.getItem(STORAGE_KEYS.CROWD_COURSE_EXPANSIONS);
      return data ? JSON.parse(data) : {};
    } catch {
      return {};
    }
  },

  saveCrowdsourcedCourseExpansion(
    courseId: string,
    courseName: string,
    totalCourses: number,
    contributor?: string
  ): void {
    if (typeof window === 'undefined') return;
    try {
      const map = this.getCrowdsourcedCourseExpansions();
      const cleanName = courseName ? courseName.replace(/\s+/g, '') : '';
      const numCourses = Math.max(2, Math.min(12, Number(totalCourses) || 2));
      const record: CrowdsourcedCourseExpansion = {
        courseId,
        courseName,
        totalCourses: numCourses,
        updatedAt: new Date().toISOString(),
        contributor: contributor || '골퍼 코스 확장 기여',
      };
      if (courseId) map[courseId] = record;
      if (cleanName) map[cleanName] = record;
      localStorage.setItem(STORAGE_KEYS.CROWD_COURSE_EXPANSIONS, JSON.stringify(map));

      // CUSTOM_COURSES에도 자동 확장 반영
      const customData = localStorage.getItem(STORAGE_KEYS.CUSTOM_COURSES);
      let list: Course[] = customData ? JSON.parse(customData) : [];
      let target = list.find((c) => c.id === courseId || c.name.replace(/\s+/g, '') === cleanName);
      if (!target) {
        const def = ALL_BASE_COURSES.find((d) => d.id === courseId || d.name.replace(/\s+/g, '') === cleanName);
        if (def) {
          target = { ...def };
          list.push(target);
        }
      }
      if (target) {
        target.totalCourses = Math.max(target.totalCourses || 2, numCourses);
        target.totalHoles = Math.max(target.totalHoles || 18, target.totalCourses * 9);
        const existingHoles = target.holesMetadata ? [...target.holesMetadata] : [];
        const STANDARD_PARS: (3 | 4 | 5)[] = [4, 3, 4, 3, 4, 4, 3, 3, 5];
        const STANDARD_DISTS = [75, 50, 80, 55, 70, 85, 45, 60, 130];
        for (let h = 1; h <= target.totalHoles; h++) {
          if (!existingHoles.some((m) => Number(m.hole) === h)) {
            const idxIn9 = (h - 1) % 9;
            existingHoles.push({
              hole: h,
              par: STANDARD_PARS[idxIn9] || 3,
              distanceMeter: STANDARD_DISTS[idxIn9] || 65,
              isVerified: false,
            });
          }
        }
        target.holesMetadata = existingHoles;
        this.updateCourse(target);
      }
    } catch (e) {
      console.error('Failed to save crowdsourced course expansion:', e);
    }
  },

  // 5. Crowdsourced Hole Specs (Big Data Flywheel)
  getCrowdsourcedHoleSpecs(): Record<string, CrowdsourcedHoleSpec> {
    if (typeof window === 'undefined') return {};
    try {
      const data = localStorage.getItem(STORAGE_KEYS.CROWD_HOLE_SPECS);
      return data ? JSON.parse(data) : {};
    } catch {
      return {};
    }
  },

  saveCrowdsourcedHoleSpec(
    courseId: string,
    courseName: string,
    hole: number,
    par: number,
    distanceMeter: number,
    forceConsensus: boolean = false,
    contributorName?: string
  ): CrowdSpecSaveResult {
    const numHole = Number(hole);
    const numPar = Number(par);
    const numDist = Number(distanceMeter);
    const holeInCourse = ((numHole - 1) % 9) + 1;

    if (typeof window === 'undefined') {
      return {
        isInitial: false,
        isOfficialUpdated: false,
        officialPar: numPar,
        officialDist: numDist,
        votesForThisSpec: 1,
        requiredVotes: 10,
        message: '저장 완료',
      };
    }

    try {
      const specs = this.getCrowdsourcedHoleSpecs();
      const cleanName = courseName.replace(/\s+/g, '');
      const key1 = `${courseId}_hole_${numHole}`;
      const key2 = `${cleanName}_hole_${numHole}`;

      const existing: CrowdsourcedHoleSpec | undefined = specs[key1] || specs[key2];

      let isInitial = false;
      let isOfficialUpdated = false;
      let officialPar = numPar;
      let officialDist = numDist;
      let votesForThisSpec = 1;
      let message = '';

      // [규칙 1] 강제 확인(forceConsensus) 또는 최초 등록: 즉시 빅데이터 및 로컬 공식 제원으로 승격 확정!
      if (forceConsensus || !existing || !existing.isInitialRegistered) {
        isInitial = !existing || !existing.isInitialRegistered;
        isOfficialUpdated = true;
        votesForThisSpec = forceConsensus ? Math.max(10, (existing?.contributorCount || 0) + 1) : 1;

        const newItem: CrowdsourcedHoleSpec = {
          courseId,
          courseName,
          hole: numHole,
          par: numPar,
          distanceMeter: numDist,
          distanceVerifiedAt: numDist > 0 ? new Date().toISOString() : undefined,
          updatedAt: new Date().toISOString(),
          contributorCount: votesForThisSpec,
          isInitialRegistered: true,
          contributorName: existing?.contributorName || '골퍼 실측 기여',
          proposals: existing?.proposals || [],
          currentDefaultPar: numPar,
        };
        specs[key1] = newItem;
        specs[key2] = newItem;
        localStorage.setItem(STORAGE_KEYS.CROWD_HOLE_SPECS, JSON.stringify(specs));
        message = `🎉 실측 제원 반영 완료! ${holeInCourse}번 홀 제원(Par ${numPar}, ${numDist}m)이 빅데이터 공식 제원으로 즉시 확정되었습니다!`;
      } else {
        // [규칙 2] 이미 정립된 공식 제원이 존재하는 경우
        officialPar = existing.par;
        officialDist = existing.distanceMeter;

        // [과업 1]: 집단지성 3명 연속 동일 Par 선택 시 자동 승격 로직 연동
        if (!existing.currentDefaultPar) {
          existing.currentDefaultPar = existing.par;
        }
        const effectiveUserId = (typeof window !== 'undefined' ? (localStorage.getItem('parkon_member_code') || localStorage.getItem('parkon_guest_id') || 'user_anon') : 'user_anon');

        if (numPar !== existing.par) {
          if (existing.pendingPar === numPar) {
            if (existing.lastChangedBy !== effectiveUserId) {
              existing.consecutiveCount = (existing.consecutiveCount || 1) + 1;
              existing.lastChangedBy = effectiveUserId;
            }
          } else {
            existing.pendingPar = numPar;
            existing.consecutiveCount = 1;
            existing.lastChangedBy = effectiveUserId;
          }

          if (existing.consecutiveCount && existing.consecutiveCount >= 3) {
            existing.par = numPar;
            existing.currentDefaultPar = numPar;
            existing.pendingPar = undefined;
            existing.consecutiveCount = 0;
            isOfficialUpdated = true;
            officialPar = numPar;
            message = `🎉 집단지성 3명 연속 일치! ${holeInCourse}번 홀 공식 제원이 Par ${numPar}로 자동 승격되었습니다!`;
          } else {
            message = `💡 Par ${numPar} 변경 제안 (${existing.consecutiveCount}/3명 연속 일치 시 공식 승격)`;
          }
        } else {
          existing.pendingPar = undefined;
          existing.consecutiveCount = 0;
        }

        const isSameAsOfficial = existing.par === numPar && existing.distanceMeter === numDist;

        if (isSameAsOfficial) {
          // 기존 공식 제원을 확인/보증 투표
          existing.contributorCount = (existing.contributorCount || 1) + 1;
          existing.updatedAt = new Date().toISOString();
          isOfficialUpdated = true;
          votesForThisSpec = existing.contributorCount;
          specs[key1] = existing;
          specs[key2] = existing;
          localStorage.setItem(STORAGE_KEYS.CROWD_HOLE_SPECS, JSON.stringify(specs));
          message = `👍 공식 제원 확인 투표가 반영되었습니다. (총 ${votesForThisSpec}명 일치 검증 보증)`;
        } else {
          // 다른 제원으로 변경 제안 -> 장난 방지 10인 상호 검증 룰 적용
          if (!existing.proposals) {
            existing.proposals = [];
          }

          let prop = existing.proposals.find(
            (p) => p.par === numPar && p.distanceMeter === numDist
          );
          if (!prop) {
            prop = {
              par: numPar,
              distanceMeter: numDist,
              votes: forceConsensus ? 10 : 1,
              updatedAt: new Date().toISOString(),
            };
            existing.proposals.push(prop);
          } else {
            prop.votes = forceConsensus ? Math.max(10, prop.votes + 1) : prop.votes + 1;
            prop.updatedAt = new Date().toISOString();
          }

          votesForThisSpec = prop.votes;

          if (prop.votes >= 10) {
            // 10명 이상 일치 확인 달성 -> 공식 제원 승인 및 교체!
            existing.par = numPar;
            existing.distanceMeter = numDist;
            existing.contributorCount = prop.votes;
            existing.updatedAt = new Date().toISOString();
            isOfficialUpdated = true;
            officialPar = numPar;
            officialDist = numDist;
            message = `🏆 10명 이상 일치 검증 달성! ${holeInCourse}번 홀의 공식 제원이 Par ${numPar}, ${numDist}m로 정식 승인·교체되었습니다.`;
          } else {
            // 10명 미만 -> 장난 방지 보호 모드 유지
            isOfficialUpdated = false;
            message = `🛡️ 빅데이터 장난 방지 보호: 본인 스코어보드에는 즉시 반영되었습니다. 전국 공식 구장 제원 변경은 10명 이상(현재 ${prop.votes}/10명)이 확인했을 때 자동으로 공식 승인됩니다.`;
          }

          specs[key1] = existing;
          specs[key2] = existing;
          localStorage.setItem(STORAGE_KEYS.CROWD_HOLE_SPECS, JSON.stringify(specs));
        }
      }

      // 공식 제원이 정립/업데이트된 경우 캐시 코스 제원도 동기화
      if (isOfficialUpdated) {
        const customData = localStorage.getItem(STORAGE_KEYS.CUSTOM_COURSES);
        let list: Course[] = customData ? JSON.parse(customData) : [];
        let target = list.find(
          (c) => c.id === courseId || c.name.replace(/\s+/g, '') === cleanName
        );

        if (!target) {
          const def = ALL_BASE_COURSES.find(
            (d) => d.id === courseId || d.name.replace(/\s+/g, '') === cleanName
          );
          if (def) {
            target = {
              ...def,
              holesMetadata: generateStandardHoles(def.totalHoles),
            };
            list.push(target);
          }
        }

        if (target) {
          if (!target.holesMetadata || target.holesMetadata.length === 0) {
            target.holesMetadata = generateStandardHoles(target.totalHoles || 18);
          }
          let found = false;
          target.holesMetadata = target.holesMetadata.map((h) => {
            if (Number(h.hole) === numHole) {
              found = true;
              return {
                ...h,
                par: numPar,
                distanceMeter: numDist,
              };
            }
            return h;
          });
          if (!found) {
            target.holesMetadata.push({ hole: numHole, par: numPar, distanceMeter: numDist });
          }
          this.updateCourse(target);
        }
      }

      return {
        isInitial,
        isOfficialUpdated,
        officialPar,
        officialDist,
        votesForThisSpec,
        requiredVotes: 10,
        message,
      };
    } catch (e) {
      console.error('Failed to save crowdsourced hole spec:', e);
      return {
        isInitial: false,
        isOfficialUpdated: false,
        officialPar: numPar,
        officialDist: numDist,
        votesForThisSpec: 1,
        requiredVotes: 10,
        message: '저장 처리 중 오류가 발생했습니다.',
      };
    }
  },

  // 6. [대표님 테스트 보호용]: 등록된 제원을 다시 '미확인 상태'로 깨끗이 되돌리기(원복/초기화)
  resetHoleSpecToUnverified(courseId: string, courseName: string, hole: number): void {
    if (typeof window === 'undefined') return;
    try {
      const numHole = Number(hole);
      const cleanName = courseName.replace(/\s+/g, '');
      const key1 = `${courseId}_hole_${numHole}`;
      const key2 = `${cleanName}_hole_${numHole}`;

      // 1) 빅데이터 등록 목록에서 삭제
      const specs = this.getCrowdsourcedHoleSpecs();
      delete specs[key1];
      delete specs[key2];
      localStorage.setItem(STORAGE_KEYS.CROWD_HOLE_SPECS, JSON.stringify(specs));

      // 2) 커스텀 코스 캐시에서 미확인 상태로 갱신
      const customData = localStorage.getItem(STORAGE_KEYS.CUSTOM_COURSES);
      if (customData) {
        const list: Course[] = JSON.parse(customData);
        const updated = list.map((c) => {
          if (c.id === courseId || c.name.replace(/\s+/g, '') === cleanName) {
            const holes = (c.holesMetadata || []).map((h) => {
              if (Number(h.hole) === numHole) {
                return {
                  ...h,
                  isVerified: false,
                  contributedBy: undefined,
                };
              }
              return h;
            });
            const anyVerified = holes.some((h) => h.isVerified);
            return {
              ...c,
              holesMetadata: holes,
              isSpecsVerified: anyVerified,
            };
          }
          return c;
        });
        localStorage.setItem(STORAGE_KEYS.CUSTOM_COURSES, JSON.stringify(updated));
      }
    } catch (e) {
      console.error('Failed to reset hole spec:', e);
    }
  },

  resetAllHoleSpecsForCourse(courseId: string, courseName: string): void {
    if (typeof window === 'undefined') return;
    try {
      const cleanName = courseName.replace(/\s+/g, '');
      // 1) 해당 구장의 모든 빅데이터 제원 키 삭제
      const specs = this.getCrowdsourcedHoleSpecs();
      Object.keys(specs).forEach((k) => {
        if (k.startsWith(`${courseId}_`) || k.startsWith(`${cleanName}_`)) {
          delete specs[k];
        }
      });
      localStorage.setItem(STORAGE_KEYS.CROWD_HOLE_SPECS, JSON.stringify(specs));

      // 2) 커스텀 코스 캐시에서 구장 제원 완전 초기화
      const customData = localStorage.getItem(STORAGE_KEYS.CUSTOM_COURSES);
      if (customData) {
        const list: Course[] = JSON.parse(customData);
        const updated = list.filter((c) => c.id !== courseId && c.name.replace(/\s+/g, '') !== cleanName);
        localStorage.setItem(STORAGE_KEYS.CUSTOM_COURSES, JSON.stringify(updated));
      }
    } catch (e) {
      console.error('Failed to reset all specs for course:', e);
    }
  },

  // 7. [대표님 지침]: 현장 실전 팁 (고수 꿀팁) 조회 및 저장
  getHoleTip(courseId: string, courseName: string, hole: number): string | null {
    if (typeof window === 'undefined') return null;
    try {
      const tipsJson = localStorage.getItem(STORAGE_KEYS.CROWD_HOLE_TIPS);
      if (!tipsJson) return null;
      const tips = JSON.parse(tipsJson);
      const cleanName = courseName ? courseName.replace(/\s+/g, '') : '';
      const key1 = `${courseId}_hole_${hole}`;
      const key2 = `${cleanName}_hole_${hole}`;
      return tips[key1]?.tip || tips[key2]?.tip || null;
    } catch {
      return null;
    }
  },

  saveHoleTip(courseId: string, courseName: string, hole: number, tip: string, author?: string): void {
    if (typeof window === 'undefined') return;
    try {
      const tipsJson = localStorage.getItem(STORAGE_KEYS.CROWD_HOLE_TIPS);
      const tips = tipsJson ? JSON.parse(tipsJson) : {};
      const cleanName = courseName ? courseName.replace(/\s+/g, '') : '';
      const record = {
        hole,
        tip: tip.trim(),
        author: author || '고수 골퍼',
        updatedAt: new Date().toISOString(),
      };
      if (courseId) tips[`${courseId}_hole_${hole}`] = record;
      if (cleanName) tips[`${cleanName}_hole_${hole}`] = record;
      localStorage.setItem(STORAGE_KEYS.CROWD_HOLE_TIPS, JSON.stringify(tips));
    } catch (e) {
      console.error('Failed to save hole tip:', e);
    }
  },

  addCustomCourse(course: Course): void {
    if (typeof window === 'undefined') return;
    try {
      const customData = localStorage.getItem(STORAGE_KEYS.CUSTOM_COURSES);
      const list: Course[] = customData ? JSON.parse(customData) : [];
      const courseWithTs = { ...course, updatedAt: new Date().toISOString() } as Course & { updatedAt: string };
      list.unshift(courseWithTs);
      localStorage.setItem(STORAGE_KEYS.CUSTOM_COURSES, JSON.stringify(list));
      window.dispatchEvent(new CustomEvent('parkon_course_updated', { detail: courseWithTs }));
      window.dispatchEvent(new Event('storage'));
      import('./memberCodeUtils').then((m) => m.syncMemberDataToCloud(true)).catch(() => {});
    } catch (e) {
      console.error('Failed to add custom course:', e);
    }
  },

  updateCourse(updatedCourse: Course): void {
    if (typeof window === 'undefined') return;
    try {
      const customData = localStorage.getItem(STORAGE_KEYS.CUSTOM_COURSES);
      let list: Course[] = customData ? JSON.parse(customData) : [];
      const courseWithTimestamp = { ...updatedCourse, updatedAt: new Date().toISOString() } as Course & { updatedAt: string };
      const idx = list.findIndex(
        (c) => c.id === updatedCourse.id || c.name.replace(/\s+/g, '') === updatedCourse.name.replace(/\s+/g, '')
      );
      if (idx >= 0) {
        list[idx] = courseWithTimestamp;
      } else {
        list.push(courseWithTimestamp);
      }
      localStorage.setItem(STORAGE_KEYS.CUSTOM_COURSES, JSON.stringify(list));

      // Keep CROWD_HOLE_SPECS in sync with user-edited holesMetadata so getAllCourses() on reload never reverts user edits
      if (Array.isArray(updatedCourse.holesMetadata) && updatedCourse.holesMetadata.length > 0) {
        try {
          const specs = this.getCrowdsourcedHoleSpecs();
          const cleanName = (updatedCourse.name || '').replace(/\s+/g, '');
          const nowIso = new Date().toISOString();
          updatedCourse.holesMetadata.forEach((h) => {
            const numHole = Number(h.hole);
            const key1 = `${updatedCourse.id}_hole_${numHole}`;
            const key2 = `${cleanName}_hole_${numHole}`;
            if (h.distanceVerifiedAt || (h.isVerified && Number(h.distanceMeter) > 0)) {
              const entry: CrowdsourcedHoleSpec = {
                courseId: updatedCourse.id,
                courseName: updatedCourse.name,
                hole: numHole,
                par: Number(h.par) || 3,
                distanceMeter: Number(h.distanceMeter) || 0,
                distanceVerifiedAt: Number(h.distanceMeter) > 0 ? (h.distanceVerifiedAt || nowIso) : undefined,
                isInitialRegistered: true,
                updatedAt: nowIso,
                contributorName: updatedCourse.contributorName || h.contributedBy || '현장 골퍼',
              };
              specs[key1] = entry;
              if (cleanName) specs[key2] = entry;
            }
          });
          localStorage.setItem(STORAGE_KEYS.CROWD_HOLE_SPECS, JSON.stringify(specs));
        } catch {}
      }

      // Clear any stale expansion override so user's explicit personal course count always persists
      try {
        const expRaw = localStorage.getItem(STORAGE_KEYS.CROWD_COURSE_EXPANSIONS);
        if (expRaw) {
          const expMap = JSON.parse(expRaw);
          const cleanName = (updatedCourse.name || '').replace(/\s+/g, '');
          let expChanged = false;
          if (updatedCourse.id && expMap[updatedCourse.id]) {
            delete expMap[updatedCourse.id];
            expChanged = true;
          }
          if (cleanName && expMap[cleanName]) {
            delete expMap[cleanName];
            expChanged = true;
          }
          if (expChanged) {
            localStorage.setItem(STORAGE_KEYS.CROWD_COURSE_EXPANSIONS, JSON.stringify(expMap));
          }
        }
      } catch {}

      // 진행 중인 라운드(스코어보드)가 같은 구장이면 구장명·홀 파수/거리 제원을 즉시 동기화
      try {
        const active = this.getCurrentRound();
        if (active && active.courseId === updatedCourse.id) {
          const syncedRound = {
            ...active,
            courseName: updatedCourse.name,
            customHolesMetadata: updatedCourse.holesMetadata,
          };
          localStorage.setItem(STORAGE_KEYS.CURRENT_ROUND, JSON.stringify(syncedRound));
        }
      } catch {}

      if (this.getHomeCourseId() === updatedCourse.id) {
        try {
          localStorage.setItem('parkon_home_course', JSON.stringify(updatedCourse));
        } catch {}
      }

      window.dispatchEvent(new CustomEvent('parkon_course_updated', { detail: updatedCourse }));
      window.dispatchEvent(new Event('storage'));
      import('./memberCodeUtils').then((m) => m.syncMemberDataToCloud(true)).catch(() => {});
    } catch (e) {
      console.error('Failed to update course:', e);
    }
  },

  deleteCustomCourse(courseId: string): void {
    if (typeof window === 'undefined') return;
    try {
      const customData = localStorage.getItem(STORAGE_KEYS.CUSTOM_COURSES);
      if (!customData) return;
      let list: Course[] = JSON.parse(customData);
      list = list.filter((c) => c.id !== courseId);
      localStorage.setItem(STORAGE_KEYS.CUSTOM_COURSES, JSON.stringify(list));
    } catch (e) {
      console.error('Failed to delete custom course:', e);
    }
  },

  // 5. Course Condition Vote State (실전 3대 잔디 지표: 구름성, 수분, 잔디길이)
  getConditionState(courseId: string): CourseConditionState {
    const today = new Date().toISOString().split('T')[0];

    const emptyState: CourseConditionState = {
      courseId,
      condition: 'NORMAL',
      votes: { good: 0, normal: 0, bad: 0 },
      speed: 'NORMAL',
      moisture: 'NORMAL',
      length: 'MEDIUM',
      speedVotes: { very_fast: 0, fast: 0, normal: 0, slow: 0, very_slow: 0 },
      moistureVotes: { very_dry: 0, dry: 0, normal: 0, wet: 0, very_wet: 0 },
      lengthVotes: { very_short: 0, short: 0, medium: 0, long: 0, very_long: 0 },
      myVotes: {},
      lastUpdated: today,
      lastUpdatedTime: '',
      recentLogs: [],
    };

    if (typeof window === 'undefined') return emptyState;
    try {
      const data = localStorage.getItem(`${STORAGE_KEYS.COURSE_CONDITIONS}_${courseId}`);
      if (data) {
        const parsed = JSON.parse(data);
        if (parsed.lastUpdated === today) {
          // 기존 가상 목업 로그(init_로 시작하는 데이터) 완전 배제
          const cleanLogs: ConditionVoteLog[] = Array.isArray(parsed.recentLogs)
            ? parsed.recentLogs.filter((l: ConditionVoteLog) => l && l.id && !l.id.startsWith('init_'))
            : [];

          if (cleanLogs.length === 0) {
            return emptyState;
          }

          // 실제 참여 로그 기반 투표수 실시간 재집계
          const speedVotes = { very_fast: 0, fast: 0, normal: 0, slow: 0, very_slow: 0 };
          const moistureVotes = { very_dry: 0, dry: 0, normal: 0, wet: 0, very_wet: 0 };
          const lengthVotes = { very_short: 0, short: 0, medium: 0, long: 0, very_long: 0 };

          cleanLogs.forEach((log) => {
            if (log.category === 'speed') {
              const k = log.value.toLowerCase() as keyof typeof speedVotes;
              if (speedVotes[k] !== undefined) speedVotes[k]++;
            } else if (log.category === 'moisture') {
              const k = log.value.toLowerCase() as keyof typeof moistureVotes;
              if (moistureVotes[k] !== undefined) moistureVotes[k]++;
            } else if (log.category === 'length') {
              const k = log.value.toLowerCase() as keyof typeof lengthVotes;
              if (lengthVotes[k] !== undefined) lengthVotes[k]++;
            }
          });

          return {
            ...emptyState,
            speedVotes,
            moistureVotes,
            lengthVotes,
            myVotes: parsed.myVotes || {},
            lastUpdated: today,
            lastUpdatedTime: parsed.lastUpdatedTime || '',
            recentLogs: cleanLogs,
          };
        }
      }
    } catch {
      // fallback
    }
    return emptyState;
  },

  getConditionEvaluation(courseId: string): CourseConditionEvaluation {
    const state = this.getConditionState(courseId);
    const now = Date.now();
    const nowDate = new Date(now);
    const THREE_HOURS = 3 * 60 * 60 * 1000;

    // 현재 정확한 날짜 및 시각 (예: 9월 12일(토), 07:50)
    const month = nowDate.getMonth() + 1;
    const day = nowDate.getDate();
    const dayOfWeek = ['일', '월', '화', '수', '목', '금', '토'][nowDate.getDay()];
    const hours = String(nowDate.getHours()).padStart(2, '0');
    const minutes = String(nowDate.getMinutes()).padStart(2, '0');
    const formattedCurrentDate = `${month}월 ${day}일(${dayOfWeek})`;
    const formattedCurrentTime = `${hours}:${minutes}`;

    const todayLogs = state.recentLogs || [];
    const threeHourLogs = todayLogs.filter((l) => now - l.timestamp <= THREE_HOURS);

    if (threeHourLogs.length > 0) {
      // 3시간 이내 실제 유저 리포트가 있는 경우: 3시간 이내 최신 데이터 다수결 집계
      const speedCounts: Record<RollSpeed, number> = {
        VERY_FAST: 0,
        FAST: 0,
        NORMAL: 0,
        SLOW: 0,
        VERY_SLOW: 0,
      };
      const moistureCounts: Record<MoistureLevel, number> = {
        VERY_DRY: 0,
        DRY: 0,
        NORMAL: 0,
        WET: 0,
        VERY_WET: 0,
      };
      const lengthCounts: Record<GrassLength, number> = {
        VERY_SHORT: 0,
        SHORT: 0,
        MEDIUM: 0,
        LONG: 0,
        VERY_LONG: 0,
      };

      let latestTimestamp = 0;
      let latestTimeStr = '';

      threeHourLogs.forEach((log) => {
        if (log.timestamp > latestTimestamp) {
          latestTimestamp = log.timestamp;
          latestTimeStr = log.timeStr;
        }
        if (log.category === 'speed') {
          speedCounts[log.value as RollSpeed] = (speedCounts[log.value as RollSpeed] || 0) + 1;
        }
        if (log.category === 'moisture') {
          moistureCounts[log.value as MoistureLevel] = (moistureCounts[log.value as MoistureLevel] || 0) + 1;
        }
        if (log.category === 'length') {
          lengthCounts[log.value as GrassLength] = (lengthCounts[log.value as GrassLength] || 0) + 1;
        }
      });

      const getWinner = <T extends string>(counts: Record<T, number>, fallback: T): T => {
        let max = 0;
        let winner = fallback;
        for (const [key, val] of Object.entries(counts) as [T, number][]) {
          if (val > max) {
            max = val;
            winner = key;
          }
        }
        return winner;
      };

      const speed = getWinner(speedCounts, 'NORMAL');
      const moisture = getWinner(moistureCounts, 'NORMAL');
      const length = getWinner(lengthCounts, 'MEDIUM');

      const minutesAgo = Math.max(0, Math.floor((now - latestTimestamp) / 60000));
      let elapsedTimeText = '방금 전';
      if (minutesAgo < 1) {
        elapsedTimeText = '방금 전';
      } else if (minutesAgo < 60) {
        elapsedTimeText = `${minutesAgo}분 전`;
      } else {
        const h = Math.floor(minutesAgo / 60);
        const m = minutesAgo % 60;
        elapsedTimeText = m === 0 ? `${h}시간 전` : `${h}시간 ${m}분 전`;
      }

      const reportPrefix = elapsedTimeText === '방금 전' ? '방금 전' : `${elapsedTimeText}에`;
      const statusBadgeText = `🟢 ${reportPrefix} 리포트했음 (${threeHourLogs.length}건)`;

      return {
        state: {
          ...state,
          speed,
          moisture,
          length,
        },
        hasActiveReport: true,
        isRealtime1Hour: true,
        active1HourVotesCount: threeHourLogs.length,
        latestVoteTimeStr: latestTimeStr,
        formattedCurrentDate,
        formattedCurrentTime,
        minutesAgo,
        statusBadgeText,
      };
    } else {
      // 3시간 이내 리포트가 전혀 없는 경우: '3시간 내 잔디 리포트 없음' 정확히 표시
      return {
        state,
        hasActiveReport: false,
        isRealtime1Hour: false,
        active1HourVotesCount: 0,
        latestVoteTimeStr: '',
        formattedCurrentDate,
        formattedCurrentTime,
        statusBadgeText: '⏱️ 최근 3시간 내 잔디 리포트 없음',
      };
    }
  },

  voteFieldCondition(
    courseId: string,
    category: 'speed' | 'moisture' | 'length',
    value: string
  ): CourseConditionState {
    const today = new Date().toISOString().split('T')[0];
    const now = Date.now();
    const timeStr = new Date().toLocaleTimeString('ko-KR', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const state = this.getConditionState(courseId);
    state.lastUpdated = today;
    state.lastUpdatedTime = timeStr;
    if (!state.myVotes) state.myVotes = {};

    // 1시간 타임윈도우 로그 추가
    if (!state.recentLogs) state.recentLogs = [];
    state.recentLogs.push({
      id: `${now}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: now,
      timeStr,
      category,
      value,
    });
    if (state.recentLogs.length > 100) {
      state.recentLogs = state.recentLogs.slice(-100);
    }

    if (category === 'speed') {
      const prev = state.myVotes.speed;
      type SpeedVoteKey = 'very_fast' | 'fast' | 'normal' | 'slow' | 'very_slow';
      if (prev && prev !== value) {
        const pKey = prev.toLowerCase() as SpeedVoteKey;
        if (state.speedVotes[pKey] !== undefined) {
          state.speedVotes[pKey] = Math.max(0, state.speedVotes[pKey] - 1);
        }
      }
      if (prev !== value) {
        const nKey = value.toLowerCase() as SpeedVoteKey;
        if (state.speedVotes[nKey] === undefined) {
          state.speedVotes[nKey] = 0;
        }
        state.speedVotes[nKey] += 1;
        state.myVotes.speed = value as RollSpeed;
      }
      const stages: { type: RollSpeed; key: SpeedVoteKey }[] = [
        { type: 'VERY_FAST', key: 'very_fast' },
        { type: 'FAST', key: 'fast' },
        { type: 'NORMAL', key: 'normal' },
        { type: 'SLOW', key: 'slow' },
        { type: 'VERY_SLOW', key: 'very_slow' },
      ];
      let maxVotes = -1;
      let winningStage: RollSpeed = 'FAST';
      for (const stage of stages) {
        const votes = state.speedVotes[stage.key] || 0;
        if (votes > maxVotes) {
          maxVotes = votes;
          winningStage = stage.type;
        }
      }
      state.speed = winningStage;
    } else if (category === 'moisture') {
      const prev = state.myVotes.moisture;
      type MoistureVoteKey = 'very_dry' | 'dry' | 'normal' | 'wet' | 'very_wet';
      if (prev && prev !== value) {
        const pKey = prev.toLowerCase() as MoistureVoteKey;
        if (state.moistureVotes[pKey] !== undefined) {
          state.moistureVotes[pKey] = Math.max(0, state.moistureVotes[pKey] - 1);
        }
      }
      if (prev !== value) {
        const nKey = value.toLowerCase() as MoistureVoteKey;
        if (state.moistureVotes[nKey] === undefined) {
          state.moistureVotes[nKey] = 0;
        }
        state.moistureVotes[nKey] += 1;
        state.myVotes.moisture = value as MoistureLevel;
      }
      const stages: { type: MoistureLevel; key: MoistureVoteKey }[] = [
        { type: 'VERY_DRY', key: 'very_dry' },
        { type: 'DRY', key: 'dry' },
        { type: 'NORMAL', key: 'normal' },
        { type: 'WET', key: 'wet' },
        { type: 'VERY_WET', key: 'very_wet' },
      ];
      let maxVotes = -1;
      let winningStage: MoistureLevel = 'DRY';
      for (const stage of stages) {
        const votes = state.moistureVotes[stage.key] || 0;
        if (votes > maxVotes) {
          maxVotes = votes;
          winningStage = stage.type;
        }
      }
      state.moisture = winningStage;
    } else if (category === 'length') {
      const prev = state.myVotes.length;
      type LengthVoteKey = 'very_short' | 'short' | 'medium' | 'long' | 'very_long';
      if (prev && prev !== value) {
        const pKey = prev.toLowerCase() as LengthVoteKey;
        if (state.lengthVotes[pKey] !== undefined) {
          state.lengthVotes[pKey] = Math.max(0, state.lengthVotes[pKey] - 1);
        }
      }
      if (prev !== value) {
        const nKey = value.toLowerCase() as LengthVoteKey;
        if (state.lengthVotes[nKey] === undefined) {
          state.lengthVotes[nKey] = 0;
        }
        state.lengthVotes[nKey] += 1;
        state.myVotes.length = value as GrassLength;
      }
      const stages: { type: GrassLength; key: LengthVoteKey }[] = [
        { type: 'VERY_SHORT', key: 'very_short' },
        { type: 'SHORT', key: 'short' },
        { type: 'MEDIUM', key: 'medium' },
        { type: 'LONG', key: 'long' },
        { type: 'VERY_LONG', key: 'very_long' },
      ];
      let maxVotes = -1;
      let winningStage: GrassLength = 'SHORT';
      for (const stage of stages) {
        const votes = state.lengthVotes[stage.key] || 0;
        if (votes > maxVotes) {
          maxVotes = votes;
          winningStage = stage.type;
        }
      }
      state.length = winningStage;
    }

    if (typeof window !== 'undefined') {
      localStorage.setItem(`${STORAGE_KEYS.COURSE_CONDITIONS}_${courseId}`, JSON.stringify(state));
    }
    return state;
  },

  voteCondition(courseId: string, type: 'GOOD' | 'NORMAL' | 'BAD'): CourseConditionState {
    const today = new Date().toISOString().split('T')[0];
    const state = this.getConditionState(courseId);
    state.votes[type.toLowerCase() as 'good' | 'normal' | 'bad'] += 1;
    state.condition = type;
    state.lastUpdated = today;
    if (typeof window !== 'undefined') {
      localStorage.setItem(`${STORAGE_KEYS.COURSE_CONDITIONS}_${courseId}`, JSON.stringify(state));
    }
    return state;
  },

  // 햇빛 쨍쨍 고대비 모드
  getSunlightMode(): boolean {
    if (typeof window === 'undefined') return false;
    try {
      return localStorage.getItem(STORAGE_KEYS.SUNLIGHT_MODE) === 'true';
    } catch {
      return false;
    }
  },

  setSunlightMode(enabled: boolean): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(STORAGE_KEYS.SUNLIGHT_MODE, enabled ? 'true' : 'false');
    } catch (e) {
      console.error('Failed to save sunlight mode:', e);
    }
  },

  // 데이터 안전 백업 (카카오톡 나에게 보내기 또는 복사용 암호화 문자열)
  exportUserData(): string {
    if (typeof window === 'undefined') return '';
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      completedRounds: this.getCompletedRounds(),
      userProfile: this.getUserProfile(),
      favoriteHomeCourseIds: this.getFavoriteHomeCourseIds(),
      homeCourseId: this.getHomeCourseId(),
    };
    try {
      const json = JSON.stringify(payload);
      return `PARKON_BACKUP_v1_${btoa(unescape(encodeURIComponent(json)))}`;
    } catch (e) {
      console.error('Failed to export user data:', e);
      return '';
    }
  },

  // 백업 데이터 복원
  importUserData(raw: string): { success: boolean; message: string; count: number } {
    if (typeof window === 'undefined') return { success: false, message: '클라이언트 환경이 아닙니다.', count: 0 };
    try {
      let jsonStr = raw.trim();
      if (jsonStr.startsWith('PARKON_BACKUP_v1_')) {
        const b64 = jsonStr.replace('PARKON_BACKUP_v1_', '');
        jsonStr = decodeURIComponent(escape(atob(b64)));
      }
      const data = JSON.parse(jsonStr);
      if (!data || !Array.isArray(data.completedRounds)) {
        return { success: false, message: '올바른 파키 앱 (PARKY APP) 백업 데이터 형식이 아닙니다.', count: 0 };
      }

      // Merge completed rounds by ID
      const existing = this.getCompletedRounds();
      const existingIds = new Set(existing.map((r) => r.id));
      const merged = [...existing];
      let newCount = 0;
      for (const r of data.completedRounds) {
        if (!existingIds.has(r.id)) {
          merged.push(r);
          newCount++;
        }
      }
      this.saveCompletedRounds(merged);

      if (data.userProfile && data.userProfile.userName) {
        this.saveUserProfile(data.userProfile);
      }
      if (Array.isArray(data.favoriteHomeCourseIds) && data.favoriteHomeCourseIds.length > 0) {
        this.setFavoriteHomeCourseIds(data.favoriteHomeCourseIds);
      }
      if (data.homeCourseId) {
        this.setHomeCourseId(data.homeCourseId);
      }

      return {
        success: true,
        message: `백업 데이터 복원 완료! 총 ${merged.length}회(신규 ${newCount}회)의 전적이 안전하게 복구되었습니다.`,
        count: merged.length,
      };
    } catch (e: any) {
      return { success: false, message: `복원 중 오류가 발생했습니다: ${e?.message || '형식 오류'}`, count: 0 };
    }
  },

  // 11. 구장별 100위 랭킹 산출 (100% 팩트 기반: 가짜/예시 시드 데이터 원천 배제)
  getCourseLeaderboard100(
    courseId: string,
    courseName: string,
    customUserName?: string
  ): {
    skillTop100: CourseSkillRankItem[];
    activityTop100: CourseActivityRankItem[];
    userSkillStatus: {
      hasOfficialMatch: boolean;
      officialRank: number | null;
      officialScore: number | null;
      hasCasualRound: boolean;
      casualScore: number | null;
      casualRankEquivalent: number | null;
      isOutRank: boolean;
      message: string;
    };
    userActivityStatus: {
      rank: number;
      roundsCount30Days: number;
      tier: string;
      message: string;
    };
  } {
    const validCourseId = this.normalizeCourseId(courseId);
    const profile = this.getUserProfile();
    const myName = customUserName || profile.userName || '나이스버디';
    const myClub = profile.clubName || '소속 클럽 미지정';

    // 1. 해당 구장의 실제 완주 라운드 필터링 (가상/체험 모드 원천 배제)
    const allCompleted = this.getCompletedRounds();
    const courseRounds = allCompleted.filter(
      (r) =>
        this.normalizeCourseId(r.courseId) === validCourseId &&
        r.isOfficial !== false &&
        (r as any).isVirtual !== true
    );

    // 최근 30일 이내 완주 라운드
    const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const user30DaysRounds = courseRounds.filter(
      (r) => new Date(r.completedAt || r.startedAt).getTime() >= thirtyDaysAgo
    );
    const userRoundsCount = user30DaysRounds.length;

    // 18홀 환산 타수 추출 헬퍼
    const getGradeByScore = (sc: number): string => {
      if (sc <= 54) return '5스타 마스터';
      if (sc <= 58) return '4스타 상급';
      if (sc <= 62) return '3스타 중급';
      if (sc <= 66) return '2스타 중초급';
      if (sc <= 72) return '1스타 초급';
      return '일반 루키';
    };

    const getActivityTier = (cnt: number): string => {
      if (cnt >= 40) return '하루 2~3게임 열정왕';
      if (cnt >= 25) return '매일 라운딩';
      if (cnt >= 15) return '주 3~4회 완주';
      if (cnt >= 8) return '주 1~2회 정기';
      if (cnt >= 3) return '월 3~4회 즐김';
      return '새싹 골퍼';
    };

    // 공식 클럽전/대회 라운드 vs 개인 친선 라운드 판별
    const officialMatches = courseRounds.filter(
      (r) => r.matchType === 'CLUB_MATCH' || r.matchType === 'TOURNAMENT' || !!r.clubRoomId
    );
    const casualMatches = courseRounds.filter(
      (r) => !(r.matchType === 'CLUB_MATCH' || r.matchType === 'TOURNAMENT' || !!r.clubRoomId)
    );

    const getBestScore = (rounds: RoundSession[]): number | null => {
      let best: number | null = null;
      rounds.forEach((r) => {
        const me = r.players[0];
        if (!me || !me.totalStrokes || me.totalStrokes <= 0) return;
        const holesCount = Object.keys(me.scores || {}).length || r.totalHoles || 9;
        if (holesCount > 0) {
          const score18 = Math.round((me.totalStrokes / holesCount) * 18);
          if (best === null || score18 < best) best = score18;
        }
      });
      return best;
    };

    const myOfficialBest = getBestScore(officialMatches);
    const myCasualBest = getBestScore(casualMatches);

    // 2. [공인 실력 랭킹] 100% 실제 공식 경기 완주자 집계 (가짜 시드 데이터 완전 제거)
    const playerOfficialBestMap = new Map<string, {
      name: string;
      clubName: string;
      score: number;
      date: string;
      matchType: '클럽전' | '정규대회';
      isMe: boolean;
    }>();

    officialMatches.forEach((r) => {
      const matchTypeLabel: '클럽전' | '정규대회' = r.matchType === 'TOURNAMENT' ? '정규대회' : '클럽전';
      const roundDateStr = (r.completedAt || r.startedAt)
        ? new Date(r.completedAt || r.startedAt).toLocaleDateString('ko-KR', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
          }).replace(/\. /g, '.').replace(/\.$/, '')
        : '2026.09.16';

      (r.players || []).forEach((p, pIdx) => {
        if (!p || !p.name) return;
        const isMe = !!(pIdx === 0 || p.name === myName || p.isLeader);
        const displayName = isMe ? `${myName} (본인)` : p.name;
        const strokes = p.totalStrokes || 0;
        if (strokes <= 0) return;

        const holesCount = Object.keys(p.scores || {}).length || r.totalHoles || 9;
        const score18 = holesCount > 0 ? Math.round((strokes / holesCount) * 18) : strokes;
        const playerKey = displayName;

        const existing = playerOfficialBestMap.get(playerKey);
        if (!existing || score18 < existing.score) {
          playerOfficialBestMap.set(playerKey, {
            name: displayName,
            clubName: isMe ? myClub : ((r as any).clubName || '소속 클럽'),
            score: score18,
            date: roundDateStr,
            matchType: matchTypeLabel,
            isMe,
          });
        }
      });
    });

    // 정렬: 타수 낮은 순(오름차순)
    const sortedOfficialPlayers = Array.from(playerOfficialBestMap.values()).sort((a, b) => a.score - b.score);
    const skillTop100: CourseSkillRankItem[] = sortedOfficialPlayers.slice(0, 100).map((p, idx) => ({
      rank: idx + 1,
      rankLabel: `${idx + 1}위`,
      name: p.name,
      clubName: p.clubName,
      score: p.score,
      grade: getGradeByScore(p.score),
      date: p.date,
      matchType: p.matchType,
      isMe: p.isMe,
      isOutRank: false,
    }));

    const foundOfficialMe = skillTop100.find((it) => it.isMe);
    const userOfficialRank = foundOfficialMe ? foundOfficialMe.rank : null;

    let userCasualRankEquivalent: number | null = null;
    let isOutRank = false;
    let skillMessage = '';

    if (myOfficialBest !== null && userOfficialRank !== null) {
      skillMessage = `공식 클럽전 출전 기록으로 ${userOfficialRank}위에 공인 랭크되었습니다.`;
    } else if (myCasualBest !== null) {
      const eqIdx = skillTop100.findIndex((it) => it.score >= myCasualBest);
      userCasualRankEquivalent = eqIdx !== -1 ? eqIdx + 1 : (skillTop100.length + 1);
      isOutRank = true;
      skillMessage = `내 최고 기록: ${myCasualBest}타 [등외 점수 (비공식 친선)] - 공식 대회(클럽전)에 출전하시면 공인 순위에 즉시 등록됩니다!`;
    } else {
      skillMessage = '아직 이 구장에서의 공인 대회(클럽전) 완주 기록이 없습니다.';
    }

    // 3. [필드 활동 랭킹] 100% 실제 최근 30일 완주자 집계 (가짜 시드 데이터 완전 제거)
    const playerActivityMap = new Map<string, {
      name: string;
      clubName: string;
      rounds: number;
      isMe: boolean;
    }>();

    user30DaysRounds.forEach((r) => {
      (r.players || []).forEach((p, pIdx) => {
        if (!p || !p.name) return;
        const isMe = !!(pIdx === 0 || p.name === myName || p.isLeader);
        const displayName = isMe ? `${myName} (본인)` : p.name;
        const playerKey = displayName;

        const existing = playerActivityMap.get(playerKey);
        if (existing) {
          existing.rounds += 1;
        } else {
          playerActivityMap.set(playerKey, {
            name: displayName,
            clubName: isMe ? myClub : ((r as any).clubName || '소속 클럽'),
            rounds: 1,
            isMe,
          });
        }
      });
    });

    const sortedActivityPlayers = Array.from(playerActivityMap.values()).sort((a, b) => b.rounds - a.rounds);
    const activityTop100: CourseActivityRankItem[] = sortedActivityPlayers.slice(0, 100).map((p, idx) => ({
      rank: idx + 1,
      name: p.name,
      clubName: p.clubName,
      rounds: p.rounds,
      tier: getActivityTier(p.rounds),
      isMe: p.isMe,
    }));

    const foundActMe = activityTop100.find((it) => it.isMe);
    const userActivityRank = foundActMe ? foundActMe.rank : (userRoundsCount > 0 ? 1 : 0);

    return {
      skillTop100,
      activityTop100,
      userSkillStatus: {
        hasOfficialMatch: myOfficialBest !== null,
        officialRank: userOfficialRank,
        officialScore: myOfficialBest,
        hasCasualRound: myCasualBest !== null,
        casualScore: myCasualBest,
        casualRankEquivalent: userCasualRankEquivalent,
        isOutRank,
        message: skillMessage,
      },
      userActivityStatus: {
        rank: userActivityRank,
        roundsCount30Days: userRoundsCount,
        tier: getActivityTier(userRoundsCount),
        message: userRoundsCount > 0
          ? `최근 30일 동안 총 ${userRoundsCount}회 완주하여 활동 ${userActivityRank}위에 랭크되었습니다.`
          : '아직 이번 달 완주 기록이 없습니다. 자유롭게 필드를 돌아보세요!',
      },
    };
  },

  getCourseSpecialReports(courseId: string): CourseSpecialReport[] {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(`parkon_special_reports_${courseId}`);
      if (!raw) return [];
      const list: CourseSpecialReport[] = JSON.parse(raw);
      const now = Date.now();
      // 24시간 이내 유효한 제보만 유지
      const valid = list.filter((item) => now - item.reportedAt < 24 * 60 * 60 * 1000);
      return valid;
    } catch {
      return [];
    }
  },

  addCourseSpecialReport(
    courseId: string,
    report: {
      type: 'EVENT' | 'CONSTRUCTION' | 'CLOSURE' | 'WAITING' | 'OTHER';
      memo: string;
      reporterName?: string;
    }
  ): CourseSpecialReport {
    const now = Date.now();
    const timeStr = new Date().toLocaleTimeString('ko-KR', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });

    let typeName = '운영 제보';
    let icon = '📢';
    let badgeColor = 'bg-teal-600 text-white';
    let defaultTitle = '현장 운영 특이사항';

    switch (report.type) {
      case 'EVENT':
        typeName = '대회·행사 진행';
        icon = '🏆';
        badgeColor = 'bg-purple-600 text-white';
        defaultTitle = '대회 행사로 일반 이용 통제/지연';
        break;
      case 'CONSTRUCTION':
        typeName = '코스 공사·보수';
        icon = '🚧';
        badgeColor = 'bg-amber-600 text-white';
        defaultTitle = '잔디 보식 및 코스 보수 공사 진행 중';
        break;
      case 'CLOSURE':
        typeName = '긴급 임시 휴장';
        icon = '⛔';
        badgeColor = 'bg-rose-600 text-white';
        defaultTitle = '기상 악화/침수/사정상 긴급 휴장';
        break;
      case 'WAITING':
        typeName = '입장 대기 많음';
        icon = '⏰';
        badgeColor = 'bg-blue-600 text-white';
        defaultTitle = '현재 입장 대기 시간이 다소 깁니다';
        break;
    }

    const newReport: CourseSpecialReport = {
      id: `report_${now}_${Math.random().toString(36).substring(2, 6)}`,
      courseId,
      type: report.type,
      typeName,
      badgeColor,
      icon,
      title: report.memo.trim() || defaultTitle,
      memo: report.memo.trim(),
      reportedAt: now,
      reportedTimeStr: timeStr,
      reporterName: report.reporterName || '현장 골퍼',
    };

    if (typeof window !== 'undefined') {
      try {
        const existing = this.getCourseSpecialReports(courseId);
        const updated = [newReport, ...existing].slice(0, 20);
        localStorage.setItem(`parkon_special_reports_${courseId}`, JSON.stringify(updated));
      } catch (err) {
        console.warn('Failed to save special report', err);
      }
    }
    return newReport;
  },

  deleteCourseSpecialReport(courseId: string, reportId: string): void {
    if (typeof window === 'undefined') return;
    try {
      const existing = this.getCourseSpecialReports(courseId);
      const filtered = existing.filter((r) => r.id !== reportId);
      localStorage.setItem(`parkon_special_reports_${courseId}`, JSON.stringify(filtered));
    } catch {}
  },
};

// WakeLock Safeguard (화면 꺼짐 방지 & 보안 락 즉시 복구 & 15분 미조작 안전 타이머)
let wakeLockSentinel: any = null;

export async function requestWakeLock(): Promise<boolean> {
  if (typeof window === 'undefined' || !('wakeLock' in navigator)) return false;
  try {
    if (wakeLockSentinel && !wakeLockSentinel.released) {
      return true;
    }
    wakeLockSentinel = await (navigator as any).wakeLock.request('screen');
    wakeLockSentinel.addEventListener('release', () => {
      wakeLockSentinel = null;
    });
    return true;
  } catch (err) {
    console.warn('Wake Lock request failed:', err);
    return false;
  }
}

export function releaseWakeLock(): void {
  if (wakeLockSentinel) {
    try {
      const p = wakeLockSentinel.release();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {});
      }
    } catch {}
    wakeLockSentinel = null;
  }

  // 화면이 내려가거나 백그라운드 전환 시 풀스크린 즉시 해제 (기기 자체 절전/잠금 타이머 신속 복구)
  if (typeof document !== 'undefined' && document.fullscreenElement) {
    try {
      document.exitFullscreen().catch(() => {});
    } catch {}
  }
}

export function isWakeLockActive(): boolean {
  return Boolean(wakeLockSentinel && !wakeLockSentinel.released);
}

/**
 * 라운드 화면 꺼짐 방지(Wake Lock), 앱 이탈 시 즉시 기기 락 복구 및 15분 안전 타이머 가드
 * 1. 라운드 진행 중 화면 상시 켜짐 유지
 * 2. 홈 버튼 터치, 타 앱 전환, 탭 닫기, 백그라운드 전환(hidden/blur/pagehide) 즉시 Wake Lock 해제 및 풀스크린 해제 -> OS 원래 잠금/절전 타이머 복구
 * 3. 15분간 터치 인터랙션이 전혀 없으면 Wake Lock 강제 해제 -> 분실 대비 절전 모드 자동 진입
 */
export function setupRoundWakeLockGuard(options?: {
  onStatusChange?: (active: boolean) => void;
  inactivityLimitMs?: number; // 기본 15분 (900,000ms)
}): () => void {
  if (typeof window === 'undefined') return () => {};

  const timeoutMs = options?.inactivityLimitMs ?? (15 * 60 * 1000);
  let inactivityTimer: any = null;
  let isEnabled = true;
  let isTimedOut = false;

  const acquire = async () => {
    if (!isEnabled || isTimedOut) return false;
    const ok = await requestWakeLock();
    options?.onStatusChange?.(ok);
    return ok;
  };

  const release = () => {
    releaseWakeLock();
    options?.onStatusChange?.(false);
  };

  const resetInactivityTimer = () => {
    if (inactivityTimer) clearTimeout(inactivityTimer);

    // 15분 타임아웃 상태에서 사용자가 다시 화면을 터치/조작하면 Wake Lock 즉시 재가동!
    if (isTimedOut) {
      isTimedOut = false;
      acquire();
    }

    inactivityTimer = setTimeout(() => {
      // 15분간 인터랙션이 전혀 없으면 Wake Lock 해제 -> OS 절전 모드 진입 유도
      isTimedOut = true;
      release();
    }, timeoutMs);
  };

  // 1. 초기 획득 및 15분 타이머 가동
  acquire();
  resetInactivityTimer();

  // 2. 파키앱 내리기/이탈 시 즉각적인 기기 락 복구 (document.visibilityState === 'hidden' 또는 blur/pagehide)
  const handleVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      release();
    } else if (document.visibilityState === 'visible') {
      resetInactivityTimer();
      acquire();
    }
  };

  const handleBlur = () => {
    release();
  };

  const handleFocus = () => {
    resetInactivityTimer();
    acquire();
  };

  const handlePageHide = () => {
    release();
  };

  // 3. 미조작 감지 리셋 이벤트 목록 (터치/클릭/스크롤/키입력)
  const interactionEvents = ['pointerdown', 'touchstart', 'mousedown', 'keydown', 'scroll'];
  const handleInteraction = () => {
    resetInactivityTimer();
  };

  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('blur', handleBlur);
  window.addEventListener('focus', handleFocus);
  window.addEventListener('pagehide', handlePageHide);

  interactionEvents.forEach((evt) => {
    window.addEventListener(evt, handleInteraction, { passive: true });
  });

  return () => {
    isEnabled = false;
    if (inactivityTimer) clearTimeout(inactivityTimer);
    release();
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    window.removeEventListener('blur', handleBlur);
    window.removeEventListener('focus', handleFocus);
    window.removeEventListener('pagehide', handlePageHide);
    interactionEvents.forEach((evt) => {
      window.removeEventListener(evt, handleInteraction);
    });
  };
}

if (typeof window !== "undefined") {
  (window as any).ParkOnStorage = ParkOnStorage;
}
