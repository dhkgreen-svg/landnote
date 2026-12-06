import { NextResponse } from 'next/server';

export const maxDuration = 60;

const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';

export interface ParsedScorecardPlayer {
  name: string;
  gender?: 'M' | 'F';
  scores: Record<number, number>;
  courseScores?: Record<string, Record<number, number>>; // e.g., { F: {1:3..9:4}, G: {1:3..9:3}, A: {...} }
  courseTotals?: Record<string, number>; // calculated or fallback 9-hole totals per course
  paperCourseTotals?: Record<string, number>; // EXACT written 9-hole subtotals read from paper scorecard
  reportedTotal: number;
  calculatedTotal: number;
  isMathValid: boolean;
  mathDiff?: number;
}

export type ScorecardWritingStyle = 'ARABIC' | 'TALLY_AND_ARABIC_PAIR' | 'TALLY_ONLY';

export interface ParsedScorecardGroup {
  groupId: string;
  groupNumber: string;
  courseName: string;
  date: string;
  courses: string[]; // All courses written on this sheet in order, e.g. ["F", "G", "A", "B", "C"]
  holePars?: Record<number, number>;
  courseHolePars?: Record<string, Record<number, number>>;
  writingStyle?: ScorecardWritingStyle;
  rawSheetRowLabels?: string[];
  ocrPatternNote?: string;
  imageUrl?: string;
  players: ParsedScorecardPlayer[];
}

const PHONETIC_COURSE_MAP: Record<string, string> = {
  에이: 'A',
  비: 'B',
  씨: 'C',
  디: 'D',
  이: 'E',
  에프: 'F',
  지: 'G',
  쥐: 'G',
  에이치: 'H',
  아이: 'I',
};

function normalizeCourseCode(raw: string, fallbackIdx: number): string {
  const cleaned = String(raw || '')
    .replace(/코스|홀|course|구간|블록/gi, '')
    .replace(/[()[\]\s.-]/g, '')
    .trim();
  if (!cleaned) return `ROW${fallbackIdx + 1}`;
  const upper = cleaned.toUpperCase();
  if (/^[A-L]$/.test(upper)) return upper;
  if (/^ROW\d+$/.test(upper)) return upper;
  if (/^\d+$/.test(upper)) return `ROW${upper}`;
  if (PHONETIC_COURSE_MAP[cleaned]) return PHONETIC_COURSE_MAP[cleaned];
  const letterMatch = upper.match(/[A-L]/);
  if (letterMatch) return letterMatch[0];
  return `ROW${fallbackIdx + 1}`;
}

