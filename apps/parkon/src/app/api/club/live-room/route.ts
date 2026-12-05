import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { ClubEventRoom, ClubPlayer, ClubGroup } from '@/types/club';

// 10인 모의 정기전 데이터
const MEMBERS = [
  { id: 'mem_1', name: '김총무', role: 'MANAGER', gender: 'M' as const },
  { id: 'mem_2', name: '오송(조장1)', role: 'MEMBER', gender: 'M' as const },
  { id: 'mem_3', name: '박상훈', role: 'MEMBER', gender: 'M' as const },
  { id: 'mem_4', name: '정수진', role: 'MEMBER', gender: 'F' as const },
  { id: 'mem_5', name: '이민호(조장2)', role: 'MEMBER', gender: 'M' as const },
  { id: 'mem_6', name: '최동원', role: 'MEMBER', gender: 'M' as const },
  { id: 'mem_7', name: '한지민', role: 'MEMBER', gender: 'M' as const },
  { id: 'mem_8', name: '장성호(조장3)', role: 'MEMBER', gender: 'M' as const },
  { id: 'mem_9', name: '윤태영', role: 'MEMBER', gender: 'M' as const },
  { id: 'mem_10', name: '송유진', role: 'MEMBER', gender: 'M' as const },
];

// 18홀 (A코스 33타 + B코스 33타 = 기준 Par 66) 표준 홀별 기준타 (36홀까지 확장 지원)
const HOLE_PARS: Record<number, number> = {
  1: 4, 2: 3, 3: 4, 4: 3, 5: 4, 6: 4, 7: 3, 8: 3, 9: 5,
  10: 4, 11: 3, 12: 4, 13: 3, 14: 4, 15: 4, 16: 3, 17: 3, 18: 5,
  19: 4, 20: 3, 21: 4, 22: 3, 23: 4, 24: 4, 25: 3, 26: 3, 27: 5,
  28: 4, 29: 3, 30: 4, 31: 3, 32: 4, 33: 4, 34: 3, 35: 3, 36: 5,
};

