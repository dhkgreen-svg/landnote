'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ExternalLink, FileDown, Search } from 'lucide-react';
import { KPGA_OFFICIAL_VERBATIM, NPGA_OFFICIAL_VERBATIM } from '@/data/officialRulebookVerbatim';
import { useTranslation } from '@/lib/i18n/LanguageContext';
import { PageBackButton } from '@/components/PageBackButton';

export default function OfficialRulebookPage() {
  const { isJapanese } = useTranslation();
  const [docLang, setDocLang] = useState<'kpga' | 'npga'>(isJapanese ? 'npga' : 'kpga');
  const [fontSize, setFontSize] = useState<'normal' | 'large' | 'xlarge'>('large');
  const [query, setQuery] = useState('');

  useEffect(() => {
    setDocLang(isJapanese ? 'npga' : 'kpga');
  }, [isJapanese]);

  const isJpDoc = docLang === 'npga';
  const doc = isJpDoc ? NPGA_OFFICIAL_VERBATIM : KPGA_OFFICIAL_VERBATIM;

  const trimmedQuery = query.trim().toLowerCase();
  const visibleLines = trimmedQuery
    ? doc.lines.filter((line) => line.toLowerCase().includes(trimmedQuery))
    : doc.lines;

  const textSizeClass =
    fontSize === 'xlarge'
      ? 'text-base leading-relaxed'
      : fontSize === 'large'
      ? 'text-sm leading-relaxed'
      : 'text-xs leading-relaxed';

  const classifyLine = (line: string) => {
    if (/^(제\d+장|부칙\s*1\.|부\s*록|附\s*則)/.test(line)) return 'chapter';
    if (line.includes(' → ')) return 'tableRow';
    if (/^(제\d+조|第\d+条|\d+\.\s)/.test(line)) return 'article';
    return 'body';
  };

  const getPenaltyBadgeClass = (verdict: string) => {
    if (verdict.includes('무벌타') || verdict.includes('가산안함') || verdict.includes('추가 벌타없음') || verdict.includes('구제가능') || verdict === '가능') {
      return 'bg-emerald-50 text-emerald-800 border-emerald-300';
    }
    if (verdict.includes('실격')) {
      return 'bg-rose-100 text-rose-900 border-rose-400';
    }
    if (verdict.includes('벌타') || verdict.includes('위반') || verdict.includes('가산') || verdict.includes('불가')) {
      return 'bg-amber-50 text-amber-900 border-amber-300';
    }
    return 'bg-stone-100 text-stone-800 border-stone-300';
  };

  return (
    <div className="min-h-screen bg-stone-100 text-stone-900 pb-20">
      <div className="max-w-2xl mx-auto p-4 space-y-4">
        {/* 상단 네비게이션 */}
        <div className="flex items-center justify-between pt-1">
          <PageBackButton
            fallbackHref="/rules"
            className="flex items-center gap-1.5 text-xs font-black text-stone-700 hover:text-emerald-700 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            {isJpDoc ? '前の画面に戻る' : '이전 화면으로 돌아가기'}
          </PageBackButton>

          <div className="flex items-center gap-1 bg-white border border-stone-200 rounded-xl p-0.5 shadow-xs">
            <button
              type="button"
              onClick={() => setDocLang('kpga')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition cursor-pointer ${
                docLang === 'kpga'
                  ? 'bg-emerald-700 text-white'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              🇰🇷 대한파크골프협회
            </button>
            <button
              type="button"
              onClick={() => setDocLang('npga')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition cursor-pointer ${
                docLang === 'npga'
                  ? 'bg-emerald-700 text-white'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              🇯🇵 日本パークゴルフ協会
            </button>
          </div>
        </div>

        {/* 공식 문서 헤더 */}
        <div className="bg-white rounded-3xl border-2 border-emerald-700 shadow-sm p-5 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="inline-block text-[10px] font-black bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-full">
                {isJpDoc ? '公式競技規則 原文全文' : '공식 경기규칙 원문 전문'}
              </span>
              <h1 className="text-lg sm:text-xl font-black text-stone-950 mt-1.5 leading-snug">
                {doc.organization} {doc.title}
              </h1>
              <p className="text-xs font-bold text-stone-500 mt-0.5">{doc.revision}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-100">
            <div className="flex items-center gap-2 flex-wrap">
              <a
                href={doc.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-black text-emerald-700 hover:text-emerald-900 bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 rounded-xl transition"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                {isJpDoc ? 'NPGA公式サイト原文' : '협회 공식 원문 페이지'}
              </a>
              {'attachmentUrl' in doc && (
                <a
                  href={doc.attachmentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-black text-stone-700 hover:text-stone-950 bg-stone-100 border border-stone-200 px-2.5 py-1.5 rounded-xl transition"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  원문 HWP 다운로드
                </a>
              )}
              {'jireiPdfUrl' in doc && (
                <a
                  href={doc.jireiPdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-black text-stone-700 hover:text-stone-950 bg-stone-100 border border-stone-200 px-2.5 py-1.5 rounded-xl transition"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  ルール事例集 PDF
                </a>
              )}
            </div>

            {/* 글자 크기 */}
            <div className="flex items-center gap-1 bg-stone-100 rounded-xl p-0.5 border border-stone-200">
              {(['normal', 'large', 'xlarge'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setFontSize(mode)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-black transition cursor-pointer ${
                    fontSize === mode
                      ? 'bg-stone-900 text-white'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {mode === 'normal'
                    ? isJpDoc
                      ? '標準'
                      : '보통'
                    : mode === 'large'
                    ? isJpDoc
                      ? '大'
                      : '크게'
                    : isJpDoc
                    ? '特大'
                    : '아주크게'}
                </button>
              ))}
            </div>
          </div>

          {/* 조문 검색 */}
          <div className="relative">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                isJpDoc
                  ? '条文検索 (例: 第1条, OB, ティー, 2打)...'
                  : '조문 검색 (예: 제33조, OB, 티샷, 벌타)...'
              }
              className="w-full pl-9 pr-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs font-semibold text-stone-900 focus:outline-none focus:border-emerald-600"
            />
          </div>
        </div>

        {/* 원문 본문 */}
        <article className="bg-white rounded-3xl border border-stone-200 shadow-xs p-5 sm:p-6 space-y-2">
          {visibleLines.length === 0 ? (
            <p className="text-center text-xs font-bold text-stone-400 py-8">
              {isJpDoc ? '該当する条文が見つかりません。' : '검색어와 일치하는 조문이 없습니다.'}
            </p>
          ) : (
            visibleLines.map((line, idx) => {
              const kind = classifyLine(line);
              if (kind === 'chapter') {
                return (
                  <h2
                    key={idx}
                    className="pt-4 pb-1.5 mt-3 border-b-2 border-emerald-700 text-base sm:text-lg font-black text-emerald-900"
                  >
                    {line}
                  </h2>
                );
              }
              if (kind === 'tableRow') {
                const [situation, verdict] = line.split(' → ');
                return (
                  <div
                    key={idx}
                    className="flex items-start justify-between gap-2.5 py-1.5 px-2.5 rounded-xl bg-stone-50/80 border border-stone-200/70"
                  >
                    <span className={`text-stone-800 font-medium break-keep ${textSizeClass}`}>
                      {situation}
                    </span>
                    <span
                      className={`shrink-0 px-2 py-0.5 rounded-lg border text-[11px] font-black whitespace-nowrap ${getPenaltyBadgeClass(
                        verdict
                      )}`}
                    >
                      {verdict}
                    </span>
                  </div>
                );
              }
              if (kind === 'article') {
                return (
                  <p
                    key={idx}
                    className={`pt-2 font-black text-stone-950 ${textSizeClass}`}
                  >
                    {line}
                  </p>
                );
              }
              return (
                <p
                  key={idx}
                  className={`text-stone-800 font-medium break-keep ${textSizeClass}`}
                >
                  {line}
                </p>
              );
            })
          )}
        </article>
      </div>
    </div>
  );
}
