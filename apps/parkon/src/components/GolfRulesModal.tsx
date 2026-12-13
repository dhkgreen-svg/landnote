'use client';

import React, { useState } from 'react';
import { X, BookOpen, ShieldAlert, Flag } from 'lucide-react';
import { useBackHandler } from '@/lib/backNavigation';

interface GolfRulesModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const GOLF_RULE_SECTIONS_JA = [
  {
    id: 'OB',
    badge: 'OB / 紛失球 · 暫定球',
    title: '白杭 (OB) & 紛失球 · ローカルルール2罰打',
    summary: '暫定球宣言後の打ち直し(1罰打)または特設ティ(前進4打)・ローカルルール適用',
    bullets: [
      'ティーショットがOBまたは紛失の恐れがある場合は、必ず同伴者に「暫定球を打ちます」と宣言してからプレーします。',
      '多くのゴルフ場のローカルルール(特設ティ): 前進4打(1罰打＋距離損失)で進行するか、E-5ローカルルールにより2罰打でフェアウェイへドロップできます。',
    ],
  },
  {
    id: 'PENALTY',
    badge: '赤・黄杭 (ペナルティ)',
    title: 'ウォーターハザード · ペナルティエリア 1罰打救済',
    summary: '球が最後に境界を横切った地点を基準に1罰打で救済',
    bullets: [
      '黄杭(一般ペナルティエリア): ① 元の位置から打ち直し、② 最終交差地点とホールを結ぶ後方線上に無制限ドロップ。',
      '赤杭(ラテラル・ペナルティエリア): 上記2つに加え、③ 最終交差地点からホールに近づかない2クラブ以内にドロップ可能。',
      'ペナルティエリア内でも、ルースインペディメント(落ち葉・小石)の除去やソール(地面にクラブを置くこと)が認められています。',
    ],
  },
  {
    id: 'UNPLAYABLE',
    badge: 'アンプレヤブル (1罰打)',
    title: '打てない球の3つの救済オプション',
    summary: 'ペナルティエリア以外の林・木・ブッシュ内でプレーヤー自身が宣言 (1罰打)',
    bullets: [
      '① 直前にストロークした元の位置に戻って打ち直す (ストロークと距離の救済)',
      '② 球とホールを結ぶ後方線上に距離無制限でドロップ',
      '③ 現在の球の位置からホールに近づかない2クラブ以内にドロップ (バンカー内はバンカー内、2罰打でバンカー外後方線上に可能)',
    ],
  },
  {
    id: 'GREEN_BUNKER',
    badge: 'グリーン · バンカー · OK',
    title: 'グリーン上の修理・バンカー必須ルール',
    summary: 'マーク後のピックアップ、スパイクマーク修理、ピンを挿したままのパット可',
    bullets: [
      'グリーン上ではスパイク跡やボールマークなどほとんどの損傷を修理できます。',
      '旗竿(ピン)を挿したままパットして当たっても無罰です。',
      'パッティング中に偶然自分の球に触れたり同伴者の球に当たっても、ストロークプレーでは無罰で元の位置に戻します。',
      '親睦ラウンドのOK(コンシード): 事前合意に基づきパターグリップ除くシャフト長または1クラブ以内を目安にします。',
    ],
  },
];

