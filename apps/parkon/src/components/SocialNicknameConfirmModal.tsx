'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { useBackHandler } from '@/lib/backNavigation';
import { useTranslation } from '@/lib/i18n/LanguageContext';
import { ParkOnStorage, KakaoAuthUser } from '@/lib/storage';
import {
  confirmSocialNicknameInSupabase,
  isLikelyKoreanRealName,
} from '@/lib/supabaseAuth';
import {
  getOrGenerateMemberCode,
  isPlaceholderName,
  syncMemberDataToCloud,
} from '@/lib/memberCodeUtils';
import { syncSelfPlayerNameToActiveRound } from '@/lib/playerUtils';

interface SocialNicknameConfirmModalProps {
  isOpen: boolean;
  userId: string;
  provider: string;
  suggestedName: string;
  onClose: () => void;
  onConfirmed?: (finalName: string) => void;
}

/**
 * 최초 1회 소셜 로그인 직후 1칸 이름 확인 미니 팝업 (A안 · LIFO 뒤로가기 연동)
 */
export function SocialNicknameConfirmModal({
  isOpen,
  userId,
  provider,
  suggestedName,
  onClose,
  onConfirmed,
}: SocialNicknameConfirmModalProps) {
  const { isJapanese, isEnglish } = useTranslation();
  const [nameInput, setNameInput] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const cleanSuggested =
      suggestedName && !isPlaceholderName(suggestedName) ? suggestedName.trim() : '';
    setNameInput(cleanSuggested);
    setErrorMsg('');
    setSaving(false);
    const timer = setTimeout(() => {
      inputRef.current?.focus();
    }, 60);
    return () => clearTimeout(timer);
  }, [isOpen, suggestedName]);

  const handleDismiss = () => {
    syncMemberDataToCloud(true).catch(() => {});
    onClose();
  };

  // 3중 뒤로가기 LIFO 스택 등록 (조건부 return 이전에 반드시 호출)
  useBackHandler(isOpen, handleDismiss);
  if (!isOpen) return null;

  const providerLabel =
    provider === 'google'
      ? isJapanese
        ? 'Google ログイン完了'
        : isEnglish
        ? 'Signed in with Google'
        : 'G 구글 로그인 완료'
      : provider === 'line'
      ? isJapanese
        ? 'LINE ログイン完了'
        : isEnglish
        ? 'Signed in with LINE'
        : '💬 LINE 로그인 완료'
      : isJapanese
      ? 'Kakao ログイン完了'
      : isEnglish
      ? 'Signed in with Kakao'
      : '💬 카카오 로그인 완료';

  const handleConfirm = async () => {
    const cleanName = nameInput.trim();
    if (cleanName.length < 2 || isPlaceholderName(cleanName)) {
      setErrorMsg(
        isJapanese
          ? '2文字以上のお名前またはニックネームを入力してください。'
          : isEnglish
          ? 'Please enter at least 2 characters.'
          : '2글자 이상 실명 또는 별명을 입력해 주세요.'
      );
      inputRef.current?.focus();
      return;
    }

    setSaving(true);
    setErrorMsg('');

    try {
      const isReal = isLikelyKoreanRealName(cleanName);
      const existingProfile = ParkOnStorage.getUserProfile();
      const nextNicknames = Array.from(
        new Set(
          [cleanName, ...(Array.isArray(existingProfile?.nicknames) ? existingProfile.nicknames : [])].filter(
            (x) => x && !isPlaceholderName(x)
          )
        )
      );

      ParkOnStorage.saveUserProfile({
        ...(existingProfile || {}),
        userName: cleanName,
        ...(isReal ? { realName: cleanName } : {}),
        activeNickname: cleanName,
        nicknames: nextNicknames.length > 0 ? nextNicknames : [cleanName],
        nationalGrade:
          existingProfile?.nationalGrade && existingProfile.nationalGrade !== '기록 준비중'
            ? existingProfile.nationalGrade
            : '정회원',
        clubName: existingProfile?.clubName || '',
      }, true);

      const existingKakao = ParkOnStorage.getKakaoUser();
      const updatedKakao: KakaoAuthUser = {
        ...(existingKakao || {}),
        id: existingKakao?.id || `sb_${userId.slice(0, 12)}`,
        nickname: cleanName,
        realName: isReal ? cleanName : existingKakao?.realName || '',
        aliasName: !isReal ? cleanName : existingKakao?.aliasName || cleanName,
        preferredDisplay: isReal ? 'REAL' : 'ALIAS',
        clubAliases: existingKakao?.clubAliases || {},
        connectedAt: existingKakao?.connectedAt || new Date().toISOString(),
      };
      ParkOnStorage.setKakaoUser(updatedKakao, true);

      if (typeof window !== 'undefined') {
        localStorage.setItem('parkon_welcomed', 'true');
        localStorage.setItem('parkon_player_name', cleanName);
        localStorage.setItem('parkon_active_nickname', cleanName);
        localStorage.setItem('parkon_nicknames', JSON.stringify(nextNicknames));
        if (userId) {
          localStorage.setItem(`parkon_social_name_confirmed_${userId}`, '1');
        }
      }

      syncSelfPlayerNameToActiveRound(cleanName);
      getOrGenerateMemberCode(true);

      await Promise.race([
        Promise.allSettled([
          syncMemberDataToCloud(true),
          confirmSocialNicknameInSupabase(cleanName),
        ]),
        new Promise((resolve) => setTimeout(resolve, 2500)),
      ]);

      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(
        new CustomEvent('parkon_profile_updated', { detail: { newName: cleanName } })
      );
      window.dispatchEvent(
        new CustomEvent('parkon_member_synced', { detail: { userName: cleanName } })
      );

      onConfirmed?.(cleanName);
      onClose();
    } catch {
      setSaving(false);
    }
  };

  return (
    <div
      data-testid="modal-social-nickname-confirm"
      className="fixed inset-0 z-[115] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
      onClick={handleDismiss}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-3xl w-full max-w-sm shadow-2xl border border-stone-200 overflow-hidden"
      >
        {/* 상단 헤더 (← 이전 / 닫기 ✕) */}
        <div className="bg-emerald-700 px-3.5 py-3 text-white flex items-center justify-between gap-2">
          <button
            type="button"
            data-testid="btn-back-social-confirm"
            onClick={handleDismiss}
            className="px-2.5 py-1 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-black cursor-pointer shrink-0 transition"
          >
            ← 이전
          </button>
          <h3 className="font-black text-sm text-center truncate">
            {isJapanese
              ? '✨ ようこそ！お名前確認'
              : isEnglish
              ? '✨ Welcome! Confirm Name'
              : '✨ 반갑습니다! 이름 확인'}
          </h3>
          <button
            type="button"
            data-testid="btn-close-social-confirm"
            onClick={handleDismiss}
            aria-label="닫기"
            className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer shrink-0 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 본문: 딱 1칸 이름 입력 + 시작 버튼 1개 */}
        <div className="p-4 space-y-3.5 text-xs">
          <div className="flex justify-center">
            <span className="px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-900 font-black text-[11px]">
              {providerLabel}
            </span>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="social-confirm-name-input"
              className="block font-black text-stone-800 text-xs"
            >
              {isJapanese
                ? 'スコアボードに表示するお名前 (1回のみ)'
                : isEnglish
                ? 'Display Name (One-time setup)'
                : '앱에서 사용할 이름 또는 별명 (최초 1회)'}
            </label>
            <input
              id="social-confirm-name-input"
              ref={inputRef}
              type="text"
              data-testid="input-social-confirm-name"
              value={nameInput}
              onChange={(e) => {
                setNameInput(e.target.value);
                if (errorMsg) setErrorMsg('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleConfirm();
              }}
              maxLength={20}
              placeholder={
                isJapanese ? '例: 山田太郎 / ナイス' : '예: 김대희 또는 별명'
              }
              className="w-full px-3.5 py-3 bg-stone-50 border-2 border-emerald-500 rounded-2xl text-base font-black text-stone-900 focus:bg-white focus:border-emerald-700 outline-none transition"
            />
            <p className="text-[11px] font-semibold text-stone-500 leading-snug">
              {isJapanese
                ? 'そのまま使うか、本名・ニックネームに変更してすぐ開始できます。'
                : isEnglish
                ? 'Keep this name or change it to start right away.'
                : '그대로 사용하거나 실명(권장)·별명으로 바꾼 뒤 바로 시작하세요.'}
            </p>
          </div>

          {errorMsg && (
            <p
              role="alert"
              className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold text-[11px] text-center"
            >
              {errorMsg}
            </p>
          )}

          <button
            type="button"
            disabled={saving}
            data-testid="btn-social-confirm-start"
            onClick={handleConfirm}
            className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-emerald-600 via-emerald-700 to-emerald-800 hover:from-emerald-500 hover:to-emerald-700 disabled:opacity-50 text-white font-black text-sm shadow-md flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] transition"
          >
            <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
            <span>
              {saving
                ? isJapanese
                  ? '開始中...'
                  : '시작하는 중...'
                : isJapanese
                ? '⛳ この名前ですぐ始める'
                : isEnglish
                ? '⛳ Start with This Name'
                : '⛳ 이 이름으로 바로 시작하기'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
