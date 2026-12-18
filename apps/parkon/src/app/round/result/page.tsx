'use client';

import React, { useEffect, useState, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { Award, Share2, Copy, Check, Home, BookmarkCheck, ArrowRight, ShieldAlert, Sparkles, Trophy, Camera, CreditCard, Trash2, Smartphone, X } from 'lucide-react';
import { RoundSession, Course } from '@/types/parkon';
import { ParkOnStorage } from '@/lib/storage';
import { formatKoreanPhoneHyphen, getSavedUserPhone } from '@/lib/memberCodeUtils';
import { useBackHandler } from '@/lib/backNavigation';
import { CompanionStorage } from '@/lib/companionStorage';
import { BusinessCardStorage } from '@/lib/businessCardStorage';
import { BusinessCardModal } from '@/components/BusinessCardModal';
import { WatermarkPhotoCardModal } from '@/components/WatermarkPhotoCardModal';
import { ChroniclePhotoUploadModal } from '@/components/ChroniclePhotoUploadModal';
import { PaperScorecardModal } from '@/components/PaperScorecardModal';
import { PRESCRIPTIONS } from '@/lib/defaultCourses';
import { AdSenseSlot } from '@/components/AdSenseSlot';
import { HoleScoreBadge, ScoreBadgeLegend } from '@/components/HoleScoreBadge';
import { KakaoAuthUser } from '@/lib/storage';
import { KakaoLoginModal } from '@/components/KakaoLoginModal';
import { DigitalBadgeModal } from '@/components/DigitalBadgeModal';
import { CourseHallOfFameModal } from '@/components/CourseHallOfFameModal';
import { NationalTourMapModal } from '@/components/NationalTourMapModal';
import { BadgeStorage, CourseBadgeRecord, ProvinceInfo } from '@/lib/badgeStorage';
import { useTranslation } from '@/lib/i18n/LanguageContext';
import { getCourseDualName } from '@/lib/courseLocalization';
import { formatPlayerDisplayName } from '@/lib/playerUtils';
import { DiamondTierBadge } from '@/components/DiamondTierBadge';
import { calculateTier, getUserCompleted9Holes } from '@/lib/courseBlockTier';
import { RestaurantSubmitModal } from '@/components/RestaurantSubmitModal';
import { isRegularGolfSession, computeGolfSkins } from '@/lib/sportMode';
import { computeGolfRoundStats, computeGolfBettingAndCostSettlement } from '@/lib/golfAnalytics';

const GOLF_PRESCRIPTIONS = [
  {
    id: 'golf-rx-putting-wedge',
    title: '100m 이내 웨지 거리감 & 3퍼트 방지 루틴',
    summary: '그린 적중(GIR) 이후 첫 퍼트 거리감 확보와 쓰리퍼트 0회 전략',
    content: '타수를 가장 빠르게 줄이는 지름길은 100m 이내 어프로치를 핀 반경 5m 이내로 붙이고, 롱퍼트 시 홀컵 1m 원 안으로 보내는 것입니다. 어드레스 전 반드시 그린 경사와 오르막/내리막을 먼저 확인하세요.',
  },
  {
    id: 'golf-rx-ob-driver',
    title: '티샷 OB·해저드 방어 & 페어웨이 안착 처방',
    summary: '무리한 풀스윙 대신 80% 리듬으로 페어웨이 중앙 공략',
    content: 'OB나 페널티 구역으로 타수를 잃은 홀에서는 3번 우드나 유틸리티로 티샷을 낮고 정확하게 보내는 것이 2타를 아끼는 전략입니다. 목표 방향의 페어웨이 한 지점을 에이밍 포인트로 고정하고 스윙하세요.',
  },
];

const JA_PRESCRIPTIONS = [
  {
    id: 'rx-par3-short',
    title: 'Par 3 ショートホール打数セーブ緊急処方',
    summary: 'ショートパットの距離感＆ヘッドアップ防止',
    content: 'Par 3で打数が増えた主な原因は、ティーショット後の3〜5mパッティングのオーバーまたはショートです。インパクト後1秒間視線を芝に固定し、バックスイングとフォローの比率を1:1で維持しましょう。',
  },
  {
    id: 'rx-ob-control',
    title: 'OB多発ホール 方向性改善緊急処方',
    summary: 'ヘッドリリースとアドレスエイミングの再調整',
    content: 'OBが発生したホールでは、飛距離を意識して体が先に開く傾向があります。グリッププレッシャーを30%落とし、目標より3m手前の芝を仮想エイミングポイントにして柔らかくスイングしましょう。',
  },
  {
    id: 'rx-long-hole',
    title: 'Par 5 ロングホール セカンドショット安定化処方',
    summary: '無理な2オンを避け、30mアプローチ分割攻略',
    content: 'ロングホールでは2オンの欲を抑え、徹底した3オン戦略をとることで安定したParセーブが可能です。70m + 40m + 10mの分割打撃を実践してみてください。',
  },
];

function ResultContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const roundId = searchParams.get('id');
  const { t, isJapanese, isEnglish } = useTranslation();
  const [copiedResult, setCopiedResult] = useState<boolean>(false);

  const handleCopyResultUrl = async () => {
    const shareUrl = typeof window !== 'undefined' ? window.location.href : 'https://www.parkgolfallinone.com';
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedResult(true);
      setTimeout(() => setCopiedResult(false), 2500);
    }
  };

  const [session, setSession] = useState<RoundSession | null>(null);
  const [course, setCourse] = useState<Course | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const [savedPlayerId, setSavedPlayerId] = useState<string | null>(null);
  const [showPhotoCardModal, setShowPhotoCardModal] = useState<boolean>(false);
  const [showPostRoundPhotoPrompt, setShowPostRoundPhotoPrompt] = useState<boolean>(false);
  const [showPhotoUploadModal, setShowPhotoUploadModal] = useState<boolean>(false);
  const [showPaperScorecardModal, setShowPaperScorecardModal] = useState<boolean>(false);
  const [showBusinessCardModal, setShowBusinessCardModal] = useState<boolean>(false);
  const [exchangeCardToast, setExchangeCardToast] = useState<string | null>(null);
  const [kakaoUser, setKakaoUser] = useState<KakaoAuthUser | null>(null);
  const [showKakaoModal, setShowKakaoModal] = useState<boolean>(false);
  const [saveSuccessToast, setSaveSuccessToast] = useState<string | null>(null);
  const [badgeRecord, setBadgeRecord] = useState<CourseBadgeRecord | null>(null);
  const [showBadgeModal, setShowBadgeModal] = useState<boolean>(false);
  const [showHallOfFameModal, setShowHallOfFameModal] = useState<boolean>(false);
  const [showNationalTourModal, setShowNationalTourModal] = useState<boolean>(false);
  const [newlyUnlockedProvince, setNewlyUnlockedProvince] = useState<ProvinceInfo | null>(null);
  const [isFull18Completed, setIsFull18Completed] = useState<boolean>(false);
  const [showRestaurantModal, setShowRestaurantModal] = useState<boolean>(false);
  const [seniorLargeMode, setSeniorLargeMode] = useState<boolean>(false);
  const [showSideGamePanel, setShowSideGamePanel] = useState<boolean>(true);
  const [nearestWinnerName, setNearestWinnerName] = useState<string>('');
  const [longestWinnerName, setLongestWinnerName] = useState<string>('');
  const [perStrokeAmount, setPerStrokeAmount] = useState<number>(1000);
  const [enableDoubleBoard, setEnableDoubleBoard] = useState<boolean>(true);
  const [greenFeePerPerson, setGreenFeePerPerson] = useState<number>(0);
  const [cartFeeTotal, setCartFeeTotal] = useState<number>(0);
  const [caddyFeeTotal, setCaddyFeeTotal] = useState<number>(0);
  const [settlementCopied, setSettlementCopied] = useState<boolean>(false);

  // 📱 동반자 휴대폰 번호로 성적표 클라우드 대리 귀속 모달 상태
  const [companionTarget, setCompanionTarget] = useState<{ id: string; name: string } | null>(null);
  const [companionPhoneInput, setCompanionPhoneInput] = useState<string>('');
  const [companionSending, setCompanionSending] = useState<boolean>(false);
  const [companionSendError, setCompanionSendError] = useState<string>('');
  const [companionSentMap, setCompanionSentMap] = useState<Record<string, string>>({});

  useBackHandler(Boolean(companionTarget), () => setCompanionTarget(null));
  useBackHandler(showPostRoundPhotoPrompt, () => setShowPostRoundPhotoPrompt(false));

  const handleAssignCompanionRound = async () => {
    if (!session || !companionTarget) return;
    const digits = companionPhoneInput.replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 11) {
      setCompanionSendError('동반자 휴대폰 번호 10~11자리(010-XXXX-XXXX)를 입력해 주세요.');
      return;
    }
    setCompanionSending(true);
    setCompanionSendError('');
    try {
      const res = await fetch('/api/sync/member', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'assign_companion_round',
          companionName: companionTarget.name,
          companionPhone: formatKoreanPhoneHyphen(digits),
          roundSession: session,
        }),
      });
      const data = await res.json();
      setCompanionSending(false);
      if (!res.ok || !data.success) {
        setCompanionSendError(data.message || '전달 중 오류가 발생했습니다.');
        return;
      }
      const formatted = formatKoreanPhoneHyphen(digits);
      setCompanionSentMap((prev) => ({ ...prev, [companionTarget.id]: formatted }));
      setSaveSuccessToast(
        `✅ '${companionTarget.name}' 님(${formatted}) 계정에 오늘 성적표가 귀속되었습니다! 본인 폰에서 번호만 치면 연대기에 바로 뜹니다.`
      );
      setTimeout(() => setSaveSuccessToast(null), 5000);
      setCompanionTarget(null);
    } catch {
      setCompanionSending(false);
      setCompanionSendError('네트워크 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.');
    }
  };

  const handleExchangeCards = () => {
    if (!session) return;
    const added = BusinessCardStorage.exchangeWithRoundCompanions(session.players);
    setExchangeCardToast(`동반자 ${added}명의 디지털 명함이 내 명함첩에 안전하게 보관되었습니다!`);
    setTimeout(() => setExchangeCardToast(null), 3500);
    setShowBusinessCardModal(true);
  };

  useEffect(() => {
    if (!roundId) {
      const current = ParkOnStorage.getCurrentRound();
      if (current) {
        setSession(current);
      } else {
        const completed = ParkOnStorage.getCompletedRounds();
        if (completed.length > 0) setSession(completed[0]);
      }
      return;
    }

    const completed = ParkOnStorage.getCompletedRounds().find((r) => r.id === roundId);
    if (completed) {
      setSession(completed);
    } else {
      const current = ParkOnStorage.getCurrentRound();
      if (current && current.id === roundId) {
        setSession(current);
      } else {
        const searchParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
        const rid = searchParams?.get('roomId') || 'latest';
        fetch(`/api/round/room?roomId=${encodeURIComponent(rid)}`)
          .then((res) => res.json())
          .then((data) => {
            if (data.success && data.room?.roundSession) {
              const restored = data.room.roundSession;
              const storedPlayerName = typeof localStorage !== 'undefined' ? localStorage.getItem('parkon_player_name')?.trim() : '';
              const selfName =
                ParkOnStorage.getUserDisplayName() ||
                ParkOnStorage.getUserProfile()?.userName ||
                ParkOnStorage.getKakaoUser()?.nickname ||
                storedPlayerName;
              const fixedRestored: RoundSession = {
                ...restored,
                players: (restored.players || []).map((p: any) => ({
                  ...p,
                  isSelf: selfName && selfName !== '플레이어' ? p.name === selfName : p.isSelf,
                })),
              };
              ParkOnStorage.saveCompletedRound(fixedRestored);
              setSession(fixedRestored);
            }
          })
          .catch(() => {});
      }
    }
  }, [roundId]);

  useEffect(() => {
    if (session) {
      const allCourses = ParkOnStorage.getAllCourses();
      const found = allCourses.find((c) => c.id === session.courseId) || allCourses[0];
      setCourse(found);
      // 자동 1촌 연결 & 누적 라운드 카운트 증가
      CompanionStorage.autoConnectRoundCompanions(session);
      const currentUser = ParkOnStorage.getKakaoUser();
      setKakaoUser(currentUser);
      if (currentUser?.id) {
        BadgeStorage.syncToCloud(currentUser.id, currentUser.nickname);
      }

      // [대표님 핵심 원칙]: 9홀 모듈형 기준 - 9홀 단위 완주 확인 & 뱃지/당일연타석 스탬프 자동 발급
      const myPlayer = session.players?.find((p) => p.isSelf) || session.players?.[0];
      const myScoredCount = myPlayer
        ? Object.keys(myPlayer.scores || {}).filter((h) => Number(myPlayer.scores[Number(h)]) > 0).length
        : 0;
      const totalHolesCount = (session.selectedHoleNumbers?.length || session.confirmedHoles?.length || session.totalHoles || 0);
      const effectiveHoles = Math.max(myScoredCount, totalHolesCount);
      const is9HoleCompleted = effectiveHoles >= 9;
      setIsFull18Completed(is9HoleCompleted);

      // 코스 문자열 추출 (예: A코스 + B코스 + C코스)
      const COURSE_LETTERS_MAP = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
      const playedHolesList = (session.selectedHoleNumbers && session.selectedHoleNumbers.length > 0
        ? session.selectedHoleNumbers
        : Array.from({ length: session.totalHoles || 18 }, (_, i) => i + 1)
      );
      const invCourses = Array.from(
        new Set(
          playedHolesList.map((hNum) => {
            const baseH = ((hNum - 1) % 1000) + 1;
            const cIdx = Math.floor((baseH - 1) / 9);
            return COURSE_LETTERS_MAP[cIdx % COURSE_LETTERS_MAP.length] || 'A';
          })
        )
      );
      const cPlayedStr = invCourses.map((l) => `${l}코스`).join(' + ');

      const isOfficialVerified = session.isOfficial === true && session.isGpsVerified === true && !session.isVirtual;

      if (is9HoleCompleted && isOfficialVerified) {
        // [과업 2 버그 수정]: '전적 미반영' 또는 'GPS 미인증' 라운드는 뱃지 발급 및 완주 누적 차단
        const badgeResult = BadgeStorage.recordCompletion(
          found.id,
          found.name,
          effectiveHoles,
          found.region || found.address,
          cPlayedStr
        );
        setBadgeRecord(badgeResult.badge);
        if (badgeResult.isNewProvinceUnlocked && badgeResult.unlockedProvince) {
          setNewlyUnlockedProvince(badgeResult.unlockedProvince);
        }
        // 1. 라운드 종료 기념사진 등록 유도 팝업
        const photoPromptKey = `parkon_photo_prompt_seen_${session.id}`;
        if (!sessionStorage.getItem(photoPromptKey)) {
          setShowPostRoundPhotoPrompt(true);
          sessionStorage.setItem(photoPromptKey, 'true');
        } else {
          // 첫 진입 시 완주 뱃지 자동 팝업 (정식 공인 완주에 한함)
          const seenKey = `parkon_badge_seen_${session.id}`;
          if (!sessionStorage.getItem(seenKey)) {
            setShowBadgeModal(true);
            sessionStorage.setItem(seenKey, 'true');
          }
        }
      } else {
        // 전적 미반영 / 연습 / GPS 미인증 시 뱃지 팝업 차단
        setShowBadgeModal(false);
        const existing = BadgeStorage.getBadge(found.id);
        if (existing) setBadgeRecord(existing);
      }
    }
  }, [session]);

  if (!session || !course) {
    return (
      <div className="p-8 text-center font-bold text-stone-600">
        {isJapanese ? 'スコアカード読み込み中...' : isEnglish ? 'Loading scorecard...' : '성적표 불러오는 중...'}
      </div>
    );
  }

  const COURSE_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

  // 1. Identify which holes actually have recorded strokes from at least one player
  const playedHoleNumbers = (session.selectedHoleNumbers && session.selectedHoleNumbers.length > 0
    ? session.selectedHoleNumbers
    : Array.from({ length: session.totalHoles }, (_, i) => i + 1)
  ).filter((hNum) => session.players.some((p) => (p.scores?.[hNum] || 0) > 0));

  // If no scores are recorded yet (edge fallback), use selectedHoleNumbers or 1..totalHoles
  const effectivePlayedHoles = playedHoleNumbers.length > 0
    ? playedHoleNumbers
    : (session.selectedHoleNumbers && session.selectedHoleNumbers.length > 0
        ? session.selectedHoleNumbers
        : Array.from({ length: session.totalHoles }, (_, i) => i + 1));

  // 2. Identify which courses were part of this round
  const involvedCourses: string[] = session.selectedCourseLetters && session.selectedCourseLetters.length > 0
    ? [...session.selectedCourseLetters]
    : Array.from(new Set(effectivePlayedHoles.map((hNum) => COURSE_LETTERS[Math.floor((Number(hNum) - 1) / 9)] || 'A')));

  // Ensure any course that has played holes is also in involvedCourses
  effectivePlayedHoles.forEach((hNum) => {
    const letter = COURSE_LETTERS[Math.floor((Number(hNum) - 1) / 9)] || 'A';
    if (!involvedCourses.includes(letter)) {
      involvedCourses.push(letter);
    }
  });

  // Use session.customHolesMetadata first (player-confirmed hole specs during round), fallback to course.holesMetadata
  const effectiveHolesMetadata =
    session.customHolesMetadata && session.customHolesMetadata.length > 0
      ? session.customHolesMetadata
      : course.holesMetadata || [];

  const STANDARD_9HOLE_PARS = [4, 3, 4, 3, 4, 4, 3, 3, 5];
  const getEffectiveHolePar = (hNum: number): number => {
    const exact =
      effectiveHolesMetadata.find((m) => Number(m.hole) === Number(hNum)) ||
      course.holesMetadata?.find((m) => Number(m.hole) === Number(hNum));
    if (exact?.par) return Number(exact.par);
    const cyclicHole = ((Number(hNum) - 1) % 9) + 1;
    const cyclic =
      effectiveHolesMetadata.find((m) => Number(m.hole) === cyclicHole) ||
      course.holesMetadata?.find((m) => Number(m.hole) === cyclicHole);
    if (cyclic?.par) return Number(cyclic.par);
    return STANDARD_9HOLE_PARS[(Number(hNum) - 1) % 9] || 3;
  };

  // Calculate total course par for ONLY played holes (9홀=33타, 18홀=66타, 27홀=99타, 36홀=132타)
  let totalCoursePar = 0;
  effectivePlayedHoles.forEach((hNum) => {
    totalCoursePar += getEffectiveHolePar(hNum);
  });

  // Group course section data (A, B, C, D...)
  const courseSections = involvedCourses.map((cLetter) => {
    const cIdx = Math.max(0, COURSE_LETTERS.indexOf(cLetter));
    const startHole = cIdx * 9 + 1;
    const full9Holes = Array.from({ length: 9 }, (_, i) => startHole + i);
    const playedInCourse = full9Holes.filter((hNum) => effectivePlayedHoles.includes(hNum));
    const coursePlayedPar = playedInCourse.reduce((acc, hNum) => {
      return acc + getEffectiveHolePar(hNum);
    }, 0);

    return {
      letter: cLetter,
      full9Holes,
      playedInCourse,
      coursePlayedPar,
    };
  });

  const coursesPlayedStr = involvedCourses.map((l) => (isJapanese ? `${l}コース` : `${l}코스`)).join(' + ');
  const totalHolesCount = effectivePlayedHoles.length;

  // Calculate each player's actual total strokes across only played holes
  const playersWithRealTotals = session.players.map((p) => {
    const realTotal = effectivePlayedHoles.reduce((sum, hNum) => sum + (p.scores?.[hNum] || 0), 0);
    return {
      ...p,
      realTotalStrokes: realTotal > 0 ? realTotal : p.totalStrokes,
    };
  });

  // Sort players: valid scores (> 0) sorted ascending, unplayed/zero strokes pushed to the end
  const rankedPlayers = [...playersWithRealTotals].sort((a, b) => {
    if (a.realTotalStrokes > 0 && b.realTotalStrokes > 0) {
      return a.realTotalStrokes - b.realTotalStrokes;
    }
    if (a.realTotalStrokes > 0 && b.realTotalStrokes <= 0) return -1;
    if (a.realTotalStrokes <= 0 && b.realTotalStrokes > 0) return 1;
    return 0;
  });

  // KakaoTalk & LINE Text Generation with per-course breakdown
  const generateKakaoText = () => {
    const dateStr = session.completedAt
      ? new Date(session.completedAt).toLocaleDateString(isJapanese ? 'ja-JP' : 'ko-KR')
      : new Date().toLocaleDateString(isJapanese ? 'ja-JP' : 'ko-KR');

    const topPlayer = session.players.find((p) => p.isSelf) || rankedPlayers[0];
    const topCompleted = getUserCompleted9Holes(topPlayer?.name);
    const topTier = calculateTier(topCompleted);

    const lines = isJapanese
      ? [
          `⛳ [PARKY (パキ)] ${session.courseName} (${coursesPlayedStr}) ラウンド最終成績表`,
          `👑 ${topPlayer?.name || 'プレーヤー'}様の[${topTier.nameJa}] (${topCompleted}回完走) 公式成績`,
          `📅 日時: ${dateStr} (計 ${totalHolesCount}ホール進行 / 基準 Par ${totalCoursePar})`,
          `━━━━━━━━━━━━━━━━`,
        ]
      : [
          `⛳ [파키 앱 (PARKY APP)] ${session.courseName} (${coursesPlayedStr}) 라운드 최종 성적표`,
          `👑 ${topPlayer?.name || '골퍼'}님의 [${topTier.nameKo}] (${topCompleted}회 완주) 공식 성적`,
          `📅 일시: ${dateStr} (총 ${totalHolesCount}홀 진행 / 기준 Par ${totalCoursePar})`,
          `━━━━━━━━━━━━━━━━`,
        ];

    rankedPlayers.forEach((p, idx) => {
      const diff = p.realTotalStrokes - totalCoursePar;
      const diffStr = diff === 0 ? 'E' : diff > 0 ? `+${diff}` : `${diff}`;
      const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : '👤';

      const courseBreakdown = courseSections
        .filter((c) => c.playedInCourse.length > 0)
        .map((c) => {
          const cScore = c.playedInCourse.reduce((sum, h) => sum + (p.scores?.[h] || 0), 0);
          return isJapanese
            ? `${c.letter}コース(${c.playedInCourse.length}ホール): ${cScore}打`
            : `${c.letter}코스(${c.playedInCourse.length}홀): ${cScore}타`;
        })
        .join(' / ');

      const rankTitle = isJapanese ? `${idx + 1}位` : `${idx + 1}위`;
      const scoreUnit = isJapanese ? '打' : '타';
      const cleanName = formatPlayerDisplayName(p.name, p.isSelf, isJapanese);
      lines.push(`${medal} ${rankTitle}: ${cleanName} - ${p.realTotalStrokes}${scoreUnit} (${diffStr})`);
      if (courseBreakdown) {
        lines.push(`   └ ${courseBreakdown}`);
      }
    });

    lines.push(`━━━━━━━━━━━━━━━━`);
    lines.push(isJapanese ? `📱 同伴者自身のスマホにスコアを保存:` : `📱 동반자 본인 폰에 성적 담기:`);
    const originUrl = typeof window !== 'undefined' ? window.location.origin : 'https://www.parkgolfallinone.com';
    lines.push(`${originUrl}/round/result?id=${session.id}`);

    return lines.join('\n');
  };

  const handleShareToLine = () => {
    const text = generateKakaoText();
    const lineUrl = `https://line.me/R/msg/text/?${encodeURIComponent(text)}`;
    if (typeof window !== 'undefined') {
      window.open(lineUrl, '_blank');
    }
  };


  const handleCopyKakao = async () => {
    const text = generateKakaoText();
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleShare = async () => {
    const text = generateKakaoText();
    if (navigator.share) {
      try {
        await navigator.share({
          title: isJapanese ? `[PARKY (パキ)] ${session.courseName} ラウンド成績表` : `[파키 앱 (PARKY APP)] ${session.courseName} 라운드 성적표`,
          text: text,
        });
      } catch (err) {
        handleCopyKakao();
      }
    } else {
      handleCopyKakao();
    }
  };

  // One-touch Companion Record Claim (내 기록장에 담기)
  const handleClaimRecord = (playerId: string) => {
    setSavedPlayerId(playerId);
    ParkOnStorage.saveCompletedRound(session);
  };

  // Toggle between Official and Practice/Test mode
  const handleToggleOfficial = () => {
    if (!session.isGpsVerified && session.isOfficial === false) {
      alert(isJapanese ? '現地のGPS認証がない場合、公式戦績・統計には反映できません。' : '실제 구장 현장 GPS 인증이 없는 경우, 공식 운영 원칙에 따라 공식 전적 및 통계에 반영할 수 없습니다.');
      return;
    }
    const updated: RoundSession = {
      ...session,
      isOfficial: session.isOfficial === false ? true : false,
    };
    setSession(updated);
    ParkOnStorage.saveCompletedRound(updated);
  };

  // Weak Point Prescription Logic
  const validRankedPlayers = rankedPlayers.filter((p) => p.realTotalStrokes > 0);
  const winner = validRankedPlayers[0] || rankedPlayers[0];
  const mostOBPlayer = [...session.players].sort(
    (a, b) =>
      Object.values(b.obCount || {}).reduce((x, y) => x + y, 0) -
      Object.values(a.obCount || {}).reduce((x, y) => x + y, 0)
  )[0];
  const totalObs = Object.values(mostOBPlayer?.obCount || {}).reduce((x, y) => x + y, 0);

  return (
    <div className="p-4 space-y-4 max-w-lg mx-auto">
      {/* 0. 가상 라운딩 연습 성적표 안내 배너 */}
      {session.isVirtual && (
        <div className="bg-gradient-to-r from-amber-500 via-orange-500 to-amber-500 text-stone-950 p-4 rounded-2xl border-2 border-amber-300 shadow-md space-y-2 animate-fadeIn">
          <div className="flex items-center gap-2">
            <span className="text-xl">🎯</span>
            <div>
              <span className="text-[10px] bg-stone-950 text-amber-300 font-black px-2 py-0.5 rounded-full">
                {isJapanese ? '体験モード成績表' : '체험 모드 성적표'}
              </span>
              <h3 className="text-sm font-black text-stone-950 mt-0.5">{isJapanese ? '体験練習 スコアカード (未保存)' : '가상 라운딩 연습 성적표 (미저장)'}</h3>
            </div>
          </div>
          <p className="text-xs text-stone-900 font-bold leading-relaxed">
            {isJapanese
              ? <>この成績表は機能体験用で、<span className="underline font-black">実際の戦績やランキングには保存されません。</span></>
              : <>이 성적표는 사용법 연습용으로 <span className="underline font-black">실제 전적이나 랭킹에 저장되지 않습니다.</span></>}
          </p>
          <div className="pt-1">
            <Link
              href={`/round/new?courseId=${session.courseId}`}
              className="inline-flex items-center justify-center gap-1.5 w-full bg-stone-950 hover:bg-stone-900 text-amber-300 font-black py-2.5 rounded-xl text-xs shadow-md transition active:scale-98"
            >
              <span>{isJapanese ? '⛳ 実際のフィールドで [正式ラウンド] を開始 ▶' : '⛳ 실제 필드에서 [정식 라운딩] 시작하기 ▶'}</span>
            </Link>
          </div>
        </div>
      )}

      {/* 명함 교환 알림 토스트 */}
      {exchangeCardToast && (
        <div className="bg-amber-400 text-stone-950 text-xs font-black text-center py-2.5 px-4 rounded-xl shadow-md animate-bounce">
          ✨ {exchangeCardToast}
        </div>
      )}

      {/* 3단계: 전국 17개 시·도 투어 퍼즐 신규 해금 축하 배너 */}
      {newlyUnlockedProvince && (
        <div className="bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-500 text-stone-950 p-4 rounded-3xl border-2 border-yellow-200 shadow-xl flex items-center justify-between gap-3 animate-bounce">
          <div className="flex items-center gap-2.5">
            <span className="text-3xl select-none">{newlyUnlockedProvince.symbol}</span>
            <div>
              <div className="text-[10px] font-black bg-stone-950 text-yellow-300 px-2 py-0.5 rounded-full inline-block">
                {isJapanese ? '🎉 全国ツアーパズル解放！' : isEnglish ? '🎉 Tour Unlocked!' : '🎉 전국 17개 시·도 투어 퍼즐 해금!'}
              </div>
              <div className="text-xs font-black text-stone-950 mt-1">
                {isJapanese
                  ? `[${newlyUnlockedProvince.name}] ピースが黄金に点灯しました！`
                  : isEnglish
                  ? `[${newlyUnlockedProvince.name}] piece unlocked!`
                  : `[${newlyUnlockedProvince.name}] 조각이 황금빛으로 점등되었습니다!`}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowNationalTourModal(true)}
            className="bg-stone-950 hover:bg-stone-900 text-amber-300 text-xs font-black px-3.5 py-2 rounded-2xl shadow-lg shrink-0 cursor-pointer transition active:scale-95"
          >
            {isJapanese ? '地図を見る ▶' : isEnglish ? 'View Map ▶' : '지도 보기 ▶'}
          </button>
        </div>
      )}

      {/* 1. Header Trophy Card */}
      <div className="bg-gradient-to-br from-emerald-800 to-emerald-950 text-white rounded-3xl p-5 shadow-xl text-center relative overflow-hidden">
        <div className="flex flex-wrap items-center justify-center gap-2">
          <h2 data-testid="result-main-title" className="text-2xl font-black tracking-tight">
            {isEnglish ? 'Final Round Scorecard' : isJapanese ? 'ラウンド最終成績表' : '라운드 최종 성적표'}
          </h2>
          {(session.isOfficial === false || !session.isGpsVerified) ? (
            <span
              data-testid="practice-round-inline-badge"
              className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-black bg-amber-400 text-stone-950 shadow-xs"
            >
              <span>📝</span>
              <span>{isJapanese ? '練習ラウンド (戦績未反映)' : '연습 라운드 (전적 미반영)'}</span>
            </span>
          ) : (
            <span
              data-testid="official-round-inline-badge"
              className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-black bg-emerald-400 text-emerald-950 shadow-xs"
            >
              <span>🏅</span>
              <span>{isJapanese ? '公式戦績反映' : '공식 전적 반영'}</span>
            </span>
          )}
        </div>

        {(() => {
          const dual = getCourseDualName(course || session.courseName, isJapanese);
          return (
            <div className="mt-1.5 flex flex-col items-center">
              <span className="text-base font-black text-white flex items-center gap-1.5">
                {dual.flag && <span>{dual.flag}</span>}
                <span>{dual.primary}</span>
              </span>
              <span className="text-xs text-emerald-200 font-bold mt-0.5">
                {dual.showSecondary && dual.secondary ? `${dual.secondary} · ` : ''}{coursesPlayedStr} ({totalHolesCount}{isEnglish ? ' Holes · Par ' : isJapanese ? 'ホール進行 · 基準 Par ' : '홀 진행 · 기준 Par '}{totalCoursePar})
              </span>
            </div>
          );
        })()}

        {/* 단일 진실 공급원(Single Source of Truth): completedRoundsCount 기반 공식 9홀 누적 완주 횟수 표출 */}
        {totalHolesCount >= 9 && (() => {
          const completedRoundsCount = ParkOnStorage.getCompletedRoundsCount();
          return (
            <div className="mt-2.5 flex items-center justify-center">
              <span
                data-testid="official-completed-rounds-badge"
                className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-xs font-black bg-emerald-900/90 text-amber-300 border border-amber-400/50 shadow-sm"
              >
                <span>⛳</span>
                <span>{isJapanese ? `公式9ホール完走累計: ${completedRoundsCount}回` : `공식 9홀 누적 완주: ${completedRoundsCount}회`}</span>
              </span>
            </div>
          );
        })()}

        {/* 구장 명예의 전당 & 완주 뱃지 (단일 공식 완주 DB 필드 completedRoundsCount 100% 일치 동기화) */}
        {(() => {
          const completedRoundsCount = ParkOnStorage.getCompletedRoundsCount();
          return (
            <div className={`mt-3.5 pt-3 border-t border-emerald-700/60 ${isFull18Completed ? 'grid grid-cols-2 gap-2' : 'flex justify-center'}`}>
              {isFull18Completed && (
                <button
                  type="button"
                  data-testid="completion-badge-btn"
                  onClick={() => {
                    if (badgeRecord) setShowBadgeModal(true);
                  }}
                  className="p-2.5 rounded-2xl bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-400 hover:from-amber-300 hover:to-yellow-300 text-stone-950 font-black text-xs shadow-md flex items-center justify-center gap-1.5 active:scale-95 transition cursor-pointer"
                >
                  <Award className="w-4 h-4 fill-current text-stone-950" />
                  <span className="truncate">
                    {isJapanese ? `🎖️ 完走バッジ (${completedRoundsCount}回)` : `🎖️ 완주 뱃지 (${completedRoundsCount}회)`}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowHallOfFameModal(true)}
                className={`p-2.5 rounded-2xl bg-emerald-900/90 hover:bg-emerald-800/90 border border-emerald-400/50 text-emerald-100 hover:text-white font-black text-xs shadow-md flex items-center justify-center gap-1.5 active:scale-95 transition cursor-pointer ${
                  isFull18Completed ? '' : 'w-full'
                }`}
              >
                <Trophy className="w-4 h-4 text-amber-300" />
                <span className="truncate">{isJapanese ? '🏆 コース名誉の殿堂' : '🏆 구장 명예의 전당'}</span>
              </button>
            </div>
          );
        })()}

        {/* 📖 나의 연대기 보관 안내 배너 (공식 vs 연습 라운드 분기 표출) */}
        <div className="mt-3 pt-3 border-t border-emerald-700/60 flex flex-col gap-2">
          {session.isOfficial !== false && session.isGpsVerified ? (
            <Link
              href="/chronicle"
              data-testid="official-round-storage-notice"
              className="py-2.5 px-3 rounded-xl bg-emerald-900/90 hover:bg-emerald-800 border border-emerald-500/50 text-emerald-100 font-bold text-xs flex items-center justify-center gap-1 transition cursor-pointer"
            >
              <span>📖 {isJapanese ? '私の年代記に公式戦績として永久保管されました (記録確認 ➔)' : '나의 연대기에 공식 전적으로 영구 보관되었습니다 (기록 확인 ➔)'}</span>
            </Link>
          ) : (
            <Link
              href="/chronicle"
              data-testid="practice-round-storage-notice"
              className="py-2.5 px-3 rounded-xl bg-stone-900/90 hover:bg-stone-800 border border-amber-500/40 text-amber-200 font-bold text-xs flex items-center justify-center gap-1 transition cursor-pointer"
            >
              <span>📝 {isJapanese ? '練習ラウンドとして保管されました' : '연습 라운드로 보관되었습니다'}</span>
            </Link>
          )}
        </div>

        <div className="mt-3.5 inline-flex items-center gap-2 bg-emerald-700/60 border border-emerald-500/40 px-4 py-2 rounded-2xl">
          <span className="text-xs text-yellow-300 font-bold">{isJapanese ? '🥇 1位 優勝:' : '🥇 1위 우승:'}</span>
          <span className="text-lg font-black text-white">{winner.name}</span>
          <span className="text-xs bg-emerald-500 text-emerald-950 font-black px-2 py-0.5 rounded-full">
            {winner.realTotalStrokes}{isJapanese ? '打' : isEnglish ? ' ' : '타'} (
            {winner.realTotalStrokes - totalCoursePar === 0
              ? 'E'
              : winner.realTotalStrokes - totalCoursePar > 0
              ? `+${winner.realTotalStrokes - totalCoursePar}`
              : winner.realTotalStrokes - totalCoursePar}
            )
          </span>
        </div>
      </div>

      {/* 📸 [과업 4]: 종이 스코어카드 AI 촬영 & 교차 검증 버튼 */}
      <button
        type="button"
        onClick={() => setShowPaperScorecardModal(true)}
        className="w-full bg-[#0d2137] hover:bg-[#132f4c] text-emerald-300 font-black px-4 py-3 rounded-2xl border border-emerald-500/40 flex items-center justify-center gap-2 shadow-sm transition active:scale-[0.99] cursor-pointer"
      >
        <span className="text-lg">📷</span>
        <span>{isJapanese ? '紙のスコアカード AI自動入力・交差検証' : '실물 종이 스코어카드 AI 사진 판독 & 교차 검증'}</span>
      </button>

      {/* 1.5. [최우선 노출] 오늘의 동반 사진 남기기 & 공유 CTA */}
      <div className="bg-gradient-to-r from-amber-400 via-amber-500 to-emerald-500 p-1 rounded-2xl shadow-md">
        <button
          type="button"
          onClick={() => setShowPhotoUploadModal(true)}
          className="w-full bg-stone-950 hover:bg-stone-900 text-white font-black px-4 py-3 rounded-[14px] flex items-center justify-center gap-2.5 shadow-inner transition active:scale-[0.99] cursor-pointer"
        >
          <div className="w-8 h-8 rounded-xl bg-amber-400 text-stone-950 flex items-center justify-center font-black shrink-0 shadow-xs">
            <Camera className="w-4.5 h-4.5" />
          </div>
          <span className="text-sm sm:text-base font-black text-amber-300 tracking-tight">
            {isJapanese ? '本日の同伴写真を残す ＆ 共有' : '오늘의 동반 사진 남기기 & 공유'}
          </span>
        </button>
      </div>

      {/* 미로그인 방문자: 라운드 종료 시 자연스러운 1초 클라우드 보관 유도 배너 */}
      {!session.isVirtual && !kakaoUser?.id && !getSavedUserPhone() && (
        <div className="bg-gradient-to-r from-emerald-800 to-teal-900 text-white p-3.5 rounded-2xl shadow-md border border-emerald-400/50 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-black text-amber-300">💾 오늘 친 성적을 평생 보관할까요?</p>
            <p className="text-[11px] text-emerald-100 font-semibold leading-snug mt-0.5">
              휴대폰 번호나 카톡으로 1초 연동하면 새 폰·PC에서도 기록이 영구 보존됩니다.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowKakaoModal(true)}
            className="px-3 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 font-black text-xs shrink-0 cursor-pointer shadow-xs transition active:scale-95"
          >
            1초 연동 ▶
          </button>
        </div>
      )}

      {saveSuccessToast && (
        <div className="bg-emerald-100 border-2 border-emerald-400 text-emerald-950 text-xs font-black text-center py-2.5 px-3.5 rounded-2xl shadow-xs animate-fadeIn">
          {saveSuccessToast}
        </div>
      )}

      {/* 2. Leaderboard Table (과업 3: 상시 열람 앵커) */}
      <div id="final-scorecard-section" className="scroll-mt-4" />
      <div className="bg-white rounded-2xl p-4 border border-stone-200 shadow-sm space-y-3">
        <h3 className="font-extrabold text-base text-stone-900 flex items-center justify-between">
          <span>{isEnglish ? 'Overall Leaderboard' : isJapanese ? '同伴者 総合順位表' : '동반자 종합 순위표'}</span>
          <span className="text-xs text-stone-600 font-medium">{isEnglish ? `Total ${session.players.length} Players (${totalHolesCount}H)` : isJapanese ? `計 ${session.players.length}名 (${totalHolesCount}ホール基準)` : `총 ${session.players.length}명 (${totalHolesCount}홀 기준)`}</span>
        </h3>

        <div className="space-y-2">
          {rankedPlayers.map((player, idx) => {
            const diff = player.realTotalStrokes - totalCoursePar;
            const diffStr = diff === 0 ? 'Even' : diff > 0 ? `+${diff}` : `${diff}`;
            const isSaved = savedPlayerId === player.id;

            // Course breakdown subtext
            const courseSubScores = courseSections
              .filter((c) => c.playedInCourse.length > 0)
              .map((c) => {
                const subScore = c.playedInCourse.reduce((sum, h) => sum + (player.scores?.[h] || 0), 0);
                return `${c.letter}${isEnglish ? ' Course ' : isJapanese ? 'コース ' : '코스 '}${subScore}${isEnglish ? ' ' : isJapanese ? '打' : '타'}`;
              })
              .join(' · ');

            return (
              <div
                key={player.id}
                className={`p-3 rounded-xl border-2 flex items-center justify-between transition ${
                  idx === 0
                    ? 'bg-amber-50/70 border-amber-400'
                    : 'bg-stone-50 border-stone-200'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={`w-7 h-7 rounded-full flex items-center justify-center font-black text-xs ${
                      idx === 0
                        ? 'bg-amber-400 text-amber-950'
                        : idx === 1
                        ? 'bg-stone-300 text-stone-800'
                        : 'bg-stone-200 text-stone-700'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <div>
                    <div className="font-extrabold text-base text-stone-900 flex items-center gap-1.5 flex-wrap">
                      {player.isLeader && session.players.length > 1 && (
                        <span className="text-[10px] px-1.5 py-0.2 rounded font-black bg-amber-500 text-white">
                          {isEnglish ? '👑 Leader' : isJapanese ? '👑 代表' : '👑 조장'}
                        </span>
                      )}
                      <span>{formatPlayerDisplayName(player.name, player.isSelf, isJapanese)}</span>
                      {player.isSelf && (
                        <span className="text-[10px] px-1.5 py-0.2 rounded font-bold bg-blue-100 text-blue-700">
                          {isEnglish ? 'Self' : isJapanese ? '本人' : '본인'}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-stone-500 font-medium flex items-center gap-2 flex-wrap">
                      <span>OB {Object.values(player.obCount || {}).reduce((a, b) => a + b, 0)}{isEnglish ? '' : isJapanese ? '回' : '회'}</span>
                      {courseSubScores && (
                        <>
                          <span className="text-stone-300">|</span>
                          <span className="text-emerald-700 font-semibold">{courseSubScores}</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <div className="text-xl font-black text-stone-900">
                      {player.realTotalStrokes}
                      <span className="text-xs text-stone-600 font-bold ml-0.5">{isEnglish ? '' : isJapanese ? '打' : '타'}</span>
                    </div>
                    {session.sportType === 'GOLF' && typeof player.handicap === 'number' && player.handicap !== 0 && (
                      <div className="text-[10.5px] font-black text-teal-700 mt-0.5">
                        {isJapanese
                          ? `ネット ${player.realTotalStrokes - player.handicap}打 (HDCP ${player.handicap > 0 ? `+${player.handicap}` : player.handicap})`
                          : `네트 ${player.realTotalStrokes - player.handicap}타 (핸디 ${player.handicap > 0 ? `+${player.handicap}` : player.handicap})`}
                      </div>
                    )}
                    <div
                      className={`text-xs font-black ${
                        diff > 0
                          ? 'text-rose-600'
                          : diff < 0
                          ? 'text-blue-600'
                          : 'text-stone-600'
                      }`}
                    >
                      {diffStr}
                    </div>
                  </div>

                  {/* 본인 기록 소장 / 동반자 번호로 성적 대리 귀속 버튼 */}
                  {player.isSelf ? (
                    <button
                      type="button"
                      onClick={() => handleClaimRecord(player.id)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition cursor-pointer ${
                        isSaved
                          ? 'bg-emerald-600 text-white'
                          : 'bg-white border border-stone-300 text-stone-700 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-500'
                      }`}
                    >
                      {isSaved ? (
                        <>
                          <BookmarkCheck className="w-3.5 h-3.5" />
                          <span>{isEnglish ? 'Saved' : isJapanese ? '保存済み' : '소장됨'}</span>
                        </>
                      ) : (
                        <span>{isEnglish ? 'Save 📌' : isJapanese ? 'マイスコア保存 📌' : '내 기록 저장 📌'}</span>
                      )}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        const cleanCompName = String(player.name || '')
                          .replace(/\(본인\)|\(게스트\)|\[게스트\]/g, '')
                          .trim();
                        setCompanionTarget({ id: player.id, name: cleanCompName });
                        setCompanionPhoneInput(companionSentMap[player.id] || '');
                        setCompanionSendError('');
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black flex items-center gap-1 transition cursor-pointer shrink-0 ${
                        companionSentMap[player.id]
                          ? 'bg-emerald-600 text-white'
                          : 'bg-emerald-50 border border-emerald-400 text-emerald-900 hover:bg-emerald-600 hover:text-white'
                      }`}
                      title="동반자 휴대폰 번호로 오늘 성적표를 보내두면 본인 로그인 시 자동 표시됩니다"
                    >
                      <Smartphone className="w-3.5 h-3.5 shrink-0" />
                      <span>{companionSentMap[player.id] ? '성적 전달됨 ✓' : '번호로 성적전달'}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. Detailed Course-by-Course Scorecards */}
      <div className="space-y-4">
        <div className="flex items-center justify-between px-1 flex-wrap gap-2">
          <h3 className="font-extrabold text-base text-stone-900 flex items-center gap-2">
            <span>{isJapanese ? '📊 コース別詳細スコアカード' : '📊 코스별 상세 스코어카드'}</span>
          </h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="result-senior-view-toggle"
              onClick={() => setSeniorLargeMode((prev) => !prev)}
              className={`px-3 py-1.5 rounded-xl text-xs font-black border transition cursor-pointer flex items-center gap-1 shadow-xs ${
                seniorLargeMode
                  ? 'bg-stone-950 text-yellow-300 border-yellow-400 ring-2 ring-yellow-300/60'
                  : 'bg-amber-50 hover:bg-amber-100 text-stone-900 border-amber-300'
              }`}
            >
              <span>{seniorLargeMode ? '☀️ 고대비 큰글씨 켜짐' : '🔍 시니어 큰글씨·햇빛 고대비'}</span>
            </button>
          </div>
        </div>

        {/* 🎯 골프 공인 언더파 기호 안내 범례 */}
        <ScoreBadgeLegend />

        {courseSections.map((c) => (
          <div
            key={c.letter}
            className={`rounded-2xl p-4 border shadow-sm space-y-3 transition ${
              seniorLargeMode ? 'bg-stone-950 text-white border-yellow-400 border-2' : 'bg-white border-stone-200'
            }`}
          >
            <div className={`flex items-center justify-between border-b pb-2.5 ${seniorLargeMode ? 'border-stone-800' : 'border-stone-100'}`}>
              <div className="flex items-center gap-2">
                <span className={`w-7 h-7 rounded-xl font-black text-sm flex items-center justify-center shadow-sm ${
                  seniorLargeMode ? 'bg-yellow-400 text-stone-950' : 'bg-emerald-700 text-white'
                }`}>
                  {c.letter}
                </span>
                <div>
                  <h4 className={`font-extrabold ${seniorLargeMode ? 'text-yellow-300 text-lg' : 'text-stone-900 text-base'}`}>
                    {c.letter}{isJapanese ? 'コース スコア' : '코스 스코어'}
                  </h4>
                  <p className={`font-medium ${seniorLargeMode ? 'text-xs text-stone-200 font-bold' : 'text-[11px] text-stone-500'}`}>
                    {c.playedInCourse.length === 9
                      ? (isJapanese ? '全9ホール完走' : '전체 9홀 완주')
                      : (isJapanese ? `${c.playedInCourse.length}ホール進行 (${9 - c.playedInCourse.length}ホール未プレー)` : `${c.playedInCourse.length}홀 진행 (${9 - c.playedInCourse.length}홀 미진행)`)}
                    {c.playedInCourse.length > 0 && (isJapanese ? ` · 基準 Par ${c.coursePlayedPar}` : ` · 진행 기준 Par ${c.coursePlayedPar}`)}
                  </p>
                </div>
              </div>
              <span
                className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                  c.playedInCourse.length === 9
                    ? 'bg-emerald-100 text-emerald-800'
                    : c.playedInCourse.length > 0
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-stone-100 text-stone-500'
                }`}
              >
                {c.playedInCourse.length} / 9{isJapanese ? 'ホール' : '홀'}
              </span>
            </div>

            {/* Horizontal Scrollable Table */}
            <div className="overflow-x-auto -mx-1 pb-1">
              <table className={`w-full text-center border-collapse min-w-[520px] ${seniorLargeMode ? 'text-sm font-black' : 'text-xs'}`}>
                <thead>
                  <tr className={`font-bold border-y ${seniorLargeMode ? 'bg-stone-900 text-yellow-300 border-stone-700' : 'bg-stone-50 text-stone-600 border-stone-200'}`}>
                    <th className={`py-2.5 px-2 text-left pl-3 sticky left-0 z-10 w-24 whitespace-nowrap ${seniorLargeMode ? 'bg-stone-900 text-yellow-300' : 'bg-stone-50'}`}>
                      {isJapanese ? '選手名' : '선수명'}
                    </th>
                    {c.full9Holes.map((hNum, i) => {
                      const par = getEffectiveHolePar(hNum);
                      const isHolePlayed = c.playedInCourse.includes(hNum);
                      return (
                        <th
                          key={hNum}
                          className={`py-2 px-1.5 font-bold ${
                            !isHolePlayed ? 'text-stone-400' : seniorLargeMode ? 'text-white' : 'text-stone-700'
                          }`}
                        >
                          <div>{c.letter}-{i + 1}</div>
                          <div className={`text-[10px] ${!isHolePlayed ? 'text-stone-400' : seniorLargeMode ? 'text-yellow-300 font-black' : 'text-stone-400'} font-normal`}>
                            P{par}
                          </div>
                        </th>
                      );
                    })}
                    <th className={`py-2 px-2.5 font-extrabold whitespace-nowrap ${seniorLargeMode ? 'text-yellow-300 bg-stone-900' : 'text-stone-900 bg-stone-100/90'}`}>
                      {isJapanese ? 'コース合計' : '코스합계'}
                    </th>
                  </tr>
                </thead>
                <tbody className={`divide-y font-medium ${seniorLargeMode ? 'divide-stone-800' : 'divide-stone-100'}`}>
                  {rankedPlayers.map((player) => {
                    const courseSubtotal = c.playedInCourse.reduce(
                      (sum, h) => sum + (player.scores?.[h] || 0),
                      0
                    );
                    const courseDiff = courseSubtotal - c.coursePlayedPar;
                    const courseDiffStr =
                      courseDiff === 0 ? 'E' : courseDiff > 0 ? `+${courseDiff}` : `${courseDiff}`;

                    return (
                      <tr key={player.id} className={seniorLargeMode ? 'hover:bg-stone-900 transition' : 'hover:bg-stone-50/60 transition'}>
                        <td className={`py-2.5 px-2 text-left pl-3 font-bold sticky left-0 z-10 whitespace-nowrap shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)] ${
                          seniorLargeMode ? 'bg-stone-950 text-yellow-200 text-sm font-black' : 'bg-white text-stone-900'
                        }`}>
                          {formatPlayerDisplayName(player.name, player.isSelf, isJapanese)}
                        </td>
                        {c.full9Holes.map((hNum) => {
                          const score = player.scores?.[hNum];
                          const isPlayed =
                            score !== undefined && score > 0 && c.playedInCourse.includes(hNum);
                          const par = getEffectiveHolePar(hNum);

                          if (!isPlayed) {
                            return (
                              <td key={hNum} className="py-2.5 px-1.5 text-stone-300 font-light" title="미진행">
                                -
                              </td>
                            );
                          }

                          return (
                            <td key={hNum} className="py-2.5 px-1.5 text-center">
                              <div className="flex items-center justify-center">
                                <HoleScoreBadge
                                  score={score}
                                  par={par}
                                  isConfirmed={isPlayed}
                                  size={seniorLargeMode ? 'md' : 'sm'}
                                />
                              </div>
                            </td>
                          );
                        })}
                        <td className={`py-2.5 px-2.5 font-black whitespace-nowrap ${seniorLargeMode ? 'text-yellow-300 bg-stone-900 text-base' : 'text-stone-900 bg-stone-50/80'}`}>
                          {c.playedInCourse.length > 0 ? (
                            <span>
                              {courseSubtotal}{isJapanese ? '打' : '타'}
                              <span className={`text-[10px] font-semibold ml-1 ${seniorLargeMode ? 'text-stone-300' : 'text-stone-500'}`}>
                                ({courseDiffStr})
                              </span>
                            </span>
                          ) : (
                            <span className="text-stone-400 font-normal">-</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>

      {/* 2.5 [일반골프 전용] 골프 5대 정밀 통계 + 동반자 재미 게임 & 비용 N빵 정산기 */}
      {session && isRegularGolfSession(session, course) && (() => {
        const golfStats = computeGolfRoundStats(session, course);
        const betting = computeGolfBettingAndCostSettlement(
          session,
          { perStrokeAmount, enableDoubleBoard, greenFeePerPerson, cartFeeTotal, caddyFeeTotal },
          course
        );
        return (
          <div className="space-y-3">
            {/* 5대 정밀 통계 카드 */}
            <div className="bg-gradient-to-br from-slate-900 via-teal-950 to-slate-900 text-white rounded-2xl p-4 border border-teal-500/40 shadow-md space-y-3" data-testid="golf-5stats-card">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-base">📊</span>
                  <h3 className="text-sm font-black text-teal-200">일반골프 5대 정밀 통계 리포트</h3>
                </div>
                <span className="text-[11px] font-bold text-teal-300 bg-teal-500/20 px-2 py-0.5 rounded-full">
                  {golfStats.holesPlayed}홀 기준
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="bg-slate-950/70 rounded-xl p-2.5 border border-slate-700/80">
                  <div className="text-[10px] font-bold text-slate-400">페어웨이 안착 (FIR)</div>
                  <div className="text-base font-black text-emerald-300 mt-0.5" data-testid="golf-stat-fir">
                    {golfStats.firPercent !== null ? `${golfStats.firPercent}%` : '-'}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {golfStats.firTotal > 0 ? `${golfStats.firHits}/${golfStats.firTotal}홀` : '티샷 미기록'}
                  </div>
                </div>
                <div className="bg-slate-950/70 rounded-xl p-2.5 border border-slate-700/80">
                  <div className="text-[10px] font-bold text-slate-400">그린 적중 (GIR)</div>
                  <div className="text-base font-black text-sky-300 mt-0.5" data-testid="golf-stat-gir">
                    {golfStats.girPercent !== null ? `${golfStats.girPercent}%` : '-'}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {golfStats.girTotal > 0 ? `${golfStats.girHits}/${golfStats.girTotal}홀` : '퍼트 미기록'}
                  </div>
                </div>
                <div className="bg-slate-950/70 rounded-xl p-2.5 border border-slate-700/80">
                  <div className="text-[10px] font-bold text-slate-400">평균 퍼트 (3퍼트)</div>
                  <div className="text-base font-black text-amber-300 mt-0.5" data-testid="golf-stat-putts">
                    {golfStats.avgPutts !== null ? `${golfStats.avgPutts}` : '-'}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    총 {golfStats.totalPutts}퍼트 · 3P {golfStats.threePuttCount}회
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="bg-slate-800/70 rounded-xl py-1.5 px-2 border border-slate-700">
                  <span className="text-slate-400 font-bold">Par3 평균 </span>
                  <span className="font-black text-white">{golfStats.par3Avg ?? '-'}</span>
                </div>
                <div className="bg-slate-800/70 rounded-xl py-1.5 px-2 border border-slate-700">
                  <span className="text-slate-400 font-bold">Par4 평균 </span>
                  <span className="font-black text-white">{golfStats.par4Avg ?? '-'}</span>
                </div>
                <div className="bg-slate-800/70 rounded-xl py-1.5 px-2 border border-slate-700">
                  <span className="text-slate-400 font-bold">Par5 평균 </span>
                  <span className="font-black text-white">{golfStats.par5Avg ?? '-'}</span>
                </div>
              </div>
            </div>

            {/* 타당 · 배판 · 1/N 비용 정산기 */}
            <div className="bg-slate-900 text-white rounded-2xl p-4 border border-amber-500/40 shadow-md space-y-3" data-testid="golf-betting-cost-settlement">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-base">💳</span>
                  <h3 className="text-sm font-black text-amber-300">타당 · 배판 · 1/N 비용 정산기</h3>
                </div>
                <button
                  type="button"
                  data-testid="btn-toggle-double-board"
                  onClick={() => setEnableDoubleBoard((v) => !v)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-black border cursor-pointer ${
                    enableDoubleBoard
                      ? 'bg-amber-400 text-slate-950 border-amber-300'
                      : 'bg-slate-800 text-slate-300 border-slate-700'
                  }`}
                >
                  {enableDoubleBoard ? `배판 ON (${betting.doubleHolesCount}홀)` : '배판 OFF'}
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                <label className="bg-slate-800/80 rounded-xl p-2 border border-slate-700 block">
                  <span className="text-slate-400 font-bold block mb-1">1타당(원)</span>
                  <input
                    type="number"
                    value={perStrokeAmount}
                    onChange={(e) => setPerStrokeAmount(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full bg-slate-950 text-white font-black rounded-lg px-2 py-1 border border-slate-600 text-xs"
                  />
                </label>
                <label className="bg-slate-800/80 rounded-xl p-2 border border-slate-700 block">
                  <span className="text-slate-400 font-bold block mb-1">1인 그린피</span>
                  <input
                    type="number"
                    value={greenFeePerPerson}
                    onChange={(e) => setGreenFeePerPerson(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full bg-slate-950 text-white font-black rounded-lg px-2 py-1 border border-slate-600 text-xs"
                  />
                </label>
                <label className="bg-slate-800/80 rounded-xl p-2 border border-slate-700 block">
                  <span className="text-slate-400 font-bold block mb-1">팀 카트비</span>
                  <input
                    type="number"
                    value={cartFeeTotal}
                    onChange={(e) => setCartFeeTotal(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full bg-slate-950 text-white font-black rounded-lg px-2 py-1 border border-slate-600 text-xs"
                  />
                </label>
                <label className="bg-slate-800/80 rounded-xl p-2 border border-slate-700 block">
                  <span className="text-slate-400 font-bold block mb-1">팀 캐디피</span>
                  <input
                    type="number"
                    value={caddyFeeTotal}
                    onChange={(e) => setCaddyFeeTotal(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full bg-slate-950 text-white font-black rounded-lg px-2 py-1 border border-slate-600 text-xs"
                  />
                </label>
              </div>
              <div className="space-y-1.5">
                {betting.balances.map((b) => (
                  <div key={b.playerId} className="bg-slate-950/80 rounded-xl px-3 py-2 border border-slate-800 flex items-center justify-between text-xs">
                    <span className="font-black text-white">{b.playerName}</span>
                    <div className="flex items-center gap-3">
                      <span className={`font-black ${b.strokeNetAmount >= 0 ? 'text-emerald-300' : 'text-rose-400'}`}>
                        타당 {b.strokeNetAmount >= 0 ? `+${b.strokeNetAmount.toLocaleString()}` : b.strokeNetAmount.toLocaleString()}원
                      </span>
                      {betting.perPersonSharedCost > 0 && (
                        <span className="text-slate-400 font-bold">
                          1/N {b.costShare.toLocaleString()}원
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <button
                type="button"
                data-testid="btn-copy-golf-settlement"
                onClick={async () => {
                  const lines = [
                    `⛳ [${session.courseName}] 정산 내역`,
                    `• 기준: 1타당 ${perStrokeAmount.toLocaleString()}원 / ${enableDoubleBoard ? '배판 ON' : '배판 OFF'}`,
                    ...(betting.perPersonSharedCost > 0 ? [`• 1인 공동비용(그린피·카트·캐디 1/N): ${betting.perPersonSharedCost.toLocaleString()}원`] : []),
                    ...betting.balances.map((b) => `• ${b.playerName}: 타당 ${b.strokeNetAmount >= 0 ? `+${b.strokeNetAmount.toLocaleString()}` : b.strokeNetAmount.toLocaleString()}원`),
                  ];
                  if (typeof navigator !== 'undefined' && navigator.clipboard) {
                    await navigator.clipboard.writeText(lines.join('\n')).catch(() => {});
                    setSettlementCopied(true);
                    setTimeout(() => setSettlementCopied(false), 2500);
                  }
                }}
                className="w-full py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs cursor-pointer transition"
              >
                {settlementCopied ? '✓ 카카오톡 정산 내역 복사 완료!' : '📋 카카오톡 정산 내역 복사하기'}
              </button>
            </div>
          </div>
        );
      })()}

      {/* 2.6 [일반골프 전용] 동반자 재미 게임 정산기 (스킨스 · 니어/롱기) */}
      {session && isRegularGolfSession(session, course) && (
        <div className="bg-slate-900 text-white rounded-2xl p-4 border border-teal-500/40 shadow-md space-y-3" data-testid="golf-side-game-settlement">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-base">🎲</span>
              <h3 className="text-sm font-black text-teal-200">동반자 재미 게임 정산기 (스킨스 · 니어/롱기)</h3>
            </div>
            <button
              type="button"
              onClick={() => setShowSideGamePanel((v) => !v)}
              className="text-xs font-black px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-teal-200 cursor-pointer"
            >
              {showSideGamePanel ? '접기' : '펼치기'}
            </button>
          </div>
          {showSideGamePanel && (() => {
            const skins = computeGolfSkins(session);
            return (
              <div className="space-y-3">
                <div className="bg-slate-800/80 rounded-xl p-3 border border-slate-700 space-y-2">
                  <div className="flex items-center justify-between text-xs font-black">
                    <span className="text-amber-300">💰 스킨스 (Skins) 자동 이월 계산</span>
                    <span className="text-slate-300">총 획득 {skins.totalSkinsAwarded} · 잔여 이월 {skins.remainingCarryOver}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {skins.byPlayer.map((sp) => (
                      <div key={sp.playerId} className="bg-slate-950/80 rounded-lg px-2.5 py-2 border border-slate-700/80 flex items-center justify-between text-xs">
                        <span className="font-bold truncate">{sp.playerName}</span>
                        <span className="font-black text-amber-300">{sp.skins} 스킨</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="bg-slate-800/80 rounded-xl p-2.5 border border-slate-700 space-y-1.5">
                    <div className="font-black text-teal-200">🎯 니어리스트 (파3)</div>
                    <div className="flex flex-wrap gap-1">
                      {session.players.map((pl) => (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() => setNearestWinnerName(pl.name)}
                          className={`px-2 py-1 rounded-lg font-black text-[11px] cursor-pointer border ${
                            nearestWinnerName === pl.name
                              ? 'bg-teal-500 text-slate-950 border-teal-300'
                              : 'bg-slate-900 text-slate-300 border-slate-700'
                          }`}
                        >
                          {pl.name}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="bg-slate-800/80 rounded-xl p-2.5 border border-slate-700 space-y-1.5">
                    <div className="font-black text-amber-200">🚀 롱기스트 (파5)</div>
                    <div className="flex flex-wrap gap-1">
                      {session.players.map((pl) => (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() => setLongestWinnerName(pl.name)}
                          className={`px-2 py-1 rounded-lg font-black text-[11px] cursor-pointer border ${
                            longestWinnerName === pl.name
                              ? 'bg-amber-400 text-slate-950 border-amber-300'
                              : 'bg-slate-900 text-slate-300 border-slate-700'
                          }`}
                        >
                          {pl.name}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                {(nearestWinnerName || longestWinnerName) && (
                  <div className="text-[11px] font-bold text-teal-100 bg-teal-950/60 border border-teal-500/40 rounded-xl px-3 py-2">
                    🏆 최종 정산 표기 — {nearestWinnerName ? `니어: ${nearestWinnerName}` : ''}{nearestWinnerName && longestWinnerName ? ' · ' : ''}{longestWinnerName ? `롱기: ${longestWinnerName}` : ''}
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {/* 3. KakaoTalk / Band / LINE Share & Sync Section */}
      <div className="bg-amber-50 rounded-2xl p-4 border border-amber-300 shadow-sm space-y-3">
        <div>
          <div className="text-xs font-bold text-amber-800 flex items-center gap-1">
            <Share2 className="w-4 h-4 text-amber-700" />
            <span>{isJapanese ? 'LINEグループ共有 ＆ スコア保存' : '카카오톡 · LINE · 네이버 밴드 결과 공유 & 소장'}</span>
          </div>
          <p className="text-xs text-amber-900 mt-1 leading-snug">
            {isJapanese
              ? '代表がLINEグループに結果を共有すると、同伴者がワンタップで自分のスマホにスコアを永久保存できます。'
              : '조장이 카톡·LINE·밴드에 결과를 공유하면, 동반자가 터치 한 번으로 본인 스마트폰에 성적표를 영구 저장할 수 있습니다.'}
          </p>
        </div>

        {isJapanese ? (
          <div className="grid grid-cols-2 gap-2">
            <button
              data-testid="btn-share-line-top"
              onClick={handleShareToLine}
              className="w-full bg-[#06C755] hover:bg-[#05b34c] text-white font-black py-3 px-3 rounded-xl text-sm flex items-center justify-center gap-1.5 shadow active:scale-95 transition"
            >
              <span>🟢 LINEで結果を共有</span>
            </button>

            <button
              data-testid="btn-copy-kakao-top"
              onClick={handleCopyKakao}
              className="w-full bg-white border border-amber-400 hover:bg-amber-100 text-amber-950 font-black py-3 px-3 rounded-xl text-sm flex items-center justify-center gap-1.5 active:scale-95 transition"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-emerald-600" />
                  <span className="text-emerald-700">コピー完了！</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 text-amber-700" />
                  <span>スコアテキストをコピー</span>
                </>
              )}
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <button
                data-testid="btn-share-kakao-top"
                onClick={handleShare}
                className="w-full bg-[#FEE500] hover:bg-[#FADA0A] text-[#191919] font-black py-3.5 px-2.5 rounded-xl text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition cursor-pointer"
              >
                <span>💬 카카오톡 성적표 전송</span>
              </button>
              <button
                data-testid="btn-share-line-top"
                onClick={handleShareToLine}
                className="w-full bg-[#06C755] hover:bg-[#05b34c] text-white font-black py-3.5 px-2.5 rounded-xl text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition cursor-pointer"
              >
                <span>🟢 LINE(라인) 성적표 전송</span>
              </button>
            </div>

            <button
              data-testid="btn-copy-kakao-top"
              onClick={handleCopyKakao}
              className="w-full bg-white border border-amber-400 hover:bg-amber-100 text-amber-950 font-black py-2.5 px-3 rounded-xl text-xs sm:text-sm flex items-center justify-center gap-1.5 active:scale-95 transition cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-emerald-600" />
                  <span className="text-emerald-700 font-black">성적표 텍스트 복사 완료!</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 text-amber-700" />
                  <span>📋 성적 텍스트 복사 (카톡·밴드·라인 붙여넣기용)</span>
                </>
              )}
            </button>
          </div>
        )}

        {/* 동반자 디지털 명함 교환 버튼 (동반자가 1명 이상 있을 때만 표출) */}
        {session && session.players.length > 1 && (
          <div className="pt-1">
            <button
              type="button"
              onClick={handleExchangeCards}
              className="w-full bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 hover:from-emerald-500 hover:to-teal-500 text-white font-black py-3 px-3 rounded-xl text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md active:scale-95 transition cursor-pointer border border-emerald-400/40"
            >
              <CreditCard className="w-4 h-4 text-amber-300" />
              <span>
                {isJapanese
                  ? `🤝 同伴者(${session.players.length - 1}名)とデジタル名刺を交換`
                  : `🤝 동반자(${session.players.length - 1}명)와 디지털 명함 교환하기`}
              </span>
            </button>
          </div>
        )}
      </div>

      {/* 4. Weak Point Diagnostic & Prescription */}
      <div className="bg-white rounded-2xl p-4 border border-stone-200 shadow-sm space-y-3">
        <div className="flex items-center gap-1.5">
          <Sparkles className="w-5 h-5 text-emerald-600" />
          <h3 className="font-extrabold text-base text-stone-900">
            {isJapanese ? '本日のスコア分析 ＆ アドバイス' : '오늘의 스코어 분석 & 1초 맞춤 처방'}
          </h3>
        </div>

        {(() => {
          const currentPrescriptions = isJapanese
            ? JA_PRESCRIPTIONS
            : isRegularGolfSession(session, course)
            ? GOLF_PRESCRIPTIONS
            : PRESCRIPTIONS;
          return totalObs > 0 ? (
            <div className="bg-rose-50 border border-rose-200 rounded-xl p-3.5">
              <div className="text-xs font-bold text-rose-800 flex items-center gap-1">
                <ShieldAlert className="w-4 h-4" />
                <span>{currentPrescriptions[1].title}</span>
              </div>
              <p className="text-xs text-rose-950 font-bold mt-1">
                {currentPrescriptions[1].summary}
              </p>
              <p className="text-xs text-rose-900 mt-1 leading-relaxed break-keep">
                {currentPrescriptions[1].content}
              </p>
            </div>
          ) : (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5">
              <div className="text-xs font-bold text-emerald-800 flex items-center gap-1">
                <Sparkles className="w-4 h-4" />
                <span>{currentPrescriptions[0].title}</span>
              </div>
              <p className="text-xs text-emerald-950 font-bold mt-1">
                {currentPrescriptions[0].summary}
              </p>
              <p className="text-xs text-emerald-900 mt-1 leading-relaxed break-keep">
                {currentPrescriptions[0].content}
              </p>
            </div>
          );
        })()}
      </div>

      {/* Google AdSense Slot */}
      <AdSenseSlot className="pt-2" />

      {/* [대표님 기획] 게스트 -> 정회원 3초 전환 배너 */}
      {!kakaoUser && (
        <div className="bg-gradient-to-br from-amber-400 via-amber-500 to-orange-500 text-stone-950 p-4 sm:p-5 rounded-2xl shadow-xl border-2 border-amber-300 space-y-3 text-center">
          <div className="inline-flex items-center gap-1.5 bg-stone-950 text-amber-300 px-3 py-1 rounded-full text-xs font-black shadow-xs">
            <Sparkles className="w-3.5 h-3.5 fill-amber-300 text-amber-300" />
            <span>{isJapanese ? '👑 PARKY (パキ) 公式戦績登録' : '👑 파키 앱 (PARKY APP) 공식 전적 등록'}</span>
          </div>
          <div>
            <h3 className="text-lg sm:text-xl font-black text-stone-950 leading-tight">
              {isJapanese ? (
                <>本日達成されたスコアを<br />スマホに永久保存しますか？ ⛳</>
              ) : (
                <>오늘 달성하신 멋진 스코어를<br />내 휴대폰에 평생 저장할까요? ⛳</>
              )}
            </h3>
            <p className="text-xs font-bold text-stone-900 mt-1.5 leading-snug">
              {isJapanese ? (
                <>ログインすると、今回のラウンド記録({totalHolesCount}H)が<br />スマホの <span className="underline font-black decoration-stone-950">[マイ戦績]</span> に公式記録として永久保存されます！</>
              ) : (
                <>지금 카카오 1초 로그인하시면 방금 친 {totalHolesCount}홀 기록이<br />내 휴대폰 <span className="underline font-black decoration-stone-950">[나의 연대기]</span>에 공식 전적으로 영구 보존됩니다!</>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowKakaoModal(true)}
            className="w-full py-3.5 px-4 bg-stone-950 hover:bg-stone-900 text-amber-300 font-black text-sm rounded-xl shadow-lg transition active:scale-95 flex items-center justify-center gap-2 cursor-pointer border border-amber-400"
          >
            <span>{isJapanese ? '⚡ ログインしてマイ記録を永久保存する' : '⚡ 카카오 1초 로그인하고 내 기록 평생 저장하기'}</span>
            <ArrowRight className="w-4 h-4 text-amber-300" />
          </button>
        </div>
      )}

      {saveSuccessToast && (
        <div className="bg-emerald-700 text-white text-xs sm:text-sm font-black p-3.5 rounded-xl shadow-lg text-center animate-bounce">
          {saveSuccessToast}
        </div>
      )}

      {/* 4.5. 라운드 결과 SNS 공유 (LINE 원터치 공유 & URL 복사) */}
      <div className="bg-white rounded-2xl p-4 border-2 border-emerald-600 shadow-md space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-black text-sm text-stone-900">
            <span className="text-base">⛳</span>
            <span>{isJapanese ? '同伴者にラウンド結果を共有' : isEnglish ? 'Share Results with Friends' : '동반자에게 라운드 결과 공유하기'}</span>
          </div>
          <span className="text-[11px] font-black text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
            {isJapanese ? 'ワンタッチ共有' : '원터치 전송'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
          {/* 🖼️ 단체 라운드 인증서 / 워터마크 포토카드 버튼 */}
          <button
            type="button"
            onClick={() => setShowPhotoCardModal(true)}
            className="w-full py-3.5 px-4 bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-500 hover:from-amber-600 hover:to-yellow-600 text-stone-950 font-black text-sm rounded-xl shadow-md transition active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer border border-amber-300 col-span-full"
          >
            <Camera className="w-4 h-4 text-stone-950" />
            <span>{isJapanese ? '🖼️ 記念フォトカード作成・LINE共有' : '🖼️ 단체 기념 포토카드 만들기 & 카톡/밴드 공유'}</span>
          </button>

          {/* 🟢 LINE 결과 공유 버튼 (초록색 #06C755 고유 브랜드 컬러) */}
          <button
            type="button"
            onClick={handleShareToLine}
            className="w-full py-3.5 px-4 bg-[#06C755] hover:bg-[#05b34c] active:scale-[0.98] text-white font-black text-sm rounded-xl shadow-md transition flex items-center justify-center gap-2 cursor-pointer"
          >
            <span className="text-lg leading-none">🟢</span>
            <span>{isJapanese ? 'LINEで結果を共有' : 'LINE으로 결과 공유'}</span>
          </button>

          {/* 📋 URL 복사 버튼 */}
          <button
            type="button"
            onClick={handleCopyResultUrl}
            className="w-full py-3.5 px-4 bg-stone-900 hover:bg-stone-800 active:scale-[0.98] text-white font-black text-sm rounded-xl shadow-md transition flex items-center justify-center gap-2 cursor-pointer border border-stone-700"
          >
            <Copy className="w-4 h-4 text-amber-300" />
            <span>{copiedResult ? (isJapanese ? 'コピー完了！' : '복사 완료!') : (isJapanese ? '結果URLをコピー' : '결과 URL 복사')}</span>
          </button>
        </div>
      </div>

      {/* 🍲 [대표님 신규 기능]: 라운드 완주 후 뒤풀이 맛집 추천 유도 배너 */}
      <div className="bg-gradient-to-r from-amber-500 via-orange-400 to-amber-400 rounded-3xl p-4 shadow-lg border-2 border-amber-300 text-stone-950 space-y-2.5 animate-fadeIn">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-2xl">🍲</span>
            <div>
              <span className="text-[10px] font-black bg-stone-950 text-amber-300 px-2 py-0.5 rounded-full inline-block">
                {isJapanese ? 'ラウンド後の反省会・食事' : '오늘 라운드 뒤풀이 & 식사'}
              </span>
              <h4 className="font-black text-sm text-stone-950 leading-tight mt-0.5">
                {isJapanese ? '今日ラウンド後、どこで食事されましたか？' : '오늘 라운드 후 어디서 식사하셨나요?'}
              </h4>
            </div>
          </div>
          <span className="text-[11px] font-black text-amber-950 bg-white/80 px-2 py-0.5 rounded-xl shadow-2xs">
            {isJapanese ? '1秒推薦' : '1초 추천'}
          </span>
        </div>
        <p className="text-xs text-stone-900 font-semibold leading-snug">
          {isJapanese
            ? '同伴者の皆様と訪れた美味しい行きつけのお店を全国のゴルファーにお知らせください！'
            : '동반자들과 함께 간 맛있는 찐 단골집을 동호인들에게 알려주시고 [🍽️ 미식가 훈장]을 받으세요!'}
        </p>
        <button
          type="button"
          onClick={() => setShowRestaurantModal(true)}
          className="w-full py-3 bg-stone-950 hover:bg-stone-900 active:scale-98 text-amber-300 font-black rounded-2xl text-xs sm:text-sm transition flex items-center justify-center gap-1.5 shadow-md cursor-pointer"
        >
          <span>🍲</span>
          <span>{isJapanese ? '私たちの組の行きつけ店を1秒推薦する ▶' : '우리 조 단골집 1초 추천하기 ▶'}</span>
        </button>
      </div>

      {/* 5. Navigation Buttons */}
      <div className="pt-2 space-y-2">
        {session.clubRoomId && (
          <Link
            href={`/club/${session.clubRoomId}`}
            className="w-full bg-gradient-to-r from-purple-700 to-indigo-700 hover:from-purple-800 hover:to-indigo-800 text-white font-black py-4 rounded-2xl flex items-center justify-center gap-2 text-base shadow-md active:scale-98 transition"
          >
            <Trophy className="w-5 h-5 text-amber-300" />
            <span>{isJapanese ? '🏆 大会・月例会リーダーボードへ' : '🏆 대회 / 월례회 전체 리더보드로 이동'}</span>
          </Link>
        )}
        <Link
          href="/chronicle"
          className="w-full bg-gradient-to-r from-emerald-700 to-teal-700 hover:from-emerald-800 hover:to-teal-800 text-white font-black py-4 rounded-2xl flex items-center justify-center gap-2 text-base shadow-md active:scale-98 transition"
        >
          <Trophy className="w-5 h-5 text-amber-300" />
          <span>{isEnglish ? '📖 View My Chronicle' : isJapanese ? '📖 マイ年代記へ移動' : '📖 나의 파크골프 연대기 & 1촌 명부로 이동'}</span>
        </Link>
        <Link
          href="/"
          className="w-full bg-stone-800 hover:bg-stone-700 text-white font-black py-4 rounded-2xl flex items-center justify-center gap-2 text-base shadow active:scale-98 transition"
        >
          <Home className="w-5 h-5" />
          <span>{isEnglish ? 'Return to Home' : isJapanese ? 'ホーム画面へ移動' : '홈 화면으로 이동'}</span>
        </Link>
        {/* 개별 라운드 기록 삭제 버튼 (안전한 1건 전용 삭제) */}
        <button
          type="button"
          onClick={() => {
            if (window.confirm(isJapanese ? 'このラウンド記録を削除しますか？\n（この操作は元に戻せません）' : '이 라운드 기록을 삭제하시겠습니까?\n(이 작업은 복구할 수 없습니다)')) {
              ParkOnStorage.deleteCompletedRound(session.id);
              alert(isJapanese ? 'ラウンド記録が削除されました。' : '해당 라운드 기록이 삭제되었습니다.');
              window.location.href = '/';
            }
          }}
          className="w-full py-3 bg-red-50 hover:bg-red-100 text-red-700 font-bold rounded-2xl border border-red-200 text-xs transition flex items-center justify-center gap-1.5 cursor-pointer mt-2"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>{isJapanese ? 'このラウンド記録を削除' : '이 라운드 기록 삭제'}</span>
        </button>
      </div>

      {/* Watermark Photo Card Modal */}
      <WatermarkPhotoCardModal
        isOpen={showPhotoCardModal}
        onClose={() => setShowPhotoCardModal(false)}
        session={session}
      />

      {/* Digital Business Card Modal */}
      <BusinessCardModal
        isOpen={showBusinessCardModal}
        onClose={() => setShowBusinessCardModal(false)}
        initialTab="EXCHANGED"
      />

      {/* 📱 동반자 휴대폰 번호로 성적표 대리 귀속 팝업 (LIFO 뒤로가기 완벽 지원) */}
      {companionTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white rounded-3xl w-full max-w-sm shadow-2xl border border-stone-200 overflow-hidden">
            <div className="bg-emerald-700 text-white px-4 py-3 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setCompanionTarget(null)}
                className="text-xs font-black text-emerald-100 hover:text-white cursor-pointer"
              >
                ← 이전
              </button>
              <h3 className="text-xs sm:text-sm font-black">
                📱 {companionTarget.name} 님께 성적 보내주기
              </h3>
              <button
                type="button"
                onClick={() => setCompanionTarget(null)}
                className="text-white/80 hover:text-white p-1 cursor-pointer"
                aria-label="닫기"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3 text-emerald-950 font-semibold leading-relaxed">
                <strong>{companionTarget.name}</strong> 님의 휴대폰 번호만 입력해 두시면, 나중에 본인이 파키 앱에 로그인(또는 뒷자리 4자리 입력)하는 순간 <strong>오늘 친 성적표가 연대기에 자동 도착</strong>합니다!
              </div>
              <div className="space-y-1">
                <label className="font-black text-stone-800 text-[11px] block">
                  동반자 휴대폰 번호
                </label>
                <input
                  type="tel"
                  inputMode="numeric"
                  value={companionPhoneInput}
                  onChange={(e) => {
                    setCompanionPhoneInput(formatKoreanPhoneHyphen(e.target.value));
                    setCompanionSendError('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleAssignCompanionRound();
                  }}
                  placeholder="010-0000-0000"
                  maxLength={13}
                  className="w-full px-3.5 py-2.5 bg-stone-50 border-2 border-emerald-500 rounded-xl font-mono font-black text-base tracking-wider text-stone-900 outline-none focus:bg-white"
                  autoFocus
                />
              </div>
              {companionSendError && (
                <div className="p-2 bg-rose-50 border border-rose-300 rounded-xl text-rose-700 font-bold text-center">
                  {companionSendError}
                </div>
              )}
              <button
                type="button"
                disabled={companionSending}
                onClick={handleAssignCompanionRound}
                className="w-full py-3 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-black text-sm rounded-xl shadow-md transition active:scale-95 cursor-pointer"
              >
                {companionSending ? '성적표 귀속 처리 중...' : `⛳ ${companionTarget.name} 님 번호로 성적 자동 귀속`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 카카오 1초 로그인 모달 */}
      <KakaoLoginModal
        isOpen={showKakaoModal}
        onClose={() => setShowKakaoModal(false)}
        onLoginSuccess={(u) => {
          setKakaoUser(u);
          setShowKakaoModal(false);
          // 현재 라운드 세션을 completedRounds에 공식 전적으로 영구 저장!
          if (session) {
            const completed = ParkOnStorage.getCompletedRounds();
            if (!completed.some((r) => r.id === session.id)) {
              ParkOnStorage.saveCompletedRound({
                ...session,
                isOfficial: true,
                status: 'COMPLETED',
                completedAt: session.completedAt || new Date().toISOString(),
              });
            }
          }
          setSaveSuccessToast('🎉 방금 완료한 라운딩이 회원님의 [나의 연대기]에 공식 전적으로 평생 저장되었습니다!');
          window.dispatchEvent(new Event('storage'));
        }}
        title="회원 로그인하고 공식 기록 저장"
        subtitle="카카오 1초 로그인 시 오늘 친 라운딩 전적이 영구 보존됩니다."
      />

      {/* 대표님 원칙 2단계: 9홀 모듈형 완주 기념 디지털 뱃지 팝업 & 카톡 자랑하기 */}
      {badgeRecord && (
        <DigitalBadgeModal
          isOpen={showBadgeModal}
          onClose={() => setShowBadgeModal(false)}
          badge={badgeRecord}
          completedHolesCount={totalHolesCount}
          completedBlocksCount={involvedCourses.length || Math.max(1, Math.round(totalHolesCount / 9))}
          coursesPlayedStr={coursesPlayedStr}
          onOpenHallOfFame={() => {
            setShowBadgeModal(false);
            setShowHallOfFameModal(true);
          }}
          onOpenNationalTourMap={() => {
            setShowBadgeModal(false);
            setShowNationalTourModal(true);
          }}
          onViewScorecard={() => {
            setShowBadgeModal(false);
            const el = document.getElementById('final-scorecard-section');
            if (el) {
              el.scrollIntoView({ behavior: 'smooth' });
            }
          }}
        />
      )}

      {/* 대표님 원칙 2단계: 구장별 실시간 명예의 전당 (최다 완주 TOP 10) */}
      <CourseHallOfFameModal
        isOpen={showHallOfFameModal}
        onClose={() => setShowHallOfFameModal(false)}
        courseId={course.id}
        courseName={course.name}
        myVisitCount={badgeRecord?.visitCount || 0}
      />

      {/* 3단계: 전국 17개 시·도 투어 퍼즐 지도 & 마일스톤 명예 트로피 모달 */}
      <NationalTourMapModal
        isOpen={showNationalTourModal}
        onClose={() => setShowNationalTourModal(false)}
      />

      {/* 🏆 [연대기 포토 시스템] 라운드 완주 직후 기념사진 등록 유도 팝업 */}
      {showPostRoundPhotoPrompt && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white rounded-3xl w-full max-w-sm p-6 shadow-2xl border-2 border-amber-300 text-center space-y-4 animate-scaleUp relative overflow-hidden">
            <div className="w-16 h-16 rounded-3xl bg-gradient-to-tr from-amber-400 to-yellow-300 text-stone-950 flex items-center justify-center text-3xl mx-auto shadow-lg animate-bounce">
              🏆
            </div>

            <div className="space-y-1.5">
              <span className="text-[10px] font-black bg-amber-100 text-amber-900 px-2.5 py-0.5 rounded-full inline-block">
                {isJapanese ? '🎉 ラウンド完走記念' : '🎉 라운드 완주 기념'}
              </span>
              <h3 className="text-lg font-black text-stone-900 leading-snug">
                {isJapanese ? '🏆 18ホール完走をお祝いします！' : '🏆 18홀 라운드 완주를 축하합니다!'}
              </h3>
              <p className="text-xs text-stone-600 font-semibold leading-relaxed pt-0.5">
                {isJapanese
                  ? '本日一緒に汗を流した同伴者の皆様と現場記念写真を残してみましょう！'
                  : '오늘 함께 땀 흘린 동반자들과 현장 기념사진을 남겨보세요!'}
              </p>
            </div>

            {/* 함께한 분 명단 칩 */}
            {session.players && session.players.length > 0 && (
              <div className="bg-stone-50 rounded-2xl p-2.5 border border-stone-200/80 text-left space-y-1">
                <div className="text-[10px] font-black text-stone-500 flex items-center gap-1">
                  <span>🤝</span>
                  <span>{isJapanese ? '一緒にプレーした方:' : '함께한 분:'}</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {session.players.map((p, idx) => {
                    const displayName = p.isSelf ? `${p.name || (isJapanese ? '本人' : '나')}(${isJapanese ? '本人' : '나'})` : p.name;
                    return (
                      <span
                        key={idx}
                        className={`text-xs font-bold px-2 py-0.5 rounded-lg border shadow-2xs ${
                          p.isSelf
                            ? 'bg-amber-100 text-amber-950 border-amber-300 font-black'
                            : 'bg-white text-stone-800 border-stone-200'
                        }`}
                      >
                        {displayName}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setShowPostRoundPhotoPrompt(false);
                  setShowPhotoUploadModal(true);
                }}
                className="w-full bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white font-black py-3.5 px-4 rounded-2xl text-sm shadow-md flex items-center justify-center gap-2 transition active:scale-[0.98] cursor-pointer"
              >
                <Camera className="w-4 h-4 text-emerald-200" />
                <span>{isJapanese ? '📷 団体・記念写真を登録する' : '📷 단체/기념사진 등록하기'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowPostRoundPhotoPrompt(false);
                  const seenKey = `parkon_badge_seen_${session.id}`;
                  const isOfficialVerified = session.isOfficial === true && session.isGpsVerified === true && !session.isVirtual;
                  if (!sessionStorage.getItem(seenKey) && isFull18Completed && isOfficialVerified) {
                    setShowBadgeModal(true);
                    sessionStorage.setItem(seenKey, 'true');
                  }
                }}
                className="w-full py-2.5 text-stone-500 hover:text-stone-800 font-bold text-xs rounded-xl hover:bg-stone-100 transition cursor-pointer"
              >
                {isJapanese ? '次にする' : '다음에 하기'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 📸 [과업 4]: 종이 스코어카드 AI 촬영 & 교차 검증 모달 */}
      <PaperScorecardModal
        isOpen={showPaperScorecardModal}
        onClose={() => setShowPaperScorecardModal(false)}
        targetRound={session}
        onMergedSuccess={(up) => setSession(up)}
      />

      {/* 📷 라운드 현장 사진 업로드 모달 */}
      <ChroniclePhotoUploadModal
        isOpen={showPhotoUploadModal}
        onClose={() => {
          setShowPhotoUploadModal(false);
          const seenKey = `parkon_badge_seen_${session.id}`;
          const isOfficialVerified = session.isOfficial === true && session.isGpsVerified === true && !session.isVirtual;
          if (!sessionStorage.getItem(seenKey) && isFull18Completed && isOfficialVerified) {
            setShowBadgeModal(true);
            sessionStorage.setItem(seenKey, 'true');
          }
        }}
        targetSession={session}
        completedSessions={session ? [session] : []}
        onPhotoUploaded={(newPhoto) => {
          setSaveSuccessToast(
            isJapanese
              ? '📸 思い出の写真が年代記アルバムに保存されました！'
              : '📸 오늘의 기념사진이 연대기 앨범에 안전하게 등록되었습니다!'
          );
          setTimeout(() => setSaveSuccessToast(null), 3500);
        }}
      />

      {/* 🍲 [대표님 신규 기능]: 라운드 완주 후 뒤풀이 맛집 추천 등록 모달 */}
      <RestaurantSubmitModal
        isOpen={showRestaurantModal}
        onClose={() => setShowRestaurantModal(false)}
        defaultCourseName={course?.name || session?.courseName || '구미 동락 파크골프장'}
        defaultCourseId={course?.id || session?.courseId || '1'}
        onSuccess={() => {
          setSaveSuccessToast(
            isJapanese
              ? '🍲 おすすめのお店が登録され、年代記に美食家バッジが追加されました！'
              : '🍲 단골 맛집이 등록되어 나의 연대기에 [🍽️ 필드의 미식가 훈장]이 적립되었습니다!'
          );
          setTimeout(() => setSaveSuccessToast(null), 4000);
        }}
      />
    </div>
  );
}

export default function ResultPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center font-bold text-stone-600">Loading...</div>}>
      <ResultContent />
    </Suspense>
  );
}
