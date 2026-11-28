import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type { WorkspaceServiceKey } from './workspaceApi';

export interface SyncedWorkspacePin {
  id: string;
  ownerId: string;
  workspaceApp: WorkspaceServiceKey;
  externalId: string;
  title: string;
  url: string;
  note: string;
  status: 'active' | 'archived';
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface SyncedRecoveryNote {
  id: string;
  ownerId: string;
  title: string;
  body: string;
  status: 'active' | 'completed';
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

function makeSafeDocId(prefix: string): string {
  const rand = Math.random().toString(36).replace(/[^a-z0-9]/gi, '').slice(0, 8);
  return `${prefix}_${Date.now()}_${rand}`.slice(0, 120);
}

function clampString(val: string | undefined | null, maxLen: number, fallback = ''): string {
  const cleaned = (val ?? '').trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, maxLen);
}

/**
 * Master Gate Parent Provisioner:
 * Ensures `/userProfiles/{uid}` exists before creating any child workspacePins or recoveryNotes.
 */
export async function ensureUserWorkspaceProfile(
  uid: string,
  displayName: string,
  connectedServices: WorkspaceServiceKey[]
): Promise<void> {
  const profilePath = `userProfiles/${uid}`;
  const ref = doc(db, 'userProfiles', uid);
  const safeName = clampString(displayName, 120, 'Dry Ground Member');
  const safeServices = Array.from(new Set(connectedServices)).slice(0, 10);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        displayName: safeName,
        connectedServices: safeServices,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName: safeName,
        connectedServices: safeServices,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, profilePath);
  }
}

export function subscribeWorkspacePins(
  uid: string,
  onData: (pins: SyncedWorkspacePin[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const colPath = `userProfiles/${uid}/workspacePins`;
  const q = query(collection(db, 'userProfiles', uid, 'workspacePins'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: SyncedWorkspacePin[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<SyncedWorkspacePin, 'id'>),
      }));
      items.sort((a, b) => {
        const ta = a.updatedAt?.toMillis?.() ?? 0;
        const tb = b.updatedAt?.toMillis?.() ?? 0;
        return tb - ta;
      });
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, colPath);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export async function createWorkspacePin(
  uid: string,
  displayName: string,
  input: {
    workspaceApp: WorkspaceServiceKey;
    externalId: string;
    title: string;
    url?: string;
    note?: string;
  }
): Promise<string> {
  await ensureUserWorkspaceProfile(uid, displayName, [
    'drive',
    'sheets',
    'calendar',
    'docs',
    'chat',
    'tasks',
    'classroom',
    'forms',
  ]);
  const pinId = makeSafeDocId(`pin_${input.workspaceApp}`);
  const docPath = `userProfiles/${uid}/workspacePins/${pinId}`;
  try {
    await setDoc(doc(db, 'userProfiles', uid, 'workspacePins', pinId), {
      ownerId: uid,
      workspaceApp: input.workspaceApp,
      externalId: clampString(input.externalId, 256, pinId),
      title: clampString(input.title, 200, 'Pinned Workspace Item'),
      url: clampString(input.url, 512, ''),
      note: clampString(input.note, 600, ''),
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return pinId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function archiveWorkspacePin(uid: string, pinId: string): Promise<void> {
  const docPath = `userProfiles/${uid}/workspacePins/${pinId}`;
  try {
    await updateDoc(doc(db, 'userProfiles', uid, 'workspacePins', pinId), {
      status: 'archived',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function deleteWorkspacePin(uid: string, pinId: string): Promise<void> {
  const docPath = `userProfiles/${uid}/workspacePins/${pinId}`;
  try {
    await deleteDoc(doc(db, 'userProfiles', uid, 'workspacePins', pinId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export function subscribeRecoveryNotes(
  uid: string,
  onData: (notes: SyncedRecoveryNote[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const colPath = `userProfiles/${uid}/recoveryNotes`;
  const q = query(collection(db, 'userProfiles', uid, 'recoveryNotes'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: SyncedRecoveryNote[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<SyncedRecoveryNote, 'id'>),
      }));
      items.sort((a, b) => {
        const ta = a.updatedAt?.toMillis?.() ?? 0;
        const tb = b.updatedAt?.toMillis?.() ?? 0;
        return tb - ta;
      });
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, colPath);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export async function createRecoveryNote(
  uid: string,
  displayName: string,
  input: { title: string; body: string }
): Promise<string> {
  await ensureUserWorkspaceProfile(uid, displayName, [
    'drive',
    'sheets',
    'calendar',
    'docs',
    'chat',
    'tasks',
    'classroom',
    'forms',
  ]);
  const noteId = makeSafeDocId('note');
  const docPath = `userProfiles/${uid}/recoveryNotes/${noteId}`;
  try {
    await setDoc(doc(db, 'userProfiles', uid, 'recoveryNotes', noteId), {
      ownerId: uid,
      title: clampString(input.title, 160, 'Recovery Note'),
      body: clampString(input.body, 4000, ' '),
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return noteId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function completeRecoveryNote(uid: string, noteId: string): Promise<void> {
  const docPath = `userProfiles/${uid}/recoveryNotes/${noteId}`;
  try {
    await updateDoc(doc(db, 'userProfiles', uid, 'recoveryNotes', noteId), {
      status: 'completed',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function deleteRecoveryNote(uid: string, noteId: string): Promise<void> {
  const docPath = `userProfiles/${uid}/recoveryNotes/${noteId}`;
  try {
    await deleteDoc(doc(db, 'userProfiles', uid, 'recoveryNotes', noteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}