function getRoomStateForStep(step: number): ClubEventRoom {
  const baseRoom: ClubEventRoom = {
    id: 'tourney-10p-live',
    title: '2026 가을맞이 클럽 10인 친선 정기전',
    courseId: 'course-gumi-dongrak',
    courseName: '구미 동락 파크골프장 A·B코스',
    hostName: '김총무',
    selectedCourseLetters: ['A', 'B'],
    totalHoles: 18,
    targetTotalPlayers: 10,
    gameMode: 'STROKE',
    gameModeTitle: '정통 스트로크 (정상 타수 최저타순 · 90% 기본)',
    hiddenHolesHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    sealedSecret: 'eyJob2xlcyI6WzEsMiw0LDYsNyw5LDEwLDEyLDEzLDE1LDE2LDE4XSwic2FsdCI6InBhcmtpMjAyNiJ9',
    isUnsealed: false,
    unsealedHoles: [],
    waitingPool: [],
    groups: [],
    status: 'RECRUITING',
    createdAt: '2026-10-09T21:40:00.000Z'
  };

  if (step === 0) {
    // [0단계: 대회 공지 전 (초안 상태) - 회원들은 초대 미수신 대기 상태]
    baseRoom.isAnnounced = false;
    baseRoom.waitingPool = [];
    baseRoom.groups = [];
    baseRoom.groupingStatus = 'WAITING';
    baseRoom.groupingConfirmed = false;
    baseRoom.status = 'RECRUITING';
    return baseRoom;
  }

  if (step === 1) {
    // [1단계: 모집/출석 확인] (대회 공지 완료 상태)
    baseRoom.isAnnounced = true;
    baseRoom.waitingPool = MEMBERS.map((m) => ({
      id: m.id,
      name: m.name,
      isLeader: m.name.includes('조장'),
      scores: {},
      totalStrokes: 0,
      parDiff: 0,
      holesCompleted: 0,
      gender: m.gender,
      handicapTier: 'INTERMEDIATE'
    }));
    baseRoom.groups = [];
    baseRoom.groupingStatus = 'WAITING';
    baseRoom.groupingConfirmed = false;
    baseRoom.status = 'RECRUITING';
    return baseRoom;
  }

  // 3개 조 구성 (1조 4인, 2조 3인, 3조 3인)
  const group1Players: ClubPlayer[] = MEMBERS.slice(0, 4).map((m) => ({
    id: m.id,
    name: m.name,
    isLeader: m.name.includes('오송'),
    scores: {},
    totalStrokes: 0,
    parDiff: 0,
    holesCompleted: 0,
    gender: m.gender,
    handicapTier: 'INTERMEDIATE'
  }));

  const group2Players: ClubPlayer[] = MEMBERS.slice(4, 7).map((m) => ({
    id: m.id,
    name: m.name,
    isLeader: m.name.includes('이민호'),
    scores: {},
    totalStrokes: 0,
    parDiff: 0,
    holesCompleted: 0,
    gender: m.gender,
    handicapTier: 'INTERMEDIATE'
  }));

  const group3Players: ClubPlayer[] = MEMBERS.slice(7, 10).map((m) => ({
    id: m.id,
    name: m.name,
    isLeader: m.name.includes('장성호'),
    scores: {},
    totalStrokes: 0,
    parDiff: 0,
    holesCompleted: 0,
    gender: m.gender,
    handicapTier: 'INTERMEDIATE'
  }));

  const groups: ClubGroup[] = [
    { groupNumber: 1, name: '1조 (4인)', startCourseLetter: 'A', leaderName: '오송(조장1)', players: group1Players, status: 'WAITING' },
    { groupNumber: 2, name: '2조 (3인)', startCourseLetter: 'A', leaderName: '이민호(조장2)', players: group2Players, status: 'WAITING' },
    { groupNumber: 3, name: '3조 (3인)', startCourseLetter: 'A', leaderName: '장성호(조장3)', players: group3Players, status: 'WAITING' }
  ];

  baseRoom.groups = groups;
  baseRoom.waitingPool = [];

  if (step === 2) {
    // [2단계: 스마트 조 편성 실행 & 가편성 결과 미리보기] (총무만 미리보기, 회원은 아직 대기실)
    baseRoom.groupingStatus = 'PREVIEW';
    baseRoom.groupingConfirmed = false;
    baseRoom.status = 'RECRUITING';
    return baseRoom;
  }

  // 3단계: 조 편성 최종 확정 완료 (회원 화면 2조 배정 안내 전환, 경기 시작 전 대기)
  baseRoom.groupingStatus = 'CONFIRMED';
  baseRoom.groupingConfirmed = true;
  baseRoom.status = 'GROUPED';

  if (step === 3) {
    return baseRoom;
  }

  // 4단계 & 5단계: 타수 입력 진행 (1~9번 홀)
  // 박진감 넘치는 점수 분포 (동타 백카운트 검증 포함)
  for (let hole = 1; hole <= 18; hole++) {
    const par = HOLE_PARS[hole];
    groups.forEach((grp, gIdx) => {
      grp.players.forEach((p) => {
        let stroke = par;
        if (p.name === '이민호(조장2)') {
          stroke = hole === 9 ? par - 1 : par; // 9번홀 버디
        } else if (p.name === '장성호(조장3)') {
          stroke = hole === 8 ? par - 1 : par; // 8번홀 버디
        } else if (p.name === '오송') {
          stroke = hole === 1 ? par - 1 : par; // 1번홀 버디
        } else {
          const delta = ((p.name.charCodeAt(0) * hole + gIdx) % 3) - 1;
          stroke = Math.max(1, par + delta);
        }
        p.scores[hole] = stroke;
        p.totalStrokes = Object.values(p.scores).reduce((a, b) => a + b, 0);
        p.parDiff = p.totalStrokes - Object.keys(p.scores).reduce((acc, h) => acc + HOLE_PARS[Number(h)], 0);
        p.holesCompleted = Object.keys(p.scores).length;
      });
    });
  }

  if (step === 4) {
    // 4단계: 9홀 전 홀 타수 입력 완료 및 전광판 집계 상태 (신페리오 봉인 유지)
    return baseRoom;
  }

  // 5단계: 신페리오 봉인 해제 및 최종 시상 확정
  baseRoom.isUnsealed = true;
  baseRoom.unsealedHoles = [1, 2, 4, 6, 7, 9, 10, 12, 13, 15, 16, 18];
  baseRoom.status = 'FINISHED';
  return baseRoom;
}

