import { Flock, LineageType, WeeklyRecord } from '../types/farm';
import { getDefaultFeedPhase, round } from '../utils/calculations';
import { computeWeekStartIso } from '../utils/dates';

type SeedTuple = [
  ageWeek: number,
  mortalityActual: number | null,
  mortalityStd: number | null,
  productionActual: number | null,
  productionStd: number | null,
  eggWeightActual: number | null,
  eggWeightStd: number | null,
  feedIntakeActual: number | null,
  feedIntakeStd: number | null,
  bodyWeightStd: number | null
];

// Exact base dataset transcribed from AVICOLA GLEZ GLEZ / LOTE - 1 (BOVANS, 30,000 housed layers)
const LOTE_1_TUPLES: SeedTuple[] = [
  [18, 0.043, 0.1, 0.3, 5.0, null, null, 60, 77, 1260],
  [19, 0.022, 0.1, 4.5, 6.2, 40.2, 42.9, 70, 83, 1320],
  [20, 0.020, 0.1, 26.1, 41.5, 43.8, 46.1, 68, 85, 1380],
  [21, 0.037, 0.1, 56.8, 66.1, 43.8, 48.8, 83, 90, 1410],
  [22, 0.022, 0.1, 72.1, 81.8, 50.5, 51.0, 91, 93, 1440],
  [23, 0.026, 0.1, 87.9, 90.4, 52.5, 53.0, 86, 94, 1480],
  [24, 0.037, 0.1, 80.0, 94.1, 52.5, 54.6, 85, 97, 1500],
  [25, 0.104, 0.1, 85.0, 94.9, 50.5, 56.0, 81, 99, 1540],
  [26, 0.115, 0.1, 85.1, 95.3, 50.5, 57.1, 92, 100, 1560],
  [27, 0.064, 0.1, 90.0, 95.6, 50.5, 58.0, 109, 101, 1580],
  [28, 0.064, 0.1, 90.0, 95.9, 57.1, 58.8, 102, 103, 1590],
  [29, 0.064, 0.1, 90.0, 96.1, 50.5, 59.3, 104, 103, 1600],
  [30, 0.026, 0.1, 92.0, 96.2, 58.3, 59.8, 97, 104, 1610],
  [31, 0.146, 0.1, 93.0, 96.2, 50.5, 60.1, 89, 105, 1640],
  [32, 0.095, 0.1, 94.0, 96.2, 50.5, 60.4, 98, 105, 1650],
  [33, 0.091, 0.1, 93.5, 96.2, 50.5, 60.6, 93, 106, 1650],
  [34, 0.080, 0.1, 93.0, 96.1, 50.5, 60.8, 77, 106, 1650],
  [35, 0.063, 0.1, 92.4, 96.0, 50.5, 60.9, 90, 107, 1650],
  [36, 0.061, 0.1, 90.4, 95.8, 50.5, 61.0, 93, 107, 1650],
  [37, 0.109, 0.1, 88.5, 95.7, 50.5, 61.1, 96, 107, 1650],
  [38, 0.063, 0.1, 90.0, 95.5, 61.6, 61.1, 101, 107, 1650],
  [39, 0.057, 0.1, 92.0, 95.2, 62.2, 61.2, 101, 107, 1650],
  [40, 0.024, 0.1, 94.0, 95.0, 62.2, 61.3, 101, 107, 1650],
  [41, 0.046, 0.1, 95.3, 94.7, 62.2, 61.4, 101, 107, 1650],
  [42, 0.126, 0.1, 95.7, 94.5, 62.2, 61.5, 98, 107, 1650],
  [43, 0.049, 0.1, 95.1, 94.2, 62.2, 61.6, 99, 107, 1660],
  [44, 0.042, 0.1, 95.2, 93.9, 62.2, 61.7, 104, 107, 1660],
  [45, 0.042, 0.1, 94.7, 93.6, 61.6, 61.8, 106, 107, 1660],
  [46, 0.049, 0.1, 95.3, 93.4, 61.6, 61.9, 107, 107, 1670],
  [47, 0.050, 0.1, 93.6, 93.1, 61.6, 62.0, 105, 107, 1670],
  [48, 0.082, 0.1, 95.1, 92.8, 62.8, 62.1, 109, 107, 1670],
  [49, 0.059, 0.1, 94.5, 92.5, 62.8, 62.2, 106, 107, 1670],
  [50, 0.050, 0.1, 94.4, 92.2, 62.3, 62.3, 104, 107, 1670],
  [51, 0.065, 0.1, 94.0, 91.9, 62.2, 62.3, 105, 108, 1670],
  [52, 0.090, 0.1, 94.0, 91.6, 61.6, 62.4, 86, 108, 1670],
  [53, 0.067, 0.1, 94.0, 91.3, 61.3, 62.5, 105, 108, 1670],
  [54, 0.077, 0.1, 94.0, 91.0, 62.2, 62.6, 106, 108, 1670],
  [55, 0.098, 0.1, 94.0, 90.7, 61.8, 62.7, 106, 108, 1670],
  [56, 0.083, 0.1, 94.0, 90.4, 61.7, 62.8, 104, 108, 1670],
  [57, 0.112, 0.1, 94.0, 90.1, 61.6, 62.9, 103, 108, 1670],
  [58, 0.093, 0.1, 94.0, 89.8, 61.3, 63.0, 105, 108, 1670],
  [59, 0.106, 0.1, 94.0, 89.4, 61.6, 63.1, 103, 108, 1670],
  [60, 0.083, 0.1, 94.0, 89.1, 60.6, 63.2, 105, 108, 1680],
  [61, 0.120, 0.1, 94.0, 88.7, 60.6, 63.3, 103, 108, 1680],
  [62, 0.079, 0.1, 88.0, 88.4, 60.7, 63.4, 103, 108, 1680],
  [63, 0.079, 0.1, 89.0, 88.1, 60.7, 63.5, 108, 108, 1680],
  [64, 0.101, 0.1, 88.0, 87.7, 60.8, 63.6, 106, 108, 1680],
  [65, 0.138, 0.1, 88.0, 87.4, 61.1, 63.7, 105, 109, 1680],
  [66, 0.113, 0.1, 86.0, 87.1, 59.0, 63.8, 105, 109, 1680],
  [67, 0.109, 0.1, 86.0, 86.8, 54.0, 63.9, 101, 109, 1680],
  [68, 0.158, 0.1, 86.0, 86.4, 55.0, 64.0, 105, 109, 1680],
  [69, 0.140, 0.1, 85.0, 86.0, 56.0, 64.1, 100, 109, 1680],
  [70, 0.150, 0.1, 85.0, 85.8, 56.0, 64.2, 100, 108, 1680],
  [71, null, 0.1, 85.0, 85.5, 58.0, 64.3, 105, 107, 1680],
  [72, null, 0.1, 85.0, 85.1, 58.0, 64.4, 110, 107, 1680],
  [73, null, 0.1, 85.0, 84.8, 56.0, 64.5, null, 107, 1680],
  [74, null, 0.1, 85.0, 84.5, 56.0, 64.6, null, 107, 1680],
  [75, null, 0.1, 85.0, 84.2, 56.0, 64.7, null, 106, 1680],
  [76, null, 0.1, 85.0, 83.8, 58.0, 64.8, null, 106, 1680],
  [77, null, 0.1, 85.0, 83.5, 58.0, 64.9, null, 106, 1680],
  [78, null, 0.1, 85.0, 83.2, 58.0, 65.0, null, 106, 1680],
  [79, null, 0.1, 85.0, 82.9, 65.0, 65.1, null, 106, 1680],
  [80, null, 0.1, 85.0, 82.5, 64.0, 65.2, null, 106, 1680],
  [81, null, 0.1, 85.0, 82.2, 64.0, 65.3, null, 106, 1680],
  [82, null, 0.1, null, 81.9, null, 65.4, null, 106, 1680],
  [83, null, 0.1, null, 81.6, null, 65.5, null, 106, 1690],
  [84, null, 0.1, null, 81.2, null, 65.6, null, 106, 1690],
  [85, null, 0.1, null, 80.9, null, 65.7, null, 106, 1690],
  [86, null, 0.1, null, 80.6, null, 65.8, null, 106, 1690],
  [87, null, 0.1, null, 80.2, null, 65.9, null, 106, 1690],
  [88, null, 0.1, null, 79.9, null, 65.9, null, 106, 1690],
  [89, null, 0.1, null, 79.6, null, 66.0, null, 106, 1690],
  [90, null, 0.1, null, 79.3, null, 66.0, null, 106, 1690],
  [91, null, 0.1, null, null, null, null, null, null, null],
  [92, null, 0.1, null, null, null, null, null, null, null],
  [93, null, 0.1, null, null, null, null, null, null, null],
  [94, null, 0.1, null, null, null, null, null, null, null],
  [95, null, 0.1, null, null, null, null, null, null, null],
  [96, null, 0.1, null, null, null, null, null, null, null],
  [97, null, 0.1, null, null, null, null, null, null, null],
  [98, null, 0.1, null, null, null, null, null, null, null],
  [99, null, 0.1, null, null, null, null, null, null, null],
  [100, null, 0.1, null, null, null, null, null, null, null],
  [101, null, 0.1, null, null, null, null, null, null, null],
  [102, null, 0.1, null, null, null, null, null, null, null],
  [103, null, 0.1, null, null, null, null, null, null, null],
  [104, null, 0.1, null, null, null, null, null, null, null],
  [105, null, 0.1, null, null, null, null, null, null, null],
  [106, null, 0.1, null, null, null, null, null, null, null],
];