const OCR_SYSTEM_PROMPT = `당신은 대한민국 (사)대한파크골프협회 및 전국 파크골프장의 종이 스코어카드(성적표) 전문 Vision OCR 판독 AI입니다.
업로드된 종이 스코어카드 이미지를 정밀 분석하여 아래 규격의 JSON 객체로 파싱하세요.

[핵심 판독 규칙]:
1. groupNumber: 조 번호 (예: "1조", "2조" 등 깔끔하게 숫자+조 형태. 안 보이면 "1조")
2. courseName: 구장 이름 (예: "구미파크골프장", "해평파크골프장", "동락파크골프장" 등. 안 보이면 "파크골프장")
3. date: 날짜 (YYYY-MM-DD 형식 권장)
4. courses: 이 종이 카드에 실제로 기록된 모든 9홀 코스의 기호 배열 (위에서 아래 또는 왼쪽에서 오른쪽 순서대로).
   - 각 9홀 표의 좌측·상단·제목 칸에 인쇄되거나 손글씨/동그라미 표시된 코스 알파벳("A", "B", "C", "D", "E", "F", "G", "H", "I", 또는 한글 "에프"->"F", "지"->"G")을 정확히 읽으세요.
   - 예: 종이 한 장에 F, G, A, B, C 5개 코스를 쳤다면 ["F", "G", "A", "B", "C"]로 반환!
   - 예: 종이 한 장에 C코스 1개만 적혀 있다면 ["C"]로 반환!
   - 만약 종이에 코스 알파벳 표시가 전혀 없고 숫자 줄만 여러 줄 적혀 있다면 순서대로 ["ROW1", "ROW2", ...]로 반환하세요.
5. [한국 파크골프 4줄(A/B/C/D) 종이카드 특수 판독 규칙 — 매우 중요!]:
   - 표준 4줄(a/b/c/d 또는 A/B/C/D) 카드에서는 조마다 18홀(2개 코스)만 치고도 편한 줄에만 골라 적습니다 (예: A·C줄만 기입, B·D줄만 기입, C·D줄만 기입 등).
   - **빈 줄 완전 제외**: 숫자나 정(正)자 획이 전혀 없는 빈 줄(공란)은 절대 courses에 넣지 마세요. 실제로 기록이 있는 줄의 인쇄 알파벳만 담으세요 (예: A와 C만 적혔으면 ["A", "C"], B와 D만 적혔으면 ["B", "D"]).
   - **바를 정(正)자(Tally) + 아라비아 숫자 쌍(Pair) 판독 (이중 합산 절대 금지!)**:
     * 한 선수 블록에서 윗줄(A, C 등)에는 바를 정(正)자 정자획(一=1, 丁/ㅜ=2, 干/下/3획=3, 4획=4, 正=5, 正+一=6, 正+丁=7)을 긋고, 바로 아래 짝줄(B, D 등)에 해당 홀의 최종 타수(아라비아 숫자 2, 3, 4, 5...)를 적는 경우가 매우 많습니다! (반대로 윗줄 숫자, 아랫줄 바를 정자일 수도 있음)
     * 두 줄(예: A줄 정자획 + B줄 숫자, C줄 정자획 + D줄 숫자)이 서로 같은 라운드를 뜻하는 쌍(Pair)이면 **절대 4개 코스(36홀)로 쪼개서 반환하지 마세요!**
     * 이 경우 **아라비아 숫자가 적힌 줄(["B", "D"] 또는 ["A", "C"])만 대표 코스로 선택**해 2개 코스(18홀)로 출력하세요.
     * 만약 아라비아 숫자 칸이 흐리거나 비어 있는데 짝이 되는 바를 정(正)자 칸에 획이 보이면, 바를 정자 획수(1~7)로 환산해 해당 아라비아 숫자 타수를 자동 보완하세요!
     * 만약 아라비아 숫자는 전혀 없고 바를 정(正)자만 단독으로 적혀 있다면, 바를 정자 획수를 아라비아 숫자(1~7)로 변환해 courseScores를 채우세요.
6. writingStyle: 아래 3가지 중 하나로 반드시 표기
   - "TALLY_AND_ARABIC_PAIR": 바를 정(正)자 + 아라비아 숫자 쌍으로 적힌 경우
   - "TALLY_ONLY": 아라비아 숫자 없이 바를 정(正)자만 단독으로 적힌 경우
   - "ARABIC": 일반 아라비아 숫자만 적힌 경우
7. ocrPatternNote: 판독 특이사항 한 줄 요약 (예: "A·C줄 바를 정자 + B·D줄 아라비아 숫자 쌍 판독", "A·C줄에만 18홀 기록됨" 등. 일반 카드는 생략 가능)
8. courseHolePars: 종이 카드 상단에 코스별 홀 기준 파(PAR 3/4/5)가 인쇄되어 보이면 { "F": [4,3,3,4,5,3,4,3,4], "G": [...] } 형태로 추출 (안 보이면 생략)
9. players: 선수별 데이터 목록 (최대 4~6인, 빈 줄 제외)
   - name: 선수 성명
   - courseScores: 코스 기호별 1~9번 홀 타수 배열(길이 9 숫자 배열 권장, 또는 {"1":3,...} 객체).
     예: { "F": [3, 4, 3, 3, 4, 3, 4, 3, 3], "G": [4, 3, 4, 3, 3, 4, 3, 3, 4], "A": [...] }
   - courseTotals: 종이 카드 각 9홀 블록 우측 '소계(계)' 칸에 손글씨로 적힌 코스별 9홀 소계 숫자 그대로 **빠짐없이 모두** 기록 (예: {"A": 31, "B": 35}. 소계 칸이 완전히 공란인 경우에만 생략).
     ⚠️ [검산 절대 원칙]: 1~9홀 개별 숫자 합계와 우측 '소계' 숫자 또는 '총합계' 숫자가 서로 다르더라도 **절대 암산해서 숫자를 끼워 맞추거나 고치지 마세요!** 홀 칸에 보이는 숫자 그대로 courseScores에 적고, 소계/합계 칸에 적힌 숫자 그대로 courseTotals와 reportedTotal에 각각 독립 추출해야 A코스/B코스 중 어느 코스가 오독되었는지 정확히 1개만 노란색으로 잡아낼 수 있습니다!
   - reportedTotal: 종이 카드 '총타수/합계' 칸에 실제로 적힌 숫자 그대로 (총타수 칸이 비어 있으면 적힌 소계들의 합 또는 0)

반드시 아래 JSON 스키마로만 응답하세요:
{
  "groupNumber": "1조",
  "courseName": "구미파크골프장",
  "date": "2026-12-04",
  "courses": ["B", "D"],
  "writingStyle": "TALLY_AND_ARABIC_PAIR",
  "ocrPatternNote": "A·C 바를 정자 + B·D 아라비아 숫자 쌍 판독",
  "players": [
    {
      "name": "선수명",
      "courseScores": {
        "B": [3, 4, 3, 3, 4, 3, 4, 3, 3],
        "D": [4, 3, 4, 3, 3, 4, 3, 3, 4]
      },
      "courseTotals": { "B": 30, "D": 31 },
      "reportedTotal": 61
    }
  ]
}`;

