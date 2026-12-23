import { FarmStoreState, Flock, WeeklyRecord } from '../types/farm';
import { createDemoFlocks } from '../data/bovansSeed';
import { computeFlockRecords } from './calculations';
import { formatWeekDateRange, isIsoDate, resolveWeekStartIso } from './dates';

const STORAGE_KEY = 'avicontrol_farm_state_v2';
const LEGACY_STORAGE_KEY = 'avicontrol_farm_state_v1';

export function loadFarmState(): FarmStoreState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as FarmStoreState;
      if (parsed && Array.isArray(parsed.flocks) && parsed.flocks.length > 0) {
        return {
          version: 2,
          activeFlockId: parsed.activeFlockId || parsed.flocks[0].id,
          flocks: parsed.flocks,
        };
      }
    }
  } catch {
    // Fallback to initial demo state
  }
  const demoFlocks = createDemoFlocks();
  return {
    version: 2,
    activeFlockId: demoFlocks[0].id,
    flocks: demoFlocks,
  };
}

export function saveFarmState(state: FarmStoreState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage full or unavailable
  }
}

export function resetToDemoState(): FarmStoreState {
  const demoFlocks = createDemoFlocks();
  const state: FarmStoreState = {
    version: 2,
    activeFlockId: demoFlocks[0].id,
    flocks: demoFlocks,
  };
  saveFarmState(state);
  return state;
}

