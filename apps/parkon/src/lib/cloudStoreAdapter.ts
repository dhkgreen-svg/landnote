import fs from 'fs';
import path from 'path';
import os from 'os';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import baselineMembersData from '@/data/member_sync_baseline.json';

export const ROOMS_CACHE_FILE = path.join(os.tmpdir(), 'parkon_rooms_v2_cache.json');
export const MEMBER_SYNC_CACHE_FILE = path.join(os.tmpdir(), 'parkon_member_sync_v2_cache.json');
export const CLUBS_CACHE_FILE = path.join(os.tmpdir(), 'parkon_clubs_v2_cache.json');
export const HOST_BRANDS_CACHE_FILE = path.join(os.tmpdir(), 'parkon_host_brands_v1_cache.json');
export const HOST_TOURNAMENTS_CACHE_FILE = path.join(os.tmpdir(), 'parkon_host_tournaments_v1_cache.json');
export const ANALYTICS_V2_CACHE_FILE = path.join(os.tmpdir(), 'parkon_analytics_v2_logs.json');

const IS_HERMETIC_TEST = process.env.PARKON_HERMETIC_TEST === '1';
const CAN_READ_CLOUD = !IS_HERMETIC_TEST;
// 로컬 개발 서버(localhost)나 자동화 테스트가 실서버 Supabase 로그 테이블을 오염시키지 않도록 보호
const CAN_WRITE_CLOUD =
  !IS_HERMETIC_TEST &&
  (process.env.VERCEL === '1' || process.env.PARKON_ALLOW_CLOUD_WRITE === '1');

export const SIMULATED_TEST_NAMES = new Set([
  '테스트골퍼',
  '시뮬테스터',
  '김총무',
  '정총무',
  '플레이어',
  'プレイヤー',
  '파크골퍼',
  '일반 골퍼',
  '일반골퍼',
  '홍길동',
  '손오공',
  '본인',
  '조장',
  '조장(본인)',
  '게스트',
  '이지은(3040)',
  '1',
  'kk',
  'ㅏㅏ',
  // 10월 시뮬레이션 스크립트 연예인 더미 계정
  '강호동',
  '강호동(조장1)',
  '하동훈',
  '하동훈(조장2)',
  '유재석',
  '서장훈',
  '김희철',
  '이수근',
  '신동엽',
  '송지효',
  '조세호',
  '장이글',
  '김파키',
  '大谷翔平',
  '本間　宏一',
  '本間 宏一',
]);

export const SIMULATED_TEST_PHONES = new Set([
  '01012345678',
  '01098765432',
  '01055556666',
  '01055001000',
  '01055225522',
  '01077887788',
  '01099993399',
  '01012347788',
  '01099998888',
  '01009876543',
  '01055227788',
  '01000000000',
  '01088889999',
]);

const FAKE_TEST_ROUND_IDS = new Set([
  'round_rec_1',
  'round_suseong_sample',
  'round_kim_gumi_20261002',
  'round_live_1791117870020',
  'round_chronicle_4players_test',
  'round_plana_test_1',
  'round_ceo_photo_download_01',
  'round_verified_field_01',
  'round_fast_mock_02',
  'round_to_delete_03',
  'round_1791008874732',
  'round_1791008230171',
  'round_27h_abc_field',
  'round_27h_abc_test',
  'round_test_abc_multicourse',
  'round_1791111047887',
]);

export function isSimulatedTestUserName(rawName?: string | null): boolean {
  const clean = String(rawName || '')
    .replace(/\(본인\)/g, '')
    .trim();
  if (!clean) return true;
  if (SIMULATED_TEST_NAMES.has(clean)) return true;
  if (
    clean.includes('테스트') ||
    clean.includes('시뮬') ||
    clean.includes('더미') ||
    /^회원\d+$/i.test(clean) ||
    /^동반자\s*\d*$/i.test(clean) ||
    /^선수\s*\d*$/i.test(clean)
  ) {
    return true;
  }
  return false;
}

export function isValidRealPhoneDigits(rawPhone?: string | null): boolean {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (!digits || digits.length < 10 || digits.length > 11) return false;
  if (!digits.startsWith('010') && !digits.startsWith('011') && !digits.startsWith('016') && !digits.startsWith('017') && !digits.startsWith('018') && !digits.startsWith('019')) {
    return false;
  }
  if (SIMULATED_TEST_PHONES.has(digits)) return false;
  return true;
}

export function isSimulatedOrDummyMemberRecord(rec: any): boolean {
  if (!rec || typeof rec !== 'object') return true;
  const code = String(rec.memberCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.includes('SIM')) return true;

  const uName = String(rec.userName || rec.profile?.userName || '').trim();
  const cleanPhone = String(rec.phoneNumber || rec.userPhone || rec.profile?.phoneNumber || rec.profile?.phone || '').replace(/\D/g, '');
  const hasRealPhone = isValidRealPhoneDigits(cleanPhone);
  const realClubs = Array.isArray(rec.clubs)
    ? rec.clubs.filter((c: any) => c && c.id && c.id !== 'club-default-1' && c.name)
    : [];
  const realRounds = Array.isArray(rec.completedRounds)
    ? rec.completedRounds.filter((r: any) => r && r.id && !FAKE_TEST_ROUND_IDS.has(r.id) && r.isVirtual !== true && r.isOfficial !== false)
    : [];

  // 공식 대표님/오송 기준 계정은 실제 클럽·라운드 동기화 원본이므로 유지하되 가짜 전화번호만 별도 필터링
  const isMasterAccount = code === 'PKYA7788' || code === 'PKY7788' || code === 'PKYA5522' || code === 'PKY5522';
  if (isMasterAccount) return false;

  if (uName && uName !== '플레이어' && isSimulatedTestUserName(uName)) {
    return true;
  }
  if (cleanPhone && SIMULATED_TEST_PHONES.has(cleanPhone) && realClubs.length === 0) {
    return true;
  }
  // 이름도 기본값('플레이어'/빈값)이고 실제 전화번호·클럽·완주 기록이 모두 없는 빈 자동동기화 레코드 배제
  if ((!uName || uName === '플레이어') && !hasRealPhone && realClubs.length === 0 && realRounds.length === 0) {
    return true;
  }
  return false;
}

const SUPABASE_FALLBACK_URL = 'https://aoucvlpmhrqymziktevu.supabase.co';
const SUPABASE_FALLBACK_KEY = 'sb_publishable_LaugXgJoQNozOLkG14J-CQ_i8PJgJ6b';
const LOGS_TABLE = 'parkon_analytics_logs';

// Alphanumeric-only prefixes guaranteed to fall strictly within [prefix+'0', prefix+'z') in all collations
const PREFIX_HEARTBEAT = 'ahb0';
const PREFIX_HEARTBEAT_END = 'ahbz';
const PREFIX_PAGEVIEW = 'apv0';
const PREFIX_PAGEVIEW_END = 'apvz';
const PREFIX_ROOM = 'arm0';
const PREFIX_ROOM_END = 'armz';
const PREFIX_MEMBER = 'ams0';
const PREFIX_MEMBER_END = 'amsz';
const PREFIX_CLUB = 'acl0';
const PREFIX_CLUB_END = 'aclz';
const PREFIX_HOST = 'aho0';
const PREFIX_HOST_END = 'ahoz';
const PREFIX_HOST_TOURNAMENT = 'aht0';
const PREFIX_HOST_TOURNAMENT_END = 'ahtz';

let cachedSupabase: SupabaseClient | null = null;

export function recordCloudError(err: any): void {
  const msg = String(err?.message || err || '').trim();
  if (!msg) return;
  const g = globalThis as any;
  g.__parkonCloudError = { message: msg, at: Date.now() };
}

export function clearCloudError(): void {
  const g = globalThis as any;
  g.__parkonCloudError = null;
}

export function getCloudStorageStatus(): { cloudError: string | null; errorAt: number | null } {
  const g = globalThis as any;
  const info = g.__parkonCloudError;
  if (info && typeof info.message === 'string' && Date.now() - Number(info.at || 0) < 10 * 60 * 1000) {
    return { cloudError: info.message, errorAt: Number(info.at || 0) };
  }
  return { cloudError: null, errorAt: null };
}

export function getSharedSupabase(): SupabaseClient | null {
  if (!CAN_READ_CLOUD && !CAN_WRITE_CLOUD) return null;
  if (cachedSupabase) return cachedSupabase;
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || SUPABASE_FALLBACK_URL;
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    SUPABASE_FALLBACK_KEY;
  if (!url || !key) return null;
  try {
    cachedSupabase = createClient(url, key, { auth: { persistSession: false } });
    return cachedSupabase;
  } catch {
    return null;
  }
}

export function toSafeAlphaKey(raw: string, maxLen = 48): string {
  const cleaned = String(raw || 'anon')
    .toLowerCase()
    .replace(/z/g, 'y9')
    .replace(/[^a-y0-9]/g, '0');
  return (cleaned || '0').slice(0, maxLen);
}

