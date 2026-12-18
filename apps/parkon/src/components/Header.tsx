'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { HelpCircle, MapPin, AlertTriangle, Trophy, Newspaper, Globe, Sparkles, Check, Settings } from 'lucide-react';
import { ParkOnStorage, KakaoAuthUser } from '@/lib/storage';
import { getOrGenerateMemberCode, getSavedMemberCode, isPlaceholderName, syncMemberDataToCloud } from '@/lib/memberCodeUtils';
import { supabase } from '@/lib/supabase';
import { hydrateParkOnFromSupabaseUser, isLikelyKoreanRealName } from '@/lib/supabaseAuth';
import { KakaoLoginModal } from './KakaoLoginModal';
import { SocialNicknameConfirmModal } from './SocialNicknameConfirmModal';
import { RoundSettingsModal } from './RoundSettingsModal';
import { useTranslation } from '@/lib/i18n/LanguageContext';
import { calculateTier, getUserCompleted9Holes } from '@/lib/courseBlockTier';
import { GeoCountryService, ServiceCountry, ServiceLanguage } from '@/lib/geoCountryService';
import { useSportMode } from '@/lib/sportMode';
import { GolfRulesModal } from './GolfRulesModal';
import { useBackHandler } from '@/lib/backNavigation';

interface NavGuardInfo {
  url: string;
  type: 'HOME' | 'RULES' | 'COURSES';
  title: string;
  desc: string;
  icon: string;
  confirmText: string;
}

