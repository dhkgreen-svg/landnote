export interface VoicePlayerRef {
  id: string;
  name: string;
}

export type VoiceCommandResult =
  | { type: 'START_SCORE_ENTRY' }
  | { type: 'SET_PAR'; par: 3 | 4 | 5 }
  | { type: 'CONFIRM_START' }
  | { type: 'NEXT_HOLE' }
  | { type: 'FINISH_ROUND' }
  | { type: 'RETRY_PLAYER' }
  | { type: 'STOP_VOICE' }
  | {
      type: 'NAMED_SCORES';
      entries: Array<{ playerId: string; playerName: string; strokes: number; hasOb: boolean }>;
    }
  | { type: 'SINGLE_SCORE'; strokes: number; hasOb: boolean }
  | { type: 'OB_ONLY' }
  | { type: 'UNKNOWN'; raw: string };

const KOREAN_WORD_NUMBERS: Array<[RegExp, number]> = [
  [/열\s*(?:타|점|개)?/g, 10],
  [/아홉\s*(?:타|점|개)?/g, 9],
  [/여덟\s*(?:타|점|개)?/g, 8],
  [/일곱\s*(?:타|점|개)?/g, 7],
  [/여섯\s*(?:타|점|개)?/g, 6],
  [/다섯\s*(?:타|점|개)?/g, 5],
  [/(?:네\s*타|네타|내\s*타|내타|네다|내다|넷|너이|넉)/g, 4],
  [/(?:세\s*타|세타|새\s*타|새타|서\s*타|서타|셋|서이|석)/g, 3],
  [/(?:두\s*타|두타|둘|두이)/g, 2],
  [/(?:한\s*타|한타|안타|하나)/g, 1],
  [/십\s*(?:타|점)?/g, 10],
  [/구\s*(?:타|점)/g, 9],
  [/팔\s*(?:타|점)/g, 8],
  [/칠\s*(?:타|점)/g, 7],
  [/육\s*(?:타|점)/g, 6],
  [/오\s*(?:타|점)/g, 5],
  [/사\s*(?:타|점)/g, 4],
  [/삼\s*(?:타|점)/g, 3],
  [/이\s*(?:타|점)/g, 2],
  [/일\s*(?:타|점)/g, 1],
];

const STANDALONE_SINO_NUMBERS: Record<string, number> = {
  일: 1,
  이: 2,
  삼: 3,
  사: 4,
  오: 5,
  육: 6,
  칠: 7,
  팔: 8,
  구: 9,
  십: 10,
};

/**
 * 문장 조각에서 실제 타수(1~15)를 숫자 우선으로 추출한다.
 * 파크골프 현장 기준: 버디·보기 등은 참고사항이며 실제 타수 숫자가 최우선.
 */
export function extractStrokeNumber(
  fragment: string,
  currentPar: number,
  allowStandaloneSino = false
): number | null {
  const clean = fragment.trim();
  if (!clean) return null;

  // 1. 아라비아 숫자 우선 ("3타", "4", "5점" 등)
  const digitMatch = clean.match(/\b(1[0-5]|[1-9])\b|\b(1[0-5]|[1-9])\s*(?:타|점|개)/);
  if (digitMatch) {
    const val = Number(digitMatch[1] || digitMatch[2]);
    if (val >= 1 && val <= 15) return val;
  }
  // 공백 없는 한글+숫자 ("3타", "4타")
  const attachedDigit = clean.match(/(1[0-5]|[1-9])\s*(?:타|점|개)?/);
  if (attachedDigit) {
    const val = Number(attachedDigit[1]);
    if (val >= 1 && val <= 15) return val;
  }

  // 2. 한국어 구어체 숫자 ("네 타", "세 타", "다섯", "둘" 등)
  for (const [pattern, num] of KOREAN_WORD_NUMBERS) {
    pattern.lastIndex = 0;
    if (pattern.test(clean)) {
      return num;
    }
  }

  // 2-2. 타수 입력 대기 중 한 글자 숫자 ("삼", "사", "오" 등)
  if (allowStandaloneSino && STANDALONE_SINO_NUMBERS[clean] !== undefined) {
    return STANDALONE_SINO_NUMBERS[clean];
  }

  // 3. 골프 용어 보조 매핑 (숫자 없이 용어만 말한 경우)
  if (/홀인원/.test(clean)) return 1;
  if (/알바트로스/.test(clean)) return Math.max(1, currentPar - 3);
  if (/이글|イーグル/.test(clean)) return Math.max(1, currentPar - 2);
  if (/버디|バーディ/.test(clean)) return Math.max(1, currentPar - 1);
  if (/더블\s*보기|더블|ダブルボギー|ダボ/.test(clean)) return currentPar + 2;
  if (/트리플\s*보기|트리플|トリプルボギー/.test(clean)) return currentPar + 3;
  if (/보기|ボギー/.test(clean)) return currentPar + 1;
  if (/양파|더블\s*파/.test(clean)) return currentPar * 2;
  if (/(?:^|\s)(?:파|パー)(?:\s|$|요|야|입니다|です)/.test(clean)) return currentPar;

  return null;
}

/**
 * 한국어 음성 인식 텍스트를 파키 앱 라운드 제어 명령 또는 스코어로 변환한다.
 */
