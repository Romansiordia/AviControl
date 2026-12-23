import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Edit2,
  FileSpreadsheet,
  Link2,
  PauseCircle,
  PlayCircle,
  Plus,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  AccessAuthMode,
  AccessGrant,
  AccessRole,
  AccessScope,
  ClientRecord,
} from '../types/farm';
import {
  ReadAccessSheetResult,
  SheetsAuthExpiredError,
  SheetTabInfo,
  extractSpreadsheetId,
  fetchSpreadsheetMetadata,
  readAccessGrantsFromSheet,
} from '../services/googleSheetsService';
import { GoogleSignInButton } from './GoogleSignInButton';

interface AccessControlViewProps {
  adminEmail: string;
  grants: AccessGrant[];
  clients: ClientRecord[];
  isLoading: boolean;
  sheetsToken: string | null;
  onConnectGoogleSheets: () => Promise<boolean>;
  onTokenExpired: () => void;
  onUpsertGrant: (input: {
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
  }) => Promise<void>;
  onToggleActive: (grantId: string, nextActive: boolean) => Promise<void>;
  onDeleteGrant: (grantId: string) => Promise<void>;
  onEnsureClientExists: (clientName: string) => Promise<ClientRecord>;
}

const ROLE_LABELS: Record<AccessRole, string> = {
  admin: 'Administrador',
  editor: 'Edición (captura y hojas)',
  viewer: 'Solo lectura',
};

const AUTH_MODE_LABELS: Record<AccessAuthMode, string> = {
  any: 'Google o Correo',
  google: 'Cuenta Google',
  email_password: 'Correo y contraseña',
};

