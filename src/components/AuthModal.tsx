import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Mail,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  mapAuthErrorMessage,
  registerWithEmail,
  sendPasswordReset,
  signInWithEmail,
} from '../firebase';
import { GoogleSignInButton } from './GoogleSignInButton';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onGoogleSignIn: () => Promise<boolean>;
  onEmailAuthenticated: () => void;
}

type EmailMode = 'login' | 'activate' | 'reset';

export function AuthModal({
  isOpen,
  onClose,
  onGoogleSignIn,
  onEmailAuthenticated,
}: AuthModalProps) {
  const [emailMode, setEmailMode] = useState<EmailMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needsConsoleSetup, setNeedsConsoleSetup] = useState(false);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setNeedsConsoleSetup(false);
    setInfoMsg(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleGoogleClick = async () => {
    setBusy(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      await onGoogleSignIn();
      onClose();
    } catch (err) {
      const mapped = mapAuthErrorMessage(err);
      setErrorMsg(mapped.message);
    } finally {
      setBusy(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setNeedsConsoleSetup(false);
    setInfoMsg(null);

    if (!email.trim()) {
      setErrorMsg('Ingresa tu correo electrónico.');
      return;
    }

    setBusy(true);
    try {
      if (emailMode === 'reset') {
        await sendPasswordReset(email);
        setInfoMsg(
          `Enviamos un correo para restablecer tu contraseña a ${email.trim().toLowerCase()}. Revisa tu bandeja de entrada o spam.`
        );
        setEmailMode('login');
      } else if (emailMode === 'activate') {
        if (password.length < 6) {
          setErrorMsg('Elige una contraseña de al menos 6 caracteres.');
          setBusy(false);
          return;
        }
        await registerWithEmail(email, password, displayName);
        onEmailAuthenticated();
        onClose();
      } else {
        if (!password) {
          setErrorMsg('Ingresa tu contraseña.');
          setBusy(false);
          return;
        }
        await signInWithEmail(email, password);
        onEmailAuthenticated();
        onClose();
      }
    } catch (err) {
      const mapped = mapAuthErrorMessage(err);
      setErrorMsg(mapped.message);
      setNeedsConsoleSetup(Boolean(mapped.needsProviderSetup));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#14211D]/45 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white border border-[#DFE3DD] rounded-2xl w-full max-w-md overflow-hidden shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#ECEFE9] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#EAF3EE] text-[#1F6F4A] flex items-center justify-center">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#14211D]">
                Iniciar sesión en AviControl
              </h2>
              <p className="text-[11px] text-[#51605A]">
                Acceso con cuenta Google o cualquier correo autorizado
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana de acceso"
            className="p-1.5 rounded-lg text-[#51605A] hover:text-[#14211D] hover:bg-[#F6F7F5] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[85vh] overflow-y-auto">
          {errorMsg && (
            <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] rounded-xl px-3.5 py-2.5 text-xs space-y-1.5">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#DC2626]" />
                <span>{errorMsg}</span>
              </div>
              {needsConsoleSetup && (
                <p className="text-[11px] text-[#7F1D1D] pl-6 leading-relaxed">
                  Paso único para el administrador: abre{' '}
                  <a
                    href="https://console.firebase.google.com/project/agribalance-387hk/authentication/providers"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline font-semibold"
                  >
                    Firebase Console → Sign-in method
                  </a>{' '}
                  y habilita <strong>Correo electrónico/contraseña</strong>.
                </p>
              )}
            </div>
          )}

          {infoMsg && (
            <div className="bg-[#EAF3EE] border border-[#C6DFD0] text-[#14211D] rounded-xl px-3.5 py-2.5 text-xs flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#1F6F4A]" />
              <span>{infoMsg}</span>
            </div>
          )}

          {/* Option 1: Google */}
          <div className="bg-[#F8FAF7] border border-[#DFE3DD] rounded-xl p-4 space-y-3 text-center">
            <p className="text-xs font-medium text-[#14211D]">
              ¿Tienes Gmail o correo de Google Workspace?
            </p>
            <div className="flex justify-center">
              <GoogleSignInButton
                label="Continuar con Google"
                loading={busy}
                onClick={handleGoogleClick}
              />
            </div>
            <p className="text-[11px] text-[#76847E]">
              Incluye permiso directo para sincronizar tus hojas de Google Sheets.
            </p>
          </div>

          <div className="flex items-center gap-3 text-[11px] text-[#76847E]">
            <span className="flex-1 h-px bg-[#ECEFE9]" />
            <span>o entra sin cuenta Google</span>
            <span className="flex-1 h-px bg-[#ECEFE9]" />
          </div>

          {/* Option 2: Email + Password */}
          <div className="space-y-3">
            <div className="grid grid-cols-2 p-1 bg-[#F0F2EE] rounded-lg text-xs">
              <button
                type="button"
                onClick={() => {
                  setEmailMode('login');
                  setErrorMsg(null);
                }}
                className={`py-1.5 font-medium rounded-md transition-colors cursor-pointer ${
                  emailMode === 'login' || emailMode === 'reset'
                    ? 'bg-white text-[#14211D] shadow-xs'
                    : 'text-[#51605A] hover:text-[#14211D]'
                }`}
              >
                Entrar con correo
              </button>
              <button
                type="button"
                onClick={() => {
                  setEmailMode('activate');
                  setErrorMsg(null);
                }}
                className={`py-1.5 font-medium rounded-md transition-colors cursor-pointer ${
                  emailMode === 'activate'
                    ? 'bg-white text-[#14211D] shadow-xs'
                    : 'text-[#51605A] hover:text-[#14211D]'
                }`}
              >
                Activar acceso (1ª vez)
              </button>
            </div>

            <form onSubmit={handleEmailSubmit} className="space-y-3">
              {emailMode === 'activate' && (
                <div>
                  <label
                    htmlFor="auth-display-name"
                    className="block text-xs font-medium text-[#51605A] mb-1"
                  >
                    Tu nombre
                  </label>
                  <input
                    id="auth-display-name"
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Ej. Cecilia Delgadillo"
                    className="w-full px-3 py-2 text-sm bg-[#F6F7F5] border border-[#DFE3DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-medium text-[#51605A] mb-1"
                >
                  Correo autorizado
                </label>
                <div className="relative">
                  <Mail className="w-3.5 h-3.5 text-[#76847E] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="usuario@empresa.com"
                    className="w-full pl-8 pr-3 py-2 text-sm bg-[#F6F7F5] border border-[#DFE3DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30"
                  />
                </div>
              </div>

              {emailMode !== 'reset' && (
                <div>
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-medium text-[#51605A] mb-1"
                  >
                    {emailMode === 'activate' ? 'Crea tu contraseña (mín. 6 caracteres)' : 'Contraseña'}
                  </label>
                  <div className="relative">
                    <KeyRound className="w-3.5 h-3.5 text-[#76847E] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="auth-password"
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pl-8 pr-3 py-2 text-sm bg-[#F6F7F5] border border-[#DFE3DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1F6F4A]/30"
                    />
                  </div>
                </div>
              )}

              {emailMode === 'activate' && (
                <p className="text-[11px] text-[#51605A] leading-relaxed">
                  Tu correo debe haber sido dado de alta previamente por el administrador. Al registrarte recibirás un enlace de verificación en tu bandeja.
                </p>
              )}

              <div className="flex items-center justify-between gap-2 pt-1">
                {emailMode === 'login' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setEmailMode('reset');
                      setErrorMsg(null);
                    }}
                    className="text-xs text-[#1F6F4A] hover:underline cursor-pointer"
                  >
                    ¿Olvidaste tu contraseña?
                  </button>
                ) : emailMode === 'reset' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setEmailMode('login');
                      setErrorMsg(null);
                    }}
                    className="text-xs text-[#51605A] hover:underline cursor-pointer"
                  >
                    Volver a iniciar sesión
                  </button>
                ) : (
                  <span />
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-xs font-medium text-white bg-[#1F6F4A] hover:bg-[#185A3B] rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {busy
                    ? 'Procesando...'
                    : emailMode === 'activate'
                    ? 'Activar mi cuenta'
                    : emailMode === 'reset'
                    ? 'Enviar enlace'
                    : 'Iniciar sesión'}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
