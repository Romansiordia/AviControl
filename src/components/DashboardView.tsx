import { useMemo, useState } from 'react';
import {
  Area,
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowUpRight,
  Bird,
  ChevronDown,
  ChevronUp,
  Egg,
  Filter,
  HeartPulse,
  Plus,
  RotateCcw,
  Scale,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  Wheat,
} from 'lucide-react';
import { ComputedWeeklyRecord, Flock } from '../types/farm';
import {
  cumulativeMortalityPct,
  estimateRemainingLayers,
  formatInt,
  formatNumber,
  getAverageMetric,
  round,
} from '../utils/calculations';
import {
  detectFarmInsights,
  extractEventMarkers,
  getEggWeightBarColor,
  getFeedIntakeBarColor,
  getMortalityBarColor,
  getProductionBarColor,
} from '../utils/alerts';
import { RadialGauge } from './RadialGauge';

interface DashboardViewProps {
  flock: Flock;
  records: ComputedWeeklyRecord[];
  onQuickAddWeek: (week?: number) => void;
  onSelectWeekForEdit: (week: number) => void;
}

type PresetId = 'recorded' | 'all' | 'peak' | 'mid' | 'last8' | 'custom';
type ChartViewMode = 'auto' | 'bars' | 'lines';

interface ChartRow extends ComputedWeeklyRecord {
  prevProductionDelta: number | null;
  prevEggWeightDelta: number | null;
  prevFeedDelta: number | null;
  prevMortDelta: number | null;
  cumMortality: number;
  estDailyEggs: number | null;
  feedStdUpper: number | null;
  feedStdLower: number | null;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: ChartRow }>;
  metric: 'production' | 'eggWeight' | 'mortality' | 'feedIntake' | 'eggMass' | 'fc';
}

function RichChartTooltip({ active, payload, metric }: CustomTooltipProps) {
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
    <div className="bg-white border border-[#DFE3DD] rounded-lg px-3.5 py-2.5 shadow-sm text-xs min-w-[205px]">
      <div className="flex items-center justify-between gap-3 pb-1.5 mb-1.5 border-b border-[#ECEFE9]">
        <span className="font-semibold text-[#14211D]">{title}</span>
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
        <div className="mt-1.5 pt-1.5 border-t border-[#ECEFE9] text-[11px] text-[#51605A] space-y-0.5 max-w-[230px]">
          {row.feedPhase && <div>Fase: {row.feedPhase}</div>}
          {row.notes && <div className="text-[#14211D] leading-snug">{row.notes}</div>}
        </div>
      )}

      <div className="mt-1.5 text-[10px] text-[#76847E]">Clic en la gráfica para editar esta semana</div>
    </div>
  );
}

