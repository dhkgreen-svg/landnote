'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Sparkles,
  Smartphone,
  MessageSquare,
  Plus,
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { KakaoAuthUser, ParkOnStorage } from '@/lib/storage';
import {
  bindMemberCodeToSocialAccount,
  getParkOnSocialUser,
  isLikelyKoreanRealName,
  signInParkOnWithGoogle,
  signInParkOnWithKakao,
  signInParkOnWithLine,
} from '@/lib/supabaseAuth';
import { syncSelfPlayerNameToActiveRound } from '@/lib/playerUtils';
import { useTranslation } from '@/lib/i18n/LanguageContext';
import {
  fetchAndRestoreMemberData,
  findMemberCodeByNameAndPhone,
  formatKoreanPhoneHyphen,
  getOrGenerateMemberCode,
  getSavedMemberCode,
  getSavedUserPhone,
  getSavedUserRegion,
  isPlaceholderName,
  maskPhoneNumber,
  saveUserPhoneEverywhere,
  saveUserRegionEverywhere,
  syncMemberDataToCloud,
} from '@/lib/memberCodeUtils';

const KOREA_REGION_OPTIONS = [
  '서울', '경기', '인천', '부산', '대구', '광주', '대전', '울산', '세종',
  '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주',
];

const JAPAN_REGION_OPTIONS = [
  { value: '일본 홋카이도', label: '北海道 (홋카이도)' },
  { value: '일본 간토', label: '関東・東京 (도쿄/관동)' },
  { value: '일본 도호쿠', label: '東北 (도호쿠)' },
  { value: '일본 주부', label: '中部・名古屋 (나고야/시즈오카)' },
  { value: '일본 간사이', label: '関西・大阪 (오사카/교토)' },
  { value: '일본 주고쿠', label: '中国・四国 (히로시마/시코쿠)' },
  { value: '일본 규슈', label: '九州・沖縄 (후쿠오카/오키나와)' },
];
import { useBackHandler } from '@/lib/backNavigation';
import { escapeKakaoTalk, isInAppBrowser } from '@/lib/kakaoEscape';

interface KakaoLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLoginSuccess?: (user: KakaoAuthUser) => void;
  initialMode?: 'login' | 'profile' | 'find' | 'new';
  title?: string;
  subtitle?: string;
  initialTab?: 'CODE_LOGIN' | 'NEW_USER';
  initialName?: string;
  isJoinFlow?: boolean;
}

interface MatchedMemberCandidate {
  memberCode: string;
  userName: string;
  clubName?: string;
  roundCount?: number;
  medalCount?: number;
  phoneNumber?: string;
}

/**
 * 스마트 전화번호 입력 포맷터:
 * - '010...' 처럼 앞자리부터 치면 010-1234-5678 자동 하이픈 적용
 * - '3399' 처럼 뒷자리 4자리만 치면 하이픈 없이 4자리 그대로 유지 (시니어 4자리 초간편 로그인 지원!)
 */
function formatSmartPhoneInput(val: string): string {
  const digits = val.replace(/\D/g, '').slice(0, 11);
  if (!digits) return '';
  if (!digits.startsWith('01') && digits.length <= 4) {
    return digits;
  }
  return formatKoreanPhoneHyphen(digits);
}

