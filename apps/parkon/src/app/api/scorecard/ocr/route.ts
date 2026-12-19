import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit } from '@/lib/serverAdminAuth';
import {
  extractJsonFromModelText,
  normalizeParsedScorecardGroups,
  type ParsedScorecardGroup,
  type ParsedScorecardPlayer,
  type ScorecardWritingStyle,
} from '@/lib/scorecardOcrParser';

export type { ParsedScorecardGroup, ParsedScorecardPlayer, ScorecardWritingStyle };

export const maxDuration = 60;

const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';

const OCR_SYSTEM_PROMPT = `당신은 대한민국 (사)대한파크골프협회 및 전국 파크골프장의 종이 스코어카드(성적표) 전문 Vision OCR 판독 AI입니다.
업로드된 종이 스코어카드 이미지를 정밀 분석하여 아래 규격의 JSON 객체로 파싱하세요.

[핵심 판독 및 개수(인원·코스·9홀) 정밀 검증 규칙]:
1. groupNumber: 조 번호 (예: "1조", "2조" 등 숫자+조 형태. 안 보이면 "1조")
2. courseName: 구장 이름 (예: "구미파크골프장", "해평파크골프장", "동락파크골프장" 등. 안 보이면 "파크골프장")
3. date: 날짜 (YYYY-MM-DD 형식 권장)
4. courses: 이 종이 카드에 실제로 기록된 모든 9홀 코스의 기호 배열 (위에서 아래 또는 왼쪽에서 오른쪽 순서대로).
   - 각 9홀 표의 좌측·상단·제목 칸에 인쇄되거나 손글씨/동그라미 표시된 코스 알파벳("A", "B", "C", "D", "E", "F", "G", "H", "I", 또는 한글 "에프"->"F", "지"->"G")을 정확히 읽으세요.
   - 코스 알파벳 표시가 전혀 없으면 순서대로 ["ROW1", "ROW2", ...]로 반환하세요.
5. [한국 파크골프 4줄(A/B/C/D) 종이카드 특수 판독 규칙]:
   - 빈 줄 완전 제외: 숫자나 정(正)자 획이 전혀 없는 빈 줄(공란)은 절대 courses에 넣지 마세요.
   - 바를 정(正)자(Tally) + 아라비아 숫자 쌍(Pair) 판독 (이중 합산 절대 금지!):
     * 윗줄 바를 정자(正=5 등)와 아랫줄 아라비아 숫자가 같은 코스의 짝(Pair)이면 아라비아 숫자가 적힌 줄만 대표 코스로 선택하세요 (흐린 칸은 짝이 되는 정자 획수로 보완).
     * 아라비아 숫자 없이 바를 정(正)자만 단독으로 적힌 경우 획수(1~7)를 아라비아 숫자로 환산하세요.
6. [인원 수 & 홀 개수(1~9번홀 정확히 9개) 절대 수칙]:
   - 표의 인쇄된 기준 행("홀/HOLE", "PAR/기준타수", "거리(m)", "소계/합계", "서명/기록자")은 절대 players에 넣지 마세요!
   - 실제 점수가 적힌 선수가 4명이면 반드시 4명 모두 추출하세요. 만약 특정 선수의 손글씨 이름을 읽기 어렵더라도 점수가 적혀 있으면 절대 누락하지 말고 name을 "" 또는 읽히는 글자로 넣어 선수를 보존하세요!
   - 이름이 적혀 있지 않고 점수도 비어 있는 빈 선수 칸은 절대 players에 넣지 마세요!
   - 각 코스의 홀 타수 배열(courseScores)에는 **1번 홀부터 9번 홀까지 정확히 9개 홀의 타수(보통 1~9 사이의 한 자리 숫자)**만 순서대로 넣으세요. 우측 끝의 '소계(예: 31, 34)' 칸 숫자를 9번 홀 타수로 착각하거나 배열 10번째에 섞지 말고 반드시 courseTotals에만 넣으세요!
   - 세로 기둥형(좌→우 4명 나란히 배치, 각 선수 이름 아래 A·B·C·D 세로열에 1~9홀이 위→아래로 적힌 수첩형 카드)도 동일하게 판독하세요: 하단 '9H 계' 행의 코스별 숫자는 courseTotals에, '18H 계(A+B)' 칸 숫자는 reportedTotal에 넣으세요. 1~2개 홀만 적히고 나머지 홀·소계가 비어 있는 미완주 열이나 하단 서명란 글씨는 제외하세요.
7. writingStyle: "TALLY_AND_ARABIC_PAIR" | "TALLY_ONLY" | "ARABIC"
8. players: 실제 참가 선수 목록
   - name: 선수 성명
   - courseScores: 코스별 1~9홀 길이 9 숫자 배열 (예: { "A": [3, 4, 3, 3, 4, 3, 4, 3, 3], "B": [4, 3, 4, 3, 3, 4, 3, 3, 4] })
   - courseTotals: 종이 카드 우측 '소계(계)' 칸에 실제로 적힌 코스별 9홀 소계 숫자 그대로 (예: { "A": 30, "B": 31 }. 공란이면 생략. 절대 홀 합계로 암산해 덮어쓰지 마세요!)
   - reportedTotal: 종이 카드 '합계/총타수' 칸에 실제로 적힌 숫자 그대로

반드시 줄바꿈이나 들여쓰기 공백이 없는 한 줄(minified) JSON으로만 즉시 응답하세요 (한 사진에 2개 이상의 별도 조 스코어카드가 함께 찍힌 경우에만 {"groups":[...]} 배열로 반환하고, 일반적인 1개 조 카드는 단일 JSON 객체로 반환하세요):
{"groupNumber":"1조","courseName":"구미파크골프장","date":"2026-12-08","courses":["A","B"],"writingStyle":"ARABIC","players":[{"name":"선수명","courseScores":{"A":[3,4,3,3,4,3,4,3,3],"B":[4,3,4,3,3,4,3,3,4]},"courseTotals":{"A":30,"B":31},"reportedTotal":61}]}`;

