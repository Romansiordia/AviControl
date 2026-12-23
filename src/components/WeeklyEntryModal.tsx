import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Egg,
  FileSpreadsheet,
  HeartPulse,
  RotateCcw,
  Save,
  TrendingUp,
  Wheat,
  X,
} from 'lucide-react';
import { Flock, WeeklyRecord } from '../types/farm';
import { FlockSheetLink } from '../services/googleSheetsService';
import { computeRecord, formatNumber, getDefaultFeedPhase } from '../utils/calculations';
import {
  computeWeekStartIso,
  formatWeekDateRange,
  isIsoDate,
  resolveWeekStartIso,
} from '../utils/dates';

interface WeeklyEntryModalProps {
  isOpen: boolean;
  flock: Flock;
  initialWeek: number;
  linkedSheet?: FlockSheetLink | null;
  onClose: () => void;
  onSave: (record: WeeklyRecord) => void;
}

function toInputStr(val: number | null | undefined): string {
  return val === null || val === undefined ? '' : String(val);
}

function fromInputStr(val: string): number | null {
  const trimmed = val.trim().replace(',', '.');
  if (!trimmed) return null;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : null;
}

export function WeeklyEntryModal({
  isOpen,
  flock,
  initialWeek,
  linkedSheet,
  onClose,
  onSave,
}: WeeklyEntryModalProps) {
  const [selectedWeek, setSelectedWeek] = useState(initialWeek);
  const [weekStartIso, setWeekStartIso] = useState('');
  const [mortalityActual, setMortalityActual] = useState('');
  const [productionActual, setProductionActual] = useState('');
  const [eggWeightActual, setEggWeightActual] = useState('');
  const [feedIntakeActual, setFeedIntakeActual] = useState('');
  const [bodyWeightActual, setBodyWeightActual] = useState('');
  const [crackedPct, setCrackedPct] = useState('');
  const [fragilePct, setFragilePct] = useState('');
  const [dirtyPct, setDirtyPct] = useState('');
  const [feedPhase, setFeedPhase] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setSelectedWeek(initialWeek);
  }, [isOpen, initialWeek]);

  const baseRecord = useMemo(
    () => flock.records.find((r) => r.ageWeek === selectedWeek),
    [flock.records, selectedWeek]
  );

  const autoStartIso = useMemo(
    () => computeWeekStartIso(flock.startDate, selectedWeek),
    [flock.startDate, selectedWeek]
  );

  useEffect(() => {
    if (!isOpen) return;
    const resolvedIso = resolveWeekStartIso(baseRecord?.dateLabel, flock.startDate, selectedWeek);
    setWeekStartIso(resolvedIso);
    setMortalityActual(toInputStr(baseRecord?.mortalityActual));
    setProductionActual(toInputStr(baseRecord?.productionActual));
    setEggWeightActual(toInputStr(baseRecord?.eggWeightActual));
    setFeedIntakeActual(toInputStr(baseRecord?.feedIntakeActual));
    setBodyWeightActual(toInputStr(baseRecord?.bodyWeightActual));
    setCrackedPct(toInputStr(baseRecord?.crackedPct));
    setFragilePct(toInputStr(baseRecord?.fragilePct));
    setDirtyPct(toInputStr(baseRecord?.dirtyPct));
    setFeedPhase(baseRecord?.feedPhase || getDefaultFeedPhase(selectedWeek));
    setNotes(baseRecord?.notes ?? '');
  }, [isOpen, selectedWeek, baseRecord, flock.startDate]);

  const formattedRange = useMemo(
    () => formatWeekDateRange(weekStartIso, `Semana ${selectedWeek}`),
    [weekStartIso, selectedWeek]
  );

  const draftRecord: WeeklyRecord = useMemo(
    () => ({
      ageWeek: selectedWeek,
      dateLabel: isIsoDate(weekStartIso) ? weekStartIso : String(selectedWeek),
      mortalityActual: fromInputStr(mortalityActual),
      mortalityStd: baseRecord?.mortalityStd ?? 0.1,
      productionActual: fromInputStr(productionActual),
      productionStd: baseRecord?.productionStd ?? null,
      eggWeightActual: fromInputStr(eggWeightActual),
      eggWeightStd: baseRecord?.eggWeightStd ?? null,
      feedIntakeActual: fromInputStr(feedIntakeActual),
      feedIntakeStd: baseRecord?.feedIntakeStd ?? null,
      bodyWeightActual: fromInputStr(bodyWeightActual),
      bodyWeightStd: baseRecord?.bodyWeightStd ?? null,
      crackedPct: fromInputStr(crackedPct),
      fragilePct: fromInputStr(fragilePct),
      dirtyPct: fromInputStr(dirtyPct),
      feedPhase: feedPhase.trim(),
      notes: notes.trim(),
    }),
    [
      selectedWeek,
      weekStartIso,
      mortalityActual,
      productionActual,
      eggWeightActual,
      feedIntakeActual,
      bodyWeightActual,
      crackedPct,
      fragilePct,
      dirtyPct,
      feedPhase,
      notes,
      baseRecord,
    ]
  );

  const computed = useMemo(() => computeRecord(draftRecord), [draftRecord]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(draftRecord);
    onClose();
  };

  const handleSaveAndNext = () => {
    onSave(draftRecord);
    if (selectedWeek < 106) {
      setSelectedWeek((w) => w + 1);
    }
  };

  const isCustomDate = Boolean(autoStartIso && weekStartIso && weekStartIso !== autoStartIso);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-end bg-[#14211D]/40 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="weekly-entry-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl h-full bg-white border-l border-[#DFE3DD] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#ECEFE9] flex items-center justify-between gap-4">
          <div>
            <p className="text-xs text-[#51605A]">
              {flock.name} · Línea {flock.lineage}
              {weekStartIso && ` · ${formattedRange}`}
            </p>
            <h2 id="weekly-entry-title" className="text-lg font-semibold text-[#14211D]">
              Registro semanal
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex items-center border border-[#DFE3DD] rounded-lg overflow-hidden bg-[#F6F7F5]">
              <button
                type="button"
                onClick={() => setSelectedWeek((w) => Math.max(18, w - 1))}
                className="p-1.5 text-[#51605A] hover:text-[#14211D] hover:bg-[#ECEFE9] transition-colors cursor-pointer"
                aria-label="Semana anterior"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-3 text-xs font-mono font-semibold text-[#14211D] tabular-nums">
                Sem {selectedWeek}
              </span>
              <button
                type="button"
                onClick={() => setSelectedWeek((w) => Math.min(106, w + 1))}
                className="p-1.5 text-[#51605A] hover:text-[#14211D] hover:bg-[#ECEFE9] transition-colors cursor-pointer"
                aria-label="Siguiente semana"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-[#51605A] hover:text-[#14211D] rounded-lg hover:bg-[#F0F2EE] transition-colors cursor-pointer"
              aria-label="Cerrar"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Date Picker & Feed Phase */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label
                  htmlFor="entry-date"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#51605A]"
                >
                  <Calendar className="w-3.5 h-3.5 text-[#1F6F4A]" />
                  Inicio de semana
                </label>
                {isCustomDate && (
                  <button
                    type="button"
                    onClick={() => setWeekStartIso(autoStartIso)}
                    className="inline-flex items-center gap-1 text-[11px] text-[#1F6F4A] hover:underline cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Automática
                  </button>
                )}
              </div>
              <input
                id="entry-date"
                type="date"
                value={weekStartIso}
                onChange={(e) => setWeekStartIso(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-[#F6F7F5] border border-[#DFE3DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30 focus:border-[#1F6F4A]"
              />
              <p className="text-[11px] text-[#76847E] mt-1">
                {weekStartIso
                  ? `Periodo: ${formattedRange}`
                  : 'Define la fecha de inicio en Lotes para calcularla sola.'}
              </p>
            </div>
            <div>
              <label htmlFor="entry-phase" className="block text-xs font-medium text-[#51605A] mb-1">
                Fase de alimento
              </label>
              <input
                id="entry-phase"
                type="text"
                value={feedPhase}
                onChange={(e) => setFeedPhase(e.target.value)}
                placeholder="Fase 1, Fase 2..."
                className="w-full px-3 py-2 text-sm bg-[#F6F7F5] border border-[#DFE3DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30 focus:border-[#1F6F4A]"
              />
            </div>
          </div>

          {/* Core Production Parameters */}
          <div>
            <h3 className="text-xs font-semibold text-[#14211D] mb-3 pb-2 border-b border-[#ECEFE9]">
              Parámetros productivos principales
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="entry-prod" className="inline-flex items-center gap-1.5 text-xs font-medium text-[#51605A]">
                    <TrendingUp className="w-3.5 h-3.5 text-[#1F6F4A]" />
                    % Producción actual
                  </label>
                  <span className="text-[11px] font-mono text-[#76847E] tabular-nums">
                    Std: {formatNumber(baseRecord?.productionStd, 1)}%
                  </span>
                </div>
                <input
                  id="entry-prod"
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  value={productionActual}
                  onChange={(e) => setProductionActual(e.target.value)}
                  placeholder="90.0"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#DFE3DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30 focus:border-[#1F6F4A]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="entry-mort" className="inline-flex items-center gap-1.5 text-xs font-medium text-[#51605A]">
                    <HeartPulse className="w-3.5 h-3.5 text-[#DC2626]" />
                    % Mortalidad semanal
                  </label>
                  <span className="text-[11px] font-mono text-[#76847E] tabular-nums">
                    Std: {formatNumber(baseRecord?.mortalityStd ?? 0.1, 2)}%
                  </span>
                </div>
                <input
                  id="entry-mort"
                  type="number"
                  step="0.001"
                  min="0"
                  max="100"
                  value={mortalityActual}
                  onChange={(e) => setMortalityActual(e.target.value)}
                  placeholder="0.050"
                  className={`w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border rounded-lg focus:outline-none focus:ring-2 ${
                    computed.mortalityAlert
                      ? 'border-[#DC2626] focus:ring-[#DC2626]/20'
                      : 'border-[#DFE3DD] focus:ring-[#1F6F4A]/30 focus:border-[#1F6F4A]'
                  }`}
                />
                {computed.mortalityAlert && (
                  <p className="text-[11px] text-[#DC2626] mt-1">Por encima del límite estándar semanal.</p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="entry-eggw" className="inline-flex items-center gap-1.5 text-xs font-medium text-[#51605A]">
                    <Egg className="w-3.5 h-3.5 text-[#2C6B74]" />
                    Peso de huevo (g)
                  </label>
                  <span className="text-[11px] font-mono text-[#76847E] tabular-nums">
                    Std: {formatNumber(baseRecord?.eggWeightStd, 1)} g
                  </span>
                </div>
                <input
                  id="entry-eggw"
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  value={eggWeightActual}
                  onChange={(e) => setEggWeightActual(e.target.value)}
                  placeholder="61.5"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#DFE3DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30 focus:border-[#1F6F4A]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="entry-feed" className="inline-flex items-center gap-1.5 text-xs font-medium text-[#51605A]">
                    <Wheat className="w-3.5 h-3.5 text-[#3F4E75]" />
                    Consumo alimento (g/ave/d)
                  </label>
                  <span className="text-[11px] font-mono text-[#76847E] tabular-nums">
                    Std: {formatNumber(baseRecord?.feedIntakeStd, 0)} g
                  </span>
                </div>
                <input
                  id="entry-feed"
                  type="number"
                  step="0.1"
                  min="0"
                  max="200"
                  value={feedIntakeActual}
                  onChange={(e) => setFeedIntakeActual(e.target.value)}
                  placeholder="105"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#DFE3DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30 focus:border-[#1F6F4A]"
                />
              </div>
            </div>
          </div>

          {/* Live Calculated Summary */}
          <div className="bg-[#F6F7F5] border border-[#ECEFE9] rounded-xl p-4 grid grid-cols-3 gap-3">
            <div>
              <p className="text-[11px] text-[#51605A]">Masa de huevo</p>
              <p className="text-base font-mono font-semibold text-[#14211D] tabular-nums mt-0.5">
                {computed.eggMassActual !== null ? `${formatNumber(computed.eggMassActual, 1)} g` : '—'}
              </p>
              <p className="text-[11px] font-mono text-[#76847E] tabular-nums">
                Std: {computed.eggMassStd !== null ? `${formatNumber(computed.eggMassStd, 1)} g` : '—'}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[#51605A]">Conversión (FC)</p>
              <p className="text-base font-mono font-semibold text-[#14211D] tabular-nums mt-0.5">
                {computed.fcActual !== null ? formatNumber(computed.fcActual, 2) : '—'}
              </p>
              <p className="text-[11px] font-mono text-[#76847E] tabular-nums">
                Std: {computed.fcStd !== null ? formatNumber(computed.fcStd, 2) : '—'}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[#51605A]">% Meta peso corp.</p>
              <p className="text-base font-mono font-semibold text-[#14211D] tabular-nums mt-0.5">
                {computed.bodyWeightPctGoal !== null ? `${formatNumber(computed.bodyWeightPctGoal, 1)}%` : '—'}
              </p>
              <p className="text-[11px] font-mono text-[#76847E] tabular-nums">
                Std: {baseRecord?.bodyWeightStd ? `${baseRecord.bodyWeightStd} g` : '—'}
              </p>
            </div>
          </div>

          {/* Body Weight & Egg Quality */}
          <div>
            <h3 className="text-xs font-semibold text-[#14211D] mb-3 pb-2 border-b border-[#ECEFE9]">
              Peso corporal y calidad de huevo (opcional)
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label htmlFor="entry-bw" className="block text-xs font-medium text-[#51605A] mb-1">
                  Peso corp. (g)
                </label>
                <input
                  id="entry-bw"
                  type="number"
                  step="1"
                  min="0"
                  value={bodyWeightActual}
                  onChange={(e) => setBodyWeightActual(e.target.value)}
                  placeholder={baseRecord?.bodyWeightStd ? String(baseRecord.bodyWeightStd) : '1650'}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#DFE3DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30 focus:border-[#1F6F4A]"
                />
              </div>
              <div>
                <label htmlFor="entry-cracked" className="block text-xs font-medium text-[#51605A] mb-1">
                  % Fisurado
                </label>
                <input
                  id="entry-cracked"
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  value={crackedPct}
                  onChange={(e) => setCrackedPct(e.target.value)}
                  placeholder="0.50"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#DFE3DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30 focus:border-[#1F6F4A]"
                />
              </div>
              <div>
                <label htmlFor="entry-fragile" className="block text-xs font-medium text-[#51605A] mb-1">
                  % Frágil
                </label>
                <input
                  id="entry-fragile"
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  value={fragilePct}
                  onChange={(e) => setFragilePct(e.target.value)}
                  placeholder="0.30"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#DFE3DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30 focus:border-[#1F6F4A]"
                />
              </div>
              <div>
                <label htmlFor="entry-dirty" className="block text-xs font-medium text-[#51605A] mb-1">
                  % Sucio
                </label>
                <input
                  id="entry-dirty"
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  value={dirtyPct}
                  onChange={(e) => setDirtyPct(e.target.value)}
                  placeholder="0.40"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#DFE3DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30 focus:border-[#1F6F4A]"
                />
              </div>
            </div>
          </div>

          {/* Notes */}
          <div>
            <label htmlFor="entry-notes" className="block text-xs font-medium text-[#51605A] mb-1">
              Observaciones de la semana
            </label>
            <textarea
              id="entry-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Cambio de silo, vacunación, ola de calor..."
              className="w-full px-3 py-2 text-sm bg-white border border-[#DFE3DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30 focus:border-[#1F6F4A] resize-none"
            />
          </div>

          {linkedSheet && (
            <div className="flex items-center gap-2 px-3 py-2 bg-[#F8FAF7] border border-[#DCE8DF] rounded-lg text-[11px] text-[#51605A]">
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#1F6F4A] shrink-0" />
              <span className="truncate">
                Hoja vinculada: <strong className="text-[#14211D]">{linkedSheet.spreadsheetTitle}</strong> ({linkedSheet.sheetTitle}) · Al guardar podrás confirmar el envío a Google Sheets.
              </span>
            </div>
          )}
        </form>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-[#ECEFE9] bg-[#F6F7F5] flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-[#51605A] hover:text-[#14211D] transition-colors cursor-pointer"
          >
            Cancelar
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSaveAndNext}
              className="px-4 py-2 text-sm font-medium text-[#1F6F4A] bg-white border border-[#DFE3DD] hover:bg-[#EAF3EE] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              Guardar y siguiente
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#1F6F4A] hover:bg-[#185A3B] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Save className="w-4 h-4" />
              Guardar semana {selectedWeek}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
