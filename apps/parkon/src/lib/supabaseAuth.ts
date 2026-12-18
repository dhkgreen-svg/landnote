'use client';

import { User } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { ParkOnStorage, KakaoAuthUser } from './storage';
import {
  fetchAndRestoreMemberData,
  findMemberCodeByNameAndPhone,
  getOrGenerateMemberCode,
  getSavedMemberCode,
  getSavedUserPhone,
  isPlaceholderName,
  saveUserPhoneEverywhere,
  syncMemberDataToCloud,
} from './memberCodeUtils';

const SOCIAL_HYDRATED_KEY = 'parkon_social_hydrated_uid_v1';

const NON_REALNAME_ALIAS_KEYWORDS = [
  '산들바람',
  '나이스',
  '버디',
  '이글',
  '홀인원',
  '파크',
  '골프',
  '골퍼',
  '도사',
  '왕언니',
  '멋쟁이',
  '공주',
  '왕자',
  '타이거',
  '싱글',
  '초보',
  '회장',
  '총무',
];

/**
 * 카카오·구글 프로필명이 클럽 명부/시합 채점표에 쓸 수 있는 한글 실명(2~4자)인지 판별
 * 별명('산들바람', 'tiger77' 등)이면 별명(aliasName)으로 분리 보관하고 실명을 보호합니다.
 */
export function isLikelyKoreanRealName(name?: string | null): boolean {
  if (!name) return false;
  const clean = name.trim();
  if (isPlaceholderName(clean)) return false;
  if (!/^[가-힣]{2,4}$/.test(clean)) return false;
  if (NON_REALNAME_ALIAS_KEYWORDS.some((kw) => clean.includes(kw))) return false;
  return true;
}

export async function signInParkOnWithGoogle(): Promise<{ ok: boolean; error?: string }> {
  try {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
        queryParams: { prompt: 'select_account' },
      },
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Google 로그인 중 오류가 발생했습니다.' };
  }
}

export async function signInParkOnWithKakao(): Promise<{ ok: boolean; error?: string }> {
  try {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'kakao',
      options: {
        redirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
      },
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : '카카오 로그인 중 오류가 발생했습니다.' };
  }
}

export async function signInParkOnWithLine(): Promise<{ ok: boolean; error?: string; notConfigured?: boolean }> {
  try {
    const statusRes = await fetch('/api/auth/line?action=status', { cache: 'no-store' });
    const statusJson = await statusRes.json().catch(() => ({ configured: false }));
    if (!statusJson?.configured) {
      return {
        ok: false,
        notConfigured: true,
        error:
          'LINE公式ログイン連携は準備中です。Googleログインまたは携帯番号・お名前で今すぐご利用いただけます。',
      };
    }
    if (typeof window !== 'undefined') {
      window.location.href = '/api/auth/line';
    }
    return { ok: true };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : 'LINEログインの接続中にエラーが発生しました。',
    };
  }
}

export async function signOutParkOnSocial(): Promise<void> {
  try {
    await supabase.auth.signOut();
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem(SOCIAL_HYDRATED_KEY);
    }
  } catch {
    // ignore
  }
}

export async function getParkOnSocialUser(): Promise<User | null> {
  try {
    const { data } = await supabase.auth.getSession();
    return data?.session?.user || null;
  } catch {
    return null;
  }
}

/**
 * 현재 기기의 내부 계정 식별키와 휴대폰 번호·실명을 Google/카카오 소셜 계정에 영구 매칭하여
 * 어떤 기기에서 어떤 로그인 방법을 써도 100% 동일 계정으로 열리도록 보장합니다.
 */
export async function confirmSocialNicknameInSupabase(confirmedName: string): Promise<void> {
  try {
    const clean = confirmedName.trim();
    if (!clean) return;
    await supabase.auth.updateUser({
      data: {
        parkon_social_name_confirmed: true,
        nickname: clean,
      },
    });
  } catch {
    // ignore offline or unauthenticated update error
  }
}

