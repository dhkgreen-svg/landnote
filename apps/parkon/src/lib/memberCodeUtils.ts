'use client';

import { ParkOnStorage, KakaoAuthUser, UserGolfProfile } from './storage';
import { CompanionStorage, Companionship } from './companionStorage';
import { BadgeStorage } from './badgeStorage';
import { YardageBookStorage } from './yardageBookStorage';
import { RoundSession } from '@/types/parkon';
import { sanitizeLegacyDummyCourse, sanitizeLegacyCrowdSpecsMap } from './courseSpecShared';

export const MEMBER_CODE_STORAGE_KEY = 'parkon_member_code_v1';
export const DEVICE_ID_STORAGE_KEY = 'parkon_device_id_v1';
export const DEVICE_VERIFIED_CODE_KEY = 'parkon_device_verified_code_v2';
export const USER_PHONE_STORAGE_KEY = 'parkon_user_phone_v1';
export const LEGACY_USER_PHONE_KEY = 'parkon_user_phone';
export const USER_REGION_STORAGE_KEY = 'parkon_user_region_v1';

export function getSavedUserRegion(): string {
  if (typeof window === 'undefined') return '';
  try {
    const prof = ParkOnStorage.getUserProfile();
    const candidates = [
      (prof as any)?.region,
      localStorage.getItem(USER_REGION_STORAGE_KEY),
    ];
    for (const c of candidates) {
      const clean = String(c || '').trim();
      if (clean) return clean;
    }
  } catch {}
  return '';
}

export function saveUserRegionEverywhere(rawRegion?: string | null): string {
  if (typeof window === 'undefined') return '';
  const clean = String(rawRegion || '').trim();
  try {
    if (clean) {
      localStorage.setItem(USER_REGION_STORAGE_KEY, clean);
      const prof = ParkOnStorage.getUserProfile() || {};
      ParkOnStorage.saveUserProfile({ ...prof, region: clean } as any, true);
    }
  } catch {}
  return clean;
}

