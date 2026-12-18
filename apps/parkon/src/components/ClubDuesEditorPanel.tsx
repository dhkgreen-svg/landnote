'use client';

import React, { useEffect, useState } from 'react';
import { ParkGolfClub } from '@/types/club';
import { ClubStorage } from '@/lib/clubStorage';

export type DuesEditorTabType = 'JOIN_FEE' | 'ANNUAL' | 'MONTHLY' | 'SPECIAL';

export interface ClubDuesEditorPanelProps {
  club: ParkGolfClub;
  memberRole: string;
  memberCustomRoleName: string;
  duesDraft: Record<string, { paid: boolean; amount: number }>;
  onChangeDraft: (next: Record<string, { paid: boolean; amount: number }>) => void;
  initialTab?: DuesEditorTabType;
}

export function ClubDuesEditorPanel({
  club,
  memberRole,
  memberCustomRoleName,
  duesDraft,
  onChangeDraft,
  initialTab,
}: ClubDuesEditorPanelProps) {
  const policy = ClubStorage.getClubDuesPolicy(club);
  const currentYear = new Date().getFullYear();

  const visibleTabs: DuesEditorTabType[] = [
    ...(policy.useJoinFee ? (['JOIN_FEE'] as DuesEditorTabType[]) : []),
    ...(policy.useAnnualDues ? (['ANNUAL'] as DuesEditorTabType[]) : []),
    ...(policy.useMonthlyDues ? (['MONTHLY'] as DuesEditorTabType[]) : []),
    'SPECIAL',
  ];

  const resolvedInitialTab: DuesEditorTabType =
    initialTab && visibleTabs.includes(initialTab) ? initialTab : visibleTabs[0];

  const [activeTab, setActiveTab] = useState<DuesEditorTabType>(resolvedInitialTab);
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);

  useEffect(() => {
    if (!visibleTabs.includes(activeTab)) {
      setActiveTab(visibleTabs[0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [policy.useJoinFee, policy.useAnnualDues, policy.useMonthlyDues]);

  const defaultJoinFeeAmt = typeof club.joinFeeAmount === 'number' ? club.joinFeeAmount : 30000;
  const defaultAnnualAmt = ClubStorage.getSuggestedMemberDuesAmount(
    club,
    { role: memberRole, customRoleName: memberCustomRoleName },
    `ANNUAL-${selectedYear}`
  );
  const defaultMonthlyAmt =
    typeof club.defaultMonthlyDuesAmount === 'number' ? club.defaultMonthlyDuesAmount : 20000;
  const [monthlyUnitInput, setMonthlyUnitInput] = useState<string>(String(defaultMonthlyAmt));

  const annualKey = `ANNUAL-${selectedYear}`;
  const specialKey = `SPECIAL-${selectedYear}`;
  const suggestedSpecialAmt = ClubStorage.getSuggestedMemberDuesAmount(
    club,
    { role: memberRole, customRoleName: memberCustomRoleName },
    specialKey
  );

  const joinEntry = duesDraft.JOIN_FEE || { paid: false, amount: defaultJoinFeeAmt };
  const annualEntry =
    duesDraft[annualKey] ||
    (selectedYear === currentYear ? duesDraft.ANNUAL : undefined) || {
      paid: false,
      amount: defaultAnnualAmt,
    };
  const specialEntry = duesDraft[specialKey] || { paid: false, amount: suggestedSpecialAmt };
  const effectiveSpecialAmt =
    duesDraft[specialKey] !== undefined ? duesDraft[specialKey].amount : suggestedSpecialAmt;

  const yearMonthKeys = Array.from({ length: 12 }, (_, idx) => {
    const mm = String(idx + 1).padStart(2, '0');
    return `${selectedYear}-${mm}`;
  });
  const paidMonthsCount = yearMonthKeys.filter((k) => Boolean(duesDraft[k]?.paid)).length;
  const paidMonthsTotalAmt = yearMonthKeys.reduce(
    (sum, k) => sum + (duesDraft[k]?.paid ? Math.max(0, duesDraft[k].amount || 0) : 0),
    0
  );

  const getRoleDisplayLabel = (): string => {
    const custom = memberCustomRoleName.trim();
    if (custom) return custom;
    switch (memberRole) {
      case 'PRESIDENT':
        return '회장';
      case 'MANAGER':
        return '총무';
      case 'PRESIDENT_MANAGER':
        return '회장 겸 총무';
      case 'VICE_PRESIDENT':
        return '부회장';
      case 'AUDITOR':
        return '감사';
      case 'DIRECTOR':
        return '이사';
      case 'CAPTAIN':
        return '경기위원장';
      case 'ASSISTANT_MANAGER':
        return '총무 대행';
      default:
        return '일반회원';
    }
  };

  const setEntry = (key: string, paid: boolean, amount: number) => {
    onChangeDraft({
      ...duesDraft,
      [key]: {
        paid,
        amount: Math.max(0, Math.round(amount || 0)),
      },
    });
  };

  const parsedMonthlyUnit = Math.max(
    0,
    parseInt((monthlyUnitInput || '').replace(/\D/g, ''), 10) || 0
  );

  return (
    <div
      data-testid="club-dues-editor-panel"
      className="bg-amber-50/75 p-3 rounded-2xl border border-amber-200 space-y-2.5 text-xs"
    >
      {/* 헤더 + 연도 선택기 */}
      <div className="flex items-center justify-between gap-2">
        <span className="font-black text-amber-950">💰 회비 납부 · 금액</span>
        {activeTab !== 'JOIN_FEE' && (
          <div className="inline-flex items-center gap-1 bg-white border border-amber-300 rounded-lg px-1.5 py-0.5">
            <button
              type="button"
              data-testid="btn-dues-year-prev"
              onClick={() => setSelectedYear((y) => y - 1)}
              className="px-1 text-stone-600 hover:text-stone-950 font-black cursor-pointer"
              title="이전 연도"
            >
              ◀
            </button>
            <span className="font-black text-[11px] text-stone-900 min-w-[46px] text-center">
              {selectedYear}년
            </span>
            <button
              type="button"
              data-testid="btn-dues-year-next"
              onClick={() => setSelectedYear((y) => y + 1)}
              className="px-1 text-stone-600 hover:text-stone-950 font-black cursor-pointer"
              title="다음 연도"
            >
              ▶
            </button>
          </div>
        )}
      </div>

      {/* 활성 회비 정책 탭 (입회비 / 연회비 / 월회비 / 특별회비) */}
      <div
        className={`grid gap-1.5 ${
          visibleTabs.length === 4
            ? 'grid-cols-4'
            : visibleTabs.length === 3
            ? 'grid-cols-3'
            : visibleTabs.length === 2
            ? 'grid-cols-2'
            : 'grid-cols-1'
        }`}
      >
        {policy.useJoinFee && (
          <button
            type="button"
            data-testid="tab-dues-join-fee"
            onClick={() => setActiveTab('JOIN_FEE')}
            className={`py-2 px-1 rounded-xl font-black text-[10.5px] border cursor-pointer transition flex items-center justify-center gap-1 ${
              activeTab === 'JOIN_FEE'
                ? 'bg-emerald-800 text-white border-emerald-900 shadow-xs'
                : 'bg-white text-stone-700 border-amber-200 hover:bg-amber-100/60'
            }`}
          >
            <span>🎟️ 입회비</span>
            {joinEntry.paid && <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />}
          </button>
        )}

        {policy.useAnnualDues && (
          <button
            type="button"
            data-testid="tab-dues-annual"
            onClick={() => setActiveTab('ANNUAL')}
            className={`py-2 px-1 rounded-xl font-black text-[10.5px] border cursor-pointer transition flex items-center justify-center gap-1 ${
              activeTab === 'ANNUAL'
                ? 'bg-emerald-800 text-white border-emerald-900 shadow-xs'
                : 'bg-white text-stone-700 border-amber-200 hover:bg-amber-100/60'
            }`}
          >
            <span>📅 연회비</span>
            {annualEntry.paid && <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />}
          </button>
        )}

        {policy.useMonthlyDues && (
          <button
            type="button"
            data-testid="tab-dues-monthly"
            onClick={() => setActiveTab('MONTHLY')}
            className={`py-2 px-1 rounded-xl font-black text-[10.5px] border cursor-pointer transition flex items-center justify-center gap-1 ${
              activeTab === 'MONTHLY'
                ? 'bg-emerald-800 text-white border-emerald-900 shadow-xs'
                : 'bg-white text-stone-700 border-amber-200 hover:bg-amber-100/60'
            }`}
          >
            <span>🗓️ 월회비</span>
            <span
              className={`text-[9.5px] px-1 py-0.2 rounded-full font-black ${
                activeTab === 'MONTHLY'
                  ? 'bg-white/20 text-white'
                  : paidMonthsCount > 0
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-stone-100 text-stone-500'
              }`}
            >
              {paidMonthsCount}/12
            </span>
          </button>
        )}

        <button
          type="button"
          data-testid="tab-dues-special"
          onClick={() => setActiveTab('SPECIAL')}
          className={`py-2 px-1 rounded-xl font-black text-[10.5px] border cursor-pointer transition flex items-center justify-center gap-1 ${
            activeTab === 'SPECIAL'
              ? 'bg-emerald-800 text-white border-emerald-900 shadow-xs'
              : 'bg-white text-stone-700 border-amber-200 hover:bg-amber-100/60'
          }`}
        >
          <span>⭐ 특별</span>
          {specialEntry.paid && <span className="w-2 h-2 rounded-full bg-amber-300 shrink-0" />}
        </button>
      </div>

      {/* 탭 0: 🎟️ 입회비 (최초 1회 · 평생 1번 납부 시 완료 유지) */}
      {activeTab === 'JOIN_FEE' && policy.useJoinFee && (
        <div className="space-y-2.5 pt-1">
          <div className="px-2.5 py-1.5 rounded-xl bg-white border border-emerald-200 text-[11px] font-bold text-stone-700">
            🎟️ 최초 1회 입회비 — 한 번 완납하면 다음 해에도 다시 부과되지 않습니다.
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              data-testid="btn-join-fee-paid"
              onClick={() => setEntry('JOIN_FEE', true, joinEntry.amount)}
              className={`py-2 rounded-xl font-black text-xs border cursor-pointer transition ${
                joinEntry.paid
                  ? 'bg-emerald-700 text-white border-emerald-800 shadow-2xs'
                  : 'bg-white text-stone-600 border-stone-300 hover:bg-emerald-50'
              }`}
            >
              ✅ 입회비 납부 완료 (1회)
            </button>
            <button
              type="button"
              data-testid="btn-join-fee-unpaid"
              onClick={() => setEntry('JOIN_FEE', false, joinEntry.amount)}
              className={`py-2 rounded-xl font-black text-xs border cursor-pointer transition ${
                !joinEntry.paid
                  ? 'bg-rose-600 text-white border-rose-700 shadow-2xs'
                  : 'bg-white text-stone-600 border-stone-300 hover:bg-rose-50'
              }`}
            >
              ⏳ 미납
            </button>
          </div>
          <div>
            <label className="text-[11px] font-black text-amber-900 block mb-1">
              입회비 금액 (원) — 클럽 기준 {defaultJoinFeeAmt.toLocaleString()}원
            </label>
            <input
              type="text"
              inputMode="numeric"
              data-testid="input-join-fee-amount"
              value={joinEntry.amount ? joinEntry.amount.toLocaleString() : ''}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, '').slice(0, 9);
                setEntry('JOIN_FEE', joinEntry.paid, Number(digits || 0));
              }}
              placeholder="예: 30,000"
              className="w-full px-3 py-2 bg-white border-2 border-amber-300 rounded-xl text-sm font-mono font-black text-stone-900 focus:border-emerald-600 focus:outline-hidden"
            />
            <div className="flex items-center gap-1 flex-wrap mt-1.5">
              {[10000, 20000, 30000, 50000, 100000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setEntry('JOIN_FEE', true, preset)}
                  className="px-2 py-0.5 rounded-lg bg-white hover:bg-amber-100 border border-amber-300 text-[10px] font-black text-amber-950 cursor-pointer transition"
                >
                  {preset / 10000}만
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 탭 1: 📅 연회비 (연도별 1회 자동 갱신) */}
      {activeTab === 'ANNUAL' && policy.useAnnualDues && (
        <div className="space-y-2.5 pt-1">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              data-testid="btn-manage-dues-paid"
              onClick={() => setEntry(annualKey, true, annualEntry.amount)}
              className={`py-2 rounded-xl font-black text-xs border cursor-pointer transition ${
                annualEntry.paid
                  ? 'bg-emerald-700 text-white border-emerald-800 shadow-2xs'
                  : 'bg-white text-stone-600 border-stone-300 hover:bg-emerald-50'
              }`}
            >
              ✅ {selectedYear}년 납부 완료
            </button>
            <button
              type="button"
              data-testid="btn-manage-dues-unpaid"
              onClick={() => setEntry(annualKey, false, annualEntry.amount)}
              className={`py-2 rounded-xl font-black text-xs border cursor-pointer transition ${
                !annualEntry.paid
                  ? 'bg-rose-600 text-white border-rose-700 shadow-2xs'
                  : 'bg-white text-stone-600 border-stone-300 hover:bg-rose-50'
              }`}
            >
              ⏳ 미납
            </button>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] font-black text-amber-900">
                {selectedYear}년 연회비 (원) — 기준 {defaultAnnualAmt.toLocaleString()}원
              </label>
              {annualEntry.amount !== defaultAnnualAmt && (
                <button
                  type="button"
                  onClick={() => setEntry(annualKey, annualEntry.paid, defaultAnnualAmt)}
                  className="text-[10px] font-black text-emerald-700 hover:underline cursor-pointer"
                >
                  기준액 적용
                </button>
              )}
            </div>
            <input
              type="text"
              inputMode="numeric"
              data-testid="input-manage-dues-amount"
              value={annualEntry.amount ? annualEntry.amount.toLocaleString() : ''}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, '').slice(0, 9);
                setEntry(annualKey, annualEntry.paid, Number(digits || 0));
              }}
              placeholder="금액 입력 (예: 50,000)"
              className="w-full px-3 py-2 bg-white border-2 border-amber-300 rounded-xl text-sm font-mono font-black text-stone-900 focus:border-emerald-600 focus:outline-hidden"
            />
            <div className="flex items-center gap-1 flex-wrap mt-1.5">
              {[30000, 50000, 100000, 150000, 200000, 300000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setEntry(annualKey, true, preset)}
                  className="px-2 py-0.5 rounded-lg bg-white hover:bg-amber-100 border border-amber-300 text-[10px] font-black text-amber-950 cursor-pointer transition"
                >
                  {preset >= 10000 ? `${preset / 10000}만` : preset.toLocaleString()}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 탭 2: 🗓️ 월회비 (1~12월 달력형 납부 체크판) */}
      {activeTab === 'MONTHLY' && policy.useMonthlyDues && (
        <div className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-black text-stone-800">
              {selectedYear}년 월별 납부:{' '}
              <strong className="text-emerald-700">{paidMonthsCount}개월 납부</strong>
              {paidMonthsTotalAmt > 0 && (
                <span className="text-stone-600 ml-1">
                  (+{paidMonthsTotalAmt.toLocaleString()}원)
                </span>
              )}
            </span>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                data-testid="btn-monthly-pay-all"
                onClick={() => {
                  const next = { ...duesDraft };
                  yearMonthKeys.forEach((k) => {
                    const prevAmt = next[k]?.amount;
                    next[k] = {
                      paid: true,
                      amount:
                        typeof prevAmt === 'number' && prevAmt > 0 ? prevAmt : parsedMonthlyUnit,
                    };
                  });
                  onChangeDraft(next);
                }}
                className="px-2 py-0.5 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-900 font-black text-[10px] cursor-pointer"
              >
                전체 납부
              </button>
              <button
                type="button"
                data-testid="btn-monthly-clear-all"
                onClick={() => {
                  const next = { ...duesDraft };
                  yearMonthKeys.forEach((k) => {
                    const prevAmt = next[k]?.amount;
                    next[k] = {
                      paid: false,
                      amount:
                        typeof prevAmt === 'number' && prevAmt > 0 ? prevAmt : parsedMonthlyUnit,
                    };
                  });
                  onChangeDraft(next);
                }}
                className="px-2 py-0.5 rounded-lg bg-stone-200 hover:bg-stone-300 text-stone-700 font-black text-[10px] cursor-pointer"
              >
                전체 해제
              </button>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-1.5" data-testid="monthly-dues-grid">
            {yearMonthKeys.map((ymKey, idx) => {
              const monthNum = idx + 1;
              const rec = duesDraft[ymKey];
              const isPaid = Boolean(rec?.paid);
              return (
                <button
                  key={ymKey}
                  type="button"
                  data-testid={`btn-month-dues-${ymKey}`}
                  onClick={() => {
                    const targetAmt =
                      isPaid
                        ? rec?.amount ?? parsedMonthlyUnit
                        : rec?.amount && rec.amount > 0
                        ? rec.amount
                        : parsedMonthlyUnit;
                    setEntry(ymKey, !isPaid, targetAmt);
                  }}
                  className={`py-2 px-1 rounded-xl border font-black text-[11px] cursor-pointer transition flex flex-col items-center justify-center leading-tight ${
                    isPaid
                      ? 'bg-emerald-700 text-white border-emerald-800 shadow-2xs'
                      : 'bg-white text-stone-600 border-stone-300 hover:border-emerald-400 hover:bg-emerald-50/50'
                  }`}
                >
                  <span>{isPaid ? `✅ ${monthNum}월` : `${monthNum}월`}</span>
                  {isPaid && rec?.amount !== undefined && rec.amount !== parsedMonthlyUnit && (
                    <span className="text-[9px] text-emerald-100 font-bold">
                      {rec.amount >= 10000
                        ? `${(rec.amount / 10000).toFixed(rec.amount % 10000 === 0 ? 0 : 1)}만`
                        : `${rec.amount.toLocaleString()}`}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 pt-1">
            <label className="text-[11px] font-black text-amber-950 shrink-0">
              월회비 기준 (원):
            </label>
            <input
              type="text"
              inputMode="numeric"
              data-testid="input-monthly-unit-amount"
              value={parsedMonthlyUnit ? parsedMonthlyUnit.toLocaleString() : ''}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, '').slice(0, 8);
                setMonthlyUnitInput(digits);
              }}
              placeholder="20,000"
              className="flex-1 px-2.5 py-1.5 bg-white border border-amber-300 rounded-xl text-xs font-mono font-black text-stone-900 focus:border-emerald-600 focus:outline-hidden"
            />
            {[10000, 20000, 30000].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setMonthlyUnitInput(String(preset))}
                className="px-2 py-1 rounded-lg bg-white hover:bg-amber-100 border border-amber-300 text-[10px] font-black text-amber-950 cursor-pointer shrink-0"
              >
                {preset / 10000}만
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 탭 3: ⭐ 특별회비 (자율 납부 · 미납 판정 제외 · 직책별 기준 자동 연동) */}
      {activeTab === 'SPECIAL' && (
        <div className="space-y-2.5 pt-1">
          <div className="px-2.5 py-2 rounded-xl bg-white border border-amber-300 flex items-center justify-between gap-2">
            <div className="text-[11px] font-bold text-stone-700">
              🎖️ <strong className="text-stone-900">{getRoleDisplayLabel()}</strong> 기준액:{' '}
              <strong className="text-emerald-700 font-mono">
                {suggestedSpecialAmt.toLocaleString()}원
              </strong>
              <span className="ml-1.5 text-[10px] text-stone-500 font-medium">
                (자율 · 미납 제외)
              </span>
            </div>
            {effectiveSpecialAmt !== suggestedSpecialAmt && (
              <button
                type="button"
                onClick={() => setEntry(specialKey, specialEntry.paid, suggestedSpecialAmt)}
                className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-950 cursor-pointer shrink-0"
              >
                기준액 적용
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              data-testid="btn-special-dues-paid"
              onClick={() => setEntry(specialKey, true, effectiveSpecialAmt)}
              className={`py-2 rounded-xl font-black text-xs border cursor-pointer transition ${
                specialEntry.paid
                  ? 'bg-emerald-700 text-white border-emerald-800 shadow-2xs'
                  : 'bg-white text-stone-600 border-stone-300 hover:bg-emerald-50'
              }`}
            >
              ✅ 납부 완료
            </button>
            <button
              type="button"
              data-testid="btn-special-dues-unpaid"
              onClick={() => setEntry(specialKey, false, effectiveSpecialAmt)}
              className={`py-2 rounded-xl font-black text-xs border cursor-pointer transition ${
                !specialEntry.paid
                  ? 'bg-stone-700 text-white border-stone-800 shadow-2xs'
                  : 'bg-white text-stone-600 border-stone-300 hover:bg-stone-100'
              }`}
            >
              해당 없음
            </button>
          </div>

          <div>
            <label className="text-[11px] font-black text-amber-900 block mb-1">
              {selectedYear}년 특별회비 금액 (원) — 직책별 자동 제안 · 자유 수정
            </label>
            <input
              type="text"
              inputMode="numeric"
              data-testid="input-special-dues-amount"
              value={effectiveSpecialAmt ? effectiveSpecialAmt.toLocaleString() : ''}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, '').slice(0, 9);
                setEntry(specialKey, specialEntry.paid, Number(digits || 0));
              }}
              placeholder="금액 입력 (예: 100,000)"
              className="w-full px-3 py-2 bg-white border-2 border-amber-300 rounded-xl text-sm font-mono font-black text-stone-900 focus:border-emerald-600 focus:outline-hidden"
            />
            <div className="flex items-center gap-1 flex-wrap mt-1.5">
              {[50000, 100000, 200000, 300000, 500000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setEntry(specialKey, true, preset)}
                  className="px-2 py-0.5 rounded-lg bg-white hover:bg-amber-100 border border-amber-300 text-[10px] font-black text-amber-950 cursor-pointer transition"
                >
                  {preset / 10000}만
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