export function Header() {
  const pathname = usePathname();
  const router = useRouter();

  if (pathname?.includes('/watch')) return null;
  if (pathname && pathname.startsWith('/host/') && pathname !== '/host') return null;
  const { language, setLanguage, t, isJapanese, isEnglish } = useTranslation();

  const [mounted, setMounted] = useState(false);
  const [sportMode] = useSportMode();
  const [showGolfRulesModal, setShowGolfRulesModal] = useState(false);
  const [showKakaoModal, setShowKakaoModal] = useState(false);
  const [socialConfirmCtx, setSocialConfirmCtx] = useState<{
    userId: string;
    provider: string;
    suggestedName: string;
  } | null>(null);
  const [showRoundSettingsModal, setShowRoundSettingsModal] = useState(false);
  const [modalMode, setModalMode] = useState<'login' | 'profile'>('login');
  const [kakaoUser, setKakaoUser] = useState<KakaoAuthUser | null>(null);
  const [userProfile, setUserProfile] = useState<any>(null);
  const [memberCode, setMemberCode] = useState<string>('');
  const [pendingGuard, setPendingGuard] = useState<NavGuardInfo | null>(null);
  useBackHandler(Boolean(pendingGuard), () => setPendingGuard(null));
  const [showLoginTip, setShowLoginTip] = useState(false);
  const [tipUserName, setTipUserName] = useState('');

  const [urlUser, setUrlUser] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return new URLSearchParams(window.location.search).get('user') || '';
    }
    return '';
  });

  // 현재 라운딩 진행 중인 화면인지 여부 감지 (/round/[id] 등, /round/new 및 /round/result 제외)
  const isPlayingRound = Boolean(
    pathname?.startsWith('/round/') &&
    pathname !== '/round/new' &&
    pathname !== '/round/result'
  );

  const effectiveUrlUser = urlUser && !isPlaceholderName(urlUser) ? urlUser : '';
  const rawDisplayName = mounted
    ? (effectiveUrlUser ||
       (kakaoUser
        ? (kakaoUser.preferredDisplay === 'ALIAS'
            ? kakaoUser.aliasName || kakaoUser.realName
            : kakaoUser.realName || kakaoUser.nickname)
        : (userProfile?.activeNickname || userProfile?.userName || '')) || '')
    : '';

  const hasRegisteredName = mounted && Boolean(
    rawDisplayName &&
    !isPlaceholderName(rawDisplayName) &&
    !/[ㄱ-ㅎㅏ-ㅣ]/.test(rawDisplayName) &&
    rawDisplayName.trim().length >= 2
  );
  const currentDisplayName = hasRegisteredName ? rawDisplayName.trim() : '';

  const handleOpenModal = (mode: 'login' | 'profile') => {
    setModalMode(mode);
    setShowKakaoModal(true);
  };

  useEffect(() => {
    setMounted(true);
    const checkUser = () => {
      if (typeof window !== 'undefined') {
        const u = new URLSearchParams(window.location.search).get('user') || '';
        setUrlUser(u);
      }
      setKakaoUser(ParkOnStorage.getKakaoUser());
      setUserProfile(ParkOnStorage.getUserProfile());
      setMemberCode(getSavedMemberCode());
    };
    checkUser();

    window.addEventListener('storage', checkUser);
    window.addEventListener('parkon_profile_updated', checkUser);
    window.addEventListener('parkon_round_player_sync', checkUser);
    window.addEventListener('parkon_member_synced', checkUser);

    // LINE Login v2.1 OAuth 콜백 자동 처리 (?line_auth_profile=...)
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search);
      const lineProfRaw = sp.get('line_auth_profile');
      if (lineProfRaw) {
        try {
          const lp = JSON.parse(decodeURIComponent(lineProfRaw));
          if (lp && lp.userId) {
            const disp = String(lp.displayName || 'プレーヤー').trim();
            const isReal = isLikelyKoreanRealName(disp);
            const curProf = ParkOnStorage.getUserProfile() || {};
            const lineUid = `line_${lp.userId}`;
            const needsNameConfirm = (() => {
              try {
                return localStorage.getItem(`parkon_social_name_confirmed_${lineUid}`) !== '1';
              } catch {
                return true;
              }
            })();
            ParkOnStorage.saveUserProfile({
              ...curProf,
              userName: curProf.userName && !isPlaceholderName(curProf.userName) ? curProf.userName : disp,
              ...(isReal ? { realName: disp } : {}),
            }, needsNameConfirm);
            ParkOnStorage.setKakaoUser({
              id: lineUid,
              nickname: disp,
              realName: isReal ? disp : curProf.realName || '',
              aliasName: !isReal ? disp : '',
              preferredDisplay: isReal ? 'REAL' : 'ALIAS',
              profileImageUrl: lp.pictureUrl || '',
              provider: 'line',
              connectedAt: new Date().toISOString(),
            }, needsNameConfirm);
            getOrGenerateMemberCode(true);
            if (!needsNameConfirm) {
              syncMemberDataToCloud(true).catch(() => {});
            } else {
              setSocialConfirmCtx({
                userId: lineUid,
                provider: 'line',
                suggestedName: disp,
              });
            }
            checkUser();
          }
        } catch {}
        sp.delete('line_auth_profile');
        const nextUrl = window.location.pathname + (sp.toString() ? `?${sp.toString()}` : '');
        window.history.replaceState(window.history.state ?? {}, '', nextUrl);
      }
    }

    // Google · 카카오톡 Supabase OAuth 세션 자동 연동 및 PC↔휴대폰 기록 복원
    supabase.auth.getSession().then(({ data }) => {
      if (data?.session?.user) {
        hydrateParkOnFromSupabaseUser(data.session.user).then(checkUser).catch(() => {});
      }
    });
    const { data: authSub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        hydrateParkOnFromSupabaseUser(session.user).then(checkUser).catch(() => {});
      }
    });

    return () => {
      authSub.subscription.unsubscribe();
      window.removeEventListener('storage', checkUser);
      window.removeEventListener('parkon_profile_updated', checkUser);
      window.removeEventListener('parkon_round_player_sync', checkUser);
      window.removeEventListener('parkon_member_synced', checkUser);
    };
  }, []);

  const handleNavClick = (e: React.MouseEvent, url: string, type: 'HOME' | 'RULES' | 'COURSES') => {
    if (isPlayingRound) {
      e.preventDefault();
      if (type === 'HOME') {
        setPendingGuard({
          url: '/',
          type: 'HOME',
          icon: '🏠',
          title: isJapanese ? 'ホーム画面に戻りますか？' : isEnglish ? 'Return to Home Screen?' : '홈(바탕화면)으로 돌아가시겠습니까?',
          desc: isJapanese
            ? '現在ラウンド進行中です。ポケットの中での誤タップや誤操作の場合、[ラウンドを続ける]を押すと現在の画面がそのまま維持されます。\n\n移動してもスコアは安全に自動保存され、ホーム画面上部のバナーからいつでも続きを再開できます。'
            : isEnglish
            ? 'A round is currently in progress. If you tapped by accident, tap [Continue Round] to stay on this screen.\n\nYour score is automatically saved, and you can resume anytime from the top banner.'
            : '현재 게임 진행 중입니다. 주머니 터치나 실수로 잘못 누르신 경우 [계속 라운딩하기]를 누르면 경기 화면이 그대로 유지됩니다.\n\n나가시더라도 스코어는 안전하게 자동 보존되며, 홈 상단 배너를 통해 언제든 그대로 이어하실 수 있습니다.',
          confirmText: isJapanese ? '確認 (ホームへ移動)' : isEnglish ? 'Confirm (Go Home)' : '확인 (홈으로 나가기)',
        });
      } else if (type === 'RULES') {
        setPendingGuard({
          url: url || '/guide',
          type: 'RULES',
          icon: '❓',
          title: isJapanese ? 'ラウンド中にルールを確認しますか？' : isEnglish ? 'Check Rules During Round?' : '지금 라운드 중에 룰 질문을 하시겠습니까?',
          desc: isJapanese
            ? '現在進行中のスコア記録は安全に自動保存されます。\n\nパークゴルフ公式ルールとAIルール案内で疑問を確認した後、いつでもラウンドに復帰できます。'
            : isEnglish
            ? 'Your ongoing score is safely saved. Check the official rules with our AI guide, and resume your round anytime.'
            : '현재 진행 중인 경기 기록은 안전하게 자동 보존됩니다.\n\n파크골프 규정집 및 AI 룰 솔로몬에서 궁금한 점을 질문하고 확인하신 후, 언제든 라운드로 복귀하실 수 있습니다.',
          confirmText: isJapanese ? '確認 (ルール確認へ)' : isEnglish ? 'Confirm (Check Rules)' : '확인 (룰 질문하기)',
        });
      } else if (type === 'COURSES') {
        setPendingGuard({
          url: '/courses',
          type: 'COURSES',
          icon: '📍',
          title: isJapanese ? '全国コース検索へ移動しますか？' : isEnglish ? 'Search National Courses?' : '전국 구장 찾기로 이동하시겠습니까?',
          desc: isJapanese
            ? '現在ラウンド進行中です。誤操作の場合は[ラウンドを続ける]を押して現在の画面を維持してください。\n\nコース確認後、いつでも上部バナーから現在のラウンドに復帰できます。'
            : isEnglish
            ? 'A round is in progress. Tap [Continue Round] to maintain current screen. You can return anytime via the top banner.'
            : '현재 게임 진행 중입니다. 주머니에 넣거나 실수로 잘못 누르셨다면 [계속 라운딩하기]를 눌러 경기 화면을 유지하세요.\n\n구장 검색 후 언제든 상단 배너로 현재 라운드에 복귀하실 수 있습니다.',
          confirmText: isJapanese ? '確認 (コース検索へ)' : isEnglish ? 'Confirm (Find Courses)' : '확인 (구장 찾기)',
        });
      }
    }
  };

  const executeConfirmedNav = () => {
    if (pendingGuard) {
      const targetUrl = pendingGuard.url;
      setPendingGuard(null);
      router.push(targetUrl);
    }
  };

  useEffect(() => {
    const handleOpen = () => setShowRoundSettingsModal(true);
    const handlePromptSocialNickname = (e: Event) => {
      const detail = (e as CustomEvent).detail || {};
      if (!detail.userId) return;
      setShowKakaoModal(false);
      setSocialConfirmCtx({
        userId: String(detail.userId),
        provider: String(detail.provider || 'kakao'),
        suggestedName: String(detail.suggestedName || ''),
      });
    };
    window.addEventListener('parkon_open_round_settings', handleOpen);
    window.addEventListener('parkon_prompt_social_nickname', handlePromptSocialNickname);
    return () => {
      window.removeEventListener('parkon_open_round_settings', handleOpen);
      window.removeEventListener('parkon_prompt_social_nickname', handlePromptSocialNickname);
    };
  }, []);

  return (
    <>
      <header className="sticky top-0 z-40 bg-emerald-700 text-white shadow-md">
        <div className="max-w-md mx-auto px-2.5 sm:px-4 h-14 flex items-center justify-between gap-1">
          <Link
            href="/"
            onClick={(e) => handleNavClick(e, '/', 'HOME')}
            className="flex items-center group shrink-0 active:scale-95 transition"
          >
            {/* 공식 마스코트 파키 (원터치 홈 이동) */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <div className="relative shrink-0">
              <img
                src="/parky.jpg"
                alt="파키 앱 홈"
                className="w-10 h-10 rounded-full shadow-md border-2 border-amber-300 object-cover group-hover:scale-105 transition"
              />
              <span className="absolute -bottom-1 -right-1 bg-amber-400 text-emerald-950 rounded-full px-1.5 text-[8.5px] font-black shadow-xs tracking-tight">
                PARKY
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0" suppressHydrationWarning>
            {/* 👑 헤더 로그인/프로필 버튼 (하이드레이션 불일치 100% 원천 차단) */}
            {!mounted ? (
              <div className="h-7 sm:h-8 w-24 rounded-xl bg-emerald-800/50" suppressHydrationWarning />
            ) : !hasRegisteredName ? (
              <button
                type="button"
                suppressHydrationWarning
                onClick={() => handleOpenModal('login')}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-black bg-amber-400 hover:bg-amber-300 text-stone-950 shadow-sm border border-amber-500 transition active:scale-95 shrink-0 cursor-pointer"
              >
                <span className="text-xs leading-none">👤</span>
                <span className="font-black text-[11px] sm:text-xs tracking-tight">
                  {isJapanese ? 'ログイン / 記録検索' : isEnglish ? 'Login / Find Records' : '로그인 / 내 기록 찾기'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                suppressHydrationWarning
                onClick={() => handleOpenModal('profile')}
                className="flex items-center gap-1 sm:gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-black bg-emerald-800/90 hover:bg-emerald-900 text-amber-300 border border-amber-300/60 shadow-sm transition active:scale-95 shrink-0 cursor-pointer"
              >
                <span className="text-xs leading-none">👑</span>
                <span className="font-black text-[11px] sm:text-xs tracking-tight truncate max-w-[85px] sm:max-w-[125px]">
                  {currentDisplayName} {isJapanese ? '様' : isEnglish ? '' : '님'}
                </span>
                <span className="text-xs leading-none">⛳</span>
              </button>
            )}

            {/* 0. 나의 파크골프 연대기 & 1촌 */}
            <Link
              href="/chronicle"
              data-testid="header-tab-chronicle"
              className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-white hover:bg-amber-100 text-emerald-800 hover:text-amber-950 flex items-center justify-center transition active:scale-95 shrink-0 ${
                pathname?.startsWith('/chronicle')
                  ? 'border-2 border-red-500 ring-2 ring-red-500 shadow-[0_0_8px_rgba(239,68,68,0.6)] scale-105'
                  : 'border border-amber-300 shadow-md'
              }`}
            >
              <Trophy className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-600 stroke-[2.5]" />
            </Link>

            {/* 0.5. 게시판 & 파크골프 뉴스 */}
            <Link
              href="/board"
              data-testid="header-tab-board"
              className={`relative w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-white hover:bg-amber-100 text-emerald-800 hover:text-amber-950 flex items-center justify-center transition active:scale-95 shrink-0 ${
                pathname?.startsWith('/board')
                  ? 'border-2 border-red-500 ring-2 ring-red-500 shadow-[0_0_8px_rgba(239,68,68,0.6)] scale-105'
                  : 'border border-amber-300 shadow-md'
              }`}
            >
              <Newspaper className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-purple-700 stroke-[2.5]" />
            </Link>

            {/* 1. 파크골프 가이드 & 공식 룰 버튼 (일반골프 모드 시 R&A·KGA 필드 룰 모달 즉시 호출) */}
            {sportMode === 'GOLF' ? (
              <button
                type="button"
                data-testid="header-golf-rules-btn"
                onClick={() => setShowGolfRulesModal(true)}
                aria-label="일반골프 R&A·KGA 공식 룰"
                className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-slate-900 hover:bg-slate-800 text-teal-300 flex items-center justify-center transition active:scale-95 shrink-0 cursor-pointer ${
                  showGolfRulesModal || pathname?.startsWith('/guide') || pathname?.startsWith('/rules')
                    ? 'border-2 border-red-500 ring-2 ring-red-500 shadow-[0_0_8px_rgba(239,68,68,0.6)] scale-105'
                    : 'border border-teal-400 shadow-md'
                }`}
              >
                <HelpCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.5]" />
              </button>
            ) : (
              <Link
                href="/guide"
                data-testid="header-tab-rules"
                onClick={(e) => handleNavClick(e, '/guide', 'RULES')}
                aria-label={isJapanese ? 'パークゴルフガイド・公式ルール' : '파크골프 가이드 및 공식 룰'}
                className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-white hover:bg-amber-100 text-emerald-800 hover:text-amber-950 flex items-center justify-center transition active:scale-95 shrink-0 ${
                  pathname?.startsWith('/guide') || pathname?.startsWith('/rules')
                    ? 'border-2 border-red-500 ring-2 ring-red-500 shadow-[0_0_8px_rgba(239,68,68,0.6)] scale-105'
                    : 'border border-amber-300 shadow-md'
                }`}
              >
                <HelpCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.5]" />
              </Link>
            )}

            {/* 2. 전국 구장 (장소 찾기) 버튼 */}
            <Link
              href="/courses"
              data-testid="header-tab-courses"
              onClick={(e) => handleNavClick(e, '/courses', 'COURSES')}
              className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-white hover:bg-amber-100 text-emerald-800 hover:text-amber-950 flex items-center justify-center transition active:scale-95 shrink-0 ${
                pathname?.startsWith('/courses')
                  ? 'border-2 border-red-500 ring-2 ring-red-500 shadow-[0_0_8px_rgba(239,68,68,0.6)] scale-105'
                  : 'border border-amber-300 shadow-md'
              }`}
            >
              <MapPin className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.5]" />
            </Link>

            {/* 3. ⚙️ 라운드 환경 설정 탭 (KR 버튼 영구 삭제 및 1:1 대체) */}
            <button
              type="button"
              data-testid="header-round-settings-btn"
              onClick={() => setShowRoundSettingsModal(true)}
              className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-white hover:bg-amber-100 text-emerald-800 hover:text-amber-950 flex items-center justify-center transition active:scale-95 shrink-0 cursor-pointer ${
                showRoundSettingsModal
                  ? 'border-2 border-red-500 ring-2 ring-red-500 shadow-[0_0_8px_rgba(239,68,68,0.6)] scale-105'
                  : 'border border-amber-300 shadow-md'
              }`}
            >
              <Settings className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.5]" />
            </button>
          </div>
        </div>
      </header>

      {/* ⚠️ 라운드 진행 중 오터치/주머니 방지 안내 모달 */}
      {pendingGuard && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white w-full max-w-sm rounded-3xl p-5 shadow-2xl space-y-4 border border-stone-200 animate-scaleUp">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-amber-100 flex items-center justify-center text-amber-900 text-xl shadow-xs shrink-0">
                  {pendingGuard.icon}
                </div>
                <div>
                  <h3 className="text-base font-black text-stone-900 leading-tight">
                    {pendingGuard.title}
                  </h3>
                  <p className="text-[11px] text-amber-700 font-bold">
                    {isJapanese ? '⚠️ ラウンド進行中の誤操作防止案内' : '⚠️ 라운드 진행 중 오터치 방지 안내'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingGuard(null)}
                className="p-1.5 text-stone-400 hover:text-stone-700 rounded-full hover:bg-stone-100 text-sm font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Description */}
            <div className="bg-stone-50 border border-stone-200 rounded-2xl p-3.5 space-y-2">
              <p className="text-xs text-stone-700 leading-relaxed font-semibold whitespace-pre-line">
                {pendingGuard.desc}
              </p>
            </div>

            {/* Actions: Cancel is primary, high-visibility and safe */}
            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingGuard(null)}
                className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-black py-3.5 px-4 rounded-xl text-sm shadow-md flex items-center justify-center gap-2 transition active:scale-[0.98] cursor-pointer"
              >
                <span>{isJapanese ? '✓ ラウンドを続ける (そのまま維持)' : '✓ 계속 라운딩하기 (원상태 유지)'}</span>
              </button>
              <button
                type="button"
                onClick={executeConfirmedNav}
                className="w-full bg-stone-100 hover:bg-stone-200 text-stone-600 font-bold py-2.5 px-4 rounded-xl text-xs transition active:scale-[0.98] cursor-pointer"
              >
                <span>{pendingGuard.confirmText}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 카카오 로그인 모달 */}
      <KakaoLoginModal
        isOpen={showKakaoModal}
        initialMode={modalMode}
        onClose={() => {
          setShowKakaoModal(false);
          setKakaoUser(ParkOnStorage.getKakaoUser());
          setUserProfile(ParkOnStorage.getUserProfile());
          setMemberCode(getSavedMemberCode());
        }}
        onLoginSuccess={(user) => {
          setKakaoUser(user);
          setUserProfile(ParkOnStorage.getUserProfile());
          setMemberCode(getSavedMemberCode());
        }}
      />

      {/* 최초 1회 소셜 로그인 이름 확인 미니 팝업 (A안) */}
      <SocialNicknameConfirmModal
        isOpen={Boolean(socialConfirmCtx)}
        userId={socialConfirmCtx?.userId || ''}
        provider={socialConfirmCtx?.provider || 'kakao'}
        suggestedName={socialConfirmCtx?.suggestedName || ''}
        onClose={() => {
          setSocialConfirmCtx(null);
          setKakaoUser(ParkOnStorage.getKakaoUser());
          setUserProfile(ParkOnStorage.getUserProfile());
          setMemberCode(getSavedMemberCode());
        }}
        onConfirmed={() => {
          setKakaoUser(ParkOnStorage.getKakaoUser());
          setUserProfile(ParkOnStorage.getUserProfile());
          setMemberCode(getSavedMemberCode());
        }}
      />

      {/* ⚙️ 라운드 환경 설정 바텀시트 모달 */}
      <RoundSettingsModal
        isOpen={showRoundSettingsModal}
        onClose={() => setShowRoundSettingsModal(false)}
      />

      <GolfRulesModal
        isOpen={showGolfRulesModal}
        onClose={() => setShowGolfRulesModal(false)}
      />
    </>
  );
}
