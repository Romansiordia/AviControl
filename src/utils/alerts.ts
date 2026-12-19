import { ComputedWeeklyRecord, Flock } from '../types/farm';
import { estimateRemainingLayers, formatInt, formatNumber } from './calculations';

export type AlertSeverity = 'alert' | 'warn' | 'ok';

export interface FarmInsight {
  id: string;
  severity: AlertSeverity;
  category: 'Mortalidad' | 'Producción' | 'Consumo' | 'Peso huevo';
  title: string;
  detail: string;
  week: number;
  deltaText?: string;
}

export interface PhaseChangeMarker {
  week: number;
  label: string;
  kind: 'phase' | 'note';
}

export function detectFarmInsights(
  flock: Flock,
  records: ComputedWeeklyRecord[]
): FarmInsight[] {
  const actual = records.filter((r) => r.hasActualData);
  if (actual.length === 0) return [];

  const insights: FarmInsight[] = [];

  // 1. Mortality alerts
  const highMortWeeks = actual.filter((r) => r.mortalityAlert);
  if (highMortWeeks.length > 0) {
    const worst = highMortWeeks.reduce((max, r) =>
      (r.mortalityActual ?? 0) > (max.mortalityActual ?? 0) ? r : max
    );
    const std = worst.mortalityStd ?? 0.1;
    const estLoss = Math.round((estimateRemainingLayers(flock, worst.ageWeek - 1) * (worst.mortalityActual ?? 0)) / 100);
    insights.push({
      id: `mort-${worst.ageWeek}`,
      severity: (worst.mortalityActual ?? 0) >= std * 1.35 ? 'alert' : 'warn',
      category: 'Mortalidad',
      title: `Pico de mortalidad en semana ${worst.ageWeek}`,
      detail: `${highMortWeeks.length} ${highMortWeeks.length === 1 ? 'semana superó' : 'semanas superaron'} el límite de ${formatNumber(std, 2)}%. Pico: ${formatNumber(worst.mortalityActual, 3)}% (~${formatInt(estLoss)} aves).`,
      week: worst.ageWeek,
      deltaText: `+${formatNumber((worst.mortalityActual ?? 0) - std, 3)}%`,
    });
  }

  // 2. Sharpest production drop (week-over-week) among mature weeks (>= 23)
  let sharpestProdDrop: { rec: ComputedWeeklyRecord; prev: ComputedWeeklyRecord; drop: number } | null = null;
  for (let i = 1; i < actual.length; i += 1) {
    const prev = actual[i - 1];
    const curr = actual[i];
    if (
      curr.ageWeek >= 23 &&
      curr.ageWeek - prev.ageWeek === 1 &&
      prev.productionActual !== null &&
      curr.productionActual !== null
    ) {
      const diff = curr.productionActual - prev.productionActual;
      if (diff <= -2.5 && (!sharpestProdDrop || diff < sharpestProdDrop.drop)) {
        sharpestProdDrop = { rec: curr, prev, drop: diff };
      }
    }
  }

  if (sharpestProdDrop) {
    const activeLayers = estimateRemainingLayers(flock, sharpestProdDrop.rec.ageWeek);
    const eggDiff = Math.round((activeLayers * Math.abs(sharpestProdDrop.drop)) / 100);
    insights.push({
      id: `prod-drop-${sharpestProdDrop.rec.ageWeek}`,
      severity: sharpestProdDrop.drop <= -5 ? 'alert' : 'warn',
      category: 'Producción',
      title: `Caída de postura en semana ${sharpestProdDrop.rec.ageWeek}`,
      detail: `Bajó de ${formatNumber(sharpestProdDrop.prev.productionActual, 1)}% a ${formatNumber(sharpestProdDrop.rec.productionActual, 1)}% (~${formatInt(eggDiff)} huevos/día menos).`,
      week: sharpestProdDrop.rec.ageWeek,
      deltaText: `${formatNumber(sharpestProdDrop.drop, 1)} pts`,
    });
  } else {
    const worstVsStd = actual
      .filter((r) => r.productionDelta !== null && r.ageWeek >= 22)
      .sort((a, b) => (a.productionDelta ?? 0) - (b.productionDelta ?? 0))[0];
    if (worstVsStd && (worstVsStd.productionDelta ?? 0) <= -3) {
      insights.push({
        id: `prod-std-${worstVsStd.ageWeek}`,
        severity: (worstVsStd.productionDelta ?? 0) <= -6 ? 'alert' : 'warn',
        category: 'Producción',
        title: `Brecha frente a estándar (sem ${worstVsStd.ageWeek})`,
        detail: `Producción en ${formatNumber(worstVsStd.productionActual, 1)}% contra meta de ${formatNumber(worstVsStd.productionStd, 1)}%.`,
        week: worstVsStd.ageWeek,
        deltaText: `${formatNumber(worstVsStd.productionDelta, 1)} pts`,
      });
    }
  }

  // 3. Sharpest feed intake deviation / drop
  const feedDeviations = actual
    .filter((r) => r.feedIntakeDelta !== null && r.feedIntakeActual !== null)
    .sort((a, b) => Math.abs(b.feedIntakeDelta ?? 0) - Math.abs(a.feedIntakeDelta ?? 0));
  if (feedDeviations.length > 0 && Math.abs(feedDeviations[0].feedIntakeDelta ?? 0) >= 12) {
    const f = feedDeviations[0];
    const delta = f.feedIntakeDelta ?? 0;
    insights.push({
      id: `feed-${f.ageWeek}`,
      severity: Math.abs(delta) >= 20 ? 'alert' : 'warn',
      category: 'Consumo',
      title: `${delta < 0 ? 'Baja' : 'Exceso'} de consumo en semana ${f.ageWeek}`,
      detail: `Registró ${formatNumber(f.feedIntakeActual, 0)} g/ave/d frente a ${formatNumber(f.feedIntakeStd, 0)} g esperados.`,
      week: f.ageWeek,
      deltaText: `${delta > 0 ? '+' : ''}${formatNumber(delta, 0)} g`,
    });
  }

  // 4. Sharpest egg weight drop vs. standard (mature laying >= 24)
  const eggWeightAlerts = actual
    .filter((r) => r.ageWeek >= 24 && r.eggWeightDelta !== null && r.eggWeightDelta <= -4)
    .sort((a, b) => (a.eggWeightDelta ?? 0) - (b.eggWeightDelta ?? 0));
  if (eggWeightAlerts.length > 0) {
    const e = eggWeightAlerts[0];
    insights.push({
      id: `eggw-${e.ageWeek}`,
      severity: (e.eggWeightDelta ?? 0) <= -7 ? 'alert' : 'warn',
      category: 'Peso huevo',
      title: `Peso de huevo bajo meta (sem ${e.ageWeek})`,
      detail: `Promedio de ${formatNumber(e.eggWeightActual, 1)} g frente a ${formatNumber(e.eggWeightStd, 1)} g estándar.`,
      week: e.ageWeek,
      deltaText: `${formatNumber(e.eggWeightDelta, 1)} g`,
    });
  }

  // Keep concise top 4 signals
  return insights.slice(0, 4);
}

