import React from 'react';
import type { Metadata } from 'next';
import { GuideHubClient } from '@/components/GuideHubClient';

export const metadata: Metadata = {
  title: '파크골프 전문 가이드 & 실전 칼럼 10선 | 파키 앱 (PARKY APP) (ParkGolf All-in-One)',
  description: '입문부터 장비 선택, 그립과 장타 스윙, 숏게임, 퍼팅 라이 읽기, OB 벌타 규정, 이븐파 코스 매니지먼트까지 공인 전문가가 엄선한 고품질 파크골프 가이드 칼럼 모음.',
  alternates: {
    canonical: 'https://www.parkgolfallinone.com/guide',
  },
  openGraph: {
    title: '파크골프 전문 가이드 & 실전 칼럼 | 파키 앱 (PARKY APP)',
    description: '입문 요령부터 룰 판정, 클럽 선택법, 장타 스윙까지 완벽 정리한 공인 가이드 10선',
    url: 'https://www.parkgolfallinone.com/guide',
    siteName: '파키 앱 (PARKY APP)',
    type: 'website',
  },
};

export default function GuideIndexPage() {
  return <GuideHubClient />;
}
