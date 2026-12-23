import { useState } from 'react';
import {
  Building2,
  Cloud,
  CloudUpload,
  Edit2,
  LogIn,
  MapPin,
  Plus,
  Trash2,
  Warehouse,
} from 'lucide-react';
import { ClientRecord, FarmRecord, Flock } from '../types/farm';
import { formatInt } from '../utils/calculations';

interface ClientsViewProps {
  isAuthenticated: boolean;
  isAdmin?: boolean;
  canEditFarms?: boolean;
  isLoadingCloud: boolean;
  isMigrating: boolean;
  clients: ClientRecord[];
  farms: FarmRecord[];
  flocks: Flock[];
  localFlocksCount: number;
  onSignIn: () => void;
  onMigrateLocal: () => void;
  onLoadCloudDemo: () => void;
  onCreateClient: (input: { name: string; contactName?: string; city?: string; notes?: string }) => Promise<void>;
  onUpdateClient: (id: string, input: { name: string; contactName?: string; city?: string; notes?: string }) => Promise<void>;
  onDeleteClient: (id: string) => Promise<void>;
  onCreateFarm: (input: { clientId: string; name: string; location?: string; capacity?: number | null; notes?: string }) => Promise<void>;
  onUpdateFarm: (id: string, input: { name: string; location?: string; capacity?: number | null; notes?: string }) => Promise<void>;
  onDeleteFarm: (id: string) => Promise<void>;
  onOpenFlock: (flockId: string) => void;
}

