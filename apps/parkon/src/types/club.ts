import {
  DEFAULT_TIE_RULE,
  PlayoffMethod,
  PlayoffResolution,
  TournamentTieRule,
} from '@/lib/backCountEngine';

import type { SportMode } from '@/types/parkon';
export type { TournamentTieRule, PlayoffResolution, PlayoffMethod };
export { DEFAULT_TIE_RULE };

export type ScorePrivacyLevel = 'PUBLIC' | 'TOTAL_ONLY' | 'PRIVATE';

export interface ClubAccountingEntry {
  id: string;
  type: 'DUES' | 'ENTRY_FEE' | 'SPONSOR' | 'EXPENSE' | 'INCOME_DUES' | 'INCOME_ENTRY_FEE' | 'INCOME_SPONSOR';
  category?: string;
  title: string;
  amount: number;
  date: string;
  storeName?: string;
  notes?: string;
  authorName?: string;
  receiptImageUrl?: string;
  isAiParsed?: boolean;
}

export interface ClubPlayer {
  id: string;
  name: string;
  isLeader: boolean;
  scores: Record<number, number>; // holeNum -> stroke
  totalStrokes: number;
  parDiff: number;
  holesCompleted: number;
  gender?: 'M' | 'F'; // 남/여
  handicapTier?: 'ADVANCED' | 'INTERMEDIATE' | 'BEGINNER'; // 상급/중급/초급
  paymentStatus?: 'PAID' | 'UNPAID'; // [NEW] 참가비 입금 상태 ('PAID' | 'UNPAID')
  paidAt?: string; // [NEW] 입금 확인 일시 (예: '9/12 14:30')
  handicap?: number; // [NEW] 신페리오 등 산출 핸디캡 (예: 7.2)
  netScore?: number; // [NEW] 핸디캡 적용 네트 스코어 (totalStrokes - handicap)
  waitNumber?: number; // [NEW] 정원 초과 시 대기 번호 (예: 1, 2)
  phone?: string; // [NEW] 동명이인 식별 및 연락용 번호
  clubId?: string; // [NEW] 대항전/공식대회 출전 시 소속 클럽 ID
  clubName?: string; // [NEW] 대항전/공식대회 출전 시 소속 클럽명
  birthDate?: string; // [NEW] 생년월일 (예: '1958-03-15') — 동타 시 연장자 우선 판정용
  playOrder?: Array<string | number | { course: string; hole: number }>; // [NEW] 샷건 동시 출발 시 플레이 순서
  playedStrokes?: number[]; // [NEW] 샷건 플레이 순서 타수 배열
  scorePrivacy?: ScorePrivacyLevel; // [NEW] 점수 프라이버시 ('PUBLIC' | 'TOTAL_ONLY' | 'PRIVATE')
  isOfflineMember?: boolean; // [NEW] 오프라인(수기) 회원 여부
  isSenior?: boolean; // [NEW] 시니어부 여부
}

export interface ClubGroup {
  groupNumber: number; // 1, 2, 3, 4, 5...
  name: string;        // '1조', '2조'
  startCourseLetter: string; // 'A', 'B' (샷건 동시 티샷 지원)
  leaderName: string;
  players: ClubPlayer[]; // 3~4인 (상황에 따라 2~5인 가능)
  sessionId?: string;    // linked RoundSession id
  linkedRoundRoomId?: string; // [NEW] Supabase round_rooms 1:1 매핑 룸 ID (예: 'room_club_xxx_g1')
  totalScore?: number;
  avgScore?: number;
  status: 'WAITING' | 'PLAYING' | 'FINISHED' | 'RECRUITING';
  stage?: 'PRELIM' | 'PRELIM_2' | 'FINAL'; // [NEW] 1차 예선 / 2차 예선 / 본선(결선) 구분
  prelimSlot?: string; // [NEW] 예선 1조, 예선 2조 등
}

export type TournamentType = 'CLUB_MATCH' | 'REGIONAL_OPEN' | 'CLUB_INTERNAL';

