'use client';

import React from 'react';
import Link from 'next/link';
import { Clock, ArrowRight, Tag, ArrowLeft, ChevronRight } from 'lucide-react';
import { PARK_GOLF_GUIDES } from '@/data/parkGolfGuides';
import { useTranslation } from '@/lib/i18n/LanguageContext';
import { useSportMode } from '@/lib/sportMode';
import { GolfOfficialRulesView } from '@/components/GolfRulesModal';
import { PageBackButton } from '@/components/PageBackButton';

interface JaGuideMeta {
  category: string;
  readTime: string;
  title: string;
  summary: string;
  author: string;
}

const JA_GUIDE_META: Record<string, JaGuideMeta> = {
  'rules-and-game-sequence': {
    category: 'ルール/進行',
    readTime: '約6分',
    title: '1. パークゴルフ基本ルールと競技進行手順',
    summary: 'ティーインググラウンドのオナー決定から遠球優先の原則、4人1組ラウンドの基本進行フローをわかりやすく整理しました。',
    author: 'PARKY APP ルール分析チーム',
  },
  'stroke-counting-and-handicap': {
    category: 'スコア/ハンディ',
    readTime: '約6分',
    title: '2. スコアの数え方とハンディキャップ適用法',
    summary: 'パー(Par)基準の数え方とバーディ・ボギー用語、新ペリア方式の算出と実戦スコアカード記入法を解説します。',
    author: 'PARKY APP 電算センター',
  },
  'ob-and-water-hazard-penalties': {
    category: '罰打/救済',
    readTime: '約7分',
    title: '3. OB・ウォーターハザード状況別の罰打処理基準',
    summary: '白線上のセーフ判定、2罰打ドロップ（プレース）手順、カジュアルウォーターの無罰救済まで正確にまとめました。',
    author: 'PARKY APP ルール研究所',
  },
  'club-selection-standards': {
    category: '用具/クラブ',
    readTime: '約6分',
    title: '4. 公認パークゴルフクラブの選び方（長さ・重さ・素材）',
    summary: '86cm・600g公認規格からヘッド木材（柿の木 vs メープル）、カーボンシャフトの弾性選びまで詳しく紹介します。',
    author: 'PARKY APP 用具検証チーム',
  },
  'ball-pieces-distance-comparison': {
    category: '用具/ボール',
    readTime: '約5分',
    title: '5. パークゴルフボール（3ピース/4ピース）特性と飛距離比較',
    summary: '直径60mm・重さ80〜95g公認球のピース構造によるラン(転がり)と直進性の違いを比較解説します。',
    author: 'PARKY APP 開発チーム',
  },
  'beginner-tee-shot-address-grip': {
    category: 'スイング/姿勢',
    readTime: '約6分',
    title: '6. 初心者のための正しいティーショット・アドレスとグリップ',
    summary: 'オーバーラッピンググリップの密着感、前傾角の維持、ティーアップ整列の基本フォームをステップ別に案内します。',
    author: 'PARKY APP ティーチングラボ',
  },
  'running-approach-distance-control': {
    category: 'ショートゲーム',
    readTime: '約6分',
    title: '7. スコアを縮める正確なランニングアプローチ距離感トレーニング',
    summary: 'キャリー3：ラン7の黄金比率と振り幅時計文字盤を使った距離コントロール練習法を公開します。',
    author: 'PARKY APP コース分析チーム',
  },
  'putting-green-reading-stroke': {
    category: 'パッティング',
    readTime: '約5分',
    title: '8. パッティングラインの読み方と安定したストロークの秘訣',
    summary: '直径200mm大型カップ攻略法、3段階の傾斜チェックと肩の振り子ストロークのコツを解説します。',
    author: 'PARKY APP ルール研究チーム',
  },
  'safety-rules-and-etiquette': {
    category: 'マナー/安全',
    readTime: '約5分',
    title: '9. コース内の安全ルールと同伴者への配慮マナー',
    summary: '前方安全距離の確保、スイング半径の注意、ディボット修復や迅速なホールアウトマナーを整理しました。',
    author: 'PARKY APP 運営チーム',
  },
  'seasonal-grass-management-strategy': {
    category: 'コース/季節',
    readTime: '約6分',
    title: '10. 季節別（春夏芝 vs 秋冬休眠芝）フィールド攻略のコツ',
    summary: '成長期の抵抗が強い芝と冬場の転がりやすい枯芝に合わせたクラブ振り幅と転がし戦略をまとめました。',
    author: 'PARKY APP 芝コンディションラボ',
  },
};

