export type LineageType = 'BOVANS' | 'HY-LINE BROWN' | 'LOHMANN BROWN' | 'ISA BROWN' | 'PERSONALIZADA';

export interface WeeklyRecord {
  ageWeek: number;
  dateLabel?: string; // e.g. "18" or "2026-01-05"
  mortalityActual: number | null; // %
  mortalityStd: number | null; // %
  productionActual: number | null; // %
  productionStd: number | null; // %
  eggWeightActual: number | null; // g
  eggWeightStd: number | null; // g
  feedIntakeActual: number | null; // g/d
  feedIntakeStd: number | null; // g/d
  bodyWeightActual: number | null; // g
  bodyWeightStd: number | null; // g
  crackedPct: number | null; // %
  fragilePct: number | null; // %
  dirtyPct: number | null; // %
  feedPhase: string;
  notes?: string;
}

export interface ComputedWeeklyRecord extends WeeklyRecord {
  eggMassActual: number | null; // g/d = (productionActual / 100) * eggWeightActual
  eggMassStd: number | null; // g/d = (productionStd / 100) * eggWeightStd
  fcActual: number | null; // feedIntakeActual / eggMassActual
  fcStd: number | null; // feedIntakeStd / eggMassStd
  bodyWeightPctGoal: number | null; // (bodyWeightActual / bodyWeightStd) * 100
  mortalityAlert: boolean;
  productionDelta: number | null;
  eggWeightDelta: number | null;
  feedIntakeDelta: number | null;
  hasActualData: boolean;
}

export interface ClientRecord {
  id: string;
  ownerId?: string;
  name: string;
  contactName?: string;
  city?: string;
  notes?: string;
  sheetSpreadsheetId?: string;
  sheetSpreadsheetTitle?: string;
  sheetSpreadsheetUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export interface FarmRecord {
  id: string;
  ownerId?: string;
  clientId: string;
  name: string;
  location?: string;
  capacity?: number | null;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Flock {
  id: string;
  ownerId?: string;
  clientId?: string;
  farmId?: string;
  company: string;
  farmName?: string;
  name: string;
  lineage: LineageType;
  housedLayers: number;
  startDate?: string; // ISO date of week 18
  notes?: string;
  status?: 'active' | 'archived';
  sheetSpreadsheetId?: string;
  sheetSpreadsheetTitle?: string;
  sheetSpreadsheetUrl?: string;
  sheetTabTitle?: string;
  sheetLastSyncedAt?: string;
  createdAt: string;
  updatedAt: string;
  records: WeeklyRecord[];
}

export type AccessRole = 'admin' | 'editor' | 'viewer';
export type AccessScope = 'all' | 'client';
export type AccessAuthMode = 'google' | 'email_password' | 'any';

export interface AccessGrant {
  id: string;
  ownerId: string;
  emailLower: string;
  displayName: string;
  role: AccessRole;
  scope: AccessScope;
  clientId: string; // 'ALL' when scope === 'all', or actual clientId
  clientName: string;
  authMode: AccessAuthMode;
  active: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceSessionAccess {
  status: 'admin' | 'authorized' | 'unverified' | 'unauthorized' | 'paused';
  role: AccessRole;
  scope: AccessScope;
  clientId: string;
  clientName: string;
  effectiveOwnerId: string;
  grantId?: string;
}

export type AppView =
  | 'dashboard'
  | 'registry'
  | 'standards'
  | 'flocks'
  | 'clients'
  | 'access';

export interface FarmStoreState {
  version: number;
  activeFlockId: string;
  flocks: Flock[];
}
