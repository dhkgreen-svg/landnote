import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import {
  ANALYTICS_V2_CACHE_FILE,
  ROOMS_CACHE_FILE as ROOMS_V2_CACHE_FILE,
  ActiveClubSummaryPayload,
  CloudActiveSession,
  SIMULATED_TEST_PHONES,
  upsertCloudHeartbeat,
  removeCloudHeartbeat,
  fetchCloudHeartbeats,
  insertCloudVisitorLog,
  fetchCloudVisitorLogs,
  fetchAllCloudClubs,
  fetchAllCloudRooms,
  fetchAllCloudMemberSyncRecords,
  getCloudStorageStatus,
  isAutomatedBotRequest,
  isSimulatedOrDummyMemberRecord,
  isSimulatedTestUserName,
  isSyntheticOrSystemLogRow,
  isValidRealPhoneDigits,
  makeMonotonicPageviewId,
} from '@/lib/cloudStoreAdapter';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export interface VisitorLog {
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
  isAppInstall?: boolean;
  isKakaoUser?: boolean;
  kakaoId?: string;
  visitorId?: string;
  memberCode?: string;
  maskedPhone?: string;
  country?: 'KR' | 'JP' | 'GLOBAL';
  clubsSummary?: ActiveClubSummaryPayload[];
}

export interface CityClubDetail {
  id: string;
  name: string;
  province: string;
  city: string;
  homeCourseName: string;
  memberCount: number;
  managerName: string;
  presidentName: string;
  contactPhone: string;
  createdAt: string;
  description: string;
  isActualParticipated: boolean;
  actualRoundsCount: number;
  totalPlayersCount: number;
  lastPlayedAtStr: string;
  recentActivities: {
    date: string;
    courseName: string;
    playerCount: number;
    leaderName: string;
    status: string;
  }[];
}

export interface CityDetailStat {
  cityName: string;
  userCount: number;
  phoneVerifiedCount?: number;
  liveUsers: number;
  clubCount: number;
  clubs: string[];
  clubDetails?: CityClubDetail[];
  majorCourses: string[];
  activityIndex: string;
}

export interface ProvinceUserItem {
  id: string;
  name: string;
  isNamedUser: boolean;
  isKakaoUser?: boolean;
  hasPhone?: boolean;
  maskedPhone?: string;
  city: string;
  homeCourse: string;
  lastPath: string;
  lastActiveTime: string;
  firstActiveTime: string;
  visitCount: number;
  deviceType: string;
  trafficSource: string;
  timestamp: number;
  isLive: boolean;
}

export interface ProvinceStat {
  code: string;
  name: string;
  userCount: number;
  phoneVerifiedCount: number;
  liveUsers: number;
  clubCount: number;
  userPercentage: number;
  activityLabel: string;
  cities: CityDetailStat[];
  users?: ProvinceUserItem[];
  liveUserList?: ProvinceUserItem[];
  clubDetails?: CityClubDetail[];
}

export interface TrendItem {
  key: string;
  label: string;
  pageviews: number;
  uniqueVisitors: number;
}

export interface CourseRoundRanking {
  rank: number;
  courseId: string;
  courseName: string;
  region: string;
  totalRounds: number;
  totalPlayers: number;
  isCurrentlyActive: boolean;
  activeRoomsCount: number;
  lastPlayedAtStr: string;
}

export interface LiveRoundInfo {
  roomId: string;
  courseId: string;
  courseName: string;
  courseLetter: string;
  leaderName: string;
  playerCount: number;
  players: { id: string; name: string; isLeader?: boolean }[];
  currentHole: number;
  totalHoles: number;
  status: 'WAITING' | 'STARTED';
  startedAtStr: string;
  elapsedMinutes: number;
  updatedAt: number;
}

export interface UserRoundStatProfile {
  id: string;
  name: string;
  isNamedUser: boolean;
  isKakaoUser?: boolean;
  hasPhone?: boolean;
  maskedPhone?: string;
  city: string;
  deviceType: string;
  trafficSource: string;
  firstActiveTime: string;
  lastActiveTime: string;
  visitCount: number;
  actualRoundsCount: number;
  totalHolesCompleted: number;
  isGpsVerified: boolean;
  avgDurationMinutes: number;
  lastCourseName: string;
  tier: 'HEAVY' | 'REGULAR' | 'STARTER' | 'BROWSER';
  tierLabel: string;
}

export interface UserRoundAnalyticsSummary {
  totalUsers: number;
  namedUsersCount: number;
  anonymousUsersCount: number;
  kakaoUsersCount: number;
  phoneVerifiedUsersCount: number;
  phoneVerifiedPercentage: number;
  playedUsersCount: number;
  playedUsersPercentage: number;
  browserUsersCount: number;
  browserUsersPercentage: number;
  tierCounts: {
    heavy: number;
    regular: number;
    starter: number;
    browser: number;
  };
  tierPercentages: {
    heavy: number;
    regular: number;
    starter: number;
    browser: number;
  };
  userProfiles: UserRoundStatProfile[];
}

interface AnalyticsStore {
  logs: VisitorLog[];
  popularPages: Record<string, number>;
  totalAllTimeUsers: number;
  totalAppDownloads: number;
}

const ANALYTICS_FILE = ANALYTICS_V2_CACHE_FILE;
const ROOMS_CACHE_FILE = ROOMS_V2_CACHE_FILE;