export function ClientsView({
  isAuthenticated,
  isAdmin = true,
  canEditFarms = true,
  isLoadingCloud,
  isMigrating,
  clients,
  farms,
  flocks,
  localFlocksCount,
  onSignIn,
  onMigrateLocal,
  onLoadCloudDemo,
  onCreateClient,
  onUpdateClient,
  onDeleteClient,
  onCreateFarm,
  onUpdateFarm,
  onDeleteFarm,
  onOpenFlock,
}: ClientsViewProps) {
  const [showClientForm, setShowClientForm] = useState(false);
  const [editingClient, setEditingClient] = useState<ClientRecord | null>(null);
  const [clientName, setClientName] = useState('');
  const [contactName, setContactName] = useState('');
  const [city, setCity] = useState('');
  const [clientNotes, setClientNotes] = useState('');

  const [farmFormClientId, setFarmFormClientId] = useState<string | null>(null);
  const [editingFarm, setEditingFarm] = useState<FarmRecord | null>(null);
  const [farmName, setFarmName] = useState('');
  const [farmLocation, setFarmLocation] = useState('');
  const [farmCapacity, setFarmCapacity] = useState('');
  const [farmNotes, setFarmNotes] = useState('');

  const [confirmDeleteClientId, setConfirmDeleteClientId] = useState<string | null>(null);
  const [confirmDeleteFarmId, setConfirmDeleteFarmId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const openNewClient = () => {
    setEditingClient(null);
    setClientName('');
    setContactName('');
    setCity('');
    setClientNotes('');
    setShowClientForm(true);
  };

  const openEditClient = (c: ClientRecord) => {
    setEditingClient(c);
    setClientName(c.name);
    setContactName(c.contactName ?? '');
    setCity(c.city ?? '');
    setClientNotes(c.notes ?? '');
    setShowClientForm(true);
  };

  const submitClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName.trim()) return;
    setSaving(true);
    try {
      if (editingClient) {
        await onUpdateClient(editingClient.id, {
          name: clientName.trim(),
          contactName: contactName.trim(),
          city: city.trim(),
          notes: clientNotes.trim(),
        });
      } else {
        await onCreateClient({
          name: clientName.trim(),
          contactName: contactName.trim(),
          city: city.trim(),
          notes: clientNotes.trim(),
        });
      }
      setShowClientForm(false);
      setEditingClient(null);
    } finally {
      setSaving(false);
    }
  };

  const openNewFarm = (clientId: string) => {
    setEditingFarm(null);
    setFarmFormClientId(clientId);
    setFarmName('');
    setFarmLocation('');
    setFarmCapacity('30000');
    setFarmNotes('');
  };

  const openEditFarm = (f: FarmRecord) => {
    setEditingFarm(f);
    setFarmFormClientId(f.clientId);
    setFarmName(f.name);
    setFarmLocation(f.location ?? '');
    setFarmCapacity(f.capacity ? String(f.capacity) : '');
    setFarmNotes(f.notes ?? '');
  };

  const submitFarm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!farmFormClientId || !farmName.trim()) return;
    setSaving(true);
    try {
      const cap = farmCapacity.trim() ? Number(farmCapacity) : null;
      if (editingFarm) {
        await onUpdateFarm(editingFarm.id, {
          name: farmName.trim(),
          location: farmLocation.trim(),
          capacity: cap && Number.isFinite(cap) ? cap : null,
          notes: farmNotes.trim(),
        });
      } else {
        await onCreateFarm({
          clientId: farmFormClientId,
          name: farmName.trim(),
          location: farmLocation.trim(),
          capacity: cap && Number.isFinite(cap) ? cap : null,
          notes: farmNotes.trim(),
        });
      }
      setFarmFormClientId(null);
      setEditingFarm(null);
    } finally {
      setSaving(false);
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="space-y-6">
        <div>
          <p className="text-xs text-[#51605A] font-medium">Base de datos en la nube</p>
          <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#14211D] mt-1">
            Clientes y granjas
          </h1>
        </div>

        <div className="bg-white border border-[#DFE3DD] rounded-xl p-8 sm:p-10 max-w-2xl">
          <div className="w-10 h-10 rounded-xl bg-[#EAF3EE] text-[#1F6F4A] flex items-center justify-center mb-4">
            <Cloud className="w-5 h-5" />
          </div>
          <h2 className="text-lg font-semibold text-[#14211D]">
            Conecta tu cuenta para sincronizar clientes y granjas
          </h2>
          <p className="text-sm text-[#51605A] mt-2 leading-relaxed">
            La base de datos Firestore ya está enlazada y protegida. Inicia sesión con Google o con tu correo autorizado para consultar o actualizar clientes, granjas y lotes desde cualquier equipo.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#1F6F4A] hover:bg-[#185A3B] rounded-lg transition-colors cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              Iniciar sesión
            </button>
          </div>
          <p className="text-xs text-[#76847E] mt-4">
            Tus datos locales actuales ({localFlocksCount} {localFlocksCount === 1 ? 'lote' : 'lotes'}) siguen seguros y podrás subirlos a la nube en un clic después de iniciar sesión.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-[#51605A] font-medium">
            Sincronizado en Firestore · {clients.length} {clients.length === 1 ? 'cliente' : 'clientes'} · {farms.length} {farms.length === 1 ? 'granja' : 'granjas'}
          </p>
          <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#14211D] mt-1">
            Clientes y granjas
          </h1>
          <p className="text-xs text-[#76847E] mt-1">
            Organiza tus empresas, sus granjas físicas y los lotes asociados a cada una.
          </p>
        </div>

        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2">
            {localFlocksCount > 0 && clients.length === 0 && (
              <button
                type="button"
                onClick={onMigrateLocal}
                disabled={isMigrating}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1F6F4A] bg-[#EAF3EE] border border-[#C6DFD0] hover:bg-[#DCECE3] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
              >
                <CloudUpload className="w-3.5 h-3.5" />
                {isMigrating ? 'Subiendo...' : 'Subir datos locales'}
              </button>
            )}
            <button
              type="button"
              onClick={onLoadCloudDemo}
              disabled={isMigrating}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#14211D] bg-white border border-[#DFE3DD] hover:bg-[#F0F2EE] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
            >
              <CloudUpload className="w-3.5 h-3.5 text-[#51605A]" />
              {isMigrating ? 'Cargando demo...' : 'Cargar demo multi-cliente'}
            </button>
            <button
              type="button"
              onClick={openNewClient}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1F6F4A] hover:bg-[#185A3B] rounded-lg transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Nuevo cliente
            </button>
          </div>
        )}
      </div>

      {/* Create / Edit Client Form */}
      {showClientForm && (
        <form onSubmit={submitClient} className="bg-white border border-[#DFE3DD] rounded-xl p-5 space-y-4">
          <h2 className="text-base font-semibold text-[#14211D]">
            {editingClient ? 'Editar cliente' : 'Registrar nuevo cliente'}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="cli-name" className="block text-xs font-medium text-[#51605A] mb-1">
                Razón social / Empresa
              </label>
              <input
                id="cli-name"
                type="text"
                required
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Ej. Avícola Del Norte"
                className="w-full px-3 py-2 text-sm bg-[#F6F7F5] border border-[#DFE3DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30"
              />
            </div>
            <div>
              <label htmlFor="cli-contact" className="block text-xs font-medium text-[#51605A] mb-1">
                Contacto / Encargado
              </label>
              <input
                id="cli-contact"
                type="text"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="Nombre del responsable"
                className="w-full px-3 py-2 text-sm bg-[#F6F7F5] border border-[#DFE3DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30"
              />
            </div>
            <div>
              <label htmlFor="cli-city" className="block text-xs font-medium text-[#51605A] mb-1">
                Ciudad / Región
              </label>
              <input
                id="cli-city"
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Ej. Tepatitlán, Jalisco"
                className="w-full px-3 py-2 text-sm bg-[#F6F7F5] border border-[#DFE3DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30"
              />
            </div>
          </div>
          <div>
            <label htmlFor="cli-notes" className="block text-xs font-medium text-[#51605A] mb-1">
              Notas (opcional)
            </label>
            <input
              id="cli-notes"
              type="text"
              value={clientNotes}
              onChange={(e) => setClientNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#F6F7F5] border border-[#DFE3DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setShowClientForm(false);
                setEditingClient(null);
              }}
              className="px-4 py-2 text-xs font-medium text-[#51605A] hover:text-[#14211D] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-[#1F6F4A] hover:bg-[#185A3B] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Guardando...' : editingClient ? 'Guardar cambios' : 'Crear cliente'}
            </button>
          </div>
        </form>
      )}

      {/* Loading state */}
      {isLoadingCloud ? (
        <div className="bg-white border border-[#DFE3DD] rounded-xl p-8 text-sm text-[#51605A]">
          Cargando clientes y granjas desde Firestore...
        </div>
      ) : clients.length === 0 ? (
        <div className="bg-white border border-[#DFE3DD] rounded-xl p-8 sm:p-10 text-center space-y-4">
          <div className="w-10 h-10 rounded-xl bg-[#F0F2EE] text-[#51605A] flex items-center justify-center mx-auto">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-[#14211D]">
              Tu base de datos en la nube está lista
            </h2>
            <p className="text-sm text-[#51605A] mt-1 max-w-lg mx-auto">
              Puedes subir tus datos locales ({localFlocksCount > 0 ? 'AVICOLA GLEZ GLEZ · LOTE - 1' : 'base Bovans'}) en un clic, o registrar tu primer cliente manualmente.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            {localFlocksCount > 0 && (
              <button
                type="button"
                onClick={onMigrateLocal}
                disabled={isMigrating}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1F6F4A] hover:bg-[#185A3B] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
              >
                <CloudUpload className="w-4 h-4" />
                {isMigrating ? 'Subiendo lotes y semanas...' : 'Subir mis datos locales a Firestore'}
              </button>
            )}
            <button
              type="button"
              onClick={openNewClient}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#14211D] bg-white border border-[#DFE3DD] hover:bg-[#F0F2EE] rounded-lg transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Crear cliente vacío
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {clients.map((client) => {
            const clientFarms = farms.filter((f) => f.clientId === client.id);
            const clientFlocks = flocks.filter((fl) => fl.clientId === client.id);

            return (
              <section key={client.id} className="bg-white border border-[#DFE3DD] rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-[#ECEFE9] flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-lg bg-[#EAF3EE] text-[#1F6F4A] flex items-center justify-center shrink-0 mt-0.5">
                      <Building2 className="w-4 h-4" />
                    </div>
                    <div>
                      <h2 className="text-base font-semibold text-[#14211D]">{client.name}</h2>
                      <p className="text-xs text-[#51605A] mt-0.5 flex flex-wrap items-center gap-x-2">
                        {client.contactName && <span>{client.contactName}</span>}
                        {client.city && (
                          <>
                            {client.contactName && <span aria-hidden="true">·</span>}
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3 h-3" />
                              {client.city}
                            </span>
                          </>
                        )}
                        {(client.contactName || client.city) && <span aria-hidden="true">·</span>}
                        <span className="font-mono tabular-nums">
                          {clientFarms.length} {clientFarms.length === 1 ? 'granja' : 'granjas'} · {clientFlocks.length} {clientFlocks.length === 1 ? 'lote' : 'lotes'}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {canEditFarms && (
                      <button
                        type="button"
                        onClick={() => openNewFarm(client.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#1F6F4A] bg-[#EAF3EE] hover:bg-[#DCECE3] rounded-md transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Agregar granja
                      </button>
                    )}
                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditClient(client)}
                          className="p-1.5 text-[#51605A] hover:text-[#14211D] hover:bg-[#F0F2EE] rounded-md transition-colors cursor-pointer"
                          aria-label={`Editar ${client.name}`}
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        {clientFarms.length === 0 && confirmDeleteClientId !== client.id && (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteClientId(client.id)}
                            className="p-1.5 text-[#51605A] hover:text-[#DC2626] hover:bg-[#FEF2F2] rounded-md transition-colors cursor-pointer"
                            aria-label={`Eliminar ${client.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {confirmDeleteClientId === client.id && (
                  <div className="px-5 py-2.5 bg-[#FEF2F2] border-b border-[#FECACA] flex items-center justify-between text-xs">
                    <span className="text-[#991B1B]">¿Eliminar cliente {client.name}?</span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={async () => {
                          await onDeleteClient(client.id);
                          setConfirmDeleteClientId(null);
                        }}
                        className="font-semibold text-[#DC2626] hover:underline cursor-pointer"
                      >
                        Eliminar
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteClientId(null)}
                        className="text-[#51605A] hover:underline cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}

                {/* Farm Inline Form for this Client */}
                {farmFormClientId === client.id && (
                  <form
                    onSubmit={submitFarm}
                    className="px-5 py-4 bg-[#F6F7F5] border-b border-[#ECEFE9] space-y-3"
                  >
                    <h3 className="text-xs font-semibold text-[#14211D]">
                      {editingFarm ? `Editar ${editingFarm.name}` : `Nueva granja para ${client.name}`}
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <input
                        type="text"
                        required
                        value={farmName}
                        onChange={(e) => setFarmName(e.target.value)}
                        placeholder="Nombre de granja"
                        className="px-3 py-2 text-xs bg-white border border-[#DFE3DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30"
                      />
                      <input
                        type="text"
                        value={farmLocation}
                        onChange={(e) => setFarmLocation(e.target.value)}
                        placeholder="Ubicación / municipio"
                        className="px-3 py-2 text-xs bg-white border border-[#DFE3DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30"
                      />
                      <input
                        type="number"
                        min="0"
                        value={farmCapacity}
                        onChange={(e) => setFarmCapacity(e.target.value)}
                        placeholder="Capacidad total de aves"
                        className="px-3 py-2 text-xs font-mono bg-white border border-[#DFE3DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30"
                      />
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setFarmFormClientId(null);
                          setEditingFarm(null);
                        }}
                        className="px-3 py-1.5 text-xs text-[#51605A] hover:text-[#14211D] cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        disabled={saving}
                        className="px-3 py-1.5 text-xs font-medium text-white bg-[#1F6F4A] hover:bg-[#185A3B] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                      >
                        {saving ? 'Guardando...' : editingFarm ? 'Actualizar granja' : 'Guardar granja'}
                      </button>
                    </div>
                  </form>
                )}

                {/* Farms List */}
                <div className="divide-y divide-[#ECEFE9]">
                  {clientFarms.length === 0 ? (
                    <div className="px-5 py-4 text-xs text-[#76847E]">
                      Sin granjas registradas aún. Haz clic en “Agregar granja” para crear la primera.
                    </div>
                  ) : (
                    clientFarms.map((farm) => {
                      const farmFlocks = flocks.filter((fl) => fl.farmId === farm.id);
                      return (
                        <div key={farm.id} className="px-5 py-3.5 flex flex-col gap-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Warehouse className="w-4 h-4 text-[#51605A] shrink-0" />
                              <span className="text-sm font-medium text-[#14211D]">{farm.name}</span>
                              {farm.location && (
                                <span className="text-xs text-[#76847E]">· {farm.location}</span>
                              )}
                              {farm.capacity !== null && farm.capacity !== undefined && farm.capacity > 0 && (
                                <span className="text-xs font-mono text-[#76847E] tabular-nums">
                                  · Cap. {formatInt(farm.capacity)} aves
                                </span>
                              )}
                            </div>
                            {canEditFarms && (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditFarm(farm)}
                                  className="p-1.5 text-[#51605A] hover:text-[#14211D] hover:bg-[#F0F2EE] rounded-md cursor-pointer"
                                  aria-label={`Editar ${farm.name}`}
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                {farmFlocks.length === 0 && confirmDeleteFarmId !== farm.id && (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteFarmId(farm.id)}
                                    className="p-1.5 text-[#51605A] hover:text-[#DC2626] hover:bg-[#FEF2F2] rounded-md cursor-pointer"
                                    aria-label={`Eliminar ${farm.name}`}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            )}
                          </div>

                          {confirmDeleteFarmId === farm.id && (
                            <div className="px-3 py-1.5 bg-[#FEF2F2] border border-[#FECACA] rounded-md flex items-center justify-between text-xs">
                              <span className="text-[#991B1B]">¿Eliminar {farm.name}?</span>
                              <div className="flex items-center gap-3">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await onDeleteFarm(farm.id);
                                    setConfirmDeleteFarmId(null);
                                  }}
                                  className="font-semibold text-[#DC2626] hover:underline cursor-pointer"
                                >
                                  Eliminar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteFarmId(null)}
                                  className="text-[#51605A] hover:underline cursor-pointer"
                                >
                                  Cancelar
                                </button>
                              </div>
                            </div>
                          )}

                          {farmFlocks.length > 0 && (
                            <div className="pl-6 flex flex-wrap gap-2">
                              {farmFlocks.map((fl) => (
                                <button
                                  key={fl.id}
                                  type="button"
                                  onClick={() => onOpenFlock(fl.id)}
                                  className="text-xs px-2.5 py-1 rounded-md bg-[#F6F7F5] border border-[#DFE3DD] hover:border-[#1F6F4A] hover:text-[#1F6F4A] transition-colors font-mono tabular-nums cursor-pointer"
                                >
                                  {fl.name} · {fl.lineage} ({formatInt(fl.housedLayers)} aves)
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