export function GuideHubClient() {
  const { isJapanese } = useTranslation();
  const [sportMode] = useSportMode();

  if (sportMode === 'GOLF') {
    return <GolfOfficialRulesView />;
  }

  return (
    <div className="min-h-screen bg-stone-100 text-stone-800 p-4 pb-20">
      <div className="max-w-2xl mx-auto space-y-4">
        {/* 상단 네비게이션 */}
        <div className="flex items-center justify-between pt-2">
          <PageBackButton
            fallbackHref="/"
            className="flex items-center gap-1.5 text-xs font-bold text-stone-600 hover:text-emerald-700 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            {isJapanese ? '前の画面に戻る' : '이전 화면으로'}
          </PageBackButton>
          <span className="text-[11px] font-bold text-stone-500">
            ParkGolf Official Knowledge Hub
          </span>
        </div>

        {/* 한 줄짜리 공식 협회 경기 규칙 바로가기 탭 */}
        <Link
          href="/rules/official"
          className="flex items-center justify-between gap-2 bg-gradient-to-r from-emerald-800 via-teal-800 to-emerald-900 hover:from-emerald-700 hover:to-emerald-800 text-white px-4 py-3.5 rounded-2xl shadow-md border border-emerald-600/60 transition active:scale-[0.99] group"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-base leading-none shrink-0">📜</span>
            <span className="text-xs sm:text-sm font-black tracking-tight truncate">
              {isJapanese
                ? '(公社)日本パークゴルフ協会 公式競技規則'
                : '(사)대한파크골프협회 공식 경기 규칙'}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0 text-[11px] font-black text-amber-300">
            <span>{isJapanese ? '原文を見る' : '원문 보기'}</span>
            <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition" />
          </div>
        </Link>

        {/* 10편 칼럼 리스트 */}
        <div className="space-y-3 pt-1">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-sm font-black text-stone-900 flex items-center gap-1.5">
              <span>📚</span>
              <span>{isJapanese ? '専門ガイド一覧 (10選)' : '전체 가이드 목록 (10선)'}</span>
            </h2>
            <span className="text-[11px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
              {isJapanese ? '公式コラム' : '전문가 칼럼'}
            </span>
          </div>

          <div className="space-y-3">
            {PARK_GOLF_GUIDES.map((guide) => {
              const ja = isJapanese ? JA_GUIDE_META[guide.slug] : undefined;
              return (
                <article
                  key={guide.slug}
                  className="bg-white rounded-3xl p-5 shadow-xs border border-stone-200 hover:border-emerald-600 transition group hover:shadow-md"
                >
                  <Link href={`/guide/${guide.slug}`} className="block space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10.5px] font-black bg-emerald-50 text-emerald-800 px-2.5 py-0.5 rounded-full border border-emerald-200 inline-flex items-center gap-1">
                        <Tag className="w-3 h-3" />
                        {ja ? ja.category : guide.category}
                      </span>
                      <span className="text-[11px] font-bold text-stone-400 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {ja ? ja.readTime : guide.readTime}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-sm sm:text-base font-black text-stone-900 group-hover:text-emerald-700 transition leading-snug">
                        {ja ? ja.title : guide.title}
                      </h3>
                      <p className="text-xs text-stone-500 line-clamp-2 mt-1.5 leading-relaxed font-medium">
                        {ja ? ja.summary : guide.summary}
                      </p>
                    </div>

                    <div className="pt-2 border-t border-stone-100 flex items-center justify-between text-xs text-stone-500">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-stone-700">
                          {ja ? ja.author : guide.author}
                        </span>
                        <span className="text-[11px] text-stone-400">· {guide.publishedAt}</span>
                      </div>
                      <span className="text-xs font-black text-emerald-700 group-hover:translate-x-0.5 transition flex items-center gap-0.5 shrink-0">
                        {isJapanese ? 'コラムを読む' : '칼럼 읽기'} <ArrowRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </Link>
                </article>
              );
            })}
          </div>
        </div>

        {/* 하단 배너: 룰 솔로몬 바로가기 단독 */}
        <div className="bg-amber-50 border-2 border-amber-300 rounded-3xl p-5 space-y-2">
          <div className="flex items-center gap-2">
            <span className="text-lg">💡</span>
            <h4 className="font-black text-sm text-amber-950">
              {isJapanese
                ? 'ラウンド中のリアルタイムルール判定が必要ですか？'
                : '필드 라운드 중 실시간 룰 판정이 필요하신가요?'}
            </h4>
          </div>
          <p className="text-xs text-amber-900 leading-relaxed font-medium">
            {isJapanese ? (
              <>
                同伴者との見解の違いやOB判定、ハザード救済などの疑問は{' '}
                <strong>PARKY APP AIルールソロモン</strong> で1秒で確認できます。
              </>
            ) : (
              <>
                동반자와의 실랑이나 OB 판정, 해저드 구제 등 현장 분쟁은{' '}
                <strong>파키 앱 (PARKY APP) AI 룰 솔로몬</strong>을 통해 1초 만에 공인 판정 기준을 확인하실 수 있습니다.
              </>
            )}
          </p>
          <div className="pt-2 flex items-center gap-2 flex-wrap">
            <Link
              href="/rules"
              className="py-2 px-3.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-black shadow-xs transition"
            >
              {isJapanese ? '⚖️ AIルールソロモンへ' : '⚖️ 룰 솔로몬 바로가기'}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
