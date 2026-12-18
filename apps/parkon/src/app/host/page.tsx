'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Trophy, Plus, Users, Sparkles, ArrowRight, X, ShieldCheck, Tv } from 'lucide-react';
import { HostPlanTier, HostThemeColor, TournamentHostBrand } from '@/types/host';
import { createHostBrand, listHostBrands } from '@/lib/hostStorage';
import { useBackHandler } from '@/lib/backNavigation';

function suggestSlug(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9가-힣_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
}

export default function HostDirectoryPage() {
  const router = useRouter();
  const [hosts, setHosts] = useState<TournamentHostBrand[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);

  const [brandName, setBrandName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [subtitle, setSubtitle] = useState('');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [themeColor, setThemeColor] = useState<HostThemeColor>('emerald');
  const [planTier, setPlanTier] = useState<HostPlanTier>('FREE');
  const [ownerPin, setOwnerPin] = useState('');
  const [staffPin, setStaffPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useBackHandler(showCreateModal, () => setShowCreateModal(false));

  useEffect(() => {
    let active = true;
    listHostBrands()
      .then((list) => {
        if (active) setHosts(list);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleOpenCreate = () => {
    setBrandName('');
    setSlug('');
    setSlugTouched(false);
    setSubtitle('');
    setYoutubeUrl('');
    setThemeColor('emerald');
    setPlanTier('FREE');
    setOwnerPin('');
    setStaffPin('');
    setErrorMsg('');
    setShowCreateModal(true);
  };

  const handleCreateSubmit = async () => {
    if (brandName.trim().length < 2) {
      setErrorMsg('주최자(채널·브랜드) 이름을 2글자 이상 입력해 주세요.');
      return;
    }
    const finalSlug = (slug || suggestSlug(brandName)).trim();
    if (finalSlug.length < 2) {
      setErrorMsg('전용 사이트 주소(영문·숫자·한글 2글자 이상)를 입력해 주세요.');
      return;
    }
    if (ownerPin.trim().length < 4) {
      setErrorMsg('주최자 관리 PIN 번호 4자리를 입력해 주세요.');
      return;
    }

    setSubmitting(true);
    setErrorMsg('');
    const res = await createHostBrand({
      brandName: brandName.trim(),
      slug: finalSlug,
      subtitle: subtitle.trim() || undefined,
      youtubeUrl: youtubeUrl.trim() || undefined,
      themeColor,
      planTier,
      ownerPin: ownerPin.trim(),
      staffPin: staffPin.trim() || ownerPin.trim(),
    });
    setSubmitting(false);

    if (!res.ok || !res.host) {
      setErrorMsg(res.message || '주최관 개설에 실패했습니다.');
      return;
    }

    setHosts((prev) => [res.host!, ...prev.filter((h) => h.slug !== res.host!.slug)]);
    setShowCreateModal(false);
    router.push(`/host/${encodeURIComponent(res.host.slug)}`);
  };

  return (
    <div className="min-h-screen bg-stone-50 pb-16">
      <div className="max-w-3xl mx-auto px-3.5 py-4 space-y-4">
        {/* 상단 히어로 */}
        <section className="bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-900 text-white rounded-3xl p-5 shadow-lg border border-emerald-500/30 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="px-2.5 py-1 rounded-full bg-amber-400 text-stone-950 font-black text-[11px]">
              🎙️ 유튜버 · 기업 · 협회 전용 단독 사이트
            </span>
            <Link
              href="/club"
              className="text-xs font-bold text-emerald-200 hover:text-white underline"
            >
              ← 클럽 센터로
            </Link>
          </div>
          <h1 className="text-lg sm:text-xl font-black leading-snug">
            내 이름 걸고 여는 공식 대회 홈페이지 & 제1회~N회 연대기
          </h1>
          <p className="text-xs text-emerald-100/90 font-medium leading-relaxed">
            500명 소규모 대회부터 5,000명 전국구 대회까지! 엑셀 일괄 등록, 다중 스태프 AI 사진 판독, 과거 대회 요약까지 한 곳에 쌓아 유튜브 설명란·카톡 공지 링크 1개로 공유하세요.
          </p>
          <button
            type="button"
            data-testid="btn-open-create-host-modal"
            onClick={handleOpenCreate}
            className="w-full py-3.5 px-4 rounded-2xl bg-amber-400 hover:bg-amber-300 text-stone-950 font-black text-sm shadow-md flex items-center justify-center gap-2 cursor-pointer transition active:scale-[0.99]"
          >
            <Plus className="w-4 h-4" />
            <span>내 대회 주최관(단독 사이트) 1분 만에 만들기</span>
          </button>
        </section>

        {/* 3단 케파 & 플랜 안내 카드 */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {[
            {
              tier: '스타터 (무료)',
              cap: '대회당 100명',
              desc: '단독 브랜드 주소 · 연대기 · 엑셀 업로드 · 기본 순위 검색',
              badge: '입문·테스트용',
              style: 'bg-white border-stone-200',
            },
            {
              tier: '대형 대회 패스',
              cap: '500명 ~ 5,000명',
              desc: '스태프 동시 사진 판독 · 10초 Edge 캐시 전광판 · 인증서 PNG · 엑셀 출력',
              badge: '1회 행사 추천',
              style: 'bg-emerald-50/80 border-emerald-300',
            },
            {
              tier: '연간 브랜드 Pro',
              cap: '무제한 회차 누적',
              desc: '제1회~N회 명예의 전당 영구 누적 · 협찬사 배너 · 전용 도메인 연결 지원',
              badge: '유튜버·기업용',
              style: 'bg-amber-50/80 border-amber-300',
            },
          ].map((card) => (
            <div
              key={card.tier}
              className={`rounded-2xl p-3.5 border-2 shadow-2xs space-y-1.5 ${card.style}`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-black text-xs text-stone-900">{card.tier}</span>
                <span className="px-2 py-0.5 rounded-full bg-stone-900 text-white text-[10px] font-black">
                  {card.badge}
                </span>
              </div>
              <div className="text-sm font-black text-emerald-800">{card.cap}</div>
              <p className="text-[11px] text-stone-600 font-semibold leading-snug">{card.desc}</p>
            </div>
          ))}
        </section>

        {/* 개설된 주최자 단독 사이트 목록 */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-black text-stone-900 flex items-center gap-1.5">
              <Trophy className="w-4 h-4 text-amber-600" />
              <span>개설된 대회 주최관 ({hosts.length}곳)</span>
            </h2>
          </div>

          {loading ? (
            <div className="bg-white rounded-2xl p-6 text-center text-xs font-bold text-stone-500 border border-stone-200">
              주최관 목록을 불러오는 중입니다...
            </div>
          ) : hosts.length === 0 ? (
            <div className="bg-white rounded-2xl p-6 text-center space-y-2 border-2 border-dashed border-stone-300">
              <p className="text-xs font-bold text-stone-600">
                아직 개설된 주최관이 없습니다. 위 버튼을 눌러 첫 번째 유튜버·기업 전용 대회 사이트를 만들어 보세요!
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {hosts.map((h) => {
                const totalPeople = (h.tournamentSummaries || []).reduce(
                  (s, t) => s + (Number(t.totalParticipants) || 0),
                  0
                );
                return (
                  <Link
                    key={h.slug}
                    href={`/host/${encodeURIComponent(h.slug)}`}
                    data-testid={`host-directory-card-${h.slug}`}
                    className="block bg-white hover:bg-emerald-50/70 rounded-2xl p-3.5 border-2 border-stone-200 hover:border-emerald-400 shadow-2xs transition"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-11 h-11 rounded-2xl bg-emerald-800 text-amber-300 font-black text-sm flex items-center justify-center shrink-0">
                          {h.logoText || h.brandName.slice(0, 2)}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-black text-sm text-stone-900 truncate">
                              {h.brandName}
                            </span>
                            <span className="px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-900 text-[10px] font-black">
                              {h.tournamentSummaries?.length || 0}회 개최
                            </span>
                          </div>
                          <div className="text-[11px] text-stone-500 font-bold truncate">
                            /host/{h.slug} · 누적 참가 {totalPeople.toLocaleString()}명
                          </div>
                        </div>
                      </div>
                      <span className="px-3 py-1.5 rounded-xl bg-stone-900 text-white text-[11px] font-black flex items-center gap-1 shrink-0">
                        <span>입장</span>
                        <ArrowRight className="w-3 h-3" />
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* MODAL: 내 대회 주최관 개설 팝업 (단계별 팝업 · LIFO 뒤로가기 연동) */}
      {showCreateModal && (
        <div
          data-testid="modal-create-host-brand"
          onClick={() => setShowCreateModal(false)}
          className="fixed inset-0 z-[110] bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl w-full max-w-md shadow-2xl border border-stone-200 overflow-hidden flex flex-col max-h-[92vh]"
          >
            <div className="bg-emerald-900 text-white px-4 py-3 flex items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-2.5 py-1 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-black cursor-pointer shrink-0"
              >
                ← 이전
              </button>
              <h3 className="font-black text-sm truncate">🎙️ 내 대회 주최관 만들기</h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer shrink-0"
                aria-label="닫기"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs overflow-y-auto">
              <div>
                <label className="font-black text-stone-800 block mb-1">
                  주최자(유튜버 채널 · 기업 · 대회 브랜드) 이름 *
                </label>
                <input
                  type="text"
                  data-testid="input-create-host-name"
                  value={brandName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setBrandName(val);
                    if (!slugTouched) setSlug(suggestSlug(val));
                  }}
                  placeholder="예: 김프로TV 파크골프배"
                  className="w-full px-3 py-2.5 bg-stone-50 border-2 border-stone-300 rounded-xl font-black text-stone-900 focus:border-emerald-600 focus:bg-white outline-none"
                />
              </div>

              <div>
                <label className="font-black text-stone-800 block mb-1">
                  단독 사이트 주소 (유튜브 설명란·카톡 공유용) *
                </label>
                <div className="flex items-center bg-stone-100 border-2 border-stone-300 rounded-xl overflow-hidden focus-within:border-emerald-600">
                  <span className="px-2.5 py-2.5 text-[11px] font-mono font-bold text-stone-500 shrink-0">
                    /host/
                  </span>
                  <input
                    type="text"
                    data-testid="input-create-host-slug"
                    value={slug}
                    onChange={(e) => {
                      setSlugTouched(true);
                      setSlug(suggestSlug(e.target.value));
                    }}
                    placeholder="kimpro-tv"
                    className="flex-1 px-2 py-2.5 bg-white font-mono font-black text-stone-900 outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="font-black text-stone-800 block mb-1">한 줄 소개 (선택)</label>
                <input
                  type="text"
                  data-testid="input-create-host-subtitle"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  placeholder="예: 전국 구독자와 함께하는 연례 파크골프 축제"
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl font-bold text-stone-900 focus:border-emerald-600 outline-none"
                />
              </div>

              <div>
                <label className="font-black text-stone-800 block mb-1">유튜브 채널 / 홈페이지 링크 (선택)</label>
                <input
                  type="url"
                  data-testid="input-create-host-youtube"
                  value={youtubeUrl}
                  onChange={(e) => setYoutubeUrl(e.target.value)}
                  placeholder="https://youtube.com/@..."
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl font-bold text-stone-900 focus:border-emerald-600 outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-black text-stone-800 block mb-1">운영 케파 등급</label>
                  <select
                    value={planTier}
                    onChange={(e) => setPlanTier(e.target.value as HostPlanTier)}
                    className="w-full px-2.5 py-2 bg-stone-50 border border-stone-300 rounded-xl font-black text-stone-900"
                  >
                    <option value="FREE">스타터 (100명)</option>
                    <option value="EVENT_PASS">대형 패스 (5,000명)</option>
                    <option value="HOST_PRO">연간 브랜드 Pro</option>
                  </select>
                </div>
                <div>
                  <label className="font-black text-stone-800 block mb-1">사이트 테마 색상</label>
                  <select
                    value={themeColor}
                    onChange={(e) => setThemeColor(e.target.value as HostThemeColor)}
                    className="w-full px-2.5 py-2 bg-stone-50 border border-stone-300 rounded-xl font-black text-stone-900"
                  >
                    <option value="emerald">🌲 에메랄드 그린</option>
                    <option value="navy">🌊 딥 네이비</option>
                    <option value="amber">🏆 챔피언 골드</option>
                    <option value="rose">🔥 레드 프리미엄</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 bg-amber-50/70 p-2.5 rounded-2xl border border-amber-200">
                <div>
                  <label className="font-black text-amber-950 block mb-1">
                    🔑 주최자 PIN (4자리+) *
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={8}
                    data-testid="input-create-host-owner-pin"
                    value={ownerPin}
                    onChange={(e) => setOwnerPin(e.target.value.replace(/\D/g, ''))}
                    placeholder="예: 1234"
                    className="w-full px-2.5 py-2 bg-white border border-amber-300 rounded-xl font-mono font-black text-stone-900 outline-none"
                  />
                </div>
                <div>
                  <label className="font-black text-amber-950 block mb-1">
                    📸 스태프 PIN (공동채점용)
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={8}
                    data-testid="input-create-host-staff-pin"
                    value={staffPin}
                    onChange={(e) => setStaffPin(e.target.value.replace(/\D/g, ''))}
                    placeholder="예: 5678"
                    className="w-full px-2.5 py-2 bg-white border border-amber-300 rounded-xl font-mono font-black text-stone-900 outline-none"
                  />
                </div>
              </div>

              {errorMsg && (
                <p className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold text-center">
                  {errorMsg}
                </p>
              )}

              <button
                type="button"
                disabled={submitting}
                data-testid="btn-submit-create-host"
                onClick={handleCreateSubmit}
                className="w-full py-3.5 rounded-2xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-black text-sm shadow-md cursor-pointer transition"
              >
                {submitting ? '주최관 개설 중...' : '✓ 단독 주최관 개설하고 바로 이동'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