export const GOLF_RULE_SECTIONS = [
  {
    id: 'OB',
    badge: 'OB / 분실구 · 잠정구',
    title: '흰 말뚝 (OB) & 분실구 · 로컬룰 2벌타',
    summary: '잠정구 선언 후 재티샷(1벌타) 또는 한국 골프장 로컬룰(전진 특설티/페어웨이 2벌타 드롭)',
    bullets: [
      '티샷이 OB 또는 분실 우려가 있으면 반드시 동반자에게 "잠정구 치겠습니다" 선언 후 플레이합니다.',
      '국내 대다수 골프장 로컬룰: 전진 특설티(OB티)에서 4타째(1벌타+거리손실 포함)로 진행하거나, 나간 지점 페어웨이 2클럽 이내 2벌타 드롭(E-5)을 적용합니다.',
    ],
  },
  {
    id: 'PENALTY',
    badge: '빨간/노란 말뚝 (페널티 구역)',
    title: '워터 해저드 · 페널티 구역 1벌타 구제',
    summary: '볼이 최후로 경계를 넘어간 지점 기준 1벌타 후 구제',
    bullets: [
      '노란색 말뚝(일반 페널티 구역): ① 원래 위치에서 재타, ② 최후 교차 지점과 홀컵을 잇는 후방 선상 무제한 드롭.',
      '빨간색 말뚝(측면 페널티 구역): 위 2가지 + ③ 최후 교차 지점에서 홀에 가깝지 않은 양쪽/측면 2클럽 이내 드롭 가능.',
      '페널티 구역 안에서도 이제 연습 스윙 시 땅·풀을 건드리지 않는 한 루스 임페디먼트(나뭇잎·돌) 제거 및 어드레스 지면 접촉이 허용됩니다.',
    ],
  },
  {
    id: 'UNPLAYABLE',
    badge: '언플레이어블 (1벌타)',
    title: '치기 불가능한 볼 3가지 구제 옵션',
    summary: '페널티 구역 외 숲·나무·덤불 속에서 플레이어가 직접 선언 (1벌타)',
    bullets: [
      '① 직전 스트로크 위치로 돌아가 치기 (스트로크와 거리 구제)',
      '② 볼과 홀컵을 연결한 후방 선상에 거리 제한 없이 드롭',
      '③ 현재 볼 위치에서 홀에 가깝지 않게 2클럽 이내 구역에 드롭 (벙커 내부는 벙커 안 드롭, 2벌타 시 벙커 밖 후방 선상 가능)',
    ],
  },
  {
    id: 'GREEN_BUNKER',
    badge: '그린 · 벙커 · 컨시드',
    title: '그린 위 수리 및 벙커 필수 룰',
    summary: '마크 후 볼 집어올리기, 스파이크 자국 수리, 깃대 꽂고 퍼팅 허용',
    bullets: [
      '그린 위에서는 스파이크 자국·피치마크 등 거의 모든 손상 수리가 가능합니다.',
      '깃대를 꽂은 채 퍼팅해 맞아도 무벌타입니다.',
      '퍼팅 시 우연히 자기 볼을 건드리거나 동반자 볼과 충돌해도 스트로크 플레이에서는 무벌타 후 원위치합니다.',
      '동호회 친선/월례회 컨시드(OK): 통상 퍼터 그립 제외 샤프트 길이 또는 1클럽 이내(사전 합의 기준 준수).',
    ],
  },
];

