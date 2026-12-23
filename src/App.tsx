import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  BarChart3,
  Building2,
  CheckCircle2,
  Cloud,
  Download,
  Egg,
  FileSpreadsheet,
  Layers,
  LogIn,
  LogOut,
  MailCheck,
  Menu,
  Plus,
  Printer,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Table2,
  X,
} from 'lucide-react';
import {
  ADMIN_EMAIL,
  auth,
  clearSheetsAccessToken,
  getSheetsAccessToken,
  mapAuthErrorMessage,
  refreshCurrentUser,
  resendVerificationEmail,
  signInWithGoogleBasic,
  signInWithGoogleSheets,
  signOutGoogle,
} from './firebase';
import {
  AccessAuthMode,
  AccessGrant,
  AccessRole,
  AccessScope,
  AppView,
  ClientRecord,
  FarmRecord,
  FarmStoreState,
  Flock,
  WeeklyRecord,
  WorkspaceSessionAccess,
} from './types/farm';
import { computeFlockRecords, formatInt } from './utils/calculations';
import { createDemoFlocks } from './data/bovansSeed';
import {
  exportFlockToCsv,
  loadFarmState,
  resetToDemoState,
  saveFarmState,
} from './utils/csv';
import {
  batchSaveCloudWeeks,
  createCloudClient,
  createCloudFarm,
  createCloudFlockWithWeeks,
  deleteAccessGrant,
  deleteCloudClient,
  deleteCloudFarm,
  deleteCloudFlock,
  ensureUserProfile,
  fetchAccessGrants,
  fetchFlockWeeks,
  fetchWorkspaceData,
  migrateLocalFlocksToCloud,
  resolveUserAccessSession,
  saveCloudWeek,
  toggleAccessGrantActive,
  updateCloudClient,
  updateCloudFarm,
  updateCloudFlockMeta,
  updateCloudFlockSheet,
  upsertAccessGrant,
} from './services/firestoreService';
import {
  FlockSheetLink,
  SheetsAuthExpiredError,
  formatSyncTimestamp,
  loadFlockSheetLinks,
  saveFlockSheetLink,
  writeFlockRecordsToSheet,
} from './services/googleSheetsService';
import { DashboardView } from './components/DashboardView';
import { RegistryView } from './components/RegistryView';
import { StandardsView } from './components/StandardsView';
import { FlocksView } from './components/FlocksView';
import { ClientsView } from './components/ClientsView';
import { AccessControlView } from './components/AccessControlView';
import { AuthModal } from './components/AuthModal';
import { WeeklyEntryModal } from './components/WeeklyEntryModal';
import { GoogleSheetsModal } from './components/GoogleSheetsModal';

