import { NextRequest, NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/serverAdminAuth';
import {
  getAiFleetAdminDashboard,
  reviewAiFleetProposal,
  runAiFleetRefinementBatch,
} from '@/lib/aiFleetServer';

export async function GET(req: NextRequest) {
  try {
    if (!isAdminRequest(req)) {
      return NextResponse.json({ success: false, message: '관리자 인증이 필요합니다.' }, { status: 401 });
    }
    const dashboard = await getAiFleetAdminDashboard();
    return NextResponse.json({ success: true, ...dashboard });
  } catch (e: any) {
    return NextResponse.json(
      { success: false, message: e?.message || 'AI 플릿 대시보드 조회 오류' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    if (!isAdminRequest(req)) {
      return NextResponse.json({ success: false, message: '관리자 인증이 필요합니다.' }, { status: 401 });
    }
    const body = await req.json().catch(() => ({}));
    if (body?.action && body.action !== 'RUN_AI_BATCH') {
      return NextResponse.json({ success: false, message: '알 수 없는 배치 요청입니다.' }, { status: 400 });
    }
    const result = await runAiFleetRefinementBatch();
    const dashboard = await getAiFleetAdminDashboard();
    return NextResponse.json({
      success: true,
      processedCount: result.processedCount,
      createdProposals: result.createdProposals,
      ...dashboard,
    });
  } catch (e: any) {
    return NextResponse.json(
      { success: false, message: e?.message || 'Gemini AI 교차 검증 배치 오류' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    if (!isAdminRequest(req)) {
      return NextResponse.json({ success: false, message: '관리자 인증이 필요합니다.' }, { status: 401 });
    }
    const body = await req.json();
    const proposalId = String(body?.proposalId || '');
    const action = body?.action;
    if (!proposalId || (action !== 'APPROVE_OTA' && action !== 'REJECT')) {
      return NextResponse.json({ success: false, message: 'proposalId와 올바른 action이 필요합니다.' }, { status: 400 });
    }

    const result = await reviewAiFleetProposal(proposalId, action);
    if (!result.ok) {
      return NextResponse.json({ success: false, message: result.error }, { status: 404 });
    }

    const dashboard = await getAiFleetAdminDashboard();
    return NextResponse.json({
      success: true,
      proposal: result.proposal,
      courseMaster: result.courseMaster,
      awardedMemberCodes: result.awardedMemberCodes,
      ...dashboard,
    });
  } catch (e: any) {
    return NextResponse.json(
      { success: false, message: e?.message || 'OTA 승인 처리 오류' },
      { status: 500 }
    );
  }
}
