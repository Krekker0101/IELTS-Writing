import JSZip from 'jszip';
import type {
  ToeflImportReport,
  ToeflImportValidationError,
  ToeflWordRecord,
  WordDifficulty,
  WordPartOfSpeech,
} from '../src/types/toefl.ts';
import { TOEFL_REGIONS } from './toeflData/index.ts';

const VALID_POS = new Set<WordPartOfSpeech>([
  'noun',
  'verb',
  'adjective',
  'adverb',
  'preposition',
  'conjunction',
]);

function parseListField(val: unknown): string[] {
  if (Array.isArray(val)) {
    return val.map((item) => String(item ?? '').trim()).filter(Boolean);
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.map((item) => String(item ?? '').trim()).filter(Boolean);
        }
      } catch {
        // Fallback to delimiter split
      }
    }
    return trimmed
      .split(/\||;/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function validateNormalizedRows(rows: Array<Record<string, unknown>>): {
  records: ToeflWordRecord[];
  errors: ToeflImportValidationError[];
} {
  const errors: ToeflImportValidationError[] = [];
  const records: ToeflWordRecord[] = [];
  const seenIds = new Set<string>();
  const seenWords = new Set<string>();

  if (rows.length === 0) {
    errors.push({
      row: 0,
      field: 'file',
      message: 'Файл не содержит записей словаря.',
    });
    return { records, errors };
  }

  for (let i = 0; i < rows.length; i++) {
    const rowNum = i + 1;
    const raw = rows[i];

    const id = String(raw.id ?? '').trim();
    const word = String(raw.word ?? '').trim();
    const ipa = String(raw.ipa ?? raw.pronunciation ?? '').trim();
    const pronunciation = String(raw.pronunciation ?? ipa.replaceAll('/', '')).trim();
    const pos = String(raw.partOfSpeech ?? raw.pos ?? '').trim().toLowerCase() as WordPartOfSpeech;
    const tajikTranslation = String(raw.tajikTranslation ?? raw.tajik ?? '').trim();
    const russianTranslation = String(raw.russianTranslation ?? raw.russian ?? '').trim();
    const definition = String(raw.definition ?? '').trim();
    const exampleSentence = String(raw.exampleSentence ?? raw.example ?? '').trim();
    const synonyms = parseListField(raw.synonyms);
    const antonyms = parseListField(raw.antonyms);
    const collocations = parseListField(raw.collocations);
    const wordForms = parseListField(raw.wordForms);
    const relatedWords = parseListField(raw.relatedWords);
    const rawDiff = Number(raw.difficulty);
    const rawRegion = Number(raw.regionIndex ?? Math.ceil(rowNum / 100));
    const topicFallback =
      TOEFL_REGIONS.find((r) => r.regionIndex === rawRegion)?.topic ?? 'Academic Vocabulary';
    const topic = String(raw.topic ?? topicFallback).trim();

    if (!id || !/^toefl-\d{4}$/i.test(id)) {
      errors.push({
        row: rowNum,
        field: 'id',
        message: `Некорректный идентификатор "${id}". Требуется формат toefl-0001.`,
      });
    } else if (seenIds.has(id.toLowerCase())) {
      errors.push({
        row: rowNum,
        field: 'id',
        message: `Дубликат идентификатора "${id}".`,
      });
    } else {
      seenIds.add(id.toLowerCase());
    }

    if (!word || !/^[a-zA-Z][a-zA-Z\-' ]*[a-zA-Z]$/.test(word)) {
      errors.push({
        row: rowNum,
        field: 'word',
        message: `Некорректное английское слово "${word}".`,
      });
    } else if (seenWords.has(word.toLowerCase())) {
      errors.push({
        row: rowNum,
        field: 'word',
        message: `Дублирующееся слово "${word}".`,
      });
    } else {
      seenWords.add(word.toLowerCase());
    }

    if (!tajikTranslation) {
      errors.push({
        row: rowNum,
        field: 'tajikTranslation',
        message: `Отсутствует таджикский перевод для "${word || id}".`,
      });
    }

    if (!definition || definition.length < 4) {
      errors.push({
        row: rowNum,
        field: 'definition',
        message: `Пустое или слишком короткое определение для "${word || id}".`,
      });
    }

    if (!exampleSentence || exampleSentence.length < 8) {
      errors.push({
        row: rowNum,
        field: 'exampleSentence',
        message: `Отсутствует пример предложения для "${word || id}".`,
      });
    }

    if (!VALID_POS.has(pos)) {
      errors.push({
        row: rowNum,
        field: 'partOfSpeech',
        message: `Некорректная часть речи "${pos}" (допустимы: noun, verb, adjective, adverb, preposition, conjunction).`,
      });
    }

    if (!Number.isInteger(rawDiff) || rawDiff < 1 || rawDiff > 5) {
      errors.push({
        row: rowNum,
        field: 'difficulty',
        message: `Уровень сложности должен быть целым числом от 1 до 5 (получено "${raw.difficulty}").`,
      });
    }

    if (!Number.isInteger(rawRegion) || rawRegion < 1 || rawRegion > 18) {
      errors.push({
        row: rowNum,
        field: 'regionIndex',
        message: `Номер региона должен быть от 1 до 18 (получено "${raw.regionIndex}").`,
      });
    }

    if (errors.length >= 60) {
      errors.push({
        row: rowNum,
        field: 'batch',
        message: 'Остановлено после 60 ошибок валидации. Проверьте структуру файла.',
      });
      break;
    }

    records.push({
      id: id.toLowerCase(),
      word,
      pronunciation: pronunciation || word,
      ipa: ipa || `/${word}/`,
      partOfSpeech: VALID_POS.has(pos) ? pos : 'noun',
      tajikTranslation,
      russianTranslation,
      definition,
      exampleSentence,
      synonyms,
      antonyms,
      collocations,
      wordForms,
      difficulty: (Number.isInteger(rawDiff) && rawDiff >= 1 && rawDiff <= 5 ? rawDiff : 3) as WordDifficulty,
      relatedWords,
      topic,
      regionIndex: Number.isInteger(rawRegion) && rawRegion >= 1 && rawRegion <= 18 ? rawRegion : 1,
    });
  }

  return { records, errors };
}

export function parseCsvRecords(csvText: string): Array<Record<string, string>> {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  const clean = csvText.replace(/^\uFEFF/, '');
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        currentRow.push(currentField);
        currentField = '';
      } else if (ch === '\r' && next === '\n') {
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = '';
        i += 1;
      } else if (ch === '\n' || ch === '\r') {
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = '';
      } else {
        currentField += ch;
      }
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  const nonEmptyRows = rows.filter((r) => r.some((c) => c.trim().length > 0));
  if (nonEmptyRows.length < 2) return [];

  const headers = nonEmptyRows[0].map((h) => h.trim());
  return nonEmptyRows.slice(1).map((vals) => {
    const obj: Record<string, string> = {};
    for (let idx = 0; idx < headers.length; idx++) {
      obj[headers[idx]] = (vals[idx] ?? '').trim();
    }
    return obj;
  });
}

function decodeXmlEntities(str: string): string {
  return str
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&apos;', "'");
}

function colRefToIndex(ref: string): number {
  const letters = ref.replace(/\d+/g, '').toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i++) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, col - 1);
}

