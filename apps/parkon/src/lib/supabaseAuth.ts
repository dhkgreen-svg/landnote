'use client';

import { User } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { ParkOnStorage, KakaoAuthUser } from './storage';
import {
  fetchAndRestoreMemberData,
  getOrGenerateMemberCode,
  getSavedMemberCode,
  isPlaceholderName,
  syncMemberDataToCloud,
} from './memberCodeUtils';

const SOCIAL_HYDRATED_KEY = 'parkon_social_hydrated_uid_v1';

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
 * Permanently binds an existing/restored 8-digit member code & phone number
 * to the currently signed-in Supabase Google/Kakao account so all future logins
 * on any device automatically restore the matched account.
 */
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
      if (digits.length >= 4 && digits !== '01012345678') {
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
 * Hydrates ParkOn local profile & 8-digit member code from a Supabase Google/Kakao user,
 * and cross-device restores their cloud rounds/medals automatically if linked on another device.
 */
export async function hydrateParkOnFromSupabaseUser(user: User): Promise<void> {
  if (typeof window === 'undefined' || !user) return;

  const alreadyHydratedUid = sessionStorage.getItem(SOCIAL_HYDRATED_KEY);
  const meta = user.user_metadata || {};
  const socialName = String(
    meta.nickname || meta.full_name || meta.name || (user.email ? user.email.split('@')[0] : '') || ''
  ).trim();
  const avatarUrl = String(meta.avatar_url || meta.picture || '').trim();
  const cloudMemberCode = String(meta.parkon_member_code || '').trim();
  const cloudPhoneNumber = String(meta.phone_number || '').trim();

  const localMemberCode = getSavedMemberCode();

  // 1. If this Google/Kakao account already has a memberCode from another device (e.g. Phone -> PC)
  //    and current device has no code (or different code), restore cloud data automatically!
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

  // 2. Ensure local ParkOn profile & KakaoAuthUser reflect the authenticated social account
  const existingProfile = ParkOnStorage.getUserProfile();
  const existingKakao = ParkOnStorage.getKakaoUser();

  const hasValidLocalName = Boolean(
    existingProfile?.userName && !isPlaceholderName(existingProfile.userName)
  );
  const resolvedName = hasValidLocalName
    ? existingProfile.userName
    : socialName || existingKakao?.realName || existingKakao?.nickname || '파크골퍼';

  const existingPhoneDigits = String(existingProfile?.phoneNumber || '').replace(/\D/g, '');
  const hasRealLocalPhone = Boolean(existingPhoneDigits.length >= 4 && existingPhoneDigits !== '01012345678');

  if ((!hasValidLocalName && socialName) || (!hasRealLocalPhone && cloudPhoneNumber)) {
    ParkOnStorage.saveUserProfile({
      ...existingProfile,
      userName: resolvedName,
      realName: existingProfile?.realName && !isPlaceholderName(existingProfile.realName)
        ? existingProfile.realName
        : resolvedName,
      ...(!hasRealLocalPhone && cloudPhoneNumber ? { phoneNumber: cloudPhoneNumber } : {}),
    });
    if (!hasRealLocalPhone && cloudPhoneNumber) {
      localStorage.setItem('parkon_user_phone', cloudPhoneNumber);
    }
  }

  if (!existingKakao || !existingKakao.id) {
    const socialAuthUser: KakaoAuthUser = {
      id: `sb_${user.id.slice(0, 12)}`,
      nickname: resolvedName,
      realName: resolvedName,
      aliasName: existingKakao?.aliasName || '',
      preferredDisplay: existingKakao?.preferredDisplay || 'REAL',
      clubAliases: existingKakao?.clubAliases || {},
      profileImageUrl: avatarUrl || existingKakao?.profileImageUrl || '',
      email: user.email || existingKakao?.email || '',
      connectedAt: new Date().toISOString(),
    };
    ParkOnStorage.setKakaoUser(socialAuthUser);
  } else if (avatarUrl && !existingKakao.profileImageUrl) {
    ParkOnStorage.setKakaoUser({
      ...existingKakao,
      profileImageUrl: avatarUrl,
      email: user.email || existingKakao.email,
    });
  }

  // 3. Ensure permanent 8-digit member code exists and bind it to the Google/Kakao cloud user
  const ensuredCode = localMemberCode || getOrGenerateMemberCode();
  if (alreadyHydratedUid !== user.id) {
    sessionStorage.setItem(SOCIAL_HYDRATED_KEY, user.id);
    if (ensuredCode && ensuredCode !== cloudMemberCode) {
      supabase.auth
        .updateUser({
          data: {
            parkon_member_code: ensuredCode,
            nickname: resolvedName,
          },
        })
        .catch(() => {});
    }
    syncMemberDataToCloud().catch(() => {});
    window.dispatchEvent(new Event('parkon_profile_updated'));
    window.dispatchEvent(new Event('parkon_member_synced'));
  }
}
