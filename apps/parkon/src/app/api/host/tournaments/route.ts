import { NextRequest, NextResponse } from 'next/server';
import {
  deleteCloudHostTournament,
  fetchCloudHostBrandBySlug,
  fetchCloudHostTournamentById,
  mergeCloudHostTournamentEntries,
  upsertCloudHostTournament,
} from '@/lib/cloudStoreAdapter';

function sanitizeHost(host: any) {
  if (!host) return null;
  const { ownerPin, staffPin, ...rest } = host;
  return {
    ...rest,
    hasOwnerPin: Boolean(ownerPin),
    hasStaffPin: Boolean(staffPin),
  };
}

// GET /api/host/tournaments?hostSlug=...&tournamentId=... (5,000명 조회용 CDN 15초 캐시)
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const hostSlug = String(searchParams.get('hostSlug') || '').trim().toLowerCase();
  const tournamentId = String(searchParams.get('tournamentId') || '').trim();

  if (!hostSlug || !tournamentId) {
    return NextResponse.json(
      { success: false, message: 'hostSlug와 tournamentId가 필요합니다.' },
      { status: 400 }
    );
  }

  const tournament = await fetchCloudHostTournamentById(hostSlug, tournamentId);
  if (!tournament) {
    return NextResponse.json(
      { success: false, message: '해당 대회 상세 기록을 찾을 수 없습니다.' },
      { status: 404 }
    );
  }

  return NextResponse.json(
    { success: true, tournament },
    {
      headers: {
        'Cache-Control': 'public, s-maxage=15, stale-while-revalidate=60',
      },
    }
  );
}

// POST /api/host/tournaments
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const action = String(body?.action || 'upsert_tournament');
    const hostSlug = String(body?.hostSlug || '').trim().toLowerCase();
    const pin = String(body?.pin || '').trim();

    if (!hostSlug) {
      return NextResponse.json({ success: false, message: 'hostSlug가 필요합니다.' }, { status: 400 });
    }

    const host = await fetchCloudHostBrandBySlug(hostSlug);
    if (!host) {
      return NextResponse.json({ success: false, message: '주최자 페이지를 찾을 수 없습니다.' }, { status: 404 });
    }

    const isOwner = Boolean(pin && host.ownerPin && pin === String(host.ownerPin));
    const isStaff = Boolean(pin && host.staffPin && pin === String(host.staffPin));

    if (action === 'upsert_tournament') {
      if (!isOwner && !isStaff) {
        return NextResponse.json({ success: false, message: '주최자 PIN 인증이 필요합니다.' }, { status: 401 });
      }
      const record = body?.tournament;
      if (!record || !record.id || !record.title) {
        return NextResponse.json({ success: false, message: '대회명과 ID가 필요합니다.' }, { status: 400 });
      }

      const res = await upsertCloudHostTournament(hostSlug, record);
      if (!res) {
        return NextResponse.json({ success: false, message: '대회 저장에 실패했습니다.' }, { status: 500 });
      }
      return NextResponse.json({
        success: true,
        tournament: res.tournament,
        host: sanitizeHost(res.host),
      });
    }

    if (action === 'merge_staff_entries') {
      if (!isOwner && !isStaff) {
        return NextResponse.json({ success: false, message: '스태프 또는 주최자 PIN이 필요합니다.' }, { status: 401 });
      }
      const tournamentId = String(body?.tournamentId || '').trim();
      const entries = Array.isArray(body?.entries) ? body.entries : [];
      const staffName = String(body?.staffName || '현장 스태프').trim();
      if (!tournamentId || entries.length === 0) {
        return NextResponse.json({ success: false, message: '대상 대회 ID와 합산할 선수 데이터가 필요합니다.' }, { status: 400 });
      }

      const res = await mergeCloudHostTournamentEntries(hostSlug, tournamentId, entries, staffName);
      if (!res) {
        return NextResponse.json({ success: false, message: '대상 대회를 찾을 수 없습니다.' }, { status: 404 });
      }
      return NextResponse.json({
        success: true,
        tournament: res.tournament,
        host: sanitizeHost(res.host),
      });
    }

    if (action === 'delete_tournament') {
      if (!isOwner) {
        return NextResponse.json({ success: false, message: '주최자 PIN 인증이 필요합니다.' }, { status: 401 });
      }
      const tournamentId = String(body?.tournamentId || '').trim();
      const updatedHost = await deleteCloudHostTournament(hostSlug, tournamentId);
      if (!updatedHost) {
        return NextResponse.json({ success: false, message: '삭제할 대회를 찾을 수 없습니다.' }, { status: 404 });
      }
      return NextResponse.json({ success: true, host: sanitizeHost(updatedHost) });
    }

    return NextResponse.json({ success: false, message: '지원하지 않는 요청입니다.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err?.message || '서버 오류' },
      { status: 500 }
    );
  }
}
