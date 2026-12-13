import { NextRequest, NextResponse } from 'next/server';
import {
  enqueueAiTelemetry,
  getCourseMasterOta,
  getMemberAiCredits,
} from '@/lib/aiFleetServer';
import type { AiTelemetryEventType } from '@/lib/aiFleetTelemetry';

const ALLOWED_EVENTS = new Set<AiTelemetryEventType>([
  'COURSE_SPEC_CHANGE',
  'HOLE_STRATEGY_STATS',
  'FIELD_CONDITION_REPORT',
  'OCR_CORRECTION',
]);

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const courseId = searchParams.get('courseId');
    const memberCode = searchParams.get('memberCode');

    const [courseMaster, memberCredit] = await Promise.all([
      courseId ? getCourseMasterOta(courseId) : Promise.resolve(null),
      memberCode ? getMemberAiCredits(memberCode) : Promise.resolve(null),
    ]);

    return NextResponse.json({
      success: true,
      courseMaster,
      credits: memberCredit?.credits ?? 0,
      notifications: memberCredit?.notifications ?? [],
    });
  } catch (e: any) {
    return NextResponse.json(
      { success: false, message: e?.message || 'AI 텔레메트리 조회 오류' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const sportType = body?.sportType === 'GOLF' ? 'GOLF' : 'PARK';
    const eventType = body?.eventType as AiTelemetryEventType;
    if (!ALLOWED_EVENTS.has(eventType)) {
      return NextResponse.json({ success: false, message: '지원하지 않는 텔레메트리 이벤트입니다.' }, { status: 400 });
    }
    if (!body?.courseId || !body?.courseName) {
      return NextResponse.json({ success: false, message: 'courseId와 courseName이 필요합니다.' }, { status: 400 });
    }

    const item = await enqueueAiTelemetry({
      sportType,
      eventType,
      courseId: String(body.courseId),
      courseName: String(body.courseName),
      memberCode: body.memberCode ? String(body.memberCode) : undefined,
      payload: typeof body.payload === 'object' && body.payload ? body.payload : {},
    });

    return NextResponse.json({ success: true, item });
  } catch (e: any) {
    return NextResponse.json(
      { success: false, message: e?.message || 'AI 텔레메트리 적재 오류' },
      { status: 500 }
    );
  }
}