const LOTE_1_NOTES: Record<number, string> = {
  25: 'Ajuste de ventilación por incremento térmico.',
  34: 'Cambio de lote de maíz en fórmula; baja temporal de consumo.',
  46: 'Cambio a dieta Fase 2.',
  68: 'Refuerzo vitamínico y calcio en agua por incremento de bajas.',
};

function tupleToRecord(t: SeedTuple, flockStartDate: string, enrichDemo = false): WeeklyRecord {
  const wk = t[0];
  const hasAnyActual = t[1] !== null || t[3] !== null || t[5] !== null || t[7] !== null;
  const isoDate = computeWeekStartIso(flockStartDate, wk);

  // Add realistic periodic body weights & shell quality samples on recorded weeks for demo clarity
  const bodyWeightActual =
    enrichDemo && t[9] !== null && hasAnyActual && (wk === 18 || wk % 4 === 0)
      ? Math.round(t[9] + (wk >= 45 ? -15 : 10))
      : null;

  const crackedPct =
    enrichDemo && t[3] !== null && wk >= 24 ? round(0.35 + Math.max(0, wk - 24) * 0.018, 2) : null;
  const fragilePct =
    enrichDemo && t[3] !== null && wk >= 24 ? round(0.20 + Math.max(0, wk - 30) * 0.012, 2) : null;
  const dirtyPct =
    enrichDemo && t[3] !== null && wk >= 24 ? round(0.45 + (wk % 3 === 0 ? 0.15 : 0), 2) : null;

  return {
    ageWeek: wk,
    dateLabel: isoDate || String(wk),
    mortalityActual: t[1],
    mortalityStd: t[2],
    productionActual: t[3],
    productionStd: t[4],
    eggWeightActual: t[5],
    eggWeightStd: t[6],
    feedIntakeActual: t[7],
    feedIntakeStd: t[8],
    bodyWeightActual,
    bodyWeightStd: t[9],
    crackedPct,
    fragilePct,
    dirtyPct,
    feedPhase: hasAnyActual ? getDefaultFeedPhase(wk) : '',
    notes: enrichDemo ? (LOTE_1_NOTES[wk] ?? '') : '',
  };
}

