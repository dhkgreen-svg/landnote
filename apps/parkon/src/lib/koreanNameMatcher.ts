import { ClubMember } from '@/types/club';

const CHO = [
  'ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ',
  'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ',
];
const JUNG = [
  'ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅘ',
  'ㅙ', 'ㅚ', 'ㅛ', 'ㅜ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅠ', 'ㅡ', 'ㅢ', 'ㅣ',
];
const JONG = [
  '', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ',
  'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ',
  'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ',
];

// 손글씨 스코어카드에서 획 하나 차이로 자주 혼동되는 유사 자모 그룹 (낮은 편집 비용 0.55 부여)
const CONFUSABLE_CONSONANT_GROUPS: string[][] = [
  ['ㄱ', 'ㅋ', 'ㄲ'],
  ['ㄴ', 'ㄷ', 'ㅌ', 'ㄹ'],
  ['ㅁ', 'ㅇ', 'ㅎ', 'ㅂ'],
  ['ㅂ', 'ㅍ', 'ㅃ'],
  ['ㅅ', 'ㅆ', 'ㅈ', 'ㅉ', 'ㅊ'],
];

const CONFUSABLE_VOWEL_GROUPS: string[][] = [
  ['ㅏ', 'ㅑ', 'ㅓ', 'ㅕ'],
  ['ㅐ', 'ㅔ', 'ㅒ', 'ㅖ'],
  ['ㅓ', 'ㅕ', 'ㅣ'],
  ['ㅗ', 'ㅛ', 'ㅜ', 'ㅠ', 'ㅡ'],
  ['ㅚ', 'ㅙ', 'ㅞ', 'ㅟ'],
  ['ㅘ', 'ㅝ'],
];

function areJamosVisuallySimilar(a: string, b: string, isVowel: boolean): boolean {
  if (a === b) return true;
  // 흐린 받침 누락/오인식 (종성 없음 <-> ㄴ/ㅇ/ㄱ/ㄹ/ㅁ/ㅂ)
  if (!isVowel && ((a === '' && 'ㄴㅇㄱㄹㅁㅂ'.includes(b)) || (b === '' && 'ㄴㅇㄱㄹㅁㅂ'.includes(a)))) {
    return true;
  }
  const groups = isVowel ? CONFUSABLE_VOWEL_GROUPS : CONFUSABLE_CONSONANT_GROUPS;
  return groups.some((grp) => grp.includes(a) && grp.includes(b));
}

function decomposeHangulSyllable(ch: string): [string, string, string] | null {
  const code = ch.charCodeAt(0);
  if (code < 0xac00 || code > 0xd7a3) return null;
  const offset = code - 0xac00;
  const choIdx = Math.floor(offset / 588);
  const jungIdx = Math.floor((offset % 588) / 28);
  const jongIdx = offset % 28;
  return [CHO[choIdx], JUNG[jungIdx], JONG[jongIdx]];
}

export function cleanKoreanPersonName(raw: string): string {
  return String(raw || '')
    .replace(/\(본인\)|\(게스트\)|\[게스트\]/g, '')
    .replace(/\s+/g, '')
    .trim();
}

/**
 * 두 한국인 성명 사이의 자모(초·중·종성) 가중 편집 거리를 계산합니다.
 * - 완전 일치: 0
 * - 손글씨 유사 획 1자모 차이 (예: 김대선 <-> 김태선, 박명숙 <-> 박영숙, 이칠호 <-> 이철호): 0.55
 * - 일반 1자모 차이: 1.0
 * - 완전히 다른 글자 (예: 김영민 <-> 김영철): >= 2.55 (자동 교정 차단!)
 */