interface LiveClubEntry {
  room: ClubEventRoom;
  step: number;
  updatedAt?: number;
}

// 글로벌 인메모리 보관소 (오프라인/로컬 폴백 겸용)
const getLiveMap = (): Map<string, LiveClubEntry> => {
  const g = globalThis as any;
  if (!g.__pakiLiveClubRooms) {
    g.__pakiLiveClubRooms = new Map();
  }
  return g.__pakiLiveClubRooms;
};

async function loadClubLiveEntry(id: string): Promise<LiveClubEntry | undefined> {
  const liveMap = getLiveMap();
  const mem = liveMap.get(id);
  if (id.startsWith('sim_')) return mem;

  try {
    const dbKey = `clublive_${id}`;
    const { data, error } = await supabase
      .from('round_rooms')
      .select('round_session, updated_at')
      .eq('room_id', dbKey)
      .maybeSingle();

    if (data && !error && data.round_session && data.round_session.room) {
      const dbTs = Number(data.updated_at || data.round_session.updatedAt || 0);
      if (mem && (mem.updatedAt || 0) > dbTs) {
        return mem;
      }
      const loaded: LiveClubEntry = {
        room: data.round_session.room,
        step: Number(data.round_session.step ?? 0),
        updatedAt: dbTs || Date.now(),
      };
      liveMap.set(id, loaded);
      return loaded;
    }
  } catch {
    // Fallback to memory if Supabase unreachable
  }
  return mem;
}

