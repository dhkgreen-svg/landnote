'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { GeoCountryService } from '@/lib/geoCountryService';
import { ParkOnStorage } from '@/lib/storage';
import { ClubStorage } from '@/lib/clubStorage';

const DUMMY_LOCAL_PHONES = new Set([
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

function getOrCreateVisitorUuid(): string {
  if (typeof window === 'undefined') return '';
  try {
    let vid = localStorage.getItem('parkon_visitor_uuid_v1');
    if (!vid) {
      vid = 'v_' + Math.random().toString(36).substring(2, 10) + Date.now().toString(36);
      localStorage.setItem('parkon_visitor_uuid_v1', vid);
    }
    return vid;
  } catch {
    return '';
  }
}

function maskRealPhoneLocal(raw?: string): string {
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 11) return '';
  if (!/^01[016789]/.test(digits)) return '';
  if (DUMMY_LOCAL_PHONES.has(digits)) return '';
  const tail = digits.slice(-4);
  return `${digits.slice(0, 3)}-****-${tail}`;
}

function getActiveClubsSummary() {
  if (typeof window === 'undefined') return [];
  try {
    const clubs = ClubStorage.getAllClubs();
    return clubs
      .filter((c) => c && c.id && c.id !== 'club-default-1' && c.name && c.name.trim())
      .slice(0, 6)
      .map((c) => ({
        id: c.id,
        name: c.name.trim(),
        region: (c.region || '').trim(),
        homeCourseName: (c.homeCourseName || '').trim(),
        memberCount: Array.isArray(c.members) && c.members.length > 0 ? c.members.length : Number(c.memberCount || 1),
        presidentName: (c.presidentName || '').trim(),
        managerName: (c.managerName || '').trim(),
        contactPhone: DUMMY_LOCAL_PHONES.has((c.contactPhone || '').replace(/\D/g, ''))
          ? ''
          : (c.contactPhone || '').trim(),
        createdAt: (c.createdAt || '').slice(0, 10),
        description: (c.description || '').slice(0, 80),
      }));
  } catch {
    return [];
  }
}

function getUserContext() {
  let userRegion = '';
  let homeCourse = '';
  let userName = '일반 골퍼';
  let isKakaoUser = false;
  let kakaoId = '';
  let country = 'KR';
  let memberCode = '';
  let maskedPhone = '';
  let clubsSummary: ReturnType<typeof getActiveClubsSummary> = [];

  if (typeof window !== 'undefined') {
    try {
      country = GeoCountryService.getDetectedCountry();
      const profile = ParkOnStorage.getUserProfile();
      memberCode = (
        localStorage.getItem('parkon_member_code_v1') ||
        localStorage.getItem('parkon_member_code') ||
        (profile as any)?.memberCode ||
        ''
      ).trim();

      // 1. 사용자가 직접 선택한 활동 지역 (최우선) 및 GPS 위치 확인
      const explicitRegion = (
        localStorage.getItem('parkon_user_region_v1') ||
        (profile as any)?.region ||
        ''
      ).trim();
      if (explicitRegion) {
        userRegion = explicitRegion;
      }

      const gpsRaw = localStorage.getItem('parkon_user_gps_v1');
      if (gpsRaw) {
        const gps = JSON.parse(gpsRaw);
        if (gps.regionName) {
          if (!userRegion) userRegion = gps.regionName;
          homeCourse = `${gps.regionName} 인근 구장`;
        }
      }

      // 2. 통합 프로필 및 표시명 조회
      const displayName = ParkOnStorage.getUserDisplayName();
      if (displayName && displayName !== '플레이어' && displayName !== 'プレイヤー' && displayName !== '파크골퍼') {
        userName = displayName;
      } else if (profile?.userName && profile.userName !== '플레이어' && profile.userName !== '파크골퍼') {
        userName = profile.userName;
      }

      const rawPhone =
        profile?.phoneNumber ||
        localStorage.getItem('parkon_user_phone_v1') ||
        localStorage.getItem('parkon_user_phone') ||
        '';
      maskedPhone = maskRealPhoneLocal(rawPhone);

      if (!userRegion && (profile as any)?.region) {
        userRegion = (profile as any).region;
      } else if (!userRegion && profile?.clubName) {
        ['서울', '경기', '인천', '부산', '대구', '광주', '대전', '울산', '세종', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주'].forEach((r) => {
          if (profile.clubName.includes(r)) userRegion = r;
        });
      }

      // 3. 홈 구장 설정 확인
      const homeCourseId = ParkOnStorage.getHomeCourseId();
      if (homeCourseId) {
        const allCourses = ParkOnStorage.getAllCourses();
        const matchedCourse = allCourses.find((c) => c.id === homeCourseId);
        if (matchedCourse) {
          homeCourse = matchedCourse.name;
          if (!userRegion) {
            userRegion = matchedCourse.regionKo || matchedCourse.region || (matchedCourse.country === 'JP' ? '일본' : '');
          }
        } else if (!userRegion) {
          if (homeCourseId.startsWith('jp-') || country === 'JP') {
            userRegion = '일본';
            homeCourse = '일본 공인 코스';
          } else if (homeCourseId.includes('gumi') || homeCourseId.includes('dongrak') || homeCourseId.includes('yangho') || homeCourseId.includes('jisan')) {
            userRegion = '경북 구미';
            homeCourse = '구미 파크골프장';
          }
        }
      }

      // 4. 카카오/LINE 로그인 정보 확인
      const kakao = ParkOnStorage.getKakaoUser();
      if (kakao && (kakao.id || kakao.nickname)) {
        isKakaoUser = true;
        kakaoId = String(kakao.id || '');
        if (!userName || userName === '일반 골퍼') {
          userName = kakao.realName || kakao.aliasName || kakao.nickname || userName;
        }
      }

      // 5. 보유 실제 클럽 경량 요약 (관리자 관제 클럽 현황 실시간 반영용)
      clubsSummary = getActiveClubsSummary();
      if (!userRegion && clubsSummary.length > 0 && clubsSummary[0].region) {
        userRegion = clubsSummary[0].region;
      }
    } catch {
      // Ignore localStorage read errors
    }
  }

  return {
    userRegion,
    homeCourse,
    userName,
    isKakaoUser,
    kakaoId,
    country,
    memberCode,
    maskedPhone,
    clubsSummary,
  };
}

