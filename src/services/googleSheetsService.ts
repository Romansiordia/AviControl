import { ComputedWeeklyRecord, Flock, WeeklyRecord } from '../types/farm';
import { formatNumber } from '../utils/calculations';
import { formatWeekDateRange, isIsoDate, resolveWeekStartIso } from '../utils/dates';

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';
const SHEETS_LINKS_STORAGE_KEY = 'avicontrol_sheets_links_v1';

export class SheetsAuthExpiredError extends Error {
  constructor(message = 'Tu autorización de Google Sheets expiró. Vuelve a conectar tu cuenta.') {
    super(message);
    this.name = 'SheetsAuthExpiredError';
  }
}

export interface SheetTabInfo {
  sheetId: number;
  title: string;
  rowCount: number;
}

export interface SpreadsheetMetadata {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  sheets: SheetTabInfo[];
}

export interface FlockSheetLink {
  spreadsheetId: string;
  spreadsheetTitle: string;
  spreadsheetUrl: string;
  sheetTitle: string;
  lastSyncedAt?: string;
}

export interface ReadSheetResult {
  records: WeeklyRecord[];
  importedCount: number;
  totalRowsRead: number;
  matchedColumns: string[];
}

export function extractSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch?.[1]) return urlMatch[1];
  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) return trimmed;
  return null;
}

export function normalizeGoogleSheetsUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  const id = extractSpreadsheetId(trimmed);
  if (!id) return '';
  return `https://docs.google.com/spreadsheets/d/${id}/edit`;
}

export function isValidGoogleSheetsUrl(url: string): boolean {
  const trimmed = url.trim();
  return trimmed === '' || /^https:\/\/docs\.google\.com\/spreadsheets\/.+/.test(trimmed);
}

function quoteSheetName(sheetTitle: string): string {
  return `'${sheetTitle.replace(/'/g, "''")}'`;
}

async function sheetsFetch<T>(
  accessToken: string,
  url: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (res.status === 401) {
    throw new SheetsAuthExpiredError();
  }

  if (!res.ok) {
    let errMsg = `Error ${res.status} al comunicarse con Google Sheets.`;
    try {
      const json = (await res.json()) as { error?: { message?: string; status?: string } };
      if (json?.error?.message) {
        errMsg = json.error.message;
      }
      if (res.status === 403 && errMsg.toLowerCase().includes('insufficient')) {
        throw new SheetsAuthExpiredError(
          'Faltan permisos para acceder a Google Sheets. Conecta nuevamente tu cuenta.'
        );
      }
    } catch (err) {
      if (err instanceof SheetsAuthExpiredError) throw err;
    }
    throw new Error(errMsg);
  }

  return (await res.json()) as T;
}

