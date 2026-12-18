import {
  HostHallOfFameSummary,
  HostPlanTier,
  HostSponsorBanner,
  HostThemeColor,
  HostTournamentEntry,
  HostTournamentRecord,
  TournamentHostBrand,
} from '@/types/host';

const LOCAL_HOSTS_CACHE_KEY = 'parkon_host_brands_local_v1';
const LOCAL_TOURNAMENTS_CACHE_KEY = 'parkon_host_tournaments_local_v1';

function readLocalHostsMap(): Record<string, TournamentHostBrand> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(LOCAL_HOSTS_CACHE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function writeLocalHost(host: TournamentHostBrand): void {
  if (typeof window === 'undefined' || !host?.slug) return;
  try {
    const map = readLocalHostsMap();
    map[host.slug] = host;
    localStorage.setItem(LOCAL_HOSTS_CACHE_KEY, JSON.stringify(map));
  } catch {}
}

function readLocalTournamentsMap(): Record<string, HostTournamentRecord> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(LOCAL_TOURNAMENTS_CACHE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function writeLocalTournament(hostSlug: string, tournament: HostTournamentRecord): void {
  if (typeof window === 'undefined' || !tournament?.id) return;
  try {
    const map = readLocalTournamentsMap();
    map[`${hostSlug}::${tournament.id}`] = tournament;
    localStorage.setItem(LOCAL_TOURNAMENTS_CACHE_KEY, JSON.stringify(map));
  } catch {}
}

export async function listHostBrands(): Promise<TournamentHostBrand[]> {
  try {
    const res = await fetch('/api/host', { cache: 'no-store' });
    if (res.ok) {
      const json = await res.json();
      if (json.success && Array.isArray(json.hosts)) {
        return json.hosts;
      }
    }
  } catch {}
  return Object.values(readLocalHostsMap());
}

export async function getHostBrand(slug: string): Promise<TournamentHostBrand | null> {
  const clean = String(slug || '').trim().toLowerCase();
  if (!clean) return null;
  try {
    const res = await fetch(`/api/host?slug=${encodeURIComponent(clean)}`, { cache: 'no-store' });
    if (res.ok) {
      const json = await res.json();
      if (json.success && json.host) {
        writeLocalHost(json.host);
        return json.host;
      }
    }
  } catch {}
  return readLocalHostsMap()[clean] || null;
}

export async function createHostBrand(payload: {
  brandName: string;
  slug: string;
  subtitle?: string;
  youtubeUrl?: string;
  websiteUrl?: string;
  themeColor?: HostThemeColor;
  planTier?: HostPlanTier;
  ownerPin: string;
  staffPin?: string;
}): Promise<{ ok: boolean; host?: TournamentHostBrand; message?: string }> {
  try {
    const res = await fetch('/api/host', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'create_host', ...payload }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok && json.success && json.host) {
      writeLocalHost(json.host);
      return { ok: true, host: json.host };
    }
    return { ok: false, message: json.message || '주최관 생성에 실패했습니다.' };
  } catch (err: any) {
    return { ok: false, message: err?.message || '네트워크 오류가 발생했습니다.' };
  }
}

export async function updateHostBrand(
  slug: string,
  ownerPin: string,
  patch: {
    brandName?: string;
    subtitle?: string;
    youtubeUrl?: string;
    websiteUrl?: string;
    themeColor?: HostThemeColor;
    planTier?: HostPlanTier;
    sponsors?: HostSponsorBanner[];
    staffPin?: string;
  }
): Promise<{ ok: boolean; host?: TournamentHostBrand; message?: string }> {
  try {
    const res = await fetch('/api/host', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'update_host', slug, ownerPin, patch }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok && json.success && json.host) {
      writeLocalHost(json.host);
      return { ok: true, host: json.host };
    }
    return { ok: false, message: json.message || '주최관 설정 저장에 실패했습니다.' };
  } catch (err: any) {
    return { ok: false, message: err?.message || '네트워크 오류' };
  }
}

export async function verifyHostPin(
  slug: string,
  pin: string
): Promise<{ ok: boolean; role?: 'OWNER' | 'STAFF'; host?: TournamentHostBrand; message?: string }> {
  try {
    const res = await fetch('/api/host', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'verify_pin', slug, pin }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok && json.success) {
      if (json.host) writeLocalHost(json.host);
      return { ok: true, role: json.role, host: json.host };
    }
    return { ok: false, message: json.message || 'PIN 번호가 일치하지 않습니다.' };
  } catch {
    return { ok: false, message: '서버 연결에 실패했습니다.' };
  }
}