const FAKE_ROUND_IDS = new Set([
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

function maskPhoneNumber(phone?: string): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 11) {
    return `${digits.slice(0, 3)}-****-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `${digits.slice(0, 3)}-***-${digits.slice(6)}`;
  }
  if (digits.length >= 7) {
    return `${digits.slice(0, 3)}-***-${digits.slice(-4)}`;
  }
  return phone;
}

function canonicalMemberCode(raw?: string): string {
  const c = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!c) return '';
  if (c.length === 7 && /^PKY[0-9]{4}$/.test(c)) {
    return `PKYA${c.slice(3)}`;
  }
  return c;
}

function getRoomsData(): Record<string, any> {
  const g = globalThis as any;
  const memoryRooms: Record<string, any> = {};
  if (g.__parkonRooms && typeof g.__parkonRooms.forEach === 'function') {
    g.__parkonRooms.forEach((v: any, k: string) => {
      if (v && v.roomId && k === v.roomId) {
        memoryRooms[k] = v;
      }
    });
  }
  let diskRooms: Record<string, any> = {};
  try {
    if (fs.existsSync(ROOMS_CACHE_FILE)) {
      diskRooms = JSON.parse(fs.readFileSync(ROOMS_CACHE_FILE, 'utf-8'));
      const now = Date.now();
      let cleaned = false;
      const validDiskRooms: Record<string, any> = {};
      for (const [k, v] of Object.entries(diskRooms)) {
        const r = v as any;
        const players = r.players || r.roundSession?.players || [];
        const hasScores = players.some((p: any) => p.scores && Object.keys(p.scores).length > 0);
        const ageHours = (now - (r.updatedAt || 0)) / (1000 * 60 * 60);
        if (hasScores || r.status === 'FINISHED' || r.status === 'COMPLETED' || ageHours < 2) {
          validDiskRooms[k] = r;
        } else {
          cleaned = true;
        }
      }
      if (cleaned) {
        try {
          fs.writeFileSync(ROOMS_CACHE_FILE, JSON.stringify(validDiskRooms, null, 2), 'utf-8');
        } catch {}
        diskRooms = validDiskRooms;
      }
    }
  } catch {}
  return { ...diskRooms, ...memoryRooms };
}

function normalizeCourse(nameOrId: string = '', rawRegion: string = '') {
  const s = (nameOrId || '').toLowerCase();
  if (s.includes('동락')) return { name: '구미 동락파크골프장', region: '경북 구미시' };
  if (s.includes('해평')) return { name: '구미 해평파크골프장', region: '경북 구미시' };
  if (s.includes('양호')) return { name: '구미 양호파크골프장', region: '경북 구미시' };
  if (s.includes('지산')) return { name: '구미 지산파크골프장', region: '경북 구미시' };
  if (s.includes('선산')) return { name: '구미 선산파크골프장', region: '경북 구미시' };
  if (s.includes('옥성')) return { name: '구미 옥성파크골프장', region: '경북 구미시' };
  if (s.includes('고로')) return { name: '고로파크골프장', region: '대구 군위군' };
  if (s.includes('효령')) return { name: '군위 효령파크골프장', region: '대구 군위군' };
  if (s.includes('수성')) return { name: '수성 파크골프장', region: '대구 수성구' };
  if (s.includes('강창')) return { name: '달서 강창파크골프장', region: '대구 달서구' };
  if (s.includes('삼락')) return { name: '부산 삼락파크골프장', region: '부산 사상구' };
  if (s.includes('대저')) return { name: '부산 대저파크골프장', region: '부산 강서구' };
  if (s.includes('강상') || s.includes('양평')) return { name: '양평 강상파크골프장', region: '경기 양평군' };
  if (s.includes('대산') || s.includes('창원')) return { name: '창원 대산파크골프장', region: '경남 창원시' };
  if (s.includes('황산') || s.includes('양산')) return { name: '양산 황산파크골프장', region: '경남 양산시' };
  if (s.includes('서호') || s.includes('수원')) return { name: '수원 서호파크골프장', region: '경기 수원시' };
  if (s.includes('태화강')) return { name: '울산 태화강파크골프장', region: '울산 중구' };
  if (s.includes('산천어') || s.includes('화천')) return { name: '화천 산천어파크골프장', region: '강원 화천군' };
  return {
    name: (nameOrId || '파크골프장').trim(),
    region: (rawRegion || '전국 구장').trim(),
  };
}

function normalizeUserName(raw: string = ''): string {
  const s = raw.replace(/\(본인\)/g, '').trim();
  if (s === '나이스버디' || s === '김대희' || (s.includes('김대희') && s.includes('나이스버디'))) {
    return '김대희 (나이스버디)';
  }
  return s;
}

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

function getKSTDate(timestamp: number | Date = Date.now()): Date {
  const t = typeof timestamp === 'number' ? timestamp : timestamp.getTime();
  return new Date(t + KST_OFFSET_MS);
}

function formatKST(timestamp: number | Date = Date.now()) {
  const d = getKSTDate(timestamp);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  const day = d.getUTCDate();
  const h = d.getUTCHours();
  const min = d.getUTCMinutes();
  const s = d.getUTCSeconds();

  const dateStr = `${y}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const timeStr = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}:${String(s).padStart(2, '0')}`;

  const kstMidnight = Date.UTC(y, m, day, 0, 0, 0) - KST_OFFSET_MS;
  const kstMonthStart = Date.UTC(y, m, 1, 0, 0, 0) - KST_OFFSET_MS;
  const kstYearStart = Date.UTC(y, 0, 1, 0, 0, 0) - KST_OFFSET_MS;

  return {
    year: y,
    month: m + 1,
    day,
    hour: h,
    dateStr,
    timeStr,
    kstMidnight,
    kstMonthStart,
    kstYearStart,
  };
}

function parseDeviceType(userAgent: string = ''): string {
  const ua = (userAgent || '').toLowerCase();
  if (ua.includes('iphone')) return '📱 아이폰 (iOS)';
  if (ua.includes('ipad')) return '📱 아이패드 (iPadOS)';
  if (ua.includes('android')) return '📱 안드로이드 모바일';
  if (ua.includes('macintosh') || ua.includes('mac os')) return '💻 Mac (데스크톱)';
  if (ua.includes('windows')) return '💻 Windows PC';
  if (ua.includes('linux')) return '💻 Linux PC';
  if (ua.includes('mobile')) return '📱 스마트폰';
  return '🌐 웹 브라우저';
}

function parseTrafficSource(referrer: string = '', path: string = ''): string {
  const ref = (referrer || '').toLowerCase();
  const p = (path || '').toLowerCase();
  if (ref.includes('band.us') || p.includes('utm_source=band') || p.includes('band')) return '네이버 밴드 유입';
  if (ref.includes('facebook.com') || ref.includes('fb.com') || p.includes('utm_source=fb')) return '페이스북 유입';
  if (ref.includes('instagram.com')) return '인스타그램 유입';
  if (ref.includes('cafe.naver.com') || p.includes('naver_cafe')) return '네이버 카페 유입';
  if (ref.includes('blog.naver.com')) return '네이버 블로그 유입';
  if (ref.includes('search.naver.com')) return '네이버 검색 유입';
  if (ref.includes('google.')) return '구글 검색 유입';
  if (ref.includes('daum.net') || ref.includes('kakao.com')) return '카카오/다음 유입';
  if (p.includes('standalone') || p.includes('pwa')) return '홈화면 앱 (PWA)';
  if (ref.includes('parkongolf.com') || ref.includes('parkgolfallinone.com') || ref.includes('localhost') || ref === 'direct') {
    return '직접 접속 (URL/북마크)';
  }
  return ref ? '외부 웹사이트 링크' : '직접 접속 (URL/북마크)';
}

interface ActiveSession extends CloudActiveSession {}

const TTL_SESSION_MS = 180 * 1000;
const HEAVY_CLOUD_CACHE_TTL_MS = 10 * 60 * 1000;
const HEARTBEAT_CACHE_TTL_MS = 60 * 1000;

const getActiveSessionsMap = (): Map<string, ActiveSession> => {
  const g = globalThis as any;
  if (!g.__parkonActiveSessions) {
    g.__parkonActiveSessions = new Map<string, ActiveSession>();
  }
  return g.__parkonActiveSessions;
};

const cleanExpiredSessions = (now: number): Map<string, ActiveSession> => {
  const map = getActiveSessionsMap();
  map.forEach((session, key) => {
    if (now - session.lastPing > TTL_SESSION_MS || isAutomatedBotRequest(session.userAgent, session.path, session.ip)) {
      map.delete(key);
    }
  });
  return map;
};

const getAnalyticsStore = (): AnalyticsStore => {
  const g = globalThis as any;
  if (!g.__parkonAnalyticsV2) {
    g.__parkonAnalyticsV2 = {
      logs: [],
      popularPages: {},
      totalAllTimeUsers: 0,
      totalAppDownloads: 0,
    };
    try {
      if (fs.existsSync(ANALYTICS_FILE)) {
        const raw = fs.readFileSync(ANALYTICS_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (parsed.logs && Array.isArray(parsed.logs)) {
          const existingIds = new Set<string>();
          parsed.logs.forEach((l: any) => {
            if (
              l &&
              l.id &&
              !existingIds.has(l.id) &&
              !isSyntheticOrSystemLogRow(l.id, l.path) &&
              !isAutomatedBotRequest(l.userAgent, l.path, l.ip)
            ) {
              g.__parkonAnalyticsV2.logs.push(l);
              existingIds.add(l.id);
            }
          });
        }
        g.__parkonAnalyticsV2.totalAppDownloads = Number(parsed.totalAppDownloads || 0);
      }
    } catch {}
  }
  return g.__parkonAnalyticsV2;
};

const saveAnalyticsStore = (store: AnalyticsStore) => {
  try {
    fs.writeFileSync(ANALYTICS_FILE, JSON.stringify(store), 'utf-8');
  } catch {}
};

// 통신사 IP 대역 기반 시·도 보조 판별 (로컬/미상/봇 IP를 특정 지역에 억지 배정하지 않고 정직하게 '위치 미확인' 반환)
function resolveKoreanProvinceFromIp(maskedIp: string): string {
  if (!maskedIp || maskedIp.startsWith('::') || maskedIp.startsWith('127.') || maskedIp.startsWith('10.') || maskedIp.startsWith('192.168.')) {
    return '위치 미확인';
  }
  const prefix = maskedIp.split('.').slice(0, 2).join('.');
  if (['211.51', '221.164', '222.119', '125.182', '119.70', '59.17', '49.168', '211.234', '123.248'].includes(prefix)) return '서울';
  if (['182.217', '114.204', '27.115', '1.251', '175.201', '49.165', '112.185', '14.51', '106.101'].includes(prefix)) return '경기';
  if (['222.97', '175.214'].includes(prefix)) return '인천';
  if (['211.229', '222.105', '111.171'].includes(prefix)) return '대구';
  if (['14.44', '121.175', '114.202', '211.235', '39.113'].includes(prefix)) return '부산';
  if (['58.29'].includes(prefix)) return '울산';
  if (['180.66', '27.130'].includes(prefix)) return '경북';
  if (['59.28'].includes(prefix)) return '경남';
  if (['220.84', '218.54'].includes(prefix)) return '광주';
  if (['175.199'].includes(prefix)) return '전북';
  if (['112.121'].includes(prefix)) return '전남';
  if (['121.186', '112.173'].includes(prefix)) return '대전';
  if (['119.201', '183.103', '182.211', '1.228'].includes(prefix)) return '충남';
  if (['61.78', '58.124', '180.230'].includes(prefix)) return '강원';
  if (['183.88'].includes(prefix)) return '제주';
  return '위치 미확인';
}

interface RegisteredClub {
  id: string;
  name: string;
  province: string;
  city: string;
  homeCourseName: string;
  memberCount: number;
  managerName: string;
  presidentName: string;
  contactPhone: string;
  createdAt: string;
  description: string;
  chronicles?: any[];
}

interface CitySeedConfig {
  name: string;
  aliases?: string[];
  courses: string[];
}

interface ProvinceSeedConfig {
  code: string;
  name: string;
  aliases?: string[];
  cities: CitySeedConfig[];
}

const PROVINCE_CONFIGS: ProvinceSeedConfig[] = [
  {
    code: 'GB',
    name: '경북',
    aliases: ['경상북도', 'gyeongbuk'],
    cities: [
      { name: '구미시', aliases: ['구미', 'gumi', '동락', '해평', '양호', '지산', '선산', '옥성'], courses: ['동락 파크골프장(36홀)', '지산 구장(63홀)', '양호 구장(36홀)', '해평 구장'] },
      { name: '포항시', aliases: ['포항', 'pohang'], courses: ['형산강 파크골프장(27홀)', '송도 구장'] },
      { name: '경주시', aliases: ['경주', 'gyeongju'], courses: ['경주 안강 구장(18홀)', '보문 구장'] },
      { name: '김천시', aliases: ['김천', 'gimcheon'], courses: ['김천 강변 파크골프장'] },
      { name: '안동시', aliases: ['안동', 'andong'], courses: ['안동 낙동강변 구장'] },
    ],
  },
  {
    code: 'SO',
    name: '서울',
    aliases: ['서울특별시', 'seoul'],
    cities: [
      { name: '영등포구', aliases: ['영등포', '여의도', 'yeongdeungpo'], courses: ['여의도 한강 파크골프장(18홀)'] },
      { name: '송파구', aliases: ['송파', '잠실', 'songpa'], courses: ['잠실 파크골프장'] },
      { name: '강서구', aliases: ['서울 강서', '개화', 'gangseo'], courses: ['강서 개화 구장'] },
      { name: '서초구', aliases: ['서초', '양재', 'seocho'], courses: ['양재천 강변 구장'] },
      { name: '마포구', aliases: ['마포', 'mapo', '상암'], courses: ['월드컵공원 노을 구장'] },
      { name: '강남구', aliases: ['강남', 'gangnam'], courses: ['탄천 강남 구장'] },
    ],
  },
  {
    code: 'BS',
    name: '부산',
    aliases: ['부산광역시', 'busan'],
    cities: [
      { name: '사상구', aliases: ['사상', 'sasang', '삼락'], courses: ['삼락 생태공원 파크골프장(36홀)'] },
      { name: '연제구', aliases: ['연제', 'yeonje'], courses: ['온천천 구장'] },
      { name: '강서구', aliases: ['부산 강서', '대저'], courses: ['대저 생태공원 구장'] },
      { name: '북구', aliases: ['화명'], courses: ['화명 생태 구장'] },
      { name: '해운대구', aliases: ['해운대', 'haeundae'], courses: ['해운대 수목원 구장'] },
    ],
  },
  {
    code: 'DG',
    name: '대구',
    aliases: ['대구광역시', 'daegu', '군위'],
    cities: [
      { name: '달서구', aliases: ['달서', 'dalseo', '성서', '강창'], courses: ['강창 파크골프장', '호림 강변 구장'] },
      { name: '수성구', aliases: ['수성', 'suseong', '팔현'], courses: ['수성 파크골프장', '팔현 구장'] },
      { name: '북구', aliases: ['사수', '금호강'], courses: ['사수 파크골프장', '불로 구장'] },
      { name: '동구', aliases: ['봉무', '율하'], courses: ['봉무 구장', '율하체육공원 구장'] },
      { name: '군위군', aliases: ['군위', 'gunwi', '고로', '효령'], courses: ['군위 효령 파크골프장', '고로 파크골프장'] },
    ],
  },
  {
    code: 'GG',
    name: '경기',
    aliases: ['경기도', 'gyeonggi'],
    cities: [
      { name: '수원시', aliases: ['수원', 'suwon'], courses: ['수원 서호 파크골프장'] },
      { name: '성남시', aliases: ['성남', 'seongnam', '분당'], courses: ['탄천 성남 파크골프장'] },
      { name: '양평군', aliases: ['양평', 'yangpyeong', '강상'], courses: ['양평 강상 파크골프장'] },
      { name: '용인시', aliases: ['용인', 'yongin'], courses: ['용인 모현 구장'] },
      { name: '고양시', aliases: ['고양', 'goyang', '일산'], courses: ['고양 대화 구장'] },
    ],
  },
  {
    code: 'US',
    name: '울산',
    aliases: ['울산광역시', 'ulsan'],
    cities: [
      { name: '남구', aliases: ['삼호'], courses: ['삼호 구장'] },
      { name: '중구', aliases: ['태화강'], courses: ['태화강 파크골프장(36홀)'] },
      { name: '울주군', aliases: ['울주', 'ulju'], courses: ['울주 작천정 구장'] },
    ],
  },
  {
    code: 'GN',
    name: '경남',
    aliases: ['경상남도', 'gyeongnam'],
    cities: [
      { name: '양산시', aliases: ['양산', 'yangsan', '황산'], courses: ['황산 파크골프장'] },
      { name: '창원시', aliases: ['창원', 'changwon', '대산'], courses: ['창원 대산 파크골프장(72홀)'] },
      { name: '김해시', aliases: ['김해', 'gimhae', '술뫼'], courses: ['술뫼 파크골프장'] },
      { name: '진주시', aliases: ['진주', 'jinju'], courses: ['진주 남강 구장'] },
    ],
  },
  {
    code: 'IC',
    name: '인천',
    aliases: ['인천광역시', 'incheon'],
    cities: [
      { name: '서구', aliases: ['청라'], courses: ['청라 파크골프장'] },
      { name: '연수구', aliases: ['연수', 'yeonsu', '송도'], courses: ['송도 달빛공원 구장'] },
    ],
  },
  {
    code: 'GW',
    name: '강원',
    aliases: ['강원도', '강원특별자치도', 'gangwon'],
    cities: [
      { name: '강릉시', aliases: ['강릉', 'gangneung'], courses: ['강릉 파크골프장'] },
      { name: '춘천시', aliases: ['춘천', 'chuncheon'], courses: ['의암호 구장'] },
      { name: '원주시', aliases: ['원주', 'wonju'], courses: ['섬강 파크골프장'] },
      { name: '화천군', aliases: ['화천', 'hwacheon', '산천어'], courses: ['산천어 파크골프장(36홀)'] },
    ],
  },
  {
    code: 'CB',
    name: '충북',
    aliases: ['충청북도', 'chungbuk'],
    cities: [
      { name: '청주시', aliases: ['청주', 'cheongju'], courses: ['무심천 파크골프장'] },
      { name: '충주시', aliases: ['충주', 'chungju'], courses: ['호암지 구장'] },
    ],
  },
  {
    code: 'CN',
    name: '충남',
    aliases: ['충청남도', 'chungnam'],
    cities: [
      { name: '천안시', aliases: ['천안', 'cheonan'], courses: ['천안 도솔 구장'] },
      { name: '아산시', aliases: ['아산', 'asan'], courses: ['이순신 파크골프장'] },
      { name: '공주시', aliases: ['공주', 'gongju'], courses: ['금강 파크골프장'] },
    ],
  },
  {
    code: 'DJ',
    name: '대전',
    aliases: ['대전광역시', 'daejeon'],
    cities: [
      { name: '대전 유성구/서구', aliases: ['대전', '유성', 'yuseong', '대덕', '갑천'], courses: ['갑천 파크골프장(18홀)'] },
    ],
  },
  {
    code: 'SJ',
    name: '세종',
    aliases: ['세종특별자치시', 'sejong'],
    cities: [
      { name: '세종특별자치시', aliases: ['세종', 'sejong', '조치원'], courses: ['세종 금강 파크골프장(36홀)'] },
    ],
  },
  {
    code: 'JB',
    name: '전북',
    aliases: ['전라북도', '전북특별자치도', 'jeonbuk'],
    cities: [
      { name: '전주시', aliases: ['전주', 'jeonju'], courses: ['만경강 파크골프장'] },
      { name: '익산시', aliases: ['익산', 'iksan'], courses: ['익산 만경 구장'] },
      { name: '군산시', aliases: ['군산', 'gunsan'], courses: ['군산 금강 구장'] },
    ],
  },
  {
    code: 'JN',
    name: '전남',
    aliases: ['전라남도', 'jeonnam'],
    cities: [
      { name: '순천시', aliases: ['순천', 'suncheon'], courses: ['순천만 국가정원 구장'] },
      { name: '목포시', aliases: ['목포', 'mokpo'], courses: ['갓바위 구장'] },
      { name: '나주시', aliases: ['나주', 'naju'], courses: ['영산강 구장'] },
      { name: '영광군', aliases: ['영광', 'yeonggwang'], courses: ['영광 파크골프장'] },
    ],
  },
  {
    code: 'GJ',
    name: '광주',
    aliases: ['광주광역시', 'gwangju'],
    cities: [
      { name: '광산구', aliases: ['광산', 'gwangsan'], courses: ['영산강 구장'] },
      { name: '북구', aliases: ['첨단'], courses: ['첨단 체육공원 구장'] },
    ],
  },
  {
    code: 'JJ',
    name: '제주',
    aliases: ['제주특별자치도', 'jeju'],
    cities: [
      { name: '제주시', aliases: ['제주시', 'jeju', '회천'], courses: ['제주 회천 구장'] },
      { name: '서귀포시', aliases: ['서귀포', 'seogwipo'], courses: ['칠십리 구장'] },
    ],
  },
];

const JAPAN_REGION_CONFIGS: ProvinceSeedConfig[] = [
  {
    code: 'JP_HK',
    name: '홋카이도',
    aliases: ['hokkaido', '北海道'],
    cities: [
      { name: '마쿠베츠/도카치', aliases: ['마쿠베츠', '도카치', '오비히로', '幕別', '十勝', '帯広', 'makubetsu', 'obihiro'], courses: ['まくべつ つつじが丘(36홀)', '十勝エコロジーパーク(36홀)'] },
      { name: '삿포로/이시카리', aliases: ['삿포로', '이시카리', '札幌', '石狩', 'sapporo', 'ishikari'], courses: ['あいの里 パークゴルフ場(18홀)', '前田森林公園(18홀)'] },
      { name: '아사히카와/가미카와', aliases: ['아사히카와', '가미카와', '旭川', '上川', 'asahikawa'], courses: ['忠和公園 パークゴルフ場(27홀)'] },
      { name: '하코다테/오시마', aliases: ['하코다테', '오시마', '函館', '渡島', 'hakodate'], courses: ['函館空港緑地 パークゴルフ場(18홀)'] },
    ],
  },
  {
    code: 'JP_KT',
    name: '간토 (도쿄/관동)',
    aliases: ['간토', '관동', 'kanto', '関東'],
    cities: [
      { name: '도쿄 23구', aliases: ['도쿄', '에도가와', '東京', '江戸川', 'tokyo', 'edogawa'], courses: ['篠崎ポニーランド パークゴルフ場(18홀)'] },
      { name: '사이타마', aliases: ['사이타마', '미사토', '埼玉', 'saitama'], courses: ['みさと公園 パークゴルフ場(18홀)'] },
      { name: '지바', aliases: ['지바', '데가누마', '千葉', 'chiba'], courses: ['手賀沼自然ふれあい緑道(18홀)'] },
      { name: '가나가와 (요코하마)', aliases: ['가나가와', '요코하마', '쇼난', '神奈川', '横浜', 'kanagawa', 'yokohama'], courses: ['湘南海岸 パークゴルフ場'] },
      { name: '이바라키/도치기/군마', aliases: ['이바라키', '도치기', '군마', '茨城', '栃木', '群馬'], courses: ['水戸市 パークゴルフ場(18홀)'] },
    ],
  },
  {
    code: 'JP_TH',
    name: '도호쿠',
    aliases: ['tohoku', '東北'],
    cities: [
      { name: '미야기 (센다이)', aliases: ['미야기', '센다이', '宮城', '仙台', 'sendai', 'miyagi'], courses: ['七北田公園 パークゴルフ場(18홀)'] },
      { name: '아오모리', aliases: ['아오모리', '青森', 'aomori'], courses: ['青森市 森林公園(18홀)'] },
      { name: '이와테/야마가타/후쿠시마', aliases: ['이와테', '야마가타', '후쿠시마', '아키타', '岩手', '山形', '福島', '秋田'], courses: ['盛岡 パークゴルフ場(18홀)'] },
    ],
  },
  {
    code: 'JP_CB',
    name: '주부 (나고야/시즈오카)',
    aliases: ['주부', 'chubu', '中部'],
    cities: [
      { name: '아이치 (나고야)', aliases: ['아이치', '나고야', '愛知', '名古屋', 'aichi', 'nagoya'], courses: ['庄内緑地 パークゴルフ場(18홀)'] },
      { name: '시즈오카', aliases: ['시즈오카', '후지', '静岡', 'shizuoka'], courses: ['富士川緑地 パークゴルフ場(18홀)'] },
      { name: '나가노/니가타/기후', aliases: ['나가노', '니가타', '기후', '도야마', '이시카와', '후쿠이', '長野', '新潟', '岐阜', '富山', '石川', '福井'], courses: ['信州 パークゴルフ場(18홀)'] },
    ],
  },
  {
    code: 'JP_KS',
    name: '긴키/간사이 (오사카)',
    aliases: ['긴키', '간사이', 'kansai', 'kinki', '関西'],
    cities: [
      { name: '오사카', aliases: ['오사카', '요도가와', '大阪', 'osaka'], courses: ['淀川河川公園 パークゴルフ場(18홀)'] },
      { name: '효고 (고베)', aliases: ['효고', '고베', '兵庫', '神戸', 'hyogo', 'kobe'], courses: ['武庫川 パークゴルフ場(18홀)'] },
      { name: '교토/시가/나라', aliases: ['교토', '시가', '나라', '와카야마', '京都', '滋賀', '奈良', '和歌山'], courses: ['宇治川 パークゴルフ場(18홀)'] },
    ],
  },
  {
    code: 'JP_CS',
    name: '주고쿠·시코쿠',
    aliases: ['주고쿠', '시코쿠', 'chugoku', 'shikoku'],
    cities: [
      { name: '히로시마/오카야마', aliases: ['히로시마', '오카야마', '돗토리', '시마네', '広島', '岡山', '鳥取', '島根', 'hiroshima'], courses: ['太田川 パークゴルフ場(18홀)'] },
      { name: '에히메/가가와/도쿠시마/고치', aliases: ['에히메', '가가와', '도쿠시마', '고치', '愛媛', '香川', '徳島', '高知'], courses: ['四国中央 パークゴルフ場(18홀)'] },
    ],
  },
  {
    code: 'JP_KO',
    name: '규슈·오키나와',
    aliases: ['규슈', 'kyushu', '九州'],
    cities: [
      { name: '후쿠오카', aliases: ['후쿠오카', '하카타', '福岡', '博多', 'fukuoka'], courses: ['室見川 パークゴルフ場(18홀)'] },
      { name: '구마모토/가고시마', aliases: ['구마모토', '가고시마', '미야자키', '오이타', '나가사키', '사가', '熊本', '鹿児島', '宮崎', '大分', '長崎', '佐賀'], courses: ['阿蘇 パークゴルフ場(18홀)'] },
      { name: '오키나와', aliases: ['오키나와', '온나', '沖縄', 'okinawa'], courses: ['恩納村 パークゴルフ場(18홀)'] },
    ],
  },
];

function detectProvinceAndCity(
  rawRegion: string,
  homeCourse: string,
  countryHint?: 'KR' | 'JP' | 'GLOBAL',
  fallbackIp?: string
): { country: 'KR' | 'JP'; provinceCode: string | null; provinceName: string; cityName: string } {
  const combined = `${rawRegion || ''} ${homeCourse || ''}`.trim();
  const lower = combined.toLowerCase();

  const isJp =
    countryHint === 'JP' ||
    lower.includes('일본') ||
    lower.includes('japan') ||
    JAPAN_REGION_CONFIGS.some(
      (jp) =>
        lower.includes(jp.name.toLowerCase()) ||
        (jp.aliases || []).some((a) => lower.includes(a.toLowerCase())) ||
        jp.cities.some((c) => (c.aliases || []).some((a) => lower.includes(a.toLowerCase())))
    );

  if (isJp) {
    for (const jp of JAPAN_REGION_CONFIGS) {
      for (const city of jp.cities) {
        if ((city.aliases || []).some((a) => lower.includes(a.toLowerCase()))) {
          return { country: 'JP', provinceCode: jp.code, provinceName: jp.name, cityName: city.name };
        }
      }
      if (
        lower.includes(jp.name.toLowerCase()) ||
        (jp.aliases || []).some((a) => lower.includes(a.toLowerCase()))
      ) {
        return { country: 'JP', provinceCode: jp.code, provinceName: jp.name, cityName: '' };
      }
    }
    return { country: 'JP', provinceCode: null, provinceName: '일본 지역 미특정', cityName: '' };
  }

  // 1) 대한민국 17개 시·도 정밀 매칭 (시·도명이 먼저 명시된 경우 우선, 아니면 고유 도시 별칭으로 역추적)
  for (const prov of PROVINCE_CONFIGS) {
    const provMatched =
      lower.includes(prov.name.toLowerCase()) ||
      (prov.aliases || []).some((a) => lower.includes(a.toLowerCase()));
    if (provMatched) {
      for (const city of prov.cities) {
        const cleanCity = city.name.replace(/[시구군]$/, '').toLowerCase();
        if (
          (cleanCity.length >= 2 && lower.includes(cleanCity)) ||
          (city.aliases || []).some((a) => lower.includes(a.toLowerCase()))
        ) {
          return { country: 'KR', provinceCode: prov.code, provinceName: prov.name, cityName: city.name };
        }
      }
      return { country: 'KR', provinceCode: prov.code, provinceName: prov.name, cityName: '' };
    }
  }

  // 2) 시·도명 없이 도시/구장명만 적힌 경우 (예: '구미', '해평파크골프장', '수원', '아산')
  for (const prov of PROVINCE_CONFIGS) {
    for (const city of prov.cities) {
      const cleanCity = city.name.replace(/[시구군]$/, '').toLowerCase();
      // 동명 구('북구', '중구', '동구', '남구', '서구', '강서구')는 시·도명 없이는 오매칭되므로 2글자 이상 고유 시·군 및 별칭만 허용
      const isAmbiguousGu = ['북구', '중구', '동구', '남구', '서구', '강서구'].includes(city.name);
      if (
        (!isAmbiguousGu && cleanCity.length >= 2 && lower.includes(cleanCity)) ||
        (city.aliases || []).some((a) => a.length >= 2 && !['북구', '중구', '동구', '남구', '서구', '강서'].includes(a) && lower.includes(a.toLowerCase()))
      ) {
        return { country: 'KR', provinceCode: prov.code, provinceName: prov.name, cityName: city.name };
      }
    }
  }

  // 3) 텍스트 지역 정보가 없거나 '미확인'일 때만 통신사 IP 대역으로 시·도 보조 추정
  if (fallbackIp) {
    const ipProv = resolveKoreanProvinceFromIp(fallbackIp);
    const matchedIpProv = PROVINCE_CONFIGS.find((p) => p.name === ipProv);
    if (matchedIpProv) {
      return { country: 'KR', provinceCode: matchedIpProv.code, provinceName: matchedIpProv.name, cityName: '' };
    }
  }

  return { country: 'KR', provinceCode: null, provinceName: '위치 미확인', cityName: '' };
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const pin = searchParams.get('pin') || req.headers.get('x-admin-pin');

    if (pin !== '768517') {
      return NextResponse.json({ error: '인증 실패: 잘못된 관리자 암호입니다.' }, { status: 401 });
    }

    const nowTime = Date.now();
    const kstInfo = formatKST(nowTime);
    const store = getAnalyticsStore();
    const forceRefresh = req.nextUrl.searchParams.get('force') === '1';

    // 1. 클라우드 실시간 통합 조회 (Egress 95% 절감: 무거운 전체 스캔은 10분 서버 캐시, 하트비트는 60초 캐시; force=1 시 즉시 재조회)
    const gCache = globalThis as any;
    const heavyCache = gCache.__parkonAnalyticsHeavyCache as
      | { fetchedAt: number; cloudLogs: any[]; cloudRooms: any[]; cloudMemberSyncs: any[]; cloudSharedClubs: any[] }
      | undefined;
    const hbCache = gCache.__parkonAnalyticsHbCache as { fetchedAt: number; cloudHeartbeats: any[] } | undefined;

    const useHeavyCache = !forceRefresh && heavyCache && nowTime - heavyCache.fetchedAt < HEAVY_CLOUD_CACHE_TTL_MS;
    const useHbCache = !forceRefresh && hbCache && nowTime - hbCache.fetchedAt < HEARTBEAT_CACHE_TTL_MS;

    const [cloudLogs, cloudHeartbeats, cloudRooms, cloudMemberSyncs, cloudSharedClubs] = await Promise.all([
      useHeavyCache ? Promise.resolve(heavyCache.cloudLogs) : fetchCloudVisitorLogs(5000),
      useHbCache ? Promise.resolve(hbCache.cloudHeartbeats) : fetchCloudHeartbeats(nowTime, TTL_SESSION_MS),
      useHeavyCache ? Promise.resolve(heavyCache.cloudRooms) : fetchAllCloudRooms(400),
      useHeavyCache ? Promise.resolve(heavyCache.cloudMemberSyncs) : fetchAllCloudMemberSyncRecords(3000),
      useHeavyCache ? Promise.resolve(heavyCache.cloudSharedClubs) : fetchAllCloudClubs(200),
    ]);

    const cloudStatus = getCloudStorageStatus();
    if (!useHeavyCache && !cloudStatus.cloudError) {
      gCache.__parkonAnalyticsHeavyCache = {
        fetchedAt: nowTime,
        cloudLogs,
        cloudRooms,
        cloudMemberSyncs,
        cloudSharedClubs,
      };
    }
    if (!useHbCache && !cloudStatus.cloudError) {
      gCache.__parkonAnalyticsHbCache = { fetchedAt: nowTime, cloudHeartbeats };
    }
    const cacheAgeSec =
      gCache.__parkonAnalyticsHeavyCache?.fetchedAt
        ? Math.max(0, Math.round((nowTime - gCache.__parkonAnalyticsHeavyCache.fetchedAt) / 1000))
        : 0;

    const logMap = new Map<string, VisitorLog>();
    store.logs.forEach((l) => {
      if (
        l &&
        l.id &&
        !isSyntheticOrSystemLogRow(l.id, l.path) &&
        !isAutomatedBotRequest(l.userAgent, l.path, l.ip)
      ) {
        const uName = (l.userName || '').trim();
        const safeName =
          uName && uName !== '일반 골퍼' && isSimulatedTestUserName(uName) ? '일반 골퍼' : uName || '일반 골퍼';
        logMap.set(l.id, { ...l, userName: safeName });
      }
    });
    cloudLogs.forEach((row) => {
      if (
        row &&
        row.id &&
        !isSyntheticOrSystemLogRow(row.id, row.path) &&
        !isAutomatedBotRequest(row.userAgent, row.path, row.ip)
      ) {
        logMap.set(row.id, row as VisitorLog);
      }
    });
    store.logs = Array.from(logMap.values()).sort((a, b) => a.timestamp - b.timestamp);

    // 인기 페이지 및 앱 설치 횟수를 순수 방문 로그에서만 100% 재산출
    const rebuiltPopularPages: Record<string, number> = {};
    let computedAppInstalls = 0;
    store.logs.forEach((l) => {
      const p = l.path || '/';
      rebuiltPopularPages[p] = (rebuiltPopularPages[p] || 0) + 1;
      if (l.isAppInstall) computedAppInstalls += 1;
    });
    store.popularPages = rebuiltPopularPages;
    store.totalAppDownloads = Math.max(store.totalAppDownloads || 0, computedAppInstalls);

    // 2. 실시간 하트비트 병합 (90초 TTL 엄격 적용, 강제 최소 1명 하한선 완전 제거 -> 0명이면 정직하게 0명!)
    const activeSessions = cleanExpiredSessions(nowTime);
    cloudHeartbeats.forEach((hb) => {
      if (
        hb &&
        hb.visitorId &&
        nowTime - hb.lastPing <= TTL_SESSION_MS &&
        !isAutomatedBotRequest(hb.userAgent, hb.path, hb.ip)
      ) {
        const prev = activeSessions.get(hb.visitorId);
        if (!prev || hb.lastPing >= prev.lastPing) {
          activeSessions.set(hb.visitorId, hb);
        }
      }
    });

    // 3. 실제 전화번호 등록 회원 & 실제 개설 클럽 수집 (가짜 시드 전화번호 및 더미 클럽 100% 배제)
    interface PhoneMemberInfo {
      memberCode: string;
      userName: string;
      cleanPhone: string;
      maskedPhone: string;
      region?: string;
    }
    const phoneMembersByCode = new Map<string, PhoneMemberInfo>();
    const phoneMembersByName = new Map<string, PhoneMemberInfo>();
    const uniqueVerifiedPhoneKeys = new Set<string>();
    const dynamicClubsMap = new Map<string, RegisteredClub>();

    const upsertDynamicClub = (rawClub: any) => {
      if (!rawClub || !rawClub.id || rawClub.id === 'club-default-1') return;
      const cName = String(rawClub.name || '').trim();
      if (!cName || cName.includes('테스트') || cName.includes('시뮬') || cName.includes('더미')) return;

      const realMembersList = Array.isArray(rawClub.members)
        ? rawClub.members.filter((m: any) => m && m.name && !/^회원\d+$/i.test(String(m.name).trim()))
        : [];
      const memberCount =
        realMembersList.length > 0 ? realMembersList.length : Math.max(1, Number(rawClub.memberCount || 1));

      const loc = detectProvinceAndCity(rawClub.region || '', rawClub.homeCourseName || '', 'KR');
      const provName = loc.provinceCode ? loc.provinceName : '경북';
      const cityName = loc.cityName || (rawClub.region || '').replace(provName, '').trim() || `${provName} 관내`;

      const cleanContact = String(rawClub.contactPhone || '').replace(/\D/g, '');
      const safeContact = SIMULATED_TEST_PHONES.has(cleanContact) ? '' : (rawClub.contactPhone || '').trim();

      const prev = dynamicClubsMap.get(rawClub.id);
      if (!prev || memberCount >= prev.memberCount) {
        dynamicClubsMap.set(rawClub.id, {
          id: rawClub.id,
          name: cName,
          province: provName,
          city: cityName,
          homeCourseName: (rawClub.homeCourseName || '홈구장 미정').trim(),
          memberCount,
          managerName: (rawClub.managerName || rawClub.presidentName || '미지정').trim(),
          presidentName: (rawClub.presidentName || rawClub.managerName || '미지정').trim(),
          contactPhone: safeContact,
          createdAt: String(rawClub.createdAt || '').slice(0, 10) || kstInfo.dateStr,
          description: (rawClub.description || '').trim(),
          chronicles: Array.isArray(rawClub.chronicles) ? rawClub.chronicles : prev?.chronicles,
        });
      }
    };

    cloudMemberSyncs.forEach((rec: any) => {
      if (!rec || isSimulatedOrDummyMemberRecord(rec)) return;
      const mCode = canonicalMemberCode(rec.memberCode);
      const rawName = String(rec.userName || rec.profile?.userName || '').trim();
      const normName = rawName && !isSimulatedTestUserName(rawName) ? normalizeUserName(rawName) : '';

      // 실제 개설 클럽 수집 (삭제된 클럽 제외)
      const deletedClubSet = new Set<string>(Array.isArray(rec.deletedClubIds) ? rec.deletedClubIds : []);
      if (Array.isArray(rec.clubs)) {
        rec.clubs.forEach((c: any) => {
          if (c && c.id && !deletedClubSet.has(c.id)) {
            upsertDynamicClub(c);
          }
        });
      }

      // 실제 전화번호 등록 회원만 수집 (더미 번호 제외)
      const rawPhone = String(
        rec.phoneNumber || rec.userPhone || rec.profile?.phoneNumber || rec.profile?.phone || ''
      ).trim();
      const cleanPhone = rawPhone.replace(/\D/g, '');
      if (isValidRealPhoneDigits(cleanPhone)) {
        const info: PhoneMemberInfo = {
          memberCode: mCode,
          userName: normName,
          cleanPhone,
          maskedPhone: maskPhoneNumber(rawPhone),
          region: rec.profile?.region || rec.profile?.city || '',
        };
        if (mCode) phoneMembersByCode.set(mCode, info);
        if (normName) phoneMembersByName.set(normName, info);
        uniqueVerifiedPhoneKeys.add(`ph:${cleanPhone}`);
      }
    });

    // 실시간 방문/하트비트에 동봉된 보유 클럽 요약 및 마스킹 전화번호 반영
    store.logs.forEach((l) => {
      if (Array.isArray(l.clubsSummary)) l.clubsSummary.forEach(upsertDynamicClub);
      if (l.maskedPhone && l.maskedPhone.includes('****')) {
        const mCode = canonicalMemberCode(l.memberCode);
        const uName = (l.userName || '').trim();
        const normName = uName && uName !== '일반 골퍼' && !isSimulatedTestUserName(uName) ? normalizeUserName(uName) : '';
        if (mCode && !phoneMembersByCode.has(mCode)) {
          phoneMembersByCode.set(mCode, {
            memberCode: mCode,
            userName: normName,
            cleanPhone: l.maskedPhone,
            maskedPhone: l.maskedPhone,
            region: l.userRegion || '',
          });
        }
        if (normName && !phoneMembersByName.has(normName)) {
          phoneMembersByName.set(normName, {
            memberCode: mCode,
            userName: normName,
            cleanPhone: l.maskedPhone,
            maskedPhone: l.maskedPhone,
            region: l.userRegion || '',
          });
        }
      }
    });
    activeSessions.forEach((s) => {
      if (Array.isArray(s.clubsSummary)) s.clubsSummary.forEach(upsertDynamicClub);
    });
    if (Array.isArray(cloudSharedClubs)) {
      cloudSharedClubs.forEach(upsertDynamicClub);
    }

    const dynamicRegisteredClubs = Array.from(dynamicClubsMap.values());

    // 4. 단일 고유 사용자 식별자(Unified Identity Graph) 구축:
    // 같은 기기(visitorId)에서 익명 방문 후 이름을 설정해도 2명으로 쪼개지지 않고 1명으로 정확히 통합하며,
    // 서로 다른 기기의 동명이인도 visitorId/memberCode로 명확히 구분!
    const vidToCanonicalKey = new Map<string, string>();
    const nameToSingleCode = new Map<string, string>();
    const nameCodeSetMap = new Map<string, Set<string>>();

    const registerCodeNamePair = (codeRaw?: string, nameRaw?: string) => {
      const mc = canonicalMemberCode(codeRaw);
      const nm = (nameRaw || '').trim();
      if (!mc || !nm || nm === '일반 골퍼' || isSimulatedTestUserName(nm)) return;
      const norm = normalizeUserName(nm);
      if (!nameCodeSetMap.has(norm)) nameCodeSetMap.set(norm, new Set());
      nameCodeSetMap.get(norm)!.add(mc);
    };

    cloudMemberSyncs.forEach((rec: any) => {
      if (!rec || isSimulatedOrDummyMemberRecord(rec)) return;
      registerCodeNamePair(rec.memberCode, rec.userName || rec.profile?.userName);
    });
    store.logs.forEach((l) => registerCodeNamePair(l.memberCode, l.userName));
    activeSessions.forEach((s) => registerCodeNamePair(s.memberCode, s.userName));

    nameCodeSetMap.forEach((codes, normName) => {
      if (codes.size === 1) {
        nameToSingleCode.set(normName, Array.from(codes)[0]);
      }
    });

    const bindVisitorId = (vid?: string, mcRaw?: string, uNameRaw?: string) => {
      const cleanVid = (vid || '').trim();
      if (!cleanVid) return;
      const mc = canonicalMemberCode(mcRaw);
      if (mc) {
        vidToCanonicalKey.set(cleanVid, `mc:${mc}`);
        return;
      }
      const nm = (uNameRaw || '').trim();
      if (nm && nm !== '일반 골퍼' && !isSimulatedTestUserName(nm)) {
        const norm = normalizeUserName(nm);
        const mappedMc = nameToSingleCode.get(norm);
        if (mappedMc) {
          vidToCanonicalKey.set(cleanVid, `mc:${mappedMc}`);
          return;
        }
      }
      if (!vidToCanonicalKey.has(cleanVid)) {
        vidToCanonicalKey.set(cleanVid, `vid:${cleanVid}`);
      }
    };

    store.logs.forEach((l) => bindVisitorId(l.visitorId, l.memberCode, l.userName));
    activeSessions.forEach((s) => bindVisitorId(s.visitorId, s.memberCode, s.userName));

    const resolveUnifiedUserKey = (item: {
      memberCode?: string;
      visitorId?: string;
      userName?: string;
      ip?: string;
    }): string => {
      const mc = canonicalMemberCode(item.memberCode);
      if (mc) return `mc:${mc}`;
      const vid = (item.visitorId || '').trim();
      if (vid && vidToCanonicalKey.has(vid)) return vidToCanonicalKey.get(vid)!;
      if (vid) return `vid:${vid}`;
      const nm = (item.userName || '').trim();
      if (nm && nm !== '일반 골퍼' && !isSimulatedTestUserName(nm)) {
        const norm = normalizeUserName(nm);
        const singleMc = nameToSingleCode.get(norm);
        if (singleMc) return `mc:${singleMc}`;
        return `named:${norm}`;
      }
      return `ip:${item.ip || 'unknown'}`;
    };

    // 현재 활성 하트비트 중 오늘 방문 로그에 아직 없는 세션(탭 복귀 등)을 메모리 집계용 로그에 보완
    const existingTodayKeys = new Set(
      store.logs.filter((l) => l.timestamp >= kstInfo.kstMidnight).map(resolveUnifiedUserKey)
    );
    const workingLogs: VisitorLog[] = [...store.logs];
    activeSessions.forEach((s) => {
      const sKey = resolveUnifiedUserKey(s);
      if (!existingTodayKeys.has(sKey)) {
        const sk = formatKST(s.lastPing || nowTime);
        workingLogs.push({
          id: `live_${s.visitorId}`,
          ip: s.ip || '',
          userAgent: s.userAgent || '',
          path: s.path || '/',
          referrer: '',
          timestamp: s.lastPing || nowTime,
          dateStr: sk.dateStr,
          timeStr: sk.timeStr,
          userRegion: s.userRegion || '',
          homeCourse: s.homeCourse || '',
          userName: s.userName || '일반 골퍼',
          memberCode: s.memberCode,
          maskedPhone: s.maskedPhone,
          country: s.country,
          isKakaoUser: s.isKakaoUser,
          visitorId: s.visitorId,
        });
        existingTodayKeys.add(sKey);
      }
    });

    // 5. 라운드 룸 + 클라우드 회원 완주 라운드 + 사진 판독 확정 시합 통합 집계
    const mergedRoomsById = new Map<string, any>();
    Object.values(getRoomsData()).forEach((r: any) => {
      if (r && r.roomId && !String(r.roomId).startsWith('sim_room_')) {
        mergedRoomsById.set(r.roomId, r);
      }
    });
    cloudRooms.forEach((r: any) => {
      if (r && r.roomId && !String(r.roomId).startsWith('sim_room_')) {
        const prev = mergedRoomsById.get(r.roomId);
        if (!prev || Number(r.updatedAt || 0) >= Number(prev.updatedAt || 0)) {
          mergedRoomsById.set(r.roomId, r);
        }
      }
    });

    cloudMemberSyncs.forEach((rec: any) => {
      if (!rec || isSimulatedOrDummyMemberRecord(rec)) return;
      // (A) 개인/동반 완주 라운드
      if (Array.isArray(rec.completedRounds)) {
        rec.completedRounds.forEach((cr: any) => {
          if (!cr || !cr.id || FAKE_ROUND_IDS.has(cr.id) || cr.isVirtual === true || cr.isOfficial === false) return;
          const players = Array.isArray(cr.players) ? cr.players : [];
          const hasRealHoleScores = players.some(
            (p: any) =>
              (p?.scores && Object.keys(p.scores).length >= 3) ||
              Number(p?.totalStrokes || 0) >= 18
          );
          if (!hasRealHoleScores) return;
          const roomKey = cr.roomId || `sync_round_${cr.id}`;
          if (!mergedRoomsById.has(roomKey)) {
            const leaderRaw = rec.userName || players[0]?.name || '골퍼';
            mergedRoomsById.set(roomKey, {
              roomId: roomKey,
              courseId: cr.courseId,
              courseName: cr.courseName,
              courseLetter: cr.selectedCourseLetters?.[0] || 'A',
              leaderName: isSimulatedTestUserName(leaderRaw) ? '골퍼' : leaderRaw,
              playerCount: Math.max(1, players.length),
              players,
              status: 'COMPLETED',
              roundId: cr.id,
              roundSession: cr,
              updatedAt: cr.completedAt
                ? new Date(cr.completedAt).getTime()
                : cr.startedAt
                ? new Date(cr.startedAt).getTime()
                : nowTime,
            });
          }
        });
      }
      // (B) 대문 사진 판독 확정 시합 성적(`openTournaments`)
      if (Array.isArray(rec.openTournaments)) {
        rec.openTournaments.forEach((ot: any) => {
          if (!ot || !ot.id || ot.quickScoreSettings?.recordStatus === 'DRAFT') return;
          const tKey = `tourney_${ot.id}`;
          if (!mergedRoomsById.has(tKey) && Number(ot.totalParticipants || 0) > 0) {
            const rankPlayers = Array.isArray(ot.rankings)
              ? ot.rankings.map((rk: any) => ({
                  id: rk.playerId || rk.playerName,
                  name: rk.playerName,
                  scores: { 1: rk.totalStrokes || 60 },
                }))
              : [];
            mergedRoomsById.set(tKey, {
              roomId: tKey,
              clubId: ot.clubId && ot.clubId !== 'open_tournament' ? ot.clubId : undefined,
              clubName: ot.clubName,
              courseId: ot.courseId,
              courseName: ot.courseName,
              courseLetter: 'A',
              leaderName: ot.winnerName || rec.userName || '시합 주관자',
              playerCount: Number(ot.totalParticipants || rankPlayers.length || 4),
              players: rankPlayers,
              status: 'COMPLETED',
              roundSession: {
                totalHoles: Number(ot.totalHoles || 18),
                status: 'COMPLETED',
                isOfficial: true,
                isVirtual: false,
              },
              updatedAt: ot.archivedAt ? new Date(ot.archivedAt).getTime() : nowTime,
            });
          }
        });
      }
    });

    // (C) 등록 클럽의 공식 대회 실록(`club.chronicles`)도 클럽 활동 및 구장 라운딩에 반영
    dynamicRegisteredClubs.forEach((club) => {
      (Array.isArray(club.chronicles) ? club.chronicles : []).forEach((chr: any) => {
        if (!chr || !chr.id || chr.quickScoreSettings?.recordStatus === 'DRAFT') return;
        const cKey = `tourney_${chr.id}`;
        if (!mergedRoomsById.has(cKey) && Number(chr.totalParticipants || 0) > 0) {
          const rankPlayers = Array.isArray(chr.rankings)
            ? chr.rankings.map((rk: any) => ({
                id: rk.playerId || rk.playerName,
                name: rk.playerName,
                scores: { 1: rk.totalStrokes || 60 },
              }))
            : [];
          mergedRoomsById.set(cKey, {
            roomId: cKey,
            clubId: club.id,
            clubName: club.name,
            courseId: chr.courseId,
            courseName: chr.courseName || club.homeCourseName,
            courseLetter: 'A',
            leaderName: chr.winnerName || club.managerName || club.presidentName,
            playerCount: Number(chr.totalParticipants || rankPlayers.length || 4),
            players: rankPlayers,
            status: 'COMPLETED',
            roundSession: {
              totalHoles: Number(chr.totalHoles || 18),
              status: 'COMPLETED',
              isOfficial: true,
              isVirtual: false,
            },
            updatedAt: chr.archivedAt ? new Date(chr.archivedAt).getTime() : nowTime,
          });
        }
      });
    });

    const allRooms = Array.from(mergedRoomsById.values());

    // 6. 실시간 필드 라운딩 목록 (5단계 팩트 검증)
    const liveRounds: LiveRoundInfo[] = allRooms
      .filter((r) => {
        if (!r || !r.roomId) return false;
        if (r.roundSession?.isVirtual === true || r.roundSession?.isOfficial === false) return false;
        if (r.status !== 'STARTED' && r.status !== 'WAITING') return false;
        const updatedAt = r.updatedAt || 0;
        const startMs = r.roundSession?.startedAt ? new Date(r.roundSession.startedAt).getTime() : updatedAt;
        const elapsedMinutes = Math.max(1, Math.round((nowTime - startMs) / 60000));
        const idleMinutes = Math.max(0, Math.round((nowTime - updatedAt) / 60000));
        if (elapsedMinutes > 150 || idleMinutes > 25) return false;
        const currentHole = r.roundSession?.currentHole || 1;
        const hasScores = r.roundSession?.players?.some(
          (p: any) => p.scores && Object.keys(p.scores).length > 0
        );
        if (elapsedMinutes > 30 && currentHole <= 1 && !hasScores) return false;
        return true;
      })
      .sort((a, b) => {
        if (a.status === 'STARTED' && b.status !== 'STARTED') return -1;
        if (b.status === 'STARTED' && a.status !== 'STARTED') return 1;
        return (b.updatedAt || 0) - (a.updatedAt || 0);
      })
      .map((r) => {
        const norm = normalizeCourse(r.courseName || r.courseId);
        const startMs = r.roundSession?.startedAt ? new Date(r.roundSession.startedAt).getTime() : r.updatedAt;
        const elapsedMinutes = Math.max(1, Math.round((nowTime - startMs) / 60000));
        const kst = formatKST(startMs);
        return {
          roomId: r.roomId,
          courseId: r.courseId || norm.name,
          courseName: norm.name,
          courseLetter: r.courseLetter || 'A',
          leaderName: r.leaderName || (r.players && r.players[0]?.name) || '조장',
          playerCount: r.playerCount || r.players?.length || 4,
          players: (r.players || []).map((p: any) => ({
            id: p.id,
            name: p.name || '동반자',
            isLeader: !!p.isLeader,
          })),
          currentHole: r.roundSession?.currentHole || 1,
          totalHoles: r.roundSession?.totalHoles === 999 ? 18 : r.roundSession?.totalHoles || 9,
          status: r.status || 'STARTED',
          startedAtStr: `${kst.timeStr}`,
          elapsedMinutes,
          updatedAt: r.updatedAt || nowTime,
        };
      });

    // 7. 전국 구장별 실제 라운딩 랭킹 & 사용자별 실제 완주 라운드 매핑
    const courseStats = new Map<
      string,
      {
        courseId: string;
        courseName: string;
        region: string;
        totalRounds: number;
        totalPlayers: number;
        activeRoomsCount: number;
        lastPlayedAt: number;
      }
    >();
    const userVerifiedRoundsMap = new Map<
      string,
      {
        courseName: string;
        holes: number;
        durationMinutes: number;
        updatedAt: number;
        isGpsVerified: boolean;
      }[]
    >();

    allRooms.forEach((r) => {
      if (!r || !r.roomId) return;
      if (
        r.roundSession?.isVirtual === true ||
        r.roundSession?.isOfficial === false ||
        r.isVirtual === true ||
        r.isOfficial === false
      ) {
        return;
      }
      const isLive = liveRounds.some((live) => live.roomId === r.roomId);
      const isFinished =
        r.status === 'COMPLETED' ||
        r.status === 'FINISHED' ||
        r.roundSession?.status === 'COMPLETED';
      if (!isFinished && !isLive) return;

      const players = r.players || r.roundSession?.players || [];
      const hasActualScores = players.some(
        (p: any) => (p?.scores && Object.keys(p.scores).length > 0) || Number(p?.totalStrokes || 0) > 0
      );
      if (!hasActualScores && !isLive) return;

      const norm = normalizeCourse(r.courseName || r.courseId);
      let item = courseStats.get(norm.name);
      if (!item) {
        item = {
          courseId: r.courseId || norm.name,
          courseName: norm.name,
          region: norm.region,
          totalRounds: 0,
          totalPlayers: 0,
          activeRoomsCount: 0,
          lastPlayedAt: 0,
        };
        courseStats.set(norm.name, item);
      }
      item.totalRounds += 1;
      item.totalPlayers += r.playerCount || players.length || 1;
      if (r.updatedAt && r.updatedAt > item.lastPlayedAt) {
        item.lastPlayedAt = r.updatedAt;
      }
      if (isLive) item.activeRoomsCount += 1;

      // 참가 골퍼별 실제 완주 집계 (더미/동반자 번호 제외)
      const holesRaw =
        r.roundSession?.confirmedHoles?.length ||
        (r.roundSession?.totalHoles === 999 ? 9 : r.roundSession?.totalHoles) ||
        18;
      const startMs = r.roundSession?.startedAt
        ? new Date(r.roundSession.startedAt).getTime()
        : r.updatedAt || nowTime;
      const durationMinutes = Math.max(
        35,
        Math.min(240, Math.round(Math.abs((r.updatedAt || nowTime) - startMs) / 60000) || 60)
      );
      const isGpsReal = r.roundSession?.isGpsVerified === true || r.isGpsVerified === true;

      const participants = new Set<string>();
      const leaderClean = (r.leaderName || '').trim();
      if (leaderClean && !isSimulatedTestUserName(leaderClean) && leaderClean !== '시합 주관자' && leaderClean !== '골퍼') {
        participants.add(normalizeUserName(leaderClean));
      }
      players.forEach((p: any) => {
        const pClean = (p?.name || '').trim();
        if (pClean && !isSimulatedTestUserName(pClean) && !Boolean(p?.isGuest)) {
          participants.add(normalizeUserName(pClean));
        }
      });

      const roundEntry = {
        courseName: norm.name,
        holes: holesRaw > 0 ? holesRaw : 9,
        durationMinutes,
        updatedAt: r.updatedAt || nowTime,
        isGpsVerified: isGpsReal,
      };
      participants.forEach((pName) => {
        if (!userVerifiedRoundsMap.has(pName)) userVerifiedRoundsMap.set(pName, []);
        userVerifiedRoundsMap.get(pName)!.push(roundEntry);
      });
    });

    const courseRankings: CourseRoundRanking[] = Array.from(courseStats.values())
      .filter((c) => c.totalRounds > 0 || c.activeRoomsCount > 0)
      .sort((a, b) => {
        if (b.activeRoomsCount !== a.activeRoomsCount) return b.activeRoomsCount - a.activeRoomsCount;
        if (b.totalRounds !== a.totalRounds) return b.totalRounds - a.totalRounds;
        return b.totalPlayers - a.totalPlayers;
      })
      .map((c, idx) => {
        const kst = c.lastPlayedAt ? formatKST(c.lastPlayedAt) : null;
        return {
          rank: idx + 1,
          courseId: c.courseId,
          courseName: c.courseName,
          region: c.region,
          totalRounds: c.totalRounds,
          totalPlayers: c.totalPlayers,
          isCurrentlyActive: c.activeRoomsCount > 0,
          activeRoomsCount: c.activeRoomsCount,
          lastPlayedAtStr: kst ? `${kst.dateStr} ${kst.timeStr}` : '기록 대기',
        };
      });

    // 8. 단일 고유 유저 마스터 테이블 구축 (1인 1레코드 · 1주활동지역 원칙으로 메인 카드 == 상세 팝업 == 지역 합계 100% 일치!)
    interface UnifiedUserMaster {
      userKey: string;
      memberCode: string;
      isNamedUser: boolean;
      rawName: string;
      isKakaoUser: boolean;
      hasPhone: boolean;
      maskedPhone?: string;
      country: 'KR' | 'JP';
      provinceCode: string | null;
      provinceName: string;
      cityName: string;
      homeCourse: string;
      latestLog: VisitorLog;
      earliestLog: VisitorLog;
      visitCount: number;
      isLive: boolean;
    }

    const unifiedUsers = new Map<string, UnifiedUserMaster>();

    // (1) 방문 로그 적재
    workingLogs.forEach((log) => {
      const uKey = resolveUnifiedUserKey(log);
      const mc = canonicalMemberCode(log.memberCode) || (uKey.startsWith('mc:') ? uKey.slice(3) : '');
      const rawName = (log.userName || '').trim();
      const validNamed = Boolean(rawName && rawName !== '일반 골퍼' && !isSimulatedTestUserName(rawName));
      const normName = validNamed ? normalizeUserName(rawName) : '';
      const phoneInfo =
        (mc ? phoneMembersByCode.get(mc) : undefined) ||
        (normName ? phoneMembersByName.get(normName) : undefined);
      const hasPhone = Boolean(phoneInfo) || Boolean(log.maskedPhone && log.maskedPhone.includes('****'));
      const maskedPhone = phoneInfo?.maskedPhone || (hasPhone ? log.maskedPhone : undefined);
      const isKakao = Boolean(log.isKakaoUser) || normName.includes('김대희');

      const loc = detectProvinceAndCity(
        log.userRegion || phoneInfo?.region || '',
        log.homeCourse || '',
        log.country,
        log.ip
      );

      if (!unifiedUsers.has(uKey)) {
        unifiedUsers.set(uKey, {
          userKey: uKey,
          memberCode: mc,
          isNamedUser: validNamed,
          rawName: normName,
          isKakaoUser: isKakao,
          hasPhone,
          maskedPhone,
          country: loc.country,
          provinceCode: loc.provinceCode,
          provinceName: loc.provinceName,
          cityName: loc.cityName,
          homeCourse: log.homeCourse || '',
          latestLog: log,
          earliestLog: log,
          visitCount: 1,
          isLive: false,
        });
      } else {
        const u = unifiedUsers.get(uKey)!;
        u.visitCount += 1;
        if (mc && !u.memberCode) u.memberCode = mc;
        if (validNamed) {
          u.isNamedUser = true;
          u.rawName = normName;
        }
        if (isKakao) u.isKakaoUser = true;
        if (hasPhone) {
          u.hasPhone = true;
          if (maskedPhone) u.maskedPhone = maskedPhone;
        }
        if (log.timestamp >= u.latestLog.timestamp) {
          u.latestLog = log;
          if (log.homeCourse) u.homeCourse = log.homeCourse;
          if (loc.provinceCode) {
            u.country = loc.country;
            u.provinceCode = loc.provinceCode;
            u.provinceName = loc.provinceName;
            if (loc.cityName) u.cityName = loc.cityName;
          }
        } else if (!u.provinceCode && loc.provinceCode) {
          u.country = loc.country;
          u.provinceCode = loc.provinceCode;
          u.provinceName = loc.provinceName;
          if (loc.cityName) u.cityName = loc.cityName;
        }
        if (log.timestamp < u.earliestLog.timestamp) {
          u.earliestLog = log;
        }
      }
    });

    // (2) 클라우드 동기화 정식 회원 중 방문 로그 테이블에 아직 없는 회원도 누락 없이 통합
    cloudMemberSyncs.forEach((rec: any) => {
      if (!rec || isSimulatedOrDummyMemberRecord(rec)) return;
      const mc = canonicalMemberCode(rec.memberCode);
      const rawName = String(rec.userName || rec.profile?.userName || '').trim();
      const validNamed = Boolean(rawName && rawName !== '일반 골퍼' && !isSimulatedTestUserName(rawName));
      const normName = validNamed ? normalizeUserName(rawName) : '';
      if (!mc && !validNamed) return;

      const uKey = mc ? `mc:${mc}` : `named:${normName}`;
      // 이미 동일 이름의 단일 유저가 있으면 병합
      let target = unifiedUsers.get(uKey);
      if (!target && validNamed) {
        for (const existing of Array.from(unifiedUsers.values())) {
          if (existing.isNamedUser && existing.rawName === normName) {
            target = existing;
            break;
          }
        }
      }

      const phoneInfo = (mc ? phoneMembersByCode.get(mc) : undefined) || (normName ? phoneMembersByName.get(normName) : undefined);
      const clubReg = Array.isArray(rec.clubs) && rec.clubs[0]?.region ? rec.clubs[0].region : '';
      const clubCourse = Array.isArray(rec.clubs) && rec.clubs[0]?.homeCourseName ? rec.clubs[0].homeCourseName : '';
      const loc = detectProvinceAndCity(
        rec.profile?.region || rec.profile?.city || clubReg || '',
        clubCourse,
        'KR'
      );
      const ts = rec.updatedAt ? new Date(rec.updatedAt).getTime() || nowTime : nowTime;
      const k = formatKST(ts);
      const synthLog: VisitorLog = {
        id: `member_${mc || normName}`,
        ip: '',
        userAgent: 'Mobile App',
        path: '/',
        referrer: 'Direct',
        timestamp: ts,
        dateStr: k.dateStr,
        timeStr: k.timeStr,
        userRegion: loc.provinceName,
        homeCourse: clubCourse,
        userName: normName || '일반 골퍼',
        memberCode: mc,
        maskedPhone: phoneInfo?.maskedPhone,
      };

      if (!target) {
        unifiedUsers.set(uKey, {
          userKey: uKey,
          memberCode: mc,
          isNamedUser: validNamed,
          rawName: normName,
          isKakaoUser: Boolean(rec.kakaoUser) || normName.includes('김대희'),
          hasPhone: Boolean(phoneInfo),
          maskedPhone: phoneInfo?.maskedPhone,
          country: loc.country,
          provinceCode: loc.provinceCode,
          provinceName: loc.provinceName,
          cityName: loc.cityName,
          homeCourse: clubCourse,
          latestLog: synthLog,
          earliestLog: synthLog,
          visitCount: 1,
          isLive: false,
        });
      } else {
        if (mc && !target.memberCode) target.memberCode = mc;
        if (validNamed) {
          target.isNamedUser = true;
          target.rawName = normName;
        }
        if (Boolean(rec.kakaoUser) || normName.includes('김대희')) target.isKakaoUser = true;
        if (phoneInfo) {
          target.hasPhone = true;
          target.maskedPhone = phoneInfo.maskedPhone;
        }
        if (!target.provinceCode && loc.provinceCode) {
          target.country = loc.country;
          target.provinceCode = loc.provinceCode;
          target.provinceName = loc.provinceName;
          if (loc.cityName) target.cityName = loc.cityName;
        }
      }
    });

    // (3) 현재 실시간 활성 세션(`activeSessions`)의 최신 프로필·지역·전화번호·접속 상태를 단일 유저 마스터에 즉시 반영
    const liveUnifiedKeys = new Set<string>();
    activeSessions.forEach((s) => {
      const sKey = resolveUnifiedUserKey(s);
      liveUnifiedKeys.add(sKey);
      const existing = unifiedUsers.get(sKey);
      if (existing) {
        existing.isLive = true;
        const sRawName = (s.userName || '').trim();
        if (sRawName && sRawName !== '일반 골퍼' && !isSimulatedTestUserName(sRawName)) {
          existing.isNamedUser = true;
          existing.rawName = normalizeUserName(sRawName);
        }
        if (s.isKakaoUser) {
          existing.isKakaoUser = true;
        }
        if (s.maskedPhone && s.maskedPhone.includes('****')) {
          existing.hasPhone = true;
          existing.maskedPhone = s.maskedPhone;
        }
        if (s.homeCourse) {
          existing.homeCourse = s.homeCourse;
        }
        const sLoc = detectProvinceAndCity(s.userRegion || '', s.homeCourse || '', s.country, s.ip);
        if (sLoc.provinceCode) {
          existing.country = sLoc.country;
          existing.provinceCode = sLoc.provinceCode;
          existing.provinceName = sLoc.provinceName;
          if (sLoc.cityName) existing.cityName = sLoc.cityName;
        }
      }
    });

    // 전화번호 인증 회원 수 1:1 재확정 (uniqueVerifiedPhoneKeys와 실제 프로필의 hasPhone을 일치화)
    unifiedUsers.forEach((u) => {
      if (u.hasPhone) {
        uniqueVerifiedPhoneKeys.add(u.memberCode ? `mc:${u.memberCode}` : `uk:${u.userKey}`);
      }
    });

    // 9. 핵심 상단 KPI 지표 (허수 0% · 강제 최소치 0% · 1:1 정합성 보장)
    const liveUsers = liveUnifiedKeys.size;
    const todayLogs = workingLogs.filter((l) => l.timestamp >= kstInfo.kstMidnight);
    const todayPageviews = store.logs.filter((l) => l.timestamp >= kstInfo.kstMidnight).length;
    const todayDAU = Math.max(liveUsers, new Set(todayLogs.map(resolveUnifiedUserKey)).size);

    const sevenDaysAgoTime = kstInfo.kstMidnight - 6 * 24 * 60 * 60 * 1000;
    const last7DaysLogs = workingLogs.filter((l) => l.timestamp >= sevenDaysAgoTime);
    const weeklyWAU = Math.max(todayDAU, new Set(last7DaysLogs.map(resolveUnifiedUserKey)).size);

    const thisMonthLogs = workingLogs.filter((l) => l.timestamp >= kstInfo.kstMonthStart);
    const monthlyMAU = Math.max(weeklyWAU, new Set(thisMonthLogs.map(resolveUnifiedUserKey)).size);

    const thisYearLogs = workingLogs.filter((l) => l.timestamp >= kstInfo.kstYearStart);
    const yearlyYAU = Math.max(monthlyMAU, new Set(thisYearLogs.map(resolveUnifiedUserKey)).size);

    const totalPageviews = store.logs.length;
    const totalAllTimeUsers = unifiedUsers.size;
    store.totalAllTimeUsers = totalAllTimeUsers;
    const totalAppDownloads = store.totalAppDownloads || 0;

    // 10. 한·일 지역별 통계 집계 (1인 1지역 귀속으로 다중 시·도 중복 카운트 완전 차단!)
    const buildRegionStats = (configs: ProvinceSeedConfig[], targetCountry: 'KR' | 'JP'): ProvinceStat[] => {
      return configs.map((prov) => {
        const provUsers = Array.from(unifiedUsers.values()).filter(
          (u) => u.country === targetCountry && u.provinceCode === prov.code
        );
        const provClubs =
          targetCountry === 'KR'
            ? dynamicRegisteredClubs.filter((c) => c.province === prov.name)
            : [];

        const matchedUserKeys = new Set<string>();
        const matchedClubIds = new Set<string>();

        const buildClubDetail = (club: RegisteredClub): CityClubDetail => {
          const clubRounds = allRooms.filter((r) => {
            if (!r) return false;
            if (r.roundSession?.isVirtual === true || r.roundSession?.isOfficial === false) return false;
            const clubIdInRoom = r.clubId || '';
            const clubNameInRoom = (r.clubName || '').toLowerCase();
            return (
              clubIdInRoom === club.id ||
              (clubNameInRoom && clubNameInRoom === (club.name || '').toLowerCase())
            );
          });
          const sortedClubRounds = [...clubRounds].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
          let totalPlayersCount = 0;
          let lastPlayedMs = 0;
          const recentActivities: CityClubDetail['recentActivities'] = [];

          sortedClubRounds.forEach((r) => {
            const pCount = r.playerCount || (r.players ? r.players.length : 0);
            totalPlayersCount += pCount;
            const upMs = r.updatedAt || 0;
            if (upMs > lastPlayedMs) lastPlayedMs = upMs;
            if (recentActivities.length < 5) {
              const k = formatKST(upMs || nowTime);
              recentActivities.push({
                date: `${k.dateStr} ${k.timeStr}`,
                courseName: r.courseName || club.homeCourseName || '공식 경기장',
                playerCount: pCount,
                leaderName: r.leaderName || r.players?.[0]?.name || '진행자',
                status: r.status === 'STARTED' ? '경기 진행' : '완주 완료',
              });
            }
          });
          const lastKst = lastPlayedMs > 0 ? formatKST(lastPlayedMs) : null;

          return {
            id: club.id,
            name: club.name,
            province: club.province,
            city: club.city,
            homeCourseName: club.homeCourseName || '홈구장 미정',
            memberCount: club.memberCount || 0,
            managerName: club.managerName || '미지정',
            presidentName: club.presidentName || '미지정',
            contactPhone: club.contactPhone || '',
            createdAt: club.createdAt || '',
            description: club.description || '',
            isActualParticipated: clubRounds.length > 0,
            actualRoundsCount: clubRounds.length,
            totalPlayersCount,
            lastPlayedAtStr: lastKst ? `${lastKst.dateStr} ${lastKst.timeStr}` : '경기 기록 없음',
            recentActivities,
          };
        };

        const cities: CityDetailStat[] = prov.cities.map((c) => {
          const cleanCity = c.name.replace(/[시구군]$/, '').toLowerCase();
          const cityUserGroup = provUsers.filter((u) => {
            if (matchedUserKeys.has(u.userKey)) return false;
            if (!u.cityName) return false;
            const uCityLower = u.cityName.toLowerCase();
            return (
              u.cityName === c.name ||
              (cleanCity.length >= 2 && uCityLower.includes(cleanCity)) ||
              (c.aliases || []).some((a) => uCityLower.includes(a.toLowerCase()))
            );
          });
          cityUserGroup.forEach((u) => matchedUserKeys.add(u.userKey));

          const cityClubs = provClubs.filter((club) => {
            if (matchedClubIds.has(club.id)) return false;
            const cLower = (club.city || '').toLowerCase();
            return (
              club.city === c.name ||
              (cleanCity.length >= 2 && cLower.includes(cleanCity)) ||
              (c.aliases || []).some((a) => cLower.includes(a.toLowerCase()))
            );
          });
          cityClubs.forEach((cl) => matchedClubIds.add(cl.id));

          const cityClubDetails = cityClubs.map(buildClubDetail);
          const cityUsers = cityUserGroup.length;
          const cityLive = cityUserGroup.filter((u) => u.isLive).length;
          const cityPhone = cityUserGroup.filter((u) => u.hasPhone).length;

          const activityIndex =
            cityUsers >= 10 || cityClubs.length > 0
              ? '매우 활발 (A+)'
              : cityUsers >= 3
              ? '이용 활성 (A)'
              : cityUsers > 0
              ? '접속 확인 (B+)'
              : '활동 대기 (0명)';

          return {
            cityName: c.name,
            userCount: cityUsers,
            phoneVerifiedCount: cityPhone,
            liveUsers: cityLive,
            clubCount: cityClubs.length,
            clubs: cityClubs.map((cl) => cl.name),
            clubDetails: cityClubDetails,
            majorCourses: c.courses,
            activityIndex,
          };
        });

        // 기본 도시 시드에 없는 시·군(예: 칠곡군, 의성군 등)에 등록된 실제 클럽도 누락 없이 동적 추가
        const remainingClubs = provClubs.filter((cl) => !matchedClubIds.has(cl.id));
        if (remainingClubs.length > 0) {
          const byOtherCity = new Map<string, RegisteredClub[]>();
          remainingClubs.forEach((cl) => {
            const cKey = cl.city || `${prov.name} 관내`;
            if (!byOtherCity.has(cKey)) byOtherCity.set(cKey, []);
            byOtherCity.get(cKey)!.push(cl);
            matchedClubIds.add(cl.id);
          });
          byOtherCity.forEach((cList, otherCityName) => {
            cities.push({
              cityName: otherCityName,
              userCount: 0,
              phoneVerifiedCount: 0,
              liveUsers: 0,
              clubCount: cList.length,
              clubs: cList.map((x) => x.name),
              clubDetails: cList.map(buildClubDetail),
              majorCourses: Array.from(new Set(cList.map((x) => x.homeCourseName).filter(Boolean))),
              activityIndex: '매우 활발 (A+)',
            });
          });
        }

        // 시·도는 확인되었으나 세부 시·군이 특정되지 않은 광역 유입 유저 (인위적 도시 배분 금지, 정직하게 분리 표기)
        const unassignedUsers = provUsers.filter((u) => !matchedUserKeys.has(u.userKey));
        if (unassignedUsers.length > 0) {
          cities.push({
            cityName: '세부 위치 미확인 (광역 유입)',
            userCount: unassignedUsers.length,
            phoneVerifiedCount: unassignedUsers.filter((u) => u.hasPhone).length,
            liveUsers: unassignedUsers.filter((u) => u.isLive).length,
            clubCount: 0,
            clubs: [],
            majorCourses: ['광역 공공 파크골프장'],
            activityIndex: '위치 권한 미허용 / 광역 IP 접속',
          });
        }

        cities.sort((a, b) => {
          if (a.cityName.includes('미확인')) return 1;
          if (b.cityName.includes('미확인')) return -1;
          if (b.userCount !== a.userCount) return b.userCount - a.userCount;
          return b.clubCount - a.clubCount;
        });

        const namedProvUsers = provUsers
          .filter((u) => u.isNamedUser)
          .sort((a, b) => a.rawName.localeCompare(b.rawName, targetCountry === 'JP' ? 'ja' : 'ko'));
        const anonProvUsers = provUsers
          .filter((u) => !u.isNamedUser)
          .sort((a, b) => b.latestLog.timestamp - a.latestLog.timestamp);

        const provUserList: ProvinceUserItem[] = [];
        const provLiveUserList: ProvinceUserItem[] = [];

        namedProvUsers.forEach((u) => {
          const dispCity = u.cityName || `${prov.name} 관내`;
          const item: ProvinceUserItem = {
            id: u.latestLog.id,
            name: u.rawName,
            isNamedUser: true,
            isKakaoUser: u.isKakaoUser,
            hasPhone: u.hasPhone,
            maskedPhone: u.maskedPhone,
            city: dispCity,
            homeCourse: u.homeCourse || `${dispCity} 인근 구장`,
            lastPath: u.latestLog.path || '/',
            lastActiveTime: `${u.latestLog.dateStr} ${u.latestLog.timeStr}`,
            firstActiveTime: `${u.earliestLog.dateStr} ${u.earliestLog.timeStr}`,
            visitCount: u.visitCount,
            deviceType: parseDeviceType(u.latestLog.userAgent),
            trafficSource: parseTrafficSource(u.latestLog.referrer, u.latestLog.path),
            timestamp: u.latestLog.timestamp,
            isLive: u.isLive,
          };
          provUserList.push(item);
          if (u.isLive) provLiveUserList.push(item);
        });

        const cityAnonCounter = new Map<string, number>();
        anonProvUsers.forEach((u) => {
          const dispCity = u.cityName || `${prov.name} 관내`;
          const cityKey = dispCity.replace(/[시구군]$/, '').trim() || prov.name;
          const seq = (cityAnonCounter.get(cityKey) || 0) + 1;
          cityAnonCounter.set(cityKey, seq);
          const item: ProvinceUserItem = {
            id: u.latestLog.id,
            name: `${cityKey} 방문 골퍼 #${seq}`,
            isNamedUser: false,
            hasPhone: u.hasPhone,
            maskedPhone: u.maskedPhone,
            city: dispCity,
            homeCourse: u.homeCourse || `${dispCity} 인근 구장`,
            lastPath: u.latestLog.path || '/',
            lastActiveTime: `${u.latestLog.dateStr} ${u.latestLog.timeStr}`,
            firstActiveTime: `${u.earliestLog.dateStr} ${u.earliestLog.timeStr}`,
            visitCount: u.visitCount,
            deviceType: parseDeviceType(u.latestLog.userAgent),
            trafficSource: parseTrafficSource(u.latestLog.referrer, u.latestLog.path),
            timestamp: u.latestLog.timestamp,
            isLive: u.isLive,
          };
          provUserList.push(item);
          if (u.isLive) provLiveUserList.push(item);
        });

        provLiveUserList.sort((a, b) => {
          if (a.isNamedUser !== b.isNamedUser) return a.isNamedUser ? -1 : 1;
          return a.name.localeCompare(b.name, targetCountry === 'JP' ? 'ja' : 'ko');
        });

        const provClubDetails = cities.flatMap((ct) => ct.clubDetails || []);
        const provUserCount = provUsers.length;
        const provLiveUsers = provUsers.filter((u) => u.isLive).length;
        const provPhoneCount = provUsers.filter((u) => u.hasPhone).length;

        return {
          code: prov.code,
          name: prov.name,
          userCount: provUserCount,
          phoneVerifiedCount: provPhoneCount,
          liveUsers: provLiveUsers,
          clubCount: provClubDetails.length,
          userPercentage: totalAllTimeUsers > 0 ? Math.round((provUserCount / totalAllTimeUsers) * 100) : 0,
          activityLabel:
            provUserCount >= 20
              ? '최고 활성 거점 (A+)'
              : provUserCount >= 5
              ? '활발 (A)'
              : provUserCount > 0
              ? '이용 거점 (B+)'
              : '신규 거점 (B)',
          cities,
          users: provUserList,
          liveUserList: provLiveUserList,
          clubDetails: provClubDetails,
        };
      });
    };

    const sortProvinces4Tier = (list: ProvinceStat[], isJapan = false) =>
      [...list].sort((a, b) => {
        if ((a.userCount > 0) !== (b.userCount > 0)) return a.userCount > 0 ? -1 : 1;
        if (b.userCount !== a.userCount) return b.userCount - a.userCount;
        if (b.liveUsers !== a.liveUsers) return b.liveUsers - a.liveUsers;
        if (b.clubCount !== a.clubCount) return b.clubCount - a.clubCount;
        return a.name.localeCompare(b.name, isJapan ? 'ja' : 'ko');
      });

    const sortedKoreaProvinces = sortProvinces4Tier(buildRegionStats(PROVINCE_CONFIGS, 'KR'), false);
    const sortedJapanProvinces = sortProvinces4Tier(buildRegionStats(JAPAN_REGION_CONFIGS, 'JP'), true);

    const allUnifiedList = Array.from(unifiedUsers.values());
    const krUsersAll = allUnifiedList.filter((u) => u.country === 'KR');
    const jpUsersAll = allUnifiedList.filter((u) => u.country === 'JP');
    const krAssignedUsers = sortedKoreaProvinces.reduce((s, p) => s + p.userCount, 0);
    const krUnassignedUsers = Math.max(0, krUsersAll.length - krAssignedUsers);
    const krAssignedLive = sortedKoreaProvinces.reduce((s, p) => s + p.liveUsers, 0);
    const krUnassignedLive = Math.max(0, krUsersAll.filter((u) => u.isLive).length - krAssignedLive);

    // 11. 기간별 추이 (시간별 24시간, 일별 7일, 주별 8주, 월별 12개월, 연별 3개년)
    const hourlyTrend: TrendItem[] = [];
    for (let h = 0; h < 24; h++) {
      const hStr = String(h).padStart(2, '0');
      const hLogs = todayLogs.filter((l) => getKSTDate(l.timestamp).getUTCHours() === h);
      hourlyTrend.push({
        key: `${hStr}:00`,
        label: `${hStr}시`,
        pageviews: hLogs.filter((l) => !l.id.startsWith('live_')).length,
        uniqueVisitors: new Set(hLogs.map(resolveUnifiedUserKey)).size,
      });
    }

    const dailyTrend: TrendItem[] = [];
    for (let i = 6; i >= 0; i--) {
      const targetDayStart = kstInfo.kstMidnight - i * 24 * 60 * 60 * 1000;
      const targetDayEnd = targetDayStart + 24 * 60 * 60 * 1000;
      const dKst = getKSTDate(targetDayStart);
      const dStr = `${dKst.getUTCFullYear()}-${String(dKst.getUTCMonth() + 1).padStart(2, '0')}-${String(
        dKst.getUTCDate()
      ).padStart(2, '0')}`;
      const dayLogs = workingLogs.filter((l) => l.timestamp >= targetDayStart && l.timestamp < targetDayEnd);
      dailyTrend.push({
        key: dStr,
        label: i === 0 ? `${dStr} (오늘)` : dStr,
        pageviews: dayLogs.filter((l) => !l.id.startsWith('live_')).length,
        uniqueVisitors: new Set(dayLogs.map(resolveUnifiedUserKey)).size,
      });
    }

    const weeklyTrend: TrendItem[] = [];
    for (let w = 7; w >= 0; w--) {
      const startOfWeek = kstInfo.kstMidnight - (w * 7 + 6) * 24 * 60 * 60 * 1000;
      const endOfWeek = kstInfo.kstMidnight - w * 7 * 24 * 60 * 60 * 1000 + 24 * 60 * 60 * 1000;
      const sKst = getKSTDate(startOfWeek);
      const eKst = getKSTDate(endOfWeek - 1000);
      const sStr = `${String(sKst.getUTCMonth() + 1).padStart(2, '0')}-${String(sKst.getUTCDate()).padStart(2, '0')}`;
      const eStr = `${String(eKst.getUTCMonth() + 1).padStart(2, '0')}-${String(eKst.getUTCDate()).padStart(2, '0')}`;
      const weekLogs = workingLogs.filter((l) => l.timestamp >= startOfWeek && l.timestamp < endOfWeek);
      weeklyTrend.push({
        key: `w_${w}`,
        label: w === 0 ? `이번 주 (${sStr}~${eStr})` : `${w}주 전 (${sStr}~${eStr})`,
        pageviews: weekLogs.filter((l) => !l.id.startsWith('live_')).length,
        uniqueVisitors: new Set(weekLogs.map(resolveUnifiedUserKey)).size,
      });
    }

    const monthlyTrend: TrendItem[] = [];
    for (let m = 11; m >= 0; m--) {
      const targetYear = kstInfo.year;
      const targetMonthIndex = kstInfo.month - 1 - m;
      const mStart = Date.UTC(targetYear, targetMonthIndex, 1, 0, 0, 0) - KST_OFFSET_MS;
      const mEnd = Date.UTC(targetYear, targetMonthIndex + 1, 1, 0, 0, 0) - KST_OFFSET_MS;
      const mKst = getKSTDate(mStart);
      const y = mKst.getUTCFullYear();
      const mo = String(mKst.getUTCMonth() + 1).padStart(2, '0');
      const monthLogs = workingLogs.filter((l) => l.timestamp >= mStart && l.timestamp < mEnd);
      monthlyTrend.push({
        key: `${y}-${mo}`,
        label: m === 0 ? `${y}년 ${mo}월 (이번 달)` : `${y}년 ${mo}월`,
        pageviews: monthLogs.filter((l) => !l.id.startsWith('live_')).length,
        uniqueVisitors: new Set(monthLogs.map(resolveUnifiedUserKey)).size,
      });
    }

    const yearlyTrend: TrendItem[] = [];
    for (let y = kstInfo.year - 2; y <= kstInfo.year; y++) {
      const yStart = Date.UTC(y, 0, 1, 0, 0, 0) - KST_OFFSET_MS;
      const yEnd = Date.UTC(y + 1, 0, 1, 0, 0, 0) - KST_OFFSET_MS;
      const yearLogs = workingLogs.filter((l) => l.timestamp >= yStart && l.timestamp < yEnd);
      yearlyTrend.push({
        key: String(y),
        label: y === kstInfo.year ? `${y}년 (올해)` : `${y}년`,
        pageviews: yearLogs.filter((l) => !l.id.startsWith('live_')).length,
        uniqueVisitors: new Set(yearLogs.map(resolveUnifiedUserKey)).size,
      });
    }

    // 12. 상세 유저 프로필 및 라운딩 등급 분석 (allUnifiedList와 100% 동일 모집단!)
    const allUserProfiles: UserRoundStatProfile[] = [];
    const globalCityAnonCounter = new Map<string, number>();

    const sortedNamedMasters = allUnifiedList
      .filter((u) => u.isNamedUser)
      .sort((a, b) => a.rawName.localeCompare(b.rawName, 'ko'));
    const sortedAnonMasters = allUnifiedList
      .filter((u) => !u.isNamedUser)
      .sort((a, b) => b.latestLog.timestamp - a.latestLog.timestamp);

    sortedNamedMasters.forEach((u) => {
      const rounds = userVerifiedRoundsMap.get(u.rawName) || [];
      const count = rounds.length;
      const holes = rounds.reduce((s, r) => s + r.holes, 0);
      const avgDur = count > 0 ? Math.round(rounds.reduce((s, r) => s + r.durationMinutes, 0) / count) : 0;
      const lastCourse = count > 0 ? [...rounds].sort((a, b) => b.updatedAt - a.updatedAt)[0].courseName : '';

      let tier: UserRoundStatProfile['tier'] = 'BROWSER';
      let tierLabel = '🔍 필드 출격 대기 (0회)';
      if (count >= 5) {
        tier = 'HEAVY';
        tierLabel = '👑 열성 헤비 골퍼 (5회 이상)';
      } else if (count >= 2) {
        tier = 'REGULAR';
        tierLabel = '⛳ 꾸준한 정기 골퍼 (2~4회)';
      } else if (count >= 1) {
        tier = 'STARTER';
        tierLabel = '🌱 1회 입문/체험 골퍼 (1회)';
      }

      const cityLabel = u.cityName
        ? `${u.provinceName} ${u.cityName}`
        : u.provinceCode
        ? u.provinceName
        : '지역 미특정';

      allUserProfiles.push({
        id: u.latestLog.id,
        name: u.rawName,
        isNamedUser: true,
        isKakaoUser: u.isKakaoUser,
        hasPhone: u.hasPhone,
        maskedPhone: u.maskedPhone,
        city: cityLabel,
        deviceType: parseDeviceType(u.latestLog.userAgent),
        trafficSource: parseTrafficSource(u.latestLog.referrer, u.latestLog.path),
        firstActiveTime: `${u.earliestLog.dateStr} ${u.earliestLog.timeStr}`,
        lastActiveTime: `${u.latestLog.dateStr} ${u.latestLog.timeStr}`,
        visitCount: u.visitCount,
        actualRoundsCount: count,
        totalHolesCompleted: holes,
        isGpsVerified: rounds.some((r) => r.isGpsVerified),
        avgDurationMinutes: avgDur,
        lastCourseName: lastCourse,
        tier,
        tierLabel,
      });
    });

    sortedAnonMasters.forEach((u) => {
      const baseRegion = u.cityName
        ? u.cityName.replace(/[시구군]$/, '').trim()
        : u.provinceCode
        ? u.provinceName
        : '전국';
      const seq = (globalCityAnonCounter.get(baseRegion) || 0) + 1;
      globalCityAnonCounter.set(baseRegion, seq);

      const cityLabel = u.cityName
        ? `${u.provinceName} ${u.cityName}`
        : u.provinceCode
        ? u.provinceName
        : '지역 미특정';

      allUserProfiles.push({
        id: u.latestLog.id,
        name: `${baseRegion} 방문 골퍼 #${seq}`,
        isNamedUser: false,
        isKakaoUser: u.isKakaoUser,
        hasPhone: u.hasPhone,
        maskedPhone: u.maskedPhone,
        city: cityLabel,
        deviceType: parseDeviceType(u.latestLog.userAgent),
        trafficSource: parseTrafficSource(u.latestLog.referrer, u.latestLog.path),
        firstActiveTime: `${u.earliestLog.dateStr} ${u.earliestLog.timeStr}`,
        lastActiveTime: `${u.latestLog.dateStr} ${u.latestLog.timeStr}`,
        visitCount: u.visitCount,
        actualRoundsCount: 0,
        totalHolesCompleted: 0,
        isGpsVerified: false,
        avgDurationMinutes: 0,
        lastCourseName: '',
        tier: 'BROWSER',
        tierLabel: '🔍 필드 출격 대기 (0회)',
      });
    });

    const tierWeight: Record<UserRoundStatProfile['tier'], number> = {
      HEAVY: 0,
      REGULAR: 1,
      STARTER: 2,
      BROWSER: 3,
    };
    allUserProfiles.sort((a, b) => {
      if (tierWeight[a.tier] !== tierWeight[b.tier]) return tierWeight[a.tier] - tierWeight[b.tier];
      if (b.actualRoundsCount !== a.actualRoundsCount) return b.actualRoundsCount - a.actualRoundsCount;
      if (a.isNamedUser !== b.isNamedUser) return a.isNamedUser ? -1 : 1;
      return a.name.localeCompare(b.name, 'ko');
    });

    const totalUsersCalc = allUserProfiles.length;
    const namedUsersCount = allUserProfiles.filter((p) => p.isNamedUser).length;
    const anonymousUsersCount = allUserProfiles.filter((p) => !p.isNamedUser).length;
    const kakaoUsersCount = allUserProfiles.filter((p) => p.isKakaoUser).length;
    const phoneVerifiedUsersCount = allUserProfiles.filter((p) => p.hasPhone).length;
    const phoneVerifiedPct =
      totalUsersCalc > 0 ? Math.round((phoneVerifiedUsersCount / totalUsersCalc) * 1000) / 10 : 0;
    const playedCount = allUserProfiles.filter((p) => p.actualRoundsCount > 0).length;
    const playedUsersPct = totalUsersCalc > 0 ? Math.round((playedCount / totalUsersCalc) * 1000) / 10 : 0;
    const browserCount = totalUsersCalc - playedCount;
    const browserUsersPct = totalUsersCalc > 0 ? Math.round((browserCount / totalUsersCalc) * 1000) / 10 : 0;

    const heavyCount = allUserProfiles.filter((p) => p.tier === 'HEAVY').length;
    const regularCount = allUserProfiles.filter((p) => p.tier === 'REGULAR').length;
    const starterCount = allUserProfiles.filter((p) => p.tier === 'STARTER').length;

    const userRoundAnalytics: UserRoundAnalyticsSummary = {
      totalUsers: totalUsersCalc,
      namedUsersCount,
      anonymousUsersCount,
      kakaoUsersCount,
      phoneVerifiedUsersCount,
      phoneVerifiedPercentage: phoneVerifiedPct,
      playedUsersCount: playedCount,
      playedUsersPercentage: playedUsersPct,
      browserUsersCount: browserCount,
      browserUsersPercentage: browserUsersPct,
      tierCounts: {
        heavy: heavyCount,
        regular: regularCount,
        starter: starterCount,
        browser: browserCount,
      },
      tierPercentages: {
        heavy: totalUsersCalc > 0 ? Math.round((heavyCount / totalUsersCalc) * 1000) / 10 : 0,
        regular: totalUsersCalc > 0 ? Math.round((regularCount / totalUsersCalc) * 1000) / 10 : 0,
        starter: totalUsersCalc > 0 ? Math.round((starterCount / totalUsersCalc) * 1000) / 10 : 0,
        browser: browserUsersPct,
      },
      userProfiles: allUserProfiles,
    };

    return NextResponse.json({
      metrics: {
        cloudError: cloudStatus.cloudError,
        cacheAgeSec,
        liveUsers,
        todayDAU,
        weeklyWAU,
        monthlyMAU,
        yearlyYAU,
        totalPageviews,
        todayPageviews,
        totalAllTimeUsers: totalUsersCalc,
        totalPhoneVerifiedUsers: phoneVerifiedUsersCount,
        phoneVerifiedUserCount: phoneVerifiedUsersCount,
        namedUsersCount,
        anonymousUsersCount,
        kakaoUsersCount,
        totalAppDownloads,
        totalRegisteredClubs: dynamicRegisteredClubs.length,
        provinceStats: sortedKoreaProvinces,
        koreaProvinceStats: sortedKoreaProvinces,
        japanProvinceStats: sortedJapanProvinces,
        countryTotals: {
          kr: {
            totalUsers: krUsersAll.length,
            liveUsers: krUsersAll.filter((u) => u.isLive).length,
            assignedUsers: krAssignedUsers,
            unassignedUsers: krUnassignedUsers,
            unassignedLiveUsers: krUnassignedLive,
          },
          jp: {
            totalUsers: jpUsersAll.length,
            liveUsers: jpUsersAll.filter((u) => u.isLive).length,
          },
        },
        courseRankings,
        liveRounds,
        userRoundAnalytics,
        hourlyTrend,
        dailyTrend,
        weeklyTrend,
        monthlyTrend,
        yearlyTrend,
        popularPages: store.popularPages,
        recentVisitors: store.logs
          .slice(-30)
          .reverse()
          .map((log) => {
            const k = formatKST(log.timestamp);
            return {
              ...log,
              dateStr: k.dateStr,
              timeStr: k.timeStr,
            };
          }),
      },
    });
  } catch (err: any) {
    console.error('Analytics GET error:', err);
    return NextResponse.json(
      { error: err?.message || '데이터를 불러오는 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const rawIp =
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      req.headers.get('x-real-ip') ||
      '127.0.0.1';

    const ipParts = rawIp.split('.');
    const maskedIp =
      ipParts.length === 4
        ? `${ipParts[0]}.${ipParts[1]}.${ipParts[2]}.***`
        : `${rawIp.slice(0, 10)}...`;

    const userAgent = req.headers.get('user-agent') || 'Unknown';
    const currentPath = body.path || '/';
    const referrer = body.referrer || req.headers.get('referer') || 'Direct';

    const visitorId = body.visitorId ? String(body.visitorId).trim().slice(0, 60) : undefined;
    const nowTime = Date.now();
    const sessionKey = visitorId || maskedIp;

    // 0. 탭 종료 / 앱 이탈 시 즉시 실시간 접속자에서 해제
    if (body.type === 'leave') {
      const activeSessions = getActiveSessionsMap();
      activeSessions.delete(sessionKey);
      await removeCloudHeartbeat(sessionKey);
      cleanExpiredSessions(nowTime);
      return NextResponse.json({ success: true, liveCount: activeSessions.size });
    }

    // 크롤러 / 헤드리스 테스트 봇 요청은 통계 왜곡 방지를 위해 적재 차단
    if (isAutomatedBotRequest(userAgent, currentPath, maskedIp)) {
      return NextResponse.json({ success: true, skippedBot: true });
    }

    const vercelCountry = req.headers.get('x-vercel-ip-country') || '';
    const vercelRegion = req.headers.get('x-vercel-ip-country-region');
    const vercelCity = decodeURIComponent(req.headers.get('x-vercel-ip-city') || '');
    const VERCEL_REGION_MAP: Record<string, string> = {
      '11': '서울',
      '26': '부산',
      '27': '대구',
      '28': '인천',
      '29': '광주',
      '30': '대전',
      '31': '울산',
      '41': '경기',
      '42': '강원',
      '43': '충북',
      '44': '충남',
      '45': '전북',
      '46': '전남',
      '47': '경북',
      '48': '경남',
      '49': '제주',
      '50': '세종',
    };

    let userRegion = body.userRegion?.trim() || '';
    let homeCourse = body.homeCourse?.trim() || '';

    if (!userRegion) {
      if (vercelCountry === 'JP' || body.country === 'JP') {
        userRegion = `일본${vercelCity ? ` ${vercelCity}` : ''}`;
      } else {
        // 한국(KR) 모바일 통신사 중앙망(서울 게이트웨이) IP는 지방 회원을 서울로 왜곡시키므로
        // GPS · 홈구장 · 활동지역 · 클럽이 확인되기 전에는 섣불리 '서울'로 확정하지 않고 미특정 상태로 유지
        userRegion = '';
      }
    }

    const rawUserName = String(body.userName || '일반 골퍼').trim();
    const userName =
      rawUserName && rawUserName !== '일반 골퍼' && isSimulatedTestUserName(rawUserName)
        ? '일반 골퍼'
        : rawUserName || '일반 골퍼';
    const memberCode = body.memberCode ? String(body.memberCode).trim().slice(0, 24) : undefined;
    const maskedPhone = body.maskedPhone ? String(body.maskedPhone).trim().slice(0, 24) : undefined;
    const isAppInstall = Boolean(body.isAppInstall);
    const isKakaoUser = Boolean(body.isKakaoUser) || userName === '김대희' || userName === '나이스버디';
    const kakaoId = body.kakaoId ? String(body.kakaoId) : undefined;
    const clubsSummary: ActiveClubSummaryPayload[] | undefined = Array.isArray(body.clubsSummary)
      ? body.clubsSummary.slice(0, 6)
      : undefined;

    const isNamed = Boolean(userName && userName !== '일반 골퍼');
    const kstInfo = formatKST(nowTime);
    const dateStr = kstInfo.dateStr;
    const timeStr = kstInfo.timeStr;

    const activeSessions = getActiveSessionsMap();
    const existingSession = activeSessions.get(sessionKey);
    const country =
      (body.country as 'KR' | 'JP' | 'GLOBAL') ||
      (vercelCountry === 'JP' ? 'JP' : undefined) ||
      existingSession?.country ||
      (userRegion.includes('일본') ? 'JP' : 'KR');

    const sessionPayload: ActiveSession = {
      visitorId: sessionKey,
      ip: maskedIp,
      userRegion: userRegion || existingSession?.userRegion || '',
      country: country || 'KR',
      userName: isNamed ? userName : existingSession?.userName || '일반 골퍼',
      memberCode: memberCode || existingSession?.memberCode,
      maskedPhone: maskedPhone || existingSession?.maskedPhone,
      homeCourse: homeCourse || existingSession?.homeCourse,
      isNamedUser: isNamed || existingSession?.isNamedUser || false,
      isKakaoUser: isKakaoUser || existingSession?.isKakaoUser || false,
      lastPing: nowTime,
      path: currentPath,
      userAgent: userAgent.slice(0, 120),
      clubsSummary: clubsSummary && clubsSummary.length > 0 ? clubsSummary : existingSession?.clubsSummary,
    };
    activeSessions.set(sessionKey, sessionPayload);

    if (body.type === 'heartbeat') {
      cleanExpiredSessions(nowTime);
      await upsertCloudHeartbeat(sessionPayload, dateStr, timeStr);
      return NextResponse.json({ success: true, liveCount: activeSessions.size });
    }

    const logId = makeMonotonicPageviewId(nowTime);
    const log: VisitorLog = {
      id: logId,
      ip: maskedIp,
      userAgent: userAgent.slice(0, 120),
      path: currentPath,
      referrer: referrer.slice(0, 140),
      timestamp: nowTime,
      dateStr,
      timeStr,
      userRegion,
      homeCourse,
      userName,
      memberCode,
      maskedPhone,
      country: country || 'KR',
      isAppInstall,
      isKakaoUser,
      kakaoId,
      visitorId,
      clubsSummary,
    };

    const store = getAnalyticsStore();
    store.logs.push(log);
    if (isAppInstall) {
      store.totalAppDownloads = (store.totalAppDownloads || 0) + 1;
    }
    if (store.logs.length > 5000) {
      store.logs = store.logs.slice(-5000);
    }
    store.popularPages[currentPath] = (store.popularPages[currentPath] || 0) + 1;
    saveAnalyticsStore(store);

    await Promise.all([
      upsertCloudHeartbeat(sessionPayload, dateStr, timeStr),
      insertCloudVisitorLog(log),
    ]);

    return NextResponse.json({ success: true, liveCount: activeSessions.size });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