export async function fetchSpreadsheetMetadata(
  accessToken: string,
  spreadsheetId: string
): Promise<SpreadsheetMetadata> {
  const url = `${SHEETS_API_BASE}/${encodeURIComponent(
    spreadsheetId
  )}?fields=spreadsheetId,properties.title,spreadsheetUrl,sheets(properties(sheetId,title,gridProperties(rowCount)))`;

  const data = await sheetsFetch<{
    spreadsheetId: string;
    properties?: { title?: string };
    spreadsheetUrl?: string;
    sheets?: Array<{
      properties?: {
        sheetId?: number;
        title?: string;
        gridProperties?: { rowCount?: number };
      };
    }>;
  }>(accessToken, url);

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || 'Hoja de cálculo sin título',
    spreadsheetUrl:
      data.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}/edit`,
    sheets: (data.sheets ?? []).map((s, idx) => ({
      sheetId: s.properties?.sheetId ?? idx,
      title: s.properties?.title ?? `Hoja ${idx + 1}`,
      rowCount: s.properties?.gridProperties?.rowCount ?? 1000,
    })),
  };
}

const SHEET_HEADERS = [
  'Semana (Edad)',
  'Fecha Inicio (YYYY-MM-DD)',
  'Periodo',
  'Mort. Actual (%)',
  'Mort. Estándar (%)',
  'Prod. Actual (%)',
  'Prod. Estándar (%)',
  'Peso Huevo Actual (g)',
  'Peso Huevo Estándar (g)',
  'Consumo Alimento Actual (g/d)',
  'Consumo Alimento Estándar (g/d)',
  'Masa Huevo Actual (g/d)',
  'FC Actual',
  'Peso Corporal Actual (g)',
  'Peso Corporal Estándar (g)',
  '% Fisurado',
  '% Frágil',
  '% Sucio',
  'Fase Alimento',
  'Notas',
];

function numOrBlank(val: number | null, decimals = 2): string | number {
  if (val === null || val === undefined || !Number.isFinite(val)) return '';
  return Number(val.toFixed(decimals));
}

export function buildSheetRows(
  flock: Flock,
  computedRecords: ComputedWeeklyRecord[]
): (string | number)[][] {
  const rows: (string | number)[][] = [SHEET_HEADERS];

  for (const r of computedRecords) {
    const startIso = resolveWeekStartIso(r.dateLabel, flock.startDate, r.ageWeek);
    const period = formatWeekDateRange(startIso, r.dateLabel ?? String(r.ageWeek));

    rows.push([
      r.ageWeek,
      startIso ?? r.dateLabel ?? '',
      period,
      numOrBlank(r.mortalityActual, 3),
      numOrBlank(r.mortalityStd, 2),
      numOrBlank(r.productionActual, 1),
      numOrBlank(r.productionStd, 1),
      numOrBlank(r.eggWeightActual, 1),
      numOrBlank(r.eggWeightStd, 1),
      numOrBlank(r.feedIntakeActual, 1),
      numOrBlank(r.feedIntakeStd, 1),
      numOrBlank(r.eggMassActual, 1),
      numOrBlank(r.fcActual, 2),
      numOrBlank(r.bodyWeightActual, 0),
      numOrBlank(r.bodyWeightStd, 0),
      numOrBlank(r.crackedPct, 2),
      numOrBlank(r.fragilePct, 2),
      numOrBlank(r.dirtyPct, 2),
      r.feedPhase ?? '',
      r.notes ?? '',
    ]);
  }

  return rows;
}

function normalizeHeader(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

function parseCellNumber(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  const s = String(val).trim().replace('%', '').replace(',', '.');
  if (!s || s === '—' || s === '-') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export async function readWeeklyRecordsFromSheet(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string,
  existingRecords: WeeklyRecord[]
): Promise<ReadSheetResult> {
  const range = `${quoteSheetName(sheetTitle)}!A1:Z500`;
  const url = `${SHEETS_API_BASE}/${encodeURIComponent(
    spreadsheetId
  )}/values/${encodeURIComponent(range)}?majorDimension=ROWS`;

  const res = await sheetsFetch<{ values?: unknown[][] }>(accessToken, url);
  const rows = res.values ?? [];
  if (rows.length < 2) {
    return {
      records: existingRecords,
      importedCount: 0,
      totalRowsRead: 0,
      matchedColumns: [],
    };
  }

  // Locate header row (first row containing a week/age/semana header, defaulting to row 0)
  let headerRowIndex = 0;
  for (let i = 0; i < Math.min(rows.length, 10); i += 1) {
    const normalizedCells = (rows[i] ?? []).map((c) => normalizeHeader(String(c ?? '')));
    if (
      normalizedCells.some(
        (h) => h.includes('semana') || h.includes('edad') || h === 'week' || h === 'age'
      )
    ) {
      headerRowIndex = i;
      break;
    }
  }

  const headers = (rows[headerRowIndex] ?? []).map((h) => normalizeHeader(String(h ?? '')));
  const rawHeaders = (rows[headerRowIndex] ?? []).map((h) => String(h ?? '').trim());

  const findCol = (matcher: (h: string) => boolean): number => headers.findIndex(matcher);

  const colWeek = findCol(
    (h) => h.includes('semana') || h.includes('edad') || h === 'week' || h === 'age'
  );
  const colDate = findCol(
    (h) => h.includes('fecha inicio') || h === 'fecha' || h.includes('yyyy-mm-dd') || h === 'date'
  );
  const colMortAct = findCol(
    (h) => (h.includes('mort') && h.includes('actual')) || h === 'mortalidad' || h === 'mort %'
  );
  const colMortStd = findCol((h) => h.includes('mort') && (h.includes('std') || h.includes('estandar')));
  const colProdAct = findCol(
    (h) =>
      (h.includes('prod') && h.includes('actual')) ||
      h === '% produccion' ||
      h === 'produccion' ||
      h === 'postura'
  );
  const colProdStd = findCol((h) => h.includes('prod') && (h.includes('std') || h.includes('estandar')));
  const colEggAct = findCol(
    (h) =>
      (h.includes('peso huevo') && h.includes('actual')) ||
      h === 'peso huevo' ||
      h === 'peso de huevo'
  );
  const colEggStd = findCol(
    (h) => h.includes('peso huevo') && (h.includes('std') || h.includes('estandar'))
  );
  const colFeedAct = findCol(
    (h) =>
      ((h.includes('consumo') || h.includes('alimento') || h.includes('ingesta')) &&
        h.includes('actual')) ||
      h === 'consumo alimento' ||
      h === 'ingesta' ||
      h === 'alimento'
  );
  const colFeedStd = findCol(
    (h) =>
      (h.includes('consumo') || h.includes('alimento') || h.includes('ingesta')) &&
      (h.includes('std') || h.includes('estandar'))
  );
  const colBodyAct = findCol((h) => h.includes('corporal') && h.includes('actual'));
  const colBodyStd = findCol(
    (h) => h.includes('corporal') && (h.includes('std') || h.includes('estandar'))
  );
  const colCracked = findCol((h) => h.includes('fisurado'));
  const colFragile = findCol((h) => h.includes('fragil'));
  const colDirty = findCol((h) => h.includes('sucio'));
  const colPhase = findCol((h) => h.includes('fase'));
  const colNotes = findCol((h) => h.includes('nota') || h.includes('observ'));

  const effectiveWeekCol = colWeek >= 0 ? colWeek : 0;
  const matchedColumns = [
    effectiveWeekCol,
    colDate,
    colMortAct,
    colProdAct,
    colEggAct,
    colFeedAct,
    colBodyAct,
    colPhase,
    colNotes,
  ]
    .filter((idx) => idx >= 0 && rawHeaders[idx])
    .map((idx) => rawHeaders[idx]);

  const map = new Map<number, WeeklyRecord>(existingRecords.map((r) => [r.ageWeek, { ...r }]));
  let importedCount = 0;
  let totalRowsRead = 0;

  for (let i = headerRowIndex + 1; i < rows.length; i += 1) {
    const row = rows[i] ?? [];
    if (row.every((c) => String(c ?? '').trim() === '')) continue;
    totalRowsRead += 1;

    const ageWeek = parseCellNumber(row[effectiveWeekCol]);
    if (ageWeek === null || ageWeek < 1 || ageWeek > 150) continue;

    const roundedWeek = Math.round(ageWeek);
    const prev: WeeklyRecord = map.get(roundedWeek) ?? {
      ageWeek: roundedWeek,
      dateLabel: '',
      mortalityActual: null,
      mortalityStd: null,
      productionActual: null,
      productionStd: null,
      eggWeightActual: null,
      eggWeightStd: null,
      feedIntakeActual: null,
      feedIntakeStd: null,
      bodyWeightActual: null,
      bodyWeightStd: null,
      crackedPct: null,
      fragilePct: null,
      dirtyPct: null,
      feedPhase: 'Fase 1',
      notes: '',
    };

    const nextDateRaw = colDate >= 0 ? String(row[colDate] ?? '').trim() : undefined;
    const nextDateLabel =
      nextDateRaw !== undefined
        ? isIsoDate(nextDateRaw)
          ? nextDateRaw
          : nextDateRaw || prev.dateLabel
        : prev.dateLabel;

    const updatedRecord: WeeklyRecord = {
      ...prev,
      dateLabel: nextDateLabel,
      mortalityActual: colMortAct >= 0 ? parseCellNumber(row[colMortAct]) : prev.mortalityActual,
      mortalityStd: colMortStd >= 0 ? parseCellNumber(row[colMortStd]) ?? prev.mortalityStd : prev.mortalityStd,
      productionActual: colProdAct >= 0 ? parseCellNumber(row[colProdAct]) : prev.productionActual,
      productionStd: colProdStd >= 0 ? parseCellNumber(row[colProdStd]) ?? prev.productionStd : prev.productionStd,
      eggWeightActual: colEggAct >= 0 ? parseCellNumber(row[colEggAct]) : prev.eggWeightActual,
      eggWeightStd: colEggStd >= 0 ? parseCellNumber(row[colEggStd]) ?? prev.eggWeightStd : prev.eggWeightStd,
      feedIntakeActual: colFeedAct >= 0 ? parseCellNumber(row[colFeedAct]) : prev.feedIntakeActual,
      feedIntakeStd: colFeedStd >= 0 ? parseCellNumber(row[colFeedStd]) ?? prev.feedIntakeStd : prev.feedIntakeStd,
      bodyWeightActual: colBodyAct >= 0 ? parseCellNumber(row[colBodyAct]) : prev.bodyWeightActual,
      bodyWeightStd: colBodyStd >= 0 ? parseCellNumber(row[colBodyStd]) ?? prev.bodyWeightStd : prev.bodyWeightStd,
      crackedPct: colCracked >= 0 ? parseCellNumber(row[colCracked]) : prev.crackedPct,
      fragilePct: colFragile >= 0 ? parseCellNumber(row[colFragile]) : prev.fragilePct,
      dirtyPct: colDirty >= 0 ? parseCellNumber(row[colDirty]) : prev.dirtyPct,
      feedPhase:
        colPhase >= 0 && String(row[colPhase] ?? '').trim() !== ''
          ? String(row[colPhase]).trim()
          : prev.feedPhase,
      notes:
        colNotes >= 0 ? String(row[colNotes] ?? '').trim() : prev.notes,
    };

    map.set(roundedWeek, updatedRecord);
    importedCount += 1;
  }

  return {
    records: Array.from(map.values()).sort((a, b) => a.ageWeek - b.ageWeek),
    importedCount,
    totalRowsRead,
    matchedColumns,
  };
}

export async function createFlockSpreadsheet(
  accessToken: string,
  flock: Flock,
  computedRecords: ComputedWeeklyRecord[]
): Promise<FlockSheetLink> {
  const title = `AviControl · ${flock.company} · ${flock.name}`;
  const createPayload = {
    properties: { title },
    sheets: [
      {
        properties: {
          title: 'Registro Semanal',
          gridProperties: { frozenRowCount: 1 },
        },
      },
      {
        properties: {
          title: 'Resumen Lote',
        },
      },
    ],
  };

  const created = await sheetsFetch<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  }>(accessToken, SHEETS_API_BASE, {
    method: 'POST',
    body: JSON.stringify(createPayload),
  });

  const weeklyRows = buildSheetRows(flock, computedRecords);
  const summaryRows = [
    ['Parámetro del Lote', 'Valor'],
    ['Empresa / Cliente', flock.company],
    ['Granja / Caseta', flock.farmName || '—'],
    ['Lote', flock.name],
    ['Línea Genética', flock.lineage],
    ['Aves Alojadas', flock.housedLayers],
    ['Fecha Inicio (Semana 18)', flock.startDate || '—'],
    ['Semanas con Registro', computedRecords.filter((r) => r.hasActualData).length],
    [
      'Última Sincronización',
      new Date().toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' }),
    ],
    ['Notas del Lote', flock.notes || '—'],
  ];

  await sheetsFetch(
    accessToken,
    `${SHEETS_API_BASE}/${encodeURIComponent(created.spreadsheetId)}/values:batchUpdate`,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          {
            range: `${quoteSheetName('Registro Semanal')}!A1`,
            values: weeklyRows,
          },
          {
            range: `${quoteSheetName('Resumen Lote')}!A1`,
            values: summaryRows,
          },
        ],
      }),
    }
  );

  // Format header rows on both tabs
  const regSheetId = created.sheets?.[0]?.properties?.sheetId ?? 0;
  const sumSheetId = created.sheets?.[1]?.properties?.sheetId ?? 1;
  await sheetsFetch(
    accessToken,
    `${SHEETS_API_BASE}/${encodeURIComponent(created.spreadsheetId)}:batchUpdate`,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: [regSheetId, sumSheetId].map((sheetId) => ({
          repeatCell: {
            range: { sheetId, startRowIndex: 0, endRowIndex: 1 },
            cell: {
              userEnteredFormat: {
                backgroundColor: { red: 0.918, green: 0.953, blue: 0.933 },
                textFormat: {
                  bold: true,
                  foregroundColor: { red: 0.078, green: 0.129, blue: 0.114 },
                },
              },
            },
            fields: 'userEnteredFormat(backgroundColor,textFormat)',
          },
        })),
      }),
    }
  );

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetTitle: created.properties?.title || title,
    spreadsheetUrl:
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`,
    sheetTitle: 'Registro Semanal',
    lastSyncedAt: new Date().toISOString(),
  };
}