export async function getHostTournament(
  hostSlug: string,
  tournamentId: string
): Promise<HostTournamentRecord | null> {
  const cleanSlug = String(hostSlug || '').trim().toLowerCase();
  try {
    const res = await fetch(
      `/api/host/tournaments?hostSlug=${encodeURIComponent(cleanSlug)}&tournamentId=${encodeURIComponent(
        tournamentId
      )}`,
      { cache: 'no-store' }
    );
    if (res.ok) {
      const json = await res.json();
      if (json.success && json.tournament) {
        writeLocalTournament(cleanSlug, json.tournament);
        return json.tournament;
      }
    }
  } catch {}
  return readLocalTournamentsMap()[`${cleanSlug}::${tournamentId}`] || null;
}

export async function upsertHostTournament(
  hostSlug: string,
  pin: string,
  tournament: HostTournamentRecord
): Promise<{ ok: boolean; tournament?: HostTournamentRecord; host?: TournamentHostBrand; message?: string }> {
  try {
    const res = await fetch('/api/host/tournaments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'upsert_tournament', hostSlug, pin, tournament }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok && json.success) {
      if (json.tournament) writeLocalTournament(hostSlug, json.tournament);
      if (json.host) writeLocalHost(json.host);
      return { ok: true, tournament: json.tournament, host: json.host };
    }
    return { ok: false, message: json.message || '대회 저장 실패' };
  } catch (err: any) {
    return { ok: false, message: err?.message || '네트워크 오류' };
  }
}

export async function mergeHostStaffEntries(
  hostSlug: string,
  tournamentId: string,
  pin: string,
  entries: HostTournamentEntry[],
  staffName: string
): Promise<{ ok: boolean; tournament?: HostTournamentRecord; host?: TournamentHostBrand; message?: string }> {
  try {
    const res = await fetch('/api/host/tournaments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'merge_staff_entries',
        hostSlug,
        tournamentId,
        pin,
        entries,
        staffName,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok && json.success) {
      if (json.tournament) writeLocalTournament(hostSlug, json.tournament);
      if (json.host) writeLocalHost(json.host);
      return { ok: true, tournament: json.tournament, host: json.host };
    }
    return { ok: false, message: json.message || '스태프 데이터 합산 실패' };
  } catch (err: any) {
    return { ok: false, message: err?.message || '네트워크 오류' };
  }
}

export async function deleteHostTournament(
  hostSlug: string,
  tournamentId: string,
  pin: string
): Promise<{ ok: boolean; host?: TournamentHostBrand; message?: string }> {
  try {
    const res = await fetch('/api/host/tournaments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete_tournament', hostSlug, tournamentId, pin }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok && json.success) {
      if (json.host) writeLocalHost(json.host);
      return { ok: true, host: json.host };
    }
    return { ok: false, message: json.message || '대회 삭제 실패' };
  } catch {
    return { ok: false, message: '네트워크 오류' };
  }
}

export function buildHostHallOfFame(
  brand: TournamentHostBrand,
  loadedTournaments: Record<string, HostTournamentRecord>
): HostHallOfFameSummary {
  const summaries = Array.isArray(brand.tournamentSummaries) ? brand.tournamentSummaries : [];
  const defendingChampions = summaries
    .filter((s) => s.winnerName && s.winnerName !== '미정')
    .map((s) => ({
      editionLabel: s.editionLabel,
      title: s.title,
      heldAt: s.heldAt,
      courseName: s.courseName,
      winnerName: s.winnerName,
      winnerScore: s.winnerScore,
      totalParticipants: s.totalParticipants,
    }));

  const cumulativeParticipants = summaries.reduce(
    (sum, s) => sum + (Number(s.totalParticipants) || 0),
    0
  );

  const courseRecordList: HostHallOfFameSummary['courseRecords'] = [];
  const playerAgg = new Map<string, { count: number; totalScore: number; bestScore: number }>();
  const hioHonors: HostHallOfFameSummary['holeInOneHonors'] = [];

  summaries.forEach((s) => {
    const detail = loadedTournaments[s.id];
    if (detail && Array.isArray(detail.entries) && detail.entries.length > 0) {
      detail.entries.forEach((e) => {
        if (!e.playerName || !(e.totalScore > 0)) return;
        const cur = playerAgg.get(e.playerName) || {
          count: 0,
          totalScore: 0,
          bestScore: Number.MAX_SAFE_INTEGER,
        };
        cur.count += 1;
        cur.totalScore += e.totalScore;
        cur.bestScore = Math.min(cur.bestScore, e.totalScore);
        playerAgg.set(e.playerName, cur);

        if ((e.holeInOneCount || 0) > 0) {
          hioHonors.push({
            playerName: e.playerName,
            editionLabel: s.editionLabel,
            count: e.holeInOneCount || 1,
          });
        }
      });

      const bestEntry = [...detail.entries]
        .filter((e) => e.totalScore > 0)
        .sort((a, b) => a.totalScore - b.totalScore)[0];
      if (bestEntry) {
        courseRecordList.push({
          playerName: bestEntry.playerName,
          score: bestEntry.totalScore,
          editionLabel: s.editionLabel,
          courseName: s.courseName,
          heldAt: s.heldAt,
        });
      }
    } else if (s.winnerName && s.winnerScore > 0) {
      courseRecordList.push({
        playerName: s.winnerName,
        score: s.winnerScore,
        editionLabel: s.editionLabel,
        courseName: s.courseName,
        heldAt: s.heldAt,
      });
    }
  });

  courseRecordList.sort((a, b) => a.score - b.score);

  const frequentPlayers = Array.from(playerAgg.entries())
    .map(([playerName, stat]) => ({
      playerName,
      appearances: stat.count,
      bestScore: stat.bestScore === Number.MAX_SAFE_INTEGER ? 0 : stat.bestScore,
      avgScore: Number((stat.totalScore / Math.max(1, stat.count)).toFixed(1)),
    }))
    .sort((a, b) => b.appearances - a.appearances || a.bestScore - b.bestScore)
    .slice(0, 12);

  return {
    totalEditions: summaries.length,
    cumulativeParticipants,
    defendingChampions,
    courseRecords: courseRecordList.slice(0, 10),
    frequentPlayers,
    holeInOneHonors: hioHonors,
  };
}

