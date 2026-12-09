'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, RotateCcw, Volume2 } from 'lucide-react';
import {
  parseKoreanVoiceScoreCommand,
  VoicePlayerRef,
} from '@/lib/voiceScoringParser';
import { requestWakeLock } from '@/lib/storage';

interface GloveVoicePanelProps {
  enabled: boolean;
  onToggle: (next: boolean) => void;
  holeStep: 'TEE_SHOT' | 'SCORING';
  actualHoleNumber: number;
  holeLabel: string;
  currentPar: number;
  isLeader: boolean;
  activePlayers: VoicePlayerRef[];
  countingMode: 'ZERO_BASE' | 'PAR_BASE';
  onUpdatePar: (par: 3 | 4 | 5) => void;
  onConfirmTeeShot: () => void;
  onSetPlayerScore: (playerId: string, actualStrokes: number, addOb?: boolean) => void;
  onNextHole: () => void;
  onFinishRound: () => void;
}

export function GloveVoicePanel({
  enabled,
  onToggle,
  holeStep,
  actualHoleNumber,
  holeLabel,
  currentPar,
  isLeader,
  activePlayers,
  onUpdatePar,
  onConfirmTeeShot,
  onSetPlayerScore,
  onNextHole,
  onFinishRound,
}: GloveVoicePanelProps) {
  const [supported, setSupported] = useState(true);
  const [isListening, setIsListening] = useState(false);
  const [heardText, setHeardText] = useState('');
  const [statusPrompt, setStatusPrompt] = useState('');
  const [promptIndex, setPromptIndex] = useState<number>(0);
  const [isScoringStarted, setIsScoringStarted] = useState(false);
  const [awaitingNextHole, setAwaitingNextHole] = useState(false);
  const enteredScoresRef = useRef<Record<string, number>>({});

  const enabledRef = useRef(enabled);
  const recognitionRef = useRef<any>(null);
  const isSpeakingRef = useRef(false);
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastAnnouncedHoleRef = useRef<string>('');

  // Keep latest props in refs so SpeechRecognition callbacks never read stale closures
  const propsRef = useRef({
    holeStep,
    actualHoleNumber,
    holeLabel,
    currentPar,
    activePlayers,
    promptIndex,
    isScoringStarted,
    awaitingNextHole,
    onUpdatePar,
    onConfirmTeeShot,
    onSetPlayerScore,
    onNextHole,
    onFinishRound,
  });
  propsRef.current = {
    holeStep,
    actualHoleNumber,
    holeLabel,
    currentPar,
    activePlayers,
    promptIndex,
    isScoringStarted,
    awaitingNextHole,
    onUpdatePar,
    onConfirmTeeShot,
    onSetPlayerScore,
    onNextHole,
    onFinishRound,
  };

  useEffect(() => {
    enabledRef.current = enabled;
  }, [enabled]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (!SR) setSupported(false);
    }
  }, []);

  const stopRecognitionNow = () => {
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    try {
      recognitionRef.current?.abort?.();
    } catch {
      // ignore
    }
    setIsListening(false);
  };

  const startRecognitionNow = () => {
    if (!enabledRef.current || isSpeakingRef.current || typeof window === 'undefined') return;
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      setSupported(false);
      return;
    }

    try {
      recognitionRef.current?.abort?.();
    } catch {
      // ignore
    }

    try {
      const rec = new SR();
      rec.lang = 'ko-KR';
      rec.continuous = false; // Android Chrome works most reliably with single-utterance restart
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      let lastInterim = '';
      let handledInSession = false;

      rec.onstart = () => {
        setIsListening(true);
      };

      rec.onresult = (event: any) => {
        let finalStr = '';
        let interimStr = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) {
            finalStr += piece + ' ';
          } else {
            interimStr += piece + ' ';
          }
        }
        const trimmedInterim = interimStr.trim();
        if (trimmedInterim) {
          lastInterim = trimmedInterim;
          setHeardText(trimmedInterim);
          // 안드로이드 크롬에서 isFinal 지연 없이 '입력' / '확인' 즉시 반응
          if (!handledInSession) {
            const p = propsRef.current;
            const isEcho = /몇\s*타입니까|몇\s*타\??$|입력하실\s*때|이동하겠습니다|말씀해\s*주세요|입력하겠습니다/.test(trimmedInterim);
            if (!isEcho) {
              if (!p.isScoringStarted && /(?:타수|다수|다소|타스|타소|파수|가수|하수|스코어)?\s*(?:입력|임력)/.test(trimmedInterim)) {
                handledInSession = true;
                handleTranscript(trimmedInterim);
                return;
              }
              if (p.awaitingNextHole && /^(?:확인|다음\s*홀|맞아|맞아요)$/.test(trimmedInterim)) {
                handledInSession = true;
                handleTranscript(trimmedInterim);
                return;
              }
            }
          }
        }
        if (finalStr.trim() && !handledInSession) {
          handledInSession = true;
          lastInterim = '';
          const cleaned = finalStr.trim();
          setHeardText(cleaned);
          handleTranscript(cleaned);
        }
      };

      rec.onerror = (e: any) => {
        setIsListening(false);
        if (e?.error === 'not-allowed' || e?.error === 'service-not-allowed') {
          setStatusPrompt('마이크 권한을 허용해 주세요.');
          onToggle(false);
        }
      };

      rec.onend = () => {
        setIsListening(false);
        if (!handledInSession && lastInterim) {
          const fallback = lastInterim;
          lastInterim = '';
          handledInSession = true;
          handleTranscript(fallback);
        }
        if (enabledRef.current && !isSpeakingRef.current) {
          restartTimerRef.current = setTimeout(() => {
            startRecognitionNow();
          }, 300);
        }
      };

      recognitionRef.current = rec;
      rec.start();
    } catch {
      setIsListening(false);
      if (enabledRef.current && !isSpeakingRef.current) {
        restartTimerRef.current = setTimeout(() => {
          startRecognitionNow();
        }, 600);
      }
    }
  };

  const toTtsSpokenHole = (text: string) => {
    const courseNames: Record<string, string> = {
      A: '에이',
      B: '비',
      C: '씨',
      D: '디',
    };
    const sinoNums: Record<string, string> = {
      '1': '일',
      '2': '이',
      '3': '삼',
      '4': '사',
      '5': '오',
      '6': '육',
      '7': '칠',
      '8': '팔',
      '9': '구',
    };
    return text.replace(/([A-D])\s*-?\s*([1-9])번/g, (_, c, n) => {
      const cSpoken = courseNames[c] || c;
      const nSpoken = sinoNums[n] || n;
      return `${cSpoken} ${nSpoken}번`;
    });
  };

  const speakAndResume = (message: string) => {
    const cleanMsg = message.replace(/([A-Z])-/g, '$1 ');
    setStatusPrompt(cleanMsg);
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      if (enabledRef.current) startRecognitionNow();
      return;
    }

    isSpeakingRef.current = true;
    stopRecognitionNow();

    try {
      window.speechSynthesis.cancel();
      const spokenMsg = toTtsSpokenHole(cleanMsg);
      const utter = new SpeechSynthesisUtterance(spokenMsg);
      utter.lang = 'ko-KR';
      utter.rate = 1.05;

      let resumed = false;
      const resume = () => {
        if (resumed) return;
        resumed = true;
        isSpeakingRef.current = false;
        if (enabledRef.current) {
          restartTimerRef.current = setTimeout(() => startRecognitionNow(), 350);
        }
      };

      utter.onend = resume;
      utter.onerror = resume;
      window.speechSynthesis.speak(utter);
      // Safety fallback in case Android WebView TTS onend does not fire
      setTimeout(resume, Math.min(4500, Math.max(1800, message.length * 110)));
    } catch {
      isSpeakingRef.current = false;
      if (enabledRef.current) startRecognitionNow();
    }
  };

  const handleTranscript = (text: string) => {
    // 자체 TTS 에코(스피커 되울림) 무시
    if (/몇\s*타입니까|몇\s*타\??$|입력하실\s*때|이동하겠습니다|말씀해\s*주세요|입력하겠습니다/.test(text)) {
      return;
    }

    const p = propsRef.current;
    const cmd = parseKoreanVoiceScoreCommand(text, p.activePlayers, p.currentPar);

    if (cmd.type === 'STOP_VOICE') {
      speakAndResume('장갑 모드를 종료합니다.');
      onToggle(false);
      return;
    }

    if (cmd.type === 'START_SCORE_ENTRY') {
      if (p.holeStep === 'TEE_SHOT') {
        p.onConfirmTeeShot();
      }
      setIsScoringStarted(true);
      setPromptIndex(0);
      setAwaitingNextHole(false);
      enteredScoresRef.current = {};
      const first = p.activePlayers[0];
      speakAndResume(
        first ? `네, 타수 입력하겠습니다. ${first.name}님 몇 타입니까?` : '네, 타수 입력하겠습니다.'
      );
      return;
    }

    if (cmd.type === 'SET_PAR') {
      p.onUpdatePar(cmd.par);
      if (!p.isScoringStarted) {
        speakAndResume(`파${cmd.par}로 변경했습니다. 입력하실 때 '입력' 또는 '타수 입력'이라고 말씀해 주세요.`);
      } else {
        const curPlayer = p.activePlayers[p.promptIndex];
        speakAndResume(
          `파${cmd.par}로 변경했습니다.${curPlayer ? ` ${curPlayer.name}님 몇 타입니까?` : ''}`
        );
      }
      return;
    }

    if (cmd.type === 'CONFIRM_START') {
      if (p.awaitingNextHole) {
        speakAndResume('확인했습니다. 다음 홀로 이동하겠습니다.');
        p.onNextHole();
      } else if (p.holeStep === 'TEE_SHOT') {
        p.onConfirmTeeShot();
        speakAndResume(`${p.holeLabel}입니다. 입력하실 때 '입력' 또는 '타수 입력'이라고 말씀해 주세요.`);
      }
      return;
    }

    if (cmd.type === 'FINISH_ROUND') {
      speakAndResume('수고하셨습니다. 경기를 종료합니다.');
      onToggle(false);
      p.onFinishRound();
      return;
    }

    if (cmd.type === 'NEXT_HOLE') {
      speakAndResume('확인했습니다. 다음 홀로 이동하겠습니다.');
      p.onNextHole();
      return;
    }

    if (cmd.type === 'RETRY_PLAYER') {
      const prevIdx = Math.max(0, p.awaitingNextHole ? p.activePlayers.length - 1 : p.promptIndex - 1);
      setIsScoringStarted(true);
      setAwaitingNextHole(false);
      setPromptIndex(prevIdx);
      const target = p.activePlayers[prevIdx];
      speakAndResume(target ? `다시 말씀해 주세요. ${target.name}님 몇 타입니까?` : '다시 말씀해 주세요.');
      return;
    }

    if (cmd.type === 'NAMED_SCORES') {
      if (p.holeStep === 'TEE_SHOT') p.onConfirmTeeShot();
      setIsScoringStarted(true);
      for (const entry of cmd.entries) {
        p.onSetPlayerScore(entry.playerId, entry.strokes, entry.hasOb);
        enteredScoresRef.current[entry.playerId] = entry.strokes;
      }
      if (cmd.entries.length >= p.activePlayers.length) {
        setAwaitingNextHole(true);
        const readback = p.activePlayers
          .map((pl) => `${pl.name} ${enteredScoresRef.current[pl.id] ?? ''}타`)
          .join(', ');
        speakAndResume(`${readback}입니다. 맞으면 '확인'이라고 말씀해 주세요.`);
      } else {
        const summary = cmd.entries.map((e) => `${e.playerName} ${e.strokes}타`).join(', ');
        const nextIdx = Math.min(p.activePlayers.length - 1, p.promptIndex + cmd.entries.length);
        setPromptIndex(nextIdx);
        const nextP = p.activePlayers[nextIdx];
        speakAndResume(`${summary}.${nextP ? ` ${nextP.name}님 몇 타입니까?` : ''}`);
      }
      return;
    }

    if (cmd.type === 'SINGLE_SCORE') {
      // 아직 "타수 입력" 전이라면 실수 숫자 오인식을 막기 위해 안내만 재확인
      if (!p.isScoringStarted) {
        return;
      }
      if (p.holeStep === 'TEE_SHOT') {
        p.onConfirmTeeShot();
      }
      const curIdx = Math.min(p.promptIndex, Math.max(0, p.activePlayers.length - 1));
      const curPlayer = p.activePlayers[curIdx];
      if (!curPlayer) return;

      p.onSetPlayerScore(curPlayer.id, cmd.strokes, cmd.hasOb);
      enteredScoresRef.current[curPlayer.id] = cmd.strokes;
      const obNote = cmd.hasOb ? ' 오비 포함' : '';
      if (curIdx + 1 < p.activePlayers.length) {
        const nextIdx = curIdx + 1;
        setPromptIndex(nextIdx);
        setAwaitingNextHole(false);
        const nextP = p.activePlayers[nextIdx];
        speakAndResume(`${curPlayer.name} ${cmd.strokes}타${obNote}. ${nextP.name}님 몇 타입니까?`);
      } else {
        setAwaitingNextHole(true);
        const readback = p.activePlayers
          .map((pl) => `${pl.name} ${enteredScoresRef.current[pl.id] ?? ''}타`)
          .join(', ');
        speakAndResume(`${readback}입니다. 맞으면 '확인'이라고 말씀해 주세요.`);
      }
      return;
    }

    if (cmd.type === 'OB_ONLY') {
      const curIdx = Math.min(p.promptIndex, Math.max(0, p.activePlayers.length - 1));
      const curPlayer = p.activePlayers[curIdx];
      speakAndResume(
        curPlayer
          ? `${curPlayer.name}님 오비 포함 총 몇 타인지 숫자로 말씀해 주세요.`
          : '총 몇 타인지 숫자로 말씀해 주세요.'
      );
    }
  };

  // 홀 전환 또는 장갑 모드 ON 시 자동 안내 + 안드로이드 WakeLock 유지
  useEffect(() => {
    if (!enabled) {
      stopRecognitionNow();
      lastAnnouncedHoleRef.current = '';
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
      }
      return;
    }

    requestWakeLock();

    const holeKey = `${actualHoleNumber}`;
    if (lastAnnouncedHoleRef.current !== holeKey) {
      lastAnnouncedHoleRef.current = holeKey;
      setPromptIndex(0);
      setIsScoringStarted(false);
      setAwaitingNextHole(false);
      enteredScoresRef.current = {};
      setHeardText('');
      speakAndResume(`${holeLabel}입니다. 입력하실 때 '입력' 또는 '타수 입력'이라고 말씀해 주세요.`);
    }

    return () => {
      stopRecognitionNow();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, actualHoleNumber]);

  if (!isLeader || !supported) return null;

  if (!enabled) {
    return (
      <button
        type="button"
        data-testid="btn-glove-voice-toggle"
        onClick={() => onToggle(true)}
        className="w-full py-2.5 px-3 rounded-2xl bg-gradient-to-r from-indigo-900 via-purple-900 to-indigo-950 hover:from-indigo-800 hover:to-purple-900 text-white border border-indigo-400/50 shadow-sm flex items-center justify-between gap-2 transition active:scale-[0.99] cursor-pointer"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-7 h-7 rounded-xl bg-amber-400 text-stone-950 flex items-center justify-center shrink-0">
            <Mic className="w-4 h-4 stroke-[2.5]" />
          </span>
          <div className="text-left min-w-0">
            <p className="text-xs font-black leading-tight truncate">
              🎙️ 장갑 모드 켜기 (말로 타수 입력)
            </p>
            <p className="text-[10px] text-indigo-200 font-semibold truncate">
              안드로이드 최적화 · 1번 터치로 9홀까지 말로 진행
            </p>
          </div>
        </div>
        <span className="text-[11px] font-black bg-amber-400 text-stone-950 px-2.5 py-1 rounded-xl shrink-0">
          켜기
        </span>
      </button>
    );
  }

  return (
    <div
      data-testid="glove-voice-active-bar"
      className="w-full rounded-2xl bg-gradient-to-r from-emerald-900 via-teal-900 to-emerald-950 text-white border-2 border-amber-400 shadow-md p-3 space-y-2"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
              isListening
                ? 'bg-rose-500 text-white animate-pulse'
                : 'bg-amber-400 text-stone-950'
            }`}
          >
            {isListening ? <Mic className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </span>
          <div className="min-w-0">
            <p className="text-xs font-black text-amber-300 truncate">
              {isListening
                ? isScoringStarted
                  ? '🎙️ 듣는 중... 숫자(타수)로 말씀하세요'
                  : '🎙️ 대기 중... "입력" 또는 "타수 입력"이라고 말씀하세요'
                : '🔊 음성 안내 중...'}
            </p>
            <p className="text-[11px] font-bold text-white truncate">
              {statusPrompt || '대기 중'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {!isScoringStarted && (
            <button
              type="button"
              onClick={() => handleTranscript('입력')}
              className="px-2 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-stone-950 text-[10px] font-black cursor-pointer"
            >
              입력 시작
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              const prevIdx = Math.max(
                0,
                awaitingNextHole ? activePlayers.length - 1 : promptIndex - 1
              );
              setAwaitingNextHole(false);
              setPromptIndex(prevIdx);
              const target = activePlayers[prevIdx];
              if (target) speakAndResume(`${target.name}님 몇 타?`);
            }}
            className="px-2 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white text-[10px] font-black flex items-center gap-1 cursor-pointer"
            title="이전 선수 다시 입력"
          >
            <RotateCcw className="w-3 h-3" />
            <span>다시</span>
          </button>
          <button
            type="button"
            data-testid="btn-glove-voice-stop"
            onClick={() => onToggle(false)}
            className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-black flex items-center gap-1 cursor-pointer"
          >
            <MicOff className="w-3 h-3" />
            <span>끄기</span>
          </button>
        </div>
      </div>

      {heardText && (
        <div className="bg-black/35 rounded-xl px-2.5 py-1.5 text-[11px] font-bold text-emerald-200 truncate">
          인식됨: &ldquo;{heardText}&rdquo;
        </div>
      )}
    </div>
  );
}