export function createSeedFlock(): Flock {
  const now = new Date().toISOString();
  // 2025-09-29 puts Week 81 right at 2026-12-14 (current date)
  const startDate = '2025-09-29';
  return {
    id: 'lote-1-bovans',
    company: 'AVICOLA GLEZ GLEZ',
    farmName: 'Granja La Loma',
    name: 'LOTE - 1',
    lineage: 'BOVANS',
    housedLayers: 30000,
    startDate,
    notes: 'Datos base de Lote 1 (semanas 18–81) con fechas calendario reales y fases de alimentación.',
    status: 'active',
    createdAt: now,
    updatedAt: now,
    records: LOTE_1_TUPLES.map((t) => tupleToRecord(t, startDate, true)),
  };
}

function buildDemoFlock2(): Flock {
  const now = new Date().toISOString();
  // Started June 15, 2026 -> currently around week 44 (mid-December 2026)
  const startDate = '2026-06-15';
  const records = LOTE_1_TUPLES.map((t) => {
    const wk = t[0];
    const prodStd = t[4] !== null ? round(Math.min(97.5, t[4] + 0.4), 1) : null;
    const eggStd = t[6];
    const feedStd = t[8] !== null ? Math.round(t[8] - 1) : null;
    const isRecorded = wk <= 44;

    const prodAct =
      isRecorded && prodStd !== null
        ? round(Math.max(1, prodStd + (wk <= 21 ? -2.0 : wk >= 38 ? 0.8 : -0.4)), 1)
        : null;
    const mortAct =
      isRecorded ? round(0.035 + ((wk * 7) % 5) * 0.009, 3) : null;
    const eggAct =
      isRecorded && eggStd !== null && wk >= 19
        ? round(eggStd + (wk >= 30 ? 0.4 : -0.3), 1)
        : null;
    const feedAct =
      isRecorded && feedStd !== null
        ? Math.round(feedStd + (wk % 3 === 0 ? 1 : -1))
        : null;

    return {
      ageWeek: wk,
      dateLabel: computeWeekStartIso(startDate, wk) || String(wk),
      mortalityActual: mortAct,
      mortalityStd: t[2],
      productionActual: prodAct,
      productionStd: prodStd,
      eggWeightActual: eggAct,
      eggWeightStd: eggStd,
      feedIntakeActual: feedAct,
      feedIntakeStd: feedStd,
      bodyWeightActual:
        isRecorded && t[9] !== null && (wk === 18 || wk % 4 === 0) ? t[9] + 15 : null,
      bodyWeightStd: t[9],
      crackedPct: isRecorded && wk >= 23 ? round(0.28 + (wk - 23) * 0.01, 2) : null,
      fragilePct: isRecorded && wk >= 23 ? round(0.16 + (wk - 23) * 0.008, 2) : null,
      dirtyPct: isRecorded && wk >= 23 ? 0.35 : null,
      feedPhase: isRecorded ? getDefaultFeedPhase(wk) : '',
      notes:
        wk === 26
          ? 'Pico temprano alcanzado sin incidencias.'
          : wk === 40
          ? 'Uniformidad corporal en 91%.'
          : '',
    };
  });

  return {
    id: 'lote-2-hyline',
    company: 'AVICOLA GLEZ GLEZ',
    farmName: 'Granja El Mirador',
    name: 'LOTE - 2 (Pico)',
    lineage: 'HY-LINE BROWN',
    housedLayers: 24500,
    startDate,
    notes: 'Lote joven en pico de postura, excelente conversión alimenticia y baja mortalidad.',
    status: 'active',
    createdAt: now,
    updatedAt: now,
    records,
  };
}