export function downloadHostCertificatePng(params: {
  brandName: string;
  editionLabel: string;
  tournamentTitle: string;
  heldAt: string;
  courseName: string;
  entry: HostTournamentEntry;
}): void {
  if (typeof window === 'undefined') return;
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // 배경 그라데이션 + 골드 테두리
  const grad = ctx.createLinearGradient(0, 0, 1080, 1350);
  grad.addColorStop(0, '#064e3b');
  grad.addColorStop(0.55, '#065f46');
  grad.addColorStop(1, '#022c22');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1080, 1350);

  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 14;
  ctx.strokeRect(42, 42, 996, 1266);

  ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
  ctx.lineWidth = 3;
  ctx.strokeRect(64, 64, 952, 1222);

  // 헤더
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fde68a';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText(params.brandName, 540, 160);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 64px sans-serif';
  ctx.fillText('공식 대회 기록 인증서', 540, 265);

  ctx.fillStyle = '#a7f3d0';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText(`${params.editionLabel} · ${params.tournamentTitle}`, 540, 340);

  // 중앙 카드
  ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.beginPath();
  ctx.roundRect(110, 410, 860, 590, 36);
  ctx.fill();

  ctx.fillStyle = '#065f46';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText(params.entry.division || '공식 출전 선수', 540, 495);

  ctx.fillStyle = '#1c1917';
  ctx.font = 'bold 84px sans-serif';
  ctx.fillText(params.entry.playerName, 540, 615);

  if (params.entry.clubOrRegion) {
    ctx.fillStyle = '#57534e';
    ctx.font = 'bold 32px sans-serif';
    ctx.fillText(params.entry.clubOrRegion, 540, 680);
  }

  ctx.fillStyle = '#d97706';
  ctx.font = 'bold 74px sans-serif';
  ctx.fillText(
    `${params.entry.rank > 0 ? `${params.entry.rank}위 · ` : ''}${params.entry.totalScore}타`,
    540,
    805
  );

  ctx.fillStyle = '#44403c';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText(`📍 ${params.courseName}   |   📅 ${params.heldAt}`, 540, 900);

  if ((params.entry.holeInOneCount || 0) > 0) {
    ctx.fillStyle = '#b45309';
    ctx.font = 'bold 32px sans-serif';
    ctx.fillText(`👑 홀인원 ${params.entry.holeInOneCount}회 기록 달성`, 540, 960);
  }

  // 하단 인증 문구
  ctx.fillStyle = '#fef3c7';
  ctx.font = 'bold 32px sans-serif';
  ctx.fillText(`위 선수의 공식 대회 성적을 확인하고 인증합니다.`, 540, 1115);

  ctx.fillStyle = '#a7f3d0';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText(`${params.brandName} · Verified by PARKY`, 540, 1210);

  const link = document.createElement('a');
  link.download = `${params.brandName}_${params.entry.playerName}_인증서.png`.replace(/\s+/g, '_');
  link.href = canvas.toDataURL('image/png');
  link.click();
}