interface CloudReadCacheEntry {
  ts: number;
  data?: any;
  inFlight?: Promise<any>;
}

function getCloudReadCacheMap(): Map<string, CloudReadCacheEntry> {
  const g = globalThis as any;
  if (!g.__parkonCloudReadCacheV1) {
    g.__parkonCloudReadCacheV1 = new Map<string, CloudReadCacheEntry>();
  }
  return g.__parkonCloudReadCacheV1;
}

export function invalidateCloudReadCache(keyPrefix?: string): void {
  const map = getCloudReadCacheMap();
  if (!keyPrefix) {
    map.clear();
    return;
  }
  Array.from(map.keys()).forEach((k) => {
    if (k.startsWith(keyPrefix)) map.delete(k);
  });
}

async function withCloudReadCache<T>(
  cacheKey: string,
  ttlMs: number,
  fetcher: () => Promise<T>
): Promise<T> {
  if (IS_HERMETIC_TEST || ttlMs <= 0) return fetcher();
  const map = getCloudReadCacheMap();
  const now = Date.now();
  const existing = map.get(cacheKey);
  if (existing && existing.data !== undefined && now - existing.ts < ttlMs) {
    return existing.data as T;
  }
  if (existing?.inFlight) {
    return existing.inFlight as Promise<T>;
  }
  const p = fetcher()
    .then((res) => {
      map.set(cacheKey, { ts: Date.now(), data: res });
      return res;
    })
    .catch((err) => {
      const cur = map.get(cacheKey);
      if (cur?.inFlight === p) map.delete(cacheKey);
      throw err;
    });
  map.set(cacheKey, { ts: existing?.ts || 0, data: existing?.data, inFlight: p });
  return p;
}

const BOT_UA_REGEX =
  /HeadlessChrome|Playwright|Puppeteer|PhantomJS|Googlebot|bingbot|Yeti|Daumoa|NaverBot|facebookexternalhit|Facebot|kakaotalk-scrap|Twitterbot|Slackbot|TelegramBot|Discordbot|vercel-screenshot|vercel-favicon|Lighthouse|curl\/|python-requests|Go-http-client|node-fetch/i;

const CRAWLER_IP_PREFIXES = [
  '74.125.',
  '66.249.',
  '66.220.',
  '173.252.',
  '157.55.',
  '40.77.',
  '207.46.',
  '34.219.',
  '23.81.',
  '151.115.',
  '192.179.',
];

export function isCrawlerIp(ip?: string): boolean {
  const s = String(ip || '').trim();
  if (!s) return false;
  return CRAWLER_IP_PREFIXES.some((pref) => s.startsWith(pref));
}

export function isAutomatedBotRequest(userAgent?: string, pathStr?: string, ip?: string): boolean {
  if (isCrawlerIp(ip)) return true;
  const ua = String(userAgent || '');
  if (ua && ua !== 'Unknown' && BOT_UA_REGEX.test(ua)) return true;
  if (
    pathStr &&
    (pathStr.startsWith('/_next') || pathStr.startsWith('/api/') || pathStr.startsWith('/admin'))
  ) {
    return true;
  }
  return false;
}

export function isSyntheticOrSystemLogRow(id?: string, pathStr?: string): boolean {
  const rid = String(id || '');
  const p = String(pathStr || '');
  // DB에 과거 삽입된 인위적 시드(base_0~159: 160건, usr_seed_0~55: 56건) 및 시스템 레코드 100% 차단
  if (
    rid.startsWith('base_') ||
    rid.startsWith('usr_seed_') ||
    rid.startsWith('sync_') ||
    rid.startsWith('sim_') ||
    rid.startsWith(PREFIX_HEARTBEAT) ||
    rid.startsWith(PREFIX_ROOM) ||
    rid.startsWith(PREFIX_MEMBER) ||
    rid.startsWith(PREFIX_CLUB)
  ) {
    return true;
  }
  if (
    p.startsWith('member_sync:') ||
    p.startsWith('msync:') ||
    p.startsWith('room:') ||
    p.startsWith('club:') ||
    p.startsWith('/_next') ||
    p.startsWith('/api/') ||
    p.startsWith('/admin')
  ) {
    return true;
  }
  return false;
}

/**
 * Supabase DB 용량(500MB) 및 Egress(5GB/월) 한도를 보호하기 위해
 * 클라우드 DB 행의 JSON 직렬화 시 대용량 Base64 data URI(data:image/ 등)를 제거합니다.
 * (외부 HTTP/HTTPS URL 이미지는 그대로 보존하며, 로컬 캐시에는 영향을 주지 않습니다.)
 */
function stripLargeDataUrisForCloud<T>(value: T): T {
  const seen = new WeakSet<object>();
  const walk = (node: unknown): unknown => {
    if (typeof node === 'string') {
      if (node.startsWith('data:image/') || (node.startsWith('data:') && node.length > 2048)) {
        return '';
      }
      return node;
    }
    if (Array.isArray(node)) {
      return node.map(walk).filter((item) => item !== '');
    }
    if (node && typeof node === 'object') {
      if (seen.has(node as object)) return undefined;
      seen.add(node as object);
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
        if (v === undefined) continue;
        out[k] = walk(v);
      }
      return out;
    }
    return node;
  };
  return walk(value) as T;
}

export interface ActiveClubSummaryPayload {
  id: string;
  name: string;
  region: string;
  homeCourseName: string;
  memberCount: number;
  presidentName: string;
  managerName: string;
  contactPhone: string;
  createdAt: string;
  description?: string;
}

export interface CloudActiveSession {
  visitorId: string;
  ip: string;
  userRegion: string;
  country: 'KR' | 'JP' | 'GLOBAL';
  userName: string;
  memberCode?: string;
  maskedPhone?: string;
  homeCourse?: string;
  isNamedUser: boolean;
  isKakaoUser: boolean;
  lastPing: number;
  path: string;
  userAgent?: string;
  clubsSummary?: ActiveClubSummaryPayload[];
}

export interface CloudVisitorLog {
  id: string;
  ip: string;
  userAgent: string;
  path: string;
  referrer: string;
  timestamp: number;
  dateStr: string;
  timeStr: string;
  userRegion?: string;
  homeCourse?: string;
  userName?: string;
  memberCode?: string;
  maskedPhone?: string;
  country?: 'KR' | 'JP' | 'GLOBAL';
  isAppInstall?: boolean;
  isKakaoUser?: boolean;
  kakaoId?: string;
  visitorId?: string;
  clubsSummary?: ActiveClubSummaryPayload[];
}

function unpackLogRow(row: any): CloudVisitorLog | null {
  if (!row || !row.id) return null;
  if (isSyntheticOrSystemLogRow(row.id, row.path)) return null;
  if (isAutomatedBotRequest(row.userAgent, row.path, row.ip)) return null;

  let ref = row.referrer || '';
  let vid: string | undefined;
  let kakao = false;
  let kid: string | undefined;
  let country: 'KR' | 'JP' | 'GLOBAL' | undefined;
  let mc: string | undefined;
  let ph: string | undefined;
  let clubsSummary: ActiveClubSummaryPayload[] | undefined;

  if (ref && String(ref).startsWith('{')) {
    try {
      const env = JSON.parse(ref);
      ref = env.ref ?? '';
      vid = env.vid || undefined;
      kakao = Boolean(env.kakao);
      kid = env.kid || undefined;
      country = env.country || undefined;
      mc = env.mc || undefined;
      ph = env.ph || undefined;
      if (Array.isArray(env.clubs) && env.clubs.length > 0) {
        clubsSummary = env.clubs;
      }
    } catch {}
  }

  const rawUserName = String(row.userName || '일반 골퍼').trim();
  // 시뮬레이션 더미 이름이 찍힌 과거 테스트 로그는 일반 익명 방문으로 정화하여 가짜 실명 회원 방지
  const safeUserName =
    rawUserName && rawUserName !== '일반 골퍼' && isSimulatedTestUserName(rawUserName)
      ? '일반 골퍼'
      : rawUserName || '일반 골퍼';

  return {
    id: String(row.id),
    ip: row.ip || '',
    userAgent: row.userAgent || '',
    path: row.path || '/',
    referrer: ref,
    timestamp: Number(row.timestamp || 0),
    dateStr: row.dateStr || '',
    timeStr: row.timeStr || '',
    userRegion: row.userRegion || '',
    homeCourse: row.homeCourse || '',
    userName: safeUserName,
    memberCode: mc,
    maskedPhone: ph,
    country,
    isAppInstall: Boolean(row.isAppInstall),
    isKakaoUser: kakao,
    kakaoId: kid,
    visitorId: vid,
    clubsSummary,
  };
}