export async function bindMemberCodeToSocialAccount(
  memberCode: string,
  options?: { userName?: string; phoneNumber?: string }
): Promise<boolean> {
  try {
    const cleanCode = memberCode.trim().toUpperCase();
    if (!cleanCode) return false;
    const { data } = await supabase.auth.getSession();
    const user = data?.session?.user;
    if (!user) return false;

    const patch: Record<string, string> = {
      parkon_member_code: cleanCode,
    };
    if (options?.userName && !isPlaceholderName(options.userName)) {
      patch.nickname = options.userName.trim();
    }
    if (options?.phoneNumber) {
      const digits = options.phoneNumber.replace(/\D/g, '');
      if (digits.length >= 8 && digits !== '01012345678') {
        patch.phone_number = options.phoneNumber.trim();
      }
    }

    const { error } = await supabase.auth.updateUser({ data: patch });
    if (!error && typeof window !== 'undefined') {
      sessionStorage.setItem(SOCIAL_HYDRATED_KEY, user.id);
      localStorage.setItem('parkon_device_verified_code_v2', cleanCode);
    }
    return !error;
  } catch {
    return false;
  }
}

/**
 * 카카오/Google 로그인 세션으로부터 기존 휴대폰/이메일 계정을 자동 탐색해 One-ID로 통합 복원하고,
 * 카톡 별명('산들바람' 등)과 클럽·시합용 실명을 안전하게 분리 보존합니다.
 */