export function computeKoreanNameJamoDistance(nameA: string, nameB: string): number {
  const a = cleanKoreanPersonName(nameA);
  const b = cleanKoreanPersonName(nameB);
  if (!a || !b) return 99;
  if (a === b) return 0;
  if (a.length !== b.length || a.length < 2 || a.length > 4) return 99;

  let totalCost = 0;
  let differingSyllables = 0;

  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) continue;
    differingSyllables += 1;
    const da = decomposeHangulSyllable(a[i]);
    const db = decomposeHangulSyllable(b[i]);
    if (!da || !db) {
      totalCost += 3;
      continue;
    }
    if (da[0] !== db[0]) {
      totalCost += areJamosVisuallySimilar(da[0], db[0], false) ? 0.55 : 1.0;
    }
    if (da[1] !== db[1]) {
      totalCost += areJamosVisuallySimilar(da[1], db[1], true) ? 0.55 : 1.0;
    }
    if (da[2] !== db[2]) {
      totalCost += areJamosVisuallySimilar(da[2], db[2], false) ? 0.55 : 1.0;
    }
  }

  // 2음절 이상 동시에 틀린 경우는 다른 사람일 확률이 높으므로 패널티 부여
  if (differingSyllables >= 2) {
    totalCost += (differingSyllables - 1) * 0.6;
  }

  return Number(totalCost.toFixed(2));
}

export interface RosterMatchResult {
  matchedMember: ClubMember | null;
  isExact: boolean;
  isAutoCorrected: boolean;
  distance: number;
}

/**
 * 클럽 모임 판독 시 OCR로 읽힌 이름을 클럽 회원 명부와 대조하여 안전하게 자동 교정합니다.
 * 안전장치:
 * 1) 이미 명부에 정확히 있는 이름이면 그대로 유지 + 회원 성별/시니어 정보만 연동
 * 2) '선수1(이름확인)' 등 미인식 임시 표기는 억지로 특정 회원으로 덮어쓰지 않음
 * 3) 자모 거리 <= 1.15 (유사 자모 1~2획 또는 일반 1자모 이내)일 때만 자동 교정
 * 4) 명부 내 비슷한 후보가 2명 이상(예: 김태선·김대선 둘 다 회원)이면 오교정 방지를 위해 건드리지 않음
 * 5) 같은 시합에서 이미 배정·인식된 회원 이름(usedMemberNames)으로는 중복 덮어쓰지 않음
 */
export function matchOcrNameToClubRoster(
  ocrRawName: string,
  clubMembers: ClubMember[],
  usedMemberNames?: Set<string>
): RosterMatchResult {
  const cleanOcr = cleanKoreanPersonName(ocrRawName);
  if (
    !cleanOcr ||
    cleanOcr.length < 2 ||
    /이름확인|^선수\d*|^동반자\d*|^게스트\d*/i.test(cleanOcr) ||
    !Array.isArray(clubMembers) ||
    clubMembers.length === 0
  ) {
    return { matchedMember: null, isExact: false, isAutoCorrected: false, distance: 99 };
  }

  // 1. 정확히 일치하는 회원이 있으면 최우선 반환
  const exact = clubMembers.find((m) => cleanKoreanPersonName(m.name) === cleanOcr);
  if (exact) {
    return { matchedMember: exact, isExact: true, isAutoCorrected: false, distance: 0 };
  }

  // 2. 자모 편집 거리 기반 근접 후보 탐색 (최대 허용 거리 1.15)
  const MAX_AUTO_CORRECT_DIST = 1.15;
  const candidates: Array<{ member: ClubMember; cleanMemberName: string; dist: number }> = [];

  for (const m of clubMembers) {
    const cleanM = cleanKoreanPersonName(m.name);
    if (!cleanM || (usedMemberNames && usedMemberNames.has(cleanM))) continue;
    const dist = computeKoreanNameJamoDistance(cleanOcr, cleanM);
    if (dist <= MAX_AUTO_CORRECT_DIST) {
      candidates.push({ member: m, cleanMemberName: cleanM, dist });
    }
  }

  if (candidates.length === 0) {
    return { matchedMember: null, isExact: false, isAutoCorrected: false, distance: 99 };
  }

  candidates.sort((a, b) => a.dist - b.dist);

  // 후보가 2명 이상인데 1·2순위 격차가 0.35 미만이면 동명이인/유사명 회원 혼동 방지를 위해 자동 교정 보류
  if (candidates.length >= 2 && Math.abs(candidates[1].dist - candidates[0].dist) < 0.35) {
    return { matchedMember: null, isExact: false, isAutoCorrected: false, distance: candidates[0].dist };
  }

  return {
    matchedMember: candidates[0].member,
    isExact: false,
    isAutoCorrected: true,
    distance: candidates[0].dist,
  };
}
