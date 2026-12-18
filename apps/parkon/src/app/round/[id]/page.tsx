'use client';
import { useBackHandler } from '@/lib/backNavigation';

import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight, AlertCircle, CheckCircle2, ShieldAlert, Award, Volume2, Play, Pencil, Database, BarChart2, Search, Filter, Wifi, WifiOff, Settings, Watch } from 'lucide-react';
import Link from 'next/link';
import { Course, CourseCompletionModalInfo, GolfTeeShotResult, RoundPlayer, RoundSession, HoleDisplayMode, HoleTransitionPopup, RoundSettings, HoleMetadata } from '@/types/parkon';
import { isRegularGolfSession, getGolfHoleLabel, TEE_BOX_OPTIONS, TEE_SHOT_OPTIONS } from '@/lib/sportMode';
import { generateStandardHoles } from '@/lib/defaultCourses';
import { getStoredRoundSettings } from '@/components/RoundSettingsModal';
import { ParkOnStorage, requestWakeLock, releaseWakeLock, setupRoundWakeLockGuard } from '@/lib/storage';
import { ClubStorage } from '@/lib/clubStorage';
import { LocalRuleBanner } from '@/components/LocalRuleBanner';
import { TipCard } from '@/components/TipCard';
import { ConditionVoteModal } from '@/components/ConditionVoteModal';
import { cleanPlayerName, sortPlayersByLeaderAndAlphabetical, getDefaultSelfName, syncRoundSelfNameToUserProfile, formatPlayerDisplayName, isSampleOrPlaceholder, isDefaultCompanionName } from '@/lib/playerUtils';
import { HoleScoreBadge, ScoreBadgeLegend } from '@/components/HoleScoreBadge';
import { FloatingCameraFAB } from '@/components/FloatingCameraFAB';
import { YardageBookModal } from '@/components/YardageBookModal';
import { YardageBookStorage } from '@/lib/yardageBookStorage';
import { BadgeStorage } from '@/lib/badgeStorage';
import { useTranslation } from '@/lib/i18n/LanguageContext';
import { getCourseDualName } from '@/lib/courseLocalization';
import { calculateDistanceMeters, GeoCountryService } from '@/lib/geoCountryService';
import { submitCourseSpecVerification } from '@/lib/courseSpecClient';
import { supabase } from '@/lib/supabase';
import { CourseStampModal } from '@/components/CourseStampModal';
import { buildCourseBlocksFromSession, incrementUserCompleted9Holes, calculateTier, getUserCompleted9Holes } from '@/lib/courseBlockTier';
import { DiamondTierBadge } from '@/components/DiamondTierBadge';
import { RoundExceptionModals } from '@/components/RoundExceptionModals';
import { WatchConnectModal } from '@/components/WatchConnectModal';
import { GloveVoicePanel } from '@/components/GloveVoicePanel';
import { emitAiTelemetry } from '@/lib/aiFleetTelemetry';

