import { NextRequest, NextResponse } from 'next/server';
import {
  fetchAllCloudHostBrands,
  fetchCloudHostBrandBySlug,
  upsertCloudHostBrand,
} from '@/lib/cloudStoreAdapter';
import { TournamentHostBrand } from '@/types/host';

function sanitizePublicHost(host: any) {
  if (!host) return null;
  const { ownerPin, staffPin, ...rest } = host;
  return {
    ...rest,
    hasOwnerPin: Boolean(ownerPin),
    hasStaffPin: Boolean(staffPin),
  };
}

function normalizeSlug(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9가-힣_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
}

// GET /api/host?slug=... (공개 브랜드관 조회 — 5,000명 동시접속 대비 CDN 10초 캐시)
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const slug = normalizeSlug(searchParams.get('slug') || '');

  if (slug) {
    const host = await fetchCloudHostBrandBySlug(slug);
    if (!host) {
      return NextResponse.json(
        { success: false, message: '주최자 페이지를 찾을 수 없습니다.' },
        { status: 404 }
      );
    }
    return NextResponse.json(
      { success: true, host: sanitizePublicHost(host) },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=10, stale-while-revalidate=60',
        },
      }
    );
  }

  const hosts = await fetchAllCloudHostBrands();
  return NextResponse.json(
    {
      success: true,
      hosts: hosts.map(sanitizePublicHost).filter(Boolean),
    },
    {
      headers: {
        'Cache-Control': 'public, s-maxage=10, stale-while-revalidate=60',
      },
    }
  );
}

// POST /api/host (주최관 개설 / 설정 변경 / PIN 인증)
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const action = String(body?.action || 'create_host');

    if (action === 'create_host') {
      const brandName = String(body?.brandName || '').trim();
      const slug = normalizeSlug(body?.slug || '');
      const ownerPin = String(body?.ownerPin || '').trim();
      const staffPin = String(body?.staffPin || '').trim();

      if (brandName.length < 2) {
        return NextResponse.json(
          { success: false, message: '주최자(채널·대회 브랜드) 이름을 2글자 이상 입력해 주세요.' },
          { status: 400 }
        );
      }
      if (slug.length < 2) {
        return NextResponse.json(
          { success: false, message: '전용 주소(영문·숫자·한글 2글자 이상)를 입력해 주세요.' },
          { status: 400 }
        );
      }
      if (ownerPin.length < 4) {
        return NextResponse.json(
          { success: false, message: '주최자 관리 PIN 번호 4자리 이상을 설정해 주세요.' },
          { status: 400 }
        );
      }

      const existing = await fetchCloudHostBrandBySlug(slug);
      if (existing) {
        return NextResponse.json(
          { success: false, message: `'${slug}' 주소는 이미 사용 중입니다. 다른 주소를 입력해 주세요.` },
          { status: 409 }
        );
      }

      const now = new Date().toISOString();
      const newBrand: TournamentHostBrand = {
        slug,
        brandName,
        subtitle: String(body?.subtitle || '').trim() || undefined,
        logoText: brandName.slice(0, 2),
        youtubeUrl: String(body?.youtubeUrl || '').trim() || undefined,
        websiteUrl: String(body?.websiteUrl || '').trim() || undefined,
        themeColor: body?.themeColor || 'emerald',
        planTier: body?.planTier || 'FREE',
        sponsors: Array.isArray(body?.sponsors) ? body.sponsors : [],
        tournamentSummaries: [],
        ownerPin,
        staffPin: staffPin || ownerPin,
        createdAt: now,
        updatedAt: now,
      };

      const saved = await upsertCloudHostBrand(newBrand);
      return NextResponse.json({ success: true, host: sanitizePublicHost(saved || newBrand) });
    }

    if (action === 'verify_pin') {
      const slug = normalizeSlug(body?.slug || '');
      const pin = String(body?.pin || '').trim();
      const host = await fetchCloudHostBrandBySlug(slug);
      if (!host) {
        return NextResponse.json({ success: false, message: '주최자 페이지를 찾을 수 없습니다.' }, { status: 404 });
      }
      if (pin && host.ownerPin && pin === String(host.ownerPin)) {
        return NextResponse.json({ success: true, role: 'OWNER', host: sanitizePublicHost(host) });
      }
      if (pin && host.staffPin && pin === String(host.staffPin)) {
        return NextResponse.json({ success: true, role: 'STAFF', host: sanitizePublicHost(host) });
      }
      return NextResponse.json(
        { success: false, message: '관리 PIN 또는 스태프 PIN 번호가 일치하지 않습니다.' },
        { status: 401 }
      );
    }

    if (action === 'update_host') {
      const slug = normalizeSlug(body?.slug || '');
      const ownerPin = String(body?.ownerPin || '').trim();
      const existing = await fetchCloudHostBrandBySlug(slug);
      if (!existing) {
        return NextResponse.json({ success: false, message: '주최자 페이지를 찾을 수 없습니다.' }, { status: 404 });
      }
      if (existing.ownerPin && ownerPin !== String(existing.ownerPin)) {
        return NextResponse.json({ success: false, message: '주최자 PIN 인증이 필요합니다.' }, { status: 401 });
      }

      const patch = body?.patch || {};
      const updated = await upsertCloudHostBrand({
        ...existing,
        ...(patch.brandName ? { brandName: String(patch.brandName).trim() } : {}),
        ...(patch.subtitle !== undefined ? { subtitle: String(patch.subtitle || '').trim() || undefined } : {}),
        ...(patch.youtubeUrl !== undefined ? { youtubeUrl: String(patch.youtubeUrl || '').trim() || undefined } : {}),
        ...(patch.websiteUrl !== undefined ? { websiteUrl: String(patch.websiteUrl || '').trim() || undefined } : {}),
        ...(patch.themeColor ? { themeColor: patch.themeColor } : {}),
        ...(patch.planTier ? { planTier: patch.planTier } : {}),
        ...(Array.isArray(patch.sponsors) ? { sponsors: patch.sponsors } : {}),
        ...(patch.staffPin ? { staffPin: String(patch.staffPin).trim() } : {}),
      });

      return NextResponse.json({ success: true, host: sanitizePublicHost(updated || existing) });
    }

    return NextResponse.json({ success: false, message: '지원하지 않는 요청입니다.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err?.message || '서버 처리 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}
