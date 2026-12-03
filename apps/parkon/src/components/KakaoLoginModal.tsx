'use client';

import React, { useState, useEffect, useRef } from 'react';
import { X, CheckCircle, ShieldCheck, Sparkles, LogOut, User, UserCheck, Edit3, Copy, Check, RefreshCw, KeyRound, Smartphone, Cloud, Search, HelpCircle, MessageSquare, Trash2, ChevronDown, ChevronUp, Plus, Rocket } from 'lucide-react';
import { KakaoAuthUser, ParkOnStorage } from '@/lib/storage';
import { loginWithKakao, logoutKakao } from '@/lib/kakaoAuth';
import {
  bindMemberCodeToSocialAccount,
  getParkOnSocialUser,
  signInParkOnWithGoogle,
  signInParkOnWithKakao,
  signOutParkOnSocial,
} from '@/lib/supabaseAuth';
import { syncSelfPlayerNameToActiveRound } from '@/lib/playerUtils';
import { useTranslation } from '@/lib/i18n/LanguageContext';
import { getOrGenerateMemberCode, getSavedMemberCode, fetchAndRestoreMemberData, syncMemberDataToCloud, normalizeMemberCode, findMemberCodeByNameAndPhone, isPlaceholderName, isMockOrCorruptedRound, maskPhoneNumber, MEMBER_CODE_STORAGE_KEY } from '@/lib/memberCodeUtils';
import { BadgeStorage } from '@/lib/badgeStorage';
import { DEFAULT_USER_PROFILE } from '@/lib/storage';
import { useBackHandler } from '@/lib/backNavigation';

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

function isValidKoreanRealName(name?: string): boolean {
  if (!name) return false;
  const clean = name.trim();
  return /^[가-힣]{2,5}$/.test(clean);
}

function formatFullPhone(p?: string): string {
  if (!p) return '010-0000-0000';
  const clean = p.replace(/[^0-9]/g, '');
  if (clean.length === 11) {
    return `${clean.slice(0, 3)}-${clean.slice(3, 7)}-${clean.slice(7)}`;
  } else if (clean.length === 10) {
    return `${clean.slice(0, 3)}-${clean.slice(3, 6)}-${clean.slice(6)}`;
  }
  return p;
}

