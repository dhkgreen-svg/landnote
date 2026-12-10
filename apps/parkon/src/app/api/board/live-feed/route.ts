import { NextResponse } from 'next/server';
import type { ParkGolfNewsItem, TournamentNotice } from '@/types/board';
import { formatBilingualRegion } from '@/lib/bilingualBoardHelper';

export const runtime = 'nodejs';
export const revalidate = 3600; // 1시간마다 자동 갱신

interface RawRssItem {
  title: string;
  link: string;
  pubDate: string;
  source: string;
  description: string;
}

const REGION_COORDS: Array<{ keywords: string[]; region: string; lat: number; lng: number }> = [
  { keywords: ['구미', '고아', '동락', '양포', '해평'], region: '경북 구미', lat: 36.1195, lng: 128.3446 },
  { keywords: ['대구', '수성', '달성', '금호강'], region: '대구', lat: 35.8714, lng: 128.6014 },
  { keywords: ['경북', '포항', '경주', '안동', '김천', '상주', '영천', '칠곡', '경산', '성주', '의성'], region: '경북', lat: 36.4919, lng: 128.8889 },
  { keywords: ['경남', '창원', '김해', '진주', '양산', '밀양', '거제', '함안', '창녕'], region: '경남', lat: 35.4606, lng: 128.2132 },
  { keywords: ['부산', '삼락', '화명', '대저', '기장'], region: '부산', lat: 35.1796, lng: 129.0756 },
  { keywords: ['울산', '태화강'], region: '울산', lat: 35.5384, lng: 129.3114 },
  { keywords: ['서울', '한강', '잠실', '월드컵', '노을'], region: '서울', lat: 37.5665, lng: 126.978 },
  { keywords: ['인천', '청라', '송도', '계양'], region: '인천', lat: 37.4563, lng: 126.7052 },
  { keywords: ['경기', '양평', '수원', '용인', '화성', '파주', '고양', '평택', '여주', '안성', '이천', '남양주', '가평', '포천'], region: '경기', lat: 37.4138, lng: 127.5183 },
  { keywords: ['강원', '화천', '춘천', '원주', '강릉', '속초', '홍천', '횡성', '영월', '평창'], region: '강원', lat: 37.8228, lng: 128.1555 },
  { keywords: ['충북', '청주', '충주', '제천', '음성', '진천', '괴산', '단양', '옥천'], region: '충북', lat: 36.6357, lng: 127.4917 },
  { keywords: ['충남', '천안', '아산', '공주', '논산', '부여', '청양', '서산', '당진', '보령', '홍성'], region: '충남', lat: 36.5184, lng: 126.8 },
  { keywords: ['대전', '유성', '갑천'], region: '대전', lat: 36.3504, lng: 127.3845 },
  { keywords: ['세종', '금강'], region: '세종', lat: 36.4801, lng: 127.289 },
  { keywords: ['전북', '전주', '익산', '군산', '남원', '정읍', '완주', '김제', '부안'], region: '전북', lat: 35.7175, lng: 127.153 },
  { keywords: ['전남', '화순', '순천', '여수', '목포', '나주', '광양', '담양', '장흥', '해남'], region: '전남', lat: 34.8679, lng: 126.991 },
  { keywords: ['광주', '영산강'], region: '광주', lat: 35.1595, lng: 126.8526 },
  { keywords: ['제주', '서귀포'], region: '제주', lat: 33.4996, lng: 126.5312 },
];

function decodeXmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseRssXml(xml: string): RawRssItem[] {
  const items: RawRssItem[] = [];
  const itemMatches = xml.match(/<item>([\s\S]*?)<\/item>/gi) || [];

  for (const block of itemMatches) {
    const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/i);
    const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/i);
    const pubDateMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);
    const sourceMatch = block.match(/<source[^>]*>([\s\S]*?)<\/source>/i);
    const descMatch = block.match(/<description>([\s\S]*?)<\/description>/i);

    let title = decodeXmlEntities(titleMatch?.[1] || '');
    const link = decodeXmlEntities(linkMatch?.[1] || '');
    const pubDate = decodeXmlEntities(pubDateMatch?.[1] || '');
    let source = decodeXmlEntities(sourceMatch?.[1] || '');
    const description = decodeXmlEntities(descMatch?.[1] || '');

    if (!title || !link) continue;

    // Google News title often ends with " - 언론사명"
    if (source && title.endsWith(` - ${source}`)) {
      title = title.slice(0, -(` - ${source}`.length)).trim();
    } else if (!source && title.includes(' - ')) {
      const idx = title.lastIndexOf(' - ');
      if (idx > 8) {
        source = title.slice(idx + 3).trim();
        title = title.slice(0, idx).trim();
      }
    }

    items.push({ title, link, pubDate, source: source || '파키 실시간 뉴스', description });
  }

  return items;
}

