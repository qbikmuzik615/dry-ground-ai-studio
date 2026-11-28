import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, type UserCredential } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

type ConfigWithOptionalDb = typeof firebaseConfig & { firestoreDatabaseId?: string };
const typedConfig = firebaseConfig as ConfigWithOptionalDb;

// Single Firebase App instance shared across Auth and Firestore
const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(
  app,
  typedConfig.firestoreDatabaseId || 'ai-studio-1f4b5bd8-ca63-40e7-86fb-2522e1c79ae8'
);

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const CHAT_CONFIG_CONSOLE_URL = `https://console.cloud.google.com/apis/api/chat.googleapis.com/hangouts-chat?project=${firebaseConfig.projectId}`;

// Exact 34 user-delegated Google Workspace OAuth scopes registered in OAuth setup
export const WORKSPACE_SCOPES = [
  // Google Drive
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
  // Google Sheets
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/spreadsheets.readonly',
  // Google Calendar
  'https://www.googleapis.com/auth/calendar',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.readonly',
  // Google Docs
  'https://www.googleapis.com/auth/documents',
  'https://www.googleapis.com/auth/documents.readonly',
  // Google Chat (user-delegated scopes)
  'https://www.googleapis.com/auth/chat.spaces',
  'https://www.googleapis.com/auth/chat.spaces.readonly',
  'https://www.googleapis.com/auth/chat.messages',
  'https://www.googleapis.com/auth/chat.messages.create',
  'https://www.googleapis.com/auth/chat.messages.readonly',
  'https://www.googleapis.com/auth/chat.memberships.readonly',
  // Google Tasks
  'https://www.googleapis.com/auth/tasks',
  'https://www.googleapis.com/auth/tasks.readonly',
  // Google Classroom
  'https://www.googleapis.com/auth/classroom.courses',
  'https://www.googleapis.com/auth/classroom.courses.readonly',
  'https://www.googleapis.com/auth/classroom.announcements',
  'https://www.googleapis.com/auth/classroom.announcements.readonly',
  'https://www.googleapis.com/auth/classroom.coursework.me',
  'https://www.googleapis.com/auth/classroom.coursework.me.readonly',
  'https://www.googleapis.com/auth/classroom.coursework.students',
  'https://www.googleapis.com/auth/classroom.coursework.students.readonly',
  'https://www.googleapis.com/auth/classroom.courseworkmaterials',
  'https://www.googleapis.com/auth/classroom.courseworkmaterials.readonly',
  'https://www.googleapis.com/auth/classroom.rosters.readonly',
  'https://www.googleapis.com/auth/classroom.topics.readonly',
  // Google Forms
  'https://www.googleapis.com/auth/forms.body',
  'https://www.googleapis.com/auth/forms.body.readonly',
  'https://www.googleapis.com/auth/forms.responses.readonly',
] as const;

export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

export const workspaceAuthProvider = new GoogleAuthProvider();
WORKSPACE_SCOPES.forEach((scope) => workspaceAuthProvider.addScope(scope));
workspaceAuthProvider.setCustomParameters({ prompt: 'select_account' });

// Strictly in-memory OAuth access token cache (NEVER persisted in localStorage/sessionStorage)
let inMemoryWorkspaceAccessToken: string | null = null;
let inMemoryWorkspaceTokenExpiresAt = 0;

export function setWorkspaceAccessToken(token: string | null, expiresInSeconds = 3500): void {
  inMemoryWorkspaceAccessToken = token;
  inMemoryWorkspaceTokenExpiresAt = token ? Date.now() + expiresInSeconds * 1000 : 0;
}

export function getWorkspaceAccessToken(): string | null {
  if (!inMemoryWorkspaceAccessToken) return null;
  if (Date.now() >= inMemoryWorkspaceTokenExpiresAt) {
    inMemoryWorkspaceAccessToken = null;
    inMemoryWorkspaceTokenExpiresAt = 0;
    return null;
  }
  return inMemoryWorkspaceAccessToken;
}

export function clearWorkspaceAccessToken(): void {
  inMemoryWorkspaceAccessToken = null;
  inMemoryWorkspaceTokenExpiresAt = 0;
}

export async function connectGoogleWorkspace(forceConsent = false): Promise<{
  credential: UserCredential;
  accessToken: string | null;
}> {
  const provider = new GoogleAuthProvider();
  WORKSPACE_SCOPES.forEach((scope) => provider.addScope(scope));
  provider.setCustomParameters({
    prompt: forceConsent ? 'consent select_account' : 'select_account',
  });

  const result = await signInWithPopup(auth, provider);
  const oauthCred = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = oauthCred?.accessToken || null;
  setWorkspaceAccessToken(accessToken);
  return { credential: result, accessToken };
}

// Structured Firestore Error Diagnostics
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
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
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
        auth.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Validate Firestore connection on module startup
async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
    // Permission errors on the test document are expected when default-deny rules are active
  }
}

void testConnection();
