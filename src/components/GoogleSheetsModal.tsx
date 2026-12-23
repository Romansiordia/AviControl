import { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  FilePlus2,
  FileSpreadsheet,
  Link2,
  RefreshCw,
  Unlink,
  UploadCloud,
  X,
} from 'lucide-react';
import { ComputedWeeklyRecord, Flock, WeeklyRecord } from '../types/farm';
import {
  FlockSheetLink,
  ReadSheetResult,
  SheetsAuthExpiredError,
  SheetTabInfo,
  createFlockSpreadsheet,
  extractSpreadsheetId,
  fetchSpreadsheetMetadata,
  formatSyncTimestamp,
  readWeeklyRecordsFromSheet,
  summarizeComputedForPreview,
  writeFlockRecordsToSheet,
} from '../services/googleSheetsService';
import { GoogleSignInButton } from './GoogleSignInButton';

interface GoogleSheetsModalProps {
  isOpen: boolean;
  user: User | null;
  accessToken: string | null;
  canEdit?: boolean;
  flock: Flock;
  computedRecords: ComputedWeeklyRecord[];
  linkedSheet: FlockSheetLink | null;
  clientSheet?: {
    spreadsheetId: string;
    spreadsheetTitle: string;
    spreadsheetUrl: string;
  } | null;
  isInheritedFromClient?: boolean;
  hasPendingChanges?: boolean;
  onClose: () => void;
  onConnectGoogleSheets: () => Promise<boolean>;
  onTokenExpired: () => void;
  onUpdateLink: (link: FlockSheetLink | null) => void;
  onMarkSynced: () => void;
  onApplyImportedRecords: (records: WeeklyRecord[], summary: string) => void;
}