export function VisitorTracker() {
  const pathname = usePathname();
  const lastSentRef = useRef<{ path: string; ts: number } | null>(null);

  useEffect(() => {
    const currentPath = pathname || '/';
    // 관리자 관제 페이지 자체는 골퍼 방문자 수에 포함하지 않음
    if (currentPath.startsWith('/admin')) return;

    let lastPingAt = 0;
    let lastIdentitySig = '';
    let realtimeDebounceTimer: ReturnType<typeof setTimeout> | null = null;

    const sendPing = async (mode: 'pageview' | 'heartbeat') => {
      try {
        const now = Date.now();
        if (
          mode === 'pageview' &&
          lastSentRef.current &&
          lastSentRef.current.path === currentPath &&
          now - lastSentRef.current.ts < 2500
        ) {
          return;
        }
        if (mode === 'pageview') {
          lastSentRef.current = { path: currentPath, ts: now };
        }

        const visitorId = getOrCreateVisitorUuid();
        const ctx = getUserContext();
        lastPingAt = Date.now();
        lastIdentitySig = `${ctx.userName || ''}|${ctx.memberCode || ''}|${ctx.clubsSummary?.length || 0}`;

        await fetch('/api/admin/analytics', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          keepalive: true,
          body: JSON.stringify({
            type: mode === 'heartbeat' ? 'heartbeat' : 'pageview',
            visitorId,
            path: currentPath,
            referrer: typeof document !== 'undefined' ? document.referrer : '',
            userRegion: ctx.userRegion,
            homeCourse: ctx.homeCourse,
            userName: ctx.userName,
            memberCode: ctx.memberCode,
            maskedPhone: ctx.maskedPhone,
            isKakaoUser: ctx.isKakaoUser,
            kakaoId: ctx.kakaoId,
            country: ctx.country,
            clubsSummary: ctx.clubsSummary,
          }),
        });
      } catch {
        // Non-blocking fail-safe
      }
    };

    const timer = setTimeout(() => {
      void sendPing('pageview');
    }, 150);

    let lastHeartbeatAt = Date.now();

    // 60초 주기 실시간 하트비트 (서버 TTL 180초, DB 부하·트래픽 66% 절감)
    const heartbeatInterval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      lastHeartbeatAt = Date.now();
      void sendPing('heartbeat');
    }, 60000);

    const handleVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        const now = Date.now();
        if (now - lastHeartbeatAt >= 45000) {
          lastHeartbeatAt = now;
          void sendPing('heartbeat');
        }
      }
    };

    const handleRealtimeContextUpdate = () => {
      if (realtimeDebounceTimer) clearTimeout(realtimeDebounceTimer);
      realtimeDebounceTimer = setTimeout(() => {
        const ctx = getUserContext();
        const nextSig = `${ctx.userName || ''}|${ctx.memberCode || ''}|${ctx.clubsSummary?.length || 0}`;
        if (Date.now() - lastPingAt < 10_000 && nextSig === lastIdentitySig) {
          return;
        }
        lastHeartbeatAt = Date.now();
        void sendPing('heartbeat');
      }, 1500);
    };

    const handlePageHide = () => {
      try {
        const visitorId = getOrCreateVisitorUuid();
        if (visitorId && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
          const blob = new Blob([JSON.stringify({ type: 'leave', visitorId })], {
            type: 'application/json',
          });
          navigator.sendBeacon('/api/admin/analytics', blob);
        }
      } catch {}
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('parkon_profile_updated', handleRealtimeContextUpdate);
    window.addEventListener('parkon_clubs_updated', handleRealtimeContextUpdate);
    window.addEventListener('parkon_member_synced', handleRealtimeContextUpdate);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      clearTimeout(timer);
      if (realtimeDebounceTimer) clearTimeout(realtimeDebounceTimer);
      clearInterval(heartbeatInterval);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('parkon_profile_updated', handleRealtimeContextUpdate);
      window.removeEventListener('parkon_clubs_updated', handleRealtimeContextUpdate);
      window.removeEventListener('parkon_member_synced', handleRealtimeContextUpdate);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [pathname]);

  return null;
}