// =========================================================
// 1. Real-Time Active Session Heartbeats (Cross-Instance)
// =========================================================
export async function upsertCloudHeartbeat(
  session: CloudActiveSession,
  dateStr: string,
  timeStr: string
): Promise<void> {
  if (!CAN_WRITE_CLOUD) return;
  const sb = getSharedSupabase();
  if (!sb) return;
  invalidateCloudReadCache('heartbeats:');
  const rowId = `${PREFIX_HEARTBEAT}${toSafeAlphaKey(session.visitorId, 44)}`;
  try {
    await sb.from(LOGS_TABLE).upsert(
      {
        id: rowId,
        ip: session.ip || '',
        userAgent: (session.userAgent || '').slice(0, 120),
        path: session.path || '/',
        referrer: JSON.stringify(session),
        timestamp: session.lastPing,
        dateStr,
        timeStr,
        userRegion: session.userRegion || '',
        homeCourse: session.homeCourse || '',
        userName: session.userName || '일반 골퍼',
        isAppInstall: false,
      },
      { onConflict: 'id' }
    );
  } catch {}
}

export async function removeCloudHeartbeat(visitorId: string): Promise<void> {
  if (!visitorId || !CAN_WRITE_CLOUD) return;
  const sb = getSharedSupabase();
  if (!sb) return;
  invalidateCloudReadCache('heartbeats:');
  const rowId = `${PREFIX_HEARTBEAT}${toSafeAlphaKey(visitorId, 44)}`;
  try {
    await sb.from(LOGS_TABLE).delete().eq('id', rowId);
  } catch {}
}

export async function fetchCloudHeartbeats(
  nowMs: number,
  ttlMs = 90 * 1000
): Promise<CloudActiveSession[]> {
  if (!CAN_READ_CLOUD) return [];
  const sb = getSharedSupabase();
  if (!sb) return [];
  try {
    const cutoff = nowMs - ttlMs;
    const rawRows = await withCloudReadCache<any[]>('heartbeats:raw', 15_000, async () => {
      const { data, error } = await sb
        .from(LOGS_TABLE)
        .select('id,ip,path,timestamp,userRegion,homeCourse,userName,referrer')
        .gte('id', PREFIX_HEARTBEAT)
        .lt('id', PREFIX_HEARTBEAT_END)
        .order('id', { ascending: true })
        .limit(500);
      if (error || !Array.isArray(data)) return [];
      return data;
    });

    const sessions: CloudActiveSession[] = [];
    for (const row of rawRows) {
      const ts = Number(row.timestamp || 0);
      if (ts < cutoff || nowMs - ts > ttlMs) continue;
      let parsed: Partial<CloudActiveSession> = {};
      if (row.referrer && String(row.referrer).startsWith('{')) {
        try {
          parsed = JSON.parse(row.referrer);
        } catch {}
      }
      if (isAutomatedBotRequest(parsed.userAgent, parsed.path || row.path, parsed.ip || row.ip)) {
        continue;
      }
      const rawName = (parsed.userName || row.userName || '일반 골퍼').trim();
      const safeName =
        rawName && rawName !== '일반 골퍼' && isSimulatedTestUserName(rawName)
          ? '일반 골퍼'
          : rawName || '일반 골퍼';
      sessions.push({
        visitorId: parsed.visitorId || row.id,
        ip: parsed.ip || row.ip || '',
        userRegion: parsed.userRegion || row.userRegion || '',
        country: parsed.country || (String(row.userRegion || '').includes('일본') ? 'JP' : 'KR'),
        userName: safeName,
        memberCode: parsed.memberCode,
        maskedPhone: parsed.maskedPhone,
        homeCourse: parsed.homeCourse || row.homeCourse || '',
        isNamedUser: safeName !== '일반 골퍼',
        isKakaoUser: Boolean(parsed.isKakaoUser),
        lastPing: ts,
        path: parsed.path || row.path || '/',
        userAgent: parsed.userAgent,
        clubsSummary: Array.isArray(parsed.clubsSummary) ? parsed.clubsSummary : undefined,
      });
    }

    if (CAN_WRITE_CLOUD && Math.random() < 0.15) {
      void Promise.resolve(
        sb
          .from(LOGS_TABLE)
          .delete()
          .gte('id', PREFIX_HEARTBEAT)
          .lt('id', PREFIX_HEARTBEAT_END)
          .lt('timestamp', nowMs - 10 * 60 * 1000)
      ).catch(() => {});
    }

    return sessions;
  } catch {
    return [];
  }
}

// =========================================================
// 2. Genuine Visitor Pageview Logs (12-Column Safe + PK Monotonic ID)
// =========================================================
export function makeMonotonicPageviewId(timestampMs: number): string {
  const tsDigits = String(Math.max(0, Math.floor(timestampMs))).padStart(15, '0');
  const randKey = toSafeAlphaKey(Math.random().toString(36).substring(2, 8), 6);
  return `${PREFIX_PAGEVIEW}${tsDigits}${randKey}`;
}

export async function insertCloudVisitorLog(log: CloudVisitorLog): Promise<void> {
  if (!CAN_WRITE_CLOUD) return;
  const sb = getSharedSupabase();
  if (!sb) return;
  const rowId = log.id.startsWith(PREFIX_PAGEVIEW) ? log.id : makeMonotonicPageviewId(log.timestamp);

  const envelope = JSON.stringify({
    ref: (log.referrer || '').slice(0, 140),
    vid: log.visitorId || '',
    kakao: Boolean(log.isKakaoUser),
    kid: log.kakaoId || '',
    country: log.country || 'KR',
    mc: log.memberCode || '',
    ph: log.maskedPhone || '',
    ...(Array.isArray(log.clubsSummary) && log.clubsSummary.length > 0
      ? { clubs: log.clubsSummary.slice(0, 6) }
      : {}),
  });

  try {
    await sb.from(LOGS_TABLE).insert([
      {
        id: rowId,
        ip: log.ip || '',
        userAgent: (log.userAgent || '').slice(0, 120),
        path: log.path || '/',
        referrer: envelope,
        timestamp: log.timestamp,
        dateStr: log.dateStr,
        timeStr: log.timeStr,
        userRegion: log.userRegion || '',
        homeCourse: log.homeCourse || '',
        userName: log.userName || '일반 골퍼',
        isAppInstall: Boolean(log.isAppInstall),
      },
    ]);
  } catch {}
}

async function fetchLegacyGenuineLogsOnce(sb: SupabaseClient): Promise<CloudVisitorLog[]> {
  const g = globalThis as any;
  if (Array.isArray(g.__parkonLegacyGenuineLogs)) {
    return g.__parkonLegacyGenuineLogs;
  }
  try {
    // 204,339건의 'sync_' 행을 PK B-Tree 범위(id < 'sync_' 및 id >= 'syncz')로 100% 우회하여 ~0.3초에 과거 진성 방문 로그만 로드!
    const COLS =
      'id,ip,userAgent,path,referrer,timestamp,dateStr,timeStr,userRegion,homeCourse,userName,isAppInstall';
    const [p1, p2, p3] = await Promise.all([
      sb.from(LOGS_TABLE).select(COLS).lt('id', 'sync_').order('id', { ascending: true }).range(0, 999),
      sb.from(LOGS_TABLE).select(COLS).lt('id', 'sync_').order('id', { ascending: true }).range(1000, 1999),
      sb.from(LOGS_TABLE).select(COLS).gte('id', 'syncz').order('id', { ascending: true }).range(0, 999),
    ]);
    const rawRows = [
      ...(Array.isArray(p1.data) ? p1.data : []),
      ...(Array.isArray(p2.data) ? p2.data : []),
      ...(Array.isArray(p3.data) ? p3.data : []),
    ];
    const legacyLogs: CloudVisitorLog[] = [];
    const seen = new Set<string>();
    for (const row of rawRows) {
      if (!row || !row.id || seen.has(row.id)) continue;
      // 신규 apv0 로그는 실시간 쿼리에서 별도 최신 조회하므로 불변 캐시에서는 제외
      if (String(row.id).startsWith(PREFIX_PAGEVIEW)) continue;
      const unpacked = unpackLogRow(row);
      if (unpacked) {
        seen.add(unpacked.id);
        legacyLogs.push(unpacked);
      }
    }
    if (rawRows.length > 0) {
      g.__parkonLegacyGenuineLogs = legacyLogs;
    }
    return legacyLogs;
  } catch {
    return [];
  }
}