export async function hydrateParkOnFromSupabaseUser(user: User): Promise<void> {
  if (typeof window === 'undefined' || !user) return;

  const alreadyHydratedUid = sessionStorage.getItem(SOCIAL_HYDRATED_KEY);
  const meta = user.user_metadata || {};
  const socialName = String(
    meta.nickname || meta.full_name || meta.name || (user.email ? user.email.split('@')[0] : '') || ''
  ).trim();
  const avatarUrl = String(meta.avatar_url || meta.picture || '').trim();
  let cloudMemberCode = String(meta.parkon_member_code || '').trim();
  const cloudPhoneNumber = String(meta.phone_number || meta.phone || user.phone || '').trim();

  const localMemberCode = getSavedMemberCode();
  const localPhone = getSavedUserPhone();

  // 0. [One-ID 자동 브릿지]: 소셜 계정에 아직 내부 코드가 바인딩되지 않았더라도,
  //    휴대폰 번호 또는 이메일로 기존 가입된 계정이 클라우드에 있으면 중복 계정을 만들지 않고 즉시 연결!
  if (!cloudMemberCode && alreadyHydratedUid !== user.id) {
    const candidatePhone = cloudPhoneNumber || localPhone;
    if (candidatePhone || user.email) {
      try {
        const lookup = await findMemberCodeByNameAndPhone(
          undefined,
          candidatePhone || undefined,
          user.email || undefined
        );
        if (lookup.success && lookup.matches && lookup.matches.length === 1) {
          cloudMemberCode = lookup.matches[0].memberCode;
          await bindMemberCodeToSocialAccount(cloudMemberCode, {
            userName: lookup.matches[0].userName,
            phoneNumber: lookup.matches[0].phoneNumber || candidatePhone,
          });
        }
      } catch {}
    }
  }

  // 1. 이미 매칭된 클라우드 계정이 있으면 다른 기기(PC/새 폰)에서도 즉시 기록·클럽 무손실 복원
  if (cloudMemberCode && cloudMemberCode !== localMemberCode && alreadyHydratedUid !== user.id) {
    sessionStorage.setItem(SOCIAL_HYDRATED_KEY, user.id);
    const res = await fetchAndRestoreMemberData(cloudMemberCode, {
      verifiedByPhoneOrKakao: true,
    });
    if (res.success) {
      localStorage.setItem('parkon_device_verified_code_v2', cloudMemberCode.trim().toUpperCase());
      window.dispatchEvent(new Event('parkon_profile_updated'));
      window.dispatchEvent(new Event('parkon_member_synced'));
      return;
    }
  }

  // 2. 실명(본명) vs 카톡/구글 별명 자동 분리 보호
  const existingProfile = ParkOnStorage.getUserProfile();
  const existingKakao = ParkOnStorage.getKakaoUser();

  const existingRealCandidate = (existingProfile?.realName || existingProfile?.userName || '').trim();
  const hasConfirmedLocalRealName = isLikelyKoreanRealName(existingRealCandidate);
  const socialIsRealName = isLikelyKoreanRealName(socialName);

  const preservedRealName = hasConfirmedLocalRealName
    ? existingRealCandidate
    : socialIsRealName
    ? socialName
    : '';

  const preservedAliasName = !socialIsRealName && socialName && !isPlaceholderName(socialName)
    ? socialName
    : existingKakao?.aliasName || '';

  const resolvedDisplayName =
    preservedRealName ||
    (existingProfile?.userName && !isPlaceholderName(existingProfile.userName) ? existingProfile.userName : '') ||
    preservedAliasName ||
    '파크골퍼';

  const effectivePhone = localPhone || saveUserPhoneEverywhere(cloudPhoneNumber);
  const nextNicknames = Array.from(
    new Set(
      [
        preservedRealName,
        preservedAliasName,
        ...(Array.isArray(existingProfile?.nicknames) ? existingProfile.nicknames : []),
      ].filter((x) => x && !isPlaceholderName(x))
    )
  );

  // 최초 1회 소셜 로그인 시: 닉네임 1칸 확인 미니 팝업 안내 (이미 확인 완료했거나 클라우드 복원된 기존 회원은 생략)
  const confirmedKey = `parkon_social_name_confirmed_${user.id}`;
  let isNameAlreadyConfirmed = Boolean(meta.parkon_social_name_confirmed) || Boolean(cloudMemberCode);
  try {
    if (localStorage.getItem(confirmedKey) === '1') {
      isNameAlreadyConfirmed = true;
    }
  } catch {}

  const skipInitialCloudSync = !isNameAlreadyConfirmed;

  ParkOnStorage.saveUserProfile({
    ...existingProfile,
    userName: resolvedDisplayName,
    ...(preservedRealName ? { realName: preservedRealName } : {}),
    ...(effectivePhone ? { phoneNumber: effectivePhone } : {}),
    ...(user.email ? { email: user.email } : {}),
    ...(nextNicknames.length > 0 ? { nicknames: nextNicknames } : {}),
  }, skipInitialCloudSync);

  const providerName = String(user.app_metadata?.provider || 'kakao');
  const socialAuthUser: KakaoAuthUser = {
    ...(existingKakao || {}),
    id: existingKakao?.id || `sb_${user.id.slice(0, 12)}`,
    nickname: resolvedDisplayName,
    realName: preservedRealName || existingKakao?.realName || '',
    aliasName: preservedAliasName,
    preferredDisplay: preservedRealName ? (existingKakao?.preferredDisplay || 'REAL') : 'ALIAS',
    clubAliases: existingKakao?.clubAliases || {},
    profileImageUrl: avatarUrl || existingKakao?.profileImageUrl || '',
    email: user.email || existingKakao?.email || '',
    provider: providerName === 'google' ? ('google' as any) : 'kakao',
    connectedAt: existingKakao?.connectedAt || new Date().toISOString(),
  };
  ParkOnStorage.setKakaoUser(socialAuthUser, skipInitialCloudSync);

  if (!isNameAlreadyConfirmed) {
    try {
      const promptedKey = `parkon_name_confirm_prompted_${user.id}`;
      if (sessionStorage.getItem(promptedKey) !== '1') {
        sessionStorage.setItem(promptedKey, '1');
        const suggested =
          (socialName && !isPlaceholderName(socialName) ? socialName : '') ||
          (resolvedDisplayName && !isPlaceholderName(resolvedDisplayName) ? resolvedDisplayName : '');
        window.dispatchEvent(
          new CustomEvent('parkon_prompt_social_nickname', {
            detail: {
              userId: user.id,
              provider: providerName,
              suggestedName: suggested,
            },
          })
        );
      }
    } catch {}
  }

  // 3. 내부 계정 키 자동 동기화 및 소셜 계정 영구 바인딩 (최초 이름 확인이 남은 경우 확인 완료 후 업로드)
  const ensuredCode = localMemberCode || getOrGenerateMemberCode(true);
  if (alreadyHydratedUid !== user.id) {
    sessionStorage.setItem(SOCIAL_HYDRATED_KEY, user.id);
    if (ensuredCode && ensuredCode !== cloudMemberCode) {
      supabase.auth
        .updateUser({
          data: {
            parkon_member_code: ensuredCode,
            ...(preservedRealName ? { nickname: preservedRealName } : {}),
            ...(effectivePhone ? { phone_number: effectivePhone } : {}),
          },
        })
        .catch(() => {});
    }
    if (isNameAlreadyConfirmed) {
      syncMemberDataToCloud().catch(() => {});
    }
    window.dispatchEvent(new Event('parkon_profile_updated'));
    window.dispatchEvent(new Event('parkon_member_synced'));
  }
}