export interface ClubEventRoom {
  id: string;          // e.g. 'dongrak-monthly-9'
  clubId?: string;     // linked club id (e.g. 'club-gumi-dongrak')
  clubName?: string;   // e.g. '구미 동락 에이스 파크골프 클럽'
  sportType?: SportMode;
  tournamentType?: TournamentType; // [NEW] 'CLUB_MATCH' (클럽대항전) | 'REGIONAL_OPEN' (시·도 공식대회) | 'CLUB_INTERNAL' (클럽 월례회)
  tournamentFormat?: 'SINGLE' | 'PRELIM_FINAL'; // [NEW] 단판 vs 대규모 예선·본선
  prelimRoundCount?: 1 | 2; // [NEW] 예선 차수 (1: 1차 예선->결선 / 2: 1차->2차->결선)
  advanceMode?: 'PER_SLOT' | 'OVERALL'; // [NEW] 조별 상위 N명 vs 전체 상위 N명
  prelimSlotCount?: number; // [NEW] 예선 조 수 (예: 2, 4, 6, 8)
  advanceTopN?: number; // [NEW] 1차 예선 진출 인원 (예: 4, 8, 16)
  prelim2AdvanceTopN?: number; // [NEW] 2차 예선 -> 결선 진출 인원
  timelineStage?: 'CREATED' | 'GROUPED' | 'PRELIM_1' | 'PRELIM_2' | 'FINAL' | 'ARCHIVED';
  participatingClubs?: { clubId: string; clubName: string }[]; // [NEW] 대항전 참가 클럽들
  matchTeamCount?: number; // [NEW] 대항전 참가 팀 수 (예: 2개팀, 3개팀, 4개팀)
  playersPerTeam?: number; // [NEW] 클럽당 출전 엔트리 인원 (예: 16명, 12명)
  matchInviteType?: 'DIRECT_CHALLENGE' | 'OPEN_CHALLENGE'; // [NEW] 지정 클럽 지목 도전장 vs 전국 공개 챌린지
  regionScope?: string; // [NEW] 예: '구미시', '대구광역시', '경상북도'
  title: string;       // e.g. '구미 동락클럽 9월 정기 월례회'
  courseId: string;
  courseName: string;
  hostName: string;    // 총무/개설자 (e.g. '김총무')
  selectedCourseLetters: string[]; // ['A', 'B']
  totalHoles: number;  // 18
  targetTotalPlayers?: number; // 예상 정원 (자유 인원 시 선택 사항)
  recruitPolicy?: 'OPEN_ALL' | 'FIXED_QUOTA'; // 정원 무제한 자유 모집 vs 정원 제한 선착순
  entryFee?: number;   // [NEW] 1인 참가비 (예: 10000원, 0이면 무료)
  bankAccount?: string; // [NEW] 총무 입금 계좌 안내 (예: '농협 352-1234-5678-93 홍길동')
  startMode?: 'SEQUENTIAL' | 'SHOTGUN'; // [NEW] 'SEQUENTIAL' (1번홀 순차 출발) | 'SHOTGUN' (전 홀 동시 분산 출발)
  gameMode?: 'STROKE' | 'NEW_PERIO' | 'FOURSOME' | 'SCRAMBLE' | 'STABLEFORD' | 'CASUAL'; // [NEW] 경기 방식
  gameModeTitle?: string; // [NEW] 경기 방식 표기명 (예: '신페리오 방식 (핸디캡 적용)')
  gameRuleNotes?: string; // [NEW] 대회 요강 및 로컬 룰 공시 (예: 'OB 시 2벌타 특설티, 컨시드 1클럽 샤프트')
  nearPinHole?: number; // [NEW] 니어핀 지정 홀 번호 (선택)
  longestHole?: number; // [NEW] 롱기스트 지정 홀 번호 (선택)
  tieRule?: TournamentTieRule; // [NEW] 대한파크골프협회 및 클럽 표준 백카운트 & 예외 규정
  playoffResolution?: PlayoffResolution | null; // [NEW] 1위 동타 연장전(서든데스/니어핀) 수동 확정 결과
  awardConfig?: AwardRuleConfig; // [NEW] 시상 룰 및 행운상 추첨 커스텀 설정
  // 🔒 [NEW] 신페리오 공정성 SHA-256 암호학적 봉인 필드
  hiddenHolesHash?: string; // 사전에 공시되는 위변조 방지 SHA-256 해시값 (예: 'e3b0c442...')
  sealedSecret?: string;    // 비밀 난수 Salt + 무작위 홀 목록이 봉인된 암호 토큰
  isUnsealed?: boolean;     // 대회 공식 종료 시점 자물쇠 해제 여부 (true = 투명 공개됨)
  unsealedHoles?: number[]; // 전격 공개된 숨은 홀 번호 목록 (예: [2, 5, 8, 11, 14, 17])
  groups: ClubGroup[];
  waitingPool?: ClubPlayer[]; // 참가 신청 대기 명단 (조 편성 전)
  groupingMethod?: 'RANDOM' | 'BALANCED_GENDER' | 'BALANCED_TIER' | 'KEEP_LEADERS' | 'ASSIGN_LEADERS' | 'PARTIAL_ASSIGN' | 'MANUAL';
  groupingStatus?: 'WAITING' | 'PREVIEW' | 'CONFIRMED'; // [1단계: WAITING / 2단계: PREVIEW / 3단계: CONFIRMED]
  groupingConfirmed?: boolean; // 조 편성 최종 확정 및 전송 여부
  isAnnounced?: boolean; // [NEW] 대회 공식 공지 및 회원 초대장 발송 여부 (false = 총무 공지 준비 중 / 회원 초대 대기)
  eventDate?: string;    // 시합 날짜 (YYYY-MM-DD, 경과 시 자동 마감)
  recruitDeadline?: string; // 공고·접수 마감일 (YYYY-MM-DD)
  status: 'RECRUITING' | 'GROUPED' | 'PLAYING' | 'FINISHED';
  createdAt: string;
}