function buildDemoFlock3(): Flock {
  const now = new Date().toISOString();
  // Started Feb 2, 2026 -> currently around week 63
  const startDate = '2026-02-02';
  const records = LOTE_1_TUPLES.map((t) => {
    const wk = t[0];
    const prodStd = t[4] !== null ? round(Math.min(97, t[4] + 0.2), 1) : null;
    const eggStd = t[6] !== null ? round(t[6] + 0.3, 1) : null;
    const feedStd = t[8] !== null ? Math.round(t[8] + 1) : null;
    const isRecorded = wk <= 63;

    // Simulate a realistic summer dip around weeks 38-41 and recovery afterward
    const summerStress = wk >= 38 && wk <= 41;
    const prodAct =
      isRecorded && prodStd !== null
        ? round(
            Math.max(1, prodStd + (summerStress ? -5.8 : wk >= 46 ? -1.1 : -0.6)),
            1
          )
        : null;
    const mortAct = isRecorded
      ? round(summerStress ? 0.132 : 0.055 + ((wk * 3) % 4) * 0.01, 3)
      : null;
    const eggAct =
      isRecorded && eggStd !== null && wk >= 19
        ? round(eggStd + (summerStress ? -2.2 : 0.2), 1)
        : null;
    const feedAct = isRecorded && feedStd !== null
      ? Math.round(feedStd + (summerStress ? -14 : 0))
      : null;

    return {
      ageWeek: wk,
      dateLabel: computeWeekStartIso(startDate, wk) || String(wk),
      mortalityActual: mortAct,
      mortalityStd: t[2],
      productionActual: prodAct,
      productionStd: prodStd,
      eggWeightActual: eggAct,
      eggWeightStd: eggStd,
      feedIntakeActual: feedAct,
      feedIntakeStd: feedStd,
      bodyWeightActual:
        isRecorded && t[9] !== null && (wk === 18 || wk % 4 === 0)
          ? t[9] + (summerStress ? -40 : 5)
          : null,
      bodyWeightStd: t[9],
      crackedPct: isRecorded && wk >= 24 ? round(0.42 + (wk - 24) * 0.015, 2) : null,
      fragilePct: isRecorded && wk >= 24 ? round(0.24 + (wk - 24) * 0.012, 2) : null,
      dirtyPct: isRecorded && wk >= 24 ? 0.48 : null,
      feedPhase: isRecorded ? getDefaultFeedPhase(wk) : '',
      notes:
        wk === 39
          ? 'Ola de calor intensa; baja de consumo y postura.'
          : wk === 42
          ? 'Ajuste de densidad energética y electrolitos; recuperación.'
          : '',
    };
  });

  return {
    id: 'lote-sm3-lohmann',
    company: 'Granjas San Miguel',
    farmName: 'Caseta Poniente 3',
    name: 'LOTE - SM3',
    lineage: 'LOHMANN BROWN',
    housedLayers: 18000,
    startDate,
    notes: 'Demo de segundo cliente para comparar resultados entre empresas y granjas.',
    status: 'active',
    createdAt: now,
    updatedAt: now,
    records,
  };
}