export async function fetchCloudVisitorLogs(limit = 3000): Promise<CloudVisitorLog[]> {
  if (!CAN_READ_CLOUD) return [];
  const sb = getSharedSupabase();
  if (!sb) return [];
  return withCloudReadCache(`visitors:all:${limit}`, 30_000, async () => {
    try {
      const COLS =
        'id,ip,userAgent,path,referrer,timestamp,dateStr,timeStr,userRegion,homeCourse,userName,isAppInstall';
      const pageSize = 1000;

      const legacyPromise = fetchLegacyGenuineLogsOnce(sb);
      const apvResults: Array<{ data?: any[] | null; error?: any }> = [];
      for (let offset = 0; offset < limit; offset += pageSize) {
        const res = await sb
          .from(LOGS_TABLE)
          .select(COLS)
          .gte('id', PREFIX_PAGEVIEW)
          .lt('id', PREFIX_PAGEVIEW_END)
          .order('id', { ascending: false })
          .range(offset, Math.min(offset + pageSize, limit) - 1);
        apvResults.push(res);
        if (res.error || !Array.isArray(res.data) || res.data.length < pageSize) break;
      }
      const legacyLogs = await legacyPromise;

      const mergedMap = new Map<string, CloudVisitorLog>();
      for (const l of legacyLogs) {
        mergedMap.set(l.id, l);
      }
      let hadError = false;
      let hasSuccess = false;
      for (const res of apvResults) {
        if (res.error) {
          hadError = true;
          recordCloudError(res.error);
        } else if (Array.isArray(res.data)) {
          hasSuccess = true;
          for (const row of res.data) {
            const unpacked = unpackLogRow(row);
            if (unpacked) {
              mergedMap.set(unpacked.id, unpacked);
            }
          }
        }
      }
      if (hasSuccess && !hadError) {
        clearCloudError();
      }

      return Array.from(mergedMap.values()).sort((a, b) => a.timestamp - b.timestamp);
    } catch {
      return [];
    }
  });
}

// =========================================================
// 3. Shared Multiplayer Round Rooms (Cross-Instance)
// =========================================================
export function getSharedRoomsMemoryMap(): Map<string, any> {
  const g = globalThis as any;
  if (!g.__parkonRooms) {
    g.__parkonRooms = new Map<string, any>();
    try {
      if (fs.existsSync(ROOMS_CACHE_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(ROOMS_CACHE_FILE, 'utf-8'));
        if (parsed && typeof parsed === 'object') {
          for (const [k, v] of Object.entries(parsed)) {
            if (v && typeof v === 'object') {
              g.__parkonRooms.set(k, v);
            }
          }
        }
      }
    } catch {}
  }
  return g.__parkonRooms;
}

export function writeLocalRoomsCache(map: Map<string, any>): void {
  try {
    const obj: Record<string, any> = {};
    map.forEach((room, key) => {
      if (room && room.roomId && key === room.roomId) {
        obj[room.roomId] = room;
      }
    });
    fs.writeFileSync(ROOMS_CACHE_FILE, JSON.stringify(obj), 'utf-8');
  } catch {}
}

export async function upsertCloudRoomRecord(room: any): Promise<void> {
  if (!room || !room.roomId || String(room.roomId).startsWith('sim_room_')) return;
  const mem = getSharedRoomsMemoryMap();
  mem.set(room.roomId, room);
  if (room.roundId) mem.set(room.roundId, room);
  if (room.roundSession?.id) mem.set(room.roundSession.id, room);
  writeLocalRoomsCache(mem);
  invalidateCloudReadCache('rooms:');

  if (!CAN_WRITE_CLOUD) return;
  const sb = getSharedSupabase();
  if (!sb) return;
  const rowId = `${PREFIX_ROOM}${toSafeAlphaKey(room.roomId, 44)}`;
  const now = Number(room.updatedAt || Date.now());
  const d = new Date(now + 9 * 3600 * 1000);
  const dateStr = d.toISOString().slice(0, 10);
  const timeStr = d.toISOString().slice(11, 19);

  try {
    await sb.from(LOGS_TABLE).upsert(
      {
        id: rowId,
        ip: '',
        userAgent: room.status || 'STARTED',
        path: `room:${room.roomId}`,
        referrer: JSON.stringify(stripLargeDataUrisForCloud(room)),
        timestamp: now,
        dateStr,
        timeStr,
        userRegion: room.courseId || '',
        homeCourse: room.courseName || '',
        userName: room.leaderName || '조장',
        isAppInstall: false,
      },
      { onConflict: 'id' }
    );
  } catch {}
}

export async function fetchCloudRoomById(candidateIds: string[]): Promise<any | null> {
  if (!CAN_READ_CLOUD) return null;
  const sb = getSharedSupabase();
  if (!sb || candidateIds.length === 0) return null;
  const rowIds = Array.from(new Set(candidateIds.map((cid) => `${PREFIX_ROOM}${toSafeAlphaKey(cid, 44)}`)));
  try {
    const { data, error } = await sb
      .from(LOGS_TABLE)
      .select('id,referrer,timestamp')
      .in('id', rowIds)
      .limit(5);
    if (error || !Array.isArray(data) || data.length === 0) return null;
    const sorted = [...data].sort((a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0));
    const raw = sorted[0]?.referrer;
    if (raw && String(raw).startsWith('{')) {
      return JSON.parse(raw);
    }
  } catch {}
  return null;
}

export async function fetchAllCloudRooms(limit = 400): Promise<any[]> {
  return withCloudReadCache(`rooms:all:${limit}`, 15_000, async () => {
    const roomMap = new Map<string, any>();

    // 1) Local process memory & /tmp cache
    const mem = getSharedRoomsMemoryMap();
    mem.forEach((r, key) => {
      if (r && r.roomId && key === r.roomId && !String(r.roomId).startsWith('sim_room_')) {
        roomMap.set(r.roomId, r);
      }
    });

    // 2) Shared Supabase cloud rooms across all serverless instances (PK B-Tree range scan!)
    if (CAN_READ_CLOUD) {
      const sb = getSharedSupabase();
      if (sb) {
        try {
          const { data, error } = await sb
            .from(LOGS_TABLE)
            .select('id,referrer,timestamp')
            .gte('id', PREFIX_ROOM)
            .lt('id', PREFIX_ROOM_END)
            .order('id', { ascending: true })
            .limit(limit);

          if (!error && Array.isArray(data)) {
            for (const row of data) {
              if (row.referrer && String(row.referrer).startsWith('{')) {
                try {
                  const parsed = JSON.parse(row.referrer);
                  if (parsed && parsed.roomId && !String(parsed.roomId).startsWith('sim_room_')) {
                    const prev = roomMap.get(parsed.roomId);
                    if (!prev || Number(parsed.updatedAt || 0) >= Number(prev.updatedAt || 0)) {
                      roomMap.set(parsed.roomId, parsed);
                      mem.set(parsed.roomId, parsed);
                    }
                  }
                } catch {}
              }
            }
          }
        } catch {}
      }
    }

    return Array.from(roomMap.values());
  });
}

