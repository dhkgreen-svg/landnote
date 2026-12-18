import { HostTournamentEntry, HostTournamentRecord } from '@/types/host';

export interface ParsedHostExcelResult {
  entries: HostTournamentEntry[];
  detectedColumns: string[];
  skippedRows: number;
  warnings: string[];
}

type ColumnRole =
  | 'rank'
  | 'name'
  | 'division'
  | 'gender'
  | 'club'
  | 'group'
  | 'total'
  | 'hio'
  | 'courseA'
  | 'courseB'
  | 'courseC'
  | 'courseD';

function splitCsvLine(line: string, delimiter: string): string[] {
  if (delimiter === '\t') {
    return line.split('\t').map((c) => c.trim());
  }
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function detectDelimiter(lines: string[]): string {
  const sample = lines.slice(0, 5).join('\n');
  const tabCount = (sample.match(/\t/g) || []).length;
  const commaCount = (sample.match(/,/g) || []).length;
  return tabCount >= commaCount && tabCount > 0 ? '\t' : ',';
}

function classifyHeaderCell(raw: string): ColumnRole | null {
  const h = raw.replace(/\s+/g, '').toLowerCase();
  if (!h) return null;
  if (/^(순위|등수|석차|rank|ranking|no\.?)$/.test(h)) return 'rank';
  if (/(이름|성명|선수명|참가자|성함|player|name)/.test(h)) return 'name';
  if (/(부문|부별|참가부|division|category|그룹명)/.test(h)) return 'division';
  if (/(성별|남여|남\/여|gender|sex)/.test(h)) return 'gender';
  if (/(소속|클럽|지역|단체|지부|협회|club|team|region)/.test(h)) return 'club';
  if (/^(조|조편성|조번|group|grp)$/.test(h)) return 'group';
  if (/(총타수|합계|총점|총스코어|최종타수|타수|점수|스코어|score|total)/.test(h)) return 'total';
  if (/(홀인원|hio|holeinone)/.test(h)) return 'hio';
  if (/^(a|a코스|a홀)$/.test(h)) return 'courseA';
  if (/^(b|b코스|b홀)$/.test(h)) return 'courseB';
  if (/^(c|c코스|c홀)$/.test(h)) return 'courseC';
  if (/^(d|d코스|d홀)$/.test(h)) return 'courseD';
  return null;
}

function parseGenderValue(raw?: string): 'M' | 'F' | undefined {
  const clean = String(raw || '').trim().toUpperCase();
  if (!clean) return undefined;
  if (clean.includes('여') || clean === 'F' || clean === 'FEMALE' || clean === 'W') return 'F';
  if (clean.includes('남') || clean === 'M' || clean === 'MALE') return 'M';
  return undefined;
}

function parseIntSafe(raw?: string): number {
  const cleaned = String(raw || '').replace(/[^\d.-]/g, '');
  const n = parseInt(cleaned, 10);
  return Number.isFinite(n) ? n : 0;
}

export function buildEntriesFromRows(rows: string[][]): ParsedHostExcelResult {
  const warnings: string[] = [];
  const nonEmptyRows = rows
    .map((r) => r.map((c) => String(c ?? '').trim()))
    .filter((r) => r.some((c) => c.length > 0));

  if (nonEmptyRows.length === 0) {
    return { entries: [], detectedColumns: [], skippedRows: 0, warnings: ['입력된 데이터가 없습니다.'] };
  }

  let headerIdx = -1;
  const colMap: Partial<Record<ColumnRole, number>> = {};

  for (let rIdx = 0; rIdx < Math.min(5, nonEmptyRows.length); rIdx++) {
    const row = nonEmptyRows[rIdx];
    const tempMap: Partial<Record<ColumnRole, number>> = {};
    let hits = 0;
    row.forEach((cell, cIdx) => {
      const role = classifyHeaderCell(cell);
      if (role && tempMap[role] === undefined) {
        tempMap[role] = cIdx;
        hits++;
      }
    });
    if (hits >= 2 || (tempMap.name !== undefined && hits >= 1)) {
      headerIdx = rIdx;
      Object.assign(colMap, tempMap);
      break;
    }
  }

  // 헤더 행이 없는 단순 붙여넣기 대응: [순위?, 성명, 부문?, 소속?, 점수] 추론
  if (headerIdx === -1) {
    const first = nonEmptyRows[0];
    if (first.length === 2) {
      const firstIsNum = /^\d+$/.test(first[0]);
      colMap.name = firstIsNum ? 1 : 0;
      colMap.total = firstIsNum ? 0 : 1;
    } else if (first.length === 3) {
      const firstIsNum = /^\d+$/.test(first[0]);
      if (firstIsNum) {
        colMap.rank = 0;
        colMap.name = 1;
        colMap.total = 2;
      } else {
        colMap.name = 0;
        colMap.club = 1;
        colMap.total = 2;
      }
    } else if (first.length >= 4) {
      colMap.rank = /^\d+$/.test(first[0]) ? 0 : undefined;
      colMap.name = colMap.rank !== undefined ? 1 : 0;
      colMap.club = colMap.name + 1;
      colMap.total = first.length - 1;
    } else {
      return {
        entries: [],
        detectedColumns: [],
        skippedRows: nonEmptyRows.length,
        warnings: ['최소 2개 열(성명, 점수)이 필요합니다.'],
      };
    }
  }

  const startIdx = headerIdx >= 0 ? headerIdx + 1 : 0;
  const parsed: HostTournamentEntry[] = [];
  let skippedRows = 0;

  for (let i = startIdx; i < nonEmptyRows.length && parsed.length < 6000; i++) {
    const row = nonEmptyRows[i];
    const nameRaw = colMap.name !== undefined ? row[colMap.name] || '' : '';
    const playerName = nameRaw.trim();
    if (!playerName || /^(이름|성명|선수명|합계|평균|총계)$/.test(playerName)) {
      skippedRows++;
      continue;
    }

    const courseScores: Record<string, number> = {};
    if (colMap.courseA !== undefined) {
      const v = parseIntSafe(row[colMap.courseA]);
      if (v > 0) courseScores.A = v;
    }
    if (colMap.courseB !== undefined) {
      const v = parseIntSafe(row[colMap.courseB]);
      if (v > 0) courseScores.B = v;
    }
    if (colMap.courseC !== undefined) {
      const v = parseIntSafe(row[colMap.courseC]);
      if (v > 0) courseScores.C = v;
    }
    if (colMap.courseD !== undefined) {
      const v = parseIntSafe(row[colMap.courseD]);
      if (v > 0) courseScores.D = v;
    }

    const courseSum = Object.values(courseScores).reduce((acc, s) => acc + s, 0);
    let totalScore = colMap.total !== undefined ? parseIntSafe(row[colMap.total]) : 0;
    if (totalScore <= 0 && courseSum > 0) {
      totalScore = courseSum;
    }
    if (totalScore <= 0) {
      // 숫자 열 중 마지막 10~300 사이 값 자동 탐색
      for (let c = row.length - 1; c >= 0; c--) {
        if (c === colMap.rank || c === colMap.group) continue;
        const candidate = parseIntSafe(row[c]);
        if (candidate >= 15 && candidate <= 400) {
          totalScore = candidate;
          break;
        }
      }
    }
    if (totalScore <= 0) {
      skippedRows++;
      continue;
    }

    const rawRank = colMap.rank !== undefined ? parseIntSafe(row[colMap.rank]) : 0;
    const division = colMap.division !== undefined ? row[colMap.division] || '' : '';
    const gender = parseGenderValue(colMap.gender !== undefined ? row[colMap.gender] : division);
    const clubOrRegion = colMap.club !== undefined ? row[colMap.club] || '' : '';
    const groupNumber = colMap.group !== undefined ? row[colMap.group] || '' : '';
    const holeInOneCount = colMap.hio !== undefined ? Math.max(0, parseIntSafe(row[colMap.hio])) : 0;

    parsed.push({
      id: `he_${i}_${playerName}`,
      rank: rawRank > 0 ? rawRank : 0,
      playerName,
      ...(division ? { division } : {}),
      ...(gender ? { gender } : {}),
      ...(clubOrRegion ? { clubOrRegion } : {}),
      ...(groupNumber ? { groupNumber } : {}),
      ...(Object.keys(courseScores).length > 0 ? { courseScores } : {}),
      totalScore,
      ...(holeInOneCount > 0 ? { holeInOneCount } : {}),
    });
  }

  // 정렬: 모든 행에 명시적 순위가 없으면 totalScore 오름차순 자동 순위 부여
  const allHaveRank = parsed.length > 0 && parsed.every((e) => e.rank > 0);
  if (allHaveRank) {
    parsed.sort((a, b) => a.rank - b.rank || a.totalScore - b.totalScore);
  } else {
    parsed.sort((a, b) => a.totalScore - b.totalScore || a.playerName.localeCompare(b.playerName, 'ko'));
    let curRank = 1;
    parsed.forEach((entry, idx) => {
      if (idx > 0 && entry.totalScore > parsed[idx - 1].totalScore) {
        curRank = idx + 1;
      }
      entry.rank = curRank;
    });
  }

  if (skippedRows > 0) {
    warnings.push(`이름 또는 유효 타수가 없는 ${skippedRows}행은 자동 제외되었습니다.`);
  }

  return {
    entries: parsed,
    detectedColumns: Object.keys(colMap),
    skippedRows,
    warnings,
  };
}

export function parseHostTournamentPastedText(rawText: string): ParsedHostExcelResult {
  const cleanText = String(rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = cleanText.split('\n').filter((l) => l.trim().length > 0);
  if (lines.length === 0) {
    return { entries: [], detectedColumns: [], skippedRows: 0, warnings: ['붙여넣은 내용이 비어 있습니다.'] };
  }
  const delimiter = detectDelimiter(lines);
  const rows = lines.map((line) => splitCsvLine(line, delimiter));
  return buildEntriesFromRows(rows);
}

// =========================================================================
// ZERO-DEPENDENCY IN-BROWSER XLSX (ZIP + XML) PARSER
// =========================================================================
async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('이 브라우저는 .xlsx 직접 해제를 지원하지 않습니다. CSV 저장 또는 엑셀 복사·붙여넣기를 이용해 주세요.');
  }
  const copy = new Uint8Array(compressed.byteLength);
  copy.set(compressed);
  const ds = new DecompressionStream('deflate-raw');
  const stream = new Blob([copy.buffer]).stream().pipeThrough(ds);
  const ab = await new Response(stream).arrayBuffer();
  return new Uint8Array(ab);
}