export function createDemoFlocks(): Flock[] {
  return [createSeedFlock(), buildDemoFlock2(), buildDemoFlock3()];
}

export function buildStandardRecordsForLineage(
  lineage: LineageType,
  startDate?: string
): WeeklyRecord[] {
  const prodShift = lineage === 'HY-LINE BROWN' ? 0.4 : lineage === 'LOHMANN BROWN' ? 0.2 : 0;
  const eggShift = lineage === 'LOHMANN BROWN' ? 0.3 : lineage === 'ISA BROWN' ? -0.2 : 0;
  const feedShift = lineage === 'HY-LINE BROWN' ? -1 : lineage === 'LOHMANN BROWN' ? 1 : 0;

  return LOTE_1_TUPLES.map((t) => {
    const isBlankCustom = lineage === 'PERSONALIZADA';
    const isoDate = computeWeekStartIso(startDate, t[0]);
    return {
      ageWeek: t[0],
      dateLabel: isoDate || String(t[0]),
      mortalityActual: null,
      mortalityStd: isBlankCustom ? 0.1 : t[2],
      productionActual: null,
      productionStd:
        isBlankCustom || t[4] === null
          ? null
          : Math.min(98, Math.round((t[4] + prodShift) * 10) / 10),
      eggWeightActual: null,
      eggWeightStd:
        isBlankCustom || t[6] === null ? null : Math.round((t[6] + eggShift) * 10) / 10,
      feedIntakeActual: null,
      feedIntakeStd:
        isBlankCustom || t[8] === null ? null : Math.round(t[8] + feedShift),
      bodyWeightActual: null,
      bodyWeightStd: isBlankCustom ? null : t[9],
      crackedPct: null,
      fragilePct: null,
      dirtyPct: null,
      feedPhase: '',
      notes: '',
    };
  });
}