export async function parseXlsxRecords(base64Content: string): Promise<Array<Record<string, string>>> {
  const buffer = Buffer.from(base64Content, 'base64');
  const zip = await JSZip.loadAsync(buffer);

  const sharedStrings: string[] = [];
  const sharedFile = zip.file('xl/sharedStrings.xml');
  if (sharedFile) {
    const xml = await sharedFile.async('string');
    const siMatches = xml.match(/<si[\s\S]*?<\/si>/g) ?? [];
    for (const si of siMatches) {
      const tMatches = [...si.matchAll(/<t(?:\s+[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) =>
        decodeXmlEntities(m[1])
      );
      sharedStrings.push(tMatches.join(''));
    }
  }

  const sheetFile =
    zip.file('xl/worksheets/sheet1.xml') ??
    Object.values(zip.files).find((f) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(f.name));

  if (!sheetFile) {
    throw new Error('В XLSX-файле не найден рабочий лист (sheet1.xml).');
  }

  const sheetXml = await sheetFile.async('string');
  const rowMatches = sheetXml.match(/<row\b[^>]*>[\s\S]*?<\/row>/g) ?? [];
  const matrix: string[][] = [];

  for (const rowXml of rowMatches) {
    const rowArr: string[] = [];
    const cellMatches = rowXml.match(/<c\b[^>]*>[\s\S]*?<\/c>/g) ?? [];
    for (const cellXml of cellMatches) {
      const refMatch = cellXml.match(/\br="([A-Z]+\d+)"/i);
      const typeMatch = cellXml.match(/\bt="([^"]+)"/i);
      const cellType = typeMatch?.[1] ?? 'n';
      const colIdx = refMatch ? colRefToIndex(refMatch[1]) : rowArr.length;

      let value = '';
      if (cellType === 'inlineStr') {
        const isText = [...cellXml.matchAll(/<t(?:\s+[^>]*)?>([\s\S]*?)<\/t>/g)]
          .map((m) => decodeXmlEntities(m[1]))
          .join('');
        value = isText;
      } else {
        const vMatch = cellXml.match(/<v>([\s\S]*?)<\/v>/);
        const rawVal = vMatch ? decodeXmlEntities(vMatch[1]) : '';
        if (cellType === 's') {
          const idx = Number(rawVal);
          value = Number.isInteger(idx) ? (sharedStrings[idx] ?? '') : '';
        } else {
          value = rawVal;
        }
      }
      rowArr[colIdx] = value.trim();
    }
    if (rowArr.some((v) => v && v.length > 0)) {
      matrix.push(rowArr);
    }
  }

  if (matrix.length < 2) return [];
  const headers = matrix[0].map((h) => (h ?? '').trim());
  return matrix.slice(1).map((row) => {
    const obj: Record<string, string> = {};
    for (let i = 0; i < headers.length; i++) {
      if (headers[i]) obj[headers[i]] = (row[i] ?? '').trim();
    }
    return obj;
  });
}

export async function validateAndParseImport(params: {
  format: 'json' | 'csv' | 'xlsx';
  content: string; // utf8 text for json/csv, base64 for xlsx
}): Promise<{ report: ToeflImportReport; records?: ToeflWordRecord[] }> {
  try {
    let rawRows: Array<Record<string, unknown>> = [];

    if (params.format === 'json') {
      const parsed = JSON.parse(params.content);
      if (!Array.isArray(parsed)) {
        return {
          report: {
            ok: false,
            importedCount: 0,
            errors: [{ row: 0, field: 'json', message: 'JSON должен содержать массив словарных записей.' }],
          },
        };
      }
      rawRows = parsed as Array<Record<string, unknown>>;
    } else if (params.format === 'csv') {
      rawRows = parseCsvRecords(params.content);
    } else if (params.format === 'xlsx') {
      rawRows = await parseXlsxRecords(params.content);
    } else {
      return {
        report: {
          ok: false,
          importedCount: 0,
          errors: [{ row: 0, field: 'format', message: 'Неподдерживаемый формат импорта.' }],
        },
      };
    }

    const { records, errors } = validateNormalizedRows(rawRows);
    if (errors.length > 0) {
      return {
        report: {
          ok: false,
          importedCount: 0,
          errors,
        },
      };
    }

    return {
      report: {
        ok: true,
        importedCount: records.length,
        errors: [],
      },
      records,
    };
  } catch (err) {
    return {
      report: {
        ok: false,
        importedCount: 0,
        errors: [
          {
            row: 0,
            field: 'parse',
            message: err instanceof Error ? err.message : 'Ошибка чтения импортируемого файла.',
          },
        ],
      },
    };
  }
}

function escapeCsvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replaceAll('"', '""')}"`;
  }
  return value;
}