const OCR_MODEL_CHAIN: Array<{ model: string; minimalThinking: boolean }> = [
  { model: 'gemini-3-flash-preview', minimalThinking: true },
  { model: 'gemini-3.5-flash', minimalThinking: true },
  { model: 'gemini-flash-latest', minimalThinking: false },
];

async function callGeminiVisionWithFallback(
  mimeType: string,
  base64Content: string,
  promptText: string
): Promise<any | null> {
  for (const candidate of OCR_MODEL_CHAIN) {
    try {
      const generationConfig: Record<string, any> = {
        responseMimeType: 'application/json',
        temperature: 0.1,
      };
      if (candidate.minimalThinking) {
        generationConfig.thinkingConfig = { thinkingLevel: 'MINIMAL' };
      }

      const requestBody = {
        contents: [
          {
            role: 'user',
            parts: [
              { text: promptText },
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
          parts: [{ text: OCR_SYSTEM_PROMPT }],
        },
        generationConfig,
      };

      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${candidate.model}:generateContent?key=${GEMINI_API_KEY}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestBody),
        }
      );

      if (!response.ok) {
        continue;
      }

      const data = await response.json();
      const textContent = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (textContent) {
        return JSON.parse(textContent);
      }
    } catch (err) {
      console.warn(`OCR model ${candidate.model} attempt failed:`, err);
    }
  }
  return null;
}

function parseHoleCollection(rawMapOrArr: any): Record<number, number> {
  const cleanHoles: Record<number, number> = {};
  if (Array.isArray(rawMapOrArr)) {
    rawMapOrArr.forEach((hv, idx) => {
      const sVal = Number(hv);
      if (idx < 9 && sVal > 0) {
        cleanHoles[idx + 1] = sVal;
      }
    });
  } else if (rawMapOrArr && typeof rawMapOrArr === 'object') {
    Object.entries(rawMapOrArr).forEach(([hk, hv]) => {
      const hNum = Number(hk);
      const sVal = Number(hv);
      if (hNum >= 1 && hNum <= 9 && sVal > 0) {
        cleanHoles[hNum] = sVal;
      } else if (hNum > 9 && sVal > 0) {
        const modH = ((hNum - 1) % 9) + 1;
        cleanHoles[modH] = sVal;
      }
    });
  }
  return cleanHoles;
}

