'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  Trophy,
  Crown,
  Settings,
  Share2,
  Check,
  ExternalLink,
  Upload,
  Camera,
  FilePlus2,
  Trash2,
  Lock,
  Sparkles,
} from 'lucide-react';
import {
  HostThemeColor,
  HostTournamentRecord,
  HostTournamentSummary,
  TournamentHostBrand,
} from '@/types/host';
import {
  buildHostHallOfFame,
  deleteHostTournament,
  getHostBrand,
  getHostTournament,
  verifyHostPin,
} from '@/lib/hostStorage';
import {
  HostBrandSettingsModal,
  HostExcelUploadModal,
  HostManualArchiveModal,
  HostPhotoStaffScoringModal,
  HostTournamentDetailModal,
} from '@/components/HostTournamentModals';

const THEME_GRADIENT_MAP: Record<HostThemeColor, string> = {
  emerald: 'from-emerald-950 via-emerald-900 to-teal-900 border-emerald-500/40',
  navy: 'from-slate-950 via-indigo-950 to-slate-900 border-sky-500/40',
  amber: 'from-stone-950 via-amber-950 to-stone-900 border-amber-500/40',
  rose: 'from-stone-950 via-rose-950 to-slate-900 border-rose-500/40',
};

export default function HostStandaloneBrandPage() {
  const params = useParams();
  const slug = decodeURIComponent(String(params?.slug || '')).toLowerCase();

  const [brand, setBrand] = useState<TournamentHostBrand | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'CHRONICLE' | 'HALL_OF_FAME' | 'STUDIO'>('CHRONICLE');
  const [loadedTournaments, setLoadedTournaments] = useState<Record<string, HostTournamentRecord>>({});

  // 상세 팝업 상태
  const [selectedSummary, setSelectedSummary] = useState<HostTournamentSummary | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // PIN 인증 상태 (OWNER: 전체 관리, STAFF: 사진 채점 합산 전용)
  const [pinInput, setPinInput] = useState('');
  const [unlockedPin, setUnlockedPin] = useState('');
  const [unlockedRole, setUnlockedRole] = useState<'OWNER' | 'STAFF' | null>(null);
  const [pinError, setPinError] = useState('');
  const [pinBusy, setPinBusy] = useState(false);

  // 3단계 주최자 스튜디오 모달 상태
  const [showExcelModal, setShowExcelModal] = useState(false);
  const [showPhotoModal, setShowPhotoModal] = useState(false);
  const [showManualModal, setShowManualModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [toastMsg, setToastMsg] = useState('');

  const flashToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((cur) => (cur === msg ? '' : cur)), 3200);
  };

  const loadBrand = useCallback(async () => {
    setLoading(true);
    const b = await getHostBrand(slug);
    setBrand(b);
    setLoading(false);
  }, [slug]);

  useEffect(() => {
    if (slug) loadBrand();
  }, [slug, loadBrand]);

  // 명예의 전당 진입 시 상세 대회 기록 백그라운드 로딩
  useEffect(() => {
    if (!brand || activeTab !== 'HALL_OF_FAME') return;
    brand.tournamentSummaries.slice(0, 15).forEach((s) => {
      if (s.hasDetailedEntries && !loadedTournaments[s.id]) {
        getHostTournament(brand.slug, s.id).then((rec) => {
          if (rec) {
            setLoadedTournaments((prev) => ({ ...prev, [s.id]: rec }));
          }
        });
      }
    });
  }, [activeTab, brand, loadedTournaments]);

  const handleOpenTournamentDetail = async (summary: HostTournamentSummary) => {
    setSelectedSummary(summary);
    if (!loadedTournaments[summary.id] && brand) {
      setDetailLoading(true);
      const rec = await getHostTournament(brand.slug, summary.id);
      if (rec) {
        setLoadedTournaments((prev) => ({ ...prev, [summary.id]: rec }));
      }
      setDetailLoading(false);
    }
  };

  const handleVerifyPin = async () => {
    if (!brand || !pinInput.trim()) return;
    setPinBusy(true);
    setPinError('');
    const res = await verifyHostPin(brand.slug, pinInput.trim());
    setPinBusy(false);
    if (!res.ok || !res.role) {
      setPinError(res.message || 'PIN 번호가 맞지 않습니다.');
      return;
    }
    setUnlockedPin(pinInput.trim());
    setUnlockedRole(res.role);
    setPinInput('');
    flashToast(
      res.role === 'OWNER'
        ? '🔓 주최자 전체 관리실이 열렸습니다.'
        : '📸 스태프 채점 합산 모드가 열렸습니다.'
    );
  };

  const handleCopyShareUrl = () => {
    if (typeof window === 'undefined') return;
    const url = window.location.href;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  const hallSummary = useMemo(() => {
    if (!brand) return null;
    return buildHostHallOfFame(brand, loadedTournaments);
  }, [brand, loadedTournaments]);

  if (loading) {
    return (
      <div className="min-h-screen bg-stone-50 flex items-center justify-center p-6 text-xs font-bold text-stone-500">
        대회 주최관 페이지를 불러오는 중입니다...
      </div>
    );
  }

  if (!brand) {
    return (
      <div className="min-h-screen bg-stone-50 flex flex-col items-center justify-center p-6 text-center space-y-3">
        <div className="text-3xl">⛳</div>
        <h1 className="text-base font-black text-stone-900">주최관 페이지를 찾을 수 없습니다.</h1>
        <Link
          href="/host"
          className="px-4 py-2.5 rounded-xl bg-emerald-700 text-white text-xs font-black"
        >
          주최관 목록으로 돌아가기
        </Link>
      </div>
    );
  }

  const themeClass = THEME_GRADIENT_MAP[brand.themeColor || 'emerald'];
  const selectedTournamentRecord: HostTournamentRecord | null = selectedSummary
    ? loadedTournaments[selectedSummary.id] || {
        ...selectedSummary,
        hostSlug: brand.slug,
        entries: [],
        createdAt: '',
        updatedAt: '',
      }
    : null;

  return (
    <div className="min-h-screen bg-stone-50 pb-16">
      {toastMsg && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[150] px-4 py-2.5 rounded-2xl bg-stone-900 text-white text-xs font-black shadow-xl">
          {toastMsg}
        </div>
      )}

      {/* 단독 화이트라벨 브랜드 헤더 */}
      <header className={`bg-gradient-to-br ${themeClass} text-white border-b-2 shadow-md`}>
        <div className="max-w-3xl mx-auto px-4 py-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <Link
              href="/host"
              className="text-[11px] font-bold text-white/75 hover:text-white bg-white/10 px-2.5 py-1 rounded-full"
            >
              Powered by PARKY · 목록
            </Link>
            <button
              type="button"
              onClick={handleCopyShareUrl}
              className="px-3 py-1 rounded-full bg-amber-400 hover:bg-amber-300 text-stone-950 text-[11px] font-black flex items-center gap-1 cursor-pointer"
            >
              {copiedUrl ? <Check className="w-3 h-3" /> : <Share2 className="w-3 h-3" />}
              <span>{copiedUrl ? '링크 복사됨!' : '공식 주소 공유'}</span>
            </button>
          </div>

          <div className="flex items-center gap-3.5">
            <div className="w-14 h-14 rounded-2xl bg-amber-400 text-stone-950 font-black text-lg flex items-center justify-center shrink-0 shadow-md">
              {brand.logoText || brand.brandName.slice(0, 2)}
            </div>
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h1 data-testid="host-brand-title" className="text-lg sm:text-xl font-black truncate">
                  {brand.brandName}
                </h1>
                <span className="px-2 py-0.5 rounded-full bg-white/15 text-amber-200 text-[10px] font-black">
                  공식 연대기
                </span>
              </div>
              {brand.subtitle && (
                <p className="text-xs text-white/80 font-medium line-clamp-2">{brand.subtitle}</p>
              )}
              <div className="flex items-center gap-2 pt-1 flex-wrap">
                {brand.youtubeUrl && (
                  <a
                    href={brand.youtubeUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[10.5px] font-black inline-flex items-center gap-1"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>유튜브 채널</span>
                  </a>
                )}
                <span className="text-[11px] font-bold text-emerald-200">
                  누적 {brand.tournamentSummaries.length}회 · 총{' '}
                  {hallSummary?.cumulativeParticipants.toLocaleString() || 0}명 참가
                </span>
              </div>
            </div>
          </div>

          {/* 협찬사 배너 스트립 */}
          {brand.sponsors && brand.sponsors.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-white/10">
              <span className="text-[10px] font-black text-amber-200">🤝 공식 협찬:</span>
              {brand.sponsors.map((sp) => (
                <span
                  key={sp.id}
                  className="px-2 py-0.5 rounded-md bg-white/15 text-white text-[10.5px] font-bold"
                >
                  {sp.name}
                </span>
              ))}
            </div>
          )}
        </div>
      </header>

      {/* 메인 3대 탭 */}
      <main className="max-w-3xl mx-auto px-3.5 py-4 space-y-4">
        <div className="grid grid-cols-3 gap-1.5 bg-white p-1.5 rounded-2xl border-2 border-stone-200 shadow-xs">
          <button
            type="button"
            data-testid="tab-host-chronicle"
            onClick={() => setActiveTab('CHRONICLE')}
            className={`py-2.5 px-2 rounded-xl text-xs font-black flex items-center justify-center gap-1 cursor-pointer transition ${
              activeTab === 'CHRONICLE'
                ? 'bg-emerald-800 text-white shadow-sm'
                : 'text-stone-700 hover:bg-stone-100'
            }`}
          >
            <Trophy className="w-3.5 h-3.5" />
            <span>대회 연대기 ({brand.tournamentSummaries.length})</span>
          </button>
          <button
            type="button"
            data-testid="tab-host-hof"
            onClick={() => setActiveTab('HALL_OF_FAME')}
            className={`py-2.5 px-2 rounded-xl text-xs font-black flex items-center justify-center gap-1 cursor-pointer transition ${
              activeTab === 'HALL_OF_FAME'
                ? 'bg-amber-500 text-stone-950 shadow-sm'
                : 'text-stone-700 hover:bg-stone-100'
            }`}
          >
            <Crown className="w-3.5 h-3.5" />
            <span>명예의 전당</span>
          </button>
          <button
            type="button"
            data-testid="tab-host-studio"
            onClick={() => setActiveTab('STUDIO')}
            className={`py-2.5 px-2 rounded-xl text-xs font-black flex items-center justify-center gap-1 cursor-pointer transition ${
              activeTab === 'STUDIO'
                ? 'bg-stone-900 text-white shadow-sm'
                : 'text-stone-700 hover:bg-stone-100'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
            <span>주최자 관리실</span>
          </button>
        </div>

        {/* 탭 1: 📜 대회 연대기 (타임라인) */}
        {activeTab === 'CHRONICLE' && (
          <section data-testid="host-chronicle-list" className="space-y-2.5">
            {brand.tournamentSummaries.length === 0 ? (
              <div className="bg-white rounded-3xl p-8 text-center border-2 border-dashed border-stone-300 space-y-2.5">
                <p className="text-sm font-black text-stone-800">아직 등록된 대회 연대기가 없습니다.</p>
                <p className="text-xs font-semibold text-stone-500">
                  [주최자 관리실] 탭에서 엑셀·사진·과거 요약 기록을 올리면 제1회부터 순서대로 연대기가 쌓입니다.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('STUDIO')}
                  className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-black cursor-pointer"
                >
                  주최자 관리실 열기 ▶
                </button>
              </div>
            ) : (
              brand.tournamentSummaries.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`btn-open-host-chronicle-${idx}`}
                  onClick={() => handleOpenTournamentDetail(item)}
                  className="w-full text-left bg-white hover:bg-emerald-50/70 rounded-2xl p-4 border-2 border-stone-200 hover:border-emerald-400 shadow-2xs transition cursor-pointer space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="px-2 py-0.5 rounded-full bg-emerald-800 text-white text-[10.5px] font-black">
                        {item.editionLabel}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-stone-100 text-stone-700 text-[10px] font-bold">
                        {item.sourceType === 'EXCEL'
                          ? '📊 엑셀'
                          : item.sourceType === 'PHOTO_OCR'
                          ? '📸 사진판독'
                          : item.sourceType === 'SCOREBOARD'
                          ? '🏆 스코어보드'
                          : '📝 요약기록'}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono font-bold text-stone-500">{item.heldAt}</span>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="font-black text-sm sm:text-base text-stone-900 truncate">
                        {item.title}
                      </h3>
                      <p className="text-xs text-stone-600 font-semibold mt-0.5">
                        📍 {item.courseName} · 참가{' '}
                        <strong className="text-stone-900">{item.totalParticipants.toLocaleString()}명</strong> · 👑 우승{' '}
                        <strong className="text-emerald-800">{item.winnerName}</strong>
                        {item.winnerScore > 0 ? ` (${item.winnerScore}타)` : ''}
                      </p>
                    </div>
                    <span className="px-3 py-1.5 rounded-xl bg-emerald-700 text-white text-[11px] font-black shrink-0">
                      순위 보기 ▶
                    </span>
                  </div>
                </button>
              ))
            )}
          </section>
        )}

        {/* 탭 2: 👑 역대 명예의 전당 */}
        {activeTab === 'HALL_OF_FAME' && hallSummary && (
          <section data-testid="host-hall-of-fame" className="space-y-3">
            <div className="bg-gradient-to-br from-amber-950 via-stone-900 to-emerald-950 text-white rounded-3xl p-4 border-2 border-amber-400/60 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-amber-300">👑 역대 명예의 전당</span>
                <span className="text-[10.5px] font-bold text-emerald-200">
                  총 {hallSummary.totalEditions}개 대회 · {hallSummary.cumulativeParticipants.toLocaleString()}명 출전
                </span>
              </div>
              {hallSummary.defendingChampions.length === 0 ? (
                <p className="text-xs text-stone-300 font-semibold py-2">
                  대회가 등록되면 역대 우승자와 최저타 기록이 자동으로 누적됩니다.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {hallSummary.defendingChampions.map((champ, idx) => (
                    <div
                      key={`${champ.editionLabel}_${idx}`}
                      className="px-3 py-2 rounded-xl bg-white/10 border border-white/15 flex items-center justify-between text-xs"
                    >
                      <span className="font-bold text-amber-200 truncate">
                        🏆 {champ.editionLabel} · {champ.title}
                      </span>
                      <strong className="font-black text-white shrink-0">
                        {champ.winnerName} {champ.winnerScore > 0 ? `(${champ.winnerScore}타)` : ''}
                      </strong>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {hallSummary.courseRecords.length > 0 && (
              <div className="bg-white rounded-2xl p-4 border border-stone-200 space-y-2">
                <h3 className="text-xs font-black text-stone-900">🔥 역대 최저타 (코스 레코드)</h3>
                <div className="space-y-1.5">
                  {hallSummary.courseRecords.slice(0, 5).map((rec, i) => (
                    <div key={i} className="flex items-center justify-between text-xs py-1 border-b border-stone-100 last:border-0">
                      <span className="font-bold text-stone-800">
                        {i + 1}. {rec.playerName} ({rec.editionLabel} · {rec.courseName})
                      </span>
                      <strong className="font-mono font-black text-emerald-800">{rec.score}타</strong>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {hallSummary.frequentPlayers.length > 0 && (
              <div className="bg-white rounded-2xl p-4 border border-stone-200 space-y-2">
                <h3 className="text-xs font-black text-stone-900">⭐ 다회 출전 단골 멤버</h3>
                <div className="grid grid-cols-2 gap-1.5">
                  {hallSummary.frequentPlayers.slice(0, 8).map((fp) => (
                    <div key={fp.playerName} className="px-2.5 py-1.5 rounded-xl bg-stone-50 border border-stone-200 text-[11px] flex justify-between">
                      <span className="font-black text-stone-900 truncate">{fp.playerName}</span>
                      <span className="font-bold text-emerald-800 shrink-0">{fp.appearances}회</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* 탭 3: ⚙️ 주최자 관리실 (PIN 인증 ➔ 3단계 자료 입력) */}
        {activeTab === 'STUDIO' && (
          <section data-testid="host-studio-panel" className="space-y-3">
            {!unlockedRole ? (
              <div className="bg-white rounded-3xl p-5 border-2 border-stone-200 shadow-sm space-y-3 text-xs">
                <div className="flex items-center gap-2">
                  <Lock className="w-4 h-4 text-emerald-700" />
                  <h3 className="font-black text-sm text-stone-900">주최자 · 스태프 PIN 인증</h3>
                </div>
                <p className="text-stone-600 font-semibold leading-relaxed">
                  • <strong>주최자 PIN</strong>: 엑셀 업로드, 과거 대회 등록, 브랜드·스폰서 관리, 삭제<br />
                  • <strong>스태프 PIN</strong>: 현장 스코어카드 사진 AI 판독 · 실시간 순위 합산 전용
                </p>
                <div className="flex gap-2">
                  <input
                    type="password"
                    inputMode="numeric"
                    data-testid="input-studio-pin"
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleVerifyPin();
                    }}
                    placeholder="PIN 번호 4자리+ 입력"
                    className="flex-1 px-3 py-2.5 bg-stone-50 border-2 border-stone-300 rounded-xl font-mono font-black text-stone-900 outline-none focus:border-emerald-600"
                  />
                  <button
                    type="button"
                    disabled={pinBusy}
                    data-testid="btn-unlock-studio"
                    onClick={handleVerifyPin}
                    className="px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-black cursor-pointer shrink-0"
                  >
                    {pinBusy ? '확인 중...' : '열기'}
                  </button>
                </div>
                {pinError && (
                  <p className="p-2 rounded-xl bg-rose-50 text-rose-700 font-bold text-center">{pinError}</p>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-300 flex items-center justify-between text-xs">
                  <span className="font-black text-emerald-950">
                    {unlockedRole === 'OWNER'
                      ? '👑 주최자 전체 관리 모드 활성화'
                      : '📸 현장 스태프 공동 채점 모드 활성화'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setUnlockedRole(null);
                      setUnlockedPin('');
                    }}
                    className="text-[11px] font-black text-stone-600 underline cursor-pointer"
                  >
                    잠그기
                  </button>
                </div>

                {/* 3단계 자료 입력 액션 카드 */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {unlockedRole === 'OWNER' && (
                    <button
                      type="button"
                      data-testid="btn-studio-open-excel"
                      onClick={() => setShowExcelModal(true)}
                      className="p-4 rounded-2xl bg-white hover:bg-emerald-50 border-2 border-emerald-300 text-left space-y-1 cursor-pointer shadow-2xs transition"
                    >
                      <div className="font-black text-sm text-emerald-900 flex items-center gap-1.5">
                        <Upload className="w-4 h-4" />
                        <span>📊 1. 엑셀 · 시트 일괄 등록</span>
                      </div>
                      <p className="text-[11px] text-stone-600 font-semibold">
                        500~5,000명 명단·점수 파일(.xlsx/.csv) 업로드 또는 복사 붙여넣기
                      </p>
                    </button>
                  )}

                  <button
                    type="button"
                    data-testid="btn-studio-open-photo"
                    onClick={() => setShowPhotoModal(true)}
                    className="p-4 rounded-2xl bg-white hover:bg-indigo-50 border-2 border-indigo-300 text-left space-y-1 cursor-pointer shadow-2xs transition"
                  >
                    <div className="font-black text-sm text-indigo-900 flex items-center gap-1.5">
                      <Camera className="w-4 h-4" />
                      <span>📸 2. 사진 AI 판독 · 공동 채점</span>
                    </div>
                    <p className="text-[11px] text-stone-600 font-semibold">
                      스태프 여러 명이 각자 스코어카드 촬영 ➔ 1개 순위표로 실시간 합산
                    </p>
                  </button>

                  {unlockedRole === 'OWNER' && (
                    <>
                      <button
                        type="button"
                        data-testid="btn-studio-open-manual"
                        onClick={() => setShowManualModal(true)}
                        className="p-4 rounded-2xl bg-white hover:bg-stone-100 border-2 border-stone-300 text-left space-y-1 cursor-pointer shadow-2xs transition"
                      >
                        <div className="font-black text-sm text-stone-900 flex items-center gap-1.5">
                          <FilePlus2 className="w-4 h-4" />
                          <span>📝 3. 과거 대회 요약 등록</span>
                        </div>
                        <p className="text-[11px] text-stone-600 font-semibold">
                          전체 표 없이 예전 대회 우승자·인원·유튜브 링크만 연대기에 보관
                        </p>
                      </button>

                      <button
                        type="button"
                        data-testid="btn-studio-open-settings"
                        onClick={() => setShowSettingsModal(true)}
                        className="p-4 rounded-2xl bg-amber-50/80 hover:bg-amber-100 border-2 border-amber-300 text-left space-y-1 cursor-pointer shadow-2xs transition"
                      >
                        <div className="font-black text-sm text-amber-950 flex items-center gap-1.5">
                          <Sparkles className="w-4 h-4" />
                          <span>🎨 브랜드 · 스폰서 · 케파 설정</span>
                        </div>
                        <p className="text-[11px] text-amber-900 font-semibold">
                          채널 링크, 테마, 협찬사 로고 배너 및 수용 인원 등급 관리
                        </p>
                      </button>
                    </>
                  )}
                </div>

                {/* 등록된 연대기 관리 (삭제 등) */}
                {unlockedRole === 'OWNER' && brand.tournamentSummaries.length > 0 && (
                  <div className="bg-white rounded-2xl p-3.5 border border-stone-200 space-y-2 text-xs">
                    <div className="font-black text-stone-900">등록된 대회 연대기 관리</div>
                    {brand.tournamentSummaries.map((s) => (
                      <div key={s.id} className="flex items-center justify-between gap-2 py-1.5 border-b border-stone-100 last:border-0">
                        <span className="font-bold text-stone-800 truncate">
                          {s.editionLabel} · {s.title} ({s.totalParticipants}명)
                        </span>
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await deleteHostTournament(brand.slug, s.id, unlockedPin);
                            if (res.ok && res.host) {
                              setBrand(res.host);
                              flashToast('🗑️ 연대기에서 삭제했습니다.');
                            }
                          }}
                          className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-black cursor-pointer shrink-0 flex items-center gap-1"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>삭제</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        )}
      </main>

      {/* 단계별 팝업 모달들 */}
      <HostTournamentDetailModal
        isOpen={Boolean(selectedSummary)}
        brandName={brand.brandName}
        tournament={selectedTournamentRecord}
        loading={detailLoading}
        onClose={() => setSelectedSummary(null)}
      />

      <HostExcelUploadModal
        isOpen={showExcelModal}
        hostSlug={brand.slug}
        pin={unlockedPin}
        onClose={() => setShowExcelModal(false)}
        onSaved={(rec, nextHost) => {
          setLoadedTournaments((prev) => ({ ...prev, [rec.id]: rec }));
          setBrand(nextHost);
          setActiveTab('CHRONICLE');
          flashToast(`✅ '${rec.editionLabel} · ${rec.title}' (${rec.totalParticipants}명) 등록 완료!`);
        }}
      />

      <HostPhotoStaffScoringModal
        isOpen={showPhotoModal}
        hostSlug={brand.slug}
        pin={unlockedPin}
        tournaments={brand.tournamentSummaries}
        onClose={() => setShowPhotoModal(false)}
        onMerged={(rec, nextHost) => {
          setLoadedTournaments((prev) => ({ ...prev, [rec.id]: rec }));
          setBrand(nextHost);
          setActiveTab('CHRONICLE');
          flashToast(`🚀 '${rec.title}' 실시간 순위표(${rec.totalParticipants}명)에 합산되었습니다!`);
        }}
      />

      <HostManualArchiveModal
        isOpen={showManualModal}
        hostSlug={brand.slug}
        pin={unlockedPin}
        onClose={() => setShowManualModal(false)}
        onSaved={(rec, nextHost) => {
          setLoadedTournaments((prev) => ({ ...prev, [rec.id]: rec }));
          setBrand(nextHost);
          setActiveTab('CHRONICLE');
          flashToast(`✅ 과거 대회 '${rec.title}'이 연대기에 추가되었습니다.`);
        }}
      />

      <HostBrandSettingsModal
        isOpen={showSettingsModal}
        brand={brand}
        ownerPin={unlockedPin}
        onClose={() => setShowSettingsModal(false)}
        onUpdated={(nextHost) => {
          setBrand(nextHost);
          flashToast('✅ 브랜드 및 협찬사 설정이 저장되었습니다.');
        }}
      />
    </div>
  );
}