export function KakaoLoginModal({
  isOpen,
  onClose,
  onLoginSuccess,
  initialMode = 'login',
  title = '회원 로그인 및 활동명 설정',
  subtitle = '실명과 별명을 설정하고 파크골프 커뮤니티에 참여하세요.',
  initialTab,
  initialName,
  isJoinFlow = false,
}: KakaoLoginModalProps) {
  const { isJapanese, isEnglish } = useTranslation();
  const [currentUser, setCurrentUser] = useState<KakaoAuthUser | null>(null);
  const [memberCode, setMemberCode] = useState('');
  const [realName, setRealName] = useState('');
  const [aliasName, setAliasName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [preferredDisplay, setPreferredDisplay] = useState<'REAL' | 'ALIAS'>('REAL');
  const [isLoading, setIsLoading] = useState(false);
  const [isSavedNotice, setIsSavedNotice] = useState(false);

  // 8자리 회원번호 직접 입력/복원 관련 상태
  const [inputCode, setInputCode] = useState('');
  const [isRestoring, setIsRestoring] = useState(false);
  const [syncStatus, setSyncStatus] = useState<{ success?: boolean; message?: string } | null>(null);
  const [codeCopied, setCodeCopied] = useState(false);
  const [isBackingUp, setIsBackingUp] = useState(false);

  // 화면 모드: 'PROFILE' (로그인 상태) | 'NEW_USER' (미로그인/신규 가입) | 'LOOKUP' (휴대폰 번호로 기존 기록/고유번호 찾기)
  const [viewMode, setViewMode] = useState<'PROFILE' | 'NEW_USER' | 'LOOKUP'>('NEW_USER');

  // 신규 가입 전용 상태 (성함 + 휴대폰 번호)
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newSignupError, setNewSignupError] = useState('');
  const newNameInputRef = useRef<HTMLInputElement | null>(null);
  const newPhoneInputRef = useRef<HTMLInputElement | null>(null);

  // 📱 휴대폰 번호 1초 조회 및 즉시 로그인 전용 상태
  const [inputPhone, setInputPhone] = useState('');
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [lookupResult, setLookupResult] = useState<{
    status: 'FOUND' | 'NOT_FOUND';
    matches?: { memberCode: string; userName: string; clubName?: string; roundCount?: number; medalCount?: number; phoneNumber?: string }[];
    searchedPhone?: string;
  } | null>(null);
  const [lookupError, setLookupError] = useState('');
  const [isRegisteringNew, setIsRegisteringNew] = useState(false);
  const [showDirectCodeInput, setShowDirectCodeInput] = useState(false);

  // 연대기 요약 및 멀티 닉네임 상태
  const [roundCount, setRoundCount] = useState(0);
  const [medalCount, setMedalCount] = useState(0);
  const [nicknames, setNicknames] = useState<string[]>([]);
  const [activeNickname, setActiveNicknameState] = useState('');
  const [newNicknameInput, setNewNicknameInput] = useState('');
    const [showEditRealName, setShowEditRealName] = useState(false);
  const [editRealNameInput, setEditRealNameInput] = useState('');
const [showAddNickname, setShowAddNickname] = useState(false);
  const [showAdvancedSettings, setShowAdvancedSettings] = useState(false);

  // 고유번호 분실 시 찾기 모달/상태
  const [sentToKakaoNotice, setSentToKakaoNotice] = useState(false);

  // Google · 카카오톡 Supabase 소셜 로그인 상태
  const [socialProvider, setSocialProvider] = useState<string>('');
  const [socialEmail, setSocialEmail] = useState<string>('');
  const [socialError, setSocialError] = useState<string>('');
  const [socialLoading, setSocialLoading] = useState<boolean>(false);

  const savedCode = typeof window !== 'undefined' ? getSavedMemberCode() : '';
  const prof = typeof window !== 'undefined' ? ParkOnStorage.getUserProfile() : null;
  const hasValidProfileName = Boolean(prof?.userName && !isPlaceholderName(prof.userName));
  // 진짜 등록된 회원: 카카오 ID가 있거나, (유효한 실명 + 저장된 회원코드가 둘 다 존재할 때)
  const hasRegisteredUser = Boolean(currentUser?.id || (hasValidProfileName && savedCode));

  useEffect(() => {
    if (isOpen) {
      setShowAdvancedSettings(false);
      const u = ParkOnStorage.getKakaoUser();
      setCurrentUser(u);
      const code = getSavedMemberCode();
      setMemberCode(code);
      setSyncStatus(null);
      setSentToKakaoNotice(false);
      setLookupResult(null);
      setLookupError('');
      setNewSignupError('');
      setSocialError('');
      getParkOnSocialUser().then((sbUser) => {
        if (sbUser) {
          setSocialProvider(String(sbUser.app_metadata?.provider || 'google'));
          setSocialEmail(sbUser.email || '');
        } else {
          setSocialProvider('');
          setSocialEmail('');
        }
      });
      const profNowForPhone = ParkOnStorage.getUserProfile();
      const existingPhone = profNowForPhone?.phoneNumber || (typeof window !== 'undefined' ? localStorage.getItem('parkon_user_phone') || '' : '');
      setInputPhone(existingPhone);
      setNewPhone(existingPhone);

      // 연대기 요약 및 닉네임 목록 로딩
      const rounds = ParkOnStorage.getCompletedRounds().filter((r) => !r.isVirtual && !isMockOrCorruptedRound(r));
      setRoundCount(rounds.length);
      try {
        const b = BadgeStorage.getAllBadges();
        const earned = Object.values(b || {}).filter((x: any) => x && x.earnedAt).length;
        setMedalCount(earned);
      } catch {
        setMedalCount(0);
      }

      const nicks = ParkOnStorage.getNicknames();
      setNicknames(nicks);
      const curDisplay = ParkOnStorage.getUserDisplayName();
      setActiveNicknameState(curDisplay);

      const savedCodeNow = getSavedMemberCode();
      const profNow = ParkOnStorage.getUserProfile();
      const hasValidNow = Boolean(profNow?.userName && !isPlaceholderName(profNow.userName));
      const hasRegisteredNow = Boolean(u?.id || (hasValidNow && savedCodeNow));

      // 화면 모드 결정:
      // 1) initialMode가 'find'이면 조회 화면(LOOKUP)
      // 2) 이미 등록된 회원(hasRegisteredNow)이면 회원 정보 화면(PROFILE)
      // 3) 등록되지 않은 신규 방문자면 1초 간편 시작 화면(NEW_USER)
      if (initialMode === 'find') {
        setViewMode('LOOKUP');
      } else if (initialMode === 'new') {
        setViewMode('NEW_USER');
      } else if (hasRegisteredNow && initialMode !== 'login') {
        setViewMode('PROFILE');
      } else if (!hasRegisteredNow) {
        setViewMode('LOOKUP');
      } else {
        setViewMode('PROFILE');
      }

      if (initialName && initialName.trim()) {
        setRealName(initialName.trim());
        setNewName(initialName.trim());
      } else if (u) {
        const uReal = !isPlaceholderName(u.realName) ? u.realName! : (!isPlaceholderName(u.nickname) ? u.nickname : '');
        setRealName(uReal);
        setEditRealNameInput(uReal);
        setNewName(uReal);
        setAliasName(u.aliasName || '');
        setPreferredDisplay(u.preferredDisplay || 'REAL');
      } else {
        const p = ParkOnStorage.getUserProfile();
        const existingName = p?.userName && !isPlaceholderName(p.userName) ? p.userName : '';
        setRealName(existingName);
        setEditRealNameInput(existingName);
        setNewName(existingName);
        setAliasName('');
        setPhoneNumber(p?.phoneNumber || '');
        setPreferredDisplay('REAL');
      }
      setIsSavedNotice(false);
    }
  }, [isOpen, initialMode, initialName]);

  useBackHandler(isOpen, onClose);

  if (!isOpen) return null;

  const handleSocialLogin = async (provider: 'google' | 'kakao') => {
    setSocialError('');
    setSocialLoading(true);
    try {
      const res =
        provider === 'google'
          ? await signInParkOnWithGoogle()
          : await signInParkOnWithKakao();
      if (!res.ok && res.error) {
        setSocialError(res.error);
      }
    } finally {
      setSocialLoading(false);
    }
  };

  const renderSocialLoginBlock = (compact = false) => (
    <div className={`bg-white border border-stone-200/90 rounded-2xl ${compact ? 'p-2.5 space-y-2' : 'p-3 space-y-2'} shadow-2xs`}>
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-black text-stone-800">
          {isJapanese ? 'ワンタッチ簡単ログイン (PC・スマホ自動同期)' : '간편 소셜 로그인 (PC·휴대폰 자동 연동)'}
        </span>
        <span className="text-[9.5px] font-extrabold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
          가입·로그인 동시
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={socialLoading}
          onClick={() => handleSocialLogin('google')}
          className="py-2.5 px-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-xs active:scale-[0.98] transition disabled:opacity-50 cursor-pointer"
        >
          <span className="w-4 h-4 rounded-full bg-white text-stone-900 text-[10px] font-black flex items-center justify-center shrink-0">
            G
          </span>
          <span className="truncate">Google 로그인</span>
        </button>
        <button
          type="button"
          disabled={socialLoading}
          onClick={() => handleSocialLogin('kakao')}
          className="py-2.5 px-2.5 rounded-xl bg-[#FEE500] hover:bg-[#f5dc00] text-[#191919] text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-xs active:scale-[0.98] transition disabled:opacity-50 cursor-pointer"
        >
          <MessageSquare className="w-3.5 h-3.5 fill-[#191919] text-[#191919] shrink-0" />
          <span className="truncate">카카오 로그인</span>
        </button>
      </div>
      {socialError && (
        <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5 font-bold">
          {socialError}
        </p>
      )}
    </div>
  );

  // 1. 7자리 회원번호로 1초 만에 복원 & 자동 로그인
  const handleRestoreByMemberCodeWith = async (codeToRestore: string) => {
    if (!codeToRestore.trim()) {
      setSyncStatus({ success: false, message: '7자리 회원번호를 입력해 주세요.' });
      return;
    }

    setIsRestoring(true);
    setSyncStatus(null);

    const res = await fetchAndRestoreMemberData(codeToRestore.trim(), { verifiedByPhoneOrKakao: true });
    setIsRestoring(false);

    if (res.success) {
      const restoredProf = ParkOnStorage.getUserProfile();
      const restoredPhone = restoredProf?.phoneNumber || (typeof window !== 'undefined' ? localStorage.getItem('parkon_user_phone') || '' : '');
      const boundToSocial = await bindMemberCodeToSocialAccount(res.memberCode, {
        userName: res.userName || restoredProf?.userName,
        phoneNumber: restoredPhone,
      });
      setSyncStatus({
        success: true,
        message: boundToSocial
          ? `✅ 기존 고유번호 [${res.memberCode}]가 ${socialProvider === 'kakao' ? '카카오톡' : 'Google'} 계정에 영구 매칭되었습니다!`
          : res.message,
      });
      const u = ParkOnStorage.getKakaoUser();
      setCurrentUser(u);
      setMemberCode(res.memberCode);
      if (res.userName) {
        setRealName(res.userName);
      }
      if (restoredPhone && restoredPhone.replace(/\D/g, '') !== '01012345678') {
        setPhoneNumber(restoredPhone);
      }
      setViewMode('PROFILE');

      if (onLoginSuccess && u) {
        onLoginSuccess(u);
      }

      setTimeout(() => {
        onClose();
        if (typeof window !== 'undefined') {
          window.location.reload();
        }
      }, 800);
    } else {
      setSyncStatus({ success: false, message: res.message });
    }
  };

  const handleRestoreByMemberCode = () => {
    handleRestoreByMemberCodeWith(inputCode);
  };

  // 2. 현재 내 경기 기록 클라우드 백업
  const handleManualBackup = async () => {
    setIsBackingUp(true);
    const res = await syncMemberDataToCloud();
    setIsBackingUp(false);
    if (res.success) {
      setSyncStatus({ success: true, message: '✓ 현재 모든 경기 기록과 연대기가 클라우드에 안전하게 보관되었습니다!' });
    } else {
      setSyncStatus({ success: false, message: '백업 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.' });
    }
    setTimeout(() => {
      setSyncStatus(null);
    }, 3000);
  };

  // 3. 회원번호 복사
  const handleCopyMemberCode = () => {
    if (!memberCode) return;
    try {
      navigator.clipboard.writeText(memberCode);
      setCodeCopied(true);
      setTimeout(() => setCodeCopied(false), 2000);
    } catch {
      alert(`내 고유 회원번호: ${memberCode}`);
    }
  };

  // 3-1. 폰 변경 대비: 내 카톡 / 클립보드로 번호 전송 보관
  const handleSendToKakao = () => {
    const displayName = realName || ParkOnStorage.getUserDisplayName();
    const backupText = `[파키 앱 (PARKY APP) 평생 고유회원번호]\n👤 회원 성명: ${displayName}\n🔑 고유번호: ${memberCode}\n\n💡 스마트폰을 교체하시거나 컴퓨터(PC)에서 로그인하실 때 이 번호 8자리만 입력하시면 비밀번호 없이 모든 경기 기록과 연대기가 1초 만에 그대로 복원됩니다!\nhttps://www.parkgolfallinone.com`;

    if (navigator.clipboard) {
      navigator.clipboard.writeText(backupText);
    }
    setSentToKakaoNotice(true);
    setTimeout(() => setSentToKakaoNotice(false), 4000);
  };

  // 3-2. 멀티 닉네임 전환 및 관리
  const handleSelectNickname = (nick: string) => {
    ParkOnStorage.setActiveNickname(nick);
    setActiveNicknameState(nick);
    setIsSavedNotice(true);
    setTimeout(() => setIsSavedNotice(false), 2000);
  };

    const handleSaveRealName = (inputName: string) => {
    const clean = inputName.trim();
    if (!clean) return;

    setRealName(clean);
    setEditRealNameInput(clean);

    const currentProf = ParkOnStorage.getUserProfile();
    const updatedProf = {
      ...currentProf,
      realName: clean,
      userName: clean,
    };
    ParkOnStorage.saveUserProfile(updatedProf);

    const kUser = ParkOnStorage.getKakaoUser();
    if (kUser) {
      ParkOnStorage.setKakaoUser({
        ...kUser,
        realName: clean,
      });
    }

    const nicks = ParkOnStorage.getNicknames();
    if (!nicks.includes(clean)) {
      const newNicks = ParkOnStorage.addNickname(clean);
      setNicknames(newNicks);
    } else {
      setNicknames(nicks);
    }

    ParkOnStorage.setActiveNickname(clean);
    setActiveNicknameState(clean);

    syncMemberDataToCloud().catch(() => {});

    setShowEditRealName(false);
    setIsSavedNotice(true);
    setTimeout(() => setIsSavedNotice(false), 2500);
  };

const handleAddNewNickname = () => {
    const clean = newNicknameInput.trim();
    if (!clean) return;
    const updated = ParkOnStorage.addNickname(clean);
    setNicknames(updated);
    setActiveNicknameState(clean);
    setNewNicknameInput('');
    setShowAddNickname(false);
    setIsSavedNotice(true);
    setTimeout(() => setIsSavedNotice(false), 2000);
  };

  const handleRemoveNickname = (nick: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (nicknames.length <= 1) return;
    const updated = ParkOnStorage.removeNickname(nick);
    setNicknames(updated);
    const next = ParkOnStorage.getUserDisplayName();
    setActiveNicknameState(next);
    // do not overwrite realName with nickname
  };

  // 📱 휴대폰 번호 자동 하이픈 포맷터 (010-XXXX-XXXX)
  const formatPhoneWithHyphen = (val: string) => {
    const raw = val.replace(/\D/g, '').slice(0, 11);
    if (raw.length <= 3) return raw;
    if (raw.length <= 7) return `${raw.slice(0, 3)}-${raw.slice(3)}`;
    return `${raw.slice(0, 3)}-${raw.slice(3, 7)}-${raw.slice(7)}`;
  };

  // 📱 휴대폰 번호 1초 조회
  const handleLookupPhone = async () => {
    const cleanDigits = inputPhone.replace(/\D/g, '');
    if (cleanDigits.length < 4) {
      setLookupError(isJapanese ? '携帯番号を4桁以上入力してください。' : '휴대폰 번호를 4자리 이상 입력해 주세요.');
      return;
    }

    setIsLookingUp(true);
    setLookupError('');
    setLookupResult(null);

    try {
      const res = await findMemberCodeByNameAndPhone(undefined, cleanDigits);
      setIsLookingUp(false);

      if (res.success && res.matches && res.matches.length > 0) {
        setLookupResult({
          status: 'FOUND',
          matches: res.matches,
          searchedPhone: inputPhone,
        });

        // 🌟 [대표님 지침]: 1건 명확히 매칭 시 재클릭 대기 없이 즉시 1초 만에 자동 로그인 & 복원 처리!
        if (res.matches.length === 1) {
          const target = res.matches[0];
          setSyncStatus({ success: true, message: `✓ '${target.userName}' 님의 기록을 확인했습니다! 1초 만에 자동 로그인합니다...` });
          handleRestoreByMemberCodeWith(target.memberCode);
          return;
        }
      } else {
        setLookupResult({
          status: 'NOT_FOUND',
          searchedPhone: inputPhone,
        });
      }
    } catch (e: any) {
      setIsLookingUp(false);
      setLookupError(e?.message || (isJapanese ? '照会中にエラーが発生しました。' : '조회 중 오류가 발생했습니다.'));
    }
  };

  // 💾 📱 입력하신 휴대폰 번호로 현재 기기 모든 경기 기록/고유번호 클라우드 안전 보관
  const handleBackupWithPhone = async () => {
    const cleanDigits = inputPhone.replace(/\D/g, '');
    if (cleanDigits.length < 4) {
      setLookupError(isJapanese ? '携帯番号を4桁以上入力してください。' : '휴대폰 번호를 4자리 이상 입력해 주세요.');
      return;
    }
    const formattedPhone = formatPhoneWithHyphen(inputPhone);
    setIsBackingUp(true);
    setLookupError('');
    try {
      const profile = ParkOnStorage.getUserProfile() || {};
      const curName = (initialName && !isPlaceholderName(initialName))
        ? initialName.trim()
        : (ParkOnStorage.getUserDisplayName() || (isJapanese ? 'プレイヤー' : '회원'));

      const updatedProfile = {
        ...profile,
        userName: curName,
        realName: curName,
        phoneNumber: formattedPhone,
        clubName: profile.clubName || '파키 공식 클럽',
      };
      ParkOnStorage.saveUserProfile(updatedProfile);

      if (typeof window !== 'undefined') {
        localStorage.setItem('parkon_user_phone', formattedPhone);
        localStorage.setItem('parkon_player_name', curName);
      }

      const curCode = getSavedMemberCode() || getOrGenerateMemberCode();
      setMemberCode(curCode);
      setPhoneNumber(formattedPhone);

      await bindMemberCodeToSocialAccount(curCode, {
        userName: curName,
        phoneNumber: formattedPhone,
      });
      await syncMemberDataToCloud();
      setIsBackingUp(false);
      setSyncStatus({
        success: true,
        message: isJapanese
          ? `✓ 全ラウンド記録が携帯番号[${formattedPhone}]に安全に保管されました！`
          : `✓ 회원님의 모든 경기 기록과 8자리 고유번호가 [${formattedPhone}] 번호로 안전하게 보관되었습니다!`
      });
      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new CustomEvent('parkon_profile_updated', { detail: { newName: curName } }));
      setTimeout(() => {
        onClose();
      }, 1600);
    } catch (e: any) {
      setIsBackingUp(false);
      setLookupError(isJapanese ? '保管中にエラーが発生しました。' : '보관 처리 중 오류가 발생했습니다.');
    }
  };

  // 📱 미등록 번호: 새 평생 고유번호 즉시 발급받고 시작
  const handleRegisterNewWithPhone = async () => {
    setIsRegisteringNew(true);
    const cleanDigits = inputPhone.replace(/\D/g, '');
    const formattedPhone = formatPhoneWithHyphen(inputPhone);
    const existingName = ParkOnStorage.getUserDisplayName();
    const effectiveName = (initialName && !isPlaceholderName(initialName)) 
      ? initialName.trim() 
      : (existingName && !isPlaceholderName(existingName) ? existingName : (isJapanese ? 'パークゴルファー' : '파크골퍼'));

    try {
      const profile = ParkOnStorage.getUserProfile() || {};
      ParkOnStorage.saveUserProfile({
        ...profile,
        userName: effectiveName,
        phoneNumber: formattedPhone,
        nationalGrade: profile.nationalGrade && profile.nationalGrade !== '기록 준비중' ? profile.nationalGrade : '정회원',
        clubName: profile.clubName || '파키 공식 클럽',
      });

      const guestUser: KakaoAuthUser = {
        id: 'phone_' + (cleanDigits || Date.now()),
        nickname: effectiveName,
        realName: effectiveName,
        aliasName: effectiveName,
        preferredDisplay: 'REAL',
        connectedAt: new Date().toISOString(),
      };
      ParkOnStorage.setKakaoUser(guestUser);
      setCurrentUser(guestUser);

      if (typeof window !== 'undefined') {
        localStorage.setItem('parkon_user_phone', formattedPhone);
      }

      // 8자리 회원번호 발급 (기존 발급된 코드가 있으면 유지)
      const newCode = getSavedMemberCode() || getOrGenerateMemberCode();
      setMemberCode(newCode);

      if (typeof window !== 'undefined') {
        localStorage.setItem('parkon_welcomed', 'true');
      }

      syncSelfPlayerNameToActiveRound(effectiveName);

      // 즉시 로그인 상태 반영 (네트워크 지연으로 로그인 멈춤 방지)
      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new CustomEvent('parkon_profile_updated', { detail: { newName: effectiveName } }));

      if (onLoginSuccess) {
        onLoginSuccess(guestUser);
      }

      // 클라우드 및 Supabase 소셜 계정에 백그라운드 영구 매칭·백업
      bindMemberCodeToSocialAccount(newCode, {
        userName: effectiveName,
        phoneNumber: formattedPhone,
      }).catch(() => {});
      syncMemberDataToCloud().catch(() => {});

      setIsRegisteringNew(false);
      onClose();
    } catch (e) {
      console.error('Failed to register new member with phone:', e);
      setIsRegisteringNew(false);
      onClose();
    }
  };

  // ⛳ 2. 미로그인 신규 가입: 성함 + 휴대폰 번호로 8자리 평생 고유번호 즉시 발급
  const handleRegisterNewUser = async () => {
    const cleanName = newName.trim();
    const cleanDigits = newPhone.replace(/\D/g, '');
    const formattedPhone = formatPhoneWithHyphen(newPhone);
    const hasValidName = Boolean(cleanName && !isPlaceholderName(cleanName));
    const hasValidPhone = cleanDigits.length >= 10;

    if (!hasValidName || !hasValidPhone) {
      setNewSignupError(
        isJapanese
          ? '⚠️ お名前と携帯電話番号の両方を入力してください。'
          : '⚠️ 성명과 휴대폰 번호를 모두 입력해 주세요.'
      );
      if (!hasValidName) {
        newNameInputRef.current?.focus();
      } else {
        newPhoneInputRef.current?.focus();
      }
      return;
    }

    setNewSignupError('');
    setIsRegisteringNew(true);

    try {
      const profile = ParkOnStorage.getUserProfile() || {};
      ParkOnStorage.saveUserProfile({
        ...profile,
        userName: cleanName,
        realName: cleanName,
        phoneNumber: formattedPhone,
        nationalGrade: profile.nationalGrade && profile.nationalGrade !== '기록 준비중' ? profile.nationalGrade : '정회원',
        clubName: profile.clubName || '',
        activeNickname: cleanName,
        nicknames: [cleanName],
      });

      const guestUser: KakaoAuthUser = {
        id: 'user_' + (cleanDigits || Date.now()),
        nickname: cleanName,
        realName: cleanName,
        aliasName: cleanName,
        preferredDisplay: 'REAL',
        connectedAt: new Date().toISOString(),
      };
      ParkOnStorage.setKakaoUser(guestUser);
      setCurrentUser(guestUser);

      if (typeof window !== 'undefined') {
        if (formattedPhone) {
          localStorage.setItem('parkon_user_phone', formattedPhone);
        }
        localStorage.setItem('parkon_player_name', cleanName);
        localStorage.setItem('parkon_active_nickname', cleanName);
        localStorage.setItem('parkon_nicknames', JSON.stringify([cleanName]));
      }

      // 8자리 회원번호 즉석 신규 발급
      const newCode = getOrGenerateMemberCode(true);
      setMemberCode(newCode);

      if (typeof window !== 'undefined') {
        localStorage.setItem('parkon_welcomed', 'true');
      }

      syncSelfPlayerNameToActiveRound(cleanName);

      // 즉시 로그인 상태 반영 (네트워크 지연으로 로그인 멈춤 방지)
      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new CustomEvent('parkon_profile_updated', { detail: { newName: cleanName } }));

      if (onLoginSuccess) {
        onLoginSuccess(guestUser);
      }

      // 클라우드 및 Supabase에 백그라운드 영구 백업
      syncMemberDataToCloud().catch(() => {});

      setIsRegisteringNew(false);
      onClose();
    } catch (e) {
      console.error('Failed to register new member:', e);
      setIsRegisteringNew(false);
      onClose();
    }
  };

  // 4. 카카오 1초 로그인
  const handleLogin = async () => {
    setIsLoading(true);
    try {
      const rName = realName.trim() || (isJapanese ? 'プレイヤー' : '회원');
      const aName = aliasName.trim() || (isJapanese ? 'ゴルファー' : '골퍼');
      const effectiveName =
        (preferredDisplay === 'ALIAS' ? aName : rName) ||
        rName ||
        (isJapanese ? 'プレイヤー' : '회원');

      const profile = ParkOnStorage.getUserProfile();
      ParkOnStorage.saveUserProfile({
        ...profile,
        userName: effectiveName,
        phoneNumber: phoneNumber.trim(),
      });
      getOrGenerateMemberCode();

      const user = await loginWithKakao({
        realName: rName,
        aliasName: aName,
        preferredDisplay: preferredDisplay,
      });
      if (isJapanese) {
        user.provider = 'line';
      }
      setCurrentUser(user);
      syncSelfPlayerNameToActiveRound(effectiveName);

      // 클라우드에 자동 백업
      syncMemberDataToCloud().catch(() => {});

      if (onLoginSuccess) {
        onLoginSuccess(user);
      }
      setIsLoading(false);
      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new CustomEvent('parkon_profile_updated', { detail: { newName: effectiveName } }));
      onClose();
    } catch (e) {
      console.error(e);
      setIsLoading(false);
      alert(isJapanese ? 'LINEログイン中に問題が発生しました。もう一度お試しください。' : '카카오 로그인 중 문제가 발생했습니다. 다시 시도해 주세요.');
    }
  };

  // 5. 프로필 저장 완료
  const handleSaveProfile = () => {
    const rName = realName.trim() || (isJapanese ? 'プレイヤー' : '회원');
    const aName = aliasName.trim() || (isJapanese ? 'ゴルファー' : '골퍼');
    const effectiveName = preferredDisplay === 'ALIAS' ? aName : rName;

    const profile = ParkOnStorage.getUserProfile();
    ParkOnStorage.saveUserProfile({
      ...profile,
      userName: effectiveName,
      phoneNumber: phoneNumber.trim(),
    });

    let effectiveUser: KakaoAuthUser;
    if (currentUser) {
      effectiveUser = {
        ...currentUser,
        realName: rName,
        aliasName: aName,
        preferredDisplay: preferredDisplay,
        nickname: effectiveName,
        provider: isJapanese ? 'line' : (currentUser.provider || 'kakao'),
      };
      ParkOnStorage.setKakaoUser(effectiveUser);
      setCurrentUser(effectiveUser);
    } else {
      effectiveUser = {
        id: (isJapanese ? 'line_user_' : 'kakao_user_') + Date.now(),
        nickname: effectiveName,
        realName: rName,
        aliasName: aName,
        preferredDisplay: preferredDisplay,
        provider: isJapanese ? 'line' : 'kakao',
        connectedAt: new Date().toISOString(),
      };
      ParkOnStorage.setKakaoUser(effectiveUser);
      setCurrentUser(effectiveUser);
    }

    setIsSavedNotice(true);
    syncSelfPlayerNameToActiveRound(effectiveName);
    syncMemberDataToCloud().catch(() => {});

    window.dispatchEvent(new Event('storage'));
    window.dispatchEvent(new CustomEvent('parkon_profile_updated', { detail: { newName: effectiveName } }));

    if (onLoginSuccess) {
      onLoginSuccess(effectiveUser);
    }

    setTimeout(() => {
      setIsSavedNotice(false);
      onClose();
    }, 600);
  };

  // 6. 로그아웃
  const handleLogout = () => {
    if (window.confirm(isJapanese ? 'ログアウト(連携解除)しますか？' : '카카오 계정 연동을 해제(로그아웃)하시겠습니까?')) {
      logoutKakao();
      setCurrentUser(null);
      window.dispatchEvent(new Event('storage'));
      alert(isJapanese ? 'ログアウトしました。' : '로그아웃되었습니다.');
      onClose();
    }
  };

  // 7. 제로 베이스 초기화 (손오공/홍길동 등 임시 프로필 및 고유번호 완전 백지 리셋)
  const handleResetToZeroBase = () => {
    if (window.confirm(isJapanese
      ? '保存された一時プロフィールと会員番号を完全に消去し、ゼロベース（初期白紙状態）にリセットしますか？\n\nスマホの会員番号で新しくログインできます。'
      : '브라우저에 저장된 임시 프로필과 고유번호를 완전히 비우고 [깨끗한 제로 베이스(백지 상태)]로 리셋하시겠습니까?\n\n휴대폰의 8자리(또는 기존 7자리) 고유번호로 새로 로그인하실 수 있습니다.')) {
      try {
        localStorage.removeItem(MEMBER_CODE_STORAGE_KEY);
      } catch {}
      ParkOnStorage.saveUserProfile({
        ...DEFAULT_USER_PROFILE,
        userName: '',
        phoneNumber: '',
      });
      ParkOnStorage.setKakaoUser(null);
      logoutKakao();
      setCurrentUser(null);
      setMemberCode('');
      setRealName('');
      setPhoneNumber('');
      setAliasName('');
      setInputCode('');
      setViewMode('NEW_USER');
      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new CustomEvent('parkon_profile_updated'));
      alert(isJapanese ? 'ゼロベースに初期化されました。スマホの会員番号を入力してください。' : '✓ 제로 베이스로 깨끗하게 초기화되었습니다. 휴대폰의 8자리 고유번호를 입력해 주세요!');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fadeIn">
      <div className="bg-white rounded-3xl w-full max-w-sm shadow-2xl border border-stone-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className={isJapanese ? 'bg-[#06C755] py-2.5 px-3.5 sm:py-3 sm:px-4 flex items-center justify-between text-white shadow-xs shrink-0' : 'bg-emerald-700 py-2.5 px-3.5 sm:py-3 sm:px-4 flex items-center justify-between text-white shadow-xs shrink-0'}>
          <div className="flex items-center gap-2">
            <span className="text-lg sm:text-xl">
              {viewMode === 'PROFILE' ? '👑' : viewMode === 'NEW_USER' ? '⛳' : '📱'}
            </span>
            <div>
              <h3 className="font-black text-xs sm:text-sm leading-tight tracking-tight">
                {viewMode === 'PROFILE'
                  ? (isJapanese ? '会員情報 ＆ 高速同期' : isEnglish ? 'Official Member Profile' : '내 회원정보 & 1초 자동로그인')
                  : viewMode === 'NEW_USER'
                  ? (isJapanese ? 'PARKY 1秒簡単スタート' : isEnglish ? 'PARKY Quick Start' : '파키 1초 간편 시작')
                  : (isJapanese ? '📱 携帯番号で1秒記録検索' : isEnglish ? 'Find by Phone Number' : '📱 휴대폰 번호로 1초 내 기록 찾기')}
              </h3>
              <p className="text-[9.5px] text-emerald-100 font-medium">
                {viewMode === 'PROFILE'
                  ? (isJapanese
                      ? 'パスワード不要・8桁番号でどこでもすぐ利用'
                      : '비밀번호 없이 8자리 고유번호로 어디서든 즉시 이용')
                  : viewMode === 'NEW_USER'
                  ? (isJapanese
                      ? 'お名前とお電話番号だけで永久8桁会員番号を自動発行'
                      : '성함과 휴대폰 번호만 적으시면 평생 8자리 고유번호가 자동 발급됩니다.')
                  : (isJapanese
                      ? '電話番号だけでマイ8桁会員番号と年代記を呼び出します'
                      : '비밀번호 없이 휴대폰 번호 하나로 내 고유번호와 기록을 바로 찾습니다.')}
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

        {/* Content */}
        <div className="p-3 sm:p-3.5 space-y-2.5 overflow-y-auto">
          {viewMode === 'PROFILE' ? (
            /* ================= [1. 로그인 상태 모달 (기존 회원)] ================= */
            <div className="space-y-2 text-xs">
              {/* 1. "오늘 라운드에 사용할 이름 선택" (대표님 지침: 본명 고정 분리 & 실명 수정 지원) */}
              <div className="space-y-1.5 bg-gradient-to-br from-emerald-50/80 to-amber-50/80 p-2.5 rounded-xl border-2 border-emerald-300/80">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 font-black text-emerald-950 text-xs">
                    <span className="text-sm">🏌️</span>
                    <span>{isJapanese ? '今日ラウンドで使用するお名前' : isEnglish ? 'Select Name for Today\'s Round' : '오늘 라운드에 사용할 이름 선택'}</span>
                  </div>
                  <span className="text-[9.5px] text-emerald-800 font-bold bg-emerald-100/80 px-2 py-0.5 rounded-full border border-emerald-300/80">
                    스코어카드 표시용
                  </span>
                </div>

                {/* 칩 / 라디오 리스트 */}
                <div className="space-y-1 pt-0.5">
                  {/* (A) 고정 본명(실명) 행 */}
                  {(() => {
                    const isHangulReal = isValidKoreanRealName(realName);
                    const isSelected = activeNickname === realName;
                    const labelText = isHangulReal ? `${realName} (본명)` : `${realName || '이름 미등록'} (임시 등록명)`;

                    return (
                      <div
                        onClick={() => realName && handleSelectNickname(realName)}
                        className={`flex items-center justify-between py-1.5 px-2.5 rounded-lg border transition cursor-pointer active:scale-98 ${
                          isSelected
                            ? 'bg-emerald-700 text-white border-emerald-800 shadow-2xs'
                            : 'bg-white hover:bg-stone-50 text-stone-800 border-stone-200'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xs leading-none shrink-0">
                            {isSelected ? '🔘' : '⚪'}
                          </span>
                          <span className={`text-xs font-black tracking-tight truncate ${isSelected ? 'text-white' : 'text-stone-900'}`}>
                            {labelText}
                          </span>
                          {isSelected && (
                            <span className="text-[9px] bg-amber-400 text-emerald-950 font-black px-1.5 py-0.2 rounded-full shrink-0">
                              {isJapanese ? '適用中' : isEnglish ? 'Active' : '현재 적용 중'}
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditRealNameInput(realName || '');
                            setShowEditRealName(!showEditRealName);
                          }}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-black transition cursor-pointer shrink-0 shadow-2xs flex items-center gap-1 ${
                            isHangulReal
                              ? (isSelected ? 'bg-white/20 text-white hover:bg-white/30' : 'bg-stone-100 hover:bg-stone-200 text-stone-700 border border-stone-300')
                              : 'bg-amber-400 hover:bg-amber-300 text-stone-950 border border-amber-500 font-extrabold'
                          }`}
                          title="실제 성함 수정"
                        >
                          <span>✏️</span>
                          <span>{isHangulReal ? '본명 수정' : '실명 등록'}</span>
                        </button>
                      </div>
                    );
                  })()}

                  {/* 본명 수정 인라인 폼 */}
                  {showEditRealName && (
                    <div className="p-2 bg-amber-50 rounded-lg border-2 border-amber-300 space-y-1.5 animate-fadeIn shadow-xs">
                      <div className="flex items-center justify-between text-[11px] font-black text-amber-950">
                        <span className="flex items-center gap-1">
                          <span>✏️</span>
                          <span>실제 성함 (본명) 등록/수정</span>
                        </span>
                        <span className="text-[9.5px] text-amber-800 font-bold">공식 기록·대회 확인용</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={editRealNameInput}
                          onChange={(e) => setEditRealNameInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleSaveRealName(editRealNameInput);
                          }}
                          placeholder="성명 입력"
                          className="flex-1 px-2.5 py-1.5 bg-white border border-amber-400 rounded-md text-xs font-black text-stone-900 outline-none focus:border-emerald-600 shadow-inner"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveRealName(editRealNameInput)}
                          className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-black text-xs rounded-md transition active:scale-95 cursor-pointer shrink-0"
                        >
                          저장
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowEditRealName(false)}
                          className="px-2 py-1.5 text-stone-400 hover:text-stone-700 text-xs font-bold cursor-pointer shrink-0"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  )}

                  {/* (B) 라운드용 닉네임 리스트 (본명 외 추가된 닉네임들) */}
                  {nicknames.filter((nick) => nick !== realName).map((nick) => {
                    const isSelected = activeNickname === nick;

                    return (
                      <div
                        key={nick}
                        onClick={() => handleSelectNickname(nick)}
                        className={`flex items-center justify-between py-1.5 px-2.5 rounded-lg border transition cursor-pointer active:scale-98 ${
                          isSelected
                            ? 'bg-emerald-700 text-white border-emerald-800 shadow-2xs'
                            : 'bg-white hover:bg-stone-50 text-stone-800 border-stone-200'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xs leading-none shrink-0">
                            {isSelected ? '🔘' : '⚪'}
                          </span>
                          <span className={`text-xs font-black tracking-tight truncate ${isSelected ? 'text-white' : 'text-stone-900'}`}>
                            {nick}
                          </span>
                          {isSelected && (
                            <span className="text-[9px] bg-amber-400 text-emerald-950 font-black px-1.5 py-0.2 rounded-full shrink-0">
                              {isJapanese ? '適用中' : isEnglish ? 'Active' : '현재 적용 중'}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={(e) => handleRemoveNickname(nick, e)}
                          className={`p-1 rounded-md hover:bg-rose-100 hover:text-rose-700 transition cursor-pointer shrink-0 ${
                            isSelected ? 'text-emerald-200 hover:text-rose-200' : 'text-stone-400'
                          }`}
                          title="닉네임 삭제"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}

                  {/* + 라운드용 이름 추가하기 버튼 또는 인풋 */}
                  {!showAddNickname ? (
                    <button
                      type="button"
                      onClick={() => setShowAddNickname(true)}
                      className="w-full py-1.5 px-2.5 border border-dashed border-emerald-400/80 hover:border-emerald-600 bg-white/70 hover:bg-white text-emerald-800 font-black text-[11px] rounded-lg transition flex items-center justify-center gap-1 cursor-pointer shadow-2xs"
                    >
                      <Plus className="w-3 h-3" />
                      <span>{isJapanese ? 'ラウンド用の名前を追加' : isEnglish ? 'Add Round Name' : '라운드용 이름 추가 (예: 나이스버디, 파크도사)'}</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5 bg-white p-1.5 rounded-lg border border-emerald-500 shadow-2xs animate-fadeIn">
                      <input
                        type="text"
                        value={newNicknameInput}
                        onChange={(e) => setNewNicknameInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleAddNewNickname();
                        }}
                        placeholder="새 라운드 이름 입력 (예: 나이스버디)"
                        className="flex-1 px-2 py-1.5 bg-stone-50 border border-stone-300 rounded-md text-xs font-bold outline-none focus:border-emerald-600"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={handleAddNewNickname}
                        className="px-2.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-black text-xs rounded-md transition active:scale-95 cursor-pointer shrink-0"
                      >
                        {isJapanese ? '追加' : isEnglish ? 'Add' : '추가'}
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

              {isSavedNotice && (
                <div className="p-2 bg-emerald-100 text-emerald-800 font-black rounded-lg text-center text-[11px] animate-fadeIn border border-emerald-300">
                  ✓ {isJapanese ? '活動名が正常に変更されました！' : '프로필 정보가 정상 반영되었습니다!'}
                </div>
              )}

              {/* 2. 내 계정 기본 정보 (대표님 지침: 휴대폰 번호 전체 노출 최우선 배치, 연대기 요약 제거) */}
              <div className="bg-gradient-to-br from-amber-50 via-amber-100/50 to-emerald-50 border-2 border-amber-300 rounded-xl p-2.5 shadow-2xs space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 font-black text-amber-950 text-xs">
                    <span className="text-sm">👑</span>
                    <span>{isJapanese ? 'マイ公式アカウント情報' : isEnglish ? 'Official Account' : '내 계정 기본 정보'}</span>
                  </div>
                  <span className="text-[9.5px] bg-amber-400 text-amber-950 font-black px-1.5 py-0.2 rounded-full">
                    {isJapanese ? '永久安心保管' : isEnglish ? 'Permanent' : '안심 영구 보관'}
                  </span>
                </div>

                {/* 1. 연결된 휴대폰 (미등록 시 가짜번호 대신 미등록 표출 + 기존 번호·고유번호 1초 매칭 버튼) */}
                {(() => {
                  const rawPhoneVal = (phoneNumber || prof?.phoneNumber || '').trim();
                  const hasRealPhone = Boolean(rawPhoneVal && rawPhoneVal.replace(/\D/g, '') !== '01012345678');
                  return (
                    <div className="flex items-center justify-between bg-white rounded-lg p-2 border border-amber-200 shadow-2xs gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Smartphone className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-[9px] text-stone-500 font-bold leading-none mb-0.5">
                            {isJapanese ? '連携電話番号' : isEnglish ? 'Connected Phone' : '연결된 휴대폰'}
                          </div>
                          <span className={`text-xs sm:text-sm font-black tracking-wider font-mono ${hasRealPhone ? 'text-stone-900' : 'text-amber-700'}`}>
                            {hasRealPhone ? formatFullPhone(rawPhoneVal) : (isJapanese ? '未登録' : '미등록')}
                          </span>
                        </div>
                      </div>
                      {!hasRealPhone ? (
                        <button
                          type="button"
                          data-testid="btn-match-phone-code"
                          onClick={() => {
                            setInputPhone('');
                            setLookupResult(null);
                            setLookupError('');
                            setShowDirectCodeInput(true);
                            setViewMode('LOOKUP');
                          }}
                          className="text-[10px] text-white font-black bg-emerald-700 hover:bg-emerald-800 px-2.5 py-1 rounded-full shadow-2xs shrink-0 cursor-pointer"
                        >
                          🔗 기존번호 매칭
                        </button>
                      ) : isValidKoreanRealName(realName) ? (
                        <span className="text-[9.5px] text-emerald-800 font-black bg-emerald-100 px-2 py-0.5 rounded-full border border-emerald-300 shrink-0">
                          실명 확인됨 ✓
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditRealNameInput(realName || '');
                            setShowEditRealName(true);
                          }}
                          className="text-[9.5px] text-amber-900 font-black bg-amber-200 hover:bg-amber-300 px-2 py-0.5 rounded-full border border-amber-400 shrink-0 cursor-pointer animate-pulse"
                          title="실제 성함을 등록해 주세요"
                        >
                          본명 등록 필요 ✏️
                        </button>
                      )}
                    </div>
                  );
                })()}

                {/* 2. 8자리 평생 고유번호 표시 & 복사 (대표님 지침: 휴대폰 바로 밑에 배치) */}
                <div className="flex items-center justify-between bg-white rounded-lg p-2 border border-amber-200 shadow-2xs">
                  <div className="flex items-center gap-2">
                    <KeyRound className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <div>
                      <div className="text-[9px] text-stone-500 font-bold leading-none mb-0.5">
                        {isJapanese ? '8桁会員番号 (パスワード不要)' : isEnglish ? '8-digit Member Code' : '8자리 평생 고유번호 (비밀번호 없음)'}
                      </div>
                      <span className="text-sm sm:text-base font-black text-stone-900 tracking-wider font-mono">
                        {memberCode || '미발급 (신규 등록 필요)'}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyMemberCode}
                    className={`flex items-center gap-1 px-2 py-1 rounded-md text-[10.5px] font-black transition active:scale-95 cursor-pointer shadow-2xs ${
                      codeCopied
                        ? 'bg-emerald-600 text-white'
                        : 'bg-amber-400 hover:bg-amber-300 text-stone-950'
                    }`}
                  >
                    {codeCopied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{codeCopied ? (isJapanese ? 'コピー済' : '복사됨!') : (isJapanese ? '번호 복사' : '번호 복사')}</span>
                  </button>
                </div>
              </div>

              {/* Google · 카카오 소셜 계정 연결 상태 / 원터치 연결 */}
              {socialProvider ? (
                <div className="bg-emerald-50/80 border border-emerald-200 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-black text-emerald-900 truncate">
                      ✅ {socialProvider === 'kakao' ? '카카오톡' : 'Google'} 계정 연결됨
                    </p>
                    {socialEmail && (
                      <p className="text-[10px] text-emerald-700 font-semibold truncate">{socialEmail}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await signOutParkOnSocial();
                      setSocialProvider('');
                      setSocialEmail('');
                      setSyncStatus({ success: true, message: '소셜 계정 연결을 해제했습니다.' });
                    }}
                    className="shrink-0 px-2.5 py-1 rounded-lg bg-white border border-stone-200 text-[10px] font-extrabold text-stone-600 hover:bg-stone-100 cursor-pointer inline-flex items-center gap-1"
                  >
                    <LogOut className="w-3 h-3" />
                    로그아웃
                  </button>
                </div>
              ) : (
                renderSocialLoginBlock(true)
              )}

              {/* 하단 단일 액션 배치 (대표님 절대 원칙 지침: 로그아웃/전환/초기화 전면 제거, 오직 기록/번호 다시 찾기 버튼만 단정하게 유지) */}
              <div className="pt-1.5 border-t border-stone-200">
                <button
                  type="button"
                  data-testid="btn-profile-open-lookup"
                  onClick={() => {
                    setInputPhone('');
                    setLookupResult(null);
                    setLookupError('');
                    if (socialProvider) setShowDirectCodeInput(true);
                    setViewMode('LOOKUP');
                  }}
                  className="w-full py-2.5 px-3 bg-stone-100 hover:bg-emerald-50 text-stone-700 hover:text-emerald-900 border border-stone-300 hover:border-emerald-400 font-black text-xs rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs active:scale-98"
                >
                  <Smartphone className="w-3.5 h-3.5 text-emerald-700" />
                  <span>
                    {socialProvider
                      ? (isJapanese
                        ? '🔗 既存の携帯番号・8桁会員番号をこのアカウントに連携'
                        : `🔗 ${socialProvider === 'kakao' ? '카카오' : 'Google'} 계정에 기존 전화번호 · 고유번호 매칭`)
                      : (isJapanese
                        ? '📱 携帯番号で既存記録・会員番号を再照会'
                        : '📱 내 휴대폰 번호로 기존 기록/고유번호 다시 찾기')}
                  </span>
                </button>
              </div>
            </div>
          ) : viewMode === 'NEW_USER' ? (
            /* ================= [2. 미로그인/최초 접속자 전용 모달 (신규 가입 흐름)] ================= */
            <div className="space-y-3 text-xs text-stone-800">
              {/* Google · 카카오톡 1초 가입·로그인 */}
              {renderSocialLoginBlock()}

              {/* 안내문 */}
              <div className="bg-gradient-to-br from-emerald-50 via-emerald-100/50 to-amber-50 border border-emerald-300 rounded-2xl p-3 text-center space-y-1 shadow-2xs">
                <div className="inline-flex items-center gap-1 text-xs font-black text-emerald-950">
                  <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                  <span>{isJapanese ? 'PARKYへようこそ！' : '파키에 오신 것을 환영합니다!'}</span>
                </div>
                <p className="text-[11px] text-stone-600 font-bold leading-snug">
                  {isJapanese
                    ? 'お名前と携帯番号をご入力いただくだけで、永久8桁会員番号が自動発行されます。'
                    : '성함과 휴대폰 번호만 적으시면 평생 8자리 고유번호가 자동 발급됩니다.'}
                </p>
              </div>

              {/* 입력 필드 2개 & 메인 버튼 */}
              <div className="bg-white border-2 border-emerald-500/80 rounded-2xl p-3 sm:p-3.5 shadow-2xs space-y-2.5">
                {/* 1. 성함 (또는 필드 닉네임) */}
                <div className="space-y-1">
                  <label className="font-black text-stone-800 text-[11px] flex items-center justify-between">
                    <span className="flex items-center gap-1">
                      <span>🏌️</span>
                      <span>{isJapanese ? 'お名前 (または愛称)' : '성함 (또는 필드 닉네임)'}</span>
                    </span>
                    <span className="text-[9.5px] text-emerald-700 font-bold bg-emerald-50 px-1.5 py-0.2 rounded border border-emerald-200">
                      {isJapanese ? 'スコア表示' : '스코어보드 표시'}
                    </span>
                  </label>
                  <input
                    ref={newNameInputRef}
                    type="text"
                    value={newName}
                    onChange={(e) => {
                      setNewName(e.target.value);
                      if (newSignupError) setNewSignupError('');
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleRegisterNewUser();
                    }}
                    placeholder={isJapanese ? 'お名前を入力' : '성명 입력'}
                    className={`w-full px-3 py-2 bg-stone-50 border rounded-xl font-black text-xs text-stone-900 focus:border-emerald-600 focus:bg-white outline-none transition ${
                      newSignupError && !newName.trim() ? 'border-rose-500 bg-rose-50/40' : 'border-stone-300'
                    }`}
                    autoFocus
                  />
                </div>

                {/* 2. 휴대폰 번호 */}
                <div className="space-y-1">
                  <label className="font-black text-stone-800 text-[11px] flex items-center justify-between">
                    <span className="flex items-center gap-1">
                      <Smartphone className="w-3 h-3 text-emerald-700" />
                      <span>{isJapanese ? '携帯電話番号' : '휴대폰 번호'}</span>
                    </span>
                    <span className="text-[9.5px] text-amber-800 font-bold bg-amber-50 px-1.5 py-0.2 rounded border border-amber-200">
                      {isJapanese ? '必須・紛失防止用' : '필수 · 기록 분실 방지용'}
                    </span>
                  </label>
                  <input
                    ref={newPhoneInputRef}
                    type="tel"
                    inputMode="numeric"
                    value={newPhone}
                    onChange={(e) => {
                      setNewPhone(formatPhoneWithHyphen(e.target.value));
                      if (newSignupError) setNewSignupError('');
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleRegisterNewUser();
                    }}
                    placeholder="010-0000-0000"
                    maxLength={13}
                    className={`w-full px-3 py-2 bg-stone-50 border rounded-xl font-mono font-black text-sm tracking-wider text-stone-900 focus:border-emerald-600 focus:bg-white outline-none transition ${
                      newSignupError && newPhone.replace(/\D/g, '').length < 10 ? 'border-rose-500 bg-rose-50/40' : 'border-stone-300'
                    }`}
                  />
                </div>

                {newSignupError && (
                  <div
                    data-testid="kakao-signup-error"
                    role="alert"
                    className="w-full py-2 px-3 bg-rose-50 border-2 border-rose-400 rounded-xl text-rose-700 font-black text-xs text-center shadow-xs"
                  >
                    {newSignupError}
                  </div>
                )}

                {/* 메인 버튼 */}
                <button
                  type="button"
                  disabled={isRegisteringNew}
                  onClick={handleRegisterNewUser}
                  className="w-full py-2.5 sm:py-3 bg-gradient-to-r from-emerald-600 via-emerald-700 to-emerald-800 hover:from-emerald-500 hover:to-emerald-700 disabled:opacity-50 text-white font-black text-xs sm:text-sm rounded-xl shadow-md transition active:scale-95 cursor-pointer flex items-center justify-center gap-1.5 border border-emerald-700"
                >
                  <span className="text-sm">⛳</span>
                  <span>{isRegisteringNew ? (isJapanese ? '発行中...' : '발급 처리 중...') : (isJapanese ? '⛳ 8桁会員番号を発行してスタート' : '⛳ 8자리 고유번호 발급받고 시작하기')}</span>
                </button>
              </div>

              {/* 하단 링크: 이미 회원이신가요? */}
              <div className="pt-0.5 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setInputPhone('');
                    setLookupResult(null);
                    setLookupError('');
                    setViewMode('LOOKUP');
                  }}
                  className="text-[11px] text-stone-600 hover:text-emerald-800 font-black cursor-pointer transition inline-flex items-center gap-1 group"
                >
                  <span>{isJapanese ? 'すでに会員ですか？' : '이미 회원이신가요?'}</span>
                  <span className="text-emerald-700 underline underline-offset-2 group-hover:text-emerald-900">
                    {isJapanese ? '[携帯番号でマイ記録呼出 ▶]' : '[휴대폰 번호로 내 기록 불러오기 ▶]'}
                  </span>
                </button>
              </div>
            </div>
          ) : (
            /* ================= [3. 📱 휴대폰 번호 1초 내 기록 찾기 (LOOKUP)] ================= */
            <div className="space-y-2.5 text-xs text-stone-800">
              {/* 소셜 로그인 중이면 중복 로그인 버튼 대신 영구 매칭 배너 표출 */}
              {socialProvider ? (
                <div className="bg-emerald-50 border-2 border-emerald-400 rounded-2xl p-2.5 text-center space-y-0.5">
                  <p className="text-[11.5px] font-black text-emerald-950">
                    🔗 {socialProvider === 'kakao' ? '카카오톡' : 'Google'} 계정({socialEmail || '연결됨'})에 기존 번호 영구 매칭
                  </p>
                  <p className="text-[10px] font-bold text-emerald-800">
                    기존 휴대폰 번호 조회 또는 8자리 고유번호 입력 시 지금 로그인한 계정에 영구 연동됩니다.
                  </p>
                </div>
              ) : (
                renderSocialLoginBlock()
              )}

              {/* 안내 문구 */}
              <div className="bg-emerald-50/80 border border-emerald-200 rounded-2xl p-2.5 text-center space-y-1">
                <div className="inline-flex items-center gap-1 text-[11px] font-black text-emerald-900">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                  <span>{isJapanese ? 'お名前・パスワード不要！1秒照会' : '성함이나 비밀번호 없이 휴대폰 번호로 1초 조회!'}</span>
                </div>
                <p className="text-[10px] text-stone-600 font-bold leading-relaxed">
                  {isJapanese
                    ? '携帯番号を入力すると、マイ8桁会員番号とこれまでの全ラウンド記録を呼び出します。'
                    : '휴대폰 번호를 입력하시면 본인의 8자리 고유번호와 누적 완주·메달 기록을 즉시 불러옵니다.'}
                </p>
              </div>

              {/* 단일 입력 필드 & 메인 액션 버튼 */}
              <div className="bg-white border-2 border-emerald-500 rounded-2xl p-3 shadow-sm space-y-2.5">
                <div className="space-y-1">
                  <label className="font-black text-stone-800 text-[11px] flex items-center justify-between">
                    <span className="flex items-center gap-1">
                      <Smartphone className="w-3.5 h-3.5 text-emerald-700" />
                      <span>{isJapanese ? '携帯電話番号' : '휴대폰 번호'}</span>
                    </span>
                    <span className="text-[9.5px] text-emerald-700 font-extrabold bg-emerald-100 px-1.5 py-0.2 rounded">
                      {isJapanese ? '自動ハイフン' : '자동 하이픈'}
                    </span>
                  </label>
                  <div className="relative">
                    <input
                      type="tel"
                      value={inputPhone}
                      onChange={(e) => {
                        const formatted = formatPhoneWithHyphen(e.target.value);
                        setInputPhone(formatted);
                        setLookupResult(null);
                        setLookupError('');
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleLookupPhone();
                      }}
                      placeholder="010-0000-0000 (휴대폰 번호 입력)"
                      maxLength={13}
                      className="w-full px-3.5 py-2.5 bg-stone-50 border-2 border-stone-200 rounded-xl font-black text-base sm:text-lg tracking-wider font-mono outline-none text-stone-900 focus:border-emerald-600 focus:bg-white transition placeholder:text-stone-400 placeholder:text-xs placeholder:font-sans shadow-inner"
                      autoFocus
                    />
                    {inputPhone && (
                      <button
                        type="button"
                        onClick={() => {
                          setInputPhone('');
                          setLookupResult(null);
                          setLookupError('');
                        }}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 font-bold p-1 cursor-pointer"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                </div>

                {/* 2대 메인 액션: 1. 내 기록 찾기(불러오기), 2. 현재 기록 보관하기 */}
                <div className="grid grid-cols-2 gap-2 pt-0.5">
                  <button
                    type="button"
                    disabled={isLookingUp || inputPhone.replace(/\D/g, '').length < 4}
                    onClick={handleLookupPhone}
                    className="py-2.5 sm:py-3 px-2 bg-emerald-700 hover:bg-emerald-800 active:scale-95 disabled:opacity-50 text-white font-black text-xs sm:text-sm rounded-xl shadow-md transition flex items-center justify-center gap-1.5 cursor-pointer border border-emerald-800"
                  >
                    <Search className="w-4 h-4 text-amber-300 shrink-0" />
                    <span>{isLookingUp ? (isJapanese ? '照会中...' : '조회 중...') : (isJapanese ? '🔍 記録呼出' : '🔍 내 기록 찾기')}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isBackingUp || inputPhone.replace(/\D/g, '').length < 4}
                    onClick={handleBackupWithPhone}
                    className="py-2.5 sm:py-3 px-2 bg-amber-500 hover:bg-amber-400 active:scale-95 disabled:opacity-50 text-stone-950 font-black text-xs sm:text-sm rounded-xl shadow-md transition flex items-center justify-center gap-1.5 cursor-pointer border border-amber-600"
                  >
                    <Cloud className="w-4 h-4 text-emerald-950 shrink-0" />
                    <span>{isBackingUp ? (isJapanese ? '保管中...' : '보관 중...') : (isJapanese ? '💾 記録保管' : '💾 내 기록 보관')}</span>
                  </button>
                </div>
              </div>

              {/* 에러 문구 */}
              {lookupError && (
                <div className="p-2.5 bg-rose-100 text-rose-800 font-bold text-xs rounded-xl text-center animate-fadeIn border border-rose-200">
                  {lookupError}
                </div>
              )}

              {/* 2. 번호 조회 후 즉시 표출 결과창 (인라인 카드) */}
              {lookupResult?.status === 'FOUND' && lookupResult.matches && lookupResult.matches.length > 0 && (
                <div className="space-y-2 animate-scaleUp">
                  {lookupResult.matches.map((m, idx) => (
                    <div
                      key={idx}
                      className="bg-gradient-to-br from-emerald-50 via-emerald-100/50 to-amber-50 border-2 border-emerald-500 rounded-2xl p-3 text-center shadow-lg space-y-2"
                    >
                      <div className="text-xs sm:text-sm font-black text-stone-900 leading-snug">
                        <span className="text-emerald-800 text-sm sm:text-base">{m.userName}</span> 님의 고유번호는
                      </div>
                      <div className="bg-white border-2 border-emerald-600 rounded-xl py-1.5 px-3 inline-block shadow-inner">
                        <span className="text-lg sm:text-xl font-black font-mono tracking-wider text-emerald-950">
                          [ {m.memberCode} ]
                        </span>
                        <span className="text-xs font-bold text-stone-500 ml-1.5">입니다.</span>
                      </div>
                      <div className="text-[11px] font-bold text-stone-700 bg-white/80 py-1 px-2.5 rounded-xl border border-emerald-200 flex items-center justify-center gap-2">
                        <span>누적 완주: <strong className="text-emerald-900 font-black">{m.roundCount || 0}회</strong></span>
                        <span className="text-stone-300">|</span>
                        <span>메달: <strong className="text-amber-700 font-black">{m.medalCount || 0}개</strong></span>
                      </div>
                      <button
                        type="button"
                        disabled={isRestoring}
                        onClick={() => handleRestoreByMemberCodeWith(m.memberCode)}
                        className="w-full py-2.5 sm:py-3 bg-gradient-to-r from-emerald-600 via-emerald-700 to-emerald-800 hover:from-emerald-500 hover:to-emerald-600 text-white font-black text-xs sm:text-sm rounded-xl shadow-lg transition active:scale-95 cursor-pointer flex items-center justify-center gap-2 border border-emerald-700"
                      >
                        <Sparkles className="w-4 h-4 text-amber-300" />
                        <span>{isRestoring ? '기록 복원 및 로그인 중...' : '🚀 이 기록으로 바로 시작하기'}</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {lookupResult?.status === 'NOT_FOUND' && (
                <div className="bg-gradient-to-br from-amber-50 via-amber-100/60 to-emerald-50 border-2 border-amber-400 rounded-2xl p-3 text-center shadow-sm space-y-2.5 animate-scaleUp">
                  <div className="text-amber-950 font-bold text-xs leading-relaxed">
                    서버에 등록된 기존 기록이 없습니다.<br />
                    성함을 입력하시면 <strong className="text-emerald-900 font-black underline underline-offset-2">[{inputPhone}]</strong> 번호로 1초 만에 즉시 연동됩니다!
                  </div>

                  <div className="bg-white p-2.5 rounded-xl border border-amber-300 space-y-2">
                    <input
                      type="text"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="성명 입력"
                      className="w-full px-3 py-2 bg-stone-50 border-2 border-emerald-500 rounded-xl text-xs font-black text-stone-900 outline-none focus:bg-white shadow-inner"
                      autoFocus
                    />
                    <button
                      type="button"
                      disabled={isRegisteringNew || !newName.trim()}
                      onClick={async () => {
                        const cleanN = newName.trim();
                        if (!cleanN) return;
                        await handleRegisterNewWithPhone();
                      }}
                      className="w-full py-2.5 bg-gradient-to-r from-emerald-600 via-emerald-700 to-emerald-800 hover:from-emerald-500 text-white font-black text-xs rounded-xl shadow-md transition active:scale-95 cursor-pointer flex items-center justify-center gap-1.5 border border-emerald-700 disabled:opacity-50"
                    >
                      <Sparkles className="w-4 h-4 text-amber-300" />
                      <span>{isRegisteringNew ? '연동 및 로그인 중...' : '⛳ 이 성함으로 1초 로그인 & 시작하기'}</span>
                    </button>
                  </div>
                </div>
              )}

                            {/* 8자리 고유번호 직접 입력 보조 토글 (선택 옵션) */}
              <div className="pt-0.5 text-center">
                <button
                  type="button"
                  onClick={() => setShowDirectCodeInput(!showDirectCodeInput)}
                  className="text-[10.5px] text-stone-500 hover:text-emerald-800 font-bold underline underline-offset-2 cursor-pointer transition inline-flex items-center gap-1"
                >
                  <KeyRound className="w-3 h-3 text-stone-400" />
                  <span>
                    {showDirectCodeInput
                      ? (isJapanese ? '📱 携帯番号入力に戻る' : '📱 휴대폰 번호 입력으로 돌아가기')
                      : (isJapanese ? '🔑 8桁の会員番号を直接入力' : '🔑 혹시 8자리 고유번호를 직접 입력하시겠습니까?')}
                  </span>
                </button>
              </div>

              {showDirectCodeInput && (
                <div className="p-2.5 bg-stone-50 border border-stone-200 rounded-xl space-y-2 animate-fadeIn">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={inputCode}
                      onChange={(e) => setInputCode(e.target.value.toUpperCase())}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleRestoreByMemberCode();
                      }}
                      placeholder="예: PKYA-7788"
                      className="flex-1 px-2.5 py-1.5 bg-white border border-stone-300 rounded-lg font-black text-xs uppercase font-mono outline-none focus:border-emerald-600"
                    />
                    <button
                      type="button"
                      disabled={isRestoring}
                      onClick={handleRestoreByMemberCode}
                      className="py-1.5 px-3 bg-stone-800 hover:bg-stone-900 text-white font-black text-xs rounded-lg transition cursor-pointer shrink-0"
                    >
                      {isRestoring ? '...' : '로그인'}
                    </button>
                  </div>
                </div>
              )}

              {syncStatus && (
                <div
                  className={`p-2.5 rounded-xl font-black text-xs leading-relaxed text-center animate-fadeIn ${
                    syncStatus.success
                      ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                      : 'bg-rose-100 text-rose-900 border border-rose-300'
                  }`}
                >
                  {syncStatus.message}
                </div>
              )}

              {/* 하단 링크군 (기존 회원 정보로 돌아가기 or 신규 가입 화면으로 전환) */}
              <div className="pt-1 border-t border-stone-200/80 flex items-center justify-center gap-3 text-[11px]">
                {hasRegisteredUser && (
                  <button
                    type="button"
                    onClick={() => setViewMode('PROFILE')}
                    className="text-stone-600 hover:text-emerald-800 font-bold underline transition cursor-pointer"
                  >
                    {isJapanese ? '← マイ会員情報' : '← 내 회원정보'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setViewMode('NEW_USER')}
                  className="text-stone-600 hover:text-emerald-800 font-black cursor-pointer transition inline-flex items-center gap-1 group"
                >
                  <span>{isJapanese ? '初めてですか？' : '처음 오셨나요?'}</span>
                  <span className="text-emerald-700 underline underline-offset-2 group-hover:text-emerald-900">
                    {isJapanese ? '[8桁新規発行 ▶]' : '[새 8자리 발급 ▶]'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
