'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSportMode } from '@/lib/sportMode';
import {
  ChevronLeft,
  Users,
  Award,
  Plus,
  Minus,
  Share2,
  Trophy,
  Calendar,
  Clock,
  MapPin,
  Sparkles,
  CheckCircle2,
  X,
  Flag,
  Search,
  Check,
  Settings,
  Trash2,
  Building2,
  Flame,
  ArrowRight,
  ShieldCheck,
  UserPlus,
  UserCheck,
  UserX,
  Copy,
  Lock,
  Edit3,
  Coins,
  Zap,
  Swords,
  Heart,
  Send,
  Play,
  Hand,
  ArrowLeftRight,
  LogOut,
  Mail,
  Bell,
  AlertTriangle,
  Camera,
  Image as ImageIcon,
  Loader2,
} from 'lucide-react';
import { ClubEventRoom, ClubGroup, ClubPlayer, ParkGolfClub, ClubMember, ClubChronicleTournament, FlashGathering, TournamentType, ClubInvitation, ClubRecruitStatus } from '@/types/club';
import { Course } from '@/types/parkon';
import { ClubStorage } from '@/lib/clubStorage';
import { ClubQuickScoringModal } from '@/components/ClubQuickScoringModal';
import { TournamentTieRuleAccordion } from '@/components/BackCountRuleAndModals';
import { DEFAULT_TIE_RULE, TournamentTieRule, computeAgeFromBirthDate, isSeniorPlayer } from '@/lib/backCountEngine';
import { ClubChronicleManageModal } from '@/components/ClubChronicleManageModal';
import { ClubMagazineTimelineModal } from '@/components/ClubMagazineTimelineModal';
import { ClubDuesEditorPanel, type DuesEditorTabType } from '@/components/ClubDuesEditorPanel';
import { ClubGameFeeModal } from '@/components/ClubGameFeeModal';
import { TournamentTimelineBar } from '@/components/TournamentTimelineBar';
import { CompanionStorage, Companionship, CompanionLightningRound } from '@/lib/companionStorage';
import { ParkOnStorage } from '@/lib/storage';
import { DEFAULT_COURSES } from '@/lib/defaultCourses';
import { getDefaultSelfName } from '@/lib/playerUtils';
import { useTranslation } from '@/lib/i18n/LanguageContext';
import { getCourseDualName } from '@/lib/courseLocalization';
import { calculateTier, getUserCompleted9Holes } from '@/lib/courseBlockTier';
import { DiamondTierBadge } from '@/components/DiamondTierBadge';
import { navigateBackOneStep, useBackHandler } from '@/lib/backNavigation';
import {
  findDuplicateChronicleMap,
  formatChronicleCourseTitle,
} from '@/lib/scorecardPhotoDedupe';
import {
  buildClubHallOfFameSummary,
  type HallOfFameGenderFilter,
  type HallOfFamePeriodFilter,
  type HallOfFameSortMode,
} from '@/lib/clubHallOfFame';

const COURSE_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'];

const TEE_TIME_OPTIONS = [
  '06:00', '06:30', '07:00', '07:30', '08:00', '08:30',
  '09:00', '09:30', '10:00', '10:30', '11:00', '11:30',
  '12:00', '12:30', '13:00', '13:30', '14:00', '14:30',
  '15:00', '15:30', '16:00', '16:30', '17:00', '17:30',
  '18:00', '18:30', '19:00',
];

function formatTeeTimeLabel(timeStr: string, isJapanese: boolean) {
  const parts = timeStr.split(':');
  const h = parseInt(parts[0] || '14', 10);
  const m = parts[1] || '00';
  const isPm = h >= 12;
  const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
  const h12Str = h12 < 10 ? `0${h12}` : `${h12}`;

  if (isJapanese) {
    return `${isPm ? '午後' : '午前'} ${h12Str}:${m}`;
  }
  return `${isPm ? '오후' : '오전'} ${h12Str}:${m}`;
}

function formatKoreanPlayTime(timeStr?: string, isJa = false, isEn = false): string {
  if (!timeStr) {
    if (isJa) return '午後 2時';
    if (isEn) return '2:00 PM';
    return '오후 2시';
  }
  const trimmed = timeStr.trim();
  const match = trimmed.match(/^(\d{1,2}):(\d{2})$/);
  if (match) {
    let hour = parseInt(match[1], 10);
    const min = parseInt(match[2], 10);
    const isPm = hour >= 12;
    if (hour > 12) hour -= 12;
    if (hour === 0) hour = 12;

    if (isJa) {
      const ampm = isPm ? '午後' : '午前';
      if (min === 0) return `${ampm} ${hour}時`;
      return `${ampm} ${hour}時 ${min}分`;
    }
    if (isEn) {
      const ampm = isPm ? 'PM' : 'AM';
      const minStr = min < 10 ? `0${min}` : `${min}`;
      return `${hour}:${minStr} ${ampm}`;
    }
    const ampm = isPm ? '오후' : '오전';
    if (min === 0) {
      return `${ampm} ${hour}시`;
    }
    return `${ampm} ${hour}시 ${min}분`;
  }
  return trimmed;
}

export default function ClubGatheringHomePage() {
  const router = useRouter();
  const { t, isJapanese, isEnglish } = useTranslation();

  // 3대 전문 허브 탭: 'CLUBS' (내 클럽 바로가기) | 'TOURNAMENTS' (새 대회 개설) | 'FLASH' (번개 모임 갖기)
  const [activeHubTab, setActiveHubTab] = useState<'CLUBS' | 'TOURNAMENTS' | 'FLASH'>('CLUBS');
  // 대회 개설 모달 호출 출처 ('HUB' | 'MANAGING_CLUB' | 'CLUB_GATHERING')
  const [createModalSource, setCreateModalSource] = useState<'HUB' | 'MANAGING_CLUB' | 'CLUB_GATHERING'>('HUB');

  type ClubViewSnapshot = {
    activeHubTab: 'CLUBS' | 'TOURNAMENTS' | 'FLASH';
    clubSubTab: 'SHORTCUT' | 'CREATE' | 'BROWSE';
    flashSubTab: '1CHON' | 'CLUB_ONLY';
    tournamentViewMode: 'CREATE' | 'LIVE_BOARD';
  };
  const [clubViewHistory, setClubViewHistory] = useState<ClubViewSnapshot[]>([]);
  const clubViewHistoryRef = useRef<ClubViewSnapshot[]>([]);
  clubViewHistoryRef.current = clubViewHistory;
  const popClubViewHistoryRef = useRef<() => void>(() => {});
  useBackHandler(clubViewHistory.length > 0, () => popClubViewHistoryRef.current());

  const currentViewRef = useRef<ClubViewSnapshot>({
    activeHubTab: 'CLUBS',
    clubSubTab: 'SHORTCUT',
    flashSubTab: '1CHON',
    tournamentViewMode: 'LIVE_BOARD',
  });


  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const params = new URLSearchParams(window.location.search);
        const tabParam = params.get('tab')?.toUpperCase();
        if (tabParam === 'TOURNAMENTS' || tabParam === 'FLASH' || tabParam === 'CLUBS') {
          setActiveHubTab(tabParam as any);
          localStorage.setItem('parkon_club_active_tab', tabParam);
        } else {
          const savedTab = localStorage.getItem('parkon_club_active_tab');
          if (savedTab === 'TOURNAMENTS' || savedTab === 'FLASH' || savedTab === 'CLUBS') {
            setActiveHubTab(savedTab as any);
          }
        }
      } catch (e) {
        // ignore
      }
    }
  }, []);

  // 전국 구장 목록 & 구장 검색 모달 상태
  const [allCourses, setAllCourses] = useState<Course[]>(DEFAULT_COURSES);
  const [showCourseSearchModal, setShowCourseSearchModal] = useState(false);
  const [courseSearchTerm, setCourseSearchTerm] = useState('');
  const [courseRegionFilter, setCourseRegionFilter] = useState('전체');
  const [tempSelectedCourseId, setTempSelectedCourseId] = useState<string | null>(null);
  const [courseSearchTarget, setCourseSearchTarget] = useState<'TOURNAMENT' | '1CHON' | 'CLUB_FLASH' | 'NEW_CLUB'>('TOURNAMENT');

  // 안내 토스트 메시지
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // ========================================================
  // 1. [내 클럽 관리] 상태
  // ========================================================
  const [clubs, setClubs] = useState<ParkGolfClub[]>([]);
  const [sportMode] = useSportMode();
  const [newClubSportType, setNewClubSportType] = useState<'PARK' | 'GOLF'>('PARK');

  useEffect(() => {
    setNewClubSportType(sportMode);
  }, [sportMode]);
  const [myClubIds, setMyClubIds] = useState<string[]>([]);
  const [showCreateClubModal, setShowCreateClubModal] = useState(false);
  const [showClubBrowseModal, setShowClubBrowseModal] = useState(false);
  const [selectedClubDetail, setSelectedClubDetail] = useState<ParkGolfClub | null>(null);
  useBackHandler(Boolean(selectedClubDetail), () => setSelectedClubDetail(null));
  const [clubInvitations, setClubInvitations] = useState<ClubInvitation[]>([]);

  // 클럽 환경 설정(톱니바퀴) 모달 및 안전 탈퇴/삭제 2중 확인 모달 상태
  const [clubSettingModal, setClubSettingModal] = useState<ParkGolfClub | null>(null);
  const [confirmPublicRecruitClub, setConfirmPublicRecruitClub] = useState<ParkGolfClub | null>(null);
  useBackHandler(Boolean(confirmPublicRecruitClub), () => setConfirmPublicRecruitClub(null));
  // [NEW] 클럽원 전용 번개 방장 직접 인원 추가/제외/삭제 관리 모달 (LIFO 뒤로가기 연동)
  const [flashManageModal, setFlashManageModal] = useState<FlashGathering | null>(null);
  const [flashAddGuestName, setFlashAddGuestName] = useState('');
  const [flashSelectedClubMemberNames, setFlashSelectedClubMemberNames] = useState<string[]>([]);
  const [flashMemberSearch, setFlashMemberSearch] = useState('');
  useBackHandler(Boolean(flashManageModal), () => setFlashManageModal(null));
  const [confirmDeleteFlash, setConfirmDeleteFlash] = useState<FlashGathering | null>(null);
  useBackHandler(Boolean(confirmDeleteFlash), () => setConfirmDeleteFlash(null));
  const [isEditingClubInfo, setIsEditingClubInfo] = useState<boolean>(false);
  const [editClubName, setEditClubName] = useState<string>('');
  const [editClubRegion, setEditClubRegion] = useState<string>('');
  const [editClubHomeCourseId, setEditClubHomeCourseId] = useState<string>('');
  const [editClubHomeCourseName, setEditClubHomeCourseName] = useState<string>('');
  const [editClubContactPhone, setEditClubContactPhone] = useState<string>('');
  const [editClubDescription, setEditClubDescription] = useState<string>('');
  const [showClubEditCourseSearchModal, setShowClubEditCourseSearchModal] = useState<boolean>(false);
  const [clubEditCourseQuery, setClubEditCourseQuery] = useState<string>('');
  useBackHandler(Boolean(clubSettingModal), () => {
    setClubSettingModal(null);
    setIsEditingClubInfo(false);
    setShowClubEditCourseSearchModal(false);
  });
  useBackHandler(showClubEditCourseSearchModal, () => setShowClubEditCourseSearchModal(false));
  const [confirmLeaveTarget, setConfirmLeaveTarget] = useState<ParkGolfClub | null>(null);
  const [confirmDeleteClubTarget, setConfirmDeleteClubTarget] = useState<ParkGolfClub | null>(null);
  const [memberRemoveTarget, setMemberRemoveTarget] = useState<{ clubId: string; clubName: string; memberId: string; memberName: string } | null>(null);
  const [detailAddMemberModalOpen, setDetailAddMemberModalOpen] = useState<boolean>(false);
  const [detailNewMemberName, setDetailNewMemberName] = useState<string>('');
  const [detailNewMemberGender, setDetailNewMemberGender] = useState<'M' | 'F'>('M');
  const [detailNewMemberSenior, setDetailNewMemberSenior] = useState<boolean>(false);
  const [detailNewMemberRole, setDetailNewMemberRole] = useState<'MEMBER' | 'MANAGER' | 'PRESIDENT'>('MEMBER');
  useBackHandler(Boolean(confirmLeaveTarget), () => setConfirmLeaveTarget(null));
  useBackHandler(Boolean(confirmDeleteClubTarget), () => setConfirmDeleteClubTarget(null));
  useBackHandler(Boolean(memberRemoveTarget), () => setMemberRemoveTarget(null));
  useBackHandler(Boolean(detailAddMemberModalOpen), () => setDetailAddMemberModalOpen(false));
  const [clubNoticeAlertEnabled, setClubNoticeAlertEnabled] = useState<boolean>(true);
  const [clubRealtimeSyncEnabled, setClubRealtimeSyncEnabled] = useState<boolean>(true);
  useEffect(() => {
    try {
      const savedNotice = localStorage.getItem('parkon_club_notice_alert_v1');
      if (savedNotice === 'false') setClubNoticeAlertEnabled(false);
      const savedSync = localStorage.getItem('parkon_club_realtime_sync_v1');
      if (savedSync === 'false') setClubRealtimeSyncEnabled(false);
    } catch {}
  }, []);


  // [NEW] 클럽 모임(정기전 / 번개) 개최 선택 모달 상태
  const [clubGatheringModal, setClubGatheringModal] = useState<ParkGolfClub | null>(null);
  useBackHandler(Boolean(clubGatheringModal), () => setClubGatheringModal(null));
  // 📸 [대표님 지시] 공고 없이 바로 쓰는 독립형 스코어카드 사진 판독 · 전통 스트로크 빠른 등수 계산기
  const [quickScoringClub, setQuickScoringClub] = useState<ParkGolfClub | null>(null);
  const [editingChronicle, setEditingChronicle] = useState<ClubChronicleTournament | null>(null);
  const [managingChronicleCtx, setManagingChronicleCtx] = useState<{ club: ParkGolfClub; chronicle: ClubChronicleTournament; initialTab?: 'EDIT' | 'MAGAZINE' | 'DELETE' } | null>(null);
  const [magazineTimelineClub, setMagazineTimelineClub] = useState<ParkGolfClub | null>(null);
  const [phoneConfirmTargetId, setPhoneConfirmTargetId] = useState<string | null>(null);
  const [phoneConfirmInput, setPhoneConfirmInput] = useState<string>('');

  // 클럽 3대 서브 탭 상태: 'SHORTCUT' (클럽 바로가기) | 'CREATE' (새 클럽 창단하기) | 'BROWSE' (클럽 찾아보기 가입)
  const [clubSubTab, setClubSubTab] = useState<'SHORTCUT' | 'CREATE' | 'BROWSE'>('SHORTCUT');
  const [clubBrowseSearch, setClubBrowseSearch] = useState('');
  const [browseConfirmedSearch, setBrowseConfirmedSearch] = useState('');
  // [NEW] 단원(회원) 모집 중인 클럽만 보기 필터
  const [onlyRecruitingFilter, setOnlyRecruitingFilter] = useState(false);

  const [managingClub, setManagingClub] = useState<ParkGolfClub | null>(null);
  useBackHandler(Boolean(managingClub), () => setManagingClub(null));
  const [managingClubTab, setManagingClubTab] = useState<'INVITE' | 'PENDING' | 'MEMBERS' | 'DUES' | 'CHRONICLE'>('MEMBERS');
  // [NEW] 오프라인(수기) 회원 등록 팝업 및 요약 필터 펼침 상태
  const [showOfflineMemberForm, setShowOfflineMemberForm] = useState(false);
  const [offlineAddTab, setOfflineAddTab] = useState<'QUICK' | 'DETAIL'>('QUICK');
  const [offlineQuickRows, setOfflineQuickRows] = useState<Array<{ id: string; name: string; phone: string }>>([
    { id: 'q-1', name: '', phone: '' },
    { id: 'q-2', name: '', phone: '' },
  ]);
  const [offlineMemberSenior, setOfflineMemberSenior] = useState(false);
  useBackHandler(Boolean(showOfflineMemberForm), () => {
    setShowOfflineMemberForm(false);
  });
  // [NEW] 이미지 분석 기반 회원 일괄 추가 모달 (LIFO 뒤로가기 연동)
  const [memberImageOcrModal, setMemberImageOcrModal] = useState<{
    clubId: string;
    clubName: string;
    previewUrl: string | null;
    analyzing: boolean;
    error: string | null;
    rows: Array<{
      id: string;
      selected: boolean;
      name: string;
      phone: string;
      birthDate: string;
      gender: 'M' | 'F' | '';
      role: string;
    }>;
  } | null>(null);
  useBackHandler(Boolean(memberImageOcrModal), () => setMemberImageOcrModal(null));
  const memberOcrCameraInputRef = React.useRef<HTMLInputElement | null>(null);
  const memberOcrGalleryInputRef = React.useRef<HTMLInputElement | null>(null);

  const handleAnalyzeMemberRosterImage = async (file: File, club: ParkGolfClub) => {
    const compressRosterImage = (srcFile: File): Promise<string> =>
      new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('이미지 파일을 읽을 수 없습니다.'));
        reader.onload = () => {
          const img = new window.Image();
          img.onerror = () => reject(new Error('이미지를 불러올 수 없습니다.'));
          img.onload = () => {
            const maxDim = 1400;
            let w = img.naturalWidth || img.width;
            let h = img.naturalHeight || img.height;
            if (w > maxDim || h > maxDim) {
              const ratio = Math.min(maxDim / w, maxDim / h);
              w = Math.round(w * ratio);
              h = Math.round(h * ratio);
            }
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              resolve(String(reader.result || ''));
              return;
            }
            ctx.drawImage(img, 0, 0, w, h);
            resolve(canvas.toDataURL('image/jpeg', 0.85));
          };
          img.src = String(reader.result || '');
        };
        reader.readAsDataURL(srcFile);
      });

    try {
      const dataUrl = await compressRosterImage(file);
      setMemberImageOcrModal({
        clubId: club.id,
        clubName: club.name,
        previewUrl: dataUrl,
        analyzing: true,
        error: null,
        rows: [],
      });

      const res = await fetch('/api/club/members-ocr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: dataUrl, clubName: club.name }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setMemberImageOcrModal((prev) =>
          prev
            ? {
                ...prev,
                analyzing: false,
                error: data?.error || '회원 명단 이미지를 분석하지 못했습니다.',
              }
            : null
        );
        return;
      }
      const extracted = Array.isArray(data.members) ? data.members : [];
      if (extracted.length === 0) {
        setMemberImageOcrModal((prev) =>
          prev
            ? {
                ...prev,
                analyzing: false,
                error: '이미지에서 회원 이름이나 명단을 찾지 못했습니다. 더 선명한 사진으로 다시 시도해 주세요.',
              }
            : null
        );
        return;
      }
      setMemberImageOcrModal((prev) =>
        prev
          ? {
              ...prev,
              analyzing: false,
              error: null,
              rows: extracted.map((m: any, idx: number) => ({
                id: `ocr-${Date.now()}-${idx}`,
                selected: true,
                name: String(m.name || '').trim(),
                phone: String(m.phone || '').trim(),
                birthDate: String(m.birthDate || '').trim(),
                gender: m.gender === 'F' ? 'F' : m.gender === 'M' ? 'M' : '',
                role: String(m.role || 'MEMBER'),
              })),
            }
          : null
      );
    } catch (err: any) {
      setMemberImageOcrModal((prev) =>
        prev
          ? {
              ...prev,
              analyzing: false,
              error: err?.message || '이미지 처리 중 오류가 발생했습니다.',
            }
          : null
      );
    }
  };
  const [showMemberFilterBreakdown, setShowMemberFilterBreakdown] = useState(false);
  const [memberQuickFieldModal, setMemberQuickFieldModal] = useState<{
    clubId: string;
    memberId: string;
    memberName: string;
    phone: string;
    birthDate: string;
    focus: 'NAME' | 'PHONE' | 'BIRTH';
  } | null>(null);
  useBackHandler(Boolean(memberQuickFieldModal), () => setMemberQuickFieldModal(null));
  const [memberManageModal, setMemberManageModal] = useState<{
    clubId: string;
    clubName: string;
    memberId: string;
    originalName: string;
    memberName: string;
    phone: string;
    birthDate: string;
    gender: 'M' | 'F';
    isSenior: boolean;
    role: string;
    customRoleName: string;
    hasActingManagerPermission: boolean;
    canRemove: boolean;
    duesPeriodKey: string;
    duesPaid: boolean;
    duesAmount: string;
    duesDraft: Record<string, { paid: boolean; amount: number }>;
  } | null>(null);
  useBackHandler(Boolean(memberManageModal), () => setMemberManageModal(null));
  const [customRoleAddModalOpen, setCustomRoleAddModalOpen] = useState<boolean>(false);
  const [customRoleAddInput, setCustomRoleAddInput] = useState<string>('');
  const [clubCustomRolePresets, setClubCustomRolePresets] = useState<string[]>([]);
  useBackHandler(customRoleAddModalOpen, () => setCustomRoleAddModalOpen(false));
  useEffect(() => {
    const clubId = memberManageModal?.clubId;
    if (!clubId) {
      setCustomRoleAddModalOpen(false);
      return;
    }
    const builtInLabels = new Set([
      '일반회원',
      '회장',
      '총무',
      '회장겸총무',
      '회장 겸 총무',
      '부회장',
      '감사',
      '이사',
      '경기위원장',
    ]);
    try {
      const raw = localStorage.getItem(`parkon_club_custom_roles_${clubId}`);
      const stored: string[] = raw ? (Array.isArray(JSON.parse(raw)) ? JSON.parse(raw) : []) : [];
      const targetClub = clubs.find((c) => c.id === clubId);
      const memberCustoms = (targetClub?.members || [])
        .map((m) => (m.customRoleName || '').trim())
        .filter((r) => Boolean(r) && !builtInLabels.has(r));
      const merged = Array.from(
        new Set([...stored.map((s) => String(s || '').trim()).filter(Boolean), ...memberCustoms])
      ).filter((r) => !builtInLabels.has(r));
      setClubCustomRolePresets(merged);
    } catch {
      setClubCustomRolePresets([]);
    }
  }, [memberManageModal?.clubId, clubs]);
  const [memberDuesModal, setMemberDuesModal] = useState<{
    clubId: string;
    clubName: string;
    memberId: string;
    memberName: string;
    memberRole: string;
    memberCustomRoleName: string;
    roleBadgeText: string;
    periodKey: string;
    initialTab?: DuesEditorTabType;
    paid: boolean;
    amount: string;
    duesDraft: Record<string, { paid: boolean; amount: number }>;
  } | null>(null);
  useBackHandler(Boolean(memberDuesModal), () => setMemberDuesModal(null));
  const [duesConfigModal, setDuesConfigModal] = useState<{
    clubId: string;
    clubName: string;
    useJoinFee: boolean;
    useAnnualDues: boolean;
    useMonthlyDues: boolean;
    joinFeeAmount: string;
    annualDuesAmount: string;
    defaultMonthlyDuesAmount: string;
    defaultGameEntryFee: string;
    specialPresident: string;
    specialVicePresident: string;
    specialDirector: string;
    specialManager: string;
    specialMember: string;
  } | null>(null);
  useBackHandler(Boolean(duesConfigModal), () => setDuesConfigModal(null));
  const [gameFeeModalCtx, setGameFeeModalCtx] = useState<{
    club: ParkGolfClub;
    gameId: string;
    gameTitle: string;
    gameDate: string;
    playerNames: string[];
    initialFeePerPlayer?: number;
    initialPaidNames?: string[];
  } | null>(null);
  const [accountingEntryModal, setAccountingEntryModal] = useState<{
    clubId: string;
    clubName: string;
    mode: 'INCOME' | 'EXPENSE';
    entryType: 'INCOME_SPONSOR' | 'INCOME_ENTRY_FEE' | 'INCOME_DUES' | 'EXPENSE';
    categoryLabel: string;
    date: string;
    title: string;
    amount: string;
    notes: string;
  } | null>(null);
  useBackHandler(Boolean(accountingEntryModal), () => setAccountingEntryModal(null));
  const [accountingLedgerFilter, setAccountingLedgerFilter] = useState<'ALL' | 'INCOME' | 'EXPENSE'>('ALL');
  const [offlineMemberName, setOfflineMemberName] = useState('');
  const [offlineMemberPhone, setOfflineMemberPhone] = useState('');
  const [offlineMemberBirthDate, setOfflineMemberBirthDate] = useState('');
  const [offlineMemberGender, setOfflineMemberGender] = useState<'M' | 'F'>('M');
  const [offlineMemberRole, setOfflineMemberRole] = useState<'PRESIDENT' | 'VICE_PRESIDENT' | 'MANAGER' | 'AUDITOR' | 'ADVISOR' | 'MEMBER'>('MEMBER');
  const [offlineBulkText, setOfflineBulkText] = useState('');
  // [NEW] 회원 생년월일/성별/시니어부 인라인 편집 상태
  const [birthEditTargetId, setBirthEditTargetId] = useState<string | null>(null);
  const [birthEditInput, setBirthEditInput] = useState<string>('');
  const [genderEditInput, setGenderEditInput] = useState<'M' | 'F'>('M');
  const [seniorOverrideInput, setSeniorOverrideInput] = useState<'AUTO' | 'SENIOR' | 'GENERAL'>('AUTO');
  // [NEW] 클럽 연대기 과거 기록 수기 추가 상태
  const [showPastChronicleForm, setShowPastChronicleForm] = useState(false);
  const [pastChronicleTitle, setPastChronicleTitle] = useState('');
  const [pastChronicleDate, setPastChronicleDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [pastChronicleCategory, setPastChronicleCategory] = useState<'TOURNAMENT' | 'MONTHLY' | 'INTERCLUB' | 'HOLE_IN_ONE' | 'MILESTONE'>('MILESTONE');
  const [pastChronicleDesc, setPastChronicleDesc] = useState('');
  const [pastChroniclePlayers, setPastChroniclePlayers] = useState('');
  // [NEW] 총무 슈퍼 툴킷 상황별 카톡 공지 생성기 탭 상태
  const [kakaoNoticeType, setKakaoNoticeType] = useState<'RECRUIT' | 'DUES' | 'GROUPING' | 'RESULT'>('RECRUIT');
  const [roleModalMember, setRoleModalMember] = useState<{
    memberId: string;
    memberName: string;
    currentRole: string;
    customRoleName?: string;
    hasAssistantManagerPermission?: boolean;
  } | null>(null);
  useBackHandler(Boolean(roleModalMember), () => {
    setRoleModalMember(null);
    setCustomRoleInput('');
  });
  const [customRoleInput, setCustomRoleInput] = useState('');
  // [NEW] 50인 이상 대규모 클럽 회원 검색 및 직책 · 시니어부 필터 상태
  const [memberSearchTerm, setMemberSearchTerm] = useState('');
  const [memberRoleFilter, setMemberRoleFilter] = useState<'ALL' | 'EXECUTIVE' | 'MEMBER' | 'UNCONFIRMED_PHONE' | 'SENIOR'>('ALL');
  const [memberSeniorAgeThreshold, setMemberSeniorAgeThreshold] = useState<number>(65);
  const [duesFilter, setDuesFilter] = useState<'ALL' | 'PAID' | 'UNPAID'>('ALL');
  const [clubMatchModal, setClubMatchModal] = useState<ParkGolfClub | null>(null);
  useBackHandler(Boolean(clubMatchModal), () => setClubMatchModal(null));
  const [editRecruitStatus, setEditRecruitStatus] = useState<ClubRecruitStatus>('CLOSED');
  const [editRecruitQuota, setEditRecruitQuota] = useState<number>(5);
  const [editRecruitDate, setEditRecruitDate] = useState<string>('');
  const [editRecruitNotes, setEditRecruitNotes] = useState<string>('');
  const [showArchivedMembers, setShowArchivedMembers] = useState<boolean>(false);
  const [expandedChronicleId, setExpandedChronicleId] = useState<string | null>(null);
  const [clubDetailTab, setClubDetailTab] = useState<'MEMBERS' | 'HALL_OF_FAME' | 'CHRONICLE'>('CHRONICLE');
  const [hofSortMode, setHofSortMode] = useState<HallOfFameSortMode>('AVG_SCORE');
  const [hofPeriodFilter, setHofPeriodFilter] = useState<HallOfFamePeriodFilter>('ALL');
  const [hofGenderFilter, setHofGenderFilter] = useState<HallOfFameGenderFilter>('ALL');
  const [chronicleSearchTerm, setChronicleSearchTerm] = useState('');
  const [collapsedMonths, setCollapsedMonths] = useState<Record<string, boolean>>({});

  // 클럽 대항전 개설 및 대표 선수 선발 상태
  const [matchOpponentClubId, setMatchOpponentClubId] = useState<string>('OPEN');
  const [matchPlayerQuota, setMatchPlayerQuota] = useState<number>(16);
  const [matchSelectedMemberIds, setMatchSelectedMemberIds] = useState<string[]>([]);

  // 클럽 가입 신청 모달 상태
  const [applyingClub, setApplyingClub] = useState<ParkGolfClub | null>(null);
  const [applicantName, setApplicantName] = useState('');
  const [applicantPhone, setApplicantPhone] = useState('');
  const [applicantMessage, setApplicantMessage] = useState('');

  // 새 클럽 창단 폼 상태
  const [newClubName, setNewClubName] = useState('');
  const [newClubRegion, setNewClubRegion] = useState('');
  const [newClubHomeCourseId, setNewClubHomeCourseId] = useState('course-gumi-dongrak');
  const [newClubDesc, setNewClubDesc] = useState('');
  const [newClubPresident, setNewClubPresident] = useState('');
  const [newClubManager, setNewClubManager] = useState('');
  const [newClubPhone, setNewClubPhone] = useState('');

  // ========================================================
  // 2. [새 대회 개설 & 실시간 전광판] 상태
  // ========================================================
  const [rooms, setRooms] = useState<ClubEventRoom[]>([]);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [eventDate, setEventDate] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const [recruitDeadline, setRecruitDeadline] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const [tournamentFormat, setTournamentFormat] = useState<'SINGLE' | 'PRELIM_FINAL'>('SINGLE');
  const [prelimRoundCount, setPrelimRoundCount] = useState<1 | 2>(1);
  const [advanceMode, setAdvanceMode] = useState<'PER_SLOT' | 'OVERALL'>('PER_SLOT');
  const [prelimSlotCount, setPrelimSlotCount] = useState<number>(2);
  const [advanceTopN, setAdvanceTopN] = useState<number>(4);
  const [prelim2AdvanceTopN, setPrelim2AdvanceTopN] = useState<number>(8);
  const [justCreatedId, setJustCreatedId] = useState<string | null>(null);
  const [createdSuccessRoom, setCreatedSuccessRoom] = useState<ClubEventRoom | null>(null);
  const [copiedSuccessInvite, setCopiedSuccessInvite] = useState<boolean>(false);
  const [tournamentViewMode, setTournamentViewMode] = useState<'CREATE' | 'LIVE_BOARD'>('LIVE_BOARD');

  // 대회 성격 및 규정: 클럽 대항전 vs 시·도 단위 공식 대회 vs 클럽 월례회
  const [tournamentType, setTournamentType] = useState<TournamentType>('CLUB_MATCH');
  const [participatingClubIds, setParticipatingClubIds] = useState<string[]>([]);
  const [regionalScope, setRegionalScope] = useState<string>('');

  // [NEW] 클럽 대항전(교류전) 전용 매칭 & 엔트리 상태 (대표님 요청)
  const [matchInviteType, setMatchInviteType] = useState<'DIRECT_CHALLENGE' | 'OPEN_CHALLENGE'>('DIRECT_CHALLENGE');
  const [matchTeamCount, setMatchTeamCount] = useState<number>(2); // 2개 팀, 3개 팀, 4개 팀
  const [playersPerTeam, setPlayersPerTeam] = useState<number>(16); // 클럽당 16명 (기본)
  const [showOpponentClubPicker, setShowOpponentClubPicker] = useState<boolean>(false);
  const [opponentClubSearchTerm, setOpponentClubSearchTerm] = useState<string>('');

  // 대회 개설 서브 팝업 모달 상태
  const [showCreateFeeModal, setShowCreateFeeModal] = useState(false);
  const [showCreateGameModeModal, setShowCreateGameModeModal] = useState(false);
  const [showCreateRulesModal, setShowCreateRulesModal] = useState(false);
  const [customGraceMonths, setCustomGraceMonths] = useState<number>(3);
  const [customConcede, setCustomConcede] = useState<string>('1클럽 샤프트 이내 (약 80cm)');

  // 6070 시니어 임원진을 위한 3단계 위저드 상태
  const [tournamentWizardStep, setTournamentWizardStep] = useState<1 | 2 | 3>(1);
  const [selectedGroupingMethod, setSelectedGroupingMethod] = useState<'RANDOM' | 'BALANCED_GENDER' | 'BALANCED_TIER'>('RANDOM');
  type MultiGroupingRule = 'RANDOM' | 'BALANCED_GENDER' | 'BALANCED_TIER' | 'FIRST_COME';
  const [selectedGroupingRules, setSelectedGroupingRules] = useState<MultiGroupingRule[]>(['RANDOM']);
  const [customGroupingConditions, setCustomGroupingConditions] = useState<string[]>([]);
  const [showAddGroupingCondition, setShowAddGroupingCondition] = useState(false);
  const [newGroupingConditionInput, setNewGroupingConditionInput] = useState('');
  const [customSpecialAwards, setCustomSpecialAwards] = useState<string[]>([]);
  const [newSpecialAwardInput, setNewSpecialAwardInput] = useState('');
  const [customEventConditions, setCustomEventConditions] = useState<string[]>([]);
  const [newEventConditionInput, setNewEventConditionInput] = useState('');
  const [showAdvancedRules, setShowAdvancedRules] = useState<boolean>(false);
  const [tieRule, setTieRule] = useState<TournamentTieRule>({ ...DEFAULT_TIE_RULE });
  const [editTieRule, setEditTieRule] = useState<TournamentTieRule>({ ...DEFAULT_TIE_RULE });

  // 새 대회 폼 상태
  const [tournamentClubId, setTournamentClubId] = useState<string>('');
  const [title, setTitle] = useState('');
  const [selectedCourseId, setSelectedCourseId] = useState('course-gumi-dongrak');
  const [hostName, setHostName] = useState('');
  const [targetPlayers, setTargetPlayers] = useState<number>(30); // 기본 30명 (대표님 요청)
  const [recruitPolicy, setRecruitPolicy] = useState<'OPEN_ALL' | 'FIXED_QUOTA'>('OPEN_ALL');
  const [recruitPolicyPopup, setRecruitPolicyPopup] = useState<'OPEN_ALL' | 'FIXED_QUOTA' | null>(null);
  const [tempQuotaInput, setTempQuotaInput] = useState<number>(30);
  const [preApplicants, setPreApplicants] = useState<
    Array<{ id: string; name: string; gender: 'M' | 'F'; clubId?: string; clubName?: string; teamKey?: string }>
  >([]);
  const [showApplicantManageModal, setShowApplicantManageModal] = useState(false);
  const [showMatchRosterModal, setShowMatchRosterModal] = useState(false);
  const [matchTeamRosters, setMatchTeamRosters] = useState<
    Record<string, Array<{ id: string; name: string; gender: 'M' | 'F' }>>
  >({});
  const [matchTeamChecked, setMatchTeamChecked] = useState<Record<string, boolean>>({});
  const [activeMatchTeamKey, setActiveMatchTeamKey] = useState<string>('TEAM_A');
  const [matchRosterInputTab, setMatchRosterInputTab] = useState<'DIRECT' | 'CLUB_MEMBERS' | 'BULK'>('CLUB_MEMBERS');
  const [matchNewPlayerName, setMatchNewPlayerName] = useState('');
  const [matchNewPlayerGender, setMatchNewPlayerGender] = useState<'M' | 'F'>('M');
  const [matchBulkText, setMatchBulkText] = useState('');
  const [showGroupingPreviewModal, setShowGroupingPreviewModal] = useState(false);
  const [showFinalConfirmModal, setShowFinalConfirmModal] = useState(false);
  const [draftGroups, setDraftGroups] = useState<ClubGroup[]>([]);
  const [draftWaitingPool, setDraftWaitingPool] = useState<ClubPlayer[]>([]);
  const [draftSwapTarget, setDraftSwapTarget] = useState<{ groupIndex: number; playerId: string } | null>(null);
  const [quickAddGroupIdx, setQuickAddGroupIdx] = useState<number | null>(null);
  const [quickAddPlayerName, setQuickAddPlayerName] = useState('');
  const [quickAddPlayerGender, setQuickAddPlayerGender] = useState<'M' | 'F'>('M');
  const prevShowApplicantModalRef = useRef(false);
  const [applicantManageTab, setApplicantManageTab] = useState<'LIST' | 'CLUB_MEMBERS' | 'BULK_PASTE'>('LIST');
  const [newApplicantName, setNewApplicantName] = useState('');
  const [newApplicantGender, setNewApplicantGender] = useState<'M' | 'F'>('M');
  const [bulkApplicantText, setBulkApplicantText] = useState('');
  const appendUniquePreApplicants = (entries: Array<{ name: string; gender?: 'M' | 'F' }>): number => {
    let addedCount = 0;
    setPreApplicants((prev) => {
      const seen = new Set(prev.map((p) => p.name.trim()));
      const additions: Array<{ id: string; name: string; gender: 'M' | 'F' }> = [];
      entries.forEach((entry) => {
        const cleanName = entry.name.trim();
        if (!cleanName || seen.has(cleanName)) return;
        seen.add(cleanName);
        additions.push({
          id: `pre_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          name: cleanName,
          gender: entry.gender === 'F' ? 'F' : 'M',
        });
      });
      addedCount = additions.length;
      return additions.length > 0 ? [...prev, ...additions] : prev;
    });
    return addedCount;
  };
  const handleAddSinglePreApplicant = () => {
    const clean = newApplicantName.trim();
    if (!clean) return;
    if (preApplicants.some((p) => p.name.trim() === clean)) {
      showToast(`'${clean}' 님은 이미 접수 명단에 있습니다.`);
      return;
    }
    appendUniquePreApplicants([{ name: clean, gender: newApplicantGender }]);
    setNewApplicantName('');
  };
  const handleBulkAddPreApplicants = () => {
    const rawNames = bulkApplicantText
      .split(/[\n,\t]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (rawNames.length === 0) return;
    const existingSet = new Set(preApplicants.map((p) => p.name.trim()));
    const fresh = rawNames.filter((n) => !existingSet.has(n));
    const uniqueFresh = Array.from(new Set(fresh));
    if (uniqueFresh.length === 0) {
      showToast('새로 추가할 이름(중복 제외)이 없습니다.');
      return;
    }
    appendUniquePreApplicants(uniqueFresh.map((name) => ({ name, gender: 'M' })));
    setBulkApplicantText('');
    setApplicantManageTab('LIST');
    showToast(`📋 ${uniqueFresh.length}명이 접수 명단에 추가되었습니다.`);
  };
  const handleToggleClubMemberPreApplicant = (member: { name: string; gender?: 'M' | 'F' }) => {
    const clean = member.name.trim();
    if (!clean) return;
    if (preApplicants.some((p) => p.name.trim() === clean)) {
      setPreApplicants((prev) => prev.filter((p) => p.name.trim() !== clean));
    } else {
      appendUniquePreApplicants([{ name: clean, gender: member.gender === 'F' ? 'F' : 'M' }]);
    }
  };
  const handleAddAllClubMembersToPreApplicants = (members: Array<{ name: string; gender?: 'M' | 'F' }>) => {
    const existingSet = new Set(preApplicants.map((p) => p.name.trim()));
    const candidates = members.filter((m) => m.name.trim() && !existingSet.has(m.name.trim()));
    if (candidates.length === 0) {
      showToast('모든 클럽 회원이 이미 접수 명단에 등록되어 있습니다.');
      return;
    }
    appendUniquePreApplicants(candidates);
    showToast(`📋 클럽 회원 ${candidates.length}명이 접수 명단에 추가되었습니다.`);
  };
  const formatOptimalGroupSummary = (count: number, isJa: boolean): string => {
    const opt = ClubStorage.calculateOptimalGroups(count);
    const k = opt.groupCount;
    const fourCount = Math.max(0, count - 3 * k);
    const threeCount = Math.max(0, 4 * k - count);
    if (isJa) {
      if (count <= 4) return `計 1組 (${count}人)`;
      if (threeCount === 0) return `計 ${k}組 (4人組 ${fourCount}組)`;
      if (fourCount === 0) return `計 ${k}組 (3人組 ${threeCount}組)`;
      return `計 ${k}組 (4人組 ${fourCount}組 + 3人組 ${threeCount}組)`;
    }
    if (count <= 4) return `총 1개 조 (${count}명)`;
    if (threeCount === 0) return `총 ${k}개 조 (4인 조 ${fourCount}개 조)`;
    if (fourCount === 0) return `총 ${k}개 조 (3인 조 ${threeCount}개 조)`;
    return `총 ${k}개 조 (4인 ${fourCount}개 조 + 3인 ${threeCount}개 조)`;
  };
  const [groupCount, setGroupCount] = useState<number>(8);
  const [selectedLetters, setSelectedLetters] = useState<string[]>(['A', 'B']);
  const [entryFee, setEntryFee] = useState<number>(0); // 1인 참가비 (기본 0원)
  const [bankAccount, setBankAccount] = useState(''); // 입금 계좌 안내
  const [bankName, setBankName] = useState('');
  const [customBankName, setCustomBankName] = useState('');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [bankAccountHolder, setBankAccountHolder] = useState('');
  const syncBankAccountFields = (
    nextBank: string,
    nextCustomBank: string,
    nextNum: string,
    nextHolder: string
  ) => {
    const resolvedBank = nextBank === '__CUSTOM__' ? nextCustomBank.trim() : nextBank.trim();
    setBankAccount([resolvedBank, nextNum.trim(), nextHolder.trim()].filter(Boolean).join(' '));
  };
  const [gameMode, setGameMode] = useState<'STROKE' | 'NEW_PERIO' | 'FOURSOME' | 'SCRAMBLE' | 'STABLEFORD' | 'CASUAL'>('STROKE');
  const [gameRuleNotes, setGameRuleNotes] = useState('정통 스트로크(18홀 최저타순), 동타 시 백카운트(후반 9홀 합산) 우선, 컨시드 1클럽 샤프트 이내, OB 2벌타');

  // 모임 방 수정 및 삭제 상태
  const [editingRoom, setEditingRoom] = useState<ClubEventRoom | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editHostName, setEditHostName] = useState('');
  const [editTargetPlayers, setEditTargetPlayers] = useState<number>(16);
  const [editStatus, setEditStatus] = useState<'RECRUITING' | 'GROUPED' | 'PLAYING' | 'FINISHED'>('PLAYING');
  const [editEntryFee, setEditEntryFee] = useState<number>(0);
  const [editBankAccount, setEditBankAccount] = useState('');
  const [editGameMode, setEditGameMode] = useState<'STROKE' | 'NEW_PERIO' | 'FOURSOME' | 'SCRAMBLE' | 'STABLEFORD' | 'CASUAL'>('STROKE');
  const [editGameRuleNotes, setEditGameRuleNotes] = useState('');
  const [roomToDelete, setRoomToDelete] = useState<ClubEventRoom | null>(null);

  // 클럽별 사용자 활동명(실명/별명) 설정 모달 상태
  const [aliasTargetClub, setAliasTargetClub] = useState<ParkGolfClub | null>(null);
  const [aliasInputName, setAliasInputName] = useState('');

  // 카톡 초대장 복사 상태 피드백 및 초청장 미리보기 모달 상태
  const [copiedClubId, setCopiedClubId] = useState<string | null>(null);
  const [inviteModalClub, setInviteModalClub] = useState<ParkGolfClub | null>(null);
  const [copiedRoomId, setCopiedRoomId] = useState<string | null>(null);

  // ========================================================
  // 3. [번개 모임 갖기 - 1촌 번개 & 클럽원 전용 번개] 상태
  // ========================================================
  const [flashSubTab, setFlashSubTab] = useState<'1CHON' | 'CLUB_ONLY'>('1CHON');
  const [companions, setCompanions] = useState<Companionship[]>([]);
  const [lightningRounds, setLightningRounds] = useState<CompanionLightningRound[]>([]);
  const [flashGatherings, setFlashGatherings] = useState<FlashGathering[]>([]);
  const [selectedFlashClubId, setSelectedFlashClubId] = useState<string>('');
  const [showPastFlashGatherings, setShowPastFlashGatherings] = useState(false);

  // 1촌 번개 개설 모달 상태 (무제한 인원수 제한 없음 기본 추천)
  const [showCreate1ChonModal, setShowCreate1ChonModal] = useState(false);
  const [ltnOfflineGuests, setLtnOfflineGuests] = useState<string[]>([]);
  const [ltnOfflineGuestInput, setLtnOfflineGuestInput] = useState('');
  const [ltnManageModal, setLtnManageModal] = useState<CompanionLightningRound | null>(null);
  const [ltnManageOfflineInput, setLtnManageOfflineInput] = useState('');
  useBackHandler(Boolean(ltnManageModal), () => setLtnManageModal(null));
  const [ltnLightningScope, setLtnLightningScope] = useState<'FOUR_PLAYERS' | 'MULTI_OPEN'>('MULTI_OPEN');
  const [ltnCourseId, setLtnCourseId] = useState('course-gumi-dongrak');
  const [ltnDateStr, setLtnDateStr] = useState('오늘');
  const [ltnTimeStr, setLtnTimeStr] = useState('14:30');
  const [ltnNotes, setLtnNotes] = useState('2인 이상 모이면 바로 출발합니다!');
  const [ltnInvited1Chons, setLtnInvited1Chons] = useState<string[]>([]);

  // 클럽원 전용 번개 개설 모달 상태 (무제한 인원수 제한 없음 기본 추천)
  const [showCreateClubFlashModal, setShowCreateClubFlashModal] = useState(false);
  const [clubFlashLightningScope, setClubFlashLightningScope] = useState<'FOUR_PLAYERS' | 'MULTI_OPEN'>('MULTI_OPEN');
  const [clubFlashTitle, setClubFlashTitle] = useState('오늘 번개 치실 분! (2인 이상 출발)');
  const [clubFlashCourseId, setClubFlashCourseId] = useState('course-gumi-dongrak');
  const [clubFlashDate, setClubFlashDate] = useState('오늘');
  const [clubFlashTime, setClubFlashTime] = useState('14:00');
  const [clubFlashExpirePolicy, setClubFlashExpirePolicy] = useState<'24H' | 'TODAY_END' | 'TEE_PLUS_2H' | '48H'>('24H');
  const [clubFlashNotes, setClubFlashNotes] = useState('2인 이상 모이면 언제든 바로 출발합니다!');

  // 번개 라운드 조 편성 미리보기 & 현장 자리 맞바꾸기(Swap) 모달 상태
  const [previewRoom, setPreviewRoom] = useState<ClubEventRoom | null>(null);
  const [selectedSwapPlayer, setSelectedSwapPlayer] = useState<{
    groupIndex: number;
    playerIndex: number;
    playerId: string;
    playerName: string;
  } | null>(null);

  currentViewRef.current = {
    activeHubTab,
    clubSubTab,
    flashSubTab,
    tournamentViewMode,
  };

  const syncClubTabUrlAndStorage = (tab: 'CLUBS' | 'TOURNAMENTS' | 'FLASH') => {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem('parkon_club_active_tab', tab);
      const url = new URL(window.location.href);
      url.searchParams.set('tab', tab.toLowerCase());
      window.history.replaceState(window.history.state ?? {}, '', url.toString());
    } catch {
      // ignore
    }
  };

  const transitionClubView = (next: Partial<ClubViewSnapshot>) => {
    const prev = currentViewRef.current;
    const target: ClubViewSnapshot = {
      activeHubTab: next.activeHubTab ?? prev.activeHubTab,
      clubSubTab: next.clubSubTab ?? prev.clubSubTab,
      flashSubTab: next.flashSubTab ?? prev.flashSubTab,
      tournamentViewMode: next.tournamentViewMode ?? prev.tournamentViewMode,
    };
    if (
      target.activeHubTab === prev.activeHubTab &&
      target.clubSubTab === prev.clubSubTab &&
      target.flashSubTab === prev.flashSubTab &&
      target.tournamentViewMode === prev.tournamentViewMode
    ) {
      return;
    }
    const nextHist = [...clubViewHistoryRef.current, prev].slice(-15);
    clubViewHistoryRef.current = nextHist;
    setClubViewHistory(nextHist);
    currentViewRef.current = target;
    setActiveHubTab(target.activeHubTab);
    setClubSubTab(target.clubSubTab);
    setFlashSubTab(target.flashSubTab);
    setTournamentViewMode(target.tournamentViewMode);
    if (target.activeHubTab !== prev.activeHubTab) {
      syncClubTabUrlAndStorage(target.activeHubTab);
    }
  };

  const popClubViewHistory = () => {
    const hist = clubViewHistoryRef.current;
    if (hist.length === 0) return;
    const prev = hist[hist.length - 1];
    const remaining = hist.slice(0, -1);
    clubViewHistoryRef.current = remaining;
    setClubViewHistory(remaining);
    const currTab = currentViewRef.current.activeHubTab;
    currentViewRef.current = prev;
    setActiveHubTab(prev.activeHubTab);
    setClubSubTab(prev.clubSubTab);
    setFlashSubTab(prev.flashSubTab);
    setTournamentViewMode(prev.tournamentViewMode);
    if (prev.activeHubTab !== currTab) {
      syncClubTabUrlAndStorage(prev.activeHubTab);
    }
  };
  popClubViewHistoryRef.current = popClubViewHistory;

  const handleCloseCreateModal = () => {
    setShowApplicantManageModal(false);
    setShowMatchRosterModal(false);
    setShowGroupingPreviewModal(false);
    setShowFinalConfirmModal(false);
    setDraftSwapTarget(null);
    setQuickAddGroupIdx(null);
    setRecruitPolicyPopup(null);
    setShowCreateModal(false);
    if (createModalSource === 'MANAGING_CLUB' && tournamentClubId) {
      const cl = clubs.find((c) => c.id === tournamentClubId);
      if (cl) setManagingClub(cl);
    } else if (createModalSource === 'CLUB_GATHERING' && tournamentClubId) {
      const cl = clubs.find((c) => c.id === tournamentClubId);
      if (cl) setClubGatheringModal(cl);
    }
  };

  // All previously unhooked modals + multi-step wizard (strict LIFO order)
  useBackHandler(showCreateClubModal, () => setShowCreateClubModal(false));
  useBackHandler(showClubBrowseModal, () => setShowClubBrowseModal(false));
  useBackHandler(Boolean(applyingClub), () => setApplyingClub(null));
  useBackHandler(showCreateModal, handleCloseCreateModal);
  useBackHandler(
    Boolean(showCreateModal && tournamentWizardStep > 1),
    () => setTournamentWizardStep((prev) => (prev === 3 ? 2 : 1))
  );
  useBackHandler(showMatchRosterModal, () => setShowMatchRosterModal(false));
  useBackHandler(showGroupingPreviewModal, () => {
    setShowGroupingPreviewModal(false);
    setDraftSwapTarget(null);
    setQuickAddGroupIdx(null);
  });
  useBackHandler(showFinalConfirmModal, () => setShowFinalConfirmModal(false));
  useBackHandler(Boolean(recruitPolicyPopup), () => setRecruitPolicyPopup(null));
  useBackHandler(showApplicantManageModal, () => setShowApplicantManageModal(false));
  useBackHandler(showOpponentClubPicker, () => setShowOpponentClubPicker(false));
  useBackHandler(showCreateFeeModal, () => setShowCreateFeeModal(false));
  useBackHandler(showCreateGameModeModal, () => setShowCreateGameModeModal(false));
  useBackHandler(showCreateRulesModal, () => setShowCreateRulesModal(false));
  useBackHandler(Boolean(editingRoom), () => setEditingRoom(null));
  useBackHandler(Boolean(roomToDelete), () => setRoomToDelete(null));
  useBackHandler(Boolean(aliasTargetClub), () => setAliasTargetClub(null));
  useBackHandler(Boolean(inviteModalClub), () => setInviteModalClub(null));
  useBackHandler(showCreate1ChonModal, () => setShowCreate1ChonModal(false));
  useBackHandler(showCreateClubFlashModal, () => setShowCreateClubFlashModal(false));
  useBackHandler(Boolean(previewRoom), () => setPreviewRoom(null));
  useBackHandler(Boolean(createdSuccessRoom), () => setCreatedSuccessRoom(null));
  useBackHandler(showCourseSearchModal, () => setShowCourseSearchModal(false));

  useEffect(() => {
    if (isJapanese) {
      if (!ltnNotes || ltnNotes === '2인 이상 모이면 바로 출발합니다!') {
        setLtnNotes('2人以上集まればすぐ出発します！');
      }
      if (!clubFlashNotes || clubFlashNotes === '2인 이상 모이면 언제든 바로 출발합니다!') {
        setClubFlashNotes('2人以上集まればいつでもすぐ出発します！');
      }
      if (!clubFlashTitle || clubFlashTitle === '오늘 번개 치실 분! (2인 이상 출발)') {
        setClubFlashTitle('本日招集マッチ参加者募集！(2名以上出発)');
      }
    } else {
      if (ltnNotes === '2人以上集まればすぐ出発します！') {
        setLtnNotes('2인 이상 모이면 바로 출발합니다!');
      }
      if (clubFlashNotes === '2人以上集まればいつでもすぐ出発します！') {
        setClubFlashNotes('2인 이상 모이면 언제든 바로 출발합니다!');
      }
      if (clubFlashTitle === '本日招集マッチ参加者募集！(2名以上出発)') {
        setClubFlashTitle('오늘 번개 치실 분! (2인 이상 출발)');
      }
    }
  }, [isJapanese]);

  // 초기 로딩 및 스마트폰 ↔ PC 클럽/대회 실시간 자동 클라우드 동기화
  useEffect(() => {
    refreshAllData();

    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const hub = urlParams.get('hub') || urlParams.get('tab');
      if (hub === 'FLASH' || hub === 'flash') setActiveHubTab('FLASH');
      else if (hub === 'TOURNAMENTS' || hub === 'tournaments') setActiveHubTab('TOURNAMENTS');
      else if (hub === 'CLUBS' || hub === 'clubs') setActiveHubTab('CLUBS');

      if (urlParams.get('create') === '1') {
        setActiveHubTab('TOURNAMENTS');
        setTournamentViewMode('CREATE');
        setSelectedLetters(['A', 'B']);
        setShowCreateModal(true);
      }

      const joinId = urlParams.get('join');
      if (joinId) {
        const target = ClubStorage.getClubById(joinId);
        if (target) {
          setApplyingClub(target);
          showToast(`📩 '${target.name}' 클럽 가입 초청장으로 접속하셨습니다. 가입 신청을 진행하세요!`);
        }
      }

      // 📱↔💻 마운트 및 화면 포커스 복귀 시 본인 인증된 회원 코드가 있는 경우에만 자동 동기화 (제3자 신규 기기는 100% 백지 상태 보장)
      const runAutoCloudSync = () => {
        import('@/lib/memberCodeUtils')
          .then(async (m) => {
            const code = m.getSavedMemberCode();
            if (!code) return;
            await m.fetchAndRestoreMemberData(code).catch(() => {});
            refreshAllData();
            const localClubs = ClubStorage.getAllClubs().filter((c) => c.id !== 'club-default-1');
            const localRooms = ClubStorage.getAllRooms();
            if (localClubs.length > 0 || localRooms.length > 0) {
              await m.syncMemberDataToCloud(true).catch(() => {});
            }
          })
          .catch(() => {});
      };

      runAutoCloudSync();

      const handleSync = () => {
        refreshAllData();
      };
      const handleVisibilityOrFocus = () => {
        if (document.visibilityState === 'visible') {
          runAutoCloudSync();
        }
      };
      window.addEventListener('parkon_lightning_updated', handleSync);
      window.addEventListener('parkon_companion_updated', handleSync);
      window.addEventListener('parkon_clubs_updated', handleSync);
      window.addEventListener('parkon_club_synced', handleSync);
      window.addEventListener('parkon_member_synced', handleSync);
      window.addEventListener('focus', handleVisibilityOrFocus);
      document.addEventListener('visibilitychange', handleVisibilityOrFocus);
      return () => {
        window.removeEventListener('parkon_lightning_updated', handleSync);
        window.removeEventListener('parkon_companion_updated', handleSync);
        window.removeEventListener('parkon_clubs_updated', handleSync);
        window.removeEventListener('parkon_club_synced', handleSync);
        window.removeEventListener('parkon_member_synced', handleSync);
        window.removeEventListener('focus', handleVisibilityOrFocus);
        document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      };
    }
  }, []);

  const refreshAllData = () => {
    setRooms(ClubStorage.getAllRooms());
    const allClubsList = ClubStorage.getAllClubs();
    setClubs(allClubsList);
    setManagingClub((prev) => {
      if (!prev) return null;
      const fresh = allClubsList.find((c) => c.id === prev.id);
      return fresh ? { ...fresh } : prev;
    });
    setSelectedClubDetail((prev) => {
      if (!prev) return null;
      const fresh = allClubsList.find((c) => c.id === prev.id);
      return fresh ? { ...fresh } : prev;
    });
    const myIds = ClubStorage.getMyClubIds();
    setMyClubIds(myIds);
    setFlashGatherings(ClubStorage.getAllFlashGatherings());
    setCompanions(CompanionStorage.getCompanions());
    setLightningRounds(CompanionStorage.getLightningRounds());
    setClubInvitations(ClubStorage.getClubInvitations());

    const list = ParkOnStorage.getAllCourses();
    setAllCourses(list);
    const modeList = list.filter((c) => {
      const looksRegularGolf =
        c.sportType === 'GOLF' || /(cc$|cc\s|컨트리클럽|골프클럽)/i.test(c.name || '');
      return sportMode === 'GOLF' ? looksRegularGolf : !looksRegularGolf;
    });
    const effectiveList = modeList.length > 0 ? modeList : list;
    const homeCourseId = ParkOnStorage.getHomeCourseId();
    if (homeCourseId && effectiveList.some((c) => c.id === homeCourseId)) {
      setSelectedCourseId(homeCourseId);
      setNewClubHomeCourseId(homeCourseId);
      setLtnCourseId(homeCourseId);
      setClubFlashCourseId(homeCourseId);
    } else if (effectiveList.length > 0) {
      setSelectedCourseId(effectiveList[0].id);
      setNewClubHomeCourseId(effectiveList[0].id);
      setLtnCourseId(effectiveList[0].id);
      setClubFlashCourseId(effectiveList[0].id);
    }

    if (myIds.length > 0) {
      setSelectedFlashClubId(myIds[0]);
    } else if (allClubsList.length > 0) {
      setSelectedFlashClubId(allClubsList[0].id);
    }

    const selfName = getDefaultSelfName();
    setApplicantName(selfName);
  };

  // 직책 배지 표시 도우미 (회장/부회장/총무/감사/이사/경기위원장/맞춤직책)
  const getRoleBadge = (role: string, customRoleName?: string) => {
    if (customRoleName && customRoleName.trim()) {
      const name = customRoleName.trim();
      if (name.includes('회장') && !name.includes('부회장')) {
        return { text: `👑 ${name}`, style: 'bg-amber-400 text-stone-950 font-black shadow-2xs' };
      }
      if (name.includes('부회장')) {
        return { text: `🥈 ${name}`, style: 'bg-amber-100 text-amber-900 border border-amber-300 font-black' };
      }
      if (name.includes('총무') || name.includes('재무') || name.includes('사무')) {
        return { text: `📋 ${name}`, style: 'bg-emerald-600 text-white font-black shadow-2xs' };
      }
      if (name.includes('감사')) {
        return { text: `⚖️ ${name}`, style: 'bg-indigo-100 text-indigo-900 border border-indigo-300 font-black' };
      }
      if (name.includes('이사') || name.includes('위원')) {
        return { text: `🏛️ ${name}`, style: 'bg-sky-100 text-sky-900 border border-sky-300 font-black' };
      }
      if (name.includes('고문')) {
        return { text: `🎖️ ${name}`, style: 'bg-purple-100 text-purple-900 border border-purple-300 font-black' };
      }
      return { text: `🏷️ ${name}`, style: 'bg-teal-100 text-teal-900 border border-teal-300 font-black' };
    }

    switch (role) {
      case 'PRESIDENT':
        return { text: '👑 회장', style: 'bg-amber-400 text-stone-950 font-black shadow-2xs' };
      case 'VICE_PRESIDENT':
        return { text: '🥈 부회장', style: 'bg-amber-100 text-amber-900 border border-amber-300 font-black' };
      case 'MANAGER':
        return { text: '📋 총무', style: 'bg-emerald-600 text-white font-black shadow-2xs' };
      case 'ASSISTANT_MANAGER':
        return { text: '🛠️ 총무보조', style: 'bg-teal-600 text-white font-black shadow-2xs' };
      case 'AUDITOR':
        return { text: '⚖️ 감사', style: 'bg-indigo-100 text-indigo-900 border border-indigo-300 font-black' };
      case 'DIRECTOR':
        return { text: '🏛️ 이사', style: 'bg-sky-100 text-sky-900 border border-sky-300 font-black' };
      case 'CAPTAIN':
        return { text: '🏆 경기위원장', style: 'bg-orange-100 text-orange-900 border border-orange-300 font-black' };
      case 'MEMBER':
      default:
        return { text: '일반회원', style: 'bg-stone-100 text-stone-700 border border-stone-300 font-bold' };
    }
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // [권한 제어] 특정 클럽의 회장/총무(공동 최고 운영진) 권한 여부 판별
  const isClubExecutive = (club: ParkGolfClub | null | undefined): boolean => {
    return ClubStorage.isCurrentUserClubExecutive(club);
  };

  // [권한 제어] 사용자가 속한 클럽 중 하나라도 총무/임원진 권한이 있는지 여부 (100% 자동 직책 판별)
  const isAnyClubExecutive = (): boolean => {
    const myClubsList = clubs.filter((c) => myClubIds.includes(c.id));
    return myClubsList.some((c) => isClubExecutive(c));
  };

  const handleTabSwitch = (tab: 'CLUBS' | 'TOURNAMENTS' | 'FLASH') => {
    const forceLiveBoard = tab === 'TOURNAMENTS' && !isAnyClubExecutive();
    transitionClubView({
      activeHubTab: tab,
      ...(forceLiveBoard ? { tournamentViewMode: 'LIVE_BOARD' } : {}),
    });
  };

  // 모바일 / 카카오톡 인앱 브라우저 완벽 호환 클립보드 복사 함수
  const copyTextToClipboard = async (text: string): Promise<boolean> => {
    if (typeof window === 'undefined') return false;

    // 1차: 최신 navigator.clipboard 시도
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (err) {
        console.warn('navigator.clipboard writeText failed, fallback to execCommand', err);
      }
    }

    // 2차: document.execCommand('copy') fallback (iOS, 구형 안드로이드, 카톡 브라우저)
    try {
      const textArea = document.createElement('textarea');
      textArea.value = text;
      textArea.style.position = 'fixed';
      textArea.style.top = '0';
      textArea.style.left = '0';
      textArea.style.width = '2em';
      textArea.style.height = '2em';
      textArea.style.padding = '0';
      textArea.style.border = 'none';
      textArea.style.outline = 'none';
      textArea.style.boxShadow = 'none';
      textArea.style.background = 'transparent';
      document.body.appendChild(textArea);
      textArea.focus();
      textArea.select();
      const successful = document.execCommand('copy');
      document.body.removeChild(textArea);
      return successful;
    } catch (e) {
      console.error('execCommand copy failed', e);
      return false;
    }
  };

  const isCourseMatchingSport = (course: Course, mode: 'PARK' | 'GOLF'): boolean => {
    const looksRegularGolf =
      course.sportType === 'GOLF' || /(cc$|cc\s|컨트리클럽|골프클럽)/i.test(course.name || '');
    return mode === 'GOLF' ? looksRegularGolf : !looksRegularGolf;
  };
  const modeFilteredCourses = allCourses.filter((c) => isCourseMatchingSport(c, sportMode));
  const safeCoursePool = modeFilteredCourses.length > 0 ? modeFilteredCourses : allCourses;

  const selectedCourse =
    safeCoursePool.find((c) => c.id === selectedCourseId) || safeCoursePool[0] || DEFAULT_COURSES[0];
  const ltnSelectedCourse =
    safeCoursePool.find((c) => c.id === ltnCourseId) || safeCoursePool[0] || DEFAULT_COURSES[0];
  const clubFlashSelectedCourse =
    safeCoursePool.find((c) => c.id === clubFlashCourseId) || safeCoursePool[0] || DEFAULT_COURSES[0];
  const newClubSelectedCourse =
    safeCoursePool.find((c) => c.id === newClubHomeCourseId) || safeCoursePool[0] || DEFAULT_COURSES[0];
  const totalNumCourses = selectedCourse.totalCourses || Math.max(1, Math.round(selectedCourse.totalHoles / 9));
  const availableLetters = COURSE_LETTERS.slice(0, totalNumCourses);

  // 사용자가 실제로 저장(홈구장·클럽 홈구장)하거나 라운드한 구장만 원터치 칩으로 노출 (미방문 추천·타종목 CC 차단)
  const mySavedQuickCourses: Course[] = (() => {
    if (typeof window === 'undefined') return [];
    const seenIds = new Set<string>();
    const candidateIds: string[] = [];
    const homeId = ParkOnStorage.getHomeCourseId();
    if (homeId) candidateIds.push(homeId);
    clubs
      .filter((c) => myClubIds.includes(c.id))
      .forEach((c) => {
        if (c.homeCourseId) candidateIds.push(c.homeCourseId);
      });
    try {
      ParkOnStorage.getCompletedRounds()
        .filter((r) => !r.isVirtual && r.courseId)
        .forEach((r) => candidateIds.push(r.courseId));
    } catch {}
    const resolved: Course[] = [];
    candidateIds.forEach((cid) => {
      if (!cid || seenIds.has(cid)) return;
      const found = modeFilteredCourses.find((c) => c.id === cid);
      if (found) {
        seenIds.add(cid);
        resolved.push(found);
      }
    });
    return resolved.slice(0, 4);
  })();

  const handleCourseChange = (courseId: string) => {
    setSelectedCourseId(courseId);
    const c = safeCoursePool.find((x) => x.id === courseId) || safeCoursePool[0] || DEFAULT_COURSES[0];
    // 공식 시합은 90%가 18홀(A·B코스, 기준 66타) 이상이므로 기본값을 무조건 ['A', 'B'] (18홀)로 설정
    setSelectedLetters(['A', 'B']);
    if (!title || title.includes('파크골프') || title.includes('월례회') || title.includes('정기 모임')) {
      setTitle(`${c.name} 정기 대회`);
    }
  };

  const confirmCourseSelection = (courseId: string) => {
    const c = safeCoursePool.find((x) => x.id === courseId) || safeCoursePool[0];
    if (courseSearchTarget === '1CHON') {
      setLtnCourseId(courseId);
      showToast(`⛳ 번개 구장이 '${c.name}'(으)로 선택되었습니다.`);
    } else if (courseSearchTarget === 'CLUB_FLASH') {
      setClubFlashCourseId(courseId);
      showToast(`⛳ 번개 구장이 '${c.name}'(으)로 선택되었습니다.`);
    } else if (courseSearchTarget === 'NEW_CLUB') {
      setNewClubHomeCourseId(courseId);
      if (!newClubRegion || newClubRegion === '경북 구미') {
        setNewClubRegion(c.region);
      }
      showToast(`⛳ 클럽 홈 구장이 '${c.name}'(으)로 선택되었습니다.`);
    } else {
      handleCourseChange(courseId);
      showToast(`⛳ 대회 구장이 '${c.name}'(으)로 선택되었습니다.`);
    }
    setShowCourseSearchModal(false);
  };

  // 전국 구장 검색 필터링 (현재 종목 전용 필터 + 구장명, 지역, 무공백 매칭)
  const filteredSearchCourses = safeCoursePool.filter((c) => {
    if (courseRegionFilter !== '전체') {
      if (!c.region.includes(courseRegionFilter)) return false;
    }
    if (!courseSearchTerm.trim()) return true;
    const term = courseSearchTerm.trim().toLowerCase();
    const matchName = c.name.toLowerCase().includes(term);
    const matchRegion = c.region.toLowerCase().includes(term);
    const noSpaceTerm = term.replace(/\s+/g, '');
    const noSpaceName = c.name.toLowerCase().replace(/\s+/g, '');
    return matchName || matchRegion || noSpaceName.includes(noSpaceTerm);
  });

  // 대회 인원수 변경 시 최적 조 수 자동 계산
  const handleTargetPlayersChange = (val: number) => {
    const num = Math.max(1, Math.min(999, val || 1));
    setTargetPlayers(num);
    const optimal = ClubStorage.calculateOptimalGroups(num);
    setGroupCount(optimal.groupCount);
  };

  // 대항전 팀 수 변경
  const handleMatchTeamCountChange = (count: number) => {
    setMatchTeamCount(count);
    const newTotal = count * playersPerTeam;
    setTargetPlayers(newTotal);
    const opt = ClubStorage.calculateOptimalGroups(newTotal);
    setGroupCount(opt.groupCount);
    updateMatchTitle(matchInviteType, count, playersPerTeam, participatingClubIds);
  };

  // 대항전 팀당 출전 인원(엔트리) 변경
  const handlePlayersPerTeamChange = (count: number) => {
    const valid = Math.max(2, Math.min(100, count));
    setPlayersPerTeam(valid);
    const newTotal = matchTeamCount * valid;
    setTargetPlayers(newTotal);
    const opt = ClubStorage.calculateOptimalGroups(newTotal);
    setGroupCount(opt.groupCount);
    updateMatchTitle(matchInviteType, matchTeamCount, valid, participatingClubIds);
  };

  // 대항전 상대 클럽 지목 토글 (대표님 요청: 1개든 10개든 자유롭게 만족할 때까지 선택)
  const toggleOpponentClub = (clubId: string) => {
    let next: string[];
    if (participatingClubIds.includes(clubId)) {
      next = participatingClubIds.filter((id) => id !== clubId);
    } else {
      next = [...participatingClubIds, clubId];
    }
    setParticipatingClubIds(next);
    const newTeamCount = Math.max(2, next.length + 1);
    setMatchTeamCount(newTeamCount);
    const newTotal = newTeamCount * playersPerTeam;
    setTargetPlayers(newTotal);
    const opt = ClubStorage.calculateOptimalGroups(newTotal);
    setGroupCount(opt.groupCount);
    updateMatchTitle(matchInviteType, newTeamCount, playersPerTeam, next);
  };

  // 대항전 제목 자동 생성
  const updateMatchTitle = (
    inviteType: 'DIRECT_CHALLENGE' | 'OPEN_CHALLENGE',
    teamCount: number,
    perTeam: number,
    pClubIds: string[]
  ) => {
    const hostClub = clubs.find((c) => c.id === tournamentClubId) || myClubs[0];
    const hostName = hostClub ? hostClub.name.replace(' 파크골프 클럽', '').replace(' 클럽', '') : '우리 클럽';

    if (inviteType === 'OPEN_CHALLENGE') {
      setTitle(`[도전팀 구함] ${hostName} 친선 교류전 (${perTeam}인전) ⚔️`);
      return;
    }

    const oppClubs = clubs.filter((c) => pClubIds.includes(c.id) && c.id !== hostClub?.id);
    const oppNames = oppClubs.map((c) => c.name.replace(' 파크골프 클럽', '').replace(' 클럽', ''));

    const total = teamCount * perTeam;
    if (oppNames.length === 1) {
      setTitle(`${hostName} vs ${oppNames[0]} ${total}인 친선 대항전 ⚔️`);
    } else if (oppNames.length > 1) {
      setTitle(`${hostName} 외 ${oppNames.length}개 클럽 (${oppNames.join(', ')}) ${total}인 대항전 ⚔️`);
    } else {
      setTitle(`${hostName} 클럽 친선 대항전 (${perTeam}인전) ⚔️`);
    }
  };

  // ========================================================
  // [조 편성 미리보기 · 관리 & 대회 최종 개설 핸들러]
  // ========================================================
  const shuffleItems = <T,>(items: T[]): T[] => {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };

  const syncDraftGroupLeaders = (groupsList: ClubGroup[]): ClubGroup[] =>
    groupsList.map((g, idx) => ({
      ...g,
      groupNumber: idx + 1,
      name: g.prelimSlot ? `예선${g.prelimSlot.replace(/[^0-9]/g, '') || 1}-${idx + 1}조` : `${idx + 1}조`,
      leaderName: g.players[0]?.name || '',
      players: g.players.map((p, pIdx) => ({ ...p, isLeader: pIdx === 0 })),
    }));

  const buildDraftGroupsFromCurrentState = (sourceApplicants = preApplicants) => {
    const effectivePolicy: 'OPEN_ALL' | 'FIXED_QUOTA' =
      tournamentType === 'CLUB_MATCH' ? 'FIXED_QUOTA' : recruitPolicy;
    const calculatedTotal =
      tournamentType === 'CLUB_MATCH'
        ? matchTeamCount * playersPerTeam
        : effectivePolicy === 'FIXED_QUOTA'
        ? targetPlayers
        : undefined;
    const plannedGroupCount =
      tournamentType === 'CLUB_MATCH'
        ? Math.ceil((calculatedTotal || 8) / 4)
        : effectivePolicy === 'FIXED_QUOTA'
        ? Number(groupCount) || Math.ceil(targetPlayers / 4)
        : 4;

    const letters = selectedLetters.length > 0 ? selectedLetters : ['A', 'B'];
    const isPrelimFinal = tournamentFormat === 'PRELIM_FINAL';
    const prelimCount = Math.max(2, prelimSlotCount || 2);

    const confirmedApps =
      effectivePolicy === 'FIXED_QUOTA' && calculatedTotal
        ? sourceApplicants.slice(0, calculatedTotal)
        : sourceApplicants;
    const overflowApps =
      effectivePolicy === 'FIXED_QUOTA' && calculatedTotal && sourceApplicants.length > calculatedTotal
        ? sourceApplicants.slice(calculatedTotal)
        : [];

    const toClubPlayer = (
      item: { id: string; name: string; gender: 'M' | 'F'; clubId?: string; clubName?: string },
      waitNum?: number
    ): ClubPlayer => ({
      id: item.id,
      name: item.name,
      isLeader: false,
      scores: {},
      totalStrokes: 0,
      parDiff: 0,
      holesCompleted: 0,
      gender: item.gender,
      handicapTier: 'INTERMEDIATE',
      ...(item.clubId ? { clubId: item.clubId } : {}),
      ...(item.clubName ? { clubName: item.clubName } : {}),
      ...(waitNum ? { waitNumber: waitNum } : {}),
    });

    const confirmedPlayers = confirmedApps.map((item) => toClubPlayer(item));
    const overflowPlayers = overflowApps.map((item, idx) => toClubPlayer(item, idx + 1));

    const assignGroupCount =
      confirmedPlayers.length > 0
        ? Math.max(1, ClubStorage.calculateOptimalGroups(confirmedPlayers.length).groupCount)
        : 0;
    const totalGroups = confirmedPlayers.length > 0 ? assignGroupCount : plannedGroupCount;
    const buckets: ClubPlayer[][] = Array.from({ length: totalGroups }, () => []);

    if (confirmedPlayers.length > 0 && assignGroupCount > 0) {
      const useRandom = selectedGroupingRules.includes('RANDOM');
      const useFirstCome = selectedGroupingRules.includes('FIRST_COME');
      const useGender = selectedGroupingRules.includes('BALANCED_GENDER');
      const useTier = selectedGroupingRules.includes('BALANCED_TIER');
      const shouldShuffle = useRandom && !useFirstCome;

      const uniqueTeamKeys = Array.from(
        new Set(confirmedApps.map((a) => a.teamKey).filter((k): k is string => Boolean(k)))
      );
      if (tournamentType === 'CLUB_MATCH' && uniqueTeamKeys.length >= 2) {
        // 클럽 대항전: 팀별 선수를 각 조에 균등 라이벌 크로스 맞대결 배치 (A팀 2명 + B팀 2명 등)
        uniqueTeamKeys.forEach((tKey, teamIdx) => {
          const teamIndices = confirmedApps
            .map((a, idx) => (a.teamKey === tKey ? idx : -1))
            .filter((idx) => idx >= 0);
          let teamPlayers = teamIndices.map((idx) => confirmedPlayers[idx]);
          if (useGender) {
            const males = shouldShuffle
              ? shuffleItems(teamPlayers.filter((p) => p.gender !== 'F'))
              : teamPlayers.filter((p) => p.gender !== 'F');
            const females = shouldShuffle
              ? shuffleItems(teamPlayers.filter((p) => p.gender === 'F'))
              : teamPlayers.filter((p) => p.gender === 'F');
            const interleaved: ClubPlayer[] = [];
            const maxLen = Math.max(males.length, females.length);
            for (let m = 0; m < maxLen; m++) {
              if (males[m]) interleaved.push(males[m]);
              if (females[m]) interleaved.push(females[m]);
            }
            teamPlayers = interleaved;
          } else if (shouldShuffle) {
            teamPlayers = shuffleItems(teamPlayers);
          }

          teamPlayers.forEach((p, idx) => {
            const round = Math.floor(idx / assignGroupCount);
            const rawPos = (idx + teamIdx) % assignGroupCount;
            const snakePos =
              (useTier || teamIdx % 2 === 1) && round % 2 === 1 ? assignGroupCount - 1 - rawPos : rawPos;
            let targetIdx = snakePos;
            if (buckets[targetIdx].length >= 4) {
              let minIdx = 0;
              for (let b = 1; b < assignGroupCount; b++) {
                if (buckets[b].length < buckets[minIdx].length) minIdx = b;
              }
              targetIdx = minIdx;
            }
            buckets[targetIdx].push(p);
          });
        });
      } else if (useGender) {
        const males = shouldShuffle
          ? shuffleItems(confirmedPlayers.filter((p) => p.gender !== 'F'))
          : confirmedPlayers.filter((p) => p.gender !== 'F');
        const females = shouldShuffle
          ? shuffleItems(confirmedPlayers.filter((p) => p.gender === 'F'))
          : confirmedPlayers.filter((p) => p.gender === 'F');
        males.forEach((p, idx) => {
          const round = Math.floor(idx / assignGroupCount);
          const pos = idx % assignGroupCount;
          const targetIdx = useTier && round % 2 === 1 ? assignGroupCount - 1 - pos : pos;
          buckets[targetIdx].push(p);
        });
        females.forEach((p, idx) => {
          const round = Math.floor(idx / assignGroupCount);
          const pos = idx % assignGroupCount;
          const targetIdx =
            useTier && round % 2 === 1 ? pos : assignGroupCount - 1 - pos;
          buckets[targetIdx].push(p);
        });
      } else if (useTier) {
        const ordered = shouldShuffle ? shuffleItems(confirmedPlayers) : [...confirmedPlayers];
        ordered.forEach((p, idx) => {
          const round = Math.floor(idx / assignGroupCount);
          const pos = idx % assignGroupCount;
          const targetIdx = round % 2 === 0 ? pos : assignGroupCount - 1 - pos;
          buckets[targetIdx].push(p);
        });
      } else {
        const ordered = shouldShuffle ? shuffleItems(confirmedPlayers) : [...confirmedPlayers];
        ordered.forEach((p, idx) => {
          buckets[idx % assignGroupCount].push(p);
        });
      }
    }

    const groupsPerPrelim = Math.max(1, Math.ceil(totalGroups / prelimCount));
    const nextGroups: ClubGroup[] = buckets.map((bucket, idx) => {
      const i = idx + 1;
      const courseLetter = letters[idx % letters.length];
      const slotNum = Math.min(prelimCount, Math.floor(idx / groupsPerPrelim) + 1);
      const syncedPlayers = bucket.map((p, pIdx) => ({ ...p, isLeader: pIdx === 0 }));
      return {
        groupNumber: i,
        name: isPrelimFinal ? `예선${slotNum}-${i}조` : `${i}조`,
        startCourseLetter: courseLetter,
        leaderName: syncedPlayers[0]?.name || '',
        players: syncedPlayers,
        status: 'WAITING',
        ...(isPrelimFinal ? { stage: 'PRELIM' as const, prelimSlot: `예선 ${slotNum}조` } : {}),
      };
    });

    setDraftGroups(nextGroups);
    setDraftWaitingPool(overflowPlayers);
  };

  useEffect(() => {
    if (prevShowApplicantModalRef.current && !showApplicantManageModal && showGroupingPreviewModal) {
      buildDraftGroupsFromCurrentState(preApplicants);
    }
    prevShowApplicantModalRef.current = showApplicantManageModal;
  }, [showApplicantManageModal, showGroupingPreviewModal, preApplicants]);

  const toggleGroupingRule = (rule: MultiGroupingRule) => {
    setSelectedGroupingRules((prev) => {
      const exists = prev.includes(rule);
      let next = exists ? prev.filter((r) => r !== rule) : [...prev, rule];
      if (!exists && rule === 'FIRST_COME') {
        next = next.filter((r) => r !== 'RANDOM');
      } else if (!exists && rule === 'RANDOM') {
        next = next.filter((r) => r !== 'FIRST_COME');
      }
      if (next.length === 0) {
        next = ['RANDOM'];
      }
      if (next.includes('BALANCED_GENDER')) {
        setSelectedGroupingMethod('BALANCED_GENDER');
      } else if (next.includes('BALANCED_TIER')) {
        setSelectedGroupingMethod('BALANCED_TIER');
      } else {
        setSelectedGroupingMethod('RANDOM');
      }
      return next;
    });
  };

  const handleAddCustomGroupingCondition = () => {
    const clean = newGroupingConditionInput.trim();
    if (!clean) return;
    if (customGroupingConditions.includes(clean)) {
      showToast(`'${clean}' 조건은 이미 추가되어 있습니다.`);
      return;
    }
    setCustomGroupingConditions((prev) => [...prev, clean]);
    setNewGroupingConditionInput('');
  };

  const formatSelectedGroupingRulesLabel = (): string => {
    const labels: Record<MultiGroupingRule, string> = {
      RANDOM: '랜덤 편성',
      BALANCED_GENDER: '남녀 성비 균등',
      BALANCED_TIER: '실력 평준화',
      FIRST_COME: '선착순 배정',
    };
    const parts = selectedGroupingRules.map((r) => labels[r]);
    if (customGroupingConditions.length > 0) {
      parts.push(...customGroupingConditions);
    }
    return parts.join(' + ') || '랜덤 편성';
  };

  const syncRuleSegmentInNotes = (text: string, add: boolean) => {
    setGameRuleNotes((prev) => {
      const segments = prev
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (add) {
        return segments.includes(text) ? prev : [...segments, text].join(', ');
      }
      return segments.filter((s) => s !== text).join(', ');
    });
  };

  const toggleRuleTagInList = (
    label: string,
    list: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    const exists = list.includes(label);
    setter(exists ? list.filter((x) => x !== label) : [...list, label]);
    syncRuleSegmentInNotes(label, !exists);
  };

  const addCustomRuleTag = (
    raw: string,
    list: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>,
    clearInput: () => void
  ) => {
    const clean = raw.trim();
    if (!clean) return;
    if (!list.includes(clean)) {
      setter((prev) => [...prev, clean]);
    }
    syncRuleSegmentInNotes(clean, true);
    clearInput();
  };

  const getMatchTeamsMeta = () => {
    const hostClub = clubs.find((c) => c.id === tournamentClubId) || myClubs[0];
    const oppClubs = clubs.filter((c) => participatingClubIds.includes(c.id) && c.id !== hostClub?.id);
    const teamLetters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];
    const teams: Array<{
      teamKey: string;
      badge: string;
      clubId: string;
      clubName: string;
      clubMembers: ClubMember[];
    }> = [
      {
        teamKey: 'TEAM_A',
        badge: 'A팀',
        clubId: hostClub?.id || 'team-a',
        clubName: hostClub?.name || (isJapanese ? '自クラブ' : '우리 클럽'),
        clubMembers: hostClub?.members || [],
      },
    ];

    if (oppClubs.length > 0) {
      oppClubs.forEach((c, idx) => {
        const letter = teamLetters[idx + 1] || `${idx + 2}`;
        teams.push({
          teamKey: `TEAM_${letter}`,
          badge: `${letter}팀`,
          clubId: c.id,
          clubName: c.name,
          clubMembers: c.members || [],
        });
      });
    } else {
      teams.push({
        teamKey: 'TEAM_B',
        badge: 'B팀',
        clubId: 'team-b',
        clubName:
          matchInviteType === 'OPEN_CHALLENGE'
            ? isJapanese
              ? '全国オープン挑戦クラブ'
              : '전국 오픈 도전자 클럽'
            : isJapanese
            ? '相手クラブ'
            : '상대 클럽',
        clubMembers: [],
      });
    }
    return teams;
  };

  const handleOpenMatchRosterModal = () => {
    const teams = getMatchTeamsMeta();
    const first = teams[0];
    setActiveMatchTeamKey(first.teamKey);
    setMatchRosterInputTab(first.clubMembers.length > 0 ? 'CLUB_MEMBERS' : 'DIRECT');
    setShowMatchRosterModal(true);
  };

  const appendUniqueMatchTeamPlayers = (
    teamKey: string,
    entries: Array<{ name: string; gender?: 'M' | 'F' }>
  ) => {
    setMatchTeamRosters((prev) => {
      const current = prev[teamKey] || [];
      const seen = new Set(current.map((p) => p.name.trim()));
      const additions: Array<{ id: string; name: string; gender: 'M' | 'F' }> = [];
      entries.forEach((entry) => {
        const cleanName = entry.name.trim();
        if (!cleanName || seen.has(cleanName)) return;
        seen.add(cleanName);
        additions.push({
          id: `mr_${teamKey}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          name: cleanName,
          gender: entry.gender === 'F' ? 'F' : 'M',
        });
      });
      if (additions.length === 0) return prev;
      return { ...prev, [teamKey]: [...current, ...additions] };
    });
  };

  const toggleClubMemberInMatchTeam = (
    teamKey: string,
    member: { name: string; gender?: 'M' | 'F' }
  ) => {
    const clean = member.name.trim();
    if (!clean) return;
    setMatchTeamRosters((prev) => {
      const current = prev[teamKey] || [];
      if (current.some((p) => p.name.trim() === clean)) {
        return { ...prev, [teamKey]: current.filter((p) => p.name.trim() !== clean) };
      }
      return {
        ...prev,
        [teamKey]: [
          ...current,
          {
            id: `mr_${teamKey}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
            name: clean,
            gender: member.gender === 'F' ? 'F' : 'M',
          },
        ],
      };
    });
  };

  const fillMatchTeamFromClubMembers = (
    teamKey: string,
    members: Array<{ name: string; gender?: 'M' | 'F' }>,
    limit: number
  ) => {
    const current = matchTeamRosters[teamKey] || [];
    const seen = new Set(current.map((p) => p.name.trim()));
    const needed = Math.max(0, limit - current.length);
    const candidates = members
      .filter((m) => m.name.trim() && !seen.has(m.name.trim()))
      .slice(0, needed > 0 ? needed : members.length);
    if (candidates.length === 0) {
      showToast('추가할 클럽 회원이 없거나 이미 모두 등록되어 있습니다.');
      return;
    }
    appendUniqueMatchTeamPlayers(teamKey, candidates);
    showToast(`👥 ${candidates.length}명이 팀 명단에 추가되었습니다.`);
  };

  const handleAddSingleMatchPlayer = (teamKey: string) => {
    const clean = matchNewPlayerName.trim();
    if (!clean) return;
    const current = matchTeamRosters[teamKey] || [];
    if (current.some((p) => p.name.trim() === clean)) {
      showToast(`'${clean}' 님은 이미 해당 팀 명단에 있습니다.`);
      return;
    }
    appendUniqueMatchTeamPlayers(teamKey, [{ name: clean, gender: matchNewPlayerGender }]);
    setMatchNewPlayerName('');
  };

  const handleBulkAddMatchPlayers = (teamKey: string) => {
    const rawNames = matchBulkText
      .split(/[\n,\t\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (rawNames.length === 0) return;
    const existingSet = new Set((matchTeamRosters[teamKey] || []).map((p) => p.name.trim()));
    const uniqueFresh = Array.from(new Set(rawNames.filter((n) => !existingSet.has(n))));
    if (uniqueFresh.length === 0) {
      showToast('새로 추가할 이름(중복 제외)이 없습니다.');
      return;
    }
    appendUniqueMatchTeamPlayers(
      teamKey,
      uniqueFresh.map((name) => ({ name, gender: 'M' as const }))
    );
    setMatchBulkText('');
    showToast(`📋 ${uniqueFresh.length}명이 팀 명단에 일괄 등록되었습니다.`);
  };

  const handleRemoveMatchPlayer = (teamKey: string, playerId: string) => {
    setMatchTeamRosters((prev) => ({
      ...prev,
      [teamKey]: (prev[teamKey] || []).filter((p) => p.id !== playerId),
    }));
  };

  const handleConfirmMatchRostersToStep3 = () => {
    const teams = getMatchTeamsMeta();
    const combined: Array<{
      id: string;
      name: string;
      gender: 'M' | 'F';
      clubId?: string;
      clubName?: string;
      teamKey?: string;
    }> = [];
    teams.forEach((team) => {
      const list = matchTeamRosters[team.teamKey] || [];
      list.forEach((p) => {
        combined.push({
          id: p.id,
          name: p.name,
          gender: p.gender,
          clubId: team.clubId,
          clubName: team.clubName,
          teamKey: team.teamKey,
        });
      });
    });
    setPreApplicants(combined);
    setShowMatchRosterModal(false);
    setTournamentWizardStep(3);
    showToast(`✓ 팀별 출전 명단(${combined.length}명) 확인 완료! 조 편성 방식을 선택하세요.`);
  };

  const handleOpenGroupingPreview = () => {
    if (!hostName.trim()) {
      showToast(isJapanese ? '幹事 / 主催者名を入力してください。' : '총무 / 주최자 이름을 입력해 주세요.');
      return;
    }
    buildDraftGroupsFromCurrentState(preApplicants);
    setDraftSwapTarget(null);
    setQuickAddGroupIdx(null);
    setShowGroupingPreviewModal(true);
  };

  const handleSwapOrSelectDraftPlayer = (gIdx: number, playerId: string) => {
    if (!draftSwapTarget) {
      setDraftSwapTarget({ groupIndex: gIdx, playerId });
      return;
    }
    if (draftSwapTarget.groupIndex === gIdx && draftSwapTarget.playerId === playerId) {
      setDraftSwapTarget(null);
      return;
    }
    const next = draftGroups.map((g) => ({ ...g, players: [...g.players] }));
    const srcGroup = next[draftSwapTarget.groupIndex];
    const dstGroup = next[gIdx];
    if (!srcGroup || !dstGroup) {
      setDraftSwapTarget(null);
      return;
    }
    const srcPos = srcGroup.players.findIndex((p) => p.id === draftSwapTarget.playerId);
    const dstPos = dstGroup.players.findIndex((p) => p.id === playerId);
    if (srcPos < 0 || dstPos < 0) {
      setDraftSwapTarget(null);
      return;
    }
    const srcName = srcGroup.players[srcPos].name;
    const dstName = dstGroup.players[dstPos].name;
    const temp = srcGroup.players[srcPos];
    srcGroup.players[srcPos] = dstGroup.players[dstPos];
    dstGroup.players[dstPos] = temp;
    setDraftGroups(syncDraftGroupLeaders(next));
    setDraftSwapTarget(null);
    showToast(`🔄 '${srcName}' 님과 '${dstName}' 님의 조 위치를 맞바꾸었습니다.`);
  };

  const handleMoveSelectedPlayerToGroup = (targetGroupIndex: number) => {
    if (!draftSwapTarget) return;
    if (draftSwapTarget.groupIndex === targetGroupIndex) {
      setDraftSwapTarget(null);
      return;
    }
    const next = draftGroups.map((g) => ({ ...g, players: [...g.players] }));
    const srcGroup = next[draftSwapTarget.groupIndex];
    const dstGroup = next[targetGroupIndex];
    if (!srcGroup || !dstGroup) {
      setDraftSwapTarget(null);
      return;
    }
    const srcPos = srcGroup.players.findIndex((p) => p.id === draftSwapTarget.playerId);
    if (srcPos < 0) {
      setDraftSwapTarget(null);
      return;
    }
    const [moved] = srcGroup.players.splice(srcPos, 1);
    dstGroup.players.push(moved);
    setDraftGroups(syncDraftGroupLeaders(next));
    setDraftSwapTarget(null);
    showToast(`➡️ '${moved.name}' 님을 ${dstGroup.name}으로 이동했습니다.`);
  };

  const handleRemoveDraftPlayer = (gIdx: number, playerId: string) => {
    const next = draftGroups.map((g) => ({ ...g, players: [...g.players] }));
    const target = next[gIdx];
    if (!target) return;
    const removed = target.players.find((p) => p.id === playerId);
    target.players = target.players.filter((p) => p.id !== playerId);
    setDraftGroups(syncDraftGroupLeaders(next));
    setPreApplicants((prev) => prev.filter((p) => p.id !== playerId));
    if (draftSwapTarget?.playerId === playerId) {
      setDraftSwapTarget(null);
    }
    if (removed) {
      showToast(`🗑️ '${removed.name}' 님을 조 편성에서 제외했습니다.`);
    }
  };

  const handleQuickAddPlayerToGroup = (gIdx: number) => {
    const clean = quickAddPlayerName.trim();
    if (!clean) return;
    const existsInDraft = draftGroups.some((g) => g.players.some((p) => p.name.trim() === clean));
    if (existsInDraft) {
      showToast(`'${clean}' 님은 이미 조 편성에 포함되어 있습니다.`);
      return;
    }
    const newId = `pre_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const newPlayer: ClubPlayer = {
      id: newId,
      name: clean,
      isLeader: false,
      scores: {},
      totalStrokes: 0,
      parDiff: 0,
      holesCompleted: 0,
      gender: quickAddPlayerGender,
      handicapTier: 'INTERMEDIATE',
    };
    const next = draftGroups.map((g) => ({ ...g, players: [...g.players] }));
    if (!next[gIdx]) return;
    next[gIdx].players.push(newPlayer);
    setDraftGroups(syncDraftGroupLeaders(next));
    setPreApplicants((prev) =>
      prev.some((p) => p.name.trim() === clean)
        ? prev
        : [...prev, { id: newId, name: clean, gender: quickAddPlayerGender }]
    );
    setQuickAddPlayerName('');
    showToast(`➕ '${clean}' 님을 ${next[gIdx].name}에 추가했습니다.`);
  };

  const handleAddEmptyDraftGroup = () => {
    const letters = selectedLetters.length > 0 ? selectedLetters : ['A', 'B'];
    const idx = draftGroups.length;
    const newGroup: ClubGroup = {
      groupNumber: idx + 1,
      name: `${idx + 1}조`,
      startCourseLetter: letters[idx % letters.length],
      leaderName: '',
      players: [],
      status: 'WAITING',
    };
    setDraftGroups(syncDraftGroupLeaders([...draftGroups, newGroup]));
  };

  const handleRemoveEmptyDraftGroup = (gIdx: number) => {
    if (draftGroups.length <= 1) return;
    const target = draftGroups[gIdx];
    if (!target || target.players.length > 0) return;
    const next = draftGroups.filter((_, i) => i !== gIdx);
    setDraftGroups(syncDraftGroupLeaders(next));
    if (quickAddGroupIdx === gIdx) setQuickAddGroupIdx(null);
  };

  const finalizeCreateTournament = (mode: 'REGISTER' | 'START_NOW') => {
    const course =
      safeCoursePool.find((c) => c.id === selectedCourseId) || safeCoursePool[0] || DEFAULT_COURSES[0];
    const linkedClub = clubs.find((c) => c.id === tournamentClubId);

    // 대항전 참가 클럽 목록 정리
    let pClubs: { clubId: string; clubName: string }[] | undefined = undefined;
    if (tournamentType === 'CLUB_MATCH') {
      const list: { clubId: string; clubName: string }[] = [];
      if (linkedClub) {
        list.push({ clubId: linkedClub.id, clubName: linkedClub.name });
      }
      clubs
        .filter((c) => participatingClubIds.includes(c.id) && c.id !== linkedClub?.id)
        .forEach((c) => list.push({ clubId: c.id, clubName: c.name }));

      pClubs = list.length > 0 ? list : undefined;
    }

    const effectivePolicy: 'OPEN_ALL' | 'FIXED_QUOTA' =
      tournamentType === 'CLUB_MATCH' ? 'FIXED_QUOTA' : recruitPolicy;

    const calculatedTotal = tournamentType === 'CLUB_MATCH'
      ? matchTeamCount * playersPerTeam
      : (effectivePolicy === 'FIXED_QUOTA' ? targetPlayers : undefined);

    const calculatedGroups = tournamentType === 'CLUB_MATCH'
      ? Math.ceil((calculatedTotal || 8) / 4)
      : (effectivePolicy === 'FIXED_QUOTA' ? (Number(groupCount) || Math.ceil(targetPlayers / 4)) : 4);

    const fallbackWaitingPool: ClubPlayer[] = preApplicants.map((item, idx) => ({
      id: item.id,
      name: item.name,
      isLeader: false,
      scores: {},
      totalStrokes: 0,
      parDiff: 0,
      holesCompleted: 0,
      gender: item.gender,
      handicapTier: 'INTERMEDIATE',
      ...(effectivePolicy === 'FIXED_QUOTA' && calculatedTotal && idx >= calculatedTotal
        ? { waitNumber: idx - calculatedTotal + 1 }
        : {}),
    }));

    const useDraftGroups = draftGroups.length > 0;
    const effectiveWaitingPool = useDraftGroups ? draftWaitingPool : fallbackWaitingPool;
    const hasAssignedPlayers = useDraftGroups && draftGroups.some((g) => g.players.length > 0);

    const newRoom = ClubStorage.createRoom({
      title: title || `${course.name} 정기 모임`,
      courseId: course.id,
      courseName: course.name,
      hostName: hostName || '총무',
      selectedCourseLetters: selectedLetters,
      groupCount: useDraftGroups ? draftGroups.length : calculatedGroups,
      targetTotalPlayers: calculatedTotal,
      recruitPolicy: effectivePolicy,
      initialGroups: useDraftGroups ? draftGroups : undefined,
      initialWaitingPool: effectiveWaitingPool.length > 0 ? effectiveWaitingPool : undefined,
      initialStatus: mode === 'START_NOW' ? 'PLAYING' : undefined,
      groupingConfirmed: hasAssignedPlayers,
      clubId: linkedClub?.id,
      clubName: linkedClub?.name,
      tournamentType,
      participatingClubs: pClubs,
      matchTeamCount: tournamentType === 'CLUB_MATCH' ? matchTeamCount : undefined,
      playersPerTeam: tournamentType === 'CLUB_MATCH' ? playersPerTeam : undefined,
      matchInviteType: tournamentType === 'CLUB_MATCH' ? matchInviteType : undefined,
      regionScope: tournamentType === 'REGIONAL_OPEN' ? (regionalScope.trim() || '전국') : undefined,
      entryFee: Number(entryFee) || 0,
      bankAccount: bankAccount.trim(),
      gameMode,
      gameRuleNotes: (() => {
        const baseNotes = gameRuleNotes.trim();
        if (customGroupingConditions.length === 0) return baseNotes;
        const condNote = `[조편성 조건: ${customGroupingConditions.join(', ')}]`;
        return baseNotes ? `${baseNotes}, ${condNote}` : condNote;
      })(),
      tieRule,
      groupingMethod: selectedGroupingMethod,
      eventDate: eventDate || undefined,
      recruitDeadline: recruitDeadline || undefined,
      tournamentFormat,
      prelimRoundCount: tournamentFormat === 'PRELIM_FINAL' ? prelimRoundCount : undefined,
      advanceMode: tournamentFormat === 'PRELIM_FINAL' ? advanceMode : undefined,
      prelimSlotCount: tournamentFormat === 'PRELIM_FINAL' ? prelimSlotCount : undefined,
      advanceTopN: tournamentFormat === 'PRELIM_FINAL' ? advanceTopN : undefined,
      prelim2AdvanceTopN:
        tournamentFormat === 'PRELIM_FINAL' && prelimRoundCount === 2
          ? prelim2AdvanceTopN
          : undefined,
    });

    setRooms(ClubStorage.getAllRooms());
    setShowApplicantManageModal(false);
    setShowMatchRosterModal(false);
    setShowGroupingPreviewModal(false);
    setShowFinalConfirmModal(false);
    setDraftSwapTarget(null);
    setQuickAddGroupIdx(null);
    setPreApplicants([]);
    setMatchTeamRosters({});
    setMatchTeamChecked({});
    setMatchNewPlayerName('');
    setMatchBulkText('');
    setDraftGroups([]);
    setDraftWaitingPool([]);
    setSelectedGroupingRules(['RANDOM']);
    setSelectedGroupingMethod('RANDOM');
    setCustomGroupingConditions([]);
    setShowAddGroupingCondition(false);
    setNewGroupingConditionInput('');
    setCustomSpecialAwards([]);
    setCustomEventConditions([]);
    setBankAccount('');
    setBankName('');
    setCustomBankName('');
    setBankAccountNumber('');
    setBankAccountHolder('');
    setShowCreateModal(false);
    setJustCreatedId(newRoom.id);

    if (mode === 'START_NOW') {
      showToast(`▶ '${newRoom.title}' 대회가 시작되었습니다! 전광판으로 이동합니다.`);
      router.push(`/club/${newRoom.id}`);
    } else {
      setCreatedSuccessRoom(newRoom);
      setCopiedSuccessInvite(false);
      showToast(`🏆 '${newRoom.title}' 대회가 개설되었습니다! 전광판에 등록되었습니다.`);
    }
  };

  // 클럽 홈에서 '이 클럽 자체 월례회 열기' 클릭 시
  const handleOpenTournamentForClub = (club: ParkGolfClub) => {
    if (!isClubExecutive(club)) {
      showToast(`🔒 대회 개설은 '${club.name}' 총무 및 임원진 전용 권한입니다. 일반 회원은 개설된 대회 참가만 가능합니다.`);
      return;
    }
    setTournamentClubId(club.id);
    setTournamentType('CLUB_INTERNAL');
    setTitle(`${club.name} 정기 월례회 🏅`);
    if (club.homeCourseId) {
      handleCourseChange(club.homeCourseId);
    }
    setHostName(club.managerName || '총무');
    transitionClubView({ activeHubTab: 'TOURNAMENTS', tournamentViewMode: 'CREATE' });
    setShowCreateModal(true);
  };

  // [⚔️ 클럽 대항전 (교류전)] 모드 개설 팝업 오픈
  const handleOpenClubMatchTournament = () => {
    if (!isAnyClubExecutive()) {
      showToast(isJapanese ? '🔒 クラブ対抗戦の開設は役員専用権限です。一般会員は開設された大会への参加のみ可能です。' : '🔒 클럽 대항전 개설은 클럽 총무 및 임원진 전용 권한입니다. 일반 회원은 개설된 대회 참가만 가능합니다.');
      return;
    }
    setTournamentType('CLUB_MATCH');
    setMatchInviteType('DIRECT_CHALLENGE');
    setMatchTeamCount(2);
    setPlayersPerTeam(16);
    setTargetPlayers(32);
    setGroupCount(8);
    // 시합 90% 표준인 18홀(['A', 'B'], 기준 66타)을 기본값으로 세팅 (위자드에서 9/18/27/36홀 및 코스 자유 변경 가능)
    setSelectedLetters(['A', 'B']);
    // 대표님 지시: 임의로 상대 클럽을 지정하지 않고 완전한 백지 상태([])로 시작
    setParticipatingClubIds([]);
    const hostClub = myClubs[0];
    setTournamentClubId(hostClub?.id || '');
    const hostName = hostClub ? hostClub.name.replace(' 파크골프 클럽', '').replace(' 클럽', '') : '우리 클럽';
    setTitle(`${hostName} 클럽 대항전 ⚔️`);
    setCreateModalSource('HUB');
    transitionClubView({ activeHubTab: 'TOURNAMENTS', tournamentViewMode: 'CREATE' });
    setShowCreateModal(true);
  };

  // [🏆 오픈(공식) 대회] 모드 개설 팝업 오픈
  const handleOpenRegionalOpenTournament = () => {
    if (!isAnyClubExecutive()) {
      showToast(isJapanese ? '🔒 公式大会の開設は役員専用権限です。一般会員は開設された大会への参加のみ可能です。' : '🔒 오픈(공식) 대회 개설은 클럽 총무 및 임원진 전용 권한입니다. 일반 회원은 개설된 대회 참가만 가능합니다.');
      return;
    }
    setTournamentType('REGIONAL_OPEN');
    setRegionalScope('');
    setTitle('');
    setTargetPlayers(64);
    setGroupCount(16);
    setSelectedLetters(['A', 'B', 'C', 'D']);
    setTournamentClubId('');
    setCreateModalSource('HUB');
    transitionClubView({ activeHubTab: 'TOURNAMENTS', tournamentViewMode: 'CREATE' });
    setShowCreateModal(true);
  };

  // ========================================================
  // [1촌 번개 & 클럽 전용 번개 핸들러]
  // ========================================================
  // 1촌 번개방 개설 (4인 번개 vs 4인 이상 무제한 번개)
  const handleCreate1ChonLightningSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const course = allCourses.find((c) => c.id === ltnCourseId) || allCourses[0];
    if (!course) {
      showToast('⚠️ 구장 정보를 불러올 수 없습니다.');
      return;
    }
    const newLtn = CompanionStorage.createLightningRound({
      courseId: course.id,
      courseName: course.name,
      dateStr: ltnDateStr,
      timeStr: ltnTimeStr,
      lightningScope: ltnLightningScope,
      targetPlayersCount: ltnLightningScope === 'MULTI_OPEN' ? 999 : 4,
      notes: ltnNotes.trim(),
      invited1ChonNames: ltnInvited1Chons.length > 0 ? ltnInvited1Chons : undefined,
      initialConfirmedPlayers: ltnOfflineGuests.length > 0 ? ltnOfflineGuests : undefined,
    });
    setLightningRounds(CompanionStorage.getLightningRounds());
    setLtnOfflineGuests([]);
    setLtnOfflineGuestInput('');
    setShowCreate1ChonModal(false);
    const modeName = ltnLightningScope === 'MULTI_OPEN' ? '4인 이상 무제한 번개' : '4인 번개 (2인 이상 출발)';
    showToast(`⚡ '${course.name}' 1촌 ${modeName}방이 개설되었습니다! 2인 이상 모이면 즉시 출발할 수 있습니다.`);
  };

  // 1촌 번개 수락(Accept)
  const handleAccept1ChonLightning = (roundId: string) => {
    const success = CompanionStorage.acceptLightningRound(roundId);
    if (success) {
      setLightningRounds(CompanionStorage.getLightningRounds());
      showToast(`✋ 1촌 번개 참가를 '수락'하셨습니다! 2인 이상 모이면 방장이 언제든 라운드를 시작할 수 있습니다.`);
    } else {
      showToast(`이미 정원이 마감되었거나 수락에 실패했습니다.`);
    }
  };

  // 1촌 번개 수락 취소 / 불참
  const handleCancel1ChonLightning = (roundId: string) => {
    CompanionStorage.cancelAcceptLightningRound(roundId);
    setLightningRounds(CompanionStorage.getLightningRounds());
    showToast(`1촌 번개 참가를 취소하였습니다.`);
  };

  // 1촌 번개 수락 완료 시 스코어보드 / 전광판 바로 시작 (10인 등 다인원 또는 4인 이하 지원)
  const handleStart1ChonRound = (round: CompanionLightningRound) => {
    const rawPlayerList = round.acceptedPlayers && round.acceptedPlayers.length > 0
      ? round.acceptedPlayers
      : round.currentPlayers;

    // 4인 이하일 때는 최신 4인 스코어보드로 시작
    if (rawPlayerList.length <= 4) {
      const names = rawPlayerList.map((p) => p.name).filter(Boolean);
      const hostName = round.hostName || ParkOnStorage.getUserDisplayName();
      const hostIdx = names.findIndex((n) => n === hostName);
      if (hostIdx > 0) {
        const [host] = names.splice(hostIdx, 1);
        names.unshift(host);
      }
      if (names.length === 0) {
        names.push(hostName || '플레이어');
      }
      while (names.length < 4) {
        names.push(`동반자${names.length}`);
      }
      router.push(`/round/new?courseId=${encodeURIComponent(round.courseId || '')}&players=${encodeURIComponent(names.slice(0, 4).join(','))}`);
      return;
    }

    // 5인 이상 다인원 (10인, 100인 등):
    // 1) 방장 1조 조장 고정: 방장을 맨 앞으로 이동하여 1조 1번(1조 조장)으로 배치
    const hostName = round.hostName || ParkOnStorage.getUserDisplayName();
    const hostIdx = rawPlayerList.findIndex((p) => p.name === hostName || (p as any).isHost);
    let playerList = [...rawPlayerList];
    if (hostIdx > 0) {
      const [hostPlayer] = playerList.splice(hostIdx, 1);
      playerList.unshift(hostPlayer);
    }

    // 2) 2~N개 조 자동 균등 편성 (조당 3~4명)
    const groupCount = Math.max(2, Math.ceil(playerList.length / 4));
    const letters = ['A', 'B'];
    const groups: ClubGroup[] = [];

    for (let i = 1; i <= groupCount; i++) {
      const courseLetter = letters[(i - 1) % letters.length];
      groups.push({
        groupNumber: i,
        name: `${i}조`,
        startCourseLetter: courseLetter,
        leaderName: '',
        players: [],
        status: 'WAITING',
      });
    }

    playerList.forEach((p, idx) => {
      const gIdx = idx % groupCount;
      const isLeader = groups[gIdx].players.length === 0;
      if (isLeader) groups[gIdx].leaderName = p.name;
      groups[gIdx].players.push({
        id: p.id || `p_${Date.now()}_${idx}`,
        name: p.name,
        isLeader,
        scores: {},
        totalStrokes: 0,
        parDiff: 0,
        holesCompleted: 0,
      });
    });

    const newRoom: ClubEventRoom = {
      id: `chon-flash-${Date.now()}`,
      tournamentType: 'CLUB_INTERNAL',
      title: `⚡ [1촌번개] ${round.hostName}의 1촌 ${playerList.length}인 단체 라운드`,
      courseId: round.courseId,
      courseName: round.courseName,
      hostName: round.hostName,
      selectedCourseLetters: letters,
      totalHoles: 18,
      targetTotalPlayers: playerList.length,
      gameMode: 'STROKE',
      gameModeTitle: '정통 스트로크 (정상 타수 최저타순)',
      gameRuleNotes: '1촌 단체 번개 라운드 (실시간 조별 전광판 및 조 편성)',
      groups,
      status: 'PLAYING',
      createdAt: new Date().toISOString().split('T')[0],
    };

    // 조 편성 미리보기 및 현장 자리 맞바꾸기(Swap) 모달 열기
    setPreviewRoom(newRoom);
    setSelectedSwapPlayer(null);
    showToast(`🎯 총 ${groups.length}개 조가 자동 편성되었습니다. 자리 맞바꾸기 확인 후 시작하세요!`);
  };

  // 1촌 번개 카톡 공유
  const handleShare1ChonLightningKakao = async (round: CompanionLightningRound) => {
    const shareUrl = typeof window !== 'undefined'
      ? `${window.location.origin}/club?hub=FLASH&ltnId=${round.id}`
      : `https://parkongolf.com/club?hub=FLASH&ltnId=${round.id}`;
    const acceptedCount = (round.acceptedPlayers || round.currentPlayers).length;
    const isMultiOpen = round.lightningScope === 'MULTI_OPEN' || round.targetPlayersCount >= 999;
    const capacityText = isMultiOpen
      ? `4인 이상 인원 무제한 (현재 ${acceptedCount}명 수락, 2인 이상 출발 가능)`
      : `4인 번개 (현재 ${acceptedCount}/4명 수락, 2인 이상 출발 가능)`;

    const text = `⚡ [파키 앱 (PARKY APP) 1촌 번개 호출]
⛳ 장소: ${round.courseName}
📅 일시: ${round.dateStr} ${round.timeStr}
👥 모집: ${capacityText}
💬 메시지: "${round.notes}"

👇 아래 링크를 눌러 1촌 번개 참가 [수락하기 ✋]를 눌러주세요!
${shareUrl}`;

    await copyTextToClipboard(text);
    showToast(`📋 1촌 번개 카톡 안내문이 복사되었습니다! 1촌 단톡방에 공유하세요.`);
  };

  // 클럽원 전용 번개 개설 (4인 번개 vs 4인 이상 무제한 번개)
  const handleCreateClubFlashSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const club = clubs.find((c) => c.id === selectedFlashClubId);
    const course = allCourses.find((c) => c.id === clubFlashCourseId) || allCourses[0];
    if (!course) {
      showToast('⚠️ 구장 정보를 불러올 수 없습니다.');
      return;
    }
    const selfName = ParkOnStorage.getUserDisplayName(selectedFlashClubId);
    const scope = clubFlashLightningScope;

    ClubStorage.createFlashGathering({
      title: clubFlashTitle.trim() || (scope === 'MULTI_OPEN' ? `${course.name} 4인 이상 번개 라운드` : `${course.name} 4인 번개 라운드`),
      type: 'CLUB_ONLY',
      clubId: club?.id,
      clubName: club?.name,
      courseId: course.id,
      courseName: course.name,
      playDate: clubFlashDate,
      playTime: clubFlashTime,
      expirePolicy: clubFlashExpirePolicy,
      lightningScope: scope,
      targetCount: scope === 'MULTI_OPEN' ? 999 : 4,
      hostName: selfName,
      notes: clubFlashNotes.trim(),
    });

    setFlashGatherings(ClubStorage.getAllFlashGatherings());
    setShowCreateClubFlashModal(false);
    const modeName = scope === 'MULTI_OPEN' ? '4인 이상 무제한 번개' : '4인 번개 (2인 이상 출발)';
    showToast(`⚡ '${club?.name || '클럽'}' 전용 ${modeName}가 개설되었습니다!`);
  };

  // 클럽 번개 참가 신청
  const handleJoinClubFlash = (flashId: string) => {
    const selfName = ParkOnStorage.getUserDisplayName(selectedFlashClubId);
    const res = ClubStorage.joinFlashGathering(flashId, selfName);
    if (res.success) {
      setFlashGatherings(ClubStorage.getAllFlashGatherings());
      if (res.isWaitlist) {
        showToast(`정원 마감으로 대기 ${res.waitNumber}번으로 등록되었습니다!`);
      } else {
        showToast(`🎉 클럽 번개 참가가 확정되었습니다!`);
      }
    }
  };

  // 클럽 번개 참가 취소
  const handleLeaveClubFlash = (flashId: string) => {
    const selfName = ParkOnStorage.getUserDisplayName(selectedFlashClubId);
    ClubStorage.leaveFlashGathering(flashId, selfName);
    setFlashGatherings(ClubStorage.getAllFlashGatherings());
    showToast(`클럽 번개 참가 신청을 취소하였습니다.`);
  };

  // 클럽 번개 라운드 시작 (4인은 초기 스코어보드 라운드 설정(/round/new) 화면으로 진입, 5인 이상은 조 편성 미리보기 & 전광판)
  const handleStartClubFlashRound = (flash: FlashGathering) => {
    const rawParticipants = flash.currentParticipants || [];

    // 구장 ID 매칭 (양호/양포 및 구장명 대응)
    let targetCourseId = flash.courseId;
    const allCourses = ParkOnStorage.getAllCourses();
    const foundCourse = allCourses.find((c) => {
      if (flash.courseId && c.id === flash.courseId) return true;
      if (flash.courseName && c.name === flash.courseName) return true;
      const fName = (flash.courseName || '').toLowerCase().replace(/\s+/g, '');
      const cName = c.name.toLowerCase().replace(/\s+/g, '');
      if (fName && (cName.includes(fName) || fName.includes(cName))) return true;
      if ((fName.includes('양호') || fName.includes('양포')) && (cName.includes('양호') || cName.includes('양포'))) return true;
      return false;
    });
    if (foundCourse) {
      targetCourseId = foundCourse.id;
    } else if (!targetCourseId) {
      targetCourseId = ParkOnStorage.getHomeCourseId();
    }

    if (rawParticipants.length <= 4) {
      const names = rawParticipants.map((p) => p.name).filter(Boolean);
      if (names.length === 0) {
        const selfName = ParkOnStorage.getUserDisplayName(selectedFlashClubId) || '플레이어';
        names.push(selfName);
      }
      while (names.length < 4) {
        names.push(`동반자${names.length}`);
      }
      router.push(`/round/new?courseId=${encodeURIComponent(targetCourseId)}&players=${encodeURIComponent(names.slice(0, 4).join(','))}`);
      return;
    }

    // 5인 이상 다인원 (10인, 100인 등):
    // 1) 방장 1조 조장 고정: 방장을 맨 앞으로 이동하여 1조 1번(1조 조장)으로 배치
    const hostName = flash.hostName || ParkOnStorage.getUserDisplayName();
    const hostIdx = rawParticipants.findIndex((p) => p.name === hostName);
    let participants = [...rawParticipants];
    if (hostIdx > 0) {
      const [hostPlayer] = participants.splice(hostIdx, 1);
      participants.unshift(hostPlayer);
    }

    // 2) 2~N개 조 이상으로 자동 균등 편성 (조당 3~4명)
    const groupCount = Math.max(2, Math.ceil(participants.length / 4));
    const letters = ['A', 'B'];
    const groups: ClubGroup[] = [];

    for (let i = 1; i <= groupCount; i++) {
      const courseLetter = letters[(i - 1) % letters.length];
      groups.push({
        groupNumber: i,
        name: `${i}조`,
        startCourseLetter: courseLetter,
        leaderName: '',
        players: [],
        status: 'WAITING',
      });
    }

    participants.forEach((p, idx) => {
      const gIdx = idx % groupCount;
      const isLeader = groups[gIdx].players.length === 0;
      if (isLeader) groups[gIdx].leaderName = p.name;
      groups[gIdx].players.push({
        id: p.id || `p_${Date.now()}_${idx}`,
        name: p.name,
        isLeader,
        scores: {},
        totalStrokes: 0,
        parDiff: 0,
        holesCompleted: 0,
      });
    });

    const newRoom: ClubEventRoom = {
      id: `club-flash-${Date.now()}`,
      clubId: flash.clubId,
      clubName: flash.clubName,
      tournamentType: 'CLUB_INTERNAL',
      title: `⚡ [클럽번개] ${flash.clubName || '클럽'} ${flash.title}`,
      courseId: flash.courseId,
      courseName: flash.courseName,
      hostName: flash.hostName,
      selectedCourseLetters: letters,
      totalHoles: 18,
      targetTotalPlayers: participants.length,
      gameMode: 'STROKE',
      gameModeTitle: '정통 스트로크 (정상 타수 최저타순)',
      gameRuleNotes: `${participants.length}인 클럽 번개 라운드 (실시간 조별 전광판 및 순위)`,
      groups,
      status: 'PLAYING',
      createdAt: new Date().toISOString().split('T')[0],
    };

    // 조 편성 미리보기 및 현장 자리 맞바꾸기(Swap) 모달 열기
    setPreviewRoom(newRoom);
    setSelectedSwapPlayer(null);
    showToast(`🎯 총 ${groups.length}개 조가 자동 편성되었습니다. 자리 맞바꾸기 확인 후 시작하세요!`);
  };

  // 번개 조원 현장 맞바꾸기(Swap) 핸들러
  const handlePlayerSwapClick = (groupIndex: number, playerIndex: number) => {
    if (!previewRoom) return;
    const targetPlayer = previewRoom.groups[groupIndex]?.players[playerIndex];
    if (!targetPlayer) return;

    if (!selectedSwapPlayer) {
      // 1단계: 첫 번째 선수 선택
      setSelectedSwapPlayer({
        groupIndex,
        playerIndex,
        playerId: targetPlayer.id,
        playerName: targetPlayer.name,
      });
      showToast(`'${targetPlayer.name}' 선택됨. 맞바꿀 다른 선수를 터치하세요.`);
      return;
    }

    // 동일 인물 재선택 시 선택 취소
    if (selectedSwapPlayer.groupIndex === groupIndex && selectedSwapPlayer.playerIndex === playerIndex) {
      setSelectedSwapPlayer(null);
      showToast(`선택을 취소하였습니다.`);
      return;
    }

    // 2단계: 두 선수 자리 맞바꾸기
    const updatedGroups = previewRoom.groups.map((g) => ({
      ...g,
      players: [...g.players],
    }));

    const sourceGroup = updatedGroups[selectedSwapPlayer.groupIndex];
    const targetGroup = updatedGroups[groupIndex];

    const sourcePlayer = sourceGroup.players[selectedSwapPlayer.playerIndex];
    const targetPlayerObj = targetGroup.players[playerIndex];

    sourceGroup.players[selectedSwapPlayer.playerIndex] = targetPlayerObj;
    targetGroup.players[playerIndex] = sourcePlayer;

    // 조장 재산정: 각 조의 1번 선수(인덱스 0)를 조장으로 설정
    [sourceGroup, targetGroup].forEach((grp) => {
      grp.players.forEach((p, pIdx) => {
        p.isLeader = pIdx === 0;
      });
      if (grp.players[0]) {
        grp.leaderName = grp.players[0].name;
      }
    });

    setPreviewRoom({
      ...previewRoom,
      groups: updatedGroups,
    });
    setSelectedSwapPlayer(null);
    showToast(
      isJapanese
        ? `🔄 '${sourcePlayer.name}' ↔ '${targetPlayerObj.name}' 組の入れ替え完了！`
        : `🔄 '${sourcePlayer.name}' ↔ '${targetPlayerObj.name}' 조 맞바꾸기 완료!`
    );
  };

  // 번개 조 편성 카카오톡 단톡방 공유 복사
  const handleSharePreviewRoomKakao = async () => {
    if (!previewRoom) return;
    const text = ClubStorage.generateGroupFormationKakaoShareText(previewRoom, isJapanese);
    await copyTextToClipboard(text);
    if (isJapanese && typeof window !== 'undefined') {
      const lineUrl = `https://line.me/R/msg/text/?${encodeURIComponent(text)}`;
      window.open(lineUrl, '_blank');
    }
    showToast(
      isJapanese
        ? `📋 全組編成のLINE告知文がコピーされました！ (LINEを開きます)`
        : `📋 전체 조 편성 카톡 공지문이 복사되었습니다! 단톡방에 붙여넣기 하세요.`
    );
  };


  // 조 편성 확정 및 실시간 전광판 룸 시작
  const handleConfirmAndStartRound = () => {
    if (!previewRoom) return;
    ClubStorage.saveRoom(previewRoom);
    showToast(
      isJapanese
        ? `⛳ 組編成が確定しました！ リアルタイム電光掲示板へ移動します。`
        : `⛳ 조 편성이 확정되었습니다! 실시간 전광판으로 입장합니다.`
    );
    const roomId = previewRoom.id;
    setPreviewRoom(null);
    setSelectedSwapPlayer(null);
    router.push(`/club/${roomId}`);
  };

  // 클럽 번개 카톡/LINE 공유
  const handleShareClubFlashKakao = async (flash: FlashGathering) => {
    const text = ClubStorage.generateFlashKakaoShareText(flash, isJapanese);
    await copyTextToClipboard(text);
    if (isJapanese && typeof window !== 'undefined') {
      const lineUrl = `https://line.me/R/msg/text/?${encodeURIComponent(text)}`;
      window.open(lineUrl, '_blank');
    }
    showToast(
      isJapanese
        ? `📋 LINEクラブ共有案内文がコピーされました！ (LINEを開きます)`
        : `📋 카카오톡 클럽방 공유 안내문이 복사되었습니다! 클럽 단톡방에 붙여넣기 하세요.`
    );
  };

  // ========================================================
  // [클럽 창단 & 가입 핸들러]
  // ========================================================
  const handleCreateClubSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClubName.trim()) {
      showToast(isJapanese ? '⚠️ クラブ名を入力してください。' : '⚠️ 클럽 이름을 입력해 주세요.');
      return;
    }
    const homeCourse = allCourses.find((c) => c.id === newClubHomeCourseId) || allCourses[0];
    if (!homeCourse) {
      showToast('⚠️ 홈 구장 정보를 선택해주세요.');
      return;
    }
    const created = ClubStorage.createClub({
      name: newClubName.trim(),
      sportType: newClubSportType,
      region: newClubRegion.trim() || homeCourse.region,
      homeCourseId: homeCourse.id,
      homeCourseName: homeCourse.name,
      description: newClubDesc.trim() || `${homeCourse.name}를 중심으로 활동하는 친목 클럽입니다.`,
      presidentName: newClubPresident.trim() || '회장',
      managerName: newClubManager.trim() || '총무(본인)',
      contactPhone: newClubPhone.trim(),
      isPublic: false,
      publicRecruitConfirmed: false,
      recruitStatus: 'CLOSED',
      badgeColor: 'emerald',
    });

    refreshAllData();
    setShowCreateClubModal(false);
    setClubSubTab('SHORTCUT');
    syncClubTabUrlAndStorage('CLUBS');
    showToast(`🎉 '${created.name}' 클럽이 비공개(기본)로 창단되었습니다!`);
  };

  const handleJoinClub = (club: ParkGolfClub) => {
    const selfName = getDefaultSelfName();
    const result = ClubStorage.joinClub(club.id, selfName);
    refreshAllData();
    if (result && result.isRestored) {
      showToast(
        `🎉 '${club.name}'에 다시 오신 것을 환영합니다! 최초 가입일(${result.originalJoinedAt}) 및 과거 대회 출전 이력(${result.pastCount || 0}회)이 100% 원상 복구되었습니다!`
      );
    } else {
      showToast(`🎉 '${club.name}'에 가입되었습니다!`);
    }
  };

  // 클럽 탈퇴 요청 시 안전 2중 확인 팝업 호출
  const handleLeaveClub = (club: ParkGolfClub) => {
    setConfirmLeaveTarget(club);
  };

  // 2중 확인 팝업에서 최종 확인 클릭 시 실제 탈퇴 실행
  const handleExecuteLeaveClub = (club: ParkGolfClub) => {
    const selfName = getDefaultSelfName();
    ClubStorage.leaveClub(club.id, selfName);
    refreshAllData();
    if (managingClub?.id === club.id) setManagingClub(null);
    if (selectedClubDetail?.id === club.id) setSelectedClubDetail(null);
    setClubSettingModal(null);
    setConfirmLeaveTarget(null);
    showToast(`🚪 '${club.name}' 클럽에서 안전하게 탈퇴되었습니다. (과거 대회 이력은 비밀 보관소에 영구 보존되며 재가입 시 원상 복구됩니다)`);
  };

  // 관리자(회장·총무): 회원 탈퇴 처리(보관소 이동) 또는 영구 삭제 실행
  const handleExecuteRemoveMember = (mode: 'ARCHIVE' | 'DELETE') => {
    if (!memberRemoveTarget) return;
    const res = ClubStorage.removeClubMember(memberRemoveTarget.clubId, memberRemoveTarget.memberId, mode);
    if (res.success) {
      refreshAllData();
      if (managingClub?.id === memberRemoveTarget.clubId && res.updatedClub) {
        setManagingClub({ ...res.updatedClub });
      }
      if (selectedClubDetail?.id === memberRemoveTarget.clubId && res.updatedClub) {
        setSelectedClubDetail({ ...res.updatedClub });
      }
      showToast(
        mode === 'ARCHIVE'
          ? `🔐 '${memberRemoveTarget.memberName}' 회원이 탈퇴 처리되어 비밀 보관소로 이동되었습니다.`
          : `🗑️ '${memberRemoveTarget.memberName}' 회원이 명단에서 영구 삭제되었습니다.`
      );
      setMemberManageModal(null);
    }
    setMemberRemoveTarget(null);
  };

  // 탈퇴 회원 비밀 보관소: 원상 복귀 / 영구 삭제
  const handleRestoreArchivedMember = (clubId: string, archivedId: string, name: string) => {
    const res = ClubStorage.restoreArchivedMember(clubId, archivedId);
    if (res.success) {
      refreshAllData();
      if (managingClub?.id === clubId && res.updatedClub) {
        setManagingClub({ ...res.updatedClub });
      }
      showToast(`↩️ '${name}' 회원이 정회원 명단으로 원상 복구되었습니다.`);
    }
  };

  const handleDeleteArchivedMember = (clubId: string, archivedId: string, name: string) => {
    const res = ClubStorage.deleteArchivedMember(clubId, archivedId);
    if (res.success) {
      refreshAllData();
      if (managingClub?.id === clubId && res.updatedClub) {
        setManagingClub({ ...res.updatedClub });
      }
      showToast(`🗑️ '${name}' 보관 이력이 영구 삭제되었습니다.`);
    }
  };

  // 클럽 완전 삭제(해산) 실행
  const handleExecuteDeleteClub = (club: ParkGolfClub) => {
    const ok = ClubStorage.deleteClub(club.id);
    if (ok) {
      refreshAllData();
      if (managingClub?.id === club.id) setManagingClub(null);
      if (selectedClubDetail?.id === club.id) setSelectedClubDetail(null);
      setClubSettingModal(null);
      setConfirmDeleteClubTarget(null);
      showToast(`🗑️ '${club.name}' 클럽이 완전히 삭제(해산)되었습니다.`);
    }
  };

  // 초청 수락 및 거절 핸들러
  const handleAcceptInvite = (invitationId: string, clubName: string) => {
    const selfName = getDefaultSelfName();
    const success = ClubStorage.acceptClubInvitation(invitationId, selfName);
    if (success) {
      refreshAllData();
      showToast(`🎉 '${clubName}' 초청을 수락하여 가입 완료되었습니다!`);
    }
  };

  const handleRejectInvite = (invitationId: string, clubName: string) => {
    if (confirm(`'${clubName}' 클럽 초청을 거절하시겠습니까?`)) {
      ClubStorage.rejectClubInvitation(invitationId);
      refreshAllData();
      showToast(`'${clubName}' 클럽 초청을 사양했습니다.`);
    }
  };

  // 가입 승인 (수락 -> 정회원으로 등록)
  const handleApproveMember = (clubId: string, pendingId: string, applicantName: string) => {
    const success = ClubStorage.approveMember(clubId, pendingId);
    if (success) {
      refreshAllData();
      const updated = ClubStorage.getClubById(clubId);
      if (updated && managingClub?.id === clubId) {
        setManagingClub(updated);
      }
      showToast(`🎉 ${applicantName}님이 정회원으로 가입 승인되었습니다!`);
    }
  };

  // [대표님 지시] 대기 신청자 전체 1초 일괄 승인
  const handleApproveAllPendingMembers = (clubId: string) => {
    const count = ClubStorage.approveAllPendingMembers(clubId);
    if (count > 0) {
      refreshAllData();
      const updated = ClubStorage.getClubById(clubId);
      if (updated && managingClub?.id === clubId) {
        setManagingClub(updated);
      }
      showToast(`🎉 대기 신청자 ${count}명 전원이 정회원으로 1초 일괄 승인되었습니다!`);
    }
  };

  // 가입 거절
  const handleRejectMember = (clubId: string, pendingId: string, applicantName: string) => {
    if (confirm(`${applicantName}님의 가입 신청을 거절하시겠습니까?`)) {
      ClubStorage.rejectMember(clubId, pendingId);
      refreshAllData();
      const updated = ClubStorage.getClubById(clubId);
      if (updated && managingClub?.id === clubId) {
        setManagingClub(updated);
      }
      showToast(`${applicantName}님의 가입 신청이 거절되었습니다.`);
    }
  };

  // 직책 임명 및 위임 (회장 / 총무 / 회장 겸 총무 / 부회장 / 감사 / 이사 / 경기위원장 / 맞춤직책 / 일반 회원)
  const handleAssignRole = (
    clubId: string,
    memberId: string,
    newRole: string,
    customRoleName?: string,
    memberName?: string
  ) => {
    const roleLabel = customRoleName?.trim()
      ? customRoleName.trim()
      : newRole === 'PRESIDENT_MANAGER'
      ? '회장 겸 총무'
      : newRole === 'PRESIDENT'
      ? '회장'
      : newRole === 'VICE_PRESIDENT'
      ? '부회장'
      : newRole === 'MANAGER'
      ? '총무'
      : newRole === 'ASSISTANT_MANAGER'
      ? '총무 보조'
      : newRole === 'AUDITOR'
      ? '감사'
      : newRole === 'DIRECTOR'
      ? '이사'
      : newRole === 'CAPTAIN'
      ? '경기위원장'
      : '일반 회원';

    const effectiveCustom =
      newRole === 'PRESIDENT_MANAGER' ? '회장 겸 총무' : customRoleName;
    const success = ClubStorage.updateMemberRole(clubId, memberId, newRole, effectiveCustom);
    if (success) {
      refreshAllData();
      const updated = ClubStorage.getClubById(clubId);
      if (updated && managingClub?.id === clubId) {
        setManagingClub({ ...updated });
      }
      if (updated && selectedClubDetail?.id === clubId) {
        setSelectedClubDetail({ ...updated });
      }
      showToast(`🎖️ '${memberName || '회원'}'님이 '${roleLabel}'(으)로 임명되었습니다.`);
      setRoleModalMember(null);
      setCustomRoleInput('');
    }
  };

  // 총무 보조 권한 허용/해제 토글 (인원 제한 없이 몇 명이든 허용 가능)
  const handleToggleAssistantPermission = (
    clubId: string,
    memberId: string,
    memberName?: string,
    nextGranted?: boolean
  ) => {
    const success = ClubStorage.toggleAssistantManagerPermission(clubId, memberId, nextGranted);
    if (success) {
      refreshAllData();
      const updated = ClubStorage.getClubById(clubId);
      if (updated && managingClub?.id === clubId) {
        setManagingClub({ ...updated });
      }
      if (updated && selectedClubDetail?.id === clubId) {
        setSelectedClubDetail({ ...updated });
      }
      const updatedMember = updated?.members.find((m) => m.id === memberId);
      const isNowGranted = Boolean(updatedMember?.hasAssistantManagerPermission);
      setRoleModalMember((prev) =>
        prev && prev.memberId === memberId
          ? {
              ...prev,
              currentRole: updatedMember?.role || prev.currentRole,
              customRoleName: updatedMember?.customRoleName,
              hasAssistantManagerPermission: isNowGranted,
            }
          : prev
      );
      showToast(
        isNowGranted
          ? `🔑 '${memberName || '회원'}'님에게 총무 권한이 부여되었습니다.`
          : `🔒 '${memberName || '회원'}'님의 총무 권한이 해제되었습니다.`
      );
    }
  };

  // 대항전 개설 및 대표 선수단 확정 등록
  const handleCreateClubMatchSubmit = (club: ParkGolfClub) => {
    if (matchSelectedMemberIds.length === 0) {
      showToast(isJapanese ? '⚠️ 対抗戦に出場する選手を最低1名以上選択してください。' : '⚠️ 대항전에 출전할 선수를 최소 1명 이상 선택해 주세요.');
      return;
    }

    const opponentClub = clubs.find((c) => c.id === matchOpponentClubId);
    const opponentName = opponentClub ? opponentClub.name.replace(' 파크골프 클럽', '').replace(' 클럽', '') : '도전팀';
    const hostName = club.name.replace(' 파크골프 클럽', '').replace(' 클럽', '');
    const titleText = matchOpponentClubId === 'OPEN'
      ? `[도전팀 구함] ${hostName} 친선 교류전 (${matchPlayerQuota}인전) ⚔️`
      : `${hostName} vs ${opponentName} ${matchPlayerQuota * 2}인 친선 대항전 ⚔️`;

    const selectedMembers = club.members.filter((m) => matchSelectedMemberIds.includes(m.id));
    const players: ClubPlayer[] = selectedMembers.map((m, idx) => ({
      id: `p_${Date.now()}_${idx}`,
      name: `[${hostName}] ${m.name}`,
      isLeader: idx === 0,
      scores: {},
      totalStrokes: 0,
      parDiff: 0,
      holesCompleted: 0,
      gender: 'M',
      handicapTier: 'INTERMEDIATE',
    }));

    const optimal = ClubStorage.calculateOptimalGroups(players.length);
    const groups: ClubGroup[] = [];
    let pIdx = 0;
    for (let i = 0; i < optimal.groupCount; i++) {
      const cap = optimal.distribution[i] || 4;
      const grpPlayers = players.slice(pIdx, pIdx + cap);
      pIdx += cap;
      groups.push({
        groupNumber: i + 1,
        name: `${i + 1}조`,
        startCourseLetter: 'A',
        players: grpPlayers,
        leaderName: grpPlayers[0]?.name || '',
        status: 'WAITING',
      });
    }

    const newRoom: ClubEventRoom = {
      id: `match_${Date.now()}`,
      title: titleText,
      clubId: club.id,
      clubName: club.name,
      courseId: club.homeCourseId,
      courseName: club.homeCourseName,
      hostName: club.managerName || club.presidentName || '클럽 집행부',
      selectedCourseLetters: ['A', 'B'],
      totalHoles: 18,
      targetTotalPlayers: matchPlayerQuota * (matchOpponentClubId === 'OPEN' ? 1 : 2),
      status: 'RECRUITING',
      createdAt: new Date().toISOString().split('T')[0],
      groups,
      waitingPool: [],
      gameMode: 'NEW_PERIO',
      tournamentType: 'CLUB_MATCH',
      participatingClubs: [
        { clubId: club.id, clubName: club.name },
        { clubId: opponentClub ? opponentClub.id : 'OPEN', clubName: opponentClub ? opponentClub.name : '도전 대기팀' },
      ],
    };

    ClubStorage.saveRoom(newRoom);
    refreshAllData();
    setManagingClub(null);
    transitionClubView({ activeHubTab: 'TOURNAMENTS', tournamentViewMode: 'LIVE_BOARD' });
    setJustCreatedId(newRoom.id);
    setCreatedSuccessRoom(newRoom);
    setCopiedSuccessInvite(false);
    showToast(`⚔️ '${titleText}'이 개설되었습니다! 우리 클럽 출전 선수 ${players.length}명이 등록되었습니다.`);
  };

  // 회원 회비(입회비·연회비·월별·특별회비) 납부 상태 및 금액 변경 핸들러 (회계 자동 연동)
  const buildMemberDuesDraft = (
    targetClub: ParkGolfClub,
    member: ClubMember
  ): Record<string, { paid: boolean; amount: number }> => {
    const draft: Record<string, { paid: boolean; amount: number }> = {
      ...(member.duesByPeriod || {}),
    };
    const nowAnnualKey = `ANNUAL-${new Date().getFullYear()}`;
    if (!draft[nowAnnualKey]) {
      const annualSt = ClubStorage.getMemberDuesForPeriod(targetClub, member, nowAnnualKey);
      draft[nowAnnualKey] = { paid: annualSt.paid, amount: annualSt.amount };
    }
    if (!draft.JOIN_FEE && targetClub.duesPolicy?.useJoinFee) {
      const jfSt = ClubStorage.getMemberDuesForPeriod(targetClub, member, 'JOIN_FEE');
      draft.JOIN_FEE = { paid: jfSt.paid, amount: jfSt.amount };
    }
    return draft;
  };

  const getSelectableDuesPeriods = (targetClub?: ParkGolfClub | null): string[] => {
    const monthSet = new Set<string>();
    const now = new Date();
    const nowAnnualKey = `ANNUAL-${now.getFullYear()}`;
    const specialYearKey = `SPECIAL-${now.getFullYear()}`;
    for (let offset = -3; offset <= 12; offset++) {
      const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      monthSet.add(ym);
    }
    if (
      targetClub?.activeDuesPeriod &&
      targetClub.activeDuesPeriod !== 'ANNUAL' &&
      targetClub.activeDuesPeriod !== nowAnnualKey &&
      targetClub.activeDuesPeriod !== specialYearKey &&
      targetClub.activeDuesPeriod !== 'JOIN_FEE'
    ) {
      monthSet.add(targetClub.activeDuesPeriod);
    }
    const annualKeys = new Set<string>([nowAnnualKey]);
    const specialKeys = new Set<string>([specialYearKey]);
    (targetClub?.members || []).forEach((m) => {
      if (m.duesByPeriod && typeof m.duesByPeriod === 'object') {
        Object.keys(m.duesByPeriod).forEach((k) => {
          if (k && k.startsWith('SPECIAL-')) {
            specialKeys.add(k);
          } else if (k && /^ANNUAL-\d{4}$/.test(k)) {
            annualKeys.add(k);
          } else if (k && k !== 'ANNUAL' && k !== 'JOIN_FEE') {
            monthSet.add(k);
          }
        });
      }
    });
    const sortedMonths = Array.from(monthSet).sort((a, b) => a.localeCompare(b));
    const joinKeys = targetClub?.duesPolicy?.useJoinFee ? ['JOIN_FEE'] : [];
    return [...joinKeys, ...Array.from(annualKeys).sort(), ...Array.from(specialKeys).sort(), ...sortedMonths];
  };

  const openMemberDuesPopup = (
    targetClub: ParkGolfClub,
    member: ClubMember,
    overridePeriodKey?: string,
    overrideInitialTab?: DuesEditorTabType
  ) => {
    const pKey = overridePeriodKey || targetClub.activeDuesPeriod || `ANNUAL-${new Date().getFullYear()}`;
    const st = ClubStorage.getMemberDuesForPeriod(targetClub, member, pKey);
    const rb = getRoleBadge(member.role, member.customRoleName);
    setMemberDuesModal({
      clubId: targetClub.id,
      clubName: targetClub.name,
      memberId: member.id,
      memberName: member.name,
      memberRole: member.role || 'MEMBER',
      memberCustomRoleName: member.customRoleName || '',
      roleBadgeText: rb.text,
      periodKey: pKey,
      initialTab: overrideInitialTab,
      paid: st.paid,
      amount: String(st.amount),
      duesDraft: buildMemberDuesDraft(targetClub, member),
    });
  };

  const handleChangeClubActiveDuesPeriod = (clubId: string, nextPeriodKey: string) => {
    const updated = ClubStorage.updateClubDuesConfig(clubId, { activeDuesPeriod: nextPeriodKey });
    if (updated) {
      if (managingClub?.id === clubId) setManagingClub({ ...updated });
      if (selectedClubDetail?.id === clubId) setSelectedClubDetail({ ...updated });
      setClubs(ClubStorage.getAllClubs());
    }
  };

  const handleToggleMemberDues = (
    clubId: string,
    memberId: string,
    newPaidStatus: boolean,
    memberName: string,
    periodKey?: string,
    explicitAmount?: number
  ) => {
    const clubObj = ClubStorage.getClubById(clubId);
    const effectivePeriod = periodKey || clubObj?.activeDuesPeriod || 'ANNUAL';
    const updated = ClubStorage.setMemberPeriodDues(
      clubId,
      memberId,
      effectivePeriod,
      newPaidStatus,
      explicitAmount
    );
    if (updated) {
      refreshAllData();
      if (managingClub?.id === clubId) {
        setManagingClub({ ...updated });
      }
      if (selectedClubDetail?.id === clubId) {
        setSelectedClubDetail({ ...updated });
      }
      const pLabel = ClubStorage.formatDuesPeriodLabel(effectivePeriod);
      const savedMember = updated.members.find((x) => x.id === memberId);
      const st = savedMember
        ? ClubStorage.getMemberDuesForPeriod(updated, savedMember, effectivePeriod)
        : null;
      showToast(
        newPaidStatus
          ? `💰 '${memberName}'님 [${pLabel}] ${st ? `${st.amount.toLocaleString()}원 ` : ''}납부가 회계 수입에 즉시 반영되었습니다.`
          : `⏳ '${memberName}'님 [${pLabel}] 상태가 미납으로 변경되었습니다.`
      );
    }
  };

  // 클럽 연회비 기준 금액 변경
  const handleUpdateAnnualDuesAmount = (clubId: string, amountStr: string) => {
    const num = parseInt(amountStr.replace(/[^0-9]/g, ''), 10);
    if (isNaN(num) || num < 0) return;
    const success = ClubStorage.updateClubAnnualDues(clubId, num);
    if (success) {
      refreshAllData();
      const updated = ClubStorage.getClubById(clubId);
      if (updated && managingClub?.id === clubId) {
        setManagingClub(updated);
      }
      showToast(`💰 클럽 기준 연회비가 '${num.toLocaleString()}원'으로 설정되었습니다.`);
    }
  };

  // 회장/총무 클럽 통합 관리실 오픈 (오픈 즉시 클라우드 최신 명단·가입신청 동기화!)
  const handleOpenClubManagement = (club: ParkGolfClub, defaultTab: 'PENDING' | 'MEMBERS' | 'DUES' = 'MEMBERS') => {
    setManagingClub(club);
    setManagingClubTab(defaultTab);
    setEditRecruitStatus(club.recruitStatus || (club.isPublic === true ? 'RECRUITING' : 'CLOSED'));
    setEditRecruitQuota(club.recruitQuota !== undefined ? club.recruitQuota : 5);
    setEditRecruitDate(club.recruitTargetDate || '');
    setEditRecruitNotes(club.recruitNotes || '');
    ClubStorage.fetchClubsFromSupabase()
      .then((list) => {
        const latest = list.find((c) => c.id === club.id);
        if (latest) {
          refreshAllData();
          setManagingClub((prev) => (prev && prev.id === club.id ? { ...latest } : prev));
        }
      })
      .catch(() => {});
  };

  // 단원(회원) 모집 설정 저장
  const handleSaveRecruitmentSettings = () => {
    if (!managingClub) return;
    const updated = ClubStorage.updateClubRecruitment(managingClub.id, {
      recruitStatus: editRecruitStatus,
      recruitQuota: Number(editRecruitQuota) || 0,
      recruitTargetDate: editRecruitDate.trim(),
      recruitNotes: editRecruitNotes.trim(),
    });
    if (updated) {
      setManagingClub(updated);
      refreshAllData();
      showToast(`📢 '${managingClub.name}' 신규 단원 모집 설정이 저장되었습니다.`);
    }
  };

  // 카카오톡 클럽 가입 초청장 복사 (복사 즉시 클라우드에 최신 클럽 명부 업로드하여 타 기기 열람 100% 보장)
  const handleCopyClubInvite = async (e: React.MouseEvent, club: ParkGolfClub) => {
    e.stopPropagation();
    ClubStorage.syncClubToSupabase(club).catch(() => {});
    const text = ClubStorage.generateClubInviteText(club);
    const success = await copyTextToClipboard(text);

    // 버튼 인플레이스 시각 피드백 (3초간 복사 완료 표시)
    setCopiedClubId(club.id);
    setTimeout(() => setCopiedClubId(null), 3000);

    // 하단 플로팅 토스트 표시
    showToast(
      success
        ? `✅ '${club.name}' 카톡 초청장이 복사되었습니다! 카톡에 붙여넣기 하세요.`
        : `📢 '${club.name}' 초청장이 열렸습니다. 아래 창에서 문구를 확인하고 공유하세요.`
    );

    // 초청장 전문 미리보기 및 카카오톡 바로 전송 모달 오픈
    setInviteModalClub(club);
  };

  // 클럽 가입 신청서 제출
  const handleSubmitJoinApplication = (e: React.FormEvent) => {
    e.preventDefault();
    if (!applyingClub) return;
    if (!applicantName.trim()) {
      showToast(isJapanese ? '⚠️ お名前を入力してください。' : '⚠️ 성함을 입력해 주세요.');
      return;
    }
    ClubStorage.requestJoinClub(applyingClub.id, {
      name: applicantName.trim(),
      phone: applicantPhone.trim(),
      message: applicantMessage.trim(),
    });
    refreshAllData();
    const appliedClubName = applyingClub.name;
    setApplyingClub(null);
    setShowClubBrowseModal(false);
    showToast(
      isJapanese
        ? `📨 '${appliedClubName}'への加入申請が完了しました。総務の承認後に正会員として登録されます。`
        : `📨 '${appliedClubName}'에 가입 신청이 완료되었습니다. 총무님 승인 후 정회원으로 등록됩니다.`
    );
  };

  // 초청장 링크로 즉시 가입
  const handleDirectJoinByInvite = (club: ParkGolfClub) => {
    const myName = applicantName || getDefaultSelfName() || (isJapanese ? '会員' : '회원');
    ClubStorage.directJoinViaInvite(club.id, {
      name: myName,
      phone: applicantPhone || '',
    });
    refreshAllData();
    setShowClubBrowseModal(false);
    showToast(
      isJapanese
        ? `🎉 '${club.name}'に正会員として即時加入しました！`
        : `🎉 '${club.name}'에 즉시 정회원으로 가입되었습니다!`
    );
  };

  // ========================================================
  // [클럽 기반 공식 대회/월례회 개설 핸들러]
  // ========================================================
  const handleCreateTournamentForClub = (club: ParkGolfClub) => {
    setTournamentClubId(club.id);
    setSelectedCourseId(club.homeCourseId);
    setTitle(`[${club.name}] 정기 월례회`);
    setCreateModalSource('MANAGING_CLUB');
    handleTabSwitch('TOURNAMENTS');
    setShowCreateModal(true);
    showToast(
      isJapanese
        ? `🏆 '${club.name}' 公式大会・月例会開設画面へ移動しました。`
        : `🏆 '${club.name}' 공식 대회/월례회 개설 화면으로 이동했습니다.`
    );
  };

  // 새로 개설된 대회 카톡/LINE 초대장 복사
  const handleCopySuccessInvite = async () => {
    if (!createdSuccessRoom) return;
    const text = ClubStorage.generateKakaoShareText(createdSuccessRoom, isJapanese);
    await copyTextToClipboard(text);
    if (isJapanese && typeof window !== 'undefined') {
      const lineUrl = `https://line.me/R/msg/text/?${encodeURIComponent(text)}`;
      window.open(lineUrl, '_blank');
    }
    setCopiedSuccessInvite(true);
    showToast(
      isJapanese
        ? `📢 '${createdSuccessRoom.title}' LINE招待状がコピーされました！ (LINEを開きます)`
        : `📢 '${createdSuccessRoom.title}' 카톡 초대장이 복사되었습니다! 카톡에 붙여넣기 하세요.`
    );
    setTimeout(() => setCopiedSuccessInvite(false), 4000);
  };

  // 카카오톡 / LINE 초대장 복사
  const handleCopyInvite = async (e: React.MouseEvent, room: ClubEventRoom) => {
    e.stopPropagation();
    const text = ClubStorage.generateKakaoShareText(room, isJapanese);
    await copyTextToClipboard(text);
    if (isJapanese && typeof window !== 'undefined') {
      const lineUrl = `https://line.me/R/msg/text/?${encodeURIComponent(text)}`;
      window.open(lineUrl, '_blank');
    }
    setCopiedRoomId(room.id);
    setTimeout(() => setCopiedRoomId(null), 3000);
    showToast(
      isJapanese
        ? `📢 '${room.title}' LINE招待状がコピーされました！ (LINEを開きます)`
        : `📢 '${room.title}' 카톡 초대장이 복사되었습니다! 카톡에 붙여넣기 하세요.`
    );
  };

  // 모임 방 정보 수정 모달 열기
  const handleOpenEditModal = (room: ClubEventRoom) => {
    setEditingRoom(room);
    setEditTitle(room.title);
    setEditHostName(room.hostName);
    setEditTargetPlayers(room.targetTotalPlayers || room.groups.length * 4);
    setEditStatus(room.status || 'PLAYING');
    setEditEntryFee(typeof room.entryFee === 'number' ? room.entryFee : 10000);
    setEditBankAccount(room.bankAccount || '');
    setEditGameMode(room.gameMode || 'STROKE');
    setEditGameRuleNotes(room.gameRuleNotes || '');
    setEditTieRule(room.tieRule ? { ...DEFAULT_TIE_RULE, ...room.tieRule } : { ...DEFAULT_TIE_RULE });
  };

  // 모임 방 정보 수정 저장
  const handleSaveRoomEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRoom) return;
    const updated = ClubStorage.updateRoom(editingRoom.id, {
      title: editTitle.trim() || editingRoom.title,
      hostName: editHostName.trim() || editingRoom.hostName,
      targetTotalPlayers: editTargetPlayers,
      status: editStatus,
      entryFee: Number(editEntryFee) || 0,
      bankAccount: editBankAccount.trim(),
      gameMode: editGameMode,
      gameRuleNotes: editGameRuleNotes.trim(),
      tieRule: editTieRule,
    });
    if (updated) {
      refreshAllData();
      showToast(`'${updated.title}' 모임 정보가 수정되었습니다.`);
    }
    setEditingRoom(null);
  };

  // 모임 방 삭제 확정
  const handleConfirmDelete = () => {
    if (!roomToDelete) return;
    const delTitle = roomToDelete.title;
    ClubStorage.deleteRoom(roomToDelete.id);
    refreshAllData();
    setRoomToDelete(null);
    showToast(`'${delTitle}' 모임 방이 삭제되었습니다.`);
  };

  // 내 가입 클럽 목록 필터링 (현재 앱 모드 PARK / GOLF에 따라 100% 자동 분리)
  const visibleClubs =
    sportMode === 'GOLF'
      ? clubs.filter((c) => c.sportType === 'GOLF')
      : clubs.filter((c) => c.sportType !== 'GOLF');
  const myClubs = visibleClubs.filter((c) => myClubIds.includes(c.id));
  const otherClubs = visibleClubs.filter((c) => !myClubIds.includes(c.id));

  // --- 스마트 'N' 알림 상태 판별 로직 (대표님 맞춤: 번개/대회/클럽 독립 감지) ---
  // 1. 번개 모임 활성 여부 (개인 1촌 번개 vs 클럽 전용 번개)
  const hasActive1ChonFlash = Boolean(
    lightningRounds.some((r) => r.status === 'RECRUITING' || r.status === 'FULL') ||
    flashGatherings.some((f) => f.type === 'OPEN' && f.status !== 'CLOSED')
  );
  const hasActiveClubFlash = Boolean(
    flashGatherings.some((f) => f.type === 'CLUB_ONLY' && f.status !== 'CLOSED' && myClubIds.includes(f.clubId || ''))
  );
  const hasFlashNotice = hasActive1ChonFlash || hasActiveClubFlash;

  // 대회·대항전 전용 목록 (클럽 자체 정기월례회 CLUB_INTERNAL 제외 + 종료/기한만료 자동 제외)
  const tournamentRooms = rooms.filter(
    (r) =>
      (r.tournamentType === 'CLUB_MATCH' || r.tournamentType === 'REGIONAL_OPEN') &&
      !ClubStorage.isRoomExpired(r)
  );

  // 2. 새 대회/대항전 활성 여부 (클럽 대항전 및 시·도 단위 공식대회)
  const hasTournamentNotice = Boolean(
    tournamentRooms.some((r) => r.status === 'PLAYING' || r.status === 'RECRUITING')
  );

  // 3. 클럽 자체 공지/초청장/승인대기/소속 클럽 활동 여부
  const hasClubNotice = Boolean(
    clubInvitations.length > 0 ||
    hasActiveClubFlash ||
    rooms.some((r) => r.tournamentType === 'CLUB_INTERNAL' && myClubIds.includes(r.clubId || '') && (r.status === 'PLAYING' || r.status === 'RECRUITING')) ||
    myClubs.some((c) => (c.pendingMembers?.length || 0) > 0)
  );

  return (
    <div className="p-3 max-w-xl mx-auto space-y-3 pb-12">
      {/* 안내 토스트 피드백 (스크롤 위치와 상관없이 화면 하단에 항상 고정 플로팅) */}
      {toastMessage && (
        <div className="fixed bottom-6 inset-x-4 max-w-sm mx-auto z-[9999] bg-stone-950/95 backdrop-blur-sm text-white text-xs font-black p-4 rounded-2xl shadow-2xl border-2 border-emerald-400 flex items-center justify-between animate-bounce">
          <div className="flex items-center gap-2.5 min-w-0">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            <span className="leading-snug">{toastMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="text-stone-400 hover:text-white font-bold ml-2 text-sm cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>
      )}

      {/* 파키 앱 (PARKY APP) 3대 소셜 & 대회 통합 관제 센터 타이틀 바 (군더더기 텍스트 완전 제거) */}
      <div className="px-4 py-3 bg-gradient-to-r from-emerald-950 via-purple-950 to-stone-900 border-2 border-emerald-400/40 rounded-2xl shadow-sm text-white flex items-center justify-between">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-lg shrink-0">⛳</span>
          <h1 className="text-xs sm:text-sm font-black text-amber-300 tracking-tight truncate">
            {isJapanese ? 'PARKY (パキ) クラブ・大会・交流センター' : '파키 앱 클럽 · 정기전 · 번개 모임 센터'}
          </h1>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <Link
            href="/host"
            data-testid="link-club-to-host-hub"
            className="px-2.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 font-black text-[11px] transition shrink-0 shadow-xs"
          >
            🎙️ 유튜버·기업 대회 주최관 ▸
          </Link>
          <button
            type="button"
            onClick={() => navigateBackOneStep(router, '/')}
            className="p-1.5 text-stone-400 hover:text-white hover:bg-white/10 rounded-xl transition cursor-pointer shrink-0"
            title={isJapanese ? "閉じる" : "닫기"}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 2. 클럽 & 대회 & 번개 3대 핵심 탭 */}
      <section className="bg-white p-1.5 rounded-2xl border-2 border-stone-200 shadow-sm grid grid-cols-3 gap-1.5">
        {/* 탭 1: 내 클럽 바로가기 */}
        <button
          type="button"
          onClick={() => handleTabSwitch('CLUBS')}
          className={`relative py-2.5 px-1 rounded-xl text-xs font-black transition flex flex-col items-center justify-center gap-1 cursor-pointer border ${
            activeHubTab === 'CLUBS'
              ? 'bg-gradient-to-b from-emerald-600 to-emerald-800 text-white border-emerald-900 shadow-md ring-2 ring-emerald-400/40'
              : 'bg-stone-50 hover:bg-stone-100 text-stone-700 border-stone-200'
          }`}
        >
          {hasClubNotice && (
            <span
              className="absolute top-1 right-1.5 w-3.5 h-3.5 bg-red-600 text-white text-[8.5px] font-black rounded-full flex items-center justify-center shadow-xs animate-pulse ring-1.5 ring-white shrink-0"
              title={isJapanese ? "所属クラブの通知/集まり/招待" : "소속 클럽 공지/모임/초청 알림"}
            >
              N
            </span>
          )}
          <Building2 className={`w-4 h-4 ${activeHubTab === 'CLUBS' ? 'text-amber-300' : 'text-emerald-700'}`} />
          <span className="whitespace-nowrap font-extrabold text-[11px]">{isJapanese ? 'クラブ' : '클럽'}</span>
          <span
            className={`text-[9px] px-1.5 py-0.2 rounded-full font-bold ${
              activeHubTab === 'CLUBS' ? 'bg-emerald-950 text-amber-300' : 'bg-stone-200 text-stone-600'
            }`}
          >
            {myClubs.length}{isJapanese ? '所属' : '개 소속'}
          </span>
        </button>

        {/* 탭 2: 새 대회 개설 */}
        <button
          type="button"
          onClick={() => handleTabSwitch('TOURNAMENTS')}
          className={`relative py-2.5 px-1 rounded-xl text-xs font-black transition flex flex-col items-center justify-center gap-1 cursor-pointer border ${
            activeHubTab === 'TOURNAMENTS'
              ? 'bg-gradient-to-b from-purple-700 to-purple-900 text-white border-purple-950 shadow-md ring-2 ring-purple-400/40'
              : 'bg-stone-50 hover:bg-stone-100 text-stone-700 border-stone-200'
          }`}
        >
          {hasTournamentNotice && (
            <span
              className="absolute top-1 right-1.5 w-3.5 h-3.5 bg-red-600 text-white text-[8.5px] font-black rounded-full flex items-center justify-center shadow-xs animate-pulse ring-1.5 ring-white shrink-0"
              title={isJapanese ? "進行/募集中の新大会・対抗戦通知" : "진행/모집 중인 새 대회·대항전 알림"}
            >
              N
            </span>
          )}
          <Swords className={`w-4 h-4 ${activeHubTab === 'TOURNAMENTS' ? 'text-yellow-300' : 'text-purple-700'}`} />
          <span className="whitespace-nowrap font-extrabold text-[11px]">{isJapanese ? '大会・対抗戦' : '대회·대항전'}</span>
          <span
            className={`text-[9px] px-1.5 py-0.2 rounded-full font-bold ${
              activeHubTab === 'TOURNAMENTS' ? 'bg-purple-950 text-yellow-300' : 'bg-stone-200 text-stone-600'
            }`}
          >
            {isJapanese ? '対抗・公式・公開' : '클럽간·공식·공개'}
          </span>
        </button>

        {/* 탭 3: 번개 모임 갖기 */}
        <button
          type="button"
          onClick={() => handleTabSwitch('FLASH')}
          className={`relative py-2.5 px-1 rounded-xl text-xs font-black transition flex flex-col items-center justify-center gap-1 cursor-pointer border ${
            activeHubTab === 'FLASH'
              ? 'bg-gradient-to-b from-amber-500 to-amber-700 text-stone-950 border-amber-800 shadow-md ring-2 ring-amber-300/60'
              : 'bg-stone-50 hover:bg-stone-100 text-stone-700 border-stone-200'
          }`}
        >
          {hasFlashNotice && (
            <span
              className="absolute top-1 right-1.5 w-3.5 h-3.5 bg-red-600 text-white text-[8.5px] font-black rounded-full flex items-center justify-center shadow-xs animate-pulse ring-1.5 ring-white shrink-0"
              title={isJapanese ? "進行/募集中の仲間ラウンド通知" : "진행/모집 중인 번개 모임 알림"}
            >
              N
            </span>
          )}
          <Zap className={`w-4 h-4 ${activeHubTab === 'FLASH' ? 'text-stone-950 fill-stone-950' : 'text-amber-600'}`} />
          <span className="whitespace-nowrap font-extrabold text-[11px]">{isJapanese ? '仲間ラウンド' : '번개 모임'}</span>
          <span
            className={`text-[9px] px-1.5 py-0.2 rounded-full font-black ${
              activeHubTab === 'FLASH' ? 'bg-amber-950 text-amber-300' : 'bg-stone-200 text-stone-600'
            }`}
          >
            {isJapanese ? '招集・交流' : '1촌·동호인'}
          </span>
        </button>
      </section>

      {/* ========================================================================= */}
      {/* 탭 1: [클럽 바로가기] (내 클럽 목록, 새 클럽 창단, 전국 클럽 탐색 및 가입) */}
      {/* ========================================================================= */}
      {activeHubTab === 'CLUBS' && (
        <div className="space-y-3 animate-fadeIn">
          {/* 현재 앱 모드에 따른 100% 자동 분리 안내 배지 */}
          <div
            data-testid="club-sport-filter"
            className={`px-3.5 py-2 rounded-2xl border text-xs font-black flex items-center justify-between ${
              sportMode === 'GOLF'
                ? 'bg-slate-900 text-teal-200 border-teal-500/40'
                : 'bg-emerald-900 text-emerald-100 border-emerald-500/40'
            }`}
          >
            <span>
              {sportMode === 'GOLF'
                ? (isJapanese ? '🏌️ 一般ゴルフ クラブ専用スペース (パークゴルフと自動分離)' : '🏌️ 일반골프 동호회 전용 공간 (파크골프 클럽 자동 분리)')
                : '⛳ 파크골프 동호회 전용 공간 (일반골프 클럽 자동 분리)'}
            </span>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/15">
              {sportMode === 'GOLF' ? 'GOLF' : 'PARK'}
            </span>
          </div>
          {/* 대표님 요청: 클럽 3대 서브 탭 (클럽 바로가기 / 새 클럽 창단하기 / 클럽 찾아보기 가입) */}
          <div className="bg-white p-1.5 rounded-2xl border-2 border-stone-200 shadow-xs grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => transitionClubView({ activeHubTab: 'CLUBS', clubSubTab: 'SHORTCUT' })}
              className={`relative py-2 px-1 rounded-xl text-xs font-black transition flex flex-col items-center justify-center gap-1 cursor-pointer border ${
                clubSubTab === 'SHORTCUT'
                  ? 'bg-gradient-to-b from-emerald-600 to-emerald-800 text-white border-emerald-900 shadow-md ring-2 ring-emerald-400/40'
                  : 'bg-stone-50 hover:bg-stone-100 text-stone-700 border-stone-200'
              }`}
            >
              {hasClubNotice && (
                <span
                  className="absolute top-1 right-1.5 w-3.5 h-3.5 bg-red-600 text-white text-[8px] font-black rounded-full flex items-center justify-center shadow-xs animate-pulse ring-1 ring-white shrink-0"
                  title={isJapanese ? "新しい所属クラブ通知あり" : "새로운 소속 클럽 알림 있음"}
                >
                  N
                </span>
              )}
              <Building2 className={`w-4 h-4 ${clubSubTab === 'SHORTCUT' ? 'text-amber-300' : 'text-emerald-700'}`} />
              <span className="whitespace-nowrap font-extrabold text-[11px]">{isJapanese ? '所属クラブ' : '내 소속 클럽'}</span>
            </button>

            <button
              type="button"
              onClick={() => transitionClubView({ activeHubTab: 'CLUBS', clubSubTab: 'CREATE' })}
              className={`py-2 px-1 rounded-xl text-xs font-black transition flex flex-col items-center justify-center gap-1 cursor-pointer border ${
                clubSubTab === 'CREATE'
                  ? 'bg-gradient-to-b from-amber-500 to-amber-700 text-stone-950 border-amber-800 shadow-md ring-2 ring-amber-300/60'
                  : 'bg-stone-50 hover:bg-stone-100 text-stone-700 border-stone-200'
              }`}
            >
              <Plus className={`w-4 h-4 ${clubSubTab === 'CREATE' ? 'text-stone-950' : 'text-amber-600'}`} />
              <span className="whitespace-nowrap font-extrabold text-[11px]">{isJapanese ? '新クラブ創設' : '새 클럽 창단'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                transitionClubView({ activeHubTab: 'CLUBS', clubSubTab: 'BROWSE' });
                setShowClubBrowseModal(true);
              }}
              className={`py-2 px-1 rounded-xl text-xs font-black transition flex flex-col items-center justify-center gap-1 cursor-pointer border ${
                clubSubTab === 'BROWSE'
                  ? 'bg-gradient-to-b from-purple-700 to-purple-900 text-white border-purple-950 shadow-md ring-2 ring-purple-400/40'
                  : 'bg-stone-50 hover:bg-stone-100 text-stone-700 border-stone-200'
              }`}
            >
              <Search className={`w-4 h-4 ${clubSubTab === 'BROWSE' ? 'text-amber-300' : 'text-purple-700'}`} />
              <span className="whitespace-nowrap font-extrabold text-[11px]">{isJapanese ? 'クラブ検索・加入' : '클럽 찾기·가입'}</span>
            </button>
          </div>

          {/* ===================================================================== */}
          {/* 서브 탭 1: 클럽 바로가기 */}
          {/* ===================================================================== */}
          {clubSubTab === 'SHORTCUT' && (
            <div className="space-y-3 animate-fadeIn">
              {/* ⛳ [NEW] 실시간 기동된 내 대회 조 4인 대기실 원터치 입장 배너 */}
              {(() => {
                const selfName = (ParkOnStorage.getUserDisplayName() || '').trim();
                if (!selfName) return null;
                for (const r of rooms) {
                  if (r.status === 'PLAYING') {
                    for (const g of r.groups) {
                      if (g.linkedRoundRoomId && g.players.some((p) => p.name.includes(selfName) || selfName.includes(p.name))) {
                        return (
                          <div className="bg-gradient-to-r from-emerald-600 via-teal-700 to-emerald-800 text-white rounded-2xl p-4 shadow-lg border-2 border-emerald-300 space-y-2.5 animate-fadeIn">
                            <div className="flex items-center justify-between">
                              <span className="text-[10px] bg-amber-400 text-stone-950 font-black px-2 py-0.5 rounded-full flex items-center gap-1">
                                <span className="w-1.5 h-1.5 rounded-full bg-stone-950 animate-ping" />
                                {isJapanese ? '大会リアルタイム待機中' : '대회 실시간 경기 기동됨'}
                              </span>
                              <span className="text-[11px] text-emerald-100 font-bold truncate max-w-[200px]">
                                {r.title}
                              </span>
                            </div>
                            <div className="text-sm font-black">
                              🏌️ <strong className="text-amber-300">{selfName}</strong> 님은 【제 {g.groupNumber}조】입니다!
                              <span className="text-xs text-emerald-100 font-medium ml-1.5">(조장: {g.leaderName})</span>
                            </div>
                            <Link
                              href={`/round/waiting?roomId=${g.linkedRoundRoomId}&guest=${encodeURIComponent(selfName)}`}
                              className="w-full bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 hover:from-amber-300 text-stone-950 font-black text-xs py-3 rounded-xl shadow-md transition active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer border border-amber-300"
                            >
                              <span>👉 [ ⛳ 제 {g.groupNumber}조 실시간 경기 대기실 입장하기 ]</span>
                            </Link>
                          </div>
                        );
                      }
                    }
                  }
                }
                return null;
              })()}

              {/* 도착한 초청장 목록 */}
              {clubInvitations.length > 0 && (
                <div className="bg-gradient-to-r from-amber-50 via-orange-50 to-amber-50 rounded-2xl p-4 border-2 border-amber-400 shadow-md space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="w-8 h-8 rounded-xl bg-amber-400 text-stone-950 flex items-center justify-center font-black text-sm shadow-xs">
                        📨
                      </span>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <h3 className="font-extrabold text-sm text-stone-900">
                            {isJapanese ? '届いたクラブ加入招待状' : '도착한 클럽 가입 초청장'}
                          </h3>
                          <span className="bg-rose-500 text-white text-[10px] font-black px-1.5 py-0.2 rounded-full animate-pulse">
                            {clubInvitations.length}{isJapanese ? '件' : '건'}
                          </span>
                        </div>
                        <p className="text-[11px] text-stone-600 font-bold mt-0.5">
                          {isJapanese
                            ? 'クラブ執行部から正会員の加入招待が届きました。'
                            : '클럽 집행부로부터 정회원 가입 초청을 받았습니다.'}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2.5 pt-0.5">
                    {clubInvitations.map((inv) => (
                      <div
                        key={inv.id}
                        className="bg-white rounded-xl p-3.5 border border-amber-300/80 shadow-xs space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="bg-amber-100 text-amber-950 text-[10px] font-black px-2 py-0.5 rounded-md">
                                {isJapanese ? '招待状' : '초청장'}
                              </span>
                              <span className="text-[11px] text-stone-500 font-bold">
                                {inv.createdAt}
                              </span>
                            </div>
                            <h4 className="font-black text-sm text-stone-900 mt-1">
                              {inv.clubName}
                            </h4>
                            <p className="text-xs text-stone-500 font-medium flex items-center gap-1 mt-0.5">
                              <MapPin className="w-3.5 h-3.5 text-emerald-700" />
                              <span>{inv.region} · {inv.homeCourseName}</span>
                            </p>
                            <p className="text-xs text-emerald-800 font-bold mt-1">
                              {isJapanese ? '招待者: ' : '초청자: '}{inv.inviterName}
                            </p>
                          </div>
                        </div>

                        {inv.message && (
                          <p className="text-xs text-stone-700 bg-amber-50/70 p-2.5 rounded-xl border border-amber-200/60 leading-relaxed font-medium">
                            💬 &ldquo;{inv.message}&rdquo;
                          </p>
                        )}

                        <div className="grid grid-cols-2 gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => handleAcceptInvite(inv.id, inv.clubName)}
                            className="py-2.5 px-3 bg-emerald-700 hover:bg-emerald-800 active:scale-95 text-white font-black text-xs rounded-xl shadow-xs transition flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Check className="w-4 h-4" />
                            <span>{isJapanese ? '🤝 招待を承認 (加入)' : '🤝 초청 수락 (가입)'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRejectInvite(inv.id, inv.clubName)}
                            className="py-2.5 px-3 bg-stone-100 hover:bg-stone-200 active:scale-95 text-stone-700 font-bold text-xs rounded-xl border border-stone-300 transition flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <X className="w-4 h-4 text-stone-500" />
                            <span>{isJapanese ? '辞退する' : '정중히 거절'}</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 내 소속 클럽 카드 목록 */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs font-black text-stone-800 px-1 gap-2 flex-wrap pb-0.5">
                  <span>{isJapanese ? `所属クラブ (${myClubs.length}箇所加入中)` : `내 소속 클럽 (${myClubs.length}곳 가입됨)`}</span>
                </div>

                {myClubs.length === 0 && (
                  <div className="bg-white rounded-2xl p-6 border border-stone-200 text-center space-y-3 shadow-xs">
                    <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-800 mx-auto flex items-center justify-center text-2xl">
                      🏛️
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm text-stone-900 font-black">
                        {isJapanese ? '現在加入中のクラブがありません。' : '현재 가입된 클럽이 없습니다.'}
                      </p>
                      <p className="text-xs text-stone-500 font-medium">
                        {isJapanese
                          ? '新しいクラブを創設するか、全国のクラブを探して加入してみましょう！'
                          : '새로운 클럽을 창단하거나, 전국의 멋진 클럽을 찾아 가입해 보세요!'}
                      </p>
                    </div>
                    <div className="flex items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => transitionClubView({ activeHubTab: 'CLUBS', clubSubTab: 'CREATE' })}
                        className="px-3.5 py-2 bg-amber-500 hover:bg-amber-600 text-stone-950 text-xs font-black rounded-xl cursor-pointer shadow-xs transition active:scale-95"
                      >
                        + {isJapanese ? '新クラブ創設' : '새 클럽 창단하기'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          transitionClubView({ activeHubTab: 'CLUBS', clubSubTab: 'BROWSE' });
                          setShowClubBrowseModal(true);
                        }}
                        className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-black rounded-xl cursor-pointer shadow-xs transition active:scale-95"
                      >
                        🔍 {isJapanese ? 'クラブ検索 (加入)' : '클럽 찾아보기 (가입)'}
                      </button>
                    </div>
                  </div>
                )}

                {myClubs.map((club) => {
                  const rawSelfName = (ParkOnStorage.getUserDisplayName(club.id) || ParkOnStorage.getUserDisplayName()).trim();
                  const selfName = rawSelfName && rawSelfName !== '플레이어' && rawSelfName !== '파크골퍼' ? rawSelfName : '';
                  const myMemberInfo = selfName
                    ? club.members.find(
                        (m) =>
                          m.name.trim() === selfName ||
                          m.name.replace('(본인)', '').trim() === selfName
                      )
                    : undefined;

                  const actualManager =
                    myMemberInfo?.role === 'MANAGER' ||
                    Boolean(myMemberInfo?.customRoleName?.includes('총무')) ||
                    Boolean(selfName && club.managerName.includes(selfName));
                  const actualPresident =
                    myMemberInfo?.role === 'PRESIDENT' ||
                    Boolean(myMemberInfo?.customRoleName?.includes('회장') && !myMemberInfo?.customRoleName?.includes('부회장')) ||
                    Boolean(selfName && club.presidentName.includes(selfName));
                  const isExecutive = isClubExecutive(club);
                  const isDualPresMgr = isExecutive && actualPresident && actualManager;
                  const isManager = isExecutive && !isDualPresMgr && actualManager;
                  const isPresident = isExecutive && !isDualPresMgr && !isManager;
                  const pendingCount = club.pendingMembers?.length || 0;

                  const thisClubHasActiveGathering = Boolean(
                    flashGatherings.some((f) => f.clubId === club.id && f.status !== 'CLOSED') ||
                    rooms.some((r) => r.clubId === club.id && r.tournamentType === 'CLUB_INTERNAL' && (r.status === 'PLAYING' || r.status === 'RECRUITING'))
                  );

                  const thisClubHasActiveMatch = Boolean(
                    rooms.some((r) =>
                      (r.clubId === club.id || r.participatingClubs?.some((p) => p.clubId === club.id)) &&
                      (r.tournamentType === 'CLUB_MATCH' || r.tournamentType === 'REGIONAL_OPEN') &&
                      (r.status === 'PLAYING' || r.status === 'RECRUITING')
                    )
                  );

                  return (
                    <div
                      key={club.id}
                      className={`bg-white rounded-2xl p-4 border-2 shadow-sm space-y-3 transition ${
                        isExecutive ? 'border-emerald-600 ring-2 ring-emerald-100' : 'border-stone-200'
                      }`}
                    >
                      {/* 상단 뱃지 및 기본 정보 */}
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="bg-emerald-100 text-emerald-900 text-[10px] font-black px-2 py-0.5 rounded-md flex items-center gap-1">
                              <ShieldCheck className="w-3 h-3 text-emerald-700" />
                              {isJapanese ? '所属クラブ' : '내 소속 클럽'}
                            </span>
                            {isDualPresMgr ? (
                              <span className="bg-amber-100 text-amber-950 border border-amber-400 text-[10px] font-black px-2 py-0.5 rounded-md flex items-center gap-1">
                                <span>👑</span>
                                <span>{isJapanese ? '会長兼総務 (管理権限)' : '회장 겸 총무 (관리 권한)'}</span>
                              </span>
                            ) : isPresident ? (
                              <span className="bg-amber-100 text-amber-950 border border-amber-400 text-[10px] font-black px-2 py-0.5 rounded-md flex items-center gap-1">
                                <span>👑</span>
                                <span>{isJapanese ? '会長 (管理権限)' : '회장 (관리 권한)'}</span>
                              </span>
                            ) : isManager ? (
                              <span className="bg-emerald-100 text-emerald-950 border border-emerald-400 text-[10px] font-black px-2 py-0.5 rounded-md flex items-center gap-1">
                                <span>📋</span>
                                <span>{isJapanese ? '総務 (管理権限)' : '총무 (관리 권한)'}</span>
                              </span>
                            ) : (
                              <span className="bg-emerald-50 text-emerald-800 border border-emerald-300 text-[10px] font-black px-2 py-0.5 rounded-md flex items-center gap-1">
                                <span>⛳</span>
                                <span>{isJapanese ? '正会員 (本人)' : '정회원 (본인)'}</span>
                              </span>
                            )}
                            <span className="text-[11px] text-stone-500 font-bold">
                              {isJapanese ? `会員 ${club.memberCount}人` : `회원 ${club.memberCount}명`}
                            </span>
                            {isExecutive && pendingCount > 0 && (
                              <span className="bg-rose-500 text-white text-[10px] font-black px-2 py-0.5 rounded-full animate-pulse">
                                {isJapanese ? `加入承認待ち ${pendingCount}人!` : `가입 승인 대기 ${pendingCount}명!`}
                              </span>
                            )}
                          </div>
                          <h3 className="font-black text-base text-stone-900 mt-1 leading-snug">
                            {club.name}
                          </h3>
                          <p className="text-xs text-stone-500 font-medium flex items-center gap-1 mt-0.5">
                            <MapPin className="w-3.5 h-3.5 text-emerald-700" />
                            <span>{club.region} · {isJapanese ? 'ホームコース: ' : '홈 구장: '}<strong>{club.homeCourseName}</strong></span>
                          </p>
                        </div>

                        {/* 우측 상단: [⚙️ 설정] 및 그 바로 밑에 [📢 초청장] 버튼 */}
                        <div className="flex flex-col items-end gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setClubSettingModal(club)}
                            className="px-2.5 py-1 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 hover:text-stone-950 transition cursor-pointer border border-stone-200 flex items-center gap-1 shadow-2xs active:scale-95 text-xs font-bold"
                            title={isJapanese ? `${club.name} 設定` : `${club.name} 환경 및 탈퇴 설정`}
                          >
                            <Settings className="w-3.5 h-3.5 text-stone-600" />
                            <span>{isJapanese ? '設定' : '설정'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => handleCopyClubInvite(e, club)}
                            className={`py-1 px-2.5 active:scale-95 text-xs font-black rounded-xl transition flex items-center gap-1 cursor-pointer border ${
                              copiedClubId === club.id
                                ? 'bg-emerald-600 text-white border-emerald-700 shadow-md ring-2 ring-emerald-300 animate-pulse'
                                : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-300 shadow-2xs'
                            }`}
                            title={isJapanese ? "クラブ招待リンクコピー" : "클럽 가입 초청장 복사 및 카톡 공유"}
                          >
                            {copiedClubId === club.id ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-white stroke-[3]" />
                                <span className="whitespace-nowrap">{isJapanese ? '✅ コピー済!' : '✅ 복사됨!'}</span>
                              </>
                            ) : (
                              <>
                                <Share2 className="w-3.5 h-3.5 text-emerald-700" />
                                <span className="whitespace-nowrap">{isJapanese ? '📢 招待' : '📢 초청장'}</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      {/* 3대 핵심 액션 버튼 (회장·총무 관리자 vs 일반 회원) */}
                      <div className="grid grid-cols-3 gap-1.5 pt-1">
                        {isExecutive ? (
                          <>
                            {/* 1. 총무 인원관리 (회장/총무) */}
                            <button
                              type="button"
                              data-testid="btn-open-club-management"
                              onClick={() => {
                                handleOpenClubManagement(club, 'MEMBERS');
                              }}
                              className="relative py-2.5 px-1.5 bg-emerald-700 hover:bg-emerald-800 active:scale-95 text-white font-black text-xs rounded-xl shadow-xs transition flex flex-col sm:flex-row items-center justify-center gap-1 cursor-pointer text-center"
                              title={isJapanese ? "総務・人員管理（追加・削除・承認）" : "총무 인원관리 (인원 추가·삭제·가입 승인·직책)"}
                            >
                              {pendingCount > 0 && (
                                <span
                                  className="absolute -top-1 -right-1 w-4 h-4 bg-rose-600 text-white text-[9px] font-black rounded-full flex items-center justify-center shadow-xs animate-pulse ring-1.5 ring-white shrink-0"
                                >
                                  {pendingCount}
                                </span>
                              )}
                              <Users className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                              <span className="truncate">{isJapanese ? '👥 人員管理' : '👥 총무 인원관리'}</span>
                            </button>

                            {/* 2. 클럽 모임 개최 (정기전 / 번개) */}
                            <button
                              type="button"
                              data-testid={`btn-club-gathering-${club.id}`}
                              onClick={() => setClubGatheringModal(club)}
                              className="relative py-2.5 px-1.5 bg-amber-500 hover:bg-amber-600 active:scale-95 text-stone-950 font-black text-xs rounded-xl shadow-xs transition flex flex-col sm:flex-row items-center justify-center gap-1 cursor-pointer text-center"
                              title={isJapanese ? "クラブ月例会・集まり開設" : "클럽 월례회·정기전 개설 또는 당일 번개치기"}
                            >
                              {thisClubHasActiveGathering && (
                                <span
                                  className="absolute -top-1 -right-1 w-3.5 h-3.5 bg-red-600 text-white text-[8px] font-black rounded-full flex items-center justify-center shadow-xs animate-pulse ring-1.5 ring-white shrink-0"
                                  title={isJapanese ? "進行中のクラブ集まりあり" : "진행 중인 클럽 모임·번개 있음"}
                                >
                                  N
                                </span>
                              )}
                              <Calendar className="w-3.5 h-3.5 text-stone-950 shrink-0" />
                              <span className="truncate">{isJapanese ? '⛳ 月例会・集まり' : '⛳ 모임·정기전'}</span>
                            </button>

                            {/* 3. 클럽 번개치기 (클럽 전용 번개 라운드) */}
                            <button
                              type="button"
                              data-testid={`btn-club-flash-${club.id}`}
                              onClick={() => {
                                setSelectedFlashClubId(club.id);
                                transitionClubView({ activeHubTab: 'FLASH', flashSubTab: 'CLUB_ONLY' });
                              }}
                              className="relative py-2.5 px-1.5 bg-gradient-to-r from-sky-600 to-indigo-700 hover:from-sky-700 hover:to-indigo-800 active:scale-95 text-white font-black text-xs rounded-xl shadow-xs transition flex flex-col sm:flex-row items-center justify-center gap-1 cursor-pointer text-center"
                              title={isJapanese ? "クラブメンバー専用 招集ラウンド" : "우리 클럽 회원 전용 번개치기 개설 및 참가"}
                            >
                              {flashGatherings.some((f) => f.clubId === club.id && f.type === 'CLUB_ONLY' && f.status !== 'CLOSED') && (
                                <span
                                  className="absolute -top-1 -right-1 w-3.5 h-3.5 bg-red-600 text-white text-[8px] font-black rounded-full flex items-center justify-center shadow-xs animate-pulse ring-1.5 ring-white shrink-0"
                                  title={isJapanese ? "進行中のクラブ招集あり" : "진행 중인 클럽 번개치기 있음"}
                                >
                                  N
                                </span>
                              )}
                              <Zap className="w-3.5 h-3.5 text-yellow-300 fill-yellow-300 shrink-0" />
                              <span className="truncate">{isJapanese ? '⚡ クラブ招集' : '⚡ 번개치기'}</span>
                            </button>
                          </>
                        ) : (
                          <>
                            {/* 1. 회원 명부 (일반 회원) */}
                            <button
                              type="button"
                              onClick={() => {
                                setClubDetailTab('MEMBERS');
                                setSelectedClubDetail(club);
                              }}
                              className="py-2.5 px-1.5 bg-stone-100 hover:bg-stone-200 active:scale-95 text-stone-800 text-xs font-black rounded-xl shadow-xs transition flex flex-col sm:flex-row items-center justify-center gap-1 cursor-pointer border border-stone-300 text-center"
                              title={isJapanese ? "クラブ会員名簿の確認" : "클럽 회원 명부 및 임원 현황 조회"}
                            >
                              <Users className="w-3.5 h-3.5 text-stone-600 shrink-0" />
                              <span className="truncate">{isJapanese ? '👥 会員名簿' : '👥 회원 명부'}</span>
                            </button>

                            {/* 2. 모임·정기전 참여 (일반 회원) */}
                            <button
                              type="button"
                              data-testid={`btn-club-gathering-${club.id}`}
                              onClick={() => {
                                setClubGatheringModal(club);
                              }}
                              className="relative py-2.5 px-1.5 bg-amber-500 hover:bg-amber-600 active:scale-95 text-stone-950 font-black text-xs rounded-xl shadow-xs transition flex flex-col sm:flex-row items-center justify-center gap-1 cursor-pointer text-center"
                              title={isJapanese ? "クラブの定期戦・月例会に参加" : "우리 클럽 정기전 및 모임 현황 확인/참가"}
                            >
                              {thisClubHasActiveGathering && (
                                <span
                                  className="absolute -top-1 -right-1 w-3.5 h-3.5 bg-red-600 text-white text-[8px] font-black rounded-full flex items-center justify-center shadow-xs animate-pulse ring-1.5 ring-white shrink-0"
                                  title={isJapanese ? "進行中のクラブ集まりあり" : "진행 중인 클럽 모임·정기전 있음"}
                                >
                                  N
                                </span>
                              )}
                              <Calendar className="w-3.5 h-3.5 text-stone-950 shrink-0" />
                              <span className="truncate">{isJapanese ? '⛳ 月例会・定期戦' : '⛳ 모임·정기전'}</span>
                            </button>

                            {/* 3. 클럽 번개치기 참여 (일반 회원) */}
                            <button
                              type="button"
                              data-testid={`btn-club-flash-${club.id}`}
                              onClick={() => {
                                setSelectedFlashClubId(club.id);
                                transitionClubView({ activeHubTab: 'FLASH', flashSubTab: 'CLUB_ONLY' });
                              }}
                              className="relative py-2.5 px-1.5 bg-gradient-to-r from-sky-600 to-indigo-700 hover:from-sky-700 hover:to-indigo-800 active:scale-95 text-white font-black text-xs rounded-xl shadow-xs transition flex flex-col sm:flex-row items-center justify-center gap-1 cursor-pointer text-center"
                              title={isJapanese ? "クラブメンバー専用 招集ラウンドを確認" : "우리 클럽 전용 번개치기 확인 및 참가"}
                            >
                              {flashGatherings.some((f) => f.clubId === club.id && f.type === 'CLUB_ONLY' && f.status !== 'CLOSED') && (
                                <span
                                  className="absolute -top-1 -right-1 w-3.5 h-3.5 bg-red-600 text-white text-[8px] font-black rounded-full flex items-center justify-center shadow-xs animate-pulse ring-1.5 ring-white shrink-0"
                                  title={isJapanese ? "進行中のクラブ招集あり" : "진행 중인 클럽 번개치기 있음"}
                                >
                                  N
                                </span>
                              )}
                              <Zap className="w-3.5 h-3.5 text-yellow-300 fill-yellow-300 shrink-0" />
                              <span className="truncate">{isJapanese ? '⚡ クラブ招集' : '⚡ 번개치기'}</span>
                            </button>
                          </>
                        )}
                      </div>

                      {/* 📜 클럽 공식 연대기 (대회 실록 & 명예의 전당) 바로가기 */}
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedClubDetail(club);
                          setClubDetailTab('CHRONICLE');
                        }}
                        className="w-full mt-3 py-3.5 px-3.5 bg-gradient-to-r from-amber-100 via-yellow-50 to-amber-100 hover:from-amber-200 hover:via-yellow-100 hover:to-amber-200 border-2 border-amber-400 rounded-2xl shadow-md flex items-center justify-between gap-2.5 transition cursor-pointer active:scale-[0.98] text-left"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-500 to-yellow-600 text-white flex items-center justify-center shadow-xs shrink-0">
                            <Trophy className="w-5 h-5 text-white" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-[13.5px] sm:text-sm font-black text-amber-950 leading-snug truncate">
                              📜 &lsquo;{club.name}&rsquo; {isJapanese ? '永久大会年代記＆殿堂' : '영구 대회 연대기 & 명예의 전당'}
                            </div>
                            <div className="text-[11px] font-bold text-amber-800 truncate">
                              {isJapanese ? '歴代大会記録・優勝者・成績実録' : '역대 대회 기록 · 우승자 · 성적표 실록'}
                            </div>
                          </div>
                        </div>
                        <span className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-indigo-700 to-purple-700 text-white text-xs font-black flex items-center gap-1 shadow-xs shrink-0 whitespace-nowrap">
                          <span>{isJapanese ? '実録を見る' : '실록 보기'}</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ===================================================================== */}
          {/* 서브 탭 2: 새 클럽 창단하기 */}
          {/* ===================================================================== */}
          {clubSubTab === 'CREATE' && (
            <div className="bg-white rounded-2xl p-4 border-2 border-amber-300 shadow-sm space-y-4 animate-fadeIn">
              <div className="border-b border-stone-200 pb-3">
                <div className="flex items-center gap-2">
                  <span className="w-7 h-7 rounded-xl bg-amber-400 text-stone-950 flex items-center justify-center font-black text-sm">
                    🏛️
                  </span>
                  <div>
                    <h3 className="font-black text-sm sm:text-base text-stone-900">
                      {isJapanese ? '新パークゴルフクラブ創設' : '새 파크골프 클럽 창단하기'}
                    </h3>
                    <p className="text-[11px] text-stone-500 font-bold">
                      {isJapanese
                        ? '自分だけのクラブを開設し、愛好者仲間と大会や集まりを一緒に楽しみましょう。'
                        : '나만의 클럽을 개설하고 동호인 회원들과 대회 및 모임을 함께 즐기세요.'}
                    </p>
                  </div>
                </div>
              </div>

              <form onSubmit={handleCreateClubSubmit} className="space-y-3.5 text-stone-800">
                <div className="space-y-1">
                  <label className="text-xs font-extrabold text-stone-800">
                    {isJapanese ? 'クラブ名 *' : '클럽 이름 *'}
                  </label>
                  <input
                    type="text"
                    value={newClubName}
                    onChange={(e) => setNewClubName(e.target.value)}
                    placeholder={isJapanese ? '例: 幕別エースパークゴルフクラブ' : '예: 구미 동락 에이스 파크골프 클럽'}
                    className="w-full px-3 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-xs font-bold focus:outline-none focus:border-amber-500 focus:bg-white"
                    required
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-extrabold text-stone-800">
                    {isJapanese ? '本拠地地域' : '연고 지역'}
                  </label>
                  <input
                    type="text"
                    value={newClubRegion}
                    onChange={(e) => setNewClubRegion(e.target.value)}
                    placeholder={isJapanese ? '例: 北海道幕別、札幌、福岡など' : '예: 경북 구미, 부산 사상, 대구 수성구 등'}
                    className="w-full px-3 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-xs font-bold focus:outline-none focus:border-amber-500 focus:bg-white"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-extrabold text-stone-800">
                      {isJapanese ? 'ホームコース選択 *' : '홈 구장 선택 *'}
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setCourseSearchTarget('NEW_CLUB');
                        setCourseSearchTerm('');
                        setCourseRegionFilter(isJapanese ? 'すべて' : '전체');
                        setShowCourseSearchModal(true);
                      }}
                      className="text-emerald-700 hover:text-emerald-900 text-xs font-black flex items-center gap-1 cursor-pointer"
                    >
                      <Search className="w-3.5 h-3.5" />
                      <span>{isJapanese ? '全国コース検索' : '전국 구장 검색'}</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCourseSearchTarget('NEW_CLUB');
                      setCourseSearchTerm('');
                      setCourseRegionFilter(isJapanese ? 'すべて' : '전체');
                      setShowCourseSearchModal(true);
                    }}
                    className="w-full p-2.5 bg-stone-50 hover:bg-amber-50/50 border border-stone-300 rounded-xl flex items-center justify-between text-xs font-bold text-stone-800 transition cursor-pointer text-left"
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <MapPin className="w-4 h-4 text-emerald-700 shrink-0" />
                      <span className="truncate font-black">{newClubSelectedCourse.name}</span>
                    </span>
                    <span className="text-stone-500 shrink-0 text-[11px] ml-2">
                      {newClubSelectedCourse.region} · {newClubSelectedCourse.totalHoles}{isJapanese ? 'ホール' : '홀'} ▾
                    </span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="text-xs font-extrabold text-stone-800">
                      {isJapanese ? '会長名' : '회장 이름'}
                    </label>
                    <input
                      type="text"
                      value={newClubPresident}
                      onChange={(e) => setNewClubPresident(e.target.value)}
                      className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl text-xs font-bold"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-extrabold text-stone-800">
                      {isJapanese ? '総務名 (本人)' : '총무 이름 (본인)'}
                    </label>
                    <input
                      type="text"
                      value={newClubManager}
                      onChange={(e) => setNewClubManager(e.target.value)}
                      className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl text-xs font-bold"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-extrabold text-stone-800">
                    {isJapanese ? '問合せ連絡先' : '문의 연락처'}
                  </label>
                  <input
                    type="text"
                    value={newClubPhone}
                    onChange={(e) => setNewClubPhone(e.target.value)}
                    placeholder="010-1234-5678"
                    className="w-full px-3 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-xs font-bold"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-extrabold text-stone-800">
                    {isJapanese ? 'クラブ紹介文' : '클럽 소개글'}
                  </label>
                  <textarea
                    value={newClubDesc}
                    onChange={(e) => setNewClubDesc(e.target.value)}
                    rows={2}
                    placeholder={
                      isJapanese
                        ? '例: 幕別コースを愛する愛好者クラブです。毎月第2土曜日に定例月例会を開催！'
                        : '예: 구미 동락구장을 사랑하는 동호인 클럽입니다. 매월 둘째 주 토요일 정기 월례회 개최!'
                    }
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl text-xs font-medium"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full py-3 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 active:scale-98 text-stone-950 font-black text-sm rounded-xl shadow-md transition flex items-center justify-center gap-2 cursor-pointer border border-amber-600 mt-2"
                >
                  <Plus className="w-5 h-5 text-stone-950" />
                  <span>{isJapanese ? '新クラブ創設完了 🚀' : '새 클럽 창단 완료 🚀'}</span>
                </button>
              </form>
            </div>
          )}

          {/* ===================================================================== */}
          {/* 서브 탭 3: 클럽 찾아보기 가입 */}
          {/* ===================================================================== */}
          {clubSubTab === 'BROWSE' && (() => {
            const searchTerm = (browseConfirmedSearch || clubBrowseSearch).trim().toLowerCase();
            const filtered = clubs
              .filter((c) => {
                if (c.isPublic !== true || c.publicRecruitConfirmed !== true || c.recruitStatus === 'CLOSED') return false;
                if (onlyRecruitingFilter) {
                  const isRec = c.recruitStatus === 'RECRUITING' || c.recruitStatus === 'ALWAYS';
                  if (!isRec) return false;
                }
                if (!searchTerm) return true;
                return (
                  c.name.toLowerCase().includes(searchTerm) ||
                  c.region.toLowerCase().includes(searchTerm) ||
                  c.homeCourseName.toLowerCase().includes(searchTerm) ||
                  (c.description && c.description.toLowerCase().includes(searchTerm))
                );
              })
              .sort((a, b) => {
                const aIsParkOn = a.isParkOnClub !== false ? 1 : 0;
                const bIsParkOn = b.isParkOnClub !== false ? 1 : 0;
                if (aIsParkOn !== bIsParkOn) return bIsParkOn - aIsParkOn;

                const aRec = a.recruitStatus === 'RECRUITING' || a.recruitStatus === 'ALWAYS' ? 2 : a.recruitStatus === 'SCHEDULED' ? 1 : 0;
                const bRec = b.recruitStatus === 'RECRUITING' || b.recruitStatus === 'ALWAYS' ? 2 : b.recruitStatus === 'SCHEDULED' ? 1 : 0;
                if (aRec !== bRec) return bRec - aRec;

                return (b.memberCount || 0) - (a.memberCount || 0);
              });

            return (
              <div className="bg-white rounded-2xl p-4 border-2 border-purple-200 shadow-sm space-y-3.5 animate-fadeIn">
                <div className="border-b border-stone-200 pb-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="w-7 h-7 rounded-xl bg-purple-100 text-purple-900 flex items-center justify-center font-black text-sm">
                        🔍
                      </span>
                      <div>
                        <h3 className="font-black text-sm sm:text-base text-stone-900">
                          {isJapanese ? '全国クラブ検索＆加入' : '전국 클럽 찾아보기 및 가입'}
                        </h3>
                        <p className="text-[11px] text-stone-500 font-bold">
                          {isJapanese
                            ? '希望のクラブに加入申請を送ると、総務の承認後に正会員として登録されます。'
                            : '원하는 클럽에 가입 신청을 보내면 총무님의 승인 후 정회원으로 등록됩니다.'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowClubBrowseModal(true)}
                      className="px-2.5 py-1.5 bg-purple-100 hover:bg-purple-200 text-purple-900 text-xs font-black rounded-xl cursor-pointer transition shrink-0 flex items-center gap-1 shadow-2xs"
                    >
                      <span>🪟</span>
                      <span className="hidden sm:inline">{isJapanese ? 'ポップアップで' : '팝업창으로'}</span>
                      <span>{isJapanese ? '拡大表示' : '크게보기'}</span>
                    </button>
                  </div>

                  {/* 실시간 클럽 검색창 & 검색 버튼 */}
                  <div className="flex gap-2 pt-1">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-stone-400 absolute left-3 top-3" />
                      <input
                        type="text"
                        value={clubBrowseSearch}
                        onChange={(e) => setClubBrowseSearch(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            setBrowseConfirmedSearch(clubBrowseSearch.trim());
                          }
                        }}
                        placeholder={
                          isJapanese
                            ? '地域(例: 北海道、幕別、札幌)またはクラブ名入力...'
                            : '지역(예: 구미, 대구, 부산) 또는 클럽명 입력...'
                        }
                        className="w-full pl-9 pr-8 py-2 bg-stone-50 border border-stone-300 focus:border-purple-500 rounded-xl text-xs font-bold outline-none focus:bg-white"
                      />
                      {clubBrowseSearch && (
                        <button
                          type="button"
                          onClick={() => {
                            setClubBrowseSearch('');
                            setBrowseConfirmedSearch('');
                          }}
                          className="absolute right-2.5 top-2 text-stone-400 hover:text-stone-600 text-xs font-bold cursor-pointer p-0.5"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setBrowseConfirmedSearch(clubBrowseSearch.trim())}
                      className="px-3.5 py-2 bg-purple-700 hover:bg-purple-800 active:scale-95 text-white font-black text-xs rounded-xl shadow-xs cursor-pointer shrink-0 transition flex items-center gap-1"
                    >
                      <Search className="w-3.5 h-3.5 text-amber-300" />
                      <span>{isJapanese ? '検索' : '검색'}</span>
                    </button>
                  </div>

                  {/* 단원(회원) 모집 필터 옵션 */}
                  <div className="flex items-center justify-between text-xs pt-1 px-1">
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={onlyRecruitingFilter}
                        onChange={(e) => setOnlyRecruitingFilter(e.target.checked)}
                        className="w-4 h-4 accent-emerald-600 rounded cursor-pointer"
                      />
                      <span className="font-extrabold text-stone-700 text-xs">
                        {isJapanese ? '🟢 新規メンバー募集中のクラブのみ表示' : '🟢 신규 단원(회원) 모집 중인 클럽만 보기'}
                      </span>
                    </label>
                    <span className="text-[10px] font-bold text-stone-400">
                      {isJapanese
                        ? onlyRecruitingFilter
                          ? '募集中フィルターON'
                          : '全状態'
                        : onlyRecruitingFilter
                        ? '모집 중 필터 켬'
                        : '전체 상태'}
                    </span>
                  </div>

                  {/* 검색 결과 수 안내 */}
                  <div className="text-[11px] font-black pt-0.5">
                    {searchTerm ? (
                      filtered.length > 0 ? (
                        <span className="text-purple-900">
                          {isJapanese
                            ? `✅ '${browseConfirmedSearch || clubBrowseSearch}' 検索結果: 全${filtered.length}クラブ (👑 パークゴルフ オールインワン加盟クラブ優先)`
                            : `✅ '${browseConfirmedSearch || clubBrowseSearch}' 검색 결과: 총 ${filtered.length}개 클럽 (👑 파키 앱 (PARKY APP) 가입 클럽 1순위)`}
                        </span>
                      ) : (
                        <span className="text-rose-600">
                          {isJapanese
                            ? `❌ '${browseConfirmedSearch || clubBrowseSearch}' の検索結果がありません (0件)`
                            : `❌ '${browseConfirmedSearch || clubBrowseSearch}' 검색 결과가 없습니다 (0건)`}
                        </span>
                      )
                    ) : (
                      <span className="text-stone-500 font-bold">
                        {isJapanese
                          ? `全クラブ一覧 (全${clubs.length}ヶ所 · 👑 パークゴルフ オールインワン加盟クラブ優先表示)`
                          : `전체 클럽 목록 (총 ${clubs.length}곳 · 👑 파키 앱 (PARKY APP) 가입 클럽 최우선 정렬)`}
                      </span>
                    )}
                  </div>
                </div>

                {/* 클럽 검색 목록 */}
                <div className="space-y-2.5 max-h-[60vh] overflow-y-auto pr-0.5">
                  {filtered.length === 0 ? (
                    <div className="p-6 bg-stone-50 border-2 border-dashed border-stone-300 rounded-2xl text-center space-y-3">
                      <div className="w-10 h-10 rounded-full bg-stone-200 text-stone-500 mx-auto flex items-center justify-center text-lg font-black">
                        🔍
                      </div>
                      <div className="space-y-0.5">
                        <p className="font-black text-stone-900 text-sm">
                          {isJapanese
                            ? searchTerm
                              ? `'${browseConfirmedSearch || clubBrowseSearch}' の検索結果がありません (0件)`
                              : '登録されたクラブがありません'
                            : searchTerm
                            ? `'${browseConfirmedSearch || clubBrowseSearch}' 검색 결과가 없습니다 (0건)`
                            : '등록된 클럽이 없습니다'}
                        </p>
                        <p className="text-xs text-stone-500 font-bold">
                          {isJapanese
                            ? '該当する地域またはクラブがありません。最初のクラブを創設してみましょう！'
                            : '현재 등록된 해당 지역 또는 클럽이 없습니다. 직접 첫 번째 클럽을 창단해보세요!'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => transitionClubView({ activeHubTab: 'CLUBS', clubSubTab: 'CREATE' })}
                        className="px-4 py-2 bg-gradient-to-r from-amber-500 to-amber-600 text-stone-950 font-black text-xs rounded-xl shadow-xs active:scale-95 cursor-pointer"
                      >
                        {isJapanese ? '➕ 新クラブを直接創設' : '➕ 새 클럽 직접 창단하기'}
                      </button>
                    </div>
                  ) : (
                    filtered.map((club) => {
                      const isJoined = myClubIds.includes(club.id);
                      const isParkOn = club.isParkOnClub !== false;

                      return (
                        <div
                          key={club.id}
                          className={`p-3.5 rounded-2xl border-2 transition space-y-2 ${
                            isParkOn
                              ? 'bg-gradient-to-br from-amber-50/70 via-white to-orange-50/50 border-amber-400 shadow-xs'
                              : isJoined
                              ? 'bg-emerald-50/60 border-emerald-300'
                              : 'bg-stone-50 hover:bg-stone-100/80 border-stone-200'
                          }`}
                        >
                          {/* 클럽 구분 배지 (파키 앱 (PARKY APP) 가입 클럽 최우선 강조 & 단원 모집 상태) */}
                          <div className="flex items-center justify-between gap-1 flex-wrap">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {isParkOn ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-amber-500 via-amber-400 to-amber-500 text-stone-950 font-black text-[10px] shadow-xs border border-amber-600/40">
                                  <span>👑</span>
                                  <span>{isJapanese ? 'パークゴルフ オールインワン加盟クラブ' : '파키 앱 (PARKY APP) 가입 클럽'}</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-stone-200 text-stone-600 font-bold text-[10px]">
                                  {isJapanese ? '一般愛好会' : '일반 동호회'}
                                </span>
                              )}

                              {/* 단원 모집 상태 배지 */}
                              {club.recruitStatus === 'RECRUITING' && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-300 font-black text-[10px]">
                                  <span>🟢</span>
                                  <span>
                                    {isJapanese
                                      ? `メンバー募集中 ${club.recruitQuota ? `(${club.recruitQuota}名)` : ''}`
                                      : `단원 모집 중 ${club.recruitQuota ? `(${club.recruitQuota}명)` : ''}`}
                                  </span>
                                </span>
                              )}
                              {club.recruitStatus === 'ALWAYS' && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-300 font-black text-[10px]">
                                  <span>🟢</span>
                                  <span>{isJapanese ? 'メンバー常時募集' : '단원 상시 모집'}</span>
                                </span>
                              )}
                              {club.recruitStatus === 'SCHEDULED' && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300 font-black text-[10px]">
                                  <span>⏳</span>
                                  <span>{isJapanese ? 'メンバー募集予定' : '단원 모집 예정'}</span>
                                </span>
                              )}
                              {club.recruitStatus === 'CLOSED' && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-stone-200 text-stone-600 font-bold text-[10px]">
                                  <span>🔒</span>
                                  <span>{isJapanese ? '募集締切 (募集なし)' : '모집 마감 (모집 없음)'}</span>
                                </span>
                              )}
                            </div>

                            {isJoined && (
                              <span className="bg-emerald-700 text-white text-[10px] font-black px-2 py-0.5 rounded-md">
                                {isJapanese ? '所属クラブ' : '내 소속 클럽'}
                              </span>
                            )}
                          </div>

                          <div className="flex items-start justify-between gap-2">
                            <div className="space-y-1">
                              <h4 className="font-black text-sm text-stone-900">{club.name}</h4>
                              <p className="text-xs text-stone-600 font-bold">
                                📍 {club.region} · {club.homeCourseName} ({isJapanese ? `会員 ${club.memberCount}名` : `회원 ${club.memberCount}명`})
                              </p>
                              <p className="text-[11px] text-stone-400 font-medium">
                                {isJapanese
                                  ? `会長: ${club.presidentName || '未指定'} · 総務: ${club.managerName || '未指定'}`
                                  : `회장: ${club.presidentName || '미지정'} · 총무: ${club.managerName || '미지정'}`}
                              </p>
                            </div>

                            <div className="flex flex-col gap-1 shrink-0">
                              {isJoined ? (
                                <Link
                                  href={`/club/${club.id}`}
                                  className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-black text-xs rounded-xl shadow-xs active:scale-95 text-center flex items-center justify-center gap-1"
                                >
                                  <span>{isJapanese ? '移動' : '바로가기'}</span>
                                  <span>⛳</span>
                                </Link>
                              ) : club.recruitStatus === 'CLOSED' ? (
                                <button
                                  disabled
                                  className="px-3 py-1.5 bg-stone-200 text-stone-400 font-bold text-xs rounded-xl cursor-not-allowed text-center"
                                >
                                  {isJapanese ? '🔒 募集締切' : '🔒 모집 마감'}
                                </button>
                              ) : club.recruitStatus === 'SCHEDULED' ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    showToast(
                                      isJapanese
                                        ? `📅 [${club.name}] ${club.recruitTargetDate || '後日'}に新規メンバー正式募集告知がオープンされます。`
                                        : `📅 [${club.name}] ${club.recruitTargetDate || '추후'}에 신규 단원 정식 모집 공고가 오픈됩니다.`
                                    )
                                  }
                                  className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-black text-xs rounded-xl shadow-xs cursor-pointer text-center active:scale-95"
                                >
                                  {isJapanese ? '募集予定通知 🔔' : '모집 예정 알림 🔔'}
                                </button>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => setApplyingClub(club)}
                                    className="px-3 py-1.5 bg-purple-700 hover:bg-purple-800 text-white font-black text-xs rounded-xl shadow-xs active:scale-95 cursor-pointer text-center"
                                  >
                                    {isJapanese ? '加入申請 ✍️' : '가입 신청 ✍️'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDirectJoinByInvite(club)}
                                    className="px-2 py-1 bg-amber-100 hover:bg-amber-200 text-amber-950 font-black text-[10px] rounded-lg cursor-pointer text-center border border-amber-300 active:scale-95"
                                  >
                                    {isJapanese ? '招待即時加入 ⚡' : '초청 즉시가입 ⚡'}
                                  </button>
                                </>
                              )}
                            </div>
                          </div>

                          {/* 단원 모집 요강 & 소개글 */}
                          <div className="space-y-1">
                            {club.recruitNotes && (
                              <div className="text-[11px] font-bold text-emerald-900 bg-emerald-50/80 p-2 rounded-xl border border-emerald-200/60 flex items-start gap-1.5">
                                <span className="shrink-0">📢</span>
                                <span>{club.recruitNotes}</span>
                              </div>
                            )}
                            {club.description && (
                              <p className="text-[11px] text-stone-600 font-medium leading-relaxed bg-white/80 p-2 rounded-xl border border-stone-200/60">
                                {club.description}
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* ========================================================================= */}
      {/* 탭 2: [새 대회 개설 센터 - 클럽 대항전 & 시·도 공식 대회] */}
      {/* ========================================================================= */}
      {activeHubTab === 'TOURNAMENTS' && (
        <div className="space-y-3 animate-fadeIn">
          {/* 서브 뷰 토글: [대회 개설 센터] vs [실시간 전광판] */}
          <div className="bg-white p-1.5 rounded-2xl border-2 border-stone-200 shadow-sm grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => {
                if (!isAnyClubExecutive()) {
                  showToast(isJapanese ? '🔒 大会の開設はクラブ総務および役員専用の権限です。一般会員はリアルタイム電光掲示板から大会に参加できます。' : '🔒 대회 개설은 클럽 총무 및 임원진 전용 권한입니다. 일반 회원은 실시간 전광판을 통해 대회에 참가하실 수 있습니다.');
                  return;
                }
                transitionClubView({ activeHubTab: 'TOURNAMENTS', tournamentViewMode: 'CREATE' });
              }}
              className={`py-2.5 px-3 rounded-xl text-xs font-black transition flex items-center justify-center gap-1.5 cursor-pointer border ${
                tournamentViewMode === 'CREATE'
                  ? 'bg-gradient-to-r from-purple-700 to-purple-800 text-white border-purple-900 shadow-sm'
                  : isAnyClubExecutive()
                  ? 'bg-stone-50 hover:bg-stone-100 text-stone-700 border-stone-200'
                  : 'bg-stone-100 hover:bg-stone-200 text-stone-400 border-stone-200'
              }`}
            >
              {isAnyClubExecutive() ? <Plus className="w-4 h-4" /> : <Lock className="w-4 h-4 text-stone-400" />}
              <span>{isAnyClubExecutive() ? (isJapanese ? '大会開設センター' : '대회 개설 센터') : (isJapanese ? '大会開設 (総務専用)' : '대회 개설 (총무 전용)')}</span>
            </button>
            <button
              type="button"
              onClick={() => transitionClubView({ activeHubTab: 'TOURNAMENTS', tournamentViewMode: 'LIVE_BOARD' })}
              className={`py-2.5 px-3 rounded-xl text-xs font-black transition flex items-center justify-center gap-1.5 cursor-pointer border ${
                tournamentViewMode === 'LIVE_BOARD'
                  ? 'bg-gradient-to-r from-purple-700 to-purple-800 text-white border-purple-900 shadow-sm'
                  : 'bg-stone-50 hover:bg-stone-100 text-stone-700 border-stone-200'
              }`}
            >
              <Trophy className={`w-4 h-4 ${tournamentViewMode === 'LIVE_BOARD' ? 'text-yellow-300' : 'text-purple-600'}`} />
              <span>{isJapanese ? `リアルタイム電光掲示板 (${tournamentRooms.length}ルーム)` : `실시간 전광판 (${tournamentRooms.length}개 방)`}</span>
            </button>
          </div>

          {/* 서브 뷰 1: 대회 개설 센터 (대표님 지시: 총무/임원진만 사용 가능) */}
          {tournamentViewMode === 'CREATE' && isAnyClubExecutive() && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleOpenClubMatchTournament}
                className="w-full py-4 px-4 bg-gradient-to-r from-purple-700 to-indigo-800 hover:from-purple-800 hover:to-indigo-900 active:scale-98 text-white font-black text-sm rounded-2xl shadow-md transition flex items-center justify-center gap-2 cursor-pointer border-2 border-purple-600"
              >
                <Swords className="w-5 h-5 text-yellow-300 shrink-0" />
                <span>{isJapanese ? 'クラブ対抗戦を開設する' : '클럽 대항전 개설하기'}</span>
              </button>

              <button
                type="button"
                onClick={handleOpenRegionalOpenTournament}
                className="w-full py-4 px-4 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 active:scale-98 text-stone-950 font-black text-sm rounded-2xl shadow-md transition flex items-center justify-center gap-2 cursor-pointer border-2 border-amber-600"
              >
                <Trophy className="w-5 h-5 text-stone-950 shrink-0" />
                <span>{isJapanese ? 'オープン(公式)大会を開設する' : '오픈(공식) 대회 개설하기'}</span>
              </button>
            </div>
          )}

          {/* 개설된 대회 목록 및 실시간 전광판 */}
          <div className="space-y-2.5 pt-2">
            <div className="flex items-center justify-between text-xs font-black text-stone-800 px-1">
              <span className="flex items-center gap-1.5">
                <Trophy className="w-4 h-4 text-amber-500" />
                <span>{isJapanese ? `開催中の大会電光掲示板一覧 (${tournamentRooms.length}件)` : `개설된 대회 전광판 목록 (${tournamentRooms.length}개)`}</span>
              </span>
            </div>

            {tournamentRooms.length === 0 && (
              <div className="bg-white rounded-3xl p-8 border border-stone-200 text-center space-y-3 shadow-xs">
                <div className="w-14 h-14 rounded-2xl bg-purple-50 text-purple-600 flex items-center justify-center mx-auto">
                  <Swords className="w-7 h-7" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-black text-base text-stone-900">{isJapanese ? '開催中の大会がありません' : '개설된 대회가 없습니다'}</h3>
                  <p className="text-xs text-stone-500 font-semibold leading-relaxed">
                    {isJapanese ? 'クラブ対抗戦や公式大会を開設して会員を招待してみましょう！' : '클럽 간 대항전이나 오픈(공식) 대회를 개설하여 회원들을 초대해보세요!'}
                  </p>
                </div>
                {!isAnyClubExecutive() && (
                  <div className="inline-flex items-center gap-1.5 text-xs text-stone-500 font-bold bg-stone-100 px-3.5 py-2 rounded-xl border border-stone-200">
                    <Lock className="w-3.5 h-3.5 text-stone-400" />
                    <span>{isJapanese ? '大会の開設はクラブ総務および役員専用の権限です' : '대회 개설은 클럽 총무 및 임원진 전용 권한입니다'}</span>
                  </div>
                )}
              </div>
            )}

            {tournamentRooms.map((room) => {
              const totalPlayers =
                room.groups.reduce((sum, g) => sum + g.players.length, 0) +
                (room.waitingPool?.length || 0);
              const targetCapacity = room.targetTotalPlayers || room.groups.length * 4 || 16;
              const percent = Math.min(100, Math.round((totalPlayers / targetCapacity) * 100));

              return (
                <div
                  key={room.id}
                  className={`bg-white rounded-2xl p-4 border shadow-sm space-y-3 transition ${
                    room.id === justCreatedId
                      ? 'border-purple-600 ring-2 ring-purple-200 bg-purple-50/20'
                      : 'border-stone-200 hover:border-purple-300'
                  }`}
                >
                  {/* 상단: 타이틀 & 상태 뱃지 & 액션 버튼 */}
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {room.tournamentType === 'CLUB_MATCH' ? (
                          <span className="bg-purple-100 text-purple-900 border border-purple-300 text-[10px] font-black px-2 py-0.5 rounded-md flex items-center gap-1">
                            <Swords className="w-3 h-3 text-purple-700" />
                            <span>{isJapanese ? 'クラブ対抗戦' : '클럽 대항전'}</span>
                          </span>
                        ) : room.tournamentType === 'REGIONAL_OPEN' ? (
                          <span className="bg-amber-100 text-amber-950 border border-amber-300 text-[10px] font-black px-2 py-0.5 rounded-md flex items-center gap-1">
                            <Trophy className="w-3 h-3 text-amber-700" />
                            <span>{isJapanese ? 'オープン(公式)大会' : '오픈(공식) 대회'}</span>
                          </span>
                        ) : (
                          <span className="bg-emerald-100 text-emerald-900 border border-emerald-300 text-[10px] font-black px-2 py-0.5 rounded-md flex items-center gap-1">
                            <span>{isJapanese ? '🏅 クラブ月例会' : '🏅 클럽 정기월례회'}</span>
                          </span>
                        )}

                        {room.clubName && (
                          <span className="bg-stone-100 text-stone-800 text-[10px] font-black px-2 py-0.5 rounded-md">
                            🏛️ {room.clubName}
                          </span>
                        )}

                        <span className="bg-purple-50 text-purple-800 text-[10px] font-bold px-2 py-0.5 rounded-md">
                          {isJapanese ? `${room.groups.length}組 (${targetCapacity}名規模)` : `${room.groups.length}개 조 (${targetCapacity}인 규모)`}
                        </span>

                        {room.eventDate && (
                          <span className="bg-amber-50 text-amber-900 border border-amber-200 text-[10px] font-bold px-2 py-0.5 rounded-md">
                            📅 시합 {room.eventDate}
                          </span>
                        )}
                        {room.recruitDeadline && (
                          <span className="bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold px-2 py-0.5 rounded-md">
                            ⏳ 접수마감 {room.recruitDeadline}
                          </span>
                        )}

                        {room.status === 'FINISHED' ? (
                          <span className="bg-stone-200 text-stone-700 text-[10px] font-black px-2 py-0.5 rounded-md flex items-center gap-1">
                            {isJapanese ? '🏁 競技終了' : '🏁 경기 종료'}
                          </span>
                        ) : room.status === 'RECRUITING' ? (
                          <span className="bg-blue-100 text-blue-800 text-[10px] font-black px-2 py-0.5 rounded-md flex items-center gap-1">
                            {isJapanese ? '⏳ 参加受付中' : '⏳ 참가 접수 중'}
                          </span>
                        ) : (
                          <span className="bg-emerald-100 text-emerald-800 text-[10px] font-black px-2 py-0.5 rounded-md flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
                            {isJapanese ? 'リアルタイムラウンド中' : '실시간 라운드 중'}
                          </span>
                        )}
                      </div>
                      <h3 className="font-black text-base text-stone-900 mt-1 leading-snug">
                        {room.title}
                      </h3>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => handleCopyInvite(e, room)}
                        className="p-2 text-stone-600 hover:text-purple-700 hover:bg-purple-50 rounded-xl transition cursor-pointer"
                        title={isJapanese ? 'LINE招待状をコピー' : '카톡 초대장 복사'}
                      >
                        <Share2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenEditModal(room)}
                        className="p-2 text-stone-600 hover:text-stone-900 hover:bg-stone-100 rounded-xl transition cursor-pointer"
                        title={isJapanese ? 'ルーム設定編集' : '모임 방 설정 수정'}
                      >
                        <Settings className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setRoomToDelete(room)}
                        className="p-2 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition cursor-pointer"
                        title={isJapanese ? 'ルーム削除' : '모임 방 삭제'}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* 정보 요약 */}
                  <div className="flex items-center justify-between text-xs text-stone-500 bg-stone-50 p-2.5 rounded-xl border border-stone-200">
                    <span className="flex items-center gap-1 font-bold text-stone-700">
                      <MapPin className="w-3.5 h-3.5 text-emerald-700" />
                      <span>
                        {room.courseName} ({room.totalHoles}{isJapanese ? 'ホール' : '홀'})
                      </span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="bg-amber-100 text-amber-900 px-2 py-0.5 rounded-md font-black text-[10px]">
                        💰 {typeof room.entryFee === 'number' && room.entryFee > 0 ? (isJapanese ? `¥${room.entryFee.toLocaleString()}` : `${room.entryFee.toLocaleString()}원`) : (isJapanese ? '無料' : '무료')}
                      </span>
                      <span className="font-extrabold text-purple-900">{isJapanese ? `総務: ${room.hostName}` : `총무: ${room.hostName}`}</span>
                    </div>
                  </div>

                  {/* 참가 인원 현황 프로그레스 */}
                  {(() => {
                    const isOpenAll = room.recruitPolicy === 'OPEN_ALL' || !room.targetTotalPlayers;
                    if (isOpenAll) {
                      return (
                        <div className="flex items-center justify-between bg-purple-50/70 border border-purple-200 rounded-xl px-3 py-1.5 text-[11px] font-bold">
                          <span className="text-stone-700">
                            {isJapanese ? <>現在の応募人数: <strong className="text-purple-900">計 {totalPlayers}名</strong></> : <>현재 신청 인원: <strong className="text-purple-900">총 {totalPlayers}명</strong></>}
                          </span>
                          <span className="bg-emerald-100 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-md font-black text-[10px]">
                            {isJapanese ? '定員無制限 自由募集' : '정원 무제한 자유 모집'}
                          </span>
                        </div>
                      );
                    }
                    return (
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px] font-bold">
                          <span className="text-stone-600">
                            {isJapanese ? <>現在の登録人数: <strong>{totalPlayers}名</strong> / 先着定員 {targetCapacity}名</> : <>현재 등록 인원: <strong>{totalPlayers}명</strong> / 선착순 정원 {targetCapacity}명</>}
                          </span>
                          <span className="text-purple-700 font-black">{percent}%</span>
                        </div>
                        <div className="w-full bg-stone-100 h-2 rounded-full overflow-hidden">
                          <div
                            className="bg-gradient-to-r from-purple-500 to-indigo-600 h-full rounded-full transition-all duration-500"
                            style={{ width: `${percent}%` }}
                          />
                        </div>
                      </div>
                    );
                  })()}

                  <TournamentTimelineBar room={room} compact />

                  {/* 대항전 전용 매치 정보 & 카톡 공식 도전장 발송 버튼 */}
                  {room.tournamentType === 'CLUB_MATCH' && (
                    <div className="bg-purple-50/90 rounded-2xl p-2.5 border border-purple-200 space-y-2">
                      <div className="flex items-center justify-between text-xs font-black text-purple-950">
                        <span className="flex items-center gap-1">
                          <Swords className="w-3.5 h-3.5 text-purple-700" />
                          <span>
                            {isJapanese ? `${room.matchTeamCount || 2}チーム対抗戦 (1クラブあたり${room.playersPerTeam || Math.round(targetCapacity / (room.matchTeamCount || 2))}名出場)` : `${room.matchTeamCount || 2}개 팀 대항전 (클럽당 ${room.playersPerTeam || Math.round(targetCapacity / (room.matchTeamCount || 2))}명 출전)`}
                          </span>
                        </span>
                        <span className="text-[10px] text-purple-700 font-extrabold bg-purple-200/70 px-2 py-0.5 rounded-md">
                          {room.matchInviteType === 'OPEN_CHALLENGE' ? (isJapanese ? '📢 全国オープンチャレンジ' : '📢 전국 오픈 챌린지') : (isJapanese ? '⚔️ クラブ対抗戦' : '⚔️ 클럽 대항전')}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => handleCopyInvite(e, room)}
                        className="w-full py-2.5 px-3 bg-purple-700 hover:bg-purple-800 active:scale-95 text-white font-black text-xs rounded-xl shadow-xs transition flex items-center justify-center gap-1.5 cursor-pointer border border-purple-800"
                      >
                        <Share2 className="w-3.5 h-3.5 text-yellow-300" />
                        <span>{isJapanese ? '⚔️ 相手クラブに公式挑戦状を送る' : '⚔️ 상대 클럽에 카톡 공식 도전장 보내기'}</span>
                      </button>
                    </div>
                  )}

                  {/* 전광판 입장 버튼 (Senior Touch 52px Target) */}
                  <div className="space-y-1.5 pt-0.5">
                    {room.status === 'FINISHED' && (
                      <button
                        type="button"
                        onClick={() => {
                          const reportText = ClubStorage.generateTournamentResultReport(room);
                          if (navigator.clipboard) {
                            navigator.clipboard.writeText(reportText);
                            showToast(isJapanese ? '🏆 [表彰式＆受取確認] 結果要約告知がコピーされました！LINEグループに共有してください。' : '🏆 [시상식 및 수령 확인] 결과 요약 공지가 복사되었습니다! 카톡 단체방에 공유하세요.');
                          }
                        }}
                        className="w-full py-2.5 px-3 bg-gradient-to-r from-amber-400 to-yellow-400 hover:from-amber-300 hover:to-yellow-300 text-stone-950 font-black text-xs rounded-xl shadow-xs transition flex items-center justify-center gap-1.5 cursor-pointer border border-amber-300 active:scale-95"
                      >
                        <Trophy className="w-4 h-4 text-stone-950 shrink-0" />
                        <span>{isJapanese ? '📋 表彰式＆受取確認 (告知コピー)' : '📋 1초 시상식 및 수령 확인 (공지 복사)'}</span>
                      </button>
                    )}

                    <Link
                      href={`/club/${room.id}`}
                      className="w-full min-h-[52px] bg-gradient-to-r from-purple-700 to-indigo-800 hover:from-purple-800 hover:to-indigo-900 active:scale-98 text-white font-black text-sm rounded-2xl shadow-md transition flex items-center justify-center gap-2 cursor-pointer border border-purple-600"
                    >
                      <Trophy className="w-5 h-5 text-yellow-300" />
                      <span>{isJapanese ? '📡 リアルタイム電光掲示板に入場 (組別スコア / リーダーボード)' : '📡 실시간 디지털 전광판 입장 (조별 스코어 / 리더보드)'}</span>
                      <ArrowRight className="w-4 h-4 text-purple-200" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 탭 3: [번개 모임 갖기 - 1촌 전용 번개 & 클럽원 전용 번개] */}
      {/* ========================================================================= */}
      {activeHubTab === 'FLASH' && (
        <div className="space-y-3 animate-fadeIn">
          {/* 2대 번개 서브 탭 (1촌 전용 번개 vs 클럽원 전용 번개) */}
          <div className="bg-white p-1.5 rounded-2xl border-2 border-stone-200 shadow-sm grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => transitionClubView({ activeHubTab: 'FLASH', flashSubTab: '1CHON' })}
              className={`relative py-3 px-2 rounded-xl text-xs font-black transition flex items-center justify-center gap-1.5 cursor-pointer border ${
                flashSubTab === '1CHON'
                  ? 'bg-gradient-to-r from-emerald-600 to-emerald-700 text-white border-emerald-800 shadow-sm'
                  : 'bg-stone-50 hover:bg-stone-100 text-stone-700 border-stone-200'
              }`}
            >
              {hasActive1ChonFlash && (
                <span
                  className="absolute top-1 right-1.5 w-3.5 h-3.5 bg-red-600 text-white text-[8px] font-black rounded-full flex items-center justify-center shadow-xs animate-pulse ring-1 ring-white shrink-0"
                  title={isJapanese ? '進行中の仲間マッチあり' : '진행 중인 1촌 번개 있음'}
                >
                  N
                </span>
              )}
              <Heart className={`w-4 h-4 ${flashSubTab === '1CHON' ? 'text-amber-300 fill-amber-300' : 'text-emerald-700'}`} />
              <span className="text-xs font-black">{isJapanese ? '⚡ 仲間専用マッチ' : '⚡ 내 1촌 전용 번개'}</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                flashSubTab === '1CHON' ? 'bg-emerald-950 text-amber-300' : 'bg-stone-200 text-stone-600'
              }`}>
                {companions.length}{isJapanese ? '名' : '명'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => transitionClubView({ activeHubTab: 'FLASH', flashSubTab: 'CLUB_ONLY' })}
              className={`relative py-3 px-2 rounded-xl text-xs font-black transition flex items-center justify-center gap-1.5 cursor-pointer border ${
                flashSubTab === 'CLUB_ONLY'
                  ? 'bg-gradient-to-r from-amber-500 to-amber-600 text-stone-950 border-amber-700 shadow-sm'
                  : 'bg-stone-50 hover:bg-stone-100 text-stone-700 border-stone-200'
              }`}
            >
              {hasActiveClubFlash && (
                <span
                  className="absolute top-1 right-1.5 w-3.5 h-3.5 bg-red-600 text-white text-[8px] font-black rounded-full flex items-center justify-center shadow-xs animate-pulse ring-1 ring-white shrink-0"
                  title={isJapanese ? '進行中のクラブ員マッチあり' : '진행 중인 클럽원 번개 있음'}
                >
                  N
                </span>
              )}
              <Users className={`w-4 h-4 ${flashSubTab === 'CLUB_ONLY' ? 'text-stone-950' : 'text-amber-600'}`} />
              <span className="text-xs font-black">{isJapanese ? '👥 クラブ員専用マッチ' : '👥 클럽원 전용 번개'}</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                flashSubTab === 'CLUB_ONLY' ? 'bg-amber-950 text-amber-300' : 'bg-stone-200 text-stone-600'
              }`}>
                {myClubs.length}{isJapanese ? 'か所' : '곳'}
              </span>
            </button>
          </div>

          {/* 서브 탭 1: [내 1촌 전용 번개] */}
          {flashSubTab === '1CHON' && (
            <div className="space-y-3 animate-fadeIn">
              {/* 대표님 요청: '내 1촌에게 번개방 개설하기' 버튼을 최상단에 배치, 클릭 시 1촌 명단 팝업 */}
              <button
                type="button"
                data-testid="btn-open-create-1chon-flash"
                onClick={() => {
                  setLtnLightningScope('MULTI_OPEN');
                  setLtnOfflineGuests([]);
                  setLtnOfflineGuestInput('');
                  setShowCreate1ChonModal(true);
                }}
                className="w-full min-h-[54px] bg-gradient-to-r from-emerald-700 via-emerald-800 to-emerald-900 hover:from-emerald-600 hover:to-emerald-800 text-white font-black text-sm rounded-2xl shadow-md transition active:scale-98 flex items-center justify-center gap-2 cursor-pointer border border-emerald-600"
              >
                <Zap className="w-5 h-5 text-amber-300 fill-amber-300" />
                <span>{isJapanese ? `⚡ 仲間に招集マッチを開設する (${companions.length}名)` : `⚡ 내 1촌에게 번개방 개설하기 (${companions.length}명)`}</span>
              </button>

              {/* 진행 중인 1촌 번개 목록 */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs font-black text-stone-800 px-1">
                  <span className="flex items-center gap-1.5">
                    <Zap className="w-4 h-4 text-amber-500 fill-amber-500" />
                    <span>{isJapanese ? `進行中の仲間マッチ (${lightningRounds.length}件)` : `진행 중인 1촌 번개 (${lightningRounds.length}개)`}</span>
                  </span>
                  <span className="text-[10px] text-stone-400 font-bold">{isJapanese ? '承諾(Accept)時に参加確定' : '수락(Accept) 시 참가 확정'}</span>
                </div>

                {lightningRounds.length === 0 && (
                  <div className="bg-white rounded-3xl p-6 border border-stone-200 text-center space-y-2">
                    <p className="text-xs text-stone-500 font-bold">{isJapanese ? '現在進行中の仲間マッチはありません。' : '현재 진행 중인 1촌 번개가 없습니다.'}</p>
                    <p className="text-[11px] text-stone-400 font-medium">{isJapanese ? '上のボタンを押して、ゴルフ仲間に最初のマッチを提案してみましょう！' : '위 버튼을 눌러 내 1촌들에게 첫 번째 번개를 띄워보세요!'}</p>
                  </div>
                )}

                {lightningRounds.map((round) => {
                  const acceptedList = round.acceptedPlayers && round.acceptedPlayers.length > 0
                    ? round.acceptedPlayers
                    : round.currentPlayers.map((p) => ({ ...p, acceptedAt: round.createdAt }));
                  const acceptedCount = acceptedList.length;
                  const isMultiOpen = round.lightningScope === 'MULTI_OPEN' || round.targetPlayersCount >= 999;
                  const isFull = !isMultiOpen && acceptedCount >= 4;
                  const selfName = (ParkOnStorage.getUserDisplayName()).trim();
                  const isHost = round.hostName.trim() === selfName || round.hostId === 'self';
                  const hasAccepted = acceptedList.some((p) => p.name.trim() === selfName || (p.isHost && isHost));

                  return (
                    <div
                      key={round.id}
                      className={`bg-white rounded-2xl p-4 border-2 shadow-sm space-y-3 transition ${
                        isFull
                          ? 'border-amber-400 ring-2 ring-amber-200 bg-amber-50/30'
                          : acceptedCount >= 2
                          ? 'border-emerald-400 ring-1 ring-emerald-200'
                          : 'border-stone-200'
                      }`}
                    >
                      {/* 상단 뱃지 & 헤더 */}
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="bg-emerald-100 text-emerald-900 border border-emerald-300 text-[10px] font-black px-2 py-0.5 rounded-md flex items-center gap-1">
                              <Heart className="w-3 h-3 text-emerald-700 fill-emerald-700" />
                              <span>{isMultiOpen ? (isJapanese ? '👥 4名以上マッチ (無制限)' : '👥 4인 이상 번개 (무제한)') : (isJapanese ? '⛳ 4名マッチ' : '⛳ 4인 번개')}</span>
                            </span>
                            <span className="bg-stone-100 text-stone-800 text-[10px] font-bold px-2 py-0.5 rounded-md">
                              📅 {round.dateStr} {round.timeStr}
                            </span>
                            {isMultiOpen ? (
                              <span className="bg-amber-100 text-amber-950 border border-amber-300 text-[10px] font-black px-2 py-0.5 rounded-md">
                                {isJapanese ? `現在${acceptedCount}名参加中${acceptedCount >= 2 ? '・スタート可能！' : ''}` : `현재 ${acceptedCount}명 참여 중 ${acceptedCount >= 2 ? '· 출발 가능!' : ''}`}
                              </span>
                            ) : isFull ? (
                              <span className="bg-amber-400 text-stone-950 text-[10px] font-black px-2 py-0.5 rounded-md">
                                {isJapanese ? '🎉 4名完了 (スタート可能)' : '🎉 4인 완료 (출발 가능)'}
                              </span>
                            ) : (
                              <span className="bg-blue-100 text-blue-800 text-[10px] font-black px-2 py-0.5 rounded-md">
                                {acceptedCount >= 2 ? (isJapanese ? `🟢 2名以上確定 (${acceptedCount}/4名、スタート可能)` : `🟢 2인 이상 모임 (${acceptedCount}/4명, 출발 가능)`) : (isJapanese ? `⏳ 仲間の承諾待ち (${acceptedCount}/4名)` : `⏳ 1촌 수락 대기 중 (${acceptedCount}/4명)`)}
                              </span>
                            )}
                          </div>
                          <h3 className="font-black text-base text-stone-900 mt-1 leading-snug">
                            {round.courseName}
                          </h3>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleShare1ChonLightningKakao(round)}
                            className="p-2 text-stone-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-xl transition cursor-pointer shrink-0"
                            title={isJapanese ? 'LINEグループに共有' : '1촌 단톡방 공유'}
                          >
                            <Share2 className="w-4 h-4" />
                          </button>
                          {isHost && (
                            <button
                              type="button"
                              onClick={() => {
                                CompanionStorage.deleteLightningRound(round.id);
                                setLightningRounds(CompanionStorage.getLightningRounds());
                                showToast('🗑️ 1촌 번개방이 삭제되었습니다.');
                              }}
                              className="p-2 text-stone-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition cursor-pointer shrink-0"
                              title="번개방 삭제"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* 메시지 & 초대 대상 */}
                      <div className="bg-stone-50 p-2.5 rounded-xl border border-stone-200/80 text-xs space-y-1">
                        <div className="font-bold text-stone-800 flex items-center gap-1">
                          <span>💬</span>
                          <span>&quot;{round.notes}&quot;</span>
                        </div>
                        <div className="text-[10px] text-stone-500 font-medium">
                          {isJapanese ? '開設者' : '개설자'}: <strong>{round.hostName}</strong> {isHost && <span className="text-emerald-700 font-bold">({isJapanese ? '本人/リーダー' : '본인/방장'})</span>}
                          {round.invited1ChonNames && round.invited1ChonNames.length > 0 && (
                            <span> · {isJapanese ? '指定仲間' : '지정 1촌'}: {round.invited1ChonNames.join(', ')}</span>
                          )}
                        </div>
                      </div>

                      {/* 수락(Accept) 현황 프로그레스 & 수락 동반자 명단 */}
                      <div className="space-y-1.5 bg-emerald-50/50 p-3 rounded-xl border border-emerald-200">
                        <div className="flex justify-between text-xs font-extrabold text-stone-800">
                          <span>{isJapanese ? '仲間承諾(参加)確定者:' : '1촌 수락(참가) 확정자:'}</span>
                          <span className="text-emerald-800 font-black">
                            {isMultiOpen ? (isJapanese ? `${acceptedCount}名 (人数無制限)` : `${acceptedCount}명 (인원 무제한)`) : (isJapanese ? `${acceptedCount} / 4名完了` : `${acceptedCount} / 4명 완료`)}
                          </span>
                        </div>

                        {/* 프로그레스 바 */}
                        <div className="w-full bg-stone-200 h-2 rounded-full overflow-hidden">
                          <div
                            className="bg-gradient-to-r from-emerald-600 to-amber-500 h-full rounded-full transition-all duration-500"
                            style={{
                              width: isMultiOpen
                                ? `${Math.min(100, Math.max(20, (acceptedCount / 10) * 100))}%`
                                : `${Math.min(100, (acceptedCount / 4) * 100)}%`
                            }}
                          />
                        </div>

                        {/* 수락 완료 동반자 명단 칩 */}
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {acceptedList.map((p, idx) => (
                            <span
                              key={idx}
                              className="bg-white border border-emerald-300 text-emerald-950 text-[11px] font-black px-2.5 py-1 rounded-lg shadow-2xs flex items-center gap-1"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                              <span>{p.name}</span>
                              {p.isHost && <span className="text-[9px] text-emerald-600 font-bold">({isJapanese ? 'リーダー' : '방장'})</span>}
                              {isHost && !p.isHost && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    CompanionStorage.cancelAcceptLightningRound(round.id, p.name);
                                    setLightningRounds(CompanionStorage.getLightningRounds());
                                    showToast(`'${p.name}'님을 번개 명단에서 제외했습니다.`);
                                  }}
                                  className="ml-0.5 text-rose-500 hover:text-rose-700 font-black cursor-pointer"
                                  title="참가자 제외"
                                >
                                  ✕
                                </button>
                              )}
                            </span>
                          ))}
                          {!isMultiOpen && !isFull && (
                            <span className="bg-stone-100 text-stone-400 text-[11px] font-bold px-2 py-1 rounded-lg border border-dashed border-stone-300">
                              + {4 - acceptedCount}{isJapanese ? '名 承諾待ち' : '명 수락 대기 중'}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* 대표님 요청 핵심: 4인이 안 되어도 번개 친 사람(방장)은 2명이라도 언제든 바로 진행! */}
                      <div className="pt-1 space-y-2">
                        {isHost ? (
                          <div className="space-y-2">
                            <button
                              type="button"
                              data-testid={`btn-1chon-direct-add-${round.id}`}
                              onClick={() => {
                                setLtnManageOfflineInput('');
                                setLtnManageModal(round);
                              }}
                              className="w-full py-2.5 px-3 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border-2 border-indigo-300 font-black text-xs rounded-xl cursor-pointer transition flex items-center justify-center gap-1.5"
                            >
                              <UserPlus className="w-4 h-4 text-indigo-700 shrink-0" />
                              <span>👥 1촌 · 오프라인 인원 직접 추가</span>
                            </button>
                            {acceptedCount >= 2 ? (
                              <button
                                type="button"
                                onClick={() => handleStart1ChonRound(round)}
                                className="w-full min-h-[52px] bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-500 hover:from-amber-400 hover:to-yellow-300 active:scale-98 text-stone-950 font-black text-sm rounded-2xl shadow-lg transition flex items-center justify-center gap-2 cursor-pointer border border-yellow-300"
                              >
                                <Play className="w-5 h-5 text-stone-950 fill-stone-950" />
                                <span>
                                  {isJapanese ? `⛳ 現在${acceptedCount}名ですぐスタート (${acceptedCount > 4 ? 'リアルタイム組別電光板' : 'スコアカード'} ▶)` : `⛳ 현재 ${acceptedCount}명으로 지금 바로 출발 (${acceptedCount > 4 ? '실시간 조별 전광판' : '스코어카드'} ▶)`}
                                </span>
                              </button>
                            ) : (
                              <div className="w-full py-3 bg-stone-100 border border-dashed border-stone-300 rounded-xl text-center text-xs text-stone-500 font-bold">
                                {isJapanese ? '⏳ 仲間の承諾待ち (最低2名承諾でリーダーがすぐスタートできます)' : '⏳ 온라인 수락 또는 위 [직접 추가]로 2인 이상 모이면 바로 출발할 수 있습니다'}
                              </div>
                            )}
                          </div>
                        ) : (
                          // 초대받은 1촌 입장
                          hasAccepted ? (
                            <div className="space-y-1.5">
                              <div className="flex gap-2">
                                <div className="flex-1 min-h-[48px] bg-emerald-100 text-emerald-900 border border-emerald-300 font-black text-xs rounded-xl flex items-center justify-center gap-1.5">
                                  <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                                  <span>{isJapanese ? '参加承諾完了 (リーダーのスタート待ち)' : '참가 수락 완료 (방장 출발 대기 중)'}</span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleCancel1ChonLightning(round.id)}
                                  className="px-3 min-h-[48px] bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold rounded-xl border border-stone-300 transition cursor-pointer"
                                >
                                  {isJapanese ? '承諾取消' : '수락 취소'}
                                </button>
                              </div>
                              {acceptedCount >= 2 && (
                                <p className="text-[11px] text-center text-emerald-700 font-bold">
                                  {isJapanese ? '🟢 2名以上集まりました！リーダーがスタートボタンを押すとラウンドが開始されます。' : '🟢 2명 이상 모였습니다! 방장이 언제든 출발 버튼을 누르면 라운드가 시작됩니다.'}
                                </p>
                              )}
                            </div>
                          ) : isFull ? (
                            <div className="space-y-1.5">
                              <div className="w-full py-2 bg-stone-100 text-stone-600 rounded-xl text-center text-xs font-bold border border-stone-200">
                                {isJapanese ? '🎉 定員締切 (4名完了)' : '🎉 4인 정원 마감'}
                              </div>
                              <button
                                type="button"
                                onClick={() => showToast(isJapanese ? "⏳ 仲間マッチのキャンセル待ち登録が完了しました。空きが出次第優先してお知らせします。" : "⏳ 1촌 번개 대기 접수가 완료되었습니다. 취소 발생 시 우선 알림을 드립니다.")}
                                className="w-full py-2.5 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-500 text-stone-950 font-black text-xs rounded-xl shadow-xs transition flex items-center justify-center gap-1 cursor-pointer border border-amber-600 active:scale-95"
                              >
                                <span>{isJapanese ? '⏳ キャンセル待ち登録 (空き発生時に自動繰り上げ)' : '⏳ 대기자 등록 (취소 발생 시 자동 승계)'}</span>
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleAccept1ChonLightning(round.id)}
                              className="w-full min-h-[52px] bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-500 hover:to-emerald-600 active:scale-98 text-white font-black text-sm rounded-2xl shadow-md transition flex items-center justify-center gap-2 cursor-pointer border border-emerald-500"
                            >
                              <Hand className="w-5 h-5 text-amber-300" />
                              <span>{isJapanese ? '✋ 承諾する (参加確定)' : '✋ 수락하기 (참가 확정하기)'}</span>
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 서브 탭 2: [클럽원 전용 번개] */}
          {flashSubTab === 'CLUB_ONLY' && (
            <div className="space-y-3 animate-fadeIn">
              {/* 대표님 요청: 소속 클럽 선택 박스 전면 제거, 슬림한 '번개 개설하기' 버튼 단독 배치 (작은 번개 아이콘) */}
              <button
                type="button"
                onClick={() => {
                  const targetClub = myClubs.find((c) => c.id === selectedFlashClubId) || myClubs[0];
                  if (targetClub) {
                    setSelectedFlashClubId(targetClub.id);
                  }
                  setClubFlashLightningScope('MULTI_OPEN');
                  setShowCreateClubFlashModal(true);
                }}
                className="w-full py-3 px-4 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 active:scale-98 text-stone-950 font-black text-xs rounded-2xl shadow-xs transition flex items-center justify-center gap-1.5 cursor-pointer border border-amber-500"
              >
                <Zap className="w-3.5 h-3.5 text-stone-950 fill-stone-950 shrink-0" />
                <span>{isJapanese ? 'マッチを開設する' : '번개 개설하기'}</span>
              </button>

              {/* 클럽 번개 모집 목록 */}
              <div className="space-y-2.5">
                {(() => {
                  const currentClubId =
                    (selectedFlashClubId && myClubIds.includes(selectedFlashClubId) ? selectedFlashClubId : myClubs[0]?.id) || '';
                  const selClub = myClubs.find((c) => c.id === currentClubId) || myClubs[0];
                  const filtered = flashGatherings.filter((g) =>
                    g.type === 'CLUB_ONLY' &&
                    (currentClubId ? g.clubId === currentClubId : false)
                  );

                  // 오늘 및 향후 번개 (마감 기한 이내)
                  const upcomingGatherings = filtered.filter(
                    (g) => !ClubStorage.isFlashGatheringExpired(g)
                  );
                  // 지난 번개 (기한 만료 또는 마감/종료)
                  const pastGatherings = filtered.filter(
                    (g) => ClubStorage.isFlashGatheringExpired(g)
                  );

                  const renderFlashCard = (flash: FlashGathering, isPast = false) => {
                    const selfName = ParkOnStorage.getUserDisplayName(selectedFlashClubId);
                    const isParticipant = flash.currentParticipants.some((p) => p.name.includes(selfName));
                    const isHost = flash.hostName.includes(selfName) || flash.currentParticipants[0]?.name.includes(selfName);
                    const isFlashManager = isHost || isClubExecutive(selClub);
                    const isMultiOpen = flash.lightningScope === 'MULTI_OPEN' || flash.targetCount >= 999;
                    const isFull = !isMultiOpen && flash.currentParticipants.length >= 4;

                    return (
                      <div
                        key={flash.id}
                        className={`rounded-2xl p-4 border-2 shadow-sm space-y-3 transition ${
                          isPast
                            ? 'bg-stone-50 border-stone-200 opacity-80'
                            : isFull
                            ? 'bg-amber-50/30 border-amber-400 ring-2 ring-amber-200'
                            : flash.currentParticipants.length >= 2
                            ? 'bg-white border-amber-400 ring-1 ring-amber-200'
                            : 'bg-white border-stone-200'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="bg-amber-100 text-amber-950 border border-amber-300 text-[10px] font-black px-2 py-0.5 rounded-md">
                                🏛️ {flash.clubName}
                              </span>
                              <span className="bg-stone-100 text-stone-800 text-[10px] font-bold px-2 py-0.5 rounded-md">
                                {isMultiOpen ? (isJapanese ? '👥 4名以上マッチ (無制限)' : '👥 4인 이상 번개 (무제한)') : (isJapanese ? '⛳ 4名マッチ' : '⛳ 4인 번개')}
                              </span>
                              <span className="bg-stone-100 text-stone-800 text-[10px] font-bold px-2 py-0.5 rounded-md">
                                📅 {flash.playDate} {flash.playTime}
                              </span>
                              {!isPast && flash.expiresAt && (() => {
                                const expD = new Date(flash.expiresAt);
                                if (Number.isNaN(expD.getTime())) return null;
                                const mm = expD.getMonth() + 1;
                                const dd = expD.getDate();
                                const hh = String(expD.getHours()).padStart(2, '0');
                                const min = String(expD.getMinutes()).padStart(2, '0');
                                return (
                                  <span className="bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold px-2 py-0.5 rounded-md">
                                    ⏳ {mm}/{dd} {hh}:{min} 마감
                                  </span>
                                );
                              })()}
                              {isPast ? (
                                <span className="bg-stone-200 text-stone-700 text-[10px] font-black px-2 py-0.5 rounded-md">
                                  {isJapanese ? '🏁 過去のマッチ (終了)' : '🏁 지난 번개 (종료)'}
                                </span>
                              ) : isMultiOpen ? (
                                <span className="bg-amber-200 text-stone-950 text-[10px] font-black px-2 py-0.5 rounded-md">
                                  {isJapanese ? `現在${flash.currentParticipants.length}名参加中${flash.currentParticipants.length >= 2 ? '・スタート可能！' : ''}` : `현재 ${flash.currentParticipants.length}명 참여 중 ${flash.currentParticipants.length >= 2 ? '· 출발 가능!' : ''}`}
                                </span>
                              ) : isFull ? (
                                <span className="bg-amber-400 text-stone-950 text-[10px] font-black px-2 py-0.5 rounded-md">
                                  {isJapanese ? '🎉 4名完了 (スタート可能)' : '🎉 4인 완료 (출발 가능)'}
                                </span>
                              ) : (
                                <span className="bg-emerald-100 text-emerald-800 text-[10px] font-black px-2 py-0.5 rounded-md">
                                  {flash.currentParticipants.length >= 2
                                    ? (isJapanese ? `🟢 2名以上確定 (${flash.currentParticipants.length}/4名、スタート可能)` : `🟢 2인 이상 모임 (${flash.currentParticipants.length}/4명, 출발 가능)`)
                                    : (isJapanese ? `募集中 (${flash.currentParticipants.length}/4名)` : `모집 중 (${flash.currentParticipants.length}/4명)`)}
                                </span>
                              )}
                            </div>
                            <h3 className="font-black text-base text-stone-900 mt-1 leading-snug">
                              {flash.title}
                            </h3>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleShareClubFlashKakao(flash)}
                              className="p-2 text-stone-600 hover:text-amber-700 hover:bg-amber-50 rounded-xl transition cursor-pointer shrink-0"
                              title={isJapanese ? 'クラブLINEグループに共有' : '클럽 단톡방 공유'}
                            >
                              <Share2 className="w-4 h-4" />
                            </button>
                            {isFlashManager && !isPast && (
                              <button
                                type="button"
                                data-testid={`btn-delete-flash-${flash.id}`}
                                onClick={() => setConfirmDeleteFlash(flash)}
                                className="p-2 text-stone-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition cursor-pointer shrink-0"
                                title={isJapanese ? '招集ラウンド削除' : '번개 모임 취소/삭제'}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="bg-stone-50 p-2.5 rounded-xl border border-stone-200/80 text-xs space-y-1">
                          <div className="font-bold text-stone-800">
                            {isJapanese ? '場所' : '장소'}: <strong>{flash.courseName}</strong> · {isJapanese ? '開設者' : '개설자'}: {flash.hostName} {isHost && <span className="text-amber-700 font-bold">({isJapanese ? '本人/リーダー' : '본인/방장'})</span>}
                          </div>
                          {flash.notes && (
                            <div className="text-[11px] text-stone-600">&quot;{flash.notes}&quot;</div>
                          )}
                        </div>

                        {/* 참가자 명단 */}
                        <div className="flex flex-wrap gap-1.5">
                          {flash.currentParticipants.map((p, idx) => (
                            <span
                              key={idx}
                              className="bg-emerald-50 border border-emerald-300 text-emerald-950 text-[11px] font-black px-2 py-0.5 rounded-md flex items-center gap-1"
                            >
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                              <span>{p.name}</span>
                              {idx === 0 && <span className="text-[9px] text-amber-700 font-bold">({isJapanese ? 'リーダー' : '방장'})</span>}
                              {isFlashManager && !isPast && idx > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    ClubStorage.cancelFlashGathering(flash.id, p.name);
                                    refreshAllData();
                                    showToast(`'${p.name}'님을 번개 명단에서 제외했습니다.`);
                                  }}
                                  className="ml-0.5 text-rose-500 hover:text-rose-700 font-black cursor-pointer"
                                  title="참가자 제외"
                                >
                                  ✕
                                </button>
                              )}
                            </span>
                          ))}
                          {!isPast && !isMultiOpen && !isFull && (
                            <span className="bg-stone-100 text-stone-400 text-[11px] font-bold px-2 py-1 rounded-lg border border-dashed border-stone-300">
                              + {4 - flash.currentParticipants.length}{isJapanese ? '名 募集中' : '명 모집 중'}
                            </span>
                          )}
                        </div>

                        {/* 조작 버튼 영역 */}
                        <div className="pt-1 space-y-2">
                          {isPast ? (
                            <div className="w-full py-2 bg-stone-100 border border-stone-200 rounded-xl text-center text-xs text-stone-500 font-bold">
                              {isJapanese ? `🏁 競技完了した過去のマッチです (${flash.currentParticipants.length}名参加)` : `🏁 경기 완료된 과거 번개입니다 (${flash.currentParticipants.length}명 참가)`}
                            </div>
                          ) : isFlashManager ? (
                            <div className="space-y-2">
                              <button
                                type="button"
                                data-testid={`btn-flash-direct-add-${flash.id}`}
                                onClick={() => {
                                  setFlashSelectedClubMemberNames([]);
                                  setFlashAddGuestName('');
                                  setFlashMemberSearch('');
                                  setFlashManageModal(flash);
                                }}
                                className="w-full py-2.5 px-3 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border-2 border-indigo-300 font-black text-xs rounded-xl cursor-pointer transition flex items-center justify-center gap-1.5"
                              >
                                <UserPlus className="w-4 h-4 text-indigo-700 shrink-0" />
                                <span>{isJapanese ? '👥 メンバー直接追加・管理（対面/現地合流）' : '👥 인원 직접 추가 · 관리 (현장/대면 합류)'}</span>
                              </button>
                              {flash.currentParticipants.length >= 2 ? (
                                <button
                                  type="button"
                                  onClick={() => handleStartClubFlashRound(flash)}
                                  className="w-full min-h-[52px] bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-500 hover:from-amber-400 hover:to-yellow-300 active:scale-98 text-stone-950 font-black text-sm rounded-2xl shadow-lg transition flex items-center justify-center gap-2 cursor-pointer border border-yellow-300"
                                >
                                  <Play className="w-5 h-5 text-stone-950 fill-stone-950" />
                                  <span>
                                    {isJapanese ? `⛳ 現在${flash.currentParticipants.length}名ですぐスタート (${flash.currentParticipants.length > 4 ? 'リアルタイム組別電光板' : 'スコアカード'} ▶)` : `⛳ 현재 ${flash.currentParticipants.length}명으로 지금 바로 출발 (${flash.currentParticipants.length > 4 ? '실시간 조별 전광판' : '스코어카드'} ▶)`}
                                  </span>
                                </button>
                              ) : (
                                <div className="w-full py-2.5 bg-stone-100 border border-dashed border-stone-300 rounded-xl text-center text-xs text-stone-500 font-bold">
                                  {isJapanese ? '⏳ オンライン参加または上の[直接追加]で2名以上揃うとすぐスタートできます' : '⏳ 온라인 참여 또는 위 [인원 직접 추가]로 2인 이상 모이면 바로 출발할 수 있습니다'}
                                </div>
                              )}
                            </div>
                          ) : (
                            // 클럽원 입장
                            isParticipant ? (
                              <div className="space-y-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleLeaveClubFlash(flash.id)}
                                  className="w-full py-2.5 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-xs rounded-xl border border-stone-300 cursor-pointer"
                                >
                                  {isJapanese ? '参加申請を取消す' : '참가 신청 취소하기'}
                                </button>
                                {flash.currentParticipants.length >= 2 && (
                                  <p className="text-[11px] text-center text-emerald-700 font-bold">
                                    {isJapanese ? '🟢 2名以上集まりました！リーダーがスタートボタンを押すとラウンドが開始されます。' : '🟢 2명 이상 모였습니다! 방장이 출발 버튼을 누르면 라운드가 시작됩니다.'}
                                  </p>
                                )}
                              </div>
                            ) : isFull ? (() => {
                              const isWaiting = flash.waitingList?.some((w) => w.name.includes(selfName));
                              const waitIdx = (flash.waitingList || []).findIndex((w) => w.name.includes(selfName));
                              const waitRank = waitIdx >= 0 ? waitIdx + 1 : 0;
                              const totalWait = flash.waitingList?.length || 0;

                              return (
                                <div className="space-y-1.5">
                                  <div className="w-full py-2 bg-stone-100 text-stone-600 rounded-xl text-center text-xs font-bold border border-stone-200">
                                    {isJapanese ? `🎉 定員締切 (4名完了)${totalWait > 0 ? ` · 待ち${totalWait}名` : ''}` : `🎉 정원 마감 (4인 완료)${totalWait > 0 ? ` · 대기 ${totalWait}명` : ''}`}
                                  </div>
                                  {isWaiting ? (
                                    <div className="flex gap-2">
                                      <div className="flex-1 py-2.5 bg-amber-50 text-amber-900 border border-amber-300 rounded-xl text-xs font-black text-center flex items-center justify-center gap-1 shadow-2xs">
                                        <span>{isJapanese ? `⏳ キャンセル待ち第${waitRank}順位登録完了` : `⏳ 대기 ${waitRank}순위 등록 완료`}</span>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => handleLeaveClubFlash(flash.id)}
                                        className="px-3 py-2.5 bg-stone-100 hover:bg-stone-200 text-stone-600 rounded-xl text-xs font-bold border border-stone-300 cursor-pointer"
                                      >
                                        {isJapanese ? '待ち取消' : '대기 취소'}
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => handleJoinClubFlash(flash.id)}
                                      className="w-full min-h-[46px] bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-500 text-stone-950 font-black text-xs rounded-xl shadow-xs transition flex items-center justify-center gap-1 cursor-pointer border border-amber-600 active:scale-95"
                                    >
                                      <span>{isJapanese ? '⏳ キャンセル待ち登録 (空き発生時に自動繰り上げ)' : '⏳ 대기자 등록 (취소 발생 시 자동 승계)'}</span>
                                    </button>
                                  )}
                                </div>
                              );
                            })() : (
                              <button
                                type="button"
                                onClick={() => handleJoinClubFlash(flash.id)}
                                className="w-full min-h-[48px] bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 text-stone-950 font-black text-xs rounded-xl shadow-xs transition flex items-center justify-center gap-1.5 cursor-pointer border border-amber-600"
                              >
                                <Hand className="w-4 h-4 text-stone-950" />
                                <span>{isJapanese ? '✋ クラブマッチに参加申請する' : '✋ 클럽 번개 참가 신청하기'}</span>
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    );
                  };

                  return (
                    <>
                      {/* ⚡ 현재 참여 가능한 오늘/예정 번개 헤더 */}
                      <div className="flex items-center justify-between text-xs font-black text-stone-800 px-1">
                        <span className="flex items-center gap-1.5">
                          <Zap className="w-4 h-4 text-amber-500 fill-amber-500 shrink-0" />
                          <span>{selClub?.name ? `${selClub.name} ` : ''}{isJapanese ? `参加可能なマッチ (${upcomingGatherings.length}件)` : `참여 가능한 번개 (${upcomingGatherings.length}개)`}</span>
                        </span>
                      </div>

                      {upcomingGatherings.length === 0 ? (
                        <div className="bg-white rounded-3xl p-6 border border-stone-200 text-center space-y-2">
                          <p className="text-xs text-stone-500 font-bold">{isJapanese ? '現在募集中のマッチはありません。' : '현재 모집 중인 번개가 없습니다.'}</p>
                          <p className="text-[11px] text-stone-400 font-medium">{isJapanese ? '上の[マッチを開設する]ボタンを押して、クラブ会員に提案してみましょう！' : '위 [번개 개설하기] 버튼을 눌러 클럽 회원들에게 번개를 제안해보세요!'}</p>
                        </div>
                      ) : (
                        upcomingGatherings.map((flash) => renderFlashCard(flash, false))
                      )}

                      {/* 📁 지난 번개 완료 내역 (3개월 누적 대비 아코디언 분리) */}
                      {pastGatherings.length > 0 && (
                        <div className="pt-2 border-t border-stone-200/80">
                          <button
                            type="button"
                            onClick={() => setShowPastFlashGatherings((prev) => !prev)}
                            className="w-full min-h-[44px] py-2.5 px-3 bg-stone-100 hover:bg-stone-200/80 active:bg-stone-200 border border-stone-200 rounded-xl flex items-center justify-between text-xs font-bold text-stone-700 transition cursor-pointer"
                          >
                            <span className="flex items-center gap-1.5">
                              <span>{isJapanese ? `📁 過去のマッチ完了履歴 (${pastGatherings.length}件)` : `📁 지난 번개 완료 내역 (${pastGatherings.length}건)`}</span>
                            </span>
                            <span className="text-xs font-bold text-stone-500">
                              {showPastFlashGatherings ? (isJapanese ? '閉じる ▲' : '접기 ▲') : (isJapanese ? 'もっと見る ▼' : '펼쳐보기 ▼')}
                            </span>
                          </button>

                          {showPastFlashGatherings && (
                            <div className="space-y-2.5 mt-2.5">
                              {pastGatherings.map((flash) => renderFlashCard(flash, true))}
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  );

                })()}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 최하단 여유롭고 완만한 와이드 이전으로 복귀 버튼 */}
      <div className="pt-2 pb-8">
        <button
          type="button"
          onClick={() => navigateBackOneStep(router, '/')}
          className="w-full py-3.5 px-4 bg-white hover:bg-stone-50 border-2 border-stone-300 hover:border-stone-400 text-stone-800 font-black text-sm rounded-2xl shadow-xs transition active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5 text-stone-600" />
          <span>{isJapanese ? '戻る' : '이전으로'}</span>
        </button>
      </div>

      {/* ========================================================================= */}
      {/* MODAL 1: 새 클럽 창단 모달 (회장/총무) */}
      {/* ========================================================================= */}
      {showCreateClubModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl border border-stone-200 overflow-hidden">
            <div className="bg-gradient-to-r from-emerald-800 to-emerald-950 text-white p-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-amber-300" />
                <h3 className="font-extrabold text-base">
                  {newClubSportType === 'GOLF'
                    ? '새 일반골프 클럽 창단'
                    : isJapanese
                    ? '新規パークゴルフクラブ創設'
                    : '새 파크골프 클럽 창단'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateClubModal(false)}
                className="text-stone-300 hover:text-white p-1 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateClubSubmit} className="p-4 space-y-3.5 text-stone-800 max-h-[80vh] overflow-y-auto">
              <div className="space-y-1">
                <label className="text-xs font-extrabold text-stone-800">종목 구분 *</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewClubSportType('PARK')}
                    className={`py-2 px-3 rounded-xl text-xs font-black border cursor-pointer ${
                      newClubSportType === 'PARK' ? 'bg-emerald-700 text-white border-emerald-800' : 'bg-stone-50 text-stone-700 border-stone-300'
                    }`}
                  >
                    ⛳ 파크골프 (PARK)
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewClubSportType('GOLF')}
                    className={`py-2 px-3 rounded-xl text-xs font-black border cursor-pointer ${
                      newClubSportType === 'GOLF' ? 'bg-slate-900 text-teal-300 border-slate-950' : 'bg-stone-50 text-stone-700 border-stone-300'
                    }`}
                  >
                    🏌️ 일반골프 (GOLF)
                  </button>
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-extrabold text-stone-800">{isJapanese ? 'クラブ名 *' : '클럽 이름 *'}</label>
                <input
                  type="text"
                  value={newClubName}
                  onChange={(e) => setNewClubName(e.target.value)}
                  placeholder={isJapanese ? '例: 札幌さくらパークゴルフクラブ' : '예: 구미 동락 에이스 파크골프 클럽'}
                  className="w-full px-3 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-xs font-bold focus:outline-none focus:border-emerald-600"
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-extrabold text-stone-800">{isJapanese ? '活動地域' : '연고 지역'}</label>
                <input
                  type="text"
                  value={newClubRegion}
                  onChange={(e) => setNewClubRegion(e.target.value)}
                  placeholder={isJapanese ? '例: 北海道 札幌、東京都 江東区など' : '예: 경북 구미, 부산 사상 등'}
                  className="w-full px-3 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-xs font-bold focus:outline-none focus:border-emerald-600"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-extrabold text-stone-800">{isJapanese ? 'ホームコース選択 *' : '홈 구장 선택 *'}</label>
                  <button
                    type="button"
                    onClick={() => {
                      setCourseSearchTarget('NEW_CLUB');
                      setCourseSearchTerm('');
                      setCourseRegionFilter('전체');
                      setShowCourseSearchModal(true);
                    }}
                    className="text-emerald-700 hover:text-emerald-900 text-xs font-black flex items-center gap-1 cursor-pointer"
                  >
                    <Search className="w-3.5 h-3.5" />
                    <span>{isJapanese ? '全国コース検索' : '전국 구장 검색'}</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCourseSearchTarget('NEW_CLUB');
                    setCourseSearchTerm('');
                    setCourseRegionFilter('전체');
                    setShowCourseSearchModal(true);
                  }}
                  className="w-full p-2.5 bg-stone-50 hover:bg-emerald-50/50 border border-stone-300 rounded-xl flex items-center justify-between text-xs font-bold text-stone-800 transition cursor-pointer text-left"
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <MapPin className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span className="truncate font-black">{newClubSelectedCourse.name}</span>
                  </span>
                  <span className="text-stone-500 shrink-0 text-[11px] ml-2">
                    {newClubSelectedCourse.region} · {newClubSelectedCourse.totalHoles}{isJapanese ? 'ホール ▾' : '홀 ▾'}
                  </span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-xs font-extrabold text-stone-800">{isJapanese ? '会長名' : '회장 이름'}</label>
                  <input
                    type="text"
                    value={newClubPresident}
                    onChange={(e) => setNewClubPresident(e.target.value)}
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl text-xs font-bold"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-extrabold text-stone-800">{isJapanese ? '総務名 (本人)' : '총무 이름 (본인)'}</label>
                  <input
                    type="text"
                    value={newClubManager}
                    onChange={(e) => setNewClubManager(e.target.value)}
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl text-xs font-bold"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-extrabold text-stone-800">{isJapanese ? 'お問い合わせ連絡先' : '문의 연락처'}</label>
                <input
                  type="text"
                  value={newClubPhone}
                  onChange={(e) => setNewClubPhone(e.target.value)}
                  placeholder="010-1234-5678"
                  className="w-full px-3 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-xs font-bold"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-extrabold text-stone-800">{isJapanese ? 'クラブ紹介文' : '클럽 소개글'}</label>
                <textarea
                  value={newClubDesc}
                  onChange={(e) => setNewClubDesc(e.target.value)}
                  rows={2}
                  placeholder={isJapanese ? '例: さくらコースを愛する愛好家クラブです。毎月第2土曜日に定期月例会開催！' : '예: 구미 동락구장을 사랑하는 동호인 클럽입니다. 매월 둘째 주 토요일 정기 월례회 개최!'}
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl text-xs font-medium"
                />
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateClubModal(false)}
                  className="w-1/3 py-3 bg-stone-100 text-stone-600 font-bold text-xs rounded-xl"
                >
                  {isJapanese ? 'キャンセル' : '취소'}
                </button>
                <button
                  type="submit"
                  className="w-2/3 py-3 bg-emerald-700 hover:bg-emerald-800 text-white font-black text-xs rounded-xl shadow-md"
                >
                  {isJapanese ? '新規クラブを創設する' : '새 클럽 창단하기'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2: 전국 클럽 찾아보기 및 가입 신청 모달 (팝업창) */}
      {/* ========================================================================= */}
      {showClubBrowseModal && (() => {
        const searchTerm = (browseConfirmedSearch || clubBrowseSearch).trim().toLowerCase();
        const filtered = clubs
          .filter((c) => {
            if (c.isPublic !== true || c.publicRecruitConfirmed !== true || c.recruitStatus === 'CLOSED') return false;
            if (onlyRecruitingFilter) {
              const isRec = c.recruitStatus === 'RECRUITING' || c.recruitStatus === 'ALWAYS';
              if (!isRec) return false;
            }
            if (!searchTerm) return true;
            return (
              c.name.toLowerCase().includes(searchTerm) ||
              c.region.toLowerCase().includes(searchTerm) ||
              c.homeCourseName.toLowerCase().includes(searchTerm) ||
              (c.description && c.description.toLowerCase().includes(searchTerm))
            );
          })
          .sort((a, b) => {
            // 1순위: 파키 앱 (PARKY APP) 공식 가입 클럽 최우선 상단 정렬
            const aIsParkOn = a.isParkOnClub !== false ? 1 : 0;
            const bIsParkOn = b.isParkOnClub !== false ? 1 : 0;
            if (aIsParkOn !== bIsParkOn) return bIsParkOn - aIsParkOn;

            // 2순위: 단원 모집 중인 클럽 우선 (RECRUITING / ALWAYS > SCHEDULED > CLOSED)
            const aRec = a.recruitStatus === 'RECRUITING' || a.recruitStatus === 'ALWAYS' ? 2 : a.recruitStatus === 'SCHEDULED' ? 1 : 0;
            const bRec = b.recruitStatus === 'RECRUITING' || b.recruitStatus === 'ALWAYS' ? 2 : b.recruitStatus === 'SCHEDULED' ? 1 : 0;
            if (aRec !== bRec) return bRec - aRec;

            // 3순위: 회원 수 많은 순
            return (b.memberCount || 0) - (a.memberCount || 0);
          });

        return (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
            <div className="bg-white rounded-3xl w-full max-w-lg shadow-2xl border border-stone-200 overflow-hidden flex flex-col max-h-[85vh]">
              {/* 모달 상단 헤더 */}
              <div className="bg-gradient-to-r from-purple-950 via-purple-900 to-stone-900 text-white p-4 flex items-center justify-between shrink-0 shadow-sm border-b border-purple-800">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-amber-400 to-amber-500 text-stone-950 flex items-center justify-center font-black text-sm shadow-xs">
                    🔍
                  </div>
                  <div>
                    <h3 className="font-black text-base text-white flex items-center gap-1.5">
                      <span>{isJapanese ? '全国クラブ検索＆加入申請' : '전국 클럽 찾아보기 및 가입'}</span>
                    </h3>
                    <p className="text-[11px] text-amber-300 font-bold">
                      {isJapanese ? '地域またはクラブ名を検索してパークゴルフ オールインワン加入クラブを見つけましょう' : '지역 또는 클럽명을 검색하여 파키 앱 (PARKY APP) 가입 클럽을 우선 찾아보세요'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowClubBrowseModal(false)}
                  className="text-stone-300 hover:text-white p-1.5 rounded-xl hover:bg-white/10 transition cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* 검색창 & 단원 모집 필터 (고정 영역) */}
              <div className="p-3.5 bg-stone-50 border-b border-stone-200 space-y-2.5 shrink-0">
                {/* 검색 인풋 & 검색 버튼 */}
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-stone-400 absolute left-3 top-3.5" />
                    <input
                      type="text"
                      value={clubBrowseSearch}
                      onChange={(e) => setClubBrowseSearch(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          setBrowseConfirmedSearch(clubBrowseSearch.trim());
                        }
                      }}
                      placeholder={isJapanese ? '地域(例: 札幌、東京、大阪)またはクラブ名を入力...' : '지역(예: 구미, 대구, 부산) 또는 클럽명 입력...'}
                      className="w-full pl-9 pr-8 py-2.5 bg-white border-2 border-purple-300 focus:border-purple-600 rounded-xl text-xs font-black placeholder:text-stone-400 outline-none transition shadow-xs"
                    />
                    {clubBrowseSearch && (
                      <button
                        type="button"
                        onClick={() => {
                          setClubBrowseSearch('');
                          setBrowseConfirmedSearch('');
                        }}
                        className="absolute right-2.5 top-2.5 text-stone-400 hover:text-stone-700 text-xs font-bold p-1 cursor-pointer"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setBrowseConfirmedSearch(clubBrowseSearch.trim())}
                    className="px-4 py-2.5 bg-gradient-to-r from-purple-700 to-purple-900 hover:from-purple-800 hover:to-purple-950 active:scale-95 text-white font-black text-xs rounded-xl shadow-md cursor-pointer shrink-0 transition flex items-center gap-1.5"
                  >
                    <Search className="w-3.5 h-3.5 text-amber-300" />
                    <span>{isJapanese ? '検索' : '검색'}</span>
                  </button>
                </div>

                {/* 단원(회원) 모집 중 필터 옵션 (지역 칩 제거 후 신설) */}
                <div className="flex items-center justify-between text-xs pt-1 px-1">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={onlyRecruitingFilter}
                      onChange={(e) => setOnlyRecruitingFilter(e.target.checked)}
                      className="w-4 h-4 accent-emerald-600 rounded cursor-pointer"
                    />
                    <span className="font-extrabold text-stone-700 text-xs">
                      {isJapanese ? '🟢 新規会員募集中クラブのみ表示' : '🟢 신규 단원(회원) 모집 중인 클럽만 보기'}
                    </span>
                  </label>
                  <span className="text-[10px] font-bold text-stone-400">
                    {onlyRecruitingFilter ? (isJapanese ? '募集中フィルターON' : '모집 중 필터 켬') : (isJapanese ? '全ての状態' : '전체 상태')}
                  </span>
                </div>

                {/* 검색 상태 안내 */}
                <div className="flex items-center justify-between text-[11px] px-0.5">
                  {searchTerm ? (
                    filtered.length > 0 ? (
                      <span className="font-black text-purple-900 flex items-center gap-1">
                        <span>✅</span>
                        <span>{isJapanese ? `「${browseConfirmedSearch || clubBrowseSearch}」検索結果: 計 ${filtered.length}クラブ (👑 パークゴルフ オールインワン加入クラブ最優先)` : `'${browseConfirmedSearch || clubBrowseSearch}' 검색 결과: 총 ${filtered.length}개 클럽 (👑 파키 앱 (PARKY APP) 가입 클럽 1순위)`}</span>
                      </span>
                    ) : (
                      <span className="font-black text-rose-600 flex items-center gap-1">
                        <span>❌</span>
                        <span>{isJapanese ? `「${browseConfirmedSearch || clubBrowseSearch}」検索結果がありません (0件)` : `'${browseConfirmedSearch || clubBrowseSearch}' 검색 결과가 없습니다 (0건)`}</span>
                      </span>
                    )
                  ) : (
                    <span className="font-bold text-stone-500">
                      {isJapanese ? `全国登録クラブ一覧 (計 ${clubs.length}か所 · 👑 パークゴルフ オールインワン加入クラブ最優先)` : `전국 등록 클럽 전체보기 (총 ${clubs.length}곳 · 👑 파키 앱 (PARKY APP) 가입 클럽 최우선 정렬)`}
                    </span>
                  )}
                </div>
              </div>

              {/* 검색 결과 리스트 (스크롤 영역) */}
              <div className="p-3.5 space-y-3 overflow-y-auto flex-1">
                {filtered.length === 0 ? (
                  <div className="p-6 bg-stone-50 border-2 border-dashed border-stone-300 rounded-2xl text-center space-y-3">
                    <div className="w-12 h-12 rounded-full bg-stone-200 text-stone-500 mx-auto flex items-center justify-center text-xl font-black">
                      🔍
                    </div>
                    <div className="space-y-1">
                      <p className="font-black text-stone-900 text-sm">
                        {searchTerm ? (isJapanese ? `「${browseConfirmedSearch || clubBrowseSearch}」検索結果がありません (0件)` : `'${browseConfirmedSearch || clubBrowseSearch}' 검색 결과가 없습니다 (0건)`) : (isJapanese ? '登録されたクラブがありません' : '등록된 클럽이 없습니다')}
                      </p>
                      <p className="text-xs text-stone-500 font-bold leading-relaxed">
                        {isJapanese ? <>現在登録されている該当クラブがありません。<br />地域第1号のクラブを今すぐ創設してみましょう！</> : <>현재 등록되어 있는 해당 클럽이나 지역 동호회가 없습니다.<br />우리 지역 1호 클럽을 지금 직접 창단해보세요!</>}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowClubBrowseModal(false);
                        transitionClubView({ activeHubTab: 'CLUBS', clubSubTab: 'CREATE' });
                      }}
                      className="px-4 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-stone-950 font-black text-xs rounded-xl shadow-md active:scale-95 cursor-pointer"
                    >
                      {isJapanese ? '➕ 新規クラブを創設する' : '➕ 새 클럽 직접 창단하기'}
                    </button>
                  </div>
                ) : (
                  filtered.map((club) => {
                    const isJoined = myClubIds.includes(club.id);
                    const isParkOn = club.isParkOnClub !== false;

                    return (
                      <div
                        key={club.id}
                        className={`p-3.5 rounded-2xl border-2 transition space-y-2.5 ${
                          isParkOn
                            ? 'bg-gradient-to-br from-amber-50/70 via-white to-orange-50/50 border-amber-400 shadow-sm'
                            : 'bg-stone-50 border-stone-200'
                        }`}
                      >
                        {/* 클럽 구분 배지 (파키 앱 (PARKY APP) 가입 클럽 최우선 강조 & 단원 모집 상태) */}
                        <div className="flex items-center justify-between gap-1 flex-wrap">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {isParkOn ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-amber-500 via-amber-400 to-amber-500 text-stone-950 font-black text-[10px] shadow-xs border border-amber-600/40">
                                <span>👑</span>
                                <span>{isJapanese ? 'パークゴルフ オールインワン加入クラブ' : '파키 앱 (PARKY APP) 가입 클럽'}</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-stone-200 text-stone-600 font-bold text-[10px]">
                                {isJapanese ? '一般愛好会' : '일반 동호회'}
                              </span>
                            )}

                            {/* 단원 모집 상태 배지 */}
                            {club.recruitStatus === 'RECRUITING' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-300 font-black text-[10px]">
                                <span>🟢</span>
                                <span>{isJapanese ? `会員募集中 ${club.recruitQuota ? `(${club.recruitQuota}名)` : ''}` : `단원 모집 중 ${club.recruitQuota ? `(${club.recruitQuota}명)` : ''}`}</span>
                              </span>
                            )}
                            {club.recruitStatus === 'ALWAYS' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-300 font-black text-[10px]">
                                <span>🟢</span>
                                <span>{isJapanese ? '会員常時募集中' : '단원 상시 모집'}</span>
                              </span>
                            )}
                            {club.recruitStatus === 'SCHEDULED' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300 font-black text-[10px]">
                                <span>⏳</span>
                                <span>{isJapanese ? '会員募集予定' : '단원 모집 예정'}</span>
                              </span>
                            )}
                            {club.recruitStatus === 'CLOSED' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-stone-200 text-stone-600 font-bold text-[10px]">
                                <span>🔒</span>
                                <span>{isJapanese ? '募集締切 (募集なし)' : '모집 마감 (모집 없음)'}</span>
                              </span>
                            )}
                          </div>

                          {isJoined && (
                            <span className="bg-emerald-700 text-white text-[10px] font-black px-2 py-0.5 rounded-md flex items-center gap-1">
                              <span>✓</span>
                              <span>{isJapanese ? '所属クラブ' : '내 소속 클럽'}</span>
                            </span>
                          )}
                        </div>

                        {/* 클럽 기본 정보 & 액션 버튼 */}
                        <div className="flex items-start justify-between gap-2">
                          <div className="space-y-1">
                            <h4 className="font-black text-sm text-stone-900 leading-tight">
                              {club.name}
                            </h4>
                            <p className="text-xs text-stone-600 font-bold">
                              📍 {club.region} · {club.homeCourseName} ({isJapanese ? `会員 ${club.memberCount}名` : `회원 ${club.memberCount}명`})
                            </p>
                            <p className="text-[11px] text-stone-400 font-medium">
                              {isJapanese ? `会長: ${club.presidentName || '未指定'} · 総務: ${club.managerName || '未指定'}` : `회장: ${club.presidentName || '미지정'} · 총무: ${club.managerName || '미지정'}`}
                            </p>
                          </div>

                          <div className="flex flex-col gap-1.5 shrink-0">
                            {isJoined ? (
                              <Link
                                href={`/club/${club.id}`}
                                onClick={() => setShowClubBrowseModal(false)}
                                className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-black text-xs rounded-xl shadow-xs active:scale-95 text-center flex items-center justify-center gap-1"
                              >
                                <span>{isJapanese ? '移動' : '바로가기'}</span>
                                <span>⛳</span>
                              </Link>
                            ) : club.recruitStatus === 'CLOSED' ? (
                              <button
                                disabled
                                className="px-3 py-1.5 bg-stone-200 text-stone-400 font-bold text-xs rounded-xl cursor-not-allowed text-center"
                              >
                                {isJapanese ? '🔒 募集締切' : '🔒 모집 마감'}
                              </button>
                            ) : club.recruitStatus === 'SCHEDULED' ? (
                              <button
                                type="button"
                                onClick={() => showToast(isJapanese ? `📅 [${club.name}] ${club.recruitTargetDate || '後日'}に新規会員募集が開始されます。` : `📅 [${club.name}] ${club.recruitTargetDate || '추후'}에 신규 단원 정식 모집 공고가 오픈됩니다.`)}
                                className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-black text-xs rounded-xl shadow-xs cursor-pointer text-center active:scale-95"
                              >
                                {isJapanese ? '募集予定通知 🔔' : '모집 예정 알림 🔔'}
                              </button>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowClubBrowseModal(false);
                                    setApplyingClub(club);
                                  }}
                                  className="px-3 py-1.5 bg-purple-700 hover:bg-purple-800 active:scale-95 text-white font-black text-xs rounded-xl shadow-xs cursor-pointer text-center"
                                >
                                  {isJapanese ? '加入申請 ✍️' : '가입 신청 ✍️'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDirectJoinByInvite(club)}
                                  className="px-2 py-1 bg-amber-100 hover:bg-amber-200 text-amber-950 font-black text-[10px] rounded-lg cursor-pointer text-center border border-amber-300 active:scale-95"
                                >
                                  {isJapanese ? '招待で即時加入 ⚡' : '초청 즉시가입 ⚡'}
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        {/* 단원 모집 요강 & 소개글 */}
                        <div className="space-y-1">
                          {club.recruitNotes && (
                            <div className="text-[11px] font-bold text-emerald-900 bg-emerald-50/80 p-2 rounded-xl border border-emerald-200/60 flex items-start gap-1.5">
                              <span className="shrink-0">📢</span>
                              <span>{club.recruitNotes}</span>
                            </div>
                          )}
                          {club.description && (
                            <p className="text-[11px] text-stone-600 font-medium leading-relaxed bg-white/80 p-2 rounded-xl border border-stone-200/60">
                              {club.description}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* ========================================================================= */}
      {/* MODAL 2-1: 클럽 가입 신청서 작성 모달 */}
      {/* ========================================================================= */}
      {applyingClub && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white rounded-3xl w-full max-w-sm shadow-2xl border border-stone-200 overflow-hidden">
            <div className="bg-gradient-to-r from-emerald-800 to-emerald-950 text-white p-4 flex items-center justify-between">
              <div>
                <h3 className="font-extrabold text-base">{isJapanese ? 'クラブ加入申請書' : '클럽 가입 신청서'}</h3>
                <p className="text-[11px] text-emerald-200">{applyingClub.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setApplyingClub(null)}
                className="text-stone-300 hover:text-white p-1 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitJoinApplication} className="p-4 space-y-3 text-xs">
              <div className="space-y-1">
                <label className="font-black text-stone-800">{isJapanese ? '申請者氏名 *' : '신청자 성함 *'}</label>
                <input
                  type="text"
                  value={applicantName}
                  onChange={(e) => setApplicantName(e.target.value)}
                  placeholder={isJapanese ? '氏名を入力' : '성명 입력'}
                  required
                  className="w-full px-3 py-2.5 bg-stone-50 border border-stone-300 rounded-xl font-bold"
                />
              </div>

              <div className="space-y-1">
                <label className="font-black text-stone-800">{isJapanese ? '連絡先' : '연락처'}</label>
                <input
                  type="text"
                  value={applicantPhone}
                  onChange={(e) => setApplicantPhone(e.target.value)}
                  placeholder="010-1234-5678"
                  className="w-full px-3 py-2.5 bg-stone-50 border border-stone-300 rounded-xl font-bold"
                />
              </div>

              <div className="space-y-1">
                <label className="font-black text-stone-800">{isJapanese ? '挨拶 / 申請メッセージ' : '가입 인사 / 신청 메시지'}</label>
                <textarea
                  value={applicantMessage}
                  onChange={(e) => setApplicantMessage(e.target.value)}
                  rows={2}
                  placeholder={isJapanese ? '総務への簡単な挨拶やメッセージを入力してください。' : '총무님께 전달할 간단한 가입 인사를 남겨주세요.'}
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl font-medium"
                />
              </div>

              <div className="p-2.5 bg-stone-100 rounded-xl text-[11px] text-stone-600 font-medium leading-relaxed">
                {isJapanese ? '💡 加入申請を提出すると、クラブ総務の承認後に正会員として登録され、定期月例会に参加できます。' : '💡 가입 신청을 제출하시면 클럽 총무님의 승인 후 즉시 정회원으로 등록되어 정기 월례회에 참가하실 수 있습니다.'}
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setApplyingClub(null)}
                  className="w-1/3 py-2.5 bg-stone-100 text-stone-600 font-bold rounded-xl"
                >
                  {isJapanese ? 'キャンセル' : '취소'}
                </button>
                <button
                  type="submit"
                  className="w-2/3 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-black rounded-xl shadow-md"
                >
                  {isJapanese ? '総務へ加入申請を送信' : '총무님께 가입 신청 접수'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 3-0: [회장·총무 전용] 클럽 통합 관리 모달 (승인 대기열 + 전체 회원 명부 + 초청장) */}
      {/* ========================================================================= */}
      {managingClub && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl border border-stone-200 overflow-hidden">
            {/* 헤더 */}
            <div className="bg-gradient-to-r from-emerald-800 via-emerald-900 to-emerald-950 text-white p-4 flex items-center justify-between">
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="bg-amber-400 text-emerald-950 text-[10px] font-black px-1.5 py-0.2 rounded-md">
                    {isJapanese ? '👑 クラブ会員管理室' : '👑 클럽 회원 관리실'}
                  </span>
                  <h3 className="font-extrabold text-base">{managingClub.name}</h3>
                </div>
                <p className="text-[11px] text-emerald-200 mt-0.5">
                  {isJapanese ? `ホームコース: ${managingClub.homeCourseName} · 正会員 ${managingClub.memberCount}名` : `홈 구장: ${managingClub.homeCourseName} · 정회원 ${managingClub.memberCount}명`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setManagingClub(null)}
                className="text-stone-300 hover:text-white p-1 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* 5대 클럽 회원 관리 탭: 인원관리 / 회계관리 / 클럽 연대기 / 초대장 / 지원명단 */}
            <div className="grid grid-cols-5 p-2 bg-stone-100 border-b border-stone-200 gap-1 text-[10px] font-black">
              {/* 1. 총무 인원관리 (회원 추가·삭제·직책 배정) 탭 */}
              <button
                type="button"
                data-testid="tab-managing-members"
                onClick={() => setManagingClubTab('MEMBERS')}
                className={`py-2 rounded-xl transition flex flex-col sm:flex-row items-center justify-center gap-0.5 cursor-pointer ${
                  managingClubTab === 'MEMBERS'
                    ? 'bg-white text-emerald-950 shadow-xs border border-stone-200'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <span>{isJapanese ? '人員管理' : '인원관리'}</span>
                <span className="bg-emerald-100 text-emerald-800 text-[9px] font-black px-1.5 py-0.2 rounded-full">
                  {managingClub.members.length}{isJapanese ? '名' : '명'}
                </span>
              </button>

              {/* 2. 회비 & 회계 관리 탭 */}
              <button
                type="button"
                data-testid="tab-managing-dues"
                onClick={() => setManagingClubTab('DUES')}
                className={`py-2 rounded-xl transition flex flex-col sm:flex-row items-center justify-center gap-0.5 cursor-pointer ${
                  managingClubTab === 'DUES'
                    ? 'bg-white text-amber-950 shadow-xs border border-amber-300 ring-1 ring-amber-200'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <Coins className="w-3.5 h-3.5 text-amber-600" />
                <span>{isJapanese ? '会計管理' : '회계관리'}</span>
              </button>

              {/* 3. 클럽 연대기 전용 탭 */}
              <button
                type="button"
                data-testid="tab-managing-chronicle"
                onClick={() => setManagingClubTab('CHRONICLE')}
                className={`py-2 rounded-xl transition flex flex-col sm:flex-row items-center justify-center gap-0.5 cursor-pointer ${
                  managingClubTab === 'CHRONICLE'
                    ? 'bg-white text-indigo-950 shadow-xs border border-indigo-300 ring-1 ring-indigo-200'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <span>📜</span>
                <span>{isJapanese ? 'クラブ年代記' : '클럽 연대기'}</span>
              </button>

              {/* 4. 회원 초대장 탭 */}
              <button
                type="button"
                data-testid="tab-managing-invite"
                onClick={() => setManagingClubTab('INVITE')}
                className={`py-2 rounded-xl transition flex flex-col sm:flex-row items-center justify-center gap-0.5 cursor-pointer ${
                  managingClubTab === 'INVITE'
                    ? 'bg-white text-emerald-950 shadow-xs border border-stone-200'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <span>💌</span>
                <span>{isJapanese ? '招待状' : '초대장'}</span>
              </button>

              {/* 5. 지원명단 (가입 신청 명단) 탭 */}
              <button
                type="button"
                data-testid="tab-managing-pending"
                onClick={() => setManagingClubTab('PENDING')}
                className={`py-2 rounded-xl transition flex flex-col sm:flex-row items-center justify-center gap-0.5 cursor-pointer ${
                  managingClubTab === 'PENDING'
                    ? 'bg-white text-emerald-950 shadow-xs border border-stone-200'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <span>{isJapanese ? '志願名簿' : '지원명단'}</span>
                {(managingClub.pendingMembers?.length || 0) > 0 ? (
                  <span className="bg-rose-500 text-white text-[9px] font-black px-1.5 py-0.2 rounded-full animate-pulse">
                    {managingClub.pendingMembers?.length}
                  </span>
                ) : (
                  <span className="text-[9px] text-stone-400 font-bold">0</span>
                )}
              </button>
            </div>

            {/* 내용 영역 */}
            <div className="p-4 space-y-3 max-h-[65vh] overflow-y-auto text-xs">
              {/* 탭 0: 신규 회원 카톡 가입 초대 */}
              {managingClubTab === 'INVITE' && (
                <div className="space-y-3 animate-fadeIn">
                  <div className="bg-gradient-to-br from-emerald-50 via-teal-50 to-emerald-100/60 border-2 border-emerald-300 rounded-2xl p-4 text-center space-y-3 shadow-xs">
                    <div className="w-12 h-12 rounded-2xl bg-emerald-700 text-white flex items-center justify-center mx-auto text-2xl shadow-md">
                      💌
                    </div>
                    <div>
                      <h4 className="text-sm font-black text-emerald-950">
                        {isJapanese ? '新規会員LINE加入招待状' : '신규 회원 카카오톡 가입 초대장'}
                      </h4>
                      <p className="text-[11px] text-emerald-800 mt-1 leading-relaxed">
                        {isJapanese ? <>LINEグループや知人に招待状を共有しましょう。<br />リンクをクリックするだけで簡単に加入申請ができます。</> : <>카카오톡 단체방이나 지인에게 초청장을 공유하세요.<br />스마트폰 링크 클릭 한 번으로 간편하게 가입을 신청할 수 있습니다.</>}
                      </p>
                    </div>

                    <div className="bg-white rounded-xl p-3 border border-emerald-200 text-left space-y-1.5 shadow-2xs">
                      <div className="flex items-center justify-between text-[11px] font-bold text-stone-500">
                        <span>{isJapanese ? '招待クラブ' : '초대 클럽'}</span>
                        <span className="text-emerald-950 font-black">{managingClub.name}</span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] font-bold text-stone-500">
                        <span>{isJapanese ? 'ホームコース' : '홈 구장'}</span>
                        <span className="text-stone-800 font-black">{managingClub.homeCourseName}</span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] font-bold text-stone-500">
                        <span>{isJapanese ? '現在の正会員' : '현재 정회원'}</span>
                        <span className="text-emerald-700 font-black">{managingClub.members.length}{isJapanese ? '名' : '명'}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => handleCopyClubInvite(e, managingClub)}
                      className={`w-full py-3.5 text-white font-black text-xs sm:text-sm rounded-xl shadow-md active:scale-95 flex items-center justify-center gap-2 cursor-pointer transition ${
                        copiedClubId === managingClub.id
                          ? 'bg-emerald-600 border border-emerald-400 ring-2 ring-emerald-300 animate-pulse'
                          : 'bg-gradient-to-r from-emerald-600 via-teal-700 to-emerald-800 hover:from-emerald-700 hover:to-emerald-900'
                      }`}
                    >
                      {copiedClubId === managingClub.id ? (
                        <>
                          <Check className="w-5 h-5 text-white stroke-[3]" />
                          <span>{isJapanese ? '✅ LINE招待状のコピー完了！' : '✅ 카톡 초청장 복사 완료!'}</span>
                        </>
                      ) : (
                        <>
                          <Share2 className="w-5 h-5" />
                          <span>{isJapanese ? '📢 LINE加入招待状をコピー＆送信' : '📢 카톡 가입 초대장 복사 & 전송'}</span>
                        </>
                      )}
                    </button>

                    <div className="p-2.5 bg-white/80 rounded-xl border border-emerald-200 text-left text-[10px] text-stone-600 space-y-1 leading-relaxed">
                      <p className="font-bold text-emerald-900">{isJapanese ? '💡 LINE送信方法のご案内:' : '💡 카톡 전송 방법 안내:'}</p>
                      <p>{isJapanese ? '1. 上のボタンを押すと、招待メッセージと専用リンクが自動コピーされます。' : '1. 위 버튼을 누르면 카톡 초대 문구와 전용 링크가 자동 복사됩니다.'}</p>
                      <p>{isJapanese ? '2. LINEグループやトーク画面を開いて[貼り付け]して送信してください。' : '2. 카카오톡 단체방이나 개인톡 채팅창을 열고 [붙여넣기]하여 전송해 주세요.'}</p>
                      <p>{isJapanese ? <>3. 会員が申請すると<strong>[加入申請者一覧]</strong>タブで承諾できます。</> : <>3. 회원이 신청하면 <strong>[가입 신청 명단]</strong> 탭에서 수락하실 수 있습니다.</>}</p>
                    </div>
                  </div>
                </div>
              )}

              {/* 탭 1: 가입 승인 대기 명단 */}
              {managingClubTab === 'PENDING' && (
                <div className="space-y-2.5">
                  {(!managingClub.pendingMembers || managingClub.pendingMembers.length === 0) ? (
                    <div className="p-8 text-center bg-stone-50 rounded-2xl border border-stone-200 space-y-2">
                      <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto font-black text-sm">
                        ✓
                      </div>
                      <p className="font-black text-stone-800 text-sm">{isJapanese ? '保留中の加入申請はありません' : '대기 중인 가입 신청이 없습니다'}</p>
                      <p className="text-[11px] text-stone-500 leading-relaxed font-medium">
                        {isJapanese ? '上部の「LINE加入招待状をコピー」を押してLINEグループに共有すると、会員が申請できます。' : '상단의 ‘카톡 가입 초청장 복사’ 버튼을 눌러 카카오톡 단체방에 공유하면 회원들이 신청할 수 있습니다.'}
                      </p>
                    </div>
                  ) : (
                    <>
                      {/* [대표님 지시] 가입 대기자 20~50인 몰릴 때 1초 일괄 승인 버튼 */}
                      <div className="flex items-center justify-between gap-2 p-3 bg-emerald-50 border-2 border-emerald-300 rounded-2xl shadow-xs">
                        <div>
                          <div className="text-xs font-black text-emerald-950 flex items-center gap-1.5">
                            <Users className="w-4 h-4 text-emerald-700" />
                            <span>{isJapanese ? <>申請待ち 合計 <strong>{managingClub.pendingMembers.length}名</strong></> : <>대기 신청자 총 <strong>{managingClub.pendingMembers.length}명</strong></>}</span>
                          </div>
                          <p className="text-[10px] text-emerald-800 font-bold mt-0.5">
                            {isJapanese ? 'ワンクリックで申請者全員を正会員として登録します。' : '원클릭으로 대기자 전원을 정회원으로 등록합니다.'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleApproveAllPendingMembers(managingClub.id)}
                          className="px-3.5 py-2.5 bg-gradient-to-r from-emerald-600 via-teal-700 to-emerald-800 hover:from-emerald-700 text-white font-black text-xs rounded-xl shadow-md active:scale-95 flex items-center gap-1.5 cursor-pointer shrink-0 border border-emerald-500"
                        >
                          <UserCheck className="w-4 h-4" />
                          <span>{isJapanese ? '✅ 全員を一括承認' : '✅ 전체 1초 일괄 승인'}</span>
                        </button>
                      </div>

                      {managingClub.pendingMembers.map((p) => {
                        const comp = p.totalCompleted9Holes !== undefined ? p.totalCompleted9Holes : getUserCompleted9Holes(p.name);
                        const tier = calculateTier(comp);
                        return (
                        <div
                          key={p.id}
                          className="bg-stone-50 border-2 border-emerald-300 rounded-2xl p-3.5 space-y-2.5 shadow-xs"
                        >
                          <div className="flex items-start justify-between">
                            <div>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-black text-sm text-stone-900">{p.name}</span>
                                {p.memberCode && (
                                  <span className="text-[10px] bg-stone-200 text-stone-700 font-mono font-bold px-1.5 py-0.2 rounded">
                                    {p.memberCode}
                                  </span>
                                )}
                                <DiamondTierBadge
                                  tier={tier}
                                  completedCount={comp}
                                  size="xs"
                                  showLabel={true}
                                />
                                <span className="text-[10px] bg-amber-100 text-amber-900 font-black px-1.5 py-0.2 rounded">
                                  {isJapanese ? '承認待ち' : '승인 대기'}
                                </span>
                              </div>
                            <div className="text-[11px] text-stone-500 font-bold mt-0.5">
                              📞 {p.phone || (isJapanese ? '連絡先未記載' : '연락처 미기재')} · ⏱️ {p.requestedAt}
                            </div>
                          </div>

                          <div className="flex gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleApproveMember(managingClub.id, p.id, p.name)}
                              className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-black text-xs rounded-xl shadow-xs active:scale-95 flex items-center gap-1 cursor-pointer"
                            >
                              <UserCheck className="w-3.5 h-3.5" />
                              <span>{isJapanese ? '承認' : '수락'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRejectMember(managingClub.id, p.id, p.name)}
                              className="px-2.5 py-1.5 bg-stone-200 hover:bg-stone-300 text-stone-700 font-bold text-xs rounded-xl active:scale-95 cursor-pointer"
                            >
                              {isJapanese ? '拒否' : '거절'}
                            </button>
                          </div>
                        </div>

                        {p.message && (
                          <p className="text-stone-700 bg-white p-2.5 rounded-xl border border-stone-200 text-[11px] font-medium leading-relaxed">
                            💬 &ldquo;{p.message}&rdquo;
                          </p>
                        )}
                      </div>
                      );
                    })}
                    </>
                  )}
                </div>
              )}

              {managingClubTab === 'MEMBERS' && (() => {
                const totalMembers = managingClub.members || [];
                const executiveCount = totalMembers.filter((m) => m.role !== 'MEMBER' || !!(m.customRoleName && m.customRoleName.trim())).length;
                const regularCount = totalMembers.length - executiveCount;
                const unconfirmedPhoneCount = totalMembers.filter((m) => !ClubStorage.isMemberPhoneConfirmed(m)).length;
                const seniorCount = totalMembers.filter((m) => isSeniorPlayer(m, memberSeniorAgeThreshold)).length;

                const filteredMembers = totalMembers.filter((m) => {
                  const matchSearch =
                    !memberSearchTerm.trim() ||
                    m.name.toLowerCase().includes(memberSearchTerm.toLowerCase()) ||
                    (m.phone && m.phone.includes(memberSearchTerm.trim()));

                  const isExec = m.role !== 'MEMBER' || !!(m.customRoleName && m.customRoleName.trim());
                  const isPhoneOk = ClubStorage.isMemberPhoneConfirmed(m);
                  const isMemberSenior = isSeniorPlayer(m, memberSeniorAgeThreshold);
                  const matchRole =
                    memberRoleFilter === 'ALL' ||
                    (memberRoleFilter === 'EXECUTIVE' && isExec) ||
                    (memberRoleFilter === 'MEMBER' && !isExec) ||
                    (memberRoleFilter === 'UNCONFIRMED_PHONE' && !isPhoneOk) ||
                    (memberRoleFilter === 'SENIOR' && isMemberSenior);

                  return matchSearch && matchRole;
                });

                const activeFilterSummaryLabel =
                  memberRoleFilter === 'UNCONFIRMED_PHONE'
                    ? `가등록 ${unconfirmedPhoneCount}명 (전체 ${totalMembers.length}명)`
                    : memberRoleFilter === 'SENIOR'
                    ? `시니어 ${seniorCount}명 (전체 ${totalMembers.length}명)`
                    : memberRoleFilter === 'EXECUTIVE'
                    ? `임원진 ${executiveCount}명 (전체 ${totalMembers.length}명)`
                    : memberRoleFilter === 'MEMBER'
                    ? `일반회원 ${regularCount}명 (전체 ${totalMembers.length}명)`
                    : `전체 회원 ${totalMembers.length}명`;

                const activeDuesPeriod = managingClub.activeDuesPeriod || 'ANNUAL';
                const selectablePeriods = getSelectableDuesPeriods(managingClub);
                let activePeriodPaidCount = 0;
                let activePeriodPaidSum = 0;
                totalMembers.forEach((m) => {
                  const st = ClubStorage.getMemberDuesForPeriod(managingClub, m, activeDuesPeriod);
                  if (st.paid) {
                    activePeriodPaidCount += 1;
                    activePeriodPaidSum += Math.max(0, st.amount);
                  }
                });

                return (
                  <div className="space-y-2">
                    {/* 상단 1줄 요약 바: [전체 회원 N명 ▾ (누르면 세부 인원 펼침)] + [+ 오프라인 회원 등록] */}
                    <div className="flex items-center justify-between gap-1.5">
                      <button
                        type="button"
                        data-testid="btn-toggle-member-filter-breakdown"
                        onClick={() => setShowMemberFilterBreakdown((prev) => !prev)}
                        className="flex-1 py-2.5 px-3 bg-emerald-800 hover:bg-emerald-900 text-white font-black text-xs rounded-xl shadow-2xs flex items-center justify-between gap-1.5 cursor-pointer transition active:scale-[0.99]"
                      >
                        <span className="truncate">👥 {activeFilterSummaryLabel}</span>
                        <span className="text-[11px] text-amber-300 shrink-0">
                          {showMemberFilterBreakdown ? '▲' : '▾'}
                        </span>
                      </button>

                      <button
                        type="button"
                        data-testid="btn-toggle-offline-member-form"
                        onClick={() => setShowOfflineMemberForm(true)}
                        className="py-2.5 px-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs rounded-xl shadow-2xs cursor-pointer shrink-0 transition active:scale-95"
                      >
                        {isJapanese ? '+ 人員追加' : '+ 인원 추가'}
                      </button>

                      <button
                        type="button"
                        data-testid="btn-open-member-image-ocr"
                        onClick={() =>
                          setMemberImageOcrModal({
                            clubId: managingClub.id,
                            clubName: managingClub.name,
                            previewUrl: null,
                            analyzing: false,
                            error: null,
                            rows: [],
                          })
                        }
                        className="py-2.5 px-2.5 bg-amber-500 hover:bg-amber-600 text-stone-950 font-black text-xs rounded-xl shadow-2xs cursor-pointer shrink-0 transition active:scale-95 flex items-center gap-1"
                        title="명단 사진·캡처를 AI로 분석해 인원 일괄 추가"
                      >
                        <Camera className="w-3.5 h-3.5 shrink-0" />
                        <span>{isJapanese ? '画像で追加' : '이미지로 추가'}</span>
                      </button>
                    </div>

                    {/* '전체 회원 N명 ▾' 클릭 시에만 펼쳐지는 세부 인원 분류 필터 */}
                    {showMemberFilterBreakdown && (
                      <div
                        data-testid="member-filter-breakdown-panel"
                        className="p-2.5 bg-stone-50 border border-stone-200 rounded-2xl space-y-2 animate-fadeIn"
                      >
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[11px] font-black">
                          {[
                            { key: 'ALL' as const, label: `전체 (${totalMembers.length}명)` },
                            { key: 'UNCONFIRMED_PHONE' as const, label: `가등록 (${unconfirmedPhoneCount}명)` },
                            { key: 'SENIOR' as const, label: `시니어 (${seniorCount}명)` },
                            { key: 'EXECUTIVE' as const, label: `임원진 (${executiveCount}명)` },
                            { key: 'MEMBER' as const, label: `일반회원 (${regularCount}명)` },
                          ].map((fOpt) => (
                            <button
                              key={fOpt.key}
                              type="button"
                              data-testid={`btn-breakdown-filter-${fOpt.key}`}
                              onClick={() => {
                                setMemberRoleFilter(fOpt.key);
                                if (fOpt.key !== 'SENIOR') {
                                  setShowMemberFilterBreakdown(false);
                                }
                              }}
                              className={`py-2 px-2 rounded-xl border cursor-pointer transition ${
                                memberRoleFilter === fOpt.key
                                  ? 'bg-emerald-700 text-white border-emerald-800 shadow-2xs'
                                  : 'bg-white hover:bg-stone-100 text-stone-700 border-stone-200'
                              }`}
                            >
                              {fOpt.label}
                            </button>
                          ))}
                        </div>

                        {memberRoleFilter === 'SENIOR' && (
                          <div className="flex items-center justify-between gap-2 px-2 py-1.5 bg-amber-50 border border-amber-200 rounded-xl text-[10.5px]">
                            <span className="font-black text-amber-950">시니어 기준 나이:</span>
                            <div className="flex items-center gap-1">
                              {[60, 65, 70].map((ageOpt) => (
                                <button
                                  key={ageOpt}
                                  type="button"
                                  onClick={() => setMemberSeniorAgeThreshold(ageOpt)}
                                  className={`px-2 py-0.5 rounded-md font-black cursor-pointer ${
                                    memberSeniorAgeThreshold === ageOpt
                                      ? 'bg-amber-600 text-white'
                                      : 'bg-white text-amber-900 border border-amber-300'
                                  }`}
                                >
                                  만 {ageOpt}세+
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* 심플 1줄 검색 바 */}
                    <div className="relative">
                      <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={memberSearchTerm}
                        onChange={(e) => setMemberSearchTerm(e.target.value)}
                        placeholder={isJapanese ? '会員名または電話番号検索...' : '회원 이름 · 전화번호 검색...'}
                        className="w-full pl-9 pr-8 py-2 bg-white border border-stone-200 rounded-xl text-xs font-bold focus:outline-none focus:border-emerald-600"
                      />
                      {memberSearchTerm && (
                        <button
                          type="button"
                          onClick={() => setMemberSearchTerm('')}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 p-1 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {/* 💰 회비 기준 선택 & 실시간 회계 자동 연동 요약 바 */}
                    <div
                      data-testid="managing-members-dues-summary-bar"
                      className="flex items-center justify-between gap-1.5 px-2.5 py-2 bg-amber-50/80 border border-amber-200 rounded-xl text-[11px]"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-black text-amber-950 shrink-0">💰 회비:</span>
                        <select
                          data-testid="select-managing-dues-period"
                          value={activeDuesPeriod}
                          onChange={(e) => handleChangeClubActiveDuesPeriod(managingClub.id, e.target.value)}
                          className="px-2 py-1 bg-white border border-amber-300 rounded-lg font-black text-stone-900 text-[11px] focus:outline-none focus:border-emerald-600 cursor-pointer max-w-[145px]"
                        >
                          {selectablePeriods.map((pk) => (
                            <option key={pk} value={pk}>
                              {ClubStorage.formatDuesPeriodLabel(pk)}
                            </option>
                          ))}
                        </select>
                      </div>
                      <button
                        type="button"
                        data-testid="btn-jump-accounting-from-members"
                        onClick={() => setManagingClubTab('DUES')}
                        className="px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-black text-[10.5px] cursor-pointer transition shrink-0 shadow-2xs"
                        title="회계 관리 탭에서 전체 수입·지출 확인"
                      >
                        {totalMembers.length}명 중 {activePeriodPaidCount}명 납입 · {activePeriodPaidSum.toLocaleString()}원 ❯
                      </button>
                    </div>

                    {filteredMembers.length === 0 ? (
                      <div className="p-6 text-center bg-stone-50 rounded-2xl border border-stone-200">
                        <p className="text-xs font-black text-stone-600">{isJapanese ? '一致する会員がいません。' : '검색 조건에 맞는 회원이 없습니다.'}</p>
                      </div>
                    ) : (
                      <div data-testid="managing-members-slim-list" className="space-y-1.5">
                        {filteredMembers.map((m, idx) => {
                          const roleBadge = getRoleBadge(m.role, m.customRoleName);
                          const cleanMName = m.name.replace(/\(본인\)/g, '').trim();
                          const isTopExec =
                            m.role === 'PRESIDENT' ||
                            m.role === 'MANAGER' ||
                            Boolean(m.customRoleName?.includes('회장') || m.customRoleName?.includes('총무'));
                          const mSenior = isSeniorPlayer(m, memberSeniorAgeThreshold);
                          const hasPhone = ClubStorage.isMemberPhoneConfirmed(m);

                          return (
                            <div
                              key={m.id || idx}
                              data-testid={`managing-member-card-${cleanMName}`}
                              className={`px-3 py-2.5 rounded-2xl border space-y-1.5 shadow-2xs ${
                                isTopExec
                                  ? 'bg-amber-50/35 border-amber-200'
                                  : 'bg-white border-stone-200'
                              }`}
                            >
                              {/* 1줄: 번호 + 이름 + [직책 탭 ▾] + [남/여] + [시니어] ... [삭제] */}
                              <div className="flex items-center justify-between gap-1.5">
                                <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                                  <span
                                    className={`w-5 h-5 rounded-full text-[10px] flex items-center justify-center font-black shrink-0 ${
                                      isTopExec
                                        ? 'bg-amber-400 text-stone-950'
                                        : 'bg-emerald-100 text-emerald-900'
                                    }`}
                                  >
                                    {idx + 1}
                                  </span>
                                  <button
                                    type="button"
                                    data-testid={`btn-edit-name-${cleanMName}`}
                                    onClick={() =>
                                      setMemberQuickFieldModal({
                                        clubId: managingClub.id,
                                        memberId: m.id,
                                        memberName: cleanMName,
                                        phone: hasPhone ? m.phone || '' : '',
                                        birthDate: m.birthDate || '',
                                        focus: 'NAME',
                                      })
                                    }
                                    className="font-black text-stone-900 hover:text-emerald-800 text-sm truncate inline-flex items-center gap-0.5 cursor-pointer"
                                    title="이름 수정"
                                  >
                                    <span className="truncate">{m.name}</span>
                                    <span className="text-[10px] text-stone-400 font-normal shrink-0">✏️</span>
                                  </button>

                                  {/* 직책 탭 (클릭 시 직책 변경 팝업) */}
                                  <button
                                    type="button"
                                    data-testid={`btn-managing-role-${cleanMName}`}
                                    onClick={() => {
                                      setCustomRoleInput(m.customRoleName || '');
                                      setRoleModalMember({
                                        memberId: m.id,
                                        memberName: m.name,
                                        currentRole: m.role,
                                        customRoleName: m.customRoleName,
                                        hasAssistantManagerPermission: Boolean(m.hasAssistantManagerPermission),
                                      });
                                    }}
                                    className={`text-[10.5px] px-2 py-0.5 rounded-lg font-black cursor-pointer transition active:scale-95 shrink-0 ${roleBadge.style}`}
                                  >
                                    {roleBadge.text} ▾
                                  </button>
                                  {m.hasAssistantManagerPermission &&
                                    m.role !== 'MANAGER' &&
                                    m.role !== 'PRESIDENT' &&
                                    m.role !== 'ASSISTANT_MANAGER' && (
                                      <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-teal-50 text-teal-800 border border-teal-300 font-black shrink-0">
                                        🔑 총무권한
                                      </span>
                                    )}

                                  {/* 직책 바로 옆: [남/여] + [일반부 ↔ 시니어] 2개 버튼 */}
                                  <button
                                    type="button"
                                    data-testid={`btn-managing-gender-${cleanMName}`}
                                    onClick={() => {
                                      const updated = ClubStorage.updateMemberProfile(managingClub.id, m.id, {
                                        gender: m.gender === 'F' ? 'M' : 'F',
                                      });
                                      if (updated) {
                                        setManagingClub({ ...updated });
                                        setClubs(ClubStorage.getAllClubs());
                                      }
                                    }}
                                    className={`text-[10px] px-1.5 py-0.5 rounded-md font-black border cursor-pointer shrink-0 ${
                                      m.gender === 'F'
                                        ? 'bg-pink-50 text-pink-700 border-pink-200'
                                        : 'bg-blue-50 text-blue-700 border-blue-200'
                                    }`}
                                  >
                                    {m.gender === 'F' ? '여' : '남'}
                                  </button>

                                  <button
                                    type="button"
                                    data-testid={`btn-managing-senior-${cleanMName}`}
                                    onClick={() => {
                                      const updated = ClubStorage.updateMemberProfile(managingClub.id, m.id, {
                                        isSeniorOverride: !mSenior,
                                      });
                                      if (updated) {
                                        setManagingClub({ ...updated });
                                        setClubs(ClubStorage.getAllClubs());
                                      }
                                    }}
                                    className={`text-[10px] px-1.5 py-0.5 rounded-md font-black border cursor-pointer shrink-0 transition ${
                                      mSenior
                                        ? 'bg-amber-400 text-stone-950 border-amber-500 shadow-2xs'
                                        : 'bg-stone-50 text-stone-600 border-stone-300 hover:bg-stone-100'
                                    }`}
                                  >
                                    {mSenior ? '시니어' : '일반부'}
                                  </button>
                                </div>

                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    data-testid={`btn-member-manage-${m.id}`}
                                    onClick={() => {
                                      const mDues = ClubStorage.getMemberDuesForPeriod(managingClub, m, activeDuesPeriod);
                                      setMemberManageModal({
                                        clubId: managingClub.id,
                                        clubName: managingClub.name,
                                        memberId: m.id,
                                        originalName: m.name,
                                        memberName: cleanMName || m.name,
                                        phone: hasPhone ? m.phone || '' : '',
                                        birthDate: m.birthDate || '',
                                        gender: m.gender === 'F' ? 'F' : 'M',
                                        isSenior: Boolean(mSenior),
                                        role: m.customRoleName === '회장 겸 총무' ? 'PRESIDENT_MANAGER' : (m.role || 'MEMBER'),
                                        customRoleName: m.customRoleName === '회장 겸 총무' ? '' : (m.customRoleName || ''),
                                        hasActingManagerPermission: Boolean(
                                          m.hasAssistantManagerPermission || m.role === 'ASSISTANT_MANAGER'
                                        ),
                                        canRemove: totalMembers.length > 1,
                                        duesPeriodKey: activeDuesPeriod,
                                        duesPaid: mDues.paid,
                                        duesAmount: String(mDues.amount),
                                        duesDraft: buildMemberDuesDraft(managingClub, m),
                                      });
                                    }}
                                    className="px-2 py-1 bg-stone-100 hover:bg-emerald-700 text-stone-700 hover:text-white font-black text-[10.5px] rounded-lg border border-stone-300 hover:border-emerald-700 transition cursor-pointer shrink-0 shadow-2xs"
                                    title="회원 정보 일괄 수정 · 직책 설정"
                                  >
                                    ⚙️ 관리
                                  </button>
                                  {totalMembers.length > 1 && (
                                    <button
                                      type="button"
                                      data-testid={`btn-member-quick-delete-${m.id}`}
                                      onClick={() =>
                                        setMemberRemoveTarget({
                                          clubId: managingClub.id,
                                          clubName: managingClub.name,
                                          memberId: m.id,
                                          memberName: cleanMName || m.name,
                                        })
                                      }
                                      className="px-2 py-1 bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white font-black text-[10.5px] rounded-lg border border-rose-200 hover:border-rose-600 transition cursor-pointer shrink-0 shadow-2xs"
                                      title="인원 탈퇴 · 삭제"
                                    >
                                      🗑️ 삭제
                                    </button>
                                  )}
                                </div>
                              </div>

                              {/* 2줄: [전화번호] · [생년월일] · [회비 납부 여부 & 금액 (날짜 표시 없이 심플)] */}
                              <div className="flex items-center gap-2 pl-6 text-[11px] flex-wrap">
                                <button
                                  type="button"
                                  data-testid={`btn-quick-phone-${cleanMName}`}
                                  onClick={() =>
                                    setMemberQuickFieldModal({
                                      clubId: managingClub.id,
                                      memberId: m.id,
                                      memberName: m.name,
                                      phone: hasPhone ? m.phone || '' : '',
                                      birthDate: m.birthDate || '',
                                      focus: 'PHONE',
                                    })
                                  }
                                  className={`px-2 py-0.5 rounded-lg border font-bold cursor-pointer transition ${
                                    hasPhone
                                      ? 'bg-stone-50 text-stone-700 border-stone-200 hover:border-emerald-400'
                                      : 'bg-stone-50 text-stone-400 border-dashed border-stone-300 hover:text-emerald-800 hover:border-emerald-400'
                                  }`}
                                >
                                  📞 {hasPhone ? m.phone : '전화번호'}
                                </button>

                                <button
                                  type="button"
                                  data-testid={`btn-quick-birth-${cleanMName}`}
                                  onClick={() =>
                                    setMemberQuickFieldModal({
                                      clubId: managingClub.id,
                                      memberId: m.id,
                                      memberName: m.name,
                                      phone: hasPhone ? m.phone || '' : '',
                                      birthDate: m.birthDate || '',
                                      focus: 'BIRTH',
                                    })
                                  }
                                  className={`px-2 py-0.5 rounded-lg border font-bold cursor-pointer transition ${
                                    m.birthDate
                                      ? 'bg-stone-50 text-stone-700 border-stone-200 hover:border-emerald-400'
                                      : 'bg-stone-50 text-stone-400 border-dashed border-stone-300 hover:text-emerald-800 hover:border-emerald-400'
                                  }`}
                                >
                                  🎂 {m.birthDate || '생년월일'}
                                </button>

                                {(() => {
                                  const overallDues = ClubStorage.getMemberOverallDuesStatus(managingClub, m);
                                  return (
                                    <button
                                      type="button"
                                      data-testid={`btn-quick-dues-${cleanMName}`}
                                      onClick={() =>
                                        openMemberDuesPopup(managingClub, m, activeDuesPeriod, overallDues.firstUnpaidTab)
                                      }
                                      className={`px-2 py-0.5 rounded-lg border font-black cursor-pointer transition ${
                                        !overallDues.hasRequiredDues
                                          ? 'bg-stone-50 text-stone-600 border-stone-200 hover:bg-stone-100'
                                          : overallDues.allPaid
                                          ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                                          : 'bg-rose-50/70 text-rose-700 border-dashed border-rose-300 hover:bg-rose-100'
                                      }`}
                                      title="입회비·연회비·월회비·특별회비 관리 (회계 자동 반영)"
                                    >
                                      {overallDues.badgeText}
                                    </button>
                                  );
                                })()}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                {/* 🔐 탈퇴 회원 비밀 보관소 (영구 보존 & 복귀 시 원상 회복) */}
                {(() => {
                  const archivedList = ClubStorage.getArchivedMembers(managingClub.id);
                  return (
                    <div className="mt-4 pt-3 border-t border-stone-200">
                      <div className="bg-stone-100/90 rounded-2xl p-3 border border-stone-200 space-y-2">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm">🔐</span>
                            <span className="font-black text-xs text-stone-900">
                              {isJapanese ? `退会会員アーカイブ (${archivedList.length}名保存中)` : `탈퇴 회원 비밀 보관소 (${archivedList.length}명 보존 중)`}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setShowArchivedMembers(!showArchivedMembers)}
                            className="text-[11px] font-black text-purple-700 hover:text-purple-900 cursor-pointer bg-white px-2 py-0.5 rounded-lg border border-purple-200 shadow-2xs"
                          >
                            {showArchivedMembers ? (isJapanese ? '閉じる ▲' : '접기 ▲') : (isJapanese ? 'アーカイブ名簿を表示 ▼' : '보관 명부 보기 ▼')}
                          </button>
                        </div>
                        <p className="text-[10px] text-stone-500 font-medium leading-relaxed">
                          {isJapanese ? '退会した会員の初回加入日および過去の出場・受賞記録は削除されず安全に保管されます。再復帰時に過去の記録が100%復元されます。' : '클럽을 탈퇴한 회원의 최초 가입일 및 과거 출전/수상 기록은 삭제되지 않고 안전하게 암호 보존됩니다. 언제든 다시 복귀하면 과거 기록이 100% 원상 복구됩니다.'}
                        </p>

                        {showArchivedMembers && (
                          <div className="space-y-1.5 pt-2 animate-fadeIn">
                            {archivedList.length === 0 ? (
                              <div className="text-center py-4 text-stone-400 text-xs font-bold bg-white rounded-xl">
                                {isJapanese ? '現在保管されている退会会員はありません。' : '현재 보관된 탈퇴 회원이 없습니다.'}
                              </div>
                            ) : (
                              archivedList.map((a, aIdx) => (
                                <div
                                  key={a.id || aIdx}
                                  className="p-2.5 bg-white rounded-xl border border-stone-200 text-xs space-y-1 shadow-2xs"
                                >
                                  <div className="flex items-center justify-between font-black">
                                    <span className="text-stone-900 flex items-center gap-1">
                                      <span>👤 {a.name}</span>
                                      <span className="bg-stone-100 text-stone-600 text-[9px] px-1.5 py-0.2 rounded font-bold">
                                        {isJapanese ? `元 ${a.roleAtLeave === 'PRESIDENT' ? '会長' : a.roleAtLeave === 'MANAGER' ? '総務' : '会員'}` : `과거 ${a.roleAtLeave === 'PRESIDENT' ? '회장' : a.roleAtLeave === 'MANAGER' ? '총무' : '회원'}`}
                                      </span>
                                    </span>
                                    <span className="text-[10px] text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full font-extrabold border border-emerald-200">
                                      {isJapanese ? '再加入時に復元待機' : '재가입 시 원상 복구 대기'}
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between text-[10px] text-stone-500 font-medium">
                                    <span>{isJapanese ? <>初回加入: <strong>{a.joinedAt}</strong> (退会: {a.leftAt})</> : <>최초 가입: <strong>{a.joinedAt}</strong> (탈퇴: {a.leftAt})</>}</span>
                                    <span>{isJapanese ? <>過去出場: <strong>{a.pastTournamentsCount}回</strong></> : <>과거 출전: <strong>{a.pastTournamentsCount}회</strong></>}</span>
                                  </div>
                                  {a.pastAwards && a.pastAwards.length > 0 && (
                                    <div className="text-[10px] text-amber-800 bg-amber-50/80 p-1 rounded font-bold">
                                      {isJapanese ? `🏅 過去受賞: ${a.pastAwards.join(', ')}` : `🏅 과거 수상: ${a.pastAwards.join(', ')}`}
                                    </div>
                                  )}
                                  <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-stone-100">
                                    <button
                                      type="button"
                                      onClick={() => handleRestoreArchivedMember(managingClub.id, a.id, a.name)}
                                      className="px-2 py-0.5 bg-emerald-50 hover:bg-emerald-600 text-emerald-800 hover:text-white border border-emerald-200 font-black text-[10px] rounded-lg cursor-pointer transition"
                                    >
                                      {isJapanese ? '↩️ 復帰' : '↩️ 복귀'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteArchivedMember(managingClub.id, a.id, a.name)}
                                      className="px-2 py-0.5 bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 font-black text-[10px] rounded-lg cursor-pointer transition"
                                    >
                                      {isJapanese ? '🗑️ 完全削除' : '🗑️ 영구 삭제'}
                                    </button>
                                  </div>
                                </div>
                              ))
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>
            );
          })()}

              {/* 탭 3: 회비 & 회계 관리 (회원 관리 회비 납부/금액 실시간 자동 집계 + 수입·지출 통합 장부) */}
              {managingClubTab === 'DUES' && (() => {
                const activePeriod = managingClub.activeDuesPeriod || 'ANNUAL';
                const activePeriodLabel = ClubStorage.formatDuesPeriodLabel(activePeriod);
                const selectablePeriods = getSelectableDuesPeriods(managingClub);
                const accSummary = ClubStorage.getClubAccountingSummary(managingClub);

                const membersForPeriod = (managingClub.members || []).map((m) => ({
                  member: m,
                  status: ClubStorage.getMemberDuesForPeriod(managingClub, m, activePeriod),
                }));
                const paidList = membersForPeriod.filter((x) => x.status.paid);
                const unpaidList = membersForPeriod.filter((x) => !x.status.paid);
                const activePeriodSum = paidList.reduce((s, x) => s + Math.max(0, x.status.amount), 0);
                const totalMemberCount = membersForPeriod.length;
                const percent =
                  totalMemberCount > 0 ? Math.round((paidList.length / totalMemberCount) * 100) : 0;

                const periodSummaryList = (() => {
                  const base = [...accSummary.periodSummaries];
                  if (!base.some((p) => p.periodKey === activePeriod)) {
                    base.unshift({
                      periodKey: activePeriod,
                      label: activePeriodLabel,
                      totalMembers: totalMemberCount,
                      paidCount: paidList.length,
                      unpaidCount: unpaidList.length,
                      paidAmountSum: activePeriodSum,
                    });
                  }
                  return base;
                })();

                const autoIncomeRows = accSummary.periodSummaries.filter((ps) => ps.paidCount > 0);
                const filteredManualLedger = accSummary.ledger.filter((entry) => {
                  if (accountingLedgerFilter === 'INCOME') return entry.type !== 'EXPENSE';
                  if (accountingLedgerFilter === 'EXPENSE') return entry.type === 'EXPENSE';
                  return true;
                });

                return (
                  <div className="space-y-3">
                    {/* 1. 클럽 통합 회계 대시보드 (총 잔액 + 수입/지출 합계 + 수입/지출 팝업 등록) */}
                    <div className="bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-900 text-white rounded-2xl p-3.5 space-y-3 shadow-md border border-emerald-700/60">
                      <div className="flex items-center justify-between border-b border-white/15 pb-2.5 gap-2">
                        <div>
                          <span className="text-[10px] font-extrabold text-emerald-300 block">
                            🏦 클럽 통합 회계 관리 (회원 관리 회비 실시간 자동 합산)
                          </span>
                          <strong
                            data-testid="club-accounting-total-balance"
                            className="text-xl font-black text-amber-300 font-mono"
                          >
                            {accSummary.totalBalance.toLocaleString()}원
                          </strong>
                        </div>
                        <button
                          type="button"
                          data-testid="btn-open-dues-config-modal"
                          onClick={() => {
                            const sp = managingClub.specialDuesByRole || {};
                            const pol = ClubStorage.getClubDuesPolicy(managingClub);
                            setDuesConfigModal({
                              clubId: managingClub.id,
                              clubName: managingClub.name,
                              useJoinFee: pol.useJoinFee,
                              useAnnualDues: pol.useAnnualDues,
                              useMonthlyDues: pol.useMonthlyDues,
                              joinFeeAmount: String(managingClub.joinFeeAmount ?? 30000),
                              annualDuesAmount: String(managingClub.annualDuesAmount ?? 50000),
                              defaultMonthlyDuesAmount: String(managingClub.defaultMonthlyDuesAmount ?? 20000),
                              defaultGameEntryFee: String(managingClub.defaultGameEntryFee ?? 10000),
                              specialPresident: String(sp.PRESIDENT ?? 300000),
                              specialVicePresident: String(sp.VICE_PRESIDENT ?? 200000),
                              specialDirector: String(sp.DIRECTOR ?? 100000),
                              specialManager: String(sp.MANAGER ?? 100000),
                              specialMember: String(sp.MEMBER ?? 0),
                            });
                          }}
                          className="px-2.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 font-black text-[10.5px] cursor-pointer shrink-0 shadow-xs"
                        >
                          ⚙️ 회비 기준 설정
                        </button>
                      </div>

                      {/* 총 수입 vs 총 지출 한눈 비교 */}
                      <div className="grid grid-cols-2 gap-2">
                        <div className="px-3 py-2 rounded-xl bg-emerald-900/55 border border-emerald-500/40 flex items-center justify-between">
                          <span className="text-[10.5px] font-black text-emerald-200">➕ 총 수입</span>
                          <strong
                            data-testid="club-accounting-total-income"
                            className="text-xs font-black text-emerald-300 font-mono"
                          >
                            +{accSummary.totalIncome.toLocaleString()}원
                          </strong>
                        </div>
                        <div className="px-3 py-2 rounded-xl bg-rose-950/65 border border-rose-500/40 flex items-center justify-between">
                          <span className="text-[10.5px] font-black text-rose-200">➖ 총 지출</span>
                          <strong
                            data-testid="club-accounting-total-expense"
                            className="text-xs font-black text-rose-300 font-mono"
                          >
                            -{accSummary.expenseTotal.toLocaleString()}원
                          </strong>
                        </div>
                      </div>

                      {/* 4개 항목별 세부 요약 카드 */}
                      <div className="grid grid-cols-4 gap-1.5 text-center">
                        <div className="p-2 bg-white/10 rounded-xl border border-white/15">
                          <span className="text-[9px] text-emerald-200 font-bold block">회비 총입금</span>
                          <strong data-testid="acc-card-dues" className="text-[11px] font-black text-white font-mono">
                            {accSummary.duesTotal.toLocaleString()}원
                          </strong>
                        </div>
                        <div className="p-2 bg-white/10 rounded-xl border border-white/15">
                          <span className="text-[9px] text-sky-200 font-bold block">참가비 수입</span>
                          <strong data-testid="acc-card-entry" className="text-[11px] font-black text-white font-mono">
                            {accSummary.entryFeeTotal.toLocaleString()}원
                          </strong>
                        </div>
                        <div className="p-2 bg-white/10 rounded-xl border border-white/15">
                          <span className="text-[9px] text-amber-200 font-bold block">찬조·기타수입</span>
                          <strong data-testid="acc-card-sponsor" className="text-[11px] font-black text-white font-mono">
                            {accSummary.sponsorTotal.toLocaleString()}원
                          </strong>
                        </div>
                        <div className="p-2 bg-rose-950/70 rounded-xl border border-rose-500/40">
                          <span className="text-[9px] text-rose-200 font-bold block">지출 합계</span>
                          <strong data-testid="acc-card-expense" className="text-[11px] font-black text-rose-300 font-mono">
                            -{accSummary.expenseTotal.toLocaleString()}원
                          </strong>
                        </div>
                      </div>

                      {/* 회비 세부 내역 (입회비 / 연회비 / 월회비 / 특별회비) */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-center">
                        <div className="px-2 py-1 rounded-lg bg-white/5 border border-white/10 text-[10px]">
                          <span className="text-emerald-200 font-bold">🎟️ 입회비 </span>
                          <strong className="text-white font-mono">{accSummary.joinFeeTotal.toLocaleString()}원</strong>
                        </div>
                        <div className="px-2 py-1 rounded-lg bg-white/5 border border-white/10 text-[10px]">
                          <span className="text-emerald-200 font-bold">📅 연회비 </span>
                          <strong className="text-white font-mono">{accSummary.annualDuesTotal.toLocaleString()}원</strong>
                        </div>
                        <div className="px-2 py-1 rounded-lg bg-white/5 border border-white/10 text-[10px]">
                          <span className="text-emerald-200 font-bold">🗓️ 월회비 </span>
                          <strong className="text-white font-mono">{accSummary.monthlyDuesTotal.toLocaleString()}원</strong>
                        </div>
                        <div className="px-2 py-1 rounded-lg bg-white/5 border border-white/10 text-[10px]">
                          <span className="text-amber-200 font-bold">⭐ 특별 </span>
                          <strong className="text-white font-mono">{accSummary.specialDuesTotal.toLocaleString()}원</strong>
                        </div>
                      </div>

                      {/* 수입 등록 / 지출 등록 전용 팝업 버튼 */}
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <button
                          type="button"
                          data-testid="btn-open-add-income-modal"
                          onClick={() =>
                            setAccountingEntryModal({
                              clubId: managingClub.id,
                              clubName: managingClub.name,
                              mode: 'INCOME',
                              entryType: 'INCOME_SPONSOR',
                              categoryLabel: '찬조금 수입',
                              date: new Date().toISOString().slice(0, 10),
                              title: '',
                              amount: '',
                              notes: '',
                            })
                          }
                          className="py-2.5 px-2.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs rounded-xl shadow-xs cursor-pointer transition active:scale-95"
                        >
                          ➕ 기타 수입 등록
                        </button>
                        <button
                          type="button"
                          data-testid="btn-open-add-expense-modal"
                          onClick={() =>
                            setAccountingEntryModal({
                              clubId: managingClub.id,
                              clubName: managingClub.name,
                              mode: 'EXPENSE',
                              entryType: 'EXPENSE',
                              categoryLabel: '식대 · 회식',
                              date: new Date().toISOString().slice(0, 10),
                              title: '',
                              amount: '',
                              notes: '',
                            })
                          }
                          className="py-2.5 px-2.5 bg-rose-500 hover:bg-rose-400 text-white font-black text-xs rounded-xl shadow-xs cursor-pointer transition active:scale-95"
                        >
                          ➖ 지출 내역 등록
                        </button>
                      </div>
                    </div>

                    {/* 1-2. 월별 수입 · 지출 흐름 그래프 (1~12월) */}
                    {(() => {
                      const maxBarVal = Math.max(
                        1,
                        ...accSummary.monthlyChart.map((m) => Math.max(m.income, m.expense))
                      );
                      return (
                        <div
                          data-testid="club-monthly-accounting-chart"
                          className="bg-white border border-stone-200 rounded-2xl p-3 space-y-2 shadow-2xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-black text-xs text-stone-900">
                              📈 {new Date().getFullYear()}년 월별 수입 · 지출 현황
                            </span>
                            <div className="flex items-center gap-2 text-[10px] font-bold text-stone-500">
                              <span className="inline-flex items-center gap-1">
                                <span className="w-2 h-2 rounded-xs bg-emerald-600 inline-block" />
                                수입
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <span className="w-2 h-2 rounded-xs bg-rose-500 inline-block" />
                                지출
                              </span>
                            </div>
                          </div>
                          <div className="grid grid-cols-12 gap-1 items-end h-20 pt-2 border-b border-stone-200 pb-1">
                            {accSummary.monthlyChart.map((mc) => {
                              const inH = mc.income > 0 ? Math.max(10, Math.round((mc.income / maxBarVal) * 100)) : 0;
                              const exH = mc.expense > 0 ? Math.max(10, Math.round((mc.expense / maxBarVal) * 100)) : 0;
                              return (
                                <div
                                  key={mc.ym}
                                  className="flex flex-col items-center justify-end h-full gap-0.5"
                                  title={`${mc.monthLabel}: 수입 +${mc.income.toLocaleString()}원 / 지출 -${mc.expense.toLocaleString()}원`}
                                >
                                  <div className="w-full flex items-end justify-center gap-0.5 flex-1">
                                    <div
                                      className="w-1.5 rounded-t bg-emerald-600 transition-all"
                                      style={{ height: `${inH}%` }}
                                    />
                                    <div
                                      className="w-1.5 rounded-t bg-rose-500 transition-all"
                                      style={{ height: `${exH}%` }}
                                    />
                                  </div>
                                  <span className="text-[9px] font-bold text-stone-500 leading-none">
                                    {mc.monthLabel.replace('월', '')}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })()}

                    {/* 2. 일반 · 월별 회비 입금 현황 자동 집계표 ("몇 명 중 몇 명 납입, 금액 얼마") */}
                    <div
                      data-testid="club-dues-period-summaries-card"
                      className="bg-gradient-to-br from-amber-50 to-orange-50 border-2 border-amber-300 rounded-2xl p-3.5 space-y-2.5 shadow-xs"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap border-b border-amber-200/80 pb-2">
                        <div className="flex items-center gap-1.5 font-black text-xs text-amber-950">
                          <span className="p-1 rounded-lg bg-amber-200/70 text-amber-900">📊</span>
                          <span>회비 입금 자동 집계 (일반 · 월별)</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10.5px] font-black text-amber-900">조회/추가:</span>
                          <select
                            data-testid="select-accounting-dues-period"
                            value={activePeriod}
                            onChange={(e) => handleChangeClubActiveDuesPeriod(managingClub.id, e.target.value)}
                            className="px-2 py-1 bg-white border border-amber-300 rounded-lg font-black text-stone-900 text-[11px] focus:outline-none focus:border-emerald-600 cursor-pointer"
                          >
                            {selectablePeriods.map((pk) => (
                              <option key={pk} value={pk}>
                                {ClubStorage.formatDuesPeriodLabel(pk)}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        {periodSummaryList.map((ps) => {
                          const isCurrent = ps.periodKey === activePeriod;
                          return (
                            <button
                              key={ps.periodKey}
                              type="button"
                              data-testid={`dues-period-summary-${ps.periodKey}`}
                              onClick={() => handleChangeClubActiveDuesPeriod(managingClub.id, ps.periodKey)}
                              className={`w-full px-3 py-2.5 rounded-xl border flex items-center justify-between gap-2 text-left cursor-pointer transition ${
                                isCurrent
                                  ? 'bg-emerald-900 text-white border-emerald-950 shadow-xs'
                                  : 'bg-white hover:bg-amber-50 text-stone-900 border-amber-200'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="font-black text-xs flex items-center gap-1.5">
                                  <span>{ps.periodKey === 'ANNUAL' ? '💰' : '📅'} {ps.label}</span>
                                  {isCurrent && (
                                    <span className="text-[9.5px] px-1.5 py-0.5 rounded-md bg-amber-400 text-stone-950 font-black">
                                      선택됨
                                    </span>
                                  )}
                                </div>
                                <div
                                  className={`text-[11px] font-extrabold mt-0.5 ${
                                    isCurrent ? 'text-emerald-200' : 'text-stone-600'
                                  }`}
                                >
                                  {ps.totalMembers}명 중 {ps.paidCount}명 납입
                                  {ps.unpaidCount > 0 ? ` (미납 ${ps.unpaidCount}명)` : ' (전원 완납)'}
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                <strong
                                  className={`text-sm font-black font-mono ${
                                    isCurrent ? 'text-amber-300' : 'text-emerald-700'
                                  }`}
                                >
                                  +{ps.paidAmountSum.toLocaleString()}원
                                </strong>
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      {activePeriod === 'ANNUAL' && (
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <span className="text-[10.5px] text-amber-900 font-bold">
                            회장·임원·일반 차등 기준값 일괄 세팅 (개별 수정도 언제든 가능)
                          </span>
                          <button
                            type="button"
                            data-testid="btn-apply-role-dues"
                            onClick={() => {
                              const updated = ClubStorage.updateClubDuesByRole(managingClub.id, {
                                PRESIDENT: 300000,
                                EXECUTIVE: 200000,
                                MEMBER: 100000,
                              });
                              if (updated) {
                                setManagingClub({ ...updated });
                                setClubs(ClubStorage.getAllClubs());
                                showToast('👑 직책별 기본 연회비(회장 30만 / 임원 20만 / 일반 10만)가 반영되었습니다. 개별 금액도 자유롭게 수정 가능합니다.');
                              }
                            }}
                            className="px-2.5 py-1 bg-amber-400 hover:bg-amber-500 text-stone-950 font-black text-[10.5px] rounded-lg cursor-pointer shrink-0 shadow-2xs"
                          >
                            👑 직책별 기준 적용
                          </button>
                        </div>
                      )}
                    </div>

                    {/* 3. 수입 · 지출 통합 회계 장부 */}
                    <div
                      data-testid="club-integrated-accounting-ledger"
                      className="bg-white border border-stone-200 rounded-2xl p-3.5 space-y-2.5 shadow-2xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-black text-xs text-stone-900">📒 수입 · 지출 통합 회계 장부</span>
                        <button
                          type="button"
                          data-testid="btn-copy-accounting-report"
                          onClick={() => {
                            const periodLines = accSummary.periodSummaries
                              .filter((p) => p.paidCount > 0)
                              .map(
                                (p) =>
                                  `  - ${p.label}: ${p.totalMembers}명 중 ${p.paidCount}명 납입 (+${p.paidAmountSum.toLocaleString()}원)`
                              );
                            const ledgerLines = accSummary.ledger.map(
                              (e) =>
                                `  - [${e.date}] ${e.title}: ${
                                  e.type === 'EXPENSE' ? '-' : '+'
                                }${Number(e.amount || 0).toLocaleString()}원`
                            );
                            const report = [
                              `🏦 [${managingClub.name}] 회계 수입 · 지출 현황 보고`,
                              `• 총 수입: +${accSummary.totalIncome.toLocaleString()}원`,
                              `• 총 지출: -${accSummary.expenseTotal.toLocaleString()}원`,
                              `• 현재 잔액: ${accSummary.totalBalance.toLocaleString()}원`,
                              periodLines.length > 0 ? `\n📊 [회비 납입 내역]\n${periodLines.join('\n')}` : '',
                              ledgerLines.length > 0 ? `\n📒 [기타 수입 · 지출 내역]\n${ledgerLines.join('\n')}` : '',
                            ]
                              .filter(Boolean)
                              .join('\n');
                            void copyTextToClipboard(report);
                            showToast('📊 회계 수입·지출 결산 요약이 복사되었습니다! 단체방에 바로 공유하세요.');
                          }}
                          className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 rounded-lg font-black text-[10.5px] cursor-pointer transition"
                        >
                          📋 결산 내역 카톡 복사
                        </button>
                      </div>

                      {/* 전체 / 수입 / 지출 탭 */}
                      <div className="grid grid-cols-3 gap-1.5 p-1 bg-stone-100 rounded-xl text-[11px] font-black">
                        {[
                          { key: 'ALL' as const, label: '전체 내역' },
                          { key: 'INCOME' as const, label: `➕ 수입 (+${accSummary.totalIncome.toLocaleString()})` },
                          { key: 'EXPENSE' as const, label: `➖ 지출 (-${accSummary.expenseTotal.toLocaleString()})` },
                        ].map((tab) => (
                          <button
                            key={tab.key}
                            type="button"
                            data-testid={`btn-ledger-filter-${tab.key}`}
                            onClick={() => setAccountingLedgerFilter(tab.key)}
                            className={`py-1.5 px-1.5 rounded-lg cursor-pointer transition truncate ${
                              accountingLedgerFilter === tab.key
                                ? 'bg-stone-900 text-white shadow-2xs'
                                : 'text-stone-600 hover:text-stone-900'
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>

                      <div className="space-y-1.5">
                        {/* 회원 관리에서 체크한 일반/월별 회비 자동 합산 수입 행 */}
                        {accountingLedgerFilter !== 'EXPENSE' &&
                          autoIncomeRows.map((ps) => (
                            <div
                              key={`auto-dues-${ps.periodKey}`}
                              data-testid={`ledger-auto-dues-${ps.periodKey}`}
                              className="px-3 py-2 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-700 text-white text-[9.5px] font-black">
                                    회비 자동연동
                                  </span>
                                  <span className="font-black text-stone-900">{ps.label} 입금 내역</span>
                                </div>
                                <span className="text-[10.5px] text-emerald-900 font-bold block mt-0.5">
                                  회원 {ps.totalMembers}명 중 {ps.paidCount}명 납입 합산
                                </span>
                              </div>
                              <strong className="font-black font-mono text-emerald-700 shrink-0">
                                +{ps.paidAmountSum.toLocaleString()}원
                              </strong>
                            </div>
                          ))}

                        {/* 수기 등록된 기타 수입 / 지출 내역 */}
                        {filteredManualLedger.map((entry) => {
                          const isExp = entry.type === 'EXPENSE';
                          return (
                            <div
                              key={entry.id}
                              data-testid={`ledger-manual-row-${entry.id}`}
                              className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                                isExp
                                  ? 'bg-rose-50/55 border-rose-200'
                                  : 'bg-sky-50/60 border-sky-200'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[9.5px] font-black ${
                                      isExp
                                        ? 'bg-rose-600 text-white'
                                        : 'bg-sky-600 text-white'
                                    }`}
                                  >
                                    {isExp ? '지출' : '기타 수입'}
                                  </span>
                                  <span className="font-black text-stone-900 truncate">{entry.title}</span>
                                </div>
                                <span className="text-[10.5px] text-stone-500 font-bold block mt-0.5">
                                  {entry.date}
                                  {entry.category ? ` · ${entry.category}` : ''}
                                  {entry.notes ? ` · ${entry.notes}` : ''}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <strong
                                  className={`font-black font-mono ${
                                    isExp ? 'text-rose-700' : 'text-sky-800'
                                  }`}
                                >
                                  {isExp ? '-' : '+'}{Number(entry.amount || 0).toLocaleString()}원
                                </strong>
                                <button
                                  type="button"
                                  data-testid={`btn-delete-ledger-${entry.id}`}
                                  onClick={() => {
                                    const updated = ClubStorage.deleteClubAccountingEntry(
                                      managingClub.id,
                                      entry.id
                                    );
                                    if (updated) {
                                      setManagingClub({ ...updated });
                                      setClubs(ClubStorage.getAllClubs());
                                      showToast(`🗑️ '${entry.title}' 내역이 장부에서 삭제되었습니다.`);
                                    }
                                  }}
                                  className="p-1 rounded-lg bg-white/80 hover:bg-rose-600 text-stone-400 hover:text-white border border-stone-200 text-[10px] cursor-pointer transition"
                                  title="내역 삭제"
                                >
                                  🗑️
                                </button>
                              </div>
                            </div>
                          );
                        })}

                        {(accountingLedgerFilter === 'EXPENSE' ? 0 : autoIncomeRows.length) +
                          filteredManualLedger.length ===
                          0 && (
                          <div className="py-5 px-3 text-center bg-stone-50 rounded-xl border border-dashed border-stone-300 text-[11px] text-stone-500 font-bold">
                            아직 등록된 내역이 없습니다. 회원 관리에서 회비 납부를 체크하면 자동 합산되며, 상단 버튼으로 기타 수입·지출을 추가할 수 있습니다.
                          </div>
                        )}
                      </div>
                    </div>

                    {/* 4. 선택 기간 회원별 납부 여부 · 금액 대장 (납부 날짜 불필요 정보 제거 · 심플 표시) */}
                    <div className="space-y-2 bg-white border border-stone-200 rounded-2xl p-3.5 shadow-2xs">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="font-black text-xs text-stone-900 flex items-center gap-1">
                          <span>📋</span>
                          <span>
                            [{activePeriodLabel}] 개인별 납부 여부 · 금액 ({totalMemberCount}명 중 {paidList.length}명 납입 · +{activePeriodSum.toLocaleString()}원)
                          </span>
                        </span>
                        {unpaidList.length > 0 && (
                          <button
                            type="button"
                            data-testid="btn-copy-unpaid-kakao"
                            onClick={() => {
                              const text =
                                `📢 [${managingClub.name}] ${activePeriodLabel} 납부 현황 안내\n` +
                                `• 납부 현황: 총 ${totalMemberCount}명 중 ${paidList.length}명 납입 완료 (${percent}%)\n` +
                                `• 미납 (${unpaidList.length}명): ${unpaidList.map((u) => u.member.name).join(', ')}\n\n` +
                                `원활한 클럽 운영을 위해 확인 후 입금 부탁드립니다. 감사합니다!`;
                              void copyTextToClipboard(text);
                              showToast(`📢 [${activePeriodLabel}] 미납 ${unpaidList.length}인 카톡 안내문이 복사되었습니다!`);
                            }}
                            className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-black text-[10.5px] rounded-lg cursor-pointer transition"
                          >
                            📢 미납 {unpaidList.length}인 안내 복사
                          </button>
                        )}
                      </div>

                      {/* 전체 / 납부 / 미납 필터 */}
                      <div className="grid grid-cols-3 gap-1.5 p-1 bg-stone-100 rounded-xl">
                        <button
                          type="button"
                          onClick={() => setDuesFilter('ALL')}
                          className={`py-1.5 text-xs font-black rounded-lg transition cursor-pointer text-center ${
                            duesFilter === 'ALL'
                              ? 'bg-white text-stone-900 shadow-2xs'
                              : 'text-stone-500 hover:text-stone-800'
                          }`}
                        >
                          전체 ({totalMemberCount}명)
                        </button>
                        <button
                          type="button"
                          onClick={() => setDuesFilter('PAID')}
                          className={`py-1.5 text-xs font-black rounded-lg transition cursor-pointer text-center ${
                            duesFilter === 'PAID'
                              ? 'bg-emerald-700 text-white shadow-2xs'
                              : 'text-emerald-700 hover:text-emerald-900'
                          }`}
                        >
                          납부 ({paidList.length}명)
                        </button>
                        <button
                          type="button"
                          onClick={() => setDuesFilter('UNPAID')}
                          className={`py-1.5 text-xs font-black rounded-lg transition cursor-pointer text-center ${
                            duesFilter === 'UNPAID'
                              ? 'bg-rose-600 text-white shadow-2xs'
                              : 'text-rose-600 hover:text-rose-800'
                          }`}
                        >
                          미납 ({unpaidList.length}명)
                        </button>
                      </div>

                      <div className="space-y-1.5">
                        {membersForPeriod
                          .filter((item) => {
                            if (duesFilter === 'PAID') return item.status.paid;
                            if (duesFilter === 'UNPAID') return !item.status.paid;
                            return true;
                          })
                          .map(({ member: m, status: st }, idx) => {
                            const cleanMName = m.name.replace(/\(본인\)/g, '').trim();
                            const b = getRoleBadge(m.role, m.customRoleName);
                            return (
                              <div
                                key={m.id || idx}
                                data-testid={`dues-ledger-member-${cleanMName}`}
                                className={`px-3 py-2.5 rounded-2xl border transition flex items-center justify-between gap-2 ${
                                  st.paid
                                    ? 'bg-emerald-50/60 border-emerald-300'
                                    : 'bg-stone-50 border-stone-200'
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="w-5 h-5 rounded-full bg-stone-200 text-stone-700 text-[10px] flex items-center justify-center font-black shrink-0">
                                    {idx + 1}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="font-black text-stone-900 text-sm truncate">{m.name}</span>
                                      <span className={`text-[9.5px] px-1.5 py-0.5 rounded font-black ${b.style}`}>
                                        {b.text}
                                      </span>
                                    </div>
                                    <div className="text-[11px] font-black mt-0.5">
                                      {st.paid ? (
                                        <span className="text-emerald-800">
                                          ✅ 납부 · {st.amount.toLocaleString()}원
                                        </span>
                                      ) : (
                                        <span className="text-rose-700">⏳ 미납</span>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    data-testid={`btn-dues-amount-edit-${cleanMName}`}
                                    onClick={() => openMemberDuesPopup(managingClub, m, activePeriod)}
                                    className="px-2.5 py-1.5 bg-white hover:bg-amber-50 text-stone-800 border border-stone-300 font-black text-[10.5px] rounded-xl cursor-pointer transition shadow-2xs"
                                  >
                                    💰 금액·여부
                                  </button>
                                  {st.paid ? (
                                    <button
                                      type="button"
                                      data-testid={`btn-dues-toggle-${cleanMName}`}
                                      onClick={() =>
                                        handleToggleMemberDues(
                                          managingClub.id,
                                          m.id,
                                          false,
                                          m.name,
                                          activePeriod,
                                          st.amount
                                        )
                                      }
                                      className="px-2.5 py-1.5 bg-stone-200 hover:bg-stone-300 text-stone-700 font-black text-[10.5px] rounded-xl cursor-pointer transition"
                                    >
                                      미납 변경
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      data-testid={`btn-dues-toggle-${cleanMName}`}
                                      onClick={() =>
                                        handleToggleMemberDues(
                                          managingClub.id,
                                          m.id,
                                          true,
                                          m.name,
                                          activePeriod,
                                          st.amount
                                        )
                                      }
                                      className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[10.5px] rounded-xl shadow-2xs cursor-pointer transition"
                                    >
                                      ✓ 납부 체크
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                      </div>
                    </div>

                    {/* 5. 총무 슈퍼 툴킷: 상황별 카톡 공지 원클릭 생성기 */}
                    <div className="bg-indigo-50 border-2 border-indigo-200 rounded-2xl p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black text-indigo-950">📢 [총무 슈퍼 툴킷] 상황별 카톡 공지 원클릭 생성기</span>
                        <span className="text-[10px] font-bold text-indigo-700">4대 템플릿 완비</span>
                      </div>
                      <div className="grid grid-cols-4 gap-1 text-[10px] font-black">
                        {([
                          { id: 'RECRUIT', label: '📋 참가 모집' },
                          { id: 'DUES', label: '💰 회비 안내' },
                          { id: 'GROUPING', label: '⛳ 조편성 발표' },
                          { id: 'RESULT', label: '🏆 대회 결과' },
                        ] as const).map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            data-testid={`btn-notice-type-${tab.id}`}
                            onClick={() => setKakaoNoticeType(tab.id)}
                            className={`py-1.5 rounded-lg cursor-pointer transition ${
                              kakaoNoticeType === tab.id
                                ? 'bg-indigo-700 text-white shadow-2xs'
                                : 'bg-white text-indigo-900 border border-indigo-200'
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        data-testid="btn-kakao-notice-generator"
                        onClick={() => {
                          const notices: Record<string, string> = {
                            RECRUIT: `📢 [${managingClub.name}] 정기 월례회 참가자 모집 안내\n• 일시: 이번 주 토요일 08:30 집결\n• 장소: ${managingClub.homeCourseName}\n• 참가 신청은 총무에게 댓글로 남겨주세요!`,
                            DUES: `💰 [${managingClub.name}] ${activePeriodLabel} 납부 현황 안내 (${totalMemberCount}명 중 ${paidList.length}명 납입 · +${activePeriodSum.toLocaleString()}원)\n• 미납 ${unpaidList.length}명 확인 후 빠른 입금 부탁드립니다.`,
                            GROUPING: `⛳ [${managingClub.name}] 스마트 밸런스 조편성 확정 발표!\n• 1조~${Math.max(1, Math.ceil(managingClub.members.length / 4))}조 편성이 완료되었습니다. 파키 앱에서 본인 조와 출발 홀을 확인하세요!`,
                            RESULT: `🏆 [${managingClub.name}] 월례회 공식 시상식 및 결과 공지\n• 전 회원 개인 연대기에 공식 스코어카드가 자동 배포되었습니다!`,
                          };
                          const msg = notices[kakaoNoticeType];
                          void copyTextToClipboard(msg);
                          showToast(`📢 [${kakaoNoticeType}] 카카오톡 단체방 공지문이 클립보드에 복사되었습니다!`);
                        }}
                        className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs rounded-xl shadow-xs cursor-pointer"
                      >
                        📋 선택한 상황별 카톡 공지문 1초 복사
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* 탭 4: [NEW 명세 3] 클럽 연대기 및 히스토리 타임라인 피드 */}
              {managingClubTab === 'CHRONICLE' && (() => {
                const clubChronicles = ClubStorage.getClubChronicles(managingClub.id);
                const hioNames = Array.from(
                  new Set([
                    '박영희',
                    ...clubChronicles.flatMap((c) =>
                      (c.specialAwards || []).filter((a) => a.type === 'HOLE_IN_ONE').map((a) => a.winnerName)
                    ),
                  ])
                );
                const totalClubCompleted = managingClub.members.reduce(
                  (acc, m) => acc + (m.totalCompleted9Holes ?? getUserCompleted9Holes(m.name)),
                  0
                );

                return (
                  <div className="space-y-3" data-testid="club-chronicle-tab-panel">
                    {/* 1. 명예의 전당 요약 헤더 */}
                    <div
                      data-testid="club-chronicle-hall-header"
                      className="bg-gradient-to-br from-amber-950 via-stone-900 to-emerald-950 text-white rounded-2xl p-3.5 space-y-2.5 border-2 border-amber-400/70 shadow-md"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black text-amber-300 flex items-center gap-1">
                          🏛️ {managingClub.name} 명예의 전당 & 공식 연대기
                        </span>
                        <span className="text-[10px] bg-amber-400 text-stone-950 font-black px-2 py-0.5 rounded-full">
                          공식 역사관
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="bg-white/10 rounded-xl p-2 border border-white/15">
                          <span className="text-[9px] text-amber-200 font-bold block">클럽 누적 완주</span>
                          <strong className="text-sm font-black text-white font-mono">{totalClubCompleted}회</strong>
                        </div>
                        <div className="bg-white/10 rounded-xl p-2 border border-white/15">
                          <span className="text-[9px] text-emerald-200 font-bold block">역대 공식 기록</span>
                          <strong data-testid="club-chronicle-count" className="text-sm font-black text-emerald-300 font-mono">
                            {clubChronicles.length}건
                          </strong>
                        </div>
                        <div className="bg-white/10 rounded-xl p-2 border border-white/15">
                          <span className="text-[9px] text-yellow-200 font-bold block">역대 홀인원</span>
                          <strong className="text-sm font-black text-yellow-300 font-mono">{hioNames.length}명</strong>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap pt-1">
                        <span className="text-[10px] font-black text-amber-300">🏆 역대 홀인원 골든 뱃지:</span>
                        {hioNames.map((name) => (
                          <span
                            key={name}
                            className="text-[10px] bg-gradient-to-r from-amber-300 to-yellow-400 text-stone-950 font-black px-2 py-0.5 rounded-full shadow-2xs"
                          >
                            👑 {name}
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* 2. 과거 기록 수기 등록 ([ ➕ 과거 연대기 기록 추가 ]) */}
                    <div className="bg-indigo-50 border-2 border-indigo-200 rounded-2xl p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <div>
                          <span className="text-xs font-black text-indigo-950 block">📜 과거 행사 / 대회 수기 아카이빙</span>
                          <span className="text-[10px] text-indigo-700 font-bold">앱 도입 전 창립기념일, 과거 월례회, 홀인원 기록도 영구 보존</span>
                        </div>
                        <button
                          type="button"
                          data-testid="btn-add-past-chronicle"
                          onClick={() => setShowPastChronicleForm(!showPastChronicleForm)}
                          className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-black text-[11px] rounded-xl shadow-xs cursor-pointer"
                        >
                          {showPastChronicleForm ? '닫기 ▲' : '➕ 과거 연대기 기록 추가'}
                        </button>
                      </div>

                      {showPastChronicleForm && (
                        <div data-testid="past-chronicle-form-box" className="bg-white rounded-xl p-3 border border-indigo-200 space-y-2">
                          <div className="grid grid-cols-2 gap-1.5">
                            <input
                              type="text"
                              data-testid="input-past-chronicle-title"
                              value={pastChronicleTitle}
                              onChange={(e) => setPastChronicleTitle(e.target.value)}
                              placeholder="행사명 (예: 2024 추계 단합대회)"
                              className="px-2.5 py-1.5 bg-stone-50 border border-stone-300 rounded-lg text-xs font-bold"
                            />
                            <input
                              type="date"
                              data-testid="input-past-chronicle-date"
                              value={pastChronicleDate}
                              onChange={(e) => setPastChronicleDate(e.target.value)}
                              className="px-2.5 py-1.5 bg-stone-50 border border-stone-300 rounded-lg text-xs font-bold"
                            />
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <select
                              data-testid="select-past-chronicle-category"
                              value={pastChronicleCategory}
                              onChange={(e) => setPastChronicleCategory(e.target.value as any)}
                              className="px-2.5 py-1.5 bg-stone-50 border border-stone-300 rounded-lg text-xs font-bold"
                            >
                              <option value="MILESTONE">🎉 클럽 창립/기념일</option>
                              <option value="MONTHLY">⛳ 과거 정기 월례회</option>
                              <option value="TOURNAMENT">🏆 과거 공식 대회</option>
                              <option value="HOLE_IN_ONE">🦅 역대 홀인원/이글</option>
                            </select>
                            <input
                              type="text"
                              data-testid="input-past-chronicle-players"
                              value={pastChroniclePlayers}
                              onChange={(e) => setPastChroniclePlayers(e.target.value)}
                              placeholder="주요 인물 (예: 김대희, 박영희)"
                              className="px-2.5 py-1.5 bg-stone-50 border border-stone-300 rounded-lg text-xs font-bold"
                            />
                          </div>
                          <input
                            type="text"
                            data-testid="input-past-chronicle-desc"
                            value={pastChronicleDesc}
                            onChange={(e) => setPastChronicleDesc(e.target.value)}
                            placeholder="상세 기록 요약 (예: 전 회원 40명 참석 성황리 개최)"
                            className="w-full px-2.5 py-1.5 bg-stone-50 border border-stone-300 rounded-lg text-xs font-bold"
                          />
                          <button
                            type="button"
                            data-testid="btn-submit-past-chronicle"
                            onClick={() => {
                              const entryTitle = pastChronicleTitle.trim();
                              if (!entryTitle) {
                                showToast('⚠️ 대회/행사 제목을 입력해주세요.');
                                return;
                              }
                              const players = pastChroniclePlayers
                                .split(',')
                                .map((s) => s.trim())
                                .filter(Boolean);
                              if (players.length === 0) {
                                showToast('⚠️ 우승자 또는 주요 참가자 이름을 1명 이상 입력해주세요.');
                                return;
                              }
                              const entryDesc =
                                pastChronicleDesc.trim() ||
                                '앱 도입 전 종이 기록부에서 총무가 공식 복원한 역사 기록입니다.';
                              const todayKst = new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
                              ClubStorage.addManualClubChronicle(managingClub.id, {
                                title: entryTitle,
                                heldAt: pastChronicleDate || todayKst,
                                courseName: managingClub.homeCourseName,
                                totalParticipants: managingClub.memberCount || players.length,
                                winnerName: players[0],
                                winnerScore: 59,
                                holeInOneName: pastChronicleCategory === 'HOLE_IN_ONE' ? players[0] : undefined,
                                notes: entryDesc,
                              });
                              const refreshed = ClubStorage.getAllClubs().find((c) => c.id === managingClub.id) || managingClub;
                              setManagingClub({ ...refreshed });
                              setPastChronicleTitle('');
                              setPastChronicleDesc('');
                              setPastChroniclePlayers('');
                              setShowPastChronicleForm(false);
                              showToast(`📜 [${entryTitle}] 과거 기록이 클럽 연대기 타임라인에 공식 등재되었습니다!`);
                            }}
                            className="w-full py-2 bg-indigo-700 hover:bg-indigo-800 text-white font-black text-xs rounded-xl shadow-xs cursor-pointer"
                          >
                            ✅ 클럽 연대기 타임라인에 공식 등재
                          </button>
                        </div>
                      )}
                    </div>

                    {/* 2-B. 📰 행사 타임라인 매거진 리포트 바로가기 */}
                    <button
                      type="button"
                      data-testid="btn-open-timeline-magazine"
                      onClick={() => setMagazineTimelineClub(managingClub)}
                      className="w-full py-2.5 px-3.5 bg-gradient-to-r from-amber-400 via-amber-300 to-yellow-300 hover:from-amber-300 text-stone-950 font-black text-xs rounded-2xl shadow-sm border border-amber-500/50 flex items-center justify-between cursor-pointer transition active:scale-98"
                    >
                      <span className="flex items-center gap-1.5">
                        <span>📰</span>
                        <span>전체 행사 타임라인 매거진 리포트 보기 (사진 · 순위 · 회계)</span>
                      </span>
                      <span className="text-[10px] bg-stone-900 text-amber-300 px-2 py-0.5 rounded-lg shrink-0">
                        매거진 ▶
                      </span>
                    </button>

                    {/* 3. 타임라인 피드 */}
                    <div data-testid="club-chronicle-timeline-feed" className="space-y-2">
                      {clubChronicles.map((item) => (
                        <div
                          key={item.id}
                          data-testid="club-chronicle-item"
                          className="p-3 rounded-2xl bg-white border border-stone-200 shadow-2xs space-y-1.5"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900">
                              {item.gameMode || '🏛️ 클럽 공식 역사'}
                            </span>
                            <span className="text-[10px] font-mono font-bold text-stone-500">{item.heldAt}</span>
                          </div>
                          <h5 className="text-xs font-black text-stone-900">{item.title}</h5>
                          <p className="text-[11px] text-stone-600 font-medium leading-relaxed">
                            📍 {item.courseName} · 참가 {item.totalParticipants}명 · 👑 우승 {item.winnerName}
                            {item.winnerScore > 0 ? ` (${item.winnerScore}타)` : ''}
                            {item.notes ? ` · ${item.notes}` : ''}
                          </p>
                          {/* 첨부 사진 썸네일 & 회계 요약 + 단일 [⚙️ 관리] 버튼 */}
                          {item.eventPhotos && item.eventPhotos.length > 0 && (
                            <div className="flex items-center gap-1.5 overflow-x-auto pt-1">
                              {item.eventPhotos.slice(0, 4).map((ph) => (
                                <img
                                  key={ph.id}
                                  src={ph.url}
                                  alt={ph.caption || '행사 사진'}
                                  className="w-14 h-10 rounded-lg object-cover border border-stone-200 shrink-0"
                                />
                              ))}
                            </div>
                          )}
                          <div className="flex items-center justify-between gap-1.5 pt-1.5 border-t border-stone-100">
                            <div className="flex items-center gap-1.5 flex-wrap text-[10px] font-bold">
                              {item.eventPhotos && item.eventPhotos.length > 0 && (
                                <span className="px-1.5 py-0.5 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded">
                                  📸 사진 {item.eventPhotos.length}장
                                </span>
                              )}
                              {item.accountingItems && item.accountingItems.length > 0 && (
                                <span className="px-1.5 py-0.5 bg-amber-50 text-amber-900 border border-amber-200 rounded">
                                  💰 회계 {item.accountingItems.length}건
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {(item.rankings?.length || 0) > 0 && (
                                <button
                                  type="button"
                                  data-testid={`btn-chronicle-game-fee-${item.id}`}
                                  onClick={() =>
                                    setGameFeeModalCtx({
                                      club: managingClub,
                                      gameId: item.id,
                                      gameTitle: item.title,
                                      gameDate: item.heldAt || new Date().toISOString().slice(0, 10),
                                      playerNames: (item.rankings || []).map((r) => r.playerName),
                                      initialFeePerPlayer: item.gameFeeRecord?.feePerPlayer,
                                      initialPaidNames: item.gameFeeRecord?.paidPlayerNames,
                                    })
                                  }
                                  className="px-2.5 py-1.5 bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-300 rounded-lg text-[10.5px] font-black cursor-pointer transition"
                                >
                                  💰 참가비{item.gameFeeRecord ? ` (${item.gameFeeRecord.paidPlayerNames.length}명)` : ''}
                                </button>
                              )}
                              <button
                                type="button"
                                data-testid={`btn-open-chronicle-scoring-${item.id}`}
                                onClick={() => {
                                  setEditingChronicle(item);
                                  setQuickScoringClub(managingClub);
                                }}
                                className="px-3 py-1.5 bg-indigo-700 hover:bg-indigo-800 text-white rounded-lg text-[11px] font-black cursor-pointer shadow-2xs transition"
                              >
                                열기 ▶
                              </button>
                              <button
                                type="button"
                                data-testid={`btn-manage-chronicle-${item.id}`}
                                onClick={() =>
                                  setManagingChronicleCtx({
                                    club: managingClub,
                                    chronicle: item,
                                    initialTab: 'EDIT',
                                  })
                                }
                                className="px-3 py-1.5 bg-stone-900 hover:bg-emerald-800 text-white rounded-lg text-[11px] font-black cursor-pointer flex items-center gap-1 shadow-2xs transition"
                              >
                                <span>⚙️ 관리</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* 하단 버튼 바 (클럽 설정 + 닫기) */}
            <div className="p-3 border-t border-stone-200 flex items-center justify-between bg-stone-50">
              <button
                type="button"
                onClick={() => {
                  if (managingClub) {
                    const c = managingClub;
                    setClubSettingModal(c);
                  }
                }}
                className="px-3 py-2 bg-white hover:bg-stone-100 text-stone-700 border border-stone-300 font-bold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer transition active:scale-95 shadow-2xs"
                title={isJapanese ? 'クラブ設定および環境管理' : '클럽 설정 및 환경 관리'}
              >
                <Settings className="w-3.5 h-3.5 text-stone-600" />
                <span>{isJapanese ? '⚙️ クラブ設定' : '⚙️ 클럽 설정'}</span>
              </button>

              <button
                type="button"
                onClick={() => setManagingClub(null)}
                className="px-4 py-2 bg-stone-200 hover:bg-stone-300 text-stone-800 font-black rounded-xl text-xs cursor-pointer"
              >
                {isJapanese ? '閉じる' : '닫기'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 3-0-1: 회원 직책 임명 & 맞춤 직책 직접 수정 모달 (회원 명부 & 회원 관리 공용) */}
      {/* ========================================================================= */}
      {roleModalMember && (managingClub || selectedClubDetail) && (() => {
        const activeRoleClub = managingClub || selectedClubDetail!;
        return (
        <div className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fadeIn">
          <div className="bg-white rounded-3xl w-full max-w-sm shadow-2xl border border-stone-200 overflow-hidden flex flex-col my-auto max-h-[92vh]">
            {/* 헤더 */}
            <div className="bg-gradient-to-r from-emerald-800 via-teal-800 to-emerald-950 text-white p-4 flex items-center justify-between shadow-sm shrink-0">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center text-amber-300 text-base shrink-0">
                  🎖️
                </div>
                <div>
                  <h4 className="font-black text-sm text-white tracking-tight">
                    {isJapanese ? '役職任命および委任' : '직책 임명 및 위임'}
                  </h4>
                  <p className="text-[11px] text-emerald-200">
                    <strong className="text-amber-300 font-bold">{roleModalMember.memberName}</strong> {isJapanese ? '会員の役職設定' : '회원님 직책 설정'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setRoleModalMember(null);
                  setCustomRoleInput('');
                }}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 active:scale-95 flex items-center justify-center text-white text-xs font-bold transition shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-4 overflow-y-auto flex-1 text-xs">
              {/* 1. 기본 공식 직책 목록 (원터치 선택) */}
              <div className="space-y-2">
                <div className="text-[11px] font-black text-stone-700 flex items-center justify-between">
                  <span className="flex items-center gap-1">
                    <span>📋</span>
                    <span>{isJapanese ? '標準役職ワンタッチ選択' : '표준 직책 원터치 선택'}</span>
                  </span>
                  <span className="text-[10px] text-stone-400 font-medium">{isJapanese ? 'タップで即時任命' : '클릭 시 즉시 임명'}</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    {
                      role: 'PRESIDENT',
                      label: isJapanese ? '👑 会長' : '👑 회장',
                      desc: isJapanese ? 'クラブ統括代表' : '클럽 대표 · 명단/실록 관리',
                      style: 'bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-950 font-black',
                    },
                    {
                      role: 'MANAGER',
                      label: isJapanese ? '📋 総務' : '📋 총무',
                      desc: isJapanese ? '事務・会計統括' : '살림 총괄 · 명단/실록 관리',
                      style: 'bg-emerald-50 hover:bg-emerald-100 border-emerald-300 text-emerald-950 font-black',
                    },
                    {
                      role: 'ASSISTANT_MANAGER',
                      label: isJapanese ? '🛠️ 総務補助' : '🛠️ 총무 보조',
                      desc: isJapanese ? '複数任命可・運営補助' : '몇 명이든 복수 지정 · 살림/대회 보조',
                      style: 'bg-teal-50 hover:bg-teal-100 border-teal-300 text-teal-950 font-black col-span-2',
                    },
                    {
                      role: 'PRESIDENT_MANAGER',
                      label: isJapanese ? '👑 会長兼総務' : '👑 회장 겸 총무',
                      desc: isJapanese ? '代表・事務兼任' : '1인 대표·총무 겸직',
                      style: 'bg-gradient-to-r from-amber-100 to-emerald-50 hover:from-amber-200 border-amber-400 text-stone-950 font-black col-span-2',
                    },
                    {
                      role: 'VICE_PRESIDENT',
                      label: isJapanese ? '🥈 副会長' : '🥈 부회장',
                      desc: isJapanese ? '会長補佐' : '회장단 보좌',
                      style: 'bg-amber-50/60 hover:bg-amber-100 border-amber-200 text-amber-900 font-black',
                    },
                    {
                      role: 'AUDITOR',
                      label: isJapanese ? '⚖️ 監査' : '⚖️ 감사',
                      desc: isJapanese ? '会計・運営監査' : '회계·운영 감사',
                      style: 'bg-indigo-50 hover:bg-indigo-100 border-indigo-200 text-indigo-950 font-black',
                    },
                    {
                      role: 'DIRECTOR',
                      label: isJapanese ? '🏛️ 理事' : '🏛️ 이사',
                      desc: isJapanese ? '運営委員会委員' : '운영위원회 위원',
                      style: 'bg-sky-50 hover:bg-sky-100 border-sky-200 text-sky-950 font-black',
                    },
                    {
                      role: 'CAPTAIN',
                      label: isJapanese ? '🏆 競技委員長' : '🏆 경기위원장',
                      desc: isJapanese ? '大会組編成・ルール統括' : '대회 조편성·룰 총괄',
                      style: 'bg-orange-50 hover:bg-orange-100 border-orange-200 text-orange-950 font-black',
                    },
                  ].map((item) => (
                    <button
                      key={item.role}
                      type="button"
                      data-testid={`btn-assign-role-${item.role}`}
                      onClick={() =>
                        handleAssignRole(
                          activeRoleClub.id,
                          roleModalMember.memberId,
                          item.role,
                          undefined,
                          roleModalMember.memberName
                        )
                      }
                      className={`p-2.5 rounded-xl border text-left transition active:scale-95 cursor-pointer shadow-2xs ${item.style}`}
                    >
                      <div className="text-xs font-black">{item.label}</div>
                      <div className="text-[10px] text-stone-500 font-medium">{item.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* 1-2. 직책과 무관하게 총무 권한 부여/해제 (인원 무제한) */}
              {roleModalMember.currentRole !== 'PRESIDENT' && roleModalMember.currentRole !== 'MANAGER' && (
                <div className="p-3 rounded-2xl bg-teal-50/80 border border-teal-200 flex items-center justify-between gap-2.5">
                  <div className="min-w-0">
                    <div className="text-[11.5px] font-black text-teal-950 flex items-center gap-1">
                      <span>🔑</span>
                      <span>{isJapanese ? '総務権限付与 (クラブ管理)' : '총무 권한 부여 (클럽 관리)'}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid="btn-toggle-assistant-permission"
                    onClick={() =>
                      handleToggleAssistantPermission(
                        activeRoleClub.id,
                        roleModalMember.memberId,
                        roleModalMember.memberName,
                        !roleModalMember.hasAssistantManagerPermission
                      )
                    }
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-black transition active:scale-95 shrink-0 cursor-pointer border ${
                      roleModalMember.hasAssistantManagerPermission
                        ? 'bg-teal-700 text-white border-teal-800 shadow-xs'
                        : 'bg-white text-teal-900 border-teal-300 hover:bg-teal-100'
                    }`}
                  >
                    {roleModalMember.hasAssistantManagerPermission ? '허용 중 ON' : '권한 허용'}
                  </button>
                </div>
              )}

              {/* 2. 맞춤 직책 직접 입력 / 수정 */}
              <div className="space-y-2 pt-2 border-t border-stone-200">
                <div className="text-[11px] font-black text-stone-800 flex items-center justify-between">
                  <span className="flex items-center gap-1">
                    <span>✏️</span>
                    <span>{isJapanese ? '役職名 直接入力・編集' : '직책 이름 직접 입력 / 수정'}</span>
                  </span>
                  <span className="text-[10px] text-emerald-700 font-bold">{isJapanese ? 'カスタム役職' : '자유 맞춤 직책'}</span>
                </div>

                <div className="bg-stone-50 p-3 rounded-2xl border border-stone-200 space-y-2.5">
                  <p className="text-[10px] text-stone-600 font-medium leading-relaxed">
                    {isJapanese ? '筆頭副会長、女性副会長、顧問、指導部長などクラブ独自の役職名を自由に入力できます。' : '수석부회장, 여성부회장, 고문, 훈련부장 등 우리 클럽만의 직책명을 원하는 대로 직접 적을 수 있습니다.'}
                  </p>

                  <div className="flex flex-wrap gap-1.5">
                    {(isJapanese ? ['筆頭副会長', '女性副会長', '顧問', '指導部長', '広報理事', '競技部長'] : ['수석부회장', '여성부회장', '고문', '훈련부장', '홍보이사', '경기부장']).map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => setCustomRoleInput(tag)}
                        className="px-2 py-0.8 bg-white hover:bg-stone-100 text-stone-700 text-[10px] font-bold rounded-lg border border-stone-300 transition cursor-pointer active:scale-95"
                      >
                        +{tag}
                      </button>
                    ))}
                  </div>

                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={customRoleInput}
                      onChange={(e) => setCustomRoleInput(e.target.value)}
                      placeholder={isJapanese ? '役職名入力 (例: 筆頭副会長)' : '직책명 입력 (예: 수석부회장)'}
                      className="flex-1 px-3 py-2 text-xs font-bold border border-stone-300 rounded-xl bg-white focus:outline-hidden focus:border-emerald-600 focus:ring-1 focus:ring-emerald-500 text-stone-900"
                      maxLength={20}
                    />
                    <button
                      type="button"
                      disabled={!customRoleInput.trim()}
                      onClick={() => {
                        if (!customRoleInput.trim()) return;
                        handleAssignRole(
                          activeRoleClub.id,
                          roleModalMember.memberId,
                          'CUSTOM',
                          customRoleInput.trim(),
                          roleModalMember.memberName
                        );
                      }}
                      className={`px-3 py-2 rounded-xl text-xs font-black transition cursor-pointer shadow-xs shrink-0 ${
                        customRoleInput.trim()
                          ? 'bg-emerald-700 hover:bg-emerald-800 active:scale-95 text-white'
                          : 'bg-stone-200 text-stone-400 cursor-not-allowed'
                      }`}
                    >
                      {isJapanese ? '任命する' : '임명하기'}
                    </button>
                  </div>
                </div>
              </div>

              {/* 3. 일반 회원으로 초기화 및 닫기 */}
              <div className="pt-2 border-t border-stone-200 flex justify-between items-center gap-2">
                <button
                  type="button"
                  data-testid="btn-assign-role-MEMBER"
                  onClick={() =>
                    handleAssignRole(
                      activeRoleClub.id,
                      roleModalMember.memberId,
                      'MEMBER',
                      undefined,
                      roleModalMember.memberName
                    )
                  }
                  className="px-2.5 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold rounded-xl text-xs transition cursor-pointer active:scale-95 border border-stone-300 truncate"
                >
                  {isJapanese ? '👤 一般会員 (解除)' : '👤 일반 회원 (해제)'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRoleModalMember(null);
                    setCustomRoleInput('');
                  }}
                  className="px-4 py-2 bg-stone-200 hover:bg-stone-300 text-stone-800 font-bold rounded-xl text-xs transition cursor-pointer shrink-0"
                >
                  {isJapanese ? '閉じる' : '닫기'}
                </button>
              </div>
            </div>
          </div>
        </div>
        );
      })()}

      {/* ⚔️ 클럽 대항전(교류전) 공식 개설 모달 */}
      {clubMatchModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fadeIn">
          <div className="bg-white rounded-3xl w-full max-w-lg shadow-2xl border-2 border-purple-500 overflow-hidden flex flex-col max-h-[90vh]">
            <div className="bg-gradient-to-r from-purple-800 via-indigo-800 to-purple-900 text-white p-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-xl">⚔️</span>
                <div>
                  <h3 className="font-extrabold text-base leading-snug">
                    {isJapanese ? 'クラブ対抗戦(交流戦) 公式開設' : '클럽 대항전(교류전) 공식 개설'}
                  </h3>
                  <p className="text-[11px] text-purple-200">
                    {clubMatchModal.name} · {isJapanese ? '代表選手団選抜' : '대표 선수단 선발'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setClubMatchModal(null)}
                className="text-stone-300 hover:text-white p-1 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 space-y-3.5 overflow-y-auto text-xs">
              <div className="space-y-1.5">
                <label className="text-xs font-black text-stone-800 flex items-center gap-1">
                  <span>{isJapanese ? '🎯 対抗戦の相手クラブ指定' : '🎯 대항전 상대 클럽 지정'}</span>
                </label>
                <select
                  value={matchOpponentClubId}
                  onChange={(e) => setMatchOpponentClubId(e.target.value)}
                  className="w-full p-2.5 bg-stone-50 border border-stone-300 rounded-xl text-xs font-black focus:ring-2 focus:ring-purple-500 focus:outline-none"
                >
                  <option value="OPEN">{isJapanese ? '🌐 全国オープンチャレンジ (どのクラブでも挑戦受諾可能)' : '🌐 전국 공개 챌린지 (어느 클럽이든 도전 수락 가능)'}</option>
                  {clubs
                    .filter((c) => c.id !== clubMatchModal.id)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        ⚔️ [{c.region}] {c.name} ({isJapanese ? `会員 ${c.memberCount}名` : `회원 ${c.memberCount}명`})
                      </option>
                    ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between items-center text-xs font-black text-stone-800">
                  <span>{isJapanese ? '👥 1クラブあたりの出場定員' : '👥 클럽당 출전 엔트리 정원'}</span>
                  <span className="text-purple-700">{matchPlayerQuota}{isJapanese ? '名' : '명'} ({isJapanese ? `計 ${matchPlayerQuota * 2}名マッチ` : `총 ${matchPlayerQuota * 2}명 매치`})</span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {[8, 12, 16, 20].map((q) => (
                    <button
                      key={q}
                      type="button"
                      data-testid={`btn-match-quota-${q}`}
                      onClick={() => {
                        setMatchPlayerQuota(q);
                        setMatchSelectedMemberIds((prev) => prev.slice(0, q));
                      }}
                      className={`py-2 rounded-xl text-xs font-black border transition cursor-pointer active:scale-95 ${
                        matchPlayerQuota === q
                          ? 'bg-purple-700 text-white border-purple-800 shadow-xs'
                          : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                      }`}
                    >
                      {q}{isJapanese ? '名' : '명'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5 pt-1">
                <div className="flex justify-between items-center gap-2 text-xs font-black text-stone-800">
                  <span data-testid="label-match-selected-count" className="truncate">
                    {isJapanese
                      ? `📋 代表出場選手の選択 (${matchSelectedMemberIds.length}/${matchPlayerQuota}名)`
                      : `📋 대표 출전 선수 선택 (${matchSelectedMemberIds.length}/${matchPlayerQuota}명)`}
                  </span>
                  <button
                    type="button"
                    data-testid="btn-match-toggle-all"
                    onClick={() => {
                      const allIds = clubMatchModal.members.map((m) => m.id);
                      setMatchSelectedMemberIds(
                        matchSelectedMemberIds.length > 0 ? [] : allIds.slice(0, matchPlayerQuota)
                      );
                    }}
                    className="text-[11px] text-purple-700 hover:underline font-bold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {matchSelectedMemberIds.length > 0 ? (isJapanese ? '全解除' : '전체 해제') : (isJapanese ? '定員一括選択' : '정원 일괄 선택')}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5 max-h-[35vh] overflow-y-auto p-1 bg-stone-50 rounded-2xl border border-stone-200">
                  {clubMatchModal.members.map((m) => {
                    const isSelected = matchSelectedMemberIds.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          if (isSelected) {
                            setMatchSelectedMemberIds(matchSelectedMemberIds.filter((id) => id !== m.id));
                          } else {
                            if (matchSelectedMemberIds.length >= matchPlayerQuota) {
                              showToast(isJapanese ? `⚠️ 定員(${matchPlayerQuota}名)を超えることはできません。` : `⚠️ 엔트리 정원(${matchPlayerQuota}명)을 초과할 수 없습니다.`);
                              return;
                            }
                            setMatchSelectedMemberIds([...matchSelectedMemberIds, m.id]);
                          }
                        }}
                        className={`p-2 rounded-xl border text-xs font-bold flex items-center justify-between transition cursor-pointer text-left ${
                          isSelected
                            ? 'bg-purple-100 border-purple-500 text-purple-950 shadow-2xs'
                            : 'bg-white border-stone-200 text-stone-700 hover:border-purple-200'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`w-4 h-4 rounded-md flex items-center justify-center text-[10px] font-black shrink-0 ${
                              isSelected
                                ? 'bg-purple-700 text-white'
                                : 'border border-stone-300 bg-stone-50'
                            }`}
                          >
                            {isSelected ? '✓' : ''}
                          </span>
                          <span className="font-black truncate">{m.name}</span>
                          {m.role === 'PRESIDENT' ? (
                            <span className="text-[9px] bg-amber-100 text-amber-900 font-bold px-1 rounded shrink-0">{isJapanese ? '会長' : '회장'}</span>
                          ) : m.role === 'MANAGER' ? (
                            <span className="text-[9px] bg-emerald-100 text-emerald-900 font-bold px-1 rounded shrink-0">{isJapanese ? '総務' : '총무'}</span>
                          ) : null}
                        </div>
                        <span className="text-[10px] text-stone-400 font-medium shrink-0">
                          {isSelected ? (isJapanese ? '選抜済' : '선발됨') : (isJapanese ? '選択' : '선택')}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  handleCreateClubMatchSubmit(clubMatchModal);
                  setClubMatchModal(null);
                }}
                className="w-full py-3 bg-gradient-to-r from-purple-700 via-indigo-700 to-purple-800 hover:from-purple-600 hover:to-indigo-600 active:scale-98 text-white font-black text-xs sm:text-sm rounded-xl shadow-md transition flex items-center justify-center gap-2 cursor-pointer border border-purple-500 mt-2"
              >
                <Swords className="w-4 h-4 text-yellow-300" />
                <span>{isJapanese ? `対抗戦公式開設＆選手団${matchSelectedMemberIds.length}名確定 🚀` : `대항전 공식 개설 및 선수단 ${matchSelectedMemberIds.length}명 확정 🚀`}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 3: 일반 회원용 클럽 상세 및 회원 명부 모달 */}
      {/* ========================================================================= */}
      {selectedClubDetail && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl border border-stone-200 overflow-hidden">
            <div className="bg-gradient-to-r from-emerald-800 to-emerald-950 text-white p-4 flex items-center justify-between">
              <div>
                <h3 className="font-extrabold text-base">{selectedClubDetail.name}</h3>
                <p className="text-[11px] text-emerald-200">
                  📍 {selectedClubDetail.homeCourseName} ({selectedClubDetail.region})
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const c = selectedClubDetail;
                    setSelectedClubDetail(null);
                    setClubSettingModal(c);
                  }}
                  className="p-1.5 rounded-xl bg-emerald-900/60 hover:bg-emerald-900 text-emerald-200 hover:text-white transition cursor-pointer border border-emerald-700/50"
                  title={isJapanese ? 'クラブ設定および退会管理' : '클럽 설정 및 탈퇴 관리'}
                >
                  <Settings className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedClubDetail(null)}
                  className="text-stone-300 hover:text-white p-1 rounded-lg cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* 탭 바: 회원 명부 전용 모드일 때는 단일 헤더, 연대기/명예의 전당에서는 [🏆 대회 실록] vs [👑 명예의 전당] 2탭 */}
            {clubDetailTab === 'MEMBERS' ? (
              <div className="px-4 py-2.5 bg-stone-100 border-b border-stone-200 flex items-center justify-between text-xs font-black text-emerald-950">
                <span className="flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-emerald-700" />
                  <span>{isJapanese ? '所属会員名簿' : '소속 회원 명부'}</span>
                </span>
                <span className="bg-emerald-100 text-emerald-800 text-[11px] font-black px-2 py-0.5 rounded-full">
                  {selectedClubDetail.members.length}{isJapanese ? '名' : '명'}
                </span>
              </div>
            ) : (
              <div
                data-testid="club-chronicle-2tab-bar"
                className="grid grid-cols-2 p-1.5 bg-stone-100 border-b border-stone-200 gap-1.5 text-xs font-black"
              >
                <button
                  type="button"
                  data-testid="tab-club-chronicle"
                  onClick={() => setClubDetailTab('CHRONICLE')}
                  className={`py-2.5 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer ${
                    clubDetailTab === 'CHRONICLE'
                      ? 'bg-emerald-700 text-white shadow-xs border border-emerald-800'
                      : 'bg-white text-stone-700 border border-stone-200 hover:text-stone-950'
                  }`}
                >
                  <Trophy className="w-3.5 h-3.5 text-amber-300" />
                  <span>{isJapanese ? '大会実録' : '대회 실록'}</span>
                  <span
                    className={`text-[10px] font-black px-1.5 py-0.2 rounded-full ${
                      clubDetailTab === 'CHRONICLE'
                        ? 'bg-emerald-800 text-emerald-100'
                        : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {ClubStorage.getClubChronicles(selectedClubDetail.id).length}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="tab-club-hall-of-fame"
                  onClick={() => setClubDetailTab('HALL_OF_FAME')}
                  className={`py-2.5 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer ${
                    clubDetailTab === 'HALL_OF_FAME'
                      ? 'bg-gradient-to-r from-amber-400 to-yellow-400 text-stone-950 shadow-xs border border-amber-300'
                      : 'bg-white text-stone-700 border border-stone-200 hover:text-stone-950'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-700" />
                  <span>{isJapanese ? '名誉の殿堂' : '명예의 전당'}</span>
                </button>
              </div>
            )}

            <div className="p-4 space-y-3 max-h-[70vh] overflow-y-auto text-xs">
              {/* 탭 1: 소속 회원 명부 (상단 불필요 박스 완전 제거 · 회장 ➔ 총무 ➔ 회원 직책순 자동 정렬 · 회장/총무 즉시 관리 지원) */}
              {clubDetailTab === 'MEMBERS' && (() => {
                const canManageHere = isClubExecutive(selectedClubDetail);
                const sortedDetailMembers = [...(selectedClubDetail.members || [])];
                const existingCleanSet = new Set(
                  sortedDetailMembers.map((m) => m.name.replace(/\(본인\)/g, '').trim()).filter(Boolean)
                );
                const unsyncedChroniclePlayersCount = (() => {
                  if (!canManageHere) return 0;
                  const chrs = ClubStorage.getClubChronicles(selectedClubDetail.id);
                  const missing = new Set<string>();
                  chrs.forEach((chr) => {
                    (chr.rankings || []).forEach((r) => {
                      if (r.isGuest) return;
                      const cn = (r.playerName || '').replace(/\(본인\)/g, '').trim();
                      if (cn && cn.length >= 2 && !existingCleanSet.has(cn)) {
                        missing.add(cn);
                      }
                    });
                  });
                  return missing.size;
                })();

                const detailActivePeriod = selectedClubDetail.activeDuesPeriod || 'ANNUAL';
                const detailSelectablePeriods = getSelectableDuesPeriods(selectedClubDetail);
                let detailPaidCount = 0;
                let detailPaidSum = 0;
                sortedDetailMembers.forEach((m) => {
                  const st = ClubStorage.getMemberDuesForPeriod(selectedClubDetail, m, detailActivePeriod);
                  if (st.paid) {
                    detailPaidCount += 1;
                    detailPaidSum += Math.max(0, st.amount);
                  }
                });

                return (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h4 data-testid="detail-members-heading" className="font-black text-stone-900">
                      {isJapanese ? `所属会員名簿 (${sortedDetailMembers.length}名)` : `소속 회원 명부 (${sortedDetailMembers.length}명)`}
                    </h4>
                    {canManageHere && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        {unsyncedChroniclePlayersCount > 0 && (
                          <button
                            type="button"
                            data-testid="btn-detail-sync-chronicle-members"
                            onClick={() => {
                              const res = ClubStorage.syncMembersFromChronicles(selectedClubDetail.id);
                              if (res.club) {
                                setSelectedClubDetail({ ...res.club });
                                refreshAllData();
                                showToast(
                                  res.addedCount > 0
                                    ? `✅ 대회 실록 참가자 ${res.addedCount}명이 회원 명부에 반영되었습니다!`
                                    : '모든 실록 참가자가 이미 회원 명부에 등록되어 있습니다.'
                                );
                              }
                            }}
                            className="px-2.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 font-black text-[11px] cursor-pointer shadow-2xs transition active:scale-95"
                          >
                            📥 실록 명단 반영 (+{unsyncedChroniclePlayersCount})
                          </button>
                        )}
                        <button
                          type="button"
                          data-testid="btn-detail-open-add-member"
                          onClick={() => {
                            setDetailNewMemberName('');
                            setDetailNewMemberGender('M');
                            setDetailNewMemberSenior(false);
                            setDetailNewMemberRole('MEMBER');
                            setDetailAddMemberModalOpen(true);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-black text-[11px] cursor-pointer shadow-2xs transition active:scale-95"
                        >
                          + 회원 추가
                        </button>
                      </div>
                    )}
                  </div>

                  {canManageHere && (
                    <div
                      data-testid="detail-members-dues-summary-bar"
                      className="flex items-center justify-between gap-1.5 px-2.5 py-2 bg-amber-50/80 border border-amber-200 rounded-xl text-[11px]"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-black text-amber-950 shrink-0">💰 회비:</span>
                        <select
                          data-testid="select-detail-dues-period"
                          value={detailActivePeriod}
                          onChange={(e) => handleChangeClubActiveDuesPeriod(selectedClubDetail.id, e.target.value)}
                          className="px-2 py-1 bg-white border border-amber-300 rounded-lg font-black text-stone-900 text-[11px] focus:outline-none focus:border-emerald-600 cursor-pointer max-w-[145px]"
                        >
                          {detailSelectablePeriods.map((pk) => (
                            <option key={pk} value={pk}>
                              {ClubStorage.formatDuesPeriodLabel(pk)}
                            </option>
                          ))}
                        </select>
                      </div>
                      <button
                        type="button"
                        data-testid="btn-detail-jump-accounting"
                        onClick={() => {
                          const latest = ClubStorage.getClubById(selectedClubDetail.id) || selectedClubDetail;
                          setSelectedClubDetail(null);
                          setManagingClub({ ...latest });
                          setManagingClubTab('DUES');
                        }}
                        className="px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-black text-[10.5px] cursor-pointer transition shrink-0 shadow-2xs"
                      >
                        {sortedDetailMembers.length}명 중 {detailPaidCount}명 납입 · {detailPaidSum.toLocaleString()}원 (회계 ❯)
                      </button>
                    </div>
                  )}

                  <div data-testid="detail-members-sorted-list" className="space-y-1.5">
                    {sortedDetailMembers.map((m, idx) => {
                      const roleBadge = getRoleBadge(m.role, m.customRoleName);
                      const cleanMName = m.name.replace(/\(본인\)/g, '').trim();
                      const isTopExec =
                        m.role === 'PRESIDENT' ||
                        m.role === 'MANAGER' ||
                        Boolean(m.customRoleName?.includes('회장') || m.customRoleName?.includes('총무'));
                      const isSen = isSeniorPlayer(m, memberSeniorAgeThreshold);
                      const hasPhone = ClubStorage.isMemberPhoneConfirmed(m);

                      return (
                        <div
                          key={m.id || idx}
                          data-testid={`detail-member-row-${idx}`}
                          className={`px-3 py-2.5 rounded-2xl border space-y-1.5 font-bold text-stone-800 ${
                            isTopExec
                              ? 'bg-amber-50/35 border-amber-200'
                              : 'bg-white border-stone-200'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                              <span
                                className={`w-5 h-5 rounded-full text-[10px] flex items-center justify-center font-black shrink-0 ${
                                  isTopExec
                                    ? 'bg-amber-400 text-stone-950'
                                    : 'bg-emerald-100 text-emerald-800'
                                }`}
                              >
                                {idx + 1}
                              </span>
                              {canManageHere ? (
                                <button
                                  type="button"
                                  data-testid={`btn-detail-edit-name-${cleanMName}`}
                                  onClick={() =>
                                    setMemberQuickFieldModal({
                                      clubId: selectedClubDetail.id,
                                      memberId: m.id,
                                      memberName: cleanMName,
                                      phone: hasPhone ? m.phone || '' : '',
                                      birthDate: m.birthDate || '',
                                      focus: 'NAME',
                                    })
                                  }
                                  className="truncate text-sm font-black text-stone-900 hover:text-emerald-800 inline-flex items-center gap-0.5 cursor-pointer"
                                  title="이름 수정"
                                >
                                  <span className="truncate">{m.name}</span>
                                  <span className="text-[10px] text-stone-400 font-normal shrink-0">✏️</span>
                                </button>
                              ) : (
                                <span className="truncate text-sm font-black text-stone-900">{m.name}</span>
                              )}

                              {canManageHere ? (
                                <>
                                  <button
                                    type="button"
                                    data-testid={`btn-detail-role-${cleanMName}`}
                                    onClick={() => {
                                      setCustomRoleInput(m.customRoleName || '');
                                      setRoleModalMember({
                                        memberId: m.id,
                                        memberName: m.name,
                                        currentRole: m.role,
                                        customRoleName: m.customRoleName,
                                        hasAssistantManagerPermission: Boolean(m.hasAssistantManagerPermission),
                                      });
                                    }}
                                    className={`text-[10.5px] px-2 py-0.5 rounded-lg font-black cursor-pointer transition active:scale-95 shrink-0 ${roleBadge.style}`}
                                    title="직책 변경"
                                  >
                                    {roleBadge.text} ▾
                                  </button>
                                  {m.hasAssistantManagerPermission &&
                                    m.role !== 'MANAGER' &&
                                    m.role !== 'PRESIDENT' &&
                                    m.role !== 'ASSISTANT_MANAGER' && (
                                      <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-teal-50 text-teal-800 border border-teal-300 font-black shrink-0">
                                        🔑 총무권한
                                      </span>
                                    )}
                                  <button
                                    type="button"
                                    data-testid={`btn-detail-gender-${cleanMName}`}
                                    onClick={() => {
                                      const nextG = m.gender === 'F' ? 'M' : 'F';
                                      const upd = ClubStorage.updateMemberProfile(selectedClubDetail.id, m.id, {
                                        gender: nextG,
                                      });
                                      if (upd) {
                                        setSelectedClubDetail({ ...upd });
                                        refreshAllData();
                                      }
                                    }}
                                    className={`text-[10px] px-1.5 py-0.5 rounded-md font-black border cursor-pointer shrink-0 ${
                                      m.gender === 'F'
                                        ? 'bg-pink-50 text-pink-700 border-pink-200'
                                        : 'bg-blue-50 text-blue-700 border-blue-200'
                                    }`}
                                  >
                                    {m.gender === 'F' ? '여' : '남'}
                                  </button>
                                  <button
                                    type="button"
                                    data-testid={`btn-detail-senior-${cleanMName}`}
                                    onClick={() => {
                                      const upd = ClubStorage.updateMemberProfile(selectedClubDetail.id, m.id, {
                                        isSeniorOverride: !isSen,
                                      });
                                      if (upd) {
                                        setSelectedClubDetail({ ...upd });
                                        refreshAllData();
                                      }
                                    }}
                                    className={`text-[10px] px-1.5 py-0.5 rounded-md font-black border cursor-pointer shrink-0 transition ${
                                      isSen
                                        ? 'bg-amber-400 text-stone-950 border-amber-500 shadow-2xs'
                                        : 'bg-stone-50 text-stone-600 border-stone-300 hover:bg-stone-100'
                                    }`}
                                  >
                                    {isSen ? '시니어' : '일반부'}
                                  </button>
                                </>
                              ) : (
                                <>
                                  <span className={`text-[10px] px-2 py-0.5 rounded-lg font-black ${roleBadge.style}`}>
                                    {roleBadge.text}
                                  </span>
                                  {m.hasAssistantManagerPermission &&
                                    m.role !== 'MANAGER' &&
                                    m.role !== 'PRESIDENT' &&
                                    m.role !== 'ASSISTANT_MANAGER' && (
                                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-300 font-black">
                                        🔑 총무권한
                                      </span>
                                    )}
                                  {m.gender === 'F' && (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-pink-50 text-pink-700 border border-pink-200 font-black">
                                      여
                                    </span>
                                  )}
                                  {isSen && (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-950 border border-amber-300 font-black">
                                      시니어
                                    </span>
                                  )}
                                </>
                              )}
                            </div>

                            {canManageHere && (
                              <button
                                type="button"
                                data-testid={`btn-detail-manage-${cleanMName}`}
                                onClick={() => {
                                  const mDues = ClubStorage.getMemberDuesForPeriod(selectedClubDetail, m, detailActivePeriod);
                                  setMemberManageModal({
                                    clubId: selectedClubDetail.id,
                                    clubName: selectedClubDetail.name,
                                    memberId: m.id,
                                    originalName: m.name,
                                    memberName: cleanMName || m.name,
                                    phone: hasPhone ? m.phone || '' : '',
                                    birthDate: m.birthDate || '',
                                    gender: m.gender === 'F' ? 'F' : 'M',
                                    isSenior: Boolean(isSen),
                                    role: m.customRoleName === '회장 겸 총무' ? 'PRESIDENT_MANAGER' : (m.role || 'MEMBER'),
                                    customRoleName: m.customRoleName === '회장 겸 총무' ? '' : (m.customRoleName || ''),
                                    hasActingManagerPermission: Boolean(
                                      m.hasAssistantManagerPermission || m.role === 'ASSISTANT_MANAGER'
                                    ),
                                    canRemove: sortedDetailMembers.length > 1,
                                    duesPeriodKey: detailActivePeriod,
                                    duesPaid: mDues.paid,
                                    duesAmount: String(mDues.amount),
                                    duesDraft: buildMemberDuesDraft(selectedClubDetail, m),
                                  });
                                }}
                                className="px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-emerald-700 text-stone-700 hover:text-white border border-stone-300 hover:border-emerald-700 text-[10.5px] font-black cursor-pointer transition shrink-0 shadow-2xs"
                                title="회원 정보 일괄 수정 · 탈퇴/삭제 관리"
                              >
                                ⚙️ 관리
                              </button>
                            )}
                          </div>

                          {canManageHere && (
                            <div className="flex items-center gap-2 pl-6 text-[11px] flex-wrap">
                              <button
                                type="button"
                                onClick={() =>
                                  setMemberQuickFieldModal({
                                    clubId: selectedClubDetail.id,
                                    memberId: m.id,
                                    memberName: m.name,
                                    phone: hasPhone ? m.phone || '' : '',
                                    birthDate: m.birthDate || '',
                                    focus: 'PHONE',
                                  })
                                }
                                className={`px-2 py-0.5 rounded-lg border font-bold cursor-pointer transition ${
                                  hasPhone
                                    ? 'bg-stone-50 text-stone-700 border-stone-200 hover:border-emerald-400'
                                    : 'bg-stone-50 text-stone-400 border-dashed border-stone-300 hover:text-emerald-800 hover:border-emerald-400'
                                }`}
                              >
                                📞 {hasPhone ? m.phone : '전화번호'}
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  setMemberQuickFieldModal({
                                    clubId: selectedClubDetail.id,
                                    memberId: m.id,
                                    memberName: m.name,
                                    phone: hasPhone ? m.phone || '' : '',
                                    birthDate: m.birthDate || '',
                                    focus: 'BIRTH',
                                  })
                                }
                                className={`px-2 py-0.5 rounded-lg border font-bold cursor-pointer transition ${
                                  m.birthDate
                                    ? 'bg-stone-50 text-stone-700 border-stone-200 hover:border-emerald-400'
                                    : 'bg-stone-50 text-stone-400 border-dashed border-stone-300 hover:text-emerald-800 hover:border-emerald-400'
                                }`}
                              >
                                🎂 {m.birthDate || '생년월일'}
                              </button>

                              {(() => {
                                const overallDues = ClubStorage.getMemberOverallDuesStatus(selectedClubDetail, m);
                                return (
                                  <button
                                    type="button"
                                    data-testid={`btn-detail-quick-dues-${cleanMName}`}
                                    onClick={() =>
                                      openMemberDuesPopup(selectedClubDetail, m, detailActivePeriod, overallDues.firstUnpaidTab)
                                    }
                                    className={`px-2 py-0.5 rounded-lg border font-black cursor-pointer transition ${
                                      !overallDues.hasRequiredDues
                                        ? 'bg-stone-50 text-stone-600 border-stone-200 hover:bg-stone-100'
                                        : overallDues.allPaid
                                        ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                                        : 'bg-rose-50/70 text-rose-700 border-dashed border-rose-300 hover:bg-rose-100'
                                    }`}
                                  >
                                    {overallDues.badgeText}
                                  </button>
                                );
                              })()}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
                );
              })()}

              {/* 탭 2: 👑 클럽 명예의 전당 (4대 왕좌 + 평균 타수·참여율·우승·티어 4종 랭킹) */}
              {clubDetailTab === 'HALL_OF_FAME' && (() => {
                const rawChroniclesForHof = ClubStorage.getClubChronicles(selectedClubDetail.id);
                const diamondRankingsForHof = ClubStorage.getClubDiamondRankings(selectedClubDetail.id);
                const hofSummary = buildClubHallOfFameSummary({
                  chronicles: rawChroniclesForHof,
                  members: selectedClubDetail.members || [],
                  diamondRankings: diamondRankingsForHof,
                  periodFilter: hofPeriodFilter,
                  genderFilter: hofGenderFilter,
                });
                const activeList = hofSummary.lists[hofSortMode] || [];

                const sortTabs: Array<{ id: HallOfFameSortMode; label: string; labelJa: string }> = [
                  { id: 'AVG_SCORE', label: '🎯 평균 타수순', labelJa: '🎯 平均打数' },
                  { id: 'ATTENDANCE', label: '🔥 대회 참여순', labelJa: '🔥 参加回数' },
                  { id: 'WINS', label: '🏆 우승·입상순', labelJa: '🏆 優勝・入賞' },
                  { id: 'TIER', label: '💎 티어 랭킹', labelJa: '💎 ティア順位' },
                ];

                return (
                  <div data-testid="club-hall-of-fame-panel" className="space-y-3">
                    {/* ① 우리 클럽 4대 왕좌 요약 카드 */}
                    <div className="bg-gradient-to-br from-amber-50 via-yellow-50 to-amber-100/80 p-3 rounded-2xl border border-amber-300 space-y-2 shadow-2xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 font-black text-xs text-amber-950">
                          <Sparkles className="w-4 h-4 text-amber-700" />
                          <span>{isJapanese ? '👑 クラブ4大タイトル' : '👑 우리 클럽 4대 왕좌'}</span>
                        </span>
                        <span className="text-[10px] font-bold text-amber-800">
                          {isJapanese
                            ? `集計対象 ${hofSummary.totalValidTournaments}大会`
                            : `중복 제외 ${hofSummary.totalValidTournaments}개 대회 집계`}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setHofSortMode('AVG_SCORE')}
                          className={`p-2 rounded-xl border text-left transition cursor-pointer ${
                            hofSortMode === 'AVG_SCORE'
                              ? 'bg-white border-emerald-500 ring-1 ring-emerald-400 shadow-2xs'
                              : 'bg-white/80 border-amber-200 hover:bg-white'
                          }`}
                        >
                          <div className="text-[10px] font-bold text-stone-500">🎯 평균 타수 1위</div>
                          <div className="text-xs font-black text-stone-900 truncate mt-0.5">
                            {hofSummary.crowns.avgKing ? hofSummary.crowns.avgKing.memberName : '집계 대기'}
                          </div>
                          <div className="text-[10.5px] font-black text-emerald-700 truncate">
                            {hofSummary.crowns.avgKing && hofSummary.crowns.avgKing.avgScore18 !== null
                              ? `평균 ${hofSummary.crowns.avgKing.avgScore18.toFixed(1)}타`
                              : '기록 없음'}
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => setHofSortMode('ATTENDANCE')}
                          className={`p-2 rounded-xl border text-left transition cursor-pointer ${
                            hofSortMode === 'ATTENDANCE'
                              ? 'bg-white border-orange-500 ring-1 ring-orange-400 shadow-2xs'
                              : 'bg-white/80 border-amber-200 hover:bg-white'
                          }`}
                        >
                          <div className="text-[10px] font-bold text-stone-500">🔥 최다 참여왕</div>
                          <div className="text-xs font-black text-stone-900 truncate mt-0.5">
                            {hofSummary.crowns.attendanceKing ? hofSummary.crowns.attendanceKing.memberName : '집계 대기'}
                          </div>
                          <div className="text-[10.5px] font-black text-orange-700 truncate">
                            {hofSummary.crowns.attendanceKing
                              ? `${hofSummary.crowns.attendanceKing.appearances}회 (${hofSummary.crowns.attendanceKing.attendanceRate}%)`
                              : '기록 없음'}
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => setHofSortMode('WINS')}
                          className={`p-2 rounded-xl border text-left transition cursor-pointer ${
                            hofSortMode === 'WINS'
                              ? 'bg-white border-amber-500 ring-1 ring-amber-400 shadow-2xs'
                              : 'bg-white/80 border-amber-200 hover:bg-white'
                          }`}
                        >
                          <div className="text-[10px] font-bold text-stone-500">🏆 최다 우승왕</div>
                          <div className="text-xs font-black text-stone-900 truncate mt-0.5">
                            {hofSummary.crowns.winKing ? hofSummary.crowns.winKing.memberName : '집계 대기'}
                          </div>
                          <div className="text-[10.5px] font-black text-amber-700 truncate">
                            {hofSummary.crowns.winKing
                              ? `🥇 ${hofSummary.crowns.winKing.winCount}회 · 입상 ${hofSummary.crowns.winKing.podiumCount}회`
                              : '기록 없음'}
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => setHofSortMode('TIER')}
                          className={`p-2 rounded-xl border text-left transition cursor-pointer ${
                            hofSortMode === 'TIER'
                              ? 'bg-white border-purple-500 ring-1 ring-purple-400 shadow-2xs'
                              : 'bg-white/80 border-amber-200 hover:bg-white'
                          }`}
                        >
                          <div className="text-[10px] font-bold text-stone-500">💎 완주 티어 1위</div>
                          <div className="text-xs font-black text-stone-900 truncate mt-0.5">
                            {hofSummary.crowns.tierKing ? hofSummary.crowns.tierKing.memberName : '집계 대기'}
                          </div>
                          <div className="text-[10.5px] font-black text-purple-700 truncate">
                            {hofSummary.crowns.tierKing
                              ? `${hofSummary.crowns.tierKing.totalCompleted9Holes}회 완주`
                              : '기록 없음'}
                          </div>
                        </button>
                      </div>
                    </div>

                    {/* ② 4종 랭킹 선택 + 기간/성별 필터 */}
                    <div className="space-y-2">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                        {sortTabs.map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            data-testid={`btn-hof-sort-${st.id}`}
                            onClick={() => setHofSortMode(st.id)}
                            className={`py-2 px-2 rounded-xl text-[11px] font-black border cursor-pointer transition ${
                              hofSortMode === st.id
                                ? 'bg-stone-900 text-amber-300 border-stone-900 shadow-xs'
                                : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'
                            }`}
                          >
                            {isJapanese ? st.labelJa : st.label}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1">
                          {(['ALL', 'THIS_YEAR'] as HallOfFamePeriodFilter[]).map((pf) => (
                            <button
                              key={pf}
                              type="button"
                              onClick={() => setHofPeriodFilter(pf)}
                              className={`px-2.5 py-1 rounded-lg text-[10.5px] font-black border cursor-pointer ${
                                hofPeriodFilter === pf
                                  ? 'bg-emerald-700 text-white border-emerald-700'
                                  : 'bg-stone-100 text-stone-600 border-stone-200'
                              }`}
                            >
                              {pf === 'ALL' ? '전체 기간' : `${new Date().getFullYear()}년 올해`}
                            </button>
                          ))}
                        </div>
                        <div className="flex items-center gap-1">
                          {(['ALL', 'M', 'F'] as HallOfFameGenderFilter[]).map((gf) => (
                            <button
                              key={gf}
                              type="button"
                              onClick={() => setHofGenderFilter(gf)}
                              className={`px-2.5 py-1 rounded-lg text-[10.5px] font-black border cursor-pointer ${
                                hofGenderFilter === gf
                                  ? 'bg-indigo-700 text-white border-indigo-700'
                                  : 'bg-stone-100 text-stone-600 border-stone-200'
                              }`}
                            >
                              {gf === 'ALL' ? '전체' : gf === 'M' ? '남자부' : '여자부'}
                            </button>
                          ))}
                        </div>
                      </div>

                      {hofSortMode === 'AVG_SCORE' && hofSummary.minAppearancesForAvg >= 2 && (
                        <div className="text-[10.5px] font-bold text-stone-500 px-1">
                          ※ 18홀 환산 기준 · {hofSummary.minAppearancesForAvg}회 이상 출전 정회원 정규 순위 (1회 출전은 참고 표시)
                        </div>
                      )}
                    </div>

                    {/* ③ 선택된 부문 순위 리스트 */}
                    {activeList.length === 0 ? (
                      <div className="text-center py-8 bg-stone-50 rounded-2xl border border-dashed border-stone-300 text-stone-500 font-bold text-xs space-y-1">
                        <div>아직 해당 부문의 집계 기록이 없습니다.</div>
                        <div className="text-[10.5px] text-stone-400">
                          대회 실록이 쌓이면 평균 타수·참여율·우승 순위가 자동으로 집계됩니다.
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {(() => {
                          let qualifiedRankCounter = 0;
                          return activeList.map((st, idx) => {
                            const isUnqualifiedAvg =
                              hofSortMode === 'AVG_SCORE' && !st.isQualifiedForAvg;
                            if (!isUnqualifiedAvg) {
                              qualifiedRankCounter += 1;
                            }
                            const displayRank = isUnqualifiedAvg ? null : qualifiedRankCounter;
                            const isTop3 = displayRank !== null && displayRank <= 3;
                            const medalBadge =
                              displayRank === null
                                ? '참고'
                                : displayRank === 1
                                ? '🥇 1위'
                                : displayRank === 2
                                ? '🥈 2위'
                                : displayRank === 3
                                ? '🥉 3위'
                                : `${displayRank}위`;

                            return (
                              <div
                                key={`${st.memberId}_${idx}`}
                                className={`p-3 rounded-2xl border flex items-center justify-between gap-2.5 transition ${
                                  isTop3
                                    ? 'bg-gradient-to-r from-amber-50/80 via-white to-amber-50/40 border-amber-300 shadow-2xs'
                                    : isUnqualifiedAvg
                                    ? 'bg-stone-50/80 border-stone-200 opacity-85'
                                    : 'bg-white border-stone-200 shadow-2xs'
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <span
                                    className={`text-xs font-black px-2 py-1 rounded-xl shrink-0 ${
                                      displayRank === 1
                                        ? 'bg-amber-400 text-stone-950'
                                        : displayRank === 2
                                        ? 'bg-stone-300 text-stone-900'
                                        : displayRank === 3
                                        ? 'bg-amber-700 text-white'
                                        : 'bg-stone-100 text-stone-600'
                                    }`}
                                  >
                                    {medalBadge}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 flex-wrap font-black text-xs text-stone-900">
                                      <span className="truncate">{st.memberName}</span>
                                      {st.customRoleName ? (
                                        <span className="text-[9px] bg-purple-100 text-purple-800 px-1.5 py-0.2 rounded-full font-bold">
                                          {st.customRoleName}
                                        </span>
                                      ) : st.role === 'PRESIDENT' ? (
                                        <span className="text-[9px] bg-amber-100 text-amber-800 px-1.5 py-0.2 rounded-full font-bold">
                                          👑 회장
                                        </span>
                                      ) : st.role === 'MANAGER' ? (
                                        <span className="text-[9px] bg-blue-100 text-blue-800 px-1.5 py-0.2 rounded-full font-bold">
                                          📋 총무
                                        </span>
                                      ) : null}
                                      {st.isPerfectAttendance && (
                                        <span className="text-[9px] bg-orange-100 text-orange-800 px-1.5 py-0.2 rounded-full font-black">
                                          🏅 개근
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[10px] text-stone-500 font-medium mt-0.5 truncate">
                                      {st.avgScore18 !== null ? `평균 ${st.avgScore18.toFixed(1)}타` : '타수 없음'}
                                      {` · ${st.appearances}회 참여(${st.attendanceRate}%)`}
                                      {st.winCount > 0 ? ` · 🥇 ${st.winCount}회 우승` : ''}
                                      {` · 완주 ${st.totalCompleted9Holes}회`}
                                    </div>
                                  </div>
                                </div>

                                <div className="shrink-0 text-right">
                                  {hofSortMode === 'AVG_SCORE' && (
                                    <div>
                                      <div className="text-sm font-black text-emerald-800">
                                        {st.avgScore18 !== null ? `${st.avgScore18.toFixed(1)}타` : '-'}
                                      </div>
                                      {st.bestScore18 !== null && (
                                        <div className="text-[10px] font-bold text-stone-500">
                                          최고 {st.bestScore18.toFixed(0)}타
                                        </div>
                                      )}
                                    </div>
                                  )}
                                  {hofSortMode === 'ATTENDANCE' && (
                                    <div>
                                      <div className="text-sm font-black text-orange-700">
                                        {st.appearances}회
                                      </div>
                                      <div className="text-[10px] font-bold text-stone-500">
                                        참여율 {st.attendanceRate}%
                                      </div>
                                    </div>
                                  )}
                                  {hofSortMode === 'WINS' && (
                                    <div>
                                      <div className="text-sm font-black text-amber-700">
                                        🥇 {st.winCount}승
                                      </div>
                                      <div className="text-[10px] font-bold text-stone-500">
                                        🥈{st.runnerUpCount} · 🥉{st.thirdCount}
                                      </div>
                                    </div>
                                  )}
                                  {hofSortMode === 'TIER' && (
                                    <DiamondTierBadge
                                      tier={st.tier}
                                      completedCount={st.totalCompleted9Holes}
                                      size="md"
                                      enableAura={isTop3}
                                    />
                                  )}
                                </div>
                              </div>
                            );
                          });
                        })()}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* 탭 3: 클럽 대회 실록 & 명예의 전당 (회원 100% 열람 허용) */}
              {clubDetailTab === 'CHRONICLE' && (
                <div className="space-y-3">
                  {/* 권한 검사: 현재 소속 회원인가? */}
                  {!myClubIds.includes(selectedClubDetail.id) ? (
                    <div className="text-center py-8 bg-stone-50 rounded-2xl border border-dashed border-stone-300 space-y-2.5 p-4">
                      <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto text-xl">
                        🔒
                      </div>
                      <div className="font-black text-sm text-stone-900">{isJapanese ? 'クラブ会員専用の非公開記録' : '클럽 회원 전용 비밀 실록'}</div>
                      <p className="text-[11px] text-stone-500 font-medium leading-relaxed">
                        {isJapanese ? 'クラブ大会記録および全会員のスコアボードは所属正会員にのみ公開されます。退会会員や非会員は閲覧できませんが、クラブに加入(または再加入)すると過去の全記録をすぐに閲覧できます。' : '클럽 대회 실록 및 전 회원 스코어보드는 현재 소속된 정회원에게만 100% 공개됩니다. 탈퇴 회원이거나 비회원은 열람할 수 없으며, 클럽에 가입(또는 재가입)하시면 과거 모든 기록을 즉시 열람하실 수 있습니다.'}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedClubDetail(null);
                          handleJoinClub(selectedClubDetail);
                        }}
                        className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-black rounded-xl text-xs shadow-xs transition active:scale-95 cursor-pointer inline-flex items-center gap-1"
                      >
                        <span>{isJapanese ? 'クラブ入場 / 復帰申請 ▶' : '클럽 입장 / 복귀 신청 ▶'}</span>
                      </button>
                    </div>
                  ) : (
                    <div>
                      {(() => {
                        const rawChronicles = ClubStorage.getClubChronicles(selectedClubDetail.id);
                        if (rawChronicles.length === 0) {
                          return (
                            <div className="text-center py-6 bg-stone-50 rounded-2xl border border-dashed border-stone-300 space-y-1.5">
                              <Trophy className="w-7 h-7 text-stone-300 mx-auto" />
                              <div className="text-xs font-black text-stone-700">{isJapanese ? '開催された大会記録がありません。' : '보관된 시합 성적 기록이 없습니다.'}</div>
                              <div className="text-[10px] text-stone-400">{isJapanese ? '新規大会が完了すると公式年代記に永久登録されます。' : '시합 성적 정리 후 클럽에 저장하면 이곳에서 언제든 다시 열람할 수 있습니다.'}</div>
                            </div>
                          );
                        }

                        const searchTrimmed = chronicleSearchTerm.trim().toLowerCase();
                        const filteredChronicles = rawChronicles.filter((c) => {
                          if (!searchTrimmed) return true;
                          return (
                            c.title?.toLowerCase().includes(searchTrimmed) ||
                            c.courseName?.toLowerCase().includes(searchTrimmed) ||
                            c.winnerName?.toLowerCase().includes(searchTrimmed) ||
                            c.medalistName?.toLowerCase().includes(searchTrimmed) ||
                            c.runnerUpName?.toLowerCase().includes(searchTrimmed) ||
                            c.rankings?.some((r) => r.playerName?.toLowerCase().includes(searchTrimmed))
                          );
                        });

                        const formatChronicleOneLineLabel = (chr: ClubChronicleTournament) =>
                          formatChronicleCourseTitle(chr, isJapanese);

                        const duplicateChronicleMap = findDuplicateChronicleMap(rawChronicles, isJapanese);
                        const duplicateIds = Object.keys(duplicateChronicleMap);

                        return (
                          <div className="space-y-2">
                            {duplicateIds.length > 0 && (
                              <div
                                data-testid="banner-duplicate-chronicles"
                                className="p-2.5 bg-orange-50 border border-orange-300 rounded-2xl flex items-center justify-between gap-2 text-left"
                              >
                                <div className="min-w-0">
                                  <div className="text-[11.5px] font-black text-orange-950">
                                    ⚠️ 동일한 성적표 중복 기록 {duplicateIds.length}건이 감지되었습니다
                                  </div>
                                  <div className="text-[10.5px] font-bold text-orange-800">
                                    각 기록을 열어 사진·점수를 확인한 뒤 [삭제]하거나 [이걸로 교체]할 수 있습니다.
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  data-testid="btn-cleanup-duplicate-chronicles"
                                  onClick={() => {
                                    let latestClub: ParkGolfClub | null = null;
                                    duplicateIds.forEach((dupId) => {
                                      const upd = ClubStorage.deleteClubChronicle(selectedClubDetail.id, dupId);
                                      if (upd) latestClub = upd;
                                    });
                                    setClubs(ClubStorage.getAllClubs());
                                    if (latestClub) setSelectedClubDetail({ ...(latestClub as ParkGolfClub) });
                                    showToast(`✅ 중복 대회 실록 ${duplicateIds.length}건을 정리했습니다.`);
                                  }}
                                  className="px-2.5 py-1.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-[11px] font-black shrink-0 cursor-pointer shadow-xs transition active:scale-95"
                                >
                                  🧹 중복 {duplicateIds.length}건 정리
                                </button>
                              </div>
                            )}

                            {(rawChronicles.length >= 4 || Boolean(chronicleSearchTerm)) && (
                              <div className="relative">
                                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                <input
                                  type="text"
                                  value={chronicleSearchTerm}
                                  onChange={(e) => setChronicleSearchTerm(e.target.value)}
                                  placeholder={isJapanese ? '大会名・コース・選手名で検索...' : '대회명 · 구장 · 선수명 검색...'}
                                  className="w-full pl-8 pr-7 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs font-bold text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-emerald-600"
                                />
                                {chronicleSearchTerm && (
                                  <button
                                    type="button"
                                    onClick={() => setChronicleSearchTerm('')}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 text-xs font-black p-0.5 cursor-pointer"
                                  >
                                    ✕
                                  </button>
                                )}
                              </div>
                            )}

                            {filteredChronicles.length === 0 ? (
                              <div className="text-center py-6 bg-stone-50 rounded-2xl border border-stone-200 space-y-1">
                                <div className="text-xs font-bold text-stone-600">{isJapanese ? '検索条件に一致する大会がありません。' : '검색 조건에 맞는 대회가 없습니다.'}</div>
                                <button
                                  type="button"
                                  onClick={() => setChronicleSearchTerm('')}
                                  className="text-[11px] text-emerald-700 font-bold underline cursor-pointer"
                                >
                                  {isJapanese ? '検索条件クリア' : '검색어 초기화'}
                                </button>
                              </div>
                            ) : (
                              <div data-testid="club-detail-chronicle-clean-list" className="space-y-2">
                                {filteredChronicles.map((chr, idx) => {
                                  const isDraftRec = chr.quickScoreSettings?.recordStatus === 'DRAFT';
                                  const dupInfo = duplicateChronicleMap[chr.id];
                                  return (
                                    <div
                                      key={chr.id}
                                      className={`w-full px-3 py-2.5 rounded-2xl border-2 space-y-2 transition shadow-2xs ${
                                        dupInfo
                                          ? 'bg-orange-50/75 border-orange-400 hover:bg-orange-100/70'
                                          : isDraftRec
                                          ? 'bg-amber-50/80 hover:bg-amber-100/70 border-amber-400'
                                          : 'bg-white hover:bg-emerald-50/70 border-stone-200 hover:border-emerald-400'
                                      }`}
                                    >
                                      <div className="flex items-center gap-2">
                                        <button
                                          type="button"
                                          data-testid={`btn-open-club-chronicle-${idx}`}
                                          onClick={() => {
                                            setEditingChronicle(chr);
                                            setQuickScoringClub(selectedClubDetail);
                                          }}
                                          className="flex-1 min-w-0 flex items-center justify-between gap-2 text-left cursor-pointer"
                                        >
                                          <div className="min-w-0 flex-1 flex items-center gap-1.5">
                                            {isDraftRec && (
                                              <span className="px-1.5 py-0.5 rounded-md bg-amber-500 text-stone-950 text-[10px] font-black shrink-0">
                                                ✏️ 수정중
                                              </span>
                                            )}
                                            <span
                                              data-testid={`label-club-chronicle-${idx}`}
                                              className="text-xs sm:text-sm font-black text-stone-900 truncate"
                                            >
                                              {formatChronicleOneLineLabel(chr)}
                                            </span>
                                          </div>
                                          <span
                                            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black shrink-0 shadow-2xs ${
                                              isDraftRec
                                                ? 'bg-amber-500 text-stone-950'
                                                : 'bg-emerald-700 text-white'
                                            }`}
                                          >
                                            {isJapanese ? '開く ▶' : '열기 ▶'}
                                          </span>
                                        </button>
                                        {isClubExecutive(selectedClubDetail) && (chr.rankings?.length || 0) > 0 && (
                                          <button
                                            type="button"
                                            data-testid={`btn-detail-chronicle-game-fee-${idx}`}
                                            onClick={() =>
                                              setGameFeeModalCtx({
                                                club: selectedClubDetail,
                                                gameId: chr.id,
                                                gameTitle: chr.title,
                                                gameDate: chr.heldAt || new Date().toISOString().slice(0, 10),
                                                playerNames: (chr.rankings || []).map((r) => r.playerName),
                                                initialFeePerPlayer: chr.gameFeeRecord?.feePerPlayer,
                                                initialPaidNames: chr.gameFeeRecord?.paidPlayerNames,
                                              })
                                            }
                                            className="px-2 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-300 text-[11px] font-black shrink-0 cursor-pointer transition"
                                          >
                                            💰 참가비{chr.gameFeeRecord ? ` (${chr.gameFeeRecord.paidPlayerNames.length})` : ''}
                                          </button>
                                        )}
                                      </div>
                                      {dupInfo && (
                                        <div className="pt-1.5 border-t border-orange-200 flex items-center justify-between gap-1.5 flex-wrap">
                                          <span
                                            data-testid={`badge-dup-chronicle-${idx}`}
                                            className="px-2 py-0.5 rounded-md bg-orange-600 text-white text-[10px] font-black"
                                          >
                                            ⚠️ 중복 ({dupInfo.originalDateLabel} 최초 기록과 동일)
                                          </span>
                                          <div className="flex items-center gap-1.5 shrink-0">
                                            <button
                                              type="button"
                                              data-testid={`btn-replace-orig-chronicle-${idx}`}
                                              onClick={() => {
                                                const upd = ClubStorage.deleteClubChronicle(
                                                  selectedClubDetail.id,
                                                  dupInfo.originalId
                                                );
                                                setClubs(ClubStorage.getAllClubs());
                                                if (upd) setSelectedClubDetail({ ...upd });
                                                showToast(
                                                  `🔄 앞선 ${dupInfo.originalDateLabel} 기록을 삭제하고 이 기록으로 교체했습니다!`
                                                );
                                              }}
                                              className="px-2 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[10.5px] font-black cursor-pointer shadow-2xs"
                                              title={`앞선 ${dupInfo.originalDateLabel} 원본을 지우고 이 새 기록을 남깁니다`}
                                            >
                                              🔄 이걸로 교체
                                            </button>
                                            <button
                                              type="button"
                                              data-testid={`btn-delete-dup-chronicle-${idx}`}
                                              onClick={() => {
                                                const upd = ClubStorage.deleteClubChronicle(
                                                  selectedClubDetail.id,
                                                  chr.id
                                                );
                                                setClubs(ClubStorage.getAllClubs());
                                                if (upd) setSelectedClubDetail({ ...upd });
                                                showToast('🗑️ 중복 대회 실록을 삭제했습니다.');
                                              }}
                                              className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10.5px] font-black cursor-pointer shadow-2xs"
                                              title="이 중복 실록 삭제"
                                            >
                                              🗑️ 삭제
                                            </button>
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>
              )}

              <div className="pt-2 border-t border-stone-200 flex justify-between items-center">
                <button
                  type="button"
                  onClick={() => {
                    const c = selectedClubDetail;
                    setSelectedClubDetail(null);
                    setClubSettingModal(c);
                  }}
                  className="px-3 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold rounded-xl text-xs flex items-center gap-1 cursor-pointer transition"
                  title={isJapanese ? 'クラブ設定および環境管理' : '클럽 설정 및 환경 관리'}
                >
                  <Settings className="w-3.5 h-3.5 text-stone-500" />
                  <span>{isJapanese ? '⚙️ クラブ設定' : '⚙️ 클럽 설정'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedClubDetail(null)}
                  className="px-4 py-2 bg-stone-100 text-stone-700 font-black rounded-xl cursor-pointer"
                >
                  {isJapanese ? '閉じる' : '닫기'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: 오프라인 회원 등록 전용 팝업 (단계별 팝업창 UX 표준 · LIFO 뒤로가기 연동) */}
      {showOfflineMemberForm && managingClub && (
        <div
          data-testid="offline-member-form-box"
          onClick={() => setShowOfflineMemberForm(false)}
          className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl w-full max-w-sm shadow-2xl border-2 border-indigo-500 overflow-hidden"
          >
            <div className="px-4 py-3 bg-indigo-900 text-white flex items-center justify-between">
              <button
                type="button"
                onClick={() => setShowOfflineMemberForm(false)}
                className="px-2 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-black cursor-pointer"
              >
                ← 이전
              </button>
              <span className="font-black text-sm">+ 인원 추가</span>
              <button
                type="button"
                onClick={() => setShowOfflineMemberForm(false)}
                className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-xs cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* 2개 전용 탭: [1. 이름·전화번호 빠르게 추가] vs [2. 1명씩 자세히 추가] */}
            <div className="grid grid-cols-2 p-2 bg-stone-100 border-b border-stone-200 gap-1.5 text-xs font-black">
              <button
                type="button"
                data-testid="tab-offline-add-quick"
                onClick={() => setOfflineAddTab('QUICK')}
                className={`py-2.5 px-2 rounded-xl transition cursor-pointer flex items-center justify-center gap-1 ${
                  offlineAddTab === 'QUICK'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-white text-stone-600 hover:text-stone-900 border border-stone-200'
                }`}
              >
                <span>⚡ 이름·전화번호 빠르게</span>
              </button>
              <button
                type="button"
                data-testid="tab-offline-add-detail"
                onClick={() => setOfflineAddTab('DETAIL')}
                className={`py-2.5 px-2 rounded-xl transition cursor-pointer flex items-center justify-center gap-1 ${
                  offlineAddTab === 'DETAIL'
                    ? 'bg-emerald-700 text-white shadow-xs'
                    : 'bg-white text-stone-600 hover:text-stone-900 border border-stone-200'
                }`}
              >
                <span>⚙️ 1명씩 자세히 추가</span>
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs max-h-[75vh] overflow-y-auto">
              {offlineAddTab === 'QUICK' ? (
                <div className="space-y-3">
                  {/* 테이블 헤더 */}
                  <div className="grid grid-cols-[24px_1fr_1.15fr_26px] gap-1.5 px-1 text-[11px] font-black text-stone-500">
                    <span className="text-center">#</span>
                    <span>이름 *</span>
                    <span>전화번호 (선택)</span>
                    <span />
                  </div>

                  {/* 이름 + 전화번호 입력 행 목록 */}
                  <div className="space-y-1.5">
                    {offlineQuickRows.map((row, rIdx) => (
                      <div
                        key={row.id}
                        className="grid grid-cols-[24px_1fr_1.15fr_26px] gap-1.5 items-center"
                      >
                        <span className="text-center text-[11px] font-black text-indigo-700">
                          {rIdx + 1}
                        </span>
                        <input
                          type="text"
                          data-testid={`input-quick-row-name-${rIdx}`}
                          value={row.name}
                          onChange={(e) => {
                            const val = e.target.value;
                            setOfflineQuickRows((prev) =>
                              prev.map((r) => (r.id === row.id ? { ...r, name: val } : r))
                            );
                          }}
                          placeholder="이름"
                          className="px-2.5 py-2 bg-stone-50 border border-stone-300 rounded-xl text-xs font-black text-stone-900 focus:outline-hidden focus:border-indigo-600 min-w-0"
                        />
                        <input
                          type="tel"
                          data-testid={`input-quick-row-phone-${rIdx}`}
                          value={row.phone}
                          onChange={(e) => {
                            const val = e.target.value;
                            setOfflineQuickRows((prev) =>
                              prev.map((r) => (r.id === row.id ? { ...r, phone: val } : r))
                            );
                          }}
                          placeholder="010-0000-0000"
                          className="px-2.5 py-2 bg-stone-50 border border-stone-300 rounded-xl text-xs font-bold text-stone-900 focus:outline-hidden focus:border-indigo-600 min-w-0"
                        />
                        {offlineQuickRows.length > 1 ? (
                          <button
                            type="button"
                            onClick={() =>
                              setOfflineQuickRows((prev) => prev.filter((r) => r.id !== row.id))
                            }
                            className="w-6 h-6 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center font-black cursor-pointer"
                            title="칸 삭제"
                          >
                            ✕
                          </button>
                        ) : (
                          <span />
                        )}
                      </div>
                    ))}
                  </div>

                  {/* + 칸 추가 버튼 */}
                  <button
                    type="button"
                    data-testid="btn-add-quick-row"
                    onClick={() =>
                      setOfflineQuickRows((prev) => [
                        ...prev,
                        { id: `q-${Date.now()}-${prev.length + 1}`, name: '', phone: '' },
                      ])
                    }
                    className="w-full py-2.5 bg-indigo-50 hover:bg-indigo-100 border-2 border-dashed border-indigo-300 text-indigo-800 font-black text-xs rounded-xl cursor-pointer transition flex items-center justify-center gap-1"
                  >
                    <Plus className="w-4 h-4 stroke-[3]" />
                    <span>칸 추가 (계속 입력하기)</span>
                  </button>

                  <p className="text-[10.5px] font-bold text-stone-500 text-center">
                    💡 이름·전화번호만 먼저 등록한 뒤, 명부에서 해당 회원을 눌러 남/여·시니어·직책을 설정할 수 있습니다.
                  </p>

                  {/* 일괄 등록 완료 버튼 */}
                  <button
                    type="button"
                    data-testid="btn-submit-quick-rows"
                    onClick={() => {
                      const valid = offlineQuickRows
                        .map((r) => ({ name: r.name.trim(), phone: r.phone.trim() || undefined, role: 'MEMBER' as const }))
                        .filter((r) => r.name.length > 0);
                      if (valid.length === 0) {
                        showToast('이름을 1명 이상 입력해 주세요.');
                        return;
                      }
                      const res = ClubStorage.registerOfflineMembers(managingClub.id, valid);
                      const latest = ClubStorage.getClubById(managingClub.id) || res.club;
                      if (latest) {
                        setManagingClub({ ...latest });
                        setClubs(ClubStorage.getAllClubs());
                      }
                      setOfflineQuickRows([
                        { id: `q-${Date.now()}-1`, name: '', phone: '' },
                        { id: `q-${Date.now()}-2`, name: '', phone: '' },
                      ]);
                      setShowOfflineMemberForm(false);
                      showToast(`✅ ${res.addedCount}명이 클럽 명부에 빠르게 추가되었습니다.`);
                    }}
                    className="w-full py-3 bg-indigo-700 hover:bg-indigo-800 text-white font-black text-sm rounded-2xl shadow-md cursor-pointer"
                  >
                    ✓ {offlineQuickRows.filter((r) => r.name.trim()).length}명 명부에 추가하기
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      data-testid="input-offline-member-name"
                      value={offlineMemberName}
                      onChange={(e) => setOfflineMemberName(e.target.value)}
                      placeholder="이름 * (예: 최장군)"
                      className="px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl text-xs font-black text-stone-900"
                    />
                    <select
                      data-testid="select-offline-member-role"
                      value={offlineMemberRole}
                      onChange={(e) => setOfflineMemberRole(e.target.value as any)}
                      className="px-2.5 py-2 bg-stone-50 border border-stone-300 rounded-xl text-xs font-black text-stone-900"
                    >
                      <option value="MEMBER">일반회원</option>
                      <option value="MANAGER">총무</option>
                      <option value="PRESIDENT">회장</option>
                      <option value="VICE_PRESIDENT">부회장</option>
                      <option value="AUDITOR">감사</option>
                      <option value="ADVISOR">고문</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="tel"
                      data-testid="input-offline-member-phone"
                      value={offlineMemberPhone}
                      onChange={(e) => setOfflineMemberPhone(e.target.value)}
                      placeholder="전화번호 (선택)"
                      className="px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl text-xs font-bold"
                    />
                    <input
                      type="text"
                      data-testid="input-offline-member-birthdate"
                      value={offlineMemberBirthDate}
                      onChange={(e) => setOfflineMemberBirthDate(e.target.value)}
                      placeholder="생년월일 (선택)"
                      className="px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl text-xs font-bold"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        onClick={() => setOfflineMemberGender('M')}
                        className={`py-2 rounded-xl text-xs font-black border cursor-pointer ${
                          offlineMemberGender === 'M'
                            ? 'bg-blue-600 text-white border-blue-700'
                            : 'bg-stone-50 text-stone-600 border-stone-200'
                        }`}
                      >
                        남자
                      </button>
                      <button
                        type="button"
                        onClick={() => setOfflineMemberGender('F')}
                        className={`py-2 rounded-xl text-xs font-black border cursor-pointer ${
                          offlineMemberGender === 'F'
                            ? 'bg-pink-600 text-white border-pink-700'
                            : 'bg-stone-50 text-stone-600 border-stone-200'
                        }`}
                      >
                        여자
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        onClick={() => setOfflineMemberSenior(false)}
                        className={`py-2 rounded-xl text-xs font-black border cursor-pointer ${
                          !offlineMemberSenior
                            ? 'bg-stone-800 text-white border-stone-900'
                            : 'bg-stone-50 text-stone-600 border-stone-200'
                        }`}
                      >
                        일반부
                      </button>
                      <button
                        type="button"
                        onClick={() => setOfflineMemberSenior(true)}
                        className={`py-2 rounded-xl text-xs font-black border cursor-pointer ${
                          offlineMemberSenior
                            ? 'bg-amber-400 text-stone-950 border-amber-500'
                            : 'bg-stone-50 text-stone-600 border-stone-200'
                        }`}
                      >
                        시니어
                      </button>
                    </div>
                  </div>

                  <textarea
                    data-testid="textarea-offline-bulk"
                    value={offlineBulkText}
                    onChange={(e) => setOfflineBulkText(e.target.value)}
                    rows={2}
                    placeholder="여러 명 붙여넣기 가능 (예: 홍길동 010-1234-5678)"
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl text-[11px] font-medium"
                  />

                  <button
                    type="button"
                    data-testid="btn-submit-offline-member"
                    onClick={() => {
                      const entries: Array<{ name: string; phone?: string; role?: any; birthDate?: string; gender?: 'M' | 'F'; isSeniorOverride?: boolean }> = [];
                      if (offlineMemberName.trim()) {
                        entries.push({
                          name: offlineMemberName.trim(),
                          phone: offlineMemberPhone.trim(),
                          role: offlineMemberRole,
                          birthDate: offlineMemberBirthDate.trim() || undefined,
                          gender: offlineMemberGender,
                          isSeniorOverride: offlineMemberSenior,
                        });
                      }
                      if (offlineBulkText.trim()) {
                        offlineBulkText
                          .split(/\n|,/)
                          .map((line) => line.trim())
                          .filter(Boolean)
                          .forEach((line) => {
                            const parts = line.split(/\s+/);
                            const name = parts[0];
                            const phone = parts.find((p) => p.includes('010')) || '';
                            const birthDate = parts.find((p) => /^(19|20)\d{2}[-./]?\d{2}[-./]?\d{2}$/.test(p) || /^\d{6}$/.test(p));
                            const gender: 'M' | 'F' | undefined = line.includes('여') ? 'F' : line.includes('남') ? 'M' : undefined;
                            const role = line.includes('고문')
                              ? 'ADVISOR'
                              : line.includes('부회장')
                              ? 'VICE_PRESIDENT'
                              : line.includes('총무')
                              ? 'MANAGER'
                              : line.includes('회장')
                              ? 'PRESIDENT'
                              : 'MEMBER';
                            if (name) entries.push({ name, phone, role, birthDate, gender });
                          });
                      }
                      if (entries.length === 0) {
                        showToast('이름을 입력해 주세요.');
                        return;
                      }
                      const res = ClubStorage.registerOfflineMembers(managingClub.id, entries);
                      if (res.club) {
                        if (offlineMemberName.trim()) {
                          const addedM = res.club.members.find((m) => m.name.trim() === offlineMemberName.trim());
                          if (addedM) {
                            if (offlineMemberRole === 'PRESIDENT' || offlineMemberRole === 'MANAGER') {
                              ClubStorage.updateMemberRole(managingClub.id, addedM.id, offlineMemberRole);
                            }
                            if (offlineMemberSenior) {
                              ClubStorage.updateMemberProfile(managingClub.id, addedM.id, { isSeniorOverride: true });
                            }
                          }
                        }
                        const latest = ClubStorage.getClubById(managingClub.id) || res.club;
                        setManagingClub({ ...latest });
                        setClubs(ClubStorage.getAllClubs());
                        setOfflineMemberName('');
                        setOfflineMemberPhone('');
                        setOfflineMemberBirthDate('');
                        setOfflineBulkText('');
                        setOfflineMemberSenior(false);
                        setShowOfflineMemberForm(false);
                        showToast(`✅ ${res.addedCount}명이 상세 등록되었습니다.`);
                      }
                    }}
                    className="w-full py-3 bg-emerald-700 hover:bg-emerald-800 text-white font-black text-sm rounded-2xl shadow-md cursor-pointer"
                  >
                    ✓ 상세 등록 완료
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: 📷 이미지 분석 기반 회원 일괄 추가 팝업 (LIFO 뒤로가기 연동) */}
      {memberImageOcrModal && managingClub && (
        <div
          data-testid="modal-member-image-ocr"
          onClick={() => setMemberImageOcrModal(null)}
          className="fixed inset-0 z-[110] bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl w-full max-w-md shadow-2xl border-2 border-amber-500 overflow-hidden flex flex-col max-h-[88vh]"
          >
            {/* 헤더 */}
            <div className="px-4 py-3 bg-gradient-to-r from-amber-500 to-amber-600 text-stone-950 flex items-center justify-between shrink-0">
              <button
                type="button"
                onClick={() => setMemberImageOcrModal(null)}
                className="px-2 py-1 rounded-lg bg-black/10 hover:bg-black/20 text-xs font-black cursor-pointer"
              >
                ← 이전
              </button>
              <span className="font-black text-sm">📷 이미지 분석 인원 추가</span>
              <button
                type="button"
                onClick={() => setMemberImageOcrModal(null)}
                className="w-7 h-7 rounded-full bg-black/10 hover:bg-black/20 flex items-center justify-center text-xs font-black cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* 숨겨진 파일 입력 */}
            <input
              ref={memberOcrCameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) handleAnalyzeMemberRosterImage(file, managingClub);
              }}
            />
            <input
              ref={memberOcrGalleryInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) handleAnalyzeMemberRosterImage(file, managingClub);
              }}
            />

            {/* 본문 */}
            <div className="p-4 space-y-3 overflow-y-auto text-xs">
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 space-y-2">
                <p className="font-black text-amber-950">
                  명단 사진·엑셀 표·카톡 캡처 이미지를 올리면 AI가 이름·전화번호·생년월일·직책을 자동 추출합니다.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    data-testid="btn-member-ocr-camera"
                    disabled={memberImageOcrModal.analyzing}
                    onClick={() => memberOcrCameraInputRef.current?.click()}
                    className="py-2.5 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Camera className="w-4 h-4 text-amber-300 shrink-0" />
                    <span>카메라 촬영</span>
                  </button>
                  <button
                    type="button"
                    data-testid="btn-member-ocr-gallery"
                    disabled={memberImageOcrModal.analyzing}
                    onClick={() => memberOcrGalleryInputRef.current?.click()}
                    className="py-2.5 px-3 rounded-xl bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 text-white font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ImageIcon className="w-4 h-4 text-amber-300 shrink-0" />
                    <span>갤러리에서 선택</span>
                  </button>
                </div>
              </div>

              {memberImageOcrModal.previewUrl && (
                <div className="rounded-2xl overflow-hidden border border-stone-200 bg-stone-50 max-h-36 flex items-center justify-center">
                  <img
                    src={memberImageOcrModal.previewUrl}
                    alt="명단 미리보기"
                    className="max-h-36 w-auto object-contain"
                  />
                </div>
              )}

              {memberImageOcrModal.analyzing && (
                <div className="py-8 flex flex-col items-center justify-center gap-2 text-emerald-800">
                  <Loader2 className="w-7 h-7 animate-spin" />
                  <p className="font-black text-xs">AI가 명단 이미지를 분석하고 있습니다...</p>
                </div>
              )}

              {memberImageOcrModal.error && (
                <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 font-bold text-xs">
                  ⚠️ {memberImageOcrModal.error}
                </div>
              )}

              {!memberImageOcrModal.analyzing && memberImageOcrModal.rows.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-black text-stone-900">
                      추출된 인원 ({memberImageOcrModal.rows.filter((r) => r.selected).length}/{memberImageOcrModal.rows.length}명 선택)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const allSelected = memberImageOcrModal.rows.every((r) => r.selected);
                        setMemberImageOcrModal((prev) =>
                          prev
                            ? {
                                ...prev,
                                rows: prev.rows.map((r) => ({ ...r, selected: !allSelected })),
                              }
                            : null
                        );
                      }}
                      className="text-[11px] font-black text-emerald-700 hover:underline cursor-pointer"
                    >
                      {memberImageOcrModal.rows.every((r) => r.selected) ? '전체 해제' : '전체 선택'}
                    </button>
                  </div>

                  <div className="space-y-2">
                    {memberImageOcrModal.rows.map((row) => (
                      <div
                        key={row.id}
                        className={`p-2.5 rounded-2xl border space-y-1.5 ${
                          row.selected
                            ? 'bg-emerald-50/50 border-emerald-300'
                            : 'bg-stone-50 border-stone-200 opacity-60'
                        }`}
                      >
                        <div className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={row.selected}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setMemberImageOcrModal((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      rows: prev.rows.map((r) =>
                                        r.id === row.id ? { ...r, selected: checked } : r
                                      ),
                                    }
                                  : null
                              );
                            }}
                            className="w-4 h-4 accent-emerald-700 cursor-pointer shrink-0"
                          />
                          <input
                            type="text"
                            value={row.name}
                            onChange={(e) => {
                              const val = e.target.value;
                              setMemberImageOcrModal((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      rows: prev.rows.map((r) =>
                                        r.id === row.id ? { ...r, name: val } : r
                                      ),
                                    }
                                  : null
                              );
                            }}
                            placeholder="이름"
                            className="flex-1 min-w-0 px-2 py-1 bg-white border border-stone-300 rounded-lg font-black text-stone-900 text-xs"
                          />
                          <select
                            value={row.role}
                            onChange={(e) => {
                              const val = e.target.value;
                              setMemberImageOcrModal((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      rows: prev.rows.map((r) =>
                                        r.id === row.id ? { ...r, role: val } : r
                                      ),
                                    }
                                  : null
                              );
                            }}
                            className="px-1.5 py-1 bg-white border border-stone-300 rounded-lg font-black text-stone-800 text-[11px]"
                          >
                            <option value="MEMBER">일반회원</option>
                            <option value="MANAGER">총무</option>
                            <option value="ASSISTANT_MANAGER">총무보조</option>
                            <option value="PRESIDENT">회장</option>
                            <option value="VICE_PRESIDENT">부회장</option>
                            <option value="AUDITOR">감사</option>
                            <option value="ADVISOR">고문</option>
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              setMemberImageOcrModal((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      rows: prev.rows.filter((r) => r.id !== row.id),
                                    }
                                  : null
                              )
                            }
                            className="p-1 text-rose-600 hover:bg-rose-100 rounded-lg cursor-pointer shrink-0"
                            title="행 삭제"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="grid grid-cols-3 gap-1.5 pl-5">
                          <input
                            type="text"
                            value={row.phone}
                            onChange={(e) => {
                              const val = e.target.value;
                              setMemberImageOcrModal((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      rows: prev.rows.map((r) =>
                                        r.id === row.id ? { ...r, phone: val } : r
                                      ),
                                    }
                                  : null
                              );
                            }}
                            placeholder="전화번호"
                            className="px-2 py-1 bg-white border border-stone-200 rounded-lg text-[11px] font-bold text-stone-800"
                          />
                          <input
                            type="text"
                            value={row.birthDate}
                            onChange={(e) => {
                              const val = e.target.value;
                              setMemberImageOcrModal((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      rows: prev.rows.map((r) =>
                                        r.id === row.id ? { ...r, birthDate: val } : r
                                      ),
                                    }
                                  : null
                              );
                            }}
                            placeholder="생년월일"
                            className="px-2 py-1 bg-white border border-stone-200 rounded-lg text-[11px] font-bold text-stone-800"
                          />
                          <div className="grid grid-cols-2 gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                setMemberImageOcrModal((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        rows: prev.rows.map((r) =>
                                          r.id === row.id ? { ...r, gender: r.gender === 'M' ? '' : 'M' } : r
                                        ),
                                      }
                                    : null
                                )
                              }
                              className={`py-1 rounded-lg text-[11px] font-black border cursor-pointer ${
                                row.gender === 'M'
                                  ? 'bg-blue-600 text-white border-blue-700'
                                  : 'bg-white text-stone-600 border-stone-200'
                              }`}
                            >
                              남
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setMemberImageOcrModal((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        rows: prev.rows.map((r) =>
                                          r.id === row.id ? { ...r, gender: r.gender === 'F' ? '' : 'F' } : r
                                        ),
                                      }
                                    : null
                                )
                              }
                              className={`py-1 rounded-lg text-[11px] font-black border cursor-pointer ${
                                row.gender === 'F'
                                  ? 'bg-pink-600 text-white border-pink-700'
                                  : 'bg-white text-stone-600 border-stone-200'
                              }`}
                            >
                              여
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* 하단 확정 버튼 */}
            {!memberImageOcrModal.analyzing && memberImageOcrModal.rows.length > 0 && (
              <div className="p-3 bg-stone-50 border-t border-stone-200 shrink-0">
                <button
                  type="button"
                  data-testid="btn-confirm-member-image-ocr"
                  onClick={() => {
                    const selected = memberImageOcrModal.rows.filter(
                      (r) => r.selected && r.name.trim().length > 0
                    );
                    if (selected.length === 0) {
                      showToast('추가할 인원을 1명 이상 선택해 주세요.');
                      return;
                    }
                    const res = ClubStorage.registerOfflineMembers(
                      managingClub.id,
                      selected.map((r) => ({
                        name: r.name.trim(),
                        phone: r.phone.trim() || undefined,
                        birthDate: r.birthDate.trim() || undefined,
                        gender: r.gender === 'M' || r.gender === 'F' ? r.gender : undefined,
                        role: r.role as any,
                      }))
                    );
                    const latest = ClubStorage.getClubById(managingClub.id) || res.club;
                    if (latest) {
                      setManagingClub({ ...latest });
                      setClubs(ClubStorage.getAllClubs());
                    }
                    setMemberImageOcrModal(null);
                    showToast(`✅ 이미지에서 분석된 ${res.addedCount}명이 클럽 인원에 추가되었습니다.`);
                  }}
                  className="w-full py-3 bg-emerald-700 hover:bg-emerald-800 text-white font-black text-sm rounded-2xl shadow-md cursor-pointer"
                >
                  ✅ 선택한 {memberImageOcrModal.rows.filter((r) => r.selected && r.name.trim()).length}명 클럽 인원에 추가하기
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: ⚙️ 회원 통합 관리 팝업 (전화번호 · 생년월일 · 성별 · 부문 · 직책 일괄 변경 확인 + 안전한 탈퇴/삭제 분리, LIFO 뒤로가기 연동) */}
      {memberManageModal && (
        <div
          data-testid="modal-member-unified-manage"
          onClick={() => setMemberManageModal(null)}
          className="fixed inset-0 z-[108] bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl w-full max-w-md max-h-[90vh] shadow-2xl border-2 border-emerald-600 overflow-hidden flex flex-col"
          >
            {/* 상단 헤더 */}
            <div className="px-4 py-3 bg-gradient-to-r from-emerald-900 via-emerald-800 to-teal-800 text-white flex items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                data-testid="btn-back-member-manage"
                onClick={() => setMemberManageModal(null)}
                className="px-2.5 py-1 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-black cursor-pointer transition shrink-0"
              >
                ← 이전
              </button>
              <div className="min-w-0 flex-1 text-center">
                <h4 className="font-black text-sm truncate">⚙️ 회원 통합 관리</h4>
                <p className="text-[10.5px] text-emerald-200 font-bold truncate">
                  {memberManageModal.clubName} · {memberManageModal.originalName} 님
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMemberManageModal(null)}
                aria-label="닫기"
                className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-xs cursor-pointer shrink-0"
              >
                ✕
              </button>
            </div>

            {/* 스크롤 본문: 일괄 변경 항목 + 하단 탈퇴/삭제 구역 */}
            <div className="p-4 overflow-y-auto flex-1 space-y-3.5 text-xs overscroll-contain">
              {/* 1. 성함 · 전화번호 · 생년월일 */}
              <div className="bg-stone-50 p-3 rounded-2xl border border-stone-200 space-y-2.5">
                <div>
                  <label className="font-black text-stone-700 block mb-1">✏️ 회원 성함</label>
                  <input
                    type="text"
                    data-testid="input-manage-member-name"
                    value={memberManageModal.memberName}
                    onChange={(e) =>
                      setMemberManageModal((prev) => (prev ? { ...prev, memberName: e.target.value } : prev))
                    }
                    placeholder="성함 입력 (예: 홍길동)"
                    className="w-full px-3 py-2 bg-white border-2 border-stone-300 rounded-xl text-sm font-black text-stone-900 focus:border-emerald-600 focus:outline-hidden"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="font-black text-stone-700 block mb-1">📞 전화번호</label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      data-testid="input-manage-member-phone"
                      value={memberManageModal.phone}
                      onChange={(e) => {
                        const d = e.target.value.replace(/\D/g, '').slice(0, 11);
                        const f =
                          d.length <= 3
                            ? d
                            : d.length <= 7
                            ? `${d.slice(0, 3)}-${d.slice(3)}`
                            : `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
                        setMemberManageModal((prev) => (prev ? { ...prev, phone: f } : prev));
                      }}
                      placeholder="010-0000-0000"
                      className="w-full px-3 py-2 bg-white border-2 border-stone-300 rounded-xl text-xs font-mono font-black text-stone-900 focus:border-emerald-600 focus:outline-hidden"
                    />
                  </div>

                  <div>
                    <label className="font-black text-stone-700 block mb-1">🎂 생년월일</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      data-testid="input-manage-member-birth"
                      value={memberManageModal.birthDate}
                      onChange={(e) => {
                        const raw = e.target.value;
                        const digits = raw.replace(/\D/g, '').slice(0, 8);
                        const formatted =
                          digits.length === 8
                            ? `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`
                            : raw;
                        setMemberManageModal((prev) => (prev ? { ...prev, birthDate: formatted } : prev));
                      }}
                      placeholder="예: 1958-03-15"
                      className="w-full px-3 py-2 bg-white border-2 border-stone-300 rounded-xl text-xs font-mono font-black text-stone-900 focus:border-emerald-600 focus:outline-hidden"
                    />
                  </div>
                </div>
              </div>

              {/* 2. 성별 & 일반부/시니어 부문 선택 */}
              <div className="bg-stone-50 p-3 rounded-2xl border border-stone-200 space-y-2.5">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="font-black text-stone-700 block mb-1">👤 성별</label>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        data-testid="btn-manage-gender-M"
                        onClick={() =>
                          setMemberManageModal((prev) => (prev ? { ...prev, gender: 'M' } : prev))
                        }
                        className={`py-2 rounded-xl font-black text-xs border cursor-pointer transition ${
                          memberManageModal.gender === 'M'
                            ? 'bg-blue-600 text-white border-blue-700 shadow-2xs'
                            : 'bg-white text-stone-600 border-stone-300 hover:bg-blue-50'
                        }`}
                      >
                        남성
                      </button>
                      <button
                        type="button"
                        data-testid="btn-manage-gender-F"
                        onClick={() =>
                          setMemberManageModal((prev) => (prev ? { ...prev, gender: 'F' } : prev))
                        }
                        className={`py-2 rounded-xl font-black text-xs border cursor-pointer transition ${
                          memberManageModal.gender === 'F'
                            ? 'bg-pink-600 text-white border-pink-700 shadow-2xs'
                            : 'bg-white text-stone-600 border-stone-300 hover:bg-pink-50'
                        }`}
                      >
                        여성
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="font-black text-stone-700 block mb-1">🏆 출전 부문</label>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        data-testid="btn-manage-division-general"
                        onClick={() =>
                          setMemberManageModal((prev) => (prev ? { ...prev, isSenior: false } : prev))
                        }
                        className={`py-2 rounded-xl font-black text-xs border cursor-pointer transition ${
                          !memberManageModal.isSenior
                            ? 'bg-stone-800 text-white border-stone-900 shadow-2xs'
                            : 'bg-white text-stone-600 border-stone-300 hover:bg-stone-100'
                        }`}
                      >
                        일반부
                      </button>
                      <button
                        type="button"
                        data-testid="btn-manage-division-senior"
                        onClick={() =>
                          setMemberManageModal((prev) => (prev ? { ...prev, isSenior: true } : prev))
                        }
                        className={`py-2 rounded-xl font-black text-xs border cursor-pointer transition ${
                          memberManageModal.isSenior
                            ? 'bg-amber-400 text-stone-950 border-amber-500 shadow-2xs'
                            : 'bg-white text-stone-600 border-stone-300 hover:bg-amber-50'
                        }`}
                      >
                        시니어
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* 3. 직책 선택 (원터치 칩 + '+' 맞춤 직책 추가 팝업) */}
              {(() => {
                const builtInRoleItems = [
                  { code: 'PRESIDENT', label: '👑 회장' },
                  { code: 'MANAGER', label: '📋 총무' },
                  { code: 'PRESIDENT_MANAGER', label: '회장겸총무' },
                  { code: 'VICE_PRESIDENT', label: '🥈 부회장' },
                  { code: 'AUDITOR', label: '⚖️ 감사' },
                  { code: 'DIRECTOR', label: '🏛️ 이사' },
                  { code: 'CAPTAIN', label: '경기위원장' },
                ];
                const builtInLabelSet = new Set([
                  '일반회원',
                  '회장',
                  '총무',
                  '회장겸총무',
                  '회장 겸 총무',
                  '부회장',
                  '감사',
                  '이사',
                  '경기위원장',
                ]);
                const activeCustom = memberManageModal.customRoleName.trim();
                const displayedCustomRoles = Array.from(
                  new Set([
                    ...clubCustomRolePresets,
                    ...(activeCustom && !builtInLabelSet.has(activeCustom) ? [activeCustom] : []),
                  ])
                );
                const hasAssignedRole =
                  memberManageModal.role !== 'MEMBER' || Boolean(activeCustom);

                return (
                  <div className="bg-stone-50 p-3 rounded-2xl border border-stone-200 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="font-black text-stone-700">🎖️ 직책 설정</label>
                      {hasAssignedRole ? (
                        <button
                          type="button"
                          data-testid="btn-manage-clear-role"
                          onClick={() =>
                            setMemberManageModal((prev) =>
                              prev ? { ...prev, role: 'MEMBER', customRoleName: '' } : prev
                            )
                          }
                          className="text-[10.5px] font-black text-stone-600 hover:text-rose-700 bg-white hover:bg-rose-50 border border-stone-300 hover:border-rose-300 px-2 py-0.5 rounded-full cursor-pointer transition"
                        >
                          ✕ 직책 해제 (일반회원)
                        </button>
                      ) : (
                        <span className="text-[10px] font-bold text-stone-500 bg-stone-200/70 px-2 py-0.5 rounded-full">
                          현재: 일반회원
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-4 gap-1.5">
                      {builtInRoleItems.map((rItem) => {
                        const isSelected =
                          !activeCustom && memberManageModal.role === rItem.code;
                        return (
                          <button
                            key={rItem.code}
                            type="button"
                            data-testid={`btn-manage-role-${rItem.code}`}
                            onClick={() =>
                              setMemberManageModal((prev) =>
                                prev
                                  ? isSelected
                                    ? { ...prev, role: 'MEMBER', customRoleName: '' }
                                    : { ...prev, role: rItem.code, customRoleName: '' }
                                  : prev
                              )
                            }
                            className={`py-1.5 px-1 rounded-xl font-black text-[11px] border cursor-pointer transition truncate ${
                              isSelected
                                ? 'bg-emerald-700 text-white border-emerald-800 shadow-2xs'
                                : 'bg-white text-stone-700 border-stone-300 hover:border-emerald-400'
                            }`}
                          >
                            {rItem.label}
                          </button>
                        );
                      })}

                      {displayedCustomRoles.map((customRole) => {
                        const isSelected = activeCustom === customRole;
                        return (
                          <button
                            key={customRole}
                            type="button"
                            data-testid={`btn-manage-custom-role-${customRole}`}
                            onClick={() =>
                              setMemberManageModal((prev) =>
                                prev
                                  ? isSelected
                                    ? { ...prev, role: 'MEMBER', customRoleName: '' }
                                    : { ...prev, role: 'DIRECTOR', customRoleName: customRole }
                                  : prev
                              )
                            }
                            className={`py-1.5 px-1 rounded-xl font-black text-[11px] border cursor-pointer transition truncate ${
                              isSelected
                                ? 'bg-emerald-700 text-white border-emerald-800 shadow-2xs'
                                : 'bg-white text-stone-700 border-stone-300 hover:border-emerald-400'
                            }`}
                            title={customRole}
                          >
                            {customRole}
                          </button>
                        );
                      })}

                      <button
                        type="button"
                        data-testid="btn-manage-add-custom-role"
                        onClick={() => {
                          setCustomRoleAddInput('');
                          setCustomRoleAddModalOpen(true);
                        }}
                        className="py-1.5 px-1 rounded-xl font-black text-[11px] border border-dashed border-emerald-500 bg-emerald-50/70 hover:bg-emerald-100 text-emerald-800 cursor-pointer transition truncate"
                        title="새 맞춤 직책 추가"
                      >
                        + 직책 추가
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* 3-2. 클럽 관리 권한 (총무 권한 부여 ON/OFF — 직책과 무관하게 1줄 심플 지정) */}
              {(() => {
                const customTrim = memberManageModal.customRoleName.trim();
                const isBuiltInTopAdmin =
                  memberManageModal.role === 'PRESIDENT' ||
                  memberManageModal.role === 'MANAGER' ||
                  memberManageModal.role === 'PRESIDENT_MANAGER' ||
                  (customTrim.includes('회장') && !customTrim.includes('부회장')) ||
                  (customTrim.includes('총무') &&
                    !customTrim.includes('보조') &&
                    !customTrim.includes('대행') &&
                    !customTrim.includes('부총무'));
                const isActingOn = isBuiltInTopAdmin || memberManageModal.hasActingManagerPermission;

                return (
                  <div
                    className={`px-3 py-2.5 rounded-2xl border transition flex items-center justify-between gap-2 ${
                      isActingOn
                        ? 'bg-teal-50/85 border-teal-300'
                        : 'bg-stone-50 border-stone-200'
                    }`}
                  >
                    <span className="font-black text-stone-900 text-xs truncate">
                      🔑 클럽 관리 권한 (총무 권한 부여)
                    </span>
                    {isBuiltInTopAdmin ? (
                      <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-700 text-white shrink-0">
                        기본 ON
                      </span>
                    ) : (
                      <button
                        type="button"
                        data-testid="toggle-member-acting-manager"
                        onClick={() =>
                          setMemberManageModal((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  hasActingManagerPermission: !prev.hasActingManagerPermission,
                                }
                              : prev
                          )
                        }
                        className={`w-11 h-6 rounded-full transition-colors cursor-pointer p-0.5 flex items-center shrink-0 ${
                          memberManageModal.hasActingManagerPermission
                            ? 'bg-teal-600 justify-end'
                            : 'bg-stone-300 justify-start'
                        }`}
                      >
                        <div className="w-5 h-5 rounded-full bg-white shadow-md" />
                      </button>
                    )}
                  </div>
                );
              })()}

              {/* 4. 회비 납부 · 금액 (연회비 · 월회비 1~12월 · 특별회비 3탭) */}
              {(() => {
                const modalClub = ClubStorage.getClubById(memberManageModal.clubId);
                if (!modalClub) return null;
                return (
                  <ClubDuesEditorPanel
                    club={modalClub}
                    memberRole={memberManageModal.role}
                    memberCustomRoleName={memberManageModal.customRoleName}
                    duesDraft={memberManageModal.duesDraft}
                    onChangeDraft={(nextDraft) =>
                      setMemberManageModal((prev) =>
                        prev ? { ...prev, duesDraft: nextDraft } : prev
                      )
                    }
                  />
                );
              })()}

              {/* 5. 하단 분리 안전 구역: 회원 탈퇴 · 명부 삭제 처리 */}
              {memberManageModal.canRemove && (
                <div className="pt-2 border-t border-stone-200">
                  <div className="p-3 rounded-2xl bg-rose-50/70 border border-rose-200 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-black text-rose-900 text-xs">회원 탈퇴 · 명부 삭제</div>
                      <div className="text-[10.5px] text-stone-600 font-medium truncate">
                        탈퇴(비밀 보관소 이력 보존) 또는 명부 영구 삭제
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid="btn-open-remove-from-manage-modal"
                      onClick={() => {
                        setMemberRemoveTarget({
                          clubId: memberManageModal.clubId,
                          clubName: memberManageModal.clubName,
                          memberId: memberManageModal.memberId,
                          memberName: memberManageModal.originalName,
                        });
                      }}
                      className="px-3 py-2 rounded-xl bg-white hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-300 hover:border-rose-600 font-black text-xs cursor-pointer transition shrink-0 shadow-2xs"
                    >
                      탈퇴 · 삭제 처리 ❯
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* 하단 고정 확인(일괄 저장) 바 */}
            <div className="p-3 bg-stone-50 border-t border-stone-200 grid grid-cols-3 gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setMemberManageModal(null)}
                className="py-3 rounded-2xl bg-stone-200 hover:bg-stone-300 text-stone-800 font-black text-xs cursor-pointer transition"
              >
                취소
              </button>
              <button
                type="button"
                data-testid="btn-confirm-member-unified-save"
                onClick={() => {
                  const cleanNm = memberManageModal.memberName.trim();
                  if (cleanNm.length < 2) {
                    showToast('⚠️ 회원 성함을 2글자 이상 입력해 주세요.');
                    return;
                  }
                  const phoneDigits = memberManageModal.phone.replace(/\D/g, '');
                  if (phoneDigits.length > 0 && phoneDigits.length < 10) {
                    showToast('⚠️ 전화번호는 10~11자리로 입력하거나 비워두세요.');
                    return;
                  }

                  const updatedProfileClub = ClubStorage.updateMemberProfile(
                    memberManageModal.clubId,
                    memberManageModal.memberId,
                    {
                      name: cleanNm,
                      phone: memberManageModal.phone,
                      birthDate: memberManageModal.birthDate,
                      gender: memberManageModal.gender,
                      isSeniorOverride: memberManageModal.isSenior,
                    }
                  );
                  if (!updatedProfileClub) {
                    showToast('⚠️ 이미 같은 이름의 회원이 등록되어 있습니다.');
                    return;
                  }

                  const customTrimmed = memberManageModal.customRoleName.trim();
                  const targetRole = customTrimmed
                    ? (memberManageModal.role === 'MEMBER' ? 'DIRECTOR' : memberManageModal.role)
                    : memberManageModal.role;
                  const effectiveCustom =
                    customTrimmed ||
                    (memberManageModal.role === 'PRESIDENT_MANAGER' ? '회장 겸 총무' : undefined);
                  ClubStorage.updateMemberRole(
                    memberManageModal.clubId,
                    memberManageModal.memberId,
                    targetRole,
                    effectiveCustom
                  );

                  const isSavedTopAdmin =
                    targetRole === 'PRESIDENT' ||
                    targetRole === 'MANAGER' ||
                    targetRole === 'PRESIDENT_MANAGER' ||
                    Boolean(
                      effectiveCustom &&
                        ((effectiveCustom.includes('회장') && !effectiveCustom.includes('부회장')) ||
                          (effectiveCustom.includes('총무') &&
                            !effectiveCustom.includes('보조') &&
                            !effectiveCustom.includes('대행') &&
                            !effectiveCustom.includes('부총무')))
                    );
                  ClubStorage.toggleAssistantManagerPermission(
                    memberManageModal.clubId,
                    memberManageModal.memberId,
                    isSavedTopAdmin ? false : memberManageModal.hasActingManagerPermission
                  );

                  ClubStorage.setMemberDuesBatch(
                    memberManageModal.clubId,
                    memberManageModal.memberId,
                    memberManageModal.duesDraft
                  );

                  const latestClub =
                    ClubStorage.getClubById(memberManageModal.clubId) || updatedProfileClub;
                  if (managingClub?.id === latestClub.id) setManagingClub({ ...latestClub });
                  if (selectedClubDetail?.id === latestClub.id) setSelectedClubDetail({ ...latestClub });
                  refreshAllData();
                  setMemberManageModal(null);
                  showToast(`✅ '${cleanNm}' 회원님의 정보 및 회비 내역이 일괄 저장되어 회계에 반영되었습니다.`);
                }}
                className="col-span-2 py-3 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white font-black text-sm cursor-pointer shadow-md transition active:scale-[0.99]"
              >
                ✓ 변경사항 확인 (일괄 저장)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: ➕ 맞춤 직책 추가 팝업 (단계별 팝업 UX · LIFO 뒤로가기 연동) */}
      {customRoleAddModalOpen && memberManageModal && (() => {
        const confirmAddCustomRole = () => {
          const trimmed = customRoleAddInput.trim();
          if (!trimmed) {
            showToast('⚠️ 추가할 직책 이름을 입력해 주세요.');
            return;
          }
          const builtInMap: Record<string, string> = {
            회장: 'PRESIDENT',
            총무: 'MANAGER',
            회장겸총무: 'PRESIDENT_MANAGER',
            '회장 겸 총무': 'PRESIDENT_MANAGER',
            부회장: 'VICE_PRESIDENT',
            감사: 'AUDITOR',
            이사: 'DIRECTOR',
            경기위원장: 'CAPTAIN',
          };
          const matchedBuiltIn = builtInMap[trimmed];
          if (matchedBuiltIn) {
            setMemberManageModal((prev) =>
              prev ? { ...prev, role: matchedBuiltIn, customRoleName: '' } : prev
            );
            setCustomRoleAddModalOpen(false);
            setCustomRoleAddInput('');
            showToast(`✅ '${trimmed}' 기본 직책이 선택되었습니다.`);
            return;
          }
          const nextPresets = Array.from(new Set([...clubCustomRolePresets, trimmed]));
          setClubCustomRolePresets(nextPresets);
          try {
            localStorage.setItem(
              `parkon_club_custom_roles_${memberManageModal.clubId}`,
              JSON.stringify(nextPresets)
            );
          } catch {}
          setMemberManageModal((prev) =>
            prev ? { ...prev, role: 'DIRECTOR', customRoleName: trimmed } : prev
          );
          setCustomRoleAddModalOpen(false);
          setCustomRoleAddInput('');
          showToast(`✅ '${trimmed}' 직책 탭이 추가되어 선택되었습니다.`);
        };

        return (
          <div
            data-testid="modal-custom-role-add"
            onClick={() => setCustomRoleAddModalOpen(false)}
            className="fixed inset-0 z-[130] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-3xl w-full max-w-sm shadow-2xl border-2 border-emerald-600 overflow-hidden"
            >
              <div className="px-4 py-3 bg-emerald-800 text-white flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setCustomRoleAddModalOpen(false)}
                  className="px-2 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-black cursor-pointer"
                >
                  ← 이전
                </button>
                <span className="font-black text-sm">➕ 맞춤 직책 추가</span>
                <button
                  type="button"
                  onClick={() => setCustomRoleAddModalOpen(false)}
                  className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-xs cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="p-4 space-y-3 text-xs">
                <div className="space-y-1.5">
                  <label className="font-black text-stone-800 block">
                    새로 추가할 직책 이름
                  </label>
                  <input
                    type="text"
                    data-testid="input-popup-custom-role"
                    autoFocus
                    maxLength={20}
                    value={customRoleAddInput}
                    onChange={(e) => setCustomRoleAddInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        confirmAddCustomRole();
                      }
                    }}
                    placeholder="예: 수석부회장, 고문, 여성부회장"
                    className="w-full px-3 py-2.5 bg-stone-50 border-2 border-emerald-500/60 rounded-xl text-sm font-black text-stone-900 focus:bg-white focus:border-emerald-700 focus:outline-hidden"
                  />
                </div>

                <div className="space-y-1.5">
                  <span className="text-[11px] font-bold text-stone-500 block">
                    자주 쓰는 직책 빠른 선택
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {['수석부회장', '고문', '여성부회장', '홍보이사', '자문위원'].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setCustomRoleAddInput(preset)}
                        className="px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-emerald-100 text-stone-700 hover:text-emerald-900 font-black text-[11px] border border-stone-200 cursor-pointer transition"
                      >
                        + {preset}
                      </button>
                    ))}
                  </div>
                </div>

                {clubCustomRolePresets.length > 0 && (
                  <div className="pt-2 border-t border-stone-200 space-y-1.5">
                    <span className="text-[11px] font-bold text-stone-500 block">
                      등록된 맞춤 직책 (× 눌러 목록에서 삭제)
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {clubCustomRolePresets.map((preset) => (
                        <span
                          key={preset}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 text-emerald-900 border border-emerald-200 font-black text-[11px]"
                        >
                          <span>{preset}</span>
                          <button
                            type="button"
                            onClick={() => {
                              const nextPresets = clubCustomRolePresets.filter((x) => x !== preset);
                              setClubCustomRolePresets(nextPresets);
                              try {
                                localStorage.setItem(
                                  `parkon_club_custom_roles_${memberManageModal.clubId}`,
                                  JSON.stringify(nextPresets)
                                );
                              } catch {}
                              setMemberManageModal((prev) =>
                                prev && prev.customRoleName.trim() === preset
                                  ? { ...prev, role: 'MEMBER', customRoleName: '' }
                                  : prev
                              );
                            }}
                            className="text-stone-400 hover:text-rose-600 font-black cursor-pointer ml-0.5"
                            title="목록에서 삭제"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="p-3 bg-stone-50 border-t border-stone-200 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setCustomRoleAddModalOpen(false)}
                  className="py-2.5 rounded-xl bg-stone-200 hover:bg-stone-300 text-stone-800 font-black text-xs cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="button"
                  data-testid="btn-confirm-add-custom-role"
                  onClick={confirmAddCustomRole}
                  className="py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-black text-xs cursor-pointer shadow-xs"
                >
                  ✓ 확인
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* MODAL: 💰 개인 회비 납부 여부 · 금액 1초 입력 팝업 (회계 관리 실시간 연동, LIFO 뒤로가기 연동) */}
      {memberDuesModal && (
        <div
          data-testid="modal-member-dues-edit"
          onClick={() => setMemberDuesModal(null)}
          className="fixed inset-0 z-[112] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl w-full max-w-sm shadow-2xl border-2 border-emerald-600 overflow-hidden"
          >
            <div className="px-4 py-3 bg-gradient-to-r from-emerald-900 via-emerald-800 to-teal-800 text-white flex items-center justify-between gap-2">
              <button
                type="button"
                data-testid="btn-back-member-dues-modal"
                onClick={() => setMemberDuesModal(null)}
                className="px-2.5 py-1 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-black cursor-pointer shrink-0"
              >
                ← 이전
              </button>
              <div className="min-w-0 flex-1 text-center">
                <h4 className="font-black text-sm truncate">💰 회비 납부 · 금액 입력</h4>
                <p className="text-[10.5px] text-emerald-200 font-bold truncate">
                  {memberDuesModal.memberName} ({memberDuesModal.roleBadgeText})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMemberDuesModal(null)}
                aria-label="닫기"
                className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-xs cursor-pointer shrink-0"
              >
                ✕
              </button>
            </div>

            <div className="p-4 space-y-3.5 text-xs">
              {(() => {
                const modalClub = ClubStorage.getClubById(memberDuesModal.clubId);
                if (!modalClub) return null;
                return (
                  <ClubDuesEditorPanel
                    club={modalClub}
                    memberRole={memberDuesModal.memberRole}
                    memberCustomRoleName={memberDuesModal.memberCustomRoleName}
                    duesDraft={memberDuesModal.duesDraft}
                    initialTab={
                      memberDuesModal.initialTab ||
                      (memberDuesModal.periodKey === 'JOIN_FEE'
                        ? 'JOIN_FEE'
                        : memberDuesModal.periodKey.startsWith('SPECIAL-')
                        ? 'SPECIAL'
                        : /^\d{4}-\d{2}$/.test(memberDuesModal.periodKey)
                        ? 'MONTHLY'
                        : 'ANNUAL')
                    }
                    onChangeDraft={(nextDraft) =>
                      setMemberDuesModal((prev) =>
                        prev ? { ...prev, duesDraft: nextDraft } : prev
                      )
                    }
                  />
                );
              })()}

              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-900 font-bold">
                💡 저장 시 <strong>회계 관리</strong> 탭의 연회비·월회비·특별회비 집계 및 총 수입 잔액에 즉시 합산됩니다.
              </div>

              <div className="grid grid-cols-3 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setMemberDuesModal(null)}
                  className="py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-black text-xs cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="button"
                  data-testid="btn-confirm-dues-modal-save"
                  onClick={() => {
                    const updated = ClubStorage.setMemberDuesBatch(
                      memberDuesModal.clubId,
                      memberDuesModal.memberId,
                      memberDuesModal.duesDraft
                    );
                    if (updated) {
                      if (managingClub?.id === updated.id) setManagingClub({ ...updated });
                      if (selectedClubDetail?.id === updated.id) setSelectedClubDetail({ ...updated });
                      refreshAllData();
                      showToast(`✅ '${memberDuesModal.memberName}' 회원 회비 내역이 회계에 반영되었습니다.`);
                    }
                    setMemberDuesModal(null);
                  }}
                  className="col-span-2 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-black text-sm cursor-pointer shadow-md transition active:scale-[0.99]"
                >
                  ✓ 확인 (회계 자동 반영)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: 📒 기타 수입 · 지출 내역 등록 전용 팝업 (LIFO 뒤로가기 연동) */}
      {accountingEntryModal && (
        <div
          data-testid="modal-accounting-entry"
          onClick={() => setAccountingEntryModal(null)}
          className="fixed inset-0 z-[112] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`bg-white rounded-3xl w-full max-w-sm shadow-2xl border-2 overflow-hidden ${
              accountingEntryModal.mode === 'EXPENSE' ? 'border-rose-500' : 'border-emerald-600'
            }`}
          >
            <div
              className={`px-4 py-3 text-white flex items-center justify-between gap-2 ${
                accountingEntryModal.mode === 'EXPENSE'
                  ? 'bg-gradient-to-r from-rose-900 via-rose-800 to-red-800'
                  : 'bg-gradient-to-r from-emerald-900 via-emerald-800 to-teal-800'
              }`}
            >
              <button
                type="button"
                data-testid="btn-back-accounting-entry-modal"
                onClick={() => setAccountingEntryModal(null)}
                className="px-2.5 py-1 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-black cursor-pointer shrink-0"
              >
                ← 이전
              </button>
              <div className="min-w-0 flex-1 text-center">
                <h4 className="font-black text-sm truncate">
                  {accountingEntryModal.mode === 'EXPENSE' ? '➖ 지출 내역 등록' : '➕ 기타 수입 등록'}
                </h4>
                <p className="text-[10.5px] text-white/80 font-bold truncate">
                  {accountingEntryModal.clubName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAccountingEntryModal(null)}
                aria-label="닫기"
                className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-xs cursor-pointer shrink-0"
              >
                ✕
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs">
              {/* 구분 선택 */}
              <div>
                <label className="font-black text-stone-700 block mb-1">분류 선택</label>
                {accountingEntryModal.mode === 'INCOME' ? (
                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      { type: 'INCOME_SPONSOR' as const, label: '찬조금 수입' },
                      { type: 'INCOME_DUES' as const, label: '🎟️ 가입비(입회비)' },
                      { type: 'INCOME_ENTRY_FEE' as const, label: '대회 참가비' },
                      { type: 'INCOME_DUES' as const, label: '이월·기타회비' },
                    ].map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() =>
                          setAccountingEntryModal((prev) =>
                            prev
                              ? { ...prev, entryType: opt.type, categoryLabel: opt.label }
                              : prev
                          )
                        }
                        className={`py-2 px-1 rounded-xl font-black text-[11px] border cursor-pointer transition ${
                          accountingEntryModal.categoryLabel === opt.label
                            ? 'bg-emerald-700 text-white border-emerald-800 shadow-2xs'
                            : 'bg-stone-50 text-stone-700 border-stone-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-1.5">
                    {['식대 · 회식', '다과 · 음료', '시상금 · 상품', '구장비 · 용품 · 기타'].map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() =>
                          setAccountingEntryModal((prev) =>
                            prev ? { ...prev, categoryLabel: cat } : prev
                          )
                        }
                        className={`py-2 px-2 rounded-xl font-black text-[11px] border cursor-pointer transition ${
                          accountingEntryModal.categoryLabel === cat
                            ? 'bg-rose-600 text-white border-rose-700 shadow-2xs'
                            : 'bg-stone-50 text-stone-700 border-stone-300'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="font-black text-stone-700 block mb-1">내역명</label>
                <input
                  type="text"
                  data-testid="input-accounting-entry-title"
                  value={accountingEntryModal.title}
                  onChange={(e) =>
                    setAccountingEntryModal((prev) =>
                      prev ? { ...prev, title: e.target.value } : prev
                    )
                  }
                  placeholder={
                    accountingEntryModal.mode === 'EXPENSE'
                      ? '예: 12월 월례회 단체 식대'
                      : '예: 회장님 특별 찬조금'
                  }
                  className="w-full px-3 py-2 bg-white border-2 border-stone-300 rounded-xl text-xs font-black text-stone-900 focus:border-emerald-600 focus:outline-hidden"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-black text-stone-700 block mb-1">금액 (원)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    data-testid="input-accounting-entry-amount"
                    value={
                      accountingEntryModal.amount
                        ? Number(accountingEntryModal.amount.replace(/\D/g, '') || 0).toLocaleString()
                        : ''
                    }
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '').slice(0, 9);
                      setAccountingEntryModal((prev) =>
                        prev ? { ...prev, amount: digits } : prev
                      );
                    }}
                    placeholder="예: 150,000"
                    className="w-full px-3 py-2 bg-white border-2 border-stone-300 rounded-xl text-xs font-mono font-black text-stone-900 focus:border-emerald-600 focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="font-black text-stone-700 block mb-1">일자</label>
                  <input
                    type="date"
                    data-testid="input-accounting-entry-date"
                    value={accountingEntryModal.date}
                    onChange={(e) =>
                      setAccountingEntryModal((prev) =>
                        prev ? { ...prev, date: e.target.value } : prev
                      )
                    }
                    className="w-full px-2.5 py-2 bg-white border-2 border-stone-300 rounded-xl text-xs font-mono font-black text-stone-900 focus:border-emerald-600 focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="flex items-center gap-1 flex-wrap">
                {[30000, 50000, 100000, 150000, 200000, 300000, 500000].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() =>
                      setAccountingEntryModal((prev) =>
                        prev ? { ...prev, amount: String(preset) } : prev
                      )
                    }
                    className="px-2 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-800 font-black text-[10.5px] cursor-pointer transition"
                  >
                    {preset / 10000}만
                  </button>
                ))}
              </div>

              <div>
                <label className="font-black text-stone-700 block mb-1">메모 (선택)</label>
                <input
                  type="text"
                  data-testid="input-accounting-entry-notes"
                  value={accountingEntryModal.notes}
                  onChange={(e) =>
                    setAccountingEntryModal((prev) =>
                      prev ? { ...prev, notes: e.target.value } : prev
                    )
                  }
                  placeholder="식당명, 입금자 등 간단한 메모"
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl text-xs font-bold text-stone-800 focus:border-emerald-600 focus:outline-hidden"
                />
              </div>

              <div className="grid grid-cols-3 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setAccountingEntryModal(null)}
                  className="py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-black text-xs cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="button"
                  data-testid="btn-confirm-accounting-entry-save"
                  onClick={() => {
                    const cleanTitle =
                      accountingEntryModal.title.trim() || accountingEntryModal.categoryLabel;
                    const amt = parseInt(
                      (accountingEntryModal.amount || '').replace(/\D/g, ''),
                      10
                    );
                    if (isNaN(amt) || amt <= 0) {
                      showToast('⚠️ 금액을 1원 이상 입력해 주세요.');
                      return;
                    }
                    const updated = ClubStorage.addClubAccountingEntry(
                      accountingEntryModal.clubId,
                      {
                        type:
                          accountingEntryModal.mode === 'EXPENSE'
                            ? 'EXPENSE'
                            : accountingEntryModal.entryType,
                        category: accountingEntryModal.categoryLabel,
                        title: cleanTitle,
                        amount: amt,
                        date: accountingEntryModal.date,
                        notes: accountingEntryModal.notes.trim() || undefined,
                      }
                    );
                    if (updated) {
                      if (managingClub?.id === updated.id) setManagingClub({ ...updated });
                      if (selectedClubDetail?.id === updated.id) setSelectedClubDetail({ ...updated });
                      setClubs(ClubStorage.getAllClubs());
                      setAccountingEntryModal(null);
                      showToast(
                        accountingEntryModal.mode === 'EXPENSE'
                          ? `➖ [지출] '${cleanTitle}' -${amt.toLocaleString()}원이 장부와 잔액에 반영되었습니다.`
                          : `➕ [수입] '${cleanTitle}' +${amt.toLocaleString()}원이 장부와 잔액에 반영되었습니다.`
                      );
                    }
                  }}
                  className={`col-span-2 py-2.5 rounded-xl text-white font-black text-sm cursor-pointer shadow-md transition active:scale-[0.99] ${
                    accountingEntryModal.mode === 'EXPENSE'
                      ? 'bg-rose-600 hover:bg-rose-700'
                      : 'bg-emerald-700 hover:bg-emerald-800'
                  }`}
                >
                  ✓ 장부에 반영하기
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: ⚙️ 회비 · 특별회비 기준 금액 설정 팝업 (LIFO 뒤로가기 연동) */}
      {duesConfigModal && (
        <div
          data-testid="modal-club-dues-config"
          onClick={() => setDuesConfigModal(null)}
          className="fixed inset-0 z-[125] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl w-full max-w-sm shadow-2xl border-2 border-amber-500 overflow-hidden"
          >
            <div className="px-4 py-3 bg-gradient-to-r from-amber-800 via-amber-700 to-emerald-800 text-white flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setDuesConfigModal(null)}
                className="px-2.5 py-1 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-black cursor-pointer shrink-0"
              >
                ← 이전
              </button>
              <div className="min-w-0 flex-1 text-center">
                <h4 className="font-black text-sm truncate">⚙️ 회비 기준 금액 설정</h4>
                <p className="text-[10.5px] text-amber-100 font-bold truncate">
                  {duesConfigModal.clubName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDuesConfigModal(null)}
                className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-xs cursor-pointer shrink-0"
              >
                ✕
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs max-h-[75vh] overflow-y-auto">
              {/* 클럽별 필수 회비 운영 옵션 (있음 ON / 없음 OFF) */}
              <div className="p-3 rounded-2xl bg-emerald-50/75 border border-emerald-200 space-y-2.5">
                <span className="font-black text-emerald-950 block">
                  ✅ 우리 클럽 회비 운영 항목 (ON 항목만 미납 체크)
                </span>

                {/* 1. 입회비 (최초 1회) */}
                <div className="bg-white rounded-xl p-2.5 border border-stone-200 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="font-black text-stone-900">🎟️ 입회비 (가입 시 1회)</div>
                      <div className="text-[10.5px] text-stone-500">1회 납부하면 평생 미납 안 뜸</div>
                    </div>
                    <button
                      type="button"
                      data-testid="toggle-policy-join-fee"
                      onClick={() =>
                        setDuesConfigModal((prev) =>
                          prev ? { ...prev, useJoinFee: !prev.useJoinFee } : prev
                        )
                      }
                      className={`px-2.5 py-1 rounded-full text-[11px] font-black cursor-pointer transition shrink-0 ${
                        duesConfigModal.useJoinFee
                          ? 'bg-emerald-700 text-white'
                          : 'bg-stone-200 text-stone-600'
                      }`}
                    >
                      {duesConfigModal.useJoinFee ? '있음 ON' : '없음 OFF'}
                    </button>
                  </div>
                  {duesConfigModal.useJoinFee && (
                    <div className="flex items-center gap-2 pt-1 border-t border-stone-100">
                      <span className="text-[11px] font-bold text-stone-600 shrink-0">기준 금액:</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        data-testid="input-config-join-fee"
                        value={Number(duesConfigModal.joinFeeAmount.replace(/\D/g, '') || 0).toLocaleString()}
                        onChange={(e) =>
                          setDuesConfigModal((prev) =>
                            prev ? { ...prev, joinFeeAmount: e.target.value.replace(/\D/g, '') } : prev
                          )
                        }
                        className="flex-1 px-2.5 py-1 bg-stone-50 border border-stone-300 rounded-lg font-mono font-black text-stone-900"
                      />
                    </div>
                  )}
                </div>

                {/* 2. 연회비 (매년 1회 자동 갱신) */}
                <div className="bg-white rounded-xl p-2.5 border border-stone-200 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="font-black text-stone-900">📅 연회비 (매년 1회 갱신)</div>
                      <div className="text-[10.5px] text-stone-500">해가 바뀌면 자동으로 새 연도 미납 표시</div>
                    </div>
                    <button
                      type="button"
                      data-testid="toggle-policy-annual-dues"
                      onClick={() =>
                        setDuesConfigModal((prev) =>
                          prev ? { ...prev, useAnnualDues: !prev.useAnnualDues } : prev
                        )
                      }
                      className={`px-2.5 py-1 rounded-full text-[11px] font-black cursor-pointer transition shrink-0 ${
                        duesConfigModal.useAnnualDues
                          ? 'bg-emerald-700 text-white'
                          : 'bg-stone-200 text-stone-600'
                      }`}
                    >
                      {duesConfigModal.useAnnualDues ? '있음 ON' : '없음 OFF'}
                    </button>
                  </div>
                  {duesConfigModal.useAnnualDues && (
                    <div className="flex items-center gap-2 pt-1 border-t border-stone-100">
                      <span className="text-[11px] font-bold text-stone-600 shrink-0">기준 금액:</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        data-testid="input-config-annual-dues"
                        value={Number(duesConfigModal.annualDuesAmount.replace(/\D/g, '') || 0).toLocaleString()}
                        onChange={(e) =>
                          setDuesConfigModal((prev) =>
                            prev ? { ...prev, annualDuesAmount: e.target.value.replace(/\D/g, '') } : prev
                          )
                        }
                        className="flex-1 px-2.5 py-1 bg-stone-50 border border-stone-300 rounded-lg font-mono font-black text-stone-900"
                      />
                    </div>
                  )}
                </div>

                {/* 3. 월회비 (매월 자동 갱신) */}
                <div className="bg-white rounded-xl p-2.5 border border-stone-200 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="font-black text-stone-900">🗓️ 월회비 (매월 1일 갱신)</div>
                      <div className="text-[10.5px] text-stone-500">이번 달 미납 시 월별 미납으로 표시</div>
                    </div>
                    <button
                      type="button"
                      data-testid="toggle-policy-monthly-dues"
                      onClick={() =>
                        setDuesConfigModal((prev) =>
                          prev ? { ...prev, useMonthlyDues: !prev.useMonthlyDues } : prev
                        )
                      }
                      className={`px-2.5 py-1 rounded-full text-[11px] font-black cursor-pointer transition shrink-0 ${
                        duesConfigModal.useMonthlyDues
                          ? 'bg-emerald-700 text-white'
                          : 'bg-stone-200 text-stone-600'
                      }`}
                    >
                      {duesConfigModal.useMonthlyDues ? '있음 ON' : '없음 OFF'}
                    </button>
                  </div>
                  {duesConfigModal.useMonthlyDues && (
                    <div className="flex items-center gap-2 pt-1 border-t border-stone-100">
                      <span className="text-[11px] font-bold text-stone-600 shrink-0">기준 금액:</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        data-testid="input-config-monthly-dues"
                        value={Number(duesConfigModal.defaultMonthlyDuesAmount.replace(/\D/g, '') || 0).toLocaleString()}
                        onChange={(e) =>
                          setDuesConfigModal((prev) =>
                            prev ? { ...prev, defaultMonthlyDuesAmount: e.target.value.replace(/\D/g, '') } : prev
                          )
                        }
                        className="flex-1 px-2.5 py-1 bg-stone-50 border border-stone-300 rounded-lg font-mono font-black text-stone-900"
                      />
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label className="font-black text-stone-700 block mb-1 text-[11px]">🏆 기본 게임 참가비 (원 · 시합별 별도 체크)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  data-testid="input-config-game-fee"
                  value={Number(duesConfigModal.defaultGameEntryFee.replace(/\D/g, '') || 0).toLocaleString()}
                  onChange={(e) =>
                    setDuesConfigModal((prev) =>
                      prev ? { ...prev, defaultGameEntryFee: e.target.value.replace(/\D/g, '') } : prev
                    )
                  }
                  className="w-full px-2.5 py-2 bg-stone-50 border border-stone-300 rounded-xl font-mono font-black text-stone-900"
                />
              </div>

              <div className="p-3 rounded-2xl bg-amber-50/75 border border-amber-200 space-y-2">
                <span className="font-black text-amber-950 block">⭐ 직책별 특별회비 자동 기준액 (자율 · 미납 제외)</span>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { key: 'specialPresident' as const, label: '👑 회장' },
                    { key: 'specialVicePresident' as const, label: '🥈 부회장' },
                    { key: 'specialDirector' as const, label: '🏛️ 이사·감사·임원' },
                    { key: 'specialManager' as const, label: '📋 총무' },
                    { key: 'specialMember' as const, label: '👤 일반회원' },
                  ].map((item) => (
                    <div key={item.key}>
                      <label className="text-[10.5px] font-bold text-stone-700 block mb-0.5">{item.label}</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={Number(duesConfigModal[item.key].replace(/\D/g, '') || 0).toLocaleString()}
                        onChange={(e) =>
                          setDuesConfigModal((prev) =>
                            prev ? { ...prev, [item.key]: e.target.value.replace(/\D/g, '') } : prev
                          )
                        }
                        className="w-full px-2.5 py-1.5 bg-white border border-amber-300 rounded-xl font-mono font-black text-stone-900"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="p-3 bg-stone-50 border-t border-stone-200 grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setDuesConfigModal(null)}
                className="py-2.5 rounded-xl bg-stone-200 hover:bg-stone-300 text-stone-800 font-black text-xs cursor-pointer"
              >
                취소
              </button>
              <button
                type="button"
                data-testid="btn-save-dues-config"
                onClick={() => {
                  const toNum = (s: string) => Math.max(0, parseInt(s.replace(/\D/g, ''), 10) || 0);
                  const updated = ClubStorage.updateClubDuesSettings(duesConfigModal.clubId, {
                    duesPolicy: {
                      useJoinFee: duesConfigModal.useJoinFee,
                      useAnnualDues: duesConfigModal.useAnnualDues,
                      useMonthlyDues: duesConfigModal.useMonthlyDues,
                    },
                    joinFeeAmount: toNum(duesConfigModal.joinFeeAmount),
                    annualDuesAmount: toNum(duesConfigModal.annualDuesAmount),
                    defaultMonthlyDuesAmount: toNum(duesConfigModal.defaultMonthlyDuesAmount),
                    defaultGameEntryFee: toNum(duesConfigModal.defaultGameEntryFee),
                    specialDuesByRole: {
                      PRESIDENT: toNum(duesConfigModal.specialPresident),
                      VICE_PRESIDENT: toNum(duesConfigModal.specialVicePresident),
                      DIRECTOR: toNum(duesConfigModal.specialDirector),
                      MANAGER: toNum(duesConfigModal.specialManager),
                      MEMBER: toNum(duesConfigModal.specialMember),
                    },
                  });
                  if (updated) {
                    if (managingClub?.id === updated.id) setManagingClub({ ...updated });
                    if (selectedClubDetail?.id === updated.id) setSelectedClubDetail({ ...updated });
                    refreshAllData();
                    showToast('✅ 연회비 · 월회비 · 특별회비 · 게임 참가비 기준이 저장되었습니다.');
                  }
                  setDuesConfigModal(null);
                }}
                className="col-span-2 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-black text-xs cursor-pointer shadow-xs"
              >
                ✓ 기준 금액 저장
              </button>
            </div>
          </div>
        </div>
      )}

      {gameFeeModalCtx && (
        <ClubGameFeeModal
          isOpen={Boolean(gameFeeModalCtx)}
          onClose={() => setGameFeeModalCtx(null)}
          club={gameFeeModalCtx.club}
          gameId={gameFeeModalCtx.gameId}
          gameTitle={gameFeeModalCtx.gameTitle}
          gameDate={gameFeeModalCtx.gameDate}
          playerNames={gameFeeModalCtx.playerNames}
          initialFeePerPlayer={gameFeeModalCtx.initialFeePerPlayer}
          initialPaidNames={gameFeeModalCtx.initialPaidNames}
          onSaved={({ club: updClub, totalCollected, paidCount }) => {
            if (managingClub?.id === updClub.id) setManagingClub({ ...updClub });
            if (selectedClubDetail?.id === updClub.id) setSelectedClubDetail({ ...updClub });
            refreshAllData();
            showToast(
              `💰 게임 참가비 ${paidCount}명 (+${totalCollected.toLocaleString()}원)이 회계 장부에 반영되었습니다.`
            );
          }}
        />
      )}
      {memberQuickFieldModal && (
        <div
          data-testid="modal-member-quick-field"
          onClick={() => setMemberQuickFieldModal(null)}
          className="fixed inset-0 z-[105] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl w-full max-w-sm shadow-2xl border-2 border-emerald-500 overflow-hidden"
          >
            <div className="px-4 py-3 bg-emerald-900 text-white flex items-center justify-between">
              <button
                type="button"
                onClick={() => setMemberQuickFieldModal(null)}
                className="px-2 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-black cursor-pointer"
              >
                ← 이전
              </button>
              <span className="font-black text-sm truncate">회원 정보 수정</span>
              <button
                type="button"
                onClick={() => setMemberQuickFieldModal(null)}
                className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-xs cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs">
              <div>
                <label className="font-black text-stone-700 block mb-1">✏️ 이름</label>
                <input
                  type="text"
                  data-testid="input-quick-field-name"
                  autoFocus={memberQuickFieldModal.focus === 'NAME'}
                  value={memberQuickFieldModal.memberName}
                  onChange={(e) =>
                    setMemberQuickFieldModal((prev) => (prev ? { ...prev, memberName: e.target.value } : prev))
                  }
                  placeholder="성함 입력 (예: 고기성)"
                  className="w-full px-3 py-2.5 bg-stone-50 border-2 border-stone-300 rounded-xl text-sm font-black text-stone-900 focus:border-emerald-600 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="font-black text-stone-700 block mb-1">📞 전화번호</label>
                <input
                  type="tel"
                  inputMode="numeric"
                  data-testid="input-quick-field-phone"
                  autoFocus={memberQuickFieldModal.focus === 'PHONE'}
                  value={memberQuickFieldModal.phone}
                  onChange={(e) => {
                    const d = e.target.value.replace(/\D/g, '').slice(0, 11);
                    const f =
                      d.length <= 3
                        ? d
                        : d.length <= 7
                        ? `${d.slice(0, 3)}-${d.slice(3)}`
                        : `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
                    setMemberQuickFieldModal((prev) => (prev ? { ...prev, phone: f } : prev));
                  }}
                  placeholder="010-0000-0000"
                  className="w-full px-3 py-2.5 bg-stone-50 border-2 border-stone-300 rounded-xl text-sm font-mono font-black text-stone-900 focus:border-emerald-600 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="font-black text-stone-700 block mb-1">🎂 생년월일</label>
                <input
                  type="text"
                  inputMode="numeric"
                  data-testid="input-quick-field-birth"
                  autoFocus={memberQuickFieldModal.focus === 'BIRTH'}
                  value={memberQuickFieldModal.birthDate}
                  onChange={(e) => {
                    const raw = e.target.value;
                    const digits = raw.replace(/\D/g, '').slice(0, 8);
                    const formatted =
                      digits.length === 8
                        ? `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`
                        : raw;
                    setMemberQuickFieldModal((prev) => (prev ? { ...prev, birthDate: formatted } : prev));
                  }}
                  placeholder="예: 1958-03-15 (또는 19580315)"
                  className="w-full px-3 py-2.5 bg-stone-50 border-2 border-stone-300 rounded-xl text-sm font-mono font-black text-stone-900 focus:border-emerald-600 focus:outline-hidden"
                />
              </div>

              <button
                type="button"
                data-testid="btn-save-quick-field"
                onClick={() => {
                  const cleanNm = memberQuickFieldModal.memberName.trim();
                  if (cleanNm.length < 2) {
                    showToast('⚠️ 이름을 2글자 이상 입력해 주세요.');
                    return;
                  }
                  const phoneDigits = memberQuickFieldModal.phone.replace(/\D/g, '');
                  if (phoneDigits.length > 0 && phoneDigits.length < 10) {
                    showToast('⚠️ 전화번호는 10~11자리로 입력하거나 비워두세요.');
                    return;
                  }
                  const updated = ClubStorage.updateMemberProfile(
                    memberQuickFieldModal.clubId,
                    memberQuickFieldModal.memberId,
                    {
                      name: cleanNm,
                      phone: memberQuickFieldModal.phone,
                      birthDate: memberQuickFieldModal.birthDate,
                    }
                  );
                  if (!updated) {
                    showToast('⚠️ 이미 같은 이름의 회원이 등록되어 있습니다.');
                    return;
                  }
                  if (managingClub?.id === updated.id) setManagingClub({ ...updated });
                  if (selectedClubDetail?.id === updated.id) setSelectedClubDetail({ ...updated });
                  refreshAllData();
                  setMemberQuickFieldModal(null);
                  showToast(`✅ '${cleanNm}' 님 정보가 저장되었습니다.`);
                }}
                className="w-full py-3 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white font-black text-sm cursor-pointer shadow-md"
              >
                ✓ 저장
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: 회원 명부 내 1초 회원 직접 추가 팝업 (단계별 팝업창 UX 표준 · LIFO 뒤로가기 연동) */}
      {detailAddMemberModalOpen && selectedClubDetail && (
        <div
          data-testid="modal-detail-add-member"
          onClick={() => setDetailAddMemberModalOpen(false)}
          className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl w-full max-w-sm shadow-2xl border-2 border-emerald-500 overflow-hidden"
          >
            <div className="px-4 py-3 bg-emerald-900 text-white flex items-center justify-between">
              <button
                type="button"
                onClick={() => setDetailAddMemberModalOpen(false)}
                className="px-2 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-black cursor-pointer"
              >
                ← 이전
              </button>
              <span className="font-black text-sm">+ 회원 명부 추가</span>
              <button
                type="button"
                onClick={() => setDetailAddMemberModalOpen(false)}
                className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-xs cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs">
              <div>
                <label className="font-black text-stone-700 block mb-1">회원 성함 (한 줄에 여러 명도 가능)</label>
                <input
                  type="text"
                  data-testid="input-detail-add-member-name"
                  value={detailNewMemberName}
                  onChange={(e) => setDetailNewMemberName(e.target.value)}
                  placeholder="예: 홍길동 (또는 김철수, 이영희)"
                  className="w-full px-3 py-2.5 bg-stone-50 border-2 border-stone-300 rounded-xl text-sm font-black text-stone-900 focus:border-emerald-600 focus:outline-hidden"
                />
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => setDetailNewMemberGender('M')}
                    className={`py-2 rounded-xl font-black border cursor-pointer ${
                      detailNewMemberGender === 'M'
                        ? 'bg-blue-600 text-white border-blue-700'
                        : 'bg-stone-50 text-stone-600 border-stone-200'
                    }`}
                  >
                    남자
                  </button>
                  <button
                    type="button"
                    onClick={() => setDetailNewMemberGender('F')}
                    className={`py-2 rounded-xl font-black border cursor-pointer ${
                      detailNewMemberGender === 'F'
                        ? 'bg-pink-600 text-white border-pink-700'
                        : 'bg-stone-50 text-stone-600 border-stone-200'
                    }`}
                  >
                    여자
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setDetailNewMemberSenior((v) => !v)}
                  className={`py-2 rounded-xl font-black border cursor-pointer ${
                    detailNewMemberSenior
                      ? 'bg-amber-500 text-stone-950 border-amber-600'
                      : 'bg-stone-50 text-stone-600 border-stone-200'
                  }`}
                >
                  {detailNewMemberSenior ? '👴 시니어부 ✓' : '일반부'}
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { key: 'MEMBER', label: '일반 회원' },
                    { key: 'MANAGER', label: '📋 총무' },
                    { key: 'PRESIDENT', label: '👑 회장' },
                  ] as const
                ).map((rOpt) => (
                  <button
                    key={rOpt.key}
                    type="button"
                    onClick={() => setDetailNewMemberRole(rOpt.key)}
                    className={`py-2 rounded-xl font-black border cursor-pointer ${
                      detailNewMemberRole === rOpt.key
                        ? 'bg-emerald-700 text-white border-emerald-800'
                        : 'bg-stone-50 text-stone-600 border-stone-200'
                    }`}
                  >
                    {rOpt.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                data-testid="btn-detail-submit-add-member"
                disabled={!detailNewMemberName.trim()}
                onClick={() => {
                  const names = detailNewMemberName
                    .split(/[,/\n]+/)
                    .map((s) => s.trim())
                    .filter((s) => s.length >= 2);
                  if (names.length === 0) return;
                  const entries = names.map((nm, idx) => ({
                    name: nm,
                    gender: detailNewMemberGender,
                    isSeniorOverride: detailNewMemberSenior ? true : undefined,
                    role: idx === 0 ? detailNewMemberRole : ('MEMBER' as const),
                  }));
                  const res = ClubStorage.registerOfflineMembers(selectedClubDetail.id, entries);
                  if (res.club) {
                    if (detailNewMemberRole === 'PRESIDENT' || detailNewMemberRole === 'MANAGER') {
                      const addedMem = res.club.members.find((m) => m.name.trim() === names[0]);
                      if (addedMem) {
                        ClubStorage.updateMemberRole(selectedClubDetail.id, addedMem.id, detailNewMemberRole);
                      }
                    }
                    const latest = ClubStorage.getClubById(selectedClubDetail.id) || res.club;
                    setSelectedClubDetail({ ...latest });
                    refreshAllData();
                    setDetailAddMemberModalOpen(false);
                    showToast(`✅ 회원 명부에 ${res.addedCount}명이 추가되었습니다!`);
                  }
                }}
                className="w-full py-3 rounded-2xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 text-white font-black text-sm cursor-pointer shadow-md"
              >
                ✓ 명부에 바로 등록
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: 클럽 환경 설정표 모달 (톱니바퀴 모양 누르면 열림) */}
      {/* ========================================================================= */}
      {clubSettingModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl border border-stone-200 overflow-hidden">
            {/* 상단 헤더 */}
            <div className="bg-gradient-to-r from-stone-800 to-stone-950 text-white p-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-xl bg-stone-700/80 border border-stone-600 flex items-center justify-center text-sm shadow-inner">
                  ⚙️
                </span>
                <div>
                  <h3 className="font-black text-base">{isJapanese ? 'クラブ環境設定' : '클럽 환경 설정'}</h3>
                  <p className="text-[11px] text-stone-300 font-medium">
                    {clubSettingModal.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setClubSettingModal(null);
                  setIsEditingClubInfo(false);
                }}
                className="text-stone-400 hover:text-white p-1 rounded-lg cursor-pointer transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 space-y-4 max-h-[75vh] overflow-y-auto text-xs text-stone-800">
              {isClubExecutive(clubSettingModal) && (
                <button
                  type="button"
                  data-testid="btn-open-member-management-from-settings"
                  onClick={() => {
                    const targetClub = clubSettingModal;
                    setClubSettingModal(null);
                    setIsEditingClubInfo(false);
                    handleOpenClubManagement(targetClub, 'MEMBERS');
                  }}
                  className="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-emerald-700 to-teal-700 hover:from-emerald-800 hover:to-teal-800 text-white font-black text-xs shadow-sm flex items-center justify-between cursor-pointer active:scale-[0.99] transition"
                >
                  <span className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-amber-300" />
                    <span>{isJapanese ? '👥 総務・人員管理を開く（追加・削除・役職）' : '👥 총무 인원관리 열기 (인원 추가 · 삭제 · 직책)'}</span>
                  </span>
                  <span className="text-amber-300 font-black">❯</span>
                </button>
              )}

              {/* 1. 클럽 제원 및 기본 정보 표 (이름·홈구장·지역·연락처·소개 수정 가능) */}
              <div className="bg-stone-50 rounded-2xl p-3.5 border border-stone-200 space-y-2.5">
                <div className="text-xs font-black text-stone-900 flex items-center justify-between gap-1.5 border-b border-stone-200 pb-2">
                  <span className="flex items-center gap-1.5">
                    <span>📋</span>
                    <span>{isJapanese ? 'クラブ基本情報表' : '클럽 기본 제원 표'}</span>
                  </span>
                  {isClubExecutive(clubSettingModal) && !isEditingClubInfo && (
                    <button
                      type="button"
                      data-testid="btn-edit-club-basic-info"
                      onClick={() => {
                        setEditClubName(clubSettingModal.name || '');
                        setEditClubRegion(clubSettingModal.region || '');
                        setEditClubHomeCourseId(clubSettingModal.homeCourseId || '');
                        setEditClubHomeCourseName(clubSettingModal.homeCourseName || '');
                        setEditClubContactPhone(clubSettingModal.contactPhone || '');
                        setEditClubDescription(clubSettingModal.description || '');
                        setIsEditingClubInfo(true);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black cursor-pointer transition active:scale-95"
                    >
                      ✏️ 정보 수정
                    </button>
                  )}
                </div>

                {isEditingClubInfo ? (
                  <div className="space-y-2.5 text-xs">
                    <div>
                      <label className="text-[11px] font-black text-stone-700 block mb-1">클럽 이름 *</label>
                      <input
                        type="text"
                        data-testid="input-edit-club-name"
                        value={editClubName}
                        onChange={(e) => setEditClubName(e.target.value)}
                        placeholder="클럽 이름 입력"
                        className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-stone-900 font-bold focus:outline-hidden focus:border-emerald-600"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[11px] font-black text-stone-700 block mb-1">활동 지역</label>
                        <input
                          type="text"
                          data-testid="input-edit-club-region"
                          value={editClubRegion}
                          onChange={(e) => setEditClubRegion(e.target.value)}
                          placeholder="예: 경북 구미"
                          className="w-full px-2.5 py-2 rounded-xl border border-stone-300 bg-white text-stone-900 font-bold focus:outline-hidden focus:border-emerald-600"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-black text-stone-700 block mb-1">문의 연락처</label>
                        <input
                          type="text"
                          data-testid="input-edit-club-phone"
                          value={editClubContactPhone}
                          onChange={(e) => setEditClubContactPhone(e.target.value)}
                          placeholder="010-0000-0000"
                          className="w-full px-2.5 py-2 rounded-xl border border-stone-300 bg-white text-stone-900 font-bold focus:outline-hidden focus:border-emerald-600"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-black text-stone-700">홈 구장</label>
                        <button
                          type="button"
                          data-testid="btn-open-club-edit-course-search"
                          onClick={() => {
                            setClubEditCourseQuery('');
                            setShowClubEditCourseSearchModal(true);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-black flex items-center gap-1 cursor-pointer transition active:scale-95"
                        >
                          <Search className="w-3 h-3" />
                          <span>구장 검색</span>
                        </button>
                      </div>
                      <input
                        type="text"
                        data-testid="input-edit-club-homecourse"
                        value={editClubHomeCourseName}
                        onChange={(e) => setEditClubHomeCourseName(e.target.value)}
                        placeholder="구장 검색 버튼을 누르거나 직접 입력하세요"
                        className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-stone-900 font-bold focus:outline-hidden focus:border-emerald-600"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-black text-stone-700 block mb-1">클럽 소개글</label>
                      <textarea
                        rows={2}
                        data-testid="input-edit-club-desc"
                        value={editClubDescription}
                        onChange={(e) => setEditClubDescription(e.target.value)}
                        placeholder="클럽 소개, 모임 일정 등을 입력하세요"
                        className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-stone-900 font-medium focus:outline-hidden focus:border-emerald-600 resize-none"
                      />
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setIsEditingClubInfo(false)}
                        className="flex-1 py-2 rounded-xl bg-stone-200 hover:bg-stone-300 text-stone-800 font-black cursor-pointer"
                      >
                        취소
                      </button>
                      <button
                        type="button"
                        data-testid="btn-save-club-basic-info"
                        onClick={() => {
                          if (!editClubName.trim()) {
                            showToast('⚠️ 클럽 이름을 입력해 주세요.');
                            return;
                          }
                          const updated = ClubStorage.updateClubBasicInfo(clubSettingModal.id, {
                            name: editClubName.trim(),
                            region: editClubRegion.trim(),
                            homeCourseId: editClubHomeCourseId || clubSettingModal.homeCourseId,
                            homeCourseName: editClubHomeCourseName.trim() || clubSettingModal.homeCourseName,
                            contactPhone: editClubContactPhone.trim(),
                            description: editClubDescription.trim(),
                          });
                          if (updated) {
                            setClubSettingModal({ ...updated });
                            refreshAllData();
                            setIsEditingClubInfo(false);
                            showToast(`✅ '${updated.name}' 클럽 정보가 수정되었습니다.`);
                          }
                        }}
                        className="flex-[2] py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black shadow-sm cursor-pointer"
                      >
                        💾 저장하기
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div className="p-2 rounded-xl bg-white border border-stone-200/80">
                      <span className="text-stone-400 font-bold block text-[10px]">{isJapanese ? '所属クラブ' : '소속 클럽'}</span>
                      <span className="font-black text-stone-800 truncate block">{clubSettingModal.name}</span>
                    </div>
                    <div className="p-2 rounded-xl bg-white border border-stone-200/80">
                      <span className="text-stone-400 font-bold block text-[10px]">{isJapanese ? 'ホームコース' : '홈 구장'}</span>
                      <span className="font-black text-stone-800 truncate block">{clubSettingModal.homeCourseName}</span>
                    </div>
                    <div className="p-2 rounded-xl bg-white border border-stone-200/80">
                      <span className="text-stone-400 font-bold block text-[10px]">{isJapanese ? '会長 / 総務' : '회장 / 총무'}</span>
                      <span className="font-bold text-stone-700 truncate block">
                        {clubSettingModal.presidentName || (isJapanese ? '未指定' : '미지정')} / {clubSettingModal.managerName || (isJapanese ? '未指定' : '미지정')}
                      </span>
                    </div>
                    <div className="p-2 rounded-xl bg-white border border-stone-200/80">
                      <span className="text-stone-400 font-bold block text-[10px]">{isJapanese ? '登録会員' : '등록 회원'}</span>
                      <span className="font-black text-emerald-700 block">{clubSettingModal.memberCount}{isJapanese ? '名' : '명'}</span>
                    </div>
                  </div>
                )}
              </div>

              {/* 2. 클럽 알림 및 기능 설정표 */}
              <div className="bg-white rounded-2xl p-3.5 border border-stone-200 space-y-3">
                <div className="text-xs font-black text-stone-900 flex items-center gap-1.5 border-b border-stone-200 pb-2">
                  <Bell className="w-3.5 h-3.5 text-stone-600" />
                  <span>{isJapanese ? '通知および便利機能' : '알림 및 편의 기능'}</span>
                </div>

                <div className="flex items-center justify-between py-1.5 pb-2 border-b border-stone-100 gap-2">
                  <div>
                    <div className="font-black text-stone-900 flex items-center gap-1.5">
                      <span>📢 {isJapanese ? '公開会員募集' : '외부 클럽 공개 (회원 모집)'}</span>
                      <span
                        className={`text-[10px] font-black px-1.5 py-0.5 rounded-full ${
                          clubSettingModal.isPublic === true &&
                          clubSettingModal.publicRecruitConfirmed === true &&
                          clubSettingModal.recruitStatus !== 'CLOSED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-stone-200 text-stone-600'
                        }`}
                      >
                        {clubSettingModal.isPublic === true &&
                        clubSettingModal.publicRecruitConfirmed === true &&
                        clubSettingModal.recruitStatus !== 'CLOSED'
                          ? (isJapanese ? '公開中' : '외부 노출 ON')
                          : (isJapanese ? '非公開' : '비공개 (기본)')}
                      </span>
                    </div>
                    <div className="text-[11px] text-stone-500 mt-0.5">
                      {clubSettingModal.isPublic === true &&
                      clubSettingModal.publicRecruitConfirmed === true &&
                      clubSettingModal.recruitStatus !== 'CLOSED'
                        ? (isJapanese ? 'クラブ検索に表示され誰でも加入申請可能' : '전국 클럽 찾아보기에 노출되어 외부 가입 신청 가능')
                        : (isJapanese ? '外部検索に非表示 (招待状・直接登録専用)' : '외부에 노출 안 됨 (초청장·총무 직접 등록 전용)')}
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid="toggle-club-public-recruit"
                    onClick={() => {
                      const currentlyPublic =
                        clubSettingModal.isPublic === true &&
                        clubSettingModal.publicRecruitConfirmed === true &&
                        clubSettingModal.recruitStatus !== 'CLOSED';
                      if (!currentlyPublic) {
                        setConfirmPublicRecruitClub(clubSettingModal);
                        return;
                      }
                      const updated = ClubStorage.updateClubPublicRecruit(clubSettingModal.id, false);
                      if (updated) {
                        setClubSettingModal(updated);
                        if (managingClub?.id === updated.id) setManagingClub(updated);
                        refreshAllData();
                        showToast(`🔒 '${updated.name}' 비공개로 전환했습니다. (외부 검색·모집 목록에서 숨김)`);
                      }
                    }}
                    className={`w-11 h-6 rounded-full transition-colors cursor-pointer p-0.5 flex items-center shrink-0 ${
                      clubSettingModal.isPublic === true &&
                      clubSettingModal.publicRecruitConfirmed === true &&
                      clubSettingModal.recruitStatus !== 'CLOSED'
                        ? 'bg-emerald-600 justify-end'
                        : 'bg-stone-300 justify-start'
                    }`}
                  >
                    <div className="w-5 h-5 rounded-full bg-white shadow-md" />
                  </button>
                </div>

                <div className="flex items-center justify-between py-1">
                  <div>
                    <div className="font-bold text-stone-900">{isJapanese ? 'クラブ告知＆招集マッチ通知' : '클럽 공지 및 번개 라운드 알림'}</div>
                    <div className="text-[11px] text-stone-500">{isJapanese ? '会員募集、月例会通知を受信' : '회원 모집, 월례회 알림 수신'}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const nextVal = !clubNoticeAlertEnabled;
                      setClubNoticeAlertEnabled(nextVal);
                      try {
                        localStorage.setItem('parkon_club_notice_alert_v1', String(nextVal));
                      } catch {}
                      showToast(
                        nextVal
                          ? '🔔 클럽 공지 및 번개 라운드 알림이 켜졌습니다.'
                          : '🔕 클럽 공지 및 번개 라운드 알림이 꺼졌습니다.'
                      );
                    }}
                    className={`w-11 h-6 rounded-full transition-colors cursor-pointer p-0.5 flex items-center ${
                      clubNoticeAlertEnabled ? 'bg-emerald-600 justify-end' : 'bg-stone-300 justify-start'
                    }`}
                  >
                    <div className="w-5 h-5 rounded-full bg-white shadow-md" />
                  </button>
                </div>

                <div className="flex items-center justify-between py-1 border-t border-stone-100">
                  <div>
                    <div className="font-bold text-stone-900">{isJapanese ? '同伴者リアルタイムスコア同期' : '동반자 실시간 스코어 동기화'}</div>
                    <div className="text-[11px] text-stone-500">{isJapanese ? 'ラウンド時にスコアボードを自動連動' : '라운드 시 스코어보드 자동 연동'}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const nextVal = !clubRealtimeSyncEnabled;
                      setClubRealtimeSyncEnabled(nextVal);
                      try {
                        localStorage.setItem('parkon_club_realtime_sync_v1', String(nextVal));
                      } catch {}
                      showToast(
                        nextVal
                          ? '⚡ 동반자 실시간 스코어 동기화가 켜졌습니다.'
                          : '⏸️ 동반자 실시간 스코어 동기화가 꺼졌습니다.'
                      );
                    }}
                    className={`w-11 h-6 rounded-full transition-colors cursor-pointer p-0.5 flex items-center ${
                      clubRealtimeSyncEnabled ? 'bg-emerald-600 justify-end' : 'bg-stone-300 justify-start'
                    }`}
                  >
                    <div className="w-5 h-5 rounded-full bg-white shadow-md" />
                  </button>
                </div>
              </div>

              {/* 3. 위험 구역: 클럽 회원 관리 (탈퇴) */}
              <div className="bg-rose-50/70 rounded-2xl p-3.5 border border-rose-200 space-y-2.5">
                <div className="flex items-center gap-1.5 text-rose-800 font-black text-xs">
                  <AlertTriangle className="w-4 h-4 text-rose-600" />
                  <span>{isJapanese ? '会員管理およびクラブ退会' : '회원 관리 및 클럽 탈퇴'}</span>
                </div>
                <p className="text-[11px] text-stone-600 leading-relaxed font-medium">
                  {isJapanese ? 'クラブを退会すると所属クラブ一覧から除外され、活動履歴および対抗戦の参加資格が初期化されます。誤って退会しないようご注意ください。' : '클럽에서 탈퇴하시면 내 소속 클럽 목록에서 제외되며, 회원 활동 내역 및 클럽 대항전 참가 자격이 초기화됩니다. 실수로 탈퇴되지 않도록 주의해 주세요.'}
                </p>
                <div className="pt-1 flex items-center justify-end gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setConfirmLeaveTarget(clubSettingModal)}
                    className="px-3 py-2 bg-white hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-300 hover:border-rose-600 font-black rounded-xl text-xs flex items-center gap-1.5 cursor-pointer transition active:scale-95 shadow-2xs"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{isJapanese ? 'クラブを退会する' : '클럽 탈퇴하기'}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="btn-club-delete-open"
                    onClick={() => setConfirmDeleteClubTarget(clubSettingModal)}
                    className="px-3 py-2 bg-rose-600 hover:bg-rose-700 text-white border border-rose-700 font-black rounded-xl text-xs flex items-center gap-1.5 cursor-pointer transition active:scale-95 shadow-2xs"
                  >
                    <span>🗑️ {isJapanese ? 'クラブ削除(解散)' : '클럽 삭제(해산)'}</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="p-3 bg-stone-50 border-t border-stone-200 flex justify-end">
              <button
                type="button"
                onClick={() => setClubSettingModal(null)}
                className="px-4 py-2 bg-stone-200 hover:bg-stone-300 text-stone-800 font-black rounded-xl text-xs cursor-pointer"
              >
                {isJapanese ? '閉じる' : '닫기'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: 클럽 환경 설정 내 전용 구장 검색 팝업 */}
      {showClubEditCourseSearchModal && clubSettingModal && (() => {
        const modeCourses = allCourses.filter((c) =>
          clubSettingModal.sportType === 'GOLF' ? c.sportType === 'GOLF' : c.sportType !== 'GOLF'
        );
        const q = clubEditCourseQuery.trim().toLowerCase();
        const noSpaceQ = q.replace(/\s+/g, '');
        const filtered = !q
          ? modeCourses.slice(0, 40)
          : modeCourses.filter((c) => {
              const name = (c.name || '').toLowerCase();
              const reg = (c.region || '').toLowerCase();
              const addr = (c.address || '').toLowerCase();
              return (
                name.includes(q) ||
                name.replace(/\s+/g, '').includes(noSpaceQ) ||
                reg.includes(q) ||
                addr.includes(q)
              );
            });

        return (
          <div
            data-testid="modal-club-edit-course-search"
            className="fixed inset-0 z-[120] bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fadeIn"
            onClick={() => setShowClubEditCourseSearchModal(false)}
          >
            <div
              className="bg-white rounded-3xl w-full max-w-md shadow-2xl border border-stone-200 overflow-hidden flex flex-col max-h-[85vh]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="bg-gradient-to-r from-emerald-800 to-teal-900 text-white p-4 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2">
                  <Search className="w-5 h-5 text-amber-300" />
                  <div>
                    <h4 className="font-black text-sm">
                      {clubSettingModal.sportType === 'GOLF' ? '일반골프(CC) 구장 검색' : '전국 파크골프장 검색'}
                    </h4>
                    <p className="text-[11px] text-emerald-200">터치하면 클럽 홈 구장에 바로 적용됩니다</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowClubEditCourseSearchModal(false)}
                  className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-3 bg-stone-100 border-b border-stone-200 shrink-0">
                <div className="relative">
                  <Search className="w-4 h-4 text-emerald-600 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    data-testid="input-club-edit-course-query"
                    value={clubEditCourseQuery}
                    onChange={(e) => setClubEditCourseQuery(e.target.value)}
                    placeholder="지명이나 구장 이름을 입력하세요 (예: 구미, 동락, 해평)"
                    className="w-full bg-white text-stone-900 pl-9 pr-8 py-2.5 rounded-xl text-xs sm:text-sm border-2 border-emerald-500/60 focus:outline-hidden focus:border-emerald-600 font-bold"
                    autoFocus
                  />
                  {clubEditCourseQuery && (
                    <button
                      type="button"
                      onClick={() => setClubEditCourseQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              <div className="p-3 space-y-1.5 overflow-y-auto flex-1">
                {filtered.length === 0 ? (
                  <div className="p-8 text-center text-xs text-stone-500 font-bold">
                    &lsquo;{clubEditCourseQuery}&rsquo; 검색 결과가 없습니다.
                  </div>
                ) : (
                  filtered.slice(0, 50).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      data-testid={`btn-select-club-edit-course-${c.id}`}
                      onClick={() => {
                        setEditClubHomeCourseId(c.id);
                        setEditClubHomeCourseName(c.name);
                        if (c.region) setEditClubRegion(c.region);
                        setShowClubEditCourseSearchModal(false);
                      }}
                      className="w-full p-3 rounded-2xl border border-stone-200 hover:border-emerald-500 hover:bg-emerald-50/70 text-left flex items-center justify-between gap-2 transition cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-black text-stone-900 truncate">{c.name}</div>
                        <div className="text-[11px] text-stone-500 font-semibold truncate">
                          📍 {c.region} · {c.totalHoles || 18}홀
                        </div>
                      </div>
                      <span className="text-[11px] font-black text-emerald-700 bg-emerald-100 px-2.5 py-1 rounded-lg shrink-0">
                        선택
                      </span>
                    </button>
                  ))
                )}
              </div>

              <div className="p-3 border-t border-stone-200 bg-stone-50 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowClubEditCourseSearchModal(false)}
                  className="w-full py-2.5 rounded-xl bg-stone-200 hover:bg-stone-300 text-stone-800 text-xs font-black cursor-pointer"
                >
                  ← 이전으로
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ========================================================================= */}
      {/* MODAL: 회원 탈퇴(보관소 이동) / 영구 삭제 선택 확인 팝업 */}
      {/* ========================================================================= */}
      {memberRemoveTarget && (
        <div
          data-testid="modal-member-remove-confirm"
          onClick={() => setMemberRemoveTarget(null)}
          className="fixed inset-0 z-[120] bg-black/85 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl w-full max-w-sm shadow-2xl border-2 border-rose-500 overflow-hidden text-center p-5 space-y-4"
          >
            <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center text-2xl">
              👤
            </div>
            <div className="space-y-1">
              <h3 className="font-black text-base text-stone-900">
                {isJapanese ? '会員 退会・削除処理' : '회원 탈퇴 · 삭제 처리'}
              </h3>
              <p className="text-xs text-stone-700 font-bold">
                <span className="text-rose-600 font-black">{memberRemoveTarget.memberName}</span>{' '}
                {isJapanese ? '会員をどのように処理しますか？' : '회원을 어떻게 처리하시겠습니까?'}
              </p>
            </div>
            <div className="space-y-2">
              <button
                type="button"
                data-testid="btn-confirm-member-archive"
                onClick={() => handleExecuteRemoveMember('ARCHIVE')}
                className="w-full py-2.5 px-3 bg-amber-500 hover:bg-amber-600 text-stone-950 font-black text-xs rounded-xl cursor-pointer transition shadow-2xs"
              >
                🔐 {isJapanese ? '退会処理 (アーカイブ保管)' : '탈퇴 처리 (비밀 보관소에 이력 보관)'}
              </button>
              <button
                type="button"
                data-testid="btn-confirm-member-delete"
                onClick={() => handleExecuteRemoveMember('DELETE')}
                className="w-full py-2.5 px-3 bg-rose-600 hover:bg-rose-700 text-white font-black text-xs rounded-xl cursor-pointer transition shadow-2xs"
              >
                🗑️ {isJapanese ? '会員を完全削除' : '회원 영구 삭제 (완전 삭제)'}
              </button>
              <button
                type="button"
                onClick={() => setMemberRemoveTarget(null)}
                className="w-full py-2.5 px-3 bg-stone-100 hover:bg-stone-200 text-stone-700 font-black text-xs rounded-xl cursor-pointer transition"
              >
                {isJapanese ? 'キャンセル' : '취소'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: 👥 1촌 번개 인원 직접 추가 팝업 (1촌 명단 + 오프라인 이름 입력, LIFO 뒤로가기 연동) */}
      {ltnManageModal && (() => {
        const liveRound = lightningRounds.find((r) => r.id === ltnManageModal.id) || ltnManageModal;
        const acceptedNames = new Set(
          (liveRound.acceptedPlayers || liveRound.currentPlayers || []).map((p) => p.name.trim())
        );

        return (
          <div
            data-testid="modal-1chon-direct-manage"
            onClick={() => setLtnManageModal(null)}
            className="fixed inset-0 z-[115] bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-3xl w-full max-w-md shadow-2xl border-2 border-emerald-600 overflow-hidden flex flex-col max-h-[85vh]"
            >
              <div className="px-4 py-3 bg-emerald-800 text-white flex items-center justify-between shrink-0">
                <button
                  type="button"
                  onClick={() => setLtnManageModal(null)}
                  className="px-2 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-black cursor-pointer"
                >
                  ← 이전
                </button>
                <span className="font-black text-sm">👥 1촌 · 오프라인 인원 추가</span>
                <button
                  type="button"
                  onClick={() => setLtnManageModal(null)}
                  className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-xs cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="p-4 space-y-3 overflow-y-auto text-xs">
                <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-3 space-y-2">
                  <div className="font-black text-indigo-950">✏️ 오프라인 인원 직접 입력 추가</div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={ltnManageOfflineInput}
                      onChange={(e) => setLtnManageOfflineInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && ltnManageOfflineInput.trim()) {
                          e.preventDefault();
                          const nm = ltnManageOfflineInput.trim();
                          if (CompanionStorage.acceptLightningRound(liveRound.id, nm)) {
                            setLightningRounds(CompanionStorage.getLightningRounds());
                            setLtnManageOfflineInput('');
                            showToast(`✅ '${nm}'님을 번개 명단에 추가했습니다.`);
                          }
                        }
                      }}
                      placeholder="이름 입력 (예: 홍길동)"
                      className="flex-1 px-3 py-2 bg-white border border-indigo-300 rounded-xl font-black text-stone-900"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const nm = ltnManageOfflineInput.trim();
                        if (!nm) return;
                        if (CompanionStorage.acceptLightningRound(liveRound.id, nm)) {
                          setLightningRounds(CompanionStorage.getLightningRounds());
                          setLtnManageOfflineInput('');
                          showToast(`✅ '${nm}'님을 번개 명단에 추가했습니다.`);
                        } else {
                          showToast('이미 참가 중이거나 정원이 마감되었습니다.');
                        }
                      }}
                      className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-black rounded-xl cursor-pointer shrink-0"
                    >
                      + 추가
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="font-black text-stone-900">💚 내 1촌 명단에서 터치로 추가 ({companions.length}명)</div>
                  <div className="grid grid-cols-2 gap-1.5 max-h-52 overflow-y-auto">
                    {companions.map((c) => {
                      const isAdded = acceptedNames.has(c.companionName.trim());
                      return (
                        <button
                          key={c.id}
                          type="button"
                          disabled={isAdded}
                          onClick={() => {
                            if (CompanionStorage.acceptLightningRound(liveRound.id, c.companionName)) {
                              setLightningRounds(CompanionStorage.getLightningRounds());
                              showToast(`✅ 1촌 '${c.companionName}'님을 추가했습니다.`);
                            }
                          }}
                          className={`px-2.5 py-2 rounded-xl border text-left font-black flex items-center justify-between ${
                            isAdded
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-700 opacity-75 cursor-not-allowed'
                              : 'bg-white hover:bg-emerald-50 border-stone-200 text-stone-800 cursor-pointer'
                          }`}
                        >
                          <span className="truncate">{c.companionName}</span>
                          <span className="text-[10px] shrink-0">{isAdded ? '참가중' : '+ 추가'}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="p-3 bg-stone-50 border-t border-stone-200 shrink-0">
                <button
                  type="button"
                  onClick={() => setLtnManageModal(null)}
                  className="w-full py-3 bg-emerald-700 hover:bg-emerald-800 text-white font-black text-xs rounded-2xl cursor-pointer"
                >
                  ✓ 완료
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* MODAL: 👥 클럽원 전용 번개 방장 인원 직접 추가 · 관리 팝업 (LIFO 뒤로가기 연동) */}
      {flashManageModal && (() => {
        const targetClub = clubs.find((c) => c.id === flashManageModal.clubId) || myClubs[0];
        const liveFlash = flashGatherings.find((f) => f.id === flashManageModal.id) || flashManageModal;
        const alreadyNames = new Set(
          liveFlash.currentParticipants.map((p) => p.name.replace(/\(개설자\)|\(본인\)/g, '').trim())
        );
        const clubMembers = (targetClub?.members || []).filter((m) => {
          const cleanM = m.name.replace(/\(본인\)/g, '').trim();
          if (!flashMemberSearch.trim()) return true;
          return cleanM.toLowerCase().includes(flashMemberSearch.trim().toLowerCase());
        });

        return (
          <div
            data-testid="modal-flash-direct-manage"
            onClick={() => setFlashManageModal(null)}
            className="fixed inset-0 z-[115] bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-3xl w-full max-w-md shadow-2xl border-2 border-indigo-500 overflow-hidden flex flex-col max-h-[86vh]"
            >
              <div className="px-4 py-3 bg-indigo-900 text-white flex items-center justify-between shrink-0">
                <button
                  type="button"
                  onClick={() => setFlashManageModal(null)}
                  className="px-2 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-black cursor-pointer"
                >
                  ← 이전
                </button>
                <span className="font-black text-sm">👥 번개 인원 직접 추가 · 관리</span>
                <button
                  type="button"
                  onClick={() => setFlashManageModal(null)}
                  className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-xs cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="p-4 space-y-3 overflow-y-auto text-xs">
                {/* 1. 게스트/직접 이름 입력 추가 */}
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 space-y-2">
                  <div className="font-black text-amber-950">✏️ 이름 직접 입력해서 바로 추가</div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      data-testid="input-flash-direct-guest-name"
                      value={flashAddGuestName}
                      onChange={(e) => setFlashAddGuestName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && flashAddGuestName.trim()) {
                          e.preventDefault();
                          const clean = flashAddGuestName.trim();
                          const res = ClubStorage.addFlashParticipantsBatch(liveFlash.id, [{ name: clean }]);
                          if (res.addedCount + res.waitCount > 0) {
                            refreshAllData();
                            setFlashAddGuestName('');
                            showToast(`✅ '${clean}'님을 번개 명단에 추가했습니다.`);
                          } else {
                            showToast('이미 참가 중이거나 추가할 수 없습니다.');
                          }
                        }
                      }}
                      placeholder="동반자 이름 입력 (예: 홍길동)"
                      className="flex-1 px-3 py-2 bg-white border border-amber-300 rounded-xl font-black text-stone-900"
                    />
                    <button
                      type="button"
                      data-testid="btn-flash-direct-guest-add"
                      onClick={() => {
                        const clean = flashAddGuestName.trim();
                        if (!clean) {
                          showToast('추가할 이름을 입력해 주세요.');
                          return;
                        }
                        const res = ClubStorage.addFlashParticipantsBatch(liveFlash.id, [{ name: clean }]);
                        if (res.addedCount + res.waitCount > 0) {
                          refreshAllData();
                          setFlashAddGuestName('');
                          showToast(`✅ '${clean}'님을 번개 명단에 추가했습니다.`);
                        } else {
                          showToast('이미 참가 중이거나 추가할 수 없습니다.');
                        }
                      }}
                      className="px-3.5 py-2 bg-amber-500 hover:bg-amber-600 text-stone-950 font-black rounded-xl cursor-pointer shrink-0"
                    >
                      + 추가
                    </button>
                  </div>
                </div>

                {/* 2. 클럽 회원 명부에서 터치 선택 */}
                {targetClub && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-black text-stone-900">
                        🏛️ {targetClub.name} 회원 명부에서 선택 ({flashSelectedClubMemberNames.length}명 선택)
                      </span>
                    </div>
                    <input
                      type="text"
                      value={flashMemberSearch}
                      onChange={(e) => setFlashMemberSearch(e.target.value)}
                      placeholder="회원 이름 검색..."
                      className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs font-bold"
                    />
                    <div className="grid grid-cols-2 gap-1.5 max-h-52 overflow-y-auto pr-0.5">
                      {clubMembers.map((m, idx) => {
                        const cleanM = m.name.replace(/\(본인\)/g, '').trim();
                        const isAlready = alreadyNames.has(cleanM);
                        const isSel = flashSelectedClubMemberNames.includes(cleanM);
                        return (
                          <button
                            key={m.id || idx}
                            type="button"
                            disabled={isAlready}
                            onClick={() => {
                              setFlashSelectedClubMemberNames((prev) =>
                                prev.includes(cleanM) ? prev.filter((x) => x !== cleanM) : [...prev, cleanM]
                              );
                            }}
                            className={`px-2.5 py-2 rounded-xl border text-left font-black flex items-center justify-between gap-1 transition ${
                              isAlready
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-700 opacity-75 cursor-not-allowed'
                                : isSel
                                ? 'bg-indigo-600 border-indigo-700 text-white cursor-pointer shadow-2xs'
                                : 'bg-white hover:bg-stone-50 border-stone-200 text-stone-800 cursor-pointer'
                            }`}
                          >
                            <span className="truncate">{cleanM}</span>
                            <span className="text-[10px] shrink-0">
                              {isAlready ? '참가중' : isSel ? '✓' : '+'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="p-3 bg-stone-50 border-t border-stone-200 flex gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setFlashManageModal(null)}
                  className="px-4 py-3 bg-stone-200 hover:bg-stone-300 text-stone-800 font-black text-xs rounded-2xl cursor-pointer"
                >
                  닫기
                </button>
                <button
                  type="button"
                  data-testid="btn-confirm-flash-direct-members"
                  onClick={() => {
                    if (flashSelectedClubMemberNames.length === 0) {
                      setFlashManageModal(null);
                      return;
                    }
                    const res = ClubStorage.addFlashParticipantsBatch(
                      liveFlash.id,
                      flashSelectedClubMemberNames.map((n) => ({ name: n }))
                    );
                    refreshAllData();
                    setFlashSelectedClubMemberNames([]);
                    setFlashManageModal(null);
                    showToast(`✅ ${res.addedCount}명이 번개 모임에 추가되었습니다.`);
                  }}
                  className="flex-1 py-3 bg-indigo-700 hover:bg-indigo-800 text-white font-black text-xs rounded-2xl shadow-md cursor-pointer"
                >
                  ✅ 선택한 {flashSelectedClubMemberNames.length}명 번개에 추가하기
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* MODAL: 🗑️ 번개 모임 취소/삭제 확인 팝업 */}
      {confirmDeleteFlash && (
        <div
          onClick={() => setConfirmDeleteFlash(null)}
          className="fixed inset-0 z-[125] bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl w-full max-w-xs shadow-2xl border-2 border-rose-500 p-5 text-center space-y-4"
          >
            <div className="text-3xl">🗑️</div>
            <div className="space-y-1">
              <h3 className="font-black text-base text-stone-900">번개 모임을 취소(삭제)할까요?</h3>
              <p className="text-xs text-stone-500 font-bold">{confirmDeleteFlash.title}</p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteFlash(null)}
                className="py-2.5 bg-stone-100 hover:bg-stone-200 text-stone-700 font-black text-xs rounded-xl cursor-pointer"
              >
                아니오
              </button>
              <button
                type="button"
                onClick={() => {
                  ClubStorage.deleteFlashGathering(confirmDeleteFlash.id);
                  setConfirmDeleteFlash(null);
                  refreshAllData();
                  showToast('🗑️ 번개 모임이 삭제되었습니다.');
                }}
                className="py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-black text-xs rounded-xl cursor-pointer"
              >
                네, 삭제합니다
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: 📢 클럽 외부 공개(노출) 2중 확인 팝업 */}
      {confirmPublicRecruitClub && (
        <div
          data-testid="modal-confirm-public-recruit"
          onClick={() => setConfirmPublicRecruitClub(null)}
          className="fixed inset-0 z-[125] bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl w-full max-w-sm shadow-2xl border-2 border-amber-500 overflow-hidden text-center p-5 space-y-4"
          >
            <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center text-2xl">
              📢
            </div>
            <div className="space-y-1.5">
              <h3 className="font-black text-base text-stone-900">
                외부로 클럽 회원 모집 공개를 하시겠습니까?
              </h3>
              <p className="text-xs text-stone-600 font-bold leading-relaxed">
                <strong className="text-emerald-800">&lsquo;{confirmPublicRecruitClub.name}&rsquo;</strong>을(를) 공개로 전환하면 전국 클럽 찾아보기 목록에 클럽명·구장·소개글이 노출되어 다른 이용자도 가입 신청을 보낼 수 있습니다.
              </p>
              <p className="text-[11px] text-stone-500">
                비공개로 유지하시면 초청장 링크 또는 총무 직접 등록으로만 회원이 합류합니다.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                data-testid="btn-cancel-public-recruit"
                onClick={() => setConfirmPublicRecruitClub(null)}
                className="py-2.5 px-3 bg-stone-100 hover:bg-stone-200 text-stone-800 font-black text-xs rounded-xl cursor-pointer transition"
              >
                취소 (비공개 유지)
              </button>
              <button
                type="button"
                data-testid="btn-confirm-public-recruit"
                onClick={() => {
                  const target = confirmPublicRecruitClub;
                  setConfirmPublicRecruitClub(null);
                  const updated = ClubStorage.updateClubPublicRecruit(target.id, true);
                  if (updated) {
                    setClubSettingModal(updated);
                    if (managingClub?.id === updated.id) setManagingClub(updated);
                    refreshAllData();
                    showToast(`📢 '${updated.name}' 외부 공개(회원 모집)가 켜졌습니다.`);
                  }
                }}
                className="py-2.5 px-3 bg-emerald-700 hover:bg-emerald-800 text-white font-black text-xs rounded-xl shadow-xs cursor-pointer transition"
              >
                확인 (외부 공개 켜기)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: 클럽 완전 삭제(해산) 2중 안전 확인 팝업 */}
      {/* ========================================================================= */}
      {confirmDeleteClubTarget && (
        <div
          data-testid="modal-club-delete-confirm"
          onClick={() => setConfirmDeleteClubTarget(null)}
          className="fixed inset-0 z-[70] bg-black/85 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl w-full max-w-sm shadow-2xl border-2 border-rose-600 overflow-hidden text-center p-5 space-y-4"
          >
            <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center text-2xl">
              🗑️
            </div>
            <div className="space-y-1.5">
              <h3 className="font-black text-base text-stone-900">
                {isJapanese ? 'クラブ削除(解散) 最終確認' : '클럽 삭제(해산) 최종 확인'}
              </h3>
              <p className="text-xs text-stone-700 font-bold">
                &lsquo;<span className="text-rose-600 font-black">{confirmDeleteClubTarget.name}</span>&rsquo;{' '}
                {isJapanese ? 'を完全に削除しますか？' : '클럽을 영구 삭제(해산)하시겠습니까?'}
              </p>
              <p className="text-[11px] text-stone-500 font-medium">
                {isJapanese ? '削除すると元に戻せません。' : '삭제된 클럽은 목록에서 즉시 제거되며 되돌릴 수 없습니다.'}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmDeleteClubTarget(null)}
                className="py-2.5 bg-stone-100 hover:bg-stone-200 text-stone-700 font-black text-xs rounded-xl cursor-pointer transition"
              >
                {isJapanese ? 'キャンセル' : '취소'}
              </button>
              <button
                type="button"
                data-testid="btn-confirm-club-delete"
                onClick={() => handleExecuteDeleteClub(confirmDeleteClubTarget)}
                className="py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-black text-xs rounded-xl cursor-pointer transition shadow-sm"
              >
                🗑️ {isJapanese ? '完全削除' : '클럽 영구 삭제'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: 클럽 탈퇴 2중 안전 확인 팝업 (확인 눌러야만 탈퇴 진행) */}
      {/* ========================================================================= */}
      {confirmLeaveTarget && (
        <div className="fixed inset-0 z-60 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white rounded-3xl w-full max-w-sm shadow-2xl border-2 border-rose-500 overflow-hidden text-center p-5 space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center text-2xl shadow-inner">
              🚪
            </div>

            <div className="space-y-1.5">
              <h3 className="font-black text-base text-stone-900">{isJapanese ? 'クラブ退会 最終確認' : '클럽 탈퇴 최종 확인'}</h3>
              <p className="text-xs text-stone-700 font-bold">
                {isJapanese ? <>本当に「<span className="text-rose-600 font-black">{confirmLeaveTarget.name}</span>」から退会しますか？</> : <>정말로 &lsquo;<span className="text-rose-600 font-black">{confirmLeaveTarget.name}</span>&rsquo;에서 탈퇴하시겠습니까?</>}
              </p>
            </div>

            <div className="bg-stone-50 p-3 rounded-2xl border border-stone-200 text-left text-[11px] text-stone-600 space-y-1.5 font-medium">
              <div className="text-rose-700 font-black">{isJapanese ? '⚠️ 退会時の注意事項:' : '⚠️ 탈퇴 시 유의사항:'}</div>
              <div>{isJapanese ? '• 所属クラブ一覧から除外され、クラブ内記録へのアクセス権限が停止されます。' : '• 내 소속 클럽 목록에서 즉시 제외되며 클럽 내부 실록 접근 권한이 정지됩니다.'}</div>
              <div>{isJapanese ? '• 保有中のクラブ役職(会長/総務/役員)が自動返納されます。' : '• 보유 중인 클럽 직책(회장/총무/임원)이 자동 반납됩니다.'}</div>
              <div className="pt-1.5 border-t border-stone-200 text-emerald-800 font-bold flex items-start gap-1 leading-snug">
                <span className="shrink-0 text-sm">🛡️</span>
                <span>
                  {isJapanese ? <><strong>永久履歴保存および復帰保証:</strong> 退会時、会員情報は一般リストから非表示になりますが、初回加入日・過去の大会出場記録および受賞履歴は「アーカイブ」に安全に保管されます。再加入時にすべての過去記録が100%復旧されます。</> : <><strong>영구 이력 보존 및 복귀 보장:</strong> 탈퇴 즉시 회원님의 정보는 일반 목록에서 비밀 처리되지만, 최초 가입일·과거 대회 출전 기록 및 수상 훈장은 &lsquo;비밀 보관소&rsquo;에 안전 암호 보존됩니다. 언제든 다시 복귀하시면 모든 과거 기록이 100% 원상 복원됩니다.</>}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmLeaveTarget(null)}
                className="py-2.5 bg-stone-100 hover:bg-stone-200 text-stone-800 font-black rounded-xl text-xs cursor-pointer transition active:scale-95"
              >
                {isJapanese ? 'キャンセル (所属維持)' : '취소 (클럽 유지)'}
              </button>
              <button
                type="button"
                onClick={() => handleExecuteLeaveClub(confirmLeaveTarget)}
                className="py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-black rounded-xl text-xs cursor-pointer transition active:scale-95 shadow-md flex items-center justify-center gap-1"
              >
                <span>{isJapanese ? '確認 (退会確定)' : '확인 (탈퇴 확정)'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: 클럽 모임 개최 선택 모달 (정기전 / 월례회 / 번개치기) */}
      {/* ========================================================================= */}
      {clubGatheringModal && (() => {
        const c = clubGatheringModal;
        const activeClubRooms = rooms.filter((r) => r.clubId === c.id && r.status !== 'FINISHED');
        const totalActiveCount = activeClubRooms.length;

        return (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
            <div className="bg-white rounded-3xl w-full max-w-xl max-h-[90vh] shadow-2xl border border-stone-200 overflow-hidden flex flex-col">
              {/* Header */}
              <div className="bg-gradient-to-r from-emerald-800 to-emerald-950 text-white p-4 sm:p-5 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-3">
                  <span className="w-10 h-10 rounded-2xl bg-emerald-700/80 border border-emerald-500/40 flex items-center justify-center text-xl shadow-inner">
                    ⛳
                  </span>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-black text-base sm:text-lg tracking-tight">{isJapanese ? 'クラブ集会・定期戦統括' : '클럽 모임 · 정기전 관제'}</h3>
                      <span className="text-[10px] bg-amber-400 text-stone-950 font-black px-2 py-0.5 rounded-full">
                        {c.name}
                      </span>
                    </div>
                    <p className="text-xs text-emerald-200/90 mt-0.5">
                      {isJapanese ? '現在募集・進行中の集会状況および新規集会開設' : '현재 모집·진행 중인 모임 현황 및 새 모임 개설'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setClubGatheringModal(null)}
                  className="text-stone-300 hover:text-white p-2 rounded-xl hover:bg-emerald-700/50 transition cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Scrollable Content */}
              <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
                {/* ------------------------------------------------------------- */}
                {/* 1. [2트랙 명확 구분] ① 정상 순서 진행 vs ② 이미지 스코어보드 집계 */}
                {/* ------------------------------------------------------------- */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-black text-sm text-stone-900 flex items-center gap-1.5 whitespace-nowrap">
                      <span className="text-emerald-700">✨</span>
                      <span>{isJapanese ? '進行方式を選択' : '모임 진행 방식 선택'}</span>
                    </h4>
                    <span className="text-[10.5px] bg-stone-100 text-stone-600 px-2.5 py-0.5 rounded-full font-black border border-stone-200 whitespace-nowrap shrink-0">
                      {isJapanese ? '2トラック区分' : '2가지 방식 구분'}
                    </span>
                  </div>

                  {/* 트랙 ① 이미지 스코어보드 집계 (공고 없이 사진 촬영 · AI 판독 · 즉시 등수 & 연대기) */}
                  {(() => {
                    const isExec = isClubExecutive(c);
                    return (
                      <div
                        data-testid="track-image-scoreboard"
                        className="rounded-2xl border-2 border-emerald-500/80 bg-gradient-to-br from-emerald-950 via-teal-950 to-emerald-900 p-3.5 space-y-2.5 shadow-md text-white"
                      >
                        <div className="flex items-center justify-between gap-1.5 flex-wrap">
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400 text-stone-950 text-[11px] font-black shadow-2xs whitespace-nowrap shrink-0">
                            <span>①</span>
                            <span>{isJapanese ? '画像スコアボード集計' : '이미지 스코어보드 집계'}</span>
                          </span>
                          <span className="text-[10.5px] font-extrabold text-emerald-200 whitespace-nowrap">
                            {isJapanese ? '告知不要・ストローク' : '공고 불필요 · 사진 판독'}
                          </span>
                        </div>
                        <p className="text-[11px] text-emerald-100/90 leading-relaxed font-medium">
                          {isJapanese
                            ? '紙のスコアカードを撮影するだけでAI自動読取 ➔ 組別公式スコアボード画像＆順位表を即座に生成・年代記に自動登録します。'
                            : '종이 스코어카드 사진만 찍으면 AI 자동 판독 ➔ 조별 공식 스코어보드 · 전통 스트로크 자동 순위 산정 후 클럽 연대기에 즉시 등록됩니다.'}
                        </p>
                        <button
                          type="button"
                          data-testid="btn-gathering-image-scoreboard"
                          onClick={() => {
                            if (!isExec) {
                              showToast(isJapanese ? `🔒 画像スコアボード集計は「${c.name}」総務および役員専用の権限です。` : `🔒 이미지 스코어보드 집계는 '${c.name}' 총무 및 임원진 전용 기능입니다.`);
                              return;
                            }
                            setClubGatheringModal(null);
                            setEditingChronicle(null);
                            setQuickScoringClub(c);
                          }}
                          className={`w-full py-2.5 px-3 rounded-xl text-xs sm:text-sm font-black flex items-center justify-between gap-2 transition cursor-pointer active:scale-[0.98] shadow-sm ${
                            isExec
                              ? 'bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 hover:from-amber-300 hover:to-yellow-200 text-stone-950'
                              : 'bg-white/10 hover:bg-white/15 text-emerald-200 border border-white/20'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <span className="text-base leading-none shrink-0">{isExec ? '📸' : '🔒'}</span>
                            <span className="truncate">
                              {isExec
                                ? (isJapanese ? 'スコアカード写真判読・集計' : '스코어카드 사진 판독 · 집계')
                                : (isJapanese ? '画像スコアボード集計 (役員専用)' : '이미지 스코어보드 집계 (회장·총무 전용)')}
                            </span>
                          </span>
                          <span className={`text-[10.5px] px-2.5 py-0.5 rounded-lg shrink-0 font-black whitespace-nowrap ${
                            isExec ? 'bg-stone-950 text-amber-300' : 'bg-white/10 text-emerald-100'
                          }`}>
                            {isExec ? (isJapanese ? '開始 ▶' : '시작 ▶') : (isJapanese ? '役員専用' : '회장·총무 전용')}
                          </span>
                        </button>
                      </div>
                    );
                  })()}

                  {/* 트랙 ② 실시간 집계 · 중계하기 (조별 실시간 스코어 입력 & 전광판 중계) */}
                  {(() => {
                    const isExec = isClubExecutive(c);
                    return (
                      <div
                        data-testid="track-normal-flow"
                        className="rounded-2xl border-2 border-indigo-300 bg-gradient-to-br from-indigo-50/90 via-white to-sky-50/70 p-3.5 space-y-2.5 shadow-2xs"
                      >
                        <div className="flex items-center justify-between gap-1.5 flex-wrap">
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-indigo-700 text-white text-[11px] font-black shadow-2xs whitespace-nowrap shrink-0">
                            <span>②</span>
                            <span>{isJapanese ? 'リアルタイム集計・中継' : '실시간 집계 · 중계하기'}</span>
                          </span>
                          <span className="text-[10.5px] font-bold text-indigo-900/85 whitespace-nowrap">
                            {isJapanese ? '組別リアルタイム入力 ➔ 電光板中継' : '실시간 게임 진행 ➔ 전광판 중계'}
                          </span>
                        </div>
                        <p className="text-[11px] text-stone-700 leading-relaxed font-medium">
                          {isJapanese
                            ? '参加受付・組編成後、各組がスマホで打数を入力すると全体の電光掲示板にリアルタイムで集計・中継されます。'
                            : '조 편성 후 각 조가 스마트폰으로 타수를 입력하면 전체 성적 전광판에 실시간으로 집계·중계됩니다.'}
                        </p>
                        <button
                          type="button"
                          data-testid="btn-gathering-tournament"
                          onClick={() => {
                            if (!isExec) {
                              showToast(isJapanese ? `🔒 リアルタイム大会開設は「${c.name}」総務および役員専用の権限です。` : `🔒 실시간 집계·중계 개설은 '${c.name}' 총무 및 임원진 전용 권한입니다.`);
                              return;
                            }
                            setClubGatheringModal(null);
                            setTournamentClubId(c.id);
                            setTitle(isJapanese ? `[${c.name}] 第${new Date().getMonth() + 1}回 定期月例会 ⛳` : `[${c.name}] 제${new Date().getMonth() + 1}회 정기 월례회 ⛳`);
                            setSelectedCourseId(c.homeCourseId);
                            setHostName(c.managerName || c.presidentName || '총무');
                            setTournamentType('CLUB_INTERNAL');
                            setCreateModalSource('CLUB_GATHERING');
                            setShowCreateModal(true);
                          }}
                          className={`w-full py-2.5 px-3 rounded-xl text-xs sm:text-sm font-black flex items-center justify-between gap-2 transition cursor-pointer active:scale-[0.98] shadow-sm border ${
                            isExec
                              ? 'bg-gradient-to-r from-indigo-600 to-blue-700 hover:from-indigo-700 hover:to-blue-800 text-white border-indigo-700'
                              : 'bg-stone-100 hover:bg-stone-200 text-stone-500 border-stone-300'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <span className="text-base leading-none shrink-0">{isExec ? '📡' : '🔒'}</span>
                            <span className="truncate">
                              {isExec
                                ? (isJapanese ? 'リアルタイム集計・中継を開始' : '실시간 집계 · 중계하기')
                                : (isJapanese ? 'リアルタイム集計・中継 (役員専用)' : '실시간 집계 · 중계하기 (회장·총무 전용)')}
                            </span>
                          </span>
                          <span className={`text-[10.5px] px-2.5 py-0.5 rounded-lg shrink-0 font-black whitespace-nowrap ${
                            isExec ? 'bg-white/20 text-white' : 'bg-stone-200 text-stone-600'
                          }`}>
                            {isExec ? (isJapanese ? '開始 ▶' : '시작 ▶') : (isJapanese ? '役員専用' : '회장·총무 전용')}
                          </span>
                        </button>
                      </div>
                    );
                  })()}
                </div>

                {/* ------------------------------------------------------------- */}
                {/* 2. [🔥 현재 모집/진행 중인 클럽 모임 (N건)] */}
                {/* ------------------------------------------------------------- */}
                <div className="space-y-3 pt-3 border-t border-stone-200">
                  <div className="flex items-center justify-between">
                    <h4 className="font-black text-sm text-stone-900 flex items-center gap-1.5">
                      <span className="text-rose-500">🔥</span>
                      <span>{isJapanese ? '現在進行中の定期戦・月例会' : '현재 진행 중인 정기전 · 월례회'}</span>
                      <span className="ml-1 text-xs px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-extrabold">
                        {totalActiveCount}{isJapanese ? '件' : '건'}
                      </span>
                    </h4>
                    {totalActiveCount > 0 && (
                      <span className="text-[11px] text-stone-400">{isJapanese ? 'ワンタッチ参加＆スコアボード連動' : '원터치 참여 & 스코어보드 연동'}</span>
                    )}
                  </div>

                  {totalActiveCount === 0 ? (
                    /* 빈 상태 안내 배너 */
                    <div className="p-5 rounded-2xl bg-stone-50 border border-stone-200 text-center space-y-2">
                      <p className="text-sm font-bold text-stone-700">
                        {isJapanese ? '⛳ 現在進行中の定期戦・月例会はありません。' : '⛳ 현재 진행 중인 정기전·월례회가 없습니다.'}
                      </p>
                      <p className="text-xs text-stone-500">
                        {isJapanese
                          ? <>上の<strong className="text-emerald-700">[画像スコアボード集計]</strong>または<strong className="text-indigo-700">[リアルタイム集計・中継]</strong>から開始できます。</>
                          : <>위 <strong className="text-emerald-700">[이미지 스코어보드 집계]</strong> 또는 <strong className="text-indigo-700">[실시간 집계 · 중계하기]</strong>를 눌러 시작해 보세요.</>}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setClubGatheringModal(null);
                          setSelectedFlashClubId(c.id);
                          transitionClubView({ activeHubTab: 'FLASH', flashSubTab: 'CLUB_ONLY' });
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-[11px] font-black cursor-pointer transition"
                      >
                        <span>⚡</span>
                        <span>{isJapanese ? 'クラブ招集マッチはこちら ❯' : '클럽 번개치기는 [⚡ 번개치기] 란에서 확인 ❯'}</span>
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {/* 클럽 공식 대회 / 월례회 목록 */}
                      {activeClubRooms.map((room) => {
                        const totalPlayers = room.groups.reduce((acc, g) => acc + g.players.length, 0);

                        return (
                          <div
                            key={room.id}
                            className="p-4 rounded-2xl bg-emerald-50/80 border-2 border-emerald-300 shadow-xs space-y-3 hover:border-emerald-400 transition"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="text-base">🏆</span>
                                <span className="font-black text-sm text-emerald-950">
                                  {room.title}
                                </span>
                              </div>
                              <span className="text-[11px] font-black px-2.5 py-1 rounded-full bg-emerald-700 text-white shadow-xs">
                                {isJapanese ? `18ホール月例会 · ${room.groups.length}組 (${totalPlayers}名)` : `18홀 월례회 · ${room.groups.length}개 조 (${totalPlayers}명)`}
                              </span>
                            </div>

                            <p className="text-xs text-stone-600 font-medium">
                              {isJapanese ? 'コース:' : '구장:'} <strong className="text-stone-800">{room.courseName}</strong> | {isJapanese ? '主催:' : '주최:'} {room.hostName}
                            </p>

                            <div className="flex justify-end gap-2 pt-1">
                              <Link
                                href={`/club/${room.id}`}
                                onClick={() => setClubGatheringModal(null)}
                                className="py-2.5 px-4 bg-emerald-800 hover:bg-emerald-900 active:scale-98 text-white font-black text-xs rounded-xl shadow-xs transition cursor-pointer flex items-center gap-1.5"
                              >
                                <span>📊</span>
                                <span>{isJapanese ? 'リアルタイム大会ルームに入場 (電光掲示板)' : '실시간 대회 룸 입장 (전광판)'}</span>
                              </Link>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Footer */}
              <div className="p-3 bg-stone-50 border-t border-stone-200 flex justify-end shrink-0">
                <button
                  type="button"
                  onClick={() => setClubGatheringModal(null)}
                  className="px-5 py-2.5 bg-stone-200 hover:bg-stone-300 text-stone-800 font-black rounded-xl text-xs cursor-pointer active:scale-95 transition"
                >
                  {isJapanese ? '閉じる' : '닫기'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ========================================================================= */}
      {/* MODAL 4: 새 대회 개설 모달 (주최 클럽 선택 + A-B-C-D 4열 + +/- 오르내림 스테퍼) */}
      {/* ========================================================================= */}
      {showCreateModal && (() => {
        return (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
            <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl border border-stone-200 overflow-hidden">
              <div className={`text-white p-4 flex items-center justify-between ${
                tournamentType === 'CLUB_MATCH'
                  ? 'bg-gradient-to-r from-purple-800 to-indigo-900'
                  : tournamentType === 'REGIONAL_OPEN'
                  ? 'bg-gradient-to-r from-amber-600 to-stone-900'
                  : 'bg-gradient-to-r from-emerald-800 to-emerald-950'
              }`}>
                <div className="flex items-center gap-2">
                  {tournamentType === 'CLUB_MATCH' ? (
                    <Swords className="w-5 h-5 text-yellow-300" />
                  ) : tournamentType === 'REGIONAL_OPEN' ? (
                    <Trophy className="w-5 h-5 text-yellow-300" />
                  ) : (
                    <Trophy className="w-5 h-5 text-emerald-300" />
                  )}
                  <h3 className="font-extrabold text-base">
                    {tournamentType === 'CLUB_MATCH'
                      ? (isJapanese ? 'クラブ対抗戦 新規開設' : '새 대회 클럽 대항전 개설')
                      : tournamentType === 'REGIONAL_OPEN'
                      ? (isJapanese ? 'オープン(公式)大会 新規開設' : '오픈(공식) 대회 개설')
                      : (isJapanese ? 'クラブ定期月例会 新規開設' : '새 대회 클럽 정기 월례회 개설')}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={handleCloseCreateModal}
                  className="text-stone-300 hover:text-white p-1 rounded-lg cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

            {/* 3단계 스텝 네비게이션 인디케이터 (6070 시니어 전용 원터치 위저드) */}
            <div className="bg-stone-100 p-2.5 border-b border-stone-200 flex items-center justify-between text-xs sm:text-sm font-black gap-2">
              <button
                type="button"
                onClick={() => setTournamentWizardStep(1)}
                className={`flex-1 min-h-[52px] py-2.5 text-center rounded-xl transition cursor-pointer flex items-center justify-center gap-1 ${
                  tournamentWizardStep === 1
                    ? 'bg-purple-800 text-white shadow-md text-sm font-black ring-2 ring-purple-400'
                    : 'bg-white text-stone-700 hover:bg-stone-200 text-xs font-bold border border-stone-300'
                }`}
              >
                <span>① 어디서·언제</span>
              </button>
              <span className="text-stone-400 font-black">➔</span>
              <button
                type="button"
                onClick={() => setTournamentWizardStep(2)}
                className={`flex-1 min-h-[52px] py-2.5 text-center rounded-xl transition cursor-pointer flex items-center justify-center gap-1 ${
                  tournamentWizardStep === 2
                    ? 'bg-purple-800 text-white shadow-md text-sm font-black ring-2 ring-purple-400'
                    : 'bg-white text-stone-700 hover:bg-stone-200 text-xs font-bold border border-stone-300'
                }`}
              >
                <span>{isJapanese ? '② 参加人数' : '② 인원수'}</span>
              </button>
              <span className="text-stone-400 font-black">➔</span>
              <button
                type="button"
                onClick={() => setTournamentWizardStep(3)}
                className={`flex-1 min-h-[52px] py-2.5 text-center rounded-xl transition cursor-pointer flex items-center justify-center gap-1 ${
                  tournamentWizardStep === 3
                    ? 'bg-purple-800 text-white shadow-md text-sm font-black ring-2 ring-purple-400'
                    : 'bg-white text-stone-700 hover:bg-stone-200 text-xs font-bold border border-stone-300'
                }`}
              >
                <span>③ 조 편성</span>
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (tournamentWizardStep === 1) setTournamentWizardStep(2);
                else if (tournamentWizardStep === 2) {
                  if (tournamentType === 'CLUB_MATCH') handleOpenMatchRosterModal();
                  else setTournamentWizardStep(3);
                } else handleOpenGroupingPreview();
              }}
              className="p-4 space-y-3.5 text-stone-800 max-h-[76vh] overflow-y-auto"
            >
              {/* STEP 1: 어디서·언제 */}
              {tournamentWizardStep === 1 && (
                <div className="space-y-3 animate-fadeIn">
              {/* 클럽 대항전 전용: 매칭 방식, 팀 수, 상대 클럽 선택 (대표님 지시: 중복 선택 제거 후 직결) */}
              {tournamentType === 'CLUB_MATCH' && (
                <div className="space-y-2.5 bg-purple-50 p-3 rounded-2xl border border-purple-200">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-purple-950 flex items-center gap-1.5">
                      <Swords className="w-3.5 h-3.5 text-purple-700" />
                      <span>{isJapanese ? 'クラブ対抗戦マッチング設定' : '클럽 대항전 매칭 설정'}</span>
                    </span>
                    <span className="text-[10px] bg-purple-700 text-white font-bold px-2 py-0.5 rounded-full">
                      {isJapanese ? 'クラブ対抗戦モード' : '클럽 대항전 모드'}
                    </span>
                  </div>

                  {/* 1. 초청 및 매칭 방식 (지정 도전장 vs 전국 공개 챌린지) */}
                  <div className="space-y-1 bg-white p-2.5 rounded-xl border border-purple-200">
                    <label className="text-[11px] font-black text-purple-950 flex items-center justify-between">
                      <span>{isJapanese ? '対戦相手の招待・マッチング方式選択' : '상대 초청 및 매칭 방식 선택'}</span>
                      <span className="text-[10px] text-purple-700 font-bold">
                        {matchInviteType === 'DIRECT_CHALLENGE' ? (isJapanese ? `${matchTeamCount}チーム対決` : `${matchTeamCount}개 팀 대결`) : (isJapanese ? '公開募集' : '공개 모집')}
                      </span>
                    </label>
                    <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setMatchInviteType('DIRECT_CHALLENGE');
                          updateMatchTitle('DIRECT_CHALLENGE', matchTeamCount, playersPerTeam, participatingClubIds);
                        }}
                        className={`py-2 px-1.5 text-[11px] font-black rounded-lg border transition cursor-pointer flex flex-col items-center justify-center text-center leading-tight ${
                          matchInviteType === 'DIRECT_CHALLENGE'
                            ? 'bg-purple-700 text-white border-purple-800 shadow-xs'
                            : 'bg-stone-50 text-stone-700 border-stone-300 hover:bg-stone-100'
                        }`}
                      >
                        <span className="flex items-center gap-1">
                          <Swords className="w-3.5 h-3.5 text-yellow-300" />
                          <span>{isJapanese ? '相手クラブ直接選択' : '상대 클럽 직접 선택'}</span>
                        </span>
                        <span className="text-[9px] opacity-90 mt-0.5">{isJapanese ? '(特定クラブと直接対決)' : '(특정 클럽 직접 대결)'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMatchInviteType('OPEN_CHALLENGE');
                          updateMatchTitle('OPEN_CHALLENGE', matchTeamCount, playersPerTeam, participatingClubIds);
                        }}
                        className={`py-2 px-1.5 text-[11px] font-black rounded-lg border transition cursor-pointer flex flex-col items-center justify-center text-center leading-tight ${
                          matchInviteType === 'OPEN_CHALLENGE'
                            ? 'bg-purple-700 text-white border-purple-800 shadow-xs'
                            : 'bg-stone-50 text-stone-700 border-stone-300 hover:bg-stone-100'
                        }`}
                      >
                        <span>{isJapanese ? '📢 全国公開チャレンジ' : '📢 전국 공개 챌린지'}</span>
                        <span className="text-[9px] opacity-90 mt-0.5">{isJapanese ? '(挑戦チーム募集告知)' : '(도전팀 모집 공고)'}</span>
                      </button>
                    </div>
                  </div>

                  {/* 2. 대표님 요청: [2개 팀, 3개 팀, 4개 팀] 버튼 제거하고, 안내문만 표출 */}
                  <div className="flex items-center justify-between bg-white px-3 py-2.5 rounded-xl border border-purple-200 text-xs">
                    <span className="font-extrabold text-purple-950 flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-purple-700" />
                      <span>{isJapanese ? '対抗戦チーム数現況' : '대항전 팀 수 현황'}</span>
                    </span>
                    <span className="bg-purple-100 text-purple-900 font-black px-2.5 py-1 rounded-md text-[11px]">
                      {matchInviteType === 'DIRECT_CHALLENGE'
                        ? participatingClubIds.length === 0
                          ? (isJapanese ? '計2チーム対決予定 (相手クラブ未選択)' : '총 2개 팀 대결 예정 (상대 클럽 미선택)')
                          : (isJapanese ? `計${matchTeamCount}チーム対決 (自クラブ + 相手${participatingClubIds.length}チーム)` : `총 ${matchTeamCount}개 팀 대결 (우리 클럽 + 상대 ${participatingClubIds.length}팀)`)
                        : (isJapanese ? '計2チーム対決 (1 vs 1 対決)' : '총 2개 팀 대결 (1 vs 1 맞대결)')}
                    </span>
                  </div>

                  {/* 3. 상대 클럽 선택 시: 선택된 상대 클럽 태그 목록 및 [검색/추가] 버튼 */}
                  {matchInviteType === 'DIRECT_CHALLENGE' && (
                    <div className="space-y-2 bg-white p-3 rounded-2xl border border-purple-200">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-black text-purple-950 flex items-center gap-1.5">
                          <Swords className="w-3.5 h-3.5 text-purple-700" />
                          <span>{isJapanese ? '選択された相手クラブ' : '선택된 상대 클럽'} ({participatingClubIds.length}{isJapanese ? '件' : '곳'})</span>
                        </label>
                        <button
                          type="button"
                          onClick={() => setShowOpponentClubPicker(true)}
                          className="px-3 py-1.5 bg-gradient-to-r from-purple-700 to-indigo-800 hover:from-purple-800 hover:to-indigo-900 active:scale-95 text-white font-black text-xs rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer border border-purple-600"
                        >
                          <Search className="w-3.5 h-3.5 text-yellow-300" />
                          <span>{isJapanese ? 'クラブ検索・選択 🔍' : '클럽 검색 & 선택 🔍'}</span>
                        </button>
                      </div>

                      {participatingClubIds.length === 0 ? (
                        <button
                          type="button"
                          onClick={() => setShowOpponentClubPicker(true)}
                          className="w-full py-3.5 px-3 bg-purple-50 hover:bg-purple-100 text-purple-800 border-2 border-dashed border-purple-300 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer shadow-xs"
                        >
                          <Search className="w-4 h-4 text-purple-600" />
                          <span>{isJapanese ? '🔍 タップして対戦相手クラブを検索・選択 (1〜10チーム自由選択)' : '🔍 터치하여 대결할 상대 클럽을 검색·선택하세요 (1~10팀 자유 선택)'}</span>
                        </button>
                      ) : (
                        <div className="flex flex-wrap gap-1.5 items-center">
                          {participatingClubIds.map((cId) => {
                            const target = clubs.find((c) => c.id === cId);
                            if (!target) return null;
                            return (
                              <span
                                key={cId}
                                className="inline-flex items-center gap-1.5 bg-purple-700 text-white text-xs font-bold px-3 py-1.5 rounded-xl shadow-xs"
                              >
                                <span>{target.name}</span>
                                <button
                                  type="button"
                                  onClick={() => toggleOpponentClub(cId)}
                                  className="text-purple-200 hover:text-white font-black text-sm ml-0.5 cursor-pointer"
                                >
                                  ✕
                                </button>
                              </span>
                            );
                          })}
                          <button
                            type="button"
                            onClick={() => setShowOpponentClubPicker(true)}
                            className="px-3 py-1.5 bg-purple-50 hover:bg-purple-100 text-purple-800 text-xs font-bold rounded-xl border border-purple-200 transition cursor-pointer flex items-center gap-1"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>{isJapanese ? 'クラブ追加選択' : '클럽 추가 선택'}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* 전국 공개 공지 안내 (공개 챌린지 시에만 표출) */}
                  {matchInviteType === 'OPEN_CHALLENGE' && (
                    <div className="bg-amber-50 border border-amber-200 rounded-xl p-2.5 text-xs text-amber-950 font-bold space-y-1">
                      <div className="flex items-center gap-1 font-black text-amber-900">
                        <Sparkles className="w-3.5 h-3.5 text-amber-700" />
                        <span>{isJapanese ? '📢 全国パークゴルフ広場 公開募集告知' : '📢 전국 파크골프 광장 공개 모집 공지'}</span>
                      </div>
                      <p className="text-[11px] text-stone-700 font-medium leading-relaxed">
                        {isJapanese ? (
                          <>ルーム開設時にPARKY APP全国ラウンジに<strong>「[挑戦チーム募集] 親善交流戦」</strong>告知が自動登録され、他クラブが[挑戦申請]を押し主催者が承認すると対抗戦が成立します！</>
                        ) : (
                          <>방 개설 시 파키 앱 (PARKY APP) 전국 라운지에 <strong>'[도전팀 구함] 친선 교류전'</strong> 공지가 자동 등록되며, 다른 클럽이 [도전 신청]을 누르고 주최자가 승낙하면 대항전이 성립됩니다!</>
                        )}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* 오픈(공식) 대회 전용: 관할 지역 입력 */}
              {tournamentType === 'REGIONAL_OPEN' && (
                <div className="space-y-1.5 bg-amber-50 p-3 rounded-2xl border border-amber-200">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-black text-amber-950 flex items-center gap-1.5">
                      <Trophy className="w-3.5 h-3.5 text-amber-700" />
                      <span>{isJapanese ? 'オープン(公式)大会 管轄地域' : '오픈(공식) 대회 관할 지역'}</span>
                    </span>
                    <span className="text-[10px] bg-amber-600 text-white font-bold px-2 py-0.5 rounded-full">
                      {isJapanese ? 'オープン(公式)モード' : '오픈(공식) 대회 모드'}
                    </span>
                  </div>
                  <input
                    type="text"
                    value={regionalScope}
                    onChange={(e) => setRegionalScope(e.target.value)}
                    placeholder={isJapanese ? '例: 全国、東京都、大阪府、〇〇区など自由入力' : '예: 전국, 서울, 경상북도, 남구 등 자유 입력'}
                    className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-xs font-bold focus:outline-none focus:border-amber-500"
                  />
                  <p className="text-[11px] text-amber-900/80 font-semibold">
                    {isJapanese
                      ? '※ 全国・都道府県・市区町村など大会の管轄地域を自由に入力してください。'
                      : '※ 전국, 서울, 경상북도, 남구 등 대회 관할 지역을 자유롭게 입력하세요. (미입력 시 전국)'}
                  </p>
                </div>
              )}

              {/* 주최 클럽 선택 */}
              <div className="space-y-1">
                <label className="text-xs font-extrabold text-stone-800">{isJapanese ? '主催/代表クラブ選択' : '주최/대표 클럽 선택'}</label>
                <select
                  value={tournamentClubId}
                  onChange={(e) => {
                    const cid = e.target.value;
                    setTournamentClubId(cid);
                    const cl = clubs.find((x) => x.id === cid);
                    if (cl) {
                      if (tournamentType === 'CLUB_INTERNAL') setTitle(`${cl.name} ${isJapanese ? '定期月例会' : '정기 월례회'}`);
                      if (cl.homeCourseId) handleCourseChange(cl.homeCourseId);
                    }
                  }}
                  className="w-full px-3 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-xs font-bold focus:outline-none focus:border-purple-600"
                >
                  <option value="">{isJapanese ? '協会 / 連合主催 (所属不問)' : '협회 / 연합 주최 (소속 무관)'}</option>
                  {myClubs.map((c) => (
                    <option key={c.id} value={c.id}>
                      🏛️ {c.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* 모임 제목 */}
              <div className="space-y-1">
                <label className="text-xs font-extrabold text-stone-800">{isJapanese ? '大会 / イベント名 *' : '대회 / 모임 이름 *'}</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={isJapanese ? '例: 東京パークゴルフクラブ 9月定期月例会' : '예: 구미 동락 파크골프 클럽 9월 정기 월례회'}
                  className="w-full px-3 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-xs font-bold focus:outline-none focus:border-purple-600"
                  required
                />
              </div>

              {/* 공고·접수 마감일 & 시합 날짜 (경과 시 전광판에서 자동 마감) */}
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[11px] font-extrabold text-stone-700 block">
                    {isJapanese ? '📅 試合日（経過で自動終了）' : '📅 시합 날짜 (지나면 자동 마감)'}
                  </label>
                  <input
                    type="date"
                    data-testid="input-tournament-event-date"
                    min={new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10)}
                    value={eventDate}
                    onChange={(e) => {
                      const next = e.target.value;
                      setEventDate(next);
                      if (recruitDeadline && next && recruitDeadline > next) {
                        setRecruitDeadline(next);
                      }
                    }}
                    className="w-full px-2.5 py-2 bg-stone-50 border border-stone-300 rounded-xl text-xs font-bold text-stone-900"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-extrabold text-stone-700 block">
                    {isJapanese ? '⏳ 募集締切日' : '⏳ 공고·접수 마감일'}
                  </label>
                  <input
                    type="date"
                    data-testid="input-tournament-recruit-deadline"
                    min={new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10)}
                    max={eventDate || undefined}
                    value={recruitDeadline}
                    onChange={(e) => {
                      const next = e.target.value;
                      if (eventDate && next > eventDate) {
                        setRecruitDeadline(eventDate);
                        showToast('⚠️ 접수 마감일은 시합 날짜보다 늦을 수 없습니다.');
                        return;
                      }
                      setRecruitDeadline(next);
                    }}
                    className="w-full px-2.5 py-2 bg-stone-50 border border-stone-300 rounded-xl text-xs font-bold text-stone-900"
                  />
                </div>
              </div>

              {/* 대회 진행 방식 (단판 vs 1차 예선->결선 vs 1차·2차 예선->결선 타임라인 선택) */}
              <div className="p-3 rounded-2xl bg-purple-50/70 border border-purple-200 space-y-2">
                <label className="text-[11px] font-black text-purple-950 block">
                  🏟️ 대회 진행 방식 (개설 ➔ 조 편성 ➔ 예선 1차·2차 ➔ 결선 ➔ 연대기)
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    data-testid="btn-format-single"
                    onClick={() => setTournamentFormat('SINGLE')}
                    className={`py-2 px-1.5 rounded-xl text-[11px] font-black border cursor-pointer transition ${
                      tournamentFormat === 'SINGLE'
                        ? 'bg-purple-700 text-white border-purple-800 shadow-2xs'
                        : 'bg-white text-stone-700 border-stone-300'
                    }`}
                  >
                    단판 결선
                  </button>
                  <button
                    type="button"
                    data-testid="btn-format-prelim-1"
                    onClick={() => {
                      setTournamentFormat('PRELIM_FINAL');
                      setPrelimRoundCount(1);
                    }}
                    className={`py-2 px-1.5 rounded-xl text-[11px] font-black border cursor-pointer transition ${
                      tournamentFormat === 'PRELIM_FINAL' && prelimRoundCount === 1
                        ? 'bg-purple-700 text-white border-purple-800 shadow-2xs'
                        : 'bg-white text-stone-700 border-stone-300'
                    }`}
                  >
                    예선 1차 ➔ 결선
                  </button>
                  <button
                    type="button"
                    data-testid="btn-format-prelim-2"
                    onClick={() => {
                      setTournamentFormat('PRELIM_FINAL');
                      setPrelimRoundCount(2);
                    }}
                    className={`py-2 px-1.5 rounded-xl text-[11px] font-black border cursor-pointer transition ${
                      tournamentFormat === 'PRELIM_FINAL' && prelimRoundCount === 2
                        ? 'bg-purple-700 text-white border-purple-800 shadow-2xs'
                        : 'bg-white text-stone-700 border-stone-300'
                    }`}
                  >
                    예선 1·2차 ➔ 결선
                  </button>
                </div>

                {tournamentFormat === 'PRELIM_FINAL' && (
                  <div className="space-y-2 pt-1">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10.5px] font-bold text-purple-900 block mb-1">예선 조 수</label>
                        <select
                          value={prelimSlotCount}
                          onChange={(e) => setPrelimSlotCount(Number(e.target.value))}
                          className="w-full px-2.5 py-1.5 bg-white border border-purple-300 rounded-xl text-xs font-black text-stone-900"
                        >
                          {[2, 3, 4, 6, 8, 12, 16].map((n) => (
                            <option key={n} value={n}>예선 {n}개 조</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="text-[10.5px] font-bold text-purple-900 block mb-1">선발 기준</label>
                        <select
                          value={advanceMode}
                          onChange={(e) => setAdvanceMode(e.target.value as 'PER_SLOT' | 'OVERALL')}
                          className="w-full px-2.5 py-1.5 bg-white border border-purple-300 rounded-xl text-xs font-black text-stone-900"
                        >
                          <option value="PER_SLOT">조별 상위 N명</option>
                          <option value="OVERALL">전체 통합 상위 N명</option>
                        </select>
                      </div>
                    </div>

                    <div className={`grid ${prelimRoundCount === 2 ? 'grid-cols-2' : 'grid-cols-1'} gap-2`}>
                      <div>
                        <label className="text-[10.5px] font-bold text-purple-900 block mb-1">
                          {prelimRoundCount === 2 ? '1차 예선 통과 인원' : '예선 ➔ 결선 진출 인원'}
                        </label>
                        <select
                          data-testid="select-prelim1-advance"
                          value={advanceTopN}
                          onChange={(e) => setAdvanceTopN(Number(e.target.value))}
                          className="w-full px-2.5 py-1.5 bg-white border border-purple-300 rounded-xl text-xs font-black text-stone-900"
                        >
                          {[2, 4, 8, 12, 16, 32, 64, 100].map((n) => (
                            <option key={n} value={n}>
                              {advanceMode === 'OVERALL' ? `전체 상위 ${n}명` : `조별 상위 ${n}명`}
                            </option>
                          ))}
                        </select>
                      </div>
                      {prelimRoundCount === 2 && (
                        <div>
                          <label className="text-[10.5px] font-bold text-purple-900 block mb-1">
                            2차 예선 ➔ 결선 진출
                          </label>
                          <select
                            data-testid="select-prelim2-advance"
                            value={prelim2AdvanceTopN}
                            onChange={(e) => setPrelim2AdvanceTopN(Number(e.target.value))}
                            className="w-full px-2.5 py-1.5 bg-white border border-purple-300 rounded-xl text-xs font-black text-stone-900"
                          >
                            {[4, 8, 12, 16, 24, 32, 64].map((n) => (
                              <option key={n} value={n}>
                                {advanceMode === 'OVERALL' ? `전체 상위 ${n}명` : `조별 상위 ${n}명`}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* 구장 선택 (시니어 맞춤 홈구장 원터치 칩 포함) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-extrabold text-stone-800">{isJapanese ? '大会コース選択' : '대회 구장 선택'}</label>
                  <button
                    type="button"
                    onClick={() => {
                      setCourseSearchTarget('TOURNAMENT');
                      setTempSelectedCourseId(selectedCourseId);
                      setShowCourseSearchModal(true);
                    }}
                    className="text-purple-700 hover:text-purple-900 text-xs font-extrabold flex items-center gap-1 cursor-pointer"
                  >
                    <Search className="w-3.5 h-3.5" />
                    <span>{isJapanese ? '全国コース検索' : '전국 구장 검색'}</span>
                  </button>
                </div>

                {/* 내가 실제로 저장하거나 방문한 구장만 원터치 표시 (타종목 CC · 미방문 구장 추천 제외) */}
                {mySavedQuickCourses.length > 0 && (
                  <div data-testid="my-saved-quick-courses" className="space-y-1">
                    <span className="text-[10px] text-stone-500 font-bold">⚡ 내가 저장·방문한 구장 원터치:</span>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {mySavedQuickCourses.map((c) => {
                        const isSelected = selectedCourseId === c.id;
                        return (
                          <button
                            key={`quick-course-${c.id}`}
                            type="button"
                            onClick={() => handleCourseChange(c.id)}
                            className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition cursor-pointer flex items-center gap-1 ${
                              isSelected
                                ? 'bg-emerald-600 text-white border-emerald-700 shadow-xs'
                                : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                            }`}
                          >
                            <span>⛳ {c.name.replace('파크골프장', '').trim()}</span>
                            {isSelected && <span>✓</span>}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 선택된 구장 카드 표출 */}
                <div className="p-2.5 bg-emerald-50/80 border border-emerald-300 rounded-xl flex items-center justify-between text-xs font-bold text-stone-800">
                  <span className="flex items-center gap-1.5 truncate">
                    <MapPin className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span className="truncate font-black text-emerald-950">{selectedCourse.name}</span>
                  </span>
                  <span className="text-emerald-800 shrink-0 text-[11px] font-extrabold">
                    {selectedCourse.region} · 총 {selectedCourse.totalHoles}홀
                  </span>
                </div>
              </div>

              {/* 진행 홀수 프리셋 & 시합 지정 코스 핀셋 선택 (9홀 단일 / 18홀 90% 표준 / 27홀 / 36홀 & 특정 코스 핀셋 조합) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-extrabold text-stone-800">
                    {isJapanese ? '競技規定ホール数 & 試合指定コース選択' : '시합 홀수 & 시합 지정 코스 선택 (핀셋 조합 가능)'}
                  </label>
                  <span className="text-[10px] font-black text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                    {isJapanese ? '90%標準: 18H(66打)' : '90% 표준: 18홀(66타)'}
                  </span>
                </div>

                {/* 원터치 시합 홀수 프리셋 버튼 (9홀 단일 / 18홀 표준 / 27홀 / 36홀) */}
                <div className="grid grid-cols-4 gap-1.5">
                  {[
                    { holes: 9, letters: ['A'], labelKo: '⚡ 9홀 단일', subKo: '1코스(33타)', labelJa: '⚡ 9H 単一', subJa: 'Par 33' },
                    { holes: 18, letters: ['A', 'B'], labelKo: '⭐ 18홀(90%)', subKo: '2코스(66타)', labelJa: '⭐ 18H 標準', subJa: 'Par 66' },
                    { holes: 27, letters: ['A', 'B', 'C'], labelKo: '⛳ 27홀 시합', subKo: '3코스(99타)', labelJa: '⛳ 27H 競技', subJa: 'Par 99' },
                    { holes: 36, letters: ['A', 'B', 'C', 'D'], labelKo: '🏆 36홀 대회', subKo: '4코스(132타)', labelJa: '🏆 36H 大会', subJa: 'Par 132' },
                  ].map((preset) => {
                    const isActive = selectedLetters.length * 9 === preset.holes;
                    return (
                      <button
                        key={preset.holes}
                        type="button"
                        data-testid={`btn-preset-holes-${preset.holes}`}
                        onClick={() => setSelectedLetters(preset.letters)}
                        className={`py-2 px-1 rounded-xl border text-center transition active:scale-95 cursor-pointer flex flex-col items-center justify-center ${
                          isActive
                            ? 'bg-purple-700 text-white border-purple-800 shadow-sm ring-2 ring-purple-300'
                            : 'bg-stone-50 hover:bg-stone-100 text-stone-800 border-stone-300'
                        }`}
                      >
                        <span className="text-[11px] font-black leading-tight whitespace-nowrap">{isJapanese ? preset.labelJa : preset.labelKo}</span>
                        <span className={`text-[10px] font-bold mt-0.5 ${isActive ? 'text-amber-200' : 'text-stone-500'}`}>
                          {isJapanese ? preset.subJa : preset.subKo}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* 개별 시합 코스 핀셋 조합 (예: 3~4코스를 돌더라도 C·D코스 18홀이나 A·C코스 18홀, B코스 9홀만 시합 코스로 지정 가능) */}
                <div className="grid grid-cols-4 gap-1.5">
                  {['A', 'B', 'C', 'D'].map((letStr) => {
                    const isSelected = selectedLetters.includes(letStr);
                    return (
                      <button
                        key={letStr}
                        type="button"
                        data-testid={`btn-course-letter-${letStr}`}
                        onClick={() => {
                          let updated = [...selectedLetters];
                          if (isSelected) {
                            if (updated.length > 1) {
                              updated = updated.filter((l) => l !== letStr);
                            } else {
                              showToast('⛳ 최소 1개 코스(9홀, 기준 33타) 이상 시합 코스로 지정해야 합니다.');
                              return;
                            }
                          } else {
                            updated.push(letStr);
                            updated.sort();
                          }
                          setSelectedLetters(updated);
                        }}
                        className={`py-2.5 px-1 rounded-xl text-xs font-black border transition active:scale-95 cursor-pointer flex items-center justify-center gap-0.5 ${
                          isSelected
                            ? 'bg-emerald-700 text-white border-emerald-800 shadow-xs'
                            : 'bg-white hover:bg-stone-100 text-stone-700 border-stone-300'
                        }`}
                      >
                        <span className="whitespace-nowrap">{letStr}{isJapanese ? 'コース' : '코스'}</span>
                        {isSelected && <span className="text-[10px] font-black">✓</span>}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 경기 방식 선택: 기본값 무조건 '정통 스트로크(정상 타수 최저타순 · 90% 표준)', 신페리오/기타 방식은 총무 선택 옵션 */}
              <div className="pt-1">
                <div
                  data-testid="card-wizard-game-mode"
                  className="px-3 py-2.5 bg-indigo-50/70 rounded-2xl border border-indigo-200 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs font-black text-stone-900 shrink-0">
                      {isJapanese ? '競技方式' : '게임 방식'}
                    </span>
                    <span className="text-xs font-extrabold text-indigo-800 truncate">
                      {gameMode === 'STROKE'
                        ? isJapanese
                          ? '(基本: 正統ストローク)'
                          : '(기본: 정통 스트로크)'
                        : `(${ClubStorage.getGameModeInfo(gameMode).title})`}
                    </span>
                  </div>
                  <button
                    type="button"
                    data-testid="btn-open-game-mode-modal"
                    onClick={() => setShowCreateGameModeModal(true)}
                    className="shrink-0 px-3 py-1.5 bg-white hover:bg-indigo-100 text-indigo-800 border border-indigo-300 rounded-xl text-[11px] font-black shadow-2xs transition active:scale-95 cursor-pointer flex items-center gap-1"
                  >
                    <span>{isJapanese ? '他の競技方式・管理' : '다른 경기 방식 · 관리'}</span>
                    <span className="text-indigo-500">▸</span>
                  </button>
                </div>
              </div>

              {/* Step 1 하단 이동 버튼 (터치 영역 min-height 54px 및 여백 14px) */}
              <div className="pt-3 flex gap-3.5">
                <button
                  type="button"
                  onClick={handleCloseCreateModal}
                  className="w-1/3 min-h-[54px] py-3 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-sm rounded-xl cursor-pointer transition border border-stone-300"
                >
                  {isJapanese ? 'キャンセル' : '취소'}
                </button>
                <button
                  type="button"
                  onClick={() => setTournamentWizardStep(2)}
                  className="w-2/3 min-h-[54px] py-3 bg-purple-700 hover:bg-purple-800 text-white font-black text-sm sm:text-base rounded-xl shadow-md flex items-center justify-center gap-1.5 cursor-pointer active:scale-98 transition"
                >
                  <span>{isJapanese ? '確認' : '확인'}</span>
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: 몇 명이 */}
          {tournamentWizardStep === 2 && (
            <div className="space-y-3 animate-fadeIn">

              {/* 참가 인원수 설정: 클럽 대항전(팀당 엔트리 × 팀 수) vs 일반 월례회/시도대회 (대표님 요청) */}
              {tournamentType === 'CLUB_MATCH' ? (
                <div className="space-y-2 bg-purple-50/80 p-3 rounded-2xl border-2 border-purple-300">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-purple-950 flex items-center gap-1.5">
                      <Users className="w-4 h-4 text-purple-700" />
                      <span>{isJapanese ? 'クラブごと出場エントリー (1チームあたりの人数)' : '클럽당 출전 엔트리 (팀당 인원)'}</span>
                    </span>
                    <span className="text-purple-800 font-bold text-[11px]">
                      {isJapanese ? '+ / - ボタンまたは直接入力' : '+ / - 버튼 및 숫자 직접 입력'}
                    </span>
                  </div>

                  {/* +/- 오르내림 스테퍼 (자유 조절 & 직접 입력) */}
                  <div className="bg-white p-3 rounded-xl border border-purple-200 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handlePlayersPerTeamChange(Math.max(2, playersPerTeam - 1))}
                        className="w-12 h-12 rounded-xl bg-purple-100 hover:bg-purple-200 active:scale-95 text-purple-900 flex items-center justify-center font-black text-2xl border border-purple-300 transition cursor-pointer shadow-xs shrink-0"
                        title={isJapanese ? '1人減らす' : '1명 내림'}
                      >
                        <Minus className="w-6 h-6 stroke-[3]" />
                      </button>

                      <div className="flex-1 flex flex-col items-center justify-center py-1 px-3 bg-purple-50/60 rounded-xl border-2 border-purple-400 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <span className="text-xs font-black text-purple-900">{isJapanese ? '1クラブあたり' : '클럽당'}</span>
                          <input
                            type="number"
                            min={2}
                            max={999}
                            value={playersPerTeam}
                            onChange={(e) => handlePlayersPerTeamChange(Number(e.target.value))}
                            className="w-16 text-center text-3xl font-black text-purple-950 bg-transparent focus:outline-none"
                          />
                          <span className="text-base font-black text-purple-800">{isJapanese ? '人' : '명'}</span>
                        </div>
                        <span className="text-[10px] font-bold text-stone-500">
                          {matchTeamCount}{isJapanese ? 'チーム' : '개 팀'} × {playersPerTeam}{isJapanese ? '人' : '명'} = {isJapanese ? '計 ' : '총 '}{matchTeamCount * playersPerTeam}{isJapanese ? '人出場' : '명 출전'}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => handlePlayersPerTeamChange(Math.min(999, playersPerTeam + 1))}
                        className="w-12 h-12 rounded-xl bg-purple-700 hover:bg-purple-800 active:scale-95 text-white flex items-center justify-center font-black text-2xl border border-purple-800 transition cursor-pointer shadow-md shrink-0"
                        title={isJapanese ? '1人増やす' : '1명 올림'}
                      >
                        <Plus className="w-6 h-6 stroke-[3]" />
                      </button>
                    </div>
                  </div>

                  {/* 실시간 매칭 & 라이벌 조편성 요약 배너 */}
                  {(() => {
                    const totalP = matchTeamCount * playersPerTeam;
                    const opt = ClubStorage.calculateOptimalGroups(totalP);
                    const hostClub = clubs.find((c) => c.id === tournamentClubId) || myClubs[0];
                    const oppClubs = clubs.filter((c) => participatingClubIds.includes(c.id) && c.id !== hostClub?.id);
                    const oppText = oppClubs.length > 0
                      ? oppClubs.map((c) => c.name).join(', ')
                      : (matchInviteType === 'OPEN_CHALLENGE' ? (isJapanese ? '全国オープン挑戦クラブ' : '전국 오픈 도전자 클럽') : (isJapanese ? '相手クラブ' : '상대 클럽'));

                    return (
                      <div className="bg-gradient-to-br from-white to-purple-50 p-3 rounded-xl border border-purple-300 text-xs font-bold text-stone-800 space-y-1.5">
                        <div className="flex items-center justify-between text-purple-950 font-black border-b border-purple-100 pb-1">
                          <span>{isJapanese ? '🎯 対抗戦マッチング設計要約' : '🎯 대항전 매칭 설계 요약'}</span>
                          <span className="text-purple-700">{isJapanese ? `計 ${opt.groupCount}組 (${totalP}人)` : `총 ${opt.groupCount}개 조 (${totalP}명)`}</span>
                        </div>
                        <div className="text-[11px] text-purple-900 font-extrabold flex items-center gap-1.5 flex-wrap">
                          <span className="bg-purple-100 px-2 py-0.5 rounded-md border border-purple-200">
                            {hostClub?.name || (isJapanese ? '自クラブ' : '우리 클럽')} ({playersPerTeam}{isJapanese ? '人' : '명'})
                          </span>
                          <span className="text-purple-600">⚔️ VS ⚔️</span>
                          <span className="bg-purple-100 px-2 py-0.5 rounded-md border border-purple-200">
                            {oppText} ({playersPerTeam}{isJapanese ? '人' : '명'})
                          </span>
                        </div>
                        <div className="text-[10px] text-stone-600 font-medium leading-relaxed">
                          {isJapanese ? (
                            <>👉 <strong>ライバルクロス対決 組編成</strong>: 各組に両クラブの選手が{Math.max(1, Math.round(playersPerTeam / opt.groupCount))}人ずつ対決配置され、お互いの打数を相互マーキングします。</>
                          ) : (
                            <>👉 <strong>라이벌 크로스 맞대결 조편성</strong>: 각 조당 양 클럽 선수가 {Math.max(1, Math.round(playersPerTeam / opt.groupCount))}명씩 맞대결 배치되어 서로 타수를 상호 마킹합니다.</>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              ) : (
                (() => {
                  const summaryText = formatOptimalGroupSummary(targetPlayers, isJapanese);

                  return (
                    <div className="space-y-2.5 bg-purple-50/70 p-3.5 rounded-2xl border border-purple-200">
                      {/* 1. 모집 방식 선택 (정원 무제한 자유 모집 vs 정원 제한 선착순 — 클릭 시 설정 팝업 열림) */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-black text-stone-800 flex items-center gap-1.5">
                            <Users className="w-4 h-4 text-purple-700" />
                            <span>{isJapanese ? '参加人数募集方式' : '참가 인원 모집 방식'}</span>
                          </span>
                          <span className="text-purple-700 font-bold text-[10px]">
                            {isJapanese ? '方式選択で設定ポップアップ表示' : '방식 선택 시 설정 팝업 열림'}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2 pt-0.5">
                          <button
                            type="button"
                            data-testid="btn-recruit-open-all"
                            onClick={() => {
                              setRecruitPolicy('OPEN_ALL');
                              setRecruitPolicyPopup('OPEN_ALL');
                            }}
                            className={`py-3 px-2 rounded-xl text-xs font-black border transition cursor-pointer flex flex-col items-center justify-center text-center min-h-[64px] ${
                              recruitPolicy === 'OPEN_ALL'
                                ? 'bg-purple-700 text-white border-purple-800 shadow-sm'
                                : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'
                            }`}
                          >
                            <span>{isJapanese ? '👥 定員無制限 自由募集' : '👥 정원 무제한 자유 모집'}</span>
                            <span className="text-[10px] opacity-90 mt-1">
                              {isJapanese ? '(応募者全員を自動登録)' : '(신청한 인원 전원 자동 입력)'}
                            </span>
                          </button>

                          <button
                            type="button"
                            data-testid="btn-recruit-fixed-quota"
                            onClick={() => {
                              setTempQuotaInput(targetPlayers > 0 ? targetPlayers : 30);
                              setRecruitPolicyPopup('FIXED_QUOTA');
                            }}
                            className={`py-3 px-2 rounded-xl text-xs font-black border transition cursor-pointer flex flex-col items-center justify-center text-center min-h-[64px] ${
                              recruitPolicy === 'FIXED_QUOTA'
                                ? 'bg-purple-700 text-white border-purple-800 shadow-sm'
                                : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'
                            }`}
                          >
                            <span>{isJapanese ? '🎯 定員制限 先着順' : '🎯 정원 제한 선착순'}</span>
                            <span className="text-[10px] opacity-90 mt-1">
                              {isJapanese ? '(指定定員で先着締切)' : '(지정 정원 선착순 마감)'}
                            </span>
                          </button>
                        </div>
                      </div>

                      {/* 2. 현재 적용된 인원 설정 1줄 요약 (클릭 시 설정 팝업 재오픈) */}
                      <button
                        type="button"
                        data-testid="btn-recruit-summary-reopen"
                        onClick={() => {
                          if (recruitPolicy === 'FIXED_QUOTA') {
                            setTempQuotaInput(targetPlayers > 0 ? targetPlayers : 30);
                            setRecruitPolicyPopup('FIXED_QUOTA');
                          } else {
                            setRecruitPolicyPopup('OPEN_ALL');
                          }
                        }}
                        className="w-full bg-white hover:bg-purple-50 p-3 rounded-xl border border-purple-300 flex items-center justify-between gap-2 text-xs font-black text-purple-950 cursor-pointer transition text-left"
                      >
                        <span>
                          {recruitPolicy === 'OPEN_ALL'
                            ? (isJapanese ? '👥 定員無制限 自由募集 適用中' : '👥 정원 무제한 자유 모집 적용됨')
                            : (isJapanese ? '🎯 定員制限 先着順 適用中' : '🎯 정원 제한 선착순 적용됨')}
                        </span>
                        <span className={`px-2.5 py-1 rounded-lg text-[11px] font-black shrink-0 ${
                          recruitPolicy === 'OPEN_ALL'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-purple-100 text-purple-800'
                        }`}>
                          {recruitPolicy === 'OPEN_ALL'
                            ? (isJapanese ? '応募者全員自動入力 (無制限)' : '지원자 전원 자동 입력 (무제한)')
                            : (isJapanese ? `先着 ${targetPlayers}名 (${summaryText})` : `선착순 정원 ${targetPlayers}명 (${summaryText})`)}
                        </span>
                      </button>

                      {/* 3. 모집 인원 관리 (접수 현황 · 명단 체크) 전용 팝업 트리거 */}
                      <button
                        type="button"
                        data-testid="btn-open-applicant-manager"
                        onClick={() => {
                          setApplicantManageTab('LIST');
                          setShowApplicantManageModal(true);
                        }}
                        className="w-full bg-gradient-to-r from-indigo-50 via-purple-50 to-indigo-50 hover:from-indigo-100 hover:to-purple-100 p-3 rounded-xl border-2 border-indigo-300 flex items-center justify-between gap-2 text-left cursor-pointer transition shadow-2xs"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-black text-indigo-950 flex items-center gap-1.5">
                            <span>📋 {isJapanese ? '募集人数管理 (応募状況・名簿チェック)' : '모집 인원 관리 (접수 현황 · 명단 체크)'}</span>
                          </div>
                          <div className="text-[10.5px] text-indigo-800 font-bold mt-0.5 truncate">
                            {preApplicants.length > 0
                              ? (isJapanese
                                  ? `応募基準 予想組: ${formatOptimalGroupSummary(preApplicants.length, true)}`
                                  : `현재 접수 인원 기준 ${formatOptimalGroupSummary(preApplicants.length, false)}`)
                              : (isJapanese
                                  ? '名簿確認・直接追加・クラブ会員読込 → 次の組編成へ連動'
                                  : '접수 명단 확인 · 직접 추가 · 클럽 회원 불러오기')}
                          </div>
                        </div>
                        <span className="px-2.5 py-1.5 rounded-lg bg-indigo-700 text-white text-[11px] font-black shrink-0 shadow-2xs">
                          {recruitPolicy === 'OPEN_ALL'
                            ? (isJapanese ? `計 ${preApplicants.length}名 応募 (無制限)` : `총 ${preApplicants.length}명 접수 (무제한)`)
                            : (
                                isJapanese
                                  ? `${preApplicants.length} / ${targetPlayers}名${preApplicants.length > targetPlayers ? ` (+待機${preApplicants.length - targetPlayers})` : ''}`
                                  : `${preApplicants.length} / ${targetPlayers}명 접수${preApplicants.length > targetPlayers ? ` (+대기 ${preApplicants.length - targetPlayers})` : ''}`
                              )}
                        </span>
                      </button>
                    </div>
                  );
                })()
              )}

              {/* Step 2 하단 이동 버튼 (터치 영역 min-height 54px 및 여백 14px) */}
              <div className="pt-3 flex gap-3.5">
                <button
                  type="button"
                  onClick={() => setTournamentWizardStep(1)}
                  className="w-1/3 min-h-[54px] py-3 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-sm rounded-xl cursor-pointer transition border border-stone-300"
                >
                  ◀ 이전 단계
                </button>
                <button
                  type="button"
                  data-testid="btn-wizard-step2-confirm"
                  onClick={() => {
                    if (tournamentType === 'CLUB_MATCH') {
                      handleOpenMatchRosterModal();
                    } else {
                      setTournamentWizardStep(3);
                    }
                  }}
                  className="w-2/3 min-h-[54px] py-3 bg-purple-700 hover:bg-purple-800 text-white font-black text-sm sm:text-base rounded-xl shadow-md flex items-center justify-center gap-1.5 cursor-pointer active:scale-98 transition"
                >
                  <span>{isJapanese ? '確認' : '확인'}</span>
                </button>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* STEP 3: 조 편성은 (3대 쉬운 말 조 편성 선택 & 고급 규정 토글) */}
          {/* ========================================================================= */}
          {tournamentWizardStep === 3 && (
            <div className="space-y-3 animate-fadeIn">
              {/* 대항전 팀별 출전 명단 요약 바 (명단 확정/재관리 바로가기) */}
              {tournamentType === 'CLUB_MATCH' && (() => {
                const matchTeams = getMatchTeamsMeta();
                return (
                  <div
                    data-testid="step3-match-roster-status"
                    className="bg-purple-50/90 border border-purple-200 rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="font-black text-purple-950 truncate">
                      ⚔️{' '}
                      {matchTeams
                        .map(
                          (t) =>
                            `${t.badge}(${t.clubName}) ${(matchTeamRosters[t.teamKey] || []).length}/${playersPerTeam}명`
                        )
                        .join(' · ')}
                    </span>
                    <button
                      type="button"
                      onClick={handleOpenMatchRosterModal}
                      className="px-2.5 py-1 rounded-lg bg-purple-700 hover:bg-purple-800 text-white font-black text-[11px] cursor-pointer shrink-0 transition"
                    >
                      명단 관리 ➔
                    </button>
                  </div>
                );
              })()}

              {/* 현재 접수 현황 1줄 바 (모집 인원 관리 바로 재진입) */}
              {tournamentType !== 'CLUB_MATCH' && (
                <div
                  data-testid="step3-applicant-status"
                  className="bg-indigo-50/90 border border-indigo-200 rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <span className="font-black text-indigo-950 truncate">
                    📋 {isJapanese ? '現在応募状況:' : '현재 접수 현황:'}{' '}
                    {recruitPolicy === 'FIXED_QUOTA'
                      ? (isJapanese ? `計 ${preApplicants.length}名 / 先着定員 ${targetPlayers}名` : `총 ${preApplicants.length}명 / 선착순 정원 ${targetPlayers}명`)
                      : (isJapanese ? `計 ${preApplicants.length}名 (定員無制限)` : `총 ${preApplicants.length}명 · 정원 무제한`)}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setApplicantManageTab('LIST');
                      setShowApplicantManageModal(true);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white font-black text-[11px] cursor-pointer shrink-0 transition"
                  >
                    {isJapanese ? '名簿管理 ➔' : '명단 관리 ➔'}
                  </button>
                </div>
              )}

              {/* 1. 조 편성 방식 선택 (멀티 선택 + 개설자 조건 + 추가) */}
              <div className="space-y-2 bg-purple-50/70 p-3 rounded-2xl border border-purple-200">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-black text-purple-950 flex items-center gap-1">
                    <span>🎯 조 편성 방식 선택</span>
                  </label>
                  <span className="text-[10px] font-black text-purple-700 bg-white px-2 py-0.5 rounded-full border border-purple-200">
                    복수(멀티) 적용 가능
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { rule: 'RANDOM' as const, label: '🎲 랜덤 편성' },
                      { rule: 'BALANCED_GENDER' as const, label: '⚖️ 남녀 성비 균등' },
                      { rule: 'BALANCED_TIER' as const, label: '🏆 실력 평준화' },
                      { rule: 'FIRST_COME' as const, label: '⏱️ 선착순 배정' },
                    ] as const
                  ).map((opt) => {
                    const active = selectedGroupingRules.includes(opt.rule);
                    return (
                      <button
                        key={opt.rule}
                        type="button"
                        data-testid={`btn-grouping-rule-${opt.rule}`}
                        onClick={() => toggleGroupingRule(opt.rule)}
                        className={`px-2.5 py-1.5 rounded-xl text-xs font-black border transition cursor-pointer flex items-center gap-1 active:scale-95 ${
                          active
                            ? 'bg-purple-700 text-white border-purple-800 shadow-2xs'
                            : 'bg-white text-stone-700 border-stone-300 hover:bg-purple-50'
                        }`}
                      >
                        <span>{active ? '✓' : '+'}</span>
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    data-testid="btn-toggle-add-grouping-cond"
                    onClick={() => setShowAddGroupingCondition((prev) => !prev)}
                    className={`px-2.5 py-1.5 rounded-xl text-xs font-black border transition cursor-pointer flex items-center gap-1 active:scale-95 ${
                      showAddGroupingCondition
                        ? 'bg-amber-500 text-stone-950 border-amber-600'
                        : 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>조건 추가</span>
                  </button>
                </div>

                {showAddGroupingCondition && (
                  <div className="flex items-center gap-1.5 pt-1">
                    <input
                      type="text"
                      value={newGroupingConditionInput}
                      onChange={(e) => setNewGroupingConditionInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddCustomGroupingCondition();
                        }
                      }}
                      placeholder="예: 부부 동일조, 시니어 A코스 우선 배치"
                      className="flex-1 px-2.5 py-1.5 bg-white border border-purple-300 rounded-xl text-xs font-bold focus:outline-none focus:border-purple-600"
                    />
                    <button
                      type="button"
                      onClick={handleAddCustomGroupingCondition}
                      className="px-3 py-1.5 bg-purple-700 hover:bg-purple-800 text-white text-xs font-black rounded-xl cursor-pointer shrink-0"
                    >
                      + 추가
                    </button>
                  </div>
                )}

                {customGroupingConditions.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {customGroupingConditions.map((cond) => (
                      <span
                        key={cond}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-100 text-amber-950 border border-amber-300 text-[11px] font-black"
                      >
                        <span>📌 {cond}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setCustomGroupingConditions((prev) => prev.filter((c) => c !== cond))
                          }
                          className="text-amber-700 hover:text-rose-700 cursor-pointer"
                          title="조건 삭제"
                        >
                          ✕
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* 2. 공식 경기 방식 (1줄 컴팩트 바 + 관리) & 참가비 (1줄 바) */}
              <div className="space-y-1.5">
                <div
                  data-testid="step3-game-mode-row"
                  onClick={() => setShowCreateGameModeModal(true)}
                  className="px-3 py-2.5 bg-indigo-50/70 hover:bg-indigo-100/70 rounded-2xl border border-indigo-200 flex items-center justify-between gap-2 cursor-pointer transition"
                >
                  <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs font-black text-stone-900 shrink-0">🏆 공식 경기 방식</span>
                    <span className="text-xs font-extrabold text-indigo-800 truncate">
                      {gameMode === 'STROKE'
                        ? '(기본: 정통 스트로크)'
                        : `(${ClubStorage.getGameModeInfo(gameMode).title})`}
                    </span>
                  </div>
                  <span className="shrink-0 px-2.5 py-1 bg-white text-indigo-800 border border-indigo-300 rounded-xl text-[11px] font-black">
                    관리 ▸
                  </span>
                </div>

                <div
                  onClick={() => setShowCreateFeeModal(true)}
                  className="px-3 py-2 bg-stone-50 hover:bg-stone-100 rounded-2xl border border-stone-200 flex items-center justify-between gap-2 cursor-pointer transition"
                >
                  <div className="min-w-0 flex items-center gap-1.5">
                    <Coins className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                    <span className="text-xs font-black text-stone-800">참가비</span>
                    <span className="text-[11px] font-bold text-amber-800 truncate">
                      {entryFee > 0 ? `1인 ${entryFee.toLocaleString()}원` : '무료'}
                    </span>
                  </div>
                  <span className="shrink-0 px-2.5 py-1 bg-white text-stone-700 border border-stone-300 rounded-xl text-[11px] font-black">
                    설정 ▸
                  </span>
                </div>
              </div>

              {/* 3. 로컬 룰 & 특별시상 공시 (행운상·행사 조건 추가 관리) */}
              <div
                data-testid="btn-open-rules-awards-modal"
                onClick={() => setShowCreateRulesModal(true)}
                className="px-3 py-2.5 bg-emerald-50/70 hover:bg-emerald-100/70 rounded-2xl border border-emerald-200 flex items-center justify-between gap-2 cursor-pointer transition"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <Award className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <span className="text-xs font-black text-emerald-950">로컬 룰 &amp; 특별시상 공시</span>
                    {(customSpecialAwards.length > 0 || customEventConditions.length > 0) && (
                      <span className="text-[10px] font-black bg-emerald-700 text-white px-2 py-0.5 rounded-full">
                        시상 {customSpecialAwards.length} · 조건 {customEventConditions.length}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-stone-600 font-bold truncate mt-0.5">
                    {gameRuleNotes.trim() || '행운상 · 특별시상 · 행사 조건을 + 추가 관리하세요'}
                  </div>
                </div>
                <span className="shrink-0 px-2.5 py-1 bg-white text-emerald-800 border border-emerald-300 rounded-xl text-[11px] font-black">
                  관리 ▸
                </span>
              </div>

              {/* 총무 이름 */}
              <div className="space-y-1">
                <label className="text-xs font-extrabold text-stone-800">{isJapanese ? '幹事 / 主催者名' : '총무 / 주최자 이름'}</label>
                <input
                  type="text"
                  value={hostName}
                  onChange={(e) => setHostName(e.target.value)}
                  placeholder="성명 입력"
                  required
                  className="w-full px-3 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-xs font-bold"
                />
              </div>

              {/* Step 3 확인 버튼 (조 편성 결과 확인·관리 팝업으로 이동) */}
              <div className="pt-3 flex gap-3.5">
                <button
                  type="button"
                  onClick={() => setTournamentWizardStep(2)}
                  className="w-1/3 min-h-[56px] py-3.5 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-sm rounded-xl cursor-pointer transition border border-stone-300"
                >
                  ◀ 이전 단계
                </button>
                <button
                  type="button"
                  data-testid="btn-wizard-step3-confirm"
                  onClick={handleOpenGroupingPreview}
                  className="w-2/3 min-h-[56px] py-3.5 bg-gradient-to-r from-purple-700 to-indigo-800 hover:from-purple-800 hover:to-indigo-900 text-white font-black text-sm sm:text-base rounded-xl shadow-lg active:scale-98 transition flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span>{isJapanese ? '確認' : '확인'}</span>
                </button>
              </div>
            </div>
          )}
            </form>
          </div>
        </div>
        );
      })()}

      {/* ------------------------------------------------------------------------- */}
      {/* SUB-MODAL: 참가 인원 모집 방식 단계별 전용 팝업 (정원 무제한 자유 모집 vs 정원 제한 선착순) */}
      {/* ------------------------------------------------------------------------- */}
      {recruitPolicyPopup && (() => {
        const safeQuota = Math.max(1, Math.min(999, tempQuotaInput || 1));
        const popupSummaryText = formatOptimalGroupSummary(safeQuota, isJapanese);
        return (
          <div
            className="fixed inset-0 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
            style={{ zIndex: 99999 }}
          >
            <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl border border-purple-200 overflow-hidden flex flex-col">
              {/* 상단 헤더 */}
              <div className="bg-gradient-to-r from-purple-800 to-indigo-900 text-white p-4 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setRecruitPolicyPopup(null)}
                  className="px-2.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-black cursor-pointer shrink-0"
                >
                  ← {isJapanese ? '戻る' : '이전'}
                </button>
                <h3 className="font-extrabold text-sm sm:text-base truncate">
                  {recruitPolicyPopup === 'OPEN_ALL'
                    ? (isJapanese ? '👥 定員無制限 自由募集' : '👥 정원 무제한 자유 모집')
                    : (isJapanese ? '🎯 定員制限 先着順 人数設定' : '🎯 정원 제한 선착순 인원 설정')}
                </h3>
                <button
                  type="button"
                  onClick={() => setRecruitPolicyPopup(null)}
                  className="text-purple-200 hover:text-white p-1 rounded-lg cursor-pointer shrink-0"
                  aria-label="닫기"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* 본문 */}
              <div className="p-4 space-y-4 text-stone-800">
                {recruitPolicyPopup === 'OPEN_ALL' ? (
                  <div className="bg-purple-50/80 border border-purple-200 rounded-2xl p-4 space-y-2 text-xs sm:text-sm leading-relaxed">
                    <div className="font-black text-purple-950 text-sm">
                      📢 {isJapanese ? '応募者全員を制限なく自動登録します' : '지원한 인원 전원을 제한 없이 자동 입력합니다'}
                    </div>
                    <p className="text-stone-700 font-medium">
                      {isJapanese
                        ? '事前の上限人数を設定せず、参加申請した会員・ゲスト全員がそのまま大会名簿へ自動登録されます。大会カードとダッシュボードには現在の累計申請人数(計 ○名 応募)が自動表示されます。'
                        : '정원 상한 없이 참가를 신청한 회원과 게스트 전원이 대회 명단에 자동으로 입력되며, 대회 카드와 대시보드에 실제 지원 총인원(총 ○명 신청)이 자동 집계되어 표시됩니다.'}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <p className="text-xs font-bold text-stone-600">
                      {isJapanese
                        ? '先着順で締め切る最大定員を設定してください。（超過時はキャンセル待ちへ自動登録）'
                        : '선착순으로 마감할 최대 정원 숫자를 입력하세요. (정원 초과 신청 시 대기자 명단으로 자동 배치됩니다)'}
                    </p>

                    <div className="bg-purple-50/70 p-3.5 rounded-2xl border border-purple-200 space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => setTempQuotaInput(Math.max(1, safeQuota - 1))}
                          className="w-14 h-14 min-h-[52px] rounded-xl bg-white hover:bg-purple-100 active:scale-95 text-purple-900 flex items-center justify-center font-black text-3xl border border-purple-300 transition cursor-pointer shadow-xs shrink-0"
                          title={isJapanese ? '1人減らす' : '1명 내림'}
                        >
                          <Minus className="w-6 h-6 stroke-[3]" />
                        </button>

                        <div className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 bg-white rounded-xl border-2 border-purple-500 text-center min-h-[52px]">
                          <input
                            type="number"
                            min={1}
                            max={999}
                            value={tempQuotaInput}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setTempQuotaInput(Number.isNaN(val) ? 1 : Math.max(0, Math.min(999, val)));
                            }}
                            className="w-24 text-center text-3xl font-black text-purple-950 bg-transparent focus:outline-none"
                          />
                          <span className="text-lg font-black text-purple-800">{isJapanese ? '人' : '명'}</span>
                        </div>

                        <button
                          type="button"
                          onClick={() => setTempQuotaInput(Math.min(999, safeQuota + 1))}
                          className="w-14 h-14 min-h-[52px] rounded-xl bg-purple-700 hover:bg-purple-800 active:scale-95 text-white flex items-center justify-center font-black text-3xl border border-purple-800 transition cursor-pointer shadow-md shrink-0"
                          title={isJapanese ? '1人増やす' : '1명 올림'}
                        >
                          <Plus className="w-6 h-6 stroke-[3]" />
                        </button>
                      </div>

                      <div className="bg-purple-100 p-3 rounded-xl border border-purple-300 text-xs sm:text-sm font-black text-purple-950 flex items-center justify-between">
                        <span>🎯 {isJapanese ? `先着定員 ${safeQuota}名` : `선착순 정원 ${safeQuota}명`}</span>
                        <span className="text-purple-800 font-extrabold">➔ {popupSummaryText}</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* 모집 인원 관리 (현재 접수 현황 확인 · 명단 체크 바로가기) */}
              <div className="px-4 pb-3">
                <button
                  type="button"
                  data-testid="btn-popup-open-applicant-manager"
                  onClick={() => {
                    if (recruitPolicyPopup === 'OPEN_ALL') {
                      setRecruitPolicy('OPEN_ALL');
                    } else {
                      setRecruitPolicy('FIXED_QUOTA');
                      handleTargetPlayersChange(safeQuota);
                    }
                    setRecruitPolicyPopup(null);
                    setApplicantManageTab('LIST');
                    setShowApplicantManageModal(true);
                  }}
                  className="w-full py-2.5 px-3 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-300 text-indigo-950 font-black text-xs flex items-center justify-between gap-2 cursor-pointer transition"
                >
                  <span className="truncate">
                    {recruitPolicyPopup === 'OPEN_ALL'
                      ? (isJapanese
                          ? `📋 募集人数管理 · 現在応募 計 ${preApplicants.length}名 (定員無制限)`
                          : `📋 모집 인원 관리 · 현재 접수 총 ${preApplicants.length}명 (정원 무제한)`)
                      : (isJapanese
                          ? `📋 募集人数管理 · 現在応募 ${preApplicants.length}名 / 先着定員 ${safeQuota}名`
                          : `📋 모집 인원 관리 · 현재 접수 ${preApplicants.length}명 / 선착순 정원 ${safeQuota}명`)}
                  </span>
                  <span className="text-indigo-700 shrink-0 font-black">➔</span>
                </button>
              </div>

              {/* 하단 버튼 */}
              <div className="p-4 pt-0 flex gap-3">
                <button
                  type="button"
                  onClick={() => setRecruitPolicyPopup(null)}
                  className="w-1/3 min-h-[50px] py-2.5 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-sm rounded-xl cursor-pointer transition border border-stone-300"
                >
                  ← {isJapanese ? '戻る' : '이전'}
                </button>
                {recruitPolicyPopup === 'OPEN_ALL' ? (
                  <button
                    type="button"
                    data-testid="btn-confirm-open-all"
                    onClick={() => {
                      setRecruitPolicy('OPEN_ALL');
                      setRecruitPolicyPopup(null);
                      setTournamentWizardStep(3);
                    }}
                    className="w-2/3 min-h-[50px] py-2.5 bg-purple-700 hover:bg-purple-800 text-white font-black text-sm rounded-xl shadow-md cursor-pointer transition"
                  >
                    {isJapanese ? '確認' : '확인'}
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid="btn-confirm-fixed-quota"
                    onClick={() => {
                      setRecruitPolicy('FIXED_QUOTA');
                      handleTargetPlayersChange(safeQuota);
                      setRecruitPolicyPopup(null);
                      setTournamentWizardStep(3);
                    }}
                    className="w-2/3 min-h-[50px] py-2.5 bg-purple-700 hover:bg-purple-800 text-white font-black text-sm rounded-xl shadow-md cursor-pointer transition"
                  >
                    {isJapanese ? `確認 (${safeQuota}名 適用)` : `확인 (${safeQuota}명 적용)`}
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* ------------------------------------------------------------------------- */}
      {/* SUB-MODAL: 모집 인원 관리 (접수 현황 · 명단 추가 · 클럽 회원 불러오기 · 일괄 입력) */}
      {/* ------------------------------------------------------------------------- */}
      {showApplicantManageModal && (() => {
        const isFixedQuota = recruitPolicy === 'FIXED_QUOTA';
        const effectiveCap = isFixedQuota ? targetPlayers : null;
        const confirmedCount = effectiveCap ? Math.min(preApplicants.length, effectiveCap) : preApplicants.length;
        const waitCount = effectiveCap && preApplicants.length > effectiveCap ? preApplicants.length - effectiveCap : 0;
        const remainingCount = effectiveCap && preApplicants.length < effectiveCap ? effectiveCap - preApplicants.length : 0;
        const selectedClub = clubs.find((c) => c.id === tournamentClubId);
        const sourceClubs = selectedClub ? [selectedClub] : myClubs;
        const clubMemberPool = sourceClubs.flatMap((c) =>
          (c.members || []).map((m) => ({ ...m, _clubName: c.name }))
        );
        const expectedGroupSummary = preApplicants.length > 0
          ? formatOptimalGroupSummary(preApplicants.length, isJapanese)
          : (isJapanese ? '名簿追加で自動計算' : '명단 접수 시 조 편성 자동 계산');

        return (
          <div
            className="fixed inset-0 bg-black/85 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
            style={{ zIndex: 100000 }}
          >
            <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl border border-indigo-200 overflow-hidden flex flex-col max-h-[90vh]">
              {/* 헤더 */}
              <div className="bg-gradient-to-r from-indigo-800 via-purple-800 to-indigo-900 text-white p-4 flex items-center justify-between gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowApplicantManageModal(false)}
                  className="px-2.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-black cursor-pointer shrink-0"
                >
                  ← {isJapanese ? '戻る' : '이전'}
                </button>
                <h3 className="font-extrabold text-sm sm:text-base truncate">
                  📋 {isJapanese ? '募集人数管理' : '모집 인원 관리'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowApplicantManageModal(false)}
                  className="text-indigo-200 hover:text-white p-1 rounded-lg cursor-pointer shrink-0"
                  aria-label="닫기"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* 현재 접수 현황 배너 */}
              <div className="px-4 pt-3 pb-2 bg-indigo-50/70 border-b border-indigo-200 space-y-1.5 shrink-0">
                <div className="flex items-center justify-between text-xs font-black text-indigo-950">
                  <span>
                    {isFixedQuota
                      ? (isJapanese
                          ? `現在応募 ${preApplicants.length}名 / 先着定員 ${targetPlayers}名`
                          : `현재 접수 ${preApplicants.length}명 / 선착순 정원 ${targetPlayers}명`)
                      : (isJapanese
                          ? `現在応募 計 ${preApplicants.length}名`
                          : `현재 접수 총 ${preApplicants.length}명`)}
                  </span>
                  <span className={`px-2 py-0.5 rounded-md text-[10.5px] font-black ${
                    isFixedQuota
                      ? waitCount > 0
                        ? 'bg-amber-100 text-amber-900 border border-amber-300'
                        : 'bg-purple-100 text-purple-900 border border-purple-200'
                      : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                  }`}>
                    {isFixedQuota
                      ? waitCount > 0
                        ? `확정 ${confirmedCount}명 · 대기 ${waitCount}명`
                        : `잔여 ${remainingCount}석`
                      : '정원 무제한 자유 모집'}
                  </span>
                </div>
                <div className="text-[11px] font-bold text-indigo-800 flex items-center justify-between">
                  <span>🎯 {isJapanese ? '現在応募基準 予想組:' : '접수 인원 기준 예상 조 편성:'}</span>
                  <span className="font-black">{expectedGroupSummary}</span>
                </div>
              </div>

              {/* 내부 3탭 */}
              <div className="grid grid-cols-3 gap-1 bg-stone-100 p-1.5 mx-4 mt-3 rounded-xl border border-stone-200 shrink-0">
                <button
                  type="button"
                  data-testid="tab-applicant-list"
                  onClick={() => setApplicantManageTab('LIST')}
                  className={`py-1.5 rounded-lg text-[11px] font-black cursor-pointer transition ${
                    applicantManageTab === 'LIST'
                      ? 'bg-white text-indigo-900 shadow-2xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  접수 명단 ({preApplicants.length})
                </button>
                <button
                  type="button"
                  data-testid="tab-applicant-club-members"
                  onClick={() => setApplicantManageTab('CLUB_MEMBERS')}
                  className={`py-1.5 rounded-lg text-[11px] font-black cursor-pointer transition ${
                    applicantManageTab === 'CLUB_MEMBERS'
                      ? 'bg-white text-indigo-900 shadow-2xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  클럽 회원
                </button>
                <button
                  type="button"
                  data-testid="tab-applicant-bulk-paste"
                  onClick={() => setApplicantManageTab('BULK_PASTE')}
                  className={`py-1.5 rounded-lg text-[11px] font-black cursor-pointer transition ${
                    applicantManageTab === 'BULK_PASTE'
                      ? 'bg-white text-indigo-900 shadow-2xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  일괄 붙여넣기
                </button>
              </div>

              {/* 본문 스크롤 영역 */}
              <div className="p-4 space-y-3 overflow-y-auto flex-1">
                {applicantManageTab === 'LIST' && (
                  <div className="space-y-3">
                    {/* 단건 빠른 추가 */}
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        data-testid="input-single-applicant-name"
                        value={newApplicantName}
                        onChange={(e) => setNewApplicantName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddSinglePreApplicant();
                          }
                        }}
                        placeholder="참가자 이름 입력"
                        className="flex-1 min-w-0 px-3 py-2 text-xs font-bold border border-stone-300 rounded-xl focus:outline-none focus:border-indigo-500 text-stone-900"
                      />
                      <button
                        type="button"
                        onClick={() => setNewApplicantGender((g) => (g === 'M' ? 'F' : 'M'))}
                        className={`px-2.5 py-2 rounded-xl text-xs font-black border cursor-pointer shrink-0 ${
                          newApplicantGender === 'F'
                            ? 'bg-rose-50 text-rose-700 border-rose-300'
                            : 'bg-sky-50 text-sky-800 border-sky-300'
                        }`}
                      >
                        {newApplicantGender === 'F' ? '여' : '남'}
                      </button>
                      <button
                        type="button"
                        data-testid="btn-add-single-applicant"
                        onClick={handleAddSinglePreApplicant}
                        className="px-3 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-black cursor-pointer shrink-0"
                      >
                        + 추가
                      </button>
                    </div>

                    {/* 접수 명단 */}
                    {preApplicants.length === 0 ? (
                      <div className="py-6 px-4 text-center bg-stone-50 rounded-2xl border border-dashed border-stone-300 space-y-1">
                        <div className="text-xs font-black text-stone-700">아직 사전 접수된 명단이 없습니다</div>
                        <p className="text-[11px] text-stone-500 font-medium leading-relaxed">
                          위 입력칸에서 참가자를 추가하거나 [클럽 회원] · [일괄 붙여넣기]로 미리 명단을 등록한 뒤 조 편성을 진행할 수 있습니다. (개설 후에도 실시간 신청·추가 가능)
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] font-bold text-stone-600 px-1">
                          <span>접수된 참가자 명단 (총 {preApplicants.length}명)</span>
                          <button
                            type="button"
                            onClick={() => setPreApplicants([])}
                            className="text-rose-600 hover:text-rose-800 font-black cursor-pointer"
                          >
                            전체 비우기
                          </button>
                        </div>
                        <div className="space-y-1 max-h-52 overflow-y-auto pr-0.5">
                          {preApplicants.map((p, idx) => {
                            const waitNum = isFixedQuota && targetPlayers > 0 && idx >= targetPlayers
                              ? idx - targetPlayers + 1
                              : null;
                            return (
                              <div
                                key={p.id}
                                className="flex items-center justify-between bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 text-xs"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="text-[10.5px] font-black text-stone-500 w-5">{idx + 1}.</span>
                                  <span className="font-black text-stone-900 truncate">{p.name}</span>
                                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                                    p.gender === 'F' ? 'bg-rose-100 text-rose-700' : 'bg-sky-100 text-sky-800'
                                  }`}>
                                    {p.gender === 'F' ? '여' : '남'}
                                  </span>
                                  {waitNum && (
                                    <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-black">
                                      대기 {waitNum}번
                                    </span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setPreApplicants((prev) => prev.filter((item) => item.id !== p.id))}
                                  className="text-stone-400 hover:text-rose-600 font-black px-1.5 py-0.5 cursor-pointer"
                                  title="삭제"
                                >
                                  ✕
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {applicantManageTab === 'CLUB_MEMBERS' && (
                  <div className="space-y-2.5">
                    {clubMemberPool.length === 0 ? (
                      <div className="py-6 text-center bg-stone-50 rounded-2xl border border-dashed border-stone-300 text-xs text-stone-500 font-bold">
                        불러올 소속 클럽 회원 명부가 없습니다. 직접 추가 또는 일괄 붙여넣기를 이용해 주세요.
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center justify-between text-xs font-bold text-stone-700">
                          <span>대상 클럽 회원 ({clubMemberPool.length}명)</span>
                          <button
                            type="button"
                            onClick={() => handleAddAllClubMembersToPreApplicants(clubMemberPool)}
                            className="px-2.5 py-1 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-[11px] font-black cursor-pointer"
                          >
                            + 전체 담기
                          </button>
                        </div>
                        <div className="space-y-1 max-h-60 overflow-y-auto pr-0.5">
                          {clubMemberPool.map((m) => {
                            const added = preApplicants.some((p) => p.name.trim() === m.name.trim());
                            return (
                              <button
                                key={`${m._clubName}-${m.id}`}
                                type="button"
                                onClick={() => handleToggleClubMemberPreApplicant(m)}
                                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer transition ${
                                  added
                                    ? 'bg-indigo-50 border-indigo-400 text-indigo-950'
                                    : 'bg-white border-stone-200 text-stone-800 hover:bg-stone-50'
                                }`}
                              >
                                <span className="flex items-center gap-1.5 truncate">
                                  <span className="font-black">{m.name}</span>
                                  <span className="text-[10px] text-stone-500">({m._clubName})</span>
                                </span>
                                <span className={`text-[11px] font-black ${added ? 'text-indigo-700' : 'text-stone-500'}`}>
                                  {added ? '✓ 접수됨' : '+ 추가'}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </div>
                )}

                {applicantManageTab === 'BULK_PASTE' && (
                  <div className="space-y-2.5">
                    <p className="text-[11px] text-stone-600 font-bold">
                      카톡방이나 엑셀에서 복사한 참가자 이름을 쉼표(,) 또는 줄바꿈으로 구분해 붙여넣으세요.
                    </p>
                    <textarea
                      data-testid="textarea-bulk-applicants"
                      rows={5}
                      value={bulkApplicantText}
                      onChange={(e) => setBulkApplicantText(e.target.value)}
                      placeholder={'예:\n홍길동, 김철수, 이영희\n박민수'}
                      className="w-full p-3 rounded-xl border border-stone-300 text-xs font-bold text-stone-900 focus:outline-none focus:border-indigo-500"
                    />
                    <button
                      type="button"
                      data-testid="btn-bulk-add-applicants"
                      onClick={handleBulkAddPreApplicants}
                      className="w-full py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-black cursor-pointer shadow-2xs"
                    >
                      📋 명단 한꺼번에 접수하기
                    </button>
                  </div>
                )}
              </div>

              {/* 하단 버튼 */}
              <div className="p-4 pt-2 border-t border-stone-100 flex gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowApplicantManageModal(false)}
                  className="w-1/3 min-h-[50px] py-2.5 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-sm rounded-xl cursor-pointer transition border border-stone-300"
                >
                  ← {isJapanese ? '戻る' : '이전'}
                </button>
                <button
                  type="button"
                  data-testid="btn-confirm-applicants-to-step3"
                  onClick={() => {
                    setShowApplicantManageModal(false);
                    setTournamentWizardStep(3);
                  }}
                  className="w-2/3 min-h-[50px] py-2.5 bg-purple-700 hover:bg-purple-800 text-white font-black text-sm rounded-xl shadow-md cursor-pointer transition"
                >
                  {isJapanese ? `確認 (${preApplicants.length}名 ➔ ③ 組編成)` : `확인 (${preApplicants.length}명 ➔ ③ 조 편성)`}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ------------------------------------------------------------------------- */}
      {/* SUB-MODAL: 클럽 대항전 팀별 출전 명단 확인 · 관리 팝업 (A팀 vs B팀 체크 후 ③ 조 편성 진입) */}
      {/* ------------------------------------------------------------------------- */}
      {showMatchRosterModal && (() => {
        const teams = getMatchTeamsMeta();
        const activeTeam = teams.find((t) => t.teamKey === activeMatchTeamKey) || teams[0];
        const activeRoster = matchTeamRosters[activeTeam.teamKey] || [];
        const totalMatchPlayers = teams.reduce(
          (sum, t) => sum + (matchTeamRosters[t.teamKey] || []).length,
          0
        );
        const checkedTeamsCount = teams.filter((t) => matchTeamChecked[t.teamKey]).length;

        return (
          <div
            data-testid="modal-match-roster-confirm"
            className="fixed inset-0 bg-black/85 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fadeIn"
            style={{ zIndex: 99990 }}
          >
            <div className="bg-white rounded-3xl w-full max-w-2xl shadow-2xl border border-purple-200 overflow-hidden flex flex-col max-h-[92vh]">
              {/* 헤더 */}
              <div className="bg-gradient-to-r from-purple-800 via-indigo-800 to-indigo-900 text-white p-4 flex items-center justify-between gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowMatchRosterModal(false)}
                  className="px-2.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-black cursor-pointer shrink-0"
                >
                  ← {isJapanese ? '戻る' : '이전'}
                </button>
                <div className="text-center min-w-0">
                  <h3 className="font-extrabold text-sm sm:text-base truncate">
                    ⚔️ {isJapanese ? '対抗戦 チーム別出場名簿 確認・管理' : '대항전 팀별 출전 명단 확인 · 관리'}
                  </h3>
                  <p className="text-[10.5px] text-purple-200 font-bold truncate">
                    팀당 기준 {playersPerTeam}명 · 현재 총 {totalMatchPlayers}명 등록 ({checkedTeamsCount}/{teams.length}팀 확인됨)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowMatchRosterModal(false)}
                  className="text-purple-200 hover:text-white p-1 rounded-lg cursor-pointer shrink-0"
                  aria-label="닫기"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* 본문 */}
              <div className="p-4 space-y-3 overflow-y-auto flex-1 text-stone-800">
                {/* 팀별 명단 카드 (A팀 · B팀 좌우 나란히 표출) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {teams.map((team) => {
                    const list = matchTeamRosters[team.teamKey] || [];
                    const isChecked = Boolean(matchTeamChecked[team.teamKey]);
                    const isActive = activeTeam.teamKey === team.teamKey;
                    return (
                      <div
                        key={team.teamKey}
                        data-testid={`match-team-card-${team.teamKey}`}
                        onClick={() => {
                          setActiveMatchTeamKey(team.teamKey);
                          if (team.clubMembers.length === 0 && matchRosterInputTab === 'CLUB_MEMBERS') {
                            setMatchRosterInputTab('DIRECT');
                          }
                        }}
                        className={`p-3 rounded-2xl border-2 space-y-2 cursor-pointer transition ${
                          isActive
                            ? 'bg-purple-50/70 border-purple-600 shadow-xs'
                            : 'bg-white border-stone-200 hover:border-purple-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`text-[10.5px] font-black px-2 py-0.5 rounded-md shrink-0 ${
                                team.teamKey === 'TEAM_A'
                                  ? 'bg-purple-700 text-white'
                                  : 'bg-indigo-700 text-white'
                              }`}
                            >
                              {team.badge}
                            </span>
                            <span className="text-xs font-black text-stone-900 truncate">{team.clubName}</span>
                          </div>
                          <span
                            className={`text-[11px] font-black shrink-0 ${
                              list.length >= playersPerTeam ? 'text-emerald-700' : 'text-purple-800'
                            }`}
                          >
                            {list.length} / {playersPerTeam}명
                          </span>
                        </div>

                        {/* 팀 명단 목록 */}
                        <div className="bg-white rounded-xl border border-stone-200 p-2 max-h-36 overflow-y-auto space-y-1">
                          {list.length === 0 ? (
                            <div className="text-[11px] text-stone-400 font-bold text-center py-4">
                              아직 등록된 선수가 없습니다. 아래에서 추가해 주세요.
                            </div>
                          ) : (
                            <div className="flex flex-wrap gap-1">
                              {list.map((p, idx) => (
                                <span
                                  key={p.id}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-stone-50 border border-stone-200 text-[11px] font-bold text-stone-800"
                                >
                                  <span className="text-stone-400 font-black">{idx + 1}.</span>
                                  <span>{p.name}</span>
                                  <span
                                    className={`text-[9.5px] px-1 rounded font-black ${
                                      p.gender === 'F' ? 'bg-rose-100 text-rose-700' : 'bg-sky-100 text-sky-700'
                                    }`}
                                  >
                                    {p.gender === 'F' ? '여' : '남'}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleRemoveMatchPlayer(team.teamKey, p.id);
                                    }}
                                    className="text-stone-400 hover:text-rose-600 cursor-pointer ml-0.5"
                                    title="제외"
                                  >
                                    ✕
                                  </button>
                                </span>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* 팀별 명단 확인 체크 버튼 */}
                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <button
                            type="button"
                            data-testid={`btn-check-team-${team.teamKey}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setMatchTeamChecked((prev) => ({
                                ...prev,
                                [team.teamKey]: !prev[team.teamKey],
                              }));
                            }}
                            className={`flex-1 py-1.5 px-2.5 rounded-xl text-[11px] font-black border transition cursor-pointer flex items-center justify-center gap-1 ${
                              isChecked
                                ? 'bg-emerald-600 text-white border-emerald-700 shadow-2xs'
                                : 'bg-stone-50 text-stone-700 border-stone-300 hover:bg-stone-100'
                            }`}
                          >
                            <span>{isChecked ? '☑️' : '☐'}</span>
                            <span>{isChecked ? `${team.badge} 명단 확인 완료` : `${team.badge} 명단 체크하기`}</span>
                          </button>
                          {list.length > 0 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setMatchTeamRosters((prev) => ({ ...prev, [team.teamKey]: [] }));
                              }}
                              className="text-[10.5px] font-bold text-rose-600 hover:text-rose-800 px-1.5 cursor-pointer"
                            >
                              비우기
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* 선택된 팀 명단 관리 패널 */}
                <div className="bg-stone-50 rounded-2xl border border-stone-200 p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {teams.map((t) => (
                        <button
                          key={`tab-${t.teamKey}`}
                          type="button"
                          onClick={() => {
                            setActiveMatchTeamKey(t.teamKey);
                            if (t.clubMembers.length === 0 && matchRosterInputTab === 'CLUB_MEMBERS') {
                              setMatchRosterInputTab('DIRECT');
                            }
                          }}
                          className={`px-2.5 py-1 rounded-xl text-[11px] font-black border transition cursor-pointer ${
                            activeTeam.teamKey === t.teamKey
                              ? 'bg-purple-700 text-white border-purple-800'
                              : 'bg-white text-stone-700 border-stone-300'
                          }`}
                        >
                          {t.badge} · {t.clubName} ({(matchTeamRosters[t.teamKey] || []).length})
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 입력 방식 탭 */}
                  <div className="grid grid-cols-3 gap-1 bg-white p-1 rounded-xl border border-stone-200">
                    <button
                      type="button"
                      onClick={() => setMatchRosterInputTab('CLUB_MEMBERS')}
                      className={`py-1.5 rounded-lg text-[11px] font-black cursor-pointer transition ${
                        matchRosterInputTab === 'CLUB_MEMBERS'
                          ? 'bg-indigo-700 text-white'
                          : 'text-stone-600 hover:bg-stone-100'
                      }`}
                    >
                      👥 회원 체크 ({activeTeam.clubMembers.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setMatchRosterInputTab('DIRECT')}
                      className={`py-1.5 rounded-lg text-[11px] font-black cursor-pointer transition ${
                        matchRosterInputTab === 'DIRECT'
                          ? 'bg-indigo-700 text-white'
                          : 'text-stone-600 hover:bg-stone-100'
                      }`}
                    >
                      ✏️ 1명씩 추가
                    </button>
                    <button
                      type="button"
                      onClick={() => setMatchRosterInputTab('BULK')}
                      className={`py-1.5 rounded-lg text-[11px] font-black cursor-pointer transition ${
                        matchRosterInputTab === 'BULK'
                          ? 'bg-indigo-700 text-white'
                          : 'text-stone-600 hover:bg-stone-100'
                      }`}
                    >
                      📋 명단 붙여넣기
                    </button>
                  </div>

                  {matchRosterInputTab === 'CLUB_MEMBERS' && (
                    <div className="space-y-2">
                      {activeTeam.clubMembers.length === 0 ? (
                        <div className="p-3 bg-white rounded-xl border border-dashed border-stone-300 text-[11px] font-bold text-stone-500 text-center">
                          '{activeTeam.clubName}' 등록 회원 정보가 없습니다. [1명씩 추가] 또는 [명단 붙여넣기]로 등록해 주세요.
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                fillMatchTeamFromClubMembers(
                                  activeTeam.teamKey,
                                  activeTeam.clubMembers,
                                  playersPerTeam
                                )
                              }
                              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black cursor-pointer"
                            >
                              ⚡ 회원에서 {playersPerTeam}명 채우기
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setMatchTeamRosters((prev) => ({ ...prev, [activeTeam.teamKey]: [] }))
                              }
                              className="text-[11px] font-bold text-stone-500 hover:text-rose-600 cursor-pointer"
                            >
                              선택 초기화
                            </button>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-36 overflow-y-auto">
                            {activeTeam.clubMembers.map((m) => {
                              const picked = activeRoster.some((p) => p.name.trim() === m.name.trim());
                              return (
                                <button
                                  key={m.id || m.name}
                                  type="button"
                                  onClick={() => toggleClubMemberInMatchTeam(activeTeam.teamKey, m)}
                                  className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border text-left flex items-center justify-between cursor-pointer transition ${
                                    picked
                                      ? 'bg-purple-700 text-white border-purple-800'
                                      : 'bg-white text-stone-700 border-stone-200 hover:bg-purple-50'
                                  }`}
                                >
                                  <span className="truncate">{m.name}</span>
                                  <span className="text-[10px] shrink-0">{picked ? '✓' : '+'}</span>
                                </button>
                              );
                            })}
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {matchRosterInputTab === 'DIRECT' && (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        data-testid="input-match-single-player"
                        value={matchNewPlayerName}
                        onChange={(e) => setMatchNewPlayerName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddSingleMatchPlayer(activeTeam.teamKey);
                          }
                        }}
                        placeholder={`${activeTeam.badge} 선수 이름 입력`}
                        className="flex-1 px-3 py-2 bg-white border border-stone-300 rounded-xl text-xs font-bold focus:outline-none focus:border-purple-600"
                      />
                      <button
                        type="button"
                        onClick={() => setMatchNewPlayerGender((g) => (g === 'M' ? 'F' : 'M'))}
                        className={`px-2.5 py-2 rounded-xl text-xs font-black border cursor-pointer shrink-0 ${
                          matchNewPlayerGender === 'F'
                            ? 'bg-rose-50 text-rose-700 border-rose-300'
                            : 'bg-sky-50 text-sky-800 border-sky-300'
                        }`}
                      >
                        {matchNewPlayerGender === 'F' ? '여' : '남'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAddSingleMatchPlayer(activeTeam.teamKey)}
                        className="px-3 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-black cursor-pointer shrink-0"
                      >
                        + {activeTeam.badge} 추가
                      </button>
                    </div>
                  )}

                  {matchRosterInputTab === 'BULK' && (
                    <div className="space-y-2">
                      <textarea
                        value={matchBulkText}
                        onChange={(e) => setMatchBulkText(e.target.value)}
                        rows={3}
                        placeholder={`${activeTeam.badge}(${activeTeam.clubName}) 명단을 줄바꿈·쉼표·공백으로 붙여넣기`}
                        className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-xs font-bold focus:outline-none focus:border-purple-600"
                      />
                      <button
                        type="button"
                        onClick={() => handleBulkAddMatchPlayers(activeTeam.teamKey)}
                        className="w-full py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-black cursor-pointer"
                      >
                        📋 {activeTeam.badge}에 명단 일괄 등록
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* 푸터 */}
              <div className="p-4 pt-2.5 border-t border-stone-200 flex gap-3 shrink-0 bg-white">
                <button
                  type="button"
                  onClick={() => setShowMatchRosterModal(false)}
                  className="w-1/3 min-h-[52px] py-2.5 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-sm rounded-xl cursor-pointer transition border border-stone-300"
                >
                  ← 이전으로
                </button>
                <button
                  type="button"
                  data-testid="btn-confirm-match-rosters"
                  onClick={handleConfirmMatchRostersToStep3}
                  className="w-2/3 min-h-[52px] py-2.5 bg-gradient-to-r from-purple-700 to-indigo-800 hover:from-purple-800 hover:to-indigo-900 text-white font-black text-sm sm:text-base rounded-xl shadow-md cursor-pointer transition active:scale-98"
                >
                  ✓ 명단 확정 ({totalMatchPlayers}명) ➔ ③ 조 편성
                </button>
              </div>
            </div>
          </div>
        );
      })()}
      {/* ------------------------------------------------------------------------- */}
      {showGroupingPreviewModal && (() => {
        const assignedPlayersCount = draftGroups.reduce((sum, g) => sum + g.players.length, 0);
        const groupingMethodLabel = formatSelectedGroupingRulesLabel();
        const draftSwapPlayerObj = draftSwapTarget
          ? draftGroups[draftSwapTarget.groupIndex]?.players.find((p) => p.id === draftSwapTarget.playerId)
          : null;

        return (
          <div
            data-testid="modal-grouping-preview"
            className="fixed inset-0 bg-black/85 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fadeIn"
            style={{ zIndex: 99990 }}
          >
            <div className="bg-white rounded-3xl w-full max-w-lg shadow-2xl border border-purple-200 overflow-hidden flex flex-col max-h-[92vh]">
              {/* 헤더 */}
              <div className="bg-gradient-to-r from-purple-800 via-indigo-800 to-indigo-900 text-white p-4 flex items-center justify-between gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setShowGroupingPreviewModal(false);
                    setDraftSwapTarget(null);
                    setQuickAddGroupIdx(null);
                  }}
                  className="px-2.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-black cursor-pointer shrink-0"
                >
                  ← {isJapanese ? '戻る' : '이전으로'}
                </button>
                <h3 className="font-extrabold text-sm sm:text-base truncate">
                  {isJapanese ? '📋 組編成結果の確認・管理' : '📋 조 편성 결과 확인 · 관리'}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setShowGroupingPreviewModal(false);
                    setDraftSwapTarget(null);
                    setQuickAddGroupIdx(null);
                  }}
                  className="text-purple-200 hover:text-white p-1 rounded-lg cursor-pointer shrink-0"
                  aria-label="닫기"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* 상단 요약 + 관리 툴바 */}
              <div className="px-4 py-3 bg-purple-50/80 border-b border-purple-100 space-y-2 shrink-0">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="text-xs font-black text-purple-950">
                    총 {draftGroups.length}개 조 · 배정 인원 {assignedPlayersCount}명
                    {draftWaitingPool.length > 0 && (
                      <span className="ml-1.5 text-amber-700">(대기자 {draftWaitingPool.length}명)</span>
                    )}
                  </div>
                  <span className="text-[10.5px] font-black bg-purple-700 text-white px-2.5 py-0.5 rounded-full">
                    {groupingMethodLabel}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    data-testid="btn-reshuffle-draft-groups"
                    onClick={() => {
                      buildDraftGroupsFromCurrentState(preApplicants);
                      setDraftSwapTarget(null);
                      showToast('🎲 선택된 기준으로 조 편성을 다시 섞었습니다.');
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-purple-100 text-purple-900 border border-purple-300 text-[11px] font-black cursor-pointer transition active:scale-95"
                  >
                    🎲 다시 섞기
                  </button>
                  <button
                    type="button"
                    data-testid="btn-open-applicant-from-preview"
                    onClick={() => setShowApplicantManageModal(true)}
                    className="px-2.5 py-1.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-[11px] font-black cursor-pointer transition active:scale-95"
                  >
                    👥 명단 추가·관리 ({preApplicants.length}명)
                  </button>
                  <button
                    type="button"
                    data-testid="btn-add-empty-draft-group"
                    onClick={handleAddEmptyDraftGroup}
                    className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-stone-100 text-stone-800 border border-stone-300 text-[11px] font-black cursor-pointer transition active:scale-95"
                  >
                    + 조 추가
                  </button>
                </div>

                {draftSwapTarget && draftSwapPlayerObj && (
                  <div className="flex items-center justify-between gap-2 bg-amber-100 border border-amber-300 text-amber-950 px-3 py-2 rounded-xl text-[11px] font-black">
                    <span>
                      ✋ '{draftSwapPlayerObj.name}' 선택됨 — 맞바꿀 선수를 누르거나 다른 조의 [여기로 이동]을 누르세요.
                    </span>
                    <button
                      type="button"
                      onClick={() => setDraftSwapTarget(null)}
                      className="px-2 py-0.5 rounded-lg bg-white border border-amber-400 text-amber-900 cursor-pointer shrink-0"
                    >
                      선택 취소
                    </button>
                  </div>
                )}
              </div>

              {/* 본문: 조 편성 리스트 */}
              <div className="p-4 space-y-2.5 overflow-y-auto flex-1 text-stone-800">
                {assignedPlayersCount === 0 && (
                  <div className="p-3 rounded-2xl bg-indigo-50/70 border border-indigo-200 text-[11px] font-bold text-indigo-900 leading-relaxed">
                    💡 현재 사전 명단이 0명입니다. 각 조의 <strong>[+ 추가]</strong> 또는 위 <strong>[명단 추가·관리]</strong>로 선수를 바로 배정하거나, 빈 조 그대로 대회를 개설해 참가자 모집을 시작할 수 있습니다.
                  </div>
                )}

                {draftGroups.map((group, gIdx) => {
                  const isSourceGroup = draftSwapTarget?.groupIndex === gIdx;
                  const canMoveHere = Boolean(draftSwapTarget && !isSourceGroup);
                  const isQuickAddOpen = quickAddGroupIdx === gIdx;

                  return (
                    <div
                      key={`${group.groupNumber}-${gIdx}`}
                      data-testid={`draft-group-card-${group.groupNumber}`}
                      className={`p-3 rounded-2xl border-2 space-y-2 transition ${
                        canMoveHere
                          ? 'bg-amber-50/60 border-amber-300'
                          : group.players.length > 0
                          ? 'bg-white border-purple-200 shadow-2xs'
                          : 'bg-stone-50 border-stone-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-black text-purple-950">{group.name}</span>
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-900 border border-emerald-200">
                            {group.startCourseLetter}코스
                          </span>
                          <span className="text-[10.5px] font-bold text-stone-600">
                            ({group.players.length}명)
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {canMoveHere && (
                            <button
                              type="button"
                              onClick={() => handleMoveSelectedPlayerToGroup(gIdx)}
                              className="px-2 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-stone-950 text-[10.5px] font-black cursor-pointer shadow-2xs"
                            >
                              여기로 이동 ⤵
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setQuickAddGroupIdx(isQuickAddOpen ? null : gIdx);
                              setQuickAddPlayerName('');
                            }}
                            className="px-2 py-1 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200 text-[10.5px] font-black cursor-pointer"
                          >
                            {isQuickAddOpen ? '닫기' : '+ 추가'}
                          </button>
                          {group.players.length === 0 && draftGroups.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveEmptyDraftGroup(gIdx)}
                              className="p-1 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                              title="빈 조 삭제"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {isQuickAddOpen && (
                        <div className="flex items-center gap-1.5 bg-purple-50 p-2 rounded-xl border border-purple-200">
                          <input
                            type="text"
                            value={quickAddPlayerName}
                            onChange={(e) => setQuickAddPlayerName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleQuickAddPlayerToGroup(gIdx);
                              }
                            }}
                            placeholder="선수 이름 입력"
                            className="flex-1 px-2.5 py-1.5 bg-white border border-stone-300 rounded-lg text-xs font-bold focus:outline-none focus:border-purple-600"
                          />
                          <select
                            value={quickAddPlayerGender}
                            onChange={(e) => setQuickAddPlayerGender(e.target.value as 'M' | 'F')}
                            className="px-2 py-1.5 bg-white border border-stone-300 rounded-lg text-xs font-bold"
                          >
                            <option value="M">남</option>
                            <option value="F">여</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => handleQuickAddPlayerToGroup(gIdx)}
                            className="px-3 py-1.5 bg-purple-700 hover:bg-purple-800 text-white text-xs font-black rounded-lg cursor-pointer shrink-0"
                          >
                            등록
                          </button>
                        </div>
                      )}

                      {group.players.length === 0 ? (
                        <div className="text-[11px] font-bold text-stone-400 py-1 px-1">
                          배정된 선수가 없습니다 (접수 대기 조)
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {group.players.map((p, pIdx) => {
                            const isPicked =
                              draftSwapTarget?.groupIndex === gIdx && draftSwapTarget?.playerId === p.id;
                            return (
                              <div
                                key={p.id}
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-black transition ${
                                  isPicked
                                    ? 'bg-amber-400 text-stone-950 border-amber-600 ring-2 ring-amber-300 shadow-xs'
                                    : 'bg-purple-50 text-purple-950 border-purple-200 hover:bg-purple-100'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => handleSwapOrSelectDraftPlayer(gIdx, p.id)}
                                  className="inline-flex items-center gap-1 cursor-pointer"
                                  title="눌러서 다른 선수와 자리 바꾸기 또는 조 이동"
                                >
                                  {pIdx === 0 && <span title="조장">👑</span>}
                                  <span>{p.name}</span>
                                  {p.clubName && (
                                    <span className="text-[9.5px] px-1 py-0.5 rounded bg-purple-100 text-purple-800 font-black">
                                      {p.clubName}
                                    </span>
                                  )}
                                  <span
                                    className={`text-[9.5px] px-1 py-0.5 rounded font-black ${
                                      p.gender === 'F'
                                        ? 'bg-rose-100 text-rose-800'
                                        : 'bg-sky-100 text-sky-800'
                                    }`}
                                  >
                                    {p.gender === 'F' ? '여' : '남'}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveDraftPlayer(gIdx, p.id)}
                                  className="ml-0.5 text-stone-400 hover:text-rose-600 cursor-pointer"
                                  title="명단에서 제외"
                                >
                                  ✕
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* 하단 버튼 */}
              <div className="p-4 pt-2.5 border-t border-stone-200 flex gap-3 shrink-0 bg-white">
                <button
                  type="button"
                  onClick={() => {
                    setShowGroupingPreviewModal(false);
                    setDraftSwapTarget(null);
                    setQuickAddGroupIdx(null);
                  }}
                  className="w-1/3 min-h-[52px] py-2.5 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-sm rounded-xl cursor-pointer transition border border-stone-300"
                >
                  ← 이전으로
                </button>
                <button
                  type="button"
                  data-testid="btn-grouping-preview-confirm"
                  onClick={() => {
                    setDraftSwapTarget(null);
                    setQuickAddGroupIdx(null);
                    setShowFinalConfirmModal(true);
                  }}
                  className="w-2/3 min-h-[52px] py-2.5 bg-gradient-to-r from-purple-700 to-indigo-800 hover:from-purple-800 hover:to-indigo-900 text-white font-black text-sm sm:text-base rounded-xl shadow-md cursor-pointer transition active:scale-98"
                >
                  확인 (최종 점검) ➔
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ------------------------------------------------------------------------- */}
      {/* POPUP 2: 대회 개설 최종 확인 · 등록/시작 모달 (조 편성 점검 후 최종 확정) */}
      {/* ------------------------------------------------------------------------- */}
      {showFinalConfirmModal && (() => {
        const course =
          safeCoursePool.find((c) => c.id === selectedCourseId) || safeCoursePool[0] || DEFAULT_COURSES[0];
        const linkedClub = clubs.find((c) => c.id === tournamentClubId);
        const assignedPlayersCount = draftGroups.reduce((sum, g) => sum + g.players.length, 0);
        const assignedGroups = draftGroups.filter((g) => g.players.length > 0);
        const emptyGroups = draftGroups.filter((g) => g.players.length === 0);
        const typeLabel =
          tournamentType === 'CLUB_MATCH'
            ? '클럽 대항전'
            : tournamentType === 'REGIONAL_OPEN'
            ? '오픈(공식) 대회'
            : '클럽 정기 월례회';
        const formatLabel =
          tournamentFormat === 'PRELIM_FINAL'
            ? prelimRoundCount === 2
              ? '예선 1·2차 ➔ 결선'
              : '예선 1차 ➔ 결선'
            : '단판 결선';

        return (
          <div
            data-testid="modal-final-confirm"
            className="fixed inset-0 bg-black/85 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fadeIn"
            style={{ zIndex: 99995 }}
          >
            <div className="bg-white rounded-3xl w-full max-w-lg shadow-2xl border border-indigo-200 overflow-hidden flex flex-col max-h-[92vh]">
              {/* 헤더 */}
              <div className="bg-gradient-to-r from-indigo-800 via-purple-800 to-indigo-900 text-white p-4 flex items-center justify-between gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowFinalConfirmModal(false)}
                  className="px-2.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-black cursor-pointer shrink-0"
                >
                  ← 조 편성 수정
                </button>
                <h3 className="font-extrabold text-sm sm:text-base truncate">
                  {isJapanese ? '🏆 大会開設 最終確認' : '🏆 대회 개설 최종 확인'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowFinalConfirmModal(false)}
                  className="text-indigo-200 hover:text-white p-1 rounded-lg cursor-pointer shrink-0"
                  aria-label="닫기"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* 본문: 최종 개설 요약 + 조 편성 결과표 */}
              <div className="p-4 space-y-3 overflow-y-auto flex-1 text-stone-800">
                <div className="p-3.5 rounded-2xl bg-indigo-50/70 border border-indigo-200 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black px-2 py-0.5 rounded-md bg-purple-700 text-white">
                      {typeLabel}
                    </span>
                    <span className="text-[11px] font-bold text-indigo-800">{formatLabel}</span>
                  </div>
                  <div className="text-sm sm:text-base font-black text-stone-950">
                    {title || `${course.name} 정기 모임`}
                  </div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 pt-1 text-[11px] border-t border-indigo-200/70">
                    <div>
                      <span className="text-stone-500 font-bold">구장: </span>
                      <span className="font-black text-stone-900">{course.name}</span>
                    </div>
                    <div>
                      <span className="text-stone-500 font-bold">코스·홀수: </span>
                      <span className="font-black text-stone-900">
                        {selectedLetters.join('·')} ({selectedLetters.length * 9}홀)
                      </span>
                    </div>
                    <div>
                      <span className="text-stone-500 font-bold">시합일: </span>
                      <span className="font-black text-stone-900">{eventDate || '미지정'}</span>
                    </div>
                    <div>
                      <span className="text-stone-500 font-bold">게임 방식: </span>
                      <span className="font-black text-indigo-900">{ClubStorage.getGameModeInfo(gameMode).title}</span>
                    </div>
                    {tournamentType === 'REGIONAL_OPEN' && (
                      <div>
                        <span className="text-stone-500 font-bold">관할 지역: </span>
                        <span className="font-black text-stone-900">{regionalScope.trim() || '전국'}</span>
                      </div>
                    )}
                    <div>
                      <span className="text-stone-500 font-bold">주최·총무: </span>
                      <span className="font-black text-stone-900">
                        {linkedClub ? `${linkedClub.name} · ` : ''}
                        {hostName || '총무'}
                      </span>
                    </div>
                    <div>
                      <span className="text-stone-500 font-bold">참가비: </span>
                      <span className="font-black text-stone-900">
                        {entryFee > 0 ? `${Number(entryFee).toLocaleString()}원` : '무료'}
                      </span>
                    </div>
                    <div>
                      <span className="text-stone-500 font-bold">총 규모: </span>
                      <span className="font-black text-purple-900">
                        {draftGroups.length}개 조 · 배정 {assignedPlayersCount}명
                      </span>
                    </div>
                    <div className="col-span-2">
                      <span className="text-stone-500 font-bold">조 편성 조건: </span>
                      <span className="font-black text-purple-900">{formatSelectedGroupingRulesLabel()}</span>
                    </div>
                    {(customSpecialAwards.length > 0 || customEventConditions.length > 0) && (
                      <div className="col-span-2 flex flex-wrap gap-1 pt-0.5">
                        {customSpecialAwards.map((aw) => (
                          <span
                            key={`fin-aw-${aw}`}
                            className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-950 border border-amber-300 text-[10px] font-black"
                          >
                            🎁 {aw}
                          </span>
                        ))}
                        {customEventConditions.map((ev) => (
                          <span
                            key={`fin-ev-${ev}`}
                            className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-950 border border-emerald-300 text-[10px] font-black"
                          >
                            📌 {ev}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* 최종 조 편성 점검표 */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-black text-stone-900 px-0.5">
                    <span>📋 최종 조 편성 점검 결과</span>
                    <span className="text-[11px] font-bold text-stone-500">
                      배정 완료 {assignedGroups.length}개 조
                      {emptyGroups.length > 0 ? ` · 대기 ${emptyGroups.length}개 조` : ''}
                    </span>
                  </div>

                  {assignedGroups.length === 0 ? (
                    <div className="p-3 rounded-2xl bg-stone-50 border border-stone-200 text-xs font-bold text-stone-600 text-center">
                      사전 배정 인원 0명 · 총 {draftGroups.length}개 조가 접수 대기 상태로 개설됩니다.
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                      {assignedGroups.map((g) => (
                        <div
                          key={g.groupNumber}
                          className="p-2.5 rounded-xl bg-white border border-stone-200 flex items-start justify-between gap-2 text-xs"
                        >
                          <span className="font-black text-purple-900 shrink-0">
                            {g.name} ({g.startCourseLetter})
                          </span>
                          <span className="font-bold text-stone-800 text-right">
                            {g.players
                              .map((p, idx) =>
                                `${idx === 0 ? '👑' : ''}${p.name}${p.clubName ? `(${p.clubName})` : ''}`
                              )
                              .join(', ')}
                          </span>
                        </div>
                      ))}
                      {emptyGroups.length > 0 && (
                        <div className="p-2 rounded-xl bg-stone-50 border border-dashed border-stone-300 text-[11px] font-bold text-stone-500 text-center">
                          나머지 {emptyGroups[0].name}
                          {emptyGroups.length > 1 ? ` ~ ${emptyGroups[emptyGroups.length - 1].name}` : ''}: 추가 접수 대기 중
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* 하단 최종 완료 / 바로 시작 액션 */}
              <div className="p-4 pt-2.5 border-t border-stone-200 space-y-2 shrink-0 bg-white">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    data-testid="btn-final-create-register"
                    onClick={() => finalizeCreateTournament('REGISTER')}
                    className="min-h-[52px] py-3 px-3 bg-gradient-to-r from-purple-700 to-indigo-800 hover:from-purple-800 hover:to-indigo-900 text-white font-black text-sm rounded-xl shadow-md active:scale-98 transition cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <span>🏆 대회 개설 완료 (등록)</span>
                  </button>
                  <button
                    type="button"
                    data-testid="btn-final-create-start"
                    onClick={() => finalizeCreateTournament('START_NOW')}
                    className="min-h-[52px] py-3 px-3 bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white font-black text-sm rounded-xl shadow-md active:scale-98 transition cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <span>▶ 대회 바로 시작 (전광판 입장)</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setShowFinalConfirmModal(false)}
                  className="w-full py-2.5 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-xs rounded-xl cursor-pointer transition border border-stone-200"
                >
                  ← 조 편성 다시 점검
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ------------------------------------------------------------------------- */}
      {/* SUB-MODAL: 대항전 상대 클럽 찾기 & 다중 지목 모달 (대표님 요청: 착착착 쌓이는 장바구니/지목 슬롯 & 검색 기반 백지 상태) */}
      {/* ------------------------------------------------------------------------- */}
      {showOpponentClubPicker && (() => {
        // 내가 과거에 대항전을 치렀던 상대 클럽 추출
        const pastOpponentClubIds = Array.from(
          new Set(
            rooms
              .filter((r) => r.tournamentType === 'CLUB_MATCH')
              .flatMap((r) => r.participatingClubs?.map((p) => p.clubId) || [])
              .filter((id) => id && id !== tournamentClubId && !id.startsWith('ext-'))
          )
        );
        const pastOpponentClubs = clubs.filter((c) => pastOpponentClubIds.includes(c.id));
        const term = opponentClubSearchTerm.trim().toLowerCase();

        // 검색어 입력 시 필터링된 결과
        const searchResults = term
          ? clubs.filter((c) => {
              if (c.id === tournamentClubId) return false;
              return (
                c.name.toLowerCase().includes(term) ||
                c.region.toLowerCase().includes(term) ||
                (c.homeCourseName && c.homeCourseName.toLowerCase().includes(term))
              );
            })
          : [];

        return (
          <div
            className="fixed inset-0 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
            style={{ zIndex: 99999 }}
          >
            <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl border border-stone-200 overflow-hidden flex flex-col max-h-[88vh]">
              {/* 헤더 */}
              <div className="bg-gradient-to-r from-purple-800 to-indigo-900 text-white p-4 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2">
                  <Swords className="w-5 h-5 text-yellow-300" />
                  <h3 className="font-extrabold text-base">{isJapanese ? '対抗戦 相手クラブ検索・選択' : '대항전 상대 클럽 찾기 & 선택'}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowOpponentClubPicker(false)}
                  className="text-stone-300 hover:text-white p-1 rounded-lg cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* 1. 선택된 상대 클럽 슬롯 (대표님 요청: 착착착 쌓이는 영역) */}
              <div className="p-3 bg-purple-50/80 border-b border-purple-200 shrink-0 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-black text-purple-950 flex items-center gap-1.5">
                    <Swords className="w-3.5 h-3.5 text-purple-700" />
                    <span>{isJapanese ? '現在選択された対戦チーム' : '현재 선택된 대결 팀'} ({participatingClubIds.length}{isJapanese ? '件' : '곳'})</span>
                  </span>
                  <span className="text-[10px] text-purple-700 font-bold bg-purple-200/80 px-2 py-0.5 rounded-full">
                    {isJapanese ? '計 ' : '총 '}{Math.max(2, participatingClubIds.length + 1)}{isJapanese ? 'チーム対抗戦' : '개 팀 대항전'}
                  </span>
                </div>

                {participatingClubIds.length === 0 ? (
                  <div className="py-2 text-center text-xs text-stone-400 font-bold border border-dashed border-purple-300 rounded-xl bg-white/70">
                    {isJapanese ? '下部でクラブ検索後[+ 選択]を押すとここに追加されます' : '아래에서 클럽 검색 후 [+ 선택]을 누르면 여기에 착착착 쌓입니다'}
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pt-0.5">
                    {participatingClubIds.map((cId) => {
                      const target = clubs.find((c) => c.id === cId);
                      if (!target) return null;
                      return (
                        <span
                          key={cId}
                          className="inline-flex items-center gap-1.5 bg-purple-700 text-white text-xs font-bold px-2.5 py-1 rounded-xl shadow-xs animate-fadeIn"
                        >
                          <span>{target.name}</span>
                          <button
                            type="button"
                            onClick={() => toggleOpponentClub(cId)}
                            className="text-purple-200 hover:text-white font-black text-sm ml-0.5 cursor-pointer"
                            title={isJapanese ? '選択解除' : '선택 취소'}
                          >
                            ✕
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 2. 검색창 */}
              <div className="p-3 bg-stone-50 border-b border-stone-200 shrink-0 space-y-1">
                <div className="relative">
                  <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={opponentClubSearchTerm}
                    onChange={(e) => setOpponentClubSearchTerm(e.target.value)}
                    placeholder={isJapanese ? 'クラブ名または地域 (例: 東京、大阪、福岡など) 検索...' : '클럽명 또는 지역(예: 구미, 김천, 부산, 대구) 검색...'}
                    className="w-full pl-9 pr-8 py-2.5 bg-white border-2 border-purple-200 focus:border-purple-600 rounded-xl text-xs font-bold focus:outline-none shadow-2xs"
                    autoFocus
                  />
                  {opponentClubSearchTerm && (
                    <button
                      type="button"
                      onClick={() => setOpponentClubSearchTerm('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 text-xs font-black p-1 cursor-pointer"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>

              {/* 3. 본문 목록 (검색 결과 또는 최근 대항전 기록 / 백지 상태) */}
              <div className="p-3 overflow-y-auto space-y-2 flex-1">
                {/* Case A: 검색어 입력 시 결과 표출 */}
                {term ? (
                  searchResults.length === 0 ? (
                    <div className="py-12 text-center text-stone-500 space-y-1">
                      <p className="text-sm font-bold">{isJapanese ? `「${opponentClubSearchTerm}」の検索結果がありません。` : `'${opponentClubSearchTerm}' 검색 결과가 없습니다.`}</p>
                      <p className="text-xs text-stone-400">{isJapanese ? '別の地域名やクラブ名でお探しください。' : '다른 지역명이나 클럽명으로 찾아보세요.'}</p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="text-[11px] font-black text-stone-600 px-1">
                        {isJapanese ? `検索結果 (${searchResults.length}件) - 希望するチームをタップして選択` : `검색 결과 (${searchResults.length}건) - 원하는 팀을 터치하여 선택하세요`}
                      </div>
                      {searchResults.map((c) => {
                        const isSelected = participatingClubIds.includes(c.id);
                        return (
                          <div
                            key={c.id}
                            onClick={() => toggleOpponentClub(c.id)}
                            className={`p-3 rounded-2xl border-2 transition cursor-pointer flex items-center justify-between gap-2 ${
                              isSelected
                                ? 'bg-purple-50 border-purple-600 shadow-xs'
                                : 'bg-white border-stone-200 hover:border-purple-300'
                            }`}
                          >
                            <div className="space-y-1 min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="bg-purple-100 text-purple-900 font-bold text-[10px] px-2 py-0.5 rounded-md">
                                  📍 {c.region}
                                </span>
                                <span className="text-[10px] text-stone-500 font-medium">
                                  {isJapanese ? '会員 ' : '회원 '}{c.members?.length || c.memberCount || 0}{isJapanese ? '人' : '명'}
                                </span>
                              </div>
                              <h4 className="font-black text-sm text-stone-900 truncate">
                                {c.name}
                              </h4>
                              <p className="text-[11px] text-stone-500 truncate">
                                ⛳ {isJapanese ? 'ホームコース' : '홈 구장'}: {c.homeCourseName}
                              </p>
                            </div>

                            <div className="shrink-0">
                              {isSelected ? (
                                <span className="px-3 py-1.5 bg-purple-700 text-white font-black text-xs rounded-xl shadow-xs flex items-center gap-1">
                                  <span>✓</span>
                                  <span>{isJapanese ? '選択済' : '선택됨'}</span>
                                </span>
                              ) : (
                                <span className="px-3 py-1.5 bg-stone-100 hover:bg-purple-100 text-purple-700 font-bold text-xs rounded-xl border border-stone-200 transition flex items-center gap-1">
                                  <Plus className="w-3.5 h-3.5" />
                                  <span>{isJapanese ? '選択' : '선택'}</span>
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )
                ) : (
                  /* Case B: 검색어가 없을 때 (대표님 요청: 과거 대항전 팀만 띄우고, 없으면 깔끔한 백지 상태 유지) */
                  pastOpponentClubs.length > 0 ? (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-[11px] font-black text-purple-900 bg-purple-50 px-2.5 py-1.5 rounded-lg border border-purple-200">
                        <span className="flex items-center gap-1">
                          <Sparkles className="w-3.5 h-3.5 text-purple-700" />
                          <span>{isJapanese ? '⚡ 最近対戦したチーム (クイック再選択)' : '⚡ 최근 대항전을 치렀던 팀 (빠른 재선택)'}</span>
                        </span>
                        <span>{pastOpponentClubs.length}{isJapanese ? '件' : '곳'}</span>
                      </div>
                      {pastOpponentClubs.map((c) => {
                        const isSelected = participatingClubIds.includes(c.id);
                        return (
                          <div
                            key={c.id}
                            onClick={() => toggleOpponentClub(c.id)}
                            className={`p-3 rounded-2xl border-2 transition cursor-pointer flex items-center justify-between gap-2 ${
                              isSelected
                                ? 'bg-purple-50 border-purple-600 shadow-xs'
                                : 'bg-white border-stone-200 hover:border-purple-300'
                            }`}
                          >
                            <div className="space-y-1 min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="bg-purple-100 text-purple-900 font-bold text-[10px] px-2 py-0.5 rounded-md">
                                  📍 {c.region}
                                </span>
                                <span className="text-[10px] text-stone-500 font-medium">
                                  {isJapanese ? '会員 ' : '회원 '}{c.members?.length || c.memberCount || 0}{isJapanese ? '人' : '명'}
                                </span>
                              </div>
                              <h4 className="font-black text-sm text-stone-900 truncate">
                                {c.name}
                              </h4>
                              <p className="text-[11px] text-stone-500 truncate">
                                ⛳ {isJapanese ? 'ホームコース' : '홈 구장'}: {c.homeCourseName}
                              </p>
                            </div>

                            <div className="shrink-0">
                              {isSelected ? (
                                <span className="px-3 py-1.5 bg-purple-700 text-white font-black text-xs rounded-xl shadow-xs flex items-center gap-1">
                                  <span>✓</span>
                                  <span>{isJapanese ? '選択済' : '선택됨'}</span>
                                </span>
                              ) : (
                                <span className="px-3 py-1.5 bg-purple-50 hover:bg-purple-100 text-purple-700 font-bold text-xs rounded-xl border border-purple-200 transition flex items-center gap-1">
                                  <Plus className="w-3.5 h-3.5" />
                                  <span>{isJapanese ? '再戦選択' : '재대결 선택'}</span>
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    /* 대표님 요청: 과거 대항 팀이 없으면 무작위 클럽을 나열하지 않고 백지 안내 상태 */
                    <div className="py-14 text-center space-y-3">
                      <div className="w-14 h-14 rounded-2xl bg-purple-50 text-purple-600 flex items-center justify-center mx-auto text-2xl shadow-xs">
                        🔍
                      </div>
                      <div className="space-y-1 px-4">
                        <h4 className="font-extrabold text-stone-800 text-sm">{isJapanese ? '相手クラブを検索してください' : '상대 클럽을 검색해 주세요'}</h4>
                        <p className="text-xs text-stone-500 font-medium leading-relaxed">
                          {isJapanese ? (
                            <>上部検索バーに対戦したいクラブ名や地域 (例: 東京、大阪、福岡など)を検索すると<br />希望するチームを上部リストに追加できます。</>
                          ) : (
                            <>상단 검색창에 대결을 원하는 클럽명이나 지역(예: 구미, 김천, 대구, 부산 등)을 검색하시면<br />원하는 팀들을 상단 선택 목록에 차곡차곡 담을 수 있습니다.</>
                          )}
                        </p>
                      </div>
                    </div>
                  )
                )}
              </div>

              {/* 하단 고정 액션 바 */}
              <div className="p-3 bg-stone-50 border-t border-stone-200 shrink-0 flex items-center justify-between gap-2">
                <div className="text-xs">
                  <span className="text-stone-500 font-bold">{isJapanese ? '選択されたクラブ: ' : '선택된 클럽: '}</span>
                  <strong className="text-purple-800 font-black">{participatingClubIds.length}{isJapanese ? '件' : '곳'}</strong>
                  <span className="text-stone-400 text-[11px] ml-1">
                    ({isJapanese ? '計 ' : '총 '}{Math.max(2, participatingClubIds.length + 1)}{isJapanese ? 'チーム対決' : '개 팀 대결'})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowOpponentClubPicker(false)}
                  className="px-5 py-2.5 bg-gradient-to-r from-purple-700 to-indigo-800 hover:from-purple-800 hover:to-indigo-900 active:scale-95 text-white font-black text-xs rounded-xl shadow-md transition cursor-pointer"
                >
                  {isJapanese ? '選択確認完了' : '선택 확인 완료'} ({participatingClubIds.length}{isJapanese ? '件' : '곳'})
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ------------------------------------------------------------------------- */}
      {/* SUB-MODAL: 대회 개설 - 참가비 & 입금 계좌 설정 모달 */}
      {/* ------------------------------------------------------------------------- */}
      {showCreateFeeModal && (
        <div
          className="fixed inset-0 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
          style={{ zIndex: 9999 }}
        >
          <div className="bg-white rounded-3xl w-full max-w-sm shadow-2xl border border-stone-200 overflow-hidden">
            <div className="bg-gradient-to-r from-amber-600 to-amber-700 text-white p-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Coins className="w-5 h-5 text-amber-200" />
                <h3 className="font-extrabold text-base">{isJapanese ? '参加費・振込口座の設定' : '참가비 & 입금 계좌 설정'}</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateFeeModal(false)}
                className="text-amber-100 hover:text-white p-1 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 space-y-4">
              {/* 1인 참가비 금액 */}
              <div className="space-y-2">
                <label className="text-xs font-black text-stone-800 flex justify-between items-center">
                  <span>{isJapanese ? '1人参加費 (円)' : '1인 참가비 (원)'}</span>
                  <span className="text-amber-700 font-extrabold text-sm">
                    {entryFee === 0
                      ? isJapanese
                        ? '無料 (0円)'
                        : '무료 (0원)'
                      : `${entryFee.toLocaleString()}${isJapanese ? '円' : '원'}`}
                  </span>
                </label>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="btn-fee-zero"
                    onClick={() => setEntryFee(0)}
                    className={`px-3 py-2.5 rounded-xl text-xs font-black border transition cursor-pointer active:scale-95 shrink-0 ${
                      entryFee === 0
                        ? 'bg-stone-800 text-white border-stone-800 shadow-xs'
                        : 'bg-stone-100 text-stone-700 border-stone-300 hover:bg-stone-200'
                    }`}
                  >
                    {isJapanese ? '無料 (0円)' : '무료 (0원)'}
                  </button>
                  <div className="relative flex-1">
                    <input
                      type="number"
                      step="1000"
                      min="0"
                      value={entryFee}
                      onChange={(e) => setEntryFee(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl text-sm font-black pr-8"
                      placeholder={isJapanese ? '直接入力' : '직접 입력'}
                    />
                    <span className="absolute right-3 top-2.5 text-xs font-bold text-stone-500">
                      {isJapanese ? '円' : '원'}
                    </span>
                  </div>
                </div>

                {/* 증액(+) / 감액(-) 버튼 */}
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    data-testid="btn-fee-plus-1000"
                    onClick={() => setEntryFee((prev) => prev + 1000)}
                    className="py-2 rounded-xl text-xs font-black border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 active:scale-95 transition cursor-pointer shadow-2xs"
                  >
                    +1,000원
                  </button>
                  <button
                    type="button"
                    data-testid="btn-fee-plus-5000"
                    onClick={() => setEntryFee((prev) => prev + 5000)}
                    className="py-2 rounded-xl text-xs font-black border border-amber-300 bg-amber-100 text-amber-950 hover:bg-amber-200 active:scale-95 transition cursor-pointer shadow-2xs"
                  >
                    +5,000원
                  </button>
                  <button
                    type="button"
                    data-testid="btn-fee-plus-10000"
                    onClick={() => setEntryFee((prev) => prev + 10000)}
                    className="py-2 rounded-xl text-xs font-black border border-amber-400 bg-amber-500 text-amber-950 hover:bg-amber-600 active:scale-95 transition cursor-pointer shadow-xs"
                  >
                    +10,000원
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    data-testid="btn-fee-minus-1000"
                    onClick={() => setEntryFee((prev) => Math.max(0, prev - 1000))}
                    className="py-2 rounded-xl text-xs font-black border border-stone-300 bg-stone-50 text-stone-700 hover:bg-stone-100 active:scale-95 transition cursor-pointer shadow-2xs"
                  >
                    -1,000원
                  </button>
                  <button
                    type="button"
                    data-testid="btn-fee-minus-5000"
                    onClick={() => setEntryFee((prev) => Math.max(0, prev - 5000))}
                    className="py-2 rounded-xl text-xs font-black border border-stone-300 bg-stone-100 text-stone-800 hover:bg-stone-200 active:scale-95 transition cursor-pointer shadow-2xs"
                  >
                    -5,000원
                  </button>
                  <button
                    type="button"
                    data-testid="btn-fee-minus-10000"
                    onClick={() => setEntryFee((prev) => Math.max(0, prev - 10000))}
                    className="py-2 rounded-xl text-xs font-black border border-stone-400 bg-stone-200 text-stone-900 hover:bg-stone-300 active:scale-95 transition cursor-pointer shadow-2xs"
                  >
                    -10,000원
                  </button>
                </div>
              </div>

              {/* 입금 안내 계좌번호 (은행 선택 · 계좌번호 · 예금주 이름 분리 입력) */}
              <div className="space-y-2">
                <label className="text-xs font-black text-stone-800 block">
                  {isJapanese ? '振込案内口座番号' : '입금 안내 계좌번호'}
                </label>

                <select
                  data-testid="select-bank-name"
                  value={bankName}
                  onChange={(e) => {
                    const nextBank = e.target.value;
                    setBankName(nextBank);
                    syncBankAccountFields(nextBank, customBankName, bankAccountNumber, bankAccountHolder);
                  }}
                  className={`w-full px-3 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-xs font-bold focus:outline-none focus:border-amber-500 ${
                    bankName ? 'text-stone-900' : 'text-stone-400'
                  }`}
                >
                  <option value="">은행 선택</option>
                  <option value="농협은행">농협은행</option>
                  <option value="국민은행">국민은행</option>
                  <option value="신한은행">신한은행</option>
                  <option value="우리은행">우리은행</option>
                  <option value="하나은행">하나은행</option>
                  <option value="기업은행">기업은행</option>
                  <option value="카카오뱅크">카카오뱅크</option>
                  <option value="토스뱅크">토스뱅크</option>
                  <option value="새마을금고">새마을금고</option>
                  <option value="신협">신협</option>
                  <option value="우체국">우체국</option>
                  <option value="대구은행(iM뱅크)">대구은행(iM뱅크)</option>
                  <option value="부산은행">부산은행</option>
                  <option value="경남은행">경남은행</option>
                  <option value="광주은행">광주은행</option>
                  <option value="전북은행">전북은행</option>
                  <option value="수협은행">수협은행</option>
                  <option value="__CUSTOM__">직접 입력</option>
                </select>

                {bankName === '__CUSTOM__' && (
                  <input
                    type="text"
                    value={customBankName}
                    onChange={(e) => {
                      const nextCustom = e.target.value;
                      setCustomBankName(nextCustom);
                      syncBankAccountFields(bankName, nextCustom, bankAccountNumber, bankAccountHolder);
                    }}
                    placeholder="은행명 직접 입력"
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl text-xs font-bold placeholder:text-stone-400 placeholder:font-normal focus:outline-none focus:border-amber-500"
                  />
                )}

                <input
                  type="text"
                  data-testid="input-bank-account-number"
                  inputMode="numeric"
                  value={bankAccountNumber}
                  onChange={(e) => {
                    const nextNum = e.target.value;
                    setBankAccountNumber(nextNum);
                    syncBankAccountFields(bankName, customBankName, nextNum, bankAccountHolder);
                  }}
                  placeholder="계좌번호 입력 (예: 000-0000-0000)"
                  className="w-full px-3 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-xs font-bold placeholder:text-stone-400 placeholder:font-normal focus:outline-none focus:border-amber-500"
                />

                <input
                  type="text"
                  data-testid="input-bank-account-holder"
                  value={bankAccountHolder}
                  onChange={(e) => {
                    const nextHolder = e.target.value;
                    setBankAccountHolder(nextHolder);
                    syncBankAccountFields(bankName, customBankName, bankAccountNumber, nextHolder);
                  }}
                  placeholder="예금주 이름 입력"
                  className="w-full px-3 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-xs font-bold placeholder:text-stone-400 placeholder:font-normal focus:outline-none focus:border-amber-500"
                />

                <p className="text-[10px] text-stone-500 leading-tight">
                  {isJapanese
                    ? '💡 参加者に振込先口座が即時案内され、主催者はリアルタイムで入金確認を行えます。'
                    : '💡 참가자들에게 입금 계좌가 즉시 안내되며, 개설자는 실시간으로 입금 확인(체크)을 진행할 수 있습니다.'}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowCreateFeeModal(false)}
                className="w-full py-3 bg-amber-500 hover:bg-amber-600 text-amber-950 font-black text-xs rounded-xl shadow-md cursor-pointer transition active:scale-98"
              >
                {isJapanese ? '設定確認および閉じる' : '설정 확인 및 닫기'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------------- */}
      {/* SUB-MODAL: 대회 개설 - 경기 방식 선택 모달 */}
      {/* ------------------------------------------------------------------------- */}
      {showCreateGameModeModal && (
        <div
          className="fixed inset-0 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
          style={{ zIndex: 9999 }}
        >
          <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl border border-stone-200 overflow-hidden">
            <div className="bg-gradient-to-r from-indigo-600 to-indigo-800 text-white p-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Trophy className="w-5 h-5 text-amber-300" />
                <h3 className="font-extrabold text-base">{isJapanese ? '競技方式の選択・管理' : '게임 방식 선택 · 관리'}</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateGameModeModal(false)}
                className="text-indigo-100 hover:text-white p-1 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 space-y-2.5 max-h-[75vh] overflow-y-auto">
              <p className="text-xs text-stone-600 font-medium">
                {isJapanese ? '大会の趣旨に合った競技方式を選択してください。ルーム開設後も変更可能です。' : '대회 성격에 맞는 경기 방식을 선택하세요. 방 개설 후에도 변경 가능합니다.'}
              </p>

              {(['STROKE', 'NEW_PERIO', 'FOURSOME', 'SCRAMBLE', 'STABLEFORD', 'CASUAL'] as const).map((mode) => {
                const info = ClubStorage.getGameModeInfo(mode);
                const isSelected = gameMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    data-testid={`btn-wizard-mode-${mode}`}
                    onClick={() => {
                      setGameMode(mode);
                      if (mode === 'STROKE') {
                        setGameRuleNotes(isJapanese ? '正統ストローク(18ホール最少打数順)、同打時バックカウント(後半9ホール合算)優先、OKパット1クラブシャフト以内、OB2打罰' : '정통 스트로크(18홀 최저타순), 동타 시 백카운트(후반 9홀 합산) 우선, 컨시드 1클럽 샤프트 이내, OB 2벌타');
                      } else if (mode === 'NEW_PERIO') {
                        setGameRuleNotes(isJapanese ? '新ペリア方式(12個隠しホールハンディキャップ算出)、OKパット1クラブシャフト以内認定、OB時2打罰後特設ティー進行' : '신페리오 방식(12개 숨은 홀 핸디캡 산출), 컨시드 1클럽 샤프트 길이 이내 인정, OB 시 2벌타 후 특설티 진행');
                      } else if (mode === 'FOURSOME') {
                        setGameRuleNotes('포섬 팀전(2인 1팀 공 1개 교대 플레이), 총타수 최저타순 또는 같은 조 맞상대 팀 홀매치(승3·무1·패0) 순위 산정');
                      } else if (mode === 'SCRAMBLE') {
                        setGameRuleNotes(isJapanese ? 'チームスクランブル(ベストボール団体戦)、組員全員ティーショット後ベストボール位置から2打目進行' : '팀 스크램블(베스트볼 단체전), 조원 모두 티샷 후 최고 위치 볼에서 2번째 샷 진행');
                      } else if (mode === 'CASUAL') {
                        setGameRuleNotes(isJapanese ? '親善エンジョイラウンド、順位不問ラッキールーレット抽選および特別賞表彰' : '친선 명랑 라운드, 순위 무관 행운권 룰렛 추첨 및 다파상·오리상 특별 시상 진행');
                      } else if (mode === 'STABLEFORD') {
                        setGameRuleNotes(isJapanese ? 'ステーブルフォード方式(ホール別打数ごとの勝ち点合算)、規定18ホール最高得点者優勝' : '스테이블포드 방식(홀별 타수별 승점 합산), 규정 18홀 최고 승점자 우승');
                      }
                      if (mode !== 'STROKE') {
                        setShowCreateGameModeModal(false);
                      }
                    }}
                    className={`w-full text-left p-3 rounded-2xl border-2 transition flex flex-col gap-1 cursor-pointer ${
                      isSelected
                        ? 'border-indigo-600 bg-indigo-50/80 shadow-xs'
                        : 'border-stone-200 bg-white hover:border-indigo-300 hover:bg-stone-50/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black text-stone-900 flex items-center gap-1.5 flex-wrap">
                        <span className="text-base">{info.badge.split(' ')[0]}</span>
                        <span>{info.title}</span>
                        {mode === 'STROKE' && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300 font-black">
                            {isJapanese ? '基本' : '기본'}
                          </span>
                        )}
                      </span>
                      {isSelected && (
                        <span className="text-[10px] font-black bg-indigo-600 text-white px-2 py-0.5 rounded-full shrink-0">
                          {isJapanese ? '現在選択中 ✓' : '현재 선택됨 ✓'}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] font-semibold text-stone-600 pl-6">
                      {info.shortDesc}
                    </p>
                  </button>
                );
              })}

              {gameMode === 'STROKE' && (
                <div className="pt-1">
                  <TournamentTieRuleAccordion value={tieRule} onChange={setTieRule} />
                </div>
              )}

              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateGameModeModal(false)}
                  className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs rounded-xl shadow-md cursor-pointer transition active:scale-98"
                >
                  {isJapanese ? '選択完了および閉じる' : '선택 완료 및 닫기'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------------- */}
      {/* SUB-MODAL: 대회 개설 - 로컬 룰 & 특별 시상 공시 모달 (카테고리별 상세 설정) */}
      {/* ------------------------------------------------------------------------- */}
      {showCreateRulesModal && (
        <div
          className="fixed inset-0 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-fadeIn"
          style={{ zIndex: 9999 }}
        >
          <div className="bg-white rounded-3xl w-full max-w-xl shadow-2xl border border-stone-200 overflow-hidden flex flex-col max-h-[90vh]">
            {/* 팝업 헤더 */}
            <div className="bg-gradient-to-r from-emerald-700 via-emerald-800 to-teal-900 text-white p-4 sm:p-5 flex items-center justify-between shrink-0 shadow-md">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-emerald-600/60 rounded-xl">
                  <Award className="w-5 h-5 text-emerald-200" />
                </div>
                <div>
                  <h3 className="font-black text-base sm:text-lg tracking-tight">{isJapanese ? '大会ローカルルール・特別表彰 詳細設定' : '대회 로컬 룰 & 특별 시상 상세 공시'}</h3>
                  <p className="text-[11px] text-emerald-200 font-medium">
                    {isJapanese ? '大会告知事項に入る規定と表彰ルールをクリックしてきめ細かく設定してください。' : '대회 공지사항에 들어갈 규정과 시상 룰을 클릭하여 촘촘하게 세팅하세요.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateRulesModal(false)}
                className="text-emerald-200 hover:text-white p-1.5 rounded-xl hover:bg-white/10 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* 팝업 본문 (스크롤) */}
            <div className="p-4 sm:p-5 space-y-4 overflow-y-auto text-stone-800 flex-1">
              {/* 🎁 특별시상 · 행운상 (+ 추가 관리) */}
              <div className="bg-amber-50/80 border border-amber-200 rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black text-amber-950 flex items-center gap-1.5">
                    <span>🎁 특별시상 · 행운상 지정</span>
                  </h4>
                  <span className="text-[10px] font-bold text-amber-800">선택 · + 직접 추가</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    '행운상(현장 추첨)',
                    '오리상(22위)',
                    '행운의 7위상',
                    '니어핀상',
                    '롱기스트상',
                    '홀인원상',
                    '다파상',
                  ].map((label) => {
                    const active = customSpecialAwards.includes(label) || gameRuleNotes.includes(label);
                    return (
                      <button
                        key={label}
                        type="button"
                        onClick={() => toggleRuleTagInList(label, customSpecialAwards, setCustomSpecialAwards)}
                        className={`px-2.5 py-1 rounded-xl text-xs font-bold border transition cursor-pointer ${
                          active
                            ? 'bg-amber-600 text-white border-amber-700 shadow-2xs'
                            : 'bg-white text-stone-700 border-amber-200 hover:bg-amber-100/60'
                        }`}
                      >
                        {active ? '✓' : '+'} {label}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={newSpecialAwardInput}
                    onChange={(e) => setNewSpecialAwardInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addCustomRuleTag(
                          newSpecialAwardInput,
                          customSpecialAwards,
                          setCustomSpecialAwards,
                          () => setNewSpecialAwardInput('')
                        );
                      }
                    }}
                    placeholder="직접 입력 (예: 부부상, 최고령상, 전원 행운상)"
                    className="flex-1 px-2.5 py-1.5 bg-white border border-amber-300 rounded-xl text-xs font-bold focus:outline-none focus:border-amber-600"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      addCustomRuleTag(
                        newSpecialAwardInput,
                        customSpecialAwards,
                        setCustomSpecialAwards,
                        () => setNewSpecialAwardInput('')
                      )
                    }
                    className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-black rounded-xl cursor-pointer shrink-0"
                  >
                    + 추가
                  </button>
                </div>
                {customSpecialAwards.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {customSpecialAwards.map((aw) => (
                      <span
                        key={aw}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-100 text-amber-950 border border-amber-300 text-[11px] font-black"
                      >
                        <span>🎁 {aw}</span>
                        <button
                          type="button"
                          onClick={() => toggleRuleTagInList(aw, customSpecialAwards, setCustomSpecialAwards)}
                          className="text-amber-700 hover:text-rose-700 cursor-pointer"
                        >
                          ✕
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* 📌 행사 · 대회 조건 (+ 추가 관리) */}
              <div className="bg-sky-50/80 border border-sky-200 rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black text-sky-950 flex items-center gap-1.5">
                    <span>📌 행사 · 대회 조건 관리</span>
                  </h4>
                  <span className="text-[10px] font-bold text-sky-800">선택 · + 직접 추가</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    '중식·간식 제공',
                    '우천 시 정상 진행',
                    '단체 기념촬영',
                    '티오프 30분 전 집결',
                    '참가자 전원 기념품',
                  ].map((label) => {
                    const active = customEventConditions.includes(label) || gameRuleNotes.includes(label);
                    return (
                      <button
                        key={label}
                        type="button"
                        onClick={() => toggleRuleTagInList(label, customEventConditions, setCustomEventConditions)}
                        className={`px-2.5 py-1 rounded-xl text-xs font-bold border transition cursor-pointer ${
                          active
                            ? 'bg-sky-600 text-white border-sky-700 shadow-2xs'
                            : 'bg-white text-stone-700 border-sky-200 hover:bg-sky-100/60'
                        }`}
                      >
                        {active ? '✓' : '+'} {label}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={newEventConditionInput}
                    onChange={(e) => setNewEventConditionInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addCustomRuleTag(
                          newEventConditionInput,
                          customEventConditions,
                          setCustomEventConditions,
                          () => setNewEventConditionInput('')
                        );
                      }
                    }}
                    placeholder="직접 입력 (예: 시상식 오후 4시, 클럽하우스 집결)"
                    className="flex-1 px-2.5 py-1.5 bg-white border border-sky-300 rounded-xl text-xs font-bold focus:outline-none focus:border-sky-600"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      addCustomRuleTag(
                        newEventConditionInput,
                        customEventConditions,
                        setCustomEventConditions,
                        () => setNewEventConditionInput('')
                      )
                    }
                    className="px-3 py-1.5 bg-sky-600 hover:bg-sky-700 text-white text-xs font-black rounded-xl cursor-pointer shrink-0"
                  >
                    + 추가
                  </button>
                </div>
                {customEventConditions.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {customEventConditions.map((ev) => (
                      <span
                        key={ev}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-sky-100 text-sky-950 border border-sky-300 text-[11px] font-black"
                      >
                        <span>📌 {ev}</span>
                        <button
                          type="button"
                          onClick={() => toggleRuleTagInList(ev, customEventConditions, setCustomEventConditions)}
                          className="text-sky-700 hover:text-rose-700 cursor-pointer"
                        >
                          ✕
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* ⚡ 원클릭 완성형 룰 팩 프리셋 */}
              <div className="bg-emerald-50/80 border border-emerald-200/90 rounded-2xl p-3 sm:p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-emerald-950 flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-emerald-600" />
                    {isJapanese ? '⚡ ワンクリック推奨ルールパック (1秒で設定)' : '⚡ 원클릭 추천 룰 팩 (누르면 1초 세팅)'}
                  </span>
                  <span className="text-[10px] text-emerald-700 font-bold">{isJapanese ? 'パークゴルフ公式セット' : '파크골프 공식 세트'}</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setGameRuleNotes(
                        isJapanese
                          ? '正統ストローク(18ホール最少打数順)、同打時バックカウント(後半9ホール合算)優先、OKパット1クラブシャフト以内認定、OB2打罰特設ティー進行、バンカー/修理地無罰ドロップおよび足跡均し、4番ホールニアピン表彰、最多パー賞、ホールインワン祝賀賞'
                          : '정통 스트로크(18홀 최저타순), 동타 시 백카운트(후반 9홀 합산) 우선, 컨시드 1클럽 샤프트 이내 인정, OB 2벌타 특설티 진행, 벙커/수리지 무벌타 드롭 및 발자국 정리, 4번홀 니어핀 시상, 최다 파(다파상), 홀인원 축하상'
                      );
                    }}
                    className="p-2 rounded-xl text-left bg-white hover:bg-emerald-100/70 border border-emerald-300 text-stone-800 transition cursor-pointer active:scale-95 shadow-2xs flex flex-col"
                  >
                    <span className="text-xs font-black text-emerald-900">{isJapanese ? '🥇 標準月例会パック' : '🥇 표준 월례회 팩'}</span>
                    <span className="text-[10px] text-stone-500 font-medium truncate">{isJapanese ? 'ストローク+ニアピン+最多パー' : '스트로크+니어핀+다파상'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setGameRuleNotes(
                        isJapanese
                          ? '新ペリア方式(12個隠しホールハンディ自動算出)、ネットスコア1位優勝および最少打数メダリスト個別表彰、OKパット1クラブシャフト以内認定、OB2打罰特設ティー進行、4番ホールニアピン表彰、最多パー賞、現場ラッキールーレット抽選'
                          : '신페리오 방식(12개 숨은 홀 핸디캡 자동산출), 네트스코어 1위 우승 및 최저타수 메달리스트 분리 시상, 컨시드 1클럽 샤프트 이내 인정, OB 2벌타 특설티 진행, 4번홀 니어핀 시상, 다파상, 현장 실시간 행운권 룰렛 추첨'
                      );
                    }}
                    className="p-2 rounded-xl text-left bg-white hover:bg-emerald-100/70 border border-emerald-300 text-stone-800 transition cursor-pointer active:scale-95 shadow-2xs flex flex-col"
                  >
                    <span className="text-xs font-black text-indigo-900">{isJapanese ? '🎯 新ペリアパック' : '🎯 신페리오 팩'}</span>
                    <span className="text-[10px] text-stone-500 font-medium truncate">{isJapanese ? 'ハンディ+メダリスト+ルーレット' : '핸디캡+메달리스트+룰렛'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setGameRuleNotes(
                        isJapanese
                          ? '親善エンジョイラウンド(順位負担のない親睦ラウンド)、OKパット50cm円形ライン以内認定、バンカー/修理地無罰自由ドロップ、現場ラッキールーレット抽選、ラッキーダック賞(22位)、ラッキーセブン賞(7位)、情熱激励賞(初心者完走応援)'
                          : '친선 명랑 라운드(순위 부담 없는 친목 라운드), 컨시드 50cm 원형 라인 이내 인정, 벙커/수리지 무벌타 자유 드롭, 현장 실시간 룰렛 행운 추첨, 행운의 오리상(22위), 행운의 7위상, 열정 격려상(초보 완주 응원)'
                      );
                    }}
                    className="p-2 rounded-xl text-left bg-white hover:bg-emerald-100/70 border border-emerald-300 text-stone-800 transition cursor-pointer active:scale-95 shadow-2xs flex flex-col"
                  >
                    <span className="text-xs font-black text-amber-900">{isJapanese ? '⛳ 親善エンジョイパック' : '⛳ 명랑 친목 팩'}</span>
                    <span className="text-[10px] text-stone-500 font-medium truncate">{isJapanese ? '緩和OK+ダック賞+抽選券' : '완화 컨시드+오리상+행운권'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setGameRuleNotes(
                        isJapanese
                          ? '公認チャンピオンシップ ストロークプレー、完全ホールアウト必須(OKパットなし)、OB2打罰特設ティー厳格適用、同打時バックカウント優先、ゴムティー(2.3cm以下)遵守、同伴者相互スコア確認および最終署名必須'
                          : '공인 챔피언십 스트로크 플레이, 노 컨시드 (전 홀 홀아웃 필수), OB 2벌타 특설티 엄격 적용, 동타 시 백카운트 우선, 고무 티(2.3cm 이하) 준수, 동반자 상호 스코어 확인 및 최종 서명 필수'
                      );
                    }}
                    className="p-2 rounded-xl text-left bg-white hover:bg-emerald-100/70 border border-emerald-300 text-stone-800 transition cursor-pointer active:scale-95 shadow-2xs flex flex-col"
                  >
                    <span className="text-xs font-black text-rose-900">{isJapanese ? '🏆 選手権パック' : '🏆 챔피언십 팩'}</span>
                    <span className="text-[10px] text-stone-500 font-medium truncate">{isJapanese ? 'OKなし+ホールアウト+相互署名' : '노컨시드+홀아웃+상호서명'}</span>
                  </button>
                </div>
              </div>

              {/* ⛳ 1. 컨시드(OK) 기준 설정 (거리 / 샤프트 맞춤 선택 및 가변 입력) */}
              <div className="bg-stone-50 border border-stone-200 rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black text-stone-900 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-teal-600"></span>
                    {isJapanese ? '⛳ 1. OKパット(コンシード)距離および基準設定 (選択/変更)' : '⛳ 1. 컨시드(OK) 거리 및 기준 설정 (선택/변경)'}
                  </h4>
                  <span className="text-[10px] text-teal-700 font-bold">{isJapanese ? 'パークゴルフ シャフト規定' : '파크골프 샤프트 규정'}</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {[
                    { label: isJapanese ? '1クラブシャフト (約80cm)' : '1클럽 샤프트 (약 80cm)', desc: isJapanese ? 'パークゴルフ標準クラブ長' : '파크골프 표준 클럽 길이', key: '1클럽' },
                    { label: isJapanese ? '半クラブシャフト (約40cm)' : '반 클럽 샤프트 (약 40cm)', desc: isJapanese ? '精密パッティング基準' : '정밀 퍼팅 기준', key: '반 클럽' },
                    { label: isJapanese ? '円形白線ライン (50cm)' : '원형 백색 라인 (50cm)', desc: isJapanese ? 'カップ白線以内' : '홀컵 백색선 이내', key: '백색 라인' },
                    { label: isJapanese ? '30cm以内' : '30cm 이내', desc: isJapanese ? '厳格基準' : '엄격 기준', key: '30cm' },
                    { label: isJapanese ? '1m (1メートル)以内' : '1m (1미터) 이내', desc: isJapanese ? '親善エンジョイ緩和基準' : '친선 명랑 완화 기준', key: '1m' },
                    { label: isJapanese ? 'OKなし (完全ホールアウト必須)' : '노 컨시드 (홀아웃 필수)', desc: isJapanese ? '全員ホールイン完了必須' : '전원 홀인 완료 필수', key: '노 컨시드' },
                  ].map((c) => {
                    const isSelected = gameRuleNotes.includes(c.label) || (c.key === '1클럽' && (gameRuleNotes.includes('1클럽') || gameRuleNotes.includes('1クラブ'))) || (c.key === '노 컨시드' && (gameRuleNotes.includes('노 컨시드') || gameRuleNotes.includes('OKなし')));
                    return (
                      <button
                        key={c.label}
                        type="button"
                        onClick={() => {
                          setCustomConcede(c.label);
                          let notes = gameRuleNotes
                            .split(',')
                            .map((s) => s.trim())
                            .filter((s) => s && !s.includes('컨시드') && !s.includes('コンシード') && !s.includes('OKパット') && !s.includes('OKなし'));
                          const newClause = c.key === '노 컨시드'
                            ? (isJapanese ? 'OKなし (全ホール完全ホールアウト必須)' : '노 컨시드 (전 홀 홀아웃 필수)')
                            : (isJapanese ? `OKパット ${c.label} 認定` : `컨시드 ${c.label} 인정`);
                          notes.unshift(newClause);
                          setGameRuleNotes(notes.join(', '));
                        }}
                        className={`p-2 rounded-xl text-left border transition cursor-pointer active:scale-95 flex flex-col ${
                          isSelected
                            ? 'bg-teal-600 text-white border-teal-700 shadow-xs'
                            : 'bg-white text-stone-800 border-stone-300 hover:bg-stone-100'
                        }`}
                      >
                        <span className="text-xs font-black flex items-center justify-between">
                          <span>{c.label}</span>
                          {isSelected && <span className="text-[10px]">✓</span>}
                        </span>
                        <span className={`text-[10px] ${isSelected ? 'text-teal-100' : 'text-stone-500'}`}>
                          {c.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 📌 2. 필수 핵심 경기 규칙 & 안전 벌타 규정 (파크골프 공인 규칙) */}
              <div className="bg-stone-50 border border-stone-200 rounded-2xl p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black text-stone-900 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-600"></span>
                    {isJapanese ? '📌 2. 必須競技ルール＆安全ペナルティ規定' : '📌 2. 필수 경기 규칙 & 안전 벌타 규정'}
                  </h4>
                  <span className="text-[10px] text-stone-500 font-bold">{isJapanese ? 'クリックで自動追加/解除' : '클릭 시 자동 추가/제거'}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { ko: 'OB 2벌타 후 특설티(드롭존) 진행', ja: 'OB2打罰後特設ティー(ドロップゾーン)進行' },
                    { ko: 'OB 2벌타 후 나간 지점 2클럽 이내 드롭', ja: 'OB2打罰後出た地点から2クラブ以内ドロップ' },
                    { ko: '고무 티 규정: 반드시 고무 티(높이 2.3cm 이하) 사용', ja: 'ゴムティー規定: 必ずゴムティー(高さ2.3cm以下)使用' },
                    { ko: '티잉 그라운드 안전: 매트 밖 발 벗어남(스탠스 아웃) 금지', ja: 'ティーインググラウンド安全: マット外スタンスアウト禁止' },
                    { ko: '벙커/수리지 무벌타 드롭 및 발자국 고무래 정리 필수', ja: 'バンカー/修理地無罰ドロップおよび足跡均し必須' },
                    { ko: '안전망/철조망 구제: 1클럽 무벌타 드롭', ja: '防護ネット/フェンス救済: 1クラブ無罰ドロップ' },
                    { ko: '페어웨이 디봇 1클럽 무벌타 드롭 허용', ja: 'フェアウェイディボット 1クラブ無罰ドロップ許容' },
                    { ko: '동타 시 백카운트(후반 9홀 합산) 우선', ja: '同打時バックカウント(後半9ホール合算)優先' },
                    { ko: '동타 시 연장 서든데스 1홀 진행', ja: '同打時延長サドンデス1ホール進行' },
                  ].map((item) => {
                    const rule = isJapanese ? item.ja : item.ko;
                    const isSelected = gameRuleNotes.includes(item.ko) || gameRuleNotes.includes(item.ja);
                    return (
                      <button
                        key={rule}
                        type="button"
                        onClick={() => {
                          if (isSelected) {
                            const filtered = gameRuleNotes
                              .split(',')
                              .map((s) => s.trim())
                              .filter((s) => s && s !== item.ko && s !== item.ja && !s.includes(item.ko) && !s.includes(item.ja))
                              .join(', ');
                            setGameRuleNotes(filtered);
                          } else {
                            setGameRuleNotes((prev) => (prev ? `${prev}, ${rule}` : rule));
                          }
                        }}
                        className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer flex items-center gap-1 active:scale-95 ${
                          isSelected
                            ? 'bg-emerald-600 text-white border-emerald-700 shadow-xs'
                            : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-100'
                        }`}
                      >
                        {isSelected ? '✓' : '+'} {rule}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 🎁 3. 대회 특별 시상 & 풍성한 행운상 (롱기스트 제외! 파크골프 맞춤!) */}
              <div className="bg-stone-50 border border-stone-200 rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black text-stone-900 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                    {isJapanese ? '🎁 3. 大会特別表彰＆多彩なラッキー賞 (ロングドライブ危険除外)' : '🎁 3. 대회 특별 시상 & 풍성한 행운상 (롱기스트 위험 제외)'}
                  </h4>
                  <span className="text-[10px] text-amber-700 font-bold">{isJapanese ? '人気表彰項目' : '인기 시상 항목'}</span>
                </div>
                <p className="text-[11px] text-stone-500 leading-snug">
                  {isJapanese ? '💡 パークゴルフは安全のためドラコン(飛距離)競争を避け、ニアピンや多彩な親睦ラッキー賞を表彰します。' : '💡 파크골프는 안전을 위해 장타(롱기스트) 경쟁을 지양하고, 니어핀 및 다채로운 친목 행운상을 시상합니다.'}
                </p>

                {/* 기록 시상 */}
                <div className="space-y-1">
                  <span className="text-[11px] font-black text-stone-600">{isJapanese ? '🎯 記録表彰 (実力＆ナイスショット)' : '🎯 기록 시상 (실력 & 나이스 샷)'}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { ko: '홀인원(Hole-in-One) 축하상', ja: 'ホールインワン(Hole-in-One)祝賀賞' },
                      { ko: '4번홀 니어핀 시상 (파3 홀컵 최근접)', ja: '4番ホール ニアピン賞 (Par3カップ最近接)' },
                      { ko: '최다 버디상 (공격적 플레이어)', ja: '最多バーディー賞 (アグレッシブプレーヤー)' },
                      { ko: '다파상 (Par Master: 18홀 최다 파)', ja: '最多パー賞 (Par Master: 18ホール最多パー)' },
                    ].map((item) => {
                      const rule = isJapanese ? item.ja : item.ko;
                      const isSelected = gameRuleNotes.includes(item.ko) || gameRuleNotes.includes(item.ja);
                      return (
                        <button
                          key={rule}
                          type="button"
                          onClick={() => {
                            if (isSelected) {
                              const filtered = gameRuleNotes
                                .split(',')
                                .map((s) => s.trim())
                                .filter((s) => s && s !== item.ko && s !== item.ja && !s.includes(item.ko) && !s.includes(item.ja))
                                .join(', ');
                              setGameRuleNotes(filtered);
                            } else {
                              setGameRuleNotes((prev) => (prev ? `${prev}, ${rule}` : rule));
                            }
                          }}
                          className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer flex items-center gap-1 active:scale-95 ${
                            isSelected
                              ? 'bg-amber-500 text-amber-950 border-amber-600 shadow-xs font-black'
                              : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-100'
                          }`}
                        >
                          {isSelected ? '✓' : '+'} {rule}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 행운 & 친목 시상 */}
                <div className="space-y-1 pt-1">
                  <span className="text-[11px] font-black text-stone-600">{isJapanese ? '🍀 ラッキー＆親睦表彰 (多彩なプレゼント)' : '🍀 행운 & 친목 시상 (풍성한 선물)'}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { ko: '행운의 오리상 (22위: 오리 두 마리 행운상)', ja: 'ラッキーダック賞 (22位: ゾロ目ラッキー賞)' },
                      { ko: '행운의 럭키세븐상 (7위 시상)', ja: 'ラッキーセブン賞 (7位表彰)' },
                      { ko: '행운의 피그상 (88위 또는 특정 순위 횡재상)', ja: 'ラッキーピッグ賞 (88位または特定順位ラッキー賞)' },
                      { ko: '열정 격려상 (초보 완주 응원, 최다 타수)', ja: '情熱激励賞 (初心者完走応援、最多打数)' },
                      { ko: '아차상 (1타 차 입상 탈락자 위로)', ja: 'おしかったで賞 (1打差入賞逃し慰労)' },
                      { ko: '베스트 매너상 (신사·숙녀 신사도상)', ja: 'ベストマナー賞 (紳士・淑女のマナー賞)' },
                      { ko: '잉꼬 원앙상 (부부/가족 동반 참가상)', ja: 'おしどり夫婦賞 (夫婦/家族同伴参加賞)' },
                      { ko: '현장 실시간 행운권 룰렛 추첨 가동', ja: '会場リアルタイム ラッキールーレット抽選稼働' },
                    ].map((item) => {
                      const rule = isJapanese ? item.ja : item.ko;
                      const isSelected = gameRuleNotes.includes(item.ko) || gameRuleNotes.includes(item.ja);
                      return (
                        <button
                          key={rule}
                          type="button"
                          onClick={() => {
                            if (isSelected) {
                              const filtered = gameRuleNotes
                                .split(',')
                                .map((s) => s.trim())
                                .filter((s) => s && s !== item.ko && s !== item.ja && !s.includes(item.ko) && !s.includes(item.ja))
                                .join(', ');
                              setGameRuleNotes(filtered);
                            } else {
                              setGameRuleNotes((prev) => (prev ? `${prev}, ${rule}` : rule));
                            }
                          }}
                          className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer flex items-center gap-1 active:scale-95 ${
                            isSelected
                              ? 'bg-amber-100 text-amber-900 border-amber-400 shadow-2xs font-black'
                              : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-100'
                          }`}
                        >
                          {isSelected ? '✓' : '+'} {rule}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* 🛡️ 4. 직전 대회 우승자 시상 유예 (독식 방지 - [ N ]개월간 가변 선택) */}
              <div className="bg-stone-50 border border-stone-200 rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black text-stone-900 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-purple-600"></span>
                    {isJapanese ? '🛡️ 4. 前回優勝者 商品表彰猶予 (独占防止 可変設定)' : '🛡️ 4. 직전 우승자 상품 시상 유예 (독식 방지 가변 설정)'}
                  </h4>
                  <span className="text-[10px] text-purple-700 font-bold">{isJapanese ? '和合ローカルルール' : '화합 로컬 룰'}</span>
                </div>
                <p className="text-[11px] text-stone-500 leading-snug">
                  {isJapanese ? '優勝常連による賞品独占を防ぎ、次順位(2位)会員に賞品を継承します。(1位には名誉メダリストを授与)' : '우승 고수의 상품 독식을 방지하고 차순위(2위) 회원에게 상품을 승계합니다. (1위 고수에게는 명예 메달리스트 수여)'}
                </p>
                <div className="flex flex-wrap gap-1.5 items-center">
                  {[
                    { label: isJapanese ? '適用なし (0ヶ月)' : '미적용 (0개월)', val: 0 },
                    { label: isJapanese ? '1ヶ月猶予' : '1개월간 유예', val: 1 },
                    { label: isJapanese ? '2ヶ月猶予' : '2개월간 유예', val: 2 },
                    { label: isJapanese ? '3ヶ月猶予 (標準)' : '3개월간 유예 (표준)', val: 3 },
                    { label: isJapanese ? '6ヶ月猶予' : '6개월간 유예', val: 6 },
                  ].map((m) => {
                    const isSelected = customGraceMonths === m.val;
                    return (
                      <button
                        key={m.label}
                        type="button"
                        onClick={() => {
                          setCustomGraceMonths(m.val);
                          let notes = gameRuleNotes
                            .split(',')
                            .map((s) => s.trim())
                            .filter((s) => s && !s.includes('우승자') && !s.includes('시상 유예') && !s.includes('優勝者') && !s.includes('表彰猶予'));
                          if (m.val > 0) {
                            notes.push(isJapanese ? `前回大会優勝者 ${m.val}ヶ月間賞品表彰猶予 (次順位継承＆名誉メダリスト個別)` : `직전 대회 우승자 ${m.val}개월간 상품 시상 유예 (차순위 승계 & 명예 메달리스트 분리)`);
                          }
                          setGameRuleNotes(notes.join(', '));
                        }}
                        className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer active:scale-95 ${
                          isSelected
                            ? 'bg-purple-700 text-white border-purple-800 shadow-xs'
                            : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-100'
                        }`}
                      >
                        {isSelected ? '✓ ' : ''}{m.label}
                      </button>
                    );
                  })}
                  <div className="flex items-center gap-1 ml-auto">
                    <span className="text-[11px] font-bold text-stone-600">{isJapanese ? '直接入力:' : '직접 입력:'}</span>
                    <input
                      type="number"
                      min="0"
                      max="24"
                      value={customGraceMonths}
                      onChange={(e) => {
                        const val = Math.max(0, Number(e.target.value) || 0);
                        setCustomGraceMonths(val);
                        let notes = gameRuleNotes
                          .split(',')
                          .map((s) => s.trim())
                          .filter((s) => s && !s.includes('우승자') && !s.includes('시상 유예') && !s.includes('優勝者') && !s.includes('表彰猶予'));
                        if (val > 0) {
                          notes.push(isJapanese ? `前回大会優勝者 ${val}ヶ月間賞品表彰猶予 (次順位継承＆名誉メダリスト個別)` : `직전 대회 우승자 ${val}개월간 상품 시상 유예 (차순위 승계 & 명예 메달리스트 분리)`);
                        }
                        setGameRuleNotes(notes.join(', '));
                      }}
                      className="w-14 px-2 py-1 bg-white border border-stone-300 rounded-lg text-xs font-black text-center"
                    />
                    <span className="text-[11px] font-bold text-stone-600">{isJapanese ? 'ヶ月間' : '개월간'}</span>
                  </div>
                </div>
              </div>

              {/* 🤝 5. 파크골프 에티켓 & 매너 규정 */}
              <div className="bg-stone-50 border border-stone-200 rounded-2xl p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black text-stone-900 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-blue-600"></span>
                    {isJapanese ? '🤝 5. パークゴルフ エチケット＆マナー規定' : '🤝 5. 파크골프 에티켓 & 매너 규정'}
                  </h4>
                  <span className="text-[10px] text-blue-700 font-bold">{isJapanese ? '紳士の競技' : '신사도 경기'}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { ko: '동반자 스코어 상호 확인 및 경기 후 최종 서명 필수', ja: '同伴者スコア相互確認および競技後最終署名必須' },
                    { ko: '그린 잔디 보호: 클럽 헤드로 잔디 찍기(디봇 내기) 절대 금지', ja: 'グリーン芝保護: クラブヘッドで芝を傷つける(ディボット)行為厳禁' },
                    { ko: '볼 마킹 매너: 다른 동반자 퍼팅 라인 방해 시 볼마커 필수 사용', ja: 'ボールマーキングマナー: 同伴者パッティングライン邪魔時はマーカー必須使用' },
                    { ko: '플레이 지연 방지 (홀당 준비된 선수부터 신속 티샷)', ja: 'プレー遅延防止 (ホールごとに準備できた選手から迅速にティーショット)' },
                  ].map((item) => {
                    const rule = isJapanese ? item.ja : item.ko;
                    const isSelected = gameRuleNotes.includes(item.ko) || gameRuleNotes.includes(item.ja);
                    return (
                      <button
                        key={rule}
                        type="button"
                        onClick={() => {
                          if (isSelected) {
                            const filtered = gameRuleNotes
                              .split(',')
                              .map((s) => s.trim())
                              .filter((s) => s && s !== item.ko && s !== item.ja && !s.includes(item.ko) && !s.includes(item.ja))
                              .join(', ');
                            setGameRuleNotes(filtered);
                          } else {
                            setGameRuleNotes((prev) => (prev ? `${prev}, ${rule}` : rule));
                          }
                        }}
                        className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer flex items-center gap-1 active:scale-95 ${
                          isSelected
                            ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                            : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-100'
                        }`}
                      >
                        {isSelected ? '✓' : '+'} {rule}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* ✏️ 최종 공시 안내문 (직접 수정/추가 가능) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black text-stone-800 flex items-center gap-1.5">
                    <Edit3 className="w-3.5 h-3.5 text-stone-500" />
                    {isJapanese ? '最終告知案内文 (リアルタイム組み合わせおよび直接入力修正可能)' : '최종 공시 안내문 (실시간 조합 및 직접 타이핑 수정 가능)'}
                  </label>
                  <button
                    type="button"
                    onClick={() => setGameRuleNotes('')}
                    className="text-[11px] text-red-600 hover:text-red-700 font-bold underline cursor-pointer"
                  >
                    {isJapanese ? '内容をクリア' : '내용 비우기'}
                  </button>
                </div>
                <textarea
                  value={gameRuleNotes}
                  onChange={(e) => setGameRuleNotes(e.target.value)}
                  rows={4}
                  placeholder={isJapanese ? '大会規定、OKパット基準、特別表彰内容などを自由に記入するか、上のボタンを押して追加してください。' : '대회 규정, 컨시드 기준, 특별 시상 내역 등을 자유롭게 적거나 위 버튼을 눌러 추가하세요.'}
                  className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-300 rounded-2xl text-xs font-bold leading-relaxed resize-none focus:bg-white focus:border-emerald-500 transition shadow-2xs"
                />
              </div>
            </div>

            {/* 팝업 푸터 (하단 고정) */}
            <div className="p-4 bg-stone-100 border-t border-stone-200 flex gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowCreateRulesModal(false)}
                className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm rounded-2xl shadow-md cursor-pointer transition active:scale-98 flex items-center justify-center gap-2"
              >
                <Check className="w-4 h-4" />
                {isJapanese ? 'ローカルルール告知設定完了' : '로컬 룰 공시 설정 완료'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 6: 전국 구장 검색 모달 */}
      {/* ========================================================================= */}
      {showCourseSearchModal && (
        <div
          className="fixed inset-0 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
          style={{ zIndex: 99999 }}
        >
          <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl border border-stone-200 overflow-hidden">
            <div className="bg-gradient-to-r from-emerald-800 to-emerald-950 text-white p-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Search className="w-5 h-5 text-amber-300" />
                <h3 className="font-extrabold text-base">{isJapanese ? '全国パークゴルフ場検索' : '전국 파크골프장 검색'}</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCourseSearchModal(false)}
                className="text-stone-300 hover:text-white p-1 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-stone-400 absolute left-3 top-3" />
                <input
                  type="text"
                  value={courseSearchTerm}
                  onChange={(e) => setCourseSearchTerm(e.target.value)}
                  placeholder={isJapanese ? 'コース名または地域検索 (例: 東京、大阪、北海道、福岡)' : '구장명 또는 지역 검색 (예: 동락, 부산, 양평, 대구)'}
                  className="w-full pl-9 pr-3 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-xs font-bold focus:outline-none focus:border-emerald-600 focus:bg-white"
                  autoFocus
                />
              </div>

              {/* 지역 필터 칩 (대한민국 전국 표준 행정 지명 순서) */}
              <div className="flex flex-wrap gap-1">
                {['전체', '서울', '경기', '인천', '부산', '대구', '광주', '대전', '울산', '세종', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주'].map((reg) => (
                  <button
                    key={reg}
                    type="button"
                    onClick={() => setCourseRegionFilter(reg)}
                    className={`px-2 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                      courseRegionFilter === reg
                        ? 'bg-emerald-700 text-white border-emerald-800 shadow-xs'
                        : 'bg-stone-50 text-stone-600 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    {reg === '전체' ? (isJapanese ? '全て' : '전체') : reg}
                  </button>
                ))}
              </div>

              <div className="max-h-64 overflow-y-auto space-y-1.5 pr-0.5">
                {filteredSearchCourses.length === 0 ? (
                  <div className="py-8 text-center text-xs text-stone-400">
                    {isJapanese ? '検索されたパークゴルフ場がありません。' : '검색된 파크골프장이 없습니다.'}
                  </div>
                ) : null}
                {filteredSearchCourses.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => confirmCourseSelection(c.id)}
                    className="w-full p-2.5 rounded-xl border border-stone-200 hover:bg-emerald-50 hover:border-emerald-400 text-left transition flex items-center justify-between cursor-pointer"
                  >
                    <div>
                      <div className="text-xs font-black text-stone-900">{c.name}</div>
                      <div className="text-[11px] text-stone-500 font-medium">
                        {c.region} · {isJapanese ? `計 ${c.totalHoles}ホール` : `총 ${c.totalHoles}홀`}
                      </div>
                    </div>
                    <span className="text-xs font-black text-emerald-700">{isJapanese ? '選択' : '선택'}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 7: 모임 방 정보 수정 모달 */}
      {/* ========================================================================= */}
      {editingRoom && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl border border-stone-200 overflow-hidden">
            <div className="bg-gradient-to-r from-purple-800 to-purple-950 text-white p-4 flex items-center justify-between">
              <h3 className="font-extrabold text-base">{isJapanese ? 'イベントルーム設定の編集' : '모임 방 설정 수정'}</h3>
              <button
                type="button"
                onClick={() => setEditingRoom(null)}
                className="text-stone-300 hover:text-white p-1 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveRoomEdit} className="p-4 space-y-3 text-xs">
              <div className="space-y-1">
                <label className="font-bold text-stone-700">{isJapanese ? 'イベント名' : '모임 이름'}</label>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl font-bold"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-stone-700">{isJapanese ? '幹事名' : '총무 이름'}</label>
                <input
                  type="text"
                  value={editHostName}
                  onChange={(e) => setEditHostName(e.target.value)}
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl font-bold"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-stone-700">{isJapanese ? '進行状態' : '진행 상태'}</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as 'RECRUITING' | 'GROUPED' | 'PLAYING' | 'FINISHED')}
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl font-bold"
                >
                  <option value="RECRUITING">{isJapanese ? '⏳ 参加受付中' : '⏳ 참가 접수 중'}</option>
                  <option value="GROUPED">{isJapanese ? '📢 組編成確定 (出発待機)' : '📢 조 편성 확정 (출발 대기)'}</option>
                  <option value="PLAYING">{isJapanese ? '⛳ ラウンド進行中' : '⛳ 실시간 라운드 중'}</option>
                  <option value="FINISHED">{isJapanese ? '🏁 競技終了 (結果確定)' : '🏁 경기 종료 (결과 확정)'}</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="font-bold text-stone-700">{isJapanese ? '1人参加費 (円、0なら無料)' : '1인 참가비 (원, 0이면 무료)'}</label>
                <input
                  type="number"
                  value={editEntryFee}
                  onChange={(e) => setEditEntryFee(Math.max(0, Number(e.target.value)))}
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl font-bold"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-stone-700">{isJapanese ? '振込案内口座' : '입금 계좌 안내'}</label>
                <input
                  type="text"
                  value={editBankAccount}
                  onChange={(e) => setEditBankAccount(e.target.value)}
                  placeholder={isJapanese ? '例: 銀行名・口座番号・口座名義' : '은행명 · 계좌번호 · 예금주 이름 입력'}
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl font-bold placeholder:text-stone-400 placeholder:font-normal"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-stone-700">{isJapanese ? '大会競技方式' : '대회 경기 방식'}</label>
                <select
                  value={editGameMode}
                  onChange={(e) => setEditGameMode(e.target.value as any)}
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl font-bold"
                >
                  <option value="STROKE">{isJapanese ? '🏆 正統ストローク (実打数最少打数順 · 90%基本)' : '🏆 정통 스트로크 (정상 타수 최저타순 · 90% 기본 표준)'}</option>
                  <option value="NEW_PERIO">{isJapanese ? '🎯 新ペリア方式 (オプション · 隠しホールHDCP)' : '🎯 신페리오 방식 (선택 옵션 · 숨은 홀 핸디캡)'}</option>
                  <option value="SCRAMBLE">{isJapanese ? '🤝 チームスクランブル (団体ベストボール)' : '🤝 팀 스크램블 (단체 베스트볼)'}</option>
                  <option value="CASUAL">{isJapanese ? '⛳ 親善エンジョイラウンド (親睦)' : '⛳ 친선 명랑 라운드 (친목)'}</option>
                  <option value="STABLEFORD">{isJapanese ? '🎖️ ステーブルフォード (ホール別勝点制)' : '🎖️ 스테이블포드 (홀별 승점제)'}</option>
                </select>
              </div>

              {editGameMode === 'STROKE' && (
                <TournamentTieRuleAccordion value={editTieRule} onChange={setEditTieRule} compact />
              )}

              <div className="space-y-1">
                <label className="font-bold text-stone-700">{isJapanese ? '大会ローカルルール・特別表彰 告知' : '대회 로컬 룰 & 특별 시상 공시'}</label>
                <textarea
                  rows={2}
                  value={editGameRuleNotes}
                  onChange={(e) => setEditGameRuleNotes(e.target.value)}
                  placeholder={isJapanese ? '例: OB時2打罰特設ティー進行、OKパット1クラブ、4番ホールニアピン賞' : '예: OB 시 2벌타 특설티 진행, 컨시드 1클럽, 4번홀 니어핀 시상'}
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl font-bold"
                />
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditingRoom(null)}
                  className="w-1/3 py-2.5 bg-stone-100 text-stone-600 font-bold rounded-xl"
                >
                  {isJapanese ? 'キャンセル' : '취소'}
                </button>
                <button
                  type="submit"
                  className="w-2/3 py-2.5 bg-purple-700 text-white font-black rounded-xl"
                >
                  {isJapanese ? '編集を保存' : '수정 저장'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 8: 모임 방 삭제 확인 모달 */}
      {/* ========================================================================= */}
      {roomToDelete && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white rounded-3xl w-full max-w-sm p-5 shadow-2xl border border-stone-200 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>
            <h3 className="font-black text-base text-stone-900">{isJapanese ? 'イベントルームを削除しますか？' : '모임 방을 삭제하시겠습니까?'}</h3>
            <p className="text-xs text-stone-500 font-medium">
              {isJapanese ? `「${roomToDelete.title}」ルームのスコアおよび組編成データがすべて削除されます。` : `‘${roomToDelete.title}’ 방의 스코어 및 조 편성 데이터가 모두 삭제됩니다.`}
            </p>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRoomToDelete(null)}
                className="flex-1 py-2.5 bg-stone-100 text-stone-600 font-bold text-xs rounded-xl"
              >
                {isJapanese ? 'キャンセル' : '취소'}
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="flex-1 py-2.5 bg-red-600 hover:bg-red-700 text-white font-black text-xs rounded-xl"
              >
                {isJapanese ? '削除確定' : '삭제 확정'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 9: 클럽별 활동명 (실명 / 가명) 설정 모달 */}
      {/* ========================================================================= */}
      {aliasTargetClub && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white rounded-3xl w-full max-w-sm shadow-2xl border border-stone-200 overflow-hidden">
            <div className="bg-gradient-to-r from-emerald-800 to-stone-900 text-white p-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Edit3 className="w-5 h-5 text-emerald-300" />
                <h3 className="font-extrabold text-base">{isJapanese ? 'クラブ内活動名の設定' : '클럽 내 활동명 설정'}</h3>
              </div>
              <button
                type="button"
                onClick={() => setAliasTargetClub(null)}
                className="text-stone-300 hover:text-white p-1 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 space-y-3.5 text-stone-800">
              <div>
                <p className="text-xs font-bold text-stone-600">
                  {isJapanese ? (
                    <>
                      <span className="font-black text-emerald-800">「{aliasTargetClub.name}」</span>で使用するお名前を決めてください。
                    </>
                  ) : (
                    <>
                      <span className="font-black text-emerald-800">&lsquo;{aliasTargetClub.name}&rsquo;</span>에서 사용할 회원님의 이름을 정해주세요.
                    </>
                  )}
                </p>
                <p className="text-[11px] text-stone-500 mt-0.5">
                  {isJapanese ? 'クラブごとに本名(例: 田中太郎)またはニックネーム(例: ゴルファー)を個別に設定できます。' : '클럽마다 실명(예: 홍길동) 또는 닉네임(예: 골퍼)을 다르게 지정할 수 있습니다.'}
                </p>
              </div>

              {/* 빠른 선택 버튼 */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-black text-stone-600">{isJapanese ? 'クイック選択' : '빠른 선택'}</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const kakaoUser = ParkOnStorage.getKakaoUser();
                      setAliasInputName(kakaoUser?.realName || '');
                    }}
                    className="p-2.5 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-left transition cursor-pointer"
                  >
                    <div className="text-[10px] font-bold text-emerald-700">{isJapanese ? '本名を適用' : '실명 적용'}</div>
                    <div className="text-xs font-black text-emerald-950 truncate">
                      {ParkOnStorage.getKakaoUser()?.realName || (isJapanese ? '田中太郎' : '홍길동')}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const kakaoUser = ParkOnStorage.getKakaoUser();
                      setAliasInputName(kakaoUser?.aliasName || (isJapanese ? 'ゴルファー' : '골퍼'));
                    }}
                    className="p-2.5 rounded-xl border border-purple-300 bg-purple-50 hover:bg-purple-100 text-left transition cursor-pointer"
                  >
                    <div className="text-[10px] font-bold text-purple-700">{isJapanese ? '仮名/ニックネーム適用' : '가명/닉네임 적용'}</div>
                    <div className="text-xs font-black text-purple-950 truncate">
                      {ParkOnStorage.getKakaoUser()?.aliasName || (isJapanese ? 'ゴルファー' : '골퍼')}
                    </div>
                  </button>
                </div>
              </div>

              {/* 직접 입력창 */}
              <div className="space-y-1">
                <label className="text-xs font-black text-stone-700">{isJapanese ? '活動名を直接入力' : '활동명 직접 입력'}</label>
                <input
                  type="text"
                  value={aliasInputName}
                  onChange={(e) => setAliasInputName(e.target.value)}
                  placeholder={isJapanese ? '氏名またはニックネームを入力' : '성명 입력'}
                  maxLength={15}
                  className="w-full px-3 py-2.5 border-2 border-stone-300 focus:border-emerald-600 rounded-xl text-sm font-black focus:outline-none"
                />
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setAliasTargetClub(null)}
                  className="w-1/3 py-2.5 bg-stone-100 text-stone-600 font-bold text-xs rounded-xl"
                >
                  {isJapanese ? 'キャンセル' : '취소'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const trimmed = aliasInputName.trim();
                    if (!trimmed) {
                      showToast(isJapanese ? '⚠️ 活動名を入力してください。' : '⚠️ 활동명을 입력해 주세요.');
                      return;
                    }
                    ParkOnStorage.setClubUserAlias(aliasTargetClub.id, trimmed);
                    ClubStorage.updateClubMemberAlias(aliasTargetClub.id, trimmed);
                    refreshAllData();
                    showToast(isJapanese ? `「${aliasTargetClub.name}」の活動名が「${trimmed}」に変更されました。` : `'${aliasTargetClub.name}' 활동명이 '${trimmed}'(으)로 변경되었습니다.`);
                    setAliasTargetClub(null);
                  }}
                  className="w-2/3 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-black text-xs rounded-xl shadow-md transition active:scale-95 cursor-pointer"
                >
                  {isJapanese ? '活動名を保存確定' : '활동명 저장 확정'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 11: 카톡 가입 초청장 복사 완료 & 카톡 바로 전송 팝업 모달 */}
      {/* ========================================================================= */}
      {inviteModalClub && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white rounded-3xl w-full max-w-sm shadow-2xl border-2 border-emerald-500 overflow-hidden">
            {/* 헤더 */}
            <div className="bg-gradient-to-r from-emerald-700 to-emerald-900 text-white p-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-xl">📢</span>
                <div>
                  <h3 className="font-extrabold text-base leading-snug">
                    {isJapanese ? 'LINE招待状のコピー完了！' : '카톡 초청장 복사 완료!'}
                  </h3>
                  <p className="text-[11px] text-emerald-200">
                    {inviteModalClub.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInviteModalClub(null)}
                className="text-stone-300 hover:text-white p-1 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 space-y-3.5 text-stone-800">
              {/* 복사 성공 안내 박스 */}
              <div className="bg-emerald-50 border border-emerald-300 rounded-2xl p-3 flex items-start gap-2.5">
                <div className="w-7 h-7 rounded-full bg-emerald-600 text-white flex items-center justify-center font-black text-sm shrink-0 mt-0.5">
                  ✓
                </div>
                <div>
                  <h4 className="font-black text-xs text-emerald-950">
                    {isJapanese ? '招待文と参加リンクがコピーされました！' : '초대 문구와 가입 링크가 복사되었습니다!'}
                  </h4>
                  <p className="text-[11px] text-emerald-800 leading-relaxed mt-0.5 font-medium">
                    {isJapanese ? (
                      <>LINEグループや知人とのチャットで<strong>[貼り付け]</strong>(入力欄を長押しして「ペースト」)するとすぐに送信できます。</>
                    ) : (
                      <>카카오톡 단체방이나 지인과의 채팅창에 들어가서 <strong>[붙여넣기]</strong>(입력창을 꾹 누른 후 &lsquo;붙여넣기&rsquo;) 하시면 바로 전송됩니다.</>
                    )}
                  </p>
                </div>
              </div>

              {/* 복사된 초대장 전문 미리보기 */}
              <div className="space-y-1">
                <label className="text-xs font-black text-stone-700 flex items-center justify-between">
                  <span>{isJapanese ? '招待状の内容プレビュー' : '초청장 내용 미리보기'}</span>
                  <span className="text-[10px] text-stone-400 font-bold">{isJapanese ? 'クリップボード保存内容' : '클립보드 저장 내용'}</span>
                </label>
                <div className="bg-stone-50 border border-stone-300 rounded-xl p-3 text-[11px] text-stone-800 whitespace-pre-line font-mono leading-relaxed max-h-36 overflow-y-auto">
                  {ClubStorage.generateClubInviteText(inviteModalClub)}
                </div>
              </div>

              {/* 액션 버튼 */}
              <div className="space-y-2 pt-1">
                {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                  <button
                    type="button"
                    onClick={async () => {
                      const text = ClubStorage.generateClubInviteText(inviteModalClub);
                      try {
                        await navigator.share({
                          title: isJapanese ? `[${inviteModalClub.name}] 入会招待状` : `[${inviteModalClub.name}] 가입 초청장`,
                          text,
                        });
                      } catch {
                        // ignore user cancel
                      }
                    }}
                    className="w-full py-3 bg-amber-400 hover:bg-amber-300 text-stone-950 font-black text-xs rounded-xl shadow-md transition active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer border border-amber-500"
                  >
                    <span>💬</span>
                    <span>{isJapanese ? 'LINEアプリですぐに送信する' : '카카오톡 앱으로 바로 전송하기'}</span>
                  </button>
                )}

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const text = ClubStorage.generateClubInviteText(inviteModalClub);
                      await copyTextToClipboard(text);
                      showToast(isJapanese ? '📢 クリップボードにもう一度コピーされました！' : '📢 클립보드에 한 번 더 복사되었습니다!');
                    }}
                    className="flex-1 py-2.5 bg-stone-100 hover:bg-stone-200 text-stone-800 font-black text-xs rounded-xl border border-stone-300 transition cursor-pointer flex items-center justify-center gap-1"
                  >
                    <Copy className="w-3.5 h-3.5 text-stone-600" />
                    <span>{isJapanese ? 'もう一度コピー' : '한 번 더 복사'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setInviteModalClub(null)}
                    className="flex-1 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-black text-xs rounded-xl shadow-xs transition active:scale-95 cursor-pointer text-center"
                  >
                    {isJapanese ? '確認 (閉じる)' : '확인 (닫기)'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 9: 1촌 전용 번개방 개설 모달 */}
      {/* ========================================================================= */}
      {showCreate1ChonModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl border border-stone-200 overflow-hidden">
            <div className="bg-gradient-to-r from-emerald-800 via-emerald-900 to-emerald-950 text-white p-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Zap className="w-5 h-5 text-amber-300 fill-amber-300" />
                <h3 className="font-extrabold text-base">{isJapanese ? '⚡ 親しい仲間 あんしん招集マッチ開設' : '⚡ 1촌 안심 번개방 개설'}</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCreate1ChonModal(false)}
                className="text-stone-300 hover:text-white p-1 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreate1ChonLightningSubmit} className="p-4 space-y-3.5 text-stone-800 max-h-[82vh] overflow-y-auto">
              <div className="p-3 bg-emerald-50 rounded-2xl border border-emerald-200 text-xs text-emerald-900 font-medium leading-relaxed">
                {isJapanese ? (
                  <>💡 <strong>親しい仲間専用招集マッチ案内</strong>: 不特定多数ではなく登録された仲間だけに通知が届き、各仲間が<strong>[承認する ✋]</strong>を押すことで最終参加確定となります。</>
                ) : (
                  <>💡 <strong>1촌 전용 번개 안내</strong>: 불특정 다수가 아닌 내 1촌 동반자들에게만 번개가 전달되며, 각 1촌이 <strong>[수락하기 ✋]</strong>를 눌러야만 최종 참가 확정됩니다.</>
                )}
              </div>

              {/* 구장 선택 */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-extrabold text-stone-800">{isJapanese ? '招集マッチコース選択 *' : '번개 라운드 구장 선택 *'}</label>
                  <button
                    type="button"
                    onClick={() => {
                      setCourseSearchTarget('1CHON');
                      setCourseSearchTerm('');
                      setCourseRegionFilter('전체');
                      setShowCourseSearchModal(true);
                    }}
                    className="text-emerald-700 hover:text-emerald-900 text-xs font-black flex items-center gap-1 cursor-pointer"
                  >
                    <Search className="w-3.5 h-3.5" />
                    <span>{isJapanese ? '全国コース検索' : '전국 구장 검색'}</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCourseSearchTarget('1CHON');
                    setCourseSearchTerm('');
                    setCourseRegionFilter('전체');
                    setShowCourseSearchModal(true);
                  }}
                  className="w-full p-2.5 bg-stone-50 hover:bg-emerald-50/50 border border-stone-300 rounded-xl flex items-center justify-between text-xs font-bold text-stone-800 transition cursor-pointer text-left"
                >
                  {(() => {
                    const dual = getCourseDualName(ltnSelectedCourse, isJapanese);
                    const displayRegion = isJapanese
                      ? (ltnSelectedCourse.regionJa || ltnSelectedCourse.region)
                      : (ltnSelectedCourse.regionKo || ltnSelectedCourse.region);
                    return (
                      <>
                        <span className="flex items-center gap-1.5 min-w-0 pr-2">
                          <MapPin className="w-4 h-4 text-emerald-700 shrink-0" />
                          <span className="truncate font-black flex items-center gap-1.5">
                            {dual.flag && <span>{dual.flag}</span>}
                            <span>{dual.primary}</span>
                            {dual.showSecondary && dual.secondary && (
                              <span className="text-[11px] text-emerald-700 font-bold ml-1">{dual.secondary}</span>
                            )}
                          </span>
                        </span>
                        <span className="text-stone-500 shrink-0 text-[11px] ml-auto">
                          {displayRegion} · {isJapanese ? `${ltnSelectedCourse.totalHoles}ホール ▾` : `${ltnSelectedCourse.totalHoles}홀 ▾`}
                        </span>
                      </>
                    );
                  })()}
                </button>
              </div>

              {/* 일시 선택 */}
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-xs font-extrabold text-stone-800">{isJapanese ? '日付選択' : '일자 선택'}</label>
                  <select
                    value={ltnDateStr}
                    onChange={(e) => setLtnDateStr(e.target.value)}
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl text-xs font-bold focus:outline-none focus:border-emerald-600"
                  >
                    <option value="오늘">{isJapanese ? '今日' : '오늘'}</option>
                    <option value="내일">{isJapanese ? '明日' : '내일'}</option>
                    <option value="이번 주 토요일">{isJapanese ? '今週土曜日' : '이번 주 토요일'}</option>
                    <option value="이번 주 일요일">{isJapanese ? '今週日曜日' : '이번 주 일요일'}</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-extrabold text-stone-800">{isJapanese ? 'ティーオフ時間' : '티오프 시간'}</label>
                  <select
                    value={ltnTimeStr}
                    onChange={(e) => setLtnTimeStr(e.target.value)}
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl text-xs font-bold focus:outline-none focus:border-emerald-600 cursor-pointer"
                  >
                    {TEE_TIME_OPTIONS.map((time) => (
                      <option key={time} value={time}>
                        {formatTeeTimeLabel(time, isJapanese)}
                      </option>
                    ))}
                    {!TEE_TIME_OPTIONS.includes(ltnTimeStr) && (
                      <option value={ltnTimeStr}>
                        {formatTeeTimeLabel(ltnTimeStr, isJapanese)}
                      </option>
                    )}
                  </select>
                </div>
              </div>

              {/* 번개 구분 2가지 선택 (4인 번개 vs 4인 이상 무제한 번개) */}
              <div className="space-y-1.5">
                <label className="text-xs font-extrabold text-stone-800">{isJapanese ? '招集マッチ方式選択 (2種類) *' : '번개 방식 선택 (2가지) *'}</label>
                <div className="grid grid-cols-2 gap-2">
                  {/* [대표님 지시] 무조건 인원수 제한 없음(무제한)이 먼저 체크되고 기본 추천 */}
                  <button
                    type="button"
                    onClick={() => setLtnLightningScope('MULTI_OPEN')}
                    className={`p-3 rounded-2xl border-2 text-left transition cursor-pointer ${
                      ltnLightningScope === 'MULTI_OPEN'
                        ? 'bg-emerald-50 border-emerald-600 ring-2 ring-emerald-300 shadow-xs'
                        : 'bg-stone-50 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-black text-xs text-stone-900">{isJapanese ? '👥 人数制限なし' : '👥 인원 수 제한 없음'}</span>
                      <span className="bg-amber-500 text-stone-950 text-[9px] font-black px-1.5 py-0.2 rounded-full">
                        {isJapanese ? '基本おすすめ' : '기본 추천'}
                      </span>
                    </div>
                    <div className="text-[11px] text-stone-500 font-medium mt-1 leading-snug">
                      {isJapanese ? (
                        <>5人、10人、20人 自由参加<br /><strong className="text-emerald-800 font-bold">10人集まれば3組自動編成！</strong></>
                      ) : (
                        <>5인, 10인, 20인 자유 참가<br /><strong className="text-emerald-800 font-bold">10명 오면 3개 조 자동 편성!</strong></>
                      )}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setLtnLightningScope('FOUR_PLAYERS')}
                    className={`p-3 rounded-2xl border-2 text-left transition cursor-pointer ${
                      ltnLightningScope === 'FOUR_PLAYERS'
                        ? 'bg-emerald-50 border-emerald-600 ring-2 ring-emerald-300 shadow-xs'
                        : 'bg-stone-50 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-black text-xs text-stone-900">{isJapanese ? '⛳ 4人ラウンド' : '⛳ 4명 라운드'}</span>
                      <span className="bg-stone-200 text-stone-700 text-[9px] font-black px-1.5 py-0.2 rounded-full">
                        {isJapanese ? '単一4人' : '단일 4인'}
                      </span>
                    </div>
                    <div className="text-[11px] text-stone-500 font-medium mt-1 leading-snug">
                      {isJapanese ? (
                        <>最大4人締切 (1組)<br /><strong className="text-stone-700 font-bold">2人集まれば即時スタート！</strong></>
                      ) : (
                        <>최대 4인 마감 (1개 조)<br /><strong className="text-stone-700 font-bold">2명만 모여도 즉시 출발!</strong></>
                      )}
                    </div>
                  </button>
                </div>
                <div className="p-2.5 bg-emerald-50 rounded-xl border border-emerald-200 text-[11px] text-emerald-900 font-medium leading-relaxed">
                  {isJapanese ? (
                    ltnLightningScope === 'MULTI_OPEN' ? (
                      <span>💡 <strong>人数制限なし (基本おすすめ)</strong>: 5人でも10人でも人数制限なく自由に参加でき、2人以上集まればいつでもルームリーダーが組別スコアボードラウンドを開始できます。(10人集まれば3チームに自動分割！)</span>
                    ) : (
                      <span>💡 <strong>4人招集マッチ</strong>: ちょうど1組(4人)のみ募集し、4人に満たなくても<strong>2人承認すればルームリーダーが即座にラウンドを開始</strong>できます。</span>
                    )
                  ) : (
                    ltnLightningScope === 'MULTI_OPEN' ? (
                      <span>💡 <strong>인원 수 제한 없음 (기본 추천)</strong>: 5명이든, 10명이든 인원 제한 없이 자유롭게 참가할 수 있으며, 2인 이상 모이면 언제든 방장이 조별 전광판 라운드를 시작할 수 있습니다. (10명 모이면 3팀으로 자동 분할!)</span>
                    ) : (
                      <span>💡 <strong>4인 번개</strong>: 딱 1개 조(4인)만 모집하며, 4인이 안 되어도 <strong>두 명만 수락하면 방장이 즉시 라운드를 시작</strong>할 수 있습니다.</span>
                    )
                  )}
                </div>
              </div>

              {/* 내 1촌 명단 선택 (온라인 초대) + 오프라인 동반자 직접 추가 */}
              <div className="space-y-2 bg-stone-50 p-3 rounded-2xl border border-stone-200">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black text-stone-900">
                    {isJapanese ? `💚 マイ仲間リスト (${companions.length}名)` : `💚 내 1촌 명단 (${companions.length}명) — 온라인 초대`}
                  </label>
                  <span className="text-[10px] text-stone-500">{isJapanese ? '未選択時は全員に送信' : '미선택 시 전체 1촌 발송'}</span>
                </div>
                {companions.length === 0 ? (
                  <p className="text-[11px] text-stone-500 font-medium">아직 등록된 1촌이 없습니다. 아래 오프라인 동반자를 직접 추가해 보세요.</p>
                ) : (
                  <div className="grid grid-cols-2 gap-1.5 max-h-36 overflow-y-auto">
                    {companions.map((c) => {
                      const isSelected = ltnInvited1Chons.includes(c.companionName);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            if (isSelected) {
                              setLtnInvited1Chons(ltnInvited1Chons.filter((n) => n !== c.companionName));
                            } else {
                              setLtnInvited1Chons([...ltnInvited1Chons, c.companionName]);
                            }
                          }}
                          className={`px-2.5 py-2 rounded-xl text-xs font-black border text-left transition cursor-pointer flex items-center justify-between ${
                            isSelected
                              ? 'bg-emerald-700 text-white border-emerald-800 shadow-2xs'
                              : 'bg-white text-stone-800 border-stone-200 hover:border-emerald-400'
                          }`}
                        >
                          <span className="truncate">{c.companionName}</span>
                          <span className="text-[10px] shrink-0">{isSelected ? '✓' : '+'}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* 오프라인 동반자 바로 추가 */}
                <div className="pt-2 border-t border-stone-200 space-y-1.5">
                  <label className="text-[11px] font-black text-indigo-900 block">
                    ✏️ 오프라인 동반자 바로 합류 (선택)
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={ltnOfflineGuestInput}
                      onChange={(e) => setLtnOfflineGuestInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && ltnOfflineGuestInput.trim()) {
                          e.preventDefault();
                          const nm = ltnOfflineGuestInput.trim();
                          if (!ltnOfflineGuests.includes(nm)) setLtnOfflineGuests([...ltnOfflineGuests, nm]);
                          setLtnOfflineGuestInput('');
                        }
                      }}
                      placeholder="현장에서 함께 치는 분 이름"
                      className="flex-1 px-2.5 py-1.5 bg-white border border-indigo-300 rounded-xl text-xs font-bold text-stone-900"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const nm = ltnOfflineGuestInput.trim();
                        if (!nm) return;
                        if (!ltnOfflineGuests.includes(nm)) setLtnOfflineGuests([...ltnOfflineGuests, nm]);
                        setLtnOfflineGuestInput('');
                      }}
                      className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs rounded-xl cursor-pointer shrink-0"
                    >
                      + 추가
                    </button>
                  </div>
                  {ltnOfflineGuests.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {ltnOfflineGuests.map((g) => (
                        <span
                          key={g}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-indigo-100 text-indigo-900 text-[11px] font-black"
                        >
                          <span>{g}</span>
                          <button
                            type="button"
                            onClick={() => setLtnOfflineGuests(ltnOfflineGuests.filter((x) => x !== g))}
                            className="text-rose-600 cursor-pointer"
                          >
                            ✕
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* 번개 안내 메시지 */}
              <div className="space-y-1">
                <label className="text-xs font-extrabold text-stone-800">{isJapanese ? '仲間への一言メッセージ' : '동반자 초대 한마디'}</label>
                <input
                  type="text"
                  value={ltnNotes}
                  onChange={(e) => setLtnNotes(e.target.value)}
                  placeholder={isJapanese ? '例: 午後涼しい時に18ホール楽しく回りましょう！' : '예: 오후 선선할 때 18홀 편하게 도실 1촌 수락해주세요!'}
                  className="w-full px-3 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-xs font-bold focus:outline-none focus:border-emerald-600"
                />
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  className="w-full min-h-[50px] bg-gradient-to-r from-emerald-600 to-emerald-800 hover:from-emerald-500 hover:to-emerald-700 text-white font-black text-sm rounded-2xl shadow-md transition active:scale-98 flex items-center justify-center gap-2 cursor-pointer border border-emerald-600"
                >
                  <Zap className="w-4 h-4 text-amber-300 fill-amber-300" />
                  <span>{isJapanese ? '⚡ 仲間招集マッチオープン (承認受付開始)' : '⚡ 1촌 번개방 오픈하기 (수락 대기 시작)'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 10: 클럽원 전용 번개 개설 모달 */}
      {/* ========================================================================= */}
      {showCreateClubFlashModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl border border-stone-200 overflow-hidden">
            <div className="bg-gradient-to-r from-amber-600 to-amber-700 text-stone-950 p-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-stone-950" />
                <h3 className="font-extrabold text-base">{isJapanese ? '⚡ クラブ会員専用 招集マッチ開設' : '⚡ 클럽원 전용 번개 개설'}</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateClubFlashModal(false)}
                className="text-stone-800 hover:text-black p-1 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateClubFlashSubmit} className="p-4 space-y-3.5 text-stone-800 max-h-[82vh] overflow-y-auto">
              {/* 클럽 선택 */}
              <div className="space-y-1">
                <label className="text-xs font-extrabold text-stone-800">{isJapanese ? '対象クラブ' : '대상 클럽'}</label>
                <select
                  value={selectedFlashClubId}
                  onChange={(e) => {
                    setSelectedFlashClubId(e.target.value);
                    const c = clubs.find((x) => x.id === e.target.value);
                    if (c && c.homeCourseId) setClubFlashCourseId(c.homeCourseId);
                  }}
                  className="w-full px-3 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-xs font-bold focus:outline-none focus:border-amber-600"
                >
                  {myClubs.map((c) => (
                    <option key={c.id} value={c.id}>
                      🏛️ {c.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* 번개 제목 */}
              <div className="space-y-1">
                <label className="text-xs font-extrabold text-stone-800">{isJapanese ? '募集タイトル *' : '번개 모집 제목 *'}</label>
                <input
                  type="text"
                  value={clubFlashTitle}
                  onChange={(e) => setClubFlashTitle(e.target.value)}
                  placeholder={isJapanese ? '例: 今日14:00 2名急募！' : '예: 오늘 14:00 2명 급구!'}
                  className="w-full px-3 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-xs font-bold focus:outline-none focus:border-amber-600"
                  required
                />
              </div>

              {/* 구장 선택 */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-extrabold text-stone-800">{isJapanese ? '招集マッチコース選択 *' : '번개 라운드 구장 선택 *'}</label>
                  <button
                    type="button"
                    onClick={() => {
                      setCourseSearchTarget('CLUB_FLASH');
                      setCourseSearchTerm('');
                      setCourseRegionFilter('전체');
                      setShowCourseSearchModal(true);
                    }}
                    className="text-amber-700 hover:text-amber-900 text-xs font-black flex items-center gap-1 cursor-pointer"
                  >
                    <Search className="w-3.5 h-3.5" />
                    <span>{isJapanese ? '全国コース検索' : '전국 구장 검색'}</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCourseSearchTarget('CLUB_FLASH');
                    setCourseSearchTerm('');
                    setCourseRegionFilter('전체');
                    setShowCourseSearchModal(true);
                  }}
                  className="w-full p-2.5 bg-stone-50 hover:bg-amber-50/50 border border-stone-300 rounded-xl flex items-center justify-between text-xs font-bold text-stone-800 transition cursor-pointer text-left"
                >
                  {(() => {
                    const dual = getCourseDualName(clubFlashSelectedCourse, isJapanese);
                    const displayRegion = isJapanese
                      ? (clubFlashSelectedCourse.regionJa || clubFlashSelectedCourse.region)
                      : (clubFlashSelectedCourse.regionKo || clubFlashSelectedCourse.region);
                    return (
                      <>
                        <span className="flex items-center gap-1.5 min-w-0 pr-2">
                          <MapPin className="w-4 h-4 text-amber-700 shrink-0" />
                          <span className="truncate font-black flex items-center gap-1.5">
                            {dual.flag && <span>{dual.flag}</span>}
                            <span>{dual.primary}</span>
                            {dual.showSecondary && dual.secondary && (
                              <span className="text-[11px] text-amber-800 font-bold ml-1">{dual.secondary}</span>
                            )}
                          </span>
                        </span>
                        <span className="text-stone-500 shrink-0 text-[11px] ml-auto">
                          {displayRegion} · {isJapanese ? `${clubFlashSelectedCourse.totalHoles}ホール ▾` : `${clubFlashSelectedCourse.totalHoles}홀 ▾`}
                        </span>
                      </>
                    );
                  })()}
                </button>
              </div>

              {/* 일시 */}
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-xs font-extrabold text-stone-800">{isJapanese ? '日付' : '일자'}</label>
                  <select
                    value={clubFlashDate}
                    onChange={(e) => setClubFlashDate(e.target.value)}
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl text-xs font-bold"
                  >
                    <option value="오늘">{isJapanese ? '今日' : '오늘'}</option>
                    <option value="내일">{isJapanese ? '明日' : '내일'}</option>
                    <option value="이번 주 토요일">{isJapanese ? '今週土曜日' : '이번 주 토요일'}</option>
                    <option value="이번 주 일요일">{isJapanese ? '今週日曜日' : '이번 주 일요일'}</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-extrabold text-stone-800">{isJapanese ? '時間' : '시간'}</label>
                  <select
                    value={clubFlashTime}
                    onChange={(e) => setClubFlashTime(e.target.value)}
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl text-xs font-bold cursor-pointer"
                  >
                    {TEE_TIME_OPTIONS.map((time) => (
                      <option key={time} value={time}>
                        {formatTeeTimeLabel(time, isJapanese)}
                      </option>
                    ))}
                    {!TEE_TIME_OPTIONS.includes(clubFlashTime) && (
                      <option value={clubFlashTime}>
                        {formatTeeTimeLabel(clubFlashTime, isJapanese)}
                      </option>
                    )}
                  </select>
                </div>
              </div>

              {/* 모집 자동 마감 기한 설정 */}
              <div className="space-y-1">
                <label className="text-xs font-extrabold text-stone-800">
                  {isJapanese ? '⏰ 自動締切設定（過ぎると自動キャンセル）' : '⏰ 모집 자동 마감 기한 (지나면 자동 취소)'}
                </label>
                <select
                  data-testid="select-club-flash-expire-policy"
                  value={clubFlashExpirePolicy}
                  onChange={(e) => setClubFlashExpirePolicy(e.target.value as any)}
                  className="w-full px-3 py-2 bg-amber-50/70 border border-amber-300 rounded-xl text-xs font-bold text-stone-900 cursor-pointer"
                >
                  <option value="24H">
                    {isJapanese ? '24時間（1日）後に自動終了（基本）' : '하루(24시간) 지나면 자동 취소 (기본)'}
                  </option>
                  <option value="TEE_PLUS_2H">
                    {isJapanese ? '開始時刻から2時間後に自動終了' : '티오프 시간 +2시간 후 자동 마감'}
                  </option>
                  <option value="TODAY_END">
                    {isJapanese ? '当日夜12時に自動終了' : '당일 밤 12시(자정) 자동 마감'}
                  </option>
                  <option value="48H">
                    {isJapanese ? '48時間（2日）後に自動終了' : '2일(48시간) 후 자동 마감'}
                  </option>
                </select>
              </div>

              {/* 클럽 번개 구분 2가지 선택 (4인 번개 vs 4인 이상 무제한 번개) */}
              <div className="space-y-1.5">
                <label className="text-xs font-extrabold text-stone-800">{isJapanese ? 'クラブ招集マッチ方式選択 (2種類) *' : '클럽 번개 방식 선택 (2가지) *'}</label>
                <div className="grid grid-cols-2 gap-2">
                  {/* [대표님 지시] 무조건 인원수 제한 없음(무제한)이 먼저 체크되고 기본 추천 */}
                  <button
                    type="button"
                    onClick={() => setClubFlashLightningScope('MULTI_OPEN')}
                    className={`p-3 rounded-2xl border-2 text-left transition cursor-pointer ${
                      clubFlashLightningScope === 'MULTI_OPEN'
                        ? 'bg-amber-50 border-amber-600 ring-2 ring-amber-300 shadow-xs'
                        : 'bg-stone-50 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-black text-xs text-stone-900">{isJapanese ? '👥 人数制限なし' : '👥 인원 수 제한 없음'}</span>
                      <span className="bg-amber-500 text-stone-950 text-[9px] font-black px-1.5 py-0.2 rounded-full">
                        {isJapanese ? '基本おすすめ' : '기본 추천'}
                      </span>
                    </div>
                    <div className="text-[11px] text-stone-500 font-medium mt-1 leading-snug">
                      {isJapanese ? (
                        <>5人、10人、20人 自由参加<br /><strong className="text-amber-900 font-bold">10人来れば3組自動編成！</strong></>
                      ) : (
                        <>5인, 10인, 20인 자유 참가<br /><strong className="text-amber-900 font-bold">10명 오면 3개 조 자동 편성!</strong></>
                      )}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setClubFlashLightningScope('FOUR_PLAYERS')}
                    className={`p-3 rounded-2xl border-2 text-left transition cursor-pointer ${
                      clubFlashLightningScope === 'FOUR_PLAYERS'
                        ? 'bg-amber-50 border-amber-600 ring-2 ring-amber-300 shadow-xs'
                        : 'bg-stone-50 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-black text-xs text-stone-900">{isJapanese ? '⛳ 4人ラウンド' : '⛳ 4명 라운드'}</span>
                      <span className="bg-stone-200 text-stone-700 text-[9px] font-black px-1.5 py-0.2 rounded-full">
                        {isJapanese ? '単一4人' : '단일 4인'}
                      </span>
                    </div>
                    <div className="text-[11px] text-stone-500 font-medium mt-1 leading-snug">
                      {isJapanese ? (
                        <>最大4人締切 (1組)<br /><strong className="text-stone-700 font-bold">2人集まれば即時スタート！</strong></>
                      ) : (
                        <>최대 4인 마감 (1개 조)<br /><strong className="text-stone-700 font-bold">2명만 모여도 즉시 출발!</strong></>
                      )}
                    </div>
                  </button>
                </div>
                <div className="p-2.5 bg-amber-50 rounded-xl border border-amber-200 text-[11px] text-amber-950 font-medium leading-relaxed">
                  {isJapanese ? (
                    clubFlashLightningScope === 'MULTI_OPEN' ? (
                      <span>💡 <strong>人数制限なし (基本おすすめ)</strong>: 5人でも10人でも20人でも制限なく会員が参加でき、集まった人数に合わせて2〜5組に自動編成されて電光掲示板ルームが始まります。(10人集まれば3チームに自動分割！)</span>
                    ) : (
                      <span>💡 <strong>4人招集マッチ</strong>: ちょうど1組(4人)のみ募集し、4人に満たなくても<strong>2人集まれば主催者が即座にラウンドを開始</strong>できます。</span>
                    )
                  ) : (
                    clubFlashLightningScope === 'MULTI_OPEN' ? (
                      <span>💡 <strong>인원 수 제한 없음 (기본 추천)</strong>: 5명이든, 10명이든, 20명이든 인원 제한 없이 회원이 참가하며, 모인 인원에 맞춰 2~5개 조로 자동 편성되어 전광판 룸이 시작됩니다. (10명 모이면 3팀으로 자동 분할!)</span>
                    ) : (
                      <span>💡 <strong>4인 번개</strong>: 딱 1개 조(4인)만 모집하며, 4인이 안 되어도 <strong>두 명만 모이면 번개 친 사람(방장)이 즉시 라운드를 시작</strong>할 수 있습니다.</span>
                    )
                  )}
                </div>
              </div>

              {/* 안내글 */}
              <div className="space-y-1">
                <label className="text-xs font-extrabold text-stone-800">{isJapanese ? 'クラブ会員案内メッセージ' : '클럽원 안내 메시지'}</label>
                <input
                  type="text"
                  value={clubFlashNotes}
                  onChange={(e) => setClubFlashNotes(e.target.value)}
                  placeholder={isJapanese ? '例: クラブ正会員のマナーラウンド 一緒に楽しみましょう！' : '예: 클럽 정회원 매너 라운드 함께해요!'}
                  className="w-full px-3 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-xs font-bold focus:outline-none focus:border-amber-600"
                />
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  className="w-full min-h-[50px] bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 text-stone-950 font-black text-sm rounded-2xl shadow-md transition active:scale-98 flex items-center justify-center gap-2 cursor-pointer border border-amber-500"
                >
                  <Zap className="w-4 h-4 text-stone-950 fill-stone-950" />
                  <span>{isJapanese ? '⚡ クラブ専用 招集マッチ登録' : '⚡ 클럽 전용 번개 모집 등록'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 번개 조 편성 미리보기 & 현장 자리 맞바꾸기(Swap) 모달 */}
      {previewRoom && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-4 sm:p-6 shadow-2xl space-y-4 max-h-[92vh] flex flex-col border border-stone-200 animate-fadeIn">
            {/* 상단 타이틀 & 닫기 */}
            <div className="flex items-center justify-between pb-3 border-b border-stone-200">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-amber-500 text-stone-950 flex items-center justify-center font-black shadow-sm shrink-0">
                  <Sparkles className="w-5 h-5 text-stone-950 fill-stone-950" />
                </div>
                <div>
                  <h3 className="font-black text-base sm:text-lg text-stone-900 flex items-center gap-1.5 flex-wrap">
                    <span>{isJapanese ? '招集マッチ 組編成＆席の入れ替え' : '번개 조 편성 & 자리 맞바꾸기'}</span>
                    <span className="bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-black px-2 py-0.5 rounded-full">
                      {isJapanese
                        ? `計 ${previewRoom.groups.length}組 (${previewRoom.groups.reduce((s, g) => s + g.players.length, 0)}人)`
                        : `총 ${previewRoom.groups.length}개 조 (${previewRoom.groups.reduce((s, g) => s + g.players.length, 0)}명)`}
                    </span>
                  </h3>
                  <p className="text-xs text-stone-500 font-semibold mt-0.5">
                    📍 {previewRoom.courseName} · {isJapanese ? '総括リーダー:' : '총괄 방장:'} <strong className="text-stone-900">{previewRoom.hostName}</strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPreviewRoom(null);
                  setSelectedSwapPlayer(null);
                }}
                className="p-2 text-stone-400 hover:text-stone-700 rounded-full hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* 안내 배너: 방장 1조 조장 고정 + 맞바꾸기 가이드 */}
            <div className="space-y-2 bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200 rounded-2xl p-3 text-xs leading-relaxed">
              <div className="flex items-center gap-2 font-bold text-amber-950">
                <span className="bg-amber-500 text-stone-950 px-1.5 py-0.5 rounded text-[10px] font-black">
                  {isJapanese ? '案内' : '안내'}
                </span>
                <span>
                  {isJapanese ? (
                    <>👑 招集マッチ総括リーダー(<strong>{previewRoom.hostName}</strong>)は<strong>1組1番(1組リーダー)</strong>として固定配置されました。</>
                  ) : (
                    <>👑 번개 총괄 방장(<strong>{previewRoom.hostName}</strong>)은 <strong>1조 1번(1조 조장)</strong>으로 고정 배치되었습니다.</>
                  )}
                </span>
              </div>
              <div className="flex items-start gap-2 text-stone-700 text-[11px] pt-1 border-t border-amber-200/60">
                <ArrowLeftRight className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span>
                  <strong>{isJapanese ? '現場組員入れ替え(Swap)' : '현장 조원 맞바꾸기(Swap)'}</strong>: {isJapanese ? '選手をタップした後、別の選手をタップすると2人の組が即座に入れ替わります。' : '선수를 누른 후 다른 선수를 누르면 두 사람의 조가 즉시 맞바뀝니다.'}
                  {selectedSwapPlayer && (
                    <span className="text-amber-900 font-black ml-1 bg-amber-200/80 px-1.5 py-0.5 rounded">
                      {isJapanese
                        ? `👉 現在 '${selectedSwapPlayer.playerName}' 選択中 - 入れ替える選手をタップしてください！`
                        : `👉 현재 '${selectedSwapPlayer.playerName}' 선택됨 - 맞바꿀 선수를 터치하세요!`}
                    </span>
                  )}
                </span>
              </div>
            </div>

            {/* 카톡 / 밴드 단톡방 공유 복사 바 */}
            {isJapanese ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSharePreviewRoomKakao}
                  className="w-full min-h-[46px] bg-[#06C755] hover:bg-[#05b34c] text-white border border-[#05b34c] font-black text-xs sm:text-sm rounded-xl transition flex items-center justify-center gap-2 shadow-xs cursor-pointer active:scale-98"
                >
                  <Share2 className="w-4 h-4 text-white" />
                  <span>📋 全組編成 LINE告知文を送る</span>
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSharePreviewRoomKakao}
                  className="w-full min-h-[46px] bg-[#FEE500] hover:bg-[#FDD835] text-[#191919] border border-[#E6CF00] font-black text-xs sm:text-sm rounded-xl transition flex items-center justify-center gap-2 shadow-xs cursor-pointer active:scale-98"
                >
                  <Share2 className="w-4 h-4 text-[#191919]" />
                  <span>📋 전체 조 편성 카톡 공지 복사</span>
                </button>
              </div>
            )}

            {/* 조 목록 스크롤 영역 */}
            <div className="flex-1 overflow-y-auto space-y-3 pr-1 max-h-[46vh]">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {previewRoom.groups.map((group, gIdx) => (
                  <div
                    key={group.groupNumber}
                    className="bg-stone-50 border border-stone-200 rounded-2xl p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between border-b border-stone-200/70 pb-1.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-black text-xs text-stone-900">{group.name}</span>
                        <span className="text-[10px] bg-red-600 text-white font-black px-2 py-0.5 rounded-md shadow-2xs flex items-center gap-1">
                          <span>🚩</span>
                          <span>
                            {ClubStorage.getGroupStartHole(gIdx, previewRoom.selectedCourseLetters, group.startCourseLetter)} {isJapanese ? 'ティーショット出発' : '티샷 출발'}
                          </span>
                        </span>
                      </div>
                      <span className="text-[11px] font-black text-stone-500">
                        {isJapanese ? `${group.players.length}人割当` : `${group.players.length}명 배정`}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      {group.players.map((player, pIdx) => {
                        const isSelected =
                          selectedSwapPlayer?.groupIndex === gIdx &&
                          selectedSwapPlayer?.playerIndex === pIdx;
                        const isHostPlayer = player.name === previewRoom.hostName;

                        return (
                          <button
                            key={player.id || `${gIdx}_${pIdx}`}
                            type="button"
                            onClick={() => handlePlayerSwapClick(gIdx, pIdx)}
                            className={`w-full text-left px-2.5 py-2 rounded-xl text-xs flex items-center justify-between transition cursor-pointer ${
                              isSelected
                                ? 'bg-amber-100 border-2 border-amber-500 font-black text-stone-950 shadow-sm scale-102 ring-2 ring-amber-300'
                                : 'bg-white border border-stone-200 hover:border-amber-300 hover:bg-amber-50/50 text-stone-800'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="w-5 h-5 rounded-full bg-stone-100 text-stone-600 text-[10px] font-bold flex items-center justify-center shrink-0">
                                {pIdx + 1}
                              </span>
                              <span className="font-bold text-xs truncate">{player.name}</span>
                              {player.isLeader && (
                                <span className="bg-amber-500 text-stone-950 text-[9px] font-black px-1.5 py-0.2 rounded shrink-0">
                                  {isJapanese ? '👑 リーダー' : '👑 조장'}
                                </span>
                              )}
                              {isHostPlayer && (
                                <span className="bg-stone-900 text-amber-300 text-[9px] font-black px-1.5 py-0.2 rounded shrink-0">
                                  {isJapanese ? '⭐ 主催' : '⭐ 방장'}
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-stone-400 font-bold shrink-0">
                              {isSelected
                                ? (isJapanese ? '選択中 (タップで解除)' : '선택됨 (터치해 취소)')
                                : (isJapanese ? 'タップで入れ替え' : '터치해 맞바꾸기')}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* 하단 확정 버튼 영역 */}
            <div className="pt-2 border-t border-stone-200 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setPreviewRoom(null);
                  setSelectedSwapPlayer(null);
                }}
                className="w-1/3 min-h-[50px] bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-xs sm:text-sm rounded-2xl transition cursor-pointer border border-stone-300"
              >
                {isJapanese ? '閉じる / 募集維持' : '닫기 / 모집 유지'}
              </button>
              <button
                type="button"
                onClick={handleConfirmAndStartRound}
                className="w-2/3 min-h-[50px] bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-sm rounded-2xl shadow-lg transition active:scale-98 flex items-center justify-center gap-2 cursor-pointer border border-emerald-500"
              >
                <Play className="w-5 h-5 text-white fill-white" />
                <span>{isJapanese ? '🚀 組編成確定＆電光掲示板スタート！' : '🚀 조 편성 확정 & 전광판 시작!'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 🏆 대회 개설 완료 축하 및 회원 안내 / 관리실 입장 모달 (대표님 요청 표준) */}
      {/* ========================================================================= */}
      {createdSuccessRoom && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 animate-fadeIn">
          <div className="bg-white rounded-3xl w-full max-w-lg shadow-2xl border border-stone-200 overflow-hidden max-h-[92vh] flex flex-col">
            {/* 상단 축하 헤더 */}
            <div className="bg-gradient-to-r from-purple-800 via-indigo-900 to-stone-900 text-white p-5 shrink-0 relative">
              <button
                type="button"
                onClick={() => setCreatedSuccessRoom(null)}
                className="absolute top-4 right-4 text-stone-300 hover:text-white p-1 rounded-lg cursor-pointer transition"
              >
                <X className="w-5 h-5" />
              </button>
              <div className="flex items-center gap-2">
                <span className="bg-yellow-400 text-stone-950 text-[10px] font-black px-2.5 py-0.5 rounded-full uppercase tracking-wider flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-stone-950" />
                  <span>{isJapanese ? '開設完了' : '개설 완료'}</span>
                </span>
                <span className="text-xs text-purple-200 font-bold">{isJapanese ? '幹事管制センター' : '총무 관제 센터'}</span>
              </div>
              <h3 className="font-black text-lg sm:text-xl leading-tight mt-1.5 text-white">
                {isJapanese ? '大会が正常に開設されました！ 🎉' : '대회가 성공적으로 개설되었습니다! 🎉'}
              </h3>
              <p className="text-xs text-purple-200/90 mt-1 font-medium leading-relaxed">
                {isJapanese ? (
                  <>
                    さあ、下の<strong className="text-yellow-300">[ステップ1] LINE招待状</strong>をグループに送信し、{' '}
                    <strong className="text-yellow-300">[ステップ2] 管理室</strong>で参加者確認と組編成を進めてください。
                  </>
                ) : (
                  <>
                    이제 아래 <strong className="text-yellow-300">[1단계] 카톡 초대장</strong>을 단톡방에 전송하고,{' '}
                    <strong className="text-yellow-300">[2단계] 관리실</strong>에서 참가자 및 조 편성을 진행하세요.
                  </>
                )}
              </p>
            </div>

            {/* 본문 콘텐츠 */}
            <div className="p-4 space-y-4 overflow-y-auto">
              {/* 대회 핵심 요약 카드 */}
              <div className="bg-purple-50/70 border border-purple-200 rounded-2xl p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-purple-950 flex items-center gap-1.5">
                    <Trophy className="w-4 h-4 text-amber-500 shrink-0" />
                    <span className="truncate">{createdSuccessRoom.title}</span>
                  </span>
                  <span className="text-[10px] font-black bg-purple-200/80 text-purple-900 px-2 py-0.5 rounded-md shrink-0">
                    {createdSuccessRoom.recruitPolicy === 'OPEN_ALL' || !createdSuccessRoom.targetTotalPlayers
                      ? (isJapanese ? '定員無制限 自由募集' : '정원 무제한 자유 모집')
                      : (isJapanese
                          ? `先着定員 ${createdSuccessRoom.targetTotalPlayers}名`
                          : `선착순 정원 ${createdSuccessRoom.targetTotalPlayers}명`)}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs pt-1 border-t border-purple-200/60">
                  <div className="flex items-center gap-1 text-stone-700 font-bold">
                    <MapPin className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <span className="truncate">{createdSuccessRoom.courseName} ({createdSuccessRoom.totalHoles}{isJapanese ? 'ホール' : '홀'})</span>
                  </div>
                  <div className="flex items-center gap-1 text-stone-700 font-bold">
                    <Coins className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>
                      {createdSuccessRoom.entryFee
                        ? `${createdSuccessRoom.entryFee.toLocaleString()}${isJapanese ? '円' : '원'}`
                        : (isJapanese ? '参加費無料' : '참가비 무료')}
                    </span>
                  </div>
                </div>
                {createdSuccessRoom.bankAccount && (
                  <div className="bg-white/90 p-2 rounded-xl border border-purple-100 text-[11px] text-stone-600 font-bold">
                    {isJapanese ? '🏦 振込口座:' : '🏦 입금 계좌:'} <span className="text-stone-900 font-black">{createdSuccessRoom.bankAccount}</span>
                  </div>
                )}
              </div>

              {/* [동선 1단계] 카카오톡 단톡방에 초대장 보내기 */}
              <div className="bg-stone-50 border border-stone-200 rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-stone-900 flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-full bg-amber-400 text-stone-950 text-xs font-black flex items-center justify-center">
                      1
                    </span>
                    <span>{isJapanese ? '会員にお知らせ (LINEグループ)' : '회원들에게 알리기 (카카오톡 단톡방)'}</span>
                  </span>
                  <span className="text-[10px] text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded-full">
                    {isJapanese ? 'ワンタッチコピー' : '원터치 복사'}
                  </span>
                </div>
                <p className="text-[11px] text-stone-500 font-medium leading-relaxed">
                  {isJapanese
                    ? '下の黄色いボタンを押すと、グループ用告知文と参加申込リンクがコピーされます。LINEグループにそのままペーストしてください！'
                    : '아래 노란색 버튼을 누르면 단톡방용 공지문과 참가 신청 링크가 복사됩니다. 카톡 단톡방에 붙여넣기 하세요!'}
                </p>

                {/* 카카오톡 복사 대형 버튼 (Senior Touch) */}
                <button
                  type="button"
                  onClick={handleCopySuccessInvite}
                  className="w-full min-h-[50px] bg-[#FEE500] hover:bg-[#FDD835] active:scale-98 text-[#191919] font-black text-sm rounded-2xl shadow-sm transition flex items-center justify-center gap-2 cursor-pointer border border-[#E6CF00]"
                >
                  {copiedSuccessInvite ? (
                    <>
                      <CheckCircle2 className="w-5 h-5 text-emerald-700" />
                      <span>{isJapanese ? '✅ コピー完了！ LINEグループにそのままペーストしてください' : '✅ 복사 완료! 카톡 단톡방에 바로 붙여넣기 하세요'}</span>
                    </>
                  ) : (
                    <>
                      <Share2 className="w-5 h-5 text-[#191919]" />
                      <span>{isJapanese ? '📢 LINEグループに招待状を送る (文面コピー)' : '📢 카카오톡 단톡방에 초대장 보내기 (문구 복사)'}</span>
                    </>
                  )}
                </button>

                {/* 초대장 문구 미리보기 상자 */}
                <div className="bg-white rounded-xl p-2.5 border border-stone-200 text-[11px] text-stone-600 font-medium whitespace-pre-wrap max-h-28 overflow-y-auto leading-relaxed">
                  {ClubStorage.generateKakaoShareText(createdSuccessRoom)}
                </div>
              </div>

              {/* [동선 2단계] 대회 관리실 & 조 편성 전광판 바로가기 */}
              <div className="bg-stone-50 border border-stone-200 rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-stone-900 flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-full bg-purple-700 text-white text-xs font-black flex items-center justify-center">
                      2
                    </span>
                    <span>{isJapanese ? '大会管理室＆組編成電光掲示板に入場' : '대회 관리실 & 조 편성 전광판 입장'}</span>
                  </span>
                  <span className="text-[10px] text-purple-700 font-bold bg-purple-50 px-2 py-0.5 rounded-full">
                    {isJapanese ? '幹事専用管理' : '총무 전용 관리'}
                  </span>
                </div>
                <p className="text-[11px] text-stone-500 font-medium leading-relaxed">
                  {isJapanese
                    ? '会員のリアルタイム受付状況、会費入金チェック、ゲスト追加、そして最終組の自動割り振りを進めます。'
                    : '회원들의 실시간 접수 현황, 회비 입금 체크, 게스트 추가, 그리고 최종 30명 8개 조 자동 배정을 진행합니다.'}
                </p>

                {/* 관리실 바로가기 버튼 */}
                <button
                  type="button"
                  onClick={() => {
                    const id = createdSuccessRoom.id;
                    setCreatedSuccessRoom(null);
                    router.push(`/club/${id}`);
                  }}
                  className="w-full min-h-[50px] bg-gradient-to-r from-purple-700 to-indigo-800 hover:from-purple-800 hover:to-indigo-900 active:scale-98 text-white font-black text-sm rounded-2xl shadow-md transition flex items-center justify-center gap-2 cursor-pointer border border-purple-600"
                >
                  <Trophy className="w-5 h-5 text-yellow-300" />
                  <span>{isJapanese ? '📡 大会管理室＆組編成電光掲示板へ移動' : '📡 대회 관리실 & 조 편성 전광판 바로가기'}</span>
                  <ArrowRight className="w-4 h-4 text-purple-200" />
                </button>
              </div>

              {/* 총무 현장 가이드 안내 팁 */}
              <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-3 space-y-1.5 text-xs">
                <div className="font-black text-amber-950 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                  <span>{isJapanese ? '幹事様のための自動化運営ヒント' : '총무님을 위한 자동화 운영 팁'}</span>
                </div>
                <ul className="text-[11px] text-stone-700 space-y-1 list-disc list-inside leading-relaxed font-medium">
                  {isJapanese ? (
                    <>
                      <li><strong>会員申込</strong>: 会員がLINEリンクをタップするかPARKY APPに接続すると、本人の名前で1秒で申込完了し待機リストに登録されます。</li>
                      <li><strong>ゲスト追加</strong>: 管理室で <code>[➕ ゲスト/現場追加]</code> から外部招待客や当日来場者を即座に追加できます。</li>
                      <li><strong>組編成</strong>: 受付締切後、管理室で <code>[🎲 スマート組編成]</code> を押すと最も公平に自動組分けされます。</li>
                    </>
                  ) : (
                    <>
                      <li><strong>회원 신청</strong>: 회원들이 카톡 링크를 누르거나 파키 앱 (PARKY APP)에 접속하면 본인 이름으로 1초 만에 신청되어 대기 명단에 쌓입니다.</li>
                      <li><strong>게스트 추가</strong>: 관리실에서 <code>[➕ 게스트/현장 추가]</code>로 외부 초청자나 현장 방문객을 즉시 명단에 추가할 수 있습니다.</li>
                      <li><strong>조 편성</strong>: 접수 마감 후 관리실에서 <code>[🎲 스마트 조 편성]</code>을 누르면 30명 기준 8개 조(4인 6개 + 3인 2개)로 가장 공정하게 자동 분배됩니다.</li>
                    </>
                  )}
                </ul>
              </div>
            </div>

            {/* 하단 닫기 바 */}
            <div className="p-3 bg-stone-50 border-t border-stone-200 flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setCreatedSuccessRoom(null)}
                className="w-full sm:w-auto px-5 py-2.5 bg-stone-200 hover:bg-stone-300 text-stone-800 font-black rounded-xl text-xs transition cursor-pointer"
              >
                {isJapanese ? '閉じる (大会一覧を見る)' : '닫기 (대회 목록 보기)'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 📸 [대표님 지시] 공고 없이 바로 쓰는 독립형 스코어카드 사진 판독 · 전통 스트로크 등수 계산기 */}
      <ClubQuickScoringModal
        isOpen={Boolean(quickScoringClub)}
        club={quickScoringClub}
        initialChronicle={editingChronicle}
        onClose={() => {
          setQuickScoringClub(null);
          setEditingChronicle(null);
        }}
        onClubUpdated={(updated) => {
          setClubs(ClubStorage.getAllClubs());
          if (managingClub && managingClub.id === updated.id) {
            setManagingClub({ ...updated });
          }
          if (selectedClubDetail && selectedClubDetail.id === updated.id) {
            setSelectedClubDetail({ ...updated });
          }
        }}
        onShowToast={(msg) => showToast(msg)}
      />

      {/* ⚙️ [대표님 지시] 연대기 단일 관리 모달 (수정·사진첨부·회계등록 / 매거진 리포트 / 삭제) */}
      <ClubChronicleManageModal
        isOpen={Boolean(managingChronicleCtx)}
        club={managingChronicleCtx?.club || null}
        chronicle={managingChronicleCtx?.chronicle || null}
        initialTab={managingChronicleCtx?.initialTab || 'EDIT'}
        onClose={() => setManagingChronicleCtx(null)}
        onOpenScoreEditor={(chr) => {
          const targetClub = managingChronicleCtx?.club || managingClub || selectedClubDetail;
          setManagingChronicleCtx(null);
          if (targetClub) {
            setEditingChronicle(chr);
            setQuickScoringClub(targetClub);
          }
        }}
        onClubUpdated={(updated) => {
          setClubs(ClubStorage.getAllClubs());
          if (managingClub && managingClub.id === updated.id) setManagingClub({ ...updated });
          if (selectedClubDetail && selectedClubDetail.id === updated.id) setSelectedClubDetail({ ...updated });
          if (managingChronicleCtx && managingChronicleCtx.club.id === updated.id) {
            const refreshedChr = (updated.chronicles || []).find((x) => x.id === managingChronicleCtx.chronicle.id);
            if (refreshedChr) {
              setManagingChronicleCtx({ ...managingChronicleCtx, club: { ...updated }, chronicle: refreshedChr });
            }
          }
        }}
        onShowToast={(msg) => showToast(msg)}
      />

      {/* 📰 [대표님 지시] 클럽 전체 행사 타임라인 매거진 리포트 */}
      <ClubMagazineTimelineModal
        isOpen={Boolean(magazineTimelineClub)}
        club={magazineTimelineClub}
        chronicles={magazineTimelineClub ? ClubStorage.getClubChronicles(magazineTimelineClub.id) : []}
        onClose={() => setMagazineTimelineClub(null)}
        onOpenManageChronicle={(chr) => {
          if (magazineTimelineClub) {
            setManagingChronicleCtx({ club: magazineTimelineClub, chronicle: chr, initialTab: 'EDIT' });
          }
        }}
        onShowToast={(msg) => showToast(msg)}
      />
    </div>
  );
}

