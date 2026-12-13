import fs from 'fs';
import path from 'path';
import os from 'os';
import { getSupabaseClient } from '@/lib/serverMemberSync';
import type { SportMode } from '@/types/parkon';
import type { AiRewardNotification, AiTelemetryEventType, CourseMasterOtaState } from '@/lib/aiFleetTelemetry';

const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const LOCAL_FLEET_STORE_FILE = path.join(os.tmpdir(), 'parkon_ai_fleet_store_v1.json');

export interface AiTelemetryQueueItem {
  id: string;
  sportType: SportMode;
  eventType: AiTelemetryEventType;
  courseId: string;
  courseName: string;
  memberCode?: string;
  payload: Record<string, unknown>;
  status: 'PENDING' | 'REFINED' | 'APPLIED' | 'REJECTED';
  createdAt: string;
}

export interface AiFleetProposal {
  id: string;
  sportType: SportMode;
  eventType: AiTelemetryEventType;
  courseId: string;
  courseName: string;
  confidenceScore: number; // 0~100
  aiSummary: string;
  recommendedUpdates: Record<string, unknown>;
  sourceTelemetryIds: string[];
  contributorCodes: string[];
  status: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';
  reviewedAt?: string;
  createdAt: string;
}

export interface AiScanCreditRecord {
  memberCode: string;
  credits: number;
  notifications: AiRewardNotification[];
  updatedAt: string;
}

interface LocalFleetStore {
  queue: AiTelemetryQueueItem[];
  proposals: AiFleetProposal[];
  coursesMaster: Record<string, CourseMasterOtaState>;
  creditsByMember: Record<string, AiScanCreditRecord>;
}

const FORBIDDEN_PRIVATE_KEYS = new Set([
  'memo',
  'privateMemo',
  'private_memo',
  'paperNotePhotoUrl',
  'noteText',
  'rawMemo',
  'phone',
  'email',
]);

function sanitizeServerPayload(payload: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(payload || {})) {
    if (FORBIDDEN_PRIVATE_KEYS.has(k) || v === undefined) continue;
    clean[k] = v;
  }
  return clean;
}

function getFleetStore(): LocalFleetStore {
  const g = globalThis as any;
  if (!g.__parkonAiFleetStore) {
    let loaded: LocalFleetStore = {
      queue: [],
      proposals: [],
      coursesMaster: {},
      creditsByMember: {},
    };
    try {
      if (fs.existsSync(LOCAL_FLEET_STORE_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(LOCAL_FLEET_STORE_FILE, 'utf-8'));
        if (parsed && typeof parsed === 'object') {
          loaded = {
            queue: Array.isArray(parsed.queue) ? parsed.queue : [],
            proposals: Array.isArray(parsed.proposals) ? parsed.proposals : [],
            coursesMaster: parsed.coursesMaster || {},
            creditsByMember: parsed.creditsByMember || {},
          };
        }
      }
    } catch {
      // ignore disk read errors
    }
    g.__parkonAiFleetStore = loaded;
  }
  return g.__parkonAiFleetStore as LocalFleetStore;
}

function persistFleetStore(store: LocalFleetStore) {
  try {
    fs.writeFileSync(
      LOCAL_FLEET_STORE_FILE,
      JSON.stringify(
        {
          queue: store.queue.slice(-500),
          proposals: store.proposals.slice(-200),
          coursesMaster: store.coursesMaster,
          creditsByMember: store.creditsByMember,
        },
        null,
        2
      ),
      'utf-8'
    );
  } catch {
    // ignore read-only serverless fs
  }
}

