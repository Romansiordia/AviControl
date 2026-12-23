import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { ADMIN_EMAIL, db, handleFirestoreError, OperationType } from '../firebase';
import {
  AccessAuthMode,
  AccessGrant,
  AccessRole,
  AccessScope,
  ClientRecord,
  FarmRecord,
  Flock,
  WeeklyRecord,
  WorkspaceSessionAccess,
} from '../types/farm';

function sanitizeId(raw: string): string {
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '-').replace(/-+/g, '-').slice(0, 80);
  return clean || `id-${Date.now()}`;
}

function makeDocId(prefix: string): string {
  return sanitizeId(`${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
}

function clampStr(val: string | undefined, max: number): string {
  return (val ?? '').trim().slice(0, max);
}

function sanitizeSheetsUrl(raw: string | undefined): string {
  const trimmed = clampStr(raw, 300);
  if (!trimmed) return '';
  return /^https:\/\/docs\.google\.com\/spreadsheets\/.+/.test(trimmed) ? trimmed : '';
}

function clampNum(val: number | null | undefined, min: number, max: number): number | null {
  if (val === null || val === undefined || !Number.isFinite(val)) return null;
  return Math.max(min, Math.min(max, val));
}

function toIsoString(ts: unknown): string {
  if (ts && typeof ts === 'object' && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    return (ts as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof ts === 'string') return ts;
  return new Date().toISOString();
}

export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        userId: user.uid,
        displayName: clampStr(user.displayName || user.email?.split('@')[0] || 'Usuario', 100),
        email: clampStr(user.email || '', 160),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName: clampStr(user.displayName || user.email?.split('@')[0] || 'Usuario', 100),
        email: clampStr(user.email || '', 160),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export interface CloudWorkspaceData {
  clients: ClientRecord[];
  farms: FarmRecord[];
  flocks: Flock[];
}

export async function resolveUserAccessSession(user: User): Promise<WorkspaceSessionAccess> {
  const emailLower = (user.email ?? '').trim().toLowerCase();

  if (!user.emailVerified) {
    return {
      status: 'unverified',
      role: 'viewer',
      scope: 'client',
      clientId: '',
      clientName: '',
      effectiveOwnerId: '',
    };
  }

  if (emailLower === ADMIN_EMAIL.toLowerCase()) {
    return {
      status: 'admin',
      role: 'admin',
      scope: 'all',
      clientId: 'ALL',
      clientName: 'Todos',
      effectiveOwnerId: user.uid,
    };
  }

  const grantsPath = 'accessGrants';
  let matchingGrants: AccessGrant[] = [];
  try {
    const q = query(
      collection(db, 'accessGrants'),
      where('emailLower', '==', emailLower),
      limit(10)
    );
    const snap = await getDocs(q);
    matchingGrants = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId || ''),
        emailLower: String(data.emailLower || ''),
        displayName: String(data.displayName || ''),
        role: (data.role as AccessRole) || 'viewer',
        scope: (data.scope as AccessScope) || 'client',
        clientId: String(data.clientId || ''),
        clientName: String(data.clientName || ''),
        authMode: (data.authMode as AccessAuthMode) || 'any',
        active: Boolean(data.active),
        notes: data.notes ?? '',
        createdAt: toIsoString(data.createdAt),
        updatedAt: toIsoString(data.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, grantsPath);
  }

  if (matchingGrants.length === 0) {
    return {
      status: 'unauthorized',
      role: 'viewer',
      scope: 'client',
      clientId: '',
      clientName: '',
      effectiveOwnerId: '',
    };
  }

  const activeGrant = matchingGrants.find((g) => g.active);
  if (!activeGrant) {
    return {
      status: 'paused',
      role: 'viewer',
      scope: 'client',
      clientId: '',
      clientName: '',
      effectiveOwnerId: '',
    };
  }

  // Sync /memberships/{uid} verbatim with active Grant so Firestore rules evaluate O(1)
  const memPath = `memberships/${user.uid}`;
  try {
    const memRef = doc(db, 'memberships', user.uid);
    const memSnap = await getDoc(memRef);
    const baseFields = {
      userId: user.uid,
      grantId: activeGrant.id,
      ownerId: activeGrant.ownerId,
      emailLower: activeGrant.emailLower,
      role: activeGrant.role,
      scope: activeGrant.scope,
      clientId: activeGrant.clientId,
      active: true,
      updatedAt: serverTimestamp(),
    };
    if (!memSnap.exists()) {
      await setDoc(memRef, {
        ...baseFields,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(memRef, baseFields);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, memPath);
  }

  return {
    status: 'authorized',
    role: activeGrant.role,
    scope: activeGrant.scope,
    clientId: activeGrant.clientId,
    clientName: activeGrant.clientName,
    effectiveOwnerId: activeGrant.ownerId,
    grantId: activeGrant.id,
  };
}

export async function fetchWorkspaceData(
  access: WorkspaceSessionAccess
): Promise<CloudWorkspaceData> {
  if (access.status !== 'admin' && access.status !== 'authorized') {
    return { clients: [], farms: [], flocks: [] };
  }

  const ownerUid = access.effectiveOwnerId;
  const isClientRestricted = access.scope === 'client' && Boolean(access.clientId);

  let clients: ClientRecord[] = [];
  let farms: FarmRecord[] = [];
  let flocks: Flock[] = [];

  try {
    if (isClientRestricted) {
      const snap = await getDoc(doc(db, 'clients', access.clientId));
      if (snap.exists()) {
        const data = snap.data();
        clients = [
          {
            id: snap.id,
            ownerId: String(data.ownerId || ownerUid),
            name: String(data.name || ''),
            contactName: data.contactName ?? '',
            city: data.city ?? '',
            notes: data.notes ?? '',
            sheetSpreadsheetId: data.sheetSpreadsheetId ?? '',
            sheetSpreadsheetTitle: data.sheetSpreadsheetTitle ?? '',
            sheetSpreadsheetUrl: data.sheetSpreadsheetUrl ?? '',
            createdAt: toIsoString(data.createdAt),
            updatedAt: toIsoString(data.updatedAt),
          },
        ];
      }
    } else {
      const q = query(collection(db, 'clients'), where('ownerId', '==', ownerUid), limit(100));
      const snap = await getDocs(q);
      clients = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: String(data.ownerId || ownerUid),
            name: String(data.name || ''),
            contactName: data.contactName ?? '',
            city: data.city ?? '',
            notes: data.notes ?? '',
            sheetSpreadsheetId: data.sheetSpreadsheetId ?? '',
            sheetSpreadsheetTitle: data.sheetSpreadsheetTitle ?? '',
            sheetSpreadsheetUrl: data.sheetSpreadsheetUrl ?? '',
            createdAt: toIsoString(data.createdAt),
            updatedAt: toIsoString(data.updatedAt),
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name, 'es'));
    }
  } catch (err) {
    handleFirestoreError(err, isClientRestricted ? OperationType.GET : OperationType.LIST, 'clients');
  }

  try {
    const q = isClientRestricted
      ? query(collection(db, 'farms'), where('clientId', '==', access.clientId), limit(200))
      : query(collection(db, 'farms'), where('ownerId', '==', ownerUid), limit(200));
    const snap = await getDocs(q);
    farms = snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId || ownerUid),
          clientId: String(data.clientId || ''),
          name: String(data.name || ''),
          location: data.location ?? '',
          capacity: typeof data.capacity === 'number' ? data.capacity : null,
          notes: data.notes ?? '',
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'farms');
  }

  try {
    const q = isClientRestricted
      ? query(collection(db, 'flocks'), where('clientId', '==', access.clientId), limit(200))
      : query(collection(db, 'flocks'), where('ownerId', '==', ownerUid), limit(200));
    const snap = await getDocs(q);
    flocks = snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId || ownerUid),
          clientId: String(data.clientId || ''),
          farmId: String(data.farmId || ''),
          company: String(data.company || ''),
          farmName: String(data.farmName || ''),
          name: String(data.name || ''),
          lineage: data.lineage as Flock['lineage'],
          housedLayers: Number(data.housedLayers || 0),
          startDate: data.startDate || undefined,
          notes: data.notes ?? '',
          status: (data.status === 'archived' ? 'archived' : 'active') as 'active' | 'archived',
          sheetSpreadsheetId: data.sheetSpreadsheetId ?? '',
          sheetSpreadsheetTitle: data.sheetSpreadsheetTitle ?? '',
          sheetSpreadsheetUrl: data.sheetSpreadsheetUrl ?? '',
          sheetTabTitle: data.sheetTabTitle ?? '',
          sheetLastSyncedAt: data.sheetLastSyncedAt ?? '',
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
          records: [],
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'flocks');
  }

  return { clients, farms, flocks };
}

export async function fetchFlockWeeks(uid: string, flockId: string): Promise<WeeklyRecord[]> {
  const path = `flocks/${flockId}/weeks`;
  try {
    const q = query(collection(db, 'flocks', flockId, 'weeks'), where('ownerId', '==', uid), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          ageWeek: Number(data.ageWeek),
          dateLabel: String(data.dateLabel ?? data.ageWeek),
          mortalityActual: data.mortalityActual ?? null,
          mortalityStd: data.mortalityStd ?? null,
          productionActual: data.productionActual ?? null,
          productionStd: data.productionStd ?? null,
          eggWeightActual: data.eggWeightActual ?? null,
          eggWeightStd: data.eggWeightStd ?? null,
          feedIntakeActual: data.feedIntakeActual ?? null,
          feedIntakeStd: data.feedIntakeStd ?? null,
          bodyWeightActual: data.bodyWeightActual ?? null,
          bodyWeightStd: data.bodyWeightStd ?? null,
          crackedPct: data.crackedPct ?? null,
          fragilePct: data.fragilePct ?? null,
          dirtyPct: data.dirtyPct ?? null,
          feedPhase: String(data.feedPhase ?? ''),
          notes: String(data.notes ?? ''),
        };
      })
      .sort((a, b) => a.ageWeek - b.ageWeek);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createCloudClient(
  uid: string,
  input: {
    name: string;
    contactName?: string;
    city?: string;
    notes?: string;
    sheetSpreadsheetId?: string;
    sheetSpreadsheetTitle?: string;
    sheetSpreadsheetUrl?: string;
  }
): Promise<ClientRecord> {
  const id = makeDocId('cli');
  const path = `clients/${id}`;
  const payload = {
    ownerId: uid,
    name: clampStr(input.name, 100) || 'Cliente',
    contactName: clampStr(input.contactName, 100),
    city: clampStr(input.city, 100),
    notes: clampStr(input.notes, 500),
    sheetSpreadsheetId: clampStr(input.sheetSpreadsheetId, 128),
    sheetSpreadsheetTitle: clampStr(input.sheetSpreadsheetTitle, 150),
    sheetSpreadsheetUrl: sanitizeSheetsUrl(input.sheetSpreadsheetUrl),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'clients', id), payload);
    const now = new Date().toISOString();
    return {
      id,
      ownerId: uid,
      name: payload.name,
      contactName: payload.contactName,
      city: payload.city,
      notes: payload.notes,
      sheetSpreadsheetId: payload.sheetSpreadsheetId,
      sheetSpreadsheetTitle: payload.sheetSpreadsheetTitle,
      sheetSpreadsheetUrl: payload.sheetSpreadsheetUrl,
      createdAt: now,
      updatedAt: now,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateCloudClient(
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
): Promise<void> {
  const path = `clients/${id}`;
  try {
    await updateDoc(doc(db, 'clients', id), {
      name: clampStr(input.name, 100) || 'Cliente',
      contactName: clampStr(input.contactName, 100),
      city: clampStr(input.city, 100),
      notes: clampStr(input.notes, 500),
      sheetSpreadsheetId: clampStr(input.sheetSpreadsheetId, 128),
      sheetSpreadsheetTitle: clampStr(input.sheetSpreadsheetTitle, 150),
      sheetSpreadsheetUrl: sanitizeSheetsUrl(input.sheetSpreadsheetUrl),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteCloudClient(id: string): Promise<void> {
  const path = `clients/${id}`;
  try {
    await deleteDoc(doc(db, 'clients', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function createCloudFarm(
  uid: string,
  input: { clientId: string; name: string; location?: string; capacity?: number | null; notes?: string }
): Promise<FarmRecord> {
  const id = makeDocId('grj');
  const path = `farms/${id}`;
  const payload = {
    ownerId: uid,
    clientId: input.clientId,
    name: clampStr(input.name, 100) || 'Granja',
    location: clampStr(input.location, 120),
    capacity: clampNum(input.capacity, 0, 5000000),
    notes: clampStr(input.notes, 500),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'farms', id), payload);
    const now = new Date().toISOString();
    return {
      id,
      ownerId: uid,
      clientId: payload.clientId,
      name: payload.name,
      location: payload.location,
      capacity: payload.capacity,
      notes: payload.notes,
      createdAt: now,
      updatedAt: now,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateCloudFarm(
  id: string,
  input: { name: string; location?: string; capacity?: number | null; notes?: string }
): Promise<void> {
  const path = `farms/${id}`;
  try {
    await updateDoc(doc(db, 'farms', id), {
      name: clampStr(input.name, 100) || 'Granja',
      location: clampStr(input.location, 120),
      capacity: clampNum(input.capacity, 0, 5000000),
      notes: clampStr(input.notes, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteCloudFarm(id: string): Promise<void> {
  const path = `farms/${id}`;
  try {
    await deleteDoc(doc(db, 'farms', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

function buildWeekPayload(uid: string, record: WeeklyRecord) {
  return {
    ownerId: uid,
    ageWeek: Math.max(1, Math.min(150, Math.round(record.ageWeek))),
    dateLabel: clampStr(record.dateLabel ?? String(record.ageWeek), 40),
    mortalityActual: clampNum(record.mortalityActual, 0, 100),
    mortalityStd: clampNum(record.mortalityStd, 0, 100),
    productionActual: clampNum(record.productionActual, 0, 100),
    productionStd: clampNum(record.productionStd, 0, 100),
    eggWeightActual: clampNum(record.eggWeightActual, 0, 120),
    eggWeightStd: clampNum(record.eggWeightStd, 0, 120),
    feedIntakeActual: clampNum(record.feedIntakeActual, 0, 300),
    feedIntakeStd: clampNum(record.feedIntakeStd, 0, 300),
    bodyWeightActual: clampNum(record.bodyWeightActual, 0, 6000),
    bodyWeightStd: clampNum(record.bodyWeightStd, 0, 6000),
    crackedPct: clampNum(record.crackedPct, 0, 100),
    fragilePct: clampNum(record.fragilePct, 0, 100),
    dirtyPct: clampNum(record.dirtyPct, 0, 100),
    feedPhase: clampStr(record.feedPhase, 40),
    notes: clampStr(record.notes, 500),
    updatedAt: serverTimestamp(),
  };
}

export async function saveCloudWeek(uid: string, flockId: string, record: WeeklyRecord): Promise<void> {
  const weekId = `w_${Math.round(record.ageWeek)}`;
  const path = `flocks/${flockId}/weeks/${weekId}`;
  try {
    await setDoc(doc(db, 'flocks', flockId, 'weeks', weekId), buildWeekPayload(uid, record));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function batchSaveCloudWeeks(
  uid: string,
  flockId: string,
  records: WeeklyRecord[]
): Promise<void> {
  const path = `flocks/${flockId}/weeks`;
  try {
    // Chunk safely well below Firestore's 500-op batch cap
    for (let i = 0; i < records.length; i += 200) {
      const batch = writeBatch(db);
      const slice = records.slice(i, i + 200);
      for (const r of slice) {
        const weekId = `w_${Math.round(r.ageWeek)}`;
        batch.set(doc(db, 'flocks', flockId, 'weeks', weekId), buildWeekPayload(uid, r));
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function createCloudFlockWithWeeks(
  uid: string,
  input: {
    clientId: string;
    farmId: string;
    company: string;
    farmName: string;
    name: string;
    lineage: Flock['lineage'];
    housedLayers: number;
    startDate?: string;
    notes?: string;
    records: WeeklyRecord[];
  }
): Promise<Flock> {
  const id = makeDocId('lote');
  const path = `flocks/${id}`;
  const payload = {
    ownerId: uid,
    clientId: input.clientId,
    farmId: input.farmId,
    company: clampStr(input.company, 100) || 'Cliente',
    farmName: clampStr(input.farmName, 100) || 'Granja',
    name: clampStr(input.name, 100) || 'LOTE',
    lineage: input.lineage,
    housedLayers: Math.max(1, Math.min(5000000, Math.round(input.housedLayers))),
    startDate: clampStr(input.startDate, 20),
    notes: clampStr(input.notes, 500),
    status: 'active' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    // Create parent doc FIRST so Master Gate exists() checks succeed for week subcollection
    await setDoc(doc(db, 'flocks', id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  if (input.records.length > 0) {
    await batchSaveCloudWeeks(uid, id, input.records);
  }

  const now = new Date().toISOString();
  return {
    id,
    ownerId: uid,
    clientId: payload.clientId,
    farmId: payload.farmId,
    company: payload.company,
    farmName: payload.farmName,
    name: payload.name,
    lineage: payload.lineage,
    housedLayers: payload.housedLayers,
    startDate: payload.startDate || undefined,
    notes: payload.notes,
    status: 'active',
    createdAt: now,
    updatedAt: now,
    records: input.records,
  };
}

export async function updateCloudFlockMeta(
  id: string,
  updates: {
    company: string;
    farmName: string;
    name: string;
    lineage: Flock['lineage'];
    housedLayers: number;
    startDate?: string;
    notes?: string;
  }
): Promise<void> {
  const path = `flocks/${id}`;
  try {
    await updateDoc(doc(db, 'flocks', id), {
      company: clampStr(updates.company, 100) || 'Cliente',
      farmName: clampStr(updates.farmName, 100) || 'Granja',
      name: clampStr(updates.name, 100) || 'LOTE',
      lineage: updates.lineage,
      housedLayers: Math.max(1, Math.min(5000000, Math.round(updates.housedLayers))),
      startDate: clampStr(updates.startDate, 20),
      notes: clampStr(updates.notes, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateCloudFlockSheet(
  id: string,
  link: {
    sheetSpreadsheetId: string;
    sheetSpreadsheetTitle: string;
    sheetSpreadsheetUrl: string;
    sheetTabTitle: string;
    sheetLastSyncedAt?: string;
  }
): Promise<void> {
  const path = `flocks/${id}`;
  try {
    await updateDoc(doc(db, 'flocks', id), {
      sheetSpreadsheetId: clampStr(link.sheetSpreadsheetId, 128),
      sheetSpreadsheetTitle: clampStr(link.sheetSpreadsheetTitle, 150),
      sheetSpreadsheetUrl: sanitizeSheetsUrl(link.sheetSpreadsheetUrl),
      sheetTabTitle: clampStr(link.sheetTabTitle, 100),
      sheetLastSyncedAt: clampStr(link.sheetLastSyncedAt, 40),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteCloudFlock(uid: string, id: string): Promise<void> {
  const weeksPath = `flocks/${id}/weeks`;
  try {
    // Clean up child weekly documents first
    const q = query(collection(db, 'flocks', id, 'weeks'), where('ownerId', '==', uid), limit(200));
    const snap = await getDocs(q);
    if (!snap.empty) {
      const batch = writeBatch(db);
      snap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, weeksPath);
  }

  try {
    await deleteDoc(doc(db, 'flocks', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `flocks/${id}`);
  }
}

export async function migrateLocalFlocksToCloud(
  uid: string,
  localFlocks: Flock[]
): Promise<{ clientId: string; farmId: string; flockIds: string[] }> {
  const clientMap = new Map<string, ClientRecord>();
  const farmMap = new Map<string, FarmRecord>();
  const flockIds: string[] = [];

  for (const lf of localFlocks) {
    const companyName = (lf.company || 'AVICOLA GLEZ GLEZ').trim();
    const companyKey = companyName.toUpperCase();
    let client = clientMap.get(companyKey);
    if (!client) {
      client = await createCloudClient(uid, {
        name: companyName,
        city: companyKey.includes('SAN MIGUEL') ? 'Lagos de Moreno, Jal.' : 'Tepatitlán, Jal.',
        notes: 'Cliente cargado desde datos base / demo.',
      });
      clientMap.set(companyKey, client);
    }

    const farmLabel = (lf.farmName || 'Granja Principal').trim();
    const farmKey = `${client.id}::${farmLabel.toUpperCase()}`;
    let farm = farmMap.get(farmKey);
    if (!farm) {
      farm = await createCloudFarm(uid, {
        clientId: client.id,
        name: farmLabel,
        capacity: lf.housedLayers,
        notes: 'Granja creada al sincronizar lotes.',
      });
      farmMap.set(farmKey, farm);
    }

    const createdFlock = await createCloudFlockWithWeeks(uid, {
      clientId: client.id,
      farmId: farm.id,
      company: client.name,
      farmName: farm.name,
      name: lf.name,
      lineage: lf.lineage,
      housedLayers: lf.housedLayers,
      startDate: lf.startDate,
      notes: lf.notes,
      records: lf.records,
    });
    flockIds.push(createdFlock.id);
  }

  const firstClient = Array.from(clientMap.values())[0];
  const firstFarm = Array.from(farmMap.values())[0];
  return { clientId: firstClient.id, farmId: firstFarm.id, flockIds };
}

// --- Access Control Management (/accessGrants) ---
export async function fetchAccessGrants(ownerId: string): Promise<AccessGrant[]> {
  try {
    const q = query(collection(db, 'accessGrants'), where('ownerId', '==', ownerId), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId || ownerId),
          emailLower: String(data.emailLower || ''),
          displayName: String(data.displayName || ''),
          role: (data.role as AccessRole) || 'editor',
          scope: (data.scope as AccessScope) || 'client',
          clientId: String(data.clientId || 'ALL'),
          clientName: String(data.clientName || 'Todos'),
          authMode: (data.authMode as AccessAuthMode) || 'any',
          active: Boolean(data.active),
          notes: data.notes ?? '',
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      })
      .sort((a, b) => a.displayName.localeCompare(b.displayName, 'es'));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'accessGrants');
  }
}

export async function upsertAccessGrant(
  ownerId: string,
  input: {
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
  },
  existingGrants: AccessGrant[] = []
): Promise<AccessGrant> {
  const emailLower = clampStr(input.email.toLowerCase(), 160);
  const existing =
    (input.id ? existingGrants.find((g) => g.id === input.id) : undefined) ??
    existingGrants.find((g) => g.emailLower === emailLower);

  const normalizedClientId = input.scope === 'all' ? 'ALL' : input.clientId;
  const normalizedClientName =
    input.scope === 'all' ? 'Todos' : clampStr(input.clientName, 100) || 'Cliente';

  if (existing) {
    const path = `accessGrants/${existing.id}`;
    try {
      await updateDoc(doc(db, 'accessGrants', existing.id), {
        emailLower,
        displayName: clampStr(input.displayName, 100) || emailLower.split('@')[0],
        role: input.role,
        scope: input.scope,
        clientId: normalizedClientId,
        clientName: normalizedClientName,
        authMode: input.authMode,
        active: input.active,
        notes: clampStr(input.notes, 300),
        updatedAt: serverTimestamp(),
      });
      return {
        ...existing,
        emailLower,
        displayName: clampStr(input.displayName, 100) || emailLower.split('@')[0],
        role: input.role,
        scope: input.scope,
        clientId: normalizedClientId,
        clientName: normalizedClientName,
        authMode: input.authMode,
        active: input.active,
        notes: clampStr(input.notes, 300),
        updatedAt: new Date().toISOString(),
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  const id = makeDocId('grant');
  const path = `accessGrants/${id}`;
  const payload = {
    ownerId,
    emailLower,
    displayName: clampStr(input.displayName, 100) || emailLower.split('@')[0],
    role: input.role,
    scope: input.scope,
    clientId: normalizedClientId,
    clientName: normalizedClientName,
    authMode: input.authMode,
    active: input.active,
    notes: clampStr(input.notes, 300),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'accessGrants', id), payload);
    const now = new Date().toISOString();
    return {
      id,
      ownerId,
      emailLower: payload.emailLower,
      displayName: payload.displayName,
      role: payload.role,
      scope: payload.scope,
      clientId: payload.clientId,
      clientName: payload.clientName,
      authMode: payload.authMode,
      active: payload.active,
      notes: payload.notes,
      createdAt: now,
      updatedAt: now,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function toggleAccessGrantActive(grantId: string, active: boolean): Promise<void> {
  const path = `accessGrants/${grantId}`;
  try {
    await updateDoc(doc(db, 'accessGrants', grantId), {
      active,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteAccessGrant(grantId: string): Promise<void> {
  const path = `accessGrants/${grantId}`;
  try {
    await deleteDoc(doc(db, 'accessGrants', grantId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
