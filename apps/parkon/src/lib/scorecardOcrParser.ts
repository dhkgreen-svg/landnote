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