const OCR_MODEL_CHAIN: Array<{
  model: string;
  thinkingBudget?: number;
  timeoutMs: number;
}> = [
  { model: 'gemini-3.1-flash-lite', timeoutMs: 22000 },
  { model: 'gemini-3.5-flash-lite', timeoutMs: 24000 },
  { model: 'gemini-3.5-flash', thinkingBudget: 0, timeoutMs: 26000 },
  { model: 'gemini-flash-latest', timeoutMs: 22000 },
];

let cachedDiscoveredModel: { name: string; expiresAt: number } | null = null;

/**
 * [안전장치] 지정된 모델이 Google 측에서 지원 종료(404)된 경우,
 * v1beta/models 목록에서 사용 가능한 최신 Flash Vision 모델을 자동 탐색해 무중단 복구합니다.
 */
async function discoverActiveGeminiFlashModel(): Promise<string | null> {
  if (!GEMINI_API_KEY) return null;
  if (cachedDiscoveredModel && cachedDiscoveredModel.expiresAt > Date.now()) {
    return cachedDiscoveredModel.name;
  }
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${GEMINI_API_KEY}`,
      { method: 'GET' }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const candidates: string[] = (data?.models || [])
      .filter(
        (m: any) =>
          Array.isArray(m?.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent') &&
          typeof m?.name === 'string' &&
          /models\/gemini-.*flash/i.test(m.name) &&
          !/(tts|image|transcribe|computer-use|robotics|2\.0|2\.5)/i.test(m.name)
      )
      .map((m: any) => String(m.name).replace(/^models\//, ''));
    // 최신 버전/안정 alias 우선 선택
    const preferred =
      candidates.find((n) => n === 'gemini-flash-latest') ||
      candidates.sort().reverse()[0] ||
      null;
    if (preferred) {
      cachedDiscoveredModel = { name: preferred, expiresAt: Date.now() + 30 * 60_000 };
    }
    return preferred;
  } catch {
    return null;
  }
}

async function fetchSingleGeminiAttempt(params: {
  model: string;
  thinkingBudget?: number;
  timeoutMs: number;
  mimeType: string;
  base64Content: string;
  promptText: string;
}): Promise<{ ok: boolean; status: number; parsed: any | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs);
  try {
    const generationConfig: Record<string, any> = {
      responseMimeType: 'application/json',
      temperature: 0,
    };
    if (typeof params.thinkingBudget === 'number') {
      generationConfig.thinkingConfig = { thinkingBudget: params.thinkingBudget };
    }

    const requestBody = {
      contents: [
        {
          role: 'user',
          parts: [
            { text: params.promptText },
            {
              inlineData: {
                mimeType: params.mimeType,
                data: params.base64Content,
              },
            },
          ],
        },
      ],
      systemInstruction: {
        parts: [{ text: OCR_SYSTEM_PROMPT }],
      },
      generationConfig,
    };

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${params.model}:generateContent?key=${GEMINI_API_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
        signal: controller.signal,
      }
    );

    if (!response.ok) {
      if (response.status === 400 && typeof params.thinkingBudget === 'number') {
        clearTimeout(timer);
        return fetchSingleGeminiAttempt({ ...params, thinkingBudget: undefined });
      }
      return { ok: false, status: response.status, parsed: null };
    }

    const data = await response.json();
    const parts = data.candidates?.[0]?.content?.parts;
    const parsed = extractJsonFromModelText(parts);
    return { ok: Boolean(parsed), status: 200, parsed };
  } catch {
    return { ok: false, status: 0, parsed: null };
  } finally {
    clearTimeout(timer);
  }
}

async function callGeminiVisionForGroups(params: {
  mimeType: string;
  base64Content: string;
  promptText: string;
  defaultGroupNum: string;
  courseNameHint?: string;
  targetCourses?: string[];
  imgData: string;
  indexOffset: number;
}): Promise<ParsedScorecardGroup[]> {
  let saw404 = false;
  for (const candidate of OCR_MODEL_CHAIN) {
    for (let retry = 0; retry < 2; retry++) {
      const res = await fetchSingleGeminiAttempt({
        model: candidate.model,
        thinkingBudget: candidate.thinkingBudget,
        timeoutMs: candidate.timeoutMs,
        mimeType: params.mimeType,
        base64Content: params.base64Content,
        promptText: params.promptText,
      });

      if (res.ok && res.parsed) {
        const groups = normalizeParsedScorecardGroups(res.parsed, {
          defaultGroupNum: params.defaultGroupNum,
          courseNameHint: params.courseNameHint,
          targetCourses: params.targetCourses,
          imgData: params.imgData,
          indexOffset: params.indexOffset,
        });
        if (groups.length > 0 && groups.some((g) => g.players.length > 0)) {
          return groups;
        }
        console.warn('[scorecard-ocr] parsed 0 players from', candidate.model);
      } else {
        console.warn('[scorecard-ocr] model failed:', candidate.model, 'status=', res.status);
      }

      if (res.status === 404) {
        saw404 = true;
      }

      // 503/429 혼잡 시 같은 모델을 기다리며 재시도하지 않고 즉시 다음 백업 모델로 빠른 전환
      if (res.status === 500 || res.status === 0) {
        if (retry === 0) {
          await new Promise((r) => setTimeout(r, 300));
          continue;
        }
      }
      break;
    }
  }

  // 모든 기본 모델이 404(지원 종료) 등으로 실패한 경우 동적 모델 자동 탐색 후 1회 복구 시도
  if (saw404) {
    const discovered = await discoverActiveGeminiFlashModel();
    if (discovered && !OCR_MODEL_CHAIN.some((c) => c.model === discovered)) {
      const res = await fetchSingleGeminiAttempt({
        model: discovered,
        timeoutMs: 22000,
        mimeType: params.mimeType,
        base64Content: params.base64Content,
        promptText: params.promptText,
      });
      if (res.ok && res.parsed) {
        const groups = normalizeParsedScorecardGroups(res.parsed, {
          defaultGroupNum: params.defaultGroupNum,
          courseNameHint: params.courseNameHint,
          targetCourses: params.targetCourses,
          imgData: params.imgData,
          indexOffset: params.indexOffset,
        });
        if (groups.length > 0 && groups.some((g) => g.players.length > 0)) {
          return groups;
        }
        console.warn('[scorecard-ocr] parsed 0 players from', discovered);
      } else {
        console.warn('[scorecard-ocr] model failed:', discovered, 'status=', res.status);
      }
    }
  }
  return [];
}

export async function POST(req: NextRequest) {
  try {
    const rl = checkRateLimit(req, 'scorecard-ocr', 150, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `요청이 너무 많습니다. ${rl.retryAfterSec}초 후 다시 시도해 주세요.` },
        { status: 429 }
      );
    }
    const { images, clubMemberNames, strictMode, targetCourses, courseNameHint, sportType } = await req.json();

    if (!images || !Array.isArray(images) || images.length === 0) {
      return NextResponse.json({ error: '최소 1장 이상의 종이 스코어카드 이미지가 필요합니다.' }, { status: 400 });
    }

    const memberHintText =
      Array.isArray(clubMemberNames) && clubMemberNames.length > 0
        ? `\n[참고 - 클럽 회원 명단 (유사 손글씨 판독 시 참고하되, 명단에 없는 이름은 적힌 그대로 판독)]: ${clubMemberNames.slice(0, 200).join(', ')}`
        : '';

    const courseHintText =
      Array.isArray(targetCourses) && targetCourses.length > 0
        ? `\n[참고 - 구장: ${courseNameHint || '미지정'}, 시합 채점 대상: ${targetCourses.join(', ')}코스(${targetCourses.length}개 · ${targetCourses.length * 9}홀). 빈 줄 및 인쇄 헤더(PAR/거리/합계)는 제외하고, 실제 점수가 적힌 선수의 1~9홀(정확히 9개 홀) 타수와 우측 소계를 분리 추출하세요!]`
        : '';

    const golfPromptExtra =
      sportType === 'GOLF'
        ? `\n[일반골프(필드 종이 스코어카드 · 골프존/카카오VX 스크린골프 화면) 전용 판독 규칙]:\n- 전반(OUT 1~9홀)은 courses 배열 "A"에 1~9홀 타수 9개, 후반(IN 10~18홀)은 "B"에 10~18홀 타수 9개를 넣으세요.\n- 스크린골프 결과 화면(골프존/카카오VX)에서 오버/언더 표기(-1, +2, E 등)가 있으면 해당 홀 Par(또는 총점) 기준으로 실제 타수(예: 72 + 언더/오버)로 환산해 입력하세요.\n- 총 4명(최대 4인)의 이름과 18홀(OUT/IN) 타수, 총타수(reportedTotal)를 누락 없이 추출하세요.`
        : '';

    const promptText = `이 ${sportType === 'GOLF' ? '일반골프 종이 스코어카드 또는 스크린골프 결과 화면' : '종이 스코어카드'}을 판독하여 조 번호, 구장명, 기록된 모든 코스 기호(${sportType === 'GOLF' ? 'OUT->A, IN->B' : 'A~I'}), 실제 참가 선수 전원의 각 코스 1~9홀 타수(정확히 9개 숫자 배열)와 우측 소계(courseTotals), 총타수를 정확히 추출해 주세요.${memberHintText}${courseHintText}${golfPromptExtra}`;

    const perImageOutcomes: Array<{ groups: ParsedScorecardGroup[]; failed: boolean; imageIndex: number }> = [];
    const CONCURRENCY = 4;

    for (let start = 0; start < images.length; start += CONCURRENCY) {
      const slice = images.slice(start, start + CONCURRENCY);
      const chunkRes = await Promise.all(
        slice.map(async (imgData: string, localIdx: number) => {
          const index = start + localIdx;
          const defaultGroupNum = `${index + 1}조`;

          if (GEMINI_API_KEY) {
            let mimeType = 'image/jpeg';
            let base64Content = imgData;
            if (imgData.startsWith('data:')) {
              const matches = imgData.match(/^data:([a-zA-Z0-9]+\/[a-zA-Z0-9-.+]+);base64,(.+)$/);
              if (matches) {
                mimeType = matches[1];
                base64Content = matches[2];
              }
            }

            const parsedGroups = await callGeminiVisionForGroups({
              mimeType,
              base64Content,
              promptText,
              defaultGroupNum,
              courseNameHint,
              targetCourses,
              imgData,
              indexOffset: index,
            });

            if (parsedGroups.length > 0) {
              return { groups: parsedGroups, failed: false, imageIndex: index };
            }
          }

          return {
            failed: Boolean(strictMode),
            imageIndex: index,
            groups: [
              {
                groupId: `group_${strictMode ? 'manual' : 'fallback'}_${Date.now()}_${index}`,
                groupNumber: defaultGroupNum,
                courseName: courseNameHint || '파크골프장',
                date: new Date().toISOString().split('T')[0],
                courses: Array.isArray(targetCourses) && targetCourses.length > 0 ? targetCourses : ['A', 'B'],
                imageUrl: imgData,
                players: [],
              },
            ],
          };
        })
      );
      perImageOutcomes.push(...chunkRes);
    }

    const results: ParsedScorecardGroup[] = perImageOutcomes.flatMap((o) => o.groups);
    const failedIndexes: number[] = perImageOutcomes
      .filter((o) => o.failed)
      .map((o) => o.imageIndex + 1);

    return NextResponse.json({
      success: failedIndexes.length === 0,
      totalImages: images.length,
      totalGroups: results.length,
      failedGroups: failedIndexes,
      ocrWarning:
        failedIndexes.length > 0
          ? `${failedIndexes.join(', ')}번째 사진의 AI 자동 판독에 실패했습니다. 해당 조 상단 [🔄 이 사진 AI 재판독]을 누르거나 원본 사진을 보며 입력해 주세요.`
          : undefined,
      groups: results,
    });
  } catch (error: any) {
    console.error('Paper Scorecard OCR Error:', error);
    return NextResponse.json({ error: error?.message || '종이 스코어카드 판독 중 오류가 발생했습니다.' }, { status: 500 });
  }
}