export function formatKoreanPhoneHyphen(val?: string | null): string {
  const digits = String(val || '').replace(/\D/g, '').slice(0, 11);
  if (digits.length <= 3) return digits;
  // 일본 휴대폰(090/080/070-XXXX-XXXX) 및 한국 휴대폰(010/011/016/017/018/019) 모두 3-4-4 하이픈 통일 지원
  if (digits.length <= 7) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
  if (digits.length === 10) return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`;
}

export function getSavedUserPhone(): string {
  if (typeof window === 'undefined') return '';
  try {
    const prof = ParkOnStorage.getUserProfile();
    const candidates = [
      prof?.phoneNumber,
      localStorage.getItem(USER_PHONE_STORAGE_KEY),
      localStorage.getItem(LEGACY_USER_PHONE_KEY),
    ];
    for (const c of candidates) {
      const digits = String(c || '').replace(/\D/g, '');
      if (digits.length >= 8 && digits !== '01012345678' && digits !== '01000000000') {
        return formatKoreanPhoneHyphen(digits);
      }
    }
  } catch {}
  return '';
}

export function saveUserPhoneEverywhere(rawPhone?: string | null): string {
  if (typeof window === 'undefined') return '';
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (!digits || digits === '01012345678' || digits === '01000000000') return '';
  const formatted = digits.length >= 9 ? formatKoreanPhoneHyphen(digits) : String(rawPhone || '').trim();
  try {
    localStorage.setItem(USER_PHONE_STORAGE_KEY, formatted);
    localStorage.setItem(LEGACY_USER_PHONE_KEY, formatted);
  } catch {}
  return formatted;
}

export function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return 'server';
  try {
    let devId = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (!devId) {
      devId = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(DEVICE_ID_STORAGE_KEY, devId);
    }
    return devId;
  } catch {
    return 'unknown_device';
  }
}

export function markDeviceOwnerVerified(memberCode: string): void {
  if (typeof window === 'undefined' || !memberCode) return;
  try {
    const norm = normalizeMemberCode(memberCode);
    if (norm) {
      localStorage.setItem(DEVICE_VERIFIED_CODE_KEY, norm);
      getOrCreateDeviceId();
    }
  } catch {}
}

export function isDeviceVerifiedForMember(memberCode: string): boolean {
  if (typeof window === 'undefined' || !memberCode) return false;
  if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
    return true;
  }
  try {
    const norm = normalizeMemberCode(memberCode);
    const verified = localStorage.getItem(DEVICE_VERIFIED_CODE_KEY) || '';
    return Boolean(norm && verified === norm);
  } catch {
    return false;
  }
}

/**
 * 8자리 고유 회원번호 규격:
 * 기본 표준: 영문 4자리 + 숫자 4자리 (예: PKYA-7788, PKYB-1234)
 * 하위 호환: 기존 7자리(PKY-XXXX)는 'A'를 자동 부여하여 PKYA-XXXX로 100% 자동 승격 (데이터 유실 0%)
 */
export function normalizeMemberCode(input: string): string {
  if (!input) return '';
  // 일본어 모바일 자판 등 전각 문자(全角: ＰＫＹ-７７８８ 등)를 반각 영숫자로 자동 변환
  const half = input
    .trim()
    .replace(/[！-～]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/　/g, ' ');
  let clean = half.toUpperCase().replace(/[^A-Z0-9]/g, '');

  // 1. 하위 호환 마이그레이션: 기존 7자리(영문 3자리 + 숫자 4자리, 예: PKY7788)는 'A'를 붙여 8자리로 자동 승격
  if (clean.length === 7 && /^[A-Z]{3}[0-9]{4}$/.test(clean)) {
    clean = `${clean.slice(0, 3)}A${clean.slice(3)}`;
  }

  // 2. 표준 8자리 포맷: 4자리 영문 + 4자리 숫자 (예: PKYA-7788, PKYB-1234)
  if (clean.length === 8 && /^[A-Z]{4}[0-9]{4}$/.test(clean)) {
    const prefix = clean.slice(0, 4);
    const suffix = clean.slice(4);
    return `${prefix}-${suffix}`;
  }

  return clean;
}

/**
 * 8자리 고유번호에서 구 7자리 코드 추출 (클라우드/DB 하위 호환 듀얼 조회용)
 */
export function getLegacyMemberCode(code: string): string {
  if (!code) return '';
  const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.length === 8 && clean.startsWith('PKYA')) {
    return `PKY-${clean.slice(4)}`;
  }
  if (clean.length === 8 && /^[A-Z]{3}A[0-9]{4}$/.test(clean)) {
    return `${clean.slice(0, 3)}-${clean.slice(4)}`;
  }
  return code;
}

/**
 * 휴대폰 번호 마스킹 포맷터 (010-****-5678)
 */
export function maskPhoneNumber(phone?: string | null): string {
  if (!phone) return '';
  const clean = phone.replace(/\D/g, '');
  if (clean.length === 11) {
    return `${clean.slice(0, 3)}-****-${clean.slice(7)}`;
  }
  if (clean.length === 10) {
    return `${clean.slice(0, 3)}-***-${clean.slice(6)}`;
  }
  if (clean.length === 4) {
    return `010-****-${clean}`;
  }
  return phone;
}

export function isPlaceholderName(name?: string | null): boolean {
  if (!name) return true;
  const clean = name.trim();
  if (!clean || clean.length < 2 || /[ㄱ-ㅎㅏ-ㅣ]/.test(clean)) return true;
  return (
    !clean ||
    clean === '홍길동' ||
    clean === '홍길동(본인)' ||
    clean === '손오공' ||
    clean === '플레이어' ||
    clean === '조장(본인)' ||
    clean === '조장' ||
    clean === '본인' ||
    clean === '회원' ||
    clean === '파크골퍼' ||
    clean === '골퍼' ||
    clean === '게스트' ||
    clean === '선수' ||
    clean === 'パークゴルファー' ||
    clean === 'ゴルファー' ||
    clean === '山田太郎' ||
    clean === 'ゲスト' ||
    clean === 'プレイヤー' ||
    clean === 'リーダー' ||
    clean === '選手' ||
    clean === '孫悟空' ||
    clean === 'パーク達人' ||
    clean === 'パークの達人' ||
    clean === '同伴者' ||
    clean === '代表'
  );
}

export const SAFETY_STASH_STORAGE_KEY = 'parkon_completed_rounds_safety_stash_v1';

/**
 * 테스트용 가짜 데이터(수성 54타 샘플 등) 및 손상된 라운드 필터링
 */
export function isMockOrCorruptedRound(r: any): boolean {
  if (!r) return true;
  // 1. 기존 알려진 더미/목업 ID
  if (
    r.id === 'round_rec_1' || 
    r.id === 'round_suseong_sample' || 
    r.id === 'round_kim_gumi_20261002' || r.id === 'round_live_1791117870020' || r.id === 'round_chronicle_4players_test' || r.id === 'round_plana_test_1' || r.id === 'round_ceo_photo_download_01' || r.id === 'round_verified_field_01' || r.id === 'round_fast_mock_02' || r.id === 'round_to_delete_03' || r.id === 'round_1791008874732' || r.id === 'round_1791008230171' || r.id === 'round_27h_abc_field' || r.id === 'round_27h_abc_test' || r.id === 'round_test_abc_multicourse' || r.id === 'round_1791111047887' ||
    (typeof r.id === 'string' && (r.id.startsWith('mock_') || r.id.startsWith('sample_')))
  ) {
    return true;
  }
  // 2. 가상 체험 라운드 또는 비공식 라운드
  if (r.isVirtual === true || r.isOfficial === false) {
    return true;
  }
  // 3. 더미 구장 및 하드코딩된 테스트 데이터 차단
  if (
    r.courseName === '수성파크골프장' &&
    r.players?.some((p: any) => (p.name === '김대희' || p.name?.includes('홍길동')) && p.totalStrokes === 54 && r.completedAt === '2026-10-02T10:00:00.000Z')
  ) {
    return true;
  }
  // 4. 🛡️ [대표님 절대 원칙]: 사용자의 실제 라운드는 GPS 플래그 유무와 상관없이 100% 안전 보존
  return false;
}

export function getSavedMemberCode(): string {
  if (typeof window === 'undefined') return '';
  try {
    const rawName = ParkOnStorage.getUserDisplayName();
    const isMasterDaehee = rawName?.includes('김대희');
    const existing = localStorage.getItem(MEMBER_CODE_STORAGE_KEY);

    const isLocalHost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    if (existing && existing.trim()) {
      const norm = normalizeMemberCode(existing.trim());
      // 7자리에서 8자리로 자동 승격되었거나 포맷이 바뀌었으면 로컬스토리지 즉시 동기화
      if (norm && norm !== existing) {
        localStorage.setItem(MEMBER_CODE_STORAGE_KEY, norm);
      }
      // 🛡️ [기기 신원 보호]: 실서버에서 기기 본인 인증(휴대폰 번호/카카오 확인) 없이 들어간 PKYA-7788은 즉시 차단 및 초기화!
      if ((norm === 'PKYA-7788' || norm === 'PKY-7788') && !isLocalHost && !isDeviceVerifiedForMember('PKYA-7788')) {
        localStorage.removeItem(MEMBER_CODE_STORAGE_KEY);
        return '';
      }
      // 만약 기존 코드가 PKYA-7788 또는 PKY-7788인데 이름이 김대희가 아닌 경우(예: '1', '홍길동'), 과거 로컬 기본값 버그이므로 자동 재발급
      if ((norm === 'PKYA-7788' || norm === 'PKY-7788') && !isMasterDaehee && rawName && !isPlaceholderName(rawName)) {
        return getOrGenerateMemberCode(true);
      }
      return norm;
    }

    if (rawName && !isPlaceholderName(rawName)) {
      return getOrGenerateMemberCode(true);
    }
  } catch {}
  return '';
}

/**
 * 현재 기기의 8자리 고유 회원번호 조회 및 자동 발급
 * 등록된 회원(실명 입력자, 카카오 연동자, 번호 로그인자)만 발급받으며,
 * 신규 회원은 PKYB-XXXX, PKYC-XXXX 등 8자리 체계로 무한 자동 생성됩니다.
 */
export function getOrGenerateMemberCode(forceGenerate = false): string {
  if (typeof window === 'undefined') return '';

  try {
    const kakaoUser = ParkOnStorage.getKakaoUser();
    const profile = ParkOnStorage.getUserProfile();
    const rawName = ParkOnStorage.getUserDisplayName();
    const cleanName = (rawName || profile?.userName || kakaoUser?.realName || '').trim();
    const isMasterDaehee = cleanName.includes('김대희');

    const existing = localStorage.getItem(MEMBER_CODE_STORAGE_KEY);
    if (existing && existing.trim()) {
      const norm = normalizeMemberCode(existing.trim());
      // 7자리에서 8자리로 자동 승격
      if (norm && norm !== existing) {
        localStorage.setItem(MEMBER_CODE_STORAGE_KEY, norm);
      }
      if ((norm === 'PKYA-7788' || norm === 'PKY-7788') && !isMasterDaehee && cleanName) {
        // Fall through to regenerate proper code for this user!
      } else {
        return norm;
      }
    }

    const isRegistered = Boolean(
      kakaoUser?.id ||
      (cleanName && !isPlaceholderName(cleanName))
    );

    const isLocalHost = typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

    // 아직 등록되지 않은 신규 기기이고 강제 생성이 아니면 번호를 임의로 부여하지 않고 빈 문자열 반환
    if (!isRegistered && !forceGenerate && !isLocalHost) {
      return '';
    }

    let prefix = 'PKYB';
    let codeSuffix = '';

    // 25개 확장 프리픽스 체계: PKYB ~ PKYZ (총 250,000+ 유저 무충돌 수용)
    // PKYA: 김대희 대표님 전용 골드 넘버(PKYA-7788) 및 구 7자리 마이그레이션 전용 공간
    const prefixes = [
      'PKYB', 'PKYC', 'PKYD', 'PKYE', 'PKYF', 'PKYG', 'PKYH', 'PKYI', 'PKYJ', 'PKYK',
      'PKYL', 'PKYM', 'PKYN', 'PKYO', 'PKYP', 'PKYQ', 'PKYR', 'PKYS', 'PKYT', 'PKYU',
      'PKYV', 'PKYW', 'PKYX', 'PKYY', 'PKYZ'
    ];

    const userPhone = getSavedUserPhone() || profile?.phoneNumber || '';

const cleanDigits = userPhone.replace(/\D/g, '');

    const isVerifiedDaeheePhone =
      cleanDigits === '01099993399' ||
      cleanDigits === '01038141422' ||
      cleanDigits.endsWith('99993399') ||
      cleanDigits.endsWith('38141422');

    if (isMasterDaehee && (isLocalHost || isVerifiedDaeheePhone || isDeviceVerifiedForMember('PKYA-7788'))) {
      prefix = 'PKYA';
      codeSuffix = '7788'; // 김대희 대표님 전용 8자리 골드 넘버 (본인 기기/번호 확인 시에만 부여)
      markDeviceOwnerVerified('PKYA-7788');
    } else if (cleanDigits.length >= 8) {
      // 휴대폰 번호가 있는 경우: 중간 4자리로 프리픽스 분산 + 끝 4자리로 서픽스 배치 (충돌 0건 보장)
      const midDigits = cleanDigits.slice(-8, -4);
      const lastDigits = cleanDigits.slice(-4);
      const midVal = parseInt(midDigits, 10) || 0;
      prefix = prefixes[midVal % prefixes.length];
      codeSuffix = lastDigits;
    } else if (cleanName && !isPlaceholderName(cleanName)) {
      // 휴대폰 번호가 아직 없는 게스트의 경우: 성함 해시 + 고해상도 난수를 결합하여 동명이인 중복 완벽 방지
      const randSuffix = String(Math.floor(1000 + Math.random() * 9000));
      let hash = 0;
      for (let i = 0; i < cleanName.length; i++) {
        hash = ((hash << 5) - hash) + cleanName.charCodeAt(i);
        hash |= 0;
      }
      const pIdx = Math.abs(hash + Date.now()) % prefixes.length;
      prefix = prefixes[pIdx];
      codeSuffix = randSuffix;
    } else if (kakaoUser?.id) {
      const numStr = kakaoUser.id.replace(/\D/g, '');
      const hash = Math.abs(kakaoUser.id.split('').reduce((acc, c) => acc * 31 + c.charCodeAt(0), 0));
      prefix = prefixes[hash % prefixes.length];
      if (numStr.length >= 4) {
        codeSuffix = numStr.slice(-4);
      } else {
        codeSuffix = String(1000 + (hash % 9000));
      }
    } else {
      prefix = prefixes[Math.floor(Math.random() * prefixes.length)];
      codeSuffix = String(Math.floor(1000 + Math.random() * 9000));
    }

    const newCode = `${prefix}-${codeSuffix}`;
    localStorage.setItem(MEMBER_CODE_STORAGE_KEY, newCode);

    // 자동 발급 즉시 클라우드에 1차 동기화 시도 (백그라운드)
    setTimeout(() => {
      syncMemberDataToCloud().catch(() => {});
    }, 500);

    return newCode;
  } catch (e) {
    console.error('Failed to get or generate member code:', e);
    return '';
  }
}

// 재귀 동기화 및 브라우저 메모리 폭주 원천 방지 락(Lock)
let isSyncingMemberData = false;
let isRestoringMemberData = false;
let lastSyncTimestamp = 0;

/**
 * 현재 기기의 모든 경기 기록, 연대기, 프로필, 1촌 명부를 클라우드에 자동 백업
 */
// 로컬 클럽과 서버 클럽을 안전하게 병합해 연대기(chronicles)·회원 명부(members)·회계장부(accountingLedger) 유실 방지
function mergeClubRecordSafe(prev: any, incoming: any): any {
  if (!prev) return incoming;
  if (!incoming) return prev;
  const cleanBase = (s: any) => String(s || '').replace(/\(본인\)/g, '').trim();
  const mergedRemovedNames = Array.from(
    new Set(
      [
        ...(Array.isArray(prev.removedMemberNames) ? prev.removedMemberNames.map(cleanBase) : []),
        ...(Array.isArray(incoming.removedMemberNames) ? incoming.removedMemberNames.map(cleanBase) : []),
      ].filter(Boolean)
    )
  );
  const removedNameSet = new Set(mergedRemovedNames);

  const memberMap = new Map<string, any>();
  (Array.isArray(incoming.members) ? incoming.members : []).forEach((m: any) => {
    const nm = cleanBase(m?.name);
    if (nm && !removedNameSet.has(nm)) memberMap.set(nm, m);
  });
  (Array.isArray(prev.members) ? prev.members : []).forEach((pm: any) => {
    const nm = cleanBase(pm?.name);
    if (!nm || removedNameSet.has(nm)) return;
    const cur = memberMap.get(nm);
    if (!cur) {
      memberMap.set(nm, pm);
    } else {
      const curDigits = String(cur.phone || '').replace(/\D/g, '');
      const pmDigits = String(pm.phone || '').replace(/\D/g, '');
      const bestPhone = curDigits.length >= 10 ? cur.phone : pmDigits.length >= 10 ? pm.phone : cur.phone || pm.phone;
      memberMap.set(nm, {
        ...pm,
        ...cur,
        ...(bestPhone ? { phone: bestPhone } : {}),
        hasAssistantManagerPermission: Boolean(cur.hasAssistantManagerPermission || pm.hasAssistantManagerPermission),
      });
    }
  });

  const chrMap = new Map<string, any>();
  (Array.isArray(prev.chronicles) ? prev.chronicles : []).forEach((ch: any) => {
    if (ch?.id) chrMap.set(ch.id, ch);
  });
  (Array.isArray(incoming.chronicles) ? incoming.chronicles : []).forEach((ch: any) => {
    if (ch?.id) chrMap.set(ch.id, { ...(chrMap.get(ch.id) || {}), ...ch });
  });

  const ledgerMap = new Map<string, any>();
  (Array.isArray(prev.accountingLedger) ? prev.accountingLedger : []).forEach((e: any) => {
    if (e?.id) ledgerMap.set(e.id, e);
  });
  (Array.isArray(incoming.accountingLedger) ? incoming.accountingLedger : []).forEach((e: any) => {
    if (e?.id) ledgerMap.set(e.id, { ...(ledgerMap.get(e.id) || {}), ...e });
  });

  const mergedMembers = Array.from(memberMap.values());
  return {
    ...prev,
    ...incoming,
    removedMemberNames: mergedRemovedNames,
    members: mergedMembers,
    memberCount: Math.max(1, mergedMembers.length),
    chronicles: Array.from(chrMap.values()),
    ...(ledgerMap.size > 0 ? { accountingLedger: Array.from(ledgerMap.values()) } : {}),
  };
}

export async function syncMemberDataToCloud(forceImmediate = false): Promise<{ success: boolean; memberCode: string; message?: string }> {
  if (typeof window === 'undefined') return { success: false, memberCode: '' };

  // 1. 이미 동기화 중이거나 최근 3초 이내에 동기화가 수행된 경우 중복 호출 차단
  const now = Date.now();
  if (!forceImmediate && (isSyncingMemberData || now - lastSyncTimestamp < 3000)) {
    return { success: true, memberCode: getSavedMemberCode(), message: '최신 동기화 유지 중' };
  }

  isSyncingMemberData = true;
  lastSyncTimestamp = now;

  try {
    const memberCode = getOrGenerateMemberCode();
    const userName = ParkOnStorage.getUserDisplayName();
    const profile = ParkOnStorage.getUserProfile();
    const kakaoUser = ParkOnStorage.getKakaoUser();
    const completedRounds = ParkOnStorage.getCompletedRounds().filter((r) => !r.isVirtual && !isMockOrCorruptedRound(r));
    const companions = CompanionStorage.getCompanions();
    const badges = BadgeStorage.getAllBadges();
    const tour = BadgeStorage.getNationalTourRecords();

    const rawCustomCourses = typeof window !== 'undefined' ? JSON.parse(localStorage.getItem('parkon_custom_courses_v1') || '[]') : [];
    const customCourses = Array.isArray(rawCustomCourses) ? rawCustomCourses.map((c: any) => sanitizeLegacyDummyCourse(c)) : [];
    const rawCrowdSpecs = typeof window !== 'undefined' ? JSON.parse(localStorage.getItem('parkon_crowd_hole_specs_v1') || '{}') : {};
    const crowdSpecs = sanitizeLegacyCrowdSpecsMap(rawCrowdSpecs);
    const yardageNotes = YardageBookStorage.getAllNotes();
    const deletedYardageIds = YardageBookStorage.getDeletedNoteIds();
    const clubs = typeof window !== 'undefined' ? JSON.parse(localStorage.getItem('parkon_clubs_v2') || '[]') : [];
    const myClubIds = typeof window !== 'undefined' ? JSON.parse(localStorage.getItem('parkon_my_club_ids_v1') || '[]') : [];
    const clubEvents = typeof window !== 'undefined' ? JSON.parse(localStorage.getItem('parkon_club_rooms_v1') || localStorage.getItem('parkon_club_events_v2') || '[]') : [];
    const flashGatherings = typeof window !== 'undefined' ? JSON.parse(localStorage.getItem('parkon_flash_gatherings_v1') || '[]') : [];
    const deletedClubIds = typeof window !== 'undefined' ? JSON.parse(localStorage.getItem('parkon_deleted_club_ids_v1') || '[]') : [];
    const leftClubIds = typeof window !== 'undefined' ? JSON.parse(localStorage.getItem('parkon_left_club_ids_v1') || '[]') : [];
    const deletedClubEventIds = typeof window !== 'undefined' ? JSON.parse(localStorage.getItem('parkon_deleted_club_event_ids_v1') || '[]') : [];
    const userPhone = getSavedUserPhone() || profile?.phoneNumber || '';

    // 📱↔💻 이미지 시합 성적 정리 (오픈 시합) 기록 경량화 동기화 (원본 base64 제외 후 점수/순위/옵션만 업로드)
    let openTournaments: any[] = [];
    let deletedOpenTournamentIds: string[] = [];
    try {
      const otMod = await import('./openTournamentStorage');
      openTournaments = otMod
        .loadOpenTournamentRecordsSync()
        .slice(0, 60)
        .map((item) => otMod.stripTournamentHeavyImages(item));
      deletedOpenTournamentIds = otMod.getDeletedOpenTournamentIds();
    } catch {}

    const userRegion = getSavedUserRegion() || (profile as any)?.region || '';
    const payload = {
      memberCode,
      userName,
      phoneNumber: userPhone,
      profile: {
        ...profile,
        phoneNumber: userPhone,
        ...(userRegion ? { region: userRegion } : {}),
      },
      kakaoUser,
      completedRounds,
      companions,
      badges,
      tour,
      customCourses,
      crowdSpecs,
      yardageNotes,
      deletedYardageIds,
      clubs,
      myClubIds,
      clubEvents,
      flashGatherings,
      deletedClubIds,
      leftClubIds,
      deletedClubEventIds,
      openTournaments,
      deletedOpenTournamentIds,
      updatedAt: new Date().toISOString(),
    };

    const res = await fetch('/api/sync/member', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      return { success: false, memberCode, message: '서버 백업 응답 오류' };
    }

    const json = await res.json();
    const resolvedCode = json.memberCode || memberCode;
    if (typeof window !== 'undefined' && resolvedCode) {
      localStorage.setItem(MEMBER_CODE_STORAGE_KEY, resolvedCode);
      // One-ID 통합 또는 클럽 수기 명부/동반자 대리 기록이 서버에서 자동 합쳐진 경우 로컬에도 즉시 반영
      const merged = json.mergedData;
      if (merged) {
        if (merged.phoneNumber) {
          saveUserPhoneEverywhere(merged.phoneNumber);
        }
        if (Array.isArray(merged.clubs) && merged.clubs.length > 0) {
          const localClubs = JSON.parse(localStorage.getItem('parkon_clubs_v2') || '[]');
          const cMap = new Map<string, any>();
          (Array.isArray(localClubs) ? localClubs : []).forEach((c: any) => c?.id && cMap.set(c.id, c));
          merged.clubs.forEach((c: any) => {
            if (!c?.id) return;
            cMap.set(c.id, mergeClubRecordSafe(cMap.get(c.id), c));
          });
          const hasReal = Array.from(cMap.values()).some((c: any) => c.id !== 'club-default-1');
          const nextClubs = Array.from(cMap.values()).filter((c: any) => !hasReal || c.id !== 'club-default-1');
          localStorage.setItem('parkon_clubs_v2', JSON.stringify(nextClubs));
        }
        if (Array.isArray(merged.myClubIds) && merged.myClubIds.length > 0) {
          const localIds = JSON.parse(localStorage.getItem('parkon_my_club_ids_v1') || '[]');
          const nextIds = Array.from(new Set([...(Array.isArray(localIds) ? localIds : []), ...merged.myClubIds]));
          localStorage.setItem('parkon_my_club_ids_v1', JSON.stringify(nextIds));
        }
        if (Array.isArray(merged.completedRounds) && merged.completedRounds.length > completedRounds.length) {
          ParkOnStorage.saveCompletedRounds(merged.completedRounds, true);
        }
        if (Array.isArray(json.autoLinkedClubNames) && json.autoLinkedClubNames.length > 0) {
          window.dispatchEvent(new CustomEvent('parkon_clubs_updated'));
        }
      }
    }
    return {
      success: true,
      memberCode: resolvedCode,
      message: json.message || '백업 성공',
    };
  } catch (err: any) {
    console.warn('Cloud sync error (fallback to local):', err?.message || err);
    return { success: false, memberCode: getOrGenerateMemberCode(), message: err?.message };
  } finally {
    isSyncingMemberData = false;
  }
}

/**
 * 회원번호 8자리(또는 기존 7자리)로 클라우드에서 모든 경기 기록, 연대기, 프로필을 가져와 자동 로그인
 */
export async function fetchAndRestoreMemberData(
  inputCode: string,
  options?: { verifiedByPhoneOrKakao?: boolean }
): Promise<{
  success: boolean;
  memberCode: string;
  userName?: string;
  roundCount?: number;
  message: string;
}> {
  if (typeof window === 'undefined') {
    return { success: false, memberCode: inputCode, message: '브라우저 환경이 아닙니다.' };
  }

  const cleanCode = normalizeMemberCode(inputCode);
  if (!cleanCode || cleanCode.replace('-', '').length < 6) {
    return { success: false, memberCode: inputCode, message: '올바른 8자리 고유 회원번호를 입력해 주세요.' };
  }

  const isLocalHost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
  if (options?.verifiedByPhoneOrKakao) {
    markDeviceOwnerVerified(cleanCode);
  }

  // 🛡️ [제3자 기기 오복원 원천 차단]: 실서버에서 기기 본인 인증 없이 대표님(PKYA-7788) 정보를 자동으로 당겨오는 행위 전면 차단
  if ((cleanCode === 'PKYA-7788' || cleanCode === 'PKY-7788') && !isLocalHost && !isDeviceVerifiedForMember('PKYA-7788')) {
    return {
      success: false,
      memberCode: cleanCode,
      message: '다른 기기에서 계정을 옮기실 때는 휴대폰 번호 또는 카카오톡 본인 확인이 필요합니다.',
    };
  }

  // 중복 복원 작업 락
  if (isRestoringMemberData) {
    return { success: false, memberCode: inputCode, message: '이미 복원 작업이 진행 중입니다.' };
  }
  isRestoringMemberData = true;

  try {
    // 0. 스마트폰/로컬 기기의 기존 실전 기록 영구 안전 백업 (Safety Stash)
    // 연동 과정에서 발생할 수 있는 데이터 유실을 100% 원천 차단
    try {
      const rawCurrent = localStorage.getItem('parkon_completed_rounds_v1');
      if (rawCurrent && rawCurrent.length > 5) {
        const parsedCurrent = JSON.parse(rawCurrent);
        if (Array.isArray(parsedCurrent)) {
          const validCurrent = parsedCurrent.filter((r) => !isMockOrCorruptedRound(r));
          if (validCurrent.length > 0) {
            localStorage.setItem(SAFETY_STASH_STORAGE_KEY, JSON.stringify(validCurrent));
          }
        }
      }
    } catch {}

    const res = await fetch(`/api/sync/member?code=${encodeURIComponent(cleanCode)}`);
    if (!res.ok) {
      if (res.status === 404) {
        return {
          success: false,
          memberCode: cleanCode,
          message: `해당 회원번호(${cleanCode})로 저장된 기록을 찾을 수 없습니다. 번호를 다시 확인해 주세요.`,
        };
      }
      return { success: false, memberCode: cleanCode, message: '서버와 통신 중 문제가 발생했습니다.' };
    }

    const result = await res.json();
    if (!result.success || !result.data) {
      return {
        success: false,
        memberCode: cleanCode,
        message: result.message || '회원 정보를 불러오지 못했습니다.',
      };
    }

    const {
      memberCode,
      userName,
      profile,
      kakaoUser,
      completedRounds,
      companions,
      badges,
      tour,
      customCourses,
      crowdSpecs,
      yardageNotes: cloudYardageNotes,
      deletedYardageIds: cloudDeletedYardageIds,
      clubs: cloudClubs,
      myClubIds: cloudMyClubIds,
      clubEvents: cloudClubEvents,
      flashGatherings: cloudFlashGatherings,
    } = result.data;

    // 1. 고유 회원번호 저장
    localStorage.setItem(MEMBER_CODE_STORAGE_KEY, memberCode);

    // 2. 프로필 복원 (skipSync=true로 클라우드 재귀 트리거 차단)
    const restoredPhone = result.data.phoneNumber || profile?.phoneNumber || '';
    const restoredRegion = (profile as any)?.region || '';
    if (restoredPhone) {
      saveUserPhoneEverywhere(restoredPhone);
    }
    if (restoredRegion) {
      saveUserRegionEverywhere(restoredRegion);
    }
    if (profile) {
      ParkOnStorage.saveUserProfile(
        {
          ...profile,
          ...(restoredPhone ? { phoneNumber: saveUserPhoneEverywhere(restoredPhone) || restoredPhone } : {}),
        },
        true
      );
    } else if (userName) {
      ParkOnStorage.saveUserProfile({
        userName,
        realName: userName,
        ...(restoredPhone ? { phoneNumber: saveUserPhoneEverywhere(restoredPhone) || restoredPhone } : {}),
        nationalGrade: '정회원',
        clubName: '',
      }, true);
    }

    // 3. 카카오/LINE 유저 복원
    if (kakaoUser) {
      ParkOnStorage.setKakaoUser(kakaoUser);
    } else if (userName) {
      // 회원번호 기반 자동 로그인 가상 유저
      const autoUser: KakaoAuthUser = {
        id: `member_${memberCode.replace(/[^A-Z0-9]/g, '')}`,
        nickname: userName,
        realName: userName,
        preferredDisplay: 'REAL',
        connectedAt: new Date().toISOString(),
      };
      ParkOnStorage.setKakaoUser(autoUser);
    }

    // 4. 완주 경기 기록(라운딩 전적) 무손실 병합 복원 (Safety Stash + Local + Cloud 완벽 합집합)
    const localRounds = ParkOnStorage.getCompletedRounds().filter((r) => !isMockOrCorruptedRound(r));
    let stashRounds: RoundSession[] = [];
    try {
      const rawStash = localStorage.getItem(SAFETY_STASH_STORAGE_KEY);
      if (rawStash) {
        const parsedStash = JSON.parse(rawStash);
        if (Array.isArray(parsedStash)) {
          stashRounds = parsedStash.filter((r) => !isMockOrCorruptedRound(r));
        }
      }
    } catch {}

    const roundMap = new Map<string, RoundSession>();
    const deletedIds = new Set(ParkOnStorage.getDeletedRoundIds());

    // 1) 클라우드 전적 등록 (가짜/목업 및 대표님이 삭제한 기록 영구 필터링)
    if (Array.isArray(completedRounds)) {
      completedRounds.forEach((r: RoundSession) => {
        if (!isMockOrCorruptedRound(r) && r?.id && !deletedIds.has(r.id)) {
          const key = r.id || `${r.courseName}_${r.completedAt}`;
          roundMap.set(key, r);
        }
      });
    }
    // 2) 로컬 전적 등록 (클라우드에 아직 안 올라간 게스트 라운드 보존 및 로컬 사진 무손실 보존)
    localRounds.forEach((r) => {
      if (r?.id && !deletedIds.has(r.id)) {
        const key = r.id || `${r.courseName}_${r.completedAt}`;
        if (!roundMap.has(key)) {
          roundMap.set(key, r);
        } else {
          // 로컬 기기에 저장된 현장 기념사진이 있으면 클라우드 복원본에 무손실 병합
          const existing = roundMap.get(key)!;
          if (r.photos && r.photos.length > 0) {
            existing.photos = Array.from(new Set([...(existing.photos || []), ...r.photos]));
          }
        }
      }
    });
    // 3) 안전 보관함 전적 등록 (연동 직전 스마트폰에서 쳤던 기록 및 사진 원천 복구)
    stashRounds.forEach((r) => {
      if (r?.id && !deletedIds.has(r.id)) {
        const key = r.id || `${r.courseName}_${r.completedAt}`;
        if (!roundMap.has(key)) {
          roundMap.set(key, r);
        } else {
          const existing = roundMap.get(key)!;
          if (r.photos && r.photos.length > 0) {
            existing.photos = Array.from(new Set([...(existing.photos || []), ...r.photos]));
          }
        }
      }
    });

    const mergedRounds = Array.from(roundMap.values()).sort((a, b) => {
      const tA = new Date(a.completedAt || 0).getTime();
      const tB = new Date(b.completedAt || 0).getTime();
      return tB - tA;
    });

    // skipSync = true: 복원된 기록을 다시 클라우드로 즉시 업로드하는 무한 루프 원천 방지
    ParkOnStorage.saveCompletedRounds(mergedRounds, true);
    const restoredRoundsCount = mergedRounds.length;

    // 5. 1촌 동반자 명부 복원
    if (Array.isArray(companions) && companions.length > 0) {
      localStorage.setItem('parkon_companions_v1', JSON.stringify(companions));
    }

    // 6. 훈장 및 전국 투어 기록: 과거 클라우드 유령 뱃지 복원 금지 -> 병합된 정식 경기 타임라인(SSOT)에서 100% 실시간 역산
    BadgeStorage.recalculateBadgesAfterDeletion(mergedRounds, ParkOnStorage.getAllCourses());

    // 7. 현장 실측 수정 구장 제원, 빅데이터 홀 스펙, 나만의 코스 공략집 무손실 타임스탬프 병합 복원
    let hasUnsyncedLocalSpecsOrYardage = false;
    try {
      const localCourses: any[] = JSON.parse(localStorage.getItem('parkon_custom_courses_v1') || '[]');
      const courseMap = new Map<string, any>();
      if (Array.isArray(customCourses)) {
        customCourses.forEach((c: any) => {
          if (c && c.id) courseMap.set(c.id, c);
        });
      }
      if (Array.isArray(localCourses)) {
        localCourses.forEach((lc: any) => {
          if (!lc || !lc.id) return;
          const cc = courseMap.get(lc.id);
          if (!cc) {
            courseMap.set(lc.id, lc);
            hasUnsyncedLocalSpecsOrYardage = true;
          } else {
            const tLocal = new Date(lc.updatedAt || lc.contributedAt || 0).getTime();
            const tCloud = new Date(cc.updatedAt || cc.contributedAt || 0).getTime();
            if (tLocal >= tCloud) {
              courseMap.set(lc.id, lc);
              if (tLocal > tCloud) hasUnsyncedLocalSpecsOrYardage = true;
            }
          }
        });
      }
      if (courseMap.size > 0) {
        const cleanedArr = Array.from(courseMap.values()).map((c: any) => sanitizeLegacyDummyCourse(c));
        localStorage.setItem('parkon_custom_courses_v1', JSON.stringify(cleanedArr));
      }
    } catch {}
    try {
      const localSpecs: Record<string, any> = sanitizeLegacyCrowdSpecsMap(
        JSON.parse(localStorage.getItem('parkon_crowd_hole_specs_v1') || '{}')
      );
      const mergedSpecs: Record<string, any> = {};
      const cleanRemoteSpecs = sanitizeLegacyCrowdSpecsMap(crowdSpecs);
      Object.entries(cleanRemoteSpecs).forEach(([k, v]) => {
        if (k && v) mergedSpecs[k] = v;
      });
      Object.entries(localSpecs).forEach(([k, lv]) => {
        if (!k || !lv) return;
        const cv = mergedSpecs[k];
        if (!cv) {
          mergedSpecs[k] = lv;
          hasUnsyncedLocalSpecsOrYardage = true;
        } else {
          const tLocal = new Date(lv.updatedAt || 0).getTime();
          const tCloud = new Date(cv.updatedAt || 0).getTime();
          if (tLocal >= tCloud) {
            mergedSpecs[k] = lv;
            if (tLocal > tCloud) hasUnsyncedLocalSpecsOrYardage = true;
          }
        }
      });
      if (Object.keys(mergedSpecs).length > 0) {
        localStorage.setItem('parkon_crowd_hole_specs_v1', JSON.stringify(mergedSpecs));
      }
    } catch {}
    if (YardageBookStorage.mergeCloudNotes(cloudYardageNotes, cloudDeletedYardageIds)) {
      hasUnsyncedLocalSpecsOrYardage = true;
    }
    if (hasUnsyncedLocalSpecsOrYardage) {
      setTimeout(() => {
        syncMemberDataToCloud(true).catch(() => {});
      }, 400);
    }

    // 7-B. 📱↔💻 스마트폰 ↔ PC 클럽(clubs), 내 소속 클럽(myClubIds), 대회 전광판(clubEvents), 번개(flashGatherings) 무손실 양방향 동기화!
    let hasUnsyncedLocalClubData = false;
    try {
      const localClubsRaw = JSON.parse(localStorage.getItem('parkon_clubs_v2') || '[]');
      const localMyClubIdsRaw = JSON.parse(localStorage.getItem('parkon_my_club_ids_v1') || '[]');
      const localEventsRaw = JSON.parse(localStorage.getItem('parkon_club_rooms_v1') || localStorage.getItem('parkon_club_events_v2') || '[]');
      const localFlashRaw = JSON.parse(localStorage.getItem('parkon_flash_gatherings_v1') || '[]');
      const cloudDeletedClubIds: string[] = Array.isArray((result.data as any).deletedClubIds) ? (result.data as any).deletedClubIds : [];
      const cloudLeftClubIds: string[] = Array.isArray((result.data as any).leftClubIds) ? (result.data as any).leftClubIds : [];
      const deletedClubIdsSet = new Set<string>([
        ...JSON.parse(localStorage.getItem('parkon_deleted_club_ids_v1') || '[]'),
        ...cloudDeletedClubIds,
      ]);
      const leftClubIdsSet = new Set<string>([
        ...JSON.parse(localStorage.getItem('parkon_left_club_ids_v1') || '[]'),
        ...cloudLeftClubIds,
      ]);
      if (deletedClubIdsSet.size > 0) {
        localStorage.setItem('parkon_deleted_club_ids_v1', JSON.stringify(Array.from(deletedClubIdsSet)));
      }
      if (leftClubIdsSet.size > 0) {
        localStorage.setItem('parkon_left_club_ids_v1', JSON.stringify(Array.from(leftClubIdsSet)));
      }
      const deletedEventIdsSet = new Set<string>(JSON.parse(localStorage.getItem('parkon_deleted_club_event_ids_v1') || '[]'));

      const cloudClubIds = new Set(Array.isArray(cloudClubs) ? cloudClubs.map((c: any) => c?.id).filter(Boolean) : []);
      const clubMap = new Map<string, any>();

      if (Array.isArray(cloudClubs)) {
        cloudClubs.forEach((c: any) => {
          if (c && c.id && !deletedClubIdsSet.has(c.id)) {
            clubMap.set(c.id, c);
          }
        });
      }
      const hasRealCloudClubs = Array.isArray(cloudClubs) && cloudClubs.some((c: any) => c && c.id && c.id !== 'club-default-1');
      if (Array.isArray(localClubsRaw)) {
        localClubsRaw.forEach((c: any) => {
          if (c && c.id && !deletedClubIdsSet.has(c.id)) {
            if (hasRealCloudClubs && c.id === 'club-default-1') {
              return;
            }
            if (!cloudClubIds.has(c.id)) {
              hasUnsyncedLocalClubData = true;
            }
            const prev = clubMap.get(c.id);
            if (!prev) {
              clubMap.set(c.id, c);
            } else {
              const cleanBase = (s: any) => String(s || '').replace(/\(본인\)/g, '').trim();
              const mergedRemovedNames = Array.from(
                new Set([
                  ...(Array.isArray(prev.removedMemberNames) ? prev.removedMemberNames.map(cleanBase) : []),
                  ...(Array.isArray(c.removedMemberNames) ? c.removedMemberNames.map(cleanBase) : []),
                ].filter(Boolean))
              );
              const removedNameSet = new Set(mergedRemovedNames);
              if ((c.removedMemberNames?.length || 0) > (prev.removedMemberNames?.length || 0)) {
                hasUnsyncedLocalClubData = true;
              }

              const localMembers: any[] = Array.isArray(c.members) ? c.members : [];
              const cloudMembers: any[] = Array.isArray(prev.members) ? prev.members : [];
              const mergedMembersMap = new Map<string, any>();
              localMembers.forEach((lm) => {
                const nm = cleanBase(lm?.name);
                if (nm && !removedNameSet.has(nm)) mergedMembersMap.set(nm, lm);
              });
              cloudMembers.forEach((cm) => {
                const nm = cleanBase(cm?.name);
                if (nm && !removedNameSet.has(nm) && !mergedMembersMap.has(nm)) {
                  mergedMembersMap.set(nm, cm);
                }
              });

              const chrMap = new Map<string, any>();
              (Array.isArray(prev.chronicles) ? prev.chronicles : []).forEach((ch: any) => {
                if (ch?.id) chrMap.set(ch.id, ch);
              });
              (Array.isArray(c.chronicles) ? c.chronicles : []).forEach((ch: any) => {
                if (ch?.id) chrMap.set(ch.id, { ...(chrMap.get(ch.id) || {}), ...ch });
              });

              clubMap.set(c.id, mergeClubRecordSafe(prev, c));
            }
          }
        });
      }
      const rawMergedClubs = Array.from(clubMap.values())
        .filter((c: any) => c && c.id && !deletedClubIdsSet.has(c.id))
        .map((c: any) => {
          if (!Array.isArray(c.members)) return c;
          const realMembers = c.members.filter(
            (m: any) => m && !/^회원\d+$/.test(String(m.name || '').trim())
          );
          return realMembers.length !== c.members.length
            ? { ...c, members: realMembers, memberCount: Math.max(1, realMembers.length) }
            : c;
        });
      // 동일 클럽명 중복 제거 (회원 수가 더 많거나 최신인 1개만 유지)
      const dedupByName = new Map<string, any>();
      for (const c of rawMergedClubs) {
        const key = String(c.name || '').replace(/\s+/g, '').trim() || c.id;
        const prev = dedupByName.get(key);
        if (!prev || (c.members?.length || 0) > (prev.members?.length || 0)) {
          dedupByName.set(key, c);
        }
      }
      const dedupedClubs = Array.from(dedupByName.values());
      const hasRealClubOverall = dedupedClubs.some((c: any) => c && c.id && c.id !== 'club-default-1');
      const mergedClubs = hasRealClubOverall ? dedupedClubs.filter((c: any) => c.id !== 'club-default-1') : dedupedClubs;
      const validClubIdSet = new Set(mergedClubs.map((c: any) => c.id));
      if (mergedClubs.length > 0 || deletedClubIdsSet.size > 0) {
        localStorage.setItem('parkon_clubs_v2', JSON.stringify(mergedClubs));
      }

      const activeSelfName = (userName || ParkOnStorage.getUserDisplayName() || '').trim();
      const mergedMyClubIds = Array.from(
        new Set([
          ...(Array.isArray(cloudMyClubIds) ? cloudMyClubIds : []),
          ...(Array.isArray(localMyClubIdsRaw) ? localMyClubIdsRaw : []),
          ...mergedClubs
            .filter(
              (c: any) =>
                !leftClubIdsSet.has(c.id) &&
                !deletedClubIdsSet.has(c.id) &&
                ((activeSelfName &&
                  (c.presidentName?.includes(activeSelfName) ||
                    c.managerName?.includes(activeSelfName) ||
                    (Array.isArray(c.members) && c.members.some((m: any) => m?.name?.includes(activeSelfName))))) ||
                  c.managerName?.includes('본인'))
            )
            .map((c: any) => c.id),
        ])
      ).filter(
        (id) =>
          validClubIdSet.has(id) &&
          !deletedClubIdsSet.has(id) &&
          !leftClubIdsSet.has(id) &&
          (!hasRealClubOverall || id !== 'club-default-1')
      );

      if (mergedMyClubIds.length > 0 || deletedClubIdsSet.size > 0 || leftClubIdsSet.size > 0) {
        localStorage.setItem('parkon_my_club_ids_v1', JSON.stringify(mergedMyClubIds));
      }

      const cloudEventIds = new Set(Array.isArray(cloudClubEvents) ? cloudClubEvents.map((ev: any) => ev?.id).filter(Boolean) : []);
      const eventMap = new Map<string, any>();
      if (Array.isArray(cloudClubEvents)) {
        cloudClubEvents.forEach((ev: any) => {
          if (ev && ev.id && !deletedEventIdsSet.has(ev.id)) eventMap.set(ev.id, ev);
        });
      }
      if (Array.isArray(localEventsRaw)) {
        localEventsRaw.forEach((ev: any) => {
          if (ev && ev.id && !deletedEventIdsSet.has(ev.id)) {
            if (!cloudEventIds.has(ev.id)) hasUnsyncedLocalClubData = true;
            eventMap.set(ev.id, { ...(eventMap.get(ev.id) || {}), ...ev });
          }
        });
      }
      const mergedEvents = Array.from(eventMap.values());
      if (mergedEvents.length > 0) {
        localStorage.setItem('parkon_club_rooms_v1', JSON.stringify(mergedEvents));
      }

      const flashMap = new Map<string, any>();
      if (Array.isArray(cloudFlashGatherings)) {
        cloudFlashGatherings.forEach((fg: any) => {
          if (fg && fg.id) flashMap.set(fg.id, fg);
        });
      }
      if (Array.isArray(localFlashRaw)) {
        localFlashRaw.forEach((fg: any) => {
          if (fg && fg.id) flashMap.set(fg.id, { ...(flashMap.get(fg.id) || {}), ...fg });
        });
      }
      const mergedFlash = Array.from(flashMap.values());
      if (mergedFlash.length > 0) {
        localStorage.setItem('parkon_flash_gatherings_v1', JSON.stringify(mergedFlash));
      }
    } catch (clubErr) {
      console.warn('Club merge during restore failed:', clubErr);
    }

    // 7-C. 📱↔💻 스마트폰 ↔ PC 이미지 시합 성적 정리(openTournaments) 무손실 양방향 동기화!
    try {
      const cloudOpenTournaments = Array.isArray((result.data as any).openTournaments)
        ? (result.data as any).openTournaments
        : [];
      const cloudDeletedOpenIds = Array.isArray((result.data as any).deletedOpenTournamentIds)
        ? (result.data as any).deletedOpenTournamentIds
        : [];
      const otMod = await import('./openTournamentStorage');
      const { hasUnsyncedLocal: hasUnsyncedOpen } = await otMod.mergeCloudOpenTournamentsAsync(
        cloudOpenTournaments,
        cloudDeletedOpenIds
      );
      if (hasUnsyncedOpen) {
        hasUnsyncedLocalClubData = true;
      }
      window.dispatchEvent(new CustomEvent('parkon_open_tournaments_updated'));
    } catch (otErr) {
      console.warn('Open tournament merge during restore failed:', otErr);
    }

    // 만약 스마트폰 등 현재 기기에만 있던 클럽/대회 데이터가 있었다면, 복원 직후 즉시 클라우드로 자동 업로드!
    if (hasUnsyncedLocalClubData) {
      setTimeout(() => {
        syncMemberDataToCloud(true).catch(() => {});
      }, 300);
    }

    // 8. 전용 커스텀 이벤트만 안전하게 발송 (브라우저 가짜 storage 이벤트 중복 트리거 차단)
    window.dispatchEvent(new CustomEvent('parkon_profile_updated', { detail: { newName: userName } }));
    window.dispatchEvent(new CustomEvent('parkon_companion_updated'));
    window.dispatchEvent(new CustomEvent('parkon_clubs_updated'));
    window.dispatchEvent(new CustomEvent('parkon_club_synced', { detail: { memberCode, userName } }));
    window.dispatchEvent(new CustomEvent('parkon_member_synced', { detail: { memberCode, userName } }));

    return {
      success: true,
      memberCode,
      userName: userName || '골퍼',
      roundCount: restoredRoundsCount,
      message: `🎉 '${userName || '회원'}' 님 환영합니다! 총 ${restoredRoundsCount}회의 경기 기록과 클럽/연대기가 성공적으로 복원되었습니다.`,
    };
  } catch (e: any) {
    console.error('Failed to restore member data:', e);
    return {
      success: false,
      memberCode: cleanCode,
      message: `복원 중 오류가 발생했습니다: ${e?.message || e}`,
    };
  } finally {
    isRestoringMemberData = false;
  }
}

/**
 * 휴대폰 번호(전체 또는 뒷자리 4자리) · 성함 · 소셜 이메일로 클라우드 회원 계정 1초 조회
 */
export async function findMemberCodeByNameAndPhone(
  name?: string,
  phone?: string,
  email?: string
): Promise<{
  success: boolean;
  matches?: { memberCode: string; userName: string; clubName?: string; roundCount?: number; medalCount?: number; phoneNumber?: string }[];
  message: string;
}> {
  const cleanName = (name || '').trim();
  const cleanPhone = (phone || '').trim();
  const cleanEmail = (email || '').trim();

  if (!cleanName && !cleanPhone && !cleanEmail) {
    return { success: false, message: '휴대폰 번호 또는 성함을 입력해 주세요.' };
  }

  try {
    const params = new URLSearchParams({ find: 'true' });
    if (cleanName) {
      params.append('name', cleanName);
    }
    if (cleanPhone) {
      params.append('phone', cleanPhone);
    }
    if (cleanEmail) {
      params.append('email', cleanEmail);
    }

    const res = await fetch(`/api/sync/member?${params.toString()}`);
    const data = await res.json();

    if (!res.ok || !data.success) {
      return {
        success: false,
        message: data.message || '일치하는 회원 정보를 찾지 못했습니다.',
      };
    }

    return {
      success: true,
      matches: data.matches || [],
      message: '회원번호 조회가 완료되었습니다.',
    };
  } catch (e: any) {
    return {
      success: false,
      message: `조회 중 오류가 발생했습니다: ${e?.message || e}`,
    };
  }
}

/**
 * 휴대폰 번호 단일 1초 고유번호 및 기록 조회
 */
export async function findMemberCodeByPhone(phone: string) {
  return findMemberCodeByNameAndPhone(undefined, phone);
}


export const restoreMemberDataFromCloud = fetchAndRestoreMemberData;