function formatDateDot(pubDate: string): string {
  const d = new Date(pubDate);
  if (Number.isNaN(d.getTime())) {
    const now = new Date();
    return `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`;
  }
  const kst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
  return `${kst.getUTCFullYear()}.${String(kst.getUTCMonth() + 1).padStart(2, '0')}.${String(kst.getUTCDate()).padStart(2, '0')}`;
}

function detectRegion(text: string): { region: string; lat?: number; lng?: number } {
  for (const entry of REGION_COORDS) {
    if (entry.keywords.some((kw) => text.includes(kw))) {
      return { region: entry.region, lat: entry.lat, lng: entry.lng };
    }
  }
  return { region: '전국' };
}

function stableId(prefix: string, seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return `${prefix}-${Math.abs(hash).toString(36)}`;
}

async function fetchRss(url: string): Promise<RawRssItem[]> {
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; ParkyAppBot/1.0; +https://parkgolfallinone.com)',
        Accept: 'application/rss+xml, application/xml, text/xml',
      },
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return [];
    const xml = await res.text();
    return parseRssXml(xml);
  } catch {
    return [];
  }
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const sport = searchParams.get('sport') === 'GOLF' ? 'GOLF' : 'PARK';

  const [krNewsRaw, krTournamentRaw, jpNewsRaw, jpTournamentRaw] =
    sport === 'GOLF'
      ? await Promise.all([
          fetchRss('https://news.google.com/rss/search?q=%EA%B3%A8%ED%94%84+(KLPGA+OR+KPGA+OR+PGA+OR+%EA%B3%A8%ED%94%84%EC%9E%A5+OR+%EC%8A%A4%ED%81%AC%EB%A6%B0%EA%B3%A8%ED%94%84)+-%ED%8C%8C%ED%81%AC%EA%B3%A8%ED%94%84+when:14d&hl=ko&gl=KR&ceid=KR:ko'),
          fetchRss('https://news.google.com/rss/search?q=%EA%B3%A8%ED%94%84+%EB%8C%80%ED%9A%8C+(KLPGA+OR+KPGA+OR+%EC%95%84%EB%A7%88%EC%B6%94%EC%96%B4+OR+%EC%98%A4%ED%94%88)+-%ED%8C%8C%ED%81%AC%EA%B3%A8%ED%94%84+when:30d&hl=ko&gl=KR&ceid=KR:ko'),
          fetchRss('https://news.google.com/rss/search?q=%E3%82%B4%E3%83%AB%E3%83%95+(JLPGA+OR+JGTO+OR+%E3%83%84%E3%82%A2%E3%83%BC)+-%E3%83%91%E3%83%BC%E3%82%AF%E3%82%B4%E3%83%AB%E3%83%95+when:14d&hl=ja&gl=JP&ceid=JP:ja'),
          fetchRss('https://news.google.com/rss/search?q=%E3%82%B4%E3%83%AB%E3%83%95+(%E5%A4%A7%E4%BC%9A+OR+%E9%81%B8%E6%89%8B%E6%A8%A9+OR+%E3%82%AA%E3%83%BC%E3%83%97%E3%83%B3)+-%E3%83%91%E3%83%BC%E3%82%AF%E3%82%B4%E3%83%AB%E3%83%95+when:30d&hl=ja&gl=JP&ceid=JP:ja'),
        ])
      : await Promise.all([
          fetchRss('https://news.google.com/rss/search?q=%ED%8C%8C%ED%81%AC%EA%B3%A8%ED%94%84+when:30d&hl=ko&gl=KR&ceid=KR:ko'),
          fetchRss('https://news.google.com/rss/search?q=%ED%8C%8C%ED%81%AC%EA%B3%A8%ED%94%84+(%EB%8C%80%ED%9A%8C+OR+%EC%84%A0%EC%88%98%EA%B6%8C+OR+%EC%B0%B8%EA%B0%80%EC%9E%90+%EB%AA%A8%EC%A7%91)+when:45d&hl=ko&gl=KR&ceid=KR:ko'),
          fetchRss('https://news.google.com/rss/search?q=%E3%83%91%E3%83%BC%E3%82%AF%E3%82%B4%E3%83%AB%E3%83%95+when:45d&hl=ja&gl=JP&ceid=JP:ja'),
          fetchRss('https://news.google.com/rss/search?q=%E3%83%91%E3%83%BC%E3%82%AF%E3%82%B4%E3%83%AB%E3%83%95+(%E5%A4%A7%E4%BC%9A+OR+%E9%81%B8%E6%89%8B%E6%A8%A9+OR+%E6%9D%AF+OR+%E3%82%AB%E3%83%83%E3%83%97)+when:60d&hl=ja&gl=JP&ceid=JP:ja'),
        ]);

  // 1. Build live ParkGolfNewsItem[] (KR + JP, deduplicated, sorted newest first)
  const seenNewsTitles = new Set<string>();
  const liveNews: ParkGolfNewsItem[] = [];

  const sortByDateDesc = (arr: RawRssItem[]) =>
    [...arr].sort((a, b) => (new Date(b.pubDate).getTime() || 0) - (new Date(a.pubDate).getTime() || 0));

  for (const item of sortByDateDesc(krNewsRaw)) {
    if (sport === 'GOLF' && item.title.includes('파크골프')) continue;
    const normTitle = item.title.replace(/\s+/g, '').slice(0, 28);
    if (seenNewsTitles.has(normTitle)) continue;
    seenNewsTitles.add(normTitle);

    const reg = detectRegion(item.title);
    const isMajor =
      reg.region === '전국' ||
      (sport === 'GOLF'
        ? /KLPGA|KPGA|PGA|LPGA|대한골프협회|메이저|우승|골프장|스크린골프/.test(item.title)
        : /대한파크골프협회|전국|대통령기|장관기|공인구|규정|개정|400만|500만|협회장/.test(item.title));
    const dateStr = formatDateDot(item.pubDate);
    const cleanSummary =
      item.description && item.description !== item.title && item.description.length > 15
        ? item.description.slice(0, 140)
        : `${item.source}에서 보도된 최신 ${sport === 'GOLF' ? '골프' : '파크골프'} 소식입니다. 자세히 보기를 눌러 원문 기사를 확인하세요.`;

    liveNews.push({
      id: stableId('live-news-kr', item.title),
      country: 'KR',
      title: item.title,
      titleKo: item.title,
      summary: cleanSummary,
      summaryKo: cleanSummary,
      source: item.source,
      sourceKo: item.source,
      region: isMajor ? '전국 이슈' : reg.region,
      regionKo: isMajor ? '전국 이슈' : reg.region,
      category: isMajor ? 'MAJOR' : 'LOCAL',
      dateStr,
      dateStrKo: dateStr,
      linkUrl: item.link,
      viewCount: 120 + (liveNews.length % 7) * 19,
      likeCount: 8 + (liveNews.length % 5) * 3,
      lat: reg.lat,
      lng: reg.lng,
    });
    if (liveNews.length >= 18) break;
  }

  let jpCount = 0;
  for (const item of sortByDateDesc(jpNewsRaw)) {
    const normTitle = item.title.replace(/\s+/g, '').slice(0, 24);
    if (seenNewsTitles.has(normTitle)) continue;
    seenNewsTitles.add(normTitle);

    const dateStr = formatDateDot(item.pubDate);
    const cleanSummary =
      item.description && item.description !== item.title && item.description.length > 12
        ? item.description.slice(0, 140)
        : `${item.source}の最新パークゴルフニュースです。`;

    liveNews.push({
      id: stableId('live-news-jp', item.title),
      country: 'JP',
      title: item.title,
      titleKo: item.title,
      titleJa: item.title,
      summary: cleanSummary,
      summaryKo: cleanSummary,
      summaryJa: cleanSummary,
      source: item.source,
      sourceKo: item.source,
      sourceJa: item.source,
      region: '日本 NPGA',
      regionKo: '일본 파크골프',
      regionJa: '日本パークゴルフ',
      category: jpCount < 3 ? 'MAJOR' : 'LOCAL',
      dateStr,
      dateStrKo: dateStr,
      dateStrJa: dateStr,
      linkUrl: item.link,
      viewCount: 85 + jpCount * 14,
      likeCount: 5 + jpCount * 2,
    });
    jpCount++;
    if (jpCount >= 8) break;
  }

  // 2. Build live TournamentNotice[] (KR tournaments & competitions)
  const seenNoticeTitles = new Set<string>();
  const liveNotices: TournamentNotice[] = [];

  for (const item of sortByDateDesc(krTournamentRaw)) {
    if (sport === 'GOLF') {
      if (item.title.includes('파크골프')) continue;
      if (!/골프|KLPGA|KPGA|PGA|LPGA/.test(item.title)) continue;
    } else {
      if (!item.title.includes('파크골프')) continue;
    }
    if (!/대회|선수권|배|컵|예선|결선|축전|한마당|챔피언십|오픈/.test(item.title)) continue;
    if (/신·편입생|편입생|신입생|학과\s*신설|스크린장|완공|조성|개장|투어|패키지|여행|회원\s*모집|지도자\s*자격|심판\s*자격|출시|태국|파타야|베트남|라오스|필리핀|무제한\s*라운딩/.test(item.title)) continue;
    const normTitle = item.title.replace(/\s+/g, '').slice(0, 28);
    if (seenNoticeTitles.has(normTitle)) continue;
    seenNoticeTitles.add(normTitle);

    const reg = detectRegion(item.title);
    const jpReg = formatBilingualRegion(reg.region, true);
    const cleanSource = item.source.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/.*$/, '') || '언론 보도';
    const dateStr = formatDateDot(item.pubDate);
    const isClosed = /성료|폐막|성황리|마쳐|마무리|우승|석권/.test(item.title);
    const isRecruiting = !isClosed && /모집|접수|신청|개최|예정|열려|열린다|출전/.test(item.title);
    const status: TournamentNotice['status'] = isClosed
      ? 'CLOSED'
      : isRecruiting
        ? 'RECRUITING'
        : 'UPCOMING';

    liveNotices.push({
      id: stableId('live-notice-kr', item.title),
      country: 'KR',
      title: item.title,
      titleKo: item.title,
      host: cleanSource,
      hostKo: cleanSource,
      hostJa: cleanSource,
      region: reg.region,
      regionKo: reg.region,
      regionJa: jpReg,
      courseName: `${reg.region} ${sport === 'GOLF' ? '골프장' : '파크골프장'} (원문 공고 확인)`,
      courseNameKo: `${reg.region} ${sport === 'GOLF' ? '골프장' : '파크골프장'} (원문 공고 확인)`,
      courseNameJa: `${jpReg} ${sport === 'GOLF' ? 'ゴルフ場' : 'パークゴルフ場'} (原文公告確認)`,
      status,
      periodStr: `${dateStr} 공고·보도`,
      periodStrKo: `${dateStr} 공고·보도`,
      periodStrJa: `${dateStr} 公告・報道`,
      eventDateStr: `${dateStr} 기준 최신 소식 (상세 일정 원문 확인)`,
      eventDateStrKo: `${dateStr} 기준 최신 소식 (상세 일정 원문 확인)`,
      eventDateStrJa: `${dateStr} 基準 最新情報（詳細日程は原文確認）`,
      entryFee: '원문 공고 참조',
      entryFeeKo: '원문 공고 참조',
      entryFeeJa: '原文公告参照',
      targetCount: '대회 요강 참조',
      targetCountKo: '대회 요강 참조',
      targetCountJa: '大会要綱参照',
      qualification: sport === 'GOLF' ? '대한골프협회(KGA)·KPGA·KLPGA 요강 기준' : '대한파크골프협회 및 주최측 요강 기준',
      qualificationKo: sport === 'GOLF' ? '대한골프협회(KGA)·KPGA·KLPGA 요강 기준' : '대한파크골프협회 및 주최측 요강 기준',
      qualificationJa: '大韓パークゴルフ協会・主催者要綱基準',
      linkUrl: item.link,
      directNoticeUrl: item.link,
      isAiCurated: true,
      createdAt: item.pubDate ? new Date(item.pubDate).toISOString() : new Date().toISOString(),
      lat: reg.lat,
      lng: reg.lng,
    });
    if (liveNotices.length >= 12) break;
  }

  // 3. Build live JP TournamentNotice[] (NPGA & Japan competitions)
  let jpNoticeCount = 0;
  for (const item of sortByDateDesc(jpTournamentRaw)) {
    if (sport === 'GOLF') {
      if (item.title.includes('パークゴルフ')) continue;
      if (!item.title.includes('ゴルフ')) continue;
    } else {
      if (!item.title.includes('パークゴルフ')) continue;
    }
    if (!/大会|選手権|杯|カップ|オープン|開催|親善|交流/.test(item.title)) continue;
    const normTitle = item.title.replace(/\s+/g, '').slice(0, 28);
    if (seenNoticeTitles.has(normTitle)) continue;
    seenNoticeTitles.add(normTitle);

    const cleanSource = item.source.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/.*$/, '') || '日本NPGA報道';
    const dateStr = formatDateDot(item.pubDate);
    const isClosed = /優勝|閉幕|終了|制す|結果/.test(item.title);
    const isRecruiting = !isClosed && /募集|申込|受付|開催|予定/.test(item.title);
    const status: TournamentNotice['status'] = isClosed
      ? 'CLOSED'
      : isRecruiting
        ? 'RECRUITING'
        : 'UPCOMING';

    liveNotices.push({
      id: stableId('live-notice-jp', item.title),
      country: 'JP',
      title: item.title,
      titleJa: item.title,
      titleKo: item.title,
      host: cleanSource,
      hostJa: cleanSource,
      hostKo: cleanSource,
      region: '日本全国',
      regionJa: '日本全国',
      regionKo: '일본 전국',
      courseName: '日本公認コース (原文公告確認)',
      courseNameJa: '日本公認コース (原文公告確認)',
      courseNameKo: '일본 공인 구장 (원문 공고 확인)',
      status,
      periodStr: `${dateStr} 公告・報道`,
      periodStrJa: `${dateStr} 公告・報道`,
      periodStrKo: `${dateStr} 공고·보도`,
      eventDateStr: `${dateStr} 基準 最新情報（詳細日程は原文確認）`,
      eventDateStrJa: `${dateStr} 基準 最新情報（詳細日程は原文確認）`,
      eventDateStrKo: `${dateStr} 기준 최신 소식 (상세 일정 원문 확인)`,
      entryFee: '原文公告参照',
      entryFeeJa: '原文公告参照',
      entryFeeKo: '원문 공고 참조',
      targetCount: '大会要綱参照',
      targetCountJa: '大会要綱参照',
      targetCountKo: '대회 요강 참조',
      qualification: '(公社)日本パークゴルフ協会(NPGA)・主催者要綱基準',
      qualificationJa: '(公社)日本パークゴルフ協会(NPGA)・主催者要綱基準',
      qualificationKo: '(공사)일본파크골프협회(NPGA) 및 주최측 요강 기준',
      linkUrl: item.link,
      directNoticeUrl: item.link,
      isAiCurated: true,
      createdAt: item.pubDate ? new Date(item.pubDate).toISOString() : new Date().toISOString(),
      lat: 35.6762,
      lng: 139.6503,
    });
    jpNoticeCount++;
    if (jpNoticeCount >= 8) break;
  }

  return NextResponse.json(
    {
      success: true,
      updatedAt: new Date().toISOString(),
      liveNewsCount: liveNews.length,
      liveNoticesCount: liveNotices.length,
      news: liveNews,
      notices: liveNotices,
    },
    {
      headers: {
        'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=21600',
      },
    }
  );
}