export function GolfRulesModal({ isOpen, onClose }: GolfRulesModalProps) {
  const [activeTab, setActiveTab] = useState<string>('OB');

  useBackHandler(isOpen, onClose);
  if (!isOpen) return null;

  const current = GOLF_RULE_SECTIONS.find((s) => s.id === activeTab) || GOLF_RULE_SECTIONS[0];

  return (
    <div
      data-testid="golf-rules-modal"
      className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn"
    >
      <div className="bg-slate-950 text-white w-full max-w-lg max-h-[88vh] rounded-t-3xl sm:rounded-3xl border border-teal-500/40 shadow-2xl flex flex-col overflow-hidden">
        <div className="bg-gradient-to-r from-slate-900 via-teal-950 to-slate-900 px-4 py-3.5 border-b border-teal-500/30 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-teal-300" />
            <div>
              <h3 className="text-sm sm:text-base font-black text-white">일반골프 R&amp;A · KGA 핵심 필드 룰</h3>
              <p className="text-[11px] text-teal-200/80 font-bold">필드·스크린 라운드 필수 규정 빠른 확인</p>
            </div>
          </div>
          <button
            type="button"
            data-testid="btn-close-golf-rules"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer"
            aria-label="닫기"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 border-b border-slate-800 grid grid-cols-2 gap-1.5 bg-slate-900/60">
          {GOLF_RULE_SECTIONS.map((sec) => (
            <button
              key={sec.id}
              type="button"
              onClick={() => setActiveTab(sec.id)}
              className={`py-2 px-2.5 rounded-xl text-[11px] font-black border text-left transition cursor-pointer truncate ${
                activeTab === sec.id
                  ? 'bg-teal-500 text-slate-950 border-teal-300 shadow-xs'
                  : 'bg-slate-800/80 text-slate-300 border-slate-700 hover:bg-slate-800'
              }`}
            >
              {sec.badge}
            </button>
          ))}
        </div>

        <div className="p-4 space-y-3 overflow-y-auto flex-1">
          <div className="bg-slate-900 rounded-2xl p-4 border border-teal-500/30 space-y-2.5">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-black text-teal-300 bg-teal-500/15 px-2.5 py-0.5 rounded-full border border-teal-400/30">
              <Flag className="w-3 h-3" />
              <span>{current.badge}</span>
            </div>
            <h4 className="text-base font-black text-white">{current.title}</h4>
            <p className="text-xs font-bold text-amber-300 bg-amber-500/10 border border-amber-400/30 rounded-xl p-2.5">
              💡 {current.summary}
            </p>
            <ul className="space-y-2 pt-1">
              {current.bullets.map((b, i) => (
                <li key={i} className="text-xs text-slate-200 leading-relaxed flex items-start gap-2">
                  <ShieldAlert className="w-3.5 h-3.5 text-teal-400 shrink-0 mt-0.5" />
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="p-3 border-t border-slate-800 bg-slate-900">
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-black text-xs cursor-pointer"
          >
            확인 및 닫기
          </button>
        </div>
      </div>
    </div>
  );
}

export function GolfOfficialRulesView({ onBack, isJapanese = false }: { onBack?: () => void; isJapanese?: boolean }) {
  const [activeTab, setActiveTab] = useState<string>('OB');
  const sections = isJapanese ? GOLF_RULE_SECTIONS_JA : GOLF_RULE_SECTIONS;
  const current = sections.find((s) => s.id === activeTab) || sections[0];

  return (
    <div className="min-h-screen bg-slate-950 text-white p-4 pb-20" data-testid="golf-official-rules-page">
      <div className="max-w-md mx-auto space-y-4">
        <div className="flex items-center justify-between pt-1">
          {onBack ? (
            <button
              type="button"
              onClick={onBack}
              className="text-xs font-black text-teal-300 hover:text-white cursor-pointer"
            >
              {isJapanese ? '← 戻る' : '← 이전으로'}
            </button>
          ) : (
            <a href="/" className="text-xs font-black text-teal-300 hover:text-white">
              {isJapanese ? '← ホームへ' : '← 홈으로'}
            </a>
          )}
          <span className="text-[11px] font-black text-teal-200 bg-teal-500/20 px-2.5 py-0.5 rounded-full border border-teal-400/40">
            {isJapanese ? 'R&A · 日本ゴルフ協会(JGA) 公式ルール' : 'R&A · 대한골프협회(KGA) 공식 규칙'}
          </span>
        </div>

        <div className="bg-gradient-to-br from-slate-900 via-teal-950 to-slate-900 rounded-2xl p-4 border border-teal-500/40 shadow-lg space-y-1">
          <h1 className="text-lg font-black text-white flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-teal-300" />
            <span>{isJapanese ? '一般ゴルフ 公式競技ルール' : '일반골프 협회 공식 경기 규칙'}</span>
          </h1>
          <p className="text-xs text-teal-200/80 font-bold">
            {isJapanese
              ? 'R&A · 日本ゴルフ協会(JGA) 基準 (一般ゴルフモードではパークゴルフルールは表示されません)'
              : 'R&A · 대한골프협회(KGA) 기준 (일반골프 모드에서는 파크골프 규칙이 표시되지 않습니다)'}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {sections.map((sec) => (
            <button
              key={sec.id}
              type="button"
              onClick={() => setActiveTab(sec.id)}
              className={`py-2 px-2.5 rounded-xl text-[11px] font-black border text-left transition cursor-pointer truncate ${
                activeTab === sec.id
                  ? 'bg-teal-500 text-slate-950 border-teal-300 shadow-xs'
                  : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
              }`}
            >
              {sec.badge}
            </button>
          ))}
        </div>

        <div className="bg-slate-900 rounded-2xl p-4 border border-teal-500/30 space-y-3">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-black text-teal-300 bg-teal-500/15 px-2.5 py-0.5 rounded-full border border-teal-400/30">
            <Flag className="w-3 h-3" />
            <span>{current.badge}</span>
          </div>
          <h2 className="text-base font-black text-white">{current.title}</h2>
          <p className="text-xs font-bold text-amber-300 bg-amber-500/10 border border-amber-400/30 rounded-xl p-2.5">
            💡 {current.summary}
          </p>
          <ul className="space-y-2.5 pt-1">
            {current.bullets.map((b, i) => (
              <li key={i} className="text-xs text-slate-200 leading-relaxed flex items-start gap-2">
                <ShieldAlert className="w-3.5 h-3.5 text-teal-400 shrink-0 mt-0.5" />
                <span>{b}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