// 🎁 시상 룰 & 행운상 추첨 인터페이스
export interface LuckyDrawWinner {
  id: string;
  name: string;
  groupNumber?: number;
  prizeName: string;
  drawnAt: string;
}

export type SpecialAwardType = 'PAR_MASTER' | 'DUCK_22' | 'LUCKY_7' | 'LAST_PLACE' | 'NEAR_MISS' | 'HOLE_IN_ONE';

export interface AwardRuleConfig {
  winnerGraceMonths?: number; // 0 = 미적용, 1 = 직전 1회 우승자 제외, 2 = 최근 2회, 3 = 최근 3개월
  lastWinnerNames?: string[]; // 직전 우승자 명단 (예: ['박찬호'])
  enableLuckyDraw?: boolean;  // 행운상 추첨기 활성화 여부
  luckyDrawWinners?: LuckyDrawWinner[]; // 현장 추첨 당첨자 명단
  enableSpecialAwards?: boolean; // 이색 특별상 활성화 여부
  specialAwardsSelected?: SpecialAwardType[]; // 선택된 특별상 목록
}

export interface SpecialAwardWinner {
  type: SpecialAwardType;
  title: string;
  badge: string;
  winnerName: string;
  groupNumber?: number;
  description?: string;
  detailText?: string;
  holeNumber?: number;
  valueInfo?: string; // e.g. "파(Par) 14개 달성", "22위 (72타)"
}

// 1. 클럽 커뮤니티 정보
export interface ClubMember {
  id: string;
  name: string;
  role: 'PRESIDENT' | 'VICE_PRESIDENT' | 'MANAGER' | 'ASSISTANT_MANAGER' | 'AUDITOR' | 'DIRECTOR' | 'CAPTAIN' | 'MEMBER' | string; // 회장 / 부회장 / 총무 / 총무보조 / 감사 / 이사 / 경기위원장 / 회원 / 맞춤직책
  customRoleName?: string; // [NEW] 맞춤 직책명 직접 수정 (예: '수석부회장', '여성부회장', '고문' 등)
  hasAssistantManagerPermission?: boolean; // [NEW] 총무 보조 권한 허용 여부 (인원 제한 없이 다수 지정 가능)
  avgStrokes?: number;
  roundsPlayed?: number;
  joinedAt: string;
  phone?: string;
  duesPaid?: boolean; // [NEW] 연회비 납부 여부 (완납 / 미납)
  duesPaidAt?: string; // [NEW] 연회비 납부 일자 (예: 2026-09-19)
  duesAmount?: number; // [NEW] 납부 금액 (예: 50000)
  duesNotes?: string; // [NEW] 납부 방식 / 메모 (예: '계좌 입금', '현금 수납')
  duesByPeriod?: Record<string, { paid: boolean; amount: number }>; // [NEW] 기간별('ANNUAL' 또는 '2026-12' 등 월별) 납부 여부 + 납부 금액
  memberCode?: string; // [NEW] 7자리 고유 회원번호 (e.g. 'PKY-7788')
  diamondTier?: string; // [NEW] 컬러 다이아몬드 티어 코드 (e.g. 'GOLDEN_HALL', 'BLUE_DIA')
  totalCompleted9Holes?: number; // [NEW] 누적 9홀 완주 횟수
  scorePrivacy?: ScorePrivacyLevel; // [NEW] 점수 공개 범위 ('PUBLIC' | 'TOTAL_ONLY' | 'PRIVATE')
  isOfflineMember?: boolean; // [NEW] 오프라인(수기) 등록 회원 여부
  rosterStatus?: 'PROVISIONAL' | 'CONFIRMED'; // [NEW] 가등록(전화번호 미입력) vs 최종 확정(전화번호 등록 완료)
  gender?: 'M' | 'F'; // [NEW] 남/여 구분
  birthDate?: string; // [NEW] 생년월일 (예: '1958-03-15') — 연장자 우선 판정 및 시니어부 구분용
  isSeniorOverride?: boolean; // [NEW] 시니어부 수동 지정 여부
}

