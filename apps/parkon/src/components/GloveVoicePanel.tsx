'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, RotateCcw, Settings, Volume2, VolumeX, X } from 'lucide-react';
import {
  pickBestVoiceCommand,
  VoiceCommandResult,
  VoicePlayerRef,
} from '@/lib/voiceScoringParser';
import { requestWakeLock } from '@/lib/storage';
import { useBackHandler } from '@/lib/backNavigation';

interface GloveVoicePanelProps {
  enabled: boolean;
  onToggle: (next: boolean) => void;
  isJapanese?: boolean;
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
  touchScoreSignal?: { playerId: string; strokes: number; seq: number } | null;
  onPromptPlayerChange?: (playerId: string | null, awaitingConfirm: boolean) => void;
  suppressIdleOverlay?: boolean;
}

export function formatTtsSpokenHole(text: string, isJapanese = false): string {
  if (isJapanese) return text;
  const courseNames: Record<string, string> = {
    A: '에이',
    B: '비',
    C: '씨',
    D: '디',
    E: '이',
    F: '에프',
    G: '지',
    H: '에이치',
    I: '아이',
    OUT: '아웃',
    IN: '인',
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
    '10': '십',
    '11': '십일',
    '12': '십이',
    '13': '십삼',
    '14': '십사',
    '15': '십오',
    '16': '십육',
    '17': '십칠',
    '18': '십팔',
  };
  return text
    .replace(/\b(OUT|IN)\s*-?\s*(1[0-8]|[1-9])\s*번/g, (_, side, n) => {
      const sideSpoken = courseNames[side] || side;
      const nSpoken = sinoNums[n] || n;
      return `${sideSpoken} ${nSpoken}번`;
    })
    .replace(/\b(OUT|IN)\s+/g, (_, side) => `${courseNames[side] || side} `)
    .replace(/\b([A-I])\s*-?\s*([1-9])\s*번/g, (_, c, n) => {
      const cSpoken = courseNames[c] || c;
      const nSpoken = sinoNums[n] || n;
      return `${cSpoken} ${nSpoken}번`;
    })
    .replace(/(^|[\s(])(1[0-8]|[1-9])\s*번(?=\s*홀)/g, (_, lead, n) => {
      const nSpoken = sinoNums[n] || n;
      return `${lead}${nSpoken}번`;
    });
}

export function GloveVoicePanel({
  enabled,
  onToggle,
  isJapanese = false,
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
  touchScoreSignal,
  onPromptPlayerChange,
  suppressIdleOverlay = false,
}: GloveVoicePanelProps) {
  const [supported, setSupported] = useState(true);
  const [voiceMuted, setVoiceMuted] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      try {
        return localStorage.getItem('parkon_hybrid_voice_muted_v1') === '1';
      } catch {
        return false;
      }
    }
    return false;
  });
  const [showSoundSettingsModal, setShowSoundSettingsModal] = useState<boolean>(false);
  useBackHandler(showSoundSettingsModal, () => setShowSoundSettingsModal(false));

  const voiceMutedRef = useRef(voiceMuted);
  useEffect(() => {
    voiceMutedRef.current = voiceMuted;
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('parkon_hybrid_voice_muted_v1', voiceMuted ? '1' : '0');
        if (voiceMuted && 'speechSynthesis' in window) {
          window.speechSynthesis.cancel();
        }
      } catch {}
    }
  }, [voiceMuted]);

  const [holeAnnounceEnabled] = useState(true);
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
  const suppressRestartRef = useRef(false);
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const speechSafetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const speechSessionIdRef = useRef(0);
  const lastAnnouncedHoleRef = useRef<string>('');
  const prevActiveHoleRef = useRef<number | null>(null);
  const prevPassiveHoleRef = useRef<number | null>(null);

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
    suppressRestartRef.current = true;
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    try {
      recognitionRef.current?.abort?.();
    } catch {
      // ignore
    }
    recognitionRef.current = null;
    setIsListening(false);
  };

  const startRecognitionNow = () => {
    if (!enabledRef.current || isSpeakingRef.current || typeof window === 'undefined') return;
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      setSupported(false);
      return;
    }

    stopRecognitionNow();
    suppressRestartRef.current = false;

    try {
      const rec = new SR();
      rec.lang = isJapanese ? 'ja-JP' : 'ko-KR';
      rec.continuous = false; // Android Chrome works most reliably with single-utterance restart
      rec.interimResults = true;
      rec.maxAlternatives = 5;

      let lastInterimAlts: string[] = [];
      let handledInSession = false;

      rec.onstart = () => {
        setIsListening(true);
      };

      rec.onresult = (event: any) => {
        const finalAlts: string[] = [];
        const interimAlts: string[] = [];
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          const altCount = Math.min(5, res.length || 1);
          for (let k = 0; k < altCount; k++) {
            const piece = (res[k]?.transcript || '').trim();
            if (!piece) continue;
            if (res.isFinal) {
              finalAlts[k] = finalAlts[k] ? `${finalAlts[k]} ${piece}` : piece;
            } else {
              interimAlts[k] = interimAlts[k] ? `${interimAlts[k]} ${piece}` : piece;
            }
          }
        }
        const cleanInterims = interimAlts.filter(Boolean);
        if (cleanInterims.length > 0) {
          lastInterimAlts = cleanInterims;
          setHeardText(cleanInterims[0]);
          // 안드로이드 크롬에서 isFinal 지연 없이 '입력' / '확인' 즉시 반응
          if (!handledInSession) {
            const p = propsRef.current;
            const isEcho = /몇\s*타입니까|몇\s*타\??$|홀입니다|입력합니다|입력하세요|터치나\s*음성|터치나\s*말로|이동하겠습니다|말씀해\s*주세요|확인해\s*주세요|입력하겠습니다/.test(cleanInterims[0]);
            if (!isEcho) {
              const picked = pickBestVoiceCommand(
                cleanInterims,
                p.activePlayers,
                p.currentPar,
                p.isScoringStarted && !p.awaitingNextHole
              );
              if (
                (!p.isScoringStarted && picked.command.type === 'START_SCORE_ENTRY') ||
                (p.awaitingNextHole && (picked.command.type === 'CONFIRM_START' || picked.command.type === 'NEXT_HOLE'))
              ) {
                handledInSession = true;
                setHeardText(picked.transcript);
                executeCommand(picked.command);
                return;
              }
            }
          }
        }
        const cleanFinals = finalAlts.filter(Boolean);
        if (cleanFinals.length > 0 && !handledInSession) {
          handledInSession = true;
          lastInterimAlts = [];
          handleTranscriptAlternatives(cleanFinals);
        }
      };

      rec.onerror = (e: any) => {
        setIsListening(false);
        if (e?.error === 'not-allowed' || e?.error === 'service-not-allowed') {
          suppressRestartRef.current = true;
          setStatusPrompt('마이크 권한을 허용해 주세요.');
          onToggle(false);
        }
      };

      rec.onend = () => {
        setIsListening(false);
        if (suppressRestartRef.current) return;
        if (!handledInSession && lastInterimAlts.length > 0) {
          const fallback = lastInterimAlts;
          lastInterimAlts = [];
          handledInSession = true;
          handleTranscriptAlternatives(fallback);
        }
        if (enabledRef.current && !isSpeakingRef.current && !suppressRestartRef.current) {
          restartTimerRef.current = setTimeout(() => {
            startRecognitionNow();
          }, 300);
        }
      };

      recognitionRef.current = rec;
      rec.start();
    } catch {
      setIsListening(false);
      if (enabledRef.current && !isSpeakingRef.current && !suppressRestartRef.current) {
        restartTimerRef.current = setTimeout(() => {
          startRecognitionNow();
        }, 600);
      }
    }
  };

  const toTtsSpokenHole = (text: string) => formatTtsSpokenHole(text, isJapanese);

  const speakAndResume = (message: string) => {
    const cleanMsg = message.replace(/([A-Z])-/g, '$1 ');
    setStatusPrompt(cleanMsg);
    if (speechSafetyTimerRef.current) {
      clearTimeout(speechSafetyTimerRef.current);
      speechSafetyTimerRef.current = null;
    }
    const mySpeechId = ++speechSessionIdRef.current;

    if (voiceMutedRef.current || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      isSpeakingRef.current = false;
      if (enabledRef.current && !voiceMutedRef.current) startRecognitionNow();
      return;
    }

    isSpeakingRef.current = true;
    stopRecognitionNow();

    try {
      window.speechSynthesis.cancel();
      const spokenMsg = toTtsSpokenHole(cleanMsg);
      const utter = new SpeechSynthesisUtterance(spokenMsg);
      utter.lang = isJapanese ? 'ja-JP' : 'ko-KR';
      utter.rate = 1.05;

      let resumed = false;
      const resume = () => {
        if (resumed || mySpeechId !== speechSessionIdRef.current) return;
        resumed = true;
        if (speechSafetyTimerRef.current) {
          clearTimeout(speechSafetyTimerRef.current);
          speechSafetyTimerRef.current = null;
        }
        isSpeakingRef.current = false;
        if (enabledRef.current) {
          const resumeDelay = spokenMsg.length <= 16 ? 250 : 550;
          restartTimerRef.current = setTimeout(() => startRecognitionNow(), resumeDelay);
        }
      };

      utter.onend = resume;
      utter.onerror = resume;
      window.speechSynthesis.speak(utter);
      // Safety fallback in case Android WebView TTS onend does not fire
      speechSafetyTimerRef.current = setTimeout(
        resume,
        Math.min(12000, Math.max(2200, spokenMsg.length * 160))
      );
    } catch {
      isSpeakingRef.current = false;
      if (enabledRef.current) startRecognitionNow();
    }
  };

  const handleTranscriptAlternatives = (alternatives: string[]) => {
    const primary = alternatives[0] || '';
    // 자체 TTS 에코(스피커 되울림) 무시
    if (
      /님\??$|몇\s*타입니까|몇\s*타\??$|홀입니다|입력합니다|입력하세요|터치나\s*음성|터치나\s*말로|맞습니까|저장했습니다|이동하겠습니다|말씀해\s*주세요|확인해\s*주세요|입력하겠습니다/.test(
        primary
      )
    ) {
      return;
    }

    const p = propsRef.current;
    const picked = pickBestVoiceCommand(
      alternatives,
      p.activePlayers,
      p.currentPar,
      p.isScoringStarted && !p.awaitingNextHole
    );
    setHeardText(picked.transcript);
    executeCommand(picked.command);
  };

  const executeCommand = (cmd: VoiceCommandResult) => {
    const p = propsRef.current;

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
      const cleanHole = p.holeLabel.replace(/([A-Z])-/g, '$1 ');
      speakAndResume(`${cleanHole} 타수 입력합니다. ${first ? `${first.name}님?` : '몇 타?'}`);
      return;
    }

    if (cmd.type === 'SET_PAR') {
      p.onUpdatePar(cmd.par);
      if (!p.isScoringStarted) {
        speakAndResume(`파${cmd.par}로 변경했습니다.`);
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
        setAwaitingNextHole(false);
        setIsScoringStarted(false);
        stopRecognitionNow();
        p.onNextHole();
      } else if (p.holeStep === 'TEE_SHOT') {
        p.onConfirmTeeShot();
        speakAndResume(`${p.holeLabel}입니다.`);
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
      setAwaitingNextHole(false);
      setIsScoringStarted(false);
      stopRecognitionNow();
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
          .map((pl) => `${pl.name} ${enteredScoresRef.current[pl.id] ?? ''}${isJapanese ? '打' : '타'}`)
          .join(', ');
        speakAndResume(isJapanese ? `${readback}、よろしいですか？` : `${readback}, 맞습니까?`);
      } else {
        const summary = cmd.entries.map((e) => `${e.playerName} ${e.strokes}타`).join(', ');
        const nextIdx = Math.min(p.activePlayers.length - 1, p.promptIndex + cmd.entries.length);
        setPromptIndex(nextIdx);
        const nextP = p.activePlayers[nextIdx];
        speakAndResume(`${summary}${nextP ? `, ${nextP.name}님?` : ''}`);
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
        speakAndResume(
          isJapanese
            ? `${cmd.strokes}打${cmd.hasOb ? ' OB込み' : ''}、${nextP.name}さん？`
            : `${cmd.strokes}타${obNote}, ${nextP.name}님?`
        );
      } else {
        setAwaitingNextHole(true);
        const readback = p.activePlayers
          .map((pl) => `${pl.name} ${enteredScoresRef.current[pl.id] ?? ''}${isJapanese ? '打' : '타'}`)
          .join(', ');
        speakAndResume(isJapanese ? `${readback}、よろしいですか？` : `${readback}, 맞습니까?`);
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

  const startScoringByTap = () => {
    const p = propsRef.current;
    if (p.holeStep === 'TEE_SHOT') {
      p.onConfirmTeeShot();
    }
    setIsScoringStarted(true);
    setPromptIndex(0);
    setAwaitingNextHole(false);
    enteredScoresRef.current = {};
    setHeardText('');
    const first = p.activePlayers[0];
    const cleanHole = p.holeLabel.replace(/([A-Z])-/g, '$1 ');
    speakAndResume(
      isJapanese
        ? `${cleanHole}です。${first ? `${first.name}さん？` : '何打ですか？'}`
        : `${cleanHole}입니다. ${first ? `${first.name}님?` : '몇 타?'}`
    );
  };

  // 현재 호명 대상 선수 또는 확인 대기 상태를 부모 스코어보드에 실시간 전달 (카드 하이라이트용)
  useEffect(() => {
    if (!enabled || !isScoringStarted) {
      onPromptPlayerChange?.(null, false);
      return;
    }
    if (awaitingNextHole) {
      onPromptPlayerChange?.(null, true);
      return;
    }
    const target = activePlayers[Math.min(promptIndex, Math.max(0, activePlayers.length - 1))];
    onPromptPlayerChange?.(target?.id || null, false);
  }, [enabled, isScoringStarted, awaitingNextHole, promptIndex, activePlayers, onPromptPlayerChange]);

  // 하이브리드 터치 입력 시: 일반 스코어 버튼 터치 후 자동으로 다음 선수 음성 호명 또는 마지막 확인 안내
  const lastProcessedTouchSeqRef = useRef<number>(0);
  useEffect(() => {
    if (!touchScoreSignal || touchScoreSignal.seq === 0) return;
    if (touchScoreSignal.seq === lastProcessedTouchSeqRef.current) return;
    lastProcessedTouchSeqRef.current = touchScoreSignal.seq;

    const p = propsRef.current;
    if (!enabled || !p.isScoringStarted) return;

    enteredScoresRef.current[touchScoreSignal.playerId] = touchScoreSignal.strokes;
    const curIdx = Math.min(p.promptIndex, Math.max(0, p.activePlayers.length - 1));
    const curPlayer = p.activePlayers[curIdx];
    const touchedIdx = p.activePlayers.findIndex((pl) => pl.id === touchScoreSignal.playerId);
    if (touchedIdx === -1) return;

    // 현재 차례 선수를 터치했으면 다음 미입력 선수로 호명 진행
    if (curPlayer && touchScoreSignal.playerId === curPlayer.id) {
      if (curIdx + 1 < p.activePlayers.length) {
        const nextIdx = curIdx + 1;
        setPromptIndex(nextIdx);
        setAwaitingNextHole(false);
        const nextP = p.activePlayers[nextIdx];
        speakAndResume(
          isJapanese
            ? `${touchScoreSignal.strokes}打、${nextP.name}さん？`
            : `${touchScoreSignal.strokes}타, ${nextP.name}님?`
        );
      } else {
        setAwaitingNextHole(true);
        const readback = p.activePlayers
          .map((pl) => `${pl.name} ${enteredScoresRef.current[pl.id] ?? ''}${isJapanese ? '打' : '타'}`)
          .join(', ');
        speakAndResume(isJapanese ? `${readback}、よろしいですか？` : `${readback}, 맞습니까?`);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [touchScoreSignal?.seq]);

  // 홀 전환 또는 장갑 모드 ON 시 자동 안내 + 안드로이드 WakeLock 유지 (평소 마이크 OFF)
  useEffect(() => {
    if (!enabled) {
      speechSessionIdRef.current++;
      if (speechSafetyTimerRef.current) {
        clearTimeout(speechSafetyTimerRef.current);
        speechSafetyTimerRef.current = null;
      }
      stopRecognitionNow();
      lastAnnouncedHoleRef.current = '';
      prevActiveHoleRef.current = null;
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
      stopRecognitionNow();
      // 홀 이동 시에는 마이크를 켜지 않고 안내만 1회 송출 (점보 버튼 터치 시 마이크 ON)
      const isHoleTransition = prevActiveHoleRef.current !== null && prevActiveHoleRef.current !== actualHoleNumber;
      prevActiveHoleRef.current = actualHoleNumber;
      const prefix = isHoleTransition ? (isJapanese ? '次のホールは ' : '다음 홀은 ') : '';
      const cleanMsg = `${prefix}${holeLabel}${isJapanese ? 'です。' : '입니다.'}`.replace(/([A-Z])-/g, '$1 ');
      setStatusPrompt(cleanMsg);
      if (!voiceMutedRef.current && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
          const utter = new SpeechSynthesisUtterance(toTtsSpokenHole(cleanMsg));
          utter.lang = isJapanese ? 'ja-JP' : 'ko-KR';
          utter.rate = 1.05;
          window.speechSynthesis.speak(utter);
        } catch {
          // ignore
        }
      }
    }

    return () => {
      stopRecognitionNow();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, actualHoleNumber]);

  // 일반 모드(장갑 모드 OFF)에서도 홀 전환 시 "에이 이번 홀입니다" 1회 짧은 음성 안내 (마이크 미사용)
  useEffect(() => {
    if (enabled) {
      prevPassiveHoleRef.current = actualHoleNumber;
      return;
    }
    if (prevPassiveHoleRef.current === null) {
      prevPassiveHoleRef.current = actualHoleNumber;
      return;
    }
    if (prevPassiveHoleRef.current !== actualHoleNumber) {
      prevPassiveHoleRef.current = actualHoleNumber;
      if (holeAnnounceEnabled && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
          const spoken = toTtsSpokenHole(`다음 홀은 ${holeLabel}입니다.`);
          const utter = new SpeechSynthesisUtterance(spoken);
          utter.lang = isJapanese ? 'ja-JP' : 'ko-KR';
          utter.rate = 1.05;
          window.speechSynthesis.speak(utter);
        } catch {
          // ignore
        }
      }
    }
  }, [enabled, actualHoleNumber, holeLabel, holeAnnounceEnabled]);

  if (!isLeader || !enabled) return null;

  const soundSettingsModal = showSoundSettingsModal ? (
    <div
      data-testid="modal-hybrid-sound-settings"
      className="fixed inset-0 z-[110] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
      onClick={() => setShowSoundSettingsModal(false)}
    >
      <div
        className="bg-white rounded-3xl w-full max-w-sm shadow-2xl border border-stone-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-gradient-to-r from-emerald-800 to-teal-900 text-white p-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Settings className="w-5 h-5 text-amber-300" />
            <div>
              <h4 className="font-black text-sm">{isJapanese ? '音声案内・サイレント設定' : '음성 안내 · 무음 모드 설정'}</h4>
              <p className="text-[11px] text-emerald-200">{isJapanese ? 'ラウンド中の音声案内を選択してください' : '라운드 중 소리 사용 여부를 선택하세요'}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowSoundSettingsModal(false)}
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-2.5">
          <button
            type="button"
            data-testid="btn-sound-mode-voice"
            onClick={() => {
              setVoiceMuted(false);
              setShowSoundSettingsModal(false);
            }}
            className={`w-full p-3.5 rounded-2xl border-2 text-left flex items-center justify-between gap-2 transition cursor-pointer ${
              !voiceMuted
                ? 'bg-emerald-50 border-emerald-500 ring-2 ring-emerald-500/20'
                : 'bg-white border-stone-200 hover:bg-stone-50'
            }`}
          >
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <Volume2 className="w-5 h-5" />
              </span>
              <div>
                <div className="text-sm font-black text-stone-900">{isJapanese ? '🔊 音声案内ON (標準)' : '🔊 음성 안내 켜기 (기본)'}</div>
                <div className="text-[11px] text-stone-500 font-semibold">
                  {isJapanese ? 'ホール移動案内・選手呼出・音声/タッチ同時入力' : '홀 이동 안내 · 선수 호명 · 음성/터치 동시 입력'}
                </div>
              </div>
            </div>
            {!voiceMuted && (
              <span className="text-[10px] font-black bg-emerald-600 text-white px-2 py-0.5 rounded-full shrink-0">
                {isJapanese ? '使用中' : '사용 중'}
              </span>
            )}
          </button>

          <button
            type="button"
            data-testid="btn-sound-mode-mute"
            onClick={() => {
              setVoiceMuted(true);
              setShowSoundSettingsModal(false);
            }}
            className={`w-full p-3.5 rounded-2xl border-2 text-left flex items-center justify-between gap-2 transition cursor-pointer ${
              voiceMuted
                ? 'bg-amber-50 border-amber-500 ring-2 ring-amber-500/20'
                : 'bg-white border-stone-200 hover:bg-stone-50'
            }`}
          >
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl bg-stone-800 text-amber-300 flex items-center justify-center shrink-0">
                <VolumeX className="w-5 h-5" />
              </span>
              <div>
                <div className="text-sm font-black text-stone-900">{isJapanese ? '🔇 サイレントモード' : '🔇 무음 모드 (조용한 라운드)'}</div>
                <div className="text-[11px] text-stone-500 font-semibold">
                  {isJapanese ? '音声なしで画面円形案内とタッチのみで静かに進行' : '음성 소리 없이 화면 원형 안내와 터치로만 조용히 진행'}
                </div>
              </div>
            </div>
            {voiceMuted && (
              <span className="text-[10px] font-black bg-amber-500 text-stone-950 px-2 py-0.5 rounded-full shrink-0">
                {isJapanese ? '使用中' : '사용 중'}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowSoundSettingsModal(false)}
            className="w-full py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-black cursor-pointer"
          >
            {isJapanese ? '閉じる' : '닫기'}
          </button>
        </div>
      </div>
    </div>
  ) : null;

  if (!isScoringStarted) {
    if (suppressIdleOverlay) return null;
    const cleanHoleDisplay = holeLabel.replace(/([A-Z])-/g, '$1 ');
    return (
      <div
        data-testid="glove-voice-jumbo-idle"
        className="fixed inset-0 z-[85] bg-emerald-950/88 backdrop-blur-sm flex flex-col items-center justify-center p-4 gap-5 animate-fadeIn"
      >
        <div className="px-4 py-1.5 rounded-full bg-white/15 border border-white/25 text-emerald-100 text-xs sm:text-sm font-black tracking-tight shadow-sm">
          {isJapanese ? '🎙️ タッチ・音声 ハイブリッド待機' : '🎙️ 터치 · 음성 하이브리드 입력 대기'}
        </div>

        <button
          type="button"
          data-testid="btn-glove-jumbo-speak"
          onClick={startScoringByTap}
          className="w-[80vw] h-[80vw] max-w-[350px] max-h-[350px] min-w-[270px] min-h-[270px] rounded-full bg-gradient-to-br from-emerald-600 via-teal-600 to-emerald-800 hover:from-emerald-500 hover:to-teal-600 text-white border-[6px] border-amber-400 shadow-[0_0_65px_rgba(251,191,36,0.5)] flex flex-col items-center justify-center gap-2.5 p-6 text-center transition active:scale-95 cursor-pointer select-none"
        >
          <span className="text-xs sm:text-sm font-black text-emerald-100 bg-black/25 px-3 py-0.5 rounded-full">
            Par {currentPar}
          </span>
          <span className="text-4xl sm:text-5xl font-black tracking-tight text-white drop-shadow-md leading-none">
            {cleanHoleDisplay}
          </span>
          <span className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-amber-400 text-stone-950 flex items-center justify-center shadow-lg shrink-0 mt-1">
            <Mic className="w-8 h-8 sm:w-9 sm:h-9 stroke-[2.75]" />
          </span>
          <span className="text-xl sm:text-2xl font-black tracking-tight text-amber-300 leading-tight">
            {isJapanese ? 'タッチして入力' : '터치해 입력하세요'}
          </span>
          <span className="text-[11px] sm:text-xs font-bold text-emerald-50/90 leading-snug">
            {isJapanese ? '手袋・あご・鼻でもタッチ可能' : '턱·코·장갑으로도 툭 터치 가능'}
          </span>
        </button>

        <div className="flex flex-col items-center gap-2 text-center">
          <span className="text-[11px] font-bold text-emerald-200/80">
            {voiceMuted
              ? (isJapanese ? '🔇 サイレント実行中 (音声なし)' : '🔇 무음 모드 실행 중 (소리 없음)')
              : supported
              ? (isJapanese ? '💤 移動中はマイクOFF (省電力)' : '💤 이동 중 마이크 꺼짐 (배터리·오작동 0%)')
              : (isJapanese ? '👆 タッチしてスコアを入力してください' : '👆 터치해 해당 홀 스코어를 바로 입력하세요')}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="btn-idle-mute-toggle"
              onClick={() => setVoiceMuted((prev) => !prev)}
              className={`px-4 py-2 rounded-full text-xs font-black border cursor-pointer transition active:scale-95 flex items-center gap-1.5 ${
                voiceMuted
                  ? 'bg-amber-400 text-stone-950 border-amber-300 shadow-sm'
                  : 'bg-white/15 hover:bg-white/25 text-white/95 border-white/25'
              }`}
            >
              {voiceMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              <span>
                {voiceMuted
                  ? (isJapanese ? 'サイレント解除 (音声ON)' : '무음 해제 (음성 켜기)')
                  : (isJapanese ? '🔇 サイレントモード' : '🔇 무음 모드')}
              </span>
            </button>
            <button
              type="button"
              data-testid="btn-idle-sound-settings"
              onClick={() => setShowSoundSettingsModal(true)}
              className="px-3.5 py-2 rounded-full bg-white/15 hover:bg-white/25 text-white/95 text-xs font-black border border-white/25 cursor-pointer transition active:scale-95 flex items-center gap-1"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>{isJapanese ? '設定' : '설정'}</span>
            </button>
          </div>
        </div>
        {soundSettingsModal}
      </div>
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
              {voiceMuted
                ? awaitingNextHole
                  ? (isJapanese ? '🔇 サイレント · 確定ボタンで次へ' : '🔇 무음 · 아래 확인 버튼으로 다음 홀 이동')
                  : (isJapanese ? '🔇 サイレント · タッチで打数入力' : '🔇 무음 모드 · 터치로 타수 입력')
                : isListening
                ? awaitingNextHole
                  ? (isJapanese ? '🎙️ 合っていれば「確認」または「はい」' : '🎙️ 맞으면 "확인"이라고 말씀하세요')
                  : (isJapanese ? '🎙️ 聞き取り中... 数字で話してください' : '🎙️ 듣는 중... 숫자(타수)로 말씀하세요')
                : (isJapanese ? '🔊 音声案内中...' : '🔊 음성 안내 중...')}
            </p>
            <p className="text-[11px] font-bold text-white truncate">
              {statusPrompt || '대기 중'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {awaitingNextHole && (
            <button
              type="button"
              data-testid="btn-glove-voice-confirm-next"
              onClick={() => {
                setAwaitingNextHole(false);
                setIsScoringStarted(false);
                stopRecognitionNow();
                onNextHole();
              }}
              className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-stone-950 text-[11px] font-black shadow-sm cursor-pointer active:scale-95 transition"
            >
              ✅ {isJapanese ? '確定・次へ' : '확인·다음홀'}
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
              if (target) speakAndResume(`${target.name}님?`);
            }}
            className="px-2 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white text-[10px] font-black flex items-center gap-1 cursor-pointer"
            title="이전 선수 다시 입력"
          >
            <RotateCcw className="w-3 h-3" />
            <span>{isJapanese ? '戻る' : '다시'}</span>
          </button>
          <button
            type="button"
            data-testid="btn-active-sound-settings"
            onClick={() => setShowSoundSettingsModal(true)}
            className={`px-2 py-1 rounded-lg text-[10px] font-black flex items-center gap-1 cursor-pointer ${
              voiceMuted ? 'bg-amber-400 text-stone-950' : 'bg-white/15 hover:bg-white/25 text-white'
            }`}
            title={isJapanese ? '音声案内 / サイレント設定' : '음성 안내 / 무음 모드 설정'}
          >
            {voiceMuted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
            <span>{voiceMuted ? (isJapanese ? '無音' : '무음') : (isJapanese ? '音声' : '음성')}</span>
          </button>
          <button
            type="button"
            data-testid="btn-glove-voice-pause"
            onClick={() => {
              speechSessionIdRef.current++;
              stopRecognitionNow();
              setIsScoringStarted(false);
              setAwaitingNextHole(false);
            }}
            className="px-2.5 py-1 rounded-lg bg-stone-700 hover:bg-stone-600 text-white text-[10px] font-black flex items-center gap-1 cursor-pointer"
          >
            <MicOff className="w-3 h-3" />
            <span>{isJapanese ? '待機' : '대기'}</span>
          </button>
        </div>
      </div>

      {heardText && (
        <div className="bg-black/35 rounded-xl px-2.5 py-1.5 text-[11px] font-bold text-emerald-200 truncate">
          인식됨: &ldquo;{heardText}&rdquo;
        </div>
      )}
      {soundSettingsModal}
    </div>
  );
}
