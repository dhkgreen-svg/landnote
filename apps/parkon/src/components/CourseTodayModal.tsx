'use client';
import { useBackHandler } from '@/lib/backNavigation';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Play } from 'lucide-react';
import { Course } from '@/types/parkon';
import { ConditionStatus } from '@/components/ConditionStatus';
import { CourseSpecialNoticeCard } from '@/components/CourseSpecialNoticeCard';
import { useTranslation } from '@/lib/i18n/LanguageContext';
import { getCourseDualName } from '@/lib/courseLocalization';

interface CourseTodayContentProps {
  course: Course;
  isActive?: boolean;
}

export function CourseTodayContent({ course, isActive = true }: CourseTodayContentProps) {
  const { isJapanese } = useTranslation();
  const [weatherData, setWeatherData] = useState<{
    temp: number;
    weatherText: string;
    weatherIcon: string;
    windSpeed: number;
    windText: string;
    precipitation: number;
    rainText: string;
  }>({
    temp: 21,
    weatherText: '맑음',
    weatherIcon: '☀️',
    windSpeed: 1.5,
    windText: '선선함',
    precipitation: 0,
    rainText: '비 걱정 없음',
  });

  const [golfStimp, setGolfStimp] = useState<'2.4m' | '2.7m' | '3.0m'>('2.7m');
  const [golfFairway, setGolfFairway] = useState<'양호' | '디보트 많음' | '배수/젖음'>('양호');

  useEffect(() => {
    if (!isActive || !course || course.sportType !== 'GOLF') return;
    try {
      const saved = localStorage.getItem(`parkon_golf_cond_${course.id}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.stimp) setGolfStimp(parsed.stimp);
        if (parsed.fairway) setGolfFairway(parsed.fairway);
      }
    } catch {}
  }, [isActive, course]);

  const saveGolfCond = (stimp: '2.4m' | '2.7m' | '3.0m', fairway: '양호' | '디보트 많음' | '배수/젖음') => {
    setGolfStimp(stimp);
    setGolfFairway(fairway);
    try {
      localStorage.setItem(`parkon_golf_cond_${course.id}`, JSON.stringify({ stimp, fairway }));
    } catch {}
  };

  useEffect(() => {
    if (!isActive || !course) return;

    const lat = course.lat || 36.0947;
    const lng = course.lng || 128.4013;
    let isMounted = true;

    const fetchWeather = async () => {
      try {
        const res = await fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m,precipitation&timezone=Asia%2FTokyo`
        );
        if (!res.ok) return;
        const data = await res.json();
        if (!isMounted || !data?.current) return;

        const cur = data.current;
        const temp = Math.round(cur.temperature_2m ?? 21);
        const wCode = cur.weather_code ?? 0;
        const windKmH = cur.wind_speed_10m ?? 5;
        const windMs = Number((windKmH / 3.6).toFixed(1));
        const precip = Number((cur.precipitation ?? 0).toFixed(1));

        let wText = isJapanese ? '快晴' : '맑음';
        let wIcon = '☀️';
        if (wCode >= 1 && wCode <= 3) {
          wText = isJapanese ? '薄曇り' : '구름조금';
          wIcon = '⛅';
        } else if (wCode >= 45 && wCode <= 48) {
          wText = isJapanese ? '濃霧注意' : '안개주의';
          wIcon = '🌫️';
        } else if (wCode >= 51 && wCode <= 67) {
          wText = isJapanese ? '雨の予報' : '비 예보';
          wIcon = '🌧️';
        } else if (wCode >= 71) {
          wText = isJapanese ? '雪の予報' : '눈 예보';
          wIcon = '❄️';
        }

        let windDesc = isJapanese ? '穏やか' : '선선함';
        if (windMs < 2.0) windDesc = isJapanese ? '穏やか' : '선선함';
        else if (windMs < 4.0) windDesc = isJapanese ? '適度な風' : '적당한 바람';
        else windDesc = isJapanese ? '強風注意' : '바람주의';

        let rainDesc = isJapanese ? '降水なし' : '비 걱정 없음';
        if (precip > 5.0) rainDesc = isJapanese ? '雨天注意' : '우천 통제 주의';
        else if (precip > 0.5) rainDesc = isJapanese ? '小雨' : '가벼운 비';

        setWeatherData({
          temp,
          weatherText: wText,
          weatherIcon: wIcon,
          windSpeed: windMs,
          windText: windDesc,
          precipitation: precip,
          rainText: rainDesc,
        });
      } catch {
        // Fallback safely
      }
    };

    fetchWeather();
    return () => {
      isMounted = false;
    };
  }, [isActive, course?.id, course?.lat, course?.lng, isJapanese]);

  const todayDayIdx = new Date().getDay();
  const todayDayName = isJapanese
    ? ['日', '月', '火', '水', '木', '金', '土'][todayDayIdx]
    : ['일', '월', '화', '수', '목', '금', '토'][todayDayIdx];
  const korDayName = ['일', '월', '화', '수', '목', '금', '토'][todayDayIdx];
  const closedDayStr = course.closedDay || '';
  let isClosedToday = false;
  let closedReasonText = '';

  if (closedDayStr && !closedDayStr.includes('연중무휴') && !closedDayStr.includes('상시') && !closedDayStr.includes('年中無休')) {
    if (closedDayStr.includes(korDayName) || closedDayStr.includes(todayDayName)) {
      isClosedToday = true;
      closedReasonText = isJapanese ? `毎週 ${todayDayName}曜日 芝生保護 定期休場` : `매주 ${todayDayName}요일 잔디 보호 정기 휴장`;
    } else if (todayDayIdx === 1 && (closedDayStr.includes('월') || closedDayStr.includes('月') || closedDayStr.includes('정기') || closedDayStr.includes('定期'))) {
      isClosedToday = true;
      closedReasonText = isJapanese ? '毎週月曜日 芝生整備 定期休場日' : '매주 월요일 잔디 정비 정기 휴장일';
    }
  }

  return (
    <div className="space-y-3.5" data-testid="course-today-content">
      {/* 1. 운영 상태 & 실시간 날씨 전광판 */}
      <div className="bg-gradient-to-br from-amber-50/90 via-white to-sky-50/90 rounded-2xl p-4 border-2 border-emerald-500/80 shadow-md space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            {isClosedToday ? (
              <span className="inline-flex items-center gap-1.5 bg-rose-500 text-white text-xs font-black px-2.5 py-0.5 rounded-full shadow-2xs">
                <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                {isJapanese ? `本日(${todayDayName}) 休場日` : `오늘(${todayDayName}) 휴장일`}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 bg-emerald-600 text-white text-xs font-black px-2.5 py-0.5 rounded-full shadow-2xs">
                <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                {isJapanese ? `本日(${todayDayName}) 通常営業` : `오늘(${todayDayName}) 정상 운영`}
              </span>
            )}
            <span className="text-xs font-bold text-stone-700">
              {isClosedToday ? closedReasonText : (isJapanese ? `利用時間: ${course.openHours || '08:30 ~ 17:30'}` : `이용: ${course.openHours || '08:30 ~ 17:30'}`)}
            </span>
          </div>
          <span className="text-[10px] text-emerald-800 font-bold bg-emerald-100/80 px-2 py-0.5 rounded-full border border-emerald-200">
            {isJapanese ? '気象庁 リアルタイム' : '기상청 실시간'}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="bg-white/95 rounded-xl p-2.5 border-2 border-amber-200/90 shadow-2xs flex flex-col items-center justify-center">
            <span className="text-[10px] text-amber-700 font-bold flex items-center gap-1">
              <span>{weatherData.weatherIcon}</span> {isJapanese ? '気温・天気' : '기온·날씨'}
            </span>
            <span className="text-base sm:text-lg font-black text-stone-900 mt-0.5">
              {weatherData.temp}°C
            </span>
            <span className="text-[10px] text-amber-800 font-black">
              {weatherData.weatherText}
            </span>
          </div>

          <div className="bg-white/95 rounded-xl p-2.5 border-2 border-teal-200/90 shadow-2xs flex flex-col items-center justify-center">
            <span className="text-[10px] text-teal-700 font-bold flex items-center gap-1">
              <span>🍃</span> {isJapanese ? '風速' : '바람세기'}
            </span>
            <span className="text-base sm:text-lg font-black text-stone-900 mt-0.5">
              {weatherData.windSpeed}m/s
            </span>
            <span className="text-[10px] text-teal-800 font-black">
              {weatherData.windText}
            </span>
          </div>

          <div className="bg-white/95 rounded-xl p-2.5 border-2 border-sky-200/90 shadow-2xs flex flex-col items-center justify-center">
            <span className="text-[10px] text-sky-700 font-bold flex items-center gap-1">
              <span>💧</span> {isJapanese ? '降水量' : '강수확률'}
            </span>
            <span className="text-base sm:text-lg font-black text-stone-900 mt-0.5">
              {weatherData.precipitation > 0 ? `${weatherData.precipitation}mm` : '0%'}
            </span>
            <span className={`text-[10px] font-black ${weatherData.precipitation > 0 ? 'text-rose-600' : 'text-sky-800'}`}>
              {weatherData.rainText}
            </span>
          </div>
        </div>
      </div>

      {/* 2. 실시간 잔디 상태 리포트 (일반골프: 그린 스피드 & 페어웨이 컨디션 / 파크골프: ConditionStatus) */}
      {course.sportType === 'GOLF' ? (
        <div className="bg-slate-900 text-white rounded-2xl p-4 border border-teal-500/40 space-y-3" data-testid="golf-today-condition-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black text-teal-200 flex items-center gap-1.5">
              <span>⛳</span>
              <span>오늘의 필드 그린 스피드 &amp; 페어웨이 컨디션</span>
            </span>
            <span className="text-[10px] font-bold bg-teal-500/20 text-teal-200 px-2 py-0.5 rounded-full">
              {golfStimp} · {golfFairway}
            </span>
          </div>
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-300 font-bold shrink-0">그린 스피드</span>
              <div className="grid grid-cols-3 gap-1.5 flex-1">
                {(['2.4m', '2.7m', '3.0m'] as const).map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => saveGolfCond(sp, golfFairway)}
                    className={`py-1.5 rounded-xl font-black border cursor-pointer ${
                      golfStimp === sp
                        ? 'bg-teal-500 text-slate-950 border-teal-300'
                        : 'bg-slate-800 text-slate-300 border-slate-700'
                    }`}
                  >
                    {sp}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-300 font-bold shrink-0">페어웨이</span>
              <div className="grid grid-cols-3 gap-1.5 flex-1">
                {(['양호', '디보트 많음', '배수/젖음'] as const).map((fw) => (
                  <button
                    key={fw}
                    type="button"
                    onClick={() => saveGolfCond(golfStimp, fw)}
                    className={`py-1.5 rounded-xl font-black border cursor-pointer truncate px-1 ${
                      golfFairway === fw
                        ? 'bg-amber-400 text-slate-950 border-amber-300'
                        : 'bg-slate-800 text-slate-300 border-slate-700'
                    }`}
                  >
                    {fw}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-1">
          <ConditionStatus courseId={course.id} courseName={course.name} />
        </div>
      )}

      {/* 3. 실시간 구장 특이사항 & 현장 제보 카드 */}
      <CourseSpecialNoticeCard courseId={course.id} courseName={course.name} />
    </div>
  );
}

interface CourseTodayModalProps {
  isOpen: boolean;
  onClose: () => void;
  course: Course;
  onOpenCourseDetail?: () => void;
  onStartRound?: () => void;
}

export function CourseTodayModal({
  isOpen,
  onClose,
  course,
}: CourseTodayModalProps) {
  const { isJapanese } = useTranslation();
  useBackHandler(Boolean(isOpen && course), onClose);
  if (!isOpen || !course) return null;

  const dual = getCourseDualName(course, isJapanese);

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-stone-100 w-full max-w-md rounded-3xl shadow-2xl overflow-hidden border border-stone-200 flex flex-col my-auto max-h-[92vh]">
        <div className="bg-gradient-to-r from-emerald-800 via-emerald-900 to-teal-950 p-4 text-white flex items-center justify-between shrink-0 shadow-sm">
          <div className="flex items-center gap-2.5 min-w-0 flex-1 pr-2">
            <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center text-amber-300 text-lg shrink-0">
              🌿
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-black text-base text-white tracking-tight truncate flex items-center gap-1">
                  {dual.flag && <span>{dual.flag}</span>}
                  <span>{dual.primary}</span>
                </span>
                <span className="text-[10px] bg-emerald-400 text-stone-950 font-black px-1.5 py-0.2 rounded-full">
                  {course.totalHoles ? (isJapanese ? `正規 ${course.totalHoles}ホール` : `정규 ${course.totalHoles}홀`) : (isJapanese ? '正規 36ホール' : '정규 36홀')}
                </span>
              </div>
              {dual.showSecondary && dual.secondary && (
                <div className="text-xs text-emerald-200 font-bold truncate mt-0.5">
                  {dual.secondary}
                </div>
              )}
              <p className="text-[11px] text-emerald-300/80 truncate mt-0.5">
                {isJapanese ? '本日のリアルタイム球場総合情報＆コンディション' : '오늘의 실시간 구장 종합 정보 & 컨디션 리포트'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 active:scale-95 flex items-center justify-center text-white text-sm font-bold transition shrink-0 cursor-pointer"
            title={isJapanese ? '閉じる' : '닫기'}
          >
            ✕
          </button>
        </div>

        <div className="p-3.5 sm:p-4 overflow-y-auto flex-1">
          <CourseTodayContent course={course} isActive={isOpen} />
        </div>

        <div className="p-3 bg-white border-t border-stone-200 flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-3 bg-stone-200 hover:bg-stone-300 active:scale-98 text-stone-800 font-black rounded-xl text-xs transition cursor-pointer"
          >
            {isJapanese ? '閉じる' : '창 닫기'}
          </button>
          <Link
            href={`/round/new?courseId=${course.id}`}
            onClick={onClose}
            className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 active:scale-98 text-white font-black rounded-xl text-xs transition cursor-pointer flex items-center justify-center gap-1.5 shadow-xs"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>{isJapanese ? 'このコースでラウンド開始' : '이 구장서 라운딩 시작'}</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