// 🔐 탈퇴 회원 비밀 보관소 (영구 보존 & 복귀 시 원상 회복)
export interface ArchivedClubMember {
  id: string;
  name: string;
  roleAtLeave: string;
  customRoleNameAtLeave?: string;
  joinedAt: string; // 최초 가입 일자 (복귀 시 원상 복구)
  leftAt: string;   // 탈퇴 일자
  phone?: string;
  pastTournamentsCount: number; // 과거 출전했던 대회 수
  pastAwards: string[];         // 과거 수상 내역 (예: "9월 월례회 메달리스트")
  bestScore?: number;           // 클럽 내 최저 타수
  secretHash?: string;          // 탈퇴자 비밀 암호화 태그
}

// 📜 클럽 영구 연대기 (대회 실록 & 명예의 전당)
export interface ClubChronicleTournament {
  id: string; // 대회 고유 ID
  roomId?: string; // 원본 대회방 ID
  clubId: string;
  clubName: string;
  title: string; // 예: 구미 동락클럽 9월 정기 월례회
  sportType?: SportMode;
  heldAt: string; // 일자 (예: 2026-09-18)
  courseId: string;
  courseName: string;
  totalHoles: number;
  gameMode?: string;
  totalParticipants: number;
  // 명예의 전당 (우승자 / 준우승자 / 신페리오 우승 / 메달리스트)
  winnerName: string;
  winnerScore: number;
  runnerUpName?: string;
  runnerUpScore?: number;
  thirdPlaceName?: string;
  thirdPlaceScore?: number;
  medalistName?: string;
  medalistScore?: number;
  longestName?: string;
  longestDistance?: string;
  nearPinName?: string;
  nearPinDistance?: string;
  groupPhotoUrl?: string; // [3단계] 워터마크 각인 단체 기념사진
  awardCardUrl?: string; // [3단계] 1080p 공식 시상식 카드 URL
  scorecardPhotos?: { groupNumber: string; imageUrl: string }[]; // [NEW] 조별 종이 스코어카드 원본 보관
  eventPhotos?: { id: string; url: string; caption?: string }[]; // [NEW] 행사 현장 사진 다중 첨부 (매거진 리포트용)
  accountingItems?: { id: string; type: 'INCOME' | 'EXPENSE'; title: string; amount: number; memo?: string }[]; // [NEW] 행사 전용 수입/지출 회계 내역
  magazineStory?: string; // [NEW] 매거진 리포트용 행사 후기·스케치 본문
  quickScoreGroups?: any[]; // [NEW] 독립 채점 조별 원본 스냅샷 (연대기 재수정·보완용)
  quickScoreSettings?: {
    scoringMethod?: 'STROKE' | 'NEW_PERIO' | 'FOURSOME';
    recordStatus?: 'DRAFT' | 'CONFIRMED';
    lastStep?: 'REVIEW' | 'RANKING';
    lastActiveGroupIdx?: number;
    foursomeSubMode?: 'STROKE' | 'MATCH';
    foursomeSeniorTieBreak?: boolean;
    newPerioMode?: 'AUTO' | 'MANUAL';
    newPerioHiddenHoles?: Record<string, number[]>;
    divisionMode?: 'ALL' | 'GENDER' | 'SENIOR' | 'GENDER_SENIOR';
    seniorAgeThreshold?: number;
    useBackcount?: boolean;
    tieRule?: TournamentTieRule;
    playoffResolution?: PlayoffResolution | null;
    excludeGuestsFromAwards?: boolean;
    graceWinnerName?: string;
    selectedCourses?: string[];
  };
  // 특별상 및 행운상
  specialAwards?: SpecialAwardWinner[];
  luckyDrawWinners?: LuckyDrawWinner[];
  // 전체 순위 및 참가자별 기록 스냅샷
  rankings: {
    rank: number;
    playerId: string;
    playerName: string;
    groupNumber: number;
    totalStrokes: number;
    parDiff: number;
    handicap?: number;
    netScore?: number;
    isWinner?: boolean;
    isGuest?: boolean;
    gender?: 'M' | 'F';
    awards?: string[];
  }[];
  // 조별 성적 스냅샷
  groupResults?: {
    groupNumber: number;
    groupName: string;
    leaderName: string;
    avgScore: number;
    totalScore: number;
    playersCount: number;
  }[];
  notes?: string;
  gameFeeRecord?: {
    feePerPlayer: number;
    paidPlayerNames: string[];
    totalCollected: number;
    ledgerEntryId?: string;
    updatedAt: string;
  };
  rosterSynced?: boolean;
  archivedAt: string;
}

