import {
  GoogleAuthProvider,
  getAuth,
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import type { UserProfile, UserRole } from '../types/auth';
import { getFirebaseApp, getFirestoreDb } from './firebase';

const CACHED_PROFILE_KEY = 'gtag-auth-profile';
const VALID_ROLES = new Set<UserRole>(['surveyor', 'permit', 'manager', 'admin']);

let authInstance: Auth | null = null;

export function getFirebaseAuth(): Auth {
  if (!authInstance) {
    authInstance = getAuth(getFirebaseApp());
  }
  return authInstance;
}

function getConfiguredAdminEmails(): Set<string> {
  const raw = String(import.meta.env.VITE_ADMIN_EMAILS ?? '');
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
}

function normalizeRole(raw: unknown): UserRole {
  const s = String(raw ?? '').toLowerCase().trim() as UserRole;
  return VALID_ROLES.has(s) ? s : 'surveyor';
}

export function loadCachedUserProfile(uid?: string): UserProfile | null {
  try {
    const raw = localStorage.getItem(CACHED_PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserProfile;
    if (!parsed?.uid) return null;
    if (uid && parsed.uid !== uid) return null;
    return {
      ...parsed,
      role: normalizeRole(parsed.role),
    };
  } catch {
    return null;
  }
}

export function saveCachedUserProfile(profile: UserProfile | null): void {
  try {
    if (!profile) {
      localStorage.removeItem(CACHED_PROFILE_KEY);
    } else {
      localStorage.setItem(CACHED_PROFILE_KEY, JSON.stringify(profile));
    }
  } catch {
    // Ignore storage errors
  }
}

export async function signInWithGoogle(): Promise<void> {
  const auth = getFirebaseAuth();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  try {
    await signInWithPopup(auth, provider);
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment'
    ) {
      await signInWithRedirect(auth, provider);
      return;
    }
    if (code === 'auth/operation-not-allowed') {
      throw new Error(
        'Login Google belum diaktifkan di Firebase Console. Aktifkan di Authentication → Sign-in method → Google.',
      );
    }
    if (code === 'auth/unauthorized-domain') {
      throw new Error(
        `Domain "${window.location.hostname}" belum terdaftar di Firebase Console → Authentication → Settings → Authorized domains.`,
      );
    }
    if (code === 'auth/popup-closed-by-user') {
      throw new Error('Login dibatalkan.');
    }
    throw err instanceof Error ? err : new Error('Gagal masuk dengan Google.');
  }
}

export async function consumeGoogleRedirect(): Promise<void> {
  try {
    await getRedirectResult(getFirebaseAuth());
  } catch {
    // Ignore redirect check errors when not returning from redirect
  }
}

export async function logoutUser(): Promise<void> {
  saveCachedUserProfile(null);
  await signOut(getFirebaseAuth());
}

export function subscribeAuthState(
  callback: (user: User | null) => void,
): () => void {
  return onAuthStateChanged(getFirebaseAuth(), callback);
}

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const now = new Date().toISOString();
  const email = (user.email ?? '').toLowerCase();
  const adminEmails = getConfiguredAdminEmails();
  const cached = loadCachedUserProfile(user.uid);

  const fallbackProfile: UserProfile = {
    uid: user.uid,
    email: user.email ?? '',
    displayName: user.displayName ?? user.email ?? 'Pengguna',
    photoURL: user.photoURL ?? '',
    role: adminEmails.has(email)
      ? 'admin'
      : cached?.role ?? 'surveyor',
    createdAt: cached?.createdAt ?? now,
    updatedAt: now,
    lastLoginAt: now,
  };

  try {
    const db = getFirestoreDb();
    const userRef = doc(db, 'users', user.uid);
    const snap = await getDoc(userRef);

    if (snap.exists()) {
      const data = snap.data();
      const role = adminEmails.has(email)
        ? 'admin'
        : normalizeRole(data.role);
      const profile: UserProfile = {
        uid: user.uid,
        email: user.email ?? String(data.email ?? ''),
        displayName: user.displayName ?? String(data.displayName ?? 'Pengguna'),
        photoURL: user.photoURL ?? String(data.photoURL ?? ''),
        role,
        createdAt: String(data.createdAt ?? now),
        updatedAt: now,
        lastLoginAt: now,
      };
      await updateDoc(userRef, {
        email: profile.email,
        displayName: profile.displayName,
        photoURL: profile.photoURL,
        role: profile.role,
        lastLoginAt: now,
      }).catch(() => undefined);
      saveCachedUserProfile(profile);
      return profile;
    }

    // First-time user: if no users exist yet in Firestore, bootstrap as admin
    let assignedRole: UserRole = adminEmails.has(email) ? 'admin' : 'surveyor';
    if (assignedRole !== 'admin') {
      const existingUsers = await getDocs(
        query(collection(db, 'users'), limit(1)),
      );
      if (existingUsers.empty) {
        assignedRole = 'admin';
      }
    }

    const newProfile: UserProfile = {
      uid: user.uid,
      email: user.email ?? '',
      displayName: user.displayName ?? user.email ?? 'Pengguna',
      photoURL: user.photoURL ?? '',
      role: assignedRole,
      createdAt: now,
      updatedAt: now,
      lastLoginAt: now,
    };

    await setDoc(userRef, newProfile);
    saveCachedUserProfile(newProfile);
    return newProfile;
  } catch {
    saveCachedUserProfile(fallbackProfile);
    return fallbackProfile;
  }
}

export async function listAllUserProfiles(): Promise<UserProfile[]> {
  const db = getFirestoreDb();
  const snap = await getDocs(collection(db, 'users'));
  return snap.docs
    .map((d) => {
      const r = d.data();
      return {
        uid: String(r.uid ?? d.id),
        email: String(r.email ?? ''),
        displayName: String(r.displayName ?? r.email ?? 'Pengguna'),
        photoURL: String(r.photoURL ?? ''),
        role: normalizeRole(r.role),
        createdAt: String(r.createdAt ?? ''),
        updatedAt: String(r.updatedAt ?? ''),
        lastLoginAt: String(r.lastLoginAt ?? ''),
      };
    })
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
}

export async function updateUserRole(
  uid: string,
  role: UserRole,
): Promise<void> {
  const db = getFirestoreDb();
  await updateDoc(doc(db, 'users', uid), {
    role,
    updatedAt: new Date().toISOString(),
  });
}