const BASE_NAV_ITEMS: { id: AppView; label: string; icon: typeof BarChart3 }[] = [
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
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [workspaceAccess, setWorkspaceAccess] = useState<WorkspaceSessionAccess | null>(null);
  const [accessGrants, setAccessGrants] = useState<AccessGrant[]>([]);
  const [isLoadingGrants, setIsLoadingGrants] = useState(false);
  const [verificationBusy, setVerificationBusy] = useState(false);
  const [sheetsToken, setSheetsToken] = useState<string | null>(() => getSheetsAccessToken());
  const [sheetsModalOpen, setSheetsModalOpen] = useState(false);
  const [sheetLinks, setSheetLinks] = useState<Record<string, FlockSheetLink>>(() =>
    loadFlockSheetLinks()
  );
  const [pendingSheetsSync, setPendingSheetsSync] = useState<Record<string, boolean>>({});
  const [quickSyncPrompt, setQuickSyncPrompt] = useState<{
    flockId: string;
    weekLabel: string;
  } | null>(null);
  const [quickSyncError, setQuickSyncError] = useState<string | null>(null);
  const [isQuickSyncing, setIsQuickSyncing] = useState(false);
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
      const access = await resolveUserAccessSession(currentUser);
      setWorkspaceAccess(access);

      if (access.status !== 'admin' && access.status !== 'authorized') {
        setCloudClients([]);
        setCloudFarms([]);
        setCloudFlocks([]);
        setCloudActiveFlockId('');
        setAccessGrants([]);
        return;
      }

      await ensureUserProfile(currentUser);
      const data = await fetchWorkspaceData(access);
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

      if (access.status === 'admin') {
        setIsLoadingGrants(true);
        try {
          const grants = await fetchAccessGrants(currentUser.uid);
          setAccessGrants(grants);
        } finally {
          setIsLoadingGrants(false);
        }
      } else {
        setAccessGrants([]);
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
        setSheetsToken(getSheetsAccessToken());
        void loadCloudData(fbUser);
      } else {
        setSheetsToken(null);
        setWorkspaceAccess(null);
        setAccessGrants([]);
        setCloudClients([]);
        setCloudFarms([]);
        setCloudFlocks([]);
        setCloudActiveFlockId('');
        setWeeksLoadedFor({});
        setActiveView((prev) => (prev === 'access' ? 'dashboard' : prev));
      }
    });
    return unsub;
  }, [loadCloudData]);

  const isAdminUser = workspaceAccess?.status === 'admin';
  const isAuthorizedCloudUser =
    workspaceAccess?.status === 'admin' || workspaceAccess?.status === 'authorized';
  const isRestrictedGate = Boolean(
    user &&
      workspaceAccess &&
      workspaceAccess.status !== 'admin' &&
      workspaceAccess.status !== 'authorized'
  );
  const canEditWorkspace = !user || (isAuthorizedCloudUser && workspaceAccess?.role !== 'viewer');
  const effectiveOwnerId = workspaceAccess?.effectiveOwnerId || user?.uid || '';

  const navItems = useMemo(
    () =>
      isAdminUser
        ? [...BASE_NAV_ITEMS, { id: 'access' as AppView, label: 'Accesos y usuarios', icon: ShieldCheck }]
        : BASE_NAV_ITEMS,
    [isAdminUser]
  );

  // Lazy-load weekly records for the active cloud flock using workspace owner's UID
  useEffect(() => {
    if (
      !user ||
      !isAuthorizedCloudUser ||
      !effectiveOwnerId ||
      !cloudActiveFlockId ||
      weeksLoadedFor[cloudActiveFlockId]
    ) {
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const weeks = await fetchFlockWeeks(effectiveOwnerId, cloudActiveFlockId);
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
  }, [user, isAuthorizedCloudUser, effectiveOwnerId, cloudActiveFlockId, weeksLoadedFor]);

  const isCloudMode = Boolean(user && isAuthorizedCloudUser && cloudFlocks.length > 0);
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

  // Resolve Google Sheets link per flock:
  // 1) Custom flock spreadsheet in Firestore, OR
  // 2) Parent client spreadsheet in Firestore (each flock gets its own tab), OR
  // 3) LocalStorage fallback when offline/demo
  const effectiveSheetLinks = useMemo(() => {
    const map: Record<string, FlockSheetLink> = {};
    if (!isCloudMode) {
      return sheetLinks;
    }
    const clientById = new Map(cloudClients.map((c) => [c.id, c]));
    for (const flock of cloudFlocks) {
      if (flock.sheetSpreadsheetId) {
        map[flock.id] = {
          spreadsheetId: flock.sheetSpreadsheetId,
          spreadsheetTitle: flock.sheetSpreadsheetTitle || 'Hoja de cálculo',
          spreadsheetUrl:
            flock.sheetSpreadsheetUrl ||
            `https://docs.google.com/spreadsheets/d/${flock.sheetSpreadsheetId}/edit`,
          sheetTitle: flock.sheetTabTitle || 'Registro Semanal',
          lastSyncedAt: flock.sheetLastSyncedAt || undefined,
        };
      } else {
        const parentClient = flock.clientId ? clientById.get(flock.clientId) : undefined;
        if (parentClient?.sheetSpreadsheetId) {
          map[flock.id] = {
            spreadsheetId: parentClient.sheetSpreadsheetId,
            spreadsheetTitle: parentClient.sheetSpreadsheetTitle || parentClient.name,
            spreadsheetUrl:
              parentClient.sheetSpreadsheetUrl ||
              `https://docs.google.com/spreadsheets/d/${parentClient.sheetSpreadsheetId}/edit`,
            sheetTitle: flock.sheetTabTitle || flock.name,
            lastSyncedAt: flock.sheetLastSyncedAt || undefined,
          };
        } else if (sheetLinks[flock.id]) {
          map[flock.id] = sheetLinks[flock.id];
        }
      }
    }
    return map;
  }, [isCloudMode, cloudClients, cloudFlocks, sheetLinks]);

  const activeParentClient = useMemo(
    () =>
      isCloudMode && activeFlock.clientId
        ? cloudClients.find((c) => c.id === activeFlock.clientId) ?? null
        : null,
    [isCloudMode, activeFlock.clientId, cloudClients]
  );

  const activeClientSheet = useMemo(
    () =>
      activeParentClient?.sheetSpreadsheetId
        ? {
            spreadsheetId: activeParentClient.sheetSpreadsheetId,
            spreadsheetTitle:
              activeParentClient.sheetSpreadsheetTitle || activeParentClient.name,
            spreadsheetUrl:
              activeParentClient.sheetSpreadsheetUrl ||
              `https://docs.google.com/spreadsheets/d/${activeParentClient.sheetSpreadsheetId}/edit`,
          }
        : null,
    [activeParentClient]
  );

  const isActiveSheetInherited = Boolean(
    isCloudMode &&
      activeClientSheet &&
      !activeFlock.sheetSpreadsheetId &&
      effectiveSheetLinks[activeFlock.id]?.spreadsheetId === activeClientSheet.spreadsheetId
  );

  const handleUpdateFlockSheetLink = useCallback(
    (flockId: string, link: FlockSheetLink | null) => {
      if (isCloudMode && user && canEditWorkspace) {
        const targetFlock = cloudFlocks.find((f) => f.id === flockId);
        const parentClient = targetFlock?.clientId
          ? cloudClients.find((c) => c.id === targetFlock.clientId)
          : undefined;
        const inheritsClientSheet = Boolean(
          link &&
            parentClient?.sheetSpreadsheetId &&
            link.spreadsheetId === parentClient.sheetSpreadsheetId
        );

        const payload = link
          ? inheritsClientSheet
            ? {
                sheetSpreadsheetId: '',
                sheetSpreadsheetTitle: '',
                sheetSpreadsheetUrl: '',
                sheetTabTitle: link.sheetTitle,
                sheetLastSyncedAt: link.lastSyncedAt ?? '',
              }
            : {
                sheetSpreadsheetId: link.spreadsheetId,
                sheetSpreadsheetTitle: link.spreadsheetTitle,
                sheetSpreadsheetUrl: link.spreadsheetUrl,
                sheetTabTitle: link.sheetTitle,
                sheetLastSyncedAt: link.lastSyncedAt ?? '',
              }
          : {
              sheetSpreadsheetId: '',
              sheetSpreadsheetTitle: '',
              sheetSpreadsheetUrl: '',
              sheetTabTitle: '',
              sheetLastSyncedAt: '',
            };

        setCloudFlocks((prev) =>
          prev.map((f) => (f.id === flockId ? { ...f, ...payload } : f))
        );
        void updateCloudFlockSheet(flockId, payload).catch(() =>
          setToast('No se pudo guardar el enlace de la hoja en Firestore.')
        );
        return;
      }

      setSheetLinks(saveFlockSheetLink(flockId, link));
    },
    [isCloudMode, user, canEditWorkspace, cloudFlocks, cloudClients]
  );

  const handleAuthModalGoogleSignIn = async (includeSheetsScope = true): Promise<void> => {
    const res = includeSheetsScope
      ? await signInWithGoogleSheets()
      : await signInWithGoogleBasic();
    setUser(res.user);
    setSheetsToken(res.accessToken);
    setToast(
      res.accessToken
        ? 'Sesión iniciada con Google y Google Sheets.'
        : 'Sesión iniciada con Google.'
    );
  };

  const handleGoogleSignIn = async (): Promise<boolean> => {
    try {
      const res = await signInWithGoogleSheets();
      setUser(res.user);
      setSheetsToken(res.accessToken);
      setToast(
        res.accessToken
          ? 'Sesión iniciada con Google y Google Sheets.'
          : 'Sesión iniciada con Google.'
      );
      return Boolean(res.accessToken);
    } catch (err) {
      const mapped = mapAuthErrorMessage(err);
      setToast(mapped.message);
      return false;
    }
  };

  const handleSignOut = async () => {
    try {
      await signOutGoogle();
      setSheetsToken(null);
      setWorkspaceAccess(null);
      setToast('Sesión cerrada. Modo local activo.');
    } catch {
      setToast('No se pudo cerrar la sesión.');
    }
  };

  const handleCheckEmailAccess = async () => {
    setVerificationBusy(true);
    try {
      const refreshed = await refreshCurrentUser();
      if (refreshed) {
        setUser(refreshed);
        await loadCloudData(refreshed);
      }
    } finally {
      setVerificationBusy(false);
    }
  };

  const handleResendVerification = async () => {
    setVerificationBusy(true);
    try {
      await resendVerificationEmail();
      setToast('Enlace de verificación reenviado a tu correo.');
    } catch {
      setToast('No se pudo reenviar el correo. Intenta en un minuto.');
    } finally {
      setVerificationBusy(false);
    }
  };

  const handleMigrateLocalToCloud = async () => {
    if (!user || !isAdminUser || isMigrating) return;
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

  const handleLoadCloudDemo = async () => {
    if (!user || !isAdminUser || isMigrating) return;
    setIsMigrating(true);
    try {
      await migrateLocalFlocksToCloud(user.uid, createDemoFlocks());
      await loadCloudData(user);
      setToast('Demo multi-cliente cargado en Firestore.');
    } catch {
      setToast('Error al cargar el demo en Firestore.');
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
    if (!canEditWorkspace) return;
    if (isCloudMode && user && effectiveOwnerId) {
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
      void saveCloudWeek(effectiveOwnerId, activeFlock.id, updatedRecord)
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

    if (effectiveSheetLinks[activeFlock.id]) {
      setPendingSheetsSync((prev) => ({ ...prev, [activeFlock.id]: true }));
      setQuickSyncError(null);
      setQuickSyncPrompt({
        flockId: activeFlock.id,
        weekLabel: `Semana ${updatedRecord.ageWeek}`,
      });
    }
  };

  const handleBulkReplaceRecords = (
    records: WeeklyRecord[],
    summary: string,
    fromGoogleSheets = false
  ) => {
    if (!canEditWorkspace) return;
    if (isCloudMode && user && effectiveOwnerId) {
      setCloudFlocks((prev) =>
        prev.map((flock) =>
          flock.id === activeFlock.id
            ? { ...flock, updatedAt: new Date().toISOString(), records }
            : flock
        )
      );
      void batchSaveCloudWeeks(effectiveOwnerId, activeFlock.id, records)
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

    if (effectiveSheetLinks[activeFlock.id]) {
      if (fromGoogleSheets) {
        setPendingSheetsSync((prev) => ({ ...prev, [activeFlock.id]: false }));
      } else {
        setPendingSheetsSync((prev) => ({ ...prev, [activeFlock.id]: true }));
        setQuickSyncError(null);
        setQuickSyncPrompt({
          flockId: activeFlock.id,
          weekLabel: 'Registros importados',
        });
      }
    }
  };

  const handleQuickConfirmSyncToSheet = async () => {
    if (!quickSyncPrompt || isQuickSyncing) return;
    const link = effectiveSheetLinks[quickSyncPrompt.flockId];
    const targetFlock = currentFlocks.find((f) => f.id === quickSyncPrompt.flockId);
    if (!link || !targetFlock) {
      setQuickSyncPrompt(null);
      return;
    }

    let token = sheetsToken ?? getSheetsAccessToken();
    if (!token) {
      const ok = await handleGoogleSignIn();
      token = getSheetsAccessToken();
      if (!ok || !token) return;
    }

    setIsQuickSyncing(true);
    setQuickSyncError(null);
    try {
      const targetComputed = computeFlockRecords(targetFlock.records);
      const res = await writeFlockRecordsToSheet(
        token,
        link.spreadsheetId,
        link.sheetTitle,
        targetFlock,
        targetComputed
      );
      handleUpdateFlockSheetLink(targetFlock.id, {
        ...link,
        lastSyncedAt: res.syncedAt,
      });
      setPendingSheetsSync((prev) => ({ ...prev, [targetFlock.id]: false }));
      setQuickSyncError(null);
      setQuickSyncPrompt(null);
      setToast(`Ya guardado en Google Sheets (${link.sheetTitle}).`);
    } catch (err) {
      if (err instanceof SheetsAuthExpiredError) {
        clearSheetsAccessToken();
        setSheetsToken(null);
        setQuickSyncError(err.message);
      } else {
        setQuickSyncError(
          err instanceof Error
            ? err.message
            : 'No se pudo actualizar la hoja de Google Sheets.'
        );
      }
    } finally {
      setIsQuickSyncing(false);
    }
  };

  const handleCreateFlock = async (newFlock: Flock) => {
    if (!canEditWorkspace) return;
    if (user && effectiveOwnerId && newFlock.clientId && newFlock.farmId) {
      const created = await createCloudFlockWithWeeks(effectiveOwnerId, {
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
    if (!canEditWorkspace) return;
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
    if (!canEditWorkspace) return;
    if (isCloudMode && user && effectiveOwnerId) {
      await deleteCloudFlock(effectiveOwnerId, id);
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
    const fresh = resetToDemoState();
    setLocalStore(fresh);
    setActiveView('dashboard');
    setToast('Demo multi-lote cargado con fechas reales.');
  };

  // Client & Farm CRUD handlers (Firestore)
  const handleCreateClient = async (input: {
    name: string;
    contactName?: string;
    city?: string;
    notes?: string;
    sheetSpreadsheetId?: string;
    sheetSpreadsheetTitle?: string;
    sheetSpreadsheetUrl?: string;
  }) => {
    if (!user || !isAdminUser) return;
    const created = await createCloudClient(user.uid, input);
    setCloudClients((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name, 'es')));
    setToast(`Cliente ${created.name} creado.`);
  };

  const handleEnsureClientExists = async (clientName: string): Promise<ClientRecord> => {
    const existing = cloudClients.find(
      (c) => c.name.trim().toUpperCase() === clientName.trim().toUpperCase()
    );
    if (existing) return existing;
    if (!user) throw new Error('Sesión requerida.');
    const created = await createCloudClient(user.uid, {
      name: clientName.trim(),
      notes: 'Cliente creado al importar accesos.',
    });
    setCloudClients((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name, 'es')));
    return created;
  };

  const handleUpdateClient = async (
    id: string,
    input: {
      name: string;
      contactName?: string;
      city?: string;
      notes?: string;
      sheetSpreadsheetId?: string;
      sheetSpreadsheetTitle?: string;
      sheetSpreadsheetUrl?: string;
    }
  ) => {
    if (!isAdminUser) return;
    await updateCloudClient(id, input);
    setCloudClients((prev) => prev.map((c) => (c.id === id ? { ...c, ...input } : c)));
    setToast('Cliente actualizado.');
  };

  const handleDeleteClient = async (id: string) => {
    if (!isAdminUser) return;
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
    if (!user || !canEditWorkspace || !effectiveOwnerId) return;
    const created = await createCloudFarm(effectiveOwnerId, input);
    setCloudFarms((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name, 'es')));
    setToast(`Granja ${created.name} creada.`);
  };

  const handleUpdateFarm = async (
    id: string,
    input: { name: string; location?: string; capacity?: number | null; notes?: string }
  ) => {
    if (!canEditWorkspace) return;
    await updateCloudFarm(id, input);
    setCloudFarms((prev) => prev.map((fm) => (fm.id === id ? { ...fm, ...input } : fm)));
    setToast('Granja actualizada.');
  };

  const handleDeleteFarm = async (id: string) => {
    if (!canEditWorkspace) return;
    await deleteCloudFarm(id);
    setCloudFarms((prev) => prev.filter((fm) => fm.id !== id));
    setToast('Granja eliminada.');
  };

  // Access Grants CRUD (Admin only)
  const handleUpsertAccessGrant = async (input: {
    id?: string;
    email: string;
    displayName: string;
    role: AccessRole;
    scope: AccessScope;
    clientId: string;
    clientName: string;
    authMode: AccessAuthMode;
    active: boolean;
    notes?: string;
  }) => {
    if (!user || !isAdminUser) return;
    const saved = await upsertAccessGrant(user.uid, input, accessGrants);
    setAccessGrants((prev) => {
      const exists = prev.some((g) => g.id === saved.id);
      const next = exists ? prev.map((g) => (g.id === saved.id ? saved : g)) : [...prev, saved];
      return next.sort((a, b) => a.displayName.localeCompare(b.displayName, 'es'));
    });
    setToast(`Acceso guardado para ${saved.displayName}.`);
  };

  const handleToggleAccessGrant = async (grantId: string, nextActive: boolean) => {
    if (!isAdminUser) return;
    await toggleAccessGrantActive(grantId, nextActive);
    setAccessGrants((prev) =>
      prev.map((g) => (g.id === grantId ? { ...g, active: nextActive } : g))
    );
    setToast(nextActive ? 'Acceso reactivado.' : 'Acceso pausado al instante.');
  };

  const handleDeleteAccessGrant = async (grantId: string) => {
    if (!isAdminUser) return;
    await deleteAccessGrant(grantId);
    setAccessGrants((prev) => prev.filter((g) => g.id !== grantId));
    setToast('Acceso eliminado.');
  };

  const currentNavLabel = navItems.find((n) => n.id === activeView)?.label ?? 'Tablero';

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

        {!isRestrictedGate && (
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
        )}

        <nav className="flex-1 px-3 py-2 space-y-0.5" aria-label="Navegación principal">
          {!isRestrictedGate &&
            navItems.map((item) => {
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
                <span>
                  {isAdminUser
                    ? 'Administrador'
                    : workspaceAccess?.status === 'authorized'
                    ? workspaceAccess.role === 'viewer'
                      ? 'Modo consulta'
                      : 'Edición autorizada'
                    : 'Sesión iniciada'}
                </span>
              </div>
              <p className="text-xs font-medium text-[#14211D] truncate">
                {user.displayName || user.email}
              </p>
              {workspaceAccess?.status === 'authorized' && (
                <p className="text-[11px] text-[#51605A] truncate">
                  {workspaceAccess.scope === 'all'
                    ? 'Todos los clientes'
                    : workspaceAccess.clientName}
                </p>
              )}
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
              onClick={() => setAuthModalOpen(true)}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#1F6F4A] bg-[#EAF3EE] hover:bg-[#DCECE3] rounded-lg transition-colors cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5 shrink-0" />
              Iniciar sesión
            </button>
          )}

          {!isRestrictedGate && (
            <div className="pt-1 space-y-0.5">
              <button
                type="button"
                onClick={() => setSheetsModalOpen(true)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                  effectiveSheetLinks[activeFlock.id] && pendingSheetsSync[activeFlock.id]
                    ? 'text-[#C46A1C] bg-[#FEF7ED] hover:bg-[#FCECD9]'
                    : 'text-[#1F6F4A] bg-[#EAF3EE]/70 hover:bg-[#EAF3EE]'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                  Google Sheets
                </span>
                {effectiveSheetLinks[activeFlock.id] && (
                  <span className="text-[10px] font-medium">
                    {pendingSheetsSync[activeFlock.id] ? 'Pendiente' : 'Guardado'}
                  </span>
                )}
              </button>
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
          )}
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
            {!isRestrictedGate && (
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
            )}
            <nav className="flex-1 px-3 py-2 space-y-0.5">
              {!isRestrictedGate &&
                navItems.map((item) => {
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
                    setAuthModalOpen(true);
                    setMobileMenuOpen(false);
                  }}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#1F6F4A] bg-[#EAF3EE] rounded-lg cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  Iniciar sesión
                </button>
              )}
              {!isRestrictedGate && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setSheetsModalOpen(true);
                      setMobileMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#1F6F4A] bg-[#EAF3EE] rounded-lg cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    Google Sheets
                  </button>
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
                </>
              )}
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
                {isRestrictedGate ? 'Control de acceso' : activeFlock.company}
              </span>
              {!isRestrictedGate && activeFlock.farmName && (
                <>
                  <span className="text-[#C5CCC3] hidden md:inline">/</span>
                  <span className="text-[#76847E] hidden md:inline truncate">
                    {activeFlock.farmName}
                  </span>
                </>
              )}
              <span className="text-[#C5CCC3] hidden sm:inline">/</span>
              <span className="font-medium text-[#14211D] whitespace-nowrap">
                {isRestrictedGate ? 'Verificación' : currentNavLabel}
              </span>
            </div>
          </div>

          {!isRestrictedGate && (
            <div className="flex items-center gap-2 shrink-0">
              {effectiveSheetLinks[activeFlock.id] && (
                <button
                  type="button"
                  onClick={() => {
                    if (pendingSheetsSync[activeFlock.id]) {
                      setQuickSyncPrompt({
                        flockId: activeFlock.id,
                        weekLabel: 'Cambios recientes',
                      });
                    } else {
                      setSheetsModalOpen(true);
                    }
                  }}
                  className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    pendingSheetsSync[activeFlock.id]
                      ? 'bg-[#FEF7ED] border-[#F3D7B6] text-[#C46A1C] hover:bg-[#FCECD9]'
                      : 'bg-[#F8FAF7] border-[#DCE8DF] text-[#1F6F4A] hover:bg-[#EAF3EE]'
                  }`}
                  title={effectiveSheetLinks[activeFlock.id].spreadsheetTitle}
                >
                  {pendingSheetsSync[activeFlock.id] ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Cambios pendientes en Sheets</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A]" />
                      <span>
                        Guardado en Sheets · {formatSyncTimestamp(effectiveSheetLinks[activeFlock.id].lastSyncedAt)}
                      </span>
                    </>
                  )}
                </button>
              )}

              {canEditWorkspace && (
                <button
                  type="button"
                  onClick={() => setEntryModalWeek(nextSuggestedWeek)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1F6F4A] hover:bg-[#185A3B] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Registrar semana
                </button>
              )}
            </div>
          )}
        </header>

        <main className="flex-1 w-full max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {/* Access Gate: Unverified Email */}
          {user && workspaceAccess?.status === 'unverified' ? (
            <div className="bg-white border border-[#DFE3DD] rounded-2xl p-8 max-w-lg mx-auto mt-8 space-y-4">
              <div className="w-11 h-11 rounded-xl bg-[#EAF3EE] text-[#1F6F4A] flex items-center justify-center">
                <MailCheck className="w-5 h-5" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-xl font-semibold text-[#14211D]">
                  Confirma tu correo para activar tu acceso
                </h1>
                <p className="text-xs text-[#51605A] leading-relaxed">
                  Enviamos un enlace de verificación a{' '}
                  <strong className="text-[#14211D] font-mono">{user.email}</strong>. Ábrelo desde tu bandeja de entrada o correo no deseado y luego presiona el botón de abajo.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={verificationBusy}
                  onClick={() => void handleCheckEmailAccess()}
                  className="px-4 py-2 text-xs font-medium text-white bg-[#1F6F4A] hover:bg-[#185A3B] rounded-lg disabled:opacity-60 cursor-pointer"
                >
                  {verificationBusy ? 'Comprobando...' : 'Ya verifiqué mi correo · Entrar'}
                </button>
                <button
                  type="button"
                  disabled={verificationBusy}
                  onClick={() => void handleResendVerification()}
                  className="px-3.5 py-2 text-xs font-medium text-[#14211D] bg-[#F6F7F5] border border-[#DFE3DD] hover:bg-[#ECEFE9] rounded-lg disabled:opacity-60 cursor-pointer"
                >
                  Reenviar enlace
                </button>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="px-3 py-2 text-xs text-[#51605A] hover:text-[#14211D] cursor-pointer"
                >
                  Cerrar sesión
                </button>
              </div>
            </div>
          ) : user &&
            (workspaceAccess?.status === 'unauthorized' || workspaceAccess?.status === 'paused') ? (
            /* Access Gate: Unauthorized or Paused User */
            <div className="bg-white border border-[#DFE3DD] rounded-2xl p-8 max-w-lg mx-auto mt-8 space-y-4">
              <div className="w-11 h-11 rounded-xl bg-[#FEF2F2] text-[#DC2626] flex items-center justify-center">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-xl font-semibold text-[#14211D]">
                  {workspaceAccess.status === 'paused'
                    ? 'Acceso pausado por el administrador'
                    : 'Correo aún no autorizado'}
                </h1>
                <p className="text-xs text-[#51605A] leading-relaxed">
                  {workspaceAccess.status === 'paused' ? (
                    <>
                      Tu acceso con <strong className="font-mono text-[#14211D]">{user.email}</strong> fue pausado temporalmente. Comunícate con el administrador (<strong className="font-mono">{ADMIN_EMAIL}</strong>) para reactivarlo.
                    </>
                  ) : (
                    <>
                      La cuenta <strong className="font-mono text-[#14211D]">{user.email}</strong> todavía no está dada de alta en AviControl. Solicita al administrador (<strong className="font-mono">{ADMIN_EMAIL}</strong>) que agregue tu correo en la sección <em>Accesos y usuarios</em>.
                    </>
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={verificationBusy}
                  onClick={() => void handleCheckEmailAccess()}
                  className="px-4 py-2 text-xs font-medium text-white bg-[#1F6F4A] hover:bg-[#185A3B] rounded-lg disabled:opacity-60 cursor-pointer"
                >
                  {verificationBusy ? 'Verificando...' : 'Volver a comprobar acceso'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="px-3.5 py-2 text-xs font-medium text-[#51605A] bg-[#F6F7F5] border border-[#DFE3DD] hover:text-[#14211D] rounded-lg cursor-pointer"
                >
                  Cerrar sesión
                </button>
              </div>
            </div>
          ) : (
            <>
              {user &&
                isAdminUser &&
                !isLoadingCloud &&
                cloudClients.length === 0 &&
                activeView !== 'clients' &&
                activeView !== 'access' && (
                  <div className="mb-5 bg-[#EAF3EE] border border-[#C6DFD0] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs no-print">
                    <span className="text-[#14211D]">
                      Tu cuenta de administrador está conectada a Firestore. Aún no tienes clientes en la nube; puedes subir tus datos locales o crear tu primer cliente.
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

              {user &&
                workspaceAccess?.status === 'authorized' &&
                !isLoadingCloud &&
                cloudFlocks.length === 0 &&
                activeView !== 'flocks' &&
                activeView !== 'clients' && (
                  <div className="bg-white border border-[#DFE3DD] rounded-xl p-8 text-center space-y-3 mb-5">
                    <h2 className="text-base font-semibold text-[#14211D]">
                      Acceso activo para {workspaceAccess.clientName}
                    </h2>
                    <p className="text-xs text-[#51605A] max-w-md mx-auto">
                      {canEditWorkspace
                        ? 'Este cliente aún no tiene lotes registrados en la nube. Ve a Lotes o Clientes y granjas para crear el primero.'
                        : 'Tu cliente aún no tiene lotes registrados en la nube.'}
                    </p>
                  </div>
                )}

              {!(
                user &&
                workspaceAccess?.status === 'authorized' &&
                !isLoadingCloud &&
                cloudFlocks.length === 0 &&
                (activeView === 'dashboard' || activeView === 'registry' || activeView === 'standards')
              ) && (
                <>
                  {activeView === 'dashboard' && (
                    <DashboardView
                      flock={activeFlock}
                      records={computedRecords}
                      canEdit={canEditWorkspace}
                      onQuickAddWeek={(week) => setEntryModalWeek(week ?? nextSuggestedWeek)}
                      onSelectWeekForEdit={(week) => setEntryModalWeek(week)}
                    />
                  )}

                  {activeView === 'registry' && (
                    <RegistryView
                      flock={activeFlock}
                      records={computedRecords}
                      canEdit={canEditWorkspace}
                      linkedSheetTitle={effectiveSheetLinks[activeFlock.id]?.spreadsheetTitle}
                      hasPendingSheetSync={Boolean(pendingSheetsSync[activeFlock.id])}
                      onUpdateRecord={handleUpdateRecord}
                      onBulkReplaceRecords={handleBulkReplaceRecords}
                      onOpenEntryModal={(week) => setEntryModalWeek(week)}
                      onOpenGoogleSheets={() => setSheetsModalOpen(true)}
                    />
                  )}

                  {activeView === 'standards' && (
                    <StandardsView
                      flock={activeFlock}
                      records={computedRecords}
                      canEdit={canEditWorkspace}
                      onUpdateRecord={handleUpdateRecord}
                    />
                  )}
                </>
              )}

              {activeView === 'flocks' && (
                <FlocksView
                  isCloudMode={Boolean(user && isAuthorizedCloudUser)}
                  canEdit={canEditWorkspace}
                  clients={cloudClients}
                  farms={cloudFarms}
                  flocks={
                    user && workspaceAccess?.status === 'authorized'
                      ? cloudFlocks
                      : currentFlocks
                  }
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
                  isAuthenticated={Boolean(user && isAuthorizedCloudUser)}
                  isAdmin={Boolean(isAdminUser)}
                  canEditFarms={Boolean(canEditWorkspace)}
                  isLoadingCloud={isLoadingCloud}
                  isMigrating={isMigrating}
                  clients={cloudClients}
                  farms={cloudFarms}
                  flocks={cloudFlocks}
                  localFlocksCount={localStore.flocks.length}
                  sheetsToken={sheetsToken}
                  onConnectGoogleSheets={handleGoogleSignIn}
                  onTokenExpired={() => {
                    clearSheetsAccessToken();
                    setSheetsToken(null);
                  }}
                  onSignIn={() => setAuthModalOpen(true)}
                  onMigrateLocal={handleMigrateLocalToCloud}
                  onLoadCloudDemo={handleLoadCloudDemo}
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

              {activeView === 'access' && isAdminUser && (
                <AccessControlView
                  adminEmail={ADMIN_EMAIL}
                  grants={accessGrants}
                  clients={cloudClients}
                  isLoading={isLoadingGrants}
                  sheetsToken={sheetsToken}
                  onConnectGoogleSheets={handleGoogleSignIn}
                  onTokenExpired={() => {
                    clearSheetsAccessToken();
                    setSheetsToken(null);
                  }}
                  onUpsertGrant={handleUpsertAccessGrant}
                  onToggleActive={handleToggleAccessGrant}
                  onDeleteGrant={handleDeleteAccessGrant}
                  onEnsureClientExists={handleEnsureClientExists}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Multi-method Sign In / Activation Modal */}
      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onGoogleSignIn={handleAuthModalGoogleSignIn}
        onEmailAuthenticated={() => {
          setToast('Sesión iniciada correctamente.');
        }}
      />

      {/* Slide-over Weekly Entry Modal */}
      <WeeklyEntryModal
        isOpen={entryModalWeek !== null && canEditWorkspace}
        flock={activeFlock}
        initialWeek={entryModalWeek ?? nextSuggestedWeek}
        linkedSheet={effectiveSheetLinks[activeFlock.id] ?? null}
        onClose={() => setEntryModalWeek(null)}
        onSave={handleUpdateRecord}
      />

      {/* Google Sheets Bi-directional Sync Modal */}
      <GoogleSheetsModal
        isOpen={sheetsModalOpen}
        user={user}
        accessToken={sheetsToken}
        canEdit={canEditWorkspace}
        flock={activeFlock}
        computedRecords={computedRecords}
        linkedSheet={effectiveSheetLinks[activeFlock.id] ?? null}
        clientSheet={activeClientSheet}
        isInheritedFromClient={isActiveSheetInherited}
        hasPendingChanges={Boolean(pendingSheetsSync[activeFlock.id])}
        onClose={() => setSheetsModalOpen(false)}
        onConnectGoogleSheets={handleGoogleSignIn}
        onTokenExpired={() => {
          clearSheetsAccessToken();
          setSheetsToken(null);
        }}
        onUpdateLink={(link) => handleUpdateFlockSheetLink(activeFlock.id, link)}
        onMarkSynced={() =>
          setPendingSheetsSync((prev) => ({ ...prev, [activeFlock.id]: false }))
        }
        onApplyImportedRecords={(records, summary) =>
          handleBulkReplaceRecords(records, summary, true)
        }
      />

      {/* Immediate Post-Save Google Sheets Confirmation Card */}
      {quickSyncPrompt && effectiveSheetLinks[quickSyncPrompt.flockId] && (
        <div className="fixed bottom-5 left-4 right-4 sm:left-auto sm:right-5 sm:max-w-md z-50 bg-white border border-[#DFE3DD] rounded-xl p-4 shadow-xl space-y-3 no-print">
          <div className="flex items-start gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#EAF3EE] text-[#1F6F4A] flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="text-xs font-semibold text-[#14211D]">
                {quickSyncPrompt.weekLabel} guardada en AviControl — ¿Guardar en Google Sheets?
              </h3>
              <p className="text-[11px] text-[#51605A] mt-1 leading-relaxed">
                Se actualizará la pestaña{' '}
                <strong className="text-[#14211D]">
                  "{effectiveSheetLinks[quickSyncPrompt.flockId].sheetTitle}"
                </strong>{' '}
                de{' '}
                <a
                  href={effectiveSheetLinks[quickSyncPrompt.flockId].spreadsheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[#1F6F4A] underline"
                >
                  {effectiveSheetLinks[quickSyncPrompt.flockId].spreadsheetTitle}
                </a>{' '}
                con los datos actualizados del lote.
              </p>
            </div>
          </div>

          {quickSyncError && (
            <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] rounded-lg px-3 py-2 text-[11px]">
              {quickSyncError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setQuickSyncError(null);
                setQuickSyncPrompt(null);
              }}
              disabled={isQuickSyncing}
              className="px-3 py-1.5 text-xs font-medium text-[#51605A] bg-[#F6F7F5] border border-[#DFE3DD] hover:text-[#14211D] rounded-lg cursor-pointer"
            >
              Después
            </button>
            <button
              type="button"
              onClick={() => void handleQuickConfirmSyncToSheet()}
              disabled={isQuickSyncing}
              className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#1F6F4A] hover:bg-[#185A3B] rounded-lg disabled:opacity-60 cursor-pointer"
            >
              {isQuickSyncing
                ? 'Guardando en Sheets...'
                : sheetsToken
                ? 'Confirmar y guardar en Sheets'
                : 'Conectar Google y guardar'}
            </button>
          </div>
        </div>
      )}

      {/* Toast Feedback */}
      {toast && !quickSyncPrompt && (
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
