import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Line,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Egg,
  HeartPulse,
  RotateCcw,
  Scale,
  ShieldAlert,
  TrendingUp,
  Wheat,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ComputedWeeklyRecord, Flock } from '../types/farm';
import { formatInt, formatNumber, round } from '../utils/calculations';
import {
  PhaseChangeMarker,
  getEggWeightBarColor,
  getFeedIntakeBarColor,
  getMortalityBarColor,
  getProductionBarColor,
} from '../utils/alerts';

export type ZoomChartId =
  | 'production'
  | 'eggWeight'
  | 'mortality'
  | 'feedIntake'
  | 'eggMass'
  | 'qualityOrFc';

export type ChartViewMode = 'auto' | 'bars' | 'lines';

export interface ChartRow extends ComputedWeeklyRecord {
  prevProductionDelta: number | null;
  prevEggWeightDelta: number | null;
  prevFeedDelta: number | null;
  prevMortDelta: number | null;
  cumMortality: number;
  estDailyEggs: number | null;
  feedStdUpper: number | null;
  feedStdLower: number | null;
  weekDateRange: string;
}

export interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: ChartRow }>;
  metric: 'production' | 'eggWeight' | 'mortality' | 'feedIntake' | 'eggMass' | 'fc';
  hintText?: string;
}

export function RichChartTooltip({
  active,
  payload,
  metric,
  hintText = 'Clic en la gráfica para hacer zoom',
}: CustomTooltipProps) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;

  let title = '';
  let actualLabel = '—';
  let stdLabel = '—';
  let vsStd: number | null = null;
  let vsPrev: number | null = null;
  let unit = '';
  let decimals = 1;
  let extraLine: string | null = null;

  if (metric === 'production') {
    title = '% Producción';
    unit = '%';
    decimals = 1;
    actualLabel = row.productionActual !== null ? `${formatNumber(row.productionActual, 1)}%` : '—';
    stdLabel = row.productionStd !== null ? `${formatNumber(row.productionStd, 1)}%` : '—';
    vsStd = row.productionDelta;
    vsPrev = row.prevProductionDelta;
    if (row.estDailyEggs !== null) {
      extraLine = `~${formatInt(row.estDailyEggs)} huevos/día estimados`;
    }
  } else if (metric === 'eggWeight') {
    title = 'Peso de Huevo';
    unit = 'g';
    decimals = 1;
    actualLabel = row.eggWeightActual !== null ? `${formatNumber(row.eggWeightActual, 1)} g` : '—';
    stdLabel = row.eggWeightStd !== null ? `${formatNumber(row.eggWeightStd, 1)} g` : '—';
    vsStd = row.eggWeightDelta;
    vsPrev = row.prevEggWeightDelta;
  } else if (metric === 'mortality') {
    title = 'Mortalidad Semanal';
    unit = '%';
    decimals = 3;
    actualLabel = row.mortalityActual !== null ? `${formatNumber(row.mortalityActual, 3)}%` : '—';
    stdLabel = row.mortalityStd !== null ? `${formatNumber(row.mortalityStd, 2)}%` : '—';
    vsStd =
      row.mortalityActual !== null && row.mortalityStd !== null
        ? round(row.mortalityActual - row.mortalityStd, 3)
        : null;
    vsPrev = row.prevMortDelta;
    extraLine = `Acumulada del lote: ${formatNumber(row.cumMortality, 2)}%`;
  } else if (metric === 'feedIntake') {
    title = 'Consumo de Alimento';
    unit = 'g/d';
    decimals = 1;
    actualLabel = row.feedIntakeActual !== null ? `${formatNumber(row.feedIntakeActual, 0)} g/d` : '—';
    stdLabel = row.feedIntakeStd !== null ? `${formatNumber(row.feedIntakeStd, 0)} g/d` : '—';
    vsStd = row.feedIntakeDelta;
    vsPrev = row.prevFeedDelta;
  } else if (metric === 'eggMass') {
    title = 'Masa de Huevo';
    unit = 'g/d';
    decimals = 1;
    actualLabel = row.eggMassActual !== null ? `${formatNumber(row.eggMassActual, 1)} g/d` : '—';
    stdLabel = row.eggMassStd !== null ? `${formatNumber(row.eggMassStd, 1)} g/d` : '—';
    vsStd =
      row.eggMassActual !== null && row.eggMassStd !== null
        ? round(row.eggMassActual - row.eggMassStd, 1)
        : null;
  } else if (metric === 'fc') {
    title = 'Conversión (FC)';
    unit = '';
    decimals = 2;
    actualLabel = row.fcActual !== null ? formatNumber(row.fcActual, 2) : '—';
    stdLabel = row.fcStd !== null ? formatNumber(row.fcStd, 2) : '—';
    vsStd =
      row.fcActual !== null && row.fcStd !== null ? round(row.fcActual - row.fcStd, 2) : null;
  }

  const formatDelta = (val: number | null) => {
    if (val === null) return null;
    return `${val > 0 ? '+' : ''}${formatNumber(val, decimals)}${unit ? ` ${unit}` : ''}`;
  };

  return (
    <div className="bg-white border border-[#DFE3DD] rounded-lg px-3.5 py-2.5 shadow-sm text-xs min-w-[215px]">
      <div className="flex items-center justify-between gap-3 pb-1.5 mb-1.5 border-b border-[#ECEFE9]">
        <div>
          <div className="font-semibold text-[#14211D]">{title}</div>
          <div className="text-[11px] text-[#76847E]">{row.weekDateRange}</div>
        </div>
        <span className="font-mono font-semibold text-[#14211D] tabular-nums">
          Sem {row.ageWeek}
        </span>
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between gap-4">
          <span className="text-[#51605A]">Actual</span>
          <span className="font-mono font-semibold text-[#14211D] tabular-nums">{actualLabel}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-[#51605A]">Estándar</span>
          <span className="font-mono text-[#51605A] tabular-nums">{stdLabel}</span>
        </div>
        {vsStd !== null && (
          <div className="flex items-center justify-between gap-4">
            <span className="text-[#51605A]">Vs. estándar</span>
            <span
              className={`font-mono font-medium tabular-nums ${
                metric === 'mortality'
                  ? vsStd > 0
                    ? 'text-[#DC2626]'
                    : 'text-[#16A34A]'
                  : metric === 'fc'
                  ? vsStd > 0.1
                    ? 'text-[#DC2626]'
                    : vsStd <= 0
                    ? 'text-[#16A34A]'
                    : 'text-[#D97706]'
                  : metric === 'production'
                  ? vsStd >= -1
                    ? 'text-[#16A34A]'
                    : vsStd >= -5
                    ? 'text-[#D97706]'
                    : 'text-[#DC2626]'
                  : Math.abs(vsStd) <= (metric === 'feedIntake' ? 6 : 2.5)
                  ? 'text-[#16A34A]'
                  : 'text-[#D97706]'
              }`}
            >
              {formatDelta(vsStd)}
            </span>
          </div>
        )}
        {vsPrev !== null && (
          <div className="flex items-center justify-between gap-4">
            <span className="text-[#76847E]">Vs. sem. anterior</span>
            <span className="font-mono text-[#51605A] tabular-nums">{formatDelta(vsPrev)}</span>
          </div>
        )}
      </div>

      {extraLine && (
        <div className="mt-1.5 pt-1.5 border-t border-[#ECEFE9] text-[11px] text-[#51605A] font-mono tabular-nums">
          {extraLine}
        </div>
      )}

      {(row.feedPhase || row.notes) && (
        <div className="mt-1.5 pt-1.5 border-t border-[#ECEFE9] text-[11px] text-[#51605A] space-y-0.5 max-w-[240px]">
          {row.feedPhase && <div>Fase: {row.feedPhase}</div>}
          {row.notes && <div className="text-[#14211D] leading-snug">{row.notes}</div>}
        </div>
      )}

      {hintText && <div className="mt-1.5 text-[10px] text-[#76847E]">{hintText}</div>}
    </div>
  );
}