async function saveClubLiveEntry(id: string, entry: LiveClubEntry): Promise<void> {
  const liveMap = getLiveMap();
  const now = Date.now();
  const stamped: LiveClubEntry = { ...entry, updatedAt: now };
  liveMap.set(id, stamped);
  if (id.startsWith('sim_')) return;

  try {
    const dbKey = `clublive_${id}`;
    await supabase.from('round_rooms').upsert(
      {
        room_id: dbKey,
        leader_name: stamped.room.hostName || '총무',
        course_id: stamped.room.courseId || 'course-gumi-dongrak',
        course_name: stamped.room.courseName || '파크골프장',
        course_letter: (stamped.room.selectedCourseLetters && stamped.room.selectedCourseLetters[0]) || 'A',
        start_hole_index: 1,
        player_count: stamped.room.targetTotalPlayers || 10,
        players: [],
        status: stamped.room.status === 'FINISHED' ? 'COMPLETED' : stamped.room.status === 'PLAYING' ? 'STARTED' : 'WAITING',
        round_session: stamped,
        updated_at: now,
      },
      { onConflict: 'room_id' }
    );
  } catch {
    // Keep memory copy if Supabase write fails
  }
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id') || 'tourney-10p-live';
  const stepParam = searchParams.get('step');

  let entry = await loadClubLiveEntry(id);

  if (stepParam !== null && stepParam !== undefined) {
    const stepNum = parseInt(stepParam, 10);
    if (!isNaN(stepNum) && stepNum >= 0 && stepNum <= 5) {
      const room = getRoomStateForStep(stepNum);
      entry = { room, step: stepNum };
      await saveClubLiveEntry(id, entry);
      return NextResponse.json({ success: true, room, step: stepNum });
    }
  }

  if (!entry) {
    // 기본적으로 0단계(대회 공지 전 / 초대 대기) 상태로 시작
    const room = getRoomStateForStep(0);
    entry = { room, step: 0 };
    await saveClubLiveEntry(id, entry);
  }

  return NextResponse.json({ success: true, room: entry.room, step: entry.step });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const roomId = body.roomId || (body.room && body.room.id) || 'tourney-10p-live';
    const existingEntry = await loadClubLiveEntry(roomId);
    const liveMap = {
      get: (k: string) => (k === roomId ? existingEntry : getLiveMap().get(k)),
      set: (k: string, val: LiveClubEntry) => saveClubLiveEntry(k, val),
    };

    if (body.action === 'START_MATCH') {
      let entry = liveMap.get(roomId);
      if (!entry) {
        const room = getRoomStateForStep(3);
        entry = { room, step: 3 };
      }
      entry.room.status = 'PLAYING';
      entry.room.groupingStatus = 'CONFIRMED';
      entry.room.groupingConfirmed = true;
      if (body.startMode) {
        entry.room.startMode = body.startMode;
      }
      if (body.groups && body.groups.length > 0) {
        entry.room.groups = body.groups;
        entry.room.waitingPool = [];
      }
      // ⚠️ 대표님 절대 원칙: 대회 시작 시 모든 조는 일단 대기(WAITING) 상태로 시작하며,
      // 각 조의 조장이 [우리 조 스코어보드 입장]을 누른 조만 순차적으로 PLAYING으로 전환된다!
      entry.room.groups.forEach((g) => {
        g.status = 'WAITING';
      });
      entry.step = 3;
      await liveMap.set(roomId, entry);
      return NextResponse.json({ success: true, room: entry.room, message: '대회 출발 준비 완료! 전 조 대기실 가동' });
    }

    if (body.action === 'START_GROUP_ROUND') {
      let entry = liveMap.get(roomId);
      if (!entry) {
        const room = getRoomStateForStep(3);
        entry = { room, step: 3 };
      }
      const grp = entry.room.groups.find((g) => g.groupNumber === body.groupNumber);
      if (grp) {
        grp.status = 'PLAYING';
        (grp as any).startedAt = body.startedAt || Date.now();
      }
      await liveMap.set(roomId, entry);
      return NextResponse.json({ success: true, room: entry.room, message: `${body.groupNumber}조 경기 시작!` });
    }

    if (body.action === 'CONFIRM_GROUPING') {
      let entry = liveMap.get(roomId);
      if (!entry || !entry.room || !entry.room.groups || entry.room.groups.length === 0 || !body.groups) {
        const freshRoom = getRoomStateForStep(3);
        entry = { room: freshRoom, step: 3 };
      } else if (body.groups && body.groups.length > 0) {
        entry.room.groups = body.groups;
        entry.room.waitingPool = [];
      }
      entry.room.groupingStatus = 'CONFIRMED';
      entry.room.groupingConfirmed = true;
      entry.room.status = 'GROUPED';
      if (body.startMode) {
        entry.room.startMode = body.startMode;
      }

      // ⚠️ 대표님 절대 원칙: 모든 조는 대기(WAITING) 상태로 시작!
      entry.room.groups.forEach((g) => {
        g.status = 'WAITING';
        delete (g as any).startedAt;
      });
      entry.step = 3;
      await liveMap.set(roomId, entry);
      return NextResponse.json({ success: true, room: entry.room, message: '조 편성 확정 및 회원들에게 전송 완료!' });
    }

    if (body.action === 'EXECUTE_AUTO_GROUP' || body.action === 'UPDATE_GROUPS_PREVIEW') {
      let entry = liveMap.get(roomId);
      if (!entry) {
        const room = getRoomStateForStep(2);
        entry = { room, step: 2 };
      }
      entry.room.groupingStatus = 'PREVIEW';
      entry.room.groupingConfirmed = false;
      if (body.groups && body.groups.length > 0) {
        entry.room.groups = body.groups;
        entry.room.waitingPool = [];
      }
      if (body.startMode) {
        entry.room.startMode = body.startMode;
      }
      entry.step = 2;
      await liveMap.set(roomId, entry);
      return NextResponse.json({ success: true, room: entry.room, message: '가편성 결과 생성 완료' });
    }

    if (body.action === 'RESET_TO_STAGE0') {
      const room = getRoomStateForStep(0);
      await liveMap.set(roomId, { room, step: 0 });
      return NextResponse.json({ success: true, room, message: '대회 공지 전(초기 초대 대기) 상태로 초기화되었습니다.' });
    }

    if (body.action === 'ANNOUNCE_TOURNAMENT') {
      let entry = liveMap.get(roomId);
      if (!entry) {
        const room = getRoomStateForStep(0);
        entry = { room, step: 0 };
      }
      entry.room.isAnnounced = true;
      if (body.title) entry.room.title = body.title;
      if (body.courseName) entry.room.courseName = body.courseName;
      if (!entry.room.waitingPool) entry.room.waitingPool = [];
      // 총무(김총무) 자동 참가
      if (!entry.room.waitingPool.some((p: any) => p.name === '김총무')) {
        entry.room.waitingPool.push({
          id: 'mem_1',
          name: '김총무',
          isLeader: true,
          scores: {},
          totalStrokes: 0,
          parDiff: 0,
          holesCompleted: 0,
          gender: 'M',
          handicapTier: 'INTERMEDIATE'
        });
      }
      entry.step = 1;
      await liveMap.set(roomId, entry);
      return NextResponse.json({ success: true, room: entry.room, message: '대회가 공식 공지되고 클럽원들에게 초대장이 전송되었습니다!' });
    }

    if (body.action === 'JOIN_TOURNAMENT') {
      let entry = liveMap.get(roomId);
      if (!entry) {
        const room = getRoomStateForStep(1);
        entry = { room, step: 1 };
      }
      if (!entry.room.waitingPool) entry.room.waitingPool = [];

      const userName = (body.userName || body.name || '').trim();
      const existing = entry.room.waitingPool.find((p: any) => p.name === userName);
      if (!existing && userName) {
        const predefined = MEMBERS.find((m) => m.name.startsWith(userName) || userName.startsWith(m.name));
        const newPlayer: ClubPlayer = {
          id: predefined?.id || `p_${Date.now()}`,
          name: userName,
          isLeader: predefined ? predefined.name.includes('조장') : false,
          scores: {},
          totalStrokes: 0,
          parDiff: 0,
          holesCompleted: 0,
          gender: predefined?.gender || 'M',
          handicapTier: 'INTERMEDIATE'
        };
        entry.room.waitingPool.push(newPlayer);
      }
      entry.step = 1;
      await liveMap.set(roomId, entry);
      return NextResponse.json({ success: true, room: entry.room, message: `${userName} 님 참가 신청 완료!` });
    }

    if (body.action === 'ACCEPT_ALL_INVITES') {
      let entry = liveMap.get(roomId);
      if (!entry) {
        const room = getRoomStateForStep(1);
        entry = { room, step: 1 };
      }
      entry.room.isAnnounced = true;
      entry.room.waitingPool = MEMBERS.map((m) => ({
        id: m.id,
        name: m.name,
        isLeader: m.name.includes('조장'),
        scores: {},
        totalStrokes: 0,
        parDiff: 0,
        holesCompleted: 0,
        gender: m.gender,
        handicapTier: 'INTERMEDIATE'
      }));
      entry.step = 1;
      await liveMap.set(roomId, entry);
      return NextResponse.json({ success: true, room: entry.room, message: '클럽원 9명이 전원 초대장을 수락하고 출석을 완료했습니다!' });
    }

    if (body.action === 'RESET_TO_STAGE1') {
      const room = getRoomStateForStep(1);
      await liveMap.set(roomId, { room, step: 1 });
      return NextResponse.json({ success: true, room, message: '1단계(모집/출석 확인)로 초기화되었습니다.' });
    }

    if (body.action === 'ADD_GUEST') {
      let entry = liveMap.get(roomId);
      if (!entry) {
        const room = getRoomStateForStep(1);
        entry = { room, step: 1 };
      }
      if (!entry.room.waitingPool) entry.room.waitingPool = [];

      let rawName = (body.name || '').trim();
      if (!rawName || rawName === '게스트' || rawName === 'ゲスト') {
        const existingGuestCount = entry.room.waitingPool.filter((p: any) => p.name.includes('게스트') || p.name.includes('ゲスト')).length;
        rawName = `게스트 ${existingGuestCount + 1}`;
      }

      let guestName = rawName;
      let counter = 2;
      while (entry.room.waitingPool.some((p: any) => p.name === guestName)) {
        guestName = `${rawName} (${counter})`;
        counter++;
      }

      const newGuest: ClubPlayer = {
        id: `guest_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        name: guestName,
        isLeader: false,
        scores: {},
        totalStrokes: 0,
        parDiff: 0,
        holesCompleted: 0,
        gender: body.gender || 'M',
        handicapTier: body.handicapTier || 'INTERMEDIATE'
      };

      entry.room.waitingPool.push(newGuest);
      entry.room.targetTotalPlayers = Math.max(10, entry.room.waitingPool.length);
      await liveMap.set(roomId, entry);
      return NextResponse.json({ success: true, room: entry.room, message: `${guestName} 님이 출석 대기실에 추가되었습니다.` });
    }

    if (body.action === 'REMOVE_GUEST') {
      let entry = liveMap.get(roomId);
      if (!entry) {
        const room = getRoomStateForStep(1);
        entry = { room, step: 1 };
      }
      if (entry.room.waitingPool) {
        entry.room.waitingPool = entry.room.waitingPool.filter(
          (p: any) => p.id !== body.playerId && p.name !== body.playerName && p.name !== body.name
        );
      }
      entry.room.targetTotalPlayers = Math.max(10, entry.room.waitingPool?.length || 0);
      await liveMap.set(roomId, entry);
      return NextResponse.json({ success: true, room: entry.room, message: '참가자 명단에서 제외되었습니다.' });
    }

    if (body.action === 'SYNC_ROOM' && body.room) {
      let entry = liveMap.get(roomId);
      const currentStep = entry ? entry.step : 1;
      entry = { room: body.room, step: currentStep };
      await liveMap.set(roomId, entry);
      return NextResponse.json({ success: true, room: entry.room });
    }

    if (body.action === 'RECORD_HOLE') {
      let entry = liveMap.get(roomId);
      if (!entry) {
        const room = getRoomStateForStep(3);
        entry = { room, step: 3 };
      }
      const room = entry.room;
      const groupNum = body.groupNumber;
      const hole = Number(body.hole);
      const playerScores: Record<string, number> = body.scores || {};

      const targetGroup = room.groups.find((g) => g.groupNumber === groupNum);
      if (targetGroup) {
        targetGroup.players.forEach((p) => {
          const score = playerScores[p.id] ?? playerScores[p.name];
          if (typeof score === 'number') {
            p.scores[hole] = score;
            p.totalStrokes = Object.values(p.scores).reduce((a, b) => a + b, 0);
            p.parDiff = p.totalStrokes - Object.keys(p.scores).reduce((acc, h) => acc + (HOLE_PARS[Number(h)] || 3), 0);
            p.holesCompleted = Object.keys(p.scores).length;
          }
        });
      }

      // 10명 전원의 총 진행 홀 수 체크
      const allPlayers = room.groups.flatMap((g) => g.players);
      const allFinished9 = allPlayers.length > 0 && allPlayers.every((p) => p.holesCompleted >= 9);
      if (allFinished9) {
        room.status = 'PLAYING';
      }

      await liveMap.set(roomId, { room, step: 4 });
      return NextResponse.json({ success: true, room, message: `${groupNum}조 ${hole}번 홀 타수 저장 완료` });
    }

    if (body.step) {
      const stepNum = parseInt(body.step, 10);
      const room = getRoomStateForStep(stepNum);
      await liveMap.set(room.id, { room, step: stepNum });
      return NextResponse.json({ success: true, room, step: stepNum });
    }

    if (body.room && body.room.id) {
      await liveMap.set(body.room.id, { room: body.room, step: 0 });
      return NextResponse.json({ success: true, room: body.room });
    }

    return NextResponse.json({ success: false, message: 'Invalid payload' }, { status: 400 });
  } catch (e: any) {
    return NextResponse.json({ success: false, error: e.message }, { status: 500 });
  }
}