async function extractZipEntries(buffer: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const entries = new Map<string, Uint8Array>();

  // Find End of Central Directory (0x06054b50) from end
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65558); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('유효한 .xlsx(ZIP) 파일 형식이 아닙니다.');
  }

  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const decoder = new TextDecoder('utf-8');

  let ptr = cdOffset;
  for (let idx = 0; idx < totalEntries && ptr + 46 <= bytes.length; idx++) {
    if (view.getUint32(ptr, true) !== 0x02014b50) break;
    const method = view.getUint16(ptr + 10, true);
    const compSize = view.getUint32(ptr + 20, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const localHeaderOffset = view.getUint32(ptr + 42, true);
    const fileName = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));

    ptr += 46 + nameLen + extraLen + commentLen;

    if (
      fileName === 'xl/sharedStrings.xml' ||
      /^xl\/worksheets\/sheet\d+\.xml$/i.test(fileName)
    ) {
      const lhNameLen = view.getUint16(localHeaderOffset + 26, true);
      const lhExtraLen = view.getUint16(localHeaderOffset + 28, true);
      const dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen;
      const slice = bytes.subarray(dataStart, dataStart + compSize);
      const rawContent = method === 8 ? await inflateRawBytes(slice) : slice;
      entries.set(fileName, rawContent);
    }
  }
  return entries;
}