export function GoogleSheetsModal({
  isOpen,
  user,
  accessToken,
  canEdit = true,
  flock,
  computedRecords,
  linkedSheet,
  clientSheet = null,
  isInheritedFromClient = false,
  hasPendingChanges = false,
  onClose,
  onConnectGoogleSheets,
  onTokenExpired,
  onUpdateLink,
  onMarkSynced,
  onApplyImportedRecords,
}: GoogleSheetsModalProps) {
  const [urlInput, setUrlInput] = useState('');
  const [tabs, setTabs] = useState<SheetTabInfo[]>([]);
  const [selectedTab, setSelectedTab] = useState('');
  const [isConnectingAuth, setIsConnectingAuth] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [busyAction, setBusyAction] = useState<'connect' | 'create' | 'read' | 'write' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [previewImport, setPreviewImport] = useState<ReadSheetResult | null>(null);
  const [confirmWriteOpen, setConfirmWriteOpen] = useState(false);
  const [showCustomOverride, setShowCustomOverride] = useState(false);

  // Sync local state when modal opens or linkedSheet changes
  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setPreviewImport(null);
    setConfirmWriteOpen(false);
    setShowCustomOverride(false);
    if (linkedSheet) {
      setUrlInput(linkedSheet.spreadsheetUrl);
      setSelectedTab(linkedSheet.sheetTitle);
    } else {
      setUrlInput('');
      setSelectedTab('');
      setTabs([]);
    }
  }, [isOpen, flock.id, linkedSheet]);

  // Fetch real tab names whenever modal is open with a linkedSheet and valid token
  useEffect(() => {
    if (!isOpen || !accessToken || !linkedSheet?.spreadsheetId) return;
    let cancelled = false;
    (async () => {
      try {
        const meta = await fetchSpreadsheetMetadata(accessToken, linkedSheet.spreadsheetId);
        if (cancelled) return;
        setTabs(meta.sheets);
        // When inherited from client, keep the flock's dedicated tab name even if not created yet
        if (
          !isInheritedFromClient &&
          meta.sheets.length > 0 &&
          !meta.sheets.some((s) => s.title === linkedSheet.sheetTitle)
        ) {
          const firstTab = meta.sheets[0].title;
          setSelectedTab(firstTab);
          onUpdateLink({
            ...linkedSheet,
            spreadsheetTitle: meta.title,
            spreadsheetUrl: meta.spreadsheetUrl,
            sheetTitle: firstTab,
          });
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof SheetsAuthExpiredError) {
          onTokenExpired();
          setErrorMsg(err.message);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen, accessToken, linkedSheet?.spreadsheetId, isInheritedFromClient]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleAuthClick = async () => {
    setIsConnectingAuth(true);
    setErrorMsg(null);
    try {
      const ok = await onConnectGoogleSheets();
      if (!ok) {
        setErrorMsg(
          'No se obtuvo permiso para Google Sheets. Verifica que aceptaste la casilla de Google Sheets y que las ventanas emergentes estén permitidas.'
        );
      }
    } catch {
      setErrorMsg(
        'No se pudo completar el permiso con Google Sheets. Verifica que las ventanas emergentes estén permitidas.'
      );
    } finally {
      setIsConnectingAuth(false);
    }
  };

  const handleApiError = (err: unknown) => {
    if (err instanceof SheetsAuthExpiredError) {
      onTokenExpired();
      setErrorMsg(err.message);
      return;
    }
    setErrorMsg(
      err instanceof Error ? err.message : 'Ocurrió un error al comunicarse con Google Sheets.'
    );
  };

  const handleConnectSheetByUrl = async () => {
    if (!accessToken) return;
    const id = extractSpreadsheetId(urlInput);
    if (!id) {
      setErrorMsg(
        'Pega un enlace válido de Google Sheets (ej. https://docs.google.com/spreadsheets/d/...) o el ID del documento.'
      );
      return;
    }

    setIsBusy(true);
    setBusyAction('connect');
    setErrorMsg(null);
    setStatusMsg(null);
    setPreviewImport(null);
    setConfirmWriteOpen(false);
    try {
      const meta = await fetchSpreadsheetMetadata(accessToken, id);
      setTabs(meta.sheets);
      const firstTab = meta.sheets[0]?.title ?? '';
      if (!firstTab) {
        setErrorMsg('La hoja de cálculo no contiene pestañas visibles.');
        return;
      }
      setSelectedTab(firstTab);
      onUpdateLink({
        spreadsheetId: meta.spreadsheetId,
        spreadsheetTitle: meta.title,
        spreadsheetUrl: meta.spreadsheetUrl,
        sheetTitle: firstTab,
      });
      setShowCustomOverride(false);
      setStatusMsg(`Hoja "${meta.title}" conectada. Selecciona la pestaña que deseas sincronizar.`);
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsBusy(false);
      setBusyAction(null);
    }
  };

  const handleCreateNewSheet = async () => {
    if (!accessToken) return;
    setIsBusy(true);
    setBusyAction('create');
    setErrorMsg(null);
    setStatusMsg(null);
    setPreviewImport(null);
    setConfirmWriteOpen(false);
    try {
      const newLink = await createFlockSpreadsheet(accessToken, flock, computedRecords);
      onUpdateLink(newLink);
      onMarkSynced();
      setShowCustomOverride(false);
      setUrlInput(newLink.spreadsheetUrl);
      setSelectedTab(newLink.sheetTitle);
      setTabs([
        { sheetId: 0, title: 'Registro Semanal', rowCount: 1000 },
        { sheetId: 1, title: 'Resumen Lote', rowCount: 100 },
      ]);
      setStatusMsg(
        `Se creó "${newLink.spreadsheetTitle}" en tu cuenta de Google con ${computedRecords.length} semanas cargadas.`
      );
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsBusy(false);
      setBusyAction(null);
    }
  };

  const handleReadFromSheet = async () => {
    if (!accessToken || !linkedSheet || !selectedTab) return;
    setIsBusy(true);
    setBusyAction('read');
    setErrorMsg(null);
    setStatusMsg(null);
    setConfirmWriteOpen(false);
    try {
      const result = await readWeeklyRecordsFromSheet(
        accessToken,
        linkedSheet.spreadsheetId,
        selectedTab,
        flock.records
      );
      if (result.importedCount === 0) {
        setPreviewImport(null);
        setErrorMsg(
          `No se encontraron filas con número de semana válido en la pestaña "${selectedTab}".`
        );
      } else {
        setPreviewImport(result);
      }
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsBusy(false);
      setBusyAction(null);
    }
  };

  const handleConfirmApplyImport = () => {
    if (!previewImport || !linkedSheet) return;
    onApplyImportedRecords(
      previewImport.records,
      `${previewImport.importedCount} semanas cargadas desde "${linkedSheet.spreadsheetTitle} / ${selectedTab}".`
    );
    onUpdateLink({
      ...linkedSheet,
      sheetTitle: selectedTab,
      lastSyncedAt: new Date().toISOString(),
    });
    onMarkSynced();
    setStatusMsg(
      `Se actualizaron ${previewImport.importedCount} semanas en AviControl desde la pestaña "${selectedTab}".`
    );
    setPreviewImport(null);
  };

  const handleConfirmWriteToSheet = async () => {
    if (!accessToken || !linkedSheet || !selectedTab) return;
    setIsBusy(true);
    setBusyAction('write');
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await writeFlockRecordsToSheet(
        accessToken,
        linkedSheet.spreadsheetId,
        selectedTab,
        flock,
        computedRecords
      );
      onUpdateLink({
        ...linkedSheet,
        sheetTitle: selectedTab,
        lastSyncedAt: res.syncedAt,
      });
      onMarkSynced();
      setConfirmWriteOpen(false);
      setStatusMsg(
        `Listo: se guardaron ${res.updatedRows} semanas en "${linkedSheet.spreadsheetTitle} / ${selectedTab}".`
      );
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsBusy(false);
      setBusyAction(null);
    }
  };

  const handleTabChange = (nextTab: string) => {
    setSelectedTab(nextTab);
    setPreviewImport(null);
    setConfirmWriteOpen(false);
    if (linkedSheet) {
      onUpdateLink({ ...linkedSheet, sheetTitle: nextTab });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#14211D]/45 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="bg-white border border-[#DFE3DD] rounded-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#ECEFE9] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#EAF3EE] text-[#1F6F4A] flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs text-[#51605A] truncate">
                {flock.company} · {flock.name} · {flock.lineage}
              </p>
              <h2 className="text-base font-semibold text-[#14211D]">
                Enlace con Google Sheets
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar enlace con Google Sheets"
            className="p-2 rounded-lg text-[#51605A] hover:text-[#14211D] hover:bg-[#F6F7F5] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto">
          {errorMsg && (
            <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] rounded-xl px-4 py-3 text-xs flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#DC2626]" />
              <span>{errorMsg}</span>
            </div>
          )}

          {statusMsg && (
            <div className="bg-[#EAF3EE] border border-[#C6DFD0] text-[#14211D] rounded-xl px-4 py-3 text-xs flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#1F6F4A]" />
              <span>{statusMsg}</span>
            </div>
          )}

          {!accessToken ? (
            /* Signed-out / No active Google Sheets token in memory */
            <div className="bg-[#F8FAF7] border border-[#DFE3DD] rounded-xl p-6 text-center space-y-4">
              <div className="w-11 h-11 rounded-xl bg-[#EAF3EE] text-[#1F6F4A] flex items-center justify-center mx-auto">
                <FileSpreadsheet className="w-5 h-5" />
              </div>
              <div className="max-w-md mx-auto space-y-1.5">
                <h3 className="text-base font-semibold text-[#14211D]">
                  {user
                    ? 'Habilita el acceso a Google Sheets'
                    : 'Conecta tu cuenta de Google'}
                </h3>
                <p className="text-xs text-[#51605A] leading-relaxed">
                  {user
                    ? `Has iniciado sesión como ${user.email || user.displayName}. Por seguridad, autoriza esta pestaña con Google para leer o guardar registros en tus hojas de cálculo de Google Sheets.`
                    : 'Inicia sesión con tu cuenta de Google para cargar semanas directamente desde Google Sheets, crear una hoja nueva para este lote o guardar los avances registrados.'}
                </p>
              </div>
              <div className="flex justify-center pt-1">
                <GoogleSignInButton
                  label="Conectar con Google Sheets"
                  loading={isConnectingAuth}
                  onClick={handleAuthClick}
                />
              </div>
            </div>
          ) : (
            <>
              {/* Account Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-[#F8FAF7] border border-[#ECEFE9] rounded-xl text-xs">
                <div className="text-[#51605A]">
                  Cuenta conectada:{' '}
                  <strong className="text-[#14211D] font-medium">
                    {user?.email || user?.displayName || 'Google'}
                  </strong>
                </div>
                <button
                  type="button"
                  onClick={handleAuthClick}
                  disabled={isConnectingAuth}
                  className="inline-flex items-center gap-1 text-[#1F6F4A] font-medium hover:underline cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  Cambiar cuenta
                </button>
              </div>

              {/* Linked Sheet Card OR Connect / Create Options */}
              {linkedSheet && !showCustomOverride ? (
                <div className="border border-[#DFE3DD] rounded-xl p-4 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-[#1F6F4A]">
                        {isInheritedFromClient
                          ? `Hoja del cliente (${flock.company})`
                          : `Hoja exclusiva de ${flock.name}`}
                      </p>
                      <h3 className="text-sm font-semibold text-[#14211D] truncate mt-0.5">
                        {linkedSheet.spreadsheetTitle}
                      </h3>
                      <p className="text-xs font-medium mt-1 flex items-center gap-1.5">
                        {hasPendingChanges ? (
                          <span className="text-[#C46A1C]">
                            Cambios pendientes por guardar en Google Sheets
                          </span>
                        ) : linkedSheet.lastSyncedAt ? (
                          <span className="text-[#16A34A]">
                            ✓ Ya guardado en Google Sheets ({formatSyncTimestamp(linkedSheet.lastSyncedAt)})
                          </span>
                        ) : (
                          <span className="text-[#76847E]">
                            Sin sincronizar aún con esta hoja
                          </span>
                        )}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <a
                        href={linkedSheet.spreadsheetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#14211D] bg-[#F6F7F5] border border-[#DFE3DD] hover:bg-[#ECEFE9] rounded-lg transition-colors whitespace-nowrap"
                      >
                        Abrir hoja
                        <ExternalLink className="w-3.5 h-3.5 text-[#51605A]" />
                      </a>
                      {isInheritedFromClient ? (
                        <button
                          type="button"
                          onClick={() => {
                            setUrlInput('');
                            setShowCustomOverride(true);
                          }}
                          title="Usar una hoja diferente solo para este lote"
                          className="px-2.5 py-1.5 rounded-lg border border-[#DFE3DD] text-[11px] font-medium text-[#51605A] hover:text-[#14211D] hover:bg-[#F6F7F5] transition-colors cursor-pointer"
                        >
                          Cambiar hoja
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateLink(null);
                            setTabs([]);
                            setPreviewImport(null);
                            setConfirmWriteOpen(false);
                          }}
                          title={
                            clientSheet
                              ? 'Volver a usar la hoja del cliente'
                              : 'Desvincular hoja de este lote'
                          }
                          className="p-1.5 rounded-lg border border-[#DFE3DD] text-[#51605A] hover:text-[#DC2626] hover:bg-[#FEF2F2] transition-colors cursor-pointer"
                        >
                          <Unlink className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Sheet Tab Selector */}
                  <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#ECEFE9] text-xs">
                    <label htmlFor="sheets-tab-select" className="text-[#51605A] font-medium">
                      Pestaña de trabajo:
                    </label>
                    <select
                      id="sheets-tab-select"
                      value={selectedTab}
                      onChange={(e) => handleTabChange(e.target.value)}
                      disabled={isBusy}
                      className="bg-[#F6F7F5] border border-[#DFE3DD] rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#14211D] focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30"
                    >
                      {selectedTab && !tabs.some((t) => t.title === selectedTab) && (
                        <option value={selectedTab}>
                          {selectedTab} (se creará automáticamente)
                        </option>
                      )}
                      {tabs.map((t) => (
                        <option key={t.sheetId} value={t.title}>
                          {t.title}
                        </option>
                      ))}
                      {!selectedTab && tabs.length === 0 && (
                        <option value="">Cargando pestañas...</option>
                      )}
                    </select>
                  </div>

                  {/* Bi-directional Actions */}
                  <div className={`grid grid-cols-1 ${canEdit ? 'sm:grid-cols-2' : ''} gap-3 pt-1`}>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={handleReadFromSheet}
                        disabled={isBusy || !selectedTab}
                        className="flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-[#14211D] bg-[#F6F7F5] border border-[#DFE3DD] hover:bg-[#ECEFE9] rounded-xl transition-colors disabled:opacity-60 cursor-pointer"
                      >
                        <Download className="w-4 h-4 text-[#2C6B74]" />
                        {busyAction === 'read' ? 'Leyendo hoja...' : 'Cargar datos desde la hoja'}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setPreviewImport(null);
                        setConfirmWriteOpen(true);
                      }}
                      disabled={isBusy || !selectedTab}
                      className="flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-[#1F6F4A] hover:bg-[#185A3B] rounded-xl transition-colors disabled:opacity-60 cursor-pointer"
                    >
                      <UploadCloud className="w-4 h-4" />
                      {busyAction === 'write' ? 'Guardando...' : 'Guardar datos en Google Sheets'}
                    </button>
                  </div>

                  {/* Preview before applying Sheet rows to AviControl */}
                  {previewImport && (
                    <div className="bg-[#F8FAF7] border border-[#C6DFD0] rounded-xl p-4 space-y-3 text-xs">
                      <div>
                        <h4 className="font-semibold text-[#14211D]">
                          Vista previa de carga desde "{selectedTab}"
                        </h4>
                        <p className="text-[#51605A] mt-1">
                          Se encontraron <strong className="font-mono text-[#14211D]">{previewImport.importedCount}</strong> semanas válidas (de {previewImport.totalRowsRead} filas leídas).
                          {previewImport.matchedColumns.length > 0 && (
                            <> Columnas detectadas: {previewImport.matchedColumns.join(', ')}.</>
                          )}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setPreviewImport(null)}
                          className="px-3 py-1.5 rounded-lg border border-[#DFE3DD] bg-white text-[#51605A] hover:text-[#14211D] cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={handleConfirmApplyImport}
                          className="px-3.5 py-1.5 rounded-lg bg-[#2C6B74] hover:bg-[#23565E] text-white font-medium cursor-pointer"
                        >
                          Aplicar {previewImport.importedCount} semanas al lote
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Explicit Confirmation Dialog before modifying/overwriting Google Sheet */}
                  {confirmWriteOpen && (
                    <div className="bg-[#FEF7ED] border border-[#F3D7B6] rounded-xl p-4 space-y-3 text-xs">
                      <div className="flex items-start gap-2.5">
                        <AlertTriangle className="w-4 h-4 text-[#C46A1C] shrink-0 mt-0.5" />
                        <div>
                          <h4 className="font-semibold text-[#14211D]">
                            Confirmar actualización en Google Sheets
                          </h4>
                          <p className="text-[#51605A] mt-1 leading-relaxed">
                            Se actualizará la pestaña <strong className="text-[#14211D]">"{selectedTab}"</strong> del documento{' '}
                            <strong className="text-[#14211D]">"{linkedSheet.spreadsheetTitle}"</strong> reemplazando su contenido con{' '}
                            <strong className="font-mono text-[#14211D]">{computedRecords.length} filas semanales</strong> de{' '}
                            <strong className="text-[#14211D]">{flock.name}</strong> ({summarizeComputedForPreview(computedRecords)}).
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmWriteOpen(false)}
                          disabled={isBusy}
                          className="px-3 py-1.5 rounded-lg border border-[#DFE3DD] bg-white text-[#51605A] hover:text-[#14211D] cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={handleConfirmWriteToSheet}
                          disabled={isBusy}
                          className="px-3.5 py-1.5 rounded-lg bg-[#1F6F4A] hover:bg-[#185A3B] text-white font-medium disabled:opacity-60 cursor-pointer"
                        >
                          {busyAction === 'write'
                            ? 'Escribiendo en Google Sheets...'
                            : 'Confirmar y guardar en Google Sheets'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* Connect existing or Create new */
                <div className="space-y-4">
                  {showCustomOverride && linkedSheet && (
                    <div className="flex items-center justify-between bg-[#F8FAF7] border border-[#DFE3DD] rounded-xl px-4 py-2.5 text-xs">
                      <span className="text-[#51605A]">
                        Configurando hoja exclusiva para <strong>{flock.name}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowCustomOverride(false)}
                        className="font-medium text-[#1F6F4A] hover:underline cursor-pointer"
                      >
                        Volver a hoja del cliente
                      </button>
                    </div>
                  )}

                  {/* Option 1: Create new spreadsheet */}
                  <div className="border border-[#DFE3DD] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-[#14211D]">
                        Crear hoja separada en Google Sheets para este lote
                      </h3>
                      <p className="text-xs text-[#51605A] mt-0.5">
                        Genera un archivo independiente “AviControl · {flock.company} · {flock.name}” en tu Google Drive para que este cliente lleve sus propios registros.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleCreateNewSheet}
                      disabled={isBusy}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#1F6F4A] hover:bg-[#185A3B] rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
                    >
                      <FilePlus2 className="w-3.5 h-3.5" />
                      {busyAction === 'create' ? 'Creando hoja...' : 'Crear hoja nueva'}
                    </button>
                  </div>

                  {/* Option 2: Link an existing spreadsheet */}
                  <div className="border border-[#DFE3DD] rounded-xl p-4 space-y-3">
                    <div>
                      <h3 className="text-sm font-semibold text-[#14211D]">
                        O enlazar una hoja de Google Sheets existente
                      </h3>
                      <p className="text-xs text-[#51605A] mt-0.5">
                        Abre tu hoja en Google Sheets, copia el enlace del navegador y pégalo aquí.
                      </p>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <div className="relative flex-1">
                        <Link2 className="w-3.5 h-3.5 text-[#76847E] absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={urlInput}
                          onChange={(e) => setUrlInput(e.target.value)}
                          placeholder="https://docs.google.com/spreadsheets/d/..."
                          className="w-full pl-8 pr-3 py-2 text-xs bg-[#F6F7F5] border border-[#DFE3DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={handleConnectSheetByUrl}
                        disabled={isBusy || !urlInput.trim()}
                        className="px-4 py-2 text-xs font-medium text-[#14211D] bg-[#F0F2EE] hover:bg-[#E2E6DF] rounded-lg transition-colors whitespace-nowrap disabled:opacity-50 cursor-pointer"
                      >
                        {busyAction === 'connect' ? 'Conectando...' : 'Conectar hoja'}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
