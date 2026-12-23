import { useMemo, useState } from 'react';
import { Check, Plus, RotateCcw, Trash2, Edit2 } from 'lucide-react';
import { ClientRecord, FarmRecord, Flock, LineageType } from '../types/farm';
import {
  computeFlockRecords,
  cumulativeMortalityPct,
  estimateRemainingLayers,
  formatInt,
  formatNumber,
  getAverageMetric,
} from '../utils/calculations';
import { buildStandardRecordsForLineage } from '../data/bovansSeed';

interface FlocksViewProps {
  isCloudMode: boolean;
  canEdit?: boolean;
  clients: ClientRecord[];
  farms: FarmRecord[];
  flocks: Flock[];
  activeFlockId: string;
  onSelectFlock: (id: string) => void;
  onCreateFlock: (flock: Flock) => void | Promise<void>;
  onUpdateFlockMeta: (
    id: string,
    updates: Pick<Flock, 'company' | 'farmName' | 'name' | 'lineage' | 'housedLayers' | 'startDate' | 'notes'>
  ) => void | Promise<void>;
  onDeleteFlock: (id: string) => void | Promise<void>;
  onResetSeed: () => void;
  onGoToClients: () => void;
}

const LINEAGES: LineageType[] = [
  'BOVANS',
  'HY-LINE BROWN',
  'LOHMANN BROWN',
  'ISA BROWN',
  'PERSONALIZADA',
];