function columnLettersToIndex(letters: string): number {
  let num = 0;
  for (let i = 0; i < letters.length; i++) {
    num = num * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, num - 1);
}

function parseXlsxXmlRows(zipEntries: Map<string, Uint8Array>): string[][] {
  const decoder = new TextDecoder('utf-8');
  const domParser = new DOMParser();

  const sharedStrings: string[] = [];
  const sstBytes = zipEntries.get('xl/sharedStrings.xml');
  if (sstBytes) {
    const xmlDoc = domParser.parseFromString(decoder.decode(sstBytes), 'application/xml');
    const siNodes = xmlDoc.getElementsByTagName('si');
    for (let i = 0; i < siNodes.length; i++) {
      const tNodes = siNodes[i].getElementsByTagName('t');
      let text = '';
      for (let j = 0; j < tNodes.length; j++) {
        text += tNodes[j].textContent || '';
      }
      sharedStrings.push(text.trim());
    }
  }

  const sheetKey =
    zipEntries.has('xl/worksheets/sheet1.xml')
      ? 'xl/worksheets/sheet1.xml'
      : Array.from(zipEntries.keys()).find((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k));

  if (!sheetKey) {
    throw new Error('엑셀 워크시트(sheet1)를 찾을 수 없습니다.');
  }

  const sheetDoc = domParser.parseFromString(
    decoder.decode(zipEntries.get(sheetKey)!),
    'application/xml'
  );
  const rowNodes = sheetDoc.getElementsByTagName('row');
  const rows: string[][] = [];

  for (let r = 0; r < rowNodes.length; r++) {
    const cellNodes = rowNodes[r].getElementsByTagName('c');
    const rowArr: string[] = [];
    for (let c = 0; c < cellNodes.length; c++) {
      const cell = cellNodes[c];
      const ref = cell.getAttribute('r') || '';
      const colMatch = ref.match(/^([A-Z]+)/i);
      const colIdx = colMatch ? columnLettersToIndex(colMatch[1].toUpperCase()) : c;
      const cellType = cell.getAttribute('t') || '';

      let val = '';
      if (cellType === 'inlineStr') {
        val = cell.textContent || '';
      } else {
        const vNode = cell.getElementsByTagName('v')[0];
        const rawV = vNode?.textContent || '';
        if (cellType === 's') {
          const sIdx = parseInt(rawV, 10);
          val = Number.isFinite(sIdx) && sharedStrings[sIdx] !== undefined ? sharedStrings[sIdx] : rawV;
        } else {
          val = rawV;
        }
      }
      while (rowArr.length <= colIdx) rowArr.push('');
      rowArr[colIdx] = val.trim();
    }
    if (rowArr.some((x) => x.length > 0)) {
      rows.push(rowArr);
    }
  }
  return rows;
}

