'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { X, BookOpen, Lock } from 'lucide-react';
import { useTranslation } from '@/lib/i18n/LanguageContext';
import { QuickGuideModal } from './QuickGuideModal';
import { RulesWebtoonModal } from './RulesWebtoonModal';
import { useBackHandler } from '@/lib/backNavigation';

interface HelpRulesHubModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function HelpRulesHubModal({ isOpen, onClose }: HelpRulesHubModalProps) {
  const router = useRouter();
  const { isJapanese } = useTranslation();
  const [showQuickGuide, setShowQuickGuide] = useState(false);
  const [showRulesWebtoon, setShowRulesWebtoon] = useState(false);
  const [isAdminUnlocked, setIsAdminUnlocked] = useState(false);

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    try {
      const hasPin = sessionStorage.getItem('parkon_admin_pin') === '768517';
      const hasUnlockedFlag = localStorage.getItem('parkon_admin_unlocked_v1') === '1';
      setIsAdminUnlocked(hasPin || hasUnlockedFlag);
    } catch {
      setIsAdminUnlocked(false);
    }
  }, [isOpen]);

  useBackHandler(isOpen, onClose);

  if (!isOpen) return null;

  const handleOpenRulebook = () => {
    onClose();
    router.push('/rules?tab=rulebook');
  };

  const handleOpenTutorial = () => {
    setShowQuickGuide(true);
  };

  const handleOpenWebtoon = () => {
    setShowRulesWebtoon(true);
  };

  const handleOpenSolomonQA = () => {
    onClose();
    router.push('/rules?tab=qa');
  };

  return (
    <>
      <div className="fixed inset-0 z-50 bg-stone-950/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-200">
        <div className="w-full max-w-md bg-stone-900 text-stone-100 rounded-3xl shadow-2xl border-2 border-emerald-500/60 overflow-hidden flex flex-col max-h-[92vh]">
          {/* 모달 상단 헤더 (깔끔한 공식 협회 룰 단일 허브) */}
          <div className="bg-gradient-to-r from-emerald-800 via-teal-800 to-emerald-900 p-4 flex items-center justify-between shrink-0 border-b border-emerald-600/50">
            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-2xl bg-amber-400 text-stone-950 flex items-center justify-center text-lg font-black shadow-md shrink-0">
                📜
              </span>
              <div>
                <h3 className="font-black text-base sm:text-lg text-white tracking-tight">
                  {isJapanese ? '公式パークゴルフ ルールセンター' : '공식 파크골프 룰 센터'}
                </h3>
                <p className="text-[11px] text-emerald-100 font-medium">
                  {isJapanese
                    ? '(公社)日本パークゴルフ協会 公式競技規則'
                    : '(사)대한파크골프협회 공인 경기 규칙'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={isJapanese ? '閉じる' : '닫기'}
              className="w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 active:scale-95 text-white flex items-center justify-center transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-4 space-y-3 overflow-y-auto">
            {/* =========================================================
                [일반 사용자 1단 고정]: 한·일 국가별 협회 공식 룰 보기
               ========================================================= */}
            <div className="bg-gradient-to-br from-emerald-900/40 via-stone-800 to-stone-850 border-2 border-emerald-500/80 rounded-2xl p-4 shadow-md space-y-3">
              <div className="flex items-start gap-3">
                <span className="w-10 h-10 rounded-xl bg-emerald-500 text-white flex items-center justify-center text-xl font-black shrink-0 shadow-xs">
                  {isJapanese ? '🇯🇵' : '🇰🇷'}
                </span>
                <div>
                  <span className="text-[10px] font-black bg-emerald-500 text-white px-2 py-0.5 rounded-full">
                    {isJapanese ? '公認競技規則 原文' : '협회 공식 규정 원문'}
                  </span>
                  <h4 className="text-base font-black text-emerald-300 mt-1 leading-snug">
                    {isJapanese
                      ? '(公社)日本パークゴルフ協会 公式ルール'
                      : '(사)대한파크골프협회 공식 경기 규칙'}
                  </h4>
                  <p className="text-xs text-stone-300 font-medium mt-1 leading-relaxed">
                    {isJapanese
                      ? 'OBライン・ペナルティ・競技マナーなど公式条文をわかりやすく確認できます。'
                      : 'OB 판정·벌타·경기 진행 등 현장과 대회에서 꼭 필요한 공식 룰을 바로 확인할 수 있습니다.'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleOpenRulebook}
                className="w-full py-3.5 px-4 bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] text-white font-black text-sm rounded-xl shadow-md flex items-center justify-center gap-2 transition cursor-pointer border border-emerald-400/50"
              >
                <BookOpen className="w-4 h-4 shrink-0" />
                <span>{isJapanese ? '公式ルールを見る ▶' : '공식 룰 보기 ▶'}</span>
              </button>
            </div>

            {/* =========================================================
                [관리자 전용 잠금]: 미공개 기능 (설명서 · 만화 룰북 · AI 솔로몬)
                관리자 PIN 인증 완료 시에만 열람 가능
               ========================================================= */}
            {isAdminUnlocked && (
              <div
                data-testid="admin-locked-guide-preview"
                className="bg-stone-950/90 border border-amber-500/50 rounded-2xl p-3 space-y-2"
              >
                <div className="flex items-center justify-between text-[11px] font-black text-amber-300">
                  <span className="flex items-center gap-1">
                    <Lock className="w-3.5 h-3.5" />
                    <span>관리자 전용 검수 (일반 회원에게 숨김 상태)</span>
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={handleOpenTutorial}
                    className="py-2 px-2 bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/50 text-amber-200 font-black text-[11px] rounded-xl cursor-pointer transition"
                  >
                    💡 설명서
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenWebtoon}
                    className="py-2 px-2 bg-emerald-400/20 hover:bg-emerald-400/30 border border-emerald-400/50 text-emerald-200 font-black text-[11px] rounded-xl cursor-pointer transition"
                  >
                    🎨 만화 룰북
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenSolomonQA}
                    className="py-2 px-2 bg-purple-400/20 hover:bg-purple-400/30 border border-purple-400/50 text-purple-200 font-black text-[11px] rounded-xl cursor-pointer transition"
                  >
                    ⚖️ Q&A·AI
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* 모달 하단 닫기 */}
          <div className="p-3 bg-stone-950 border-t border-stone-800">
            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 bg-stone-800 hover:bg-stone-700 active:scale-98 text-stone-300 hover:text-white rounded-xl text-xs font-black transition cursor-pointer"
            >
              {isJapanese ? '閉じる' : '✕ 닫기'}
            </button>
          </div>
        </div>
      </div>

      {/* 관리자 전용 서브 모달 (잠금 해제 시에만 실행) */}
      <QuickGuideModal
        isOpen={showQuickGuide}
        onClose={() => setShowQuickGuide(false)}
      />

      <RulesWebtoonModal
        isOpen={showRulesWebtoon}
        onClose={() => setShowRulesWebtoon(false)}
        isJp={isJapanese}
      />
    </>
  );
}
