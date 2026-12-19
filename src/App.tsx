import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  BarChart3,
  Building2,
  Cloud,
  Download,
  Egg,
  Layers,
  LogIn,
  LogOut,
  Menu,
  Plus,
  Printer,
  SlidersHorizontal,
  Table2,
  X,
} from 'lucide-react';
import { auth, googleProvider } from './firebase';
import {
  AppView,
  ClientRecord,
  FarmRecord,
  FarmStoreState,
  Flock,
  WeeklyRecord,
} from './types/farm';
import { computeFlockRecords, formatInt } from './utils/calculations';
import {
  exportFlockToCsv,
  loadFarmState,
  resetToSeedState,
  saveFarmState,
} from './utils/csv';
import {
  batchSaveCloudWeeks,
  createCloudClient,
  createCloudFarm,
  createCloudFlockWithWeeks,
  deleteCloudClient,
  deleteCloudFarm,
  deleteCloudFlock,
  ensureUserProfile,
  fetchFlockWeeks,
  fetchWorkspaceData,
  migrateLocalFlocksToCloud,
  saveCloudWeek,
  updateCloudClient,
  updateCloudFarm,
  updateCloudFlockMeta,
} from './services/firestoreService';
import { DashboardView } from './components/DashboardView';
import { RegistryView } from './components/RegistryView';
import { StandardsView } from './components/StandardsView';
import { FlocksView } from './components/FlocksView';
import { ClientsView } from './components/ClientsView';
import { WeeklyEntryModal } from './components/WeeklyEntryModal';

const NAV_ITEMS: { id: AppView; label: string; icon: typeof BarChart3 }[] = [
  { id: 'dashboard', label: 'Tablero', icon: BarChart3 },
  { id: 'registry', label: 'Registro', icon: Table2 },
  { id: 'standards', label: 'Estándares', icon: SlidersHorizontal },
  { id: 'flocks', label: 'Lotes', icon: Layers },
  { id: 'clients', label: 'Clientes y granjas', icon: Building2 },
];