export function extractEventMarkers(records: ComputedWeeklyRecord[]): PhaseChangeMarker[] {
  const markers: PhaseChangeMarker[] = [];
  let prevPhase = '';
  for (const r of records) {
    const phase = (r.feedPhase || '').trim();
    if (phase && prevPhase && phase !== prevPhase) {
      markers.push({ week: r.ageWeek, label: phase, kind: 'phase' });
    }
    if (phase) prevPhase = phase;
    if (r.notes && r.notes.trim().length > 0) {
      markers.push({
        week: r.ageWeek,
        label: r.notes.trim().slice(0, 18),
        kind: 'note',
      });
    }
  }
  return markers;
}

export function getProductionBarColor(record: ComputedWeeklyRecord): string {
  if (record.productionActual === null || record.productionStd === null) return '#1F6F4A';
  const delta = record.productionActual - record.productionStd;
  if (delta >= -1) return '#16A34A';
  if (delta >= -5) return '#D97706';
  return '#DC2626';
}

export function getMortalityBarColor(record: ComputedWeeklyRecord): string {
  if (record.mortalityActual === null) return '#6B7A72';
  const std = record.mortalityStd ?? 0.1;
  if (record.mortalityActual > std) return '#DC2626';
  if (record.mortalityActual >= std * 0.85) return '#D97706';
  return '#6B7A72';
}

export function getEggWeightBarColor(record: ComputedWeeklyRecord): string {
  if (record.eggWeightActual === null || record.eggWeightStd === null) return '#2C6B74';
  const absDelta = Math.abs(record.eggWeightActual - record.eggWeightStd);
  if (absDelta <= 2.5) return '#2C6B74';
  if (absDelta <= 5) return '#D97706';
  return '#DC2626';
}

export function getFeedIntakeBarColor(record: ComputedWeeklyRecord): string {
  if (record.feedIntakeActual === null || record.feedIntakeStd === null) return '#3F4E75';
  const absDelta = Math.abs(record.feedIntakeActual - record.feedIntakeStd);
  if (absDelta <= 6) return '#3F4E75';
  if (absDelta <= 12) return '#D97706';
  return '#DC2626';
}
