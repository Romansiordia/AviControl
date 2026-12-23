import { initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

export const ADMIN_EMAIL = 'romansiordias@gmail.com';

const app = initializeApp(firebaseConfig);
const firestoreDatabaseId =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
  'ai-studio-avicontrolproduc-5b3c080b-34e4-43d9-bc39-fbfad66a8206';
export const db = getFirestore(app, firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

// Google Workspace OAuth scopes (minimal scope for reading/writing Google Sheets)
export const SCOPES = ['https://www.googleapis.com/auth/spreadsheets'];
SCOPES.forEach((scope) => googleProvider.addScope(scope));

// Strictly in-memory OAuth access token cache (never stored in localStorage/sessionStorage)
let cachedAccessToken: string | null = null;

onAuthStateChanged(auth, (fbUser) => {
  if (!fbUser) {
    cachedAccessToken = null;
  }
});

export async function signInWithGoogleSheets(): Promise<{
  user: User;
  accessToken: string | null;
}> {
  const result = await signInWithPopup(auth, googleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  cachedAccessToken = credential?.accessToken ?? null;
  return { user: result.user, accessToken: cachedAccessToken };
}

export async function signInWithEmail(email: string, password: string): Promise<User> {
  const cred = await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
  return cred.user;
}

export async function registerWithEmail(
  email: string,
  password: string,
  displayName?: string
): Promise<User> {
  const cleanEmail = email.trim().toLowerCase();
  const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
  if (displayName?.trim()) {
    await updateProfile(cred.user, { displayName: displayName.trim().slice(0, 100) });
  }
  await sendEmailVerification(cred.user);
  return cred.user;
}

export async function resendVerificationEmail(): Promise<void> {
  if (!auth.currentUser) throw new Error('No hay sesión activa.');
  await sendEmailVerification(auth.currentUser);
}

export async function sendPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim().toLowerCase());
}

export async function refreshCurrentUser(): Promise<User | null> {
  if (!auth.currentUser) return null;
  await auth.currentUser.reload();
  await auth.currentUser.getIdToken(true);
  return auth.currentUser;
}

export function mapAuthErrorMessage(err: unknown): {
  message: string;
  needsProviderSetup?: boolean;
} {
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code?: string }).code) : '';

  switch (code) {
    case 'auth/operation-not-allowed':
      return {
        needsProviderSetup: true,
        message:
          'El inicio con Correo y Contraseña aún no está activado en Firebase Authentication. Actívalo en Firebase Console → Authentication → Sign-in method → Correo electrónico/contraseña.',
      };
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return {
        message:
          'Correo o contraseña incorrectos. Si es la primera vez que entras sin Google, usa la pestaña "Activar acceso".',
      };
    case 'auth/email-already-in-use':
      return {
        message:
          'Este correo ya tiene una contraseña registrada. Cambia a "Entrar con correo" o usa "¿Olvidaste tu contraseña?".',
      };
    case 'auth/weak-password':
      return { message: 'La contraseña debe tener al menos 6 caracteres.' };
    case 'auth/invalid-email':
      return { message: 'Ingresa un correo electrónico válido.' };
    case 'auth/too-many-requests':
      return {
        message: 'Demasiados intentos seguidos. Espera un par de minutos antes de volver a intentar.',
      };
    case 'auth/popup-closed-by-user':
      return { message: 'Se cerró la ventana de inicio de sesión con Google.' };
    default:
      return {
        message:
          err instanceof Error ? err.message : 'No se pudo completar la autenticación.',
      };
  }
}

export function getSheetsAccessToken(): string | null {
  return cachedAccessToken;
}

export function clearSheetsAccessToken(): void {
  cachedAccessToken = null;
}

export async function signOutGoogle(): Promise<void> {
  cachedAccessToken = null;
  await signOut(auth);
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