export function exportVocabToCsv(words: ToeflWordRecord[]): string {
  const headers = [
    'id',
    'word',
    'pronunciation',
    'ipa',
    'partOfSpeech',
    'tajikTranslation',
    'russianTranslation',
    'definition',
    'exampleSentence',
    'synonyms',
    'antonyms',
    'collocations',
    'wordForms',
    'difficulty',
    'relatedWords',
    'topic',
    'regionIndex',
  ];
  const lines = [headers.join(',')];
  for (const w of words) {
    lines.push(
      [
        w.id,
        w.word,
        w.pronunciation,
        w.ipa,
        w.partOfSpeech,
        w.tajikTranslation,
        w.russianTranslation,
        w.definition,
        w.exampleSentence,
        w.synonyms.join('|'),
        w.antonyms.join('|'),
        w.collocations.join('|'),
        w.wordForms.join('|'),
        String(w.difficulty),
        w.relatedWords.join('|'),
        w.topic,
        String(w.regionIndex),
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  return lines.join('\n');
}

function escapeXml(str: string): string {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function indexToColRef(idx: number): string {
  let n = idx + 1;
  let s = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export async function exportVocabToXlsxBase64(words: ToeflWordRecord[]): Promise<string> {
  const headers = [
    'id',
    'word',
    'pronunciation',
    'ipa',
    'partOfSpeech',
    'tajikTranslation',
    'russianTranslation',
    'definition',
    'exampleSentence',
    'synonyms',
    'antonyms',
    'collocations',
    'wordForms',
    'difficulty',
    'relatedWords',
    'topic',
    'regionIndex',
  ];
  const rows: string[][] = [headers];
  for (const w of words) {
    rows.push([
      w.id,
      w.word,
      w.pronunciation,
      w.ipa,
      w.partOfSpeech,
      w.tajikTranslation,
      w.russianTranslation,
      w.definition,
      w.exampleSentence,
      w.synonyms.join('|'),
      w.antonyms.join('|'),
      w.collocations.join('|'),
      w.wordForms.join('|'),
      String(w.difficulty),
      w.relatedWords.join('|'),
      w.topic,
      String(w.regionIndex),
    ]);
  }

  const rowXmls = rows
    .map((cells, rIdx) => {
      const cellXmls = cells
        .map((val, cIdx) => {
          const ref = `${indexToColRef(cIdx)}${rIdx + 1}`;
          return `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(val)}</t></is></c>`;
        })
        .join('');
      return `<row r="${rIdx + 1}">${cellXmls}</row>`;
    })
    .join('');

  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`
  );
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
  );
  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="TOEFL1800" sheetId="1" r:id="rId1"/></sheets>
</workbook>`
  );
  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`
  );
  zip.file(
    'xl/worksheets/sheet1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${rowXmls}</sheetData>
</worksheet>`
  );

  return zip.generateAsync({ type: 'base64' });
}