function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportFlockToCsv(flock: Flock): void {
  const headers = [
    'Semana (Edad)',
    'Fecha Inicio (YYYY-MM-DD)',
    'Periodo Semana',
    '% Mortalidad Actual',
    '% Mortalidad Estandar',
    'Produccion Actual (%)',
    'Produccion Estandar (%)',
    'Peso Huevo Actual (g)',
    'Peso Huevo Estandar (g)',
    'Consumo Alimento Actual (g/d)',
    'Consumo Alimento Estandar (g/d)',
    'Masa Huevo Actual (g/d)',
    'Masa Huevo Estandar (g/d)',
    'FC Actual',
    'FC Estandar',
    'Peso Corporal Actual (g)',
    'Peso Corporal STD (g)',
    '% Meta Peso Corporal',
    '% Fisurado',
    '% Fragil',
    '% Sucio',
    'Fase Alimento',
    'Observaciones',
  ];

  const computed = computeFlockRecords(flock.records);
  const rows = computed.map((r) => {
    const startIso = resolveWeekStartIso(r.dateLabel, flock.startDate, r.ageWeek);
    const rangeLabel = formatWeekDateRange(startIso, r.dateLabel);
    return [
      r.ageWeek,
      startIso || (r.dateLabel ?? ''),
      rangeLabel,
      r.mortalityActual,
      r.mortalityStd,
      r.productionActual,
      r.productionStd,
      r.eggWeightActual,
      r.eggWeightStd,
      r.feedIntakeActual,
      r.feedIntakeStd,
      r.eggMassActual,
      r.eggMassStd,
      r.fcActual,
      r.fcStd,
      r.bodyWeightActual,
      r.bodyWeightStd,
      r.bodyWeightPctGoal,
      r.crackedPct,
      r.fragilePct,
      r.dirtyPct,
      r.feedPhase,
      r.notes ?? '',
    ];
  });

  const metaLines = [
    [
      'Compania',
      flock.company,
      'Granja',
      flock.farmName ?? '',
      'Lote',
      flock.name,
      'Linea',
      flock.lineage,
      'Aves Alojadas',
      flock.housedLayers,
    ]
      .map(escapeCsvCell)
      .join(','),
    headers.map(escapeCsvCell).join(','),
  ];

  const csvContent =
    '\uFEFF' + [...metaLines, ...rows.map((row) => row.map(escapeCsvCell).join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeName = flock.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  link.href = url;
  link.setAttribute('download', `avicontrol-${safeName}-${new Date().toISOString().slice(0, 10)}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function parseNullableNum(val: string | undefined): number | null {
  if (!val) return null;
  const cleaned = val.trim().replace(',', '.').replace('%', '');
  if (!cleaned || cleaned === '—' || cleaned.startsWith('#')) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}

export function importRecordsFromCsvText(
  text: string,
  existingRecords: WeeklyRecord[]
): { updated: WeeklyRecord[]; importedCount: number } {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let headerIdx = lines.findIndex((l) => {
    const lower = l.toLowerCase();
    return lower.includes('semana') || lower.includes('age');
  });
  if (headerIdx === -1) headerIdx = 0;

  const headerCols = splitCsvLine(lines[headerIdx]).map((h) => h.toLowerCase());
  const hasPeriodoCol = headerCols.some((h) => h.includes('periodo'));
  const offset = hasPeriodoCol ? 1 : 0;

  const byWeek = new Map<number, WeeklyRecord>();
  for (const r of existingRecords) {
    byWeek.set(r.ageWeek, { ...r });
  }

  let importedCount = 0;
  for (let i = headerIdx + 1; i < lines.length; i += 1) {
    const cols = splitCsvLine(lines[i]);
    const ageWeek = parseNullableNum(cols[0]);
    if (ageWeek === null || ageWeek < 1 || ageWeek > 150) continue;
    const weekInt = Math.round(ageWeek);
    const prev = byWeek.get(weekInt) ?? {
      ageWeek: weekInt,
      dateLabel: String(weekInt),
      mortalityActual: null,
      mortalityStd: 0.1,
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
      feedPhase: '',
      notes: '',
    };

    const rawDate = cols[1]?.trim();
    const nextDateLabel =
      rawDate && isIsoDate(rawDate) ? rawDate : rawDate || prev.dateLabel || String(weekInt);

    const isFullExport = cols.length >= 17 + offset;
    byWeek.set(weekInt, {
      ...prev,
      ageWeek: weekInt,
      dateLabel: nextDateLabel,
      mortalityActual: parseNullableNum(cols[2 + offset]) ?? prev.mortalityActual,
      mortalityStd: parseNullableNum(cols[3 + offset]) ?? prev.mortalityStd,
      productionActual: parseNullableNum(cols[4 + offset]) ?? prev.productionActual,
      productionStd: parseNullableNum(cols[5 + offset]) ?? prev.productionStd,
      eggWeightActual: parseNullableNum(cols[6 + offset]) ?? prev.eggWeightActual,
      eggWeightStd: parseNullableNum(cols[7 + offset]) ?? prev.eggWeightStd,
      feedIntakeActual: parseNullableNum(cols[8 + offset]) ?? prev.feedIntakeActual,
      feedIntakeStd: parseNullableNum(cols[9 + offset]) ?? prev.feedIntakeStd,
      bodyWeightActual: isFullExport
        ? parseNullableNum(cols[14 + offset]) ?? prev.bodyWeightActual
        : prev.bodyWeightActual,
      bodyWeightStd: isFullExport
        ? parseNullableNum(cols[15 + offset]) ?? prev.bodyWeightStd
        : prev.bodyWeightStd,
      crackedPct: isFullExport
        ? parseNullableNum(cols[17 + offset]) ?? prev.crackedPct
        : prev.crackedPct,
      fragilePct: isFullExport
        ? parseNullableNum(cols[18 + offset]) ?? prev.fragilePct
        : prev.fragilePct,
      dirtyPct: isFullExport
        ? parseNullableNum(cols[19 + offset]) ?? prev.dirtyPct
        : prev.dirtyPct,
      feedPhase: isFullExport && cols[20 + offset] ? cols[20 + offset].trim() : prev.feedPhase,
      notes: isFullExport && cols[21 + offset] ? cols[21 + offset].trim() : prev.notes,
    });
    importedCount += 1;
  }

  const updated = Array.from(byWeek.values()).sort((a, b) => a.ageWeek - b.ageWeek);
  return { updated, importedCount };
}
