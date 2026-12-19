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
import { db, handleFirestoreError, OperationType } from '../firebase';
import { ClientRecord, FarmRecord, Flock, WeeklyRecord } from '../types/farm';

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

export async function fetchWorkspaceData(uid: string): Promise<CloudWorkspaceData> {
  let clients: ClientRecord[] = [];
  let farms: FarmRecord[] = [];
  let flocks: Flock[] = [];

  try {
    const q = query(collection(db, 'clients'), where('ownerId', '==', uid), limit(100));
    const snap = await getDocs(q);
    clients = snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId || uid),
          name: String(data.name || ''),
          contactName: data.contactName ?? '',
          city: data.city ?? '',
          notes: data.notes ?? '',
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'clients');
  }

  try {
    const q = query(collection(db, 'farms'), where('ownerId', '==', uid), limit(200));
    const snap = await getDocs(q);
    farms = snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId || uid),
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
    const q = query(collection(db, 'flocks'), where('ownerId', '==', uid), limit(200));
    const snap = await getDocs(q);
    flocks = snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId || uid),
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
  input: { name: string; contactName?: string; city?: string; notes?: string }
): Promise<ClientRecord> {
  const id = makeDocId('cli');
  const path = `clients/${id}`;
  const payload = {
    ownerId: uid,
    name: clampStr(input.name, 100) || 'Cliente',
    contactName: clampStr(input.contactName, 100),
    city: clampStr(input.city, 100),
    notes: clampStr(input.notes, 500),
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
      createdAt: now,
      updatedAt: now,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateCloudClient(
  id: string,
  input: { name: string; contactName?: string; city?: string; notes?: string }
): Promise<void> {
  const path = `clients/${id}`;
  try {
    await updateDoc(doc(db, 'clients', id), {
      name: clampStr(input.name, 100) || 'Cliente',
      contactName: clampStr(input.contactName, 100),
      city: clampStr(input.city, 100),
      notes: clampStr(input.notes, 500),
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
  // Group by company name so we create each client once
  const clientMap = new Map<string, ClientRecord>();
  const farmMap = new Map<string, FarmRecord>();
  const flockIds: string[] = [];

  for (const lf of localFlocks) {
    const companyKey = (lf.company || 'AVICOLA GLEZ GLEZ').trim().toUpperCase();
    let client = clientMap.get(companyKey);
    if (!client) {
      client = await createCloudClient(uid, {
        name: lf.company || 'AVICOLA GLEZ GLEZ',
        notes: 'Cliente migrado desde los datos locales.',
      });
      clientMap.set(companyKey, client);
    }

    const farmKey = `${client.id}::PRINCIPAL`;
    let farm = farmMap.get(farmKey);
    if (!farm) {
      farm = await createCloudFarm(uid, {
        clientId: client.id,
        name: lf.farmName || 'Granja Principal',
        capacity: lf.housedLayers,
        notes: 'Granja creada al sincronizar datos base.',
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