export function FlocksView({
  isCloudMode,
  canEdit = true,
  clients,
  farms,
  flocks,
  activeFlockId,
  onSelectFlock,
  onCreateFlock,
  onUpdateFlockMeta,
  onDeleteFlock,
  onResetSeed,
  onGoToClients,
}: FlocksViewProps) {
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingFlockId, setEditingFlockId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [filterClientId, setFilterClientId] = useState<string>('all');

  const [selectedClientId, setSelectedClientId] = useState('');
  const [selectedFarmId, setSelectedFarmId] = useState('');
  const [company, setCompany] = useState('AVICOLA GLEZ GLEZ');
  const [farmName, setFarmName] = useState('Granja Principal');
  const [name, setName] = useState('');
  const [lineage, setLineage] = useState<LineageType>('BOVANS');
  const [housedLayers, setHousedLayers] = useState('30000');
  const [startDate, setStartDate] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const visibleFlocks = useMemo(() => {
    if (!isCloudMode || filterClientId === 'all') return flocks;
    return flocks.filter((f) => f.clientId === filterClientId);
  }, [flocks, isCloudMode, filterClientId]);

  const farmsForSelectedClient = useMemo(
    () => farms.filter((fm) => fm.clientId === selectedClientId),
    [farms, selectedClientId]
  );

  const openCreate = () => {
    setEditingFlockId(null);
    const defaultClient = clients[0];
    const defaultFarm = defaultClient
      ? farms.find((fm) => fm.clientId === defaultClient.id)
      : undefined;
    setSelectedClientId(defaultClient?.id ?? '');
    setSelectedFarmId(defaultFarm?.id ?? '');
    setCompany(defaultClient?.name || flocks[0]?.company || 'AVICOLA GLEZ GLEZ');
    setFarmName(defaultFarm?.name || 'Granja Principal');
    setName(`LOTE - ${flocks.length + 1}`);
    setLineage('BOVANS');
    setHousedLayers('30000');
    setStartDate(new Date().toISOString().slice(0, 10));
    setNotes('');
    setShowCreateForm(true);
  };

  const openEdit = (flock: Flock) => {
    setEditingFlockId(flock.id);
    setSelectedClientId(flock.clientId ?? '');
    setSelectedFarmId(flock.farmId ?? '');
    setCompany(flock.company);
    setFarmName(flock.farmName ?? 'Granja Principal');
    setName(flock.name);
    setLineage(flock.lineage);
    setHousedLayers(String(flock.housedLayers));
    setStartDate(flock.startDate ?? '');
    setNotes(flock.notes ?? '');
    setShowCreateForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const layersNum = Math.max(1, Math.round(Number(housedLayers) || 1000));
    if (!name.trim()) return;

    setSubmitting(true);
    try {
      if (editingFlockId) {
        await onUpdateFlockMeta(editingFlockId, {
          company: company.trim() || 'MI GRANJA',
          farmName: farmName.trim() || 'Granja Principal',
          name: name.trim(),
          lineage,
          housedLayers: layersNum,
          startDate: startDate || undefined,
          notes: notes.trim(),
        });
      } else {
        const chosenClient = clients.find((c) => c.id === selectedClientId);
        const chosenFarm = farms.find((fm) => fm.id === selectedFarmId);
        const now = new Date().toISOString();
        const newFlock: Flock = {
          id: `lote-${Date.now()}`,
          clientId: chosenClient?.id,
          farmId: chosenFarm?.id,
          company: chosenClient?.name || company.trim() || 'MI GRANJA',
          farmName: chosenFarm?.name || farmName.trim() || 'Granja Principal',
          name: name.trim(),
          lineage,
          housedLayers: layersNum,
          startDate: startDate || undefined,
          notes: notes.trim(),
          status: 'active',
          createdAt: now,
          updatedAt: now,
          records: buildStandardRecordsForLineage(lineage, startDate || undefined),
        };
        await onCreateFlock(newFlock);
      }
      setShowCreateForm(false);
      setEditingFlockId(null);
    } finally {
      setSubmitting(false);
    }
  };

  const needsCloudSetup = isCloudMode && (clients.length === 0 || farms.length === 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-[#51605A] font-medium">
            {isCloudMode ? 'Sincronizado en la nube (Firestore)' : 'Administración local de lotes'}
          </p>
          <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#14211D] mt-1">
            Lotes y casetas
          </h1>
          <p className="text-xs text-[#76847E] mt-1">
            {isCloudMode
              ? 'Filtra por cliente y compara el rendimiento entre granjas y lotes.'
              : 'Gestiona múltiples lotes y compara sus promedios de producción.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isCloudMode && clients.length > 0 && (
            <select
              value={filterClientId}
              onChange={(e) => setFilterClientId(e.target.value)}
              className="px-3 py-2 text-xs font-medium bg-white border border-[#DFE3DD] rounded-lg text-[#14211D] focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30"
            >
              <option value="all">Todos los clientes</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}

          {!isCloudMode && (
            !confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#51605A] bg-white border border-[#DFE3DD] hover:text-[#14211D] hover:bg-[#F0F2EE] rounded-lg transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Cargar demo completo
              </button>
            ) : (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-[#FEF2F2] border border-[#FECACA] rounded-lg text-xs">
                <span className="text-[#991B1B]">¿Cargar los 3 lotes de demo?</span>
                <button
                  type="button"
                  onClick={() => {
                    onResetSeed();
                    setConfirmReset(false);
                  }}
                  className="font-semibold text-[#DC2626] hover:underline cursor-pointer"
                >
                  Confirmar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="text-[#51605A] hover:underline cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            )
          )}

          {canEdit && (
            needsCloudSetup ? (
              <button
                type="button"
                onClick={onGoToClients}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1F6F4A] hover:bg-[#185A3B] rounded-lg transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Crear granja
              </button>
            ) : (
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1F6F4A] hover:bg-[#185A3B] rounded-lg transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Nuevo lote
              </button>
            )
          )}
        </div>
      </div>

      {/* Create / Edit Form */}
      {showCreateForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-[#DFE3DD] rounded-xl p-5 space-y-4"
        >
          <h2 className="text-base font-semibold text-[#14211D]">
            {editingFlockId ? 'Editar datos del lote' : 'Registrar nuevo lote'}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {isCloudMode && !editingFlockId ? (
              <>
                <div>
                  <label htmlFor="flock-client" className="block text-xs font-medium text-[#51605A] mb-1">
                    Cliente
                  </label>
                  <select
                    id="flock-client"
                    value={selectedClientId}
                    required
                    onChange={(e) => {
                      const cId = e.target.value;
                      setSelectedClientId(cId);
                      const c = clients.find((item) => item.id === cId);
                      setCompany(c?.name ?? '');
                      const firstFarm = farms.find((fm) => fm.clientId === cId);
                      setSelectedFarmId(firstFarm?.id ?? '');
                      setFarmName(firstFarm?.name ?? '');
                    }}
                    className="w-full px-3 py-2 text-sm bg-[#F6F7F5] border border-[#DFE3DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30"
                  >
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="flock-farm" className="block text-xs font-medium text-[#51605A] mb-1">
                    Granja
                  </label>
                  <select
                    id="flock-farm"
                    value={selectedFarmId}
                    required
                    onChange={(e) => {
                      const fId = e.target.value;
                      setSelectedFarmId(fId);
                      const fm = farms.find((item) => item.id === fId);
                      setFarmName(fm?.name ?? '');
                    }}
                    className="w-full px-3 py-2 text-sm bg-[#F6F7F5] border border-[#DFE3DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30"
                  >
                    {farmsForSelectedClient.length === 0 ? (
                      <option value="">Sin granjas en este cliente</option>
                    ) : (
                      farmsForSelectedClient.map((fm) => (
                        <option key={fm.id} value={fm.id}>
                          {fm.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              </>
            ) : (
              <div>
                <label htmlFor="flock-company" className="block text-xs font-medium text-[#51605A] mb-1">
                  Compañía / Cliente
                </label>
                <input
                  id="flock-company"
                  type="text"
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm bg-[#F6F7F5] border border-[#DFE3DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30"
                />
              </div>
            )}

            <div>
              <label htmlFor="flock-name" className="block text-xs font-medium text-[#51605A] mb-1">
                Nombre del lote
              </label>
              <input
                id="flock-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="LOTE - 2"
                required
                className="w-full px-3 py-2 text-sm bg-[#F6F7F5] border border-[#DFE3DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30"
              />
            </div>

            <div>
              <label htmlFor="flock-lineage" className="block text-xs font-medium text-[#51605A] mb-1">
                Línea genética
              </label>
              <select
                id="flock-lineage"
                value={lineage}
                onChange={(e) => setLineage(e.target.value as LineageType)}
                className="w-full px-3 py-2 text-sm bg-[#F6F7F5] border border-[#DFE3DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30"
              >
                {LINEAGES.map((lin) => (
                  <option key={lin} value={lin}>
                    {lin}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="flock-layers" className="block text-xs font-medium text-[#51605A] mb-1">
                Aves alojadas
              </label>
              <input
                id="flock-layers"
                type="number"
                min="1"
                value={housedLayers}
                onChange={(e) => setHousedLayers(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#F6F7F5] border border-[#DFE3DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30"
              />
            </div>
            <div>
              <label htmlFor="flock-start" className="block text-xs font-medium text-[#51605A] mb-1">
                Fecha inicio postura (sem 18)
              </label>
              <input
                id="flock-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F6F7F5] border border-[#DFE3DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30"
              />
            </div>
            <div>
              <label htmlFor="flock-notes" className="block text-xs font-medium text-[#51605A] mb-1">
                Notas (opcional)
              </label>
              <input
                id="flock-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Caseta Norte..."
                className="w-full px-3 py-2 text-sm bg-[#F6F7F5] border border-[#DFE3DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setShowCreateForm(false);
                setEditingFlockId(null);
              }}
              className="px-4 py-2 text-xs font-medium text-[#51605A] hover:text-[#14211D] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting || (isCloudMode && !editingFlockId && !selectedFarmId)}
              className="px-4 py-2 text-xs font-medium text-white bg-[#1F6F4A] hover:bg-[#185A3B] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Guardando...' : editingFlockId ? 'Guardar cambios' : 'Crear lote'}
            </button>
          </div>
        </form>
      )}

      {/* Flock Comparison Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {visibleFlocks.map((flock) => {
          const isActive = flock.id === activeFlockId;
          const computed = computeFlockRecords(flock.records);
          const actual = computed.filter((r) => r.hasActualData);
          const avgProd = getAverageMetric(actual, (r) => r.productionActual);
          const avgEggW = getAverageMetric(actual, (r) => r.eggWeightActual);
          const avgFeed = getAverageMetric(actual, (r) => r.feedIntakeActual);
          const remaining = estimateRemainingLayers(flock);
          const cumMort = cumulativeMortalityPct(flock);

          return (
            <div
              key={flock.id}
              className={`bg-white border rounded-xl p-5 flex flex-col justify-between transition-colors ${
                isActive ? 'border-[#1F6F4A]' : 'border-[#DFE3DD] hover:border-[#C5CCC3]'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs text-[#51605A]">
                      {flock.company}
                      {flock.farmName ? ` · ${flock.farmName}` : ''}
                      {` · ${flock.lineage}`}
                      {isActive && ' · Lote activo'}
                    </p>
                    <h2 className="text-xl font-semibold text-[#14211D] mt-0.5">{flock.name}</h2>
                  </div>
                  {canEdit && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(flock)}
                        className="p-1.5 text-[#51605A] hover:text-[#14211D] hover:bg-[#F0F2EE] rounded-md transition-colors cursor-pointer"
                        aria-label={`Editar ${flock.name}`}
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      {flocks.length > 1 && confirmDeleteId !== flock.id && (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(flock.id)}
                          className="p-1.5 text-[#51605A] hover:text-[#DC2626] hover:bg-[#FEF2F2] rounded-md transition-colors cursor-pointer"
                          aria-label={`Eliminar ${flock.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {confirmDeleteId === flock.id && (
                  <div className="mt-3 px-3 py-2 bg-[#FEF2F2] border border-[#FECACA] rounded-lg flex items-center justify-between text-xs">
                    <span className="text-[#991B1B]">¿Eliminar {flock.name} definitivamente?</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await onDeleteFlock(flock.id);
                          setConfirmDeleteId(null);
                        }}
                        className="font-semibold text-[#DC2626] hover:underline cursor-pointer"
                      >
                        Eliminar
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="text-[#51605A] hover:underline cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5 pt-4 border-t border-[#ECEFE9]">
                  <div>
                    <p className="text-[11px] text-[#76847E]">Semanas reg.</p>
                    <p className="text-sm font-mono font-semibold text-[#14211D] tabular-nums mt-0.5">
                      {flock.records.length > 0 ? actual.length : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#76847E]">Prod. prom.</p>
                    <p className="text-sm font-mono font-semibold text-[#14211D] tabular-nums mt-0.5">
                      {avgProd !== null ? `${formatNumber(avgProd, 1)}%` : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#76847E]">Peso huevo</p>
                    <p className="text-sm font-mono font-semibold text-[#14211D] tabular-nums mt-0.5">
                      {avgEggW !== null ? `${formatNumber(avgEggW, 1)} g` : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#76847E]">Consumo</p>
                    <p className="text-sm font-mono font-semibold text-[#14211D] tabular-nums mt-0.5">
                      {avgFeed !== null ? `${formatNumber(avgFeed, 1)} g` : '—'}
                    </p>
                  </div>
                </div>

                {flock.notes && <p className="text-xs text-[#51605A] mt-3">{flock.notes}</p>}
              </div>

              <div className="flex items-center justify-between gap-3 mt-5 pt-3 border-t border-[#ECEFE9]">
                <p className="text-xs text-[#51605A] font-mono tabular-nums">
                  {formatInt(remaining)} / {formatInt(flock.housedLayers)} aves · {formatNumber(cumMort, 2)}% mort.
                </p>
                <button
                  type="button"
                  onClick={() => onSelectFlock(flock.id)}
                  disabled={isActive}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[#EAF3EE] text-[#1F6F4A] cursor-default'
                      : 'bg-[#14211D] text-white hover:bg-[#1F6F4A] cursor-pointer'
                  }`}
                >
                  {isActive ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Activo
                    </>
                  ) : (
                    'Abrir tablero'
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
