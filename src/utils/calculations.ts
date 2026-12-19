import { ComputedWeeklyRecord, Flock, WeeklyRecord } from '../types/farm';

export function round(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function computeRecord(record: WeeklyRecord): ComputedWeeklyRecord {
  const hasActualData =
    record.mortalityActual !== null ||
    record.productionActual !== null ||
    record.eggWeightActual !== null ||
    record.feedIntakeActual !== null ||
    record.bodyWeightActual !== null ||
    record.crackedPct !== null ||
    record.fragilePct !== null ||
    record.dirtyPct !== null;

  const eggMassActual =
    record.productionActual !== null && record.eggWeightActual !== null && record.eggWeightActual > 0
      ? round((record.productionActual / 100) * record.eggWeightActual, 2)
      : null;

  const eggMassStd =
    record.productionStd !== null && record.eggWeightStd !== null && record.eggWeightStd > 0
      ? round((record.productionStd / 100) * record.eggWeightStd, 2)
      : null;

  const fcActual =
    record.feedIntakeActual !== null && eggMassActual !== null && eggMassActual > 0
      ? round(record.feedIntakeActual / eggMassActual, 2)
      : null;

  const fcStd =
    record.feedIntakeStd !== null && eggMassStd !== null && eggMassStd > 0
      ? round(record.feedIntakeStd / eggMassStd, 2)
      : null;

  const bodyWeightPctGoal =
    record.bodyWeightActual !== null && record.bodyWeightStd !== null && record.bodyWeightStd > 0
      ? round((record.bodyWeightActual / record.bodyWeightStd) * 100, 1)
      : null;

  const mortalityAlert =
    record.mortalityActual !== null &&
    record.mortalityStd !== null &&
    record.mortalityActual > record.mortalityStd;

  const productionDelta =
    record.productionActual !== null && record.productionStd !== null
      ? round(record.productionActual - record.productionStd, 1)
      : null;

  const eggWeightDelta =
    record.eggWeightActual !== null && record.eggWeightStd !== null
      ? round(record.eggWeightActual - record.eggWeightStd, 1)
      : null;

  const feedIntakeDelta =
    record.feedIntakeActual !== null && record.feedIntakeStd !== null
      ? round(record.feedIntakeActual - record.feedIntakeStd, 1)
      : null;

  return {
    ...record,
    eggMassActual,
    eggMassStd,
    fcActual,
    fcStd,
    bodyWeightPctGoal,
    mortalityAlert,
    productionDelta,
    eggWeightDelta,
    feedIntakeDelta,
    hasActualData,
  };
}

export function computeFlockRecords(records: WeeklyRecord[]): ComputedWeeklyRecord[] {
  return [...records]
    .sort((a, b) => a.ageWeek - b.ageWeek)
    .map(computeRecord);
}

export function estimateRemainingLayers(flock: Flock, upToWeek?: number): number {
  const sorted = [...flock.records]
    .filter((r) => (upToWeek === undefined ? true : r.ageWeek <= upToWeek))
    .sort((a, b) => a.ageWeek - b.ageWeek);

  let layers = flock.housedLayers;
  for (const r of sorted) {
    if (r.mortalityActual !== null && r.mortalityActual > 0) {
      // Mortality % in the Excel sheet is weekly %
      layers = Math.max(0, Math.round(layers * (1 - r.mortalityActual / 100)));
    }
  }
  return layers;
}

export function cumulativeMortalityPct(flock: Flock, upToWeek?: number): number {
  const remaining = estimateRemainingLayers(flock, upToWeek);
  if (flock.housedLayers <= 0) return 0;
  return round(((flock.housedLayers - remaining) / flock.housedLayers) * 100, 2);
}

export function getAverageMetric(
  records: ComputedWeeklyRecord[],
  getter: (r: ComputedWeeklyRecord) => number | null
): number | null {
  const vals = records.map(getter).filter((v): v is number => v !== null && Number.isFinite(v));
  if (vals.length === 0) return null;
  return round(vals.reduce((acc, v) => acc + v, 0) / vals.length, 2);
}

export function formatNumber(value: number | null | undefined, decimals = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return value.toLocaleString('es-MX', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatInt(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return Math.round(value).toLocaleString('es-MX');
}

export function getDefaultFeedPhase(week: number): string {
  if (week <= 20) return 'Pre-postura';
  if (week <= 45) return 'Fase 1';
  if (week <= 65) return 'Fase 2';
  return 'Fase 3';
}
