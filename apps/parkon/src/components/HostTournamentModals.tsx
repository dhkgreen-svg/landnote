'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Search,
  Download,
  Tv,
  Award,
  Upload,
  Camera,
  Plus,
  Trash2,
  Sparkles,
  ExternalLink,
  Copy,
  Check,
} from 'lucide-react';
import {
  HostPlanTier,
  HostSponsorBanner,
  HostThemeColor,
  HostTournamentEntry,
  HostTournamentRecord,
  HostTournamentSummary,
  TournamentHostBrand,
} from '@/types/host';
import {
  downloadSampleHostExcelCsv,
  exportHostEntriesToExcelCsv,
  parseHostTournamentFile,
  parseHostTournamentPastedText,
} from '@/lib/hostExcelParser';
import {
  downloadHostCertificatePng,
  mergeHostStaffEntries,
  updateHostBrand,
  upsertHostTournament,
} from '@/lib/hostStorage';
import { useBackHandler } from '@/lib/backNavigation';

async function compressImageDataUrl(file: File, maxDim = 1400): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('이미지 읽기 실패'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('이미지 디코딩 실패'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

// =========================================================================
// 1. 대회 상세 순위표 + 내 이름 1초 검색 + 전광판 모드 + 인증서 PNG 팝업
// =========================================================================
export function HostTournamentDetailModal({
  isOpen,
  brandName,
  tournament,
  loading,
  onClose,
}: {
  isOpen: boolean;
  brandName: string;
  tournament: HostTournamentRecord | null;
  loading?: boolean;
  onClose: () => void;
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [divisionFilter, setDivisionFilter] = useState('ALL');
  const [visibleLimit, setVisibleLimit] = useState(50);
  const [showScoreboardPopup, setShowScoreboardPopup] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setSearchQuery('');
    setDivisionFilter('ALL');
    setVisibleLimit(50);
    setShowScoreboardPopup(false);
  }, [isOpen, tournament?.id]);

  useBackHandler(isOpen, onClose);
  useBackHandler(isOpen && showScoreboardPopup, () => setShowScoreboardPopup(false));
  if (!isOpen) return null;

  const entries = tournament?.entries || [];
  const divisions = Array.from(
    new Set(entries.map((e) => (e.division || '').trim()).filter(Boolean))
  );

  const filteredEntries = entries.filter((e) => {
    if (divisionFilter !== 'ALL' && (e.division || '').trim() !== divisionFilter) {
      return false;
    }
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      e.playerName.toLowerCase().includes(q) ||
      (e.clubOrRegion || '').toLowerCase().includes(q) ||
      (e.groupNumber || '').toLowerCase().includes(q)
    );
  });

  const slicedEntries = filteredEntries.slice(0, visibleLimit);

  return (
    <>
      <div
        data-testid="modal-host-tournament-detail"
        onClick={onClose}
        className="fixed inset-0 z-[105] bg-black/75 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 animate-fadeIn"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="bg-white rounded-3xl w-full max-w-2xl shadow-2xl border border-stone-200 overflow-hidden flex flex-col max-h-[92vh]"
        >
          <div className="bg-emerald-900 text-white px-3.5 py-3 flex items-center justify-between gap-2 shrink-0">
            <button
              type="button"
              data-testid="btn-back-host-detail"
              onClick={onClose}
              className="px-2.5 py-1 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-black cursor-pointer shrink-0"
            >
              ← 이전
            </button>
            <div className="min-w-0 flex-1 text-center">
              <h4 className="font-black text-xs sm:text-sm truncate">
                {tournament ? `${tournament.editionLabel} · ${tournament.title}` : '대회 결과'}
              </h4>
              {tournament && (
                <p className="text-[10.5px] text-emerald-200 font-bold truncate">
                  📍 {tournament.courseName} · 📅 {tournament.heldAt} · {tournament.totalParticipants.toLocaleString()}명
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="닫기"
              className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {loading ? (
            <div className="p-8 text-center text-xs font-bold text-stone-500">
              순위 데이터를 불러오는 중입니다...
            </div>
          ) : !tournament ? (
            <div className="p-8 text-center text-xs font-bold text-stone-500">
              대회 정보를 불러올 수 없습니다.
            </div>
          ) : (
            <div className="p-3.5 space-y-3 overflow-y-auto text-xs">
              {/* 상단 액션 바 */}
              <div className="flex items-center gap-1.5 flex-wrap">
                {entries.length > 0 && (
                  <>
                    <button
                      type="button"
                      data-testid="btn-open-host-scoreboard"
                      onClick={() => setShowScoreboardPopup(true)}
                      className="px-3 py-2 rounded-xl bg-stone-900 hover:bg-black text-amber-300 font-black text-[11px] flex items-center gap-1 cursor-pointer"
                    >
                      <Tv className="w-3.5 h-3.5" />
                      <span>📺 전광판 모드</span>
                    </button>
                    <button
                      type="button"
                      data-testid="btn-export-host-csv"
                      onClick={() => exportHostEntriesToExcelCsv(tournament)}
                      className="px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-300 font-black text-[11px] flex items-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>📥 엑셀 다운로드</span>
                    </button>
                  </>
                )}
                {tournament.youtubeUrl && (
                  <a
                    href={tournament.youtubeUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 font-black text-[11px] flex items-center gap-1"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>🎬 유튜브 영상 보기</span>
                  </a>
                )}
              </div>

              {/* 요약 카드 */}
              <div className="grid grid-cols-3 gap-2 text-center bg-amber-50/75 border border-amber-200 rounded-2xl p-2.5">
                <div>
                  <span className="text-[10px] font-bold text-stone-500 block">총 참가 인원</span>
                  <strong className="text-sm font-black text-stone-900">
                    {tournament.totalParticipants.toLocaleString()}명
                  </strong>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-stone-500 block">👑 우승 / 메달리스트</span>
                  <strong className="text-sm font-black text-emerald-800">{tournament.winnerName}</strong>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-stone-500 block">우승 타수</span>
                  <strong className="text-sm font-black text-amber-700 font-mono">
                    {tournament.winnerScore > 0 ? `${tournament.winnerScore}타` : '-'}
                  </strong>
                </div>
              </div>

              {tournament.notes && (
                <div className="p-2.5 rounded-xl bg-stone-50 border border-stone-200 text-[11px] font-semibold text-stone-700">
                  📝 {tournament.notes}
                </div>
              )}

              {/* 상세 순위표 + 내 이름 1초 검색 */}
              {entries.length === 0 ? (
                <div className="p-6 text-center bg-stone-50 rounded-2xl border border-dashed border-stone-300 text-stone-600 font-bold">
                  요약 기록으로 등록된 대회입니다. (주최자 관리실에서 엑셀이나 사진으로 상세 성적을 언제든 추가할 수 있습니다)
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="relative flex-1 min-w-[180px]">
                      <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        data-testid="input-search-host-entry"
                        value={searchQuery}
                        onChange={(e) => {
                          setSearchQuery(e.target.value);
                          setVisibleLimit(50);
                        }}
                        placeholder="내 이름 · 소속 클럽 · 조 1초 검색..."
                        className="w-full pl-8 pr-7 py-2 bg-stone-50 border-2 border-stone-300 rounded-xl font-bold text-stone-900 focus:border-emerald-600 focus:bg-white outline-none"
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => setSearchQuery('')}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 font-black cursor-pointer"
                        >
                          ✕
                        </button>
                      )}
                    </div>

                    {divisions.length > 0 && (
                      <select
                        value={divisionFilter}
                        onChange={(e) => {
                          setDivisionFilter(e.target.value);
                          setVisibleLimit(50);
                        }}
                        className="px-2.5 py-2 bg-white border-2 border-stone-300 rounded-xl font-black text-stone-800"
                      >
                        <option value="ALL">전체 부문 ({entries.length})</option>
                        {divisions.map((div) => (
                          <option key={div} value={div}>
                            {div}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div className="text-[11px] font-bold text-stone-500">
                    검색 결과: <strong className="text-emerald-800">{filteredEntries.length.toLocaleString()}명</strong>
                  </div>

                  <div data-testid="host-entries-list" className="space-y-1.5">
                    {slicedEntries.map((entry, idx) => (
                      <div
                        key={entry.id || `${idx}_${entry.playerName}`}
                        className="px-3 py-2 rounded-2xl bg-white border border-stone-200 flex items-center justify-between gap-2 shadow-2xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-8 h-8 rounded-xl font-black text-xs flex items-center justify-center shrink-0 ${
                              entry.rank === 1
                                ? 'bg-amber-400 text-stone-950'
                                : entry.rank <= 3
                                ? 'bg-emerald-700 text-white'
                                : 'bg-stone-100 text-stone-700'
                            }`}
                          >
                            {entry.rank > 0 ? `${entry.rank}` : idx + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="font-black text-stone-900 flex items-center gap-1.5 flex-wrap">
                              <span className="truncate">{entry.playerName}</span>
                              {entry.division && (
                                <span className="px-1.5 py-0.5 rounded bg-stone-100 text-stone-600 text-[10px] font-bold">
                                  {entry.division}
                                </span>
                              )}
                              {entry.groupNumber && (
                                <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 text-[10px] font-bold">
                                  {entry.groupNumber}
                                </span>
                              )}
                              {(entry.holeInOneCount || 0) > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-black">
                                  👑 HIO
                                </span>
                              )}
                            </div>
                            {entry.clubOrRegion && (
                              <div className="text-[10.5px] text-stone-500 font-semibold truncate">
                                {entry.clubOrRegion}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <strong className="font-mono font-black text-sm text-emerald-900">
                            {entry.totalScore}타
                          </strong>
                          <button
                            type="button"
                            onClick={() =>
                              downloadHostCertificatePng({
                                brandName,
                                editionLabel: tournament.editionLabel,
                                tournamentTitle: tournament.title,
                                heldAt: tournament.heldAt,
                                courseName: tournament.courseName,
                                entry,
                              })
                            }
                            className="px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-950 border border-amber-300 text-[10px] font-black cursor-pointer"
                            title="내 공식 기록 인증서 이미지 저장"
                          >
                            🏅 인증서
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {filteredEntries.length > visibleLimit && (
                    <button
                      type="button"
                      onClick={() => setVisibleLimit((v) => v + 100)}
                      className="w-full py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 font-black text-xs cursor-pointer"
                    >
                      더 보기 ({visibleLimit.toLocaleString()} / {filteredEntries.length.toLocaleString()}명) ▾
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 중첩 팝업: 📺 대회장 대형 전광판 모드 (LIFO 뒤로가기 연동) */}
      {showScoreboardPopup && tournament && (
        <div
          data-testid="modal-host-scoreboard-tv"
          onClick={() => setShowScoreboardPopup(false)}
          className="fixed inset-0 z-[120] bg-slate-950/95 text-white flex flex-col p-3 sm:p-5 animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-4xl w-full mx-auto flex flex-col h-full space-y-3"
          >
            <div className="flex items-center justify-between gap-2 border-b border-white/15 pb-3 shrink-0">
              <button
                type="button"
                data-testid="btn-close-host-scoreboard"
                onClick={() => setShowScoreboardPopup(false)}
                className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-black cursor-pointer"
              >
                ← 이전
              </button>
              <div className="text-center min-w-0 flex-1">
                <div className="text-[11px] font-black text-amber-300">{brandName}</div>
                <h3 className="text-base sm:text-xl font-black truncate">
                  🏆 {tournament.editionLabel} · {tournament.title} 실시간 종합 순위표
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowScoreboardPopup(false)}
                className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 overflow-y-auto pr-1">
              {entries.slice(0, 60).map((e, i) => (
                <div
                  key={e.id || i}
                  className={`px-3.5 py-2.5 rounded-2xl border flex items-center justify-between ${
                    e.rank === 1
                      ? 'bg-amber-400/20 border-amber-400'
                      : e.rank <= 3
                      ? 'bg-emerald-900/60 border-emerald-500/60'
                      : 'bg-white/5 border-white/10'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-lg font-black text-amber-300 w-8 text-center font-mono">
                      {e.rank || i + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="font-black text-sm truncate">{e.playerName}</div>
                      <div className="text-[10.5px] text-stone-300 truncate">
                        {[e.division, e.clubOrRegion, e.groupNumber].filter(Boolean).join(' · ') || '일반 참가'}
                      </div>
                    </div>
                  </div>
                  <div className="text-lg font-black text-emerald-300 font-mono shrink-0">
                    {e.totalScore}타
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// =========================================================================
// 2. 1단계: 엑셀 / CSV / 복사·붙여넣기 일괄 등록 팝업 (500~5,000명)
// =========================================================================
export function HostExcelUploadModal({
  isOpen,
  hostSlug,
  pin,
  onClose,
  onSaved,
}: {
  isOpen: boolean;
  hostSlug: string;
  pin: string;
  onClose: () => void;
  onSaved: (tournament: HostTournamentRecord, host: TournamentHostBrand) => void;
}) {
  const [editionLabel, setEditionLabel] = useState('제1회');
  const [title, setTitle] = useState('');
  const [heldAt, setHeldAt] = useState(new Date().toISOString().slice(0, 10));
  const [courseName, setCourseName] = useState('');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [rawPaste, setRawPaste] = useState('');
  const [parsedEntries, setParsedEntries] = useState<HostTournamentEntry[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    setWarnings([]);
  }, [isOpen]);

  useBackHandler(isOpen, onClose);
  if (!isOpen) return null;

  const handlePasteChange = (val: string) => {
    setRawPaste(val);
    setErrorMsg('');
    if (!val.trim()) {
      setParsedEntries([]);
      setWarnings([]);
      return;
    }
    const res = parseHostTournamentPastedText(val);
    setParsedEntries(res.entries);
    setWarnings(res.warnings);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    try {
      const res = await parseHostTournamentFile(file);
      setParsedEntries(res.entries);
      setWarnings(res.warnings);
      if (res.entries.length === 0) {
        setErrorMsg('파일에서 이름과 점수 열을 찾지 못했습니다. 샘플 양식을 참고하거나 표를 복사해 붙여넣어 주세요.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || '엑셀 파일 해석 중 오류가 발생했습니다.');
    } finally {
      e.target.value = '';
    }
  };

  const handleSave = async () => {
    if (!title.trim()) {
      setErrorMsg('대회명을 입력해 주세요.');
      return;
    }
    if (parsedEntries.length === 0) {
      setErrorMsg('엑셀 파일을 올리거나 표 데이터를 1명 이상 붙여넣어 주세요.');
      return;
    }

    setSaving(true);
    setErrorMsg('');
    const now = new Date().toISOString();
    const record: HostTournamentRecord = {
      id: `ht_${Date.now()}`,
      hostSlug,
      editionLabel: editionLabel.trim() || '공식 대회',
      title: title.trim(),
      heldAt: heldAt || now.slice(0, 10),
      courseName: courseName.trim() || '파크골프장',
      totalParticipants: parsedEntries.length,
      winnerName: parsedEntries[0]?.playerName || '미정',
      winnerScore: parsedEntries[0]?.totalScore || 0,
      sourceType: 'EXCEL',
      youtubeUrl: youtubeUrl.trim() || undefined,
      hasDetailedEntries: true,
      entries: parsedEntries,
      createdAt: now,
      updatedAt: now,
    };

    const res = await upsertHostTournament(hostSlug, pin, record);
    setSaving(false);
    if (!res.ok || !res.tournament || !res.host) {
      setErrorMsg(res.message || '저장에 실패했습니다.');
      return;
    }
    onSaved(res.tournament, res.host);
    onClose();
  };

  return (
    <div
      data-testid="modal-host-excel-upload"
      onClick={onClose}
      className="fixed inset-0 z-[110] bg-black/75 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 animate-fadeIn"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-3xl w-full max-w-lg shadow-2xl border border-stone-200 overflow-hidden flex flex-col max-h-[92vh]"
      >
        <div className="bg-emerald-900 text-white px-3.5 py-3 flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-black cursor-pointer shrink-0"
          >
            ← 이전
          </button>
          <h4 className="font-black text-sm truncate">📊 엑셀 · 시트 일괄 등록 (500~5,000명)</h4>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs overflow-y-auto">
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="font-black text-stone-700 block mb-1">회차 라벨</label>
              <input
                type="text"
                data-testid="input-excel-edition"
                value={editionLabel}
                onChange={(e) => setEditionLabel(e.target.value)}
                placeholder="예: 제1회"
                className="w-full px-2.5 py-2 bg-stone-50 border border-stone-300 rounded-xl font-black text-stone-900"
              />
            </div>
            <div className="col-span-2">
              <label className="font-black text-stone-700 block mb-1">대회명 *</label>
              <input
                type="text"
                data-testid="input-excel-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="예: 2026 구독자 대축제 파크골프대회"
                className="w-full px-2.5 py-2 bg-stone-50 border border-stone-300 rounded-xl font-black text-stone-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="font-black text-stone-700 block mb-1">개최일</label>
              <input
                type="date"
                data-testid="input-excel-date"
                value={heldAt}
                onChange={(e) => setHeldAt(e.target.value)}
                className="w-full px-2.5 py-2 bg-stone-50 border border-stone-300 rounded-xl font-mono font-black text-stone-900"
              />
            </div>
            <div>
              <label className="font-black text-stone-700 block mb-1">구장명</label>
              <input
                type="text"
                data-testid="input-excel-course"
                value={courseName}
                onChange={(e) => setCourseName(e.target.value)}
                placeholder="예: 구미 해평파크골프장"
                className="w-full px-2.5 py-2 bg-stone-50 border border-stone-300 rounded-xl font-black text-stone-900"
              />
            </div>
          </div>

          <div>
            <label className="font-black text-stone-700 block mb-1">대회 유튜브 영상 링크 (선택)</label>
            <input
              type="url"
              value={youtubeUrl}
              onChange={(e) => setYoutubeUrl(e.target.value)}
              placeholder="https://youtu.be/..."
              className="w-full px-2.5 py-2 bg-stone-50 border border-stone-300 rounded-xl font-bold text-stone-900"
            />
          </div>

          {/* 파일 선택 또는 복사 붙여넣기 */}
          <div className="p-3 rounded-2xl bg-emerald-50/75 border-2 border-emerald-300 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="font-black text-emerald-950">① 엑셀(.xlsx) · CSV 파일 선택</span>
              <button
                type="button"
                onClick={downloadSampleHostExcelCsv}
                className="px-2 py-1 rounded-lg bg-white border border-emerald-300 text-[10.5px] font-black text-emerald-800 cursor-pointer"
              >
                📥 샘플 양식 다운로드
              </button>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.csv,.tsv,.txt"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="w-full py-2.5 px-3 rounded-xl bg-white hover:bg-emerald-100 border-2 border-dashed border-emerald-500 text-emerald-900 font-black flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>엑셀(.xlsx) 또는 CSV 파일 불러오기</span>
            </button>

            <div className="pt-1">
              <label className="font-black text-emerald-950 block mb-1">
                ② 또는 엑셀 표 복사 후 바로 붙여넣기 (Ctrl+V)
              </label>
              <textarea
                rows={4}
                data-testid="textarea-excel-paste"
                value={rawPaste}
                onChange={(e) => handlePasteChange(e.target.value)}
                placeholder={'이름\t부문\t소속\t총타수\n김철수\t남자부\t구미클럽\t57\n박영희\t여자부\t해평클럽\t59'}
                className="w-full p-2.5 bg-white border border-emerald-300 rounded-xl font-mono text-[11px] text-stone-900 outline-none focus:border-emerald-600"
              />
            </div>
          </div>

          {/* 실시간 파싱 미리보기 */}
          {parsedEntries.length > 0 && (
            <div
              data-testid="excel-parsed-preview"
              className="p-3 rounded-2xl bg-amber-50 border border-amber-300 space-y-1.5"
            >
              <div className="flex items-center justify-between font-black text-amber-950">
                <span>✅ 자동 인식 완료: 총 {parsedEntries.length.toLocaleString()}명</span>
                <span>1위 {parsedEntries[0].playerName} ({parsedEntries[0].totalScore}타)</span>
              </div>
              <div className="space-y-1 max-h-28 overflow-y-auto">
                {parsedEntries.slice(0, 5).map((e, i) => (
                  <div key={i} className="text-[11px] font-bold text-stone-700 flex justify-between">
                    <span>
                      {e.rank}위 · {e.playerName} {e.clubOrRegion ? `(${e.clubOrRegion})` : ''}
                    </span>
                    <span className="font-mono text-emerald-800">{e.totalScore}타</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {warnings.length > 0 && (
            <p className="text-[10.5px] font-bold text-amber-800">{warnings.join(' ')}</p>
          )}
          {errorMsg && (
            <p className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold text-center">
              {errorMsg}
            </p>
          )}

          <button
            type="button"
            disabled={saving}
            data-testid="btn-submit-excel-tournament"
            onClick={handleSave}
            className="w-full py-3.5 rounded-2xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-black text-sm shadow-md cursor-pointer"
          >
            {saving ? '연대기 저장 중...' : `✓ ${parsedEntries.length.toLocaleString()}명 성적 연대기에 등록`}
          </button>
        </div>
      </div>
    </div>
  );
}

// =========================================================================
// 3. 2단계: 스태프 공동 스코어카드 사진 AI 판독 합산 팝업
// =========================================================================
export function HostPhotoStaffScoringModal({
  isOpen,
  hostSlug,
  pin,
  tournaments,
  onClose,
  onMerged,
}: {
  isOpen: boolean;
  hostSlug: string;
  pin: string;
  tournaments: HostTournamentSummary[];
  onClose: () => void;
  onMerged: (tournament: HostTournamentRecord, host: TournamentHostBrand) => void;
}) {
  const [targetTournamentId, setTargetTournamentId] = useState<string>('NEW');
  const [newEdition, setNewEdition] = useState('제1회');
  const [newTitle, setNewTitle] = useState('');
  const [newCourseName, setNewCourseName] = useState('');
  const [staffName, setStaffName] = useState('현장 스태프');
  const [ocrBusy, setOcrBusy] = useState(false);
  const [merging, setMerging] = useState(false);
  const [extractedEntries, setExtractedEntries] = useState<HostTournamentEntry[]>([]);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const photoRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setTargetTournamentId(tournaments[0]?.id || 'NEW');
    setExtractedEntries([]);
    setStatusMsg('');
    setErrorMsg('');
  }, [isOpen, tournaments]);

  useBackHandler(isOpen, onClose);
  if (!isOpen) return null;

  const handlePhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setOcrBusy(true);
    setErrorMsg('');
    setStatusMsg(`📸 사진 ${files.length}장 AI 판독 중...`);

    try {
      const compressed = await Promise.all(files.map((f) => compressImageDataUrl(f, 1400)));
      const res = await fetch('/api/scorecard/ocr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          images: compressed,
          courseNameHint: newCourseName || tournaments.find((t) => t.id === targetTournamentId)?.courseName || '',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !Array.isArray(json.groups)) {
        setErrorMsg(json?.error || 'AI 판독 중 오류가 발생했습니다.');
        setStatusMsg('');
        setOcrBusy(false);
        return;
      }

      const incoming: HostTournamentEntry[] = [];
      json.groups.forEach((grp: any, gIdx: number) => {
        const gNum = grp.groupNumber || `${gIdx + 1}조`;
        (grp.players || []).forEach((pl: any, pIdx: number) => {
          const pName = String(pl.name || '').trim();
          const courseTotals: Record<string, number> = {};
          let sum = 0;
          if (pl.courseScores && typeof pl.courseScores === 'object') {
            Object.entries(pl.courseScores).forEach(([cKey, arr]: [string, any]) => {
              if (Array.isArray(arr)) {
                const s = arr.reduce((acc: number, v: any) => acc + (Number(v) || 0), 0);
                if (s > 0) {
                  courseTotals[cKey] = s;
                  sum += s;
                }
              }
            });
          }
          const totalScore = Number(pl.reportedTotal) > 0 ? Number(pl.reportedTotal) : sum;
          if (pName && totalScore > 0) {
            incoming.push({
              id: `ocr_${Date.now()}_${gIdx}_${pIdx}`,
              rank: 0,
              playerName: pName,
              groupNumber: gNum,
              courseScores: Object.keys(courseTotals).length > 0 ? courseTotals : undefined,
              totalScore,
              staffName: staffName.trim() || '현장 스태프',
            });
          }
        });
      });

      setExtractedEntries((prev) => [...prev, ...incoming]);
      setStatusMsg(
        incoming.length > 0
          ? `✅ ${incoming.length}명 점수 판독 완료! 확인 후 실시간 합산 버튼을 누르세요.`
          : '⚠️ 인식된 점수가 없습니다. 스코어카드 글씨가 선명한 사진으로 다시 시도해 주세요.'
      );
    } catch {
      setErrorMsg('사진 처리 중 오류가 발생했습니다.');
      setStatusMsg('');
    } finally {
      setOcrBusy(false);
      e.target.value = '';
    }
  };

  const handleMergeSubmit = async () => {
    if (extractedEntries.length === 0) {
      setErrorMsg('먼저 스코어카드 사진을 판독해 주세요.');
      return;
    }

    setMerging(true);
    setErrorMsg('');

    if (targetTournamentId === 'NEW') {
      if (!newTitle.trim()) {
        setErrorMsg('신규 대회명을 입력해 주세요.');
        setMerging(false);
        return;
      }
      const now = new Date().toISOString();
      const sorted = [...extractedEntries].sort((a, b) => a.totalScore - b.totalScore);
      sorted.forEach((e, idx) => {
        e.rank = idx > 0 && e.totalScore === sorted[idx - 1].totalScore ? sorted[idx - 1].rank : idx + 1;
      });
      const rec: HostTournamentRecord = {
        id: `ht_ocr_${Date.now()}`,
        hostSlug,
        editionLabel: newEdition.trim() || '공식 대회',
        title: newTitle.trim(),
        heldAt: now.slice(0, 10),
        courseName: newCourseName.trim() || '파크골프장',
        totalParticipants: sorted.length,
        winnerName: sorted[0]?.playerName || '미정',
        winnerScore: sorted[0]?.totalScore || 0,
        sourceType: 'PHOTO_OCR',
        hasDetailedEntries: true,
        entries: sorted,
        createdAt: now,
        updatedAt: now,
      };
      const res = await upsertHostTournament(hostSlug, pin, rec);
      setMerging(false);
      if (!res.ok || !res.tournament || !res.host) {
        setErrorMsg(res.message || '저장에 실패했습니다.');
        return;
      }
      onMerged(res.tournament, res.host);
      onClose();
      return;
    }

    const res = await mergeHostStaffEntries(
      hostSlug,
      targetTournamentId,
      pin,
      extractedEntries,
      staffName.trim() || '현장 스태프'
    );
    setMerging(false);
    if (!res.ok || !res.tournament || !res.host) {
      setErrorMsg(res.message || '실시간 순위 합산에 실패했습니다.');
      return;
    }
    onMerged(res.tournament, res.host);
    onClose();
  };

  return (
    <div
      data-testid="modal-host-photo-scoring"
      onClick={onClose}
      className="fixed inset-0 z-[110] bg-black/75 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 animate-fadeIn"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-3xl w-full max-w-lg shadow-2xl border border-stone-200 overflow-hidden flex flex-col max-h-[92vh]"
      >
        <div className="bg-indigo-900 text-white px-3.5 py-3 flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-black cursor-pointer shrink-0"
          >
            ← 이전
          </button>
          <h4 className="font-black text-sm truncate">📸 AI 사진 판독 · 스태프 공동 합산</h4>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs overflow-y-auto">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="font-black text-stone-700 block mb-1">합산할 대상 대회</label>
              <select
                value={targetTournamentId}
                onChange={(e) => setTargetTournamentId(e.target.value)}
                className="w-full px-2.5 py-2 bg-stone-50 border border-stone-300 rounded-xl font-black text-stone-900"
              >
                {tournaments.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.editionLabel} · {t.title} ({t.totalParticipants}명)
                  </option>
                ))}
                <option value="NEW">+ 새 대회로 바로 만들기</option>
              </select>
            </div>
            <div>
              <label className="font-black text-stone-700 block mb-1">채점 스태프 이름</label>
              <input
                type="text"
                value={staffName}
                onChange={(e) => setStaffName(e.target.value)}
                placeholder="예: 1조 담당 김대리"
                className="w-full px-2.5 py-2 bg-stone-50 border border-stone-300 rounded-xl font-black text-stone-900"
              />
            </div>
          </div>

          {targetTournamentId === 'NEW' && (
            <div className="grid grid-cols-3 gap-2 bg-indigo-50 p-2.5 rounded-2xl border border-indigo-200">
              <input
                type="text"
                value={newEdition}
                onChange={(e) => setNewEdition(e.target.value)}
                placeholder="제1회"
                className="px-2 py-1.5 bg-white border border-indigo-300 rounded-lg font-black"
              />
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="대회명 입력 *"
                className="col-span-2 px-2 py-1.5 bg-white border border-indigo-300 rounded-lg font-black"
              />
              <input
                type="text"
                value={newCourseName}
                onChange={(e) => setNewCourseName(e.target.value)}
                placeholder="구장명 (예: 구미 해평)"
                className="col-span-3 px-2 py-1.5 bg-white border border-indigo-300 rounded-lg font-bold"
              />
            </div>
          )}

          <input
            ref={photoRef}
            type="file"
            accept="image/*"
            multiple
            capture="environment"
            onChange={handlePhotoSelected}
            className="hidden"
          />
          <button
            type="button"
            disabled={ocrBusy}
            onClick={() => photoRef.current?.click()}
            className="w-full py-3.5 px-4 rounded-2xl bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 text-white font-black text-sm flex items-center justify-center gap-2 cursor-pointer shadow-sm"
          >
            <Camera className="w-4 h-4" />
            <span>{ocrBusy ? 'AI 스코어카드 판독 중...' : '📸 스코어카드 사진 촬영 / 여러 장 올리기'}</span>
          </button>

          {statusMsg && (
            <p className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-950 font-bold text-center">
              {statusMsg}
            </p>
          )}

          {extractedEntries.length > 0 && (
            <div className="space-y-1.5 bg-stone-50 p-3 rounded-2xl border border-stone-200 max-h-48 overflow-y-auto">
              <div className="font-black text-stone-900">판독된 선수 ({extractedEntries.length}명)</div>
              {extractedEntries.map((ent, i) => (
                <div key={ent.id || i} className="flex items-center justify-between bg-white px-2.5 py-1.5 rounded-xl border border-stone-200">
                  <span className="font-bold text-stone-800">
                    {ent.groupNumber} · {ent.playerName}
                  </span>
                  <strong className="font-mono font-black text-emerald-800">{ent.totalScore}타</strong>
                </div>
              ))}
            </div>
          )}

          {errorMsg && (
            <p className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold text-center">
              {errorMsg}
            </p>
          )}

          <button
            type="button"
            disabled={merging || extractedEntries.length === 0}
            onClick={handleMergeSubmit}
            className="w-full py-3.5 rounded-2xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-black text-sm shadow-md cursor-pointer"
          >
            {merging ? '실시간 순위 합산 중...' : `🚀 실시간 순위표에 합산 전송 (${extractedEntries.length}명)`}
          </button>
        </div>
      </div>
    </div>
  );
}

// =========================================================================
// 4. 3단계: 과거 대회 요약 수기 등록 팝업 (예전 기록 보존용)
// =========================================================================
export function HostManualArchiveModal({
  isOpen,
  hostSlug,
  pin,
  onClose,
  onSaved,
}: {
  isOpen: boolean;
  hostSlug: string;
  pin: string;
  onClose: () => void;
  onSaved: (tournament: HostTournamentRecord, host: TournamentHostBrand) => void;
}) {
  const [editionLabel, setEditionLabel] = useState('제0회');
  const [title, setTitle] = useState('');
  const [heldAt, setHeldAt] = useState(new Date().toISOString().slice(0, 10));
  const [courseName, setCourseName] = useState('');
  const [totalParticipants, setTotalParticipants] = useState('500');
  const [winnerName, setWinnerName] = useState('');
  const [winnerScore, setWinnerScore] = useState('54');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
  }, [isOpen]);

  useBackHandler(isOpen, onClose);
  if (!isOpen) return null;

  const handleSubmit = async () => {
    if (!title.trim()) {
      setErrorMsg('대회명을 입력해 주세요.');
      return;
    }
    setSaving(true);
    setErrorMsg('');
    const now = new Date().toISOString();
    const record: HostTournamentRecord = {
      id: `ht_manual_${Date.now()}`,
      hostSlug,
      editionLabel: editionLabel.trim() || '과거 대회',
      title: title.trim(),
      heldAt: heldAt || now.slice(0, 10),
      courseName: courseName.trim() || '파크골프장',
      totalParticipants: Math.max(0, parseInt(totalParticipants.replace(/\D/g, ''), 10) || 0),
      winnerName: winnerName.trim() || '미정',
      winnerScore: Math.max(0, parseInt(winnerScore.replace(/\D/g, ''), 10) || 0),
      sourceType: 'MANUAL',
      youtubeUrl: youtubeUrl.trim() || undefined,
      notes: notes.trim() || undefined,
      hasDetailedEntries: false,
      entries: [],
      createdAt: now,
      updatedAt: now,
    };

    const res = await upsertHostTournament(hostSlug, pin, record);
    setSaving(false);
    if (!res.ok || !res.tournament || !res.host) {
      setErrorMsg(res.message || '저장에 실패했습니다.');
      return;
    }
    onSaved(res.tournament, res.host);
    onClose();
  };

  return (
    <div
      data-testid="modal-host-manual-archive"
      onClick={onClose}
      className="fixed inset-0 z-[110] bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 animate-fadeIn"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-3xl w-full max-w-md shadow-2xl border border-stone-200 overflow-hidden flex flex-col max-h-[92vh]"
      >
        <div className="bg-stone-900 text-white px-3.5 py-3 flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-black cursor-pointer shrink-0"
          >
            ← 이전
          </button>
          <h4 className="font-black text-sm truncate">📝 과거 대회 요약 연대기 등록</h4>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs overflow-y-auto">
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="font-black text-stone-700 block mb-1">회차</label>
              <input
                type="text"
                data-testid="input-manual-edition"
                value={editionLabel}
                onChange={(e) => setEditionLabel(e.target.value)}
                placeholder="예: 제0회"
                className="w-full px-2.5 py-2 bg-stone-50 border border-stone-300 rounded-xl font-black"
              />
            </div>
            <div className="col-span-2">
              <label className="font-black text-stone-700 block mb-1">대회명 *</label>
              <input
                type="text"
                data-testid="input-manual-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="예: 2025 첫 구독자 친선대회"
                className="w-full px-2.5 py-2 bg-stone-50 border border-stone-300 rounded-xl font-black"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="font-black text-stone-700 block mb-1">개최일</label>
              <input
                type="date"
                data-testid="input-manual-date"
                value={heldAt}
                onChange={(e) => setHeldAt(e.target.value)}
                className="w-full px-2.5 py-2 bg-stone-50 border border-stone-300 rounded-xl font-mono font-black"
              />
            </div>
            <div>
              <label className="font-black text-stone-700 block mb-1">구장명</label>
              <input
                type="text"
                data-testid="input-manual-course"
                value={courseName}
                onChange={(e) => setCourseName(e.target.value)}
                placeholder="예: 양평 파크골프장"
                className="w-full px-2.5 py-2 bg-stone-50 border border-stone-300 rounded-xl font-black"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="font-black text-stone-700 block mb-1">참가 인원(명)</label>
              <input
                type="number"
                data-testid="input-manual-count"
                value={totalParticipants}
                onChange={(e) => setTotalParticipants(e.target.value)}
                className="w-full px-2.5 py-2 bg-stone-50 border border-stone-300 rounded-xl font-mono font-black"
              />
            </div>
            <div>
              <label className="font-black text-stone-700 block mb-1">우승자</label>
              <input
                type="text"
                data-testid="input-manual-winner"
                value={winnerName}
                onChange={(e) => setWinnerName(e.target.value)}
                placeholder="예: 홍길동"
                className="w-full px-2.5 py-2 bg-stone-50 border border-stone-300 rounded-xl font-black"
              />
            </div>
            <div>
              <label className="font-black text-stone-700 block mb-1">우승 타수</label>
              <input
                type="number"
                data-testid="input-manual-score"
                value={winnerScore}
                onChange={(e) => setWinnerScore(e.target.value)}
                className="w-full px-2.5 py-2 bg-stone-50 border border-stone-300 rounded-xl font-mono font-black"
              />
            </div>
          </div>

          <div>
            <label className="font-black text-stone-700 block mb-1">유튜브 하이라이트 영상 링크</label>
            <input
              type="url"
              value={youtubeUrl}
              onChange={(e) => setYoutubeUrl(e.target.value)}
              placeholder="https://youtube.com/..."
              className="w-full px-2.5 py-2 bg-stone-50 border border-stone-300 rounded-xl font-bold"
            />
          </div>

          <div>
            <label className="font-black text-stone-700 block mb-1">비고 · 주요 기록 메모</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="예: 상금 300만원, 홀인원 2명 탄생"
              className="w-full px-2.5 py-2 bg-stone-50 border border-stone-300 rounded-xl font-bold"
            />
          </div>

          {errorMsg && (
            <p className="p-2 rounded-xl bg-rose-50 text-rose-700 font-bold text-center">{errorMsg}</p>
          )}

          <button
            type="button"
            disabled={saving}
            data-testid="btn-submit-manual-tournament"
            onClick={handleSubmit}
            className="w-full py-3 rounded-2xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-black text-sm cursor-pointer"
          >
            {saving ? '등록 중...' : '✓ 과거 대회 연대기에 저장'}
          </button>
        </div>
      </div>
    </div>
  );
}

// =========================================================================
// 5. 브랜드 · 스폰서 배너 · 케파 등급 설정 팝업 (주최자 전용)
// =========================================================================
export function HostBrandSettingsModal({
  isOpen,
  brand,
  ownerPin,
  onClose,
  onUpdated,
}: {
  isOpen: boolean;
  brand: TournamentHostBrand;
  ownerPin: string;
  onClose: () => void;
  onUpdated: (nextBrand: TournamentHostBrand) => void;
}) {
  const [brandName, setBrandName] = useState(brand.brandName);
  const [subtitle, setSubtitle] = useState(brand.subtitle || '');
  const [youtubeUrl, setYoutubeUrl] = useState(brand.youtubeUrl || '');
  const [themeColor, setThemeColor] = useState<HostThemeColor>(brand.themeColor || 'emerald');
  const [planTier, setPlanTier] = useState<HostPlanTier>(brand.planTier || 'FREE');
  const [sponsors, setSponsors] = useState<HostSponsorBanner[]>(brand.sponsors || []);
  const [newSponsorName, setNewSponsorName] = useState('');
  const [newSponsorBadge, setNewSponsorBadge] = useState('공식 협찬');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setBrandName(brand.brandName);
    setSubtitle(brand.subtitle || '');
    setYoutubeUrl(brand.youtubeUrl || '');
    setThemeColor(brand.themeColor || 'emerald');
    setPlanTier(brand.planTier || 'FREE');
    setSponsors(brand.sponsors || []);
  }, [isOpen, brand]);

  useBackHandler(isOpen, onClose);
  if (!isOpen) return null;

  const handleSave = async () => {
    setSaving(true);
    const res = await updateHostBrand(brand.slug, ownerPin, {
      brandName,
      subtitle,
      youtubeUrl,
      themeColor,
      planTier,
      sponsors,
    });
    setSaving(false);
    if (res.ok && res.host) {
      onUpdated(res.host);
      onClose();
    }
  };

  return (
    <div
      data-testid="modal-host-brand-settings"
      onClick={onClose}
      className="fixed inset-0 z-[110] bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 animate-fadeIn"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-3xl w-full max-w-md shadow-2xl border border-stone-200 overflow-hidden flex flex-col max-h-[92vh]"
      >
        <div className="bg-emerald-950 text-white px-3.5 py-3 flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-black cursor-pointer shrink-0"
          >
            ← 이전
          </button>
          <h4 className="font-black text-sm truncate">🎨 브랜드 · 스폰서 배너 · 요금제 설정</h4>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs overflow-y-auto">
          <div>
            <label className="font-black text-stone-700 block mb-1">주최자 브랜드명</label>
            <input
              type="text"
              value={brandName}
              onChange={(e) => setBrandName(e.target.value)}
              className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl font-black"
            />
          </div>
          <div>
            <label className="font-black text-stone-700 block mb-1">소개글</label>
            <input
              type="text"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl font-bold"
            />
          </div>
          <div>
            <label className="font-black text-stone-700 block mb-1">유튜브 채널 링크</label>
            <input
              type="url"
              value={youtubeUrl}
              onChange={(e) => setYoutubeUrl(e.target.value)}
              className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl font-bold"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="font-black text-stone-700 block mb-1">테마 색상</label>
              <select
                value={themeColor}
                onChange={(e) => setThemeColor(e.target.value as HostThemeColor)}
                className="w-full px-2.5 py-2 bg-stone-50 border border-stone-300 rounded-xl font-black"
              >
                <option value="emerald">에메랄드 그린</option>
                <option value="navy">딥 네이비</option>
                <option value="amber">챔피언 골드</option>
                <option value="rose">레드 프리미엄</option>
              </select>
            </div>
            <div>
              <label className="font-black text-stone-700 block mb-1">수용 케파 등급</label>
              <select
                value={planTier}
                onChange={(e) => setPlanTier(e.target.value as HostPlanTier)}
                className="w-full px-2.5 py-2 bg-stone-50 border border-stone-300 rounded-xl font-black"
              >
                <option value="FREE">스타터 (100명)</option>
                <option value="EVENT_PASS">대형 패스 (5,000명)</option>
                <option value="HOST_PRO">연간 브랜드 Pro</option>
              </select>
            </div>
          </div>

          {/* 협찬사(스폰서) 배너 관리 */}
          <div className="p-3 rounded-2xl bg-amber-50/75 border border-amber-200 space-y-2">
            <span className="font-black text-amber-950 block">🤝 협찬사(스폰서) 배너 노출</span>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={newSponsorName}
                onChange={(e) => setNewSponsorName(e.target.value)}
                placeholder="협찬사명 (예: OO파크골프)"
                className="flex-1 px-2.5 py-1.5 bg-white border border-amber-300 rounded-lg font-bold"
              />
              <button
                type="button"
                onClick={() => {
                  const nm = newSponsorName.trim();
                  if (!nm) return;
                  setSponsors((prev) => [
                    ...prev,
                    { id: `sp_${Date.now()}`, name: nm, badgeText: newSponsorBadge.trim() || '공식 협찬' },
                  ]);
                  setNewSponsorName('');
                }}
                className="px-2.5 py-1.5 rounded-lg bg-amber-500 text-stone-950 font-black cursor-pointer shrink-0"
              >
                + 추가
              </button>
            </div>
            {sponsors.map((sp) => (
              <div key={sp.id} className="flex items-center justify-between bg-white px-2.5 py-1.5 rounded-lg border border-amber-200">
                <span className="font-bold text-stone-800">
                  [{sp.badgeText || '협찬'}] {sp.name}
                </span>
                <button
                  type="button"
                  onClick={() => setSponsors((prev) => prev.filter((x) => x.id !== sp.id))}
                  className="text-rose-600 font-black cursor-pointer"
                >
                  삭제
                </button>
              </div>
            ))}
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="w-full py-3 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white font-black text-sm cursor-pointer"
          >
            {saving ? '저장 중...' : '✓ 브랜드 설정 저장'}
          </button>
        </div>
      </div>
    </div>
  );
}