export async function POST(req: Request) {
  try {
    const { images, clubMemberNames, strictMode, targetCourses, courseNameHint } = await req.json();

    if (!images || !Array.isArray(images) || images.length === 0) {
      return NextResponse.json({ error: '최소 1장 이상의 종이 스코어카드 이미지가 필요합니다.' }, { status: 400 });
    }

    const memberHintText =
      Array.isArray(clubMemberNames) && clubMemberNames.length > 0
        ? `\n[참고 - 클럽 회원 명단 (유사한 손글씨 판독 시 참고하되, 명단에 없는 이름은 적힌 그대로 판독)]: ${clubMemberNames.slice(0, 80).join(', ')}`
        : '';

    const courseHintText =
      Array.isArray(targetCourses) && targetCourses.length > 0
        ? `\n[참고 - 구장: ${courseNameHint || '미지정'}, 시합 채점 대상: ${targetCourses.join(', ')}코스(${targetCourses.length}개 · ${targetCourses.length * 9}홀). 4줄(A/B/C/D) 양식에서 빈 줄은 제외하고, 바를 정(正)자+숫자 쌍(Pair)이면 숫자 줄만 대표 코스로 취해 ${targetCourses.length}개 코스만 추출하세요. 단, F·G·A·B·C처럼 실제로 서로 다른 숫자 코스를 3~5개 친 경우는 모두 분리 추출하세요!]`
        : '';

    const promptText = `이 종이 스코어카드를 판독하여 조 번호, 구장명, 기록된 모든 코스 기호(A~I), 선수별 각 코스의 1~9홀 타수(courseScores)와 코스별 소계(courseTotals), 총타수를 정확히 추출해 주세요.${memberHintText}${courseHintText}`;

    // Process all images in the batch concurrently via Promise.all for 3~4x faster multi-sheet response!
    const perImageOutcomes = await Promise.all(
      images.map(async (imgData: string, index: number): Promise<{ group: ParsedScorecardGroup; failed: boolean }> => {
        const defaultGroupNum = `${index + 1}조`;

        if (GEMINI_API_KEY) {
          try {
            let mimeType = 'image/jpeg';
            let base64Content = imgData;

            if (imgData.startsWith('data:')) {
              const matches = imgData.match(/^data:([a-zA-Z0-9]+\/[a-zA-Z0-9-.+]+);base64,(.+)$/);
              if (matches) {
                mimeType = matches[1];
                base64Content = matches[2];
              }
            }

            const parsed = await callGeminiVisionWithFallback(mimeType, base64Content, promptText);
            if (parsed) {
              const rawCourses: string[] =
                Array.isArray(parsed.courses) && parsed.courses.length > 0 ? parsed.courses : ['A', 'B'];
              const normalizedCourses: string[] = [];
              rawCourses.forEach((rc, ci) => {
                const code = normalizeCourseCode(rc, ci);
                if (!normalizedCourses.includes(code)) {
                  normalizedCourses.push(code);
                } else {
                  normalizedCourses.push(`ROW${ci + 1}`);
                }
              });

              const players: ParsedScorecardPlayer[] = (parsed.players || [])
                .filter((p: any) => p && String(p.name || '').trim())
                .map((p: any) => {
                  const courseScores: Record<string, Record<number, number>> = {};
                  const courseTotals: Record<string, number> = {};

                  // 1) Parse structured courseScores (supports 9-int array OR {1..9} map)
                  if (p.courseScores && typeof p.courseScores === 'object') {
                    Object.entries(p.courseScores).forEach(([rawKey, holeMapOrArr]: [string, any], ci) => {
                      const code = normalizeCourseCode(rawKey, ci);
                      if (!normalizedCourses.includes(code)) {
                        normalizedCourses.push(code);
                      }
                      const cleanHoles = parseHoleCollection(holeMapOrArr);
                      if (Object.keys(cleanHoles).length > 0) {
                        courseScores[code] = cleanHoles;
                        courseTotals[code] = Object.values(cleanHoles).reduce((a, b) => a + b, 0);
                      }
                    });
                  }

                  // 2) Fallback: if flat sequential scores {1..45} were returned, slice into normalizedCourses!
                  if (Object.keys(courseScores).length === 0 && p.scores && typeof p.scores === 'object') {
                    const flatScores: Record<number, number> = {};
                    let maxH = 0;
                    Object.entries(p.scores).forEach(([k, v]) => {
                      const h = Number(k);
                      const s = Number(v);
                      if (!Number.isNaN(h) && !Number.isNaN(s) && h > 0 && s > 0) {
                        flatScores[h] = s;
                        if (h > maxH) maxH = h;
                      }
                    });
                    const neededCourses = Math.max(normalizedCourses.length, Math.ceil(maxH / 9));
                    while (normalizedCourses.length < neededCourses) {
                      normalizedCourses.push(`ROW${normalizedCourses.length + 1}`);
                    }
                    normalizedCourses.forEach((code, ci) => {
                      const cleanHoles: Record<number, number> = {};
                      for (let h = 1; h <= 9; h++) {
                        const v = flatScores[ci * 9 + h];
                        if (v > 0) cleanHoles[h] = v;
                      }
                      if (Object.keys(cleanHoles).length > 0) {
                        courseScores[code] = cleanHoles;
                        courseTotals[code] = Object.values(cleanHoles).reduce((a, b) => a + b, 0);
                      }
                    });
                  }

                  // 3) Preserve explicit written paper subtotals (paperCourseTotals) WITHOUT overwriting by hole sums!
                  const paperCourseTotals: Record<string, number> = {};
                  if (p.courseTotals && typeof p.courseTotals === 'object') {
                    Object.entries(p.courseTotals).forEach(([rawKey, totVal], ci) => {
                      const code = normalizeCourseCode(rawKey, ci);
                      const numTot = Number(totVal) || 0;
                      if (numTot > 0) {
                        paperCourseTotals[code] = numTot;
                        if (!normalizedCourses.includes(code)) {
                          normalizedCourses.push(code);
                        }
                        if (!courseTotals[code]) {
                          courseTotals[code] = numTot;
                        }
                      }
                    });
                  }

                  // 4) Build sequential scores (1 .. normalizedCourses.length * 9)
                  const seqScores: Record<number, number> = {};
                  normalizedCourses.forEach((code, ci) => {
                    const cMap = courseScores[code] || {};
                    for (let h = 1; h <= 9; h++) {
                      if (cMap[h] > 0) {
                        seqScores[ci * 9 + h] = cMap[h];
                      }
                    }
                  });

                  const calcTotal =
                    Object.keys(seqScores).length > 0
                      ? Object.values(seqScores).reduce((sum, s) => sum + s, 0)
                      : Object.values(courseTotals).reduce((sum, s) => sum + s, 0);
                  const writtenSubSum =
                    Object.keys(paperCourseTotals).length === normalizedCourses.length &&
                    normalizedCourses.length > 0
                      ? normalizedCourses.reduce((sum, c) => sum + (paperCourseTotals[c] || 0), 0)
                      : 0;
                  const repTotal = Number(p.reportedTotal) || writtenSubSum || calcTotal;
                  const hasCourseDiff = Object.entries(paperCourseTotals).some(
                    ([cKey, pSub]) => pSub > 0 && courseTotals[cKey] > 0 && courseTotals[cKey] !== pSub
                  );

                  return {
                    name: String(p.name || '골퍼').trim(),
                    gender: p.gender === 'F' ? 'F' : undefined,
                    scores: seqScores,
                    courseScores: Object.keys(courseScores).length > 0 ? courseScores : undefined,
                    courseTotals: Object.keys(courseTotals).length > 0 ? courseTotals : undefined,
                    paperCourseTotals: Object.keys(paperCourseTotals).length > 0 ? paperCourseTotals : undefined,
                    reportedTotal: repTotal,
                    calculatedTotal: calcTotal,
                    isMathValid: calcTotal === repTotal && !hasCourseDiff,
                    mathDiff: calcTotal - repTotal,
                  };
                });

              // Parse courseHolePars or holePars
              const courseHolePars: Record<string, Record<number, number>> = {};
              if (parsed.courseHolePars && typeof parsed.courseHolePars === 'object') {
                Object.entries(parsed.courseHolePars).forEach(([rk, hmOrArr]: [string, any], ci) => {
                  const code = normalizeCourseCode(rk, ci);
                  const rawH = parseHoleCollection(hmOrArr);
                  const cleanHm: Record<number, number> = {};
                  Object.entries(rawH).forEach(([hk, pv]) => {
                    const hn = Number(hk);
                    if (hn >= 1 && hn <= 9 && (pv === 3 || pv === 4 || pv === 5)) {
                      cleanHm[hn] = pv;
                    }
                  });
                  if (Object.keys(cleanHm).length > 0) courseHolePars[code] = cleanHm;
                });
              }

              const holePars: Record<number, number> = {};
              if (Object.keys(courseHolePars).length > 0) {
                normalizedCourses.forEach((code, ci) => {
                  const chm = courseHolePars[code] || {};
                  for (let h = 1; h <= 9; h++) {
                    if (chm[h]) holePars[ci * 9 + h] = chm[h];
                  }
                });
              } else if (parsed.holePars && typeof parsed.holePars === 'object') {
                Object.entries(parsed.holePars).forEach(([k, v]) => {
                  const h = Number(k);
                  const pVal = Number(v);
                  if (!Number.isNaN(h) && (pVal === 3 || pVal === 4 || pVal === 5)) {
                    holePars[h] = pVal;
                  }
                });
              }

              // Drop completely empty course rows (e.g., unused blank rows on a 4-row A/B/C/D sheet)
              const populatedCourses = normalizedCourses.filter((code) =>
                players.some(
                  (pl) =>
                    (pl.courseScores?.[code] && Object.keys(pl.courseScores[code]).length > 0) ||
                    (pl.courseTotals?.[code] || 0) > 0
                )
              );
              const effectiveCourses =
                populatedCourses.length > 0 ? populatedCourses : normalizedCourses;

              const finalPlayers: ParsedScorecardPlayer[] =
                effectiveCourses.length !== normalizedCourses.length
                  ? players.map((pl) => {
                      const nextSeq: Record<number, number> = {};
                      effectiveCourses.forEach((code, ci) => {
                        const cMap = pl.courseScores?.[code] || {};
                        for (let h = 1; h <= 9; h++) {
                          if (cMap[h] > 0) {
                            nextSeq[ci * 9 + h] = cMap[h];
                          }
                        }
                      });
                      return { ...pl, scores: nextSeq };
                    })
                  : players;

              const rawStyle = String(parsed.writingStyle || '').trim().toUpperCase();
              const writingStyle: ScorecardWritingStyle | undefined =
                rawStyle === 'TALLY_AND_ARABIC_PAIR' || rawStyle === 'TALLY_ONLY' || rawStyle === 'ARABIC'
                  ? (rawStyle as ScorecardWritingStyle)
                  : undefined;

              const rawGroupLabel = String(parsed.groupNumber || defaultGroupNum).trim();
              const numGroupMatch = rawGroupLabel.match(/(\d+)\s*조/);
              const cleanGroupLabel = numGroupMatch ? `${numGroupMatch[1]}조` : rawGroupLabel || defaultGroupNum;

              return {
                failed: false,
                group: {
                  groupId: `group_${Date.now()}_${index}`,
                  groupNumber: cleanGroupLabel,
                  courseName: parsed.courseName || '파크골프장',
                  date: parsed.date || new Date().toISOString().split('T')[0],
                  courses: effectiveCourses,
                  holePars: Object.keys(holePars).length > 0 ? holePars : undefined,
                  courseHolePars: Object.keys(courseHolePars).length > 0 ? courseHolePars : undefined,
                  writingStyle,
                  rawSheetRowLabels: [...effectiveCourses],
                  ocrPatternNote: parsed.ocrPatternNote ? String(parsed.ocrPatternNote).trim() : undefined,
                  imageUrl: imgData,
                  players: finalPlayers,
                },
              };
            }
          } catch (e) {
            console.warn(`Gemini Vision OCR failed for group ${index + 1}:`, e);
          }
        }

        return {
          failed: Boolean(strictMode),
          group: {
            groupId: `group_${strictMode ? 'manual' : 'fallback'}_${Date.now()}_${index}`,
            groupNumber: defaultGroupNum,
            courseName: courseNameHint || '파크골프장',
            date: new Date().toISOString().split('T')[0],
            courses: Array.isArray(targetCourses) && targetCourses.length > 0 ? targetCourses : ['A', 'B'],
            imageUrl: imgData,
            players: [],
          },
        };
      })
    );

    const results: ParsedScorecardGroup[] = perImageOutcomes.map((o) => o.group);
    const failedIndexes: number[] = perImageOutcomes
      .map((o, idx) => (o.failed ? idx + 1 : -1))
      .filter((n) => n > 0);

    return NextResponse.json({
      success: failedIndexes.length === 0,
      totalGroups: results.length,
      failedGroups: failedIndexes,
      ocrWarning:
        failedIndexes.length > 0
          ? `${failedIndexes.join(', ')}번째 사진의 AI 판독에 실패했습니다. 선명하게 재촬영하거나 원본 사진을 보며 직접 입력해 주세요.`
          : undefined,
      groups: results,
    });
  } catch (error: any) {
    console.error('Paper Scorecard OCR Error:', error);
    return NextResponse.json({ error: error?.message || '종이 스코어카드 판독 중 오류가 발생했습니다.' }, { status: 500 });
  }
}