export async function ensureSheetTabExists(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string
): Promise<SpreadsheetMetadata> {
  const meta = await fetchSpreadsheetMetadata(accessToken, spreadsheetId);
  const exists = meta.sheets.some((s) => s.title === sheetTitle);
  if (exists) return meta;

  const added = await sheetsFetch<{
    replies?: Array<{
      addSheet?: { properties?: { sheetId?: number; title?: string } };
    }>;
  }>(
    accessToken,
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            addSheet: {
              properties: {
                title: sheetTitle.slice(0, 95),
                gridProperties: { frozenRowCount: 1 },
              },
            },
          },
        ],
      }),
    }
  );

  const newSheetId = added.replies?.[0]?.addSheet?.properties?.sheetId;
  if (typeof newSheetId === 'number') {
    await sheetsFetch(
      accessToken,
      `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: [
            {
              repeatCell: {
                range: { sheetId: newSheetId, startRowIndex: 0, endRowIndex: 1 },
                cell: {
                  userEnteredFormat: {
                    backgroundColor: { red: 0.918, green: 0.953, blue: 0.933 },
                    textFormat: {
                      bold: true,
                      foregroundColor: { red: 0.078, green: 0.129, blue: 0.114 },
                    },
                  },
                },
                fields: 'userEnteredFormat(backgroundColor,textFormat)',
              },
            },
          ],
        }),
      }
    ).catch(() => undefined);
  }

  return fetchSpreadsheetMetadata(accessToken, spreadsheetId);
}

export async function createClientSpreadsheet(
  accessToken: string,
  clientName: string
): Promise<{ spreadsheetId: string; spreadsheetTitle: string; spreadsheetUrl: string }> {
  const cleanName = clientName.trim() || 'Cliente';
  const title = `AviControl · ${cleanName}`;
  const created = await sheetsFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  }>(accessToken, SHEETS_API_BASE, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title },
      sheets: [
        {
          properties: {
            title: 'Resumen Cliente',
            gridProperties: { frozenRowCount: 1 },
          },
        },
      ],
    }),
  });

  const infoRows = [
    ['Cliente AviControl', cleanName],
    ['Creado', new Date().toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' })],
    ['Estructura', 'Cada lote sincronizado crea y actualiza su propia pestaña en este archivo.'],
  ];

  await sheetsFetch(
    accessToken,
    `${SHEETS_API_BASE}/${encodeURIComponent(created.spreadsheetId)}/values/${encodeURIComponent(
      `'Resumen Cliente'!A1`
    )}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      body: JSON.stringify({ range: `'Resumen Cliente'!A1`, values: infoRows }),
    }
  );

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetTitle: created.properties?.title || title,
    spreadsheetUrl:
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`,
  };
}

export async function writeFlockRecordsToSheet(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string,
  flock: Flock,
  computedRecords: ComputedWeeklyRecord[]
): Promise<{ updatedRows: number; syncedAt: string }> {
  await ensureSheetTabExists(accessToken, spreadsheetId, sheetTitle);
  const quoted = quoteSheetName(sheetTitle);
  const clearRange = `${quoted}!A1:Z500`;
  await sheetsFetch(
    accessToken,
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(
      clearRange
    )}:clear`,
    { method: 'POST', body: JSON.stringify({}) }
  );

  const values = buildSheetRows(flock, computedRecords);
  const writeRange = `${quoted}!A1`;
  const res = await sheetsFetch<{ updatedRows?: number }>(
    accessToken,
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(
      writeRange
    )}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      body: JSON.stringify({ range: writeRange, values }),
    }
  );

  // Also check if a Resumen Lote tab exists and keep it softly updated if present?
  // Only write strictly to the confirmed target tab so we never mutate unconfirmed tabs.
  return {
    updatedRows: res.updatedRows ?? Math.max(0, values.length - 1),
    syncedAt: new Date().toISOString(),
  };
}

