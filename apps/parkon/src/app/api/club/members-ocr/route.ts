import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit } from '@/lib/serverAdminAuth';

const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';

const MEMBER_ROSTER_OCR_PROMPT = `당신은 파크골프 클럽 회원 명부(종이 인쇄물, 엑셀 표, 수기 메모, 카카오톡 대화 캡처, 명단 사진 등) 전문 Vision OCR 판독 AI입니다.
이미지 안에 있는 모든 회원 정보를 빠짐없이 추출하여 아래 JSON 규격으로만 반환하세요.

[필드 추출 규칙]
1. members: 이미지에서 식별된 모든 회원 배열
   - name: 회원 성명 (한글/영문/한자 이름만 깔끔히 추출, 번호나 직책 접두사 제거)
   - phone: 휴대전화 번호 (010-XXXX-XXXX 형태 권장, 없으면 빈 문자열 "")
   - birthDate: 생년월일 또는 출생연도 (예: "1958-05-12" 또는 "580512" 또는 "1958", 없으면 "")
   - gender: 성별이 표시되어 있거나 문맥상 명확하면 "M"(남) 또는 "F"(여), 알 수 없으면 ""
   - role: 직책이 보이면 아래 코드 중 하나로 매핑, 없으면 "MEMBER"
     * 회장 -> "PRESIDENT"
     * 부회장 -> "VICE_PRESIDENT"
     * 총무 / 재무 / 사무 -> "MANAGER"
     * 총무보조 / 부총무 -> "ASSISTANT_MANAGER"
     * 감사 -> "AUDITOR"
     * 고문 -> "ADVISOR"
     * 그 외 또는 일반회원 -> "MEMBER"
2. 표의 헤더(이름, 연락처, 직책, 비고 등)나 제목 줄은 회원으로 넣지 마세요.
3. 중복된 빈 줄이나 의미 없는 기호는 제외하세요.

반드시 아래 JSON 형식으로만 응답하세요:
{
  "members": [
    {
      "name": "홍길동",
      "phone": "010-1234-5678",
      "birthDate": "1958-03-15",
      "gender": "M",
      "role": "MEMBER"
    }
  ]
}`;

const ALLOWED_ROLES = new Set([
  'MEMBER',
  'MANAGER',
  'ASSISTANT_MANAGER',
  'PRESIDENT',
  'VICE_PRESIDENT',
  'AUDITOR',
  'ADVISOR',
]);

export async function POST(req: NextRequest) {
  try {
    const rl = checkRateLimit(req, 'club-members-ocr', 15, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `요청이 너무 많습니다. ${rl.retryAfterSec}초 후 다시 시도해 주세요.` },
        { status: 429 }
      );
    }
    const { image, clubName } = await req.json();

    if (!image || typeof image !== 'string') {
      return NextResponse.json(
        { success: false, error: '분석할 회원 명단 이미지가 필요합니다.' },
        { status: 400 }
      );
    }

    if (!GEMINI_API_KEY) {
      return NextResponse.json(
        { success: false, error: 'AI OCR API 키가 설정되지 않았습니다.' },
        { status: 500 }
      );
    }

    let mimeType = 'image/jpeg';
    let base64Content = image;
    if (image.startsWith('data:')) {
      const m = image.match(/^data:([a-zA-Z0-9]+\/[a-zA-Z0-9-.+]+);base64,(.+)$/);
      if (m) {
        mimeType = m[1];
        base64Content = m[2];
      }
    }

    const requestBody = {
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `클럽명: ${clubName || '파크골프 클럽'}. 이 이미지에 있는 회원 명단(이름, 전화번호, 생년월일, 성별, 직책)을 모두 추출해 주세요.`,
            },
            {
              inlineData: {
                mimeType,
                data: base64Content,
              },
            },
          ],
        },
      ],
      systemInstruction: {
        parts: [{ text: MEMBER_ROSTER_OCR_PROMPT }],
      },
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.1,
      },
    };

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=${GEMINI_API_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
      }
    );

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      return NextResponse.json(
        { success: false, error: `AI 이미지 분석 요청 실패 (${response.status}): ${errText.slice(0, 120)}` },
        { status: 502 }
      );
    }

    const data = await response.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const cleanedJson = rawText
      .replace(/^```json\s*/i, '')
      .replace(/```$/i, '')
      .trim();

    let parsed: any = null;
    try {
      parsed = JSON.parse(cleanedJson);
    } catch {
      return NextResponse.json(
        { success: false, error: '이미지에서 회원 명단 JSON을 해석하지 못했습니다. 더 선명한 사진으로 다시 시도해 주세요.' },
        { status: 422 }
      );
    }

    const rawMembers = Array.isArray(parsed?.members) ? parsed.members : [];
    const members = rawMembers
      .map((item: any) => {
        const name = String(item?.name || '').trim();
        if (!name) return null;
        const phone = String(item?.phone || '').trim();
        const birthDate = String(item?.birthDate || '').trim();
        const rawGender = String(item?.gender || '').trim().toUpperCase();
        const gender: 'M' | 'F' | undefined =
          rawGender === 'F' || rawGender === '여' || rawGender === '여자'
            ? 'F'
            : rawGender === 'M' || rawGender === '남' || rawGender === '남자'
            ? 'M'
            : undefined;
        const rawRole = String(item?.role || 'MEMBER').trim().toUpperCase();
        const role = ALLOWED_ROLES.has(rawRole) ? rawRole : 'MEMBER';
        return { name, phone, birthDate, gender, role };
      })
      .filter(Boolean);

    return NextResponse.json({
      success: true,
      members,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || '회원 명단 이미지 분석 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}
