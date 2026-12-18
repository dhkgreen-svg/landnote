'use client';

import React, { useEffect, useMemo, useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import {
  ChevronLeft,
  Users,
  MapPin,
  Sparkles,
  CheckCircle2,
  Smartphone,
  Search,
  UserPlus,
  X,
  ArrowRight,
} from 'lucide-react';
import { ClubMember, ParkGolfClub } from '@/types/club';
import { ClubStorage } from '@/lib/clubStorage';
import { KakaoAuthUser, ParkOnStorage } from '@/lib/storage';
import {
  formatKoreanPhoneHyphen,
  getOrGenerateMemberCode,
  getSavedMemberCode,
  getSavedUserPhone,
  isPlaceholderName,
  MEMBER_CODE_STORAGE_KEY,
  saveUserPhoneEverywhere,
  syncMemberDataToCloud,
} from '@/lib/memberCodeUtils';
import { bindMemberCodeToSocialAccount } from '@/lib/supabaseAuth';
import { useBackHandler } from '@/lib/backNavigation';
import { PageBackButton } from '@/components/PageBackButton';
import { useTranslation } from '@/lib/i18n/LanguageContext';

function cleanBaseName(raw?: string | null): string {
  return String(raw || '')
    .replace(/\(본인\)|\(게스트\)|\[게스트\]/g, '')
    .trim();
}

function getRoleBadgeText(m: ClubMember): string {
  const custom = (m.customRoleName || '').trim();
  if (custom) return custom;
  if (m.role === 'PRESIDENT') return '회장';
  if (m.role === 'MANAGER') return '총무';
  if (m.role === 'VICE_PRESIDENT') return '부회장';
  if (m.role === 'ADVISOR') return '고문';
  if (m.role === 'AUDITOR') return '감사';
  if (m.role === 'DIRECTOR') return '이사';
  return '';
}

function saveClubToLocalStore(targetClub: ParkGolfClub, addToMyClubs: boolean) {
  if (typeof window === 'undefined' || !targetClub?.id) return;
  try {
    const raw = localStorage.getItem('parkon_clubs_v2');
    const list: ParkGolfClub[] = raw ? JSON.parse(raw) : [];
    const nextList = Array.isArray(list) ? [...list] : [];
    const idx = nextList.findIndex((c) => c?.id === targetClub.id);
    if (idx >= 0) {
      nextList[idx] = targetClub;
    } else {
      nextList.unshift(targetClub);
    }
    const filtered = nextList.filter((c) => c && c.id && c.id !== 'club-default-1');
    localStorage.setItem('parkon_clubs_v2', JSON.stringify(filtered));

    if (addToMyClubs) {
      const rawIds = localStorage.getItem('parkon_my_club_ids_v1');
      const ids: string[] = rawIds ? JSON.parse(rawIds) : [];
      const nextIds = Array.from(
        new Set([targetClub.id, ...(Array.isArray(ids) ? ids.filter((id) => id !== 'club-default-1') : [])])
      );
      localStorage.setItem('parkon_my_club_ids_v1', JSON.stringify(nextIds));
    }
    window.dispatchEvent(new CustomEvent('parkon_clubs_updated', { detail: targetClub }));
  } catch {}
}

function ClubJoinContent() {
  const searchParams = useSearchParams();
  const { isJapanese } = useTranslation();
  const clubId = searchParams?.get('clubId') || searchParams?.get('id') || '';

  const [club, setClub] = useState<ParkGolfClub | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [currentUserName, setCurrentUserName] = useState<string>('');
  const [rosterSearch, setRosterSearch] = useState<string>('');

  // 완료 상태: 'CONFIRMED_MEMBER' (즉시 정회원 연동 완료) | 'PENDING_APPLIED' (신규 가입 신청 접수 완료)
  const [completionState, setCompletionState] = useState<
    null | { mode: 'CONFIRMED_MEMBER' | 'PENDING_APPLIED'; userName: string; roleText?: string }
  >(null);

  // [단계별 팝업 1]: 명단에서 내 이름 터치 시 본인 확인 / 연락처 등록 모달
  const [selectedRosterMember, setSelectedRosterMember] = useState<ClubMember | null>(null);
  const [claimPhoneInput, setClaimPhoneInput] = useState<string>('');
  const [claimBusy, setClaimBusy] = useState<boolean>(false);
  const [claimError, setClaimError] = useState<string>('');

  // [단계별 팝업 2]: 명단에 없는 신규 회원 가입 신청 모달
  const [showNewApplyModal, setShowNewApplyModal] = useState<boolean>(false);
  const [applicantName, setApplicantName] = useState<string>('');
  const [applicantPhone, setApplicantPhone] = useState<string>('');
  const [applicantMessage, setApplicantMessage] = useState<string>('즐겁고 매너 있는 파크골프 함께하겠습니다!');
  const [applyBusy, setApplyBusy] = useState<boolean>(false);
  const [applyError, setApplyError] = useState<string>('');

  useBackHandler(Boolean(selectedRosterMember), () => setSelectedRosterMember(null));
  useBackHandler(showNewApplyModal, () => setShowNewApplyModal(false));

  useEffect(() => {
    let localName = '';
    let localPhone = '';
    let localCode = '';

    if (typeof window !== 'undefined') {
      const prof = ParkOnStorage.getUserProfile();
      const cand = prof?.realName || prof?.userName || ParkOnStorage.getUserDisplayName() || '';
      if (cand && !isPlaceholderName(cand)) {
        localName = cleanBaseName(cand);
      }
      localPhone = getSavedUserPhone();
      localCode = getSavedMemberCode();
    }

    setCurrentUserName(localName);
    setApplicantName(localName);
    setApplicantPhone(localPhone);

    const loadClub = async () => {
      if (!clubId) {
        setLoading(false);
        return;
      }

      // 1) 클라우드 공유 원장(/api/club/sync) 우선 조회 -> 타 기기에서도 100% 최신 명단 로드
      let loadedClub: ParkGolfClub | null = null;
      try {
        const res = await fetch(`/api/club/sync?clubId=${encodeURIComponent(clubId)}`, {
          cache: 'no-store',
        });
        if (res.ok) {
          const json = await res.json();
          if (json?.success && json.club) {
            loadedClub = json.club as ParkGolfClub;
          }
        }
      } catch {}

      // 2) 로컬 폴백
      if (!loadedClub) {
        loadedClub = ClubStorage.getClubById(clubId);
      }

      if (loadedClub) {
        setClub(loadedClub);
        saveClubToLocalStore(loadedClub, false);

        // 이미 이 기기에서 해당 클럽 정회원으로 연동 완료된 상태인지 체크
        const localPhoneDigits = localPhone.replace(/\D/g, '');
        const matchedExisting = (loadedClub.members || []).find((m) => {
          const mClean = cleanBaseName(m.name);
          const mPhone = String(m.phone || '').replace(/\D/g, '');
          if (localCode && m.memberCode && m.memberCode === localCode) return true;
          if (
            localName &&
            mClean === localName &&
            localPhoneDigits.length >= 10 &&
            mPhone === localPhoneDigits &&
            m.isOfflineMember === false
          ) {
            return true;
          }
          return false;
        });

        if (matchedExisting) {
          saveClubToLocalStore(loadedClub, true);
          setCompletionState({
            mode: 'CONFIRMED_MEMBER',
            userName: cleanBaseName(matchedExisting.name),
            roleText: getRoleBadgeText(matchedExisting),
          });
        } else if (
          localName &&
          (loadedClub.pendingMembers || []).some((p) => cleanBaseName(p.name) === localName)
        ) {
          setCompletionState({
            mode: 'PENDING_APPLIED',
            userName: localName,
          });
        }
      }

      setLoading(false);
    };

    loadClub();
  }, [clubId]);

  // 가나다순 명단 필터링 (찾기 쉽게 직책 표시 + 가나다 정렬)
  const sortedRoster = useMemo(() => {
    if (!club?.members) return [];
    const q = rosterSearch.trim().toLowerCase();
    return [...club.members]
      .filter((m) => m && m.name && (!q || cleanBaseName(m.name).toLowerCase().includes(q)))
      .sort((a, b) => cleanBaseName(a.name).localeCompare(cleanBaseName(b.name), 'ko-KR'));
  }, [club, rosterSearch]);

  // 1) 「내 이름 터치 1초 탑승」 확정 처리
  const handleConfirmRosterClaim = async () => {
    if (!club || !selectedRosterMember) return;
    const targetName = cleanBaseName(selectedRosterMember.name);
    const rosterPhoneDigits = String(selectedRosterMember.phone || '').replace(/\D/g, '');
    const hasRosterPhone = rosterPhoneDigits.length >= 8;
    const inputDigits = claimPhoneInput.replace(/\D/g, '');

    if (hasRosterPhone && inputDigits.length < 4) {
      setClaimError('본인 확인을 위해 휴대폰 뒷자리 4자리를 입력해 주세요.');
      return;
    }
    if (!hasRosterPhone && (inputDigits.length < 10 || inputDigits.length > 11)) {
      setClaimError('정회원 연락처 등록을 위해 휴대폰 번호 11자리(010-XXXX-XXXX)를 입력해 주세요.');
      return;
    }

    setClaimBusy(true);
    setClaimError('');

    try {
      const res = await fetch('/api/club/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'claim_roster_member',
          clubId: club.id,
          memberId: selectedRosterMember.id,
          memberName: targetName,
          phoneInput: claimPhoneInput,
          memberCode: getSavedMemberCode(),
        }),
      });
      const json = await res.json();
      setClaimBusy(false);

      if (!res.ok || !json.success) {
        setClaimError(json.message || '확인 중 오류가 발생했습니다. 번호를 다시 확인해 주세요.');
        return;
      }

      const finalPhone = saveUserPhoneEverywhere(json.phoneNumber || claimPhoneInput);
      const finalCode = json.memberCode || getSavedMemberCode() || getOrGenerateMemberCode(true);

      // 브라우저 자동 로그인 & 프로필/클럽 즉시 세팅
      if (typeof window !== 'undefined') {
        localStorage.setItem(MEMBER_CODE_STORAGE_KEY, finalCode);
        localStorage.setItem('parkon_welcomed', 'true');
        localStorage.setItem('parkon_player_name', targetName);
        localStorage.setItem('parkon_active_nickname', targetName);

        const prevProf = ParkOnStorage.getUserProfile() || {};
        const nextNicks = Array.from(
          new Set([targetName, ...(Array.isArray(prevProf.nicknames) ? prevProf.nicknames : [])].filter(Boolean))
        );
        ParkOnStorage.saveUserProfile(
          {
            ...prevProf,
            userName: targetName,
            realName: targetName,
            phoneNumber: finalPhone,
            clubName: club.name,
            nationalGrade: prevProf.nationalGrade && prevProf.nationalGrade !== '기록 준비중' ? prevProf.nationalGrade : '정회원',
            activeNickname: targetName,
            nicknames: nextNicks,
          },
          true
        );

        const prevKakao = ParkOnStorage.getKakaoUser();
        const authUser: KakaoAuthUser = {
          ...(prevKakao || {}),
          id: prevKakao?.id || `club_${finalPhone.replace(/\D/g, '') || Date.now()}`,
          nickname: targetName,
          realName: targetName,
          aliasName: prevKakao?.aliasName || targetName,
          preferredDisplay: 'REAL',
          connectedAt: prevKakao?.connectedAt || new Date().toISOString(),
        };
        ParkOnStorage.setKakaoUser(authUser);

        if (Array.isArray(json.memberRecord?.completedRounds) && json.memberRecord.completedRounds.length > 0) {
          ParkOnStorage.saveCompletedRounds(json.memberRecord.completedRounds, true);
        }
      }

      const updatedClub: ParkGolfClub = json.club || club;
      setClub(updatedClub);
      saveClubToLocalStore(updatedClub, true);

      bindMemberCodeToSocialAccount(finalCode, {
        userName: targetName,
        phoneNumber: finalPhone,
      }).catch(() => {});

      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new CustomEvent('parkon_profile_updated', { detail: { newName: targetName } }));
      window.dispatchEvent(new CustomEvent('parkon_member_synced', { detail: { userName: targetName } }));

      const roleText = getRoleBadgeText(selectedRosterMember);
      setSelectedRosterMember(null);
      setCurrentUserName(targetName);
      setCompletionState({
        mode: 'CONFIRMED_MEMBER',
        userName: targetName,
        roleText,
      });
    } catch {
      setClaimBusy(false);
      setClaimError('통신 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.');
    }
  };

  // 2) 명단에 없는 신규 회원 가입 신청 제출 (앱 자동 로그인 동시 처리!)
  const handleNewApplicantSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!club) return;

    const cleanName = cleanBaseName(applicantName);
    const digits = applicantPhone.replace(/\D/g, '');
    if (!cleanName || cleanName.length < 2) {
      setApplyError('성함을 정확히 입력해 주세요.');
      return;
    }
    if (digits.length < 10 || digits.length > 11) {
      setApplyError('연락 가능한 휴대폰 번호(010-XXXX-XXXX)를 입력해 주세요.');
      return;
    }

    setApplyBusy(true);
    setApplyError('');
    const formattedPhone = saveUserPhoneEverywhere(digits);

    try {
      // 파키 앱 자동 로그인 동시 적용 (두 번 가입할 필요 제로!)
      const prevProf = ParkOnStorage.getUserProfile() || {};
      ParkOnStorage.saveUserProfile({
        ...prevProf,
        userName: cleanName,
        realName: cleanName,
        phoneNumber: formattedPhone,
        nationalGrade: '정회원',
        activeNickname: cleanName,
        nicknames: Array.from(new Set([cleanName, ...(prevProf.nicknames || [])].filter(Boolean))),
      });
      const prevKakao = ParkOnStorage.getKakaoUser();
      ParkOnStorage.setKakaoUser({
        ...(prevKakao || {}),
        id: prevKakao?.id || `phone_${digits}`,
        nickname: cleanName,
        realName: cleanName,
        preferredDisplay: 'REAL',
        connectedAt: prevKakao?.connectedAt || new Date().toISOString(),
      });
      const internalCode = getSavedMemberCode() || getOrGenerateMemberCode(true);

      const res = await fetch('/api/club/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'request_join',
          clubId: club.id,
          applicant: {
            name: cleanName,
            phone: formattedPhone,
            memberCode: internalCode,
            message: applicantMessage.trim() || '즐겁고 매너 있는 파크골프 함께하겠습니다!',
          },
        }),
      });
      const json = await res.json();
      setApplyBusy(false);

      if (!res.ok || !json.success) {
        setApplyError(json.message || '가입 신청 중 오류가 발생했습니다.');
        return;
      }

      if (json.memberCode && typeof window !== 'undefined') {
        localStorage.setItem(MEMBER_CODE_STORAGE_KEY, json.memberCode);
      }

      const updatedClub: ParkGolfClub = json.club || club;
      setClub(updatedClub);
      saveClubToLocalStore(updatedClub, Boolean(json.autoApprovedFromRoster));
      syncMemberDataToCloud(true).catch(() => {});

      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new CustomEvent('parkon_profile_updated', { detail: { newName: cleanName } }));

      setShowNewApplyModal(false);
      setCurrentUserName(cleanName);
      setCompletionState({
        mode: json.autoApprovedFromRoster ? 'CONFIRMED_MEMBER' : 'PENDING_APPLIED',
        userName: cleanName,
      });
    } catch {
      setApplyBusy(false);
      setApplyError('네트워크 오류가 발생했습니다. 다시 시도해 주세요.');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-stone-100 flex items-center justify-center p-4">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs font-black text-stone-600">클럽 초청장과 회원 명단을 불러오는 중...</p>
        </div>
      </div>
    );
  }

  if (!club) {
    return (
      <div className="min-h-screen bg-stone-100 flex flex-col items-center justify-center p-4 select-none">
        <div className="bg-white p-6 rounded-3xl shadow-xl max-w-sm w-full text-center space-y-4 border border-stone-200">
          <div className="w-16 h-16 bg-amber-100 text-amber-600 rounded-full flex items-center justify-center text-3xl mx-auto">
            ⚠️
          </div>
          <h2 className="text-lg font-black text-stone-900">클럽 정보를 확인해 주세요</h2>
          <p className="text-xs text-stone-500 font-medium leading-relaxed">
            초대 링크의 클럽 주소가 잘못되었거나 아직 클라우드에 등록되지 않은 클럽입니다.
          </p>
          <PageBackButton
            fallbackHref="/club"
            className="block w-full py-3 bg-emerald-700 hover:bg-emerald-600 text-white font-black text-sm rounded-2xl shadow-md transition active:scale-95"
          >
            이전 화면으로 돌아가기
          </PageBackButton>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-stone-100 flex flex-col items-center justify-start p-4 select-none pb-16">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-xl overflow-hidden border border-emerald-800/10 mb-4">
        {/* 상단 클럽 헤더 */}
        <div className="bg-emerald-900 text-white p-5 text-center relative overflow-hidden flex flex-col items-center justify-center">
          <div className="relative w-20 h-20 rounded-2xl overflow-hidden shadow-md border-2 border-emerald-400/40 bg-emerald-800 mb-2.5">
            <Image
              src="/mascot/parky_official_clean.jpg"
              alt="파키 앱 (PARKY APP) 공식 마스코트 파키"
              fill
              className="object-cover"
              priority
            />
          </div>

          <span className="inline-flex items-center gap-1 text-[10.5px] font-black bg-amber-400 text-amber-950 px-3 py-0.5 rounded-full mb-1.5 shadow-xs">
            {isJapanese ? '👑 PARKY APP 公式クラブ招待状' : '👑 파키 앱 (PARKY APP) 공식 클럽 초청장'}
          </span>

          <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white">{club.name}</h1>

          <div className="flex items-center gap-2 text-xs text-emerald-200 mt-1 flex-wrap justify-center">
            <span className="flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-amber-300" />
              <span>{club.homeCourseName}</span>
            </span>
            <span>·</span>
            <span className="flex items-center gap-1">
              <Users className="w-3.5 h-3.5 text-amber-300" />
              <span>정회원 {club.members?.length || club.memberCount}명</span>
            </span>
          </div>
        </div>

        {/* 본문 */}
        <div className="p-4 sm:p-5 space-y-4">
          {completionState?.mode === 'CONFIRMED_MEMBER' ? (
            <div className="bg-emerald-50 border-2 border-emerald-500 rounded-2xl p-5 text-center space-y-3 animate-fadeIn">
              <div className="w-14 h-14 bg-emerald-600 text-white rounded-full flex items-center justify-center text-3xl mx-auto shadow-sm">
                🎉
              </div>
              <div>
                <span className="text-[11px] font-black bg-emerald-200 text-emerald-950 px-2.5 py-0.5 rounded-full">
                  자동 로그인 · 정회원 연동 완료
                </span>
                <h3 className="text-lg font-black text-emerald-950 mt-1.5">
                  {completionState.userName} {completionState.roleText ? `${completionState.roleText}님` : '회원님'}, 환영합니다!
                </h3>
                <p className="text-xs text-emerald-800 font-bold mt-1 leading-relaxed">
                  <strong>{club.name}</strong> 명부와 스마트폰이 연결되었습니다.<br />
                  이제 월례회 성적표와 클럽 연대기를 바로 보실 수 있습니다.
                </p>
              </div>
              <Link
                href={`/club?clubId=${club.id}`}
                className="block w-full py-3.5 bg-emerald-700 hover:bg-emerald-600 text-white font-black text-sm rounded-xl shadow-md transition active:scale-95"
              >
                ⛳ 우리 클럽 바로 입장하기 ▶
              </Link>
            </div>
          ) : completionState?.mode === 'PENDING_APPLIED' ? (
            <div className="bg-amber-50 border-2 border-amber-400 rounded-2xl p-5 text-center space-y-3 animate-fadeIn">
              <div className="w-14 h-14 bg-amber-400 text-amber-950 rounded-full flex items-center justify-center text-3xl mx-auto shadow-sm">
                ⏳
              </div>
              <div>
                <span className="text-[11px] font-black bg-amber-200 text-amber-900 px-2.5 py-0.5 rounded-full">
                  가입 신청 접수 완료
                </span>
                <h3 className="text-base font-black text-stone-900 mt-1.5">
                  {completionState.userName} 님의 가입 신청이 전달되었습니다!
                </h3>
                <p className="text-xs text-stone-600 font-semibold mt-1 leading-relaxed">
                  회장·총무님 관리실의 [가입신청] 탭에 즉시 도착했으며, 승인 즉시 정회원으로 등록됩니다.
                </p>
              </div>
              <Link
                href="/club"
                className="block w-full py-3 bg-emerald-700 hover:bg-emerald-600 text-white font-black text-xs rounded-xl shadow-md transition"
              >
                클럽 화면으로 이동하기 ▶
              </Link>
            </div>
          ) : (
            <div className="space-y-4">
              {/* 1순위: 단톡방 「내 이름 터치 1초 탑승」 */}
              <div className="bg-gradient-to-b from-emerald-50/90 to-white border-2 border-emerald-500 rounded-2xl p-3.5 space-y-3 shadow-xs">
                <div className="text-center space-y-0.5">
                  <div className="inline-flex items-center gap-1 text-xs sm:text-sm font-black text-emerald-950">
                    <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
                    <span>
                      {isJapanese
                        ? '既存会員は【ご自身のお名前】をタップしてください！'
                        : '기존 회원은 [내 이름]만 터치하세요!'}
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-600 font-bold">
                    {isJapanese
                      ? '入力や承認待ちなしで、3秒で正会員連携・ログインが完了します。'
                      : '글자 입력이나 승인 대기 없이 3초 만에 정회원 연동·로그인이 끝납니다.'}
                  </p>
                </div>

                {(club.members?.length || 0) >= 8 && (
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={rosterSearch}
                      onChange={(e) => setRosterSearch(e.target.value)}
                      placeholder="내 이름 빠른 찾기 (가나다순)"
                      className="w-full pl-8 pr-3 py-2 bg-white border border-emerald-300 rounded-xl text-xs font-bold text-stone-900 outline-none focus:border-emerald-600"
                    />
                  </div>
                )}

                {sortedRoster.length > 0 ? (
                  <div className="grid grid-cols-3 gap-1.5 max-h-64 overflow-y-auto pr-0.5">
                    {sortedRoster.map((m) => {
                      const cleanN = cleanBaseName(m.name);
                      const roleBadge = getRoleBadgeText(m);
                      const isMeHint = Boolean(currentUserName && currentUserName === cleanN);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setSelectedRosterMember(m);
                            setClaimPhoneInput(getSavedUserPhone() || '');
                            setClaimError('');
                          }}
                          className={`py-2.5 px-2 rounded-xl border text-center transition active:scale-95 cursor-pointer flex flex-col items-center justify-center gap-0.5 shadow-2xs ${
                            isMeHint
                              ? 'bg-emerald-700 text-white border-emerald-800 ring-2 ring-amber-400'
                              : 'bg-white hover:bg-emerald-50 text-stone-900 border-stone-200 hover:border-emerald-500'
                          }`}
                        >
                          <span className="text-xs sm:text-sm font-black truncate max-w-full">
                            {cleanN}
                          </span>
                          {roleBadge ? (
                            <span
                              className={`text-[9.5px] font-extrabold px-1.5 py-0.2 rounded-full ${
                                isMeHint
                                  ? 'bg-amber-400 text-stone-950'
                                  : 'bg-amber-100 text-amber-900'
                              }`}
                            >
                              {roleBadge}
                            </span>
                          ) : (
                            <span
                              className={`text-[9.5px] font-bold ${
                                isMeHint ? 'text-emerald-100' : 'text-emerald-700'
                              }`}
                            >
                              터치 합류
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-stone-500 font-bold text-center py-3">
                    검색된 이름이 없습니다. 아래 신규 가입 신청을 이용해 주세요.
                  </p>
                )}
              </div>

              {/* 2순위: 명단에 내 이름이 없는 신규 가입 신청 버튼 (단계별 팝업 오픈) */}
              <div className="pt-1 space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    setApplyError('');
                    setShowNewApplyModal(true);
                  }}
                  className="w-full py-3.5 px-4 bg-stone-900 hover:bg-stone-800 text-white font-black text-xs sm:text-sm rounded-2xl shadow-md flex items-center justify-center gap-2 transition active:scale-95 cursor-pointer"
                >
                  <UserPlus className="w-4 h-4 text-amber-300 shrink-0" />
                  <span>
                    {isJapanese
                      ? '名簿に名前がありません（新規加入申請）'
                      : '위 명단에 제 이름이 없어요 (신규 가입 신청)'}
                  </span>
                  <ArrowRight className="w-4 h-4 text-amber-300 shrink-0" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <PageBackButton
        fallbackHref="/club"
        className="text-xs font-bold text-stone-600 hover:text-stone-900 flex items-center gap-1 transition"
      >
        <ChevronLeft className="w-4 h-4" />
        <span>전국 클럽 목록으로 돌아가기</span>
      </PageBackButton>

      {/* ================= [단계별 팝업 1: 내 이름 터치 ➔ 3초 본인 확인 / 연락처 등록] ================= */}
      {selectedRosterMember && (() => {
        const cleanN = cleanBaseName(selectedRosterMember.name);
        const rosterDigits = String(selectedRosterMember.phone || '').replace(/\D/g, '');
        const hasRosterPhone = rosterDigits.length >= 8;
        const roleBadge = getRoleBadgeText(selectedRosterMember);

        return (
          <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
            <div className="bg-white rounded-3xl w-full max-w-sm shadow-2xl border border-stone-200 overflow-hidden">
              <div className="bg-emerald-700 text-white px-4 py-3 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setSelectedRosterMember(null)}
                  className="text-xs font-black text-emerald-100 hover:text-white cursor-pointer"
                >
                  ← 이전
                </button>
                <h3 className="text-xs sm:text-sm font-black">
                  👋 {cleanN} {roleBadge ? `${roleBadge}님` : '회원님'} 연동
                </h3>
                <button
                  type="button"
                  onClick={() => setSelectedRosterMember(null)}
                  className="text-white/80 hover:text-white p-1 cursor-pointer"
                  aria-label="닫기"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 space-y-3 text-xs">
                <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3 text-emerald-950 font-semibold leading-relaxed text-center">
                  {hasRosterPhone ? (
                    <>
                      본인 확인을 위해 등록된 <strong>휴대폰 뒷자리 4자리</strong>(또는 전체 번호)만 입력하시면 즉시 로그인됩니다.
                    </>
                  ) : (
                    <>
                      <strong>{cleanN}</strong> 님의 휴대폰 번호를 입력하시면 <strong>{club.name} 정회원 확정</strong>과 <strong>파키 앱 자동 로그인</strong>이 한 번에 완료됩니다!
                    </>
                  )}
                </div>

                <div className="space-y-1">
                  <label className="font-black text-stone-800 text-[11px] flex items-center justify-between">
                    <span className="flex items-center gap-1">
                      <Smartphone className="w-3.5 h-3.5 text-emerald-700" />
                      <span>{hasRosterPhone ? '휴대폰 뒷자리 4자리 (또는 전체 번호)' : '내 휴대폰 번호'}</span>
                    </span>
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    value={claimPhoneInput}
                    onChange={(e) => {
                      const raw = e.target.value.replace(/\D/g, '').slice(0, 11);
                      if (hasRosterPhone && !raw.startsWith('01') && raw.length <= 4) {
                        setClaimPhoneInput(raw);
                      } else {
                        setClaimPhoneInput(formatKoreanPhoneHyphen(raw));
                      }
                      setClaimError('');
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleConfirmRosterClaim();
                    }}
                    placeholder={hasRosterPhone ? '예: 5566 (뒷자리 4자리)' : '010-0000-0000'}
                    maxLength={13}
                    className="w-full px-3.5 py-2.5 bg-stone-50 border-2 border-emerald-500 rounded-xl font-mono font-black text-base tracking-wider text-center text-stone-900 outline-none focus:bg-white"
                    autoFocus
                  />
                </div>

                {claimError && (
                  <div className="p-2.5 bg-rose-50 border border-rose-300 rounded-xl text-rose-700 font-bold text-center">
                    {claimError}
                  </div>
                )}

                <button
                  type="button"
                  disabled={claimBusy}
                  onClick={handleConfirmRosterClaim}
                  className="w-full py-3.5 bg-gradient-to-r from-emerald-600 via-emerald-700 to-emerald-800 hover:from-emerald-500 text-white font-black text-sm rounded-xl shadow-md transition active:scale-95 cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4 text-amber-300 shrink-0" />
                  <span>{claimBusy ? '연동 처리 중...' : `⛳ ${cleanN} 정회원 합류 & 자동 로그인`}</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ================= [단계별 팝업 2: 명단에 없는 신규 회원 가입 신청] ================= */}
      {showNewApplyModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white rounded-3xl w-full max-w-sm shadow-2xl border border-stone-200 overflow-hidden">
            <div className="bg-emerald-800 text-white px-4 py-3 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setShowNewApplyModal(false)}
                className="text-xs font-black text-emerald-100 hover:text-white cursor-pointer"
              >
                ← 이전
              </button>
              <h3 className="text-xs sm:text-sm font-black">✍️ {club.name} 신규 가입 신청</h3>
              <button
                type="button"
                onClick={() => setShowNewApplyModal(false)}
                className="text-white/80 hover:text-white p-1 cursor-pointer"
                aria-label="닫기"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleNewApplicantSubmit} className="p-4 space-y-3 text-xs">
              <div className="space-y-1">
                <label className="font-black text-stone-800 text-[11px] block">성함 (실명) *</label>
                <input
                  type="text"
                  value={applicantName}
                  onChange={(e) => {
                    setApplicantName(e.target.value);
                    setApplyError('');
                  }}
                  placeholder="예: 박철수"
                  className="w-full px-3 py-2.5 bg-stone-50 border-2 border-stone-200 rounded-xl font-black text-sm text-stone-900 outline-none focus:border-emerald-600 focus:bg-white"
                  autoFocus
                />
              </div>

              <div className="space-y-1">
                <label className="font-black text-stone-800 text-[11px] block">휴대폰 번호 *</label>
                <input
                  type="tel"
                  inputMode="numeric"
                  value={applicantPhone}
                  onChange={(e) => {
                    setApplicantPhone(formatKoreanPhoneHyphen(e.target.value));
                    setApplyError('');
                  }}
                  placeholder="010-0000-0000"
                  maxLength={13}
                  className="w-full px-3 py-2.5 bg-stone-50 border-2 border-stone-200 rounded-xl font-mono font-black text-sm tracking-wider text-stone-900 outline-none focus:border-emerald-600 focus:bg-white"
                />
              </div>

              <div className="space-y-1">
                <label className="font-black text-stone-800 text-[11px] block">가입 인사 한마디</label>
                <input
                  type="text"
                  value={applicantMessage}
                  onChange={(e) => setApplicantMessage(e.target.value)}
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl font-bold text-xs text-stone-800 outline-none focus:border-emerald-600 focus:bg-white"
                />
              </div>

              {applyError && (
                <div className="p-2.5 bg-rose-50 border border-rose-300 rounded-xl text-rose-700 font-bold text-center">
                  {applyError}
                </div>
              )}

              <button
                type="submit"
                disabled={applyBusy}
                className="w-full py-3.5 bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 text-white font-black text-sm rounded-xl shadow-md transition active:scale-95 cursor-pointer"
              >
                {applyBusy ? '접수 처리 중...' : `⛳ [${club.name}] 가입 신청하기`}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ClubJoinPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-stone-100 flex items-center justify-center p-4">
          <p className="text-xs font-black text-stone-600">클럽 초청장 불러오는 중...</p>
        </div>
      }
    >
      <ClubJoinContent />
    </Suspense>
  );
}