export async function parseHostTournamentFile(file: File): Promise<ParsedHostExcelResult> {
  const nameLower = file.name.toLowerCase();
  if (nameLower.endsWith('.xlsx')) {
    const ab = await file.arrayBuffer();
    const entries = await extractZipEntries(ab);
    const rows = parseXlsxXmlRows(entries);
    return buildEntriesFromRows(rows);
  }

  if (nameLower.endsWith('.xls')) {
    throw new Error('구버전 .xls 파일은 엑셀에서 [.xlsx] 또는 [CSV]로 저장하거나 표를 복사해 아래 입력칸에 붙여넣어 주세요.');
  }

  const ab = await file.arrayBuffer();
  let text = new TextDecoder('utf-8').decode(ab);
  if (text.includes('\uFFFD')) {
    try {
      text = new TextDecoder('euc-kr').decode(ab);
    } catch {
      // keep utf-8 fallback
    }
  }
  return parseHostTournamentPastedText(text);
}

export function exportHostEntriesToExcelCsv(tournament: HostTournamentRecord): void {
  if (typeof window === 'undefined') return;
  const header = ['순위', '이름', '부문', '성별', '소속/클럽', '조', '총타수', '홀인원'];
  const lines = [header.join(',')];
  const escapeCsv = (v: string | number | undefined) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  (tournament.entries || []).forEach((e) => {
    lines.push(
      [
        e.rank,
        escapeCsv(e.playerName),
        escapeCsv(e.division || ''),
        e.gender === 'F' ? '여' : e.gender === 'M' ? '남' : '',
        escapeCsv(e.clubOrRegion || ''),
        escapeCsv(e.groupNumber || ''),
        e.totalScore,
        e.holeInOneCount || 0,
      ].join(',')
    );
  });
  const bom = '\uFEFF';
  const blob = new Blob([bom + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${tournament.editionLabel || '대회'}_${tournament.title || '순위표'}.csv`.replace(/\s+/g, '_');
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadSampleHostExcelCsv(): void {
  if (typeof window === 'undefined') return;
  const sample = [
    '순위,이름,부문,성별,소속,조,A코스,B코스,총타수,홀인원',
    '1,김철수,남자 일반부,남,구미클럽,1조,28,29,57,1',
    '2,박영희,여자 시니어부,여,해평클럽,2조,29,29,58,0',
    '3,이민호,남자 시니어부,남,대구동호회,1조,30,29,59,0',
    '4,정수진,여자 일반부,여,선산클럽,3조,30,30,60,0',
  ].join('\n');
  const blob = new Blob(['\uFEFF' + sample], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = '파키_주최자_대회성적_업로드양식.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
