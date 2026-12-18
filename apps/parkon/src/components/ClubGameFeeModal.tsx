'use client';

import React, { useEffect, useState } from 'react';
import { Check, Coins, Users, X } from 'lucide-react';
import { ParkGolfClub } from '@/types/club';
import { ClubStorage } from '@/lib/clubStorage';
import { useBackHandler } from '@/lib/backNavigation';

export interface ClubGameFeeModalProps {
  isOpen: boolean;
  onClose: () => void;
  club: ParkGolfClub;
  gameId: string;
  gameTitle: string;
  gameDate: string;
  playerNames: string[];
  initialFeePerPlayer?: number;
  initialPaidNames?: string[];
  onSaved?: (res: { club: ParkGolfClub; totalCollected: number; paidCount: number }) => void;
}

export function ClubGameFeeModal({
  isOpen,
  onClose,
  club,
  gameId,
  gameTitle,
  gameDate,
  playerNames,
  initialFeePerPlayer,
  initialPaidNames,
  onSaved,
}: ClubGameFeeModalProps) {
  const uniquePlayers = Array.from(
    new Set(
      (playerNames || [])
        .map((n) => String(n || '').replace(/\(본인\)|\(게스트\)|\[게스트\]/g, '').trim())
        .filter(Boolean)
    )
  );

  const defaultFee =
    typeof initialFeePerPlayer === 'number' && initialFeePerPlayer >= 0
      ? initialFeePerPlayer
      : typeof club.defaultGameEntryFee === 'number'
      ? club.defaultGameEntryFee
      : 10000;

  const [feeInput, setFeeInput] = useState<string>(String(defaultFee));
  const [paidSet, setPaidSet] = useState<Set<string>>(new Set(initialPaidNames || []));

  useEffect(() => {
    if (isOpen) {
      const resolvedFee =
        typeof initialFeePerPlayer === 'number' && initialFeePerPlayer >= 0
          ? initialFeePerPlayer
          : typeof club.defaultGameEntryFee === 'number'
          ? club.defaultGameEntryFee
          : 10000;
      setFeeInput(String(resolvedFee));
      setPaidSet(
        new Set(
          (initialPaidNames || [])
            .map((n) => String(n || '').replace(/\(본인\)|\(게스트\)|\[게스트\]/g, '').trim())
            .filter(Boolean)
        )
      );
    }
  }, [isOpen, gameId, initialFeePerPlayer, initialPaidNames, club.defaultGameEntryFee]);

  useBackHandler(isOpen, onClose);

  if (!isOpen) return null;

  const feePerPlayer = Math.max(0, parseInt((feeInput || '').replace(/\D/g, ''), 10) || 0);
  const paidNamesList = uniquePlayers.filter((n) => paidSet.has(n));
  const totalCollected = paidNamesList.length * feePerPlayer;

  const togglePlayer = (name: string) => {
    setPaidSet((prev) => {
      const next = new Set(prev);
      if (next.has(name)) {
        next.delete(name);
      } else {
        next.add(name);
      }
      return next;
    });
  };

  const handleSave = () => {
    const res = ClubStorage.upsertGameEntryFeeToAccounting(club.id, {
      gameId,
      gameTitle,
      gameDate,
      feePerPlayer,
      paidPlayerNames: paidNamesList,
    });
    if (res) {
      onSaved?.({
        club: res.club,
        totalCollected: res.totalCollected,
        paidCount: paidNamesList.length,
      });
    }
    onClose();
  };

  return (
    <div
      data-testid="modal-club-game-fee"
      onClick={onClose}
      className="fixed inset-0 z-[135] bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fadeIn"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-3xl w-full max-w-md shadow-2xl border-2 border-sky-600 overflow-hidden flex flex-col max-h-[88vh]"
      >
        {/* 헤더 */}
        <div className="px-4 py-3 bg-gradient-to-r from-sky-900 via-sky-800 to-indigo-900 text-white flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-black cursor-pointer shrink-0"
          >
            ← 이전
          </button>
          <div className="min-w-0 flex-1 text-center">
            <h4 className="font-black text-sm truncate flex items-center justify-center gap-1">
              <Coins className="w-4 h-4 text-amber-300 shrink-0" />
              <span>게임 참가비 수납 체크</span>
            </h4>
            <p className="text-[11px] text-sky-200 font-bold truncate">
              {gameTitle} · {gameDate}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-xs cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 본문 */}
        <div className="p-4 space-y-3 overflow-y-auto flex-1 text-xs">
          {/* 1인 참가비 설정 */}
          <div className="bg-sky-50/80 border border-sky-200 rounded-2xl p-3 space-y-2">
            <label className="font-black text-sky-950 block">1인 게임 참가비 (원)</label>
            <input
              type="text"
              inputMode="numeric"
              data-testid="input-game-fee-per-player"
              value={feePerPlayer ? feePerPlayer.toLocaleString() : ''}
              onChange={(e) => setFeeInput(e.target.value.replace(/\D/g, '').slice(0, 8))}
              placeholder="예: 10,000"
              className="w-full px-3 py-2 bg-white border-2 border-sky-300 rounded-xl text-sm font-mono font-black text-stone-900 focus:border-sky-600 focus:outline-hidden"
            />
            <div className="flex items-center gap-1.5 flex-wrap">
              {[5000, 10000, 15000, 20000, 30000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setFeeInput(String(preset))}
                  className="px-2.5 py-1 rounded-lg bg-white hover:bg-sky-100 border border-sky-300 text-[10.5px] font-black text-sky-950 cursor-pointer"
                >
                  {preset === 5000
                    ? '5천원'
                    : preset === 15000
                    ? '1.5만'
                    : `${preset / 10000}만원`}
                </button>
              ))}
            </div>
          </div>

          {/* 수납 요약 + 일괄 버튼 */}
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl px-3 py-2.5 flex items-center justify-between gap-2 flex-wrap">
            <div className="font-black text-emerald-950 flex items-center gap-1.5">
              <Users className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>
                {uniquePlayers.length}명 중 <strong className="text-emerald-700">{paidNamesList.length}명 입금</strong>
                <span className="ml-1.5 font-mono text-emerald-800">
                  (+{totalCollected.toLocaleString()}원)
                </span>
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                data-testid="btn-game-fee-pay-all"
                onClick={() => setPaidSet(new Set(uniquePlayers))}
                className="px-2 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-black text-[10px] cursor-pointer"
              >
                전원 입금
              </button>
              <button
                type="button"
                data-testid="btn-game-fee-clear-all"
                onClick={() => setPaidSet(new Set())}
                className="px-2 py-1 rounded-lg bg-white hover:bg-stone-100 text-stone-700 border border-stone-300 font-black text-[10px] cursor-pointer"
              >
                전원 해제
              </button>
            </div>
          </div>

          {/* 당일 참가자 입금 체크 리스트 */}
          {uniquePlayers.length === 0 ? (
            <div className="p-6 text-center text-stone-500 font-bold bg-stone-50 rounded-2xl border border-stone-200">
              집계된 참가자가 없습니다.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-1.5 max-h-60 overflow-y-auto pr-0.5">
              {uniquePlayers.map((playerName) => {
                const isPaid = paidSet.has(playerName);
                return (
                  <button
                    key={playerName}
                    type="button"
                    data-testid={`btn-game-fee-player-${playerName}`}
                    onClick={() => togglePlayer(playerName)}
                    className={`px-2.5 py-2 rounded-xl border font-black text-left flex items-center justify-between gap-1.5 cursor-pointer transition ${
                      isPaid
                        ? 'bg-emerald-700 text-white border-emerald-800 shadow-2xs'
                        : 'bg-white text-stone-800 border-stone-200 hover:border-sky-400'
                    }`}
                  >
                    <span className="truncate">{playerName}</span>
                    <span className="text-[10px] shrink-0 flex items-center gap-0.5">
                      {isPaid ? (
                        <>
                          <Check className="w-3 h-3" />
                          <span>입금</span>
                        </>
                      ) : (
                        <span className="text-rose-600">미납</span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <p className="text-[11px] text-stone-500 font-bold">
            💡 저장 즉시 <strong>{club.name}</strong> 회계 관리의 &lsquo;참가비 수입&rsquo; 및 통합 장부에 자동 합산됩니다.
          </p>
        </div>

        {/* 하단 버튼 */}
        <div className="p-3 bg-stone-50 border-t border-stone-200 grid grid-cols-3 gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="py-2.5 rounded-xl bg-stone-200 hover:bg-stone-300 text-stone-800 font-black text-xs cursor-pointer"
          >
            취소
          </button>
          <button
            type="button"
            data-testid="btn-save-game-fee"
            onClick={handleSave}
            className="col-span-2 py-2.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white font-black text-xs cursor-pointer shadow-md"
          >
            ✓ 확인 (회계 장부 반영 · +{totalCollected.toLocaleString()}원)
          </button>
        </div>
      </div>
    </div>
  );
}