export default function RoundPlayPage() {
  const params = useParams();
  const router = useRouter();
  const roundId = params?.id as string;
  const { t, isJapanese, isEnglish } = useTranslation();

  const [mounted, setMounted] = useState<boolean>(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  const [session, setSession] = useState<RoundSession | null>(() => {
    if (typeof window !== 'undefined') {
      const active = ParkOnStorage.getCurrentRound();
      if (active && (active.id === roundId || !roundId)) {
        return active;
      }
    }
    return null;
  });
  const [course, setCourse] = useState<Course | null>(() => {
    if (typeof window !== 'undefined') {
      const active = ParkOnStorage.getCurrentRound();
      if (active && (active.id === roundId || !roundId) && active.courseId) {
        const all = ParkOnStorage.getAllCourses();
        const found = all.find((c) => c.id === active.courseId) || all[0];
        if (found) {
          return found;
        }
        return found || null;
      }
    }
    return null;
  });

  // 📍 [대표님 절대 원칙]: 실제 구장 현장 GPS 인증 상태 (구장 반경 3km 이내 실측)
  const [gpsVerified, setGpsVerified] = useState<boolean>(false);
  const [gpsDistance, setGpsDistance] = useState<number | null>(null);
  const [gpsChecked, setGpsChecked] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !course) return;

    // 1. 모의 위치(Mock Location) 활성화 여부 확인 (개발/테스트용)
    const mock = GeoCountryService.getMockLocation();
    if (mock && course.lat && course.lng) {
      const dist = calculateDistanceMeters(mock.lat, mock.lng, course.lat, course.lng);
      if (dist <= 3000) {
        setGpsVerified(true);
        setGpsDistance(dist);
        setGpsChecked(true);
        return;
      }
    }

    // 2. 실제 기기 GPS 위치 확인
    if (navigator.geolocation && course.lat && course.lng) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const { latitude, longitude } = pos.coords;
          const dist = calculateDistanceMeters(latitude, longitude, course.lat!, course.lng!);
          if (dist <= 3000) {
            setGpsVerified(true);
            setGpsDistance(dist);
          } else {
            setGpsVerified(false);
            setGpsDistance(dist);
          }
          setGpsChecked(true);
        },
        (err) => {
          console.warn('GPS location access failed:', err);
          setGpsVerified(false);
          setGpsChecked(true);
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
      );
    } else {
      setGpsChecked(true);
    }
  }, [course]);

  const [currentHole, setCurrentHole] = useState<number>(() => {
    if (typeof window !== 'undefined') {
      const active = ParkOnStorage.getCurrentRound();
      if (active && (active.id === roundId || !roundId)) {
        return active.currentHole || 1;
      }
    }
    return 1;
  });
  const [wakeLockActive, setWakeLockActive] = useState<boolean>(false);
  const [sunlightMode, setSunlightModeState] = useState<boolean>(false);
  const [showExitConfirm, setShowExitConfirm] = useState<boolean>(false);
  const [showCoursePicker, setShowCoursePicker] = useState<boolean>(false);
  const [pickerCourseLetter, setPickerCourseLetter] = useState<string>('A');
  const [pickerHoleNumber, setPickerHoleNumber] = useState<number>(1);
  const [pickerRoundNumber, setPickerRoundNumber] = useState<number>(1);
  const [confirmedFeedback, setConfirmedFeedback] = useState<boolean>(false);

  // Field Condition Modal State
  const [showConditionModal, setShowConditionModal] = useState<boolean>(false);

  // Hole Par & Distance Crowdsourcing Modal State
  const [showHoleSpecModal, setShowHoleSpecModal] = useState<boolean>(false);
  const [showSpecConfirmStep, setShowSpecConfirmStep] = useState<boolean>(false);
  const [editingPar, setEditingPar] = useState<number>(3);
  const [editingDistance, setEditingDistance] = useState<string>('50');
  const [specSavedToast, setSpecSavedToast] = useState<string | null>(null);
  const autoPromptedHolesRef = useRef<Record<number, boolean>>({});

  // ⛳ 파(Par) 변경 시 오터치 방지 확인 팝업 상태
  const [pendingParChange, setPendingParChange] = useState<{ fromPar: number; toPar: number } | null>(null);

  // Total Cumulative Score & Course Breakdown Modal State
  const [showTotalScoreModal, setShowTotalScoreModal] = useState<boolean>(false);
  const [modalActiveTab, setModalActiveTab] = useState<'COURSES' | 'INTEGRATED' | 'MATRIX'>('COURSES');
  const [courseFilterLetter, setCourseFilterLetter] = useState<string>('ALL');

  // Official vs Practice/Test Completion Modal State ("오늘 스코어를 반영할까요?")
  const [showFinishOfficialModal, setShowFinishOfficialModal] = useState<boolean>(false);
  const [showVirtualFinishModal, setShowVirtualFinishModal] = useState<boolean>(false);

  // 📶 오프라인 강변 음영 지역 안심 자동 저장 상태
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [offlineToast, setOfflineToast] = useState<string | null>(null);

  // 👑 조장 및 동반자 관리 모달 상태
  const [showPlayerEditModal, setShowPlayerEditModal] = useState<boolean>(false);
  const [editPlayersDraft, setEditPlayersDraft] = useState<RoundPlayer[]>([]);
  const [shareFeedbackToast, setShareFeedbackToast] = useState<string | null>(null);
  const [showWatchConnectModal, setShowWatchConnectModal] = useState<boolean>(false);
  // [과업 1]: 상단 헤더 인라인 Par 변경 칩 팝업 상태
  const [showInlineParChips, setShowInlineParChips] = useState<boolean>(false);

  // 🎙️ [하이브리드 장갑+일반 모드]: 홀 이동 시 화면 중앙 둥근 원 ➔ 터치 후 터치/음성 동시 입력
  const [gloveVoiceEnabled, setGloveVoiceEnabled] = useState<boolean>(true);
  const [voicePromptPlayerId, setVoicePromptPlayerId] = useState<string | null>(null);
  const [voiceAwaitingConfirm, setVoiceAwaitingConfirm] = useState<boolean>(false);
  const [touchScoreSignal, setTouchScoreSignal] = useState<{
    playerId: string;
    strokes: number;
    seq: number;
  } | null>(null);
  const touchScoreDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchScoreSeqRef = useRef<number>(0);

  const notifyHybridTouchScore = (playerId: string, strokes: number) => {
    if (!gloveVoiceEnabled || strokes <= 0) return;
    if (touchScoreDebounceRef.current) {
      clearTimeout(touchScoreDebounceRef.current);
    }
    touchScoreDebounceRef.current = setTimeout(() => {
      touchScoreSeqRef.current += 1;
      setTouchScoreSignal({ playerId, strokes, seq: touchScoreSeqRef.current });
    }, 850);
  };

  // 🏌️ [5대 마스터 아키텍처 1] 2단계 경기 동선: 'TEE_SHOT' (1단계 코스안내 전광판) | 'SCORING' (2단계 스코어 기입창)
  const [holeStep, setHoleStep] = useState<'TEE_SHOT' | 'SCORING'>(() => {
    if (typeof window !== 'undefined') {
      const active = ParkOnStorage.getCurrentRound();
      if (active && (active.id === roundId || !roundId) && active.holeStep) {
        return active.holeStep;
      }
    }
    return 'SCORING';
  });
  // 🛡️ 화면 깜빡임/왔다갔다(리바운드) 방지용 최근 로컬 조작 시각 Ref (네트워크 지연 이전 패킷 역류 차단)
  const lastLocalActionTimeRef = useRef<number>(0);
  // 🛡️ [수정 시각(updatedAt) 단방향 버전 가드]: 과거 패킷 수신 시 100% 폐기 (화면 흔들림/인타발 원천 차단)
  const lastAppliedUpdatedAtRef = useRef<number>(0);
  const currentHoleRef = useRef<number>(currentHole);
  useEffect(() => {
    currentHoleRef.current = currentHole;
  }, [currentHole]);

  // 🏌️ [5대 마스터 아키텍처 2] 카운트 방식 토글: 기본값 'PAR_BASE' (Par기준 우선) | 'ZERO_BASE' (0베이스)
  const [countingMode, setCountingMode] = useState<'ZERO_BASE' | 'PAR_BASE'>('PAR_BASE');

  // 🏌️ [5대 마스터 아키텍처 3] 선수별 현재 홀 휴식 상태 (결번 처리)
  const [restingPlayerIds, setRestingPlayerIds] = useState<string[]>([]);

  // 🏌️ [5대 마스터 아키텍처 4] 목표 홀 도달 시 심플 선택 팝업 ([더 치기] vs [종료하기])
  const [showTargetHoleReachedModal, setShowTargetHoleReachedModal] = useState<boolean>(false);

  // 🎉 [대표님 특명 현장 표준] 매 9홀(코스) 완주 시 다음 코스 이동 / 종료 선택 모달
  const [courseCompletedModalInfo, setCourseCompletedModalInfo] = useState<CourseCompletionModalInfo | null>(null);

  // 🏌️ [5대 마스터 아키텍처 5] 제원 수정 현장 팻말 필수 확인 체크박스 (2-Strike 시스템)
  const [signboardChecked, setSignboardChecked] = useState<boolean>(false);

  // 🏌️ [5대 마스터 아키텍처 6] 공식 시합용 '홀 전담 심판 모드' & 선수 교차 검증
  const [isRefereeMode, setIsRefereeMode] = useState<boolean>(false);
  const [showPlayerCrossCheckModal, setShowPlayerCrossCheckModal] = useState<boolean>(false);
  const [crossCheckToast, setCrossCheckToast] = useState<string | null>(null);
  const [showRefereeAssignModal, setShowRefereeAssignModal] = useState<boolean>(false);
  const [showRefereeInviteModal, setShowRefereeInviteModal] = useState<boolean>(false);

  // 👑 [대표님 특명] 조장(기록원) 독점 입력 및 동반자 실시간 확인 모드 상태
  const [leaderOnlyToast, setLeaderOnlyToast] = useState<string | null>(null);
  const [showLeaderTransferModal, setShowLeaderTransferModal] = useState<boolean>(false);

  // 🌟 [대표님 지시]: 예외 상황(이탈/종료/위임) 분기 모달 상태 관리
  const [isExitModalOpen, setIsExitModalOpen] = useState<boolean>(false);
  const [isRestModalOpen, setIsRestModalOpen] = useState<boolean>(false);
  const [targetRestPlayer, setTargetRestPlayer] = useState<RoundPlayer | null>(null);
  const [isLeaderDelegateModalOpen, setIsLeaderDelegateModalOpen] = useState<boolean>(false);
  const [isSwitchCourseModalOpen, setIsSwitchCourseModalOpen] = useState<boolean>(false);
  const [isSaveWarningModalOpen, setIsSaveWarningModalOpen] = useState<boolean>(false);
  const [saveWarningNames, setSaveWarningNames] = useState<string>('');
  const [delegateSource, setDelegateSource] = useState<'REST' | 'SWITCH'>('REST');
  const [isHoleConfirmModalOpen, setIsHoleConfirmModalOpen] = useState<boolean>(false);
  const [isRoundSaveOptionModalOpen, setIsRoundSaveOptionModalOpen] = useState<boolean>(false);

  // 현재 접속자가 조장인지 여부 판별
  const rawDisplayName = typeof window !== 'undefined' ? ParkOnStorage.getUserDisplayName() : '';
  const localPlayerName = typeof window !== 'undefined' ? (localStorage.getItem('parkon_player_name')?.trim() || '') : '';
  const localMemberCode = typeof window !== 'undefined' ? (localStorage.getItem('parkon_member_code')?.trim() || '') : '';
  const searchParamUser = typeof window !== 'undefined' ? (new URLSearchParams(window.location.search).get('user')?.trim() || '') : '';
  const myLocalName = searchParamUser || (rawDisplayName && rawDisplayName !== '플레이어' ? rawDisplayName : '') || localPlayerName;

  const currentLeaderPlayer = session?.players?.find((p) => p.isLeader) || session?.players?.[0];
  const isCurrentUserLeader = Boolean(
    currentLeaderPlayer && (
      (localMemberCode && currentLeaderPlayer.id === localMemberCode) ||
      (myLocalName && currentLeaderPlayer.name && (
        currentLeaderPlayer.name.trim().toLowerCase() === myLocalName.toLowerCase() ||
        currentLeaderPlayer.name.toLowerCase().includes(myLocalName.toLowerCase()) ||
        myLocalName.toLowerCase().includes(currentLeaderPlayer.name.toLowerCase())
      )) ||
      (!myLocalName && currentLeaderPlayer.isSelf === true)
    )
  );

  // ⚙️ [대표님 표준] 라운드 환경 설정 (홀 정보 표기 범위 & 홀 전환 팝업)
  const [holeDisplayMode, setHoleDisplayMode] = useState<HoleDisplayMode>(() => {
    if (typeof window !== 'undefined') {
      return getStoredRoundSettings().holeDisplayMode;
    }
    return 'PAR';
  });
  const [holeTransitionPopup, setHoleTransitionPopup] = useState<HoleTransitionPopup>(() => {
    if (typeof window !== 'undefined') {
      return getStoredRoundSettings().holeTransitionPopup;
    }
    return 'OFF';
  });
  // 🌟 [대표님 지시]: 홀 변경 시 불편한 1.5초 플로팅 안내 팝업은 전면 제거하고,
  // 상단 [파3 / 파4 / 파5] 바 전체가 3회 깜빡(깜빡·깜빡·깜빡)인 뒤 현재 파(예: 파4 노란색)로 고정되어 원터치 즉시 설정되도록 구현!
  const [showYardageBookModal, setShowYardageBookModal] = useState<boolean>(false);
  const [yardageAutoOpened, setYardageAutoOpened] = useState<boolean>(false);

  // 스마트폰 뒤로가기: 열린 경기 팝업부터 닫고, 팝업이 없을 땐 안전 종료 확인창 띄우기
  useBackHandler(true, () => setShowExitConfirm(true));
  useBackHandler(showExitConfirm, () => setShowExitConfirm(false));
  useBackHandler(showCoursePicker, () => setShowCoursePicker(false));
  useBackHandler(showConditionModal, () => setShowConditionModal(false));
  useBackHandler(showHoleSpecModal, () => setShowHoleSpecModal(false));
  useBackHandler(showTotalScoreModal, () => setShowTotalScoreModal(false));
  useBackHandler(showFinishOfficialModal, () => setShowFinishOfficialModal(false));
  useBackHandler(showVirtualFinishModal, () => setShowVirtualFinishModal(false));
  useBackHandler(showPlayerEditModal, () => setShowPlayerEditModal(false));
  useBackHandler(showTargetHoleReachedModal, () => setShowTargetHoleReachedModal(false));
  useBackHandler(Boolean(courseCompletedModalInfo), () => setCourseCompletedModalInfo(null));
  useBackHandler(showPlayerCrossCheckModal, () => setShowPlayerCrossCheckModal(false));
  useBackHandler(showRefereeAssignModal, () => setShowRefereeAssignModal(false));
  useBackHandler(showRefereeInviteModal, () => setShowRefereeInviteModal(false));
  useBackHandler(showLeaderTransferModal, () => setShowLeaderTransferModal(false));
  useBackHandler(isExitModalOpen, () => setIsExitModalOpen(false));
  useBackHandler(isRestModalOpen, () => setIsRestModalOpen(false));
  useBackHandler(isLeaderDelegateModalOpen, () => setIsLeaderDelegateModalOpen(false));
  useBackHandler(isSwitchCourseModalOpen, () => setIsSwitchCourseModalOpen(false));
  useBackHandler(isSaveWarningModalOpen, () => setIsSaveWarningModalOpen(false));
  useBackHandler(isHoleConfirmModalOpen, () => setIsHoleConfirmModalOpen(false));
  useBackHandler(isRoundSaveOptionModalOpen, () => setIsRoundSaveOptionModalOpen(false));
  useBackHandler(Boolean(pendingParChange), () => setPendingParChange(null));
  const [yardageRevision, setYardageRevision] = useState<number>(0);
  const lastAutoOpenedYardageHoleRef = useRef<string>('');
  const [isParBarBlinking, setIsParBarBlinking] = useState<boolean>(false);
  const parBlinkTimerRef = useRef<NodeJS.Timeout | null>(null);
  const triggerParBarBlink = () => {
    if (parBlinkTimerRef.current) {
      clearTimeout(parBlinkTimerRef.current);
    }
    setIsParBarBlinking(false);
    setTimeout(() => {
      setIsParBarBlinking(true);
      parBlinkTimerRef.current = setTimeout(() => {
        setIsParBarBlinking(false);
      }, 1850);
    }, 20);
  };

  useEffect(() => {
    const onYardageUpdated = () => setYardageRevision((v) => v + 1);
    const onCourseUpdated = () => {
      const active = ParkOnStorage.getCurrentRound();
      const targetId = active?.courseId;
      if (!targetId) return;
      const fresh = ParkOnStorage.getAllCourses().find((c) => c.id === targetId);
      if (fresh) setCourse(fresh);
    };
    window.addEventListener('parkon_yardage_updated', onYardageUpdated);
    window.addEventListener('parkon_course_updated', onCourseUpdated);
    return () => {
      window.removeEventListener('parkon_yardage_updated', onYardageUpdated);
      window.removeEventListener('parkon_course_updated', onCourseUpdated);
    };
  }, []);

  useEffect(() => {
    if (!mounted || !session || !course) return;
    if (YardageBookStorage.getAutoOpenInRound()) {
      const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'];
      const curH = session.currentHole || 1;
      const actH = Number(
        session.selectedHoleNumbers && session.selectedHoleNumbers[curH - 1]
          ? session.selectedHoleNumbers[curH - 1]
          : curH
      );
      const baseH = ((actH - 1) % 1000) + 1;
      const cLetter = LETTERS[Math.floor((baseH - 1) / 9)] || 'A';
      const hInC = ((baseH - 1) % 9) + 1;
      const holeKey = `${course.id}_${cLetter}_${hInC}`;
      if (
        lastAutoOpenedYardageHoleRef.current !== holeKey &&
        YardageBookStorage.hasNote(course.id, cLetter, hInC)
      ) {
        lastAutoOpenedYardageHoleRef.current = holeKey;
        setYardageAutoOpened(true);
        setShowYardageBookModal(true);
      }
    }
  }, [mounted, session, course, currentHole, yardageRevision]);

  useEffect(() => {
    if (!mounted) return;
    triggerParBarBlink();
    return () => {
      if (parBlinkTimerRef.current) {
        clearTimeout(parBlinkTimerRef.current);
      }
    };
  }, [mounted, currentHole, holeStep]);

  // 4인 조별 경기 규칙: 조원은 조장의 설정을 100% 자동 추종(미러링), 조장 또는 1인은 본인 로컬 설정 적용
  const effectiveHoleDisplayMode: HoleDisplayMode =
    !isCurrentUserLeader && session?.roundSettings?.holeDisplayMode
      ? session.roundSettings.holeDisplayMode
      : holeDisplayMode;

  const effectiveTransitionPopup: HoleTransitionPopup =
    !isCurrentUserLeader && session?.roundSettings?.holeTransitionPopup
      ? session.roundSettings.holeTransitionPopup
      : holeTransitionPopup;

  // 헤더 또는 모달에서 설정 변경 시 이벤트 수신 및 조장 변경 시 전체 세션 전파
  useEffect(() => {
    const handleSettingsChange = (e: any) => {
      const detail = e.detail as Partial<RoundSettings>;
      if (!detail) return;
      if (detail.holeDisplayMode) {
        setHoleDisplayMode(detail.holeDisplayMode);
      }
      if (detail.holeTransitionPopup) {
        setHoleTransitionPopup(detail.holeTransitionPopup);
      }
      if (isCurrentUserLeader && session) {
        const nextSettings: RoundSettings = {
          holeDisplayMode: detail.holeDisplayMode || holeDisplayMode,
          holeTransitionPopup: detail.holeTransitionPopup || holeTransitionPopup,
        };
        const updated: RoundSession = {
          ...session,
          roundSettings: nextSettings,
          updatedAt: new Date().toISOString(),
        };
        updateSession(updated);
      }
    };
    window.addEventListener('parkon_round_settings_changed', handleSettingsChange);
    return () => window.removeEventListener('parkon_round_settings_changed', handleSettingsChange);
  }, [isCurrentUserLeader, session, holeDisplayMode, holeTransitionPopup]);

  // 👑 조장(기록원) 권한 이전/위임 함수
  const handleTransferLeader = (targetPlayerId: string) => {
    if (!session) return;
    const targetPlayer = session.players.find((p) => p.id === targetPlayerId);
    const updatedPlayers = session.players.map((p) => ({
      ...p,
      isLeader: p.id === targetPlayerId,
    }));
    const updatedSession = { ...session, players: updatedPlayers };
    setSession(updatedSession);
    updateSession(updatedSession);

    const targetName = targetPlayer?.name || '새 조장';
    setLeaderOnlyToast(
      isJapanese
        ? `👑 代表が [${targetName}] 様に変更されました。`
        : `👑 조장이 [${targetName}] 님으로 변경되었습니다.`
    );
    setTimeout(() => setLeaderOnlyToast(null), 3000);
  };

  // 조장 및 동반자 관리 모달 열기 (본인 이름 및 동반자 이름 유실 방지 자동 보정)
  const openPlayerEditModal = () => {
    if (!session || !session.players) return;
    const selfName = getDefaultSelfName(isJapanese);
    const syncedDraft = session.players.map((p, idx) => {
      const isSelf = p.isSelf ?? (idx === 0);
      let name = (p.name || '').trim();
      if (isSelf) {
        if (!name || isSampleOrPlaceholder(name)) {
          name = !isSampleOrPlaceholder(selfName) ? selfName : (isJapanese ? 'プレイヤー' : '플레이어');
        }
      } else {
        // 동반자 기본 이름(동반자1, 동반자 2 등)이면 입력창을 깨끗이 비워 바로 새 성명 입력 가능하도록
        if (isDefaultCompanionName(name)) {
          name = '';
        }
      }
      return {
        ...p,
        isSelf,
        name,
      };
    });
    setEditPlayersDraft(syncedDraft);
    setShowPlayerEditModal(true);
  };

  // Load round and course
  useEffect(() => {
    // 📱 새 조장 스마트폰으로 카톡 링크 열었을 때 경기 세션 즉시 복원 (Handoff)
    if (typeof window !== 'undefined') {
      // 대표님 원칙: 라운드 시작/진입 시 항상 화면 제일 최상단이 기준이 되도록 스크롤 초기화
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as any });
      try {
        const searchParams = new URLSearchParams(window.location.search);
        const handoffParam = searchParams.get('handoff');
        if (handoffParam) {
          const parsed = JSON.parse(decodeURIComponent(handoffParam));
          if (parsed && (parsed.id === roundId || !roundId)) {
            ParkOnStorage.saveCurrentRound(parsed);
            window.history.replaceState(window.history.state ?? {}, '', `/round/${parsed.id || roundId}`);
          }
        }
      } catch (e) {
        console.error('Failed to import handoff round session:', e);
      }
    }

    const active = ParkOnStorage.getCurrentRound();
    if (!active || active.id !== roundId) {
      // 🌐 원격 서버 룸에서 세션 복원 시도 (동반자 직접 입장 또는 새로고침 시 이탈 방지)
      const searchParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
      const rid = searchParams?.get('roomId') || roundId || 'latest';
      fetch(`/api/round/room?roomId=${encodeURIComponent(rid)}`)
        .then((res) => res.json())
        .then((data) => {
          if (data.success && data.room) {
            const searchUser = searchParams?.get('user')?.trim() || '';
            const rawName = ParkOnStorage.getUserDisplayName();
            const localName = typeof localStorage !== 'undefined' ? localStorage.getItem('parkon_player_name')?.trim() : '';
            const localCode = typeof localStorage !== 'undefined' ? localStorage.getItem('parkon_member_code')?.trim() : '';
            const effectiveName = searchUser || (rawName && rawName !== '플레이어' ? rawName : '') || localName || '';

            let restored: RoundSession = data.room.roundSession;
            if (!restored) {
              const allCourses = ParkOnStorage.getAllCourses();
              const courseObj = allCourses.find((c) => c.id === data.room.courseId) || allCourses[0];
              const letters = [data.room.courseLetter || 'A'];
              const COURSE_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'];
              const holeNumbers: number[] = [];
              letters.forEach((letStr) => {
                const cIdx = Math.max(0, COURSE_LETTERS.indexOf(letStr));
                for (let i = 1; i <= 9; i++) {
                  holeNumbers.push(cIdx * 9 + i);
                }
              });

              const initialPlayers: RoundPlayer[] = (data.room.players || []).map((p: any, idx: number) => {
                const scores: Record<number, number> = {};
                const obCount: Record<number, number> = {};
                holeNumbers.forEach((hNum) => {
                  const meta = courseObj?.holesMetadata?.find((m) => m.hole === hNum);
                  scores[hNum] = meta?.par || 3;
                  obCount[hNum] = 0;
                });
                return {
                  id: p.id || `p_${idx}_${Date.now()}`,
                  name: p.name,
                  isLeader: Boolean(p.isLeader || idx === 0),
                  scores,
                  obCount,
                  totalStrokes: Object.values(scores).reduce((a, b) => a + b, 0),
                  totalParDiff: 0,
                };
              });

              restored = {
                id: roundId || data.room.roomId,
                roomId: data.room.roomId,
                courseId: courseObj?.id || 'course_1',
                courseName: courseObj?.name || data.room.courseName || '파크골프장',
                startedAt: new Date().toISOString(),
                currentHole: data.room.startHoleIndex || 1,
                totalHoles: holeNumbers.length,
                selectedCourseLetters: letters,
                selectedHoleNumbers: holeNumbers,
                players: initialPlayers,
                status: 'IN_PROGRESS',
                holeStep: 'SCORING',
              };
            }

            if (restored.players && restored.players.length > 0) {
              let hasMatched = false;
              restored.players = restored.players.map((p: RoundPlayer) => {
                const isMe = Boolean(
                  (localCode && p.id === localCode) ||
                  (effectiveName && p.name && (p.name.trim().toLowerCase() === effectiveName.toLowerCase() || p.name.toLowerCase().includes(effectiveName.toLowerCase()) || effectiveName.toLowerCase().includes(p.name.toLowerCase())))
                );
                if (isMe) hasMatched = true;
                return { ...p, isSelf: isMe };
              });
              if (!hasMatched && restored.players.length > 0 && !localName && !localCode && !searchUser) {
                restored.players[0].isSelf = true;
              }
            }

            ParkOnStorage.saveCurrentRound(restored);
            setSession(restored);
            setCurrentHole(restored.currentHole || 1);
            if (restored.holeStep) {
              setHoleStep(restored.holeStep);
            }
            const allCourses = ParkOnStorage.getAllCourses();
            const foundCourse = allCourses.find((c) => c.id === restored.courseId) || allCourses[0];
            if (foundCourse) {
              setCourse(foundCourse);
            }
          } else {
            const completed = ParkOnStorage.getCompletedRounds().find((r) => r.id === roundId);
            if (completed) {
              router.replace(`/round/result?id=${roundId}`);
              return;
            }
            router.replace('/');
          }
        })
        .catch(() => {
          router.replace('/');
        });
      return;
    }

    // Sanitize session: ensure confirmedHoles and clean unconfirmed future scores
    let sanitizedSession = active;
    let confirmedHoles: number[] = active.confirmedHoles || [];

    if (!active.confirmedHoles) {
      const allHoles = (active.selectedHoleNumbers && active.selectedHoleNumbers.length > 0)
        ? active.selectedHoleNumbers
        : Array.from({ length: active.totalHoles || 9 }, (_, i) => i + 1);

      const currentIdx = Math.max(0, (active.currentHole || 1) - 1);
      const pastHoles = allHoles.slice(0, currentIdx);

      // Only past holes strictly before currentHole with scores are confirmed
      confirmedHoles = pastHoles.filter((hNum) =>
        active.players.some((p) => (p.scores?.[hNum] || 0) > 0)
      );

      // Clean unconfirmed future holes from scores so they don't corrupt totals
      const sanitizedPlayers = active.players.map((p) => {
        const cleanedScores: Record<number, number> = {};
        const cleanedOb: Record<number, number> = {};
        confirmedHoles.forEach((h) => {
          if (p.scores?.[h] !== undefined) cleanedScores[h] = p.scores[h];
          if (p.obCount?.[h] !== undefined) cleanedOb[h] = p.obCount[h];
        });
        const totalStrokes = confirmedHoles.reduce((acc, h) => acc + (cleanedScores[h] || 0), 0);
        return {
          ...p,
          scores: cleanedScores,
          obCount: cleanedOb,
          totalStrokes,
        };
      });

      sanitizedSession = {
        ...active,
        confirmedHoles,
        players: sanitizedPlayers,
      };
    }

    // 1번 조장 우선 배치 + 동반자 가나다순 정렬 및 본인 활동명 실시간 동기화
    const searchUser = typeof window !== 'undefined' ? (new URLSearchParams(window.location.search).get('user')?.trim() || '') : '';
    const basePlayers = sanitizedSession.players || active.players || [];
    const currentSelfName = searchUser || getDefaultSelfName(isJapanese);
    const syncedSelfPlayers = basePlayers.map((p, idx) => {
      const isSelf = searchUser
        ? Boolean(p.name && (p.name.trim().toLowerCase() === searchUser.toLowerCase() || p.name.toLowerCase().includes(searchUser.toLowerCase()) || searchUser.toLowerCase().includes(p.name.toLowerCase())))
        : (p.isSelf ?? (idx === 0));
      let name = p.name;
      if (isSelf && !isSampleOrPlaceholder(currentSelfName) && p.name !== currentSelfName && !searchUser) {
        name = currentSelfName;
      }
      return {
        ...p,
        name,
        scores: p.scores || {},
        obCount: p.obCount || {},
        isSelf,
      };
    });
    const sortedPlayers = sortPlayersByLeaderAndAlphabetical(syncedSelfPlayers);
    sanitizedSession = {
      ...sanitizedSession,
      players: sortedPlayers,
    };
    ParkOnStorage.saveCurrentRound(sanitizedSession);

    setSession(sanitizedSession);
    setCurrentHole(sanitizedSession.currentHole || 1);
    if (sanitizedSession.holeStep) {
      setHoleStep(sanitizedSession.holeStep);
    }

    const allCourses = ParkOnStorage.getAllCourses();
    const foundCourse = allCourses.find((c) => c.id === sanitizedSession.courseId) || allCourses[0];
    if (foundCourse && sanitizedSession.customHolesMetadata && sanitizedSession.customHolesMetadata.length > 0) {
      foundCourse.holesMetadata = sanitizedSession.customHolesMetadata;
      foundCourse.isSpecsVerified = true;
    }
    setCourse(foundCourse);

    // 🌐 실시간 룸 서버에 최신 세션(제원 Par, 4인 타수 등) 즉시 보장 (동반자 100% 일체화)
    try {
      fetch('/api/round/room', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'start',
          roomId: roundId,
          roundSession: sanitizedSession,
        }),
      }).catch(() => {});
    } catch (e) {}

    // [Task 1] 라운드 화면 꺼짐 방지(Wake Lock), 앱 이탈 시 즉시 기기 락 복구 및 15분 안전 타이머
    const cleanupWakeLockGuard = setupRoundWakeLockGuard({
      onStatusChange: (active) => setWakeLockActive(active),
      inactivityLimitMs: 15 * 60 * 1000, // 15분
    });

    // 햇빛 모드 상태 복원
    setSunlightModeState(ParkOnStorage.getSunlightMode());

    // 카운트 방식(0베이스 vs Par기준) 영구 상태 복원
    if (typeof window !== 'undefined') {
      if (sanitizedSession.countingMode === 'ZERO_BASE') {
        setCountingMode('ZERO_BASE');
      } else {
        setCountingMode('PAR_BASE');
        localStorage.setItem('parkon_counting_mode', 'PAR_BASE');
      }
      // 주최자로부터 심판으로 지정받아 입장한 링크인지 확인 (?referee=true or ?role=referee)
      const searchParams = new URLSearchParams(window.location.search);
      if (searchParams.get('referee') === 'true' || searchParams.get('role') === 'referee') {
        setShowRefereeInviteModal(true);
      }
    }

    // 스마트폰 뒤로가기는 전역 BackNavigationProvider + useBackHandler 스택이 통합 관리

    // 탭 닫기 전 자동 저장
    const handleBeforeUnload = () => {
      const current = ParkOnStorage.getCurrentRound();
      if (current) {
        ParkOnStorage.saveCurrentRound(current);
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    // 📶 강변 음영 지역 네트워크 감지 및 자동 동기화
    if (typeof window !== 'undefined') {
      setIsOnline(navigator.onLine);
      const handleOnline = () => {
        setIsOnline(true);
        setOfflineToast(isJapanese ? '📶 ネットワークが復旧しました。スコアが正常に同期されました。' : '📶 네트워크가 복구되었습니다. 스코어가 정상 동기화되었습니다.');
        setTimeout(() => setOfflineToast(null), 3500);
        const cur = ParkOnStorage.getCurrentRound();
        if (cur) ParkOnStorage.saveCurrentRound(cur);
      };
      const handleOffline = () => {
        setIsOnline(false);
        setOfflineToast(isJapanese ? '📶 [オフラインモード] 電波の届きにくいエリアです。スマホ内に100%安全に保存中です。' : '📶 [오프라인 모드] 음영 지역입니다. 스마트폰에 100% 안전하게 저장 중입니다.');
        setTimeout(() => setOfflineToast(null), 4000);
      };
      window.addEventListener('online', handleOnline);
      window.addEventListener('offline', handleOffline);

      return () => {
        cleanupWakeLockGuard();
        window.removeEventListener('beforeunload', handleBeforeUnload);
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
      };
    }

    return () => {
      cleanupWakeLockGuard();
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [roundId, router]);

  // 프로필 활동명 변경 또는 외부 플레이어 정보 변경 시 실시간 반영
  useEffect(() => {
    const handleProfileOrPlayerSync = () => {
      const active = ParkOnStorage.getCurrentRound();
      if (active && active.id === roundId && active.players) {
        setSession((prev) => {
          if (!prev) return active;
          return {
            ...prev,
            players: active.players,
          };
        });
      }
    };

    window.addEventListener('storage', handleProfileOrPlayerSync);
    window.addEventListener('parkon_profile_updated', handleProfileOrPlayerSync);
    window.addEventListener('parkon_round_player_sync', handleProfileOrPlayerSync);

    return () => {
      window.removeEventListener('storage', handleProfileOrPlayerSync);
      window.removeEventListener('parkon_profile_updated', handleProfileOrPlayerSync);
      window.removeEventListener('parkon_round_player_sync', handleProfileOrPlayerSync);
    };
  }, [roundId]);

  // Sync state to LocalStorage & Club Storage & Offline Backup & Realtime Broadcast
  const updateSession = useCallback((updated: RoundSession) => {
    // 🛡️ 로컬 조작 시각 및 적용 시각 최신화 (네트워크 지연된 stale 폴링에 의한 리바운드 차단)
    const now = Date.now();
    lastLocalActionTimeRef.current = now;
    lastAppliedUpdatedAtRef.current = now;
    const enriched: RoundSession = {
      ...updated,
      updatedAt: new Date(now).toISOString(),
    };
    setSession(enriched);
    ParkOnStorage.saveCurrentRound(enriched);

    // 강변 음영 지역 대비 전용 2중 오프라인 스냅샷 보관
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(
          'parkon_offline_score_backup',
          JSON.stringify({
            roundId: enriched.id,
            timestamp: new Date().toISOString(),
            data: enriched,
          })
        );
      } catch (e) {}
    }

    // 🌐 실시간 룸 서버 동기화 & Supabase Realtime 무지연 브로드캐스트 전송 (조장 <-> 동반자 전원 50ms 실시간 양방향 연동)
    const effectiveRoomId =
      enriched.roomId ||
      (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('roomId') : null) ||
      roundId ||
      '';

    try {
      fetch('/api/round/room', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'start',
          roomId: effectiveRoomId,
          roundSession: enriched,
        }),
      }).catch(() => {});

      if (effectiveRoomId) {
        const channel = supabase.channel(`room_${effectiveRoomId}`);
        channel.send({
          type: 'broadcast',
          event: 'score_updated',
          payload: {
            session: enriched,
          },
        });
      }

      if (typeof window !== 'undefined') {
        try {
          const bc = new BroadcastChannel('parkon_round_channel');
          bc.postMessage({
            type: 'SCORE_UPDATED',
            roomId: effectiveRoomId,
            roundId: enriched.id,
            holeStep: enriched.holeStep,
            currentHole: enriched.currentHole,
            session: enriched,
          });
          bc.close();
        } catch (e) {}

        try {
          localStorage.setItem(
            'parkon_active_round_sync_' + enriched.id,
            JSON.stringify({
              timestamp: Date.now(),
              roomId: effectiveRoomId,
              roundId: enriched.id,
              holeStep: enriched.holeStep,
              currentHole: enriched.currentHole,
              session: enriched,
            })
          );
          if (enriched.clubRoomId && enriched.clubGroupNumber) {
            localStorage.setItem(
              `parkon_group_active_${enriched.clubRoomId}_g${enriched.clubGroupNumber}`,
              JSON.stringify({
                active: true,
                holeStep: enriched.holeStep,
                currentHole: enriched.currentHole,
                roundId: enriched.id,
                timestamp: Date.now(),
              })
            );
          }
        } catch (e) {}
      }
    } catch (e) {}

    // Sync to ClubStorage if linked to club room
    if (updated.clubRoomId && updated.clubGroupNumber) {
      const playerUpdates = updated.players.map((p) => {
        const scores = p.scores || {};
        const holeKeys = Object.keys(scores).map(Number);
        const validHoles = holeKeys.filter((h) => scores[h] !== undefined && scores[h] > 0);
        return {
          playerId: p.id,
          playerName: p.name,
          scores,
          totalStrokes: p.totalStrokes || 0,
          parDiff: p.totalParDiff || 0,
          holesCompleted: validHoles.length,
        };
      });
      ClubStorage.updateGroupScores(updated.clubRoomId, updated.clubGroupNumber, playerUpdates);
    }
  }, []);

  // 🌐 실시간 멀티플레이어 세션 동기화 리스너 (조장 <-> 동반자 전원 실시간 스코어/홀스텝 연동)
  useEffect(() => {
    let isSubscribed = true;
    const effectiveRoomId =
      session?.roomId ||
      (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('roomId') : null) ||
      roundId ||
      '';

    const applyIncomingSession = (incoming: RoundSession) => {
      if (!incoming || !isSubscribed) return;

      // 0) 라운드 ID 검증: 현재 라운드 ID와 완전히 다른 방의 세션이면 절대 적용하지 않음!
      if (incoming.id && roundId && incoming.id !== roundId) {
        return;
      }

      // 🛡️ [대표님 특명 화면 흔들림/인타발 원천 차단 1: 수정 시각(updatedAt) 단방향 버전 가드]
      // 수신된 패킷의 시각이 이미 적용된 최신 시각보다 과거이면(1ms라도 과거이면), 지연 도착한 구버전 패킷이므로 즉시 폐기!
      const incomingTime = incoming.updatedAt ? new Date(incoming.updatedAt).getTime() : 0;
      if (incomingTime > 0) {
        if (incomingTime < lastAppliedUpdatedAtRef.current) {
          return; // Stale 패킷 폐기 (이전 홀로 되돌아가는 리바운드/화면 흔들림 100% 방지)
        }
        lastAppliedUpdatedAtRef.current = incomingTime;
      }

      // 🛡️ [대표님 특명 화면 흔들림/인타발 원천 차단 2: 동반자 홀 역행 방지 단방향 전진 가드]
      // 조장이 넘겨주는 것을 수신하는 동반자 폰에서도, 이미 앞선 홀로 진행된 상태라면 과거 홀 번호로 되돌아가지 않도록 방어!
      const isOlderHole = incoming.currentHole && incoming.currentHole < currentHoleRef.current;
      if (isOlderHole && incoming.status !== 'COMPLETED') {
        return; // 이전 홀로 튕겨 돌아가는 현상 완전 차단
      }

      // 🛡️ [대표님 특명 가드 3]: 조장 및 직접 조작 유저 로컬 2.5초 보호 가드
      const isRecentLocalAction = (Date.now() - lastLocalActionTimeRef.current) < 2500;

      // 1) 홀 진행 단계(holeStep: TEE_SHOT vs SCORING) 자동 동기화!
      if (incoming.holeStep && !isRecentLocalAction) {
        setHoleStep(incoming.holeStep);
        if (incoming.holeStep === 'SCORING') {
          setShowHoleSpecModal(false);
          setShowSpecConfirmStep(false);
        }
      }

      // 2) 현재 홀 번호 동기화 (최근 로컬 조작 중이 아닐 때만)
      if (incoming.currentHole && incoming.currentHole !== currentHole && !isRecentLocalAction) {
        setCurrentHole(incoming.currentHole);
      }

      // 3) 카운트 모드 동기화
      if (incoming.countingMode && incoming.countingMode !== countingMode) {
        setCountingMode(incoming.countingMode);
      }

      // 4) 현장 제원(Par, 거리m, 실측여부 등) 팀 전원 실시간 동기화!
      if (incoming.customHolesMetadata && incoming.customHolesMetadata.length > 0) {
        const customHoles = incoming.customHolesMetadata;
        setCourse((prevCourse) => {
          const all = ParkOnStorage.getAllCourses();
          const baseCourse = prevCourse || all.find((c) => c.id === incoming.courseId) || all[0];
          if (!baseCourse) return prevCourse;
          const mergedCourse: Course = {
            ...baseCourse,
            holesMetadata: customHoles,
            isSpecsVerified: true,
          };
          ParkOnStorage.updateCourse(mergedCourse);
          return mergedCourse;
        });
      }

      // 5) 선수 스코어 및 상태 병합 (내 isSelf 플래그는 보존)
      setSession((prev) => {
        if (!prev) return incoming;
        if (!incoming.players || incoming.players.length === 0) {
          return {
            ...prev,
            ...incoming,
            players: prev.players,
          };
        }
        const searchUser = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('user')?.trim() : '';
        const myPlayer = prev.players?.find((p) => p.isSelf);
        const myName = searchUser || myPlayer?.name;

        const mergedPlayers = (incoming.players || []).map((ip) => {
          const isMe = myName
            ? Boolean(ip.name && (ip.name.trim().toLowerCase() === myName.toLowerCase() || ip.name.toLowerCase().includes(myName.toLowerCase()) || myName.toLowerCase().includes(ip.name.toLowerCase())))
            : ip.isSelf;
          return {
            ...ip,
            scores: ip.scores || {},
            obCount: ip.obCount || {},
            isSelf: isMe,
          };
        });

        const merged: RoundSession = {
          ...prev,
          ...incoming,
          currentHole: isRecentLocalAction ? prev.currentHole : (incoming.currentHole || prev.currentHole),
          customHolesMetadata: incoming.customHolesMetadata || prev.customHolesMetadata,
          courseCompletedModal: incoming.courseCompletedModal !== undefined ? incoming.courseCompletedModal : prev.courseCompletedModal,
          holeStep: isRecentLocalAction ? prev.holeStep : (incoming.holeStep || prev.holeStep),
          players: mergedPlayers,
        };
        ParkOnStorage.saveCurrentRound(merged);
        return merged;
      });

      // 6) 9홀 코스 완주 선택 모달 실시간 동기화 (전원 동일 팝업 표출)
      if (incoming.courseCompletedModal !== undefined) {
        setCourseCompletedModalInfo(incoming.courseCompletedModal);
      }

      // 7) 🏁 조장이 경기 종료 확정 시, 동반자 전원 실시간 결과 화면으로 자동 이동!
      if (incoming.status === 'COMPLETED') {
        const localCurrent = ParkOnStorage.getCurrentRound();
        const rawDisplayName = ParkOnStorage.getUserDisplayName();
        const localPlayerName = typeof localStorage !== 'undefined' ? localStorage.getItem('parkon_player_name')?.trim() : '';
        const myName =
          session?.players?.find((p) => p.isSelf)?.name ||
          localCurrent?.players?.find((p) => p.isSelf)?.name ||
          (rawDisplayName && rawDisplayName !== '플레이어' ? rawDisplayName : '') ||
          localPlayerName ||
          '';

        let mergedForMe: RoundSession = {
          ...incoming,
          players: (incoming.players || []).map((p) => ({
            ...p,
            isSelf: Boolean(myName && p.name === myName),
          })),
        };
        if (!mergedForMe.players.some((p) => p.isSelf)) {
          mergedForMe.players = (incoming.players || []).map((p) => ({ ...p }));
        }
        ParkOnStorage.saveCompletedRound(mergedForMe);
        const rid = effectiveRoomId ? `?id=${incoming.id || roundId}&roomId=${encodeURIComponent(effectiveRoomId)}` : `?id=${incoming.id || roundId}`;
        router.replace(`/round/result${rid}`);
        return;
      }
    };

    // 0) BroadcastChannel 실시간 구독 (로컬 브라우저 창/탭 간 0ms 무지연 스코어/홀스텝 연동)
    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel('parkon_round_channel');
      bc.onmessage = (event) => {
        const data = event.data;
        if (!data || !isSubscribed) return;
        const matches =
          data.roundId === roundId ||
          data.roomId === effectiveRoomId ||
          data.roundId === effectiveRoomId ||
          data.session?.id === roundId ||
          data.session?.id === effectiveRoomId;
        if (matches && data.session) {
          applyIncomingSession(data.session);
        }
      };
    } catch (e) {}

    // 0-1) window storage 이벤트 구독 (크로스 탭 스토리지 즉시 감지)
    const handleStorage = (e: StorageEvent) => {
      if (!e.key || !isSubscribed) return;
      if (
        e.key === `parkon_active_round_sync_${roundId}` ||
        e.key === `parkon_active_round_sync_${effectiveRoomId}`
      ) {
        try {
          const parsed = JSON.parse(e.newValue || '{}');
          if (parsed && parsed.session) {
            applyIncomingSession(parsed.session);
          }
        } catch (err) {}
      }
    };
    window.addEventListener('storage', handleStorage);

    // Supabase Realtime 채널 구독 (외부 모바일 기기 간 50ms 무지연 스코어/홀스텝 양방향 연동)
    if (effectiveRoomId) {
      const channel = supabase.channel(`room_${effectiveRoomId}`, {
        config: {
          broadcast: { ack: true },
        },
      });

      channel
        .on('broadcast', { event: 'score_updated' }, ({ payload }) => {
          if (payload?.session && isSubscribed) {
            applyIncomingSession(payload.session);
          }
        })
        .subscribe();

      // DB / API fallback 1초 주기 폴링
      const pollRoom = async () => {
        try {
          const res = await fetch(`/api/round/room?roomId=${encodeURIComponent(effectiveRoomId)}`);
          if (res.ok) {
            const data = await res.json();
            if (data.success && data.room?.roundSession) {
              applyIncomingSession(data.room.roundSession);
            }
          }
        } catch (e) {}
      };

      pollRoom();
      const interval = setInterval(() => {
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
        void pollRoom();
      }, 5000);

      return () => {
        isSubscribed = false;
        if (bc) bc.close();
        window.removeEventListener('storage', handleStorage);
        clearInterval(interval);
        supabase.removeChannel(channel);
      };
    } else {
      return () => {
        isSubscribed = false;
        if (bc) bc.close();
        window.removeEventListener('storage', handleStorage);
      };
    }
  }, [session?.roomId, roundId]);

  // [대표님 특명]: 제원 미등록 시 차단 모달을 띄우지 않고 기본값(Par 3, -m) 패스
  // 라운드 최초 시작 시 심플 안내 1회만 표시:
  // "제원이 비어있는 홀은 라운드 중 상단 제원을 눌러 등록해주시면 감사하겠습니다."
  const hasShownSpecToastRef = useRef<boolean>(false);

  if (!mounted || !session || !course) {
    return (
      <div className="min-h-screen bg-stone-900 flex flex-col items-center justify-center p-6 text-center text-xs font-bold text-stone-300">
        <div className="w-8 h-8 border-3 border-emerald-400 border-t-transparent rounded-full animate-spin mb-3" />
        <p>{isJapanese ? 'スコアボード読み込み中...' : '파키 앱 - 스코어보드 불러오는 중...'}</p>
      </div>
    );
  }

  const COURSE_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'];

  // Helper to extract base hole (1..72), round number (1, 2, ...), course letter, and hole-in-course (1..9)
  const getHoleInfo = (hNum: number) => {
    const num = Number(hNum);
    const base = ((num - 1) % 1000) + 1;
    const round = Math.floor((num - 1) / 1000) + 1;
    const cIdx = Math.floor((base - 1) / 9);
    const cLetter = COURSE_LETTERS[cIdx] || 'A';
    const hInCourse = ((base - 1) % 9) + 1;
    return { num, base, round, cLetter, hInCourse, cIdx };
  };

  // Map sequential currentHole index (1-based) to actual hole number in course
  const actualHoleNumber = Number(
    session.selectedHoleNumbers && session.selectedHoleNumbers[currentHole - 1]
      ? session.selectedHoleNumbers[currentHole - 1]
      : currentHole
  );

  const isFirstHole = currentHole === 1;

  const currentHoleInfo = getHoleInfo(actualHoleNumber);
  const baseHoleNumber = currentHoleInfo.base;
  const currentRoundNumber = currentHoleInfo.round;
  const courseLetter = currentHoleInfo.cLetter;
  const holeInCourse = currentHoleInfo.hInCourse;


  // 1순위: session에 실시간 동기화된 customHolesMetadata (팀원 전원 즉각 일치)
  // 2순위: course.holesMetadata
  const activeHolesMetadata = (course?.holesMetadata && course.holesMetadata.length > 0) ? course.holesMetadata : (session?.customHolesMetadata || []);
  const holeMetadata = activeHolesMetadata.find((m) => Number(m.hole) === baseHoleNumber) || {
    hole: baseHoleNumber,
    par: 3,
    distanceMeter: 0,
    localRule: undefined,
    tip: undefined,
    isVerified: false,
  };



  // [대표님 지침]: 현장 고수 꿀팁 우선 반영
  const savedCrowdTip = course ? ParkOnStorage.getHoleTip(course.id, course.name, baseHoleNumber) : null;
  const currentEffectiveTip = savedCrowdTip || holeMetadata.tip;

  // [대표님 지침]: 엉터리 더미 제원 방지 & 실측 검증 여부 판별 (홀별 개별 검증)
  // 1) 개별 홀에 isVerified: true 가 있거나
  // 2) 사용자가 직접 기여한 실측 데이터(contributedBy)가 있는 경우에만 '공인 실측'으로 인정
  const isHoleVerified = Boolean(
    holeMetadata.isVerified === true ||
    holeMetadata.contributedBy
  );

  // [대표님 절대 원칙]: 단일 진실 공급원(Single Source of Truth) 확립
  // 공인 검증/실측 홀은 DB의 실제 Par(3/4/5), 미등록 홀은 예외 없이 무조건 Par 3 고정!
  const currentPar = isHoleVerified ? (Number(holeMetadata.par) || 3) : 3;

  // Helper to determine which course letter a hole belongs to
  const getCourseLetterForHole = (hNum: number) => {
    return getHoleInfo(hNum).cLetter;
  };

  // Holes progression and cumulative calculations
  const allHolesInSession = (session.selectedHoleNumbers && session.selectedHoleNumbers.length > 0)
    ? session.selectedHoleNumbers
    : Array.from({ length: session.totalHoles || 9 }, (_, i) => i + 1);

  // Confirmed holes list: only holes where user tapped [확인] or [다음 홀 이동]
  const confirmedHoles: number[] = session.confirmedHoles || [];

  // Helper to determine which holes have officially been confirmed and scored for a player
  const getPlayerConfirmedHoles = (player: RoundPlayer) => {
    return confirmedHoles.filter((hNum) => (player.scores?.[hNum] || 0) > 0);
  };

  // Segment calculation for course-by-course cards and integrated averages
  const allHoleInfos = allHolesInSession.map(getHoleInfo);

  const distinctSegments: Array<{ cLetter: string; round: number; cIdx: number }> = [];
  allHoleInfos.forEach((info) => {
    if (!distinctSegments.some((s) => s.cLetter === info.cLetter && s.round === info.round)) {
      distinctSegments.push({ cLetter: info.cLetter, round: info.round, cIdx: info.cIdx });
    }
  });

  const roundsPerLetter: Record<string, number> = {};
  distinctSegments.forEach((s) => {
    roundsPerLetter[s.cLetter] = (roundsPerLetter[s.cLetter] || 0) + 1;
  });

  const courseSegments = distinctSegments.map((seg) => {
    const roundOffset = (seg.round - 1) * 1000;
    const courseStartHole = seg.cIdx * 9 + 1;
    const fullHoles = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => roundOffset + courseStartHole + i);
    const confirmedInSeg = fullHoles.filter((h) => confirmedHoles.includes(h));
    const playedCount = confirmedInSeg.length;
    const isCompleted = playedCount >= 9;

    const segmentPar = confirmedInSeg.reduce((sum, h) => {
      const base = ((h - 1) % 1000) + 1;
      const meta = activeHolesMetadata?.find((m) => Number(m.hole) === base);
      const isVerified = Boolean(meta?.isVerified === true || meta?.contributedBy);
      return sum + (isVerified ? (Number(meta?.par) || 3) : 3);
    }, 0);

    const title = roundsPerLetter[seg.cLetter] > 1 || seg.round > 1
      ? `${seg.cLetter}코스 (${seg.round}회차)`
      : `${seg.cLetter}코스`;

    const playerSummaries = session.players.map((p) => {
      const strokes = confirmedInSeg.reduce((sum, h) => sum + (p.scores?.[h] || 0), 0);
      const diff = strokes - segmentPar;
      const avgHole = playedCount > 0 ? (strokes / playedCount).toFixed(2) : '0.00';

      const holeDetails = fullHoles.map((hNum, i) => {
        const base = ((hNum - 1) % 1000) + 1;
        const meta = activeHolesMetadata?.find((m) => Number(m.hole) === base);
        const isVerified = Boolean(meta?.isVerified === true || meta?.contributedBy);
        const par = isVerified ? (Number(meta?.par) || 3) : 3;
        const isConfirmed = confirmedHoles.includes(hNum);
        const s = isConfirmed ? p.scores?.[hNum] : undefined;
        const d = s !== undefined ? s - par : undefined;
        return {
          hNum,
          baseHole: base,
          holeInCourse: i + 1,
          par,
          isConfirmed,
          strokes: s,
          diff: d,
        };
      });

      return {
        player: p,
        strokes,
        diff,
        avgHole,
        playedCount,
        holeDetails,
      };
    });

    return {
      segmentKey: `${seg.cLetter}_${seg.round}`,
      courseLetter: seg.cLetter,
      roundNumber: seg.round,
      title,
      fullHoles,
      confirmedInSeg,
      playedCount,
      isCompleted,
      segmentPar,
      playerSummaries,
    };
  }).filter((seg) => seg.playedCount > 0 || seg.fullHoles.includes(actualHoleNumber));

  // Integrated course groups (e.g. C코스 1차 + 2차 combined averages)
  const uniqueLettersInSegments = Array.from(new Set(courseSegments.map((s) => s.courseLetter)));

  const integratedCourseGroups = uniqueLettersInSegments.map((cLetter) => {
    const segs = courseSegments.filter((s) => s.courseLetter === cLetter);
    const totalPlayedHoles = segs.reduce((sum, s) => sum + s.playedCount, 0);
    const totalPar = segs.reduce((sum, s) => sum + s.segmentPar, 0);

    const playerStats = session.players.map((p) => {
      const totalStrokes = segs.reduce((sum, s) => {
        const pSummary = s.playerSummaries.find((ps) => ps.player.id === p.id);
        return sum + (pSummary?.strokes || 0);
      }, 0);
      const diff = totalStrokes - totalPar;
      const avgPerHole = totalPlayedHoles > 0 ? (totalStrokes / totalPlayedHoles).toFixed(2) : '0.00';
      const converted9Hole = totalPlayedHoles > 0 ? ((totalStrokes / totalPlayedHoles) * 9).toFixed(1) : '0.0';

      const roundBreakdowns = segs.map((s) => {
        const pSummary = s.playerSummaries.find((ps) => ps.player.id === p.id);
        return {
          title: s.title,
          strokes: pSummary?.strokes || 0,
          playedCount: s.playedCount,
          diff: pSummary?.diff || 0,
          avgPerHole: pSummary?.avgHole || '0.00',
        };
      });

      return {
        player: p,
        totalStrokes,
        diff,
        avgPerHole,
        converted9Hole,
        roundBreakdowns,
      };
    });

    return {
      courseLetter: cLetter,
      totalRounds: segs.length,
      totalPlayedHoles,
      totalPar,
      segments: segs,
      playerStats,
    };
  });

  // Overall player rankings & averages
  const overallPlayerRankings = session.players
    .map((p, idx) => {
      const pConfirmed = getPlayerConfirmedHoles(p);
      const pStrokes = pConfirmed.reduce((sum, h) => sum + (p.scores?.[h] || 0), 0);
      const pPar = pConfirmed.reduce((sum, h) => {
        const base = ((h - 1) % 1000) + 1;
        const meta = course.holesMetadata?.find((m) => Number(m.hole) === base);
        return sum + Number(meta?.par || 3);
      }, 0);
      const diff = pStrokes - pPar;
      const avgPerHole = pConfirmed.length > 0 ? (pStrokes / pConfirmed.length).toFixed(2) : '0.00';
      const converted9Hole = pConfirmed.length > 0 ? ((pStrokes / pConfirmed.length) * 9).toFixed(1) : '0.0';
      const converted18Hole = pConfirmed.length > 0 ? ((pStrokes / pConfirmed.length) * 18).toFixed(1) : '0.0';

      return {
        player: p,
        originalIdx: idx,
        strokes: pStrokes,
        diff,
        scoredCount: pConfirmed.length,
        avgPerHole,
        converted9Hole,
        converted18Hole,
      };
    })
    .sort((a, b) => a.strokes - b.strokes);

  // Change strokes for a player
  const changeStroke = (playerId: string, delta: number) => {
    if (!isCurrentUserLeader) {
      const leaderName = currentLeaderPlayer?.name || '조장';
      setLeaderOnlyToast(
        isJapanese
          ? `👑 スコア入力は代表(${leaderName})のみ可能です。`
          : `👑 스코어 입력은 조장(${leaderName})님만 가능합니다.`
      );
      setTimeout(() => setLeaderOnlyToast(null), 3000);
      return;
    }

    const target = session.players.find((p) => p.id === playerId);
    if (target?.isOut) return;

    const curConfirmed = session.confirmedHoles || [];
    let touchedNewStrokes = 0;
    const updatedPlayers = session.players.map((p) => {
      if (p.id !== playerId || p.isOut) return p;
      const defaultStroke = countingMode === 'ZERO_BASE' ? 0 : currentPar;
      const currentStrokes = p.scores?.[actualHoleNumber] ?? defaultStroke;
      const minStroke = countingMode === 'ZERO_BASE' ? 0 : 1;
      const newStrokes = Math.max(minStroke, currentStrokes + delta);
      touchedNewStrokes = newStrokes;

      const newScores = { ...(p.scores || {}), [actualHoleNumber]: newStrokes };
      const totalStrokes = curConfirmed.reduce(
        (acc, hNum) => acc + (newScores[hNum] || 0),
        0
      );

      return {
        ...p,
        scores: newScores,
        totalStrokes,
      };
    });

    const updatedSession: RoundSession = {
      ...session,
      players: updatedPlayers,
    };
    updateSession(updatedSession);
    if (touchedNewStrokes > 0) {
      notifyHybridTouchScore(playerId, touchedNewStrokes);
    }
  };

  // [일반골프] 퍼트 수 원터치 기록 (0, 1, 2, 3, 4+)
  const setPlayerPutts = (playerId: string, puttsCount: number) => {
    if (!session) return;
    const updatedPlayers = session.players.map((p) => {
      if (p.id !== playerId || p.isOut) return p;
      return {
        ...p,
        putts: { ...(p.putts || {}), [actualHoleNumber]: puttsCount },
      };
    });
    updateSession({ ...session, players: updatedPlayers });
  };

  // [일반골프] 티샷 결과 원터치 기록
  const setPlayerTeeShot = (playerId: string, result: GolfTeeShotResult) => {
    if (!session) return;
    const updatedPlayers = session.players.map((p) => {
      if (p.id !== playerId || p.isOut) return p;
      return {
        ...p,
        teeShots: { ...(p.teeShots || {}), [actualHoleNumber]: result },
      };
    });
    updateSession({ ...session, players: updatedPlayers });
  };

  // One-touch OB +2 Button
  const handleOB = (playerId: string) => {
    if (!isCurrentUserLeader) {
      const leaderName = currentLeaderPlayer?.name || '조장';
      setLeaderOnlyToast(
        isJapanese
          ? `👑 OB入力は代表(${leaderName})のみ可能です。`
          : `👑 OB 입력은 조장(${leaderName})님만 가능합니다.`
      );
      setTimeout(() => setLeaderOnlyToast(null), 3000);
      return;
    }

    const target = session.players.find((p) => p.id === playerId);
    if (target?.isOut) return;

    const curConfirmed = session.confirmedHoles || [];
    let obNewStrokes = 0;
    const updatedPlayers = session.players.map((p) => {
      if (p.id !== playerId || p.isOut) return p;
      const defaultStroke = countingMode === 'ZERO_BASE' ? 0 : currentPar;
      const currentStrokes = p.scores?.[actualHoleNumber] ?? defaultStroke;
      const currentOb = p.obCount?.[actualHoleNumber] ?? 0;

      obNewStrokes = currentStrokes + 2;
      const newScores = { ...(p.scores || {}), [actualHoleNumber]: obNewStrokes };
      const newOb = { ...(p.obCount || {}), [actualHoleNumber]: currentOb + 1 };
      const totalStrokes = curConfirmed.reduce(
        (acc, hNum) => acc + (newScores[hNum] || 0),
        0
      );

      return {
        ...p,
        scores: newScores,
        obCount: newOb,
        totalStrokes,
      };
    });

    updateSession({ ...session, players: updatedPlayers });
    if (obNewStrokes > 0) {
      notifyHybridTouchScore(playerId, obNewStrokes);
    }
  };

  // 🎙️ 장갑 모드 음성 입력 전용: 선수 실제 타수(+선택 OB) 즉시 반영
  const handleVoiceSetPlayerScore = (playerId: string, actualStrokes: number, addOb?: boolean) => {
    if (!session || !isCurrentUserLeader) return;
    const clamped = Math.max(1, Math.min(15, Math.round(actualStrokes)));
    const curConfirmed = session.confirmedHoles || [];
    const updatedPlayers = session.players.map((p) => {
      if (p.id !== playerId || p.isOut) return p;
      const newScores = { ...(p.scores || {}), [actualHoleNumber]: clamped };
      const currentOb = p.obCount?.[actualHoleNumber] ?? 0;
      const newOb = addOb
        ? { ...(p.obCount || {}), [actualHoleNumber]: currentOb + 1 }
        : (p.obCount || {});
      const totalStrokes = curConfirmed.reduce(
        (acc, hNum) => acc + (newScores[hNum] || 0),
        0
      );
      return {
        ...p,
        scores: newScores,
        obCount: newOb,
        totalStrokes,
      };
    });
    updateSession({ ...session, players: updatedPlayers });
  };

  // 🎙️ 장갑 모드 음성 입력 전용: 티샷 시작(TEE_SHOT -> SCORING) 전환
  const handleVoiceConfirmTeeShot = () => {
    if (!session) return;
    lastLocalActionTimeRef.current = Date.now();
    setHoleStep('SCORING');
    const updated: RoundSession = {
      ...session,
      holeStep: 'SCORING',
      status: 'IN_PROGRESS',
      updatedAt: new Date().toISOString(),
    };
    updateSession(updated);
  };

  // Reset to default for player (0베이스면 0타로 리셋, Par기준이면 해당 홀 기준타수(Par)로 리셋)
  const resetToPar = (playerId: string) => {
    if (!isCurrentUserLeader) {
      const leaderName = currentLeaderPlayer?.name || '조장';
      setLeaderOnlyToast(
        isJapanese
          ? `👑 スコアリセットは代表(${leaderName})のみ可能です。`
          : `👑 스코어 리셋은 조장(${leaderName})님만 가능합니다.`
      );
      setTimeout(() => setLeaderOnlyToast(null), 3000);
      return;
    }

    const target = session.players.find((p) => p.id === playerId);
    if (target?.isOut) return;

    const curConfirmed = session.confirmedHoles || [];
    const resetScore = countingMode === 'ZERO_BASE' ? 0 : currentPar;
    const updatedPlayers = session.players.map((p) => {
      if (p.id !== playerId || p.isOut) return p;
      const newScores = { ...p.scores, [actualHoleNumber]: resetScore };
      const newObCount = { ...(p.obCount || {}), [actualHoleNumber]: 0 };
      const totalStrokes = curConfirmed.reduce(
        (acc, hNum) => acc + (newScores[hNum] || 0),
        0
      );
      return {
        ...p,
        scores: newScores,
        obCount: newObCount,
        totalStrokes,
      };
    });
    updateSession({ ...session, players: updatedPlayers });
  };

  // Available courses for this facility
  const totalNumCourses = course.totalCourses || Math.max(1, Math.round(course.totalHoles / 9));
  const allAvailableLetters = COURSE_LETTERS.slice(0, Math.max(1, totalNumCourses));

  // Open course and hole picker modal (조장 전용)
  const openCoursePicker = () => {
    if (!isCurrentUserLeader) return;
    setPickerCourseLetter(courseLetter);
    setPickerHoleNumber(holeInCourse);
    setPickerRoundNumber(currentRoundNumber || 1);
    setShowCoursePicker(true);
  };

  // 🔔 맑은 "띵~똥!" 차임벨 효과음 (Web Audio API 신디사이저 무지연 즉각 합성)
  const playDingDong = () => {
    if (typeof window === 'undefined') return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        ctx.resume();
      }
      const now = ctx.currentTime;
      // 1음: "띵" (A5 880Hz, 맑고 경쾌한 높은 톤)
      const osc1 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(880, now);
      gain1.gain.setValueAtTime(0.28, now);
      gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      osc1.connect(gain1);
      gain1.connect(ctx.destination);
      osc1.start(now);
      osc1.stop(now + 0.35);

      // 2음: "똥" (D5 587.33Hz, 0.16초 후 부드러운 안도감의 톤)
      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(587.33, now + 0.16);
      gain2.gain.setValueAtTime(0.001, now);
      gain2.gain.setValueAtTime(0.32, now + 0.16);
      gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
      osc2.connect(gain2);
      gain2.connect(ctx.destination);
      osc2.start(now + 0.16);
      osc2.stop(now + 0.65);
    } catch (e) {
      // Ignore audio synthesis fallback
    }
  };

  // 실제 현재 홀 점수 확정 및 저장 실행 함수
  const executeConfirmHoleSave = () => {
    if (!session) return;

    // 1. Add current hole to confirmedHoles if not already present
    const currentConfirmed = session.confirmedHoles ? [...session.confirmedHoles] : [];
    if (!currentConfirmed.includes(actualHoleNumber)) {
      currentConfirmed.push(actualHoleNumber);
    }

    // 2. Lock in score for current hole for active players (preserve departed isOut players)
    const updatedPlayers = session.players.map((p) => {
      if (p.isOut || restingPlayerIds.includes(p.id)) return p;
      const defaultVal = countingMode === 'ZERO_BASE' ? 0 : currentPar;
      const currentVal = p.scores?.[actualHoleNumber] ?? defaultVal;
      const newScores = { ...(p.scores || {}), [actualHoleNumber]: currentVal };
      const newOb = { ...(p.obCount || {}), [actualHoleNumber]: p.obCount?.[actualHoleNumber] ?? 0 };
      const totalStrokes = currentConfirmed.reduce(
        (sum, hNum) => sum + (newScores[hNum] || 0),
        0
      );
      return {
        ...p,
        scores: newScores,
        obCount: newOb,
        totalStrokes,
      };
    });

    const updatedSession = {
      ...session,
      confirmedHoles: currentConfirmed,
      players: updatedPlayers,
    };
    updateSession(updatedSession);

    // 🔔 띵똥 소리 및 드르륵 햅틱 진동 즉시 발동
    playDingDong();
    if (typeof window !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate?.([60, 40, 60]); // 드르륵 2회 햅틱 진동
      } catch (e) {
        // Ignore vibration errors
      }
    }

    setConfirmedFeedback(true);
    setTimeout(() => {
      setConfirmedFeedback(false);
    }, 2000);

    // 🎉 [대표님 특명 현장 표준]: 9번 홀 타수 확정(확인) 시 즉시 CourseStampModal 출현!
    const currentHoleInfo = getHoleInfo(actualHoleNumber);
    const is9HolesCompleted = currentHoleInfo.hInCourse === 9;

    if (is9HolesCompleted) {
      const numCourses = course
        ? course.totalCourses || Math.max(1, Math.round((course.totalHoles || 18) / 9))
        : 4;
      const availableLetters = COURSE_LETTERS.slice(0, numCourses);
      const currCourseIdx = Math.max(0, COURSE_LETTERS.indexOf(currentHoleInfo.cLetter));
      const nextCourseIdx = (currCourseIdx + 1) % (availableLetters.length || 1);
      const nextRecommendedLetter = availableLetters[nextCourseIdx] || 'A';

      const modalInfo: CourseCompletionModalInfo = {
        isOpen: true,
        completedCourseLetter: currentHoleInfo.cLetter,
        completedRoundNumber: currentHoleInfo.round,
        completedHolesCount: currentConfirmed.length,
        nextRecommendedLetter,
      };

      const blocks = buildCourseBlocksFromSession({
        ...session,
        confirmedHoles: currentConfirmed,
        players: updatedPlayers,
      }, course || undefined);

      setCourseCompletedModalInfo(modalInfo);
      updateSession({
        ...updatedSession,
        courseCompletedModal: modalInfo,
        blocks,
      });
      return;
    }
  };

  // D. [ ✅ 확인(저장) ] 버튼 검증 로직 강화 (동반자 확인 피드백 + 조장 최종 확정)
  const handleConfirmHole = () => {
    if (!isCurrentUserLeader) {
      const leaderName = currentLeaderPlayer?.name || '조장';
      // 동반자에게 즉각적인 만족감 및 타수 확인 피드백 부여 (햅틱 + 딩동 차임벨)
      try {
        playDingDong();
      } catch (e) {}
      if (typeof window !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate?.(50);
        } catch (e) {}
      }
      setConfirmedFeedback(true);
      setTimeout(() => setConfirmedFeedback(false), 2000);
      setLeaderOnlyToast(
        isJapanese
          ? `✅ スコア確認完了！👍 (公式確定・次ホール移動は代表[${leaderName}]様が統括します)`
          : `✅ 내 타수 확인 완료! 👍 (공식 기록 확정 및 다음 홀 이동은 조장[${leaderName}]님이 총괄합니다)`
      );
      setTimeout(() => setLeaderOnlyToast(null), 3000);
      return;
    }

    if (!session || !session.players) return;

    // 현재 활성 상태인 모든 플레이어의 타수 및 휴식 상태 검증
    const warningList = session.players
      .filter((p) => !p.isOut && (restingPlayerIds.includes(p.id) || (p.scores?.[actualHoleNumber] ?? (countingMode === 'ZERO_BASE' ? 0 : currentPar)) <= 0))
      .map((p) => `${p.name}(${restingPlayerIds.includes(p.id) ? (isJapanese ? '休憩' : isEnglish ? 'Rest' : '휴식') : (isJapanese ? '未入力' : isEnglish ? 'Unentered' : '미입력')})`)
      .join(', ');

    if (warningList) {
      setSaveWarningNames(warningList);
      setIsSaveWarningModalOpen(true);
      return;
    }

    executeConfirmHoleSave();
    // 🌟 [사용자 요청]: 타수 확인(저장) 버튼 클릭 시 '타수 저장 완료. 다음 홀로 이동할까요?' 팝업 표출
    const currentHoleInfo = getHoleInfo(actualHoleNumber);
    if (currentHoleInfo.hInCourse !== 9) {
      setIsHoleConfirmModalOpen(true);
    }
  };

  // ⛳ 1. [확인] 클릭 시 3단 액션 모달 핸들러
  const handleConfirmNextHole = () => {
    setIsHoleConfirmModalOpen(false);
    handleNextHole();
  };

  const handleConfirmStayHole = () => {
    setIsHoleConfirmModalOpen(false);
  };

  const handleConfirmFinishFromModal = () => {
    setIsHoleConfirmModalOpen(false);
    setIsRoundSaveOptionModalOpen(true);
  };

  // 💾 2. 경기 종료 시 '기록 저장 여부' 분기 모달 핸들러
  const handleSaveAndFinishRound = () => {
    setIsRoundSaveOptionModalOpen(false);
    executeFinishRound(true);
  };

  const handleDiscardAndExitHome = () => {
    setIsRoundSaveOptionModalOpen(false);
    ParkOnStorage.clearCurrentRound();
    router.push('/');
  };

  const handleCloseRoundSaveOptionModal = () => {
    setIsRoundSaveOptionModalOpen(false);
  };

  // A. [경기 종료] 클릭 시 분기 핸들러 (2차 기록 저장 모달로 연계)
  const handleExitWithCurrentHole = () => {
    setIsExitModalOpen(false);
    executeConfirmHoleSave();
    setTimeout(() => {
      setIsRoundSaveOptionModalOpen(true);
    }, 150);
  };

  const handleExitWithoutCurrentHole = () => {
    setIsExitModalOpen(false);
    if (session) {
      const currentConfirmed = (session.confirmedHoles || []).filter((h) => h !== actualHoleNumber);
      const updatedPlayers = session.players.map((p) => {
        const sc = { ...p.scores };
        delete sc[actualHoleNumber];
        const ob = { ...p.obCount };
        delete ob[actualHoleNumber];
        const total = currentConfirmed.reduce((sum, hNum) => sum + (sc[hNum] || 0), 0);
        return { ...p, scores: sc, obCount: ob, totalStrokes: total };
      });
      const updatedSession = { ...session, confirmedHoles: currentConfirmed, players: updatedPlayers };
      setSession(updatedSession);
      updateSession(updatedSession);
    }
    setTimeout(() => {
      setIsRoundSaveOptionModalOpen(true);
    }, 150);
  };

  // B. [잠시 빠지기] 및 코스 이동 시 기록자 위임 소스 구분
  const handleDelegateAndSwitchCourse = () => {
    setDelegateSource('SWITCH');
    setIsSwitchCourseModalOpen(false);
    setIsLeaderDelegateModalOpen(true);
  };

  const handleTriggerRest = (player?: RoundPlayer) => {
    setDelegateSource('REST');
    if (!session || !session.players) return;
    const target = player || session.players.find((p) => p.isSelf) || session.players[0];
    if (!target) return;
    setTargetRestPlayer(target);

    // 기록자(조장) 본인이 빠지는 경우: 다른 동반자가 있으면 기록자 위임 팝업 선행
    const isTargetLeader = target.isLeader || (target.isSelf && isCurrentUserLeader);
    const otherCompanions = session.players.filter((p) => p.id !== target.id);

    if (isTargetLeader && otherCompanions.length > 0) {
      setIsLeaderDelegateModalOpen(true);
    } else {
      setIsRestModalOpen(true);
    }
  };

  const handleSelectNewLeader = (newLeaderId: string) => {
    handleTransferLeader(newLeaderId);
    setIsLeaderDelegateModalOpen(false);
    if (delegateSource === 'SWITCH') {
      openCoursePicker();
    } else {
      setIsRestModalOpen(true);
    }
  };

  const handleRestAfterCurrentHole = () => {
    if (!targetRestPlayer || !session) return;
    setIsRestModalOpen(false);
    setLeaderOnlyToast(`${targetRestPlayer.name}님은 이번 홀 플레이 후 다음 홀부터 휴식 처리됩니다. ☕`);
    setTimeout(() => setLeaderOnlyToast(null), 3000);
  };

  const handleRestFromCurrentHole = () => {
    if (!targetRestPlayer || !session) return;
    const updatedPlayers = session.players.map((p) => {
      if (p.id === targetRestPlayer.id) {
        const sc = { ...p.scores };
        delete sc[actualHoleNumber];
        return { ...p, scores: sc };
      }
      return p;
    });
    setRestingPlayerIds((prev) => (prev.includes(targetRestPlayer.id) ? prev : [...prev, targetRestPlayer.id]));
    const updatedSession = { ...session, players: updatedPlayers };
    setSession(updatedSession);
    updateSession(updatedSession);
    setIsRestModalOpen(false);
    setLeaderOnlyToast(`${targetRestPlayer.name}님이 이번 홀부터 즉시 휴식 처리되었습니다. ☕`);
    setTimeout(() => setLeaderOnlyToast(null), 3000);
  };

  // C. [다른 코스 이동] 분기 핸들러
  const handleSwitchWithCurrentHole = () => {
    setIsSwitchCourseModalOpen(false);
    executeConfirmHoleSave();
    setTimeout(() => {
      openCoursePicker();
    }, 200);
  };

  const handleSwitchWithoutCurrentHole = () => {
    setIsSwitchCourseModalOpen(false);
    openCoursePicker();
  };

  // Switch to another course and hole (e.g. B코스 5번 홀 or C코스 2회차)
  const handleSwitchCourse = (targetLetter: string, targetHoleNum: number = 1, targetRoundNum: number = 1) => {
    const targetIdx = COURSE_LETTERS.indexOf(targetLetter);
    if (targetIdx < 0) return;

    const courseStartHole = targetIdx * 9 + 1;
    const roundOffset = (targetRoundNum - 1) * 1000;
    const targetSpecificHoleNumber = roundOffset + courseStartHole + (targetHoleNum - 1);

    const currentHoles = session.selectedHoleNumbers ? [...session.selectedHoleNumbers] : [];
    
    // Check if target specific hole already exists in session
    const existingHoleIdx = currentHoles.indexOf(targetSpecificHoleNumber);
    if (existingHoleIdx >= 0) {
      // If target hole already in session, just navigate to it
      const targetCurrentHole = existingHoleIdx + 1;
      const targetActualHole = targetSpecificHoleNumber;
      const targetBaseHole = ((Number(targetActualHole) - 1) % 1000) + 1;
      const targetMeta = activeHolesMetadata.find((m) => Number(m.hole) === targetBaseHole);
      const targetIsVerified = Boolean(targetMeta?.isVerified === true || targetMeta?.contributedBy);
      const targetHolePar = targetIsVerified ? (Number(targetMeta?.par) || 3) : 3;
      const targetDefaultStroke = countingMode === 'ZERO_BASE' ? 0 : targetHolePar;

      const currentConfirmed = session.confirmedHoles || [];
      const updatedPlayers = session.players.map((p) => {
        if (p.isOut || restingPlayerIds.includes(p.id)) return p;
        if (!currentConfirmed.includes(targetActualHole)) {
          return {
            ...p,
            scores: {
              ...p.scores,
              [targetActualHole]: targetDefaultStroke,
            },
          };
        }
        return p;
      });

      setCurrentHole(targetCurrentHole);
      setHoleStep('SCORING');
      setRestingPlayerIds([]);
      updateSession({ ...session, currentHole: targetCurrentHole, holeStep: 'SCORING', players: updatedPlayers, updatedAt: new Date().toISOString() });
      setShowCoursePicker(false);
      window.scrollTo({ top: 0, behavior: 'instant' as any });
      return;
    }

    // Switching to a NEW course or NEW round!
    // Keep played holes up to currentHole and remove unplayed previous holes
    const playedSoFarHoles = currentHoles.slice(0, currentHole);
    const unplayedPrevHoles = currentHoles.slice(currentHole);

    // Generate 9 holes for the new course starting from targetHoleNum
    const newCourseHoles = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(
      (i) => roundOffset + courseStartHole + ((targetHoleNum - 1 + i) % 9)
    );

    const updatedHolesList = [...playedSoFarHoles, ...newCourseHoles];
    const targetCurrentHole = playedSoFarHoles.length + 1; // 1st hole of the new course!

    const updatedCourses = session.selectedCourseLetters ? [...session.selectedCourseLetters] : [];
    if (!updatedCourses.includes(targetLetter)) {
      updatedCourses.push(targetLetter);
    }

    // Retain only confirmed holes from previous courses
    const updatedConfirmedHoles = (session.confirmedHoles || []).filter(
      (hNum) => !unplayedPrevHoles.includes(hNum)
    );

    // Clean players' scores: remove unplayed previous holes and ensure new holes are unplayed/empty
    const updatedPlayers = session.players.map((p) => {
      const newScores = { ...p.scores };
      const newOb = { ...p.obCount };

      unplayedPrevHoles.forEach((unplayedHNum) => {
        delete newScores[unplayedHNum];
        delete newOb[unplayedHNum];
      });

      // Crucial: ensure newCourseHoles have no phantom scores until confirmed or entered!
      newCourseHoles.forEach((hNum) => {
        delete newScores[hNum];
        delete newOb[hNum];
      });

      const totalStrokes = updatedConfirmedHoles.reduce(
        (acc, hNum) => acc + (newScores[hNum] || 0),
        0
      );

      return {
        ...p,
        scores: newScores,
        obCount: newOb,
        totalStrokes,
      };
    });

    const updatedSession: RoundSession = {
      ...session,
      currentHole: targetCurrentHole,
      totalHoles: updatedHolesList.length,
      selectedCourseLetters: updatedCourses,
      selectedHoleNumbers: updatedHolesList,
      confirmedHoles: updatedConfirmedHoles,
      players: updatedPlayers,
    };

    setCurrentHole(targetCurrentHole);
    setHoleStep('SCORING');
    setRestingPlayerIds([]);
    updateSession({ ...updatedSession, holeStep: 'SCORING' });
    setShowCoursePicker(false);
    window.scrollTo({ top: 0, behavior: 'instant' as any });
  };

  // 🎉 [대표님 특명 현장 표준] 매 9홀 완주 후 다음 코스로 연장 이동
  const handleProceedToNextCourse = (targetCourseLetter?: string) => {
    if (!session) return;
    const letterToUse = targetCourseLetter || courseCompletedModalInfo?.nextRecommendedLetter || 'A';
    const targetIdx = Math.max(0, COURSE_LETTERS.indexOf(letterToUse));
    const neededCourses = targetIdx + 1;

    // 🌟 [대표님 지시]: 신규 코스(C, D 등) 추가 시 구장 정보 및 빅데이터 즉시 확장 반영
    if (course && neededCourses > (course.totalCourses || 2)) {
      const newTotalCourses = neededCourses;
      const newTotalHoles = newTotalCourses * 9;
      const existingHoles = course.holesMetadata ? [...course.holesMetadata] : [];
      const STANDARD_PARS: (3 | 4 | 5)[] = [4, 3, 4, 3, 4, 4, 3, 3, 5];
      const STANDARD_DISTS = [75, 50, 80, 55, 70, 85, 45, 60, 130];
      for (let h = 1; h <= newTotalHoles; h++) {
        if (!existingHoles.some((m) => Number(m.hole) === h)) {
          const idxIn9 = (h - 1) % 9;
          existingHoles.push({
            hole: h,
            par: STANDARD_PARS[idxIn9] || 3,
            distanceMeter: 0,
            isVerified: false,
          });
        }
      }
      const updatedCourse: Course = {
        ...course,
        totalCourses: newTotalCourses,
        totalHoles: newTotalHoles,
        holesMetadata: existingHoles,
      };
      setCourse(updatedCourse);
      ParkOnStorage.updateCourse(updatedCourse);
      ParkOnStorage.saveCrowdsourcedCourseExpansion(course.id, course.name, newTotalCourses);
    }

    const currentHoles = session.selectedHoleNumbers ? [...session.selectedHoleNumbers] : [];
    const pastHolesOfLetter = currentHoles.filter((h) => getHoleInfo(h).cLetter === letterToUse);
    const targetRoundNum = Math.floor(pastHolesOfLetter.length / 9) + 1;
    const roundOffset = (targetRoundNum - 1) * 1000;
    const courseStartHole = targetIdx * 9 + 1;
    const newCourseHoles = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(
      (i) => roundOffset + courseStartHole + i
    );

    const updatedHolesList = [...currentHoles, ...newCourseHoles];
    const targetCurrentHole = currentHoles.length + 1;

    const updatedCourses = session.selectedCourseLetters ? [...session.selectedCourseLetters] : [];
    if (!updatedCourses.includes(letterToUse)) {
      updatedCourses.push(letterToUse);
    }

    const updatedBlocks = buildCourseBlocksFromSession({
      ...session,
      selectedCourseLetters: updatedCourses,
      selectedHoleNumbers: updatedHolesList,
    }, course || undefined);

    const updatedSession: RoundSession = {
      ...session,
      currentHole: targetCurrentHole,
      holeStep: 'SCORING',
      totalHoles: updatedHolesList.length,
      selectedCourseLetters: updatedCourses,
      selectedHoleNumbers: updatedHolesList,
      courseCompletedModal: null,
      blocks: updatedBlocks,
    };

    setCurrentHole(targetCurrentHole);
    setHoleStep('SCORING');
    setRestingPlayerIds([]);
    setCourseCompletedModalInfo(null);
    updateSession(updatedSession);
    window.scrollTo({ top: 0, behavior: 'instant' as any });
  };

  const handleFinishRoundFromModal = () => {
    setCourseCompletedModalInfo(null);
    if (session) {
      updateSession({
        ...session,
        courseCompletedModal: null,
      });
    }
    handleFinishRound();
  };

  const handleSelectCustomCourseFromModal = () => {
    setCourseCompletedModalInfo(null);
    if (session) {
      updateSession({
        ...session,
        courseCompletedModal: null,
      });
    }
    setShowCoursePicker(true);
  };

  // 9홀 순환 추가 (무제한 자유 라운드 순환 및 목표 홀 연장 시)
  const handleExtendNext9Holes = () => {
    if (!session) return;
    const numCourses = course
      ? course.totalCourses || Math.max(1, Math.round(course.totalHoles / 9))
      : 2;
    const availableLetters = COURSE_LETTERS.slice(0, numCourses);
    const currentHoles = session.selectedHoleNumbers ? [...session.selectedHoleNumbers] : [];
    const lastHole = currentHoles[currentHoles.length - 1] || 9;
    const lastInfo = getHoleInfo(lastHole);
    const currCourseIdx = Math.max(0, COURSE_LETTERS.indexOf(lastInfo.cLetter));
    const nextCourseIdx = (currCourseIdx + 1) % (availableLetters.length || 1);
    const nextCourseLetter = availableLetters[nextCourseIdx] || 'A';
    const nextRound = lastInfo.cLetter === nextCourseLetter ? lastInfo.round + 1 : lastInfo.round;
    const roundOffset = (nextRound - 1) * 1000;
    const nextStartHole = nextCourseIdx * 9 + 1;
    const additionalHoles = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(
      (i) => roundOffset + nextStartHole + i
    );
    const updatedHolesList = [...currentHoles, ...additionalHoles];
    const targetCurrentHole = currentHoles.length + 1;

    const currentConfirmed = session.confirmedHoles ? [...session.confirmedHoles] : [];
    if (!currentConfirmed.includes(actualHoleNumber)) {
      currentConfirmed.push(actualHoleNumber);
    }

    const updatedPlayers = session.players.map((p) => {
      const defaultVal = countingMode === 'ZERO_BASE' ? 0 : currentPar;
      const currentVal = p.scores?.[actualHoleNumber] ?? defaultVal;
      const newScores = { ...(p.scores || {}), [actualHoleNumber]: currentVal };
      const newOb = { ...(p.obCount || {}), [actualHoleNumber]: p.obCount?.[actualHoleNumber] ?? 0 };
      const totalStrokes = currentConfirmed.reduce((sum, hNum) => sum + (newScores[hNum] || 0), 0);
      return {
        ...p,
        scores: newScores,
        obCount: newOb,
        totalStrokes,
      };
    });

    const updatedCourses = session.selectedCourseLetters ? [...session.selectedCourseLetters] : [];
    if (!updatedCourses.includes(nextCourseLetter)) {
      updatedCourses.push(nextCourseLetter);
    }

    const updatedSession: RoundSession = {
      ...session,
      currentHole: targetCurrentHole,
      holeStep: 'SCORING',
      totalHoles: updatedHolesList.length,
      selectedCourseLetters: updatedCourses,
      selectedHoleNumbers: updatedHolesList,
      confirmedHoles: currentConfirmed,
      players: updatedPlayers,
    };

    setCurrentHole(targetCurrentHole);
    setHoleStep('SCORING');
    setRestingPlayerIds([]);
    updateSession({ ...updatedSession, holeStep: 'SCORING' });
    setShowTargetHoleReachedModal(false);
    window.scrollTo({ top: 0, behavior: 'instant' as any });
  };

  // 다음 홀 직접 이동 처리 (목표 도달 검사 포함)
  const handleProceedNextHoleDirectly = () => {
    if (!session) return;
    if (!isCurrentUserLeader) {
      const leaderName = currentLeaderPlayer?.name || '조장';
      setLeaderOnlyToast(
        isJapanese
          ? `👑 次のホールへの移動は代表(${leaderName})のみ可能です。`
          : `👑 다음 홀 이동은 조장(${leaderName})님만 가능합니다.`
      );
      setTimeout(() => setLeaderOnlyToast(null), 3000);
      return;
    }
    const currentConfirmed = session.confirmedHoles ? [...session.confirmedHoles] : [];
    if (!currentConfirmed.includes(actualHoleNumber)) {
      currentConfirmed.push(actualHoleNumber);
    }

    const updatedPlayers = session.players.map((p) => {
      const defaultVal = countingMode === 'ZERO_BASE' ? 0 : currentPar;
      const currentVal = p.scores?.[actualHoleNumber] ?? defaultVal;
      const newScores = { ...(p.scores || {}), [actualHoleNumber]: currentVal };
      const newOb = { ...(p.obCount || {}), [actualHoleNumber]: p.obCount?.[actualHoleNumber] ?? 0 };
      const totalStrokes = currentConfirmed.reduce(
        (sum, hNum) => sum + (newScores[hNum] || 0),
        0
      );
      return {
        ...p,
        scores: newScores,
        obCount: newOb,
        totalStrokes,
      };
    });

    // 목표 홀 설정 라운드 도달 검사
    const targetCount = session.targetHolesCount || (session.isUnlimitedRound ? 999 : session.totalHoles);
    const hasReachedTarget = currentHole >= targetCount;

    if (hasReachedTarget) {
      setShowTargetHoleReachedModal(true);
      return;
    }

    // 🎉 [대표님 특명 현장 표준]: 매 9홀(코스) 완주 시 다음 코스 이동 / 종료 선택 모달 출현!
    const currentHoleInfo = getHoleInfo(actualHoleNumber);
    const is9HolesCompleted = currentHoleInfo.hInCourse === 9;

    if (is9HolesCompleted) {
      const numCourses = course
        ? course.totalCourses || Math.max(1, Math.round(course.totalHoles / 9))
        : 2;
      const availableLetters = COURSE_LETTERS.slice(0, numCourses);
      const currCourseIdx = Math.max(0, COURSE_LETTERS.indexOf(currentHoleInfo.cLetter));
      const nextCourseIdx = (currCourseIdx + 1) % (availableLetters.length || 1);
      const nextRecommendedLetter = availableLetters[nextCourseIdx] || 'A';

      const modalInfo: CourseCompletionModalInfo = {
        isOpen: true,
        completedCourseLetter: currentHoleInfo.cLetter,
        completedRoundNumber: currentHoleInfo.round,
        completedHolesCount: currentConfirmed.length,
        nextRecommendedLetter,
      };

      const blocks = buildCourseBlocksFromSession({
        ...session,
        confirmedHoles: currentConfirmed,
        players: updatedPlayers,
      }, course || undefined);

      setCourseCompletedModalInfo(modalInfo);
      updateSession({
        ...session,
        confirmedHoles: currentConfirmed,
        players: updatedPlayers,
        courseCompletedModal: modalInfo,
        blocks,
      });
      return;
    }

    if (currentHole < session.totalHoles) {
      const nextH = currentHole + 1;
      const nextActualHole = (session.selectedHoleNumbers && session.selectedHoleNumbers[nextH - 1]) || nextH;
      const nextBaseHole = ((Number(nextActualHole) - 1) % 1000) + 1;
      const nextMeta = activeHolesMetadata.find((m) => Number(m.hole) === nextBaseHole);
      const nextIsVerified = Boolean(nextMeta?.isVerified === true || nextMeta?.contributedBy);
      const nextHolePar = nextIsVerified ? (Number(nextMeta?.par) || 3) : 3;
      const nextDefaultStroke = countingMode === 'ZERO_BASE' ? 0 : nextHolePar;

      const playersForNextHole = updatedPlayers.map((p) => {
        if (p.isOut || restingPlayerIds.includes(p.id)) return p;
        if (!currentConfirmed.includes(nextActualHole)) {
          return {
            ...p,
            scores: {
              ...p.scores,
              [nextActualHole]: nextDefaultStroke,
            },
          };
        }
        return p;
      });

      setCurrentHole(nextH);
      // 🌟 [대표님 지시]: 홀 전환 시 상단 [파3 / 파4 / 파5] 바 전체가 3번 깜빡거린 뒤 현재 Par에 고정
      triggerParBarBlink();
      // 🌟 [사용자 요청]: 다음 홀 전환 시 중간 안내판 거치지 않고 곧바로 스코어 입력판(SCORING)으로 다이렉트 진입!
      setHoleStep('SCORING');
      setRestingPlayerIds([]);
      updateSession({
        ...session,
        currentHole: nextH,
        holeStep: 'SCORING',
        confirmedHoles: currentConfirmed,
        players: playersForNextHole,
      });
      window.scrollTo({ top: 0, behavior: 'instant' as any });
    } else {
      handleExtendNext9Holes();
    }
  };

  const handleNextHole = () => {
    if (isRefereeMode) {
      // 심판 모드: 공식 기록 확정 ➔ 선수 교차 확인 팝업 출현
      setShowPlayerCrossCheckModal(true);
      return;
    }
    handleProceedNextHoleDirectly();
  };

  const handleConfirmCrossCheck = () => {
    setShowPlayerCrossCheckModal(false);
    setCrossCheckToast(isJapanese ? '✓ 同伴プレーヤーが審判記録を承認しました。次のホールへ進みます。' : '✓ 동반 선수가 심판 기록을 승인하였습니다. 다음 홀로 이동합니다.');
    setTimeout(() => setCrossCheckToast(null), 3000);
    handleProceedNextHoleDirectly();
  };

  const handleRejectCrossCheck = () => {
    setShowPlayerCrossCheckModal(false);
    setCrossCheckToast(isJapanese ? '⚠️ 選手が再確認を要請しました。打数を再確認してください。' : '⚠️ 선수가 재확인을 요청했습니다. 타수를 다시 확인해 주십시오.');
    setTimeout(() => setCrossCheckToast(null), 3500);
  };

  const handlePauseAndGoHome = () => {
    if (session) {
      ParkOnStorage.saveCurrentRound(session);
    }
    router.push('/');
  };

  const selectCountingMode = (mode: 'ZERO_BASE' | 'PAR_BASE') => {
    setCountingMode(mode);
    if (typeof window !== 'undefined') {
      localStorage.setItem('parkon_counting_mode', mode);
    }
    // 미확정 홀일 경우, 모드 전환 시 이전 모드의 기본값(0 또는 Par)으로 남아있던 점수를 새 모드의 기본값으로 즉각 연동
    if (session) {
      const isConfirmed = session.confirmedHoles && session.confirmedHoles.includes(actualHoleNumber);
      const prevDefault = mode === 'ZERO_BASE' ? currentPar : 0;
      const updatedPlayers = isConfirmed
        ? session.players
        : session.players.map((p) => {
            const curScore = p.scores[actualHoleNumber];
            if (curScore === undefined || curScore === prevDefault) {
              const newScores = { ...p.scores };
              delete newScores[actualHoleNumber];
              return { ...p, scores: newScores };
            }
            return p;
          });
      updateSession({ ...session, countingMode: mode, players: updatedPlayers });
    }
  };

  const toggleCountingMode = () => {
    const next = countingMode === 'ZERO_BASE' ? 'PAR_BASE' : 'ZERO_BASE';
    selectCountingMode(next);
  };

  const togglePlayerRest = (playerId: string) => {
    setRestingPlayerIds((prev) =>
      prev.includes(playerId) ? prev.filter((id) => id !== playerId) : [...prev, playerId]
    );
  };

  const handlePrevHole = () => {
    if (currentHole > 1) {
      const prevH = currentHole - 1;
      setCurrentHole(prevH);
      setHoleStep('SCORING');
      if (session) {
        if (isCurrentUserLeader) {
          const updated: RoundSession = { ...session, currentHole: prevH, holeStep: 'SCORING' };
          setSession(updated);
          updateSession(updated);
        } else {
          const updated: RoundSession = { ...session, currentHole: prevH, holeStep: 'SCORING' };
          setSession(updated);
        }
      }
      window.scrollTo({ top: 0, behavior: 'instant' as any });
    }
  };

  const handleFinishRound = () => {
    if (session?.isVirtual) {
      setShowVirtualFinishModal(true);
      return;
    }
    setShowFinishOfficialModal(true);
  };

  const handleEarlyFinishConfirm = () => {
    if (session?.isVirtual) {
      setShowVirtualFinishModal(true);
      return;
    }
    setShowFinishOfficialModal(true);
  };

  const executeFinishRound = (isOfficial: boolean) => {
    setShowFinishOfficialModal(false);

    // [대표님 절대 원칙 지침]: 확인(저장)을 누른 홀만 완료 홀로 인정!
    // 확인 안 누르고 종료한 현재 홀은 '입구에서 포기/중단'한 것이므로 절대 포함하지 않음!
    const currentConfirmed = session.confirmedHoles ? [...session.confirmedHoles] : [];

    // 라운드 종료 시 1회 일괄 텔레메트리 배치 전송 (홀 이동마다 호출하지 않아 API 트래픽 90%+ 절감)
    if (course && currentConfirmed.length > 0) {
      const selfP = session.players.find((p) => p.isSelf) || session.players[0];
      const holeStats = currentConfirmed.map((actH) => {
        const bH = ((Number(actH) - 1) % 1000) + 1;
        const hMeta = activeHolesMetadata.find((m) => Number(m.hole) === bH);
        const parVal = Number(hMeta?.par) || 3;
        const obCnt = selfP?.obCount?.[actH] || 0;
        return {
          holeNumber: bH,
          par: parVal,
          strokes: selfP?.scores?.[actH] || parVal,
          obCount: obCnt,
          hasOb: obCnt > 0,
          teeShotResult: selfP?.teeShots?.[actH],
        };
      });
      emitAiTelemetry({
        sportType: isRegularGolfSession(session, course) ? 'GOLF' : 'PARK',
        eventType: 'HOLE_STRATEGY_STATS',
        courseId: course.id,
        courseName: course.name,
        payload: { holeStats },
      }).catch(() => {});
    }

    const unplayedHoles = (session.selectedHoleNumbers || []).filter(
      (hNum) => !currentConfirmed.includes(hNum)
    );

    const updatedPlayers = session.players.map((p) => {
      const newScores = { ...p.scores };
      const newOb = { ...p.obCount };

      // 확인되지 않은 모든 홀(현재 홀 및 이후 홀)은 점수에서 깨끗이 삭제
      unplayedHoles.forEach((hNum) => {
        delete newScores[hNum];
        delete newOb[hNum];
      });

      const totalStrokes = currentConfirmed.reduce(
        (sum, hNum) => sum + (newScores[hNum] || 0),
        0
      );

      return {
        ...p,
        scores: newScores,
        obCount: newOb,
        totalStrokes,
      };
    });

    const sTime = new Date(session.startedAt || Date.now()).getTime();
    const eTime = Date.now();
    const elapsedMinutes = Math.max(1, Math.round((eTime - sTime) / (1000 * 60)));
    const holesCount = currentConfirmed.length || session.totalHoles || 9;
    const isRealisticTime = elapsedMinutes >= (holesCount <= 9 ? 25 : 50);
    const isFieldVerified = isOfficial && isRealisticTime && !session.isVirtual && gpsVerified;

    const blocks = buildCourseBlocksFromSession({
      ...session,
      confirmedHoles: currentConfirmed,
      players: updatedPlayers,
    }, course || undefined);

    const isActuallyOfficial = isOfficial === true && !session.isVirtual;

    const finished: RoundSession = {
      ...session,
      status: 'COMPLETED',
      isOfficial: isActuallyOfficial,
      totalHoles: currentConfirmed.length,
      selectedHoleNumbers: currentConfirmed,
      confirmedHoles: currentConfirmed,
      players: updatedPlayers,
      completedAt: new Date().toISOString(),
      durationMinutes: elapsedMinutes,
      isFieldVerified: isActuallyOfficial && isRealisticTime,
      isGpsVerified: gpsVerified === true,
      gpsDistanceMeters: gpsDistance ?? undefined,
      gpsVerifiedAt: gpsVerified ? new Date().toISOString() : undefined,
      blocks,
    };

    // 💎 유저 누적 9홀 완주 횟수 안전 반영 (공식 전적 및 현장 GPS 인증 완료 시에만 누적)
    if (isActuallyOfficial) {
      const nineHolesCompleted = Math.floor(currentConfirmed.length / 9);
      if (nineHolesCompleted > 0) {
        updatedPlayers.forEach((p) => {
          incrementUserCompleted9Holes(p.name, nineHolesCompleted);
        });
      }
    }

    ParkOnStorage.saveCompletedRound(finished);
    updateSession(finished);

    const effectiveRoomId = finished.roomId || (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('roomId') : null) || 'latest';

    // 🛡️ [대표님 특명 유령 라운드 부활 원천 차단]: 완료된 라운드는 로컬에 영구 완료/해제 플래그 등록
    if (typeof window !== 'undefined') {
      try {
        if (finished.id) {
          localStorage.setItem('parkon_dismissed_round_' + finished.id, Date.now().toString());
        }
        if (effectiveRoomId) {
          localStorage.setItem('parkon_dismissed_room_' + effectiveRoomId, Date.now().toString());
        }
      } catch (e) {}
    }

    // [Task 2] 동반자 오프라인 상태에서도 최종 기록 영구 보존:
    // 조장이 라운드 종료(최종 스코어 제출)를 누르면 조에 속한 동반자 전원의 계정에 공식 스코어카드를 클라우드/서버에 영구 누적 저장
    try {
      fetch('/api/round/room', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'finish',
          roomId: effectiveRoomId,
          roundSession: finished,
        }),
      }).catch(() => {});
    } catch (e) {}

    // Sync final completion to ClubStorage if linked to club room
    if (finished.clubRoomId && finished.clubGroupNumber) {
      const playerUpdates = finished.players.map((p) => {
        const scores = p.scores || {};
        const holeKeys = Object.keys(scores).map(Number);
        const validHoles = holeKeys.filter((h) => scores[h] !== undefined && scores[h] > 0);
        return {
          playerId: p.id,
          playerName: p.name,
          scores,
          totalStrokes: p.totalStrokes || 0,
          parDiff: p.totalParDiff || 0,
          holesCompleted: validHoles.length,
        };
      });
      ClubStorage.updateGroupScores(finished.clubRoomId, finished.clubGroupNumber, playerUpdates);
      ClubStorage.setGroupStatus(finished.clubRoomId, finished.clubGroupNumber, 'FINISHED');
    }

    router.push(`/round/result?id=${finished.id}&roomId=${encodeURIComponent(effectiveRoomId)}`);
  };

  const handleConfirmExitHome = () => {
    if (session) {
      const sessionToSave: RoundSession = {
        ...session,
        currentHole,
        updatedAt: new Date().toISOString(),
      };
      ParkOnStorage.saveCurrentRound(sessionToSave);
    }
    setShowExitConfirm(false);
    router.push('/');
  };

  const toggleSunlightMode = () => {
    const next = !sunlightMode;
    setSunlightModeState(next);
    ParkOnStorage.setSunlightMode(next);
  };

  const openHoleSpecModal = () => {
    // 동반자는 제원 수정 불가 (조장 전용)
    if (!isCurrentUserLeader) return;
    // 대표님 지침: 미확인 구장은 50m로 시작하여 좌우 증감 버튼으로 손쉽게 조절!
    if (!isHoleVerified) {
      setEditingPar(3); // 기본 Par 3 자동 설정
      setEditingDistance('50'); // 기본 50m 표출
    } else {
      setEditingPar(Number(holeMetadata.par) || 3);
      setEditingDistance(String(Number(holeMetadata.distanceMeter) || 50));
    }
    setSignboardChecked(true);
    setShowSpecConfirmStep(false);
    setShowHoleSpecModal(true);
  };

  const handleSaveHoleSpec = (parVal: number, distVal: number, forceConsensus: boolean = true) => {
    if (!course || !session) return;
    const rawDistNum = Number(distVal) || 0;
    const validatedDist = rawDistNum > 0 ? Math.max(10, Math.min(300, rawDistNum)) : 0;
    const validatedPar = Math.max(3, Math.min(5, Number(parVal) || 3));
    const targetHoleNum = Number(baseHoleNumber);

    const contributor = (session.players.find((p) => p.isSelf)?.name) || session.players[0]?.name || '골퍼 실측';

    // 1. 코스 전체 홀(1..N) 목록 안전 병합: 기존 다른 홀 제원이 지워지지 않도록 완벽 보존
    const baseHolesList: HoleMetadata[] = (course.holesMetadata && course.holesMetadata.length > 0)
      ? course.holesMetadata
      : generateStandardHoles(course.totalHoles || 18);

    const existingMetadata: HoleMetadata[] = session.customHolesMetadata && session.customHolesMetadata.length >= baseHolesList.length
      ? session.customHolesMetadata
      : baseHolesList.map((bh: HoleMetadata) => {
          const match = session.customHolesMetadata?.find((m: HoleMetadata) => Number(m.hole) === Number(bh.hole));
          return match ? { ...bh, ...match } : bh;
        });

    let found = false;
    const updatedMetadata: HoleMetadata[] = existingMetadata.map((m: HoleMetadata) => {
      if (Number(m.hole) === targetHoleNum) {
        found = true;
        return {
          ...m,
          par: validatedPar as 3 | 4 | 5,
          distanceMeter: validatedDist,
          isVerified: true,
          distanceVerifiedAt: validatedDist > 0 ? new Date().toISOString() : undefined,
          contributedBy: contributor,
        };
      }
      return m;
    });

    if (!found) {
      updatedMetadata.push({
        hole: targetHoleNum,
        par: validatedPar as 3 | 4 | 5,
        distanceMeter: validatedDist,
        isVerified: true,
        contributedBy: contributor,
      });
    }

    const calculatedTotalCourses = Math.max(course.totalCourses || 2, Math.floor((targetHoleNum - 1) / 9) + 1);
    const calculatedTotalHoles = Math.max(course.totalHoles || 18, Math.max(...updatedMetadata.map((m: HoleMetadata) => Number(m.hole))));

    const updatedCourse: Course = {
      ...course,
      totalCourses: calculatedTotalCourses,
      totalHoles: calculatedTotalHoles,
      holesMetadata: updatedMetadata,
      isSpecsVerified: true,
      specContributorName: course.specContributorName || contributor,
    };
    setCourse(updatedCourse);
    ParkOnStorage.updateCourse(updatedCourse);
    ParkOnStorage.saveCrowdsourcedCourseExpansion(course.id, course.name, calculatedTotalCourses, contributor);
    ParkOnStorage.saveCrowdsourcedHoleSpec(
      course.id,
      course.name,
      targetHoleNum,
      validatedPar,
      validatedDist,
      true, // forceConsensus: true -> 즉시 전국 빅데이터 및 로컬 DB 공식 확정!
      contributor
    );
    // 현장 경기 중 유저가 수정한 파수·거리를 중앙 마스터 DB(CROWD_VERIFIED)에도 최우선 자동 반영!
    submitCourseSpecVerification({
      courseId: updatedCourse.id,
      courseName: updatedCourse.name,
      region: updatedCourse.region,
      totalCourses: calculatedTotalCourses,
      holesMetadata: updatedMetadata,
      source: 'TEEBOX',
      contributorName: contributor,
    }).catch(() => {});

    // AI 플릿 텔레메트리 큐 적재 (종목/티박스/홀 제원)
    emitAiTelemetry({
      sportType: isRegularGolfSession(session, updatedCourse) ? 'GOLF' : 'PARK',
      eventType: 'COURSE_SPEC_CHANGE',
      courseId: updatedCourse.id,
      courseName: updatedCourse.name,
      payload: {
        holeNumber: targetHoleNum,
        par: validatedPar,
        distanceMeter: validatedDist,
        teeBox: session.teeBox || undefined,
        totalCourses: calculatedTotalCourses,
      },
    }).catch(() => {});

    // 2. 누적 타수 및 파 차이 즉시 재계산
    let totalParSoFar = 0;
    if (session.selectedHoleNumbers && session.selectedHoleNumbers.length > 0) {
      session.selectedHoleNumbers.forEach((hNum) => {
        const baseH = ((Number(hNum) - 1) % 1000) + 1;
        const hMeta = updatedMetadata.find((m) => Number(m.hole) === baseH);
        const isV = Boolean(hMeta?.isVerified === true || hMeta?.contributedBy);
        totalParSoFar += isV ? (Number(hMeta?.par) || 3) : 3;
      });
    } else {
      for (let h = 1; h <= session.totalHoles; h++) {
        const hMeta = updatedMetadata.find((m) => Number(m.hole) === h);
        const isV = Boolean(hMeta?.isVerified === true || hMeta?.contributedBy);
        totalParSoFar += isV ? (Number(hMeta?.par) || 3) : 3;
      }
    }

    // 3. 현재 홀의 미확정 선수 타수를 변경된 파(Par)로 무조건 즉각 일치 동기화
    const curConfirmed = session.confirmedHoles || [];
    const updatedPlayers = session.players.map((p) => {
      const isConfirmed = curConfirmed.includes(actualHoleNumber);
      const newScores = isConfirmed ? p.scores : { ...p.scores, [actualHoleNumber]: validatedPar };
      const totalStrokes = curConfirmed.reduce((sum, hNum) => sum + (newScores[hNum] || 0), 0);

      return {
        ...p,
        scores: newScores,
        totalStrokes,
        totalParDiff: totalStrokes - totalParSoFar,
      };
    });

    const updatedSession: RoundSession = {
      ...session,
      customHolesMetadata: updatedMetadata,
      players: updatedPlayers,
      updatedAt: new Date().toISOString(),
    };
    setSession(updatedSession);
    updateSession(updatedSession); // 게임 중간 즉시 반영 (동기 저장 & 실시간 브로드캐스트)
    setShowHoleSpecModal(false);
    setShowSpecConfirmStep(false);
  };

  // [대표님 지침]: 고수들의 현장 실전 팁(노하우) 등록 및 즉시 반영
  const handleSaveHoleTip = (newTip: string) => {
    if (!course) return;
    const authorName = (session?.players?.find((p) => p.isSelf)?.name) || session?.players?.[0]?.name || '고수 골퍼';
    ParkOnStorage.saveHoleTip(course.id, course.name, baseHoleNumber, newTip, authorName);

    // 1. 코스 메타데이터 갱신 및 캐시 반영
    let found = false;
    const existingMetadata = session?.customHolesMetadata || course.holesMetadata || [];
    const updatedMetadata = existingMetadata.map((m) => {
      if (Number(m.hole) === baseHoleNumber) {
        found = true;
        return { ...m, tip: newTip };
      }
      return m;
    });
    if (!found) {
      updatedMetadata.push({
        hole: baseHoleNumber,
        par: holeMetadata.par || 3,
        distanceMeter: holeMetadata.distanceMeter || 50,
        tip: newTip,
      });
    }

    const updatedCourse: Course = {
      ...course,
      holesMetadata: updatedMetadata,
    };
    setCourse(updatedCourse);
    ParkOnStorage.updateCourse(updatedCourse);

    // 2. 현재 세션 동기화 및 저장
    if (session) {
      const updatedSession: RoundSession = {
        ...session,
        customHolesMetadata: updatedMetadata,
      };
      setSession(updatedSession);
      ParkOnStorage.saveCurrentRound(updatedSession);
    }
  };

  return (
    <div className={`p-3 pb-28 space-y-2.5 transition-colors ${sunlightMode ? 'bg-stone-950 text-white min-h-screen' : ''}`}>

      {/* 🏌️ [대표님 지시]: 홀 변경 시 1.5초 안내 팝업 대신 [파3 / 파4 / 파5] 3개 전체 3회 깜빡임(깜빡·깜빡·깜빡) 애니메이션 */}
      <style>{`
        @keyframes parGroupBlink3x {
          0%, 100% {
            box-shadow: 0 0 0px rgba(250, 204, 21, 0);
            border-color: rgba(255, 255, 255, 0.25);
          }
          50% {
            box-shadow: 0 0 20px rgba(250, 204, 21, 0.98), inset 0 0 12px rgba(250, 204, 21, 0.5);
            border-color: #fde047;
          }
        }
        @keyframes parBtnBlink3x {
          0%, 100% {
            filter: brightness(1);
            transform: scale(1);
          }
          50% {
            background: linear-gradient(90deg, #fde047 0%, #facc15 50%, #f59e0b 100%) !important;
            color: #0c0a09 !important;
            border-color: #fef08a !important;
            box-shadow: 0 0 14px rgba(250, 204, 21, 0.95) !important;
            transform: scale(1.04);
          }
        }
        .par-group-blink-3x {
          animation: parGroupBlink3x 0.6s ease-in-out 3;
        }
        .par-btn-blink-3x {
          animation: parBtnBlink3x 0.6s ease-in-out 3;
        }
      `}</style>

      {/* ⚖️ 공식 시합용 홀 전담 심판 모드 알림 배너 */}
      {isRefereeMode && (
        <div className="bg-gradient-to-r from-purple-900 via-indigo-900 to-purple-900 text-white rounded-2xl p-2.5 shadow-md border-2 border-purple-400 flex items-center justify-between animate-fadeIn">
          <div className="flex items-center gap-2">
            <span className="text-base">⚖️</span>
            <div>
              <div className="text-xs font-black flex items-center gap-1.5">
                <span>{isJapanese ? '公式競技: ホール専任審判モード' : '공식 시합: 홀 전담 심판 모드'}</span>
                <span className="bg-amber-400 text-stone-950 text-[10px] font-black px-1.5 py-0.2 rounded">
                  {courseLetter}-{holeInCourse}{isJapanese ? '番ホール担当' : '번 홀 담당'}
                </span>
              </div>
              <p className="text-[10.5px] text-purple-200 font-semibold">
                {isJapanese
                  ? '記録確定時、選手のスマホに4名の打数クロス確認ポップアップが送信されます。'
                  : '기록 확정 시 선수 스마트폰에 4인 타수 교차 확인 팝업이 전송됩니다.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowRefereeAssignModal(true)}
              className="bg-white/20 hover:bg-white/30 text-white text-[11px] font-black px-2.5 py-1.5 rounded-xl transition active:scale-95 border border-purple-300 cursor-pointer"
            >
              {isJapanese ? '🔄 ホール位置変更' : '🔄 홀 위치 변경'}
            </button>
            <button
              type="button"
              onClick={() => setIsRefereeMode(false)}
              className="bg-rose-600/80 hover:bg-rose-600 text-white text-[11px] font-black px-2 py-1.5 rounded-xl transition active:scale-95 border border-rose-400 cursor-pointer"
              title={isJapanese ? '審判モードを終了してプレーヤー画面に切替' : '심판 모드 종료하고 플레이어 화면으로 전환'}
            >
              {isJapanese ? '✕ 審判終了' : '✕ 심판 종료'}
            </button>
          </div>
        </div>
      )}

      {/* 심판 교차 검증 알림 토스트 */}
      {crossCheckToast && (
        <div className="bg-purple-800 text-white text-xs font-black p-2.5 rounded-xl shadow-lg border border-purple-400 flex items-center justify-between animate-fadeIn">
          <div className="flex items-center gap-2">
            <span>⚖️</span>
            <span>{crossCheckToast}</span>
          </div>
          <button
            onClick={() => setCrossCheckToast(null)}
            className="text-purple-200 hover:text-white ml-2 text-sm font-bold"
          >
            ✕
          </button>
        </div>
      )}

      {/* 👑 조장 독점 입력 & 동반자 실시간 알림 토스트 */}
      {leaderOnlyToast && (
        <div className="bg-amber-600 text-white text-xs font-black p-3 rounded-xl shadow-xl border-2 border-yellow-300 flex items-center justify-between animate-fadeIn z-50">
          <div className="flex items-center gap-2">
            <span className="text-base">👑</span>
            <span>{leaderOnlyToast}</span>
          </div>
          <button
            type="button"
            onClick={() => setLeaderOnlyToast(null)}
            className="text-amber-100 hover:text-white ml-2 text-sm font-bold cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}


      {/* 클럽 모임/대회 연동 알림 배너 */}
      {session.clubRoomId && (
        <div className="bg-gradient-to-r from-purple-900 to-indigo-950 text-white rounded-2xl p-2.5 shadow-sm border border-purple-400/50 flex items-center justify-between text-xs font-black">
          <div className="flex items-center gap-1.5">
            <span className="bg-amber-400 text-amber-950 px-2 py-0.5 rounded-lg text-[11px] font-black">
              🏆 {session.clubGroupNumber}조
            </span>
            <span className="text-purple-100">{isJapanese ? 'クラブ大会同時集計中' : '클럽 대회 동시 집계 중'}</span>
          </div>
          <Link
            href={`/club/${session.clubRoomId}`}
            className="bg-white/20 hover:bg-white/30 text-white text-[11px] px-2.5 py-1 rounded-xl transition active:scale-95 flex items-center gap-1"
          >
            <span>{isJapanese ? '全体ランキングを見る ▶' : '전체 랭킹 보기 ▶'}</span>
          </Link>
        </div>
      )}

      {/* Offline Toast Banner */}
      {offlineToast && (
        <div className="bg-amber-600 text-white text-xs font-black p-2.5 rounded-xl shadow-md flex items-center justify-between animate-fadeIn">
          <div className="flex items-center gap-2">
            <WifiOff className="w-4 h-4 text-yellow-200 shrink-0" />
            <span>{offlineToast}</span>
          </div>
          <button
            onClick={() => setOfflineToast(null)}
            className="text-amber-200 hover:text-white ml-2 text-sm font-bold"
          >
            ✕
          </button>
        </div>
      )}

      {/* Share / Handoff Feedback Toast */}
      {shareFeedbackToast && (
        <div className="bg-[#FEE500] text-[#191919] border border-[#E6CF00] text-xs font-black p-2.5 rounded-xl shadow-md flex items-center justify-between animate-fadeIn">
          <div className="flex items-center gap-2">
            <span className="text-base">💬</span>
            <span>{shareFeedbackToast}</span>
          </div>
          <button
            onClick={() => setShareFeedbackToast(null)}
            className="text-stone-600 hover:text-black ml-2 text-sm font-bold"
          >
            ✕
          </button>
        </div>
      )}


      {/* 🎙️ 하이브리드 원형 대기 + 터치/음성 동시 입력 (한국어/일본어 + 파크/일반골프 공통 적용) */}
      <GloveVoicePanel
        enabled={gloveVoiceEnabled}
        onToggle={setGloveVoiceEnabled}
        isJapanese={isJapanese}
        holeStep={holeStep}
        actualHoleNumber={actualHoleNumber}
        holeLabel={
          isRegularGolfSession(session)
            ? `${actualHoleNumber <= 9 ? 'OUT' : 'IN'} ${actualHoleNumber}${isJapanese ? '番ホール' : '번 홀'}`
            : `${courseLetter} ${holeInCourse}${isJapanese ? '番ホール' : '번 홀'}`
        }
        currentPar={currentPar}
        isLeader={isFirstHole || isCurrentUserLeader}
        activePlayers={session.players
          .filter((p) => !p.isOut && !restingPlayerIds.includes(p.id))
          .map((p) => ({ id: p.id, name: p.name }))}
        countingMode={countingMode}
        onUpdatePar={(pVal) => handleSaveHoleSpec(pVal, Number(holeMetadata.distanceMeter) || 0, true)}
        onConfirmTeeShot={handleVoiceConfirmTeeShot}
        onSetPlayerScore={handleVoiceSetPlayerScore}
        onNextHole={handleNextHole}
        onFinishRound={handleFinishRound}
        touchScoreSignal={touchScoreSignal}
        onPromptPlayerChange={(pid, awaiting) => {
          setVoicePromptPlayerId(pid);
          setVoiceAwaitingConfirm(awaiting);
        }}
        suppressIdleOverlay={holeStep === 'TEE_SHOT' || showYardageBookModal}
      />

      {/* ========================================================================= */}
      {/* ⛳ [5대 마스터 아키텍처 1단계]: 티샷 전 [코스 안내 대형 전광판 & 제원 확인] */}
      {/* ========================================================================= */}
      {holeStep === 'TEE_SHOT' && (
        <div className="space-y-3 animate-fadeIn">
          {/* ⛳ [과업 1]: 티샷 전 [1단 일체형 카드] - 전광판 + Par 3-Way + 알약형 확인 버튼 완전 일체화 */}
          <div className={`rounded-3xl p-5 sm:p-6 shadow-2xl text-center border-2 transition ${
            sunlightMode
              ? 'bg-black text-white border-yellow-400 ring-4 ring-yellow-400/20'
              : 'bg-gradient-to-b from-emerald-950 via-emerald-900 to-teal-950 text-white border-emerald-500/70 ring-4 ring-emerald-500/20'
          }`}>
            {/* 상단 코스 및 구장명 */}
            {(() => {
              const dual = getCourseDualName(course || session.courseName, isJapanese);
              return (
                <div className="flex items-center justify-between text-xs font-black pb-3 border-b border-white/15">
                  <div className="flex flex-col text-left min-w-0 pr-2">
                    <span className={`text-sm font-black truncate flex items-center gap-1.5 ${sunlightMode ? 'text-yellow-300' : 'text-emerald-300'}`}>
                      {dual.flag && <span>{dual.flag}</span>}
                      <span>{dual.primary}</span>
                    </span>
                    {dual.showSecondary && dual.secondary && (
                      <span className="text-[11px] font-bold text-emerald-200/80 truncate">
                        {dual.secondary}
                      </span>
                    )}
                    {gpsChecked && (
                      <div className="mt-0.5">
                        {gpsVerified ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/30 text-emerald-300 border border-emerald-400/50">
                            <span>📍</span>
                            <span>{isJapanese ? '現地GPS認証完了' : '현장 GPS 인증 완료'}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-500/30 text-amber-300 border border-amber-400/60">
                            <span>⚠️</span>
                            <span>{isJapanese ? 'GPS未認証' : '현장 GPS 미인증'}</span>
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <span className="bg-yellow-400 text-stone-950 px-2.5 py-0.5 rounded-full text-[11px] font-black shadow-xs shrink-0 self-start">
                    {isJapanese ? '⛳ ティーショット前 案内' : isEnglish ? '⛳ Step 1: Pre-Tee' : '⛳ 1단계: 티샷 전 안내판'}
                  </span>
                </div>
              );
            })()}

            {/* 1. 상단: [ A-1 번홀 ] (특대형 굵은 폰트) */}
            <div className="py-4">
              <div className="text-xs font-extrabold tracking-wider text-emerald-200/90 mb-1">
                {currentRoundNumber > 1 ? (isJapanese ? `[${currentRoundNumber}周目 巡回プレー]` : `[${currentRoundNumber}회차 순환 플레이]`) : (isJapanese ? '現在攻略ホール' : '현재 공략 홀')}
              </div>
              <div className={`text-6xl sm:text-7xl font-black tracking-tight ${
                sunlightMode ? 'text-yellow-300' : 'text-yellow-300 drop-shadow-md'
              }`}>
                {courseLetter}-{holeInCourse}
                <span className="text-2xl sm:text-3xl font-bold ml-1.5 text-white">{isJapanese ? '番ホール' : '번 홀'}</span>
              </div>
              <div className="mt-2 flex justify-center">
                {(() => {
                  const hasNote = YardageBookStorage.hasNote(course.id, courseLetter, holeInCourse);
                  return (
                    <button
                      type="button"
                      data-testid="btn-round-pretee-yardage"
                      onClick={() => { setYardageAutoOpened(false); setShowYardageBookModal(true); }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black border cursor-pointer transition active:scale-95 ${
                        hasNote
                          ? 'bg-amber-400 text-stone-950 border-yellow-200 shadow-md'
                          : 'bg-white/15 hover:bg-white/25 text-white border-white/30'
                      }`}
                    >
                      <span>{isJapanese ? '📓 マイ攻略メモ' : '📓 내 공략집'}</span>
                      {hasNote && (
                        <span
                          data-testid="round-yardage-badge-dot"
                          className="w-2 h-2 rounded-full bg-emerald-600 ring-2 ring-white"
                        />
                      )}
                    </button>
                  );
                })()}
              </div>
            </div>

            {/* 2. 중앙: 기준 타수 3-Way 원터치 버튼 (현재 Par 하이라이트 활성화, 터치 시 즉시 변경) */}
            <div className="py-3 px-3 bg-black/30 rounded-2xl border border-white/10 mb-4 max-w-sm mx-auto">
              <div className="text-xs font-extrabold text-stone-300 mb-2 flex items-center justify-center gap-1.5">
                <span>⛳ {isJapanese ? '現地看板 基準打数' : '현장 팻말 기준 타수'}</span>
                <span className="text-[10px] text-amber-300 font-bold">{isJapanese ? '(タップで即時変更)' : '(터치 시 즉시 변경)'}</span>
              </div>
              <div className={`grid grid-cols-3 gap-2 rounded-xl p-1 ${isParBarBlinking ? 'par-group-blink-3x' : ''}`}>
                {[3, 4, 5].map((pVal) => {
                  const currentPar = Number(holeMetadata.par) || 3;
                  const isSelected = currentPar === pVal;
                  return (
                    <button
                      key={pVal}
                      type="button"
                      data-testid={`tee-shot-par-${pVal}`}
                      onClick={() => {
                        if (parBlinkTimerRef.current) clearTimeout(parBlinkTimerRef.current);
                        setIsParBarBlinking(false);
                        handleSaveHoleSpec(pVal, Number(holeMetadata.distanceMeter) || 0, true);
                      }}
                      className={`py-2.5 rounded-xl font-black text-base sm:text-lg transition-colors cursor-pointer flex flex-col items-center justify-center border ${
                        isParBarBlinking ? 'par-btn-blink-3x ' : ''
                      }${
                        isSelected
                          ? 'bg-gradient-to-r from-yellow-400 to-amber-400 text-stone-950 font-black shadow-lg border-yellow-200 ring-2 ring-yellow-200'
                          : 'bg-white/10 hover:bg-white/20 text-stone-300 border-white/15'
                      }`}
                    >
                      <span>{isJapanese ? `Par ${pVal}` : `파${pVal}`}</span>
                      <span className={`text-[10px] font-bold ${isSelected ? 'text-stone-900' : 'text-stone-400'}`}>
                        Par {pVal}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. 하단 확인 버튼: 카드 내부 중앙에 약 60~70% 너비의 단정한 알약형(Pill/Rounded) 버튼 */}
            <div className="flex justify-center pt-1 pb-1">
              {isFirstHole || isCurrentUserLeader ? (
                <button
                  type="button"
                  onClick={() => {
                    lastLocalActionTimeRef.current = Date.now();
                    const nextStep: 'SCORING' = 'SCORING';
                    setHoleStep(nextStep);
                    const updated: RoundSession = {
                      ...session,
                      holeStep: nextStep,
                      status: 'IN_PROGRESS',
                      updatedAt: new Date().toISOString(),
                    };
                    updateSession(updated);

                    if (typeof window !== 'undefined') {
                      const effRoomId = session?.roomId || roundId || '';
                      try {
                        const bc = new BroadcastChannel('parkon_round_channel');
                        bc.postMessage({
                          type: 'TEE_SHOT_STARTED',
                          roomId: effRoomId,
                          roundId: updated.id,
                          holeStep: 'SCORING',
                          currentHole: updated.currentHole,
                          session: updated,
                        });
                        bc.close();
                      } catch (e) {}

                      try {
                        if (updated.clubRoomId && updated.clubGroupNumber) {
                          localStorage.setItem(
                            `parkon_group_active_${updated.clubRoomId}_g${updated.clubGroupNumber}`,
                            JSON.stringify({
                              active: true,
                              holeStep: 'SCORING',
                              currentHole: updated.currentHole,
                              roundId: updated.id,
                              timestamp: Date.now(),
                            })
                          );
                        }
                      } catch (e) {}
                    }

                    if (typeof window !== 'undefined' && 'vibrate' in navigator) {
                      try { navigator.vibrate?.(40); } catch (e) {}
                    }
                  }}
                  className={`w-[68%] min-w-[200px] max-w-[280px] h-12 sm:h-13 rounded-full font-black text-base sm:text-lg shadow-xl border-2 transition flex items-center justify-center gap-2 active:scale-95 cursor-pointer ${
                    sunlightMode
                      ? 'bg-yellow-400 text-black border-white hover:bg-yellow-300'
                      : 'bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-500 text-white border-emerald-300 hover:from-emerald-400 hover:to-teal-400 ring-2 ring-white/30'
                  }`}
                >
                  <span className="text-xl">✅</span>
                  <span>{isJapanese ? '確認 (ティーショット開始)' : '확인 (티샷 시작)'}</span>
                </button>
              ) : (
                <div className="w-[75%] py-2.5 px-3 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-300 text-center flex items-center justify-center gap-1.5 text-xs font-bold animate-pulse">
                  <span>👑</span>
                  <span>{currentLeaderPlayer?.name || '조장'}님이 티샷을 시작하면 전환됩니다</span>
                </div>
              )}
            </div>
          </div>

          {/* 2. 상단 로컬룰 주의 띠 (로컬룰 등록 시만 표시) */}
          <LocalRuleBanner hole={actualHoleNumber} localRule={holeMetadata.localRule} />

          {/* 코스 공략 제공 */}
          <TipCard
            hole={actualHoleNumber}
            courseLabel={`${courseLetter}-${holeInCourse}번 홀`}
            tip={currentEffectiveTip}
            onSaveTip={handleSaveHoleTip}
          />

          {/* [2. 실시간 스코어판 메인 버튼] */}
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowTotalScoreModal(true)}
              className="w-full min-h-[48px] py-3 px-4 rounded-2xl font-black text-sm sm:text-base flex items-center justify-between shadow-lg border-2 transition active:scale-[0.98] cursor-pointer bg-[#0f1d31] hover:bg-[#182d4b] text-white border-slate-600 ring-2 ring-blue-500/20"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-xl shrink-0">📊</span>
                <span className="tracking-tight truncate">{isJapanese ? 'スコアボードを見る' : isEnglish ? 'Live Scoreboard' : '현재 실시간 스코어판 보기'}</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="shrink-0 whitespace-nowrap bg-emerald-500 text-stone-950 font-black text-xs px-2.5 py-1 rounded-full shadow-xs">
                  {isJapanese ? `${confirmedHoles.length}H累計` : `${confirmedHoles.length}홀 누적`}
                </span>
                <ChevronRight className="w-4 h-4 text-stone-300 shrink-0" />
              </div>
            </button>
          </div>

          {/* [3. 서브 기능 액션 바] */}
          <div className="mt-3 grid grid-cols-3 gap-2 pb-1">
            <button
              type="button"
              onClick={() => setIsSwitchCourseModalOpen(true)}
              className="py-2.5 px-1.5 rounded-xl font-bold text-xs flex flex-col sm:flex-row items-center justify-center gap-1 transition active:scale-95 cursor-pointer bg-stone-100 hover:bg-stone-200 text-stone-700 border border-stone-300 shadow-2xs"
            >
              <span className="text-base sm:text-sm">🔄</span>
              <span>{isJapanese ? 'コース移動' : '다른 코스 이동'}</span>
            </button>

            <button
              type="button"
              onClick={() => handleTriggerRest()}
              className="py-2.5 px-1.5 rounded-xl font-bold text-xs flex flex-col sm:flex-row items-center justify-center gap-1 transition active:scale-95 cursor-pointer bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 shadow-2xs"
            >
              <span className="text-base sm:text-sm">☕</span>
              <span>{isJapanese ? '一時休憩' : '잠시 빠지기'}</span>
            </button>

            <button
              type="button"
              onClick={() => setIsExitModalOpen(true)}
              className="py-2.5 px-1.5 rounded-xl font-bold text-xs flex flex-col sm:flex-row items-center justify-center gap-1 transition active:scale-95 cursor-pointer bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 shadow-2xs"
            >
              <span className="text-base sm:text-sm">🏁</span>
              <span>{isJapanese ? 'ゲーム終了' : '경기 종료'}</span>
            </button>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 🏌️ [5대 마스터 아키텍처 2단계]: 경기 진행 및 홀아웃 후 [4인 스코어 기입창] */}
      {/* ========================================================================= */}
      {holeStep === 'SCORING' && (
        <div className="space-y-2.5 animate-fadeIn">
          {/* 상단 통합 제어 바: 세로 높이는 슬림하게 줄이고(타수 입력 공간 최대 확보), 가로 넓이(폭)는 시원하게 키운 원터치 Par 탭 */}
          <div className="bg-gradient-to-r from-emerald-950 via-teal-950 to-emerald-950 text-white px-3 py-1.5 sm:py-2 rounded-2xl flex items-center justify-between shadow-lg border border-emerald-500/40 gap-2 sm:gap-3">
            {/* 좌측: A-1 번홀 + [📓 내 공략집] 알약 버튼 (작성된 홀은 금색/녹색 점 하이라이트) */}
            <div className="flex items-center gap-1.5 pl-1 shrink-0">
              <div className="flex items-baseline gap-0.5">
                <span className="text-[32px] sm:text-[42px] font-black text-yellow-300 drop-shadow-md tracking-tighter leading-none select-none" data-testid="scoring-hole-label">
                  {isRegularGolfSession(session, course) ? getGolfHoleLabel(actualHoleNumber, isJapanese ? 'ja' : isEnglish ? 'en' : 'ko') : `${courseLetter}-${holeInCourse}`}
                </span>
                {!isRegularGolfSession(session, course) && (
                  <span className="text-xs sm:text-sm font-black text-white/90 leading-none select-none">
                    {isJapanese ? '番' : '홀'}
                  </span>
                )}
              </div>
              {isRegularGolfSession(session, course) && session.teeBox && (
                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-teal-500/30 text-teal-200 border border-teal-400/50" data-testid="scoring-teebox-badge">
                  {(() => {
                    const found = TEE_BOX_OPTIONS.find((t) => t.id === session.teeBox);
                    return found ? (isJapanese ? found.shortLabelJa : found.shortLabel) : session.teeBox;
                  })()}
                </span>
              )}
              {(() => {
                const hasNote = YardageBookStorage.hasNote(course.id, courseLetter, holeInCourse);
                return (
                  <button
                    type="button"
                    data-testid="btn-round-scoring-yardage"
                    onClick={() => { setYardageAutoOpened(false); setShowYardageBookModal(true); }}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-black border cursor-pointer transition active:scale-95 shrink-0 ${
                      hasNote
                        ? 'bg-amber-400 text-stone-950 border-yellow-200 shadow-sm'
                        : 'bg-white/15 hover:bg-white/25 text-white border-white/25'
                    }`}
                    title={isJapanese ? 'マイコース攻略メモを開く' : '나만의 코스 공략집 열기'}
                  >
                    <span>{isJapanese ? '📓 攻略' : '📓 공략'}</span>
                    {hasNote && (
                      <span
                        data-testid="round-scoring-yardage-badge-dot"
                        className="w-2 h-2 rounded-full bg-emerald-600 ring-1 ring-white"
                      />
                    )}
                  </button>
                );
              })()}
            </div>

            {/* 우측: 파3 / 파4 / 파5 가로 와이드 탭 (홀 변경 시 3개 전체 3번 깜빡인 후 현재 Par 색상에 고정, 터치 시 팝업 없이 즉시 자동 반영!) */}
            <div
              data-testid="scoring-par-selector-group"
              className={`flex-1 max-w-[260px] sm:max-w-[300px] flex items-center gap-1.5 p-1 bg-black/50 rounded-xl border border-white/20 shadow-inner ${
                isParBarBlinking ? 'par-group-blink-3x' : ''
              }`}
            >
              {[3, 4, 5].map((pVal) => {
                const currentPar = Number(holeMetadata.par) || 3;
                const isSelected = currentPar === pVal;
                const label = isJapanese ? `Par ${pVal}` : `파${pVal}`;
                return (
                  <button
                    key={pVal}
                    type="button"
                    data-testid={`par-tab-${pVal}`}
                    onClick={() => {
                      if (parBlinkTimerRef.current) clearTimeout(parBlinkTimerRef.current);
                      setIsParBarBlinking(false);
                      handleSaveHoleSpec(pVal, Number(holeMetadata.distanceMeter) || 0, true);
                    }}
                    className={`flex-1 h-9 sm:h-10 rounded-lg font-black text-xs sm:text-sm transition-all duration-150 cursor-pointer flex items-center justify-center active:scale-95 shadow-xs ${
                      isParBarBlinking ? 'par-btn-blink-3x ' : ''
                    }${
                      isSelected
                        ? 'bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-300 text-stone-950 shadow-md ring-2 ring-yellow-200 border border-yellow-100 font-black'
                        : 'bg-white/10 hover:bg-white/20 text-stone-300 hover:text-white border border-white/10'
                    }`}
                    title={`기준 타수를 Par ${pVal}로 즉시 변경 (밑에 자동 반영)`}
                  >
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>
          {/* 4인 스코어 기입 그리드 */}
          <div className="space-y-1.5 pt-0">
            {/* 플레이어 목록 안내 및 조장/동반자 설정 버튼 */}
            <div className="flex items-center justify-between px-1 py-0 text-xs">
              <div className="flex items-center gap-1.5">
                <span className={`font-black ${sunlightMode ? 'text-yellow-300' : 'text-stone-800'}`}>
                  {isJapanese ? 'プレーヤー' : '플레이어'} ({session.players.filter((p) => !p.isOut).length}{isJapanese ? '名参加' : '명 참여'}
                  {restingPlayerIds.length > 0 && (
                    <span className="text-amber-600 font-bold">{isJapanese ? ` · ${restingPlayerIds.length}名休憩` : ` · ${restingPlayerIds.length}명 휴식`}</span>
                  )})
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowWatchConnectModal(true)}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-black active:scale-95 transition shadow-2xs cursor-pointer ${
                    sunlightMode
                      ? 'bg-emerald-950 border-emerald-400 text-emerald-300'
                      : 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                  }`}
                  title={isJapanese ? 'スマートウォッチ連携 (QRコード)' : isEnglish ? 'Connect Smartwatch (QR)' : '스마트워치 원클릭 연동 (QR 코드)'}
                >
                  <Watch className="w-3.5 h-3.5 text-emerald-600 animate-pulse" />
                  <span>{isJapanese ? '⌚ ウォッチ' : isEnglish ? '⌚ Watch' : '⌚ 워치'}</span>
                </button>
                <button
                  type="button"
                  onClick={openPlayerEditModal}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold active:scale-95 transition shadow-2xs ${
                    sunlightMode
                      ? 'bg-stone-900 border-yellow-400/60 text-yellow-300 hover:bg-stone-800'
                      : 'bg-white border-stone-300 text-stone-700 hover:bg-stone-50 hover:border-stone-400'
                  }`}
                >
                  <span>👑</span>
                  <span>{isJapanese ? '代表・同伴者管理' : isEnglish ? 'Manage Players' : '조장·동반자 관리'}</span>
                </button>
              </div>
            </div>

            {session.players.map((player, idx) => {
              const defaultStroke = countingMode === 'ZERO_BASE' ? 0 : currentPar;
              const strokes = player.scores?.[actualHoleNumber] ?? defaultStroke;
              const obCount = player.obCount?.[actualHoleNumber] ?? 0;
              const isResting = restingPlayerIds.includes(player.id);

              // Cumulative strokes for this player based only on confirmed holes
              const pConfirmedHoles = getPlayerConfirmedHoles(player);
              const pTotalStrokes = pConfirmedHoles.reduce((sum, hNum) => sum + (player.scores?.[hNum] || 0), 0);
              const pTotalPar = pConfirmedHoles.reduce((sum, hNum) => {
                const meta = activeHolesMetadata?.find((m) => Number(m.hole) === Number(hNum));
                const isVerified = Boolean(meta?.isVerified === true || meta?.contributedBy);
                return sum + (isVerified ? (Number(meta?.par) || 3) : 3);
              }, 0);
              const pTotalDiff = pTotalStrokes - pTotalPar;

              // 🚪 중도 퇴장(기권) 선수 카드
              if (player.isOut) {
                const displayName = formatPlayerDisplayName(player.name, player.isSelf, isJapanese);
                return (
                  <div
                    key={player.id}
                    className={`rounded-xl p-3 border transition ${
                      sunlightMode
                        ? 'bg-zinc-950 border-zinc-800 text-zinc-400'
                        : 'bg-stone-50/90 border-stone-200 text-stone-600'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[10px] px-2 py-0.5 rounded-md bg-stone-200 text-stone-700 font-black">
                          {isJapanese ? '🚪 途中退出' : '🚪 중도퇴장'}
                        </span>
                        <span className="font-extrabold text-stone-800 line-through text-sm">
                          {displayName}
                        </span>
                        {player.isSelf && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded font-black bg-blue-100 text-blue-700">
                            {isJapanese ? '本人' : '본인'}
                          </span>
                        )}
                        <span className="text-[11px] text-stone-600 font-medium">
                          ({player.departedHole || pConfirmedHoles.length}{isJapanese ? 'ホールまで参加' : '홀까지 참여'})
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-black text-stone-700 bg-stone-200/80 px-2 py-1 rounded-lg">
                          {isJapanese ? `記録保存: ${pConfirmedHoles.length}ホール ${pTotalStrokes}打` : `기록 보존: ${pConfirmedHoles.length}홀 ${pTotalStrokes}타`}
                        </span>
                        <button
                          type="button"
                          onClick={openPlayerEditModal}
                          className="text-xs text-stone-500 hover:text-emerald-700 underline font-bold px-1 py-0.5 cursor-pointer"
                        >
                          {isJapanese ? '変更' : '변경'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              }

              // ☕ 잠시 빠짐 (휴식 중) 선수 카드
              if (isResting) {
                return (
                  <div
                    key={player.id}
                    className={`rounded-xl p-3 border-2 transition ${
                      sunlightMode
                        ? 'bg-zinc-900 border-amber-400 text-white'
                        : 'bg-amber-50/90 border-amber-300 text-amber-950'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs px-2 py-0.5 rounded-lg bg-amber-400 text-stone-950 font-black">
                          {isJapanese ? '☕ 一時離脱 (休憩中)' : '☕ 잠시 빠짐 (휴식 중)'}
                        </span>
                        <span className="font-black text-base">{formatPlayerDisplayName(player.name, player.isSelf, isJapanese)}</span>
                        {player.isSelf && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded font-bold bg-blue-100 text-blue-800">
                            {isJapanese ? '本人' : '본인'}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => togglePlayerRest(player.id)}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black px-3 py-1.5 rounded-xl shadow-xs transition active:scale-95 cursor-pointer"
                      >
                        {isJapanese ? '🏌️ 再参加する' : '🏌️ 다시 참여하기'}
                      </button>
                    </div>
                    <p className="text-[11px] text-amber-800 font-bold mt-1.5">
                      {isJapanese ? '* 今回のホールは一時休憩扱いとなり、これまでの打数はスコアカードに安全に保存されます。' : '* 이번 홀은 잠시 휴식(결번) 처리되며, 기존 홀 타수는 스코어카드에 안전 보존됩니다.'}
                    </p>
                  </div>
                );
              }

              // 정상 참여 선수 카드
              const isVoiceTurn = Boolean(voicePromptPlayerId && player.id === voicePromptPlayerId);
              return (
                <div
                  key={player.id}
                  className={
                    sunlightMode
                      ? `bg-black rounded-xl p-3 border-2 shadow-lg relative overflow-hidden text-white ${
                          isVoiceTurn ? 'border-amber-400 ring-2 ring-amber-400' : 'border-yellow-400'
                        }`
                      : `bg-white rounded-xl p-3 border shadow-sm relative overflow-hidden transition ${
                          isVoiceTurn ? 'border-amber-400 ring-2 ring-amber-400 bg-amber-50/30' : 'border-stone-200'
                        }`
                  }
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`rounded-full flex items-center justify-center font-black ${
                          sunlightMode
                            ? 'w-6 h-6 bg-yellow-400 text-black text-xs'
                            : 'w-5 h-5 bg-stone-200 text-stone-800 text-[11px]'
                        }`}
                      >
                        {idx + 1}
                      </span>

                      {player.isLeader && session.players.length > 1 && (
                        <span
                          className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-black shadow-2xs ${
                            sunlightMode
                              ? 'bg-yellow-400 text-black border border-white'
                              : 'bg-gradient-to-r from-amber-500 to-yellow-500 text-white'
                          }`}
                        >
                          <span>👑</span>
                          <span>{isJapanese ? '代表' : isEnglish ? 'Leader' : '조장'}</span>
                        </span>
                      )}

                      {(() => {
                        const pCompleted = getUserCompleted9Holes(player.name);
                        const pTier = calculateTier(pCompleted);
                        return (
                          <DiamondTierBadge
                            tier={pTier}
                            completedCount={pCompleted}
                            size="xs"
                            showLabel={false}
                          />
                        );
                      })()}

                      <span
                        className={`font-black ${
                          sunlightMode ? 'text-lg text-yellow-300' : 'text-base text-stone-900'
                        }`}
                      >
                        {formatPlayerDisplayName(player.name, player.isSelf, isJapanese)}
                      </span>

                      {isVoiceTurn && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-400 text-stone-950 font-black animate-pulse">
                          {isJapanese ? '🎙️ 入力中' : '🎙️ 지금 차례'}
                        </span>
                      )}

                      {player.isSelf && (
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                            sunlightMode
                              ? 'bg-yellow-400/20 text-yellow-300 border border-yellow-400/40'
                              : 'bg-blue-50 text-blue-700 border border-blue-200'
                          }`}
                        >
                          {isJapanese ? '本人' : isEnglish ? 'Self' : '본인'}
                        </span>
                      )}

                      {isRegularGolfSession(session, course) && (() => {
                        const pTee = player.teeBox || session.teeBox || 'WHITE';
                        const tbOpt = TEE_BOX_OPTIONS.find((t) => t.id === pTee) || TEE_BOX_OPTIONS[2];
                        return (
                          <button
                            type="button"
                            data-testid={`player-scoring-teebox-${player.id}`}
                            onClick={() => {
                              const idx = TEE_BOX_OPTIONS.findIndex((t) => t.id === pTee);
                              const nextTb = TEE_BOX_OPTIONS[(idx + 1) % TEE_BOX_OPTIONS.length].id;
                              const updatedPlayers = session.players.map((pl) =>
                                pl.id === player.id ? { ...pl, teeBox: nextTb } : pl
                              );
                              updateSession({ ...session, players: updatedPlayers, updatedAt: new Date().toISOString() });
                            }}
                            title={isJapanese ? 'タップしてティーボックス変更' : '터치 시 이 선수의 티박스 변경'}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-black border bg-slate-900 text-white border-teal-400/50 cursor-pointer active:scale-95"
                          >
                            <span className={`w-2 h-2 rounded-full border ${tbOpt.dotClass}`} />
                            <span>
                              {(isJapanese ? tbOpt.shortLabelJa : tbOpt.shortLabel).replace(/\(.*\)/, '')}
                            </span>
                          </button>
                        );
                      })()}
                    </div>

                    <div className="flex items-center gap-1.5">
                      {/* ☕ 휴식 토글 버튼 */}
                      <button
                        type="button"
                        onClick={() => handleTriggerRest(player)}
                        className={`text-[10.5px] font-extrabold px-2 h-7 flex items-center justify-center shrink-0 rounded-lg border transition active:scale-95 cursor-pointer ${
                          sunlightMode
                            ? 'bg-zinc-900 text-stone-300 border-zinc-700 hover:text-white'
                            : 'bg-stone-100 text-stone-600 border-stone-300 hover:bg-stone-200'
                        }`}
                        title={isJapanese ? 'このホールは一時休憩' : '이번 홀 잠시 빠지기 (휴식 결번 처리)'}
                      >
                        {isJapanese ? '☕ 休憩' : isEnglish ? 'Rest' : '☕ 휴식'}
                      </button>

                      {/* 단독 누적 타수 배지 버튼 (높이 28px h-7 고정으로 확인 클릭 시 상하 떨림 완전 차단) */}
                      <button
                        type="button"
                        onClick={() => setShowTotalScoreModal(true)}
                        className={`flex items-center justify-center gap-1 px-2.5 h-7 shrink-0 rounded-xl font-black text-xs active:scale-95 transition shadow-sm cursor-pointer border ${
                          sunlightMode
                            ? 'bg-yellow-400 text-black border-2 border-white'
                            : 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-500'
                        }`}
                        title={isJapanese ? "タップしてホール別・コース別の累計スコア詳細を表示" : "터치하여 홀별/코스별 총 누적 스코어 상세 보기"}
                      >
                        {pConfirmedHoles.length === 0 ? (
                          <span className={sunlightMode ? 'text-xs font-black text-black leading-none' : 'text-xs font-black text-emerald-100 leading-none'}>
                            {isJapanese ? '計 0打' : isEnglish ? '0 Strokes' : '총 0타'}
                          </span>
                        ) : (
                          <>
                            <span className={sunlightMode ? 'text-xs font-black text-black leading-none' : 'text-xs font-black text-white leading-none'}>
                              {pTotalStrokes}{isJapanese ? '打' : '타'}
                            </span>
                            <span
                              className={
                                sunlightMode
                                  ? 'text-[10px] bg-black text-yellow-300 px-1 py-0.5 rounded font-black border border-yellow-400 leading-none'
                                  : 'text-[9px] bg-emerald-800 text-yellow-300 px-1 py-0.5 rounded font-black leading-none'
                              }
                            >
                              {pTotalDiff === 0 ? 'E' : pTotalDiff > 0 ? `+${pTotalDiff}` : `${pTotalDiff}`}
                            </span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Stroke Control Buttons (0베이스 vs Par기준 연동) */}
                  <div className="grid grid-cols-4 gap-1.5">
                    <button
                      type="button"
                      onClick={() => changeStroke(player.id, -1)}
                      className={`h-13 rounded-xl text-3xl font-black flex items-center justify-center active:scale-95 transition border-2 cursor-pointer ${
                        sunlightMode
                          ? 'bg-zinc-900 text-yellow-300 border-yellow-400 active:bg-zinc-800 shadow-md'
                          : 'bg-stone-100 hover:bg-stone-200 active:bg-stone-300 text-stone-800 border-stone-200'
                      }`}
                    >
                      -
                    </button>

                    {/* Main Stroke Display */}
                    <button
                      type="button"
                      onClick={() => resetToPar(player.id)}
                      className={`h-13 rounded-xl flex flex-col items-center justify-center active:scale-95 transition border-2 cursor-pointer ${
                        sunlightMode
                          ? 'bg-yellow-400 border-white text-black shadow-md'
                          : countingMode === 'ZERO_BASE' && strokes === 0
                          ? 'bg-stone-50 border-stone-300 hover:border-emerald-400'
                          : 'bg-emerald-50 border-emerald-500'
                      }`}
                      title={countingMode === 'ZERO_BASE' ? '누르면 0타로 리셋' : `누르면 기준타수(${currentPar}타)로 리셋`}
                    >
                      {countingMode === 'ZERO_BASE' ? (
                        /* 제로 베이스: 0부터 시작하여 친 타수만큼 1, 2, 3... 카운팅 */
                        <>
                          <span className={`text-3xl font-black leading-none ${
                            sunlightMode
                              ? 'text-black'
                              : strokes === 0
                              ? 'text-stone-800'
                              : 'text-emerald-900'
                          }`}>
                            {strokes}
                          </span>
                          <span className={`text-[10px] font-black mt-0.5 ${
                            sunlightMode
                              ? 'text-black'
                              : strokes === 0
                              ? 'text-stone-500'
                              : 'text-emerald-700'
                          }`}>
                            {strokes === 0 ? (isJapanese ? '0打' : '0타') : `${strokes}${isJapanese ? '打' : '타'}`}
                          </span>
                        </>
                      ) : (
                        /* 파 기준: 기준 파 숫자(Par 3이면 3, 4면 4)부터 시작! */
                        <>
                          <span className={`text-3xl font-black leading-none ${
                            sunlightMode ? 'text-black' : 'text-emerald-950'
                          }`}>
                            {strokes}
                          </span>
                          <span className={`text-[10px] font-black mt-0.5 ${
                            sunlightMode
                              ? 'text-black'
                              : strokes === currentPar
                              ? 'text-emerald-700'
                              : strokes > currentPar
                              ? 'text-rose-600'
                              : 'text-blue-600'
                          }`}>
                            {strokes === currentPar
                              ? (isJapanese ? 'パー(Par)' : '파(Par)')
                              : strokes > currentPar
                              ? `+${strokes - currentPar} (${strokes}${isJapanese ? '打' : '타'})`
                              : `${strokes - currentPar} (${strokes}${isJapanese ? '打' : '타'})`}
                          </span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => changeStroke(player.id, 1)}
                      className={`h-13 rounded-xl text-3xl font-black flex items-center justify-center shadow-md active:scale-95 transition border-2 cursor-pointer ${
                        sunlightMode
                          ? 'bg-yellow-400 text-black border-white'
                          : 'bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white border-transparent'
                      }`}
                    >
                      +
                    </button>

                    {/* One-touch OB +2 Button */}
                    <button
                      type="button"
                      onClick={() => handleOB(player.id)}
                      className={`h-13 rounded-xl flex flex-col items-center justify-center border-2 active:scale-95 transition shadow-md cursor-pointer ${
                        sunlightMode
                          ? obCount > 0
                            ? 'bg-red-600 border-yellow-400 text-white'
                            : 'bg-black border-red-500 text-red-400'
                          : obCount > 0
                          ? 'bg-rose-100 border-rose-500 text-rose-900'
                          : 'bg-rose-50 hover:bg-rose-100 border-rose-300 text-rose-800'
                      }`}
                    >
                      <span className="text-xs font-black leading-tight">OB</span>
                      <span className="text-xs font-black leading-tight">
                        {isEnglish ? '+2 OB' : isJapanese ? '2打罰' : '+2타'}{obCount > 0 && <span className={`text-[10px] ml-0.5 font-black ${sunlightMode ? 'text-yellow-300' : 'text-rose-600'}`}>({obCount})</span>}
                      </span>
                    </button>
                  </div>

                  {/* [일반골프 전용] 버디/이글/알바트로스/홀인원 축하 뱃지 + 퍼트 수 + 티샷 결과 원터치 칩 */}
                  {isRegularGolfSession(session, course) && (
                    <div className="mt-2 pt-2 border-t border-stone-200/70 space-y-1.5" data-testid={`golf-extra-controls-${player.id}`}>
                      {(() => {
                        const diff = strokes - currentPar;
                        let celebLabel: string | null = null;
                        let celebClass = '';
                        if (strokes === 1) {
                          celebLabel = isJapanese ? '🕳️ ホールインワン (HOLE-IN-ONE)!' : '🕳️ 홀인원 (HOLE-IN-ONE)!';
                          celebClass = 'bg-gradient-to-r from-amber-400 to-yellow-300 text-stone-950 border-amber-500';
                        } else if (diff <= -3) {
                          celebLabel = isJapanese ? '🦅 アルバトロス (-3)!' : '🦅 알바트로스 (-3)!';
                          celebClass = 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white border-purple-400';
                        } else if (diff === -2) {
                          celebLabel = isJapanese ? '🦅 イーグル (-2)!' : '🦅 이글 (-2)!';
                          celebClass = 'bg-gradient-to-r from-amber-500 to-orange-500 text-white border-amber-300';
                        } else if (diff === -1) {
                          celebLabel = isJapanese ? '🐦 バーディー (-1)!' : '🐦 버디 (-1)!';
                          celebClass = 'bg-gradient-to-r from-sky-500 to-blue-600 text-white border-sky-300';
                        }
                        if (!celebLabel) return null;
                        return (
                          <div className={`px-2.5 py-1.5 rounded-xl border text-xs font-black flex items-center justify-between shadow-sm ${celebClass}`} data-testid={`golf-celebration-${player.id}`}>
                            <span>{celebLabel}</span>
                            <button
                              type="button"
                              onClick={() => {
                                const camBtn = document.querySelector('[data-testid="floating-camera-fab-btn"]') as HTMLButtonElement | null;
                                if (camBtn) camBtn.click();
                              }}
                              className="bg-black/20 hover:bg-black/35 text-white px-2 py-0.5 rounded-lg text-[10px] font-black cursor-pointer"
                            >
                              {isJapanese ? '📸 記念撮影' : '📸 기념 촬영'}
                            </button>
                          </div>
                        );
                      })()}

                      {/* 퍼트(Putt) 수 칩: [0] [1] [2(기본)] [3] [4+] */}
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-[11px] font-black text-stone-600 shrink-0">{isJapanese ? 'パット' : '퍼트'}</span>
                        <div className="grid grid-cols-5 gap-1 flex-1">
                          {[
                            { val: 0, label: '0' },
                            { val: 1, label: '1' },
                            { val: 2, label: isJapanese ? '2(基本)' : '2(기본)' },
                            { val: 3, label: '3' },
                            { val: 4, label: '4+' },
                          ].map((pt) => {
                            const curPutt = player.putts?.[actualHoleNumber] ?? 2;
                            const active = curPutt === pt.val;
                            return (
                              <button
                                key={pt.val}
                                type="button"
                                data-testid={`golf-putt-${player.id}-${pt.val}`}
                                onClick={() => setPlayerPutts(player.id, pt.val)}
                                className={`py-1 px-1 rounded-lg text-[10px] font-black border transition cursor-pointer ${
                                  active
                                    ? 'bg-slate-900 text-teal-300 border-slate-900 shadow-xs'
                                    : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                                }`}
                              >
                                {pt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* 티샷 결과 칩 */}
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-[11px] font-black text-stone-600 shrink-0">{isJapanese ? 'ティーショット' : '티샷'}</span>
                        <div className="grid grid-cols-4 gap-1 flex-1">
                          {TEE_SHOT_OPTIONS.map((ts) => {
                            const curTs = player.teeShots?.[actualHoleNumber];
                            const active = curTs === ts.id;
                            return (
                              <button
                                key={ts.id}
                                type="button"
                                data-testid={`golf-teeshot-${player.id}-${ts.id}`}
                                onClick={() => setPlayerTeeShot(player.id, ts.id)}
                                className={`py-1 px-1 rounded-lg text-[10px] font-black border transition cursor-pointer truncate ${
                                  active
                                    ? 'bg-teal-700 text-white border-teal-800 shadow-xs'
                                    : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                                }`}
                              >
                                {isJapanese ? ts.shortJa : ts.short}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* [1. 스코어 저장 및 이동 바 (상단 조작계): 가로 1행 균형 배치] */}
          <div className="grid grid-cols-3 gap-2 pt-1">
            {/* 좌측: [ < 이전 홀 ] 버튼 (중립 회색/화이트) */}
            <button
              type="button"
              onClick={handlePrevHole}
              disabled={currentHole === 1}
              className={`h-14 rounded-2xl font-black text-sm sm:text-base shadow-sm border-2 transition flex items-center justify-center gap-1 active:scale-95 ${
                currentHole === 1
                  ? 'opacity-35 cursor-not-allowed bg-stone-200 border-stone-300 text-stone-400'
                  : 'bg-stone-100 hover:bg-stone-200 text-stone-800 border-stone-300 cursor-pointer'
              }`}
            >
              <ChevronLeft className="w-5 h-5" />
              <span>{isEnglish ? 'Prev Hole' : isJapanese ? '前のホール' : '이전 홀'}</span>
            </button>

            {/* 중앙: [ ✅ 확인 (저장) ] 버튼 (조장은 공식 저장, 동반자는 내 타수 확인) */}
            <button
              type="button"
              onClick={() => {
                if (isCurrentUserLeader && voiceAwaitingConfirm) {
                  handleNextHole();
                } else {
                  handleConfirmHole();
                }
              }}
              className={`h-14 rounded-2xl font-black text-xs sm:text-base shadow-lg border-2 transition-colors flex items-center justify-center gap-1 active:scale-95 cursor-pointer ${
                confirmedFeedback || voiceAwaitingConfirm
                  ? 'bg-amber-400 text-stone-950 border-amber-500 ring-2 ring-amber-400'
                  : 'bg-gradient-to-r from-emerald-600 via-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white border-emerald-400 shadow-emerald-900/20 ring-2 ring-emerald-500/20'
              }`}
            >
              <CheckCircle2 className={`w-5 h-5 ${confirmedFeedback || voiceAwaitingConfirm ? 'text-stone-950' : 'text-yellow-300'}`} />
              <span>
                {isCurrentUserLeader
                  ? (voiceAwaitingConfirm
                      ? (isJapanese ? '確定 (次へ)' : '확인 (다음 홀)')
                      : confirmedFeedback
                      ? (isJapanese ? '保存完了！' : isEnglish ? 'Saved!' : '저장 완료!')
                      : (isJapanese ? '確認 (保存)' : isEnglish ? 'Save Score' : '확인 (저장)'))
                  : (confirmedFeedback
                      ? (isJapanese ? '確認完了！' : isEnglish ? 'Confirmed!' : '확인 완료!')
                      : (isJapanese ? '打数を確認' : isEnglish ? 'Check Score' : '내 타수 확인'))}
              </span>
            </button>

            {/* 우측: [ 다음 홀 이동 > ] 버튼 (조장 전용 독점 권한, 동반자는 자동전환 안내) */}
            {isCurrentUserLeader ? (
              <button
                type="button"
                onClick={handleNextHole}
                className="h-14 rounded-2xl font-black text-sm sm:text-base shadow-lg border-2 transition flex items-center justify-center gap-1 active:scale-95 cursor-pointer bg-gradient-to-r from-teal-700 via-teal-800 to-cyan-800 hover:from-teal-600 hover:to-cyan-700 text-white border-teal-400"
              >
                <span>{isJapanese ? '次のホール' : isEnglish ? 'Next Hole' : '다음 홀 이동'}</span>
                <ChevronRight className="w-5 h-5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  const leaderName = currentLeaderPlayer?.name || '조장';
                  setLeaderOnlyToast(
                    isJapanese
                      ? `👑 次ホールへの移動は代表(${leaderName})のみ行えます。移動すると自動で切り替わります。`
                      : `👑 다음 홀 이동은 조장(${leaderName})님 전용입니다. 조장이 이동하면 자동으로 함께 넘어갑니다!`
                  );
                  setTimeout(() => setLeaderOnlyToast(null), 3000);
                }}
                className="h-14 rounded-2xl font-black text-[11px] sm:text-xs shadow-md border-2 transition flex items-center justify-center gap-1 active:scale-95 cursor-pointer bg-stone-800/90 hover:bg-stone-800 text-amber-300 border-amber-500/50"
              >
                <span className="text-xs">🔒</span>
                <span>{isJapanese ? '次ホール (自動)' : '다음 홀 (자동)'}</span>
              </button>
            )}
          </div>

          {/* 동반자 전용 실시간 자동 동기화 안내 배지 */}
          {!isCurrentUserLeader && (
            <div className="py-2 px-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-center text-xs font-semibold flex items-center justify-center gap-1.5 mt-2 shadow-xs">
              <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
              <span>
                {isJapanese
                  ? `代表(${currentLeaderPlayer?.name || '代表'})が次のホールに移動すると自動で切り替わります`
                  : isEnglish
                  ? `Automatically transitions when Leader (${currentLeaderPlayer?.name || 'Leader'}) moves`
                  : `조장(${currentLeaderPlayer?.name || '조장'})님이 다음 홀로 이동하면 자동으로 전환됩니다`}
              </span>
            </div>
          )}

          {/* [2. 실시간 스코어판 메인 버튼 (중앙 집중형: 너비 100%, 52px 이상, 다크 네이비 포인트)] */}
          <div className="pt-2">
            <button
              type="button"
              onClick={() => setShowTotalScoreModal(true)}
              className="w-full min-h-[52px] py-3.5 px-4 rounded-2xl font-black text-sm sm:text-base flex items-center justify-between shadow-lg border-2 transition active:scale-[0.98] cursor-pointer bg-[#0f1d31] hover:bg-[#182d4b] text-white border-slate-600 ring-2 ring-blue-500/20"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-xl shrink-0">📊</span>
                <span className="tracking-tight truncate">{isJapanese ? 'スコアボードを見る' : isEnglish ? 'Live Scoreboard' : '현재 실시간 스코어판 보기'}</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="shrink-0 whitespace-nowrap bg-emerald-500 text-stone-950 font-black text-xs px-2.5 py-1 rounded-full shadow-xs">
                  {isJapanese ? `${confirmedHoles.length}H累計` : isEnglish ? `${confirmedHoles.length}H Total` : `${confirmedHoles.length}홀 누적`}
                </span>
                <ChevronRight className="w-4 h-4 text-stone-300 shrink-0" />
              </div>
            </button>
          </div>

          {/* [3. 서브 기능 액션 바 (하단 보조 메뉴: 12px 간격 mt-3, 톤다운 3대 보조 버튼)] */}
          <div className="mt-3 grid grid-cols-3 gap-2 pb-2">
            {/* 1. [ 🔄 다른 코스 이동 ] */}
            <button
              type="button"
              onClick={() => setIsSwitchCourseModalOpen(true)}
              className="py-2.5 px-1.5 rounded-xl font-bold text-xs flex flex-col sm:flex-row items-center justify-center gap-1 transition active:scale-95 cursor-pointer bg-stone-100 hover:bg-stone-200 text-stone-700 border border-stone-300 shadow-2xs"
            >
              <span className="text-sm">🔄</span>
              <span className="truncate">{isEnglish ? 'Switch Course' : isJapanese ? '他のコース' : '다른 코스 이동'}</span>
            </button>

            {/* 2. [ ☕ 잠시 빠지기 ] */}
            <button
              type="button"
              onClick={() => handleTriggerRest()}
              className="py-2.5 px-1.5 rounded-xl font-bold text-xs flex flex-col sm:flex-row items-center justify-center gap-1 transition active:scale-95 cursor-pointer bg-stone-100 hover:bg-amber-50 text-stone-700 hover:text-amber-900 border border-stone-300 hover:border-amber-300 shadow-2xs"
            >
              <span className="text-sm">☕</span>
              <span className="truncate">{isEnglish ? 'Take Break' : isJapanese ? '一時退出' : '잠시 빠지기'}</span>
            </button>

            {/* 3. [ ⏹️ 경기 종료 ] - 차분한 톤다운 레드 */}
            <button
              type="button"
              onClick={() => {
                if (confirmedHoles.includes(actualHoleNumber)) {
                  setIsRoundSaveOptionModalOpen(true);
                } else {
                  setIsExitModalOpen(true);
                }
              }}
              className="py-2.5 px-1.5 rounded-xl font-bold text-xs flex flex-col sm:flex-row items-center justify-center gap-1 transition active:scale-95 cursor-pointer bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 shadow-2xs"
            >
              <span className="text-sm">⏹️</span>
              <span className="truncate font-black">{isEnglish ? 'Finish Round' : isJapanese ? 'ラウンド終了' : '경기 종료'}</span>
            </button>
          </div>
        </div>
      )}

      {/* 🌟 [대표님 지시]: 예외 상황(이탈/종료/위임) 분기 모달 & 확인 3단 액션 & 기록 보관 모달 */}
      <RoundExceptionModals
        currentHoleLabel={isJapanese ? `${courseLetter}-${holeInCourse}番ホール` : isEnglish ? `${courseLetter}-${holeInCourse} Hole` : `${courseLetter}-${holeInCourse}번 홀`}
        isExitModalOpen={isExitModalOpen}
        onCloseExitModal={() => setIsExitModalOpen(false)}
        onExitWithCurrentHole={handleExitWithCurrentHole}
        onExitWithoutCurrentHole={handleExitWithoutCurrentHole}
        isRestModalOpen={isRestModalOpen}
        targetRestPlayerName={targetRestPlayer?.name}
        onCloseRestModal={() => setIsRestModalOpen(false)}
        onRestAfterCurrentHole={handleRestAfterCurrentHole}
        onRestFromCurrentHole={handleRestFromCurrentHole}
        isLeaderDelegateModalOpen={isLeaderDelegateModalOpen}
        companions={(session?.players || []).filter((p) => delegateSource === 'SWITCH' ? (p.id !== currentLeaderPlayer?.id) : (p.id !== targetRestPlayer?.id))}
        onCloseLeaderDelegateModal={() => setIsLeaderDelegateModalOpen(false)}
        onSelectNewLeader={handleSelectNewLeader}
        isSwitchCourseModalOpen={isSwitchCourseModalOpen}
        onCloseSwitchCourseModal={() => setIsSwitchCourseModalOpen(false)}
        onSwitchWithCurrentHole={handleSwitchWithCurrentHole}
        onSwitchWithoutCurrentHole={handleSwitchWithoutCurrentHole}
        isLeader={Boolean(isCurrentUserLeader)}
        onDelegateAndSwitchCourse={handleDelegateAndSwitchCourse}
        isSaveWarningModalOpen={isSaveWarningModalOpen}
        saveWarningNames={saveWarningNames}
        onCloseSaveWarningModal={() => setIsSaveWarningModalOpen(false)}
        onConfirmSaveAnyway={() => {
          setIsSaveWarningModalOpen(false);
          executeConfirmHoleSave();
          const currentHoleInfo = getHoleInfo(actualHoleNumber);
          if (currentHoleInfo.hInCourse !== 9) {
            setIsHoleConfirmModalOpen(true);
          }
        }}
        isHoleConfirmModalOpen={isHoleConfirmModalOpen}
        onCloseHoleConfirmModal={() => setIsHoleConfirmModalOpen(false)}
        onConfirmNextHole={handleConfirmNextHole}
        onConfirmStayHole={handleConfirmStayHole}
        onConfirmFinishRound={handleConfirmFinishFromModal}
        isRoundSaveOptionModalOpen={isRoundSaveOptionModalOpen}
        onCloseRoundSaveOptionModal={handleCloseRoundSaveOptionModal}
        onSaveAndFinishRound={handleSaveAndFinishRound}
        onDiscardAndExitHome={handleDiscardAndExitHome}
      />

      {/* ⛳ 기준 타수(Par) 변경 확인 팝업 (오터치 방지 및 빅데이터 동기화 알림) */}
      {pendingParChange && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white text-stone-900 rounded-3xl w-full max-w-sm shadow-2xl border border-stone-200 overflow-hidden animate-in zoom-in-95">
            {/* 상단 헤더 */}
            <div className="px-5 py-4 bg-gradient-to-r from-emerald-800 via-teal-800 to-emerald-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-xl">⛳</span>
                <div>
                  <h3 className="text-base font-black tracking-tight">
                    {isJapanese ? '基準打数(Par)の変更' : '기준 타수(Par) 변경'}
                  </h3>
                  <span className="text-[11px] text-emerald-200 font-bold">
                    {courseLetter}-{holeInCourse}{isJapanese ? '番ホール' : '번 홀'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingParChange(null)}
                className="w-8 h-8 rounded-full hover:bg-white/20 flex items-center justify-center text-white/80 hover:text-white transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* 본문 안내 */}
            <div className="p-5 sm:p-6 space-y-4">
              <div className="bg-stone-50 border border-stone-200 rounded-2xl p-4 text-center">
                <div className="flex items-center justify-center gap-3 my-1">
                  <span className="px-3.5 py-1.5 rounded-xl bg-stone-200 text-stone-700 font-black text-base line-through">
                    {isJapanese ? `Par ${pendingParChange.fromPar}` : `파${pendingParChange.fromPar}`}
                  </span>
                  <span className="text-xl font-black text-amber-500">➔</span>
                  <span className="px-4 py-2 rounded-xl bg-amber-400 text-stone-950 font-black text-xl shadow-md ring-2 ring-amber-300">
                    {isJapanese ? `Par ${pendingParChange.toPar}` : `파${pendingParChange.toPar}`}
                  </span>
                </div>
                <p className="text-sm sm:text-base font-black text-stone-900 mt-3 leading-snug">
                  {isJapanese
                    ? `現地の看板に合わせて基準打数を[Par ${pendingParChange.toPar}]に変更しますか？`
                    : `현장 팻말에 맞춰 기준 타수를 [파${pendingParChange.toPar}]로 바꾸시겠습니까?`}
                </p>
                <p className="text-[11px] text-stone-500 font-semibold mt-1">
                  {isJapanese
                    ? '※ 変更すると同伴者のスコア基準およびクラウドデータに即時反映されます。'
                    : '※ 확인을 누르면 동반자 스코어와 빅데이터 기준 타수에 즉시 반영됩니다.'}
                </p>
              </div>

              {/* 하단 액션 버튼 2개 */}
              <div className="grid grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setPendingParChange(null)}
                  className="w-full min-h-[48px] py-3 px-3 rounded-2xl bg-stone-100 hover:bg-stone-200 active:scale-[0.98] text-stone-700 font-bold text-sm sm:text-base border border-stone-300 transition cursor-pointer"
                >
                  {isJapanese ? 'キャンセル' : '취소'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const toPar = pendingParChange.toPar;
                    setPendingParChange(null);
                    handleSaveHoleSpec(toPar, Number(holeMetadata.distanceMeter) || 0, true);
                  }}
                  className="w-full min-h-[48px] py-3 px-3 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 active:scale-[0.98] text-white font-black text-sm sm:text-base shadow-md border border-emerald-400 transition cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-100" />
                  <span>{isJapanese ? `Par ${pendingParChange.toPar}に変更` : `파${pendingParChange.toPar}로 변경`}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 7. Course & Hole Picker Modal ("어느 코스로 이동하시겠습니까?") */}
      {showCoursePicker && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3.5 animate-fadeIn">
          <div className="bg-white w-full max-w-sm rounded-2xl p-4 shadow-2xl space-y-3.5 animate-scaleUp max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-stone-100 pb-2.5 shrink-0">
              <div>
                <h3 className="text-lg font-black text-stone-900">
                  {isJapanese ? 'どのコースを選択しますか？' : '어느 코스를 선택하시겠습니까?'}
                </h3>
                <p className="text-[11px] text-stone-600 font-semibold mt-0.5">
                  {isJapanese ? '移動するコースとホール番号を選択してください' : '이동할 코스와 홀 번호를 선택하세요'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCoursePicker(false)}
                className="p-1 text-stone-400 hover:text-stone-700 rounded-full hover:bg-stone-100"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 overflow-y-auto pr-0.5">
              {/* Step 1: 코스 선택 (A, B, C, D, E, F, G...) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-black text-stone-800">
                  <span>{isJapanese ? '1. 移動するコースを選択' : '1. 이동할 코스 선택'}</span>
                  <span className="text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full text-[10px] font-extrabold">
                    {pickerCourseLetter}{isJapanese ? 'コース選択中' : '코스 선택됨'}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {allAvailableLetters.map((letter) => {
                    const isSelected = pickerCourseLetter === letter;
                    const isCurrent = courseLetter === letter;

                    return (
                      <button
                        key={letter}
                        type="button"
                        onClick={() => setPickerCourseLetter(letter)}
                        className={`py-2 px-1 rounded-xl border-2 font-black text-sm transition flex items-center justify-center gap-0.5 active:scale-95 ${
                          isSelected
                            ? 'bg-emerald-600 text-white border-emerald-700 shadow-sm ring-1 ring-emerald-400'
                            : isCurrent
                            ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                            : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                        }`}
                      >
                        <span className="whitespace-nowrap">{letter}{isJapanese ? 'コース' : '코스'}</span>
                        {isSelected && <span className="text-xs">✓</span>}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Step 1-1: 회차 선택 (해당 코스를 이미 진행한 이력이 있는 경우) */}
              {(() => {
                const existingRoundsForPicker = Array.from(
                  new Set(
                    confirmedHoles
                      .filter((h) => getHoleInfo(h).cLetter === pickerCourseLetter)
                      .map((h) => getHoleInfo(h).round)
                  )
                );
                const nextRoundForPicker = existingRoundsForPicker.length > 0 ? Math.max(...existingRoundsForPicker) + 1 : 1;

                if (existingRoundsForPicker.length === 0) return null;

                return (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-black text-amber-900">
                      <span>🔄 {pickerCourseLetter}{isJapanese ? 'コース 周回選択' : '코스 진행 회차 선택'}</span>
                      <span className="text-[10px] text-amber-700 font-bold">{isJapanese ? '過去の記録を安全保存' : '이전 기록 보존 지원'}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPickerRoundNumber(1)}
                        className={`py-2 px-2 rounded-lg font-black text-xs transition border-2 ${
                          pickerRoundNumber === 1
                            ? 'bg-amber-600 text-white border-amber-700 shadow-xs'
                            : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'
                        }`}
                      >
                        {isJapanese ? '1周目 (これまでの記録)' : '1회차 (기존 기록)'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPickerRoundNumber(nextRoundForPicker)}
                        className={`py-2 px-2 rounded-lg font-black text-xs transition border-2 ${
                          pickerRoundNumber === nextRoundForPicker
                            ? 'bg-emerald-600 text-white border-emerald-700 shadow-xs ring-1 ring-emerald-400'
                            : 'bg-white text-emerald-800 border-emerald-300 hover:bg-emerald-50'
                        }`}
                      >
                        {nextRoundForPicker}{isJapanese ? '周目 (新しくスタート ✨)' : '회차 (새로 시작 ✨)'}
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* Step 2: 홀 번호 선택 (1~9번 홀 3x3 칩) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-black text-stone-800">
                  <span>{isJapanese ? '2. 何番ホールへ移動しますか？' : '2. 몇 번 홀로 이동하시겠습니까?'}</span>
                  <span className="text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full text-[10px] font-extrabold">
                    {pickerHoleNumber}{isJapanese ? '番ホール選択中' : '번 홀 선택됨'}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((hNum) => {
                    const isSelected = pickerHoleNumber === hNum;
                    return (
                      <button
                        key={hNum}
                        type="button"
                        onClick={() => setPickerHoleNumber(hNum)}
                        className={`h-9 rounded-xl font-black text-sm transition flex items-center justify-center border-2 active:scale-95 ${
                          isSelected
                            ? 'bg-emerald-600 text-white border-emerald-700 shadow-sm ring-1 ring-emerald-400'
                            : 'bg-stone-50 text-stone-800 border-stone-200 hover:bg-stone-100'
                        }`}
                      >
                        <span>{hNum}{isJapanese ? '番ホール' : '번 홀'}</span>
                        {isSelected && <span className="text-xs ml-0.5">✓</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Action Buttons: 이동 실행 탭 + 종료 + 취소 */}
            <div className="pt-2 border-t border-stone-100 space-y-1.5 shrink-0">
              {/* 상단 이동 실행 탭 */}
              <button
                type="button"
                onClick={() => handleSwitchCourse(pickerCourseLetter, pickerHoleNumber, pickerRoundNumber)}
                className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-black py-3 rounded-xl text-base shadow-lg flex items-center justify-center gap-2 transition active:scale-[0.98] border-2 border-emerald-400"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>
                  ⛳ {pickerCourseLetter}{isJapanese ? 'コース ' : '코스 '}{pickerHoleNumber}{isJapanese ? '番ホール ' : '번 홀 '}{pickerRoundNumber > 1 ? (isJapanese ? `(${pickerRoundNumber}周目) ` : `(${pickerRoundNumber}회차) `) : ''}{isJapanese ? 'へ移動' : '이동하기'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleFinishRound}
                className="w-full bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-white font-black py-2.5 rounded-xl text-xs shadow flex items-center justify-center gap-1.5 transition"
              >
                <Award className="w-4 h-4" />
                <span>{isJapanese ? '🏆 ここでラウンド完全終了 (成績表を見る)' : '🏆 여기서 라운드 완전 종료 (성적표 보기)'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowCoursePicker(false)}
                className="w-full py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold rounded-xl text-xs"
              >
                {isJapanese ? 'キャンセルして現在のホールを継続' : '취소하고 현재 홀 계속 치기'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 8. Hole Par & Distance Crowdsourcing Modal (2-Strike 시스템 & 팻말 확인 필수) */}
      {showHoleSpecModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 animate-fadeIn">
          <div className="bg-white w-full max-w-sm rounded-3xl p-4 space-y-3.5 shadow-2xl border border-stone-200 max-h-[90vh] flex flex-col animate-slideUp">
            {!showSpecConfirmStep ? (
              <>
                {/* Modal Header */}
                <div className="flex items-center justify-between border-b pb-2.5">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-800 font-black">
                      ⛳
                    </div>
                    <div>
                      <h3 className="font-black text-stone-900 text-base flex items-center gap-1.5">
                        <span>
                          {courseLetter}-{holeInCourse}
                          {!isHoleVerified
                            ? (isJapanese ? '番ホール 現地看板入力' : '번 홀 현장 팻말 제원 등록')
                            : (isJapanese ? '番ホール 現地諸元修正' : '번 홀 현장 제원 수정')}
                        </span>
                        <span className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded ${
                          !isHoleVerified
                            ? 'bg-amber-100 text-amber-900 border border-amber-300'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}>
                          {!isHoleVerified
                            ? (isJapanese ? '初代貢献者 登録' : '최초 실측 기여')
                            : (isJapanese ? '2-Strike 検証' : '2-Strike 검증')}
                        </span>
                      </h3>
                      <p className="text-[11px] text-stone-500 font-medium">
                        {course.name} ({actualHoleNumber}{isJapanese ? '番目ホール' : '번째 홀'})
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowHoleSpecModal(false)}
                    className="w-7 h-7 rounded-full bg-stone-100 text-stone-500 hover:bg-stone-200 flex items-center justify-center font-bold cursor-pointer transition"
                    title={isJapanese ? '閉じる' : '닫기'}
                  >
                    ✕
                  </button>
                </div>

                {/* 안내 배너: 미확인 구장 vs 기존 제원 수정 분기 */}
                {!isHoleVerified ? (
                  <div className="bg-gradient-to-r from-amber-700 to-yellow-700 text-white p-3 rounded-2xl font-black text-xs space-y-1 shadow-md border-2 border-yellow-300">
                    <div className="flex items-center gap-1.5 text-sm text-yellow-300">
                      <span>👑</span>
                      <span>{isJapanese ? '[初代貢献者] 現地ティー看板の数値を入力' : '[최초 실측 등록] 티박스 팻말 수치 입력'}</span>
                    </div>
                    <p className="text-amber-50 text-[11px] leading-snug">
                      {isJapanese
                        ? 'ティーグラウンドの公式看板に書かれた正確な距離(m)とParを入力してください。登録した諸元は即座に全国公式DBへ永久反映されます！'
                        : '티박스 공식 팻말에 적힌 정확한 거리(m)와 Par를 입력해 주십시오. 입력하신 제원은 즉시 본 구장의 전국 공식 DB로 영구 승격됩니다!'}
                    </p>
                  </div>
                ) : (
                  <div className="bg-rose-600 text-white p-3 rounded-2xl font-black text-xs space-y-1 shadow-md border-2 border-yellow-300">
                    <div className="flex items-center gap-1.5 text-sm text-yellow-300">
                      <span>⚠️</span>
                      <span>{isJapanese ? '[必須原則] 現地案内看板との一致確認' : '[필수 원칙] 현장 팻말 일치 확인'}</span>
                    </div>
                    <p className="text-white text-[11px] leading-snug">
                      {isJapanese
                        ? '必ずティーグラウンドの公式案内看板に書かれた数値と完全に一致させて入力してください。(未検証の誤入力は48時間後に自動破棄されます)'
                        : '반드시 티박스 공식 안내판(팻말)에 적힌 숫자와 완벽히 일치하게 입력해 주십시오. (미검증 허위 수정은 48시간 후 자동 폐기됩니다)'}
                    </p>
                  </div>
                )}

                {/* Par Selection */}
                <div className={`p-3 rounded-xl transition-all ${
                  editingPar === 0
                    ? 'bg-amber-50 border-2 border-amber-400 shadow-sm'
                    : 'bg-white border-2 border-emerald-300'
                }`}>
                  <label className="text-xs font-black text-stone-700 flex items-center justify-between mb-2">
                    <span className="flex items-center gap-1.5">
                      <span>{isJapanese ? '1. 基準打数 (Par) 選択' : '1. 기준 타수 (Par) 선택'}</span>
                      {editingPar === 0 && (
                        <span className="text-[10px] font-black bg-rose-600 text-white px-2 py-0.5 rounded-full animate-pulse">
                          {isJapanese ? '必須選択' : '필수 선택'}
                        </span>
                      )}
                    </span>
                    {editingPar > 0 && (
                      <span className="font-bold text-[11px] text-emerald-700 font-black">
                        {isJapanese ? `現在選択: Par ${editingPar}` : `현재 선택: Par ${editingPar}`}
                      </span>
                    )}
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {[3, 4, 5].map((p) => {
                      const isSelected = Number(editingPar) === p;
                      return (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setEditingPar(p)}
                          className={`h-12 rounded-xl font-black text-base transition flex items-center justify-center gap-1 border-2 active:scale-95 cursor-pointer ${
                            isSelected
                              ? 'bg-emerald-600 text-white border-emerald-700 shadow-md ring-2 ring-emerald-400 scale-[1.02]'
                              : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-100 hover:border-stone-400'
                          }`}
                        >
                          <span>Par {p}</span>
                          {isSelected && <span className="text-xs">✓</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Distance Adjustment */}
                <div className={`p-3 rounded-xl transition-all ${
                  !editingDistance
                    ? 'bg-amber-50 border-2 border-amber-400 shadow-sm'
                    : 'bg-white border-2 border-emerald-300'
                }`}>
                  <label className="text-xs font-black text-stone-700 flex items-center justify-between mb-2">
                    <span className="flex items-center gap-1.5">
                      <span>{isJapanese ? '2. ホール距離 (m) 設定' : '2. 홀 거리 (m) 설정'}</span>
                      {!editingDistance && (
                        <span className="text-[10px] font-black bg-rose-600 text-white px-2 py-0.5 rounded-full animate-pulse">
                          {isJapanese ? '必須入力' : '필수 입력'}
                        </span>
                      )}
                    </span>
                    {editingDistance && (
                      <span className="font-bold text-[11px] text-emerald-700 font-black">
                        {isJapanese ? `現在設定: ${editingDistance}m` : `현재 설정: ${editingDistance}m`}
                      </span>
                    )}
                  </label>

                  <div className="flex items-center gap-2">
                    <div className="flex-1 relative flex items-center">
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        value={editingDistance}
                        onFocus={(e) => {
                          e.target.select();
                        }}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/[^0-9]/g, '');
                          if (!raw) {
                            setEditingDistance('');
                            return;
                          }
                          const clean = raw.replace(/^0+/, '');
                          setEditingDistance(clean);
                        }}
                        placeholder="50"
                        className="w-full h-12 text-center text-2xl font-black rounded-xl border-2 border-stone-300 focus:border-emerald-600 focus:bg-white focus:outline-none bg-stone-50 text-stone-800 pr-9 pl-3 placeholder:text-stone-400 placeholder:text-base placeholder:font-normal"
                      />
                      {editingDistance ? (
                        <button
                          type="button"
                          onClick={() => setEditingDistance('')}
                          className="absolute right-3 w-6 h-6 flex items-center justify-center rounded-full bg-stone-200 hover:bg-stone-300 text-stone-600 hover:text-stone-900 text-xs font-bold transition cursor-pointer"
                          title={isJapanese ? 'クリア' : '지우기'}
                        >
                          ✕
                        </button>
                      ) : null}
                    </div>
                    <span className="text-stone-600 font-black text-base pr-1">m</span>
                  </div>

                  {/* Quick Stepper Buttons */}
                  <div className="grid grid-cols-4 gap-1.5 pt-2">
                    {[-10, -1, +1, +10].map((delta) => (
                      <button
                        key={delta}
                        type="button"
                        onClick={() => {
                          const cur = Number(editingDistance) || 50;
                          const next = Math.max(10, Math.min(300, cur + delta));
                          setEditingDistance(String(next));
                        }}
                        className="h-9 rounded-lg bg-stone-100 hover:bg-stone-200 active:scale-95 text-stone-700 font-black text-xs border border-stone-300 flex items-center justify-center cursor-pointer"
                      >
                        {delta > 0 ? `+${delta}m` : `${delta}m`}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Modal Actions: 미확인 구장 1-Touch 즉시 등록 vs 기존 제원 2단계 확인 */}
                <div className="pt-1">
                  {!isHoleVerified ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          if (!editingPar || editingPar < 3 || editingPar > 5) {
                            alert(isJapanese ? '⚠️ 現地公式看板の基準打数 (Par 3, 4, 5) を選択してください。' : '⚠️ 현장 공식 안내판(팻말)에 적힌 기준 타수 (Par 3, 4, 5 중 하나) 를 선택해 주십시오.');
                            return;
                          }
                          const numDist = Number(editingDistance);
                          if (!editingDistance || isNaN(numDist) || numDist < 10) {
                            alert(isJapanese ? '⚠️ ティー看板を確認し、有効なホール距離 (10m〜300m) を入力してください。' : '⚠️ 현장 팻말을 확인하시고 올바른 홀 거리 (10m ~ 300m) 를 입력해 주십시오.');
                            return;
                          }
                          handleSaveHoleSpec(editingPar, numDist, true);
                        }}
                        className="w-full font-black py-3.5 rounded-xl text-base shadow-lg flex items-center justify-center gap-2 transition active:scale-[0.98] border cursor-pointer bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white border-emerald-400"
                      >
                        <CheckCircle2 className="w-5 h-5 shrink-0" />
                        <span>
                          {editingPar && editingDistance
                            ? (isJapanese
                                ? `✍️ 現地公式看板の諸元で登録・確認 (Par ${editingPar}, ${editingDistance}m)`
                                : `✍️ 현장 공식 안내판 제원으로 등록 및 확인 (Par ${editingPar}, ${editingDistance}m)`)
                            : (isJapanese
                                ? '✍️ 現地公式案内看板に書かれた諸元で登録および確認'
                                : '✍️ 현장 공식 안내판에 적힌 제원으로 등록 및 확인')}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowHoleSpecModal(false)}
                        className="w-full mt-2 py-2.5 bg-stone-100 hover:bg-stone-200 text-stone-600 font-bold rounded-xl text-xs transition cursor-pointer"
                      >
                        {isJapanese ? '閉じる (後で入力)' : '닫기 (나중에 입력)'}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        if (!editingPar || editingPar < 3 || editingPar > 5) {
                          alert(isJapanese ? '⚠️ 現地公式看板の基準打数 (Par 3, 4, 5) を選択してください。' : '⚠️ 현장 공식 안내판(팻말)에 적힌 기준 타수 (Par 3, 4, 5 중 하나) 를 선택해 주십시오.');
                          return;
                        }
                        const numDist = Number(editingDistance);
                        if (!editingDistance || isNaN(numDist) || numDist < 10) {
                          alert(isJapanese ? '⚠️ ティー看板を確認し、有効なホール距離 (10m〜300m) を入力してください。' : '⚠️ 현장 팻말을 확인하시고 올바른 홀 거리 (10m ~ 300m) 를 입력해 주십시오.');
                          return;
                        }
                        setShowSpecConfirmStep(true);
                      }}
                      className="w-full font-black py-3.5 rounded-xl text-base shadow-lg flex items-center justify-center gap-2 transition active:scale-[0.98] border cursor-pointer bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-400"
                    >
                      <CheckCircle2 className="w-5 h-5 shrink-0" />
                      <span>
                        {editingPar && editingDistance
                          ? (isJapanese
                              ? `✍️ 現地公式看板の諸元で登録・確認へ (Par ${editingPar}, ${editingDistance}m)`
                              : `✍️ 현장 공식 안내판 제원으로 등록 및 확인 (Par ${editingPar}, ${editingDistance}m)`)
                          : (isJapanese
                              ? '✍️ 現地公式案内看板に書かれた諸元で登録および確認'
                              : '✍️ 현장 공식 안내판에 적힌 제원으로 등록 및 확인')}
                      </span>
                    </button>
                  )}



                  {/* [대표님 테스트 안심 원복 기능]: 테스트로 등록한 제원을 언제든 0.1초 만에 미확인 상태로 되돌리기 */}
                  {isHoleVerified && (
                    <div className="pt-2 border-t border-stone-200 space-y-1.5 animate-fadeIn">
                      <div className="flex items-center justify-between text-[11px] text-stone-500 font-bold">
                        <span>{isJapanese ? '🧪 テスト入力データを元に戻す (初期化)' : '🧪 테스트 입력 데이터 되돌리기 (원복 / 초기화)'}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (confirm(isJapanese ? 'このホールを「諸元未確認」状態にリセットしますか？' : `${courseLetter}-${holeInCourse}번 홀을 다시 「현장 제원 미확인」 상태로 되돌릴까요?`)) {
                              ParkOnStorage.resetHoleSpecToUnverified(course.id, course.name, Number(baseHoleNumber));
                              const updatedMetadata = (course.holesMetadata || []).map((m) => {
                                if (Number(m.hole) === Number(baseHoleNumber)) {
                                  return { ...m, isVerified: false, contributedBy: undefined };
                                }
                                return m;
                              });
                              const anyVerified = updatedMetadata.some((m) => m.isVerified);
                              const updatedCourse = {
                                ...course,
                                holesMetadata: updatedMetadata,
                                isSpecsVerified: anyVerified,
                              };
                              setCourse(updatedCourse);
                              setShowHoleSpecModal(false);
                              setSpecSavedToast(isJapanese ? '諸元をリセットし、未確認状態に戻しました。' : `${courseLetter}-${holeInCourse}번 홀이 '미확인 상태'로 깨끗이 되돌려졌습니다.`);
                              setTimeout(() => setSpecSavedToast(null), 3000);
                            }
                          }}
                          className="py-2 px-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-black rounded-xl text-[11px] flex items-center justify-center gap-1 transition active:scale-95 cursor-pointer"
                        >
                          <span>{isJapanese ? '↺ このホールを未確認に戻す' : '↺ 이 홀 미확인 원복'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            if (confirm(isJapanese ? 'この球場の全ホールの入力諸元をリセットしますか？' : `[${course.name}] 구장의 모든 홀 입력 제원을 완전히 초기화(전체 미확인 원복)할까요?`)) {
                              ParkOnStorage.resetAllHoleSpecsForCourse(course.id, course.name);
                              const updatedMetadata = (course.holesMetadata || []).map((m) => ({
                                ...m,
                                isVerified: false,
                                contributedBy: undefined,
                              }));
                              const updatedCourse = {
                                ...course,
                                holesMetadata: updatedMetadata,
                                isSpecsVerified: false,
                              };
                              setCourse(updatedCourse);
                              setShowHoleSpecModal(false);
                              setSpecSavedToast(isJapanese ? '球場全体の諸元が未確認にリセットされました。' : `[${course.name}] 구장 전체 제원이 '미확인 상태'로 깨끗이 초기화되었습니다.`);
                              setTimeout(() => setSpecSavedToast(null), 3000);
                            }
                          }}
                          className="py-2 px-2 bg-stone-100 hover:bg-stone-200 text-stone-700 border border-stone-300 font-black rounded-xl text-[11px] flex items-center justify-center gap-1 transition active:scale-95 cursor-pointer"
                        >
                          <span>{isJapanese ? '↺ コース全体を初期化' : '↺ 구장 전체 초기화'}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </>
            ) : (
              /* Step 2: 2단계 안전 확인 팝업 (2-Strike 시스템) */
              <div className="space-y-3.5 py-1 animate-fadeIn">
                <div className="text-center space-y-1 border-b pb-3">
                  <div className="w-12 h-12 rounded-full bg-amber-100 text-amber-800 flex items-center justify-center text-2xl mx-auto shadow-xs">
                    ⚠️
                  </div>
                  <h3 className="text-lg font-black text-stone-900">
                    {isJapanese ? 'もう一度ご確認ください' : '다시 한번 확인하십시오'}
                  </h3>
                  <p className="text-xs text-stone-600 font-medium">
                    {isJapanese ? '誤入力やいたずら防止のため、最終確認を行います。' : '혹시 잘못 입력하거나 장난에 의한 수정을 방지하기 위해 최종 확인합니다.'}
                  </p>
                </div>

                {/* 비교 확인 박스 */}
                <div className="bg-stone-50 rounded-2xl p-3 border border-stone-200 space-y-2 text-xs">
                  <div className="flex items-center justify-between border-b border-stone-200 pb-1.5">
                    <span className="font-bold text-stone-600">{isJapanese ? '対象コース＆ホール' : '대상 구장 및 홀'}</span>
                    <span className="font-black text-stone-900">{course.name} {courseLetter}-{holeInCourse}{isJapanese ? '番ホール' : '번 홀'}</span>
                  </div>

                  <div className="flex items-center justify-between border-b border-stone-200 pb-1.5">
                    <span className="font-bold text-stone-600">{isJapanese ? '基準打数 (Par)' : '기준 타수 (Par)'}</span>
                    <div className="flex items-center gap-2 font-black">
                      {isHoleVerified ? (
                        <span className="text-stone-400 line-through">Par {holeMetadata.par}</span>
                      ) : (
                        <span className="text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded text-[11px]">{isJapanese ? '未確認(空欄)' : '미확인(공란)'}</span>
                      )}
                      <span className="text-emerald-700 text-sm">➔ Par {editingPar}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-b border-stone-200 pb-1.5">
                    <span className="font-bold text-stone-600">{isJapanese ? 'ホール距離 (m)' : '홀 거리 (m)'}</span>
                    <div className="flex items-center gap-2 font-black">
                      {isHoleVerified ? (
                        <span className="text-stone-400 line-through">{holeMetadata.distanceMeter && holeMetadata.distanceMeter > 0 ? `${holeMetadata.distanceMeter}m` : '__m'}</span>
                      ) : (
                        <span className="text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded text-[11px]">{isJapanese ? '未確認(空欄)' : '미확인(공란)'}</span>
                      )}
                      <span className="text-emerald-700 text-sm">➔ {editingDistance}m</span>
                    </div>
                  </div>

                  <div className="bg-emerald-50 rounded-xl p-2.5 text-[11px] text-emerald-900 leading-snug border border-emerald-200">
                    <p className="font-extrabold text-emerald-950">
                      {isJapanese ? '💡 2-Strike 集団検証システム' : '💡 2-Strike 집단지성 승격 안내'}
                    </p>
                    <p className="text-emerald-800 mt-0.5">
                      {isJapanese
                        ? <>• <strong>自分の組</strong>: 修正後すぐに変更諸元が適用されます。<br />• <strong>2組以上が同一修正</strong>した場合、全国公式諸元へ自動昇格。(未検証は48時間後自動廃棄)</>
                        : (isJapanese ? <>• <strong>自チーム</strong>: 修正即時に新しい諸元が適用されます。<br />• <strong>2チーム以上が同一修正</strong>した場合、全国公式諸元として自動承認されます。</> : <>• <strong>본인 팀</strong>: 수정 즉시 바뀐 제원으로 적용됩니다.<br />• <strong>2개 팀 이상 동일 수정</strong> 시 전국 공식 구장 제원으로 자동 영구 승격됩니다. (미검증 수정은 48시간 후 자동 폐기)</>)}
                    </p>
                  </div>
                </div>

                {/* 최종 확인 버튼 그룹 */}
                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleSaveHoleSpec(editingPar, Number(editingDistance) || 50, false)}
                    className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-black py-3.5 rounded-xl text-base shadow-lg flex items-center justify-center gap-2 transition active:scale-[0.98] border border-emerald-400 cursor-pointer"
                  >
                    <CheckCircle2 className="w-5 h-5" />
                    <span>
                      {!isHoleVerified
                        ? (isJapanese ? '✍️ 看板と一致！公認諸元として即時登録' : '✍️ 팻말과 일치! 공인 제원으로 즉시 영구 등록')
                        : (isJapanese ? '正解です！自分の組の諸元に即時適用' : '맞습니다! 본인 팀 제원 즉시 적용')}
                    </span>
                  </button>

                  {/* 2-Strike 공식 승격 버튼 */}
                  <button
                    type="button"
                    onClick={() => handleSaveHoleSpec(editingPar, Number(editingDistance) || 50, true)}
                    className="w-full bg-amber-500 hover:bg-amber-600 text-white font-black py-2.5 rounded-xl text-xs flex items-center justify-center gap-1.5 transition active:scale-95 shadow-xs cursor-pointer"
                    title={isJapanese ? '2組一致確認で全国公式DBへ即時永久昇格' : '2개 팀 일치 확인으로 전국 공식 DB에 즉시 영구 승격'}
                  >
                    <span>{isJapanese ? '👍 前の組の修正内容と一致 (2-Strike 即時公式昇格)' : '👍 앞 팀 수정 내용 맞음 (2-Strike 즉시 공식 승격)'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowSpecConfirmStep(false)}
                    className="w-full py-2 bg-stone-100 hover:bg-stone-200 text-stone-600 font-bold rounded-xl text-xs"
                  >
                    {isJapanese ? '← 内容を再修正する' : '← 내용 다시 수정하기'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ⌚ 스마트워치 원클릭 연동 (동적 QR & PIN 코드 & 즉시 실행 모달) */}
      <WatchConnectModal
        isOpen={showWatchConnectModal}
        onClose={() => setShowWatchConnectModal(false)}
        roundId={roundId || session?.id || ''}
      />

      {/* 🎉 [대표님 특명 현장 표준]: 매 9홀(코스) 완주 시 미니 팡파레 & 공식 직인 스탬프 & 대형 2-Button 분기 모달 */}
      <CourseStampModal
        isOpen={Boolean(courseCompletedModalInfo && courseCompletedModalInfo.isOpen && session)}
        info={courseCompletedModalInfo}
        isLeader={Boolean(isCurrentUserLeader)}
        leaderName={currentLeaderPlayer?.name || (isJapanese ? '代表' : '조장')}
        session={session!}
        course={course || undefined}
        isJapanese={isJapanese}
        onProceedToCourse={(letter) => handleProceedToNextCourse(letter)}
        onFinishRound={handleFinishRoundFromModal}
        onTransferLeader={(newLeaderId) => handleTransferLeader(newLeaderId)}
      />

      {/* [5대 마스터 아키텍처 1]: 목표 홀 도달 시 심플 2가지 선택 모달 */}
      {showTargetHoleReachedModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white rounded-3xl w-full max-w-sm shadow-2xl border-2 border-amber-400 overflow-hidden flex flex-col p-5 space-y-4 animate-scaleUp">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-400 to-amber-600 text-stone-950 flex items-center justify-center font-black text-2xl mx-auto shadow-lg">
              🎯
            </div>

            <div className="text-center space-y-1">
              <span className="text-[10px] bg-emerald-100 text-emerald-800 font-extrabold px-2.5 py-0.5 rounded-full">
                {isJapanese ? '目標ホール到達' : '목표 홀 도달'}
              </span>
              <h3 className="text-xl font-black text-stone-900">
                {isJapanese ? `目標 ${session.targetHolesCount || session.totalHoles}ホール完走！` : `목표 ${session.targetHolesCount || session.totalHoles}홀 완주!`}
              </h3>
              <p className="text-xs text-stone-600 font-semibold leading-relaxed pt-1">
                {isJapanese
                  ? <>おめでとうございます！設定した目標ホールをすべて終えました。<br />続けてさらにプレーしますか、それとも本日のラウンドを終了しますか？</>
                  : (isJapanese ? <>おめでとうございます！設定した目標ホールをすべて完走しました。<br />続けてプレーしますか、それとも本日のラウンドを終了しますか？</> : <>축하합니다! 설정하신 목표 홀을 모두 마쳤습니다.<br />계속해서 더 치시겠습니까, 아니면 오늘 경기를 종료하시겠습니까?</>)}
              </p>
            </div>

            {/* 심플 딱 2가지 선택 버튼 */}
            <div className="space-y-2.5 pt-2">
              <button
                type="button"
                onClick={handleExtendNext9Holes}
                className="w-full bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black py-4 px-4 rounded-2xl text-base flex items-center justify-center gap-2 shadow-lg transition active:scale-[0.98] border border-emerald-400 cursor-pointer"
              >
                <span>{isJapanese ? '⛳ 続けてプレーする (+9ホール巡回延長)' : '⛳ 계속 이어서 더 치기 (+9홀 순환 연장)'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowTargetHoleReachedModal(false);
                  handleFinishRound();
                }}
                className="w-full bg-stone-100 hover:bg-stone-200 text-stone-800 font-black py-3.5 px-4 rounded-2xl text-sm flex items-center justify-center gap-1.5 transition active:scale-[0.98] border border-stone-300 cursor-pointer"
              >
                <span>{isJapanese ? '🏁 ここでラウンドを終了する' : '🏁 여기서 경기 종료하기'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* [5대 마스터 아키텍처 5]: 공식 시합용 '홀 전담 심판 모드' 2인 교차 확인 팝업 */}
      {showPlayerCrossCheckModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white rounded-3xl w-full max-w-sm shadow-2xl border-2 border-purple-500 overflow-hidden flex flex-col p-5 space-y-4 animate-scaleUp">
            <div className="w-14 h-14 rounded-2xl bg-purple-600 text-white flex items-center justify-center font-black text-2xl mx-auto shadow-lg">
              ⚖️
            </div>

            <div className="text-center space-y-1">
              <span className="text-[10px] bg-purple-100 text-purple-800 font-extrabold px-2.5 py-0.5 rounded-full">
                {isJapanese ? '公式競技記録 クロス検証' : '공식 시합 기록 교차 검증'}
              </span>
              <h3 className="text-lg font-black text-stone-900">
                {courseLetter}-{holeInCourse}{isJapanese ? '番ホール 審判スコア確認' : '번 홀 심판 타수 확인'}
              </h3>
              <p className="text-xs text-stone-600 font-medium pt-0.5">
                {isJapanese
                  ? <>ホール専任審判が記録したスコアが合っているか確認してください。<br />プレーヤー1名以上の承認で両者とも次のホールへ進みます。</>
                  : (isJapanese ? <>ホール専任審判が記録したスコアが一致しているかご確認ください。<br />選手1名以上の承認で両者とも次のホールへ移動します。</> : <>홀 전담 심판이 기록한 조원 타수가 맞는지 확인해 주십시오.<br />선수 1명 이상 승인 시 양쪽 모두 다음 홀로 이동합니다.</>)}
              </p>
            </div>

            {/* 선수별 타수 확인 표 */}
            <div className="bg-stone-50 rounded-2xl p-3 border border-stone-200 space-y-2 text-xs">
              <div className="grid grid-cols-4 font-black text-stone-500 text-[11px] pb-1 border-b border-stone-200 text-center">
                <span className="text-left pl-1">{isJapanese ? '選手' : '선수'}</span>
                <span>{isJapanese ? '打数' : '타수'}</span>
                <span>OB</span>
                <span>{isJapanese ? '判定' : '판정'}</span>
              </div>
              {session.players.filter((p) => !p.isOut).map((p) => {
                const defaultVal = countingMode === 'ZERO_BASE' ? 0 : currentPar;
                const s = p.scores?.[actualHoleNumber] ?? defaultVal;
                const ob = p.obCount?.[actualHoleNumber] ?? 0;
                const isRest = restingPlayerIds.includes(p.id);
                return (
                  <div key={p.id} className="grid grid-cols-4 items-center text-center py-1 border-b border-stone-100 text-stone-900 font-extrabold">
                    <span className="text-left pl-1 truncate">{p.name}</span>
                    <span className="text-emerald-700 font-black text-sm">{isRest ? (isJapanese ? '休憩' : '휴식') : `${s}${isJapanese ? '打' : '타'}`}</span>
                    <span className="text-rose-600 font-bold">{isRest ? '-' : `${ob}${isJapanese ? '回' : '회'}`}</span>
                    <span className="text-xs font-black text-emerald-800">{isJapanese ? '正常' : '정상'}</span>
                  </div>
                );
              })}
            </div>

            {/* 승인 vs 재확인 버튼 */}
            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={handleConfirmCrossCheck}
                className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-black py-3.5 rounded-2xl text-base shadow-md flex items-center justify-center gap-2 transition active:scale-[0.98] border border-emerald-400 cursor-pointer"
              >
                <span>{isJapanese ? '👍 スコア一致 (次のホールへ)' : '👍 타수 일치 (다음 홀 이동)'}</span>
              </button>

              <button
                type="button"
                onClick={handleRejectCrossCheck}
                className="w-full bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold py-2.5 rounded-xl text-xs flex items-center justify-center gap-1 transition active:scale-95 cursor-pointer"
              >
                <span>{isJapanese ? '✋ スコア不一致 (審判へ再確認要請)' : '✋ 타수 불일치 (심판에게 재확인 요청)'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 심판 담당 홀 변경 모달 */}
      {showRefereeAssignModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 animate-fadeIn">
          <div className="bg-white w-full max-w-sm rounded-3xl p-4 space-y-3.5 shadow-2xl border border-stone-200 animate-scaleUp">
            <div className="flex items-center justify-between border-b pb-2">
              <div className="flex items-center gap-1.5 font-black text-stone-900 text-base">
                <span>⚖️</span>
                <span>{isJapanese ? '審判担当ホール位置変更' : '심판 담당 홀 위치 변경'}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowRefereeAssignModal(false)}
                className="w-7 h-7 rounded-full bg-stone-100 text-stone-500 hover:bg-stone-200 flex items-center justify-center font-bold"
              >
                ✕
              </button>
            </div>
            <p className="text-xs text-stone-600 font-medium">
              {isJapanese ? '審判スマホから即座に担当ホールを変更できます。' : '심판 폰에서 1초 만에 배정 위치를 변경하여 해당 홀을 전담할 수 있습니다.'}
            </p>

            <div className="space-y-2">
              <span className="text-xs font-black text-stone-800">{isJapanese ? `移動するホール選択 (${courseLetter}コース):` : `이동할 홀 선택 (${courseLetter}코스):`}</span>
              <div className="grid grid-cols-3 gap-1.5">
                {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((hNum) => (
                  <button
                    key={hNum}
                    type="button"
                    onClick={() => {
                      handleSwitchCourse(courseLetter, hNum, currentRoundNumber);
                      setShowRefereeAssignModal(false);
                      setCrossCheckToast(
                        isJapanese
                          ? `⚖️ 審判担当ホールが ${courseLetter}-${hNum}番ホールに変更されました。`
                          : `⚖️ 심판 담당 홀이 ${courseLetter}-${hNum}번 홀로 변경되었습니다.`
                      );
                      setTimeout(() => setCrossCheckToast(null), 3000);
                    }}
                    className={`py-2.5 rounded-xl font-black text-xs transition border cursor-pointer ${
                      holeInCourse === hNum
                        ? 'bg-purple-600 text-white border-purple-700 shadow-sm'
                        : 'bg-stone-50 text-stone-800 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    {courseLetter}-{hNum}{isJapanese ? '番ホール' : '번 홀'}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ⚖️ 공식 시합: 홀 전담 심판 수락 팝업 (주최자로부터 심판 지정받았을 때만 출현) */}
      {showRefereeInviteModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white w-full max-w-sm rounded-3xl p-5 space-y-4 shadow-2xl border-2 border-purple-400 text-center animate-scaleUp">
            <div className="w-14 h-14 bg-purple-100 text-purple-800 rounded-3xl flex items-center justify-center text-3xl mx-auto shadow-inner">
              ⚖️
            </div>

            <div className="space-y-1.5">
              <h3 className="text-lg font-black text-stone-900">
                {isJapanese ? '公式競技: ホール専任審判 任命' : '공식 시합: 홀 전담 심판 임명'}
              </h3>
              <p className="text-xs text-stone-600 font-medium leading-relaxed">
                {isJapanese
                  ? <>大会主催者より本ラウンドの <strong className="text-purple-700 font-black">[ホール専任審判]</strong> に公式任命されました。<br />審判モードで入場しますか？</>
                  : (isJapanese ? <>大会主催者より本ラウンドの<strong className="text-purple-700 font-black">[ホール専任審判]</strong>に公式指定されました。<br />審判モードで入場しますか？</> : <>대회 주최자로부터 본 라운드의 <strong className="text-purple-700 font-black">[홀 전담 심판]</strong>으로 공식 지정되었습니다.<br />심판 모드로 입장하시겠습니까?</>)}
              </p>
            </div>

            <div className="bg-purple-50 rounded-2xl p-3 border border-purple-200 text-left space-y-1 text-xs text-purple-900 font-bold">
              <div>📍 <strong>{isJapanese ? '担当コース:' : '담당 코스:'}</strong> {course.name} ({courseLetter}-{holeInCourse}{isJapanese ? '番ホール' : '번 홀'})</div>
              <div>✍️ <strong>{isJapanese ? '役割:' : '역할:'}</strong> {isJapanese ? '組別4名の公式打数入力およびリアルタイム相互検証' : '조별 4인 타수 공식 기입 및 실시간 교차 검증'}</div>
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setIsRefereeMode(true);
                  setShowRefereeInviteModal(false);
                  setCrossCheckToast(isJapanese ? `⚖️ 審判モードを受諾しました。(${courseLetter}-${holeInCourse}番ホール専任)` : `⚖️ 심판 모드로 수락되었습니다. (${courseLetter}-${holeInCourse}번 홀 전담)`);
                  setTimeout(() => setCrossCheckToast(null), 3500);
                }}
                className="w-full bg-purple-700 hover:bg-purple-600 text-white font-black py-3.5 rounded-2xl text-sm shadow-md transition active:scale-[0.98] cursor-pointer flex items-center justify-center gap-1.5"
              >
                <span>{isJapanese ? '✍️ 受諾して審判モードで入場' : '✍️ 수락하고 심판 모드로 입장'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsRefereeMode(false);
                  setShowRefereeInviteModal(false);
                }}
                className="w-full bg-stone-100 hover:bg-stone-200 text-stone-600 font-bold py-2.5 rounded-xl text-xs transition active:scale-95 cursor-pointer"
              >
                {isJapanese ? '一般プレーヤーとして参加' : '일반 플레이어로 참여하기'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 9. Total Cumulative Score & Course Score Breakdown Modal */}
      {showTotalScoreModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 animate-fadeIn">
          <div className="bg-white w-full max-w-md rounded-3xl p-4 space-y-3 shadow-2xl border border-stone-200 max-h-[92vh] flex flex-col animate-slideUp">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b pb-2.5">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-2xl bg-emerald-700 text-white flex items-center justify-center text-lg font-black shadow-sm">
                  ⛳
                </div>
                <div>
                  <h3 className="font-black text-stone-900 text-base flex items-center gap-1.5">
                    <span>{isJapanese ? 'コース別スコア検索＆累積状況' : '코스별 스코어 검색 & 누적 현황'}</span>
                  </h3>
                  <p className="text-[11px] text-stone-500 font-medium">
                    {course.name} · {confirmedHoles.length > 0 ? (isJapanese ? `計 ${confirmedHoles.length}ホール進行確認` : `총 ${confirmedHoles.length}홀 진행 확인`) : (isJapanese ? '1番ホール開始待機 (0打 / 0ホール)' : '1번 홀 시작 대기 (0타 / 0홀)')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowTotalScoreModal(false)}
                className="w-8 h-8 rounded-full bg-stone-100 text-stone-500 hover:bg-stone-200 flex items-center justify-center font-bold text-base transition"
              >
                ✕
              </button>
            </div>

            {/* Modal Top 3-Mode Tabs: [ 📋 코스별 카드 ] [ 📊 통합 (평균 타수) ] [ 📋 홀별 상세표 ] */}
            <div className="grid grid-cols-3 gap-1 p-1 bg-stone-100 rounded-2xl shrink-0">
              <button
                type="button"
                onClick={() => setModalActiveTab('COURSES')}
                className={`py-2 px-1 rounded-xl font-black text-xs transition flex items-center justify-center gap-1 shadow-xs ${
                  modalActiveTab === 'COURSES'
                    ? 'bg-emerald-700 text-white shadow-sm ring-1 ring-emerald-500'
                    : 'text-stone-600 hover:text-stone-900 hover:bg-white/60'
                }`}
              >
                <span>{isJapanese ? '📋 コース別カード' : '📋 코스별 카드'}</span>
                <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-white/20">
                  {courseSegments.length}{isJapanese ? '枚' : '장'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setModalActiveTab('INTEGRATED')}
                className={`py-2 px-1 rounded-xl font-black text-xs transition flex items-center justify-center gap-1 shadow-xs ${
                  modalActiveTab === 'INTEGRATED'
                    ? 'bg-amber-600 text-white shadow-sm ring-1 ring-amber-400'
                    : 'text-stone-600 hover:text-stone-900 hover:bg-white/60'
                }`}
              >
                <span>{isJapanese ? '📊 統合 (平均)' : '📊 통합 (평균)'}</span>
                <span className="text-[10px] px-1 py-0.2 rounded bg-amber-400 text-amber-950 font-black">
                  {isJapanese ? '平均' : '평균'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setModalActiveTab('MATRIX')}
                className={`py-2 px-1 rounded-xl font-black text-xs transition flex items-center justify-center gap-1 shadow-xs ${
                  modalActiveTab === 'MATRIX'
                    ? 'bg-stone-900 text-amber-300 shadow-sm'
                    : 'text-stone-600 hover:text-stone-900 hover:bg-white/60'
                }`}
              >
                <span>{isJapanese ? '📋 ホール別詳細表' : '📋 홀별 상세표'}</span>
              </button>
            </div>

            {/* Modal Scrollable Body */}
            <div className="flex-1 overflow-y-auto space-y-3.5 pr-0.5">
              {/* TAB 1: 📋 코스별 카드 (석 장이 뜨는 뷰) */}
              {modalActiveTab === 'COURSES' && (
                <div className="space-y-3">
                  {/* Quick Course Filter Chips */}
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar text-xs">
                    <span className="font-extrabold text-stone-600 text-[11px] shrink-0">{isJapanese ? '検索フィルター:' : '검색 필터:'}</span>
                    <button
                      type="button"
                      onClick={() => setCourseFilterLetter('ALL')}
                      className={`px-2.5 py-1 rounded-full font-black text-xs shrink-0 transition ${
                        courseFilterLetter === 'ALL'
                          ? 'bg-emerald-800 text-white shadow-xs'
                          : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                      }`}
                    >
                      {isJapanese ? `すべて (${courseSegments.length}枚すべて表示)` : `전체 (${courseSegments.length}장 모두 보기)`}
                    </button>
                    {uniqueLettersInSegments.map((l) => (
                      <button
                        key={l}
                        type="button"
                        onClick={() => setCourseFilterLetter(l)}
                        className={`px-2.5 py-1 rounded-full font-black text-xs shrink-0 transition ${
                          courseFilterLetter === l
                            ? 'bg-emerald-700 text-white shadow-xs'
                            : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                        }`}
                      >
                        {l}{isJapanese ? 'コース' : '코스'}
                      </button>
                    ))}
                  </div>

                  {/* 🎯 골프 공인 언더파 기호 안내 범례 */}
                  <ScoreBadgeLegend />

                  {courseSegments.length === 0 ? (
                    <div className="bg-stone-50 rounded-2xl p-6 text-center border border-stone-200 space-y-1">
                      <p className="text-sm font-black text-stone-700">{isJapanese ? 'まだプレーしたコースがありません。' : '아직 진행된 코스가 없습니다.'}</p>
                      <p className="text-xs text-stone-400">{isJapanese ? 'ホールプレー後に[確認]をタップするとコース別カードが自動作成されます。' : '홀 플레이 후 [확인]을 누르면 코스별 카드가 자동 생성됩니다.'}</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {courseSegments
                        .filter((seg) => courseFilterLetter === 'ALL' || seg.courseLetter === courseFilterLetter)
                        .map((seg) => (
                          <div
                            key={seg.segmentKey}
                            className="bg-white rounded-2xl p-3 border-2 border-emerald-200/90 shadow-sm space-y-2.5"
                          >
                            {/* Card Header */}
                            <div className="flex items-center justify-between border-b border-stone-100 pb-2">
                              <div className="flex items-center gap-2">
                                <span className="bg-emerald-800 text-white font-black text-xs px-2.5 py-1 rounded-xl shadow-xs flex items-center gap-1">
                                  ⛳ {seg.title}
                                </span>
                                <span className={`text-xs font-black px-2 py-0.5 rounded-lg ${
                                  seg.isCompleted
                                    ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                    : 'bg-stone-100 text-stone-700'
                                }`}>
                                  {seg.isCompleted ? (isJapanese ? '9ホール完走 🏆' : '9홀 완주 🏆') : (isJapanese ? `${seg.playedCount}ホール進行確認` : `${seg.playedCount}홀 진행 확인`)}
                                </span>
                              </div>
                              <span className="text-xs font-extrabold text-stone-600">
                                {isJapanese ? '基準 Par ' : '기준 Par '}<strong className="text-emerald-900">{seg.segmentPar}</strong>{isJapanese ? '打' : '타'}
                              </span>
                            </div>

                            {/* Players in this course card */}
                            <div className="space-y-2">
                              {seg.playerSummaries.map((ps, pIdx) => (
                                <div
                                  key={ps.player.id}
                                  className="bg-stone-50/90 rounded-xl p-2.5 border border-stone-200/80 space-y-1.5"
                                >
                                  {/* Player Summary Row */}
                                  <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-1.5">
                                      <span className="w-5 h-5 rounded-full bg-stone-200 text-stone-800 flex items-center justify-center font-black text-[11px]">
                                        {pIdx + 1}
                                      </span>
                                      <span className="font-extrabold text-stone-900 text-sm">
                                        {formatPlayerDisplayName(ps.player.name, ps.player.isSelf, isJapanese)}
                                      </span>
                                      <span className="text-[10px] text-stone-500 font-bold">
                                        ({isJapanese ? '平均 ' : '평균 '}{ps.avgHole}{isJapanese ? '打/ホール' : '타/홀'})
                                      </span>
                                    </div>

                                    <div className="flex items-center gap-1.5">
                                      <span className={`text-[10px] font-black px-1.5 py-0.5 rounded ${
                                        ps.diff > 0
                                          ? 'bg-rose-100 text-rose-700'
                                          : ps.diff < 0
                                          ? 'bg-blue-100 text-blue-700'
                                          : 'bg-stone-200 text-stone-700'
                                      }`}>
                                        {ps.playedCount === 0 ? (isJapanese ? '待機' : '대기') : ps.diff === 0 ? 'Even' : ps.diff > 0 ? `+${ps.diff}` : `${ps.diff}`}
                                      </span>
                                      <span className="font-black text-sm text-emerald-950">
                                        {isJapanese ? '計 ' : '총 '}{ps.strokes}{isJapanese ? '打' : '타'}
                                      </span>
                                    </div>
                                  </div>

                                  {/* 1~9 Hole Mini Matrix Pill Strip (홀 번호 + Par 표시 + 동그라미/왕관/황금링 적용) */}
                                  <div className="grid grid-cols-9 gap-1 text-center text-[10px]">
                                    {ps.holeDetails.map((hd) => (
                                      <div
                                        key={hd.hNum}
                                        className="rounded-lg py-1 px-0.5 border border-stone-200/90 bg-white flex flex-col items-center justify-between min-h-[50px] shadow-2xs"
                                        title={`${hd.baseHole ?? hd.hNum}번 홀 (Par ${hd.par}): ${hd.strokes ?? '미진행'}타`}
                                      >
                                        <div className="flex flex-col items-center justify-center leading-tight mb-1 select-none">
                                          <span className="text-[10px] text-stone-700 font-extrabold leading-none">
                                            {hd.baseHole ?? hd.hNum}{isJapanese ? '番' : '번'}
                                          </span>
                                          <span className="text-[9px] font-black text-emerald-800 bg-emerald-50 border border-emerald-200/80 px-1 py-0.5 rounded mt-0.5 leading-none">
                                            P{hd.par}
                                          </span>
                                        </div>
                                        <div className="flex items-center justify-center flex-1 w-full pt-0.5">
                                          <HoleScoreBadge
                                            score={hd.strokes}
                                            par={hd.par}
                                            isConfirmed={hd.isConfirmed}
                                            size="sm"
                                          />
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: 📊 통합 (평균 타수 종합 분석 뷰) */}
              {modalActiveTab === 'INTEGRATED' && (
                <div className="space-y-4">
                  {/* 1. Course-by-Course Integrated Averages */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs font-black text-stone-800">
                      <span className="flex items-center gap-1 text-amber-900">
                        <span>{isJapanese ? '📊 コース別統合合算＆平均打数' : '📊 코스별 통합 합산 & 평균 타수'}</span>
                      </span>
                      <span className="text-[10px] text-stone-500 font-normal">
                        {isJapanese ? '複数周回(1周・2周)プレー時に自動統合算出' : '다회차(1차·2차) 진행 시 자동 통합 산출'}
                      </span>
                    </div>

                    {integratedCourseGroups.length === 0 ? (
                      <div className="bg-stone-50 rounded-2xl p-4 text-center border border-stone-200">
                        <p className="text-xs font-bold text-stone-600">{isJapanese ? '入力された確定スコアがありません。' : '입력된 확인 스코어가 없습니다.'}</p>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {integratedCourseGroups.map((group) => (
                          <div
                            key={group.courseLetter}
                            className="bg-white rounded-2xl p-3 border-2 border-amber-200 shadow-sm space-y-2.5"
                          >
                            {/* Group Header */}
                            <div className="flex items-center justify-between border-b border-amber-100 pb-2">
                              <div className="flex items-center gap-2">
                                <span className="bg-amber-600 text-white font-black text-xs px-2.5 py-1 rounded-xl shadow-xs">
                                  {group.courseLetter}{isJapanese ? 'コース統合分析' : '코스 통합 분석'}
                                </span>
                                <span className="text-xs font-black text-amber-950">
                                  {isJapanese ? `計 ${group.totalRounds}回進行 (${group.totalPlayedHoles}ホール)` : `총 ${group.totalRounds}회 진행 (${group.totalPlayedHoles}홀)`}
                                </span>
                              </div>
                              <span className="text-[11px] font-bold text-stone-500">
                                {isJapanese ? `総基準 Par ${group.totalPar}打` : `총 기준 Par ${group.totalPar}타`}
                              </span>
                            </div>

                            {/* If multiple rounds exist (e.g. C코스 1회차 vs 2회차) */}
                            {group.totalRounds > 1 && (
                              <div className="bg-amber-50/70 p-2 rounded-xl border border-amber-100 space-y-1 text-xs">
                                <div className="text-[11px] font-black text-amber-900 flex items-center gap-1">
                                  <span>{isJapanese ? '🔄 周回別詳細比較:' : '🔄 회차별 세부 비교:'}</span>
                                </div>
                                <div className="grid grid-cols-2 gap-1.5">
                                  {group.segments.map((seg) => (
                                    <div key={seg.segmentKey} className="bg-white p-2 rounded-lg border border-amber-200 text-center">
                                      <div className="font-extrabold text-stone-800 text-[11px]">{seg.title}</div>
                                      <div className="text-xs font-black text-emerald-950 mt-0.5">
                                        {isJapanese ? `${seg.playedCount}ホール確認 (${seg.segmentPar}打基準)` : `${seg.playedCount}홀 확인 (${seg.segmentPar}타 기준)`}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {/* Player stats in this course group */}
                            <div className="space-y-2">
                              {group.playerStats.map((pStat) => (
                                <div
                                  key={pStat.player.id}
                                  className="bg-stone-50 rounded-xl p-2.5 border border-stone-200 space-y-1.5"
                                >
                                  <div className="flex items-center justify-between">
                                    <span className="font-extrabold text-sm text-stone-900">
                                      {formatPlayerDisplayName(pStat.player.name, pStat.player.isSelf, isJapanese)}
                                    </span>
                                    <div className="flex items-center gap-1.5">
                                      <span className={`text-[10px] font-black px-1.5 py-0.5 rounded ${
                                        pStat.diff > 0
                                          ? 'bg-rose-100 text-rose-700'
                                          : pStat.diff < 0
                                          ? 'bg-blue-100 text-blue-700'
                                          : 'bg-stone-200 text-stone-700'
                                      }`}>
                                        {pStat.diff === 0 ? 'Even' : pStat.diff > 0 ? `+${pStat.diff}` : `${pStat.diff}`}
                                      </span>
                                      <span className="font-black text-sm text-stone-900">
                                        {isJapanese ? '計 ' : '총 '}{pStat.totalStrokes}{isJapanese ? '打' : '타'}
                                      </span>
                                    </div>
                                  </div>

                                  {/* 2 Key Metrics: 1홀당 평균 & 9홀 환산 */}
                                  <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                                    <div className="bg-white p-2 rounded-lg border border-stone-200 text-center">
                                      <span className="text-[10px] text-stone-500 font-bold block">{isJapanese ? '1ホール当たり平均打数' : '1홀당 평균 타수'}</span>
                                      <span className="text-sm font-black text-emerald-950">{pStat.avgPerHole}{isJapanese ? '打' : '타'}</span>
                                    </div>
                                    <div className="bg-white p-2 rounded-lg border border-stone-200 text-center">
                                      <span className="text-[10px] text-stone-500 font-bold block">{isJapanese ? '9ホール換算平均' : '9홀 환산 평균'}</span>
                                      <span className="text-sm font-black text-amber-800">{pStat.converted9Hole}{isJapanese ? '打' : '타'}</span>
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* 2. Overall Players Integrated Ranking & Averages */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs font-black text-stone-800">
                      <span className="flex items-center gap-1 text-emerald-900">
                        <span>{isJapanese ? '🏆 全コース統合 総合順位＆平均指標' : '🏆 전 코스 통합 종합 순위 및 평균 지표'}</span>
                      </span>
                      <span className="text-[10px] text-stone-500 font-normal">
                        {isJapanese ? `計 ${confirmedHoles.length}ホール基準` : `총 ${confirmedHoles.length}홀 기준`}
                      </span>
                    </div>

                    <div className="bg-white rounded-2xl p-2 border border-stone-200 space-y-1.5 shadow-sm">
                      {overallPlayerRankings.map((item, rank) => (
                        <div
                          key={item.player.id}
                          className="p-2.5 rounded-xl border border-stone-200 space-y-1.5"
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className={`w-5 h-5 rounded-full flex items-center justify-center font-black text-[11px] ${
                                rank === 0 ? 'bg-amber-400 text-amber-950 shadow-xs' : 'bg-stone-200 text-stone-700'
                              }`}>
                                {rank + 1}
                              </span>
                              <span className="font-extrabold text-stone-900 text-sm">
                                {formatPlayerDisplayName(item.player.name, item.player.isSelf, isJapanese)}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span className={`text-xs font-black px-2 py-0.5 rounded-md ${
                                item.diff > 0
                                  ? 'bg-rose-100 text-rose-700'
                                  : item.diff < 0
                                  ? 'bg-blue-100 text-blue-700'
                                  : 'bg-stone-100 text-stone-700'
                              }`}>
                                {item.scoredCount === 0 ? (isJapanese ? '待機' : '대기') : item.diff === 0 ? 'Even' : item.diff > 0 ? `+${item.diff}` : `${item.diff}`}
                              </span>
                              <span className="font-black text-base text-emerald-950">
                                {isJapanese ? '計 ' : '총 '}{item.strokes}{isJapanese ? '打' : '타'} <span className="text-xs text-stone-400 font-bold">({item.scoredCount}{isJapanese ? 'ホール' : '홀'})</span>
                              </span>
                            </div>
                          </div>

                          {/* Averages */}
                          <div className="grid grid-cols-3 gap-1 pt-1 text-center">
                            <div className="bg-stone-50 py-1.5 px-1 rounded-lg">
                              <div className="text-[9px] text-stone-500 font-bold">{isJapanese ? '1ホール平均' : '1홀당 평균'}</div>
                              <div className="text-xs font-black text-stone-900">{item.avgPerHole}{isJapanese ? '打' : '타'}</div>
                            </div>
                            <div className="bg-stone-50 py-1.5 px-1 rounded-lg">
                              <div className="text-[9px] text-stone-500 font-bold">{isJapanese ? '9ホール換算' : '9홀 환산'}</div>
                              <div className="text-xs font-black text-amber-800">{item.converted9Hole}{isJapanese ? '打' : '타'}</div>
                            </div>
                            <div className="bg-stone-50 py-1.5 px-1 rounded-lg">
                              <div className="text-[9px] text-stone-500 font-bold">{isJapanese ? '18ホール換算' : '18홀 환산'}</div>
                              <div className="text-xs font-black text-emerald-800">{item.converted18Hole}{isJapanese ? '打' : '타'}</div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: 📋 홀별 상세표 매트릭스 */}
              {modalActiveTab === 'MATRIX' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-black text-stone-800">
                      {isJapanese ? '📋 全ホールスコア詳細記録' : '📋 전 홀 스코어 상세 기록'}
                    </h4>
                  </div>
                  <ScoreBadgeLegend />
                  {confirmedHoles.length === 0 ? (
                    <div className="bg-stone-50 rounded-xl p-4 text-center border border-stone-200">
                      <p className="text-xs font-bold text-stone-600">{isJapanese ? 'まだ入力されたホールスコアがありません。' : '아직 입력된 홀 스코어가 없습니다.'}</p>
                      <p className="text-[11px] text-stone-400 mt-0.5">{isJapanese ? 'ホール別打数を入力するとリアルタイム累積状況がここに表示されます。' : '홀별 타수를 입력하시면 실시간 누적 현황이 이곳에 표시됩니다.'}</p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-stone-200">
                      <table className="w-full text-center text-xs">
                        <thead>
                          <tr className="bg-stone-100 text-stone-600 font-bold border-b border-stone-200 text-[11px]">
                            <th className="py-1.5 px-2 text-left">{isJapanese ? '選手' : '선수'}</th>
                            {confirmedHoles.map((hNum) => {
                              const hInfo = getHoleInfo(hNum);
                              const meta = course.holesMetadata?.find((m) => Number(m.hole) === hInfo.base);
                              return (
                                <th key={hNum} className="py-1.5 px-1.5 font-extrabold text-stone-800 min-w-[34px]">
                                  <div>{hInfo.cLetter}{hInfo.hInCourse}</div>
                                  <div className="text-[9px] font-normal text-stone-400">P{meta?.par || 3}</div>
                                </th>
                              );
                            })}
                            <th className="py-1.5 px-2 bg-emerald-100 text-emerald-950 font-black min-w-[42px]">
                              {isJapanese ? '合計' : '합계'}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-100 font-medium">
                          {session.players.map((p) => {
                            const pScored = getPlayerConfirmedHoles(p);
                            const pTotal = pScored.reduce((sum, hNum) => sum + (p.scores?.[hNum] || 0), 0);
                            return (
                              <tr key={p.id} className="hover:bg-stone-50">
                                <td className="py-2 px-2 text-left font-black text-stone-800 text-[11px] truncate max-w-[70px]">
                                  {p.name}
                                </td>
                                {confirmedHoles.map((hNum) => {
                                  const s = p.scores?.[hNum];
                                  const isScored = s !== undefined && s > 0 && pScored.includes(hNum);
                                  const hInfo = getHoleInfo(hNum);
                                  const meta = course.holesMetadata?.find((m) => Number(m.hole) === hInfo.base);
                                  const par = Number(meta?.par || 3);

                                  return (
                                    <td key={hNum} className="py-2 px-1 text-center">
                                      <div className="flex items-center justify-center">
                                        <HoleScoreBadge
                                          score={s}
                                          par={par}
                                          isConfirmed={isScored}
                                          size="sm"
                                        />
                                      </div>
                                    </td>
                                  );
                                })}
                                <td className="py-2 px-2 bg-emerald-50 text-emerald-950 font-black text-sm">
                                  {pTotal}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Modal Bottom Button */}
            <div className="pt-2 border-t">
              <button
                type="button"
                onClick={() => setShowTotalScoreModal(false)}
                className="w-full bg-emerald-800 hover:bg-emerald-700 text-white font-black py-3 rounded-xl text-sm transition active:scale-[0.98] shadow-md"
              >
                {isJapanese ? '確認 (現在のホールを継続プレー)' : '확인 (현재 홀 계속 플레이)'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Official Reflection Confirmation Modal ("오늘 스코어를 저장할까요?") */}
      {showFinishOfficialModal && session && course && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white w-full max-w-sm rounded-3xl p-5 shadow-2xl space-y-4 animate-scaleUp border border-stone-200">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-emerald-100 flex items-center justify-center text-emerald-800 text-xl shadow-xs shrink-0">
                  📊
                </div>
                <div>
                  <h3 className="text-base font-black text-stone-900 leading-tight">
                    {isJapanese ? '本日のスコアを保存しますか？' : '오늘 스코어를 저장할까요?'}
                  </h3>
                  <p className="text-[11px] text-stone-600 font-bold">
                    {isJapanese ? '実戦ラウンド(戦績反映) vs 練習/テスト(戦績未反映)' : '실제 라운드 (전적 반영) vs 연습·테스트 (전적 미반영)'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowFinishOfficialModal(false)}
                className="p-1 text-stone-400 hover:text-stone-700 rounded-full hover:bg-stone-100 text-sm font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Current Session Summary */}
            <div className="bg-stone-50 rounded-2xl p-3.5 border border-stone-200/80 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-stone-900 truncate max-w-[170px]">
                  {course.name}
                </span>
                <span className="text-[11px] font-black bg-emerald-700 text-white px-2 py-0.5 rounded-full">
                  {session.confirmedHoles?.length || 0}{isJapanese ? 'ホール完了' : '개 홀 완료'}
                </span>
              </div>
              <div className="pt-1 grid grid-cols-2 gap-1.5 text-[11px]">
                {session.players.map((p) => {
                  const strokes = (session.confirmedHoles || []).reduce((sum, h) => sum + (p.scores?.[h] || 0), 0);
                  return (
                    <div key={p.id} className="bg-white px-2 py-1.5 rounded-xl border border-stone-200/60 flex items-center justify-between font-bold shadow-2xs">
                      <span className="text-stone-700 truncate max-w-[70px]">{p.name}</span>
                      <span className="text-emerald-800 font-black">{strokes}{isJapanese ? '打' : '타'}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Explanation box */}
            <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-2xl p-3 text-xs text-stone-700 space-y-1.5 leading-relaxed">
              <div className="font-black text-emerald-950 flex items-center gap-1">
                <span>💡</span>
                <span>{isJapanese ? '戦績反映の安心案内' : '전적 반영 안심 안내'}</span>
              </div>
              <p className="text-[11px]">
                {isJapanese
                  ? <>実際のラウンド結果は <strong>[スコア保存 (戦績反映)]</strong> を押すと、あなたの平均打数と統計に正常に反映されます。テストや練習で入力した場合は <strong>[練習・テストとして保存 (戦績未反映)]</strong> を選択してください。</>
                  : (isJapanese ? <>実際のコースでプレーされた記録は<strong>[スコア保存 (戦績反映)]</strong>を押すと平均打数と統計に正常反映されます。練習やテストとして入力された場合は<strong>[練習・テスト保存 (戦績未反映)]</strong>を押すと戦績に含まれません。</> : <>실제 필드에서 플레이하신 기록은 <strong>[스코어 저장 (전적 반영)]</strong>을 누르시면 내 평균 타수와 통계에 정상 반영됩니다. 연습이나 테스트 삼아 입력하신 경우에는 <strong>[연습·테스트로 저장 (전적 미반영)]</strong>을 누르시면 전적에 포함되지 않습니다.</>)}
              </p>
            </div>

            {/* Buttons */}
            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => executeFinishRound(true)}
                className="w-full bg-emerald-700 hover:bg-emerald-600 active:bg-emerald-800 text-white font-black py-3.5 px-4 rounded-xl text-sm shadow-md flex items-center justify-center gap-2 transition active:scale-[0.98] cursor-pointer"
              >
                <span>🏌️</span>
                <span>{isJapanese ? 'スコア保存 (戦績反映)' : '스코어 저장 (전적 반영)'}</span>
              </button>
              <button
                type="button"
                onClick={() => executeFinishRound(false)}
                className="w-full bg-stone-100 hover:bg-stone-200 text-stone-800 font-black py-3 px-4 rounded-xl text-xs border border-stone-300 shadow-xs flex items-center justify-center gap-1.5 transition active:scale-[0.98] cursor-pointer"
              >
                <span>🧪</span>
                <span>{isJapanese ? '練習・テストとして保存 (戦績未反映)' : '연습·테스트로 저장 (전적 미반영)'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowFinishOfficialModal(false)}
                className="w-full py-2 text-stone-500 font-bold text-xs hover:text-stone-800 cursor-pointer"
              >
                {isJapanese ? 'ラウンドを継続 (キャンセル)' : '계속 라운딩하기 (취소)'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 8. Exit to Home Confirmation Modal */}
      {showExitConfirm && course && session && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white w-full max-w-sm rounded-3xl p-5 shadow-2xl space-y-4 animate-scaleUp border border-stone-200">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-emerald-100 flex items-center justify-center text-emerald-800 text-xl shadow-xs shrink-0">
                  💾
                </div>
                <div>
                  <h3 className="text-base font-black text-stone-900 leading-tight">
                    {isJapanese ? 'ホームに戻りますか？' : '홈으로 나가시겠습니까?'}
                  </h3>
                  <p className="text-[11px] text-emerald-800 font-bold">
                    {isJapanese ? 'ここまでの内容を保存し、いつでも再開可能' : '지금까지 내용 저장 및 언제든 이어하기'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowExitConfirm(false)}
                className="p-1 text-stone-400 hover:text-stone-700 rounded-full hover:bg-stone-100 text-sm font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Current Round Info Card */}
            <div className="bg-stone-50 rounded-2xl p-3.5 border border-stone-200/80 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-stone-900 truncate max-w-[170px]">
                  {course.name}
                </span>
                <span className="text-[11px] font-black bg-emerald-700 text-white px-2 py-0.5 rounded-full">
                  {courseLetter}{isJapanese ? 'コース ' : '코스 '}{holeInCourse}{isJapanese ? '番ホール' : '번 홀'}
                </span>
              </div>

              <div className="text-xs text-stone-600 flex items-center justify-between pt-1.5 border-t border-stone-200/60 font-semibold">
                <span>{isJapanese ? '記録完了状況' : '기록 완료 현황'}</span>
                <span className="font-black text-stone-900">
                  {isJapanese ? `計 ${confirmedHoles.length}ホールのスコア保存済み` : `총 ${confirmedHoles.length}개 홀 스코어 저장됨`}
                </span>
              </div>

              {/* Player strokes summary */}
              <div className="pt-1 grid grid-cols-2 gap-1.5 text-[11px]">
                {session.players.map((p) => {
                  const pConfirmed = getPlayerConfirmedHoles(p);
                  const pStrokes = pConfirmed.reduce((sum, h) => sum + (p.scores?.[h] || 0), 0);
                  return (
                    <div key={p.id} className="bg-white px-2 py-1.5 rounded-xl border border-stone-200/60 flex items-center justify-between font-bold shadow-2xs">
                      <span className="text-stone-700 truncate max-w-[70px]">{p.name}</span>
                      <span className="text-emerald-800 font-black">{pStrokes}{isJapanese ? '打' : '타'}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Reassurance text */}
            <div className="bg-amber-50 border border-amber-200/80 rounded-2xl p-3.5 text-xs text-amber-950 space-y-1.5">
              <div className="flex items-center gap-1.5 font-extrabold text-amber-900">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>{isJapanese ? 'ご安心ください！記録は消えません。' : '안심하세요! 기록은 절대 사라지지 않습니다.'}</span>
              </div>
              <p className="text-[11px] leading-relaxed text-stone-700 pl-5">
                {isJapanese
                  ? <>ホーム画面上部の <span className="font-black text-amber-900">[進行中のラウンドを再開 ▶]</span> をタップすれば、いつでも現在の場所({courseLetter}コース {holeInCourse}番ホール)からプレーを再開できます。</>
                  : (isJapanese ? <>ホーム画面上部の<span className="font-black text-amber-900">[進行中のラウンド再開 ▶]</span>バナーをタップすると、いつでも現在の位置({courseLetter}コース {holeInCourse}番ホール)に戻ってプレーを継続できます。</> : <>홈 화면 상단의 <span className="font-black text-amber-900">[진행 중인 라운드 이어하기 ▶]</span> 배너를 터치하면 언제든 지금 이 자리({courseLetter}코스 {holeInCourse}번 홀)로 그대로 돌아와 플레이를 이어가실 수 있습니다.</>)}
              </p>
            </div>

            {/* Action Buttons */}
            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={handleConfirmExitHome}
                className="w-full bg-emerald-700 hover:bg-emerald-600 text-white font-black py-3.5 px-4 rounded-xl text-sm shadow-md flex items-center justify-center gap-2 transition active:scale-[0.98] cursor-pointer"
              >
                <span>{isJapanese ? '💾 ここまでの内容を保存してホームへ' : '💾 지금까지 내용 저장하고 홈으로 나가기'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowExitConfirm(false)}
                className="w-full bg-stone-100 hover:bg-stone-200 text-stone-700 font-black py-2.5 px-4 rounded-xl text-xs transition active:scale-[0.98] cursor-pointer"
              >
                {isJapanese ? 'ラウンドを継続 (キャンセル)' : '계속 라운딩하기 (취소)'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Field Condition Realtime Vote Modal */}
      {showConditionModal && course && (
        <ConditionVoteModal
          courseId={course.id}
          courseName={course.name}
          isOpen={showConditionModal}
          isVirtual={Boolean(session?.isVirtual)}
          onClose={() => setShowConditionModal(false)}
        />
      )}

      {/* 👑 조장(기록원) 원터치 권한 위임 모달 */}
      {showLeaderTransferModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-stone-900 border-2 border-amber-400 text-white w-full max-w-sm rounded-2xl p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-stone-800 pb-3">
              <div className="flex items-center gap-2">
                <span className="text-xl">👑</span>
                <h3 className="text-base font-black text-amber-300">
                  {isJapanese ? '代表(記録員) 権限の委任' : '조장(기록원) 권한 넘기기'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowLeaderTransferModal(false)}
                className="text-stone-400 hover:text-white text-lg font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>
            <p className="text-xs text-stone-300">
              {isJapanese
                ? '誰にスコア記録(代表)権限を委任しますか？'
                : '누구에게 조장(기록원) 권한을 넘기시겠습니까? 선택한 동반자만 스코어를 입력할 수 있게 됩니다.'}
            </p>
            <div className="space-y-2">
              {session.players
                .filter((p) => !p.isLeader)
                .map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      handleTransferLeader(p.id);
                      setShowLeaderTransferModal(false);
                    }}
                    className="w-full p-3 rounded-xl bg-stone-800 hover:bg-amber-500/20 border border-stone-700 hover:border-amber-400 text-left flex items-center justify-between transition active:scale-98 cursor-pointer"
                  >
                    <span className="font-bold text-sm text-stone-100">{p.name}</span>
                    <span className="px-2.5 py-1 bg-amber-500 text-stone-950 font-black text-xs rounded-lg">
                      {isJapanese ? '委任する' : '조장 넘기기'}
                    </span>
                  </button>
                ))}
            </div>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => setShowLeaderTransferModal(false)}
                className="w-full py-2.5 bg-stone-800 text-stone-300 font-bold text-xs rounded-xl hover:bg-stone-700 cursor-pointer"
              >
                {isJapanese ? 'キャンセル' : '닫기'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 👑 조장 및 동반자 관리 모달 */}
      {showPlayerEditModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white text-stone-900 rounded-2xl w-full max-w-md shadow-2xl border border-stone-200 max-h-[92vh] flex flex-col overflow-hidden">
            {/* 고정 헤더 */}
            <div className="flex items-center justify-between border-b border-stone-100 p-4 shrink-0 bg-white z-10">
              <div className="flex items-center gap-2">
                <span className="text-xl">👑</span>
                <div>
                  <h3 className="font-extrabold text-stone-900 text-base">{isJapanese ? '代表・同伴者管理' : '조장 및 동반자 관리'}</h3>
                  <p className="text-xs text-stone-500">{isJapanese ? '代表交代 · 途中退出/交代 · 新代表への引継ぎ' : '조장 위임 · 중도 퇴장/대타 · 새 조장 폰 넘겨주기'}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPlayerEditModal(false)}
                className="w-8 h-8 rounded-full bg-stone-100 text-stone-500 hover:bg-stone-200 flex items-center justify-center font-bold text-sm cursor-pointer shrink-0 transition"
              >
                ✕
              </button>
            </div>

            {/* 스크롤 가능한 본문 */}
            <div className="p-4 space-y-4 overflow-y-auto flex-1 overscroll-contain">
              {/* 친절한 안내 박스 */}
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900 space-y-1.5">
                <div className="font-extrabold flex items-center gap-1">
                  <span>{isJapanese ? '💡 便利なラウンド機能' : '💡 편리한 실전 라운딩 기능'}</span>
                </div>
                <p className="text-[11px] leading-relaxed text-amber-800">
                  {isJapanese
                    ? <>• <strong>代表変更</strong>: 希望する方の 👑 ボタンを押すと即座に代表に任命されます。<br />• <strong>途中退出</strong>: 先に帰られる方は <strong>[🚪 途中退出]</strong> を押すと過去の打数は保存され、次のホールから除外されます。<br />• <strong>スマホ引継ぎ</strong>: 代表交代や充電不足時、下の <strong>[LINE送信]</strong> で新代表のスマホに試合を引き継げます。</>
                    : (isJapanese ? <>• <strong>リーダー変更</strong>: 希望する方の👑ボタンを押すと即座にリーダーに任命されます。<br />• <strong>途中退場</strong>: 先に帰られる方は<strong>[🚪 途中退場]</strong>を押すと過去の打数が保存され次のホールから除外されます。<br />• <strong>スマホ引き継ぎ</strong>: バッテリー不足や交代時に新しいリーダーのスマホにゲームを引き継げます。</> : <>• <strong>조장 변경</strong>: 원하는 분의 👑 버튼을 누르면 1번 조장으로 즉시 위임됩니다.<br />• <strong>중도 퇴장</strong>: 도중에 먼저 가시는 분은 <strong>[🚪 중도퇴장]</strong>을 누르면 이전 타수는 보존되고 다음 홀부터 제외됩니다.<br />• <strong>폰 넘겨주기</strong>: 조장이 바뀌거나 배터리가 부족할 때 아래 <strong>[카톡 전송]</strong>으로 새 조장 폰에 경기를 넘겨줄 수 있습니다.</>)}
                </p>
              </div>

              {/* 참여 인원 목록 */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between px-0.5">
                  <div className="text-xs font-bold text-stone-700">
                    {isJapanese ? `参加人数 (${editPlayersDraft.filter((p) => !p.isOut).length}名参加中` : `참여 인원 (${editPlayersDraft.filter((p) => !p.isOut).length}명 참여중`}
                    {editPlayersDraft.some((p) => p.isOut) && (
                      <span className="text-stone-500 font-normal">{isJapanese ? ` · ${editPlayersDraft.filter((p) => p.isOut).length}名退出` : ` · ${editPlayersDraft.filter((p) => p.isOut).length}명 퇴장`}</span>
                    )})
                  </div>
                </div>

                {editPlayersDraft.map((draftP, idx) => {
                  const isSelectedLeader = draftP.isLeader && !draftP.isOut;
                  const selfName = getDefaultSelfName();
                  const currentDisplayName = draftP.name || (draftP.isSelf ? selfName : '선수');

                  // 🚪 중도 퇴장 선수 카드
                  if (draftP.isOut) {
                    return (
                      <div
                        key={draftP.id}
                        className="p-3 rounded-xl border border-stone-300 bg-stone-100/90 transition flex items-center gap-3"
                      >
                        <div className="px-2 py-1.5 rounded-lg text-xs font-black bg-stone-200 text-stone-700 flex items-center gap-1 shrink-0">
                          <span>🚪</span>
                          <span>{isJapanese ? '途中退出' : '중도퇴장'}</span>
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 mb-0.5">
                            <span className="text-xs font-black text-stone-800 line-through">
                              {currentDisplayName}
                            </span>
                            {draftP.isSelf && (
                              <span className="text-[10px] px-1.5 py-0.2 rounded font-black bg-blue-100 text-blue-700">
                                {isJapanese ? '本人' : '본인'}
                              </span>
                            )}
                            <span className="text-[10px] px-1.5 py-0.2 rounded font-bold bg-stone-200 text-stone-600">
                              {draftP.departedHole || actualHoleNumber}{isJapanese ? 'ホールまで保存' : '홀까지 보존'}
                            </span>
                          </div>
                          <div className="text-[11px] text-stone-600">
                            {draftP.isSelf
                              ? (isJapanese ? '本人 棄権扱い (これまでの打数は維持)' : '본인 기권 처리됨 (이전 타수 정상 유지)')
                              : (isJapanese ? '棄権扱い (これまでの打数は維持)' : '기권 처리됨 (이전 타수 정상 유지)')}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setEditPlayersDraft((prev) =>
                              prev.map((p) => (p.id === draftP.id ? { ...p, isOut: false, departedHole: undefined } : p))
                            );
                          }}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-white border border-stone-300 text-stone-700 hover:bg-stone-50 shrink-0 cursor-pointer transition active:scale-95 shadow-2xs"
                        >
                          {isJapanese ? '↩ 再参加' : '↩ 다시 참여'}
                        </button>
                      </div>
                    );
                  }

                  // ⛳ 정상 활동 중인 선수 카드
                  return (
                    <div
                      key={draftP.id}
                      className={`p-3 rounded-xl border transition flex items-center gap-2.5 ${
                        isSelectedLeader
                          ? 'border-amber-400 bg-amber-50/50 shadow-xs'
                          : 'border-stone-200 bg-stone-50/40 hover:bg-stone-50'
                      }`}
                    >
                      {/* 👑 조장 선택/위임 버튼 */}
                      <button
                        type="button"
                        onClick={() => {
                          setEditPlayersDraft((prev) =>
                            prev.map((p) => ({
                              ...p,
                              isLeader: p.id === draftP.id,
                            }))
                          );
                        }}
                        className={`px-2 py-1.5 rounded-lg text-xs font-black transition flex items-center gap-1 shrink-0 cursor-pointer ${
                          isSelectedLeader
                            ? 'bg-amber-500 text-white shadow-xs ring-2 ring-amber-300'
                            : 'bg-white border border-stone-300 text-stone-600 hover:bg-stone-100'
                        }`}
                        title={isJapanese ? 'このプレーヤーを代表(1番)に指定' : '이 플레이어를 조장(1번)으로 지정'}
                      >
                        <span>👑</span>
                        <span>{isSelectedLeader ? (isJapanese ? '代表 (1番)' : '조장 (1번)') : (isJapanese ? '代表委任' : '조장 위임')}</span>
                      </button>

                      {/* 이름 입력 필드 */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 mb-1">
                          <span className="text-[11px] font-bold text-stone-600">{isJapanese ? '氏名' : '성명'}</span>
                          {draftP.isSelf && (
                            <span className="text-[10px] px-1.5 py-0.2 rounded font-bold bg-blue-100 text-blue-700">
                              {isJapanese ? '本人' : '본인'}
                            </span>
                          )}
                        </div>
                        <div className="relative flex items-center">
                          <input
                            type="text"
                            value={draftP.name}
                            onChange={(e) => {
                              const val = e.target.value;
                              setEditPlayersDraft((prev) =>
                                prev.map((p) => (p.id === draftP.id ? { ...p, name: val } : p))
                              );
                            }}
                            onFocus={(e) => {
                              if (isDefaultCompanionName(e.target.value)) {
                                setEditPlayersDraft((prev) =>
                                  prev.map((p) => (p.id === draftP.id ? { ...p, name: '' } : p))
                                );
                              } else {
                                e.target.select();
                              }
                            }}
                            placeholder={
                              draftP.isSelf
                                ? (isJapanese ? '代表のお名前 (本人)' : '성명을 적어주세요 (본인)')
                                : (isJapanese ? `お名前を入力 (同伴者 ${idx + 1})` : `성명을 적어주세요 (동반자 ${idx + 1})`)
                            }
                            className="w-full pl-2.5 pr-8 py-1.5 text-sm bg-white text-stone-900 border border-stone-300 rounded-lg focus:outline-hidden focus:border-emerald-500 font-bold placeholder:text-stone-400"
                          />
                          {draftP.name ? (
                            <button
                              type="button"
                              onClick={() => {
                                setEditPlayersDraft((prev) =>
                                  prev.map((p) => (p.id === draftP.id ? { ...p, name: '' } : p))
                                );
                              }}
                              className="absolute right-2 w-5 h-5 flex items-center justify-center rounded-full bg-stone-200 hover:bg-stone-300 text-stone-600 hover:text-stone-900 text-xs transition cursor-pointer"
                              title={isJapanese ? 'クリア' : '지우기'}
                            >
                              ✕
                            </button>
                          ) : null}
                        </div>
                      </div>

                      {/* 🚪 중도 퇴장 버튼 */}
                      <button
                        type="button"
                        onClick={() => {
                          const confirmMsg = draftP.isSelf
                            ? (isJapanese
                              ? `${currentDisplayName}(本人)様、途中退出(棄権)しますか？\n\n* これまでに記録した打数は安全に保存され、他の同伴者に代表を引き継ぎ、今後の入力から除外されます。`
                              : `${currentDisplayName}(본인) 님이 지금 중도 퇴장(기권)하시나요?\n\n* 지금까지 기록한 타수는 안전하게 보존되며, 다른 동반자에게 조장을 넘겨주고 이후 홀 점수 입력에서 제외됩니다.`)
                            : (isJapanese
                              ? `${currentDisplayName}様、途中退出(棄権)しますか？\n\n* これまでに記録した打数は安全に保存され、次のホールからスコア入力から除外されます。`
                              : `${currentDisplayName} 님이 지금 중도 퇴장(기권)하시나요?\n\n* 지금까지 기록한 타수는 안전하게 보존되며, 다음 홀부터 점수 입력에서 제외됩니다.`);

                          if (confirm(confirmMsg)) {
                            setEditPlayersDraft((prev) => {
                              const updated = prev.map((p) => {
                                if (p.id === draftP.id) {
                                  return { ...p, isOut: true, isLeader: false, departedHole: actualHoleNumber };
                                }
                                return p;
                              });
                              // 만약 조장이 퇴장했다면 남아있는 첫 번째 활성 인원을 새 조장으로 자동 지정
                              const active = updated.filter((p) => !p.isOut);
                              if (!active.some((p) => p.isLeader) && active.length > 0) {
                                active[0].isLeader = true;
                              }
                              return updated;
                            });
                          }
                        }}
                        className="px-2 py-1.5 rounded-lg text-xs font-bold border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 shrink-0 cursor-pointer transition active:scale-95 flex items-center gap-0.5"
                        title={isJapanese ? '都合により先に帰宅/棄権する場合にタップ' : '사정상 먼저 귀가/기권 시 터치'}
                      >
                        <span>🚪</span>
                        <span>{isJapanese ? '途中退出' : '중도퇴장'}</span>
                      </button>
                    </div>
                  );
                })}

                {/* ➕ 동반자 추가 버튼 (최대 4인까지) */}
                {editPlayersDraft.filter((p) => !p.isOut).length < 4 && (
                  <button
                    type="button"
                    onClick={() => {
                      const activeCount = editPlayersDraft.filter((p) => !p.isOut).length;
                      if (activeCount >= 4) {
                        alert(isJapanese ? '1組の最大同伴者は4名です。' : '한 조의 최대 동반자는 4명입니다.');
                        return;
                      }
                      const newPlayer: RoundPlayer = {
                        id: `player_add_${Date.now()}`,
                        name: '', // 깔끔하게 빈칸으로 초기화하여 '성명을 적어주세요' 노출
                        scores: {},
                        obCount: {},
                        totalStrokes: 0,
                        totalParDiff: 0,
                      };
                      setEditPlayersDraft((prev) => [...prev, newPlayer]);
                    }}
                    className="w-full py-2.5 px-3 rounded-xl border border-dashed border-emerald-400 bg-emerald-50/60 hover:bg-emerald-50 text-emerald-800 text-xs font-black flex items-center justify-center gap-1.5 transition active:scale-95 cursor-pointer"
                  >
                    <span>➕</span>
                    <span>{isJapanese ? '同伴者追加 (途中合流 / 交代選手)' : '동반자 추가 (중간 합류 / 대타 선수)'}</span>
                  </button>
                )}
              </div>

              {/* 💬 새 조장 스마트폰으로 경기 넘겨주기 (카톡 전송) 섹션 */}
              <div className="pt-3 border-t border-stone-200/80 space-y-2">
                <div className="text-xs font-black text-stone-800 flex items-center gap-1.5">
                  <span className="text-base">📱</span>
                  <span>{isJapanese ? 'スマホ試合引継ぎ (代表交代 / バッテリー不足時)' : '스마트폰 경기 넘겨주기 (조장 교체 / 배터리 방전 시)'}</span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const handoffUrl = `${window.location.origin}/round/${roundId}?handoff=${encodeURIComponent(JSON.stringify(session))}`;
                      if (typeof navigator !== 'undefined' && navigator.share) {
                        await navigator.share({
                          title: isJapanese ? `[パークゴルフ オールインワン] ${course.name} パークゴルフ試合引継ぎ` : `[파키 앱 (PARKY APP)] ${course.name} 파크골프 경기 이어받기`,
                          text: isJapanese ? `[パークゴルフ オールインワン] ${course.name} 試合スコアカード引継ぎリンクです。タップすると現在の${actualHoleNumber}番ホールからそのまま記録を継続できます。` : `[파키 앱 (PARKY APP)] ${course.name} 경기 스코어카드 이어받기 링크입니다. 터치하시면 현재 ${actualHoleNumber}번 홀부터 그대로 이어서 기록하실 수 있습니다.`,
                          url: handoffUrl,
                        });
                        setShareFeedbackToast(isJapanese ? '✓ 新代表へ試合引継ぎリンクを送信しました！' : '✓ 새 조장에게 경기 넘겨주기 링크가 전송되었습니다!');
                        setTimeout(() => setShareFeedbackToast(null), 4000);
                      } else if (typeof navigator !== 'undefined' && navigator.clipboard) {
                        await navigator.clipboard.writeText(handoffUrl);
                        if (isJapanese && typeof window !== 'undefined') {
                          window.open(`https://line.me/R/msg/text/?${encodeURIComponent(handoffUrl)}`, '_blank');
                        }
                        alert(
                          isJapanese
                            ? `✓ 新代表用の試合引継ぎリンクがコピーされました！\n\nLINEまたはメッセージに貼り付けて(Ctrl+V)送信すれば、新代表がワンタップで現在の${actualHoleNumber}番ホールからそのまま記録できます。`
                            : `✓ 새 조장용 경기 이어받기 링크가 복사되었습니다!\n\n카카오톡 대화방에 붙여넣어(Ctrl+V) 전송하시면, 새 조장님이 터치 한 번으로 현재 ${actualHoleNumber}번 홀부터 그대로 이어서 기록할 수 있습니다.`
                        );
                      } else {
                        prompt(isJapanese ? '以下のリンクをコピーして新代表に送信してください:' : '아래 링크를 복사하여 새 조장에게 카카오톡으로 보내주세요:', handoffUrl);
                      }
                    } catch (err) {
                      console.error(err);
                    }
                  }}
                  className={`w-full py-3 px-3 rounded-xl font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-xs transition active:scale-95 cursor-pointer border ${
                    isJapanese
                      ? 'bg-[#06C755] hover:bg-[#05b34c] text-white border-[#05b34c]'
                      : 'bg-[#FEE500] hover:bg-[#FADA0A] text-[#191919] border-[#E6CF00]'
                  }`}
                >
                  <span className="text-base">{isJapanese ? '🟢' : '💬'}</span>
                  <span>{isJapanese ? '新代表のスマートフォンへ試合引継ぎ (LINE / リンク)' : '새 조장 스마트폰으로 경기 넘겨주기 (카톡 / 링크)'}</span>
                </button>
                <p className="text-[11px] text-stone-500 leading-tight">
                  {isJapanese ? '* 新代表がLINEまたはリンクを開くと、現在のホールと打数そのまま引き継いで入力できます。' : '* 새 조장이 카톡에서 링크를 누르면 현재 홀과 타수 그대로 즉시 이어받아 입력할 수 있습니다.'}
                </p>
              </div>
            </div>

            {/* 고정 하단 액션 버튼 */}
            <div className="p-4 border-t border-stone-100 shrink-0 bg-white flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowPlayerEditModal(false)}
                className="flex-1 py-3 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold rounded-xl text-sm transition active:scale-95 cursor-pointer"
              >
                {isJapanese ? 'キャンセル' : '취소'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const selfName = getDefaultSelfName(isJapanese);
                  const cleanSelf = (!selfName || isSampleOrPlaceholder(selfName)) ? (isJapanese ? '代表' : '조장') : selfName;
                  let updated = editPlayersDraft.map((p, idx) => {
                    const isSelf = p.isSelf ?? (idx === 0);
                    let name = (p.name || '').trim();
                    if (isSelf) {
                      if (!name || isDefaultCompanionName(name)) {
                        name = cleanSelf;
                      }
                    } else {
                      if (!name || isDefaultCompanionName(name)) {
                        name = isJapanese ? `同伴者 ${idx + 1}` : `동반자 ${idx + 1}`;
                      }
                    }
                    return {
                      ...p,
                      isSelf,
                      name,
                    };
                  });

                  const active = updated.filter((p) => !p.isOut);
                  if (active.length > 0 && !active.some((p) => p.isLeader)) {
                    const firstActiveId = active[0].id;
                    updated = updated.map((p) => ({ ...p, isLeader: p.id === firstActiveId }));
                  }
                  // 본인(isSelf) 이름 수정 시 사용자 프로필 및 상단 헤더에 즉시 연동
                  const selfPlayer = updated.find((p) => p.isSelf);
                  if (selfPlayer && selfPlayer.name?.trim()) {
                    syncRoundSelfNameToUserProfile(selfPlayer.name.trim());
                  }

                  const sorted = sortPlayersByLeaderAndAlphabetical(updated);
                  const updatedSession: RoundSession = {
                    ...session,
                    players: sorted,
                  };
                  updateSession(updatedSession);
                  setShowPlayerEditModal(false);
                }}
                className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl text-sm shadow-md transition active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>✓</span>
                <span>{isJapanese ? '適用して保存' : '정렬 적용 및 저장'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* [NEW] 가상 라운딩 종료 안내 모달 (기록 제로 보장) */}
      {showVirtualFinishModal && session && course && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-stone-900 rounded-3xl w-full max-w-sm shadow-2xl border-2 border-amber-400/80 overflow-hidden flex flex-col p-5 text-white space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-400 to-amber-600 text-stone-950 flex items-center justify-center font-black text-2xl mx-auto shadow-lg">
              🎯
            </div>
            <div className="text-center space-y-1">
              <span className="text-[10px] bg-amber-400 text-stone-950 font-black px-2 py-0.5 rounded-full">
                {isJapanese ? '体験モード完了' : '체험 모드 완료'}
              </span>
              <h3 className="text-lg font-black text-white">{isJapanese ? '体験練習が終了しました！' : '체험 연습이 종료되었습니다!'}</h3>
              <p className="text-xs text-stone-300 leading-relaxed pt-1">
                {isJapanese
                  ? <>この記録は戦績やランキングに <span className="text-amber-300 font-black underline">一切残りません</span> (1回限りの練習用)。</>
                  : (isJapanese ? <>この記録は戦績やランキングに<span className="text-amber-300 font-black underline">一切反映されない</span>練習用です。</> : <>이 기록은 전적과 랭킹에 <span className="text-amber-300 font-black underline">아무것도 남지 않는</span> 1회성 연습용입니다.</>)}
              </p>
            </div>

            <div className="bg-stone-950 rounded-xl p-3 border border-stone-800 text-[11px] text-stone-400 space-y-1">
              <div className="flex justify-between">
                <span>{isJapanese ? '体験コース:' : '체험 구장:'}</span>
                <span className="font-bold text-white">{course.name}</span>
              </div>
              <div className="flex justify-between">
                <span>{isJapanese ? '練習ステータス:' : '연습 상태:'}</span>
                <span className="font-bold text-emerald-400">{isJapanese ? '正常終了 (記録未保存)' : '정상 종료 (기록 미저장)'}</span>
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  ParkOnStorage.clearCurrentRound();
                  router.push(`/round/new?courseId=${session.courseId}`);
                }}
                className="w-full bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-stone-950 font-black py-3 px-4 rounded-xl text-xs flex items-center justify-center gap-2 shadow-lg transition active:scale-98 cursor-pointer"
              >
                <span>{isJapanese ? '⛳ 実際のフィールドで [正式ラウンド] を開始' : '⛳ 실제 필드에서 [정식 라운딩] 시작하기'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  ParkOnStorage.clearCurrentRound();
                  router.push('/');
                }}
                className="w-full bg-stone-800 hover:bg-stone-700 text-stone-200 font-bold py-2.5 px-4 rounded-xl text-xs flex items-center justify-center gap-1 transition active:scale-98 cursor-pointer"
              >
                <span>{isJapanese ? '🏠 ホームへ戻る' : '🏠 홈으로 돌아가기'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 대표님 원칙 1단계: 라운드 중 상시 플로팅 카메라 (FAB) & 실시간 필드 워터마크 인증샷 */}
      <YardageBookModal
        isOpen={showYardageBookModal}
        onClose={() => {
          setShowYardageBookModal(false);
          setYardageAutoOpened(false);
        }}
        onAutoClose={() => {
          setShowYardageBookModal(false);
          setYardageAutoOpened(false);
          if (holeStep === 'TEE_SHOT' && session) {
            setHoleStep('SCORING');
            updateSession({
              ...session,
              holeStep: 'SCORING',
              status: 'IN_PROGRESS',
              updatedAt: new Date().toISOString(),
            });
          }
        }}
        autoCloseSeconds={yardageAutoOpened ? YardageBookStorage.getAutoCloseSeconds() : 0}
        isJapanese={isJapanese}
        courseId={course.id}
        courseName={course.name}
        courseLetter={courseLetter}
        holeInCourse={holeInCourse}
        holeNumber={baseHoleNumber}
        par={(Number(holeMetadata.par) as 3 | 4 | 5) || 3}
        officialDistance={Number(holeMetadata.distanceMeter) || 0}
        sportType={isRegularGolfSession(session, course) ? 'GOLF' : 'PARK'}
        onSaved={() => setYardageRevision((v) => v + 1)}
      />

      <FloatingCameraFAB
        session={session}
        currentHoleNumber={actualHoleNumber}
        currentCourseName={course?.name || session?.courseName}
        currentHoleLabel={`${courseLetter}-${holeInCourse}번홀`}
        currentHolePar={Number(holeMetadata?.par) || 4}
        onSaveAndReturn={(photoUrl, meta) => {
          if (session) {
            const currentPhotos = session.photos || [];
            const currentMeta = session.photoMetadata || [];
            const fallbackMeta = meta || {
              photoUrl,
              photoType: 'regular' as const,
              achieverName: session.players?.[0]?.name || '플레이어 1',
              holeLabel: `${courseLetter}-${holeInCourse}번홀`,
              courseName: course?.name || session.courseName,
            };
            const updated: RoundSession = {
              ...session,
              photos: [...currentPhotos, photoUrl],
              photoMetadata: [...currentMeta, fallbackMeta],
            };
            setSession(updated);
            ParkOnStorage.saveCurrentRound(updated);
          }
          // 대표님 절대 원칙 지침: 사진 촬영 완료 즉시 타수를 기록할 수 있는 2단계 스코어 기입창으로 0.1초 복귀!
          setHoleStep('SCORING');
        }}
      />
    </div>
  );
}