export async function enqueueAiTelemetry(input: {
  sportType: SportMode;
  eventType: AiTelemetryEventType;
  courseId: string;
  courseName: string;
  memberCode?: string;
  payload: Record<string, unknown>;
}): Promise<AiTelemetryQueueItem> {
  const store = getFleetStore();
  const item: AiTelemetryQueueItem = {
    id: `tel_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    sportType: input.sportType === 'GOLF' ? 'GOLF' : 'PARK',
    eventType: input.eventType,
    courseId: String(input.courseId),
    courseName: String(input.courseName),
    memberCode: input.memberCode ? String(input.memberCode).trim().toUpperCase() : undefined,
    payload: sanitizeServerPayload(input.payload),
    status: 'PENDING',
    createdAt: new Date().toISOString(),
  };

  store.queue.unshift(item);
  persistFleetStore(store);

  try {
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.from('ai_telemetry_queue').insert({
        id: item.id,
        sport_type: item.sportType,
        event_type: item.eventType,
        course_id: item.courseId,
        course_name: item.courseName,
        member_code: item.memberCode || null,
        payload: item.payload,
        status: item.status,
        created_at: item.createdAt,
      });
    }
  } catch {
    // fallback to local store silently when table is absent
  }

  return item;
}

function modeOf<T extends string | number>(items: T[]): T | undefined {
  if (items.length === 0) return undefined;
  const counts = new Map<T, number>();
  for (const x of items) counts.set(x, (counts.get(x) || 0) + 1);
  let best = items[0];
  let max = 0;
  for (const [k, c] of Array.from(counts.entries())) {
    if (c > max) {
      max = c;
      best = k;
    }
  }
  return best;
}

function aggregateGroupUpdates(
  sportType: SportMode,
  eventType: AiTelemetryEventType,
  items: AiTelemetryQueueItem[]
): { recommendedUpdates: Record<string, unknown>; fallbackSummary: string; baseConfidence: number } {
  const count = items.length;
  const baseConfidence = Math.min(98, 68 + count * 9);

  if (eventType === 'COURSE_SPEC_CHANGE') {
    const holeUpdatesMap = new Map<number, { hole: number; pars: number[]; distances: number[] }>();
    const teeBoxMap: Record<string, Record<number, number[]>> = {};
    const newCoursesSet = new Set<string>();

    for (const it of items) {
      const p = it.payload || {};
      const hole = Number(p.holeNumber || 0);
      const par = Number(p.par || 0);
      const dist = Number(p.distanceMeter || 0);
      const teeBox = p.teeBox ? String(p.teeBox) : '';
      if (hole > 0) {
        const entry = holeUpdatesMap.get(hole) || { hole, pars: [], distances: [] };
        if (par >= 3 && par <= 5) entry.pars.push(par);
        if (dist > 0) entry.distances.push(dist);
        holeUpdatesMap.set(hole, entry);

        if (sportType === 'GOLF' && teeBox && dist > 0) {
          if (!teeBoxMap[teeBox]) teeBoxMap[teeBox] = {};
          if (!teeBoxMap[teeBox][hole]) teeBoxMap[teeBox][hole] = [];
          teeBoxMap[teeBox][hole].push(dist);
        }
      }
      if (Array.isArray(p.newCourses)) {
        p.newCourses.forEach((c) => newCoursesSet.add(String(c)));
      }
    }

    const holesMetadata = Array.from(holeUpdatesMap.values()).map((h) => ({
      hole: h.hole,
      par: modeOf(h.pars) || 3,
      distanceMeter: h.distances.length
        ? Math.round(h.distances.reduce((a, b) => a + b, 0) / h.distances.length)
        : 0,
    }));

    const teeBoxSpecs: Record<string, Record<number, number>> = {};
    for (const [tb, holes] of Object.entries(teeBoxMap)) {
      teeBoxSpecs[tb] = {};
      for (const [hStr, vals] of Object.entries(holes)) {
        teeBoxSpecs[tb][Number(hStr)] = Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
      }
    }

    const sampleDesc = holesMetadata
      .slice(0, 3)
      .map((h) => `${h.hole}홀(Par ${h.par}${h.distanceMeter ? `/${h.distanceMeter}m` : ''})`)
      .join(', ');

    return {
      recommendedUpdates: {
        holesMetadata,
        teeBoxSpecs,
        newCourses: Array.from(newCoursesSet),
      },
      fallbackSummary: `[${sportType === 'GOLF' ? '일반골프' : '파크골프'}] 제보 ${count}건 병합: ${sampleDesc || '코스 제원 업데이트'}`,
      baseConfidence,
    };
  }

  if (eventType === 'HOLE_STRATEGY_STATS') {
    const byHole = new Map<number, {
      dists: number[];
      clubs: string[];
      shapes: string[];
      hazards: string[];
      scores: number[];
      obCount: number;
      total: number;
    }>();

    for (const it of items) {
      const p = it.payload || {};
      const rows: Record<string, unknown>[] = Array.isArray(p.holeStats)
        ? (p.holeStats as Record<string, unknown>[])
        : [p];
      for (const row of rows) {
        const hole = Number(row.holeNumber || 1);
        const entry = byHole.get(hole) || { dists: [], clubs: [], shapes: [], hazards: [], scores: [], obCount: 0, total: 0 };
        entry.total += 1;
        const dist = Number(row.targetDistance || row.distanceMeter || 0);
        if (dist > 0) entry.dists.push(dist);
        if (row.recommendedClub) entry.clubs.push(String(row.recommendedClub));
        if (row.holeShape) entry.shapes.push(String(row.holeShape));
        if (row.hazardRisk || row.backSpace) entry.hazards.push(String(row.hazardRisk || row.backSpace));
        const sc = Number(row.strokes || 0);
        if (sc > 0) entry.scores.push(sc);
        if (row.hasOb || Number(row.obCount || 0) > 0) entry.obCount += 1;
        byHole.set(hole, entry);
      }
    }

    const smartCaddyTips: Record<number, any> = {};
    for (const [hole, st] of Array.from(byHole.entries())) {
      const avgDist = st.dists.length ? Math.round(st.dists.reduce((a, b) => a + b, 0) / st.dists.length) : undefined;
      const recClub = modeOf(st.clubs);
      const shape = modeOf(st.shapes);
      const hazardRisk = modeOf(st.hazards);
      const avgScore = st.scores.length ? Number((st.scores.reduce((a, b) => a + b, 0) / st.scores.length).toFixed(1)) : undefined;
      const obRatePct = st.total > 0 ? Math.round((st.obCount / st.total) * 100) : 0;

      const tipParts = [
        recClub ? `추천 클럽 ${recClub}` : null,
        avgDist ? `평균 공략 ${avgDist}m` : null,
        shape ? `${shape}` : null,
        avgScore ? `평균 ${avgScore}타` : null,
        obRatePct > 0 ? `OB주의 ${obRatePct}%` : null,
      ].filter(Boolean);

      smartCaddyTips[hole] = {
        hole,
        avgDistanceMeter: avgDist,
        recommendedClub: recClub,
        holeShape: shape,
        hazardRisk,
        avgScore,
        obRatePct,
        sampleCount: st.total,
        summaryTip: tipParts.join(' · ') || `${st.total}명 라운드 통계 반영`,
      };
    }

    return {
      recommendedUpdates: { smartCaddyTips },
      fallbackSummary: `[집단지성 공략 통계] 비공개 메모 제외 ${count}건 수치 집계 (${Object.keys(smartCaddyTips).length}개 홀 스마트 캐디 팁 갱신)`,
      baseConfidence,
    };
  }

  if (eventType === 'FIELD_CONDITION_REPORT') {
    const latest = items[0];
    const p = latest.payload || {};
    const status = String(p.conditionStatus || p.status || '양호');
    const greenSpeed = p.greenSpeed ? String(p.greenSpeed) : undefined;
    const summary = String(p.summary || `${status}${greenSpeed ? ` · 그린스피드 ${greenSpeed}` : ''}`);
    const hasPhoto = items.some((x) => Boolean(x.payload?.hasPhoto));

    return {
      recommendedUpdates: {
        todayCondition: {
          status,
          greenSpeed,
          summary,
          hasPhoto,
          updatedAt: new Date().toISOString(),
        },
      },
      fallbackSummary: `[실시간 구장 상태 제보] ${summary} (제보 ${count}건${hasPhoto ? ' · 현장사진 포함' : ''})`,
      baseConfidence: Math.min(99, baseConfidence + (hasPhoto ? 10 : 0)),
    };
  }

  // OCR_CORRECTION
  const templates = items.map((x) => String(x.payload?.templateType || 'STANDARD_SCORECARD'));
  const totalFixed = items.reduce((acc, x) => acc + Number(x.payload?.correctedCellCount || 1), 0);
  return {
    recommendedUpdates: {
      ocrTemplate: modeOf(templates) || 'STANDARD_SCORECARD',
      correctedCells: totalFixed,
    },
    fallbackSummary: `[OCR 인식 보정 학습] ${modeOf(templates) || '스코어카드'} 양식 수기 보정 ${count}건 (${totalFixed}개 셀 학습)`,
    baseConfidence,
  };
}

async function refineWithGeminiIfAvailable(params: {
  sportType: SportMode;
  eventType: AiTelemetryEventType;
  courseName: string;
  fallbackSummary: string;
  baseConfidence: number;
  recommendedUpdates: Record<string, unknown>;
  sampleCount: number;
}): Promise<{ confidenceScore: number; aiSummary: string }> {
  // 표본 1건짜리 단독 제보는 Gemini API 호출 없이 무료 규칙 기반 요약으로 처리 (2건 이상 교차 제보 시만 Gemini 호출)
  if (!GEMINI_API_KEY || params.sampleCount < 2) {
    return { confidenceScore: params.baseConfidence, aiSummary: params.fallbackSummary };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5500);
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=${GEMINI_API_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: `당신은 골프장/파크골프장 AI 플릿 데이터 검수관입니다. 아래 익명 집계 데이터를 검토해 JSON으로만 답하세요: {"confidenceScore": 0~100 정수, "aiSummary": "관리자용 1줄 한국어 요약 제안서"}.\n종목: ${params.sportType}, 이벤트: ${params.eventType}, 구장: ${params.courseName}, 표본수: ${params.sampleCount}, 데이터: ${JSON.stringify(params.recommendedUpdates).slice(0, 700)}`,
                },
              ],
            },
          ],
          generationConfig: { temperature: 0.2, maxOutputTokens: 180 },
        }),
      }
    );
    clearTimeout(timer);
    if (!res.ok) {
      return { confidenceScore: params.baseConfidence, aiSummary: params.fallbackSummary };
    }
    const json = await res.json();
    const text = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const match = text.match(/\{[\s\S]*\}/);
    if (match) {
      const parsed = JSON.parse(match[0]);
      const conf = Number(parsed.confidenceScore);
      const sum = typeof parsed.aiSummary === 'string' && parsed.aiSummary.trim() ? parsed.aiSummary.trim() : params.fallbackSummary;
      return {
        confidenceScore: Number.isFinite(conf) ? Math.max(10, Math.min(100, Math.round(conf))) : params.baseConfidence,
        aiSummary: sum,
      };
    }
  } catch {
    // timeout or offline fallback
  }

  return { confidenceScore: params.baseConfidence, aiSummary: params.fallbackSummary };
}

/** 대기 중인 텔레메트리를 Gemini AI로 교차 검증 & 업데이트 제안서 생성 */
export async function runAiFleetRefinementBatch(): Promise<{ createdProposals: AiFleetProposal[]; processedCount: number }> {
  const store = getFleetStore();
  const pending = store.queue.filter((q) => q.status === 'PENDING');
  if (pending.length === 0) {
    return { createdProposals: [], processedCount: 0 };
  }

  const groups = new Map<string, AiTelemetryQueueItem[]>();
  for (const item of pending) {
    const key = `${item.sportType}::${item.courseId}::${item.eventType}`;
    const list = groups.get(key) || [];
    list.push(item);
    groups.set(key, list);
  }

  const createdProposals: AiFleetProposal[] = [];

  for (const [, items] of Array.from(groups.entries())) {
    const first = items[0];
    const { recommendedUpdates, fallbackSummary, baseConfidence } = aggregateGroupUpdates(
      first.sportType,
      first.eventType,
      items
    );
    const refined = await refineWithGeminiIfAvailable({
      sportType: first.sportType,
      eventType: first.eventType,
      courseName: first.courseName,
      fallbackSummary,
      baseConfidence,
      recommendedUpdates,
      sampleCount: items.length,
    });

    const contributorCodes = Array.from(
      new Set(items.map((x) => x.memberCode).filter((c): c is string => Boolean(c)))
    );

    const proposal: AiFleetProposal = {
      id: `prop_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      sportType: first.sportType,
      eventType: first.eventType,
      courseId: first.courseId,
      courseName: first.courseName,
      confidenceScore: refined.confidenceScore,
      aiSummary: refined.aiSummary,
      recommendedUpdates,
      sourceTelemetryIds: items.map((x) => x.id),
      contributorCodes,
      status: 'PENDING_REVIEW',
      createdAt: new Date().toISOString(),
    };

    store.proposals.unshift(proposal);
    createdProposals.push(proposal);

    const idSet = new Set(proposal.sourceTelemetryIds);
    for (const q of store.queue) {
      if (idSet.has(q.id)) q.status = 'REFINED';
    }
  }

  persistFleetStore(store);

  try {
    const supabase = getSupabaseClient();
    if (supabase && createdProposals.length > 0) {
      await supabase.from('ai_fleet_proposals').upsert(
        createdProposals.map((p) => ({
          id: p.id,
          sport_type: p.sportType,
          event_type: p.eventType,
          course_id: p.courseId,
          course_name: p.courseName,
          confidence_score: p.confidenceScore,
          ai_summary: p.aiSummary,
          recommended_updates: p.recommendedUpdates,
          source_telemetry_ids: p.sourceTelemetryIds,
          contributor_codes: p.contributorCodes,
          status: p.status,
          created_at: p.createdAt,
        }))
      );
    }
  } catch {
    // ignore if Supabase tables are not created yet
  }

  return { createdProposals, processedCount: pending.length };
}

