import { NextRequest, NextResponse } from 'next/server';
import {
  fetchAllCloudClubs,
  fetchAllCloudMemberSyncRecords,
  fetchCloudClubById,
  isValidRealPhoneDigits,
  upsertCloudClubRecord,
  upsertCloudMemberSyncRecord,
} from '@/lib/cloudStoreAdapter';

const PREFIXES = [
  'PKYB', 'PKYC', 'PKYD', 'PKYE', 'PKYF', 'PKYG', 'PKYH', 'PKYI', 'PKYJ', 'PKYK',
  'PKYL', 'PKYM', 'PKYN', 'PKYO', 'PKYP', 'PKYQ', 'PKYR', 'PKYS', 'PKYT', 'PKYU',
  'PKYV', 'PKYW', 'PKYX', 'PKYY', 'PKYZ',
];

function cleanPersonName(raw?: string | null): string {
  return String(raw || '')
    .replace(/\(본인\)|\(게스트\)|\[게스트\]/g, '')
    .trim();
}

function formatKoreanPhone(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '').slice(0, 11);
  if (digits.length === 10) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  if (digits.length === 11) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`;
  }
  return raw.trim();
}

function normalizeStdMemberCode(raw?: string | null): string {
  const clean = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.length === 7 && /^[A-Z]{3}[0-9]{4}$/.test(clean)) {
    return `${clean.slice(0, 3)}A-${clean.slice(3)}`;
  }
  if (clean.length === 8 && /^[A-Z0-9]{8}$/.test(clean)) {
    return `${clean.slice(0, 4)}-${clean.slice(4)}`;
  }
  return '';
}

function generateMemberCodeFromPhone(phoneDigits: string, existingCodes: Set<string>): string {
  const midVal = parseInt(phoneDigits.slice(-8, -4), 10) || 0;
  const suffix = phoneDigits.slice(-4).padStart(4, '0');
  for (let offset = 0; offset < PREFIXES.length; offset++) {
    const pref = PREFIXES[(midVal + offset) % PREFIXES.length];
    const clean = `${pref}${suffix}`;
    if (!existingCodes.has(clean)) {
      return `${pref}-${suffix}`;
    }
  }
  const fallbackRand = String(Math.floor(1000 + Math.random() * 9000));
  return `PKYB-${fallbackRand}`;
}

// Mask phone numbers for non-executive responses (e.g. 010-****-1234)
function maskPhoneForPublic(raw?: string | null): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length >= 10) {
    return `${digits.slice(0, 3)}-****-${digits.slice(-4)}`;
  }
  return '';
}

function sanitizeClubForPublicList(club: any) {
  const members = Array.isArray(club?.members) ? club.members : [];
  return {
    id: club.id,
    name: club.name,
    region: club.region || '',
    homeCourseId: club.homeCourseId || '',
    homeCourseName: club.homeCourseName || '',
    description: club.description || '',
    sportType: club.sportType || 'PARK',
    memberCount: Math.max(Number(club.memberCount || 0), members.length),
    isPublic: Boolean(club.isPublic),
    createdAt: club.createdAt || '',
  };
}

function sanitizeClubMembersForViewer(club: any, requesterCode?: string) {
  const normReq = normalizeStdMemberCode(requesterCode);
  const managerCode = normalizeStdMemberCode(club?.managerMemberCode);
  const isExec = Boolean(
    normReq &&
      ((managerCode && normReq === managerCode) ||
        (Array.isArray(club?.members) &&
          club.members.some(
            (m: any) =>
              normalizeStdMemberCode(m?.memberCode) === normReq &&
              ['PRESIDENT', 'VICE_PRESIDENT', 'MANAGER', 'ASSISTANT_MANAGER'].includes(String(m?.role || ''))
          )))
  );
  if (isExec) return club;
  return {
    ...club,
    members: Array.isArray(club?.members)
      ? club.members.map((m: any) => ({
          ...m,
          phone: maskPhoneForPublic(m?.phone),
          phoneLast4: m?.phoneLast4 || (String(m?.phone || '').replace(/\D/g, '').slice(-4) || undefined),
        }))
      : [],
    joinApplicants: [],
  };
}

// GET /api/club/sync?clubId=... (단일 클럽 또는 공개 클럽 요약 목록 조회)
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const clubId = (searchParams.get('clubId') || '').trim();
  const requesterCode = (searchParams.get('requesterCode') || '').trim();

  if (clubId) {
    const club = await fetchCloudClubById(clubId);
    if (!club) {
      return NextResponse.json(
        { success: false, message: '클럽을 찾을 수 없습니다.' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    return NextResponse.json(
      { success: true, club: sanitizeClubMembersForViewer(club, requesterCode) },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const clubs = await fetchAllCloudClubs();
  const publicClubs = clubs.filter((c) => c && c.isPublic === true).map(sanitizeClubForPublicList);
  return NextResponse.json(
    { success: true, clubs: publicClubs },
    {
      headers: {
        'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=120',
      },
    }
  );
}

// POST /api/club/sync
export async function POST(req: NextRequest) {
  try {
    const body: any = await req.json();
    const action = body?.action || 'upsert_club';

    // 1) 회장/총무 기기에서 클럽 정보(회원명단/직책/승인/거절) 동기화
    if (action === 'upsert_club') {
      const incomingClub = body?.club;
      if (!incomingClub || !incomingClub.id || !incomingClub.name) {
        return NextResponse.json({ success: false, message: '유효한 클럽 데이터가 필요합니다.' }, { status: 400 });
      }
      const existing = await fetchCloudClubById(String(incomingClub.id));
      const existingManagerCode = normalizeStdMemberCode(existing?.managerMemberCode);
      const requesterCode = normalizeStdMemberCode(body?.requesterMemberCode || incomingClub?.managerMemberCode);
      if (existing && existingManagerCode && requesterCode !== existingManagerCode) {
        const isExecMember = Array.isArray(existing.members)
          ? existing.members.some(
              (m: any) =>
                normalizeStdMemberCode(m?.memberCode) === requesterCode &&
                ['PRESIDENT', 'VICE_PRESIDENT', 'MANAGER', 'ASSISTANT_MANAGER'].includes(String(m?.role || ''))
            )
          : false;
        if (!isExecMember) {
          return NextResponse.json(
            { success: false, message: '클럽 임원진 인증 정보가 일치하지 않아 수정할 수 없습니다.' },
            { status: 403 }
          );
        }
      }
      const saved = await upsertCloudClubRecord(incomingClub);
      return NextResponse.json({ success: true, club: saved || incomingClub });
    }

    // 2) 단톡방 초대 링크 ➔ 「내 이름 터치 1초 탑승」 (수기/가등록 명부 즉시 본인 확인 & 자동 로그인!)
    if (action === 'claim_roster_member') {
      const clubId = String(body?.clubId || '').trim();
      const memberId = String(body?.memberId || '').trim();
      const memberName = cleanPersonName(body?.memberName);
      const rawPhoneInput = String(body?.phoneInput || '').trim();
      const inputDigits = rawPhoneInput.replace(/\D/g, '');
      const clientCode = normalizeStdMemberCode(body?.memberCode);

      if (!clubId || (!memberId && !memberName)) {
        return NextResponse.json({ success: false, message: '클럽 또는 회원 정보가 누락되었습니다.' }, { status: 400 });
      }

      const club = await fetchCloudClubById(clubId);
      if (!club || !Array.isArray(club.members)) {
        return NextResponse.json({ success: false, message: '클럽 명부를 불러오지 못했습니다.' }, { status: 404 });
      }

      const targetIdx = club.members.findIndex((m: any) => {
        if (!m) return false;
        if (memberId && m.id === memberId) return true;
        return cleanPersonName(m.name) === memberName;
      });

      if (targetIdx === -1) {
        return NextResponse.json({ success: false, message: '명단에서 해당 성함을 찾을 수 없습니다.' }, { status: 404 });
      }

      const targetMember = club.members[targetIdx];
      const targetCleanName = cleanPersonName(targetMember.name);
      const existingPhoneDigits = String(targetMember.phone || '').replace(/\D/g, '');
      const hasRegisteredRosterPhone = existingPhoneDigits.length >= 8;

      let finalFormattedPhone = '';
      let finalPhoneDigits = '';

      if (hasRegisteredRosterPhone) {
        // 총무가 이미 전화번호를 등록해 둔 회원: 뒷자리 4자리(또는 전체 번호) 일치 시 즉시 본인 인증 통과!
        if (inputDigits.length < 4) {
          return NextResponse.json(
            { success: false, code: 'NEED_LAST4', message: '본인 확인을 위해 휴대폰 뒷자리 4자리를 입력해 주세요.' },
            { status: 400 }
          );
        }
        const matched =
          existingPhoneDigits === inputDigits ||
          existingPhoneDigits.endsWith(inputDigits) ||
          (inputDigits.length >= 8 && inputDigits.endsWith(existingPhoneDigits));
        if (!matched) {
          return NextResponse.json(
            {
              success: false,
              code: 'PHONE_MISMATCH',
              message: '클럽 명부에 등록된 연락처 뒷자리와 일치하지 않습니다. 번호를 다시 확인해 주세요.',
            },
            { status: 400 }
          );
        }
        finalPhoneDigits = inputDigits.length >= 10 ? inputDigits : existingPhoneDigits;
        finalFormattedPhone = formatKoreanPhone(finalPhoneDigits);
      } else {
        // 총무가 이름만 등록해 둔 가등록(번호 미등록) 회원: 본인 휴대폰 10~11자리 입력 시 명부 번호까지 자동 완성!
        if (inputDigits.length < 10 || inputDigits.length > 11) {
          return NextResponse.json(
            {
              success: false,
              code: 'NEED_FULL_PHONE',
              message: '휴대폰 번호 11자리(010-XXXX-XXXX)를 입력하시면 정회원 확정과 로그인이 한 번에 완료됩니다.',
            },
            { status: 400 }
          );
        }
        finalPhoneDigits = inputDigits;
        finalFormattedPhone = formatKoreanPhone(finalPhoneDigits);
      }

      // 클라우드 전체 회원 원장에서 동일 휴대폰 번호 기존 계정 탐색 (One-ID 통합)
      const allMembers = await fetchAllCloudMemberSyncRecords();
      const usedCleanCodes = new Set<string>();
      let existingMemberRec: any = null;

      for (const rec of allMembers) {
        const cleanK = String(rec?.memberCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (cleanK) usedCleanCodes.add(cleanK);
        const rPhone = String(rec?.phoneNumber || rec?.profile?.phoneNumber || '').replace(/\D/g, '');
        const rName = cleanPersonName(rec?.userName || rec?.profile?.userName);
        if (!existingMemberRec && rPhone && finalPhoneDigits && rPhone === finalPhoneDigits) {
          if (!rName || rName === targetCleanName) {
            existingMemberRec = rec;
          }
        }
      }

      const resolvedStdCode =
        normalizeStdMemberCode(existingMemberRec?.memberCode) ||
        normalizeStdMemberCode(targetMember.memberCode) ||
        clientCode ||
        generateMemberCodeFromPhone(finalPhoneDigits, usedCleanCodes);
      const resolvedCleanCode = resolvedStdCode.replace(/[^A-Z0-9]/g, '');

      // 1) 클럽 명부 내 해당 회원 행을 정식 앱 연동 확정(CONFIRMED)으로 승격
      const updatedMembers = [...club.members];
      updatedMembers[targetIdx] = {
        ...targetMember,
        phone: finalFormattedPhone,
        memberCode: resolvedStdCode,
        isOfflineMember: false,
        rosterStatus: 'CONFIRMED',
      };
      const updatedPending = Array.isArray(club.pendingMembers)
        ? club.pendingMembers.filter((p: any) => cleanPersonName(p?.name) !== targetCleanName)
        : [];

      const updatedClub =
        (await upsertCloudClubRecord({
          ...club,
          members: updatedMembers,
          memberCount: updatedMembers.length,
          pendingMembers: updatedPending,
        })) || {
          ...club,
          members: updatedMembers,
          memberCount: updatedMembers.length,
          pendingMembers: updatedPending,
        };

      // 2) 회원 클라우드 계정(ams0) 생성/병합 및 이 클럽을 소속 클럽에 자동 등록
      const prevClubs: any[] = Array.isArray(existingMemberRec?.clubs)
        ? existingMemberRec.clubs.filter((c: any) => c && c.id && c.id !== 'club-default-1' && c.id !== updatedClub.id)
        : [];
      const prevMyClubIds: string[] = Array.isArray(existingMemberRec?.myClubIds)
        ? existingMemberRec.myClubIds.filter((id: string) => id && id !== 'club-default-1')
        : [];

      const mergedMemberRecord = {
        ...(existingMemberRec || {}),
        memberCode: resolvedStdCode,
        userName: targetCleanName,
        phoneNumber: finalFormattedPhone,
        altPhones: Array.from(new Set([...(existingMemberRec?.altPhones || []), finalFormattedPhone, finalPhoneDigits])),
        profile: {
          ...(existingMemberRec?.profile || {}),
          userName: targetCleanName,
          realName: targetCleanName,
          phoneNumber: finalFormattedPhone,
          clubName: updatedClub.name,
          nationalGrade: existingMemberRec?.profile?.nationalGrade || '정회원',
          activeNickname: existingMemberRec?.profile?.activeNickname || targetCleanName,
          nicknames: Array.from(
            new Set([targetCleanName, ...(Array.isArray(existingMemberRec?.profile?.nicknames) ? existingMemberRec.profile.nicknames : [])])
          ),
        },
        clubs: [updatedClub, ...prevClubs],
        myClubIds: Array.from(new Set([updatedClub.id, ...prevMyClubIds])),
        completedRounds: Array.isArray(existingMemberRec?.completedRounds) ? existingMemberRec.completedRounds : [],
        updatedAt: new Date().toISOString(),
      };

      if (isValidRealPhoneDigits(finalPhoneDigits) || existingMemberRec) {
        await upsertCloudMemberSyncRecord(resolvedCleanCode, mergedMemberRecord);
      }

      return NextResponse.json({
        success: true,
        club: updatedClub,
        memberCode: resolvedStdCode,
        userName: targetCleanName,
        phoneNumber: finalFormattedPhone,
        role: updatedMembers[targetIdx].customRoleName || updatedMembers[targetIdx].role,
        memberRecord: mergedMemberRecord,
      });
    }

    // 3) 명단에 아직 없는 신규 회원의 원터치 클럽 가입 신청 (총무 가입신청 탭으로 실시간 전달!)
    if (action === 'request_join') {
      const clubId = String(body?.clubId || '').trim();
      const applicant = body?.applicant || {};
      const cleanName = cleanPersonName(applicant.name);
      const rawPhone = String(applicant.phone || '').trim();
      const phoneDigits = rawPhone.replace(/\D/g, '');
      const formattedPhone = phoneDigits.length >= 10 ? formatKoreanPhone(phoneDigits) : rawPhone;

      if (!clubId || !cleanName) {
        return NextResponse.json({ success: false, message: '신청자 성함을 입력해 주세요.' }, { status: 400 });
      }
      if (phoneDigits.length < 10) {
        return NextResponse.json({ success: false, message: '연락 가능한 휴대폰 번호를 입력해 주세요.' }, { status: 400 });
      }

      const club = await fetchCloudClubById(clubId);
      if (!club) {
        return NextResponse.json({ success: false, message: '클럽을 찾을 수 없습니다.' }, { status: 404 });
      }

      // 혹시 이미 명부에 동일 성함이 등록되어 있는지 확인 (중복 신청 방지 ➔ 즉시 정회원 전환!)
      const existingRosterIdx = Array.isArray(club.members)
        ? club.members.findIndex((m: any) => {
            const mClean = cleanPersonName(m?.name);
            if (mClean !== cleanName) return false;
            const mPhone = String(m?.phone || '').replace(/\D/g, '');
            return !mPhone || mPhone === phoneDigits || phoneDigits.endsWith(mPhone);
          })
        : -1;

      if (existingRosterIdx >= 0) {
        // 이미 총무가 명단에 올려둔 회원이면 대기열 대신 곧바로 정회원 연동 완료!
        const allMembers = await fetchAllCloudMemberSyncRecords();
        const usedCodes = new Set(
          allMembers.map((r: any) => String(r?.memberCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '')).filter(Boolean)
        );
        const stdCode =
          normalizeStdMemberCode(applicant.memberCode) ||
          normalizeStdMemberCode(club.members[existingRosterIdx].memberCode) ||
          generateMemberCodeFromPhone(phoneDigits, usedCodes);

        const nextMembers = [...club.members];
        nextMembers[existingRosterIdx] = {
          ...nextMembers[existingRosterIdx],
          phone: formattedPhone,
          memberCode: stdCode,
          isOfflineMember: false,
          rosterStatus: 'CONFIRMED',
        };
        const savedClub = await upsertCloudClubRecord({
          ...club,
          members: nextMembers,
          memberCount: nextMembers.length,
        });
        return NextResponse.json({
          success: true,
          autoApprovedFromRoster: true,
          memberCode: stdCode,
          club: savedClub || { ...club, members: nextMembers },
        });
      }

      const currentPending: any[] = Array.isArray(club.pendingMembers) ? [...club.pendingMembers] : [];
      const alreadyIdx = currentPending.findIndex(
        (p) => cleanPersonName(p?.name) === cleanName && String(p?.phone || '').replace(/\D/g, '') === phoneDigits
      );

      const stdApplicantCode =
        normalizeStdMemberCode(applicant.memberCode) || generateMemberCodeFromPhone(phoneDigits, new Set());

      const newEntry = {
        id: alreadyIdx >= 0 ? currentPending[alreadyIdx].id : `pm_${Date.now()}`,
        name: cleanName,
        phone: formattedPhone,
        memberCode: stdApplicantCode,
        diamondTier: applicant.diamondTier || 'SEED',
        totalCompleted9Holes: Number(applicant.totalCompleted9Holes || 0),
        requestedAt: new Date().toISOString().slice(0, 10),
        message: applicant.message || '즐겁고 매너 있는 파크골프 함께하겠습니다!',
      };

      if (alreadyIdx >= 0) {
        currentPending[alreadyIdx] = newEntry;
      } else {
        currentPending.push(newEntry);
      }

      const savedClub = await upsertCloudClubRecord({
        ...club,
        pendingMembers: currentPending,
      });

      return NextResponse.json({
        success: true,
        autoApprovedFromRoster: false,
        memberCode: stdApplicantCode,
        club: savedClub || { ...club, pendingMembers: currentPending },
      });
    }

    return NextResponse.json({ success: false, message: '지원하지 않는 요청입니다.' }, { status: 400 });
  } catch (e: any) {
    console.error('Club sync API error:', e);
    return NextResponse.json({ success: false, message: e?.message || '클럽 동기화 오류' }, { status: 500 });
  }
}
