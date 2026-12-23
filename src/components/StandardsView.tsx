import { useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ComputedWeeklyRecord, Flock, WeeklyRecord } from '../types/farm';
import { formatNumber } from '../utils/calculations';

interface StandardsViewProps {
  flock: Flock;
  records: ComputedWeeklyRecord[];
  canEdit?: boolean;
  onUpdateRecord: (record: WeeklyRecord) => void;
}

export function StandardsView({ flock, records, canEdit = true, onUpdateRecord }: StandardsViewProps) {
  const [editingCell, setEditingCell] = useState<{ week: number; field: keyof WeeklyRecord } | null>(null);
  const [editValue, setEditValue] = useState('');
  const [showAllWeeks, setShowAllWeeks] = useState(false);

  const visibleRecords = showAllWeeks ? records : records.filter((r) => r.ageWeek <= 90);

  const startEdit = (week: number, field: keyof WeeklyRecord, val: number | null) => {
    if (!canEdit) return;
    setEditingCell({ week, field });
    setEditValue(val === null ? '' : String(val));
  };

  const commitEdit = (week: number) => {
    if (!editingCell || !canEdit) return;
    const raw = flock.records.find((r) => r.ageWeek === week);
    if (!raw) {
      setEditingCell(null);
      return;
    }
    const cleaned = editValue.trim().replace(',', '.');
    const num = cleaned === '' ? null : Number(cleaned);
    if (cleaned === '' || (Number.isFinite(num) && (num as number) >= 0)) {
      onUpdateRecord({ ...raw, [editingCell.field]: num });
    }
    setEditingCell(null);
  };

  const renderStdCell = (r: ComputedWeeklyRecord, field: keyof WeeklyRecord, decimals: number) => {
    const val = r[field] as number | null;
    const isEditing = canEdit && editingCell?.week === r.ageWeek && editingCell?.field === field;
    if (isEditing) {
      return (
        <input
          type="number"
          step={decimals >= 2 ? '0.01' : '0.1'}
          autoFocus
          value={editValue}
          onChange={(e) => setEditValue(e.target.value)}
          onBlur={() => commitEdit(r.ageWeek)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commitEdit(r.ageWeek);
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
            val === null ? 'text-[#A0AAA5]' : 'text-[#14211D]'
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
          val === null ? 'text-[#A0AAA5]' : 'text-[#14211D]'
        }`}
        title="Clic para ajustar estándar"
      >
        {val !== null ? formatNumber(val, decimals) : '—'}
      </button>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-[#51605A] font-medium">
            {flock.name} · Línea {flock.lineage}
          </p>
          <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#14211D] mt-1">
            Curva estándar de referencia
          </h1>
          <p className="text-xs text-[#76847E] mt-1 max-w-2xl">
            {canEdit
              ? 'Ajusta los valores objetivo para este lote haciendo clic en cualquier celda. La masa de huevo y conversión alimenticia (FC) estándar se recalculan automáticamente para evitar errores de fórmula como #¡DIV/0!.'
              : 'Consulta los valores objetivo de referencia genética configurados para este lote.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAllWeeks((v) => !v)}
          className="px-3.5 py-2 text-xs font-medium text-[#14211D] bg-white border border-[#DFE3DD] hover:bg-[#F0F2EE] rounded-lg transition-colors whitespace-nowrap self-start sm:self-auto cursor-pointer"
        >
          {showAllWeeks ? 'Mostrar hasta sem 90' : 'Mostrar semanas 91–106'}
        </button>
      </div>

      {/* Standard Curve Preview Chart */}
      <div className="bg-white border border-[#DFE3DD] rounded-xl p-5">
        <div className="flex items-center justify-between gap-3 mb-3">
          <h2 className="text-sm font-semibold text-[#14211D]">
            Perfil esperado de producción (%) y peso de huevo (g)
          </h2>
          <div className="flex items-center gap-3 text-[11px] text-[#51605A]">
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-[#1F6F4A]" />
              Producción (%)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-[#C46A1C]" />
              Peso huevo (g)
            </span>
          </div>
        </div>
        <div className="h-[220px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={records.filter((r) => r.ageWeek <= 90)} margin={{ top: 8, right: 12, left: -14, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#ECEFE9" />
              <XAxis dataKey="ageWeek" tick={{ fontSize: 11, fill: '#76847E', fontFamily: 'IBM Plex Mono' }} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: '#76847E', fontFamily: 'IBM Plex Mono' }} axisLine={false} tickLine={false} />
              <Tooltip />
              <Line type="monotone" dataKey="productionStd" name="Prod. Std (%)" stroke="#1F6F4A" strokeWidth={2} dot={false} connectNulls />
              <Line type="monotone" dataKey="eggWeightStd" name="Peso H. Std (g)" stroke="#C46A1C" strokeWidth={2} dot={false} connectNulls />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Editable Standards Table */}
      <div className="bg-white border border-[#DFE3DD] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-[#F6F7F5] border-b border-[#DFE3DD] text-[#51605A]">
                <th className="text-left font-semibold px-4 py-2.5 whitespace-nowrap">Semana</th>
                <th className="text-right font-medium px-3 py-2.5 whitespace-nowrap">% Mort. Std</th>
                <th className="text-right font-medium px-3 py-2.5 whitespace-nowrap">Prod. Std (%)</th>
                <th className="text-right font-medium px-3 py-2.5 whitespace-nowrap">Peso H. Std (g)</th>
                <th className="text-right font-medium px-3 py-2.5 whitespace-nowrap">Consumo Std (g/d)</th>
                <th className="text-right font-medium px-3 py-2.5 whitespace-nowrap">Peso Corp. Std (g)</th>
                <th className="text-right font-medium px-3 py-2.5 whitespace-nowrap text-[#76847E]">Masa H. Std (calc.)</th>
                <th className="text-right font-medium px-4 py-2.5 whitespace-nowrap text-[#76847E]">FC Std (calc.)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEFE9]">
              {visibleRecords.map((r) => (
                <tr key={r.ageWeek} className="hover:bg-[#F8FAF7] transition-colors h-9">
                  <td className="px-4 py-1 font-mono font-semibold text-[#14211D] tabular-nums">{r.ageWeek}</td>
                  <td className="px-2 py-1">{renderStdCell(r, 'mortalityStd', 2)}</td>
                  <td className="px-2 py-1">{renderStdCell(r, 'productionStd', 1)}</td>
                  <td className="px-2 py-1">{renderStdCell(r, 'eggWeightStd', 1)}</td>
                  <td className="px-2 py-1">{renderStdCell(r, 'feedIntakeStd', 0)}</td>
                  <td className="px-2 py-1">{renderStdCell(r, 'bodyWeightStd', 0)}</td>
                  <td className="px-3 py-1 text-right font-mono text-[#76847E] tabular-nums">
                    {formatNumber(r.eggMassStd, 1)}
                  </td>
                  <td className="px-4 py-1 text-right font-mono text-[#76847E] tabular-nums">
                    {formatNumber(r.fcStd, 2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