export type ClubRecruitStatus = 'RECRUITING' | 'CLOSED' | 'SCHEDULED' | 'ALWAYS';

export interface ParkGolfClub {
  id: string;
  name: string;              // 예: 동락 에이스 클럽
  region: string;            // 예: 경북 구미
  homeCourseId: string;      // 구미 동락 파크골프장
  homeCourseName: string;
  description: string;       // 소개글
  sportType?: SportMode;
  presidentName: string;     // 회장
  managerName: string;       // 총무
  contactPhone?: string;     // 문의 연락처
  memberCount: number;       // 회원 수
  members: ClubMember[];     // 소속 활성 회원 명부
  archivedMembers?: ArchivedClubMember[]; // [NEW] 탈퇴 회원 비밀 보관함 (복귀 시 원상 회복)
  removedMemberNames?: string[]; // [NEW] 명시적 삭제/탈퇴 처리된 이름 목록 (자동 재편입 방지)
  chronicles?: ClubChronicleTournament[]; // [NEW] 클럽 영구 대회 연대기 (실록)
  pendingMembers?: { id: string; name: string; phone?: string; requestedAt: string; message?: string; memberCode?: string; diamondTier?: string; totalCompleted9Holes?: number }[]; // 가입 승인 대기 명단
  isPublic: boolean;         // 공개 여부 (기본값 false: 비공개)
  publicRecruitConfirmed?: boolean; // 사용자가 '외부로 클럽 회원 모집 공개를 하시겠습니까?' 확인 팝업에서 명시적으로 승인했는지 여부
  badgeColor?: string;       // 뱃지 테마 색상
  isParkOnClub?: boolean;    // [NEW] 파키 앱 (PARKY APP) 공식 가입/제휴 클럽 여부 (최우선 상단 정렬 및 👑 배지 표출)
  recruitStatus?: ClubRecruitStatus; // [NEW] 단원(회원) 모집 상태 ('RECRUITING' | 'CLOSED' | 'SCHEDULED' | 'ALWAYS')
  recruitQuota?: number;             // [NEW] 모집 인원 (예: 5명, 10명)
  recruitTargetDate?: string;        // [NEW] 모집 예정 시기 (예: '2026년 10월 모집 예정')
  recruitNotes?: string;             // [NEW] 모집 요강 안내
  annualDuesAmount?: number;         // [NEW] 클럽 기준 연회비 금액 (기본값: 50,000원)
  joinFeeAmount?: number;            // [NEW] 클럽 입회비(가입비) 금액 (1회성, 기본값: 30,000원)
  defaultMonthlyDuesAmount?: number; // [NEW] 클럽 기준 월회비 금액 (기본값: 20,000원)
  duesPolicy?: {
    useJoinFee: boolean;             // 입회비 있음/없음 (기본 false)
    useAnnualDues: boolean;          // 연회비 있음/없음 (기본 true)
    useMonthlyDues: boolean;         // 월회비 있음/없음 (기본 false)
  };
  activeDuesPeriod?: string;         // [NEW] 현재 선택된 회비 수납 기준 ('ANNUAL' 또는 'YYYY-MM', 예: '2026-12')
  duesByRole?: { PRESIDENT: number; EXECUTIVE: number; MEMBER: number }; // [NEW] 직책별 차등 연회비
  specialDuesByRole?: {
    PRESIDENT?: number;
    VICE_PRESIDENT?: number;
    DIRECTOR?: number;
    MANAGER?: number;
    MEMBER?: number;
  }; // [NEW] 직책별 특별회비 기준 금액
  defaultGameEntryFee?: number; // [NEW] 기본 게임(정기전) 참가비 기준 금액
  accountingLedger?: ClubAccountingEntry[]; // [NEW] 클럽 회계 수입/지출 장부
  createdAt: string;
}