export function parseKoreanVoiceScoreCommand(
  rawTranscript: string,
  players: VoicePlayerRef[],
  currentPar: number,
  expectingStroke = false
): VoiceCommandResult {
  const text = rawTranscript.replace(/\s+/g, ' ').trim();
  if (!text) return { type: 'UNKNOWN', raw: rawTranscript };

  // 1. 음성 모드 종료
  if (/음성\s*끄기|마이크\s*끄기|장갑\s*모드\s*끄/.test(text)) {
    return { type: 'STOP_VOICE' };
  }

  // 1-2. 타수 입력 시작 ("입력", "타수 입력", "다수 입력", "인력", "임력", "일력", "기록")
  if (
    /(?:타수|다수|다소|타스|타소|파수|가수|하수|스코어)?\s*(?:입력|입역|임력|인력|일력|이력)/.test(text) ||
    /^(?:기록|시작|타수|다수)$/.test(text)
  ) {
    return { type: 'START_SCORE_ENTRY' };
  }

  // 2. Par 변경 ("파5야", "파 4로", "파쓰리", "파포", "파파이브")
  if (/파\s*(?:5|오|파이브)/.test(text)) {
    return { type: 'SET_PAR', par: 5 };
  }
  if (/파\s*(?:4|사|포)/.test(text)) {
    return { type: 'SET_PAR', par: 4 };
  }
  if (/파\s*(?:3|삼|쓰리|스리)/.test(text)) {
    return { type: 'SET_PAR', par: 3 };
  }

  // 3. 경기 종료
  if (/경기\s*종료|라운드\s*종료|시합\s*종료|게임\s*끝/.test(text)) {
    return { type: 'FINISH_ROUND' };
  }

  // 4. 다음 홀 이동 / 저장 확정
  if (/다음\s*홀|다음으로|홀\s*이동|저장\s*(?:해|하고|완료)|확정/.test(text)) {
    return { type: 'NEXT_HOLE' };
  }

  // 5. 수정 / 다시
  if (/^(?:수정|다시|정정|취소|잘못)/.test(text) || /다시\s*부를|수정할/.test(text)) {
    return { type: 'RETRY_PLAYER' };
  }

  // 6. 티샷 시작 / 확인 ("맞아", "응", "네", "확인", "화긴", "오케이")
  if (
    /티샷\s*시작|출발|넘어가/.test(text) ||
    /^(?:응|어|네|예|확인|화긴|화인|확연|맞아|맞아요|맞습니다|좋아|오케이|OK|はい|うん|確認|オッケー|いいよ|よろしい)$/i.test(text)
  ) {
    return { type: 'CONFIRM_START' };
  }

  const hasOb = /오비|OB|아웃오브바운즈|벌타/i.test(text);

  // 7. 선수 이름 + 타수 매칭 ("김대희 4 오송 5" 또는 "대희 네 타")
  const matchedEntries: Array<{
    playerId: string;
    playerName: string;
    strokes: number;
    hasOb: boolean;
  }> = [];

  // 이름 위치 기준으로 문장을 분할하여 각 선수 뒤 숫자 추출
  const hits: Array<{ player: VoicePlayerRef; index: number; matchedLen: number }> = [];
  for (const p of players) {
    const cleanName = p.name.replace(/\s+/g, '');
    if (!cleanName) continue;
    const shortName = cleanName.length >= 3 ? cleanName.slice(1) : cleanName;
    const fullIdx = text.indexOf(cleanName);
    if (fullIdx !== -1) {
      hits.push({ player: p, index: fullIdx, matchedLen: cleanName.length });
    } else if (shortName.length >= 2) {
      const shortIdx = text.indexOf(shortName);
      if (shortIdx !== -1) {
        hits.push({ player: p, index: shortIdx, matchedLen: shortName.length });
      }
    }
  }

  if (hits.length > 0) {
    hits.sort((a, b) => a.index - b.index);
    for (let i = 0; i < hits.length; i++) {
      const start = hits[i].index + hits[i].matchedLen;
      const end = i + 1 < hits.length ? hits[i + 1].index : text.length;
      const slice = text.slice(start, end);
      const strokes = extractStrokeNumber(slice, currentPar);
      if (strokes !== null) {
        matchedEntries.push({
          playerId: hits[i].player.id,
          playerName: hits[i].player.name,
          strokes,
          hasOb: /오비|OB|벌타/i.test(slice) || (hits.length === 1 && hasOb),
        });
      }
    }
    if (matchedEntries.length > 0) {
      return { type: 'NAMED_SCORES', entries: matchedEntries };
    }
  }

  // 8. 단일 타수 ("네 타", "3타", "오비 포함 5타", 타수 대기 중 "사")
  const singleStrokes = extractStrokeNumber(text, currentPar, expectingStroke);
  if (singleStrokes !== null) {
    return { type: 'SINGLE_SCORE', strokes: singleStrokes, hasOb };
  }

  if (hasOb) {
    return { type: 'OB_ONLY' };
  }

  return { type: 'UNKNOWN', raw: rawTranscript };
}

/**
 * SpeechRecognition 상위 N개 후보(maxAlternatives) 중 가장 정확히 해석되는 명령을 선택한다.
 */
export function pickBestVoiceCommand(
  alternatives: string[],
  players: VoicePlayerRef[],
  currentPar: number,
  expectingStroke = false
): { transcript: string; command: VoiceCommandResult } {
  for (const alt of alternatives) {
    const clean = alt.trim();
    if (!clean) continue;
    const cmd = parseKoreanVoiceScoreCommand(clean, players, currentPar, expectingStroke);
    if (cmd.type !== 'UNKNOWN') {
      return { transcript: clean, command: cmd };
    }
  }
  const first = alternatives[0]?.trim() || '';
  return { transcript: first, command: { type: 'UNKNOWN', raw: first } };
}