function computeAxisDomain(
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

export function DashboardView({
  flock,
  records,
  onQuickAddWeek,
  onSelectWeekForEdit,
}: DashboardViewProps) {
  const minWeek = records.length > 0 ? records[0].ageWeek : 18;
  const maxWeek = records.length > 0 ? records[records.length - 1].ageWeek : 90;

  const recordedWeeks = useMemo(
    () => records.filter((r) => r.hasActualData).map((r) => r.ageWeek),
    [records]
  );

  const [preset, setPreset] = useState<PresetId>('recorded');
  const [fromWeek, setFromWeek] = useState<number>(minWeek);
  const [toWeek, setToWeek] = useState<number>(90);
  const [selectedChips, setSelectedChips] = useState<number[]>([]);
  const [showSlicer, setShowSlicer] = useState(false);
  const [gaugeMode, setGaugeMode] = useState<'latest' | 'average'>('latest');
  const [chartMode, setChartMode] = useState<ChartViewMode>('auto');
  const [autoZoomY, setAutoZoomY] = useState(true);
  const [showCumMortality, setShowCumMortality] = useState(true);

  const applyPreset = (id: PresetId) => {
    setPreset(id);
    setSelectedChips([]);
    if (id === 'recorded') {
      if (recordedWeeks.length > 0) {
        setFromWeek(recordedWeeks[0]);
        setToWeek(recordedWeeks[recordedWeeks.length - 1]);
      }
    } else if (id === 'all') {
      setFromWeek(minWeek);
      setToWeek(maxWeek);
    } else if (id === 'peak') {
      setFromWeek(25);
      setToWeek(45);
    } else if (id === 'mid') {
      setFromWeek(46);
      setToWeek(72);
    } else if (id === 'last8') {
      const last = recordedWeeks.length > 0 ? recordedWeeks[recordedWeeks.length - 1] : 72;
      setFromWeek(Math.max(minWeek, last - 7));
      setToWeek(last);
    }
  };

  const toggleWeekChip = (week: number) => {
    setPreset('custom');
    setSelectedChips((prev) =>
      prev.includes(week) ? prev.filter((w) => w !== week) : [...prev, week].sort((a, b) => a - b)
    );
  };

  // Enrich all records with cumulative mortality, week-over-week deltas, and estimated daily eggs
  const enrichedAll = useMemo<ChartRow[]>(() => {
    let layers = flock.housedLayers;
    return records.map((r, idx) => {
      const prev = idx > 0 ? records[idx - 1] : null;
      if (r.mortalityActual !== null && r.mortalityActual > 0) {
        layers = Math.max(0, Math.round(layers * (1 - r.mortalityActual / 100)));
      }
      const cumMortality =
        flock.housedLayers > 0
          ? round(((flock.housedLayers - layers) / flock.housedLayers) * 100, 2)
          : 0;
      const isAdjacent = prev !== null && r.ageWeek - prev.ageWeek === 1;
      return {
        ...r,
        prevProductionDelta:
          isAdjacent && r.productionActual !== null && prev.productionActual !== null
            ? round(r.productionActual - prev.productionActual, 1)
            : null,
        prevEggWeightDelta:
          isAdjacent && r.eggWeightActual !== null && prev.eggWeightActual !== null
            ? round(r.eggWeightActual - prev.eggWeightActual, 1)
            : null,
        prevFeedDelta:
          isAdjacent && r.feedIntakeActual !== null && prev.feedIntakeActual !== null
            ? round(r.feedIntakeActual - prev.feedIntakeActual, 1)
            : null,
        prevMortDelta:
          isAdjacent && r.mortalityActual !== null && prev.mortalityActual !== null
            ? round(r.mortalityActual - prev.mortalityActual, 3)
            : null,
        cumMortality,
        estDailyEggs:
          r.productionActual !== null ? Math.round((layers * r.productionActual) / 100) : null,
        feedStdUpper: r.feedIntakeStd !== null ? r.feedIntakeStd + 6 : null,
        feedStdLower: r.feedIntakeStd !== null ? Math.max(0, r.feedIntakeStd - 6) : null,
      };
    });
  }, [records, flock.housedLayers]);

  const filteredRecords = useMemo(() => {
    if (selectedChips.length > 0) {
      const set = new Set(selectedChips);
      return enrichedAll.filter((r) => set.has(r.ageWeek));
    }
    if (preset === 'recorded') {
      if (recordedWeeks.length === 0) return enrichedAll.slice(0, 20);
      return enrichedAll.filter(
        (r) =>
          r.ageWeek >= recordedWeeks[0] &&
          r.ageWeek <= Math.max(recordedWeeks[recordedWeeks.length - 1], 72)
      );
    }
    return enrichedAll.filter((r) => r.ageWeek >= fromWeek && r.ageWeek <= toWeek);
  }, [enrichedAll, selectedChips, preset, fromWeek, toWeek, recordedWeeks]);

  const actualFiltered = useMemo(
    () => filteredRecords.filter((r) => r.hasActualData),
    [filteredRecords]
  );

  // Determine whether continuous charts render as Bars or Smooth Lines/Areas
  const useBarsForContinuous =
    chartMode === 'bars' || (chartMode === 'auto' && filteredRecords.length <= 16);
  const useBarsForMortality = chartMode !== 'lines';
  const showDirectLabels = filteredRecords.length <= 12;

  // Dynamic smart axis domains (zoomed when enabled so small critical dips are obvious)
  const prodDomain = useMemo(
    () =>
      computeAxisDomain(
        filteredRecords.flatMap((r) => [r.productionActual, r.productionStd]),
        autoZoomY,
        [0, 100],
        4,
        0,
        100
      ),
    [filteredRecords, autoZoomY]
  );

  const eggWeightDomain = useMemo(
    () =>
      computeAxisDomain(
        filteredRecords.flatMap((r) => [r.eggWeightActual, r.eggWeightStd]),
        autoZoomY,
        [35, 70],
        2,
        30,
        75
      ),
    [filteredRecords, autoZoomY]
  );

  const feedDomain = useMemo(
    () =>
      computeAxisDomain(
        filteredRecords.flatMap((r) => [r.feedIntakeActual, r.feedIntakeStd]),
        autoZoomY,
        [45, 125],
        6,
        35,
        140
      ),
    [filteredRecords, autoZoomY]
  );

  // Insights & event markers from real farm records
  const insights = useMemo(
    () => detectFarmInsights(flock, filteredRecords),
    [flock, filteredRecords]
  );
  const eventMarkers = useMemo(
    () => extractEventMarkers(filteredRecords),
    [filteredRecords]
  );

  // Reference records for KPI gauges
  const latestWithProd = useMemo(
    () => [...actualFiltered].reverse().find((r) => r.productionActual !== null) ?? null,
    [actualFiltered]
  );
  const latestWithWeight = useMemo(
    () => [...actualFiltered].reverse().find((r) => r.eggWeightActual !== null) ?? null,
    [actualFiltered]
  );
  const latestWithFeed = useMemo(
    () => [...actualFiltered].reverse().find((r) => r.feedIntakeActual !== null) ?? null,
    [actualFiltered]
  );

  const gaugeProdActual =
    gaugeMode === 'latest'
      ? latestWithProd?.productionActual ?? null
      : getAverageMetric(actualFiltered, (r) => r.productionActual);
  const gaugeProdStd =
    gaugeMode === 'latest'
      ? latestWithProd?.productionStd ?? null
      : getAverageMetric(
          actualFiltered.filter((r) => r.productionActual !== null),
          (r) => r.productionStd
        );

  const gaugeWeightActual =
    gaugeMode === 'latest'
      ? latestWithWeight?.eggWeightActual ?? null
      : getAverageMetric(actualFiltered, (r) => r.eggWeightActual);
  const gaugeWeightStd =
    gaugeMode === 'latest'
      ? latestWithWeight?.eggWeightStd ?? null
      : getAverageMetric(
          actualFiltered.filter((r) => r.eggWeightActual !== null),
          (r) => r.eggWeightStd
        );

  const gaugeFeedActual =
    gaugeMode === 'latest'
      ? latestWithFeed?.feedIntakeActual ?? null
      : getAverageMetric(actualFiltered, (r) => r.feedIntakeActual);
  const gaugeFeedStd =
    gaugeMode === 'latest'
      ? latestWithFeed?.feedIntakeStd ?? null
      : getAverageMetric(
          actualFiltered.filter((r) => r.feedIntakeActual !== null),
          (r) => r.feedIntakeStd
        );

  const avgMort = getAverageMetric(actualFiltered, (r) => r.mortalityActual);
  const avgEggMass = getAverageMetric(actualFiltered, (r) => r.eggMassActual);
  const avgFc = getAverageMetric(actualFiltered, (r) => r.fcActual);
  const alertWeeksCount = actualFiltered.filter((r) => r.mortalityAlert).length;
  const maxRecordedWeek =
    recordedWeeks.length > 0 ? recordedWeeks[recordedWeeks.length - 1] : undefined;
  const remainingLayers = estimateRemainingLayers(flock, maxRecordedWeek);
  const cumMortPct = cumulativeMortalityPct(flock, maxRecordedWeek);
  const latestDailyEggs = latestWithProd?.estDailyEggs ?? null;

  const hasBodyWeightActual = filteredRecords.some((r) => r.bodyWeightActual !== null);
  const hasEggQualityData = filteredRecords.some(
    (r) => r.crackedPct !== null || r.fragilePct !== null || r.dirtyPct !== null
  );

  const activeRangeLabel =
    selectedChips.length > 0
      ? selectedChips.length === 1
        ? `Semana ${selectedChips[0]}`
        : `${selectedChips.length} semanas`
      : filteredRecords.length > 0
      ? `Semanas ${filteredRecords[0].ageWeek}–${filteredRecords[filteredRecords.length - 1].ageWeek}`
      : 'Sin rango';

  const handleChartClick = (data: { activeLabel?: string | number }) => {
    const wk = Number(data?.activeLabel);
    if (Number.isFinite(wk)) {
      onSelectWeekForEdit(wk);
    }
  };

  const singleBarSize =
    filteredRecords.length <= 4 ? 52 : filteredRecords.length <= 16 ? 20 : undefined;

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col gap-4">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <p className="text-xs text-[#51605A] font-medium flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>{flock.company}</span>
              <span aria-hidden="true">·</span>
              <span>Línea {flock.lineage}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {formatInt(flock.housedLayers)} aves alojadas
              </span>
              {latestDailyEggs !== null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-[#1F6F4A]">
                    ~{formatInt(latestDailyEggs)} huevos/día (sem {latestWithProd?.ageWeek})
                  </span>
                </>
              )}
            </p>
            <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#14211D] mt-1">
              Rendimiento — {flock.name}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 no-print">
            {/* Gauge Mode Switch */}
            <div className="inline-flex items-center p-1 bg-[#ECEFE9] rounded-lg">
              <button
                type="button"
                onClick={() => setGaugeMode('latest')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  gaugeMode === 'latest'
                    ? 'bg-white text-[#14211D] shadow-xs'
                    : 'text-[#51605A] hover:text-[#14211D]'
                }`}
              >
                Última semana
              </button>
              <button
                type="button"
                onClick={() => setGaugeMode('average')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  gaugeMode === 'average'
                    ? 'bg-white text-[#14211D] shadow-xs'
                    : 'text-[#51605A] hover:text-[#14211D]'
                }`}
              >
                Promedio filtro
              </button>
            </div>
          </div>
        </div>

        {/* Interactive Slicer + Chart View Bar */}
        <div className="bg-white border border-[#DFE3DD] rounded-xl p-3 flex flex-col gap-3 no-print">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'recorded', label: 'Con datos' },
                  { id: 'peak', label: 'Pico (25–45)' },
                  { id: 'mid', label: 'Post-pico (46–72)' },
                  { id: 'last8', label: 'Últimas 8' },
                  { id: 'all', label: 'Todas (18–106)' },
                ] as { id: PresetId; label: string }[]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => applyPreset(item.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    preset === item.id && selectedChips.length === 0
                      ? 'bg-[#1F6F4A] text-white'
                      : 'bg-[#F0F2EE] text-[#51605A] hover:text-[#14211D] hover:bg-[#E6EAE3]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 text-xs text-[#51605A]">
                <label htmlFor="from-week-select">Desde</label>
                <select
                  id="from-week-select"
                  value={fromWeek}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setPreset('custom');
                    setSelectedChips([]);
                    setFromWeek(v);
                    if (v > toWeek) setToWeek(v);
                  }}
                  className="bg-[#F6F7F5] border border-[#DFE3DD] rounded-md px-2 py-1 text-xs font-mono text-[#14211D] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30"
                >
                  {records.map((r) => (
                    <option key={r.ageWeek} value={r.ageWeek}>
                      Sem {r.ageWeek}
                    </option>
                  ))}
                </select>
                <label htmlFor="to-week-select">a</label>
                <select
                  id="to-week-select"
                  value={toWeek}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setPreset('custom');
                    setSelectedChips([]);
                    setToWeek(v);
                    if (v < fromWeek) setFromWeek(v);
                  }}
                  className="bg-[#F6F7F5] border border-[#DFE3DD] rounded-md px-2 py-1 text-xs font-mono text-[#14211D] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30"
                >
                  {records.map((r) => (
                    <option key={r.ageWeek} value={r.ageWeek}>
                      Sem {r.ageWeek}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => setShowSlicer((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#14211D] bg-[#F6F7F5] border border-[#DFE3DD] rounded-md hover:bg-[#ECEFE9] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Filter className="w-3.5 h-3.5 text-[#51605A]" />
                Semanas
                {selectedChips.length > 0 && (
                  <span className="font-mono text-[#1F6F4A]">({selectedChips.length})</span>
                )}
                {showSlicer ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>

              {(preset === 'custom' || selectedChips.length > 0) && (
                <button
                  type="button"
                  onClick={() => applyPreset('recorded')}
                  className="inline-flex items-center gap-1 px-2 py-1.5 text-xs text-[#51605A] hover:text-[#14211D] transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Limpiar
                </button>
              )}
            </div>
          </div>

          {showSlicer && (
            <div className="pt-3 border-t border-[#ECEFE9]">
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs text-[#51605A]">
                  Haz clic en una o varias semanas para compararlas en detalle en indicadores y gráficas.
                </p>
                {selectedChips.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedChips([])}
                    className="text-xs font-medium text-[#1F6F4A] hover:underline whitespace-nowrap cursor-pointer"
                  >
                    Deseleccionar todo
                  </button>
                )}
              </div>
              <div className="grid grid-cols-6 sm:grid-cols-10 md:grid-cols-12 lg:grid-cols-[repeat(18,minmax(0,1fr))] gap-1">
                {records
                  .filter((r) => r.ageWeek <= 90)
                  .map((r) => {
                    const isSelected = selectedChips.includes(r.ageWeek);
                    return (
                      <button
                        key={r.ageWeek}
                        type="button"
                        onClick={() => toggleWeekChip(r.ageWeek)}
                        className={`py-1 rounded text-[11px] font-mono tabular-nums transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[#1F6F4A] text-white font-semibold'
                            : r.hasActualData
                            ? 'bg-[#F0F2EE] text-[#14211D] hover:bg-[#DFE3DD]'
                            : 'bg-white border border-[#ECEFE9] text-[#76847E] hover:bg-[#F6F7F5]'
                        }`}
                      >
                        {r.ageWeek}
                      </button>
                    );
                  })}
              </div>
            </div>
          )}

          {/* Second thin row: Chart readability controls */}
          <div className="pt-2.5 border-t border-[#ECEFE9] flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[#76847E]">Vista de gráficas:</span>
              <div className="inline-flex items-center p-0.5 bg-[#F0F2EE] rounded-md">
                {(
                  [
                    { id: 'auto', label: 'Automático' },
                    { id: 'bars', label: 'Barras' },
                    { id: 'lines', label: 'Curvas' },
                  ] as { id: ChartViewMode; label: string }[]
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setChartMode(mode.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                      chartMode === mode.id
                        ? 'bg-white text-[#14211D] shadow-xs'
                        : 'text-[#51605A] hover:text-[#14211D]'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-[#51605A]">
              <button
                type="button"
                onClick={() => setAutoZoomY((v) => !v)}
                className="inline-flex items-center gap-1.5 hover:text-[#14211D] cursor-pointer"
              >
                <span
                  className={`w-7 h-4 rounded-full p-0.5 transition-colors flex items-center ${
                    autoZoomY ? 'bg-[#1F6F4A] justify-end' : 'bg-[#D5DBD3] justify-start'
                  }`}
                >
                  <span className="w-3 h-3 bg-white rounded-full shadow-xs" />
                </span>
                <span>Zoom automático eje Y</span>
              </button>

              <button
                type="button"
                onClick={() => setShowCumMortality((v) => !v)}
                className="inline-flex items-center gap-1.5 hover:text-[#14211D] cursor-pointer"
              >
                <span
                  className={`w-7 h-4 rounded-full p-0.5 transition-colors flex items-center ${
                    showCumMortality ? 'bg-[#1F6F4A] justify-end' : 'bg-[#D5DBD3] justify-start'
                  }`}
                >
                  <span className="w-3 h-3 bg-white rounded-full shadow-xs" />
                </span>
                <span>Mortalidad acumulada</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Empty State */}
      {recordedWeeks.length === 0 && (
        <div className="bg-white border border-[#DFE3DD] rounded-xl p-10 text-center">
          <h2 className="text-lg font-semibold text-[#14211D]">
            Aún no hay registros semanales en {flock.name}
          </h2>
          <p className="text-sm text-[#51605A] mt-1 max-w-md mx-auto">
            Registra tu primera semana de producción para activar los medidores y gráficas comparativas contra el estándar {flock.lineage}.
          </p>
          <button
            type="button"
            onClick={() => onQuickAddWeek(18)}
            className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1F6F4A] hover:bg-[#185A3B] rounded-lg transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Registrar semana 18
          </button>
        </div>
      )}

      {/* 3 Semi-Circular Radial KPI Gauges */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <RadialGauge
          label="Producción"
          unit="%"
          actual={gaugeProdActual}
          standard={gaugeProdStd}
          min={0}
          max={100}
          decimals={1}
          mode="higher-better"
          icon={<TrendingUp className="w-4 h-4" />}
          iconBgClass="bg-[#EAF3EE] text-[#1F6F4A]"
          subtitle={
            gaugeMode === 'latest'
              ? latestWithProd
                ? `Semana ${latestWithProd.ageWeek} · ${activeRangeLabel}`
                : 'Sin registro'
              : `Promedio · ${activeRangeLabel}`
          }
        />
        <RadialGauge
          label="Peso de Huevo"
          unit="g"
          actual={gaugeWeightActual}
          standard={gaugeWeightStd}
          min={35}
          max={70}
          decimals={1}
          mode="closer-better"
          icon={<Egg className="w-4 h-4" />}
          iconBgClass="bg-[#EBF3F4] text-[#2C6B74]"
          subtitle={
            gaugeMode === 'latest'
              ? latestWithWeight
                ? `Semana ${latestWithWeight.ageWeek} · ${activeRangeLabel}`
                : 'Sin registro'
              : `Promedio · ${activeRangeLabel}`
          }
        />
        <RadialGauge
          label="Consumo de Alimento"
          unit="g/ave/d"
          actual={gaugeFeedActual}
          standard={gaugeFeedStd}
          min={55}
          max={120}
          decimals={1}
          mode="closer-better"
          icon={<Wheat className="w-4 h-4" />}
          iconBgClass="bg-[#EEF0F6] text-[#3F4E75]"
          subtitle={
            gaugeMode === 'latest'
              ? latestWithFeed
                ? `Semana ${latestWithFeed.ageWeek} · ${activeRangeLabel}`
                : 'Sin registro'
              : `Promedio · ${activeRangeLabel}`
          }
        />
      </div>

      {/* Secondary Quantitative Strip */}
      <div className="bg-white border border-[#DFE3DD] rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#ECEFE9]">
        <div className="p-4 sm:p-5">
          <div className="flex items-center gap-2 text-xs text-[#51605A]">
            <HeartPulse className="w-3.5 h-3.5 text-[#DC2626] shrink-0" />
            <span>Mortalidad prom. semanal</span>
          </div>
          <p className="text-xl font-mono font-semibold text-[#14211D] tabular-nums mt-1.5">
            {avgMort !== null ? `${formatNumber(avgMort, 3)}%` : '—'}
          </p>
          <p className={`text-xs mt-1 ${alertWeeksCount > 0 ? 'text-[#DC2626]' : 'text-[#16A34A]'}`}>
            {alertWeeksCount > 0
              ? `${alertWeeksCount} sem sobre 0.10%`
              : 'Bajo límite estándar (0.10%)'}
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <div className="flex items-center gap-2 text-xs text-[#51605A]">
            <Scale className="w-3.5 h-3.5 text-[#1F6F4A] shrink-0" />
            <span>Masa de huevo promedio</span>
          </div>
          <p className="text-xl font-mono font-semibold text-[#14211D] tabular-nums mt-1.5">
            {avgEggMass !== null ? `${formatNumber(avgEggMass, 1)} g` : '—'}
          </p>
          <p className="text-xs text-[#76847E] mt-1">
            {latestWithProd?.eggMassActual
              ? `Últ. dato: ${formatNumber(latestWithProd.eggMassActual, 1)} g/d`
              : 'Calculada (% prod × peso)'}
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <div className="flex items-center gap-2 text-xs text-[#51605A]">
            <ArrowLeftRight className="w-3.5 h-3.5 text-[#C46A1C] shrink-0" />
            <span>Conversión alimenticia (FC)</span>
          </div>
          <p className="text-xl font-mono font-semibold text-[#14211D] tabular-nums mt-1.5">
            {avgFc !== null ? formatNumber(avgFc, 2) : '—'}
          </p>
          <p className="text-xs text-[#76847E] mt-1">
            g alimento / g masa huevo
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <div className="flex items-center gap-2 text-xs text-[#51605A]">
            <Bird className="w-3.5 h-3.5 text-[#2C6B74] shrink-0" />
            <span>Aves activas estimadas</span>
          </div>
          <p className="text-xl font-mono font-semibold text-[#14211D] tabular-nums mt-1.5">
            {formatInt(remainingLayers)}
          </p>
          <p className="text-xs text-[#76847E] mt-1 font-mono tabular-nums">
            Acum. {formatNumber(cumMortPct, 2)}% · {formatInt(flock.housedLayers - remainingLayers)} bajas
          </p>
        </div>
      </div>

      {/* Key Farm Change Detection Panel */}
      {insights.length > 0 && (
        <section className="bg-white border border-[#DFE3DD] rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm font-semibold text-[#14211D] flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[#D97706]" />
                Cambios importantes detectados en {activeRangeLabel.toLowerCase()}
              </h2>
              <p className="text-xs text-[#76847E] mt-0.5">
                Haz clic en cualquier alerta para abrir esa semana y registrar observaciones o revisar el dato.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-[#ECEFE9] -mx-1">
            {insights.map((item) => {
              const CategoryIcon =
                item.category === 'Mortalidad'
                  ? HeartPulse
                  : item.category === 'Producción'
                  ? TrendingDown
                  : item.category === 'Consumo'
                  ? Wheat
                  : Egg;
              return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectWeekForEdit(item.week)}
                className="text-left px-3 py-3 hover:bg-[#F8FAF7] rounded-lg transition-colors flex flex-col justify-between gap-2 cursor-pointer group"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${
                        item.severity === 'alert' ? 'text-[#DC2626]' : 'text-[#D97706]'
                      }`}
                    >
                      <CategoryIcon className="w-3.5 h-3.5 shrink-0" />
                      {item.category}
                    </span>
                    {item.deltaText && (
                      <span
                        className={`text-xs font-mono font-semibold tabular-nums ${
                          item.severity === 'alert' ? 'text-[#DC2626]' : 'text-[#D97706]'
                        }`}
                      >
                        {item.deltaText}
                      </span>
                    )}
                  </div>
                  <h3 className="text-sm font-semibold text-[#14211D] mt-1 leading-snug group-hover:text-[#1F6F4A] transition-colors">
                    {item.title}
                  </h3>
                  <p className="text-xs text-[#51605A] mt-1 leading-relaxed">
                    {item.detail}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1F6F4A]">
                  Revisar semana {item.week}
                  <ArrowUpRight className="w-3 h-3" />
                </span>
              </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Semaphore Color Guide (clean single-line typographic legend) */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#51605A] px-1">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="font-medium text-[#14211D]">Lectura de barras:</span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#16A34A]" />
            En meta / normal
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#D97706]" />
            Atención / desvío leve
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#DC2626]" />
            Alerta / fuera de rango
          </span>
        </div>
        <span className="text-[11px] text-[#76847E]">
          {chartMode === 'auto'
            ? filteredRecords.length <= 16
              ? 'Vista automática: barras con etiquetas exactas'
              : 'Vista automática: curvas para historial amplio (filtra ≤16 sem para barras)'
            : `Vista manual: ${chartMode === 'bars' ? 'barras' : 'curvas'}`}
        </span>
      </div>

      {/* 4 Primary Dynamic Composed Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* 1. % Producción */}
        <section className="bg-white border border-[#DFE3DD] rounded-xl p-5">
          <div className="flex items-start justify-between gap-2 mb-4">
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#EAF3EE] text-[#1F6F4A] flex items-center justify-center shrink-0 mt-0.5">
                <TrendingUp className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-[#14211D]">% Producción</h2>
                <p className="text-xs text-[#76847E] mt-0.5">
                  Actual vs. estándar {flock.lineage} · eje {prodDomain[0]}–{prodDomain[1]}%
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-[#51605A] shrink-0">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#1F6F4A]" />
                Actual
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-[#C46A1C]" />
                Estándar
              </span>
            </div>
          </div>
          <div className="h-[270px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={filteredRecords}
                margin={{ top: 18, right: 10, left: -12, bottom: 0 }}
                onClick={handleChartClick}
              >
                <defs>
                  <linearGradient id="prodAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#1F6F4A" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#1F6F4A" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#ECEFE9" />
                <XAxis
                  dataKey="ageWeek"
                  tick={{ fontSize: 11, fill: '#76847E', fontFamily: 'IBM Plex Mono' }}
                  axisLine={{ stroke: '#DFE3DD' }}
                  tickLine={false}
                />
                <YAxis
                  domain={prodDomain}
                  tick={{ fontSize: 11, fill: '#76847E', fontFamily: 'IBM Plex Mono' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<RichChartTooltip metric="production" />} />
                {eventMarkers.map((m, idx) => (
                  <ReferenceLine
                    key={`pm-${idx}`}
                    x={m.week}
                    stroke="#64748B"
                    strokeDasharray="3 3"
                    strokeOpacity={0.55}
                    label={{
                      value: m.kind === 'phase' ? m.label : 'Nota',
                      position: 'top',
                      fill: '#51605A',
                      fontSize: 10,
                    }}
                  />
                ))}
                {useBarsForContinuous ? (
                  <Bar
                    dataKey="productionActual"
                    radius={[3, 3, 0, 0]}
                    barSize={singleBarSize}
                    className="cursor-pointer"
                  >
                    {filteredRecords.map((r) => (
                      <Cell key={r.ageWeek} fill={getProductionBarColor(r)} />
                    ))}
                    {showDirectLabels && (
                      <LabelList
                        dataKey="productionActual"
                        position="top"
                        formatter={(v) => (typeof v === 'number' ? formatNumber(v, 1) : '')}
                        style={{ fontSize: 10, fill: '#14211D', fontFamily: 'IBM Plex Mono' }}
                      />
                    )}
                  </Bar>
                ) : (
                  <Area
                    type="monotone"
                    dataKey="productionActual"
                    stroke="#1F6F4A"
                    strokeWidth={2.2}
                    fill="url(#prodAreaGrad)"
                    dot={false}
                    activeDot={{ r: 4, fill: '#1F6F4A' }}
                    connectNulls
                  />
                )}
                <Line
                  type="monotone"
                  dataKey="productionStd"
                  stroke="#C46A1C"
                  strokeWidth={2}
                  strokeDasharray={useBarsForContinuous ? undefined : '5 4'}
                  dot={filteredRecords.length <= 10 ? { r: 3, fill: '#C46A1C' } : false}
                  connectNulls
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* 2. Peso de Huevo (g) */}
        <section className="bg-white border border-[#DFE3DD] rounded-xl p-5">
          <div className="flex items-start justify-between gap-2 mb-4">
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#EBF3F4] text-[#2C6B74] flex items-center justify-center shrink-0 mt-0.5">
                <Egg className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-[#14211D]">Peso de Huevo (g)</h2>
                <p className="text-xs text-[#76847E] mt-0.5">
                  Peso promedio semanal vs. meta · eje {eggWeightDomain[0]}–{eggWeightDomain[1]} g
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-[#51605A] shrink-0">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#2C6B74]" />
                Actual
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-[#C46A1C]" />
                Estándar
              </span>
            </div>
          </div>
          <div className="h-[270px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={filteredRecords}
                margin={{ top: 18, right: 10, left: -12, bottom: 0 }}
                onClick={handleChartClick}
              >
                <defs>
                  <linearGradient id="eggAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2C6B74" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#2C6B74" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#ECEFE9" />
                <XAxis
                  dataKey="ageWeek"
                  tick={{ fontSize: 11, fill: '#76847E', fontFamily: 'IBM Plex Mono' }}
                  axisLine={{ stroke: '#DFE3DD' }}
                  tickLine={false}
                />
                <YAxis
                  domain={eggWeightDomain}
                  tick={{ fontSize: 11, fill: '#76847E', fontFamily: 'IBM Plex Mono' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<RichChartTooltip metric="eggWeight" />} />
                {useBarsForContinuous ? (
                  <Bar
                    dataKey="eggWeightActual"
                    radius={[3, 3, 0, 0]}
                    barSize={singleBarSize}
                    className="cursor-pointer"
                  >
                    {filteredRecords.map((r) => (
                      <Cell key={r.ageWeek} fill={getEggWeightBarColor(r)} />
                    ))}
                    {showDirectLabels && (
                      <LabelList
                        dataKey="eggWeightActual"
                        position="top"
                        formatter={(v) => (typeof v === 'number' ? formatNumber(v, 1) : '')}
                        style={{ fontSize: 10, fill: '#14211D', fontFamily: 'IBM Plex Mono' }}
                      />
                    )}
                  </Bar>
                ) : (
                  <Area
                    type="monotone"
                    dataKey="eggWeightActual"
                    stroke="#2C6B74"
                    strokeWidth={2.2}
                    fill="url(#eggAreaGrad)"
                    dot={false}
                    activeDot={{ r: 4, fill: '#2C6B74' }}
                    connectNulls
                  />
                )}
                <Line
                  type="monotone"
                  dataKey="eggWeightStd"
                  stroke="#C46A1C"
                  strokeWidth={2}
                  strokeDasharray={useBarsForContinuous ? undefined : '5 4'}
                  dot={filteredRecords.length <= 10 ? { r: 3, fill: '#C46A1C' } : false}
                  connectNulls
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* 3. Mortalidad Semanal (%) + Acumulada */}
        <section className="bg-white border border-[#DFE3DD] rounded-xl p-5">
          <div className="flex items-start justify-between gap-2 mb-4">
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#FEF2F2] text-[#DC2626] flex items-center justify-center shrink-0 mt-0.5">
                <HeartPulse className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-[#14211D]">Mortalidad Semanal (%)</h2>
                <p className="text-xs text-[#76847E] mt-0.5">
                  Barras en rojo superan 0.10% semanal{showCumMortality ? ' · línea gris: acumulada %' : ''}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-[#51605A] shrink-0">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#DC2626]" />
                &gt; 0.10%
              </span>
              {showCumMortality && (
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-0.5 bg-[#475569]" />
                  Acum.
                </span>
              )}
            </div>
          </div>
          <div className="h-[270px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={filteredRecords}
                margin={{ top: 18, right: showCumMortality ? 6 : 10, left: -12, bottom: 0 }}
                onClick={handleChartClick}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#ECEFE9" />
                <XAxis
                  dataKey="ageWeek"
                  tick={{ fontSize: 11, fill: '#76847E', fontFamily: 'IBM Plex Mono' }}
                  axisLine={{ stroke: '#DFE3DD' }}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="left"
                  domain={[0, 'auto']}
                  tick={{ fontSize: 11, fill: '#76847E', fontFamily: 'IBM Plex Mono' }}
                  axisLine={false}
                  tickLine={false}
                />
                {showCumMortality && (
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    domain={[0, 'auto']}
                    tickFormatter={(v) => `${v}%`}
                    tick={{ fontSize: 10, fill: '#76847E', fontFamily: 'IBM Plex Mono' }}
                    axisLine={false}
                    tickLine={false}
                  />
                )}
                <Tooltip content={<RichChartTooltip metric="mortality" />} />
                <ReferenceLine
                  yAxisId="left"
                  y={0.1}
                  stroke="#DC2626"
                  strokeDasharray="4 4"
                  strokeWidth={1.5}
                />
                {useBarsForMortality ? (
                  <Bar
                    yAxisId="left"
                    dataKey="mortalityActual"
                    radius={[3, 3, 0, 0]}
                    barSize={singleBarSize}
                    className="cursor-pointer"
                  >
                    {filteredRecords.map((r) => (
                      <Cell key={r.ageWeek} fill={getMortalityBarColor(r)} />
                    ))}
                    {showDirectLabels && (
                      <LabelList
                        dataKey="mortalityActual"
                        position="top"
                        formatter={(v) => (typeof v === 'number' ? formatNumber(v, 3) : '')}
                        style={{ fontSize: 9, fill: '#14211D', fontFamily: 'IBM Plex Mono' }}
                      />
                    )}
                  </Bar>
                ) : (
                  <Line
                    yAxisId="left"
                    type="monotone"
                    dataKey="mortalityActual"
                    stroke="#DC2626"
                    strokeWidth={2}
                    dot={{ r: 2, fill: '#DC2626' }}
                    connectNulls
                  />
                )}
                {showCumMortality && (
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="cumMortality"
                    stroke="#475569"
                    strokeWidth={1.8}
                    dot={false}
                    connectNulls
                  />
                )}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* 4. Consumo de Alimento (g/d) */}
        <section className="bg-white border border-[#DFE3DD] rounded-xl p-5">
          <div className="flex items-start justify-between gap-2 mb-4">
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#EEF0F6] text-[#3F4E75] flex items-center justify-center shrink-0 mt-0.5">
                <Wheat className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-[#14211D]">Consumo de Alimento (g/d)</h2>
                <p className="text-xs text-[#76847E] mt-0.5">
                  Ingesta diaria vs. meta · eje {feedDomain[0]}–{feedDomain[1]} g/d
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-[#51605A] shrink-0">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#3F4E75]" />
                Actual
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-[#C46A1C]" />
                Estándar
              </span>
            </div>
          </div>
          <div className="h-[270px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={filteredRecords}
                margin={{ top: 18, right: 10, left: -12, bottom: 0 }}
                onClick={handleChartClick}
              >
                <defs>
                  <linearGradient id="feedAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3F4E75" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#3F4E75" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#ECEFE9" />
                <XAxis
                  dataKey="ageWeek"
                  tick={{ fontSize: 11, fill: '#76847E', fontFamily: 'IBM Plex Mono' }}
                  axisLine={{ stroke: '#DFE3DD' }}
                  tickLine={false}
                />
                <YAxis
                  domain={feedDomain}
                  tick={{ fontSize: 11, fill: '#76847E', fontFamily: 'IBM Plex Mono' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<RichChartTooltip metric="feedIntake" />} />
                {/* Subtle tolerance lines (±6 g) around standard */}
                {!useBarsForContinuous && (
                  <>
                    <Line
                      type="monotone"
                      dataKey="feedStdUpper"
                      stroke="#C46A1C"
                      strokeOpacity={0.25}
                      strokeDasharray="2 3"
                      dot={false}
                      isAnimationActive={false}
                      connectNulls
                    />
                    <Line
                      type="monotone"
                      dataKey="feedStdLower"
                      stroke="#C46A1C"
                      strokeOpacity={0.25}
                      strokeDasharray="2 3"
                      dot={false}
                      isAnimationActive={false}
                      connectNulls
                    />
                  </>
                )}
                {useBarsForContinuous ? (
                  <Bar
                    dataKey="feedIntakeActual"
                    radius={[3, 3, 0, 0]}
                    barSize={singleBarSize}
                    className="cursor-pointer"
                  >
                    {filteredRecords.map((r) => (
                      <Cell key={r.ageWeek} fill={getFeedIntakeBarColor(r)} />
                    ))}
                    {showDirectLabels && (
                      <LabelList
                        dataKey="feedIntakeActual"
                        position="top"
                        formatter={(v) => (typeof v === 'number' ? formatNumber(v, 0) : '')}
                        style={{ fontSize: 10, fill: '#14211D', fontFamily: 'IBM Plex Mono' }}
                      />
                    )}
                  </Bar>
                ) : (
                  <Area
                    type="monotone"
                    dataKey="feedIntakeActual"
                    stroke="#3F4E75"
                    strokeWidth={2.2}
                    fill="url(#feedAreaGrad)"
                    dot={false}
                    activeDot={{ r: 4, fill: '#3F4E75' }}
                    connectNulls
                  />
                )}
                <Line
                  type="monotone"
                  dataKey="feedIntakeStd"
                  stroke="#C46A1C"
                  strokeWidth={2}
                  strokeDasharray={useBarsForContinuous ? undefined : '5 4'}
                  dot={filteredRecords.length <= 10 ? { r: 3, fill: '#C46A1C' } : false}
                  connectNulls
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Secondary Analytical Row */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <section className="bg-white border border-[#DFE3DD] rounded-xl p-5">
          <div className="flex items-start justify-between gap-2 mb-4">
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#EAF3EE] text-[#1F6F4A] flex items-center justify-center shrink-0 mt-0.5">
                <Scale className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-[#14211D]">Masa de Huevo (g/d)</h2>
                <p className="text-xs text-[#76847E] mt-0.5">
                  Calculada automáticamente (% producción × peso huevo)
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-[#51605A] shrink-0">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#1F6F4A]/80" />
                Actual
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-[#475569]" />
                Estándar
              </span>
            </div>
          </div>
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={filteredRecords}
                margin={{ top: 10, right: 10, left: -12, bottom: 0 }}
                onClick={handleChartClick}
              >
                <defs>
                  <linearGradient id="massAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#1F6F4A" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#1F6F4A" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#ECEFE9" />
                <XAxis
                  dataKey="ageWeek"
                  tick={{ fontSize: 11, fill: '#76847E', fontFamily: 'IBM Plex Mono' }}
                  axisLine={{ stroke: '#DFE3DD' }}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 65]}
                  tick={{ fontSize: 11, fill: '#76847E', fontFamily: 'IBM Plex Mono' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<RichChartTooltip metric="eggMass" />} />
                {useBarsForContinuous ? (
                  <Bar
                    dataKey="eggMassActual"
                    fill="#1F6F4A"
                    fillOpacity={0.85}
                    radius={[3, 3, 0, 0]}
                    barSize={singleBarSize}
                  />
                ) : (
                  <Area
                    type="monotone"
                    dataKey="eggMassActual"
                    stroke="#1F6F4A"
                    strokeWidth={2}
                    fill="url(#massAreaGrad)"
                    dot={false}
                    connectNulls
                  />
                )}
                <Line
                  type="monotone"
                  dataKey="eggMassStd"
                  stroke="#475569"
                  strokeWidth={2}
                  strokeDasharray="4 4"
                  dot={false}
                  connectNulls
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="bg-white border border-[#DFE3DD] rounded-xl p-5 flex flex-col">
          <div className="flex items-start justify-between gap-2 mb-4">
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#FBF3EA] text-[#C46A1C] flex items-center justify-center shrink-0 mt-0.5">
                {hasEggQualityData && !hasBodyWeightActual ? (
                  <ShieldAlert className="w-4 h-4" />
                ) : (
                  <ArrowLeftRight className="w-4 h-4" />
                )}
              </div>
              <div>
                <h2 className="text-base font-semibold text-[#14211D]">
                  {hasEggQualityData && !hasBodyWeightActual
                    ? 'Calidad de Huevo (%)'
                    : 'Conversión Alimenticia (FC)'}
                </h2>
                <p className="text-xs text-[#76847E] mt-0.5">
                  {hasEggQualityData && !hasBodyWeightActual
                    ? 'Porcentaje semanal de fisurado, frágil y sucio'
                    : 'g alimento consumido / g masa de huevo (menor es mejor)'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-[#51605A] shrink-0">
              {hasEggQualityData && !hasBodyWeightActual ? (
                <>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#D97706]" />
                    Fisurado
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#DC2626]" />
                    Frágil
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#64748B]" />
                    Sucio
                  </span>
                </>
              ) : (
                <>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-[#1F6F4A]" />
                    Actual
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-[#C46A1C]" />
                    Estándar
                  </span>
                </>
              )}
            </div>
          </div>
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              {hasEggQualityData && !hasBodyWeightActual ? (
                <ComposedChart
                  data={filteredRecords}
                  margin={{ top: 10, right: 10, left: -12, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#ECEFE9" />
                  <XAxis
                    dataKey="ageWeek"
                    tick={{ fontSize: 11, fill: '#76847E', fontFamily: 'IBM Plex Mono' }}
                    axisLine={{ stroke: '#DFE3DD' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#76847E', fontFamily: 'IBM Plex Mono' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip />
                  <Bar dataKey="crackedPct" name="Fisurado" stackId="q" fill="#D97706" />
                  <Bar dataKey="fragilePct" name="Frágil" stackId="q" fill="#DC2626" />
                  <Bar dataKey="dirtyPct" name="Sucio" stackId="q" fill="#64748B" />
                </ComposedChart>
              ) : (
                <ComposedChart
                  data={filteredRecords.filter(
                    (r) =>
                      (r.fcActual === null || r.fcActual <= 4.5) &&
                      (r.fcStd === null || r.fcStd <= 4.5)
                  )}
                  margin={{ top: 10, right: 10, left: -12, bottom: 0 }}
                  onClick={handleChartClick}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#ECEFE9" />
                  <XAxis
                    dataKey="ageWeek"
                    tick={{ fontSize: 11, fill: '#76847E', fontFamily: 'IBM Plex Mono' }}
                    axisLine={{ stroke: '#DFE3DD' }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[1.4, 3.6]}
                    tick={{ fontSize: 11, fill: '#76847E', fontFamily: 'IBM Plex Mono' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip content={<RichChartTooltip metric="fc" />} />
                  <Line
                    type="monotone"
                    dataKey="fcActual"
                    stroke="#1F6F4A"
                    strokeWidth={2}
                    dot={{ r: 2.5, fill: '#1F6F4A' }}
                    connectNulls
                  />
                  <Line
                    type="monotone"
                    dataKey="fcStd"
                    stroke="#C46A1C"
                    strokeWidth={2}
                    strokeDasharray="4 4"
                    dot={false}
                    connectNulls
                  />
                </ComposedChart>
              )}
            </ResponsiveContainer>
          </div>
          {!hasBodyWeightActual && !hasEggQualityData && (
            <p className="text-[11px] text-[#76847E] mt-2">
              Se omiten semanas iniciales de arranque con FC &gt; 4.5 para mantener una escala clara.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