async function awardScanCreditToMember(memberCode: string, courseName: string, eventType: AiTelemetryEventType) {
  if (!memberCode) return;
  const store = getFleetStore();
  const norm = memberCode.trim().toUpperCase();
  const prev = store.creditsByMember[norm] || {
    memberCode: norm,
    credits: 0,
    notifications: [],
    updatedAt: new Date().toISOString(),
  };

  const label =
    eventType === 'FIELD_CONDITION_REPORT'
      ? '실시간 구장 상태 제보'
      : eventType === 'COURSE_SPEC_CHANGE'
      ? '구장 제원/코스 제보'
      : eventType === 'OCR_CORRECTION'
      ? '스코어카드 OCR 보정'
      : '코스 공략 통계 기여';

  const notif: AiRewardNotification = {
    id: `rew_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    message: `[${courseName}] ${label}가 검수 승인되어 전체 구장 정보에 반영되었습니다! (기여 +1건)`,
    creditsDelta: 1,
    courseName,
    createdAt: new Date().toISOString(),
    read: false,
  };

  const next: AiScanCreditRecord = {
    memberCode: norm,
    credits: prev.credits + 1,
    notifications: [notif, ...prev.notifications].slice(0, 30),
    updatedAt: new Date().toISOString(),
  };
  store.creditsByMember[norm] = next;
  persistFleetStore(store);

  try {
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.from('ai_scan_credits').upsert({
        member_code: norm,
        credits: next.credits,
        notifications: next.notifications,
        updated_at: next.updatedAt,
      });
    }
  } catch {}
}

/** 관리자 원클릭 OTA 승인: courses_master 즉시 갱신 + 기여 유저에게 무료 AI 스캔권 +1장 자동 지급 */
export async function reviewAiFleetProposal(
  proposalId: string,
  action: 'APPROVE_OTA' | 'REJECT'
): Promise<{
  ok: boolean;
  proposal?: AiFleetProposal;
  courseMaster?: CourseMasterOtaState;
  awardedMemberCodes: string[];
  error?: string;
}> {
  const store = getFleetStore();
  const idx = store.proposals.findIndex((p) => p.id === proposalId);
  if (idx === -1) {
    return { ok: false, awardedMemberCodes: [], error: '제안서를 찾을 수 없습니다.' };
  }

  const proposal = store.proposals[idx];
  const now = new Date().toISOString();
  const idSet = new Set(proposal.sourceTelemetryIds);

  if (action === 'REJECT') {
    proposal.status = 'REJECTED';
    proposal.reviewedAt = now;
    for (const q of store.queue) {
      if (idSet.has(q.id)) q.status = 'REJECTED';
    }
    persistFleetStore(store);
    return { ok: true, proposal, awardedMemberCodes: [] };
  }

  // APPROVE_OTA
  proposal.status = 'APPROVED';
  proposal.reviewedAt = now;
  for (const q of store.queue) {
    if (idSet.has(q.id)) q.status = 'APPLIED';
  }

  const prevMaster: CourseMasterOtaState = store.coursesMaster[proposal.courseId] || {
    courseId: proposal.courseId,
    courseName: proposal.courseName,
    sportType: proposal.sportType,
    holesMetadata: [],
    teeBoxSpecs: {},
    smartCaddyTips: {},
    otaVersion: 0,
    updatedAt: now,
  };

  const upd = proposal.recommendedUpdates || {};

  // Merge holesMetadata
  const mergedHolesMap = new Map<number, { hole: number; par: number; distanceMeter: number; tip?: string }>();
  for (const h of prevMaster.holesMetadata || []) {
    mergedHolesMap.set(Number(h.hole), h);
  }
  if (Array.isArray(upd.holesMetadata)) {
    for (const h of upd.holesMetadata as Array<{ hole: number; par: number; distanceMeter: number }>) {
      const existing = mergedHolesMap.get(Number(h.hole));
      mergedHolesMap.set(Number(h.hole), {
        hole: Number(h.hole),
        par: Number(h.par) || existing?.par || 3,
        distanceMeter: Number(h.distanceMeter) || existing?.distanceMeter || 0,
        tip: existing?.tip,
      });
    }
  }

  // Merge teeBoxSpecs
  const mergedTeeBoxSpecs: Record<string, Record<number, number>> = { ...(prevMaster.teeBoxSpecs || {}) };
  if (upd.teeBoxSpecs && typeof upd.teeBoxSpecs === 'object') {
    for (const [tb, holes] of Object.entries(upd.teeBoxSpecs as Record<string, Record<number, number>>)) {
      mergedTeeBoxSpecs[tb] = { ...(mergedTeeBoxSpecs[tb] || {}), ...holes };
    }
  }

  // Merge smartCaddyTips
  const mergedCaddyTips = { ...(prevMaster.smartCaddyTips || {}) };
  if (upd.smartCaddyTips && typeof upd.smartCaddyTips === 'object') {
    for (const [hStr, tipObj] of Object.entries(upd.smartCaddyTips as Record<string, any>)) {
      mergedCaddyTips[Number(hStr)] = tipObj;
    }
  }

  const nextMaster: CourseMasterOtaState = {
    ...prevMaster,
    courseName: proposal.courseName || prevMaster.courseName,
    sportType: proposal.sportType,
    holesMetadata: Array.from(mergedHolesMap.values()).sort((a, b) => a.hole - b.hole),
    teeBoxSpecs: mergedTeeBoxSpecs,
    smartCaddyTips: mergedCaddyTips,
    todayCondition: (upd.todayCondition as CourseMasterOtaState['todayCondition']) || prevMaster.todayCondition,
    otaVersion: (prevMaster.otaVersion || 0) + 1,
    updatedAt: now,
  };

  store.coursesMaster[proposal.courseId] = nextMaster;
  persistFleetStore(store);

  // Supabase courses_master 동기화
  try {
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.from('courses_master').upsert({
        course_id: nextMaster.courseId,
        course_name: nextMaster.courseName,
        sport_type: nextMaster.sportType,
        total_courses: nextMaster.totalCourses || null,
        holes_metadata: nextMaster.holesMetadata || [],
        tee_box_specs: nextMaster.teeBoxSpecs || {},
        smart_caddy_tips: nextMaster.smartCaddyTips || {},
        today_condition: nextMaster.todayCondition || null,
        ota_version: nextMaster.otaVersion,
        updated_at: nextMaster.updatedAt,
      });
      await supabase
        .from('ai_fleet_proposals')
        .update({ status: 'APPROVED', reviewed_at: now })
        .eq('id', proposal.id);
    }
  } catch {}

  // 기여 유저에게 무료 AI 스캔권 +1장 자동 지급
  const awardedMemberCodes: string[] = [];
  for (const code of proposal.contributorCodes) {
    await awardScanCreditToMember(code, proposal.courseName, proposal.eventType);
    awardedMemberCodes.push(code);
  }

  return { ok: true, proposal, courseMaster: nextMaster, awardedMemberCodes };
}

export async function getMemberAiCredits(memberCode: string): Promise<AiScanCreditRecord> {
  const store = getFleetStore();
  const norm = memberCode.trim().toUpperCase();
  if (store.creditsByMember[norm]) {
    return store.creditsByMember[norm];
  }
  try {
    const supabase = getSupabaseClient();
    if (supabase) {
      const { data } = await supabase
        .from('ai_scan_credits')
        .select('*')
        .eq('member_code', norm)
        .maybeSingle();
      if (data) {
        const rec: AiScanCreditRecord = {
          memberCode: norm,
          credits: Number(data.credits || 0),
          notifications: Array.isArray(data.notifications) ? data.notifications : [],
          updatedAt: data.updated_at || new Date().toISOString(),
        };
        store.creditsByMember[norm] = rec;
        return rec;
      }
    }
  } catch {}
  return { memberCode: norm, credits: 0, notifications: [], updatedAt: new Date().toISOString() };
}

export async function getCourseMasterOta(courseId: string): Promise<CourseMasterOtaState | null> {
  const store = getFleetStore();
  if (store.coursesMaster[courseId]) {
    return store.coursesMaster[courseId];
  }
  try {
    const supabase = getSupabaseClient();
    if (supabase) {
      const { data } = await supabase
        .from('courses_master')
        .select('*')
        .eq('course_id', courseId)
        .maybeSingle();
      if (data) {
        const state: CourseMasterOtaState = {
          courseId: String(data.course_id),
          courseName: String(data.course_name),
          sportType: data.sport_type === 'GOLF' ? 'GOLF' : 'PARK',
          totalCourses: data.total_courses || undefined,
          holesMetadata: data.holes_metadata || [],
          teeBoxSpecs: data.tee_box_specs || {},
          smartCaddyTips: data.smart_caddy_tips || {},
          todayCondition: data.today_condition || undefined,
          otaVersion: Number(data.ota_version || 1),
          updatedAt: data.updated_at || new Date().toISOString(),
        };
        store.coursesMaster[courseId] = state;
        return state;
      }
    }
  } catch {}
  return null;
}

export async function getAiFleetAdminDashboard() {
  const store = getFleetStore();
  const totalCreditsAwarded = Object.values(store.creditsByMember).reduce((sum, r) => sum + (r.credits || 0), 0);
  return {
    queue: store.queue,
    proposals: store.proposals,
    coursesMaster: Object.values(store.coursesMaster),
    summary: {
      totalQueue: store.queue.length,
      pendingQueue: store.queue.filter((q) => q.status === 'PENDING').length,
      parkQueueCount: store.queue.filter((q) => q.sportType === 'PARK').length,
      golfQueueCount: store.queue.filter((q) => q.sportType === 'GOLF').length,
      pendingProposals: store.proposals.filter((p) => p.status === 'PENDING_REVIEW').length,
      approvedProposals: store.proposals.filter((p) => p.status === 'APPROVED').length,
      otaCoursesCount: Object.keys(store.coursesMaster).length,
      totalCreditsAwarded,
    },
  };
}