export default function App() {
  const [localStore, setLocalStore] = useState<FarmStoreState>(() => loadFarmState());
  const [activeView, setActiveView] = useState<AppView>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [entryModalWeek, setEntryModalWeek] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Firebase Auth & Cloud state
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [cloudClients, setCloudClients] = useState<ClientRecord[]>([]);
  const [cloudFarms, setCloudFarms] = useState<FarmRecord[]>([]);
  const [cloudFlocks, setCloudFlocks] = useState<Flock[]>([]);
  const [cloudActiveFlockId, setCloudActiveFlockId] = useState<string>('');
  const [isLoadingCloud, setIsLoadingCloud] = useState(false);
  const [isMigrating, setIsMigrating] = useState(false);
  const [weeksLoadedFor, setWeeksLoadedFor] = useState<Record<string, boolean>>({});

  useEffect(() => {
    saveFarmState(localStore);
  }, [localStore]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const loadCloudData = useCallback(async (currentUser: User) => {
    setIsLoadingCloud(true);
    try {
      await ensureUserProfile(currentUser);
      const data = await fetchWorkspaceData(currentUser.uid);
      setCloudClients(data.clients);
      setCloudFarms(data.farms);
      setCloudFlocks(data.flocks);
      setWeeksLoadedFor({});
      if (data.flocks.length > 0) {
        setCloudActiveFlockId((prev) =>
          prev && data.flocks.some((f) => f.id === prev) ? prev : data.flocks[0].id
        );
      } else {
        setCloudActiveFlockId('');
      }
    } catch {
      setToast('No se pudo cargar la base de datos. Revisa tu conexión o permisos.');
    } finally {
      setIsLoadingCloud(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setUser(fbUser);
      setAuthReady(true);
      if (fbUser) {
        void loadCloudData(fbUser);
      } else {
        setCloudClients([]);
        setCloudFarms([]);
        setCloudFlocks([]);
        setCloudActiveFlockId('');
        setWeeksLoadedFor({});
      }
    });
    return unsub;
  }, [loadCloudData]);

  // Lazy-load weekly records for the active cloud flock
  useEffect(() => {
    if (!user || !cloudActiveFlockId || weeksLoadedFor[cloudActiveFlockId]) return;
    let cancelled = false;
    (async () => {
      try {
        const weeks = await fetchFlockWeeks(user.uid, cloudActiveFlockId);
        if (cancelled) return;
        setCloudFlocks((prev) =>
          prev.map((f) => (f.id === cloudActiveFlockId ? { ...f, records: weeks } : f))
        );
        setWeeksLoadedFor((prev) => ({ ...prev, [cloudActiveFlockId]: true }));
      } catch {
        if (!cancelled) setToast('Error al cargar registros semanales del lote.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, cloudActiveFlockId, weeksLoadedFor]);

  const isCloudMode = Boolean(user && cloudFlocks.length > 0);
  const currentFlocks = isCloudMode ? cloudFlocks : localStore.flocks;
  const activeFlockId = isCloudMode ? cloudActiveFlockId : localStore.activeFlockId;

  const activeFlock = useMemo(
    () => currentFlocks.find((f) => f.id === activeFlockId) ?? currentFlocks[0],
    [currentFlocks, activeFlockId]
  );

  const computedRecords = useMemo(
    () => computeFlockRecords(activeFlock.records),
    [activeFlock.records]
  );

  const nextSuggestedWeek = useMemo(() => {
    const firstEmpty = computedRecords.find((r) => !r.hasActualData);
    return firstEmpty ? firstEmpty.ageWeek : 18;
  }, [computedRecords]);

  const handleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      setToast('Sesión iniciada con Google.');
    } catch {
      setToast('No se completó el inicio de sesión.');
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      setToast('Sesión cerrada. Modo local activo.');
    } catch {
      setToast('No se pudo cerrar la sesión.');
    }
  };

  const handleMigrateLocalToCloud = async () => {
    if (!user || isMigrating) return;
    setIsMigrating(true);
    try {
      await migrateLocalFlocksToCloud(user.uid, localStore.flocks);
      await loadCloudData(user);
      setToast('Datos locales subidos a Firestore correctamente.');
    } catch {
      setToast('Error al subir datos locales a la nube.');
    } finally {
      setIsMigrating(false);
    }
  };

  const handleSelectFlock = (id: string) => {
    if (isCloudMode) {
      setCloudActiveFlockId(id);
    } else {
      setLocalStore((prev) => ({ ...prev, activeFlockId: id }));
    }
  };

  const handleUpdateRecord = (updatedRecord: WeeklyRecord) => {
    if (isCloudMode && user) {
      setCloudFlocks((prev) =>
        prev.map((flock) => {
          if (flock.id !== activeFlock.id) return flock;
          const exists = flock.records.some((r) => r.ageWeek === updatedRecord.ageWeek);
          const nextRecords = exists
            ? flock.records.map((r) => (r.ageWeek === updatedRecord.ageWeek ? updatedRecord : r))
            : [...flock.records, updatedRecord].sort((a, b) => a.ageWeek - b.ageWeek);
          return { ...flock, updatedAt: new Date().toISOString(), records: nextRecords };
        })
      );
      void saveCloudWeek(user.uid, activeFlock.id, updatedRecord)
        .then(() => setToast(`Semana ${updatedRecord.ageWeek} guardada en la nube.`))
        .catch(() => setToast('Error al guardar en Firestore.'));
    } else {
      setLocalStore((prev) => ({
        ...prev,
        flocks: prev.flocks.map((flock) => {
          if (flock.id !== activeFlock.id) return flock;
          const exists = flock.records.some((r) => r.ageWeek === updatedRecord.ageWeek);
          const nextRecords = exists
            ? flock.records.map((r) => (r.ageWeek === updatedRecord.ageWeek ? updatedRecord : r))
            : [...flock.records, updatedRecord].sort((a, b) => a.ageWeek - b.ageWeek);
          return { ...flock, updatedAt: new Date().toISOString(), records: nextRecords };
        }),
      }));
      setToast(`Semana ${updatedRecord.ageWeek} guardada localmente.`);
    }
  };

  const handleBulkReplaceRecords = (records: WeeklyRecord[], summary: string) => {
    if (isCloudMode && user) {
      setCloudFlocks((prev) =>
        prev.map((flock) =>
          flock.id === activeFlock.id
            ? { ...flock, updatedAt: new Date().toISOString(), records }
            : flock
        )
      );
      void batchSaveCloudWeeks(user.uid, activeFlock.id, records)
        .then(() => setToast(`${summary} (Firestore)`))
        .catch(() => setToast('Error al importar semanas en Firestore.'));
    } else {
      setLocalStore((prev) => ({
        ...prev,
        flocks: prev.flocks.map((flock) =>
          flock.id === activeFlock.id
            ? { ...flock, updatedAt: new Date().toISOString(), records }
            : flock
        ),
      }));
      setToast(summary);
    }
  };

  const handleCreateFlock = async (newFlock: Flock) => {
    if (user && newFlock.clientId && newFlock.farmId) {
      const created = await createCloudFlockWithWeeks(user.uid, {
        clientId: newFlock.clientId,
        farmId: newFlock.farmId,
        company: newFlock.company,
        farmName: newFlock.farmName || 'Granja Principal',
        name: newFlock.name,
        lineage: newFlock.lineage,
        housedLayers: newFlock.housedLayers,
        startDate: newFlock.startDate,
        notes: newFlock.notes,
        records: newFlock.records,
      });
      setCloudFlocks((prev) => [...prev, created]);
      setWeeksLoadedFor((prev) => ({ ...prev, [created.id]: true }));
      setCloudActiveFlockId(created.id);
      setActiveView('dashboard');
      setToast(`Lote ${created.name} creado en la nube.`);
      return;
    }

    setLocalStore((prev) => ({
      ...prev,
      activeFlockId: newFlock.id,
      flocks: [...prev.flocks, newFlock],
    }));
    setActiveView('dashboard');
    setToast(`Lote ${newFlock.name} creado.`);
  };

  const handleUpdateFlockMeta = async (
    id: string,
    updates: Pick<
      Flock,
      'company' | 'farmName' | 'name' | 'lineage' | 'housedLayers' | 'startDate' | 'notes'
    >
  ) => {
    if (isCloudMode && user) {
      await updateCloudFlockMeta(id, {
        company: updates.company,
        farmName: updates.farmName || 'Granja Principal',
        name: updates.name,
        lineage: updates.lineage,
        housedLayers: updates.housedLayers,
        startDate: updates.startDate,
        notes: updates.notes,
      });
      setCloudFlocks((prev) =>
        prev.map((f) =>
          f.id === id ? { ...f, ...updates, updatedAt: new Date().toISOString() } : f
        )
      );
      setToast('Datos del lote actualizados en la nube.');
      return;
    }

    setLocalStore((prev) => ({
      ...prev,
      flocks: prev.flocks.map((f) =>
        f.id === id ? { ...f, ...updates, updatedAt: new Date().toISOString() } : f
      ),
    }));
    setToast('Datos del lote actualizados.');
  };

  const handleDeleteFlock = async (id: string) => {
    if (isCloudMode && user) {
      await deleteCloudFlock(user.uid, id);
      setCloudFlocks((prev) => {
        const remaining = prev.filter((f) => f.id !== id);
        if (cloudActiveFlockId === id) {
          setCloudActiveFlockId(remaining[0]?.id ?? '');
        }
        return remaining;
      });
      setToast('Lote eliminado de la nube.');
      return;
    }

    setLocalStore((prev) => {
      const remaining = prev.flocks.filter((f) => f.id !== id);
      if (remaining.length === 0) return prev;
      return {
        ...prev,
        activeFlockId: prev.activeFlockId === id ? remaining[0].id : prev.activeFlockId,
        flocks: remaining,
      };
    });
    setToast('Lote eliminado.');
  };

  const handleResetSeed = () => {
    const fresh = resetToSeedState();
    setLocalStore(fresh);
    setActiveView('dashboard');
    setToast('Datos base restaurados.');
  };

  // Client & Farm CRUD handlers (Firestore)
  const handleCreateClient = async (input: {
    name: string;
    contactName?: string;
    city?: string;
    notes?: string;
  }) => {
    if (!user) return;
    const created = await createCloudClient(user.uid, input);
    setCloudClients((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name, 'es')));
    setToast(`Cliente ${created.name} creado.`);
  };

  const handleUpdateClient = async (
    id: string,
    input: { name: string; contactName?: string; city?: string; notes?: string }
  ) => {
    await updateCloudClient(id, input);
    setCloudClients((prev) => prev.map((c) => (c.id === id ? { ...c, ...input } : c)));
    setToast('Cliente actualizado.');
  };

  const handleDeleteClient = async (id: string) => {
    await deleteCloudClient(id);
    setCloudClients((prev) => prev.filter((c) => c.id !== id));
    setToast('Cliente eliminado.');
  };

  const handleCreateFarm = async (input: {
    clientId: string;
    name: string;
    location?: string;
    capacity?: number | null;
    notes?: string;
  }) => {
    if (!user) return;
    const created = await createCloudFarm(user.uid, input);
    setCloudFarms((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name, 'es')));
    setToast(`Granja ${created.name} creada.`);
  };

  const handleUpdateFarm = async (
    id: string,
    input: { name: string; location?: string; capacity?: number | null; notes?: string }
  ) => {
    await updateCloudFarm(id, input);
    setCloudFarms((prev) => prev.map((fm) => (fm.id === id ? { ...fm, ...input } : fm)));
    setToast('Granja actualizada.');
  };

  const handleDeleteFarm = async (id: string) => {
    await deleteCloudFarm(id);
    setCloudFarms((prev) => prev.filter((fm) => fm.id !== id));
    setToast('Granja eliminada.');
  };

  const currentNavLabel = NAV_ITEMS.find((n) => n.id === activeView)?.label ?? 'Tablero';

  return (
    <div className="min-h-screen flex bg-[#F6F7F5] text-[#14211D]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[252px] lg:shrink-0 bg-white border-r border-[#DFE3DD] no-print">
        <div className="h-16 px-5 border-b border-[#ECEFE9] flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-[#EAF3EE] text-[#1F6F4A] flex items-center justify-center shrink-0">
            <Egg className="w-4 h-4" />
          </div>
          <span className="font-display text-lg font-bold tracking-tight text-[#14211D] whitespace-nowrap">
            AviControl
          </span>
        </div>

        <div className="px-4 pt-5 pb-3">
          <label
            htmlFor="sidebar-flock-switch"
            className="block text-[11px] font-medium text-[#76847E] mb-1.5 px-1"
          >
            Lote activo ({isCloudMode ? 'Nube' : 'Local'})
          </label>
          <select
            id="sidebar-flock-switch"
            value={activeFlock.id}
            onChange={(e) => handleSelectFlock(e.target.value)}
            className="w-full px-3 py-2 text-xs font-medium bg-[#F6F7F5] border border-[#DFE3DD] rounded-lg text-[#14211D] focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30 cursor-pointer"
          >
            {currentFlocks.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name} · {f.company}
              </option>
            ))}
          </select>
          <p className="text-[11px] text-[#76847E] mt-1.5 px-1 font-mono tabular-nums">
            {formatInt(activeFlock.housedLayers)} aves · {activeFlock.lineage}
          </p>
        </div>

        <nav className="flex-1 px-3 py-2 space-y-0.5" aria-label="Navegación principal">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-[#EAF3EE] text-[#1F6F4A]'
                    : 'text-[#51605A] hover:text-[#14211D] hover:bg-[#F6F7F5]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Account & Database Sync Panel */}
        <div className="p-4 border-t border-[#ECEFE9] space-y-2">
          {authReady && user ? (
            <div className="px-2.5 py-2 bg-[#F6F7F5] rounded-lg space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#1F6F4A]">
                <Cloud className="w-3.5 h-3.5 shrink-0" />
                <span>Conectado a Firestore</span>
              </div>
              <p className="text-xs font-medium text-[#14211D] truncate">
                {user.displayName || user.email}
              </p>
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1 text-[11px] text-[#51605A] hover:text-[#14211D] cursor-pointer"
              >
                <LogOut className="w-3 h-3" />
                Cerrar sesión
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleSignIn}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#1F6F4A] bg-[#EAF3EE] hover:bg-[#DCECE3] rounded-lg transition-colors cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5 shrink-0" />
              Conectar con Google
            </button>
          )}

          <div className="pt-1 space-y-0.5">
            <button
              type="button"
              onClick={() => exportFlockToCsv(activeFlock)}
              className="w-full flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-[#51605A] hover:text-[#14211D] hover:bg-[#F6F7F5] rounded-lg transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              Exportar a Excel (CSV)
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="w-full flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-[#51605A] hover:text-[#14211D] hover:bg-[#F6F7F5] rounded-lg transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 shrink-0" />
              Imprimir reporte
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Slide-Over Navigation */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-[#14211D]/40"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="w-68 h-full bg-white border-r border-[#DFE3DD] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-16 px-5 border-b border-[#ECEFE9] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-[#EAF3EE] text-[#1F6F4A] flex items-center justify-center">
                  <Egg className="w-4 h-4" />
                </div>
                <span className="font-display text-lg font-bold tracking-tight text-[#14211D]">
                  AviControl
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-[#51605A] hover:text-[#14211D] rounded-lg cursor-pointer"
                aria-label="Cerrar menú"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-4 pt-4 pb-2">
              <select
                value={activeFlock.id}
                onChange={(e) => {
                  handleSelectFlock(e.target.value);
                  setMobileMenuOpen(false);
                }}
                className="w-full px-3 py-2 text-xs font-medium bg-[#F6F7F5] border border-[#DFE3DD] rounded-lg text-[#14211D]"
              >
                {currentFlocks.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} · {f.company}
                  </option>
                ))}
              </select>
            </div>
            <nav className="flex-1 px-3 py-2 space-y-0.5">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveView(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#EAF3EE] text-[#1F6F4A]'
                        : 'text-[#51605A] hover:text-[#14211D] hover:bg-[#F6F7F5]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-[#ECEFE9] space-y-2">
              {user ? (
                <button
                  type="button"
                  onClick={() => {
                    void handleSignOut();
                    setMobileMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#51605A] hover:bg-[#F6F7F5] rounded-lg cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Cerrar sesión
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    void handleSignIn();
                    setMobileMenuOpen(false);
                  }}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#1F6F4A] bg-[#EAF3EE] rounded-lg cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  Conectar con Google
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  exportFlockToCsv(activeFlock);
                  setMobileMenuOpen(false);
                }}
                className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#51605A] hover:bg-[#F6F7F5] rounded-lg cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Exportar CSV
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white border-b border-[#DFE3DD] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-[#51605A] hover:text-[#14211D] rounded-lg cursor-pointer"
              aria-label="Abrir menú"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="text-[#76847E] hidden sm:inline truncate">
                {activeFlock.company}
              </span>
              {activeFlock.farmName && (
                <>
                  <span className="text-[#C5CCC3] hidden md:inline">/</span>
                  <span className="text-[#76847E] hidden md:inline truncate">
                    {activeFlock.farmName}
                  </span>
                </>
              )}
              <span className="text-[#C5CCC3] hidden sm:inline">/</span>
              <span className="font-medium text-[#14211D] whitespace-nowrap">
                {currentNavLabel}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setEntryModalWeek(nextSuggestedWeek)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1F6F4A] hover:bg-[#185A3B] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Registrar semana
          </button>
        </header>

        <main className="flex-1 w-full max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {user && !isLoadingCloud && cloudClients.length === 0 && activeView !== 'clients' && (
            <div className="mb-5 bg-[#EAF3EE] border border-[#C6DFD0] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs no-print">
              <span className="text-[#14211D]">
                Tu cuenta está conectada a Firestore. Aún no tienes clientes en la nube; puedes subir tus datos locales o crear tu primer cliente.
              </span>
              <button
                type="button"
                onClick={() => setActiveView('clients')}
                className="font-semibold text-[#1F6F4A] hover:underline whitespace-nowrap cursor-pointer"
              >
                Ir a Clientes y granjas
              </button>
            </div>
          )}

          {activeView === 'dashboard' && (
            <DashboardView
              flock={activeFlock}
              records={computedRecords}
              onQuickAddWeek={(week) => setEntryModalWeek(week ?? nextSuggestedWeek)}
              onSelectWeekForEdit={(week) => setEntryModalWeek(week)}
            />
          )}

          {activeView === 'registry' && (
            <RegistryView
              flock={activeFlock}
              records={computedRecords}
              onUpdateRecord={handleUpdateRecord}
              onBulkReplaceRecords={handleBulkReplaceRecords}
              onOpenEntryModal={(week) => setEntryModalWeek(week)}
            />
          )}

          {activeView === 'standards' && (
            <StandardsView
              flock={activeFlock}
              records={computedRecords}
              onUpdateRecord={handleUpdateRecord}
            />
          )}

          {activeView === 'flocks' && (
            <FlocksView
              isCloudMode={Boolean(user)}
              clients={cloudClients}
              farms={cloudFarms}
              flocks={currentFlocks}
              activeFlockId={activeFlock.id}
              onSelectFlock={(id) => {
                handleSelectFlock(id);
                setActiveView('dashboard');
              }}
              onCreateFlock={handleCreateFlock}
              onUpdateFlockMeta={handleUpdateFlockMeta}
              onDeleteFlock={handleDeleteFlock}
              onResetSeed={handleResetSeed}
              onGoToClients={() => setActiveView('clients')}
            />
          )}

          {activeView === 'clients' && (
            <ClientsView
              isAuthenticated={Boolean(user)}
              isLoadingCloud={isLoadingCloud}
              isMigrating={isMigrating}
              clients={cloudClients}
              farms={cloudFarms}
              flocks={cloudFlocks}
              localFlocksCount={localStore.flocks.length}
              onSignIn={handleSignIn}
              onMigrateLocal={handleMigrateLocalToCloud}
              onCreateClient={handleCreateClient}
              onUpdateClient={handleUpdateClient}
              onDeleteClient={handleDeleteClient}
              onCreateFarm={handleCreateFarm}
              onUpdateFarm={handleUpdateFarm}
              onDeleteFarm={handleDeleteFarm}
              onOpenFlock={(id) => {
                handleSelectFlock(id);
                setActiveView('dashboard');
              }}
            />
          )}
        </main>
      </div>

      {/* Slide-over Weekly Entry Modal */}
      <WeeklyEntryModal
        isOpen={entryModalWeek !== null}
        flock={activeFlock}
        initialWeek={entryModalWeek ?? nextSuggestedWeek}
        onClose={() => setEntryModalWeek(null)}
        onSave={handleUpdateRecord}
      />

      {/* Toast Feedback */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 bg-[#14211D] text-white text-xs font-medium px-4 py-2.5 rounded-lg shadow-md no-print"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