// 2. 번개 모임 (실시간 라운드 조인)
export interface FlashGathering {
  id: string;
  title: string;             // 예: 오늘 14:00 삼락 2명 급구!
  type: 'OPEN' | 'CLUB_ONLY';// 오픈 개인 번개 vs 클럽 전용 번개
  clubId?: string;           // 클럽 번개인 경우 클럽 ID
  clubName?: string;
  courseId: string;
  courseName: string;
  playDate: string;          // 2026-09-12
  playTime: string;          // 14:00
  targetCount: number;       // 총 정원 (4인 번개: 4명, 4인 이상 번개: 999명 무제한)
  lightningScope?: 'FOUR_PLAYERS' | 'MULTI_OPEN'; // [NEW] 'FOUR_PLAYERS' (4인 번개) vs 'MULTI_OPEN' (4인 이상 번개)
  currentParticipants: { id: string; name: string; joinedAt: string; phone?: string }[];
  waitingList?: { id: string; name: string; joinedAt: string; phone?: string; waitNumber: number }[]; // 정원 초과 시 대기 번호 명단
  hostName: string;          // 개설자
  notes?: string;
  status: 'RECRUITING' | 'FULL' | 'CLOSED';
  createdAt: string;
  expiresAt?: string;        // 자동 마감(취소) 일시 ISO
  expirePolicy?: '24H' | 'TODAY_END' | 'TEE_PLUS_2H' | '48H' | '72H';
}

export interface ClubLeaderboardTeam {
  rank: number;
  groupNumber: number;
  groupName: string;
  leaderName: string;
  playersCount: number;
  totalStrokes: number;
  avgStrokes: number;
  parDiff: number;
  holesCompleted: number;
}

export interface ClubLeaderboardIndividual {
  rank: number;
  displayRank?: string; // 공동 순위 시 'T1', 'T2', 단독 시 '1', '2'
  displayRankLabel?: string; // 한국어 라벨 'T1', '1위' 등
  playerId: string;
  playerName: string;
  groupNumber: number;
  totalStrokes: number;
  parDiff: number;
  holesCompleted: number;
  isLeader: boolean;
  handicap?: number; // [NEW] 신페리오 핸디캡
  netScore?: number; // [NEW] 핸디캡 적용 네트 스코어
  backCountScore?: number; // [NEW] 파크골프 공식 후반 9홀(10~18홀) 합산 타수
  tieBreakReason?: string; // [NEW] 표준 백카운트 판정 사유 배지 (예: 'D코스 27타 우세', 'B-8번홀 우세', '연장자 우세')
  tieBreakerReason?: string; // [하위 호환] 동타 판정 근거
  hasScoreTie?: boolean; // 동일 총타수 동타 그룹 여부
  isCoRanked?: boolean; // 최종 공동 순위(T1, T2 등) 여부
  isFirstPlaceTieGroup?: boolean; // 1위(최저타) 동타 그룹 소속 여부
  isPlayoffWinner?: boolean; // 1위 연장전(서든데스/니어핀) 수동 확정 우승자 여부
  decidingCourse?: string;
  decidingHole?: number;
  courses?: string[];
  courseSums?: Record<string, number>;
  fixedCourseHoles?: Record<string, number[]>;
  back6Sum?: number;
  back3Sum?: number;
  birthDate?: string;
  scorePrivacy?: ScorePrivacyLevel; // [NEW] 개인 점수 공개 범위
}

// 3. 클럽 가입 초청장 인터페이스
export interface ClubInvitation {
  id: string;
  clubId: string;
  clubName: string;
  homeCourseName: string;
  region: string;
  inviterName: string;
  targetUserName: string;
  message?: string;
  createdAt: string;
}