export function computeAxisDomain(
  values: Array<number | null | undefined>,
  autoZoom: boolean,
  fallback: [number, number],
  pad: number,
  hardMin = 0,
  hardMax = 200
): [number, number] {
  if (!autoZoom) return fallback;
  const nums = values.filter((v): v is number => v !== null && v !== undefined && Number.isFinite(v));
  if (nums.length === 0) return fallback;
  const minVal = Math.min(...nums);
  const maxVal = Math.max(...nums);
  const lo = Math.max(hardMin, Math.floor(minVal - pad));
  const hi = Math.min(hardMax, Math.ceil(maxVal + pad));
  if (hi - lo < pad * 1.5) return fallback;
  return [lo, hi];
}

interface ChartZoomModalProps {
  chartId: ZoomChartId;
  flock: Flock;
  records: ChartRow[];
  eventMarkers: PhaseChangeMarker[];
  hasEggQualityMode: boolean;
  initialChartMode: ChartViewMode;
  initialAutoZoomY: boolean;
  initialShowCumMortality: boolean;
  onChangeChart: (id: ZoomChartId) => void;
  onClose: () => void;
  onEditWeek: (week: number) => void;
}

const CHART_TABS: Array<{ id: ZoomChartId; label: string }> = [
  { id: 'production', label: '% Producción' },
  { id: 'eggWeight', label: 'Peso Huevo' },
  { id: 'mortality', label: 'Mortalidad' },
  { id: 'feedIntake', label: 'Consumo' },
  { id: 'eggMass', label: 'Masa Huevo' },
  { id: 'qualityOrFc', label: 'FC / Calidad' },
];