export function KakaoLoginModal({
  isOpen,
  onClose,
  onLoginSuccess,
  initialMode = 'login',
  initialName,
}: KakaoLoginModalProps) {
  const { isJapanese, isEnglish } = useTranslation();

  const [currentUser, setCurrentUser] = useState<KakaoAuthUser | null>(null);
  const [viewMode, setViewMode] = useState<'SMART_AUTH' | 'PROFILE'>('SMART_AUTH');

  // 프로필 상태 (실명 vs 친선 라운드 별명 분리)
  const [realName, setRealName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [nicknames, setNicknames] = useState<string[]>([]);
  const [activeNickname, setActiveNicknameState] = useState('');

  // 프로필 인라인 편집 상태
  const [showEditRealName, setShowEditRealName] = useState(false);
  const [editRealNameInput, setEditRealNameInput] = useState('');
  const [showEditPhone, setShowEditPhone] = useState(false);
  const [editPhoneInput, setEditPhoneInput] = useState('');
  const [isSavingPhone, setIsSavingPhone] = useState(false);
  const [showAddNickname, setShowAddNickname] = useState(false);
  const [newNicknameInput, setNewNicknameInput] = useState('');
  const [editingNickname, setEditingNickname] = useState<string | null>(null);
  const [editingNicknameInput, setEditingNicknameInput] = useState('');
  const [statusNotice, setStatusNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // 원스톱 통합 시작(SMART_AUTH) 상태
  const [authPhone, setAuthPhone] = useState('');
  const [authName, setAuthName] = useState('');
  const [authRegion, setAuthRegion] = useState('');
  const [userRegion, setUserRegion] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authHint, setAuthHint] = useState<{ type: 'error' | 'new_guide'; text: string } | null>(null);
  const [candidates, setCandidates] = useState<MatchedMemberCandidate[]>([]);
  const [forceNewForSameLast4, setForceNewForSameLast4] = useState(false);

  const authPhoneRef = useRef<HTMLInputElement | null>(null);
  const authNameRef = useRef<HTMLInputElement | null>(null);

  // Google · 카카오톡 Supabase 소셜 연동 상태
  const [socialProvider, setSocialProvider] = useState<string>('');
  const [socialEmail, setSocialEmail] = useState<string>('');
  const [socialError, setSocialError] = useState<string>('');
  const [socialLoading, setSocialLoading] = useState<boolean>(false);
  const [showPhoneAuthStep, setShowPhoneAuthStep] = useState<boolean>(false);
  const [isInApp, setIsInApp] = useState<boolean>(false);

  const prof = typeof window !== 'undefined' ? ParkOnStorage.getUserProfile() : null;
  const savedCode = typeof window !== 'undefined' ? getSavedMemberCode() : '';
  const hasValidProfileName = Boolean(prof?.userName && !isPlaceholderName(prof.userName));
  const hasRegisteredUser = Boolean(currentUser?.id || (hasValidProfileName && savedCode));

  useEffect(() => {
    if (!isOpen) return;

    const u = ParkOnStorage.getKakaoUser();
    const p = ParkOnStorage.getUserProfile();
    const savedPhone = getSavedUserPhone();
    const savedRegion = getSavedUserRegion();
    const savedCodeNow = getSavedMemberCode();

    setCurrentUser(u);
    setStatusNotice(null);
    setAuthHint(null);
    setCandidates([]);
    setForceNewForSameLast4(false);
    setSocialError('');
    setShowAddNickname(false);
    setIsInApp(isInAppBrowser());
    setShowPhoneAuthStep(initialMode === 'find' || initialMode === 'new');

    getParkOnSocialUser().then((sbUser) => {
      if (sbUser) {
        setSocialProvider(String(sbUser.app_metadata?.provider || 'google'));
        setSocialEmail(sbUser.email || '');
      } else {
        setSocialProvider('');
        setSocialEmail('');
      }
    });

    const detectedRealName =
      (p?.realName && isLikelyKoreanRealName(p.realName) ? p.realName : '') ||
      (u?.realName && isLikelyKoreanRealName(u.realName) ? u.realName : '') ||
      (p?.userName && isLikelyKoreanRealName(p.userName) ? p.userName : '') ||
      (u?.nickname && isLikelyKoreanRealName(u.nickname) ? u.nickname : '');

    setRealName(detectedRealName);
    setEditRealNameInput(detectedRealName);
    setPhoneNumber(savedPhone);
    setUserRegion(savedRegion);
    setAuthRegion(savedRegion);
    setEditPhoneInput(savedPhone);
    setShowEditRealName(!detectedRealName && Boolean(u?.id));
    setShowEditPhone(!savedPhone && Boolean(u?.id));

    const nicks = ParkOnStorage.getNicknames();
    setNicknames(nicks);
    setActiveNicknameState(ParkOnStorage.getUserDisplayName());

    const prefillName =
      (initialName && !isPlaceholderName(initialName) ? initialName.trim() : '') ||
      detectedRealName ||
      '';
    setAuthName(prefillName);
    setAuthPhone(savedPhone);

    const hasValidNow = Boolean((p?.userName && !isPlaceholderName(p.userName)) || u?.id);
    const isLoggedNow = Boolean(u?.id || (hasValidNow && savedCodeNow));

    if (initialMode === 'find' || initialMode === 'new') {
      setViewMode('SMART_AUTH');
    } else if (isLoggedNow) {
      setViewMode('PROFILE');
    } else {
      setViewMode('SMART_AUTH');
    }
  }, [isOpen, initialMode, initialName]);

  useBackHandler(isOpen, onClose);
  useBackHandler(isOpen && viewMode === 'SMART_AUTH' && showPhoneAuthStep, () => setShowPhoneAuthStep(false));
  if (!isOpen) return null;

  const flashNotice = (ok: boolean, text: string, ms = 3200) => {
    setStatusNotice({ ok, text });
    setTimeout(() => {
      setStatusNotice((prev) => (prev?.text === text ? null : prev));
    }, ms);
  };

  // 소셜 원터치 로그인 / 연동 (한국: 카카오 + Google / 일본: LINE + Google)
  const handleSocialLogin = async (provider: 'google' | 'kakao' | 'line') => {
    setSocialError('');
    setSocialLoading(true);
    try {
      const res =
        provider === 'google'
          ? await signInParkOnWithGoogle()
          : provider === 'line'
          ? await signInParkOnWithLine()
          : await signInParkOnWithKakao();
      if (!res.ok && res.error) {
        setSocialError(res.error);
      }
    } finally {
      setSocialLoading(false);
    }
  };

  const renderSocialLoginBlock = (compact = false) => (
    <div
      className={`bg-white border border-stone-200/90 rounded-2xl ${
        compact ? 'p-2.5 space-y-2' : 'p-3 space-y-2'
      } shadow-2xs`}
    >
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-black text-stone-800">
          {isJapanese
            ? 'ワンタッチ簡単ログイン (LINE · Google)'
            : compact
            ? '소셜 계정 추가 연결 (폰·PC 1터치 연동)'
            : '간편 1초 로그인 (카카오 · Google)'}
        </span>
        <span className="text-[9.5px] font-extrabold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
          {isJapanese ? 'パスワード不要' : '비밀번호 없음'}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {isJapanese ? (
          <button
            type="button"
            disabled={socialLoading}
            onClick={() => handleSocialLogin('line')}
            className="py-2.5 px-2.5 rounded-xl bg-[#06C755] hover:bg-[#05b34c] text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-xs active:scale-[0.98] transition disabled:opacity-50 cursor-pointer"
          >
            <MessageSquare className="w-3.5 h-3.5 fill-white text-white shrink-0" />
            <span className="truncate">LINE ログイン</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={socialLoading}
            onClick={() => handleSocialLogin('kakao')}
            className="py-2.5 px-2.5 rounded-xl bg-[#FEE500] hover:bg-[#f5dc00] text-[#191919] text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-xs active:scale-[0.98] transition disabled:opacity-50 cursor-pointer"
          >
            <MessageSquare className="w-3.5 h-3.5 fill-[#191919] text-[#191919] shrink-0" />
            <span className="truncate">카카오 1초 시작</span>
          </button>
        )}
        <button
          type="button"
          disabled={socialLoading}
          onClick={() => {
            if (isInApp) {
              escapeKakaoTalk();
            } else {
              handleSocialLogin('google');
            }
          }}
          className="py-2.5 px-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-xs active:scale-[0.98] transition disabled:opacity-50 cursor-pointer"
        >
          <span className="w-4 h-4 rounded-full bg-white text-stone-900 text-[10px] font-black flex items-center justify-center shrink-0">
            G
          </span>
          <span className="truncate">
            {isInApp
              ? 'Google (외부 브라우저)'
              : isJapanese
              ? 'Google ログイン'
              : 'Google 시작'}
          </span>
        </button>
      </div>
      {socialError && (
        <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5 font-bold">
          {socialError}
        </p>
      )}
    </div>
  );

  // 선택된 기존 회원 레코드로 즉시 복원 & 소셜 계정 자동 바인딩 (화면 새로고침 없이 0.2초 부드러운 연동)
  const completeRestoreExistingMember = async (targetCode: string, fallbackName?: string) => {
    setAuthBusy(true);
    setAuthHint(null);
    const res = await fetchAndRestoreMemberData(targetCode, { verifiedByPhoneOrKakao: true });
    setAuthBusy(false);

    if (!res.success) {
      setAuthHint({ type: 'error', text: res.message || '기록을 불러오지 못했습니다. 다시 시도해 주세요.' });
      return;
    }

    const restoredProf = ParkOnStorage.getUserProfile();
    const restoredPhone = getSavedUserPhone() || restoredProf?.phoneNumber || '';
    const finalName = res.userName || restoredProf?.userName || fallbackName || '회원';

    await bindMemberCodeToSocialAccount(res.memberCode, {
      userName: finalName,
      phoneNumber: restoredPhone,
    });

    const u = ParkOnStorage.getKakaoUser();
    setCurrentUser(u);
    if (finalName && !isPlaceholderName(finalName)) {
      setRealName(finalName);
      syncSelfPlayerNameToActiveRound(finalName);
    }
    if (restoredPhone) {
      setPhoneNumber(restoredPhone);
    }

    window.dispatchEvent(new Event('storage'));
    window.dispatchEvent(new CustomEvent('parkon_profile_updated', { detail: { newName: finalName } }));
    window.dispatchEvent(new CustomEvent('parkon_clubs_updated'));
    window.dispatchEvent(new CustomEvent('parkon_member_synced', { detail: { userName: finalName } }));

    if (onLoginSuccess && u) {
      onLoginSuccess(u);
    }

    flashNotice(true, `✓ '${finalName}' 님 반갑습니다! 내 기록과 클럽이 연동되었습니다.`);
    setTimeout(() => {
      onClose();
    }, 650);
  };

  // 신규 회원 즉시 등록 + 클럽 수기 명부 자동 결합
  const registerBrandNewMember = async (cleanName: string, fullDigits: string) => {
    setAuthBusy(true);
    setAuthHint(null);
    const formattedPhone = saveUserPhoneEverywhere(fullDigits);
    const savedReg = authRegion ? saveUserRegionEverywhere(authRegion) : '';

    try {
      const profile = ParkOnStorage.getUserProfile() || {};
      const nextNicks = Array.from(
        new Set([cleanName, ...(Array.isArray(profile.nicknames) ? profile.nicknames : [])].filter((x) => x && !isPlaceholderName(x)))
      );
      ParkOnStorage.saveUserProfile({
        ...profile,
        userName: cleanName,
        realName: cleanName,
        phoneNumber: formattedPhone,
        ...(savedReg ? { region: savedReg } : {}),
        nationalGrade:
          profile.nationalGrade && profile.nationalGrade !== '기록 준비중'
            ? profile.nationalGrade
            : '정회원',
        clubName: profile.clubName || '',
        activeNickname: cleanName,
        nicknames: nextNicks.length > 0 ? nextNicks : [cleanName],
      });

      const existingKakao = ParkOnStorage.getKakaoUser();
      const authUserObj: KakaoAuthUser = {
        ...(existingKakao || {}),
        id: existingKakao?.id || `phone_${fullDigits}`,
        nickname: cleanName,
        realName: cleanName,
        aliasName: existingKakao?.aliasName || cleanName,
        preferredDisplay: 'REAL',
        connectedAt: existingKakao?.connectedAt || new Date().toISOString(),
      };
      ParkOnStorage.setKakaoUser(authUserObj);
      setCurrentUser(authUserObj);

      if (typeof window !== 'undefined') {
        localStorage.setItem('parkon_welcomed', 'true');
        localStorage.setItem('parkon_player_name', cleanName);
        localStorage.setItem('parkon_active_nickname', cleanName);
        localStorage.setItem('parkon_nicknames', JSON.stringify(nextNicks.length > 0 ? nextNicks : [cleanName]));
      }

      // 내부 고유키는 백그라운드에서만 조용히 발급 및 소셜·클라우드 자동 통합
      const internalCode = getOrGenerateMemberCode(true);
      syncSelfPlayerNameToActiveRound(cleanName);

      await bindMemberCodeToSocialAccount(internalCode, {
        userName: cleanName,
        phoneNumber: formattedPhone,
      });
      await syncMemberDataToCloud(true);

      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new CustomEvent('parkon_profile_updated', { detail: { newName: cleanName } }));
      window.dispatchEvent(new CustomEvent('parkon_clubs_updated'));
      window.dispatchEvent(new CustomEvent('parkon_member_synced', { detail: { userName: cleanName } }));

      if (onLoginSuccess) {
        onLoginSuccess(authUserObj);
      }

      setAuthBusy(false);
      onClose();
    } catch (e) {
      console.error('Failed to register member:', e);
      setAuthBusy(false);
      onClose();
    }
  };

  /**
   * 🌟 원스톱 스마트 시작 핸들러:
   * - 뒷자리 4자리 또는 전체 휴대폰 번호 입력 시 클라우드 기존 회원을 먼저 자동 탐색!
   * - 기존 회원이면 1초 만에 기록·클럽 복원 로그인
   * - 신규 회원이면 성함 + 전체 휴대폰 번호로 그 자리에서 즉시 등록 완료
   */
  const handleSmartStart = async () => {
    const digits = authPhone.replace(/\D/g, '');
    const cleanName = authName.trim();
    const validName = Boolean(cleanName && !isPlaceholderName(cleanName) && cleanName.length >= 2);

    if (digits.length < 4) {
      setAuthHint({
        type: 'error',
        text: isJapanese
          ? '携帯番号の下4桁または全桁を入力してください。'
          : '휴대폰 뒷자리 4자리 또는 전체 번호(010-XXXX-XXXX)를 입력해 주세요.',
      });
      authPhoneRef.current?.focus();
      return;
    }

    setAuthBusy(true);
    setAuthHint(null);
    setCandidates([]);

    try {
      // 1) 새로 만들기 강제 모드가 아니면 클라우드에서 기존 가입 기록 먼저 조회
      if (authRegion) {
        saveUserRegionEverywhere(authRegion);
      }
      if (!forceNewForSameLast4) {
        // 먼저 번호만으로 조회해 일치 계정을 확인 (성함 오타나 별명 차이에도 놓치지 않도록)
        const lookupRes = await findMemberCodeByNameAndPhone(undefined, digits);
        if (lookupRes.success && lookupRes.matches && lookupRes.matches.length > 0) {
          const allMatches = lookupRes.matches;
          const exactNameMatches = validName
            ? allMatches.filter((m) => m.userName.replace(/\s+/g, '') === cleanName.replace(/\s+/g, ''))
            : [];

          // 성함까지 정확히 일치하는 1명이 있으면 즉시 자동 로그인!
          if (exactNameMatches.length === 1) {
            await completeRestoreExistingMember(exactNameMatches[0].memberCode, exactNameMatches[0].userName);
            return;
          }

          // 전체 번호(10~11자리)가 일치하는 1명이 있고, 성함을 안 적었거나 동일인이면 즉시 자동 로그인!
          if (allMatches.length === 1 && (!validName || digits.length >= 10)) {
            await completeRestoreExistingMember(allMatches[0].memberCode, allMatches[0].userName);
            return;
          }

          // 뒷자리 4자리만 쳤는데 1명이 매칭되고 성함을 비워둔 경우 -> 즉시 1초 자동 로그인!
          if (allMatches.length === 1 && !validName) {
            await completeRestoreExistingMember(allMatches[0].memberCode, allMatches[0].userName);
            return;
          }

          // 여러 명(가족/동일 뒷자리 4자리) 또는 다른 성함이 이미 있는 경우 -> 본인 터치 선택 카드 표시!
          setAuthBusy(false);
          setCandidates(allMatches);
          return;
        }
      }

      // 2) 클라우드에 기존 기록이 없는 신규 방문자!
      if (digits.length < 10) {
        setAuthBusy(false);
        setAuthHint({
          type: 'new_guide',
          text: `처음 오셨군요! 010을 포함한 전체 휴대폰 번호와 성함을 입력하시면 바로 시작됩니다.`,
        });
        if (!digits.startsWith('01')) {
          setAuthPhone('010-');
        }
        authPhoneRef.current?.focus();
        return;
      }

      if (!validName) {
        setAuthBusy(false);
        setAuthHint({
          type: 'new_guide',
          text: '처음 오셨군요! 스코어카드와 클럽 명부에 표시할 성함을 입력해 주세요.',
        });
        authNameRef.current?.focus();
        return;
      }

      await registerBrandNewMember(cleanName, digits);
    } catch (e: any) {
      setAuthBusy(false);
      setAuthHint({
        type: 'error',
        text: e?.message || '연동 중 일시적인 오류가 발생했습니다. 다시 시도해 주세요.',
      });
    }
  };

  // 프로필: 스코어카드 표시 이름 전환 (실명 or 별명)
  const handleSelectNickname = (nick: string) => {
    ParkOnStorage.setActiveNickname(nick);
    setActiveNicknameState(nick);
    syncSelfPlayerNameToActiveRound(nick);
    flashNotice(true, `✓ 오늘 스코어카드 표시 이름이 '${nick}'(으)로 설정되었습니다.`);
  };

  // 프로필: 공식 실명(본명) 저장
  const handleSaveRealName = async (inputName: string) => {
    const clean = inputName.trim();
    if (!clean || clean.length < 2) return;

    setRealName(clean);
    setEditRealNameInput(clean);

    const currentProf = ParkOnStorage.getUserProfile();
    ParkOnStorage.saveUserProfile({
      ...currentProf,
      realName: clean,
      userName: clean,
    });

    const kUser = ParkOnStorage.getKakaoUser();
    if (kUser) {
      const nextK = { ...kUser, realName: clean };
      ParkOnStorage.setKakaoUser(nextK);
      setCurrentUser(nextK);
    }

    const nicks = ParkOnStorage.getNicknames();
    if (!nicks.includes(clean)) {
      setNicknames(ParkOnStorage.addNickname(clean));
    }
    ParkOnStorage.setActiveNickname(clean);
    setActiveNicknameState(clean);
    syncSelfPlayerNameToActiveRound(clean);

    const code = getSavedMemberCode() || getOrGenerateMemberCode(true);
    await bindMemberCodeToSocialAccount(code, {
      userName: clean,
      phoneNumber: phoneNumber || getSavedUserPhone(),
    });
    await syncMemberDataToCloud(true);

    window.dispatchEvent(new Event('storage'));
    window.dispatchEvent(new CustomEvent('parkon_profile_updated', { detail: { newName: clean } }));
    window.dispatchEvent(new CustomEvent('parkon_clubs_updated'));

    setShowEditRealName(false);
    flashNotice(true, `✓ 공식 실명이 '${clean}'(으)로 저장되었습니다.`);
  };

  // 프로필: 휴대폰 번호 인라인 등록/변경 (기존 번호 계정 및 클럽 수기명부 자동 통합!)
  const handleSaveInlinePhone = async () => {
    const digits = editPhoneInput.replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 11) {
      flashNotice(false, '휴대폰 번호 10~11자리를 정확히 입력해 주세요.');
      return;
    }

    setIsSavingPhone(true);
    const formatted = saveUserPhoneEverywhere(digits);

    try {
      // 혹시 이 휴대폰 번호로 이미 쌓아둔 클라우드 기록(또는 동반자 대리 저장 기록)이 있는지 먼저 확인!
      const lookup = await findMemberCodeByNameAndPhone(undefined, digits);
      const localCode = getSavedMemberCode();
      if (
        lookup.success &&
        lookup.matches &&
        lookup.matches.length === 1 &&
        lookup.matches[0].memberCode !== localCode
      ) {
        const matched = lookup.matches[0];
        await fetchAndRestoreMemberData(matched.memberCode, { verifiedByPhoneOrKakao: true });
        await bindMemberCodeToSocialAccount(matched.memberCode, {
          userName: realName || matched.userName,
          phoneNumber: formatted,
        });
        setPhoneNumber(formatted);
        if (!realName && matched.userName && !isPlaceholderName(matched.userName)) {
          setRealName(matched.userName);
        }
        setIsSavingPhone(false);
        setShowEditPhone(false);
        flashNotice(true, `✓ 기존 '${matched.userName}' 계정 기록(${matched.roundCount || 0}회 완주)과 통합되었습니다!`);
        return;
      }

      const currentProf = ParkOnStorage.getUserProfile() || {};
      const effectiveName = realName || currentProf.userName || ParkOnStorage.getUserDisplayName() || '회원';
      ParkOnStorage.saveUserProfile({
        ...currentProf,
        userName: effectiveName,
        ...(realName ? { realName } : {}),
        phoneNumber: formatted,
      });

      const code = localCode || getOrGenerateMemberCode(true);
      await bindMemberCodeToSocialAccount(code, {
        userName: effectiveName,
        phoneNumber: formatted,
      });
      await syncMemberDataToCloud(true);

      setPhoneNumber(formatted);
      setIsSavingPhone(false);
      setShowEditPhone(false);
      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new CustomEvent('parkon_profile_updated', { detail: { newName: effectiveName } }));
      window.dispatchEvent(new CustomEvent('parkon_clubs_updated'));
      flashNotice(true, `✓ 휴대폰 번호(${formatted})가 안전하게 연동되었습니다!`);
    } catch {
      setIsSavingPhone(false);
      flashNotice(false, '전화번호 저장 중 오류가 발생했습니다.');
    }
  };

  const handleAddNewNickname = () => {
    const clean = newNicknameInput.trim();
    if (!clean) return;
    const updated = ParkOnStorage.addNickname(clean);
    setNicknames(updated);
    setActiveNicknameState(clean);
    setNewNicknameInput('');
    setShowAddNickname(false);
    flashNotice(true, `✓ 친선 라운드용 별명 '${clean}'이(가) 추가되었습니다.`);
  };

  const handleStartEditNickname = (nick: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingNickname(nick);
    setEditingNicknameInput(nick);
    setShowAddNickname(false);
  };

  const handleSaveEditedNickname = () => {
    if (!editingNickname) return;
    const clean = editingNicknameInput.trim();
    if (!clean) return;
    if (clean === editingNickname) {
      setEditingNickname(null);
      setEditingNicknameInput('');
      return;
    }
    const wasActive = activeNickname === editingNickname;
    if (nicknames.includes(editingNickname)) {
      ParkOnStorage.removeNickname(editingNickname);
    }
    const updated = ParkOnStorage.addNickname(clean);
    setNicknames(updated);
    if (wasActive) {
      ParkOnStorage.setActiveNickname(clean);
      setActiveNicknameState(clean);
      const kakao = ParkOnStorage.getKakaoUser();
      if (kakao) {
        ParkOnStorage.setKakaoUser({ ...kakao, aliasName: clean, preferredDisplay: 'ALIAS' });
      }
      window.dispatchEvent(new CustomEvent('parkon_profile_updated', { detail: { newName: clean } }));
    } else {
      const kakao = ParkOnStorage.getKakaoUser();
      if (kakao && kakao.aliasName === editingNickname) {
        ParkOnStorage.setKakaoUser({ ...kakao, aliasName: clean });
      }
    }
    setEditingNickname(null);
    setEditingNicknameInput('');
    flashNotice(true, `✓ 별명이 '${clean}'(으)로 수정되었습니다.`);
  };

  const rawPhoneVal = (phoneNumber || prof?.phoneNumber || '').trim();
  const hasRealPhone = Boolean(rawPhoneVal && rawPhoneVal.replace(/\D/g, '').length >= 10 && rawPhoneVal.replace(/\D/g, '') !== '01012345678');
  const hasConfirmedRealName = isLikelyKoreanRealName(realName);

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fadeIn">
      <div className="bg-white rounded-3xl w-full max-w-sm shadow-2xl border border-stone-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* 상단 헤더 */}
        <div
          className={
            isJapanese
              ? 'bg-[#06C755] py-2.5 px-3.5 sm:py-3 sm:px-4 flex items-center justify-between text-white shadow-xs shrink-0'
              : 'bg-emerald-700 py-2.5 px-3.5 sm:py-3 sm:px-4 flex items-center justify-between text-white shadow-xs shrink-0'
          }
        >
          <div className="flex items-center gap-2 min-w-0">
            {viewMode === 'SMART_AUTH' && showPhoneAuthStep && (
              <button
                type="button"
                data-testid="btn-back-phone-auth-step"
                onClick={() => {
                  setShowPhoneAuthStep(false);
                  setAuthHint(null);
                  setCandidates([]);
                }}
                className="px-2 py-1 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-black cursor-pointer shrink-0 transition"
              >
                ← 이전
              </button>
            )}
            <span className="text-lg sm:text-xl shrink-0">
              {viewMode === 'PROFILE' ? '👑' : showPhoneAuthStep ? '📱' : '⛳'}
            </span>
            <div className="min-w-0">
              <h3 className="font-black text-xs sm:text-sm leading-tight tracking-tight truncate">
                {viewMode === 'PROFILE'
                  ? isJapanese
                    ? 'マイアカウント ＆ ログイン連携'
                    : isEnglish
                    ? 'My Account & Linked Logins'
                    : '내 회원정보 & 로그인 연동 관리'
                  : showPhoneAuthStep
                  ? isJapanese
                    ? '携帯番号で1秒スタート'
                    : isEnglish
                    ? 'Start with Phone Number'
                    : '휴대폰 번호로 1초 시작'
                  : isJapanese
                  ? 'PARKY 1秒スタート'
                  : isEnglish
                  ? 'PARKY 1-Second Start'
                  : '파키 앱 1초 시작'}
              </h3>
              <p className="text-[9.5px] text-emerald-100 font-medium truncate">
                {viewMode === 'PROFILE'
                  ? '휴대폰 · 카카오 · Google 어느 것으로 들어와도 하나로 자동 연동'
                  : showPhoneAuthStep
                  ? '비밀번호 없이 번호와 성함만으로 바로 시작'
                  : '버튼 한 번으로 바로 시작 · 비밀번호 없음'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-white/80 hover:text-white p-1 rounded-lg cursor-pointer transition"
            aria-label="닫기"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 본문 */}
        <div className="p-3 sm:p-3.5 space-y-2.5 overflow-y-auto">
          {statusNotice && (
            <div
              className={`p-2.5 rounded-xl font-black text-xs text-center animate-fadeIn border ${
                statusNotice.ok
                  ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                  : 'bg-rose-100 text-rose-900 border-rose-300'
              }`}
            >
              {statusNotice.text}
            </div>
          )}

          {viewMode === 'PROFILE' ? (
            /* ================= [1. 로그인된 회원 프로필 & 연동 관리 허브] ================= */
            <div className="space-y-2.5 text-xs">
              {/* 카톡 별명('산들바람' 등)만 있거나 휴대폰 미연동 시 친절한 1회 보완 배너 */}
              {(!hasConfirmedRealName || !hasRealPhone) && (
                <div className="bg-amber-50 border-2 border-amber-400 rounded-2xl p-2.5 space-y-1">
                  <p className="text-[11px] font-black text-amber-950 flex items-center gap-1">
                    <span>💡</span>
                    <span>클럽 명부 · 시합 성적표 자동 연동을 완료해 주세요</span>
                  </p>
                  <p className="text-[10.5px] text-amber-900 font-semibold leading-snug">
                    {!hasConfirmedRealName && !hasRealPhone
                      ? '실제 성함(본명)과 휴대폰 번호를 1번만 등록해 두시면 총무님이 올린 클럽 명부·시합 기록과 자동 연결됩니다.'
                      : !hasConfirmedRealName
                      ? '카톡 별명은 친선 라운드용으로 유지되며, 본명을 등록하시면 클럽 월례회 성적표와 정확히 매칭됩니다.'
                      : '휴대폰 번호를 등록해 두시면 다른 기기에서도 뒷자리 4자리만으로 1초 로그인됩니다.'}
                  </p>
                </div>
              )}

              {/* 1. 오늘 라운드 표시 이름 (실명 고정 보호 + 친선 별명 분리) */}
              <div className="space-y-1.5 bg-gradient-to-br from-emerald-50/80 to-amber-50/60 p-2.5 rounded-2xl border border-emerald-300">
                <div className="flex items-center justify-between">
                  <span className="font-black text-emerald-950 text-xs flex items-center gap-1">
                    <span>🏌️</span>
                    <span>실명 및 라운드 표시 이름</span>
                  </span>
                  <span className="text-[9.5px] text-emerald-800 font-bold bg-emerald-100 px-2 py-0.5 rounded-full">
                    클럽·시합 실명 보호
                  </span>
                </div>

                <div className="space-y-1.5 pt-0.5">
                  {/* (A) 본명 행 */}
                  <div
                    onClick={() => realName && handleSelectNickname(realName)}
                    className={`flex items-center justify-between py-2 px-2.5 rounded-xl border transition ${
                      realName ? 'cursor-pointer' : ''
                    } ${
                      realName && activeNickname === realName
                        ? 'bg-emerald-700 text-white border-emerald-800 shadow-2xs'
                        : 'bg-white text-stone-800 border-stone-200'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xs leading-none shrink-0">
                        {realName && activeNickname === realName ? '🔘' : '⚪'}
                      </span>
                      <span className="text-xs font-black truncate">
                        {hasConfirmedRealName
                          ? `${realName} (공식 실명)`
                          : realName
                          ? `${realName} (실명 확인 권장)`
                          : '공식 실명 미등록'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditRealNameInput(realName || '');
                        setShowEditRealName(!showEditRealName);
                      }}
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-black transition cursor-pointer shrink-0 ${
                        hasConfirmedRealName
                          ? realName && activeNickname === realName
                            ? 'bg-white/20 text-white hover:bg-white/30'
                            : 'bg-stone-100 hover:bg-stone-200 text-stone-700 border border-stone-300'
                          : 'bg-amber-400 hover:bg-amber-300 text-stone-950'
                      }`}
                    >
                      ✏️ {hasConfirmedRealName ? '실명 수정' : '실명 등록'}
                    </button>
                  </div>

                  {showEditRealName && (
                    <div className="p-2 bg-white rounded-xl border-2 border-amber-400 space-y-1.5 animate-fadeIn">
                      <div className="text-[10.5px] font-black text-stone-800">
                        공식 클럽 · 시합용 실제 성함 (본명)
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={editRealNameInput}
                          onChange={(e) => setEditRealNameInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleSaveRealName(editRealNameInput);
                          }}
                          placeholder="예: 고희상"
                          className="flex-1 px-2.5 py-1.5 bg-stone-50 border border-stone-300 rounded-lg text-xs font-black text-stone-900 outline-none focus:border-emerald-600"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveRealName(editRealNameInput)}
                          className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-black text-xs rounded-lg cursor-pointer shrink-0"
                        >
                          저장
                        </button>
                      </div>
                    </div>
                  )}

                  {/* (B) 친선 라운드 별명 리스트 */}
                  {nicknames
                    .filter((nick) => nick && nick !== realName && !isPlaceholderName(nick))
                    .map((nick) => {
                      const isSelected = activeNickname === nick;
                      if (editingNickname === nick) {
                        return (
                          <div
                            key={nick}
                            className="flex items-center gap-1.5 bg-white p-1.5 rounded-xl border border-emerald-500 animate-fadeIn"
                          >
                            <input
                              type="text"
                              value={editingNicknameInput}
                              onChange={(e) => setEditingNicknameInput(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleSaveEditedNickname();
                                if (e.key === 'Escape') {
                                  setEditingNickname(null);
                                  setEditingNicknameInput('');
                                }
                              }}
                              placeholder="별명 입력"
                              className="flex-1 px-2 py-1.5 bg-stone-50 border border-stone-300 rounded-lg text-xs font-bold outline-none focus:border-emerald-600"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={handleSaveEditedNickname}
                              className="px-2.5 py-1.5 bg-emerald-700 text-white font-black text-xs rounded-lg cursor-pointer shrink-0"
                            >
                              저장
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingNickname(null);
                                setEditingNicknameInput('');
                              }}
                              className="px-1.5 py-1.5 text-stone-400 hover:text-stone-700 text-xs font-bold cursor-pointer shrink-0"
                            >
                              ✕
                            </button>
                          </div>
                        );
                      }
                      return (
                        <div
                          key={nick}
                          onClick={() => handleSelectNickname(nick)}
                          className={`flex items-center justify-between py-1.5 px-2.5 rounded-xl border transition cursor-pointer ${
                            isSelected
                              ? 'bg-emerald-700 text-white border-emerald-800 shadow-2xs'
                              : 'bg-white hover:bg-stone-50 text-stone-800 border-stone-200'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-xs leading-none shrink-0">{isSelected ? '🔘' : '⚪'}</span>
                            <span className="text-xs font-black truncate">{nick} (별명)</span>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => handleStartEditNickname(nick, e)}
                            className={`text-[11px] font-black px-2 py-1 rounded-lg transition cursor-pointer shrink-0 ${
                              isSelected
                                ? 'bg-white/20 text-white hover:bg-white/30'
                                : 'bg-stone-100 text-stone-700 hover:bg-stone-200 border border-stone-200'
                            }`}
                          >
                            ✏️ 수정
                          </button>
                        </div>
                      );
                    })}

                  {!showAddNickname ? (
                    <button
                      type="button"
                      onClick={() => setShowAddNickname(true)}
                      className="w-full py-1.5 px-2.5 border border-dashed border-emerald-400 bg-white/80 hover:bg-white text-emerald-800 font-black text-[11px] rounded-xl transition flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>친선 라운드용 별명 추가 (선택)</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5 bg-white p-1.5 rounded-xl border border-emerald-500 animate-fadeIn">
                      <input
                        type="text"
                        value={newNicknameInput}
                        onChange={(e) => setNewNicknameInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleAddNewNickname();
                        }}
                        placeholder="별명 입력 (예: 나이스버디)"
                        className="flex-1 px-2 py-1.5 bg-stone-50 border border-stone-300 rounded-lg text-xs font-bold outline-none focus:border-emerald-600"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={handleAddNewNickname}
                        className="px-2.5 py-1.5 bg-emerald-700 text-white font-black text-xs rounded-lg cursor-pointer shrink-0"
                      >
                        추가
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowAddNickname(false);
                          setNewNicknameInput('');
                        }}
                        className="px-1.5 py-1.5 text-stone-400 hover:text-stone-700 text-xs font-bold cursor-pointer shrink-0"
                      >
                        ✕
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* 1.5. 활동 지역 선택 (모바일 통신사 서울 IP 오분류 방지) */}
              <div className="bg-stone-50 border border-stone-200 rounded-2xl p-2.5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-black text-stone-900 text-xs">
                    {isJapanese ? '📍 主な活動エリア' : '📍 주 활동 지역 (시·도)'}
                  </span>
                  <span className="text-[9.5px] font-bold text-stone-500">
                    {isJapanese ? '地域別統計に反映' : '통신사 서울 오표기 방지'}
                  </span>
                </div>
                <select
                  value={userRegion}
                  onChange={async (e) => {
                    const val = e.target.value;
                    setUserRegion(val);
                    saveUserRegionEverywhere(val);
                    await syncMemberDataToCloud(true);
                    window.dispatchEvent(new CustomEvent('parkon_profile_updated'));
                    flashNotice(
                      true,
                      isJapanese
                        ? `✓ 活動エリアを「${val || '未設定'}」に更新しました。`
                        : `✓ 활동 지역이 '${val || '미지정'}'(으)로 저장되었습니다.`
                    );
                  }}
                  className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-xs font-black text-stone-900 outline-none focus:border-emerald-600"
                >
                  <option value="">
                    {isJapanese ? 'エリアを選択（任意）' : '활동 지역 선택 (예: 경북, 대구, 경기...)'}
                  </option>
                  {isJapanese
                    ? JAPAN_REGION_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))
                    : KOREA_REGION_OPTIONS.map((prov) => (
                        <option key={prov} value={prov}>
                          {prov}
                        </option>
                      ))}
                </select>
              </div>

              {/* 2. 연결된 로그인 수단 (휴대폰 번호 + 소셜 로그인 상호 보완 연동) */}
              <div className="bg-stone-50 border border-stone-200 rounded-2xl p-2.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-black text-stone-900 text-xs flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                    <span>연결된 로그인 수단</span>
                  </span>
                  <span className="text-[9.5px] font-extrabold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                    상호 자동 연동
                  </span>
                </div>

                {/* 휴대폰 번호 행 + 인라인 등록/수정 */}
                <div className="bg-white rounded-xl p-2.5 border border-stone-200 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Smartphone className="w-4 h-4 text-emerald-700 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-[9.5px] text-stone-500 font-bold">휴대폰 번호 (뒷자리 4자리 로그인)</div>
                        <div
                          className={`text-xs sm:text-sm font-black font-mono tracking-wider ${
                            hasRealPhone ? 'text-stone-900' : 'text-amber-700'
                          }`}
                        >
                          {hasRealPhone ? formatKoreanPhoneHyphen(rawPhoneVal) : '미등록 (번호 연결 필요)'}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditPhoneInput(hasRealPhone ? formatKoreanPhoneHyphen(rawPhoneVal) : '');
                        setShowEditPhone(!showEditPhone);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[10.5px] font-black cursor-pointer shrink-0 transition ${
                        hasRealPhone
                          ? 'bg-stone-100 hover:bg-stone-200 text-stone-700 border border-stone-300'
                          : 'bg-emerald-700 hover:bg-emerald-800 text-white'
                      }`}
                    >
                      {hasRealPhone ? '✏️ 번호 변경' : '📱 번호 등록'}
                    </button>
                  </div>

                  {showEditPhone && (
                    <div className="pt-1.5 border-t border-stone-100 flex items-center gap-1.5 animate-fadeIn">
                      <input
                        type="tel"
                        inputMode="numeric"
                        value={editPhoneInput}
                        onChange={(e) => setEditPhoneInput(formatKoreanPhoneHyphen(e.target.value))}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSaveInlinePhone();
                        }}
                        placeholder="010-0000-0000"
                        maxLength={13}
                        className="flex-1 px-2.5 py-1.5 bg-stone-50 border border-emerald-500 rounded-lg font-mono font-black text-xs tracking-wider text-stone-900 outline-none"
                        autoFocus
                      />
                      <button
                        type="button"
                        disabled={isSavingPhone}
                        onClick={handleSaveInlinePhone}
                        className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-black text-xs rounded-lg cursor-pointer shrink-0"
                      >
                        {isSavingPhone ? '...' : '연동'}
                      </button>
                    </div>
                  )}
                </div>

                {/* 소셜 계정 연결 상태 또는 원터치 추가 연결 (해제 버튼 제거) */}
                {socialProvider ? (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-black text-emerald-950 truncate">
                        ✅ {socialProvider === 'kakao' ? '카카오톡' : socialProvider === 'line' ? 'LINE' : 'Google'} 1터치 로그인 연결됨
                      </p>
                      {socialEmail && (
                        <p className="text-[10px] text-emerald-700 font-semibold truncate">{socialEmail}</p>
                      )}
                    </div>
                  </div>
                ) : (
                  renderSocialLoginBlock(true)
                )}
              </div>

              {/* 3. 다른 번호로 기록 불러오기 / 가족·동반자 계정 전환 */}
              <div className="pt-1 border-t border-stone-200">
                <button
                  type="button"
                  data-testid="btn-profile-open-lookup"
                  onClick={() => {
                    setAuthPhone('');
                    setAuthName('');
                    setCandidates([]);
                    setAuthHint(null);
                    setForceNewForSameLast4(false);
                    setShowPhoneAuthStep(true);
                    setViewMode('SMART_AUTH');
                  }}
                  className="w-full py-2.5 px-3 bg-stone-100 hover:bg-emerald-50 text-stone-700 hover:text-emerald-900 border border-stone-300 hover:border-emerald-400 font-black text-xs rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-emerald-700" />
                  <span>다른 휴대폰 번호로 로그인 · 기존 기록 불러오기</span>
                </button>
              </div>
            </div>
          ) : !showPhoneAuthStep ? (
            /* ================= [2-A. 초간단 소셜 로그인 2버튼 화면 (A안)] ================= */
            <div data-testid="simple-social-login-screen" className="space-y-3 text-xs text-stone-800 py-1">
              <div className="space-y-2.5">
                {isJapanese ? (
                  <button
                    type="button"
                    disabled={socialLoading}
                    data-testid="btn-login-line-primary"
                    onClick={() => handleSocialLogin('line')}
                    className="w-full py-3.5 px-4 rounded-2xl bg-[#06C755] hover:bg-[#05b34c] text-white text-sm font-black flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] transition disabled:opacity-50 cursor-pointer"
                  >
                    <MessageSquare className="w-4 h-4 fill-white text-white shrink-0" />
                    <span>LINEで1秒スタート</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={socialLoading}
                    data-testid="btn-login-kakao-primary"
                    onClick={() => handleSocialLogin('kakao')}
                    className="w-full py-3.5 px-4 rounded-2xl bg-[#FEE500] hover:bg-[#f5dc00] text-[#191919] text-sm font-black flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] transition disabled:opacity-50 cursor-pointer"
                  >
                    <MessageSquare className="w-4 h-4 fill-[#191919] text-[#191919] shrink-0" />
                    <span>카카오로 1초 시작</span>
                  </button>
                )}

                {isInApp ? (
                  <div className="space-y-1">
                    <button
                      type="button"
                      disabled={socialLoading}
                      data-testid="btn-login-google-inapp-escape"
                      onClick={() => escapeKakaoTalk()}
                      className="w-full py-3 px-4 rounded-2xl bg-stone-100 hover:bg-stone-200 text-stone-800 border border-stone-300 text-xs font-black flex items-center justify-center gap-2 shadow-2xs active:scale-[0.98] transition disabled:opacity-50 cursor-pointer"
                    >
                      <span>🌐</span>
                      <span>Google 로그인 (외부 브라우저에서 열기)</span>
                    </button>
                    <p className="text-[10px] text-stone-500 text-center font-semibold">
                      카톡·인스타 앱 내 브라우저에서는 구글 보안 정책상 외부 브라우저가 필요합니다.
                    </p>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={socialLoading}
                    data-testid="btn-login-google-primary"
                    onClick={() => handleSocialLogin('google')}
                    className="w-full py-3.5 px-4 rounded-2xl bg-stone-900 hover:bg-stone-800 text-white text-sm font-black flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] transition disabled:opacity-50 cursor-pointer"
                  >
                    <span className="w-5 h-5 rounded-full bg-white text-stone-900 text-xs font-black flex items-center justify-center shrink-0">
                      G
                    </span>
                    <span>{isJapanese ? 'Googleで始める' : isEnglish ? 'Continue with Google' : 'Google로 시작'}</span>
                  </button>
                )}
              </div>

              {socialError && (
                <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2 font-bold text-center">
                  {socialError}
                </p>
              )}

              <p className="text-[11px] text-stone-500 text-center font-semibold">
                {isJapanese
                  ? '初回のみお名前を1回確認します · 再訪問はワンタッチで完了'
                  : '최초 1회 이름만 확인하면 끝 · 다음 방문부터는 1터치 자동 로그인'}
              </p>

              {/* 보조: 휴대폰 번호 시작 접기 토글 (한 단계 팝업으로 이동) */}
              <div className="pt-2 border-t border-stone-200 text-center">
                <button
                  type="button"
                  data-testid="btn-open-phone-auth-step"
                  onClick={() => {
                    setAuthHint(null);
                    setCandidates([]);
                    setShowPhoneAuthStep(true);
                  }}
                  className="w-full py-2 text-[11.5px] font-extrabold text-stone-600 hover:text-emerald-800 cursor-pointer transition"
                >
                  {isJapanese
                    ? 'SNSログインが難しいですか？ 携帯番号ですぐ始める ▸'
                    : '소셜 로그인이 어려우신가요? 휴대폰 번호로 바로 시작 ▸'}
                </button>
              </div>

              {hasRegisteredUser && (
                <div className="pt-0.5 text-center">
                  <button
                    type="button"
                    onClick={() => setViewMode('PROFILE')}
                    className="text-[11px] text-stone-600 hover:text-emerald-800 font-bold underline cursor-pointer"
                  >
                    ← 현재 로그인된 내 회원정보로 돌아가기
                  </button>
                </div>
              )}
            </div>
          ) : (
            /* ================= [2-B. 휴대폰 번호 1초 시작 / 소셜 연동 단계] ================= */
            <div data-testid="phone-auth-step-screen" className="space-y-3 text-xs text-stone-800">
              {socialProvider && (
                <div className="bg-emerald-50 border-2 border-emerald-400 rounded-2xl p-2.5 text-center space-y-0.5">
                  <p className="text-[11.5px] font-black text-emerald-950">
                    🔗 {socialProvider === 'kakao' ? '카카오톡' : 'Google'} 계정({socialEmail || '연결됨'}) 연동 대기 중
                  </p>
                  <p className="text-[10px] font-bold text-emerald-800">
                    아래에 휴대폰 번호만 입력하시면 기존 기록과 소셜 계정이 하나로 영구 통합됩니다.
                  </p>
                </div>
              )}

              {/* 휴대폰 번호 (전체 또는 뒷자리 4자리) + 성함 단일 통합 카드 */}
              <div className="bg-white border-2 border-emerald-500 rounded-2xl p-3 sm:p-3.5 shadow-xs space-y-2.5">
                <div className="space-y-1">
                  <label className="font-black text-stone-800 text-[11px] flex items-center justify-between">
                    <span className="flex items-center gap-1">
                      <Smartphone className="w-3.5 h-3.5 text-emerald-700" />
                      <span>
                        {isJapanese
                          ? '携帯番号 (全桁または下4桁)'
                          : '휴대폰 번호 (전체 또는 뒷자리 4자리)'}
                      </span>
                    </span>
                    <span className="text-[9.5px] text-emerald-800 font-extrabold bg-emerald-100 px-1.5 py-0.2 rounded">
                      {isJapanese ? '会員は下4桁OK' : '기존회원 4자리 OK'}
                    </span>
                  </label>
                  <div className="relative">
                    <input
                      ref={authPhoneRef}
                      type="tel"
                      inputMode="numeric"
                      value={authPhone}
                      onChange={(e) => {
                        setAuthPhone(formatSmartPhoneInput(e.target.value));
                        setAuthHint(null);
                        setCandidates([]);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleSmartStart();
                      }}
                      placeholder={
                        isJapanese
                          ? '下4桁 (例: 3399) または 090-0000-0000'
                          : '뒷자리 4자리 (예: 3399) 또는 010-0000-0000'
                      }
                      maxLength={13}
                      className="w-full px-3 py-2.5 bg-stone-50 border-2 border-stone-200 rounded-xl font-black text-sm sm:text-base tracking-wider font-mono outline-none text-stone-900 focus:border-emerald-600 focus:bg-white transition placeholder:text-stone-400 placeholder:text-[11px] placeholder:font-sans placeholder:tracking-normal"
                      autoFocus
                    />
                    {authPhone && (
                      <button
                        type="button"
                        onClick={() => {
                          setAuthPhone('');
                          setAuthHint(null);
                          setCandidates([]);
                          setForceNewForSameLast4(false);
                        }}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 font-bold p-1 cursor-pointer"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="font-black text-stone-800 text-[11px] flex items-center justify-between">
                      <span className="flex items-center gap-1">
                        <span>🏌️</span>
                        <span>{isJapanese ? 'お名前' : '성함'}</span>
                      </span>
                    </label>
                    <input
                      ref={authNameRef}
                      type="text"
                      value={authName}
                      onChange={(e) => {
                        setAuthName(e.target.value);
                        if (authHint) setAuthHint(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleSmartStart();
                      }}
                      placeholder={isJapanese ? 'お名前 (新規の方)' : '신규 시 성함 입력'}
                      className={`w-full px-3 py-2 bg-stone-50 border-2 rounded-xl font-black text-xs sm:text-sm text-stone-900 focus:border-emerald-600 focus:bg-white outline-none transition ${
                        authHint?.type === 'new_guide' && !authName.trim()
                          ? 'border-amber-400 bg-amber-50/40'
                          : 'border-stone-200'
                      }`}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-black text-stone-800 text-[11px] flex items-center justify-between">
                      <span>{isJapanese ? '📍 地域' : '📍 활동 지역'}</span>
                    </label>
                    <select
                      value={authRegion}
                      onChange={(e) => setAuthRegion(e.target.value)}
                      className="w-full px-2.5 py-2 bg-stone-50 border-2 border-stone-200 rounded-xl font-black text-xs text-stone-900 focus:border-emerald-600 focus:bg-white outline-none"
                    >
                      <option value="">{isJapanese ? 'エリア選択' : '시·도 선택'}</option>
                      {isJapanese
                        ? JAPAN_REGION_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))
                        : KOREA_REGION_OPTIONS.map((prov) => (
                            <option key={prov} value={prov}>
                              {prov}
                            </option>
                          ))}
                    </select>
                  </div>
                </div>

                {authHint && (
                  <div
                    role="alert"
                    className={`w-full py-2 px-3 rounded-xl font-black text-xs leading-snug text-center border ${
                      authHint.type === 'new_guide'
                        ? 'bg-amber-50 border-amber-400 text-amber-950'
                        : 'bg-rose-50 border-rose-400 text-rose-700'
                    }`}
                  >
                    {authHint.text}
                  </div>
                )}

                {/* 동일 뒷자리 4자리 보유 회원이 여러 명일 때 원터치 본인 선택 */}
                {candidates.length > 0 && (
                  <div className="bg-emerald-50 border-2 border-emerald-400 rounded-xl p-2.5 space-y-2 animate-fadeIn">
                    <p className="text-[11px] font-black text-emerald-950 text-center">
                      👆 아래에서 본인 성함을 터치하면 바로 로그인됩니다
                    </p>
                    <div className="space-y-1.5">
                      {candidates.map((m) => (
                        <button
                          key={m.memberCode}
                          type="button"
                          disabled={authBusy}
                          onClick={() => completeRestoreExistingMember(m.memberCode, m.userName)}
                          className="w-full py-2.5 px-3 bg-white hover:bg-emerald-700 text-stone-900 hover:text-white border border-emerald-300 rounded-xl font-black text-xs flex items-center justify-between transition cursor-pointer shadow-2xs group"
                        >
                          <span className="flex items-center gap-1.5">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 group-hover:text-amber-300 shrink-0" />
                            <span className="text-sm">{m.userName} 님</span>
                            {m.phoneNumber && (
                              <span className="text-[10.5px] font-mono opacity-75">
                                ({maskPhoneNumber(m.phoneNumber)})
                              </span>
                            )}
                          </span>
                          <span className="text-[10.5px] bg-emerald-100 group-hover:bg-white/20 text-emerald-900 group-hover:text-white px-2 py-0.5 rounded-full">
                            완주 {m.roundCount || 0}회 ▶
                          </span>
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setCandidates([]);
                        setForceNewForSameLast4(true);
                        if (authPhone.replace(/\D/g, '').length < 10) {
                          setAuthPhone('010-');
                        }
                        setAuthHint({
                          type: 'new_guide',
                          text: '새 회원으로 등록합니다. 010을 포함한 전체 휴대폰 번호와 성함을 입력해 주세요.',
                        });
                        authPhoneRef.current?.focus();
                      }}
                      className="w-full text-[10.5px] font-extrabold text-stone-500 hover:text-emerald-800 underline pt-0.5 cursor-pointer"
                    >
                      위에 제 이름이 없어요 (신규 회원으로 시작)
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  disabled={authBusy}
                  onClick={handleSmartStart}
                  className="w-full py-3 bg-gradient-to-r from-emerald-600 via-emerald-700 to-emerald-800 hover:from-emerald-500 hover:to-emerald-700 disabled:opacity-50 text-white font-black text-xs sm:text-sm rounded-xl shadow-md transition active:scale-95 cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
                  <span>
                    {authBusy
                      ? isJapanese
                        ? '確認・連携中...'
                        : '확인 및 연동 중...'
                      : forceNewForSameLast4
                      ? isJapanese
                        ? '⛳ 新規会員としてスタート'
                        : '⛳ 신규 회원으로 바로 시작하기'
                      : isJapanese
                      ? '⛳ 1秒スタート (記録・クラブ自動連携)'
                      : '⛳ 1초 시작하기 (기존 기록 · 클럽 자동연동)'}
                  </span>
                </button>
              </div>

              {hasRegisteredUser && (
                <div className="pt-0.5 text-center">
                  <button
                    type="button"
                    onClick={() => setViewMode('PROFILE')}
                    className="text-[11px] text-stone-600 hover:text-emerald-800 font-bold underline cursor-pointer"
                  >
                    ← 현재 로그인된 내 회원정보로 돌아가기
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