// =========================================================
// 4. Shared Member Sync Records (1 Upsert Row Per Member + Baseline Merge)
// =========================================================
function canonicalizeMemberSyncKey(rawCode: string): string {
  const c = String(rawCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (c.length === 7 && /^PKY[0-9]{4}$/.test(c)) {
    return `PKYA${c.slice(3)}`;
  }
  return c;
}

function mergeMemberRecords(older: any, newer: any): any {
  if (!older) return newer;
  if (!newer) return older;
  const clubMap = new Map<string, any>();
  (Array.isArray(older.clubs) ? older.clubs : []).forEach((c: any) => {
    if (c && c.id && c.id !== 'club-default-1') clubMap.set(c.id, c);
  });
  (Array.isArray(newer.clubs) ? newer.clubs : []).forEach((c: any) => {
    if (c && c.id && c.id !== 'club-default-1') clubMap.set(c.id, c);
  });
  const deletedSet = new Set<string>([
    ...(Array.isArray(older.deletedClubIds) ? older.deletedClubIds : []),
    ...(Array.isArray(newer.deletedClubIds) ? newer.deletedClubIds : []),
  ]);
  deletedSet.forEach((did) => clubMap.delete(did));

  const roundMap = new Map<string, any>();
  (Array.isArray(older.completedRounds) ? older.completedRounds : []).forEach((r: any) => {
    if (r && r.id && !FAKE_TEST_ROUND_IDS.has(r.id)) roundMap.set(r.id, r);
  });
  (Array.isArray(newer.completedRounds) ? newer.completedRounds : []).forEach((r: any) => {
    if (r && r.id && !FAKE_TEST_ROUND_IDS.has(r.id)) roundMap.set(r.id, r);
  });

  const tourneyMap = new Map<string, any>();
  (Array.isArray(older.openTournaments) ? older.openTournaments : []).forEach((t: any) => {
    if (t && t.id) tourneyMap.set(t.id, t);
  });
  (Array.isArray(newer.openTournaments) ? newer.openTournaments : []).forEach((t: any) => {
    if (t && t.id) tourneyMap.set(t.id, t);
  });

  return {
    ...older,
    ...newer,
    phoneNumber: newer.phoneNumber || older.phoneNumber,
    clubs: Array.from(clubMap.values()),
    completedRounds: Array.from(roundMap.values()),
    openTournaments: Array.from(tourneyMap.values()),
  };
}

export async function upsertCloudMemberSyncRecord(cleanCode: string, record: any): Promise<void> {
  if (!cleanCode || !record) return;
  if (isSimulatedOrDummyMemberRecord(record)) return;
  const normCode = canonicalizeMemberSyncKey(cleanCode);
  if (!normCode) return;

  // 1) 로컬 프로세스 메모리(__parkonMemberSyncV4) 및 /tmp 캐시에 즉시 반영 (단일 인스턴스 & 로컬 테스트 정합성 보장)
  try {
    const g = globalThis as any;
    if (g.__parkonMemberSyncV4 && typeof g.__parkonMemberSyncV4.set === 'function') {
      const merged = mergeMemberRecords(g.__parkonMemberSyncV4.get(normCode), record);
      g.__parkonMemberSyncV4.set(normCode, merged);
    }
    let diskObj: Record<string, any> = {};
    if (fs.existsSync(MEMBER_SYNC_CACHE_FILE)) {
      try {
        diskObj = JSON.parse(fs.readFileSync(MEMBER_SYNC_CACHE_FILE, 'utf-8')) || {};
      } catch {}
    }
    diskObj[normCode] = mergeMemberRecords(diskObj[normCode], record);
    fs.writeFileSync(MEMBER_SYNC_CACHE_FILE, JSON.stringify(diskObj), 'utf-8');
  } catch {}
  invalidateCloudReadCache('members:');

  if (!CAN_WRITE_CLOUD) return;
  const sb = getSharedSupabase();
  if (!sb) return;
  const rowId = `${PREFIX_MEMBER}${toSafeAlphaKey(normCode, 40)}`;
  const now = Date.now();
  const d = new Date(now + 9 * 3600 * 1000);
  const dateStr = d.toISOString().slice(0, 10);
  const timeStr = d.toISOString().slice(11, 19);

  try {
    await sb.from(LOGS_TABLE).upsert(
      {
        id: rowId,
        ip: '',
        userAgent: isValidRealPhoneDigits(record.phoneNumber) ? 'PHONE_VERIFIED' : 'MEMBER_SYNC',
        path: `msync:${normCode}`,
        referrer: JSON.stringify(stripLargeDataUrisForCloud(record)),
        timestamp: now,
        dateStr,
        timeStr,
        userRegion: record.profile?.region || record.profile?.city || '',
        homeCourse: record.memberCode || cleanCode,
        userName: record.userName || record.profile?.userName || '',
        isAppInstall: false,
      },
      { onConflict: 'id' }
    );
  } catch {}
}

export async function fetchCloudMemberSyncByCodes(candidateKeys: string[]): Promise<any | null> {
  if (!CAN_READ_CLOUD) return null;
  const sb = getSharedSupabase();
  if (!sb || candidateKeys.length === 0) return null;
  const rowIds = Array.from(
    new Set(
      candidateKeys
        .map((k) => canonicalizeMemberSyncKey(k))
        .filter(Boolean)
        .map((norm) => `${PREFIX_MEMBER}${toSafeAlphaKey(norm, 40)}`)
    )
  );
  if (rowIds.length === 0) return null;
  try {
    const { data, error } = await sb
      .from(LOGS_TABLE)
      .select('id,referrer,timestamp')
      .in('id', rowIds)
      .limit(5);
    if (!error && Array.isArray(data) && data.length > 0) {
      const sorted = [...data].sort((a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0));
      if (sorted[0]?.referrer) {
        return JSON.parse(sorted[0].referrer);
      }
    }
  } catch {}
  return null;
}

async function fetchLegacyVerifiedMembersOnce(sb: SupabaseClient): Promise<any[]> {
  const g = globalThis as any;
  if (Array.isArray(g.__parkonLegacyVerifiedMembers)) {
    return g.__parkonLegacyVerifiedMembers;
  }
  try {
    // 과거 sync_ 테이블 내 실제 가입 회원(멋여울 PKYJ7685, 이정일 PKYU1758) 단건 PK B-Tree 즉시 조회 (~0.1초)
    const [m1, m2] = await Promise.all([
      sb
        .from(LOGS_TABLE)
        .select('id,referrer,timestamp')
        .gte('id', 'sync_PKYJ7685_')
        .lt('id', 'sync_PKYJ7685z')
        .order('id', { ascending: false })
        .limit(1),
      sb
        .from(LOGS_TABLE)
        .select('id,referrer,timestamp')
        .gte('id', 'sync_PKYU1758_')
        .lt('id', 'sync_PKYU1758z')
        .order('id', { ascending: false })
        .limit(1),
    ]);
    const list: any[] = [];
    let hasErr = false;
    for (const res of [m1, m2]) {
      if (res.error) {
        hasErr = true;
        recordCloudError(res.error);
      }
      const raw = Array.isArray(res.data) ? res.data[0]?.referrer : null;
      if (raw && String(raw).startsWith('{')) {
        try {
          const parsed = JSON.parse(raw);
          if (!isSimulatedOrDummyMemberRecord(parsed)) list.push(parsed);
        } catch {}
      }
    }
    if (!hasErr) {
      g.__parkonLegacyVerifiedMembers = list;
    }
    return list;
  } catch {
    return [];
  }
}

export async function fetchAllCloudMemberSyncRecords(limit = 3000): Promise<any[]> {
  return withCloudReadCache(`members:all:${limit}`, 45_000, async () => {
    const map = new Map<string, any>();

    // 1) 번들된 공식 기준 회원(김대희 + 나우골프, 오송 등) 기본 적재 (허메틱 테스트 시에는 격리)
    if (!IS_HERMETIC_TEST && baselineMembersData && typeof baselineMembersData === 'object') {
      for (const [k, v] of Object.entries(baselineMembersData)) {
        if (v && typeof v === 'object' && !isSimulatedOrDummyMemberRecord(v)) {
          const key = canonicalizeMemberSyncKey((v as any).memberCode || k);
          if (key) {
            map.set(key, mergeMemberRecords(map.get(key), v));
          }
        }
      }
    }

    // 2) 현재 인스턴스 메모리(`__parkonMemberSyncV4`) 및 로컬 /tmp v2 캐시 오버레이
    const g = globalThis as any;
    if (g.__parkonMemberSyncV4 && typeof g.__parkonMemberSyncV4.forEach === 'function') {
      g.__parkonMemberSyncV4.forEach((v: any, k: string) => {
        if (v && typeof v === 'object' && !isSimulatedOrDummyMemberRecord(v)) {
          const key = canonicalizeMemberSyncKey(v.memberCode || k);
          if (key) map.set(key, mergeMemberRecords(map.get(key), v));
        }
      });
    }
    try {
      if (fs.existsSync(MEMBER_SYNC_CACHE_FILE)) {
        const diskObj = JSON.parse(fs.readFileSync(MEMBER_SYNC_CACHE_FILE, 'utf-8'));
        for (const [k, v] of Object.entries(diskObj)) {
          if (v && typeof v === 'object' && !isSimulatedOrDummyMemberRecord(v)) {
            const key = canonicalizeMemberSyncKey((v as any).memberCode || k);
            if (key) map.set(key, mergeMemberRecords(map.get(key), v));
          }
        }
      }
    } catch {}

    // 3) Shared Supabase cloud member records (PK B-Tree range scan on ams0..amsz + legacy verified)
    if (CAN_READ_CLOUD) {
      const sb = getSharedSupabase();
      if (sb) {
        try {
          const pageSize = 1000;
          const legacyPromise = fetchLegacyVerifiedMembersOnce(sb);
          const amsResults: Array<{ data?: any[] | null; error?: any }> = [];
          for (let offset = 0; offset < limit; offset += pageSize) {
            const res = await sb
              .from(LOGS_TABLE)
              .select('id,referrer,timestamp')
              .gte('id', PREFIX_MEMBER)
              .lt('id', PREFIX_MEMBER_END)
              .order('id', { ascending: true })
              .range(offset, Math.min(offset + pageSize, limit) - 1);
            amsResults.push(res);
            if (res.error || !Array.isArray(res.data) || res.data.length < pageSize) break;
          }
          const legacyRecs = await legacyPromise;

          for (const rec of legacyRecs) {
            const key = canonicalizeMemberSyncKey(rec?.memberCode || '');
            if (key) map.set(key, mergeMemberRecords(map.get(key), rec));
          }

          let amsHadErr = false;
          let amsHasSuccess = false;
          for (const amsRes of amsResults) {
            if (amsRes.error) {
              amsHadErr = true;
              recordCloudError(amsRes.error);
            } else if (Array.isArray(amsRes.data)) {
              amsHasSuccess = true;
              for (const row of amsRes.data) {
                if (row.referrer && String(row.referrer).startsWith('{')) {
                  try {
                    const rec = JSON.parse(row.referrer);
                    if (isSimulatedOrDummyMemberRecord(rec)) continue;
                    const key = canonicalizeMemberSyncKey(rec?.memberCode || row.id);
                    if (key) {
                      map.set(key, mergeMemberRecords(map.get(key), rec));
                    }
                  } catch {}
                }
              }
            }
          }
          if (amsHasSuccess && !amsHadErr) {
            clearCloudError();
          }
        } catch {}
      }
    }

    return Array.from(map.values());
  });
}

// =========================================================
// 5. Shared Club Master & Roster / Pending Sync (Cross-Device Invite & 1-Tap Claim)
// =========================================================
function cleanBasePersonName(raw?: string | null): string {
  return String(raw || '')
    .replace(/\(본인\)|\(게스트\)|\[게스트\]/g, '')
    .trim();
}

export function stripHeavyClubPayload(rawClub: any): any {
  if (!rawClub || typeof rawClub !== 'object') return rawClub;
  const copy = { ...rawClub };
  if (Array.isArray(copy.chronicles)) {
    copy.chronicles = copy.chronicles.slice(0, 40).map((chr: any) => {
      if (!chr || typeof chr !== 'object') return chr;
      const cCopy = { ...chr };
      if (Array.isArray(cCopy.photos)) {
        cCopy.photos = cCopy.photos.filter(
          (u: any) => typeof u === 'string' && (!u.startsWith('data:') || u.length < 4000)
        );
      }
      if (Array.isArray(cCopy.quickScoreGroups)) {
        cCopy.quickScoreGroups = cCopy.quickScoreGroups.map((g: any) => {
          if (!g || typeof g !== 'object') return g;
          const { sourceImageDataUrl, ...restGroup } = g;
          return restGroup;
        });
      }
      return cCopy;
    });
  }
  return copy;
}

export function mergeCloudClubObjects(older: any, newer: any): any {
  if (!older) return stripHeavyClubPayload(newer);
  if (!newer) return stripHeavyClubPayload(older);

  const removedNames = Array.from(
    new Set<string>([
      ...(Array.isArray(newer.removedMemberNames) ? newer.removedMemberNames : []),
    ])
  );
  const removedCleanSet = new Set(removedNames.map((n) => cleanBasePersonName(n)).filter(Boolean));
  const rejectedPendingIds = Array.from(
    new Set<string>([
      ...(Array.isArray(older.rejectedPendingIds) ? older.rejectedPendingIds : []),
      ...(Array.isArray(newer.rejectedPendingIds) ? newer.rejectedPendingIds : []),
    ])
  );
  const rejectedPendingSet = new Set(rejectedPendingIds);

  // Merge members: preserve phone numbers, confirmed status, and memberCode linked from member devices
  const oldMembers: any[] = Array.isArray(older.members) ? older.members : [];
  const newMembers: any[] = Array.isArray(newer.members) ? newer.members : [];
  const mergedMembersMap = new Map<string, any>();

  const upsertMemberRow = (m: any, isNewerSource: boolean) => {
    if (!m || !m.name) return;
    const cleanN = cleanBasePersonName(m.name);
    if (!cleanN || removedCleanSet.has(cleanN)) return;
    const prev = mergedMembersMap.get(cleanN);
    if (!prev) {
      mergedMembersMap.set(cleanN, { ...m });
      return;
    }
    const prevPhoneDigits = String(prev.phone || '').replace(/\D/g, '');
    const nextPhoneDigits = String(m.phone || '').replace(/\D/g, '');
    const bestPhone =
      nextPhoneDigits.length >= 10
        ? m.phone
        : prevPhoneDigits.length >= 10
        ? prev.phone
        : m.phone || prev.phone || '';
    const bestConfirmed =
      prev.rosterStatus === 'CONFIRMED' ||
      m.rosterStatus === 'CONFIRMED' ||
      String(bestPhone).replace(/\D/g, '').length >= 10;
    const bestIsOffline =
      prev.isOfflineMember === false || m.isOfflineMember === false
        ? false
        : Boolean(m.isOfflineMember ?? prev.isOfflineMember);
    const bestCode =
      (isNewerSource ? m.memberCode || prev.memberCode : prev.memberCode || m.memberCode) || undefined;

    mergedMembersMap.set(cleanN, {
      ...prev,
      ...(isNewerSource ? m : {}),
      phone: bestPhone,
      ...(bestCode ? { memberCode: bestCode } : {}),
      isOfflineMember: bestIsOffline,
      rosterStatus: bestConfirmed ? 'CONFIRMED' : m.rosterStatus || prev.rosterStatus || 'PROVISIONAL',
    });
  };

  oldMembers.forEach((m) => upsertMemberRow(m, false));
  newMembers.forEach((m) => upsertMemberRow(m, true));
  const mergedMembers = Array.from(mergedMembersMap.values());
  const activeMemberNames = new Set(mergedMembers.map((m) => cleanBasePersonName(m.name)));

  // Merge pendingMembers: union of older + newer excluding already-approved or explicitly rejected applicants
  const pendingMap = new Map<string, any>();
  const addPending = (p: any) => {
    if (!p || !p.name) return;
    const cleanN = cleanBasePersonName(p.name);
    if (!cleanN || activeMemberNames.has(cleanN)) return;
    if (p.id && rejectedPendingSet.has(p.id)) return;
    const key = cleanN + '_' + String(p.phone || '').replace(/\D/g, '').slice(-4);
    pendingMap.set(key, { ...(pendingMap.get(key) || {}), ...p });
  };

  // If newer explicitly passed wipePendingId, add to rejected set
  (Array.isArray(older.pendingMembers) ? older.pendingMembers : []).forEach(addPending);
  (Array.isArray(newer.pendingMembers) ? newer.pendingMembers : []).forEach(addPending);

  const oldChron: any[] = Array.isArray(older.chronicles) ? older.chronicles : [];
  const newChron: any[] = Array.isArray(newer.chronicles) ? newer.chronicles : [];
  const chronMap = new Map<string, any>();
  oldChron.forEach((c) => c?.id && chronMap.set(c.id, c));
  newChron.forEach((c) => c?.id && chronMap.set(c.id, { ...(chronMap.get(c.id) || {}), ...c }));

  return stripHeavyClubPayload({
    ...older,
    ...newer,
    members: mergedMembers,
    memberCount: mergedMembers.length || newer.memberCount || older.memberCount || 1,
    pendingMembers: Array.from(pendingMap.values()),
    rejectedPendingIds,
    removedMemberNames: removedNames,
    ...(chronMap.size > 0 ? { chronicles: Array.from(chronMap.values()) } : {}),
    updatedAt: new Date().toISOString(),
  });
}

export function getSharedClubsMemoryMap(): Map<string, any> {
  const g = globalThis as any;
  if (!g.__parkonSharedClubsV1) {
    g.__parkonSharedClubsV1 = new Map<string, any>();
    try {
      if (fs.existsSync(CLUBS_CACHE_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(CLUBS_CACHE_FILE, 'utf-8'));
        if (parsed && typeof parsed === 'object') {
          for (const [k, v] of Object.entries(parsed)) {
            if (v && typeof v === 'object' && k !== 'club-default-1') {
              g.__parkonSharedClubsV1.set(k, v);
            }
          }
        }
      }
    } catch {}
  }
  return g.__parkonSharedClubsV1;
}

function writeLocalClubsCache(map: Map<string, any>): void {
  try {
    const obj: Record<string, any> = {};
    map.forEach((v, k) => {
      if (v && v.id && v.id !== 'club-default-1') obj[k] = v;
    });
    fs.writeFileSync(CLUBS_CACHE_FILE, JSON.stringify(obj), 'utf-8');
  } catch {}
}

export async function upsertCloudClubRecord(rawClub: any): Promise<any | null> {
  if (!rawClub || !rawClub.id || rawClub.id === 'club-default-1' || !rawClub.name) return null;
  if (isSimulatedTestUserName(rawClub.name)) return null;

  const mem = getSharedClubsMemoryMap();
  const prev = mem.get(rawClub.id);
  const merged = mergeCloudClubObjects(prev, rawClub);
  mem.set(rawClub.id, merged);
  writeLocalClubsCache(mem);
  invalidateCloudReadCache('clubs:');

  if (CAN_WRITE_CLOUD) {
    const sb = getSharedSupabase();
    if (sb) {
      const rowId = `${PREFIX_CLUB}${toSafeAlphaKey(rawClub.id, 44)}`;
      const now = Date.now();
      const d = new Date(now + 9 * 3600 * 1000);
      const dateStr = d.toISOString().slice(0, 10);
      const timeStr = d.toISOString().slice(11, 19);
      try {
        await sb.from(LOGS_TABLE).upsert(
          {
            id: rowId,
            ip: '',
            userAgent: 'CLUB_MASTER',
            path: `club:${rawClub.id}`,
            referrer: JSON.stringify(stripLargeDataUrisForCloud(merged)),
            timestamp: now,
            dateStr,
            timeStr,
            userRegion: merged.region || '',
            homeCourse: merged.homeCourseName || '',
            userName: merged.name || '',
            isAppInstall: false,
          },
          { onConflict: 'id' }
        );
      } catch {}
    }
  }

  return merged;
}

export async function fetchAllCloudClubs(limit = 200): Promise<any[]> {
  return withCloudReadCache(`clubs:all:${limit}`, 45_000, async () => {
    const clubMap = new Map<string, any>();

    // 1) Local process memory & /tmp cache
    const mem = getSharedClubsMemoryMap();
    mem.forEach((c) => {
      if (c && c.id && c.id !== 'club-default-1' && c.name) {
        clubMap.set(c.id, c);
      }
    });

    // 2) Zero-Egress local fallback clubs (bundled baseline '나우골프' & in-memory member records; no full Supabase member scan)
    const mergeEmbeddedClubsFromRecord = (rec: any) => {
      if (!rec || typeof rec !== 'object') return;
      const deletedSet = new Set<string>(Array.isArray(rec?.deletedClubIds) ? rec.deletedClubIds : []);
      if (Array.isArray(rec?.clubs)) {
        for (const c of rec.clubs) {
          if (!c || !c.id || c.id === 'club-default-1' || !c.name || deletedSet.has(c.id)) continue;
          clubMap.set(c.id, mergeCloudClubObjects(clubMap.get(c.id), c));
        }
      }
    };
    if (!IS_HERMETIC_TEST && baselineMembersData && typeof baselineMembersData === 'object') {
      for (const v of Object.values(baselineMembersData)) {
        if (v && typeof v === 'object' && !isSimulatedOrDummyMemberRecord(v)) {
          mergeEmbeddedClubsFromRecord(v);
        }
      }
    }
    const g = globalThis as any;
    if (g.__parkonMemberSyncV4 && typeof g.__parkonMemberSyncV4.forEach === 'function') {
      g.__parkonMemberSyncV4.forEach((v: any) => {
        if (v && typeof v === 'object' && !isSimulatedOrDummyMemberRecord(v)) {
          mergeEmbeddedClubsFromRecord(v);
        }
      });
    }

    // 3) Dedicated acl0..aclz cloud club rows (highest priority / freshest invite & claim state)
    if (CAN_READ_CLOUD) {
      const sb = getSharedSupabase();
      if (sb) {
        try {
          const { data, error } = await sb
            .from(LOGS_TABLE)
            .select('id,referrer,timestamp')
            .gte('id', PREFIX_CLUB)
            .lt('id', PREFIX_CLUB_END)
            .order('id', { ascending: true })
            .limit(limit);
          if (!error && Array.isArray(data)) {
            for (const row of data) {
              if (row.referrer && String(row.referrer).startsWith('{')) {
                try {
                  const parsed = JSON.parse(row.referrer);
                  if (parsed && parsed.id && parsed.id !== 'club-default-1' && parsed.name) {
                    const merged = mergeCloudClubObjects(clubMap.get(parsed.id), parsed);
                    clubMap.set(parsed.id, merged);
                    mem.set(parsed.id, merged);
                  }
                } catch {}
              }
            }
          }
        } catch {}
      }
    }

    return Array.from(clubMap.values());
  });
}

export async function fetchCloudClubById(clubId: string): Promise<any | null> {
  if (!clubId || clubId === 'club-default-1') return null;
  return withCloudReadCache(`clubs:byId:${clubId}`, 15_000, async () => {
    const mem = getSharedClubsMemoryMap();
    let candidate: any | null = mem.get(clubId) || null;

    if (!IS_HERMETIC_TEST && baselineMembersData && typeof baselineMembersData === 'object') {
      for (const rec of Object.values(baselineMembersData)) {
        const clubs = Array.isArray((rec as any)?.clubs) ? (rec as any).clubs : [];
        for (const c of clubs) {
          if (c && c.id === clubId && c.name) {
            candidate = mergeCloudClubObjects(candidate, c);
          }
        }
      }
    }

    if (CAN_READ_CLOUD) {
      const sb = getSharedSupabase();
      if (sb) {
        try {
          const rowId = `${PREFIX_CLUB}${toSafeAlphaKey(clubId, 44)}`;
          const { data, error } = await sb
            .from(LOGS_TABLE)
            .select('id,referrer,timestamp')
            .eq('id', rowId)
            .maybeSingle();
          if (!error && data?.referrer && String(data.referrer).startsWith('{')) {
            try {
              const parsed = JSON.parse(data.referrer);
              if (parsed && parsed.id === clubId && parsed.name) {
                const merged = mergeCloudClubObjects(candidate, parsed);
                mem.set(clubId, merged);
                return merged;
              }
            } catch {}
          }
        } catch {}
      }
    }

    if (candidate) return candidate;

    // Fallback for unmigrated legacy clubs embedded inside other member sync records
    const all = await fetchAllCloudClubs();
    return all.find((c) => c.id === clubId) || null;
  });
}

// =========================================================================
// TOURNAMENT HOST BRANDS & CHRONICLE STORAGE (유튜버·기업 대회 주최관)
// =========================================================================
function getHostBrandsMemoryMap(): Map<string, any> {
  const g = globalThis as any;
  if (!g.__parkonHostBrandsV1) {
    g.__parkonHostBrandsV1 = new Map<string, any>();
    try {
      if (fs.existsSync(HOST_BRANDS_CACHE_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(HOST_BRANDS_CACHE_FILE, 'utf-8'));
        if (parsed && typeof parsed === 'object') {
          for (const [k, v] of Object.entries(parsed)) {
            if (v && typeof v === 'object') g.__parkonHostBrandsV1.set(k, v);
          }
        }
      }
    } catch {}
  }
  return g.__parkonHostBrandsV1;
}

function writeHostBrandsCache(map: Map<string, any>): void {
  try {
    const obj: Record<string, any> = {};
    map.forEach((v, k) => {
      if (v && v.slug) obj[k] = v;
    });
    fs.writeFileSync(HOST_BRANDS_CACHE_FILE, JSON.stringify(obj), 'utf-8');
  } catch {}
}

function getHostTournamentsMemoryMap(): Map<string, any> {
  const g = globalThis as any;
  if (!g.__parkonHostTournamentsV1) {
    g.__parkonHostTournamentsV1 = new Map<string, any>();
    try {
      if (fs.existsSync(HOST_TOURNAMENTS_CACHE_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(HOST_TOURNAMENTS_CACHE_FILE, 'utf-8'));
        if (parsed && typeof parsed === 'object') {
          for (const [k, v] of Object.entries(parsed)) {
            if (v && typeof v === 'object') g.__parkonHostTournamentsV1.set(k, v);
          }
        }
      }
    } catch {}
  }
  return g.__parkonHostTournamentsV1;
}

function writeHostTournamentsCache(map: Map<string, any>): void {
  try {
    const obj: Record<string, any> = {};
    map.forEach((v, k) => {
      if (v && v.id) obj[k] = v;
    });
    fs.writeFileSync(HOST_TOURNAMENTS_CACHE_FILE, JSON.stringify(obj), 'utf-8');
  } catch {}
}

export async function fetchAllCloudHostBrands(limit = 200): Promise<any[]> {
  const brandMap = new Map<string, any>();
  const mem = getHostBrandsMemoryMap();
  mem.forEach((b, k) => {
    if (b && b.slug) brandMap.set(k, b);
  });

  if (CAN_READ_CLOUD) {
    const sb = getSharedSupabase();
    if (sb) {
      try {
        const { data, error } = await sb
          .from(LOGS_TABLE)
          .select('id,referrer,timestamp')
          .gte('id', PREFIX_HOST)
          .lt('id', PREFIX_HOST_END)
          .order('timestamp', { ascending: false })
          .limit(limit);
        if (!error && Array.isArray(data)) {
          for (const row of data) {
            if (row.referrer && String(row.referrer).startsWith('{')) {
              try {
                const parsed = JSON.parse(row.referrer);
                if (parsed && parsed.slug) {
                  brandMap.set(parsed.slug, parsed);
                  mem.set(parsed.slug, parsed);
                }
              } catch {}
            }
          }
        }
      } catch {}
    }
  }

  return Array.from(brandMap.values()).sort((a, b) =>
    String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
  );
}

export async function fetchCloudHostBrandBySlug(slug: string): Promise<any | null> {
  const cleanSlug = String(slug || '').trim().toLowerCase();
  if (!cleanSlug) return null;
  const mem = getHostBrandsMemoryMap();
  if (mem.has(cleanSlug)) {
    const local = mem.get(cleanSlug);
    if (!CAN_READ_CLOUD) return local;
  }

  if (CAN_READ_CLOUD) {
    const sb = getSharedSupabase();
    if (sb) {
      try {
        const rowId = `${PREFIX_HOST}${toSafeAlphaKey(cleanSlug, 44)}`;
        const { data, error } = await sb
          .from(LOGS_TABLE)
          .select('referrer')
          .eq('id', rowId)
          .maybeSingle();
        if (!error && data?.referrer && String(data.referrer).startsWith('{')) {
          const parsed = JSON.parse(data.referrer);
          mem.set(cleanSlug, parsed);
          return parsed;
        }
      } catch {}
    }
  }
  return mem.get(cleanSlug) || null;
}

export async function upsertCloudHostBrand(brand: any): Promise<any | null> {
  if (!brand || !brand.slug || !brand.brandName) return null;
  const cleanSlug = String(brand.slug).trim().toLowerCase();
  const nextBrand = {
    ...brand,
    slug: cleanSlug,
    updatedAt: new Date().toISOString(),
  };

  const mem = getHostBrandsMemoryMap();
  mem.set(cleanSlug, nextBrand);
  writeHostBrandsCache(mem);

  if (CAN_WRITE_CLOUD) {
    const sb = getSharedSupabase();
    if (sb) {
      const rowId = `${PREFIX_HOST}${toSafeAlphaKey(cleanSlug, 44)}`;
      const now = Date.now();
      const d = new Date(now + 9 * 3600 * 1000);
      try {
        await sb.from(LOGS_TABLE).upsert(
          {
            id: rowId,
            ip: '',
            userAgent: 'HOST_BRAND',
            path: `host:${cleanSlug}`,
            referrer: JSON.stringify(stripLargeDataUrisForCloud(nextBrand)),
            timestamp: now,
            dateStr: d.toISOString().slice(0, 10),
            timeStr: d.toISOString().slice(11, 19),
            userRegion: '',
            homeCourse: '',
            userName: nextBrand.brandName || '',
            isAppInstall: false,
          },
          { onConflict: 'id' }
        );
      } catch {}
    }
  }

  return nextBrand;
}

export async function fetchCloudHostTournamentById(
  hostSlug: string,
  tournamentId: string
): Promise<any | null> {
  const cleanSlug = String(hostSlug || '').trim().toLowerCase();
  const cleanId = String(tournamentId || '').trim();
  if (!cleanSlug || !cleanId) return null;

  const memKey = `${cleanSlug}::${cleanId}`;
  const mem = getHostTournamentsMemoryMap();

  if (CAN_READ_CLOUD) {
    const sb = getSharedSupabase();
    if (sb) {
      try {
        const rowId = `${PREFIX_HOST_TOURNAMENT}${toSafeAlphaKey(`${cleanSlug}_${cleanId}`, 44)}`;
        const { data, error } = await sb
          .from(LOGS_TABLE)
          .select('referrer')
          .eq('id', rowId)
          .maybeSingle();
        if (!error && data?.referrer && String(data.referrer).startsWith('{')) {
          const parsed = JSON.parse(data.referrer);
          mem.set(memKey, parsed);
          return parsed;
        }
      } catch {}
    }
  }
  return mem.get(memKey) || null;
}

export async function upsertCloudHostTournament(
  hostSlug: string,
  record: any
): Promise<{ tournament: any; host: any } | null> {
  const cleanSlug = String(hostSlug || '').trim().toLowerCase();
  if (!cleanSlug || !record?.id || !record?.title) return null;

  const host = await fetchCloudHostBrandBySlug(cleanSlug);
  if (!host) return null;

  const entries = Array.isArray(record.entries) ? record.entries : [];
  const sortedEntries = [...entries].sort(
    (a, b) => (Number(a.rank) || 9999) - (Number(b.rank) || 9999) || (Number(a.totalScore) || 999) - (Number(b.totalScore) || 999)
  );
  const topWinner = sortedEntries[0];
  const nextTournament = {
    ...record,
    hostSlug: cleanSlug,
    entries: sortedEntries,
    totalParticipants:
      Number(record.totalParticipants) > 0 ? Number(record.totalParticipants) : sortedEntries.length,
    winnerName: record.winnerName || topWinner?.playerName || '미정',
    winnerScore: Number(record.winnerScore) || topWinner?.totalScore || 0,
    hasDetailedEntries: sortedEntries.length > 0,
    updatedAt: new Date().toISOString(),
    createdAt: record.createdAt || new Date().toISOString(),
  };

  const mem = getHostTournamentsMemoryMap();
  mem.set(`${cleanSlug}::${nextTournament.id}`, nextTournament);
  writeHostTournamentsCache(mem);

  if (CAN_WRITE_CLOUD) {
    const sb = getSharedSupabase();
    if (sb) {
      const rowId = `${PREFIX_HOST_TOURNAMENT}${toSafeAlphaKey(`${cleanSlug}_${nextTournament.id}`, 44)}`;
      const now = Date.now();
      const d = new Date(now + 9 * 3600 * 1000);
      try {
        await sb.from(LOGS_TABLE).upsert(
          {
            id: rowId,
            ip: '',
            userAgent: 'HOST_TOURNAMENT',
            path: `host_t:${cleanSlug}:${nextTournament.id}`,
            referrer: JSON.stringify(stripLargeDataUrisForCloud(nextTournament)),
            timestamp: now,
            dateStr: d.toISOString().slice(0, 10),
            timeStr: d.toISOString().slice(11, 19),
            userRegion: '',
            homeCourse: nextTournament.courseName || '',
            userName: nextTournament.title || '',
            isAppInstall: false,
          },
          { onConflict: 'id' }
        );
      } catch {}
    }
  }

  const summaryItem = {
    id: nextTournament.id,
    editionLabel: nextTournament.editionLabel || '공식 대회',
    title: nextTournament.title,
    heldAt: nextTournament.heldAt || new Date().toISOString().slice(0, 10),
    courseName: nextTournament.courseName || '파크골프장',
    totalParticipants: nextTournament.totalParticipants,
    winnerName: nextTournament.winnerName,
    winnerScore: nextTournament.winnerScore,
    sourceType: nextTournament.sourceType || 'EXCEL',
    ...(nextTournament.youtubeUrl ? { youtubeUrl: nextTournament.youtubeUrl } : {}),
    ...(nextTournament.notes ? { notes: nextTournament.notes } : {}),
    hasDetailedEntries: sortedEntries.length > 0,
  };

  const prevSummaries = Array.isArray(host.tournamentSummaries) ? host.tournamentSummaries : [];
  const nextSummaries = [
    summaryItem,
    ...prevSummaries.filter((s: any) => s && s.id !== summaryItem.id),
  ].sort((a: any, b: any) => String(b.heldAt || '').localeCompare(String(a.heldAt || '')));

  const updatedHost = await upsertCloudHostBrand({
    ...host,
    tournamentSummaries: nextSummaries,
  });

  return { tournament: nextTournament, host: updatedHost || host };
}

export async function mergeCloudHostTournamentEntries(
  hostSlug: string,
  tournamentId: string,
  incomingEntries: any[],
  staffName?: string
): Promise<{ tournament: any; host: any } | null> {
  const cleanSlug = String(hostSlug || '').trim().toLowerCase();
  const existing = await fetchCloudHostTournamentById(cleanSlug, tournamentId);
  if (!existing) return null;

  const entryMap = new Map<string, any>();
  const makeKey = (e: any) =>
    `${String(e?.groupNumber || '').trim().toUpperCase()}::${String(e?.playerName || '').trim()}`;

  (Array.isArray(existing.entries) ? existing.entries : []).forEach((e: any) => {
    if (e?.playerName) entryMap.set(makeKey(e), e);
  });

  (Array.isArray(incomingEntries) ? incomingEntries : []).forEach((e: any, idx: number) => {
    const cleanName = String(e?.playerName || '').trim();
    if (!cleanName || !(Number(e?.totalScore) > 0)) return;
    const key = makeKey(e);
    entryMap.set(key, {
      ...e,
      id: e.id || `he_staff_${Date.now()}_${idx}`,
      playerName: cleanName,
      totalScore: Number(e.totalScore),
      staffName: e.staffName || staffName || '스태프',
    });
  });

  const mergedList = Array.from(entryMap.values()).sort(
    (a, b) => Number(a.totalScore) - Number(b.totalScore) || String(a.playerName).localeCompare(String(b.playerName), 'ko')
  );
  let curRank = 1;
  mergedList.forEach((entry, idx) => {
    if (idx > 0 && entry.totalScore > mergedList[idx - 1].totalScore) {
      curRank = idx + 1;
    }
    entry.rank = curRank;
  });

  return upsertCloudHostTournament(cleanSlug, {
    ...existing,
    entries: mergedList,
    totalParticipants: mergedList.length,
    winnerName: mergedList[0]?.playerName || existing.winnerName,
    winnerScore: mergedList[0]?.totalScore || existing.winnerScore,
  });
}

export async function deleteCloudHostTournament(
  hostSlug: string,
  tournamentId: string
): Promise<any | null> {
  const cleanSlug = String(hostSlug || '').trim().toLowerCase();
  const cleanId = String(tournamentId || '').trim();
  const host = await fetchCloudHostBrandBySlug(cleanSlug);
  if (!host) return null;

  const mem = getHostTournamentsMemoryMap();
  mem.delete(`${cleanSlug}::${cleanId}`);
  writeHostTournamentsCache(mem);

  if (CAN_WRITE_CLOUD) {
    const sb = getSharedSupabase();
    if (sb) {
      const rowId = `${PREFIX_HOST_TOURNAMENT}${toSafeAlphaKey(`${cleanSlug}_${cleanId}`, 44)}`;
      try {
        await sb.from(LOGS_TABLE).delete().eq('id', rowId);
      } catch {}
    }
  }

  const nextSummaries = (Array.isArray(host.tournamentSummaries) ? host.tournamentSummaries : []).filter(
    (s: any) => s && s.id !== cleanId
  );
  return upsertCloudHostBrand({
    ...host,
    tournamentSummaries: nextSummaries,
  });
}