export function ChartZoomModal({
  chartId,
  flock,
  records,
  eventMarkers,
  hasEggQualityMode,
  initialChartMode,
  initialAutoZoomY,
  initialShowCumMortality,
  onChangeChart,
  onClose,
  onEditWeek,
}: ChartZoomModalProps) {
  const baseRecords = useMemo(() => {
    if (chartId === 'qualityOrFc' && !hasEggQualityMode) {
      return records.filter(
        (r) =>
          (r.fcActual === null || r.fcActual <= 4.5) &&
          (r.fcStd === null || r.fcStd <= 4.5)
      );
    }
    return records;
  }, [chartId, hasEggQualityMode, records]);

  const [startIdx, setStartIdx] = useState(0);
  const [endIdx, setEndIdx] = useState(Math.max(0, baseRecords.length - 1));
  const [chartMode, setChartMode] = useState<ChartViewMode>(initialChartMode);
  const [autoZoomY, setAutoZoomY] = useState(initialAutoZoomY);
  const [showCumMortality, setShowCumMortality] = useState(initialShowCumMortality);
  const [dragOrigin, setDragOrigin] = useState<number | null>(null);
  const [dragCurrent, setDragCurrent] = useState<number | null>(null);
  const [inspectedWeek, setInspectedWeek] = useState<number | null>(null);

  // Reset horizontal zoom bounds whenever baseRecords or chartId changes
  useEffect(() => {
    setStartIdx(0);
    setEndIdx(Math.max(0, baseRecords.length - 1));
    setDragOrigin(null);
    setDragCurrent(null);
    const lastActual = [...baseRecords].reverse().find((r) => r.hasActualData);
    setInspectedWeek(lastActual?.ageWeek ?? baseRecords[baseRecords.length - 1]?.ageWeek ?? null);
  }, [baseRecords, chartId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const safeStart = Math.max(0, Math.min(startIdx, Math.max(0, baseRecords.length - 1)));
  const safeEnd = Math.max(safeStart, Math.min(endIdx, Math.max(0, baseRecords.length - 1)));
  const zoomedRecords = useMemo(
    () => baseRecords.slice(safeStart, safeEnd + 1),
    [baseRecords, safeStart, safeEnd]
  );

  const isHorizontalZoomed = safeStart > 0 || safeEnd < baseRecords.length - 1;

  const zoomInStep = () => {
    const span = safeEnd - safeStart + 1;
    if (span <= 4) return;
    const cut = Math.max(1, Math.floor(span * 0.2));
    const nextStart = Math.min(safeEnd - 3, safeStart + Math.floor(cut / 2));
    const nextEnd = Math.max(nextStart + 3, safeEnd - Math.ceil(cut / 2));
    setStartIdx(nextStart);
    setEndIdx(nextEnd);
  };

  const zoomOutStep = () => {
    const span = safeEnd - safeStart + 1;
    const expand = Math.max(2, Math.floor(span * 0.35));
    const nextStart = Math.max(0, safeStart - Math.floor(expand / 2));
    const nextEnd = Math.min(baseRecords.length - 1, safeEnd + Math.ceil(expand / 2));
    setStartIdx(nextStart);
    setEndIdx(nextEnd);
  };

  const resetZoom = () => {
    setStartIdx(0);
    setEndIdx(Math.max(0, baseRecords.length - 1));
  };

  const zoomLastN = (count: number) => {
    const end = Math.max(0, baseRecords.length - 1);
    const start = Math.max(0, end - count + 1);
    setStartIdx(start);
    setEndIdx(end);
  };

  const useBarsForContinuous =
    chartMode === 'bars' || (chartMode === 'auto' && zoomedRecords.length <= 20);
  const useBarsForMortality = chartMode !== 'lines';
  const showDirectLabels = zoomedRecords.length <= 18;
  const barSize = zoomedRecords.length <= 6 ? 48 : zoomedRecords.length <= 16 ? 26 : 16;

  // Dynamic Y domains computed specifically on the zoomed slice
  const prodDomain = useMemo(
    () =>
      computeAxisDomain(
        zoomedRecords.flatMap((r) => [r.productionActual, r.productionStd]),
        autoZoomY,
        [0, 100],
        3,
        0,
        100
      ),
    [zoomedRecords, autoZoomY]
  );

  const eggWeightDomain = useMemo(
    () =>
      computeAxisDomain(
        zoomedRecords.flatMap((r) => [r.eggWeightActual, r.eggWeightStd]),
        autoZoomY,
        [35, 70],
        1.5,
        30,
        75
      ),
    [zoomedRecords, autoZoomY]
  );

  const feedDomain = useMemo(
    () =>
      computeAxisDomain(
        zoomedRecords.flatMap((r) => [r.feedIntakeActual, r.feedIntakeStd]),
        autoZoomY,
        [45, 125],
        4,
        35,
        140
      ),
    [zoomedRecords, autoZoomY]
  );

  const eggMassDomain = useMemo(
    () =>
      computeAxisDomain(
        zoomedRecords.flatMap((r) => [r.eggMassActual, r.eggMassStd]),
        autoZoomY,
        [0, 65],
        3,
        0,
        75
      ),
    [zoomedRecords, autoZoomY]
  );

  const fcDomain = useMemo(() => {
    if (!autoZoomY) return [1.4, 3.6] as [number, number];
    const nums = zoomedRecords
      .flatMap((r) => [r.fcActual, r.fcStd])
      .filter((v): v is number => v !== null && Number.isFinite(v));
    if (nums.length === 0) return [1.4, 3.6] as [number, number];
    const minVal = Math.min(...nums);
    const maxVal = Math.max(...nums);
    return [
      Math.max(1.2, Number((minVal - 0.15).toFixed(1))),
      Math.min(4.5, Number((maxVal + 0.15).toFixed(1))),
    ] as [number, number];
  }, [zoomedRecords, autoZoomY]);

  const handleMouseDown = (state: { activeLabel?: string | number }) => {
    const wk = Number(state?.activeLabel);
    if (Number.isFinite(wk)) {
      setDragOrigin(wk);
      setDragCurrent(wk);
    }
  };

  const handleMouseMove = (state: { activeLabel?: string | number }) => {
    if (dragOrigin === null) return;
    const wk = Number(state?.activeLabel);
    if (Number.isFinite(wk)) {
      setDragCurrent(wk);
    }
  };

  const handleMouseUp = () => {
    if (dragOrigin === null) return;
    const endWk = dragCurrent ?? dragOrigin;
    const loWk = Math.min(dragOrigin, endWk);
    const hiWk = Math.max(dragOrigin, endWk);

    if (hiWk - loWk >= 2) {
      const nextStart = baseRecords.findIndex((r) => r.ageWeek >= loWk);
      let nextEnd = -1;
      for (let i = baseRecords.length - 1; i >= 0; i--) {
        if (baseRecords[i].ageWeek <= hiWk) {
          nextEnd = i;
          break;
        }
      }
      if (nextStart !== -1 && nextEnd > nextStart) {
        setStartIdx(nextStart);
        setEndIdx(nextEnd);
      }
    } else {
      setInspectedWeek(dragOrigin);
    }
    setDragOrigin(null);
    setDragCurrent(null);
  };

  const dragLeft =
    dragOrigin !== null && dragCurrent !== null ? Math.min(dragOrigin, dragCurrent) : null;
  const dragRight =
    dragOrigin !== null && dragCurrent !== null ? Math.max(dragOrigin, dragCurrent) : null;

  const inspectedRow = useMemo(
    () =>
      zoomedRecords.find((r) => r.ageWeek === inspectedWeek) ??
      zoomedRecords[zoomedRecords.length - 1] ??
      null,
    [zoomedRecords, inspectedWeek]
  );

  const visibleEventMarkers = useMemo(() => {
    if (zoomedRecords.length === 0) return [];
    const lo = zoomedRecords[0].ageWeek;
    const hi = zoomedRecords[zoomedRecords.length - 1].ageWeek;
    return eventMarkers.filter((m) => m.week >= lo && m.week <= hi);
  }, [eventMarkers, zoomedRecords]);

  const currentTabIdx = CHART_TABS.findIndex((t) => t.id === chartId);
  const goPrevChart = () => {
    const prev = CHART_TABS[(currentTabIdx - 1 + CHART_TABS.length) % CHART_TABS.length];
    onChangeChart(prev.id);
  };
  const goNextChart = () => {
    const next = CHART_TABS[(currentTabIdx + 1) % CHART_TABS.length];
    onChangeChart(next.id);
  };

  const meta = (() => {
    switch (chartId) {
      case 'production':
        return {
          title: '% Producción',
          subtitle: `Actual vs. estándar ${flock.lineage} · eje ${prodDomain[0]}–${prodDomain[1]}%`,
          icon: <TrendingUp className="w-4 h-4" />,
          iconClass: 'bg-[#EAF3EE] text-[#1F6F4A]',
          tooltipMetric: 'production' as const,
        };
      case 'eggWeight':
        return {
          title: 'Peso de Huevo (g)',
          subtitle: `Peso promedio semanal vs. meta · eje ${eggWeightDomain[0]}–${eggWeightDomain[1]} g`,
          icon: <Egg className="w-4 h-4" />,
          iconClass: 'bg-[#EBF3F4] text-[#2C6B74]',
          tooltipMetric: 'eggWeight' as const,
        };
      case 'mortality':
        return {
          title: 'Mortalidad Semanal (%)',
          subtitle: `Límite estándar 0.10%${showCumMortality ? ' · incluye mortalidad acumulada %' : ''}`,
          icon: <HeartPulse className="w-4 h-4" />,
          iconClass: 'bg-[#FEF2F2] text-[#DC2626]',
          tooltipMetric: 'mortality' as const,
        };
      case 'feedIntake':
        return {
          title: 'Consumo de Alimento (g/d)',
          subtitle: `Ingesta diaria vs. meta · eje ${feedDomain[0]}–${feedDomain[1]} g/d`,
          icon: <Wheat className="w-4 h-4" />,
          iconClass: 'bg-[#EEF0F6] text-[#3F4E75]',
          tooltipMetric: 'feedIntake' as const,
        };
      case 'eggMass':
        return {
          title: 'Masa de Huevo (g/d)',
          subtitle: `Calculada (% producción × peso de huevo) · eje ${eggMassDomain[0]}–${eggMassDomain[1]} g/d`,
          icon: <Scale className="w-4 h-4" />,
          iconClass: 'bg-[#EAF3EE] text-[#1F6F4A]',
          tooltipMetric: 'eggMass' as const,
        };
      case 'qualityOrFc':
        return hasEggQualityMode
          ? {
              title: 'Calidad de Huevo (%)',
              subtitle: 'Porcentaje semanal de huevo fisurado, frágil y sucio',
              icon: <ShieldAlert className="w-4 h-4" />,
              iconClass: 'bg-[#FBF3EA] text-[#C46A1C]',
              tooltipMetric: 'fc' as const,
            }
          : {
              title: 'Conversión Alimenticia (FC)',
              subtitle: `g alimento / g masa de huevo · eje ${fcDomain[0]}–${fcDomain[1]}`,
              icon: <ArrowLeftRight className="w-4 h-4" />,
              iconClass: 'bg-[#FBF3EA] text-[#C46A1C]',
              tooltipMetric: 'fc' as const,
            };
    }
  })();

  const zoomRangeSummary =
    zoomedRecords.length > 0
      ? `Sem ${zoomedRecords[0].ageWeek}–${zoomedRecords[zoomedRecords.length - 1].ageWeek} (${zoomedRecords.length} sem)`
      : 'Sin datos';

  return (
    <div
      className="fixed inset-0 z-50 bg-[#14211D]/45 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-5"
      onClick={onClose}
    >
      <div
        className="bg-white border border-[#DFE3DD] rounded-2xl w-full max-w-6xl max-h-[95vh] flex flex-col overflow-hidden shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-[#ECEFE9] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${meta.iconClass}`}>
              {meta.icon}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#51605A]">
                <span className="font-medium text-[#14211D]">{flock.name}</span>
                <span aria-hidden="true">·</span>
                <span>{flock.company}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{zoomRangeSummary}</span>
              </div>
              <h2 className="text-lg font-semibold text-[#14211D] truncate">{meta.title}</h2>
              <p className="text-xs text-[#76847E] truncate">{meta.subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={goPrevChart}
              aria-label="Gráfica anterior"
              className="p-2 rounded-lg border border-[#DFE3DD] text-[#51605A] hover:text-[#14211D] hover:bg-[#F6F7F5] transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={goNextChart}
              aria-label="Siguiente gráfica"
              className="p-2 rounded-lg border border-[#DFE3DD] text-[#51605A] hover:text-[#14211D] hover:bg-[#F6F7F5] transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar zoom"
              className="p-2 rounded-lg border border-[#DFE3DD] text-[#51605A] hover:text-[#14211D] hover:bg-[#F6F7F5] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Chart Switcher + Zoom Controls Toolbar */}
        <div className="px-4 sm:px-6 py-2.5 bg-[#F8FAF7] border-b border-[#ECEFE9] flex flex-wrap items-center justify-between gap-3">
          {/* Quick switch between the 6 charts */}
          <div className="flex items-center gap-1 overflow-x-auto">
            {CHART_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeChart(tab.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  chartId === tab.id
                    ? 'bg-[#1F6F4A] text-white'
                    : 'text-[#51605A] hover:text-[#14211D] hover:bg-[#ECEFE9]'
                }`}
              >
                {tab.id === 'qualityOrFc'
                  ? hasEggQualityMode
                    ? 'Calidad Huevo'
                    : 'Conversión (FC)'
                  : tab.label}
              </button>
            ))}
          </div>

          {/* Interactive Zoom Buttons & View Controls */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="inline-flex items-center border border-[#DFE3DD] bg-white rounded-md overflow-hidden">
              <button
                type="button"
                onClick={zoomInStep}
                disabled={zoomedRecords.length <= 4}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[#14211D] hover:bg-[#F6F7F5] disabled:opacity-40 transition-colors cursor-pointer"
                title="Acercar"
              >
                <ZoomIn className="w-3.5 h-3.5 text-[#1F6F4A]" />
                <span>Acercar</span>
              </button>
              <button
                type="button"
                onClick={zoomOutStep}
                disabled={!isHorizontalZoomed}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[#14211D] border-l border-[#ECEFE9] hover:bg-[#F6F7F5] disabled:opacity-40 transition-colors cursor-pointer"
                title="Alejar"
              >
                <ZoomOut className="w-3.5 h-3.5 text-[#51605A]" />
                <span>Alejar</span>
              </button>
              {isHorizontalZoomed && (
                <button
                  type="button"
                  onClick={resetZoom}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[#1F6F4A] font-medium border-l border-[#ECEFE9] hover:bg-[#EAF3EE] transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Ver todo</span>
                </button>
              )}
            </div>

            {baseRecords.length > 16 && (
              <button
                type="button"
                onClick={() => zoomLastN(16)}
                className="px-2 py-1 rounded-md border border-[#DFE3DD] bg-white text-[#51605A] hover:text-[#14211D] cursor-pointer"
              >
                Últ. 16
              </button>
            )}
            {baseRecords.length > 8 && (
              <button
                type="button"
                onClick={() => zoomLastN(8)}
                className="px-2 py-1 rounded-md border border-[#DFE3DD] bg-white text-[#51605A] hover:text-[#14211D] cursor-pointer"
              >
                Últ. 8
              </button>
            )}

            <div className="inline-flex items-center p-0.5 bg-[#ECEFE9] rounded-md">
              {(['auto', 'bars', 'lines'] as ChartViewMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setChartMode(m)}
                  className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                    chartMode === m
                      ? 'bg-white text-[#14211D] shadow-xs'
                      : 'text-[#51605A] hover:text-[#14211D]'
                  }`}
                >
                  {m === 'auto' ? 'Auto' : m === 'bars' ? 'Barras' : 'Curvas'}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setAutoZoomY((v) => !v)}
              className={`px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors cursor-pointer ${
                autoZoomY
                  ? 'bg-[#EAF3EE] border-[#B6D6C5] text-[#1F6F4A]'
                  : 'bg-white border-[#DFE3DD] text-[#51605A]'
              }`}
            >
              Eje Y auto
            </button>

            {chartId === 'mortality' && (
              <button
                type="button"
                onClick={() => setShowCumMortality((v) => !v)}
                className={`px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors cursor-pointer ${
                  showCumMortality
                    ? 'bg-[#EEF0F6] border-[#CBD2E1] text-[#3F4E75]'
                    : 'bg-white border-[#DFE3DD] text-[#51605A]'
                }`}
              >
                Acumulada
              </button>
            )}
          </div>
        </div>

        {/* Main Expanded Chart Canvas */}
        <div className="p-4 sm:px-6 sm:pt-5 sm:pb-3 flex-1 min-h-0 flex flex-col gap-3 overflow-y-auto">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#76847E]">
            <span>
              Arrastra horizontalmente sobre la gráfica para hacer zoom en un rango exacto, o haz clic en una semana para ver su detalle.
            </span>
            {dragLeft !== null && dragRight !== null && dragRight - dragLeft >= 2 && (
              <span className="font-mono font-medium text-[#1F6F4A]">
                Seleccionando Sem {dragLeft} – Sem {dragRight}
              </span>
            )}
          </div>

          <div className="h-[340px] sm:h-[410px] w-full select-none">
            <ResponsiveContainer width="100%" height="100%">
              {chartId === 'production' ? (
                <ComposedChart
                  data={zoomedRecords}
                  margin={{ top: 22, right: 16, left: -8, bottom: 4 }}
                  onMouseDown={handleMouseDown}
                  onMouseMove={handleMouseMove}
                  onMouseUp={handleMouseUp}
                >
                  <defs>
                    <linearGradient id="zoomProdAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#1F6F4A" stopOpacity={0.2} />
                      <stop offset="95%" stopColor="#1F6F4A" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#ECEFE9" />
                  <XAxis
                    dataKey="ageWeek"
                    tick={{ fontSize: 11, fill: '#51605A', fontFamily: 'IBM Plex Mono' }}
                    axisLine={{ stroke: '#DFE3DD' }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={prodDomain}
                    tick={{ fontSize: 11, fill: '#51605A', fontFamily: 'IBM Plex Mono' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    content={
                      <RichChartTooltip
                        metric="production"
                        hintText="Arrastra para hacer zoom · clic para inspeccionar"
                      />
                    }
                  />
                  {visibleEventMarkers.map((m, idx) => (
                    <ReferenceLine
                      key={`zpm-${idx}`}
                      x={m.week}
                      stroke="#64748B"
                      strokeDasharray="3 3"
                      strokeOpacity={0.6}
                      label={{
                        value: m.kind === 'phase' ? m.label : 'Nota',
                        position: 'top',
                        fill: '#51605A',
                        fontSize: 10,
                      }}
                    />
                  ))}
                  {useBarsForContinuous ? (
                    <Bar dataKey="productionActual" radius={[4, 4, 0, 0]} barSize={barSize}>
                      {zoomedRecords.map((r) => (
                        <Cell key={r.ageWeek} fill={getProductionBarColor(r)} />
                      ))}
                      {showDirectLabels && (
                        <LabelList
                          dataKey="productionActual"
                          position="top"
                          formatter={(v) => (typeof v === 'number' ? formatNumber(v, 1) : '')}
                          style={{ fontSize: 11, fill: '#14211D', fontFamily: 'IBM Plex Mono' }}
                        />
                      )}
                    </Bar>
                  ) : (
                    <Area
                      type="monotone"
                      dataKey="productionActual"
                      stroke="#1F6F4A"
                      strokeWidth={2.5}
                      fill="url(#zoomProdAreaGrad)"
                      dot={{ r: zoomedRecords.length <= 30 ? 3 : 0, fill: '#1F6F4A' }}
                      activeDot={{ r: 5, fill: '#1F6F4A' }}
                      connectNulls
                    />
                  )}
                  <Line
                    type="monotone"
                    dataKey="productionStd"
                    stroke="#C46A1C"
                    strokeWidth={2.2}
                    strokeDasharray={useBarsForContinuous ? undefined : '5 4'}
                    dot={zoomedRecords.length <= 16 ? { r: 3.5, fill: '#C46A1C' } : false}
                    connectNulls
                  />
                  {dragLeft !== null && dragRight !== null && dragRight > dragLeft && (
                    <ReferenceArea
                      x1={dragLeft}
                      x2={dragRight}
                      fill="#1F6F4A"
                      fillOpacity={0.14}
                      strokeOpacity={0.4}
                    />
                  )}
                </ComposedChart>
              ) : chartId === 'eggWeight' ? (
                <ComposedChart
                  data={zoomedRecords}
                  margin={{ top: 22, right: 16, left: -8, bottom: 4 }}
                  onMouseDown={handleMouseDown}
                  onMouseMove={handleMouseMove}
                  onMouseUp={handleMouseUp}
                >
                  <defs>
                    <linearGradient id="zoomEggAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2C6B74" stopOpacity={0.2} />
                      <stop offset="95%" stopColor="#2C6B74" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#ECEFE9" />
                  <XAxis
                    dataKey="ageWeek"
                    tick={{ fontSize: 11, fill: '#51605A', fontFamily: 'IBM Plex Mono' }}
                    axisLine={{ stroke: '#DFE3DD' }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={eggWeightDomain}
                    tick={{ fontSize: 11, fill: '#51605A', fontFamily: 'IBM Plex Mono' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    content={
                      <RichChartTooltip
                        metric="eggWeight"
                        hintText="Arrastra para hacer zoom · clic para inspeccionar"
                      />
                    }
                  />
                  {useBarsForContinuous ? (
                    <Bar dataKey="eggWeightActual" radius={[4, 4, 0, 0]} barSize={barSize}>
                      {zoomedRecords.map((r) => (
                        <Cell key={r.ageWeek} fill={getEggWeightBarColor(r)} />
                      ))}
                      {showDirectLabels && (
                        <LabelList
                          dataKey="eggWeightActual"
                          position="top"
                          formatter={(v) => (typeof v === 'number' ? formatNumber(v, 1) : '')}
                          style={{ fontSize: 11, fill: '#14211D', fontFamily: 'IBM Plex Mono' }}
                        />
                      )}
                    </Bar>
                  ) : (
                    <Area
                      type="monotone"
                      dataKey="eggWeightActual"
                      stroke="#2C6B74"
                      strokeWidth={2.5}
                      fill="url(#zoomEggAreaGrad)"
                      dot={{ r: zoomedRecords.length <= 30 ? 3 : 0, fill: '#2C6B74' }}
                      activeDot={{ r: 5, fill: '#2C6B74' }}
                      connectNulls
                    />
                  )}
                  <Line
                    type="monotone"
                    dataKey="eggWeightStd"
                    stroke="#C46A1C"
                    strokeWidth={2.2}
                    strokeDasharray={useBarsForContinuous ? undefined : '5 4'}
                    dot={zoomedRecords.length <= 16 ? { r: 3.5, fill: '#C46A1C' } : false}
                    connectNulls
                  />
                  {dragLeft !== null && dragRight !== null && dragRight > dragLeft && (
                    <ReferenceArea x1={dragLeft} x2={dragRight} fill="#2C6B74" fillOpacity={0.14} />
                  )}
                </ComposedChart>
              ) : chartId === 'mortality' ? (
                <ComposedChart
                  data={zoomedRecords}
                  margin={{ top: 22, right: showCumMortality ? 10 : 16, left: -8, bottom: 4 }}
                  onMouseDown={handleMouseDown}
                  onMouseMove={handleMouseMove}
                  onMouseUp={handleMouseUp}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#ECEFE9" />
                  <XAxis
                    dataKey="ageWeek"
                    tick={{ fontSize: 11, fill: '#51605A', fontFamily: 'IBM Plex Mono' }}
                    axisLine={{ stroke: '#DFE3DD' }}
                    tickLine={false}
                  />
                  <YAxis
                    yAxisId="left"
                    domain={[0, 'auto']}
                    tick={{ fontSize: 11, fill: '#51605A', fontFamily: 'IBM Plex Mono' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  {showCumMortality && (
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      domain={[0, 'auto']}
                      tickFormatter={(v) => `${v}%`}
                      tick={{ fontSize: 11, fill: '#51605A', fontFamily: 'IBM Plex Mono' }}
                      axisLine={false}
                      tickLine={false}
                    />
                  )}
                  <Tooltip
                    content={
                      <RichChartTooltip
                        metric="mortality"
                        hintText="Arrastra para hacer zoom · clic para inspeccionar"
                      />
                    }
                  />
                  <ReferenceLine
                    yAxisId="left"
                    y={0.1}
                    stroke="#DC2626"
                    strokeDasharray="4 4"
                    strokeWidth={1.6}
                    label={{ value: 'Límite 0.10%', position: 'insideTopRight', fill: '#DC2626', fontSize: 10 }}
                  />
                  {useBarsForMortality ? (
                    <Bar yAxisId="left" dataKey="mortalityActual" radius={[4, 4, 0, 0]} barSize={barSize}>
                      {zoomedRecords.map((r) => (
                        <Cell key={r.ageWeek} fill={getMortalityBarColor(r)} />
                      ))}
                      {showDirectLabels && (
                        <LabelList
                          dataKey="mortalityActual"
                          position="top"
                          formatter={(v) => (typeof v === 'number' ? formatNumber(v, 3) : '')}
                          style={{ fontSize: 10, fill: '#14211D', fontFamily: 'IBM Plex Mono' }}
                        />
                      )}
                    </Bar>
                  ) : (
                    <Line
                      yAxisId="left"
                      type="monotone"
                      dataKey="mortalityActual"
                      stroke="#DC2626"
                      strokeWidth={2.2}
                      dot={{ r: 3, fill: '#DC2626' }}
                      connectNulls
                    />
                  )}
                  {showCumMortality && (
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="cumMortality"
                      stroke="#475569"
                      strokeWidth={2}
                      dot={false}
                      connectNulls
                    />
                  )}
                  {dragLeft !== null && dragRight !== null && dragRight > dragLeft && (
                    <ReferenceArea
                      yAxisId="left"
                      x1={dragLeft}
                      x2={dragRight}
                      fill="#DC2626"
                      fillOpacity={0.12}
                    />
                  )}
                </ComposedChart>
              ) : chartId === 'feedIntake' ? (
                <ComposedChart
                  data={zoomedRecords}
                  margin={{ top: 22, right: 16, left: -8, bottom: 4 }}
                  onMouseDown={handleMouseDown}
                  onMouseMove={handleMouseMove}
                  onMouseUp={handleMouseUp}
                >
                  <defs>
                    <linearGradient id="zoomFeedAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#3F4E75" stopOpacity={0.2} />
                      <stop offset="95%" stopColor="#3F4E75" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#ECEFE9" />
                  <XAxis
                    dataKey="ageWeek"
                    tick={{ fontSize: 11, fill: '#51605A', fontFamily: 'IBM Plex Mono' }}
                    axisLine={{ stroke: '#DFE3DD' }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={feedDomain}
                    tick={{ fontSize: 11, fill: '#51605A', fontFamily: 'IBM Plex Mono' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    content={
                      <RichChartTooltip
                        metric="feedIntake"
                        hintText="Arrastra para hacer zoom · clic para inspeccionar"
                      />
                    }
                  />
                  {!useBarsForContinuous && (
                    <>
                      <Line
                        type="monotone"
                        dataKey="feedStdUpper"
                        stroke="#C46A1C"
                        strokeOpacity={0.28}
                        strokeDasharray="2 3"
                        dot={false}
                        isAnimationActive={false}
                        connectNulls
                      />
                      <Line
                        type="monotone"
                        dataKey="feedStdLower"
                        stroke="#C46A1C"
                        strokeOpacity={0.28}
                        strokeDasharray="2 3"
                        dot={false}
                        isAnimationActive={false}
                        connectNulls
                      />
                    </>
                  )}
                  {useBarsForContinuous ? (
                    <Bar dataKey="feedIntakeActual" radius={[4, 4, 0, 0]} barSize={barSize}>
                      {zoomedRecords.map((r) => (
                        <Cell key={r.ageWeek} fill={getFeedIntakeBarColor(r)} />
                      ))}
                      {showDirectLabels && (
                        <LabelList
                          dataKey="feedIntakeActual"
                          position="top"
                          formatter={(v) => (typeof v === 'number' ? formatNumber(v, 0) : '')}
                          style={{ fontSize: 11, fill: '#14211D', fontFamily: 'IBM Plex Mono' }}
                        />
                      )}
                    </Bar>
                  ) : (
                    <Area
                      type="monotone"
                      dataKey="feedIntakeActual"
                      stroke="#3F4E75"
                      strokeWidth={2.5}
                      fill="url(#zoomFeedAreaGrad)"
                      dot={{ r: zoomedRecords.length <= 30 ? 3 : 0, fill: '#3F4E75' }}
                      activeDot={{ r: 5, fill: '#3F4E75' }}
                      connectNulls
                    />
                  )}
                  <Line
                    type="monotone"
                    dataKey="feedIntakeStd"
                    stroke="#C46A1C"
                    strokeWidth={2.2}
                    strokeDasharray={useBarsForContinuous ? undefined : '5 4'}
                    dot={zoomedRecords.length <= 16 ? { r: 3.5, fill: '#C46A1C' } : false}
                    connectNulls
                  />
                  {dragLeft !== null && dragRight !== null && dragRight > dragLeft && (
                    <ReferenceArea x1={dragLeft} x2={dragRight} fill="#3F4E75" fillOpacity={0.14} />
                  )}
                </ComposedChart>
              ) : chartId === 'eggMass' ? (
                <ComposedChart
                  data={zoomedRecords}
                  margin={{ top: 22, right: 16, left: -8, bottom: 4 }}
                  onMouseDown={handleMouseDown}
                  onMouseMove={handleMouseMove}
                  onMouseUp={handleMouseUp}
                >
                  <defs>
                    <linearGradient id="zoomMassAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#1F6F4A" stopOpacity={0.2} />
                      <stop offset="95%" stopColor="#1F6F4A" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#ECEFE9" />
                  <XAxis
                    dataKey="ageWeek"
                    tick={{ fontSize: 11, fill: '#51605A', fontFamily: 'IBM Plex Mono' }}
                    axisLine={{ stroke: '#DFE3DD' }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={eggMassDomain}
                    tick={{ fontSize: 11, fill: '#51605A', fontFamily: 'IBM Plex Mono' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    content={
                      <RichChartTooltip
                        metric="eggMass"
                        hintText="Arrastra para hacer zoom · clic para inspeccionar"
                      />
                    }
                  />
                  {useBarsForContinuous ? (
                    <Bar
                      dataKey="eggMassActual"
                      fill="#1F6F4A"
                      fillOpacity={0.85}
                      radius={[4, 4, 0, 0]}
                      barSize={barSize}
                    >
                      {showDirectLabels && (
                        <LabelList
                          dataKey="eggMassActual"
                          position="top"
                          formatter={(v) => (typeof v === 'number' ? formatNumber(v, 1) : '')}
                          style={{ fontSize: 11, fill: '#14211D', fontFamily: 'IBM Plex Mono' }}
                        />
                      )}
                    </Bar>
                  ) : (
                    <Area
                      type="monotone"
                      dataKey="eggMassActual"
                      stroke="#1F6F4A"
                      strokeWidth={2.5}
                      fill="url(#zoomMassAreaGrad)"
                      dot={{ r: zoomedRecords.length <= 30 ? 3 : 0, fill: '#1F6F4A' }}
                      connectNulls
                    />
                  )}
                  <Line
                    type="monotone"
                    dataKey="eggMassStd"
                    stroke="#475569"
                    strokeWidth={2.2}
                    strokeDasharray="4 4"
                    dot={false}
                    connectNulls
                  />
                  {dragLeft !== null && dragRight !== null && dragRight > dragLeft && (
                    <ReferenceArea x1={dragLeft} x2={dragRight} fill="#1F6F4A" fillOpacity={0.14} />
                  )}
                </ComposedChart>
              ) : hasEggQualityMode ? (
                <ComposedChart
                  data={zoomedRecords}
                  margin={{ top: 22, right: 16, left: -8, bottom: 4 }}
                  onMouseDown={handleMouseDown}
                  onMouseMove={handleMouseMove}
                  onMouseUp={handleMouseUp}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#ECEFE9" />
                  <XAxis
                    dataKey="ageWeek"
                    tick={{ fontSize: 11, fill: '#51605A', fontFamily: 'IBM Plex Mono' }}
                    axisLine={{ stroke: '#DFE3DD' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#51605A', fontFamily: 'IBM Plex Mono' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip />
                  <Bar dataKey="crackedPct" name="Fisurado (%)" stackId="q" fill="#D97706" barSize={barSize} />
                  <Bar dataKey="fragilePct" name="Frágil (%)" stackId="q" fill="#DC2626" barSize={barSize} />
                  <Bar dataKey="dirtyPct" name="Sucio (%)" stackId="q" fill="#64748B" barSize={barSize} />
                  {dragLeft !== null && dragRight !== null && dragRight > dragLeft && (
                    <ReferenceArea x1={dragLeft} x2={dragRight} fill="#C46A1C" fillOpacity={0.14} />
                  )}
                </ComposedChart>
              ) : (
                <ComposedChart
                  data={zoomedRecords}
                  margin={{ top: 22, right: 16, left: -8, bottom: 4 }}
                  onMouseDown={handleMouseDown}
                  onMouseMove={handleMouseMove}
                  onMouseUp={handleMouseUp}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#ECEFE9" />
                  <XAxis
                    dataKey="ageWeek"
                    tick={{ fontSize: 11, fill: '#51605A', fontFamily: 'IBM Plex Mono' }}
                    axisLine={{ stroke: '#DFE3DD' }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={fcDomain}
                    tick={{ fontSize: 11, fill: '#51605A', fontFamily: 'IBM Plex Mono' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    content={
                      <RichChartTooltip
                        metric="fc"
                        hintText="Arrastra para hacer zoom · clic para inspeccionar"
                      />
                    }
                  />
                  <Line
                    type="monotone"
                    dataKey="fcActual"
                    stroke="#1F6F4A"
                    strokeWidth={2.5}
                    dot={{ r: 3.5, fill: '#1F6F4A' }}
                    activeDot={{ r: 5, fill: '#1F6F4A' }}
                    connectNulls
                  />
                  <Line
                    type="monotone"
                    dataKey="fcStd"
                    stroke="#C46A1C"
                    strokeWidth={2.2}
                    strokeDasharray="4 4"
                    dot={false}
                    connectNulls
                  />
                  {dragLeft !== null && dragRight !== null && dragRight > dragLeft && (
                    <ReferenceArea x1={dragLeft} x2={dragRight} fill="#1F6F4A" fillOpacity={0.14} />
                  )}
                </ComposedChart>
              )}
            </ResponsiveContainer>
          </div>

          {/* Interactive Range Window Controls */}
          {baseRecords.length > 4 && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-2 bg-[#F8FAF7] border border-[#ECEFE9] rounded-lg text-xs">
              <div className="flex items-center gap-2 text-[#51605A]">
                <span className="font-medium text-[#14211D]">Ventana de semanas:</span>
                <select
                  aria-label="Semana inicial del zoom"
                  value={safeStart}
                  onChange={(e) => {
                    const idx = Number(e.target.value);
                    setStartIdx(idx);
                    if (idx > safeEnd) setEndIdx(idx);
                  }}
                  className="bg-white border border-[#DFE3DD] rounded px-2 py-1 font-mono text-xs text-[#14211D] tabular-nums"
                >
                  {baseRecords.map((r, idx) => (
                    <option key={r.ageWeek} value={idx}>
                      Sem {r.ageWeek}
                    </option>
                  ))}
                </select>
                <span>a</span>
                <select
                  aria-label="Semana final del zoom"
                  value={safeEnd}
                  onChange={(e) => {
                    const idx = Number(e.target.value);
                    setEndIdx(idx);
                    if (idx < safeStart) setStartIdx(idx);
                  }}
                  className="bg-white border border-[#DFE3DD] rounded px-2 py-1 font-mono text-xs text-[#14211D] tabular-nums"
                >
                  {baseRecords.map((r, idx) => (
                    <option key={r.ageWeek} value={idx}>
                      Sem {r.ageWeek}
                    </option>
                  ))}
                </select>
              </div>

              {zoomedRecords.length > 0 && (
                <div className="text-[11px] text-[#76847E] font-mono tabular-nums">
                  {zoomedRecords[0].weekDateRange} — {zoomedRecords[zoomedRecords.length - 1].weekDateRange}
                </div>
              )}
            </div>
          )}

          {/* Inspected Week Summary + Direct Edit Action */}
          {inspectedRow && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-white border border-[#DFE3DD] rounded-xl text-xs">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
                <div>
                  <span className="font-semibold text-[#14211D] font-mono tabular-nums">
                    Semana {inspectedRow.ageWeek}
                  </span>
                  <span className="text-[#76847E] ml-2">{inspectedRow.weekDateRange}</span>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono tabular-nums text-[#51605A]">
                  <span>
                    Prod:{' '}
                    <strong className="text-[#14211D]">
                      {inspectedRow.productionActual !== null
                        ? `${formatNumber(inspectedRow.productionActual, 1)}%`
                        : '—'}
                    </strong>
                  </span>
                  <span>
                    Peso:{' '}
                    <strong className="text-[#14211D]">
                      {inspectedRow.eggWeightActual !== null
                        ? `${formatNumber(inspectedRow.eggWeightActual, 1)} g`
                        : '—'}
                    </strong>
                  </span>
                  <span>
                    Alim:{' '}
                    <strong className="text-[#14211D]">
                      {inspectedRow.feedIntakeActual !== null
                        ? `${formatNumber(inspectedRow.feedIntakeActual, 0)} g/d`
                        : '—'}
                    </strong>
                  </span>
                  <span>
                    Mort:{' '}
                    <strong className={inspectedRow.mortalityAlert ? 'text-[#DC2626]' : 'text-[#14211D]'}>
                      {inspectedRow.mortalityActual !== null
                        ? `${formatNumber(inspectedRow.mortalityActual, 3)}%`
                        : '—'}
                    </strong>
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  const wk = inspectedRow.ageWeek;
                  onClose();
                  onEditWeek(wk);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#1F6F4A] hover:bg-[#185A3B] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Editar semana {inspectedRow.ageWeek}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
