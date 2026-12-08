import { NextResponse } from 'next/server';

export const maxDuration = 60;

const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';

export interface ParsedScorecardPlayer {
  name: string;
  gender?: 'M' | 'F';
  scores: Record<number, number>;
  courseScores?: Record<string, Record<number, number>>;
  courseTotals?: Record<string, number>;
  paperCourseTotals?: Record<string, number>;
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
  courses: string[];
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

export function normalizeCourseCode(raw: string, fallbackIdx: number): string {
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

/**
 * 인쇄된 표 헤더/합계 행(PAR, 기준타수, 거리, 홀번호, 소계, 합계, 서명 등)이 선수로 오인식되는 것을 차단합니다.
 */
export function isPrintedHeaderPseudoPlayer(rawName: string): boolean {
  const clean = String(rawName || '')
    .replace(/[()[\]\s._:-]/g, '')
    .trim()
    .toLowerCase();
  if (!clean) return false;
  return /^(par|파|기준타수?|기준파|표준타수?|거리|거리m|m|미터|meter|hole|holes|홀|홀번호|번호|no|구분|코스|계|소계|합계|총계|총합|총합계|총타수|타수|점수|서명|사인|기록자?|마커|확인|검인|동반자|성명|이름|선수명|참가자|비고|순위|등수)$/i.test(
    clean
  );
}

/**
 * Gemini 응답(Thinking 파트 포함 배열 또는 마크다운 코드펜스 문자열)에서 순수 JSON 객체/배열만 안전하게 추출합니다.
 */
export function extractJsonFromModelText(partsOrText: any): any | null {
  let candidatesText: string[] = [];
  if (Array.isArray(partsOrText)) {
    const nonThought = partsOrText
      .filter((pt) => pt && !pt.thought && typeof pt.text === 'string')
      .map((pt) => String(pt.text).trim())
      .filter(Boolean);
    const allTexts = partsOrText
      .filter((pt) => pt && typeof pt.text === 'string')
      .map((pt) => String(pt.text).trim())
      .filter(Boolean);
    candidatesText = [...nonThought.reverse(), ...allTexts.reverse()];
  } else if (typeof partsOrText === 'string') {
    candidatesText = [partsOrText.trim()];
  }

  for (const raw of candidatesText) {
    if (!raw) continue;
    const stripped = raw
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();

    try {
      return JSON.parse(stripped);
    } catch {
      // Try extracting outermost {...} or [...]
      const firstBrace = stripped.indexOf('{');
      const lastBrace = stripped.lastIndexOf('}');
      const firstBracket = stripped.indexOf('[');
      const lastBracket = stripped.lastIndexOf(']');

      const trySubstrings: string[] = [];
      if (
        firstBracket !== -1 &&
        lastBracket > firstBracket &&
        (firstBrace === -1 || firstBracket < firstBrace)
      ) {
        trySubstrings.push(stripped.slice(firstBracket, lastBracket + 1));
      }
      if (firstBrace !== -1 && lastBrace > firstBrace) {
        trySubstrings.push(stripped.slice(firstBrace, lastBrace + 1));
      }
      if (firstBracket !== -1 && lastBracket > firstBracket) {
        trySubstrings.push(stripped.slice(firstBracket, lastBracket + 1));
      }

      for (const sub of trySubstrings) {
        try {
          return JSON.parse(sub);
        } catch {}
      }
    }
  }
  return null;
}

/**
 * 1~9홀 타수 배열/객체를 정제합니다.
 * - [h1..h9, 소계(>=18)] 처럼 10개 숫자가 들어온 경우 10번째 소계를 분리 구출하고 1~9홀만 정확히 보존합니다.
 * - 단일 홀 타수로 불가능한 숫자(>15, 소계 오유입)를 차단하여 개수·합계 왜곡을 방지합니다.
 */
export function parseHoleCollectionWithSubtotalRescue(rawMapOrArr: any): {
  holes: Record<number, number>;
  rescuedSubtotal?: number;
} {
  const cleanHoles: Record<number, number> = {};
  let rescuedSubtotal: number | undefined;

  if (Array.isArray(rawMapOrArr)) {
    const nums = rawMapOrArr.map((v) => Number(v) || 0);
    if (
      nums.length >= 10 &&
      nums.slice(0, 9).every((n) => n >= 1 && n <= 15) &&
      nums[9] >= 18
    ) {
      rescuedSubtotal = Math.round(nums[9]);
      nums.slice(0, 9).forEach((n, idx) => {
        cleanHoles[idx + 1] = Math.round(n);
      });
      return { holes: cleanHoles, rescuedSubtotal };
    }
    if (
      nums.length >= 10 &&
      nums[0] >= 18 &&
      nums.slice(1, 10).every((n) => n >= 1 && n <= 15)
    ) {
      rescuedSubtotal = Math.round(nums[0]);
      nums.slice(1, 10).forEach((n, idx) => {
        cleanHoles[idx + 1] = Math.round(n);
      });
      return { holes: cleanHoles, rescuedSubtotal };
    }

    nums.forEach((sVal, idx) => {
      if (idx < 9 && sVal >= 1 && sVal <= 15) {
        cleanHoles[idx + 1] = Math.round(sVal);
      } else if (idx === 9 && sVal >= 18 && !rescuedSubtotal) {
        rescuedSubtotal = Math.round(sVal);
      }
    });
    return { holes: cleanHoles, rescuedSubtotal };
  }

  if (rawMapOrArr && typeof rawMapOrArr === 'object') {
    Object.entries(rawMapOrArr).forEach(([hk, hv]) => {
      const cleanKey = String(hk).trim();
      const sVal = Number(hv);
      if (!Number.isFinite(sVal) || sVal <= 0) return;

      if (/소계|합계|계|sum|total|sub/i.test(cleanKey)) {
        if (sVal >= 18) rescuedSubtotal = Math.round(sVal);
        return;
      }

      const hNum = Number(cleanKey.replace(/\D/g, ''));
      if (hNum === 10 && sVal >= 18 && Object.keys(rawMapOrArr).length <= 11) {
        rescuedSubtotal = Math.round(sVal);
        return;
      }
      if (sVal > 15) {
        if (sVal >= 18 && !rescuedSubtotal) rescuedSubtotal = Math.round(sVal);
        return;
      }
      if (hNum >= 1 && hNum <= 9) {
        cleanHoles[hNum] = Math.round(sVal);
      } else if (hNum > 9) {
        const modH = ((hNum - 1) % 9) + 1;
        if (!cleanHoles[modH]) cleanHoles[modH] = Math.round(sVal);
      }
    });
  }

  return { holes: cleanHoles, rescuedSubtotal };
}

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
7. writingStyle: "TALLY_AND_ARABIC_PAIR" | "TALLY_ONLY" | "ARABIC"
8. players: 실제 참가 선수 목록
   - name: 선수 성명
   - courseScores: 코스별 1~9홀 길이 9 숫자 배열 (예: { "A": [3, 4, 3, 3, 4, 3, 4, 3, 3], "B": [4, 3, 4, 3, 3, 4, 3, 3, 4] })
   - courseTotals: 종이 카드 우측 '소계(계)' 칸에 실제로 적힌 코스별 9홀 소계 숫자 그대로 (예: { "A": 30, "B": 31 }. 공란이면 생략. 절대 홀 합계로 암산해 덮어쓰지 마세요!)
   - reportedTotal: 종이 카드 '합계/총타수' 칸에 실제로 적힌 숫자 그대로

반드시 JSON만 응답하세요 (한 사진에 2개 이상의 별도 조 스코어카드가 함께 찍힌 경우에만 { "groups": [ ... ] } 배열로 반환하고, 일반적인 1개 조 카드는 단일 JSON 객체로 반환하세요):
{
  "groupNumber": "1조",
  "courseName": "구미파크골프장",
  "date": "2026-12-08",
  "courses": ["A", "B"],
  "writingStyle": "ARABIC",
  "players": [
    {
      "name": "선수명",
      "courseScores": {
        "A": [3, 4, 3, 3, 4, 3, 4, 3, 3],
        "B": [4, 3, 4, 3, 3, 4, 3, 3, 4]
      },
      "courseTotals": { "A": 30, "B": 31 },
      "reportedTotal": 61
    }
  ]
}`;

// 검증된 고가동률 Vision 모델 체인 (비존재 모델 제거 + 타임아웃·재시도 지원)
const OCR_MODEL_CHAIN: Array<{
  model: string;
  thinkingBudget?: number;
  timeoutMs: number;
}> = [
  { model: 'gemini-2.5-flash', thinkingBudget: 0, timeoutMs: 22000 },
  { model: 'gemini-3-flash-preview', timeoutMs: 24000 },
  { model: 'gemini-2.0-flash', timeoutMs: 20000 },
  { model: 'gemini-flash-latest', timeoutMs: 20000 },
];

export function normalizeParsedScorecardGroups(
  parsedPayload: any,
  options: {
    defaultGroupNum: string;
    courseNameHint?: string;
    targetCourses?: string[];
    imgData?: string;
    indexOffset?: number;
  }
): ParsedScorecardGroup[] {
  if (!parsedPayload) return [];

  const rawGroupObjects: any[] = Array.isArray(parsedPayload)
    ? parsedPayload
    : Array.isArray(parsedPayload.groups)
    ? parsedPayload.groups
    : typeof parsedPayload === 'object'
    ? [parsedPayload]
    : [];

  const validGroups: ParsedScorecardGroup[] = [];

  rawGroupObjects.forEach((parsed, subIdx) => {
    if (!parsed || typeof parsed !== 'object') return;

    const rawCourses: string[] =
      Array.isArray(parsed.courses) && parsed.courses.length > 0
        ? parsed.courses
        : Array.isArray(options.targetCourses) && options.targetCourses.length > 0
        ? options.targetCourses
        : ['A', 'B'];
    const normalizedCourses: string[] = [];
    rawCourses.forEach((rc, ci) => {
      const code = normalizeCourseCode(rc, ci);
      if (!normalizedCourses.includes(code)) {
        normalizedCourses.push(code);
      } else {
        normalizedCourses.push(`ROW${ci + 1}`);
      }
    });

    const courseHolePars: Record<string, Record<number, number>> = {};
    if (parsed.courseHolePars && typeof parsed.courseHolePars === 'object') {
      Object.entries(parsed.courseHolePars).forEach(([rk, hmOrArr]: [string, any], ci) => {
        const code = normalizeCourseCode(rk, ci);
        const { holes: rawH } = parseHoleCollectionWithSubtotalRescue(hmOrArr);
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

    let unnamedSeq = 0;
    const players: ParsedScorecardPlayer[] = [];

    (Array.isArray(parsed.players) ? parsed.players : []).forEach((p: any, pIdx: number) => {
      if (!p || typeof p !== 'object') return;
      const rawName = String(p.name ?? '').trim();

      // 인쇄된 헤더/PAR/거리/합계 줄이 선수로 잘못 들어온 경우 제외 (PAR 줄이면 기준타수로 구출)
      if (isPrintedHeaderPseudoPlayer(rawName)) {
        if (/^(par|파|기준타수?|기준파)$/i.test(rawName.replace(/\s+/g, '')) && p.courseScores && typeof p.courseScores === 'object') {
          Object.entries(p.courseScores).forEach(([rk, hmOrArr]: [string, any], ci) => {
            const code = normalizeCourseCode(rk, ci);
            if (courseHolePars[code]) return;
            const { holes: rawH } = parseHoleCollectionWithSubtotalRescue(hmOrArr);
            const vals = Object.values(rawH);
            if (vals.length >= 6 && vals.every((v) => v >= 3 && v <= 5)) {
              courseHolePars[code] = rawH;
            }
          });
        }
        return;
      }

      const courseScores: Record<string, Record<number, number>> = {};
      const courseTotals: Record<string, number> = {};
      const rescuedPaperSubs: Record<string, number> = {};

      if (p.courseScores && typeof p.courseScores === 'object') {
        Object.entries(p.courseScores).forEach(([rawKey, holeMapOrArr]: [string, any], ci) => {
          const code = normalizeCourseCode(rawKey, ci);
          if (!normalizedCourses.includes(code)) {
            normalizedCourses.push(code);
          }
          const { holes: cleanHoles, rescuedSubtotal } = parseHoleCollectionWithSubtotalRescue(holeMapOrArr);
          if (Object.keys(cleanHoles).length > 0) {
            courseScores[code] = cleanHoles;
            courseTotals[code] = Object.values(cleanHoles).reduce((a, b) => a + b, 0);
          }
          if (rescuedSubtotal && rescuedSubtotal >= 18) {
            rescuedPaperSubs[code] = rescuedSubtotal;
          }
        });
      }

      if (Object.keys(courseScores).length === 0 && p.scores && typeof p.scores === 'object') {
        const flatScores: Record<number, number> = {};
        let maxH = 0;
        Object.entries(p.scores).forEach(([k, v]) => {
          const h = Number(k);
          const s = Number(v);
          if (!Number.isNaN(h) && !Number.isNaN(s) && h > 0 && s >= 1 && s <= 15) {
            flatScores[h] = Math.round(s);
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

      const paperCourseTotals: Record<string, number> = { ...rescuedPaperSubs };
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

      const seqScores: Record<number, number> = {};
      normalizedCourses.forEach((code, ci) => {
        const cMap = courseScores[code] || {};
        for (let h = 1; h <= 9; h++) {
          if (cMap[h] > 0) {
            seqScores[ci * 9 + h] = cMap[h];
          }
        }
      });

      const holeCount = Object.keys(seqScores).length;
      const calcTotal =
        holeCount > 0
          ? Object.values(seqScores).reduce((sum, s) => sum + s, 0)
          : Object.values(courseTotals).reduce((sum, s) => sum + s, 0);
      const writtenSubSum =
        Object.keys(paperCourseTotals).length === normalizedCourses.length &&
        normalizedCourses.length > 0
          ? normalizedCourses.reduce((sum, c) => sum + (paperCourseTotals[c] || 0), 0)
          : 0;
      const explicitRep = Number(p.reportedTotal) || 0;
      const repTotal = explicitRep || writtenSubSum || calcTotal;

      // 빈 줄(유령 선수) 제외 vs 이름만 흐리고 점수가 적힌 실제 선수 보존 (인원 수 오체크 방지!)
      const hasRealScoreEvidence = holeCount >= 3 || explicitRep >= 18 || Object.keys(paperCourseTotals).length > 0;
      if (!rawName && !hasRealScoreEvidence) {
        return;
      }
      if (rawName && holeCount === 0 && explicitRep <= 0 && calcTotal <= 0) {
        return;
      }

      const finalName = rawName || `선수${pIdx + 1}(이름확인${++unnamedSeq > 1 ? unnamedSeq : ''})`;
      const hasCourseDiff = Object.entries(paperCourseTotals).some(
        ([cKey, pSub]) => pSub > 0 && courseTotals[cKey] > 0 && courseTotals[cKey] !== pSub
      );

      players.push({
        name: finalName,
        gender: p.gender === 'F' ? 'F' : undefined,
        scores: seqScores,
        courseScores: Object.keys(courseScores).length > 0 ? courseScores : undefined,
        courseTotals: Object.keys(courseTotals).length > 0 ? courseTotals : undefined,
        paperCourseTotals: Object.keys(paperCourseTotals).length > 0 ? paperCourseTotals : undefined,
        reportedTotal: repTotal,
        calculatedTotal: calcTotal,
        isMathValid: calcTotal === repTotal && !hasCourseDiff,
        mathDiff: calcTotal - repTotal,
      });
    });

    if (players.length === 0) return;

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

    const populatedCourses = normalizedCourses.filter((code) =>
      players.some(
        (pl) =>
          (pl.courseScores?.[code] && Object.keys(pl.courseScores[code]).length > 0) ||
          (pl.courseTotals?.[code] || 0) > 0
      )
    );
    const effectiveCourses = populatedCourses.length > 0 ? populatedCourses : normalizedCourses;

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

    const fallbackLabel =
      rawGroupObjects.length > 1
        ? `${(options.indexOffset ?? 0) + subIdx + 1}조`
        : options.defaultGroupNum;
    const rawGroupLabel = String(parsed.groupNumber || fallbackLabel).trim();
    const numGroupMatch = rawGroupLabel.match(/(\d+)\s*조/);
    const cleanGroupLabel = numGroupMatch ? `${numGroupMatch[1]}조` : rawGroupLabel || fallbackLabel;

    validGroups.push({
      groupId: `group_${Date.now()}_${options.indexOffset ?? 0}_${subIdx}`,
      groupNumber: cleanGroupLabel,
      courseName: parsed.courseName || options.courseNameHint || '파크골프장',
      date: parsed.date || new Date().toISOString().split('T')[0],
      courses: effectiveCourses,
      holePars: Object.keys(holePars).length > 0 ? holePars : undefined,
      courseHolePars: Object.keys(courseHolePars).length > 0 ? courseHolePars : undefined,
      writingStyle,
      rawSheetRowLabels: [...effectiveCourses],
      ocrPatternNote: parsed.ocrPatternNote ? String(parsed.ocrPatternNote).trim() : undefined,
      imageUrl: options.imgData,
      players: finalPlayers,
    });
  });

  return validGroups;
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
      temperature: 0.1,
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
      // thinkingConfig 미지원 모델(400)일 경우 thinkingConfig 제거 후 즉시 재호출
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
      }

      // 429(Rate Limit) 또는 503/500 일시 과부하만 짧은 백오프 후 동일 모델 1회 재시도, 404 등은 즉시 다음 모델로 전환
      if (res.status === 429 || res.status === 503 || res.status === 500 || res.status === 0) {
        if (retry === 0) {
          await new Promise((r) => setTimeout(r, 650 + params.indexOffset * 200));
          continue;
        }
      }
      break;
    }
  }
  return [];
}

export async function POST(req: Request) {
  try {
    const { images, clubMemberNames, strictMode, targetCourses, courseNameHint } = await req.json();

    if (!images || !Array.isArray(images) || images.length === 0) {
      return NextResponse.json({ error: '최소 1장 이상의 종이 스코어카드 이미지가 필요합니다.' }, { status: 400 });
    }

    const memberHintText =
      Array.isArray(clubMemberNames) && clubMemberNames.length > 0
        ? `\n[참고 - 클럽 회원 명단 (유사 손글씨 판독 시 참고하되, 명단에 없는 이름은 적힌 그대로 판독)]: ${clubMemberNames.slice(0, 80).join(', ')}`
        : '';

    const courseHintText =
      Array.isArray(targetCourses) && targetCourses.length > 0
        ? `\n[참고 - 구장: ${courseNameHint || '미지정'}, 시합 채점 대상: ${targetCourses.join(', ')}코스(${targetCourses.length}개 · ${targetCourses.length * 9}홀). 빈 줄 및 인쇄 헤더(PAR/거리/합계)는 제외하고, 실제 점수가 적힌 선수의 1~9홀(정확히 9개 홀) 타수와 우측 소계를 분리 추출하세요!]`
        : '';

    const promptText = `이 종이 스코어카드를 판독하여 조 번호, 구장명, 기록된 모든 코스 기호(A~I), 실제 참가 선수 전원의 각 코스 1~9홀 타수(정확히 9개 숫자 배열)와 우측 소계(courseTotals), 총타수를 정확히 추출해 주세요.${memberHintText}${courseHintText}`;

    // 서버 내부에서도 동시 호출 수를 최대 2장씩 스태거링하여 Gemini 순간 Rate Limit(429) 충돌 방지
    const perImageOutcomes: Array<{ groups: ParsedScorecardGroup[]; failed: boolean; imageIndex: number }> = [];
    const CONCURRENCY = 2;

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
