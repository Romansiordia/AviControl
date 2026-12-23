import { useMemo, useRef, useState } from 'react';
import { Download, Edit3, FileSpreadsheet, Plus, Search, Upload } from 'lucide-react';
import { ComputedWeeklyRecord, Flock, WeeklyRecord } from '../types/farm';
import { formatNumber } from '../utils/calculations';
import { exportFlockToCsv, importRecordsFromCsvText } from '../utils/csv';
import { formatWeekDateRange, resolveWeekStartIso } from '../utils/dates';

interface RegistryViewProps {
  flock: Flock;
  records: ComputedWeeklyRecord[];
  canEdit?: boolean;
  linkedSheetTitle?: string;
  hasPendingSheetSync?: boolean;
  onUpdateRecord: (record: WeeklyRecord) => void;
  onBulkReplaceRecords: (records: WeeklyRecord[], summary: string) => void;
  onOpenEntryModal: (week: number) => void;
  onOpenGoogleSheets: () => void;
}

type FilterMode = 'all' | 'recorded' | 'alerts' | 'pending';
type ColumnGroup = 'core' | 'feed' | 'quality' | 'all';

export function RegistryView({
  flock,
  records,
  canEdit = true,
  linkedSheetTitle,
  hasPendingSheetSync = false,
  onUpdateRecord,
  onBulkReplaceRecords,
  onOpenEntryModal,
  onOpenGoogleSheets,
}: RegistryViewProps) {
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [columnGroup, setColumnGroup] = useState<ColumnGroup>('core');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingCell, setEditingCell] = useState<{ week: number; field: keyof WeeklyRecord } | null>(null);
  const [editValue, setEditValue] = useState('');
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((r) => {
      if (filterMode === 'recorded' && !r.hasActualData) return false;
      if (filterMode === 'pending' && r.hasActualData) return false;
      if (filterMode === 'alerts') {
        const belowProd = r.productionDelta !== null && r.productionDelta < -3;
        if (!r.mortalityAlert && !belowProd) return false;
      }
      if (q) {
        const startIso = resolveWeekStartIso(r.dateLabel, flock.startDate, r.ageWeek);
        const rangeLabel = formatWeekDateRange(startIso, r.dateLabel).toLowerCase();
        const matchesWeek = String(r.ageWeek).includes(q);
        const matchesPhase = r.feedPhase.toLowerCase().includes(q);
        const matchesDate = (r.dateLabel ?? '').toLowerCase().includes(q) || rangeLabel.includes(q);
        const matchesNotes = (r.notes ?? '').toLowerCase().includes(q);
        return matchesWeek || matchesPhase || matchesDate || matchesNotes;
      }
      return true;
    });
  }, [records, filterMode, searchQuery, flock.startDate]);

  const startEdit = (week: number, field: keyof WeeklyRecord, currentVal: number | string | null | undefined) => {
    setEditingCell({ week, field });
    setEditValue(currentVal === null || currentVal === undefined ? '' : String(currentVal));
  };

  const commitEdit = (record: ComputedWeeklyRecord, isText = false) => {
    if (!editingCell) return;
    const raw = flock.records.find((r) => r.ageWeek === record.ageWeek);
    if (!raw) {
      setEditingCell(null);
      return;
    }

    if (isText) {
      onUpdateRecord({ ...raw, [editingCell.field]: editValue.trim() });
    } else {
      const cleaned = editValue.trim().replace(',', '.');
      const num = cleaned === '' ? null : Number(cleaned);
      if (cleaned === '' || (Number.isFinite(num) && (num as number) >= 0)) {
        onUpdateRecord({ ...raw, [editingCell.field]: num });
      }
    }
    setEditingCell(null);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result ?? '');
        const { updated, importedCount } = importRecordsFromCsvText(text, flock.records);
        if (importedCount > 0) {
          onBulkReplaceRecords(updated, `Se importaron ${importedCount} semanas desde ${file.name}.`);
          setImportFeedback(`Importadas ${importedCount} semanas correctamente.`);
        } else {
          setImportFeedback('No se encontraron filas numéricas válidas en el archivo CSV.');
        }
      } catch {
        setImportFeedback('Error al leer el archivo CSV. Verifica que esté separado por comas.');
      }
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const nextEmptyWeek = useMemo(() => {
    const next = records.find((r) => !r.hasActualData);
    return next ? next.ageWeek : 18;
  }, [records]);

  const showCore = columnGroup === 'core' || columnGroup === 'all';
  const showFeed = columnGroup === 'feed' || columnGroup === 'all';
  const showQuality = columnGroup === 'quality' || columnGroup === 'all';

  const renderEditableNum = (
    r: ComputedWeeklyRecord,
    field: keyof WeeklyRecord,
    decimals: number,
    highlightClass = ''
  ) => {
    const val = r[field] as number | null;
    const isEditing = editingCell?.week === r.ageWeek && editingCell?.field === field;

    if (isEditing) {
      return (
        <input
          type="number"
          step={decimals >= 3 ? '0.001' : decimals === 2 ? '0.01' : '0.1'}
          autoFocus
          value={editValue}
          onChange={(e) => setEditValue(e.target.value)}
          onBlur={() => commitEdit(r)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commitEdit(r);
            if (e.key === 'Escape') setEditingCell(null);
          }}
          className="w-20 px-1.5 py-0.5 text-right text-xs font-mono bg-white border border-[#1F6F4A] rounded focus:outline-none tabular-nums"
        />
      );
    }

    if (!canEdit) {
      return (
        <span
          className={`block w-full text-right px-1.5 py-0.5 font-mono tabular-nums ${
            val === null ? 'text-[#A0AAA5]' : highlightClass || 'text-[#14211D] font-medium'
          }`}
        >
          {val !== null ? formatNumber(val, decimals) : '—'}
        </span>
      );
    }

    return (
      <button
        type="button"
        onClick={() => startEdit(r.ageWeek, field, val)}
        className={`w-full text-right px-1.5 py-0.5 rounded hover:bg-[#EAF3EE] transition-colors font-mono tabular-nums cursor-pointer ${
          val === null ? 'text-[#A0AAA5]' : highlightClass || 'text-[#14211D] font-medium'
        }`}
        title="Clic para editar"
      >
        {val !== null ? formatNumber(val, decimals) : '—'}
      </button>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-[#51605A] font-medium">
            {flock.company} · {flock.name} · {flock.lineage}
          </p>
          <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#14211D] mt-1">
            Hoja de registro semanal
          </h1>
          <p className="text-xs text-[#76847E] mt-1">
            {canEdit
              ? 'Haz clic en cualquier celda numérica para editar en línea. Masa de huevo, FC y % meta se calculan automáticamente.'
              : 'Modo consulta (solo lectura). Puedes filtrar, revisar métricas y exportar a CSV.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={handleImportFile}
          />
          <button
            type="button"
            onClick={onOpenGoogleSheets}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
              linkedSheetTitle
                ? hasPendingSheetSync
                  ? 'bg-[#FEF7ED] border-[#F3D7B6] text-[#C46A1C] hover:bg-[#FCECD9]'
                  : 'bg-[#EAF3EE] border-[#C6DFD0] text-[#1F6F4A] hover:bg-[#DCECE3]'
                : 'bg-white border-[#DFE3DD] text-[#14211D] hover:bg-[#F0F2EE]'
            }`}
          >
            <FileSpreadsheet
              className={`w-3.5 h-3.5 ${hasPendingSheetSync ? 'text-[#C46A1C]' : 'text-[#1F6F4A]'}`}
            />
            {linkedSheetTitle
              ? hasPendingSheetSync
                ? 'Google Sheets · Pendiente'
                : 'Google Sheets · Guardado'
              : 'Google Sheets'}
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#14211D] bg-white border border-[#DFE3DD] hover:bg-[#F0F2EE] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-[#51605A]" />
              Importar CSV
            </button>
          )}
          <button
            type="button"
            onClick={() => exportFlockToCsv(flock)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#14211D] bg-white border border-[#DFE3DD] hover:bg-[#F0F2EE] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#51605A]" />
            Exportar CSV
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={() => onOpenEntryModal(nextEmptyWeek)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1F6F4A] hover:bg-[#185A3B] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Registrar semana {nextEmptyWeek}
            </button>
          )}
        </div>
      </div>

      {importFeedback && (
        <div className="bg-[#EAF3EE] border border-[#C6DFD0] rounded-lg px-4 py-2.5 flex items-center justify-between text-xs text-[#14211D]">
          <span>{importFeedback}</span>
          <button
            type="button"
            onClick={() => setImportFeedback(null)}
            className="text-[#1F6F4A] font-medium hover:underline cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Filter & Column View Controls */}
      <div className="bg-white border border-[#DFE3DD] rounded-xl p-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#76847E] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar semana o fase..."
              className="pl-8 pr-3 py-1.5 text-xs bg-[#F6F7F5] border border-[#DFE3DD] rounded-lg w-48 focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30"
            />
          </div>

          <div className="inline-flex items-center p-1 bg-[#F0F2EE] rounded-lg">
            {(
              [
                { id: 'all', label: 'Todas' },
                { id: 'recorded', label: 'Con datos' },
                { id: 'alerts', label: 'Alertas' },
                { id: 'pending', label: 'Pendientes' },
              ] as { id: FilterMode; label: string }[]
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilterMode(f.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  filterMode === f.id
                    ? 'bg-white text-[#14211D] shadow-xs'
                    : 'text-[#51605A] hover:text-[#14211D]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="inline-flex items-center p-1 bg-[#F0F2EE] rounded-lg self-start md:self-auto">
          {(
            [
              { id: 'core', label: 'Producción' },
              { id: 'feed', label: 'Alimento y FC' },
              { id: 'quality', label: 'Peso y calidad' },
              { id: 'all', label: 'Vista Excel completa' },
            ] as { id: ColumnGroup; label: string }[]
          ).map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => setColumnGroup(g.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                columnGroup === g.id
                  ? 'bg-white text-[#14211D] shadow-xs'
                  : 'text-[#51605A] hover:text-[#14211D]'
              }`}
            >
              {g.label}
            </button>
          ))}
        </div>
      </div>

      {/* Data Grid */}
      <div className="bg-white border border-[#DFE3DD] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-[#F6F7F5] border-b border-[#DFE3DD] text-[#51605A]">
                <th className="sticky left-0 z-10 bg-[#F6F7F5] text-left font-semibold px-3 py-2.5 whitespace-nowrap border-r border-[#ECEFE9]">
                  Sem
                </th>
                <th className="text-left font-medium px-2.5 py-2.5 whitespace-nowrap">Periodo / Fecha</th>

                {showCore && (
                  <>
                    <th className="text-right font-medium px-2 py-2.5 whitespace-nowrap">% Mort. Act</th>
                    <th className="text-right font-medium px-2 py-2.5 whitespace-nowrap text-[#76847E]">Mort. Std</th>
                    <th className="text-right font-medium px-2 py-2.5 whitespace-nowrap">% Prod. Act</th>
                    <th className="text-right font-medium px-2 py-2.5 whitespace-nowrap text-[#76847E]">Prod. Std</th>
                    <th className="text-right font-medium px-2 py-2.5 whitespace-nowrap">Peso H. (g)</th>
                    <th className="text-right font-medium px-2 py-2.5 whitespace-nowrap text-[#76847E]">Peso Std</th>
                  </>
                )}

                {showFeed && (
                  <>
                    <th className="text-right font-medium px-2 py-2.5 whitespace-nowrap">Consumo Act</th>
                    <th className="text-right font-medium px-2 py-2.5 whitespace-nowrap text-[#76847E]">Cons. Std</th>
                    <th className="text-right font-medium px-2 py-2.5 whitespace-nowrap">Masa H. (g)</th>
                    <th className="text-right font-medium px-2 py-2.5 whitespace-nowrap text-[#76847E]">Masa Std</th>
                    <th className="text-right font-medium px-2 py-2.5 whitespace-nowrap">FC Act</th>
                    <th className="text-right font-medium px-2 py-2.5 whitespace-nowrap text-[#76847E]">FC Std</th>
                  </>
                )}

                {showQuality && (
                  <>
                    <th className="text-right font-medium px-2 py-2.5 whitespace-nowrap">Peso Corp.</th>
                    <th className="text-right font-medium px-2 py-2.5 whitespace-nowrap text-[#76847E]">STD (g)</th>
                    <th className="text-right font-medium px-2 py-2.5 whitespace-nowrap">% Meta</th>
                    <th className="text-right font-medium px-2 py-2.5 whitespace-nowrap">% Fisur.</th>
                    <th className="text-right font-medium px-2 py-2.5 whitespace-nowrap">% Frágil</th>
                    <th className="text-right font-medium px-2 py-2.5 whitespace-nowrap">% Sucio</th>
                    <th className="text-left font-medium px-2.5 py-2.5 whitespace-nowrap">Fase</th>
                  </>
                )}

                {canEdit && (
                  <th className="text-right font-medium px-3 py-2.5 whitespace-nowrap">Acción</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEFE9]">
              {filteredRecords.map((r) => (
                <tr key={r.ageWeek} className="hover:bg-[#F8FAF7] transition-colors h-10">
                  <td className="sticky left-0 z-10 bg-white font-mono font-semibold text-[#14211D] px-3 py-1.5 border-r border-[#ECEFE9] tabular-nums">
                    {r.ageWeek}
                  </td>
                  <td className="px-2.5 py-1.5 text-[#51605A] whitespace-nowrap">
                    {canEdit && editingCell?.week === r.ageWeek && editingCell?.field === 'dateLabel' ? (
                      <input
                        type="date"
                        autoFocus
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        onBlur={() => commitEdit(r, true)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitEdit(r, true);
                          if (e.key === 'Escape') setEditingCell(null);
                        }}
                        className="px-1.5 py-0.5 text-xs font-mono bg-white border border-[#1F6F4A] rounded focus:outline-none"
                      />
                    ) : (
                      (() => {
                        const startIso = resolveWeekStartIso(r.dateLabel, flock.startDate, r.ageWeek);
                        const rangeLabel = formatWeekDateRange(startIso, r.dateLabel);
                        return canEdit ? (
                          <button
                            type="button"
                            onClick={() => startEdit(r.ageWeek, 'dateLabel', startIso)}
                            className="hover:text-[#14211D] hover:underline cursor-pointer tabular-nums"
                            title="Clic para cambiar la fecha de inicio de esta semana"
                          >
                            {rangeLabel}
                          </button>
                        ) : (
                          <span className="tabular-nums">{rangeLabel}</span>
                        );
                      })()
                    )}
                  </td>

                  {showCore && (
                    <>
                      <td className="px-1.5 py-1.5">
                        {renderEditableNum(
                          r,
                          'mortalityActual',
                          3,
                          r.mortalityAlert ? 'text-[#DC2626] font-semibold' : 'text-[#14211D]'
                        )}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono text-[#76847E] tabular-nums">
                        {formatNumber(r.mortalityStd, 2)}
                      </td>
                      <td className="px-1.5 py-1.5">
                        {renderEditableNum(
                          r,
                          'productionActual',
                          1,
                          r.productionDelta !== null && r.productionDelta < -3
                            ? 'text-[#D97706] font-semibold'
                            : r.productionDelta !== null && r.productionDelta >= 0
                            ? 'text-[#16A34A] font-semibold'
                            : 'text-[#14211D]'
                        )}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono text-[#76847E] tabular-nums">
                        {formatNumber(r.productionStd, 1)}
                      </td>
                      <td className="px-1.5 py-1.5">{renderEditableNum(r, 'eggWeightActual', 1)}</td>
                      <td className="px-2 py-1.5 text-right font-mono text-[#76847E] tabular-nums">
                        {formatNumber(r.eggWeightStd, 1)}
                      </td>
                    </>
                  )}

                  {showFeed && (
                    <>
                      <td className="px-1.5 py-1.5">{renderEditableNum(r, 'feedIntakeActual', 0)}</td>
                      <td className="px-2 py-1.5 text-right font-mono text-[#76847E] tabular-nums">
                        {formatNumber(r.feedIntakeStd, 0)}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono text-[#14211D] tabular-nums">
                        {formatNumber(r.eggMassActual, 1)}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono text-[#76847E] tabular-nums">
                        {formatNumber(r.eggMassStd, 1)}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono text-[#14211D] tabular-nums">
                        {formatNumber(r.fcActual, 2)}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono text-[#76847E] tabular-nums">
                        {formatNumber(r.fcStd, 2)}
                      </td>
                    </>
                  )}

                  {showQuality && (
                    <>
                      <td className="px-1.5 py-1.5">{renderEditableNum(r, 'bodyWeightActual', 0)}</td>
                      <td className="px-2 py-1.5 text-right font-mono text-[#76847E] tabular-nums">
                        {formatNumber(r.bodyWeightStd, 0)}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono text-[#14211D] tabular-nums">
                        {r.bodyWeightPctGoal !== null ? `${formatNumber(r.bodyWeightPctGoal, 1)}%` : '—'}
                      </td>
                      <td className="px-1.5 py-1.5">{renderEditableNum(r, 'crackedPct', 2)}</td>
                      <td className="px-1.5 py-1.5">{renderEditableNum(r, 'fragilePct', 2)}</td>
                      <td className="px-1.5 py-1.5">{renderEditableNum(r, 'dirtyPct', 2)}</td>
                      <td className="px-2.5 py-1.5 text-[#51605A] whitespace-nowrap">
                        {canEdit && editingCell?.week === r.ageWeek && editingCell?.field === 'feedPhase' ? (
                          <input
                            type="text"
                            autoFocus
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            onBlur={() => commitEdit(r, true)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') commitEdit(r, true);
                              if (e.key === 'Escape') setEditingCell(null);
                            }}
                            className="w-24 px-1.5 py-0.5 text-xs bg-white border border-[#1F6F4A] rounded focus:outline-none"
                          />
                        ) : canEdit ? (
                          <button
                            type="button"
                            onClick={() => startEdit(r.ageWeek, 'feedPhase', r.feedPhase)}
                            className="hover:text-[#14211D] cursor-pointer"
                          >
                            {r.feedPhase || '—'}
                          </button>
                        ) : (
                          <span>{r.feedPhase || '—'}</span>
                        )}
                      </td>
                    </>
                  )}

                  {canEdit && (
                    <td className="px-3 py-1.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onOpenEntryModal(r.ageWeek)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#1F6F4A] hover:underline cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" />
                        Editar
                      </button>
                    </td>
                  )}
                </tr>
              ))}
              {filteredRecords.length === 0 && (
                <tr>
                  <td colSpan={22} className="py-10 text-center text-sm text-[#76847E]">
                    No hay semanas que coincidan con el filtro seleccionado.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