export function loadFlockSheetLinks(): Record<string, FlockSheetLink> {
  try {
    const raw = localStorage.getItem(SHEETS_LINKS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, FlockSheetLink>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveFlockSheetLink(flockId: string, link: FlockSheetLink | null): Record<string, FlockSheetLink> {
  const current = loadFlockSheetLinks();
  if (link) {
    current[flockId] = link;
  } else {
    delete current[flockId];
  }
  try {
    localStorage.setItem(SHEETS_LINKS_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Ignore quota errors
  }
  return current;
}

export function formatSyncTimestamp(iso?: string): string {
  if (!iso) return 'Sin sincronizar aún';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Sincronizado';
  return d.toLocaleString('es-MX', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function summarizeComputedForPreview(records: ComputedWeeklyRecord[]): string {
  const count = records.filter((r) => r.hasActualData).length;
  const latest = [...records].reverse().find((r) => r.hasActualData);
  if (!latest) return `${records.length} semanas base (sin registros aún)`;
  return `${count} semanas con datos · última Sem ${latest.ageWeek} (${
    latest.productionActual !== null ? `${formatNumber(latest.productionActual, 1)}%` : '—'
  })`;
}

export interface ParsedAccessGrantRow {
  emailLower: string;
  displayName: string;
  clientLabel: string; // "Todos" or specific company/client name
  role: 'editor' | 'viewer' | 'admin';
  authMode: 'google' | 'email_password' | 'any';
}

export interface ReadAccessSheetResult {
  rows: ParsedAccessGrantRow[];
  totalRowsRead: number;
  skippedRows: number;
  ignoredPasswordColumn: boolean;
}

export async function readAccessGrantsFromSheet(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string
): Promise<ReadAccessSheetResult> {
  const range = `${quoteSheetName(sheetTitle)}!A1:J500`;
  const url = `${SHEETS_API_BASE}/${encodeURIComponent(
    spreadsheetId
  )}/values/${encodeURIComponent(range)}?majorDimension=ROWS`;

  const res = await sheetsFetch<{ values?: unknown[][] }>(accessToken, url);
  const rawRows = res.values ?? [];
  if (rawRows.length < 2) {
    return {
      rows: [],
      totalRowsRead: 0,
      skippedRows: 0,
      ignoredPasswordColumn: false,
    };
  }

  let headerRowIndex = 0;
  for (let i = 0; i < Math.min(rawRows.length, 10); i += 1) {
    const normalized = (rawRows[i] ?? []).map((c) => normalizeHeader(String(c ?? '')));
    if (
      normalized.some(
        (h) =>
          h.includes('usuario') ||
          h.includes('correo') ||
          h.includes('email') ||
          h.includes('mail')
      )
    ) {
      headerRowIndex = i;
      break;
    }
  }

  const headers = (rawRows[headerRowIndex] ?? []).map((h) => normalizeHeader(String(h ?? '')));
  const findCol = (matcher: (h: string) => boolean) => headers.findIndex(matcher);

  const colEmail = findCol(
    (h) =>
      h.includes('usuario') ||
      h.includes('correo') ||
      h.includes('email') ||
      h === 'mail'
  );
  const colName = findCol((h) => h.includes('nombre') || h === 'name');
  const colClient = findCol(
    (h) => h.includes('cliente') || h.includes('empresa') || h.includes('client')
  );
  const colRole = findCol(
    (h) => h.includes('rol') || h.includes('permiso') || h.includes('nivel') || h === 'role'
  );
  const colPassword = findCol(
    (h) => h.includes('contrasena') || h.includes('password') || h.includes('clave')
  );

  const effectiveEmailCol = colEmail >= 0 ? colEmail : 0;
  const parsed: ParsedAccessGrantRow[] = [];
  let totalRowsRead = 0;
  let skippedRows = 0;
  const seenEmails = new Set<string>();

  for (let i = headerRowIndex + 1; i < rawRows.length; i += 1) {
    const row = rawRows[i] ?? [];
    if (row.every((c) => String(c ?? '').trim() === '')) continue;
    totalRowsRead += 1;

    const rawEmail = String(row[effectiveEmailCol] ?? '').trim().toLowerCase();
    if (!rawEmail || !rawEmail.includes('@') || !rawEmail.includes('.')) {
      skippedRows += 1;
      continue;
    }
    if (seenEmails.has(rawEmail)) continue;
    seenEmails.add(rawEmail);

    const rawName = colName >= 0 ? String(row[colName] ?? '').trim() : '';
    const displayName = rawName || rawEmail.split('@')[0];

    const rawClient = colClient >= 0 ? String(row[colClient] ?? '').trim() : '';
    const clientLabel =
      !rawClient || normalizeHeader(rawClient) === 'todos' || normalizeHeader(rawClient) === 'all'
        ? 'Todos'
        : rawClient;

    const rawRole = colRole >= 0 ? normalizeHeader(String(row[colRole] ?? '')) : '';
    let role: ParsedAccessGrantRow['role'] = 'editor';
    if (rawRole.includes('lectura') || rawRole.includes('consulta') || rawRole === 'viewer') {
      role = 'viewer';
    } else if (rawRole === 'admin' || rawRole.includes('administrador')) {
      role = 'admin';
    }

    const isGmail = rawEmail.endsWith('@gmail.com') || rawEmail.endsWith('@googlemail.com');
    parsed.push({
      emailLower: rawEmail,
      displayName: displayName.slice(0, 100),
      clientLabel: clientLabel.slice(0, 100),
      role,
      authMode: isGmail ? 'google' : 'email_password',
    });
  }

  return {
    rows: parsed,
    totalRowsRead,
    skippedRows,
    ignoredPasswordColumn: colPassword >= 0,
  };
}