export function AccessControlView({
  adminEmail,
  grants,
  clients,
  isLoading,
  sheetsToken,
  onConnectGoogleSheets,
  onTokenExpired,
  onUpsertGrant,
  onToggleActive,
  onDeleteGrant,
  onEnsureClientExists,
}: AccessControlViewProps) {
  const [showForm, setShowForm] = useState(false);
  const [editingGrant, setEditingGrant] = useState<AccessGrant | null>(null);
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [scope, setScope] = useState<AccessScope>('client');
  const [clientId, setClientId] = useState('');
  const [role, setRole] = useState<AccessRole>('editor');
  const [authMode, setAuthMode] = useState<AccessAuthMode>('any');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Google Sheets access import panel
  const [showImportPanel, setShowImportPanel] = useState(false);
  const [sheetUrl, setSheetUrl] = useState('');
  const [sheetMeta, setSheetMeta] = useState<{
    spreadsheetId: string;
    title: string;
    tabs: SheetTabInfo[];
  } | null>(null);
  const [selectedTab, setSelectedTab] = useState('');
  const [importPreview, setImportPreview] = useState<ReadAccessSheetResult | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importStatus, setImportStatus] = useState<string | null>(null);

  const activeCount = useMemo(() => grants.filter((g) => g.active).length, [grants]);

  const filteredGrants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return grants;
    return grants.filter(
      (g) =>
        g.emailLower.includes(q) ||
        g.displayName.toLowerCase().includes(q) ||
        g.clientName.toLowerCase().includes(q)
    );
  }, [grants, searchQuery]);

  const openNewForm = () => {
    setEditingGrant(null);
    setEmail('');
    setDisplayName('');
    setScope(clients.length > 0 ? 'client' : 'all');
    setClientId(clients[0]?.id ?? '');
    setRole('editor');
    setAuthMode('any');
    setNotes('');
    setShowForm(true);
  };

  const openEditForm = (g: AccessGrant) => {
    setEditingGrant(g);
    setEmail(g.emailLower);
    setDisplayName(g.displayName);
    setScope(g.scope);
    setClientId(g.scope === 'client' ? g.clientId : clients[0]?.id ?? '');
    setRole(g.role);
    setAuthMode(g.authMode);
    setNotes(g.notes ?? '');
    setShowForm(true);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) return;
    if (scope === 'client' && !clientId) return;

    const matchedClient = clients.find((c) => c.id === clientId);
    setSaving(true);
    try {
      await onUpsertGrant({
        id: editingGrant?.id,
        email: cleanEmail,
        displayName: displayName.trim() || cleanEmail.split('@')[0],
        role,
        scope,
        clientId: scope === 'all' ? 'ALL' : clientId,
        clientName: scope === 'all' ? 'Todos' : matchedClient?.name || 'Cliente',
        authMode,
        active: editingGrant ? editingGrant.active : true,
        notes: notes.trim(),
      });
      setShowForm(false);
      setEditingGrant(null);
    } finally {
      setSaving(false);
    }
  };

  const handleFetchAccessSheet = async () => {
    if (!sheetsToken) return;
    const id = extractSpreadsheetId(sheetUrl);
    if (!id) {
      setImportError('Pega un enlace válido de Google Sheets (https://docs.google.com/spreadsheets/d/...).');
      return;
    }
    setImportBusy(true);
    setImportError(null);
    setImportStatus(null);
    setImportPreview(null);
    try {
      const meta = await fetchSpreadsheetMetadata(sheetsToken, id);
      setSheetMeta({
        spreadsheetId: meta.spreadsheetId,
        title: meta.title,
        tabs: meta.sheets,
      });
      const firstTab = meta.sheets[0]?.title ?? '';
      setSelectedTab(firstTab);
      if (firstTab) {
        const res = await readAccessGrantsFromSheet(sheetsToken, meta.spreadsheetId, firstTab);
        setImportPreview(res);
      }
    } catch (err) {
      if (err instanceof SheetsAuthExpiredError) {
        onTokenExpired();
        setImportError(err.message);
      } else {
        setImportError(err instanceof Error ? err.message : 'No se pudo leer la hoja de accesos.');
      }
    } finally {
      setImportBusy(false);
    }
  };

  const handleReloadTab = async (tabTitle: string) => {
    setSelectedTab(tabTitle);
    if (!sheetsToken || !sheetMeta) return;
    setImportBusy(true);
    setImportError(null);
    try {
      const res = await readAccessGrantsFromSheet(sheetsToken, sheetMeta.spreadsheetId, tabTitle);
      setImportPreview(res);
    } catch (err) {
      if (err instanceof SheetsAuthExpiredError) {
        onTokenExpired();
      }
      setImportError(err instanceof Error ? err.message : 'Error al leer la pestaña.');
    } finally {
      setImportBusy(false);
    }
  };

  const handleApplySheetImport = async () => {
    if (!importPreview || importPreview.rows.length === 0) return;
    setImportBusy(true);
    setImportError(null);
    try {
      const clientCache = new Map(clients.map((c) => [c.name.trim().toUpperCase(), c]));
      let imported = 0;

      for (const row of importPreview.rows) {
        if (row.emailLower === adminEmail.toLowerCase()) continue;

        let targetScope: AccessScope = 'all';
        let targetClientId = 'ALL';
        let targetClientName = 'Todos';

        if (row.clientLabel !== 'Todos') {
          targetScope = 'client';
          const key = row.clientLabel.trim().toUpperCase();
          let matched = clientCache.get(key);
          if (!matched) {
            matched = await onEnsureClientExists(row.clientLabel);
            clientCache.set(key, matched);
          }
          targetClientId = matched.id;
          targetClientName = matched.name;
        }

        await onUpsertGrant({
          email: row.emailLower,
          displayName: row.displayName,
          role: row.role === 'admin' ? 'editor' : row.role,
          scope: targetScope,
          clientId: targetClientId,
          clientName: targetClientName,
          authMode: row.authMode,
          active: true,
          notes: `Importado de ${sheetMeta?.title ?? 'Google Sheets'}`,
        });
        imported += 1;
      }

      setImportStatus(`Listo: se sincronizaron ${imported} usuarios desde "${sheetMeta?.title}".`);
      setImportPreview(null);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Error al guardar los usuarios importados.');
    } finally {
      setImportBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-[#51605A] font-medium flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#1F6F4A]" />
            Control exclusivo del propietario · {adminEmail}
          </p>
          <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#14211D] mt-1">
            Accesos y usuarios
          </h1>
          <p className="text-xs text-[#76847E] mt-1">
            Autoriza quién entra a AviControl, qué cliente puede ver y si puede editar o solo consultar.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowImportPanel((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#14211D] bg-white border border-[#DFE3DD] hover:bg-[#F0F2EE] rounded-lg transition-colors cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#1F6F4A]" />
            Importar desde Google Sheets
          </button>
          <button
            type="button"
            onClick={openNewForm}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1F6F4A] hover:bg-[#185A3B] rounded-lg transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Nuevo usuario
          </button>
        </div>
      </div>

      {/* Summary KPIs Strip */}
      <div className="bg-white border border-[#DFE3DD] rounded-xl grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#ECEFE9]">
        <div className="p-4">
          <p className="text-xs text-[#51605A]">Usuarios autorizados</p>
          <p className="text-2xl font-mono font-semibold text-[#14211D] tabular-nums mt-1">
            {grants.length}
          </p>
          <p className="text-[11px] text-[#76847E] mt-0.5">
            {activeCount} activos · {grants.length - activeCount} pausados
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-[#51605A]">Clientes configurados</p>
          <p className="text-2xl font-mono font-semibold text-[#14211D] tabular-nums mt-1">
            {clients.length}
          </p>
          <p className="text-[11px] text-[#76847E] mt-0.5">
            Cada usuario ve solo su cliente o Todos
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-[#51605A]">Seguridad de contraseñas</p>
          <p className="text-sm font-semibold text-[#1F6F4A] mt-1.5 flex items-center gap-1.5">
            <UserCheck className="w-4 h-4 shrink-0" />
            Cifrada por usuario (Firebase Auth)
          </p>
          <p className="text-[11px] text-[#76847E] mt-0.5">
            Sin claves visibles en hojas de cálculo
          </p>
        </div>
      </div>

      {/* Import from Google Sheets Panel */}
      {showImportPanel && (
        <div className="bg-white border border-[#DFE3DD] rounded-xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#14211D]">
                Importar lista de accesos desde Google Sheets
              </h2>
              <p className="text-xs text-[#51605A] mt-0.5">
                Compatible con tablas con columnas <strong className="text-[#14211D]">Usuario (correo)</strong>,{' '}
                <strong className="text-[#14211D]">Nombre</strong>, <strong className="text-[#14211D]">Cliente</strong> (o "Todos") y opcionalmente{' '}
                <strong className="text-[#14211D]">Rol</strong> (Edición / Solo lectura).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowImportPanel(false)}
              className="text-xs text-[#51605A] hover:text-[#14211D] cursor-pointer"
            >
              Cerrar
            </button>
          </div>

          {importError && (
            <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] rounded-lg px-3.5 py-2.5 text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#DC2626]" />
              <span>{importError}</span>
            </div>
          )}

          {importStatus && (
            <div className="bg-[#EAF3EE] border border-[#C6DFD0] text-[#14211D] rounded-lg px-3.5 py-2.5 text-xs flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#1F6F4A]" />
              <span>{importStatus}</span>
            </div>
          )}

          {!sheetsToken ? (
            <div className="bg-[#F8FAF7] border border-[#DFE3DD] rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
              <p className="text-xs text-[#51605A]">
                Conecta tu sesión de Google Sheets para leer tu hoja de control de accesos.
              </p>
              <GoogleSignInButton
                label="Conectar Google Sheets"
                onClick={() => void onConnectGoogleSheets()}
              />
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Link2 className="w-3.5 h-3.5 text-[#76847E] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={sheetUrl}
                    onChange={(e) => setSheetUrl(e.target.value)}
                    placeholder="Pega el enlace de tu hoja de Control de Acceso..."
                    className="w-full pl-8 pr-3 py-2 text-xs bg-[#F6F7F5] border border-[#DFE3DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void handleFetchAccessSheet()}
                  disabled={importBusy || !sheetUrl.trim()}
                  className="px-4 py-2 text-xs font-medium text-white bg-[#1F6F4A] hover:bg-[#185A3B] rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  {importBusy ? 'Leyendo...' : 'Leer lista'}
                </button>
              </div>

              {sheetMeta && (
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="text-[#51605A]">
                    Documento: <strong className="text-[#14211D]">{sheetMeta.title}</strong>
                  </span>
                  <select
                    value={selectedTab}
                    onChange={(e) => void handleReloadTab(e.target.value)}
                    className="bg-[#F6F7F5] border border-[#DFE3DD] rounded-lg px-2.5 py-1 text-xs"
                  >
                    {sheetMeta.tabs.map((t) => (
                      <option key={t.sheetId} value={t.title}>
                        {t.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {importPreview && (
                <div className="bg-[#F8FAF7] border border-[#C6DFD0] rounded-xl p-4 space-y-3 text-xs">
                  <div className="space-y-1">
                    <p className="font-semibold text-[#14211D]">
                      {importPreview.rows.length} usuarios listos para importar
                    </p>
                    <p className="text-[#51605A]">
                      Si algún cliente nombrado en la hoja aún no existe en AviControl, se creará automáticamente en Firestore.
                    </p>
                    {importPreview.ignoredPasswordColumn && (
                      <p className="text-[#C46A1C] font-medium">
                        Nota de seguridad: detectamos una columna "Contraseña" en la hoja y se omitirá automáticamente. Cada usuario definirá su clave privada al activar su correo por primera vez.
                      </p>
                    )}
                  </div>

                  {importPreview.rows.length > 0 && (
                    <div className="max-h-44 overflow-y-auto border border-[#DFE3DD] rounded-lg bg-white divide-y divide-[#ECEFE9]">
                      {importPreview.rows.slice(0, 20).map((r) => (
                        <div key={r.emailLower} className="px-3 py-1.5 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-medium text-[#14211D]">{r.displayName}</span>{' '}
                            <span className="text-[#76847E] font-mono">({r.emailLower})</span>
                          </div>
                          <span className="text-[#1F6F4A] font-medium shrink-0">
                            {r.clientLabel} · {ROLE_LABELS[r.role]}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setImportPreview(null)}
                      className="px-3 py-1.5 text-xs text-[#51605A] hover:text-[#14211D] cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleApplySheetImport()}
                      disabled={importBusy || importPreview.rows.length === 0}
                      className="px-4 py-1.5 text-xs font-medium text-white bg-[#1F6F4A] hover:bg-[#185A3B] rounded-lg disabled:opacity-50 cursor-pointer"
                    >
                      {importBusy ? 'Importando...' : `Importar ${importPreview.rows.length} usuarios`}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Add / Edit Grant Form */}
      {showForm && (
        <form onSubmit={handleSubmitForm} className="bg-white border border-[#DFE3DD] rounded-xl p-5 space-y-4">
          <h2 className="text-base font-semibold text-[#14211D]">
            {editingGrant ? `Editar acceso · ${editingGrant.displayName}` : 'Autorizar nuevo usuario'}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label htmlFor="grant-email" className="block text-xs font-medium text-[#51605A] mb-1">
                Correo electrónico (Gmail o corporativo)
              </label>
              <input
                id="grant-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="usuario@empresa.com"
                className="w-full px-3 py-2 text-sm bg-[#F6F7F5] border border-[#DFE3DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30"
              />
            </div>

            <div>
              <label htmlFor="grant-name" className="block text-xs font-medium text-[#51605A] mb-1">
                Nombre completo
              </label>
              <input
                id="grant-name"
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Ej. Cecilia Delgadillo"
                className="w-full px-3 py-2 text-sm bg-[#F6F7F5] border border-[#DFE3DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30"
              />
            </div>

            <div>
              <label htmlFor="grant-scope" className="block text-xs font-medium text-[#51605A] mb-1">
                Acceso a clientes
              </label>
              <select
                id="grant-scope"
                value={scope === 'all' ? 'ALL' : clientId}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === 'ALL') {
                    setScope('all');
                    setClientId('ALL');
                  } else {
                    setScope('client');
                    setClientId(val);
                  }
                }}
                className="w-full px-3 py-2 text-sm bg-[#F6F7F5] border border-[#DFE3DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30"
              >
                <option value="ALL">Todos los clientes</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="grant-role" className="block text-xs font-medium text-[#51605A] mb-1">
                Permisos en la app
              </label>
              <select
                id="grant-role"
                value={role}
                onChange={(e) => setRole(e.target.value as AccessRole)}
                className="w-full px-3 py-2 text-sm bg-[#F6F7F5] border border-[#DFE3DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30"
              >
                <option value="editor">Edición (registrar semanas, lotes y hojas)</option>
                <option value="viewer">Solo lectura (consulta de gráficas y tablas)</option>
              </select>
            </div>

            <div>
              <label htmlFor="grant-auth-mode" className="block text-xs font-medium text-[#51605A] mb-1">
                Método de entrada esperado
              </label>
              <select
                id="grant-auth-mode"
                value={authMode}
                onChange={(e) => setAuthMode(e.target.value as AccessAuthMode)}
                className="w-full px-3 py-2 text-sm bg-[#F6F7F5] border border-[#DFE3DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30"
              >
                <option value="any">Google o Correo + contraseña</option>
                <option value="email_password">Correo corporativo (sin Google)</option>
                <option value="google">Cuenta Google (Gmail / Workspace)</option>
              </select>
            </div>

            <div>
              <label htmlFor="grant-notes" className="block text-xs font-medium text-[#51605A] mb-1">
                Nota interna (opcional)
              </label>
              <input
                id="grant-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ej. Técnico de campo"
                className="w-full px-3 py-2 text-sm bg-[#F6F7F5] border border-[#DFE3DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30"
              />
            </div>
          </div>

          {scope === 'client' && clients.length === 0 && (
            <p className="text-xs text-[#C46A1C]">
              Crea primero al menos un cliente en "Clientes y granjas" o selecciona "Todos los clientes".
            </p>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                setEditingGrant(null);
              }}
              className="px-4 py-2 text-xs font-medium text-[#51605A] hover:text-[#14211D] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || (scope === 'client' && !clientId)}
              className="px-4 py-2 text-xs font-medium text-white bg-[#1F6F4A] hover:bg-[#185A3B] rounded-lg disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Guardando...' : editingGrant ? 'Guardar cambios' : 'Autorizar usuario'}
            </button>
          </div>
        </form>
      )}

      {/* Search & Grants Table */}
      <div className="bg-white border border-[#DFE3DD] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#ECEFE9] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#14211D]">
            <Users className="w-4 h-4 text-[#1F6F4A]" />
            <span>Lista de accesos autorizados</span>
          </div>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar correo, nombre o cliente..."
            className="px-3 py-1.5 text-xs bg-[#F6F7F5] border border-[#DFE3DD] rounded-lg w-64 focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30"
          />
        </div>

        {isLoading ? (
          <div className="p-8 text-xs text-[#51605A]">Cargando accesos...</div>
        ) : filteredGrants.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <p className="text-sm font-medium text-[#14211D]">
              {grants.length === 0
                ? 'Aún no has agregado usuarios externos'
                : 'No hay usuarios que coincidan con tu búsqueda'}
            </p>
            <p className="text-xs text-[#76847E] max-w-md mx-auto">
              Haz clic en "Nuevo usuario" o en "Importar desde Google Sheets" para dar acceso controlado a técnicos o clientes con o sin cuenta Google.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-[#F6F7F5] border-b border-[#DFE3DD] text-[#51605A]">
                  <th className="text-left font-semibold px-4 py-2.5">Usuario</th>
                  <th className="text-left font-medium px-3 py-2.5">Cliente asignado</th>
                  <th className="text-left font-medium px-3 py-2.5">Permiso</th>
                  <th className="text-left font-medium px-3 py-2.5">Método</th>
                  <th className="text-left font-medium px-3 py-2.5">Estado</th>
                  <th className="text-right font-medium px-4 py-2.5">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEFE9]">
                {filteredGrants.map((g) => (
                  <tr key={g.id} className="hover:bg-[#F8FAF7] transition-colors">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#14211D]">{g.displayName}</p>
                      <p className="text-[11px] font-mono text-[#51605A]">{g.emailLower}</p>
                    </td>
                    <td className="px-3 py-3 text-[#14211D] font-medium">
                      {g.scope === 'all' ? 'Todos los clientes' : g.clientName}
                    </td>
                    <td className="px-3 py-3 text-[#51605A]">{ROLE_LABELS[g.role]}</td>
                    <td className="px-3 py-3 text-[#51605A]">{AUTH_MODE_LABELS[g.authMode]}</td>
                    <td className="px-3 py-3">
                      <button
                        type="button"
                        onClick={() => void onToggleActive(g.id, !g.active)}
                        className={`inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer ${
                          g.active ? 'text-[#16A34A]' : 'text-[#C46A1C]'
                        }`}
                        title={g.active ? 'Clic para pausar acceso al instante' : 'Clic para reactivar acceso'}
                      >
                        {g.active ? (
                          <>
                            <PlayCircle className="w-3.5 h-3.5" />
                            Activo
                          </>
                        ) : (
                          <>
                            <PauseCircle className="w-3.5 h-3.5" />
                            Pausado
                          </>
                        )}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {confirmDeleteId === g.id ? (
                        <span className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              await onDeleteGrant(g.id);
                              setConfirmDeleteId(null);
                            }}
                            className="font-semibold text-[#DC2626] hover:underline cursor-pointer"
                          >
                            Confirmar
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="text-[#51605A] hover:underline cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditForm(g)}
                            className="p-1.5 text-[#51605A] hover:text-[#14211D] hover:bg-[#F0F2EE] rounded-md cursor-pointer"
                            aria-label={`Editar ${g.displayName}`}
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(g.id)}
                            className="p-1.5 text-[#51605A] hover:text-[#DC2626] hover:bg-[#FEF2F2] rounded-md cursor-pointer"
                            aria-label={`Eliminar ${g.displayName}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Operational Guide Card */}
      <section className="bg-[#F8FAF7] border border-[#DFE3DD] rounded-xl p-5 space-y-2.5 text-xs text-[#51605A]">
        <h2 className="text-sm font-semibold text-[#14211D]">
          Flujo recomendado para prestar la app sin perder el control
        </h2>
        <ol className="list-decimal pl-5 space-y-1.5 leading-relaxed">
          <li>
            <strong className="text-[#14211D]">Alta de cliente y granja:</strong> crea primero la empresa del cliente en <em>Clientes y granjas</em>.
          </li>
          <li>
            <strong className="text-[#14211D]">Autorización aquí:</strong> agrega su correo (Gmail o corporativo como <span className="font-mono">@adm.com</span>), elige su cliente y define si entra como <em>Edición</em> o <em>Solo lectura</em>.
          </li>
          <li>
            <strong className="text-[#14211D]">Primer ingreso del cliente:</strong> si usa Google entra directo; si no tiene Google usa <em>Activar acceso (1ª vez)</em> con su correo, crea su propia contraseña privada y confirma el enlace de verificación en su correo.
          </li>
          <li>
            <strong className="text-[#14211D]">Hojas separadas y revocación inmediata:</strong> cada lote puede tener su propia hoja en Google Sheets desde el botón <em>Google Sheets</em>. Si dejas de trabajar con un usuario, cambia su estado a <strong>Pausado</strong> y perderá acceso al instante.
          </li>
        </ol>
      </section>
    </div>
  );
}
