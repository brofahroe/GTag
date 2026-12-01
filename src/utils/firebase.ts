import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  getFirestore,
  setDoc,
  type Firestore,
} from 'firebase/firestore';
import type {
  CableTag,
  ClusterBoundary,
  GeoPoint,
  PhotoAttachment,
  SurveyMarker,
} from '../types/survey';

const env = import.meta.env;

export const FIREBASE_CONFIG = {
  apiKey:
    String(env.VITE_FIREBASE_API_KEY ?? '') ||
    'AIzaSyAQtQyzAzYnBk1KfpXAuxYTCOjs4eDIAFE',
  authDomain:
    String(env.VITE_FIREBASE_AUTH_DOMAIN ?? '') ||
    'gtag-16922.firebaseapp.com',
  projectId: String(env.VITE_FIREBASE_PROJECT_ID ?? '') || 'gtag-16922',
  storageBucket:
    String(env.VITE_FIREBASE_STORAGE_BUCKET ?? '') ||
    'gtag-16922.firebasestorage.app',
  messagingSenderId:
    String(env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? '') || '524020684031',
  appId:
    String(env.VITE_FIREBASE_APP_ID ?? '') ||
    '1:524020684031:web:2d202131c1be9e17c6e8ca',
};

export const FIRESTORE_RULES_SNIPPET = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function isSignedIn() {
      return request.auth != null;
    }

    match /users/{userId} {
      allow read: if isSignedIn();
      allow create: if isSignedIn() && request.auth.uid == userId;
      allow update: if isSignedIn() && (
        request.auth.uid == userId ||
        get(/databases/$(database)/documents/users/$(request.auth.uid)).data.role in ['admin', 'manager']
      );
    }

    match /markers/{markerId} {
      allow read, write: if isSignedIn();
      match /photos/{photoId} {
        allow read, write: if isSignedIn();
      }
    }

    match /cables/{cableId} {
      allow read, write: if isSignedIn();
      match /photos/{photoId} {
        allow read, write: if isSignedIn();
      }
    }

    match /clusters/{clusterId} {
      allow read, write: if isSignedIn();
    }
  }
}`;

let appInstance: FirebaseApp | null = null;
let dbInstance: Firestore | null = null;

export function getFirebaseApp(): FirebaseApp {
  if (!appInstance) {
    appInstance = getApps().length > 0 ? getApp() : initializeApp(FIREBASE_CONFIG);
  }
  return appInstance;
}

export function getFirestoreDb(): Firestore {
  if (!dbInstance) {
    dbInstance = getFirestore(getFirebaseApp());
  }
  return dbInstance;
}

async function syncPhotoSubcollection(
  parentCollection: 'markers' | 'cables',
  parentId: string,
  photos: PhotoAttachment[],
): Promise<void> {
  const db = getFirestoreDb();
  const photosCol = collection(db, parentCollection, parentId, 'photos');
  const existingSnap = await getDocs(photosCol);
  const keepIds = new Set(photos.map((p) => p.id));

  const tasks: Promise<void>[] = [];
  for (const existingDoc of existingSnap.docs) {
    if (!keepIds.has(existingDoc.id)) {
      tasks.push(deleteDoc(existingDoc.ref));
    }
  }
  for (const photo of photos) {
    tasks.push(
      setDoc(doc(photosCol, photo.id), {
        id: photo.id,
        name: photo.name ?? '',
        dataUrl: photo.dataUrl ?? '',
        createdAt: photo.createdAt ?? new Date().toISOString(),
      }),
    );
  }
  await Promise.all(tasks);
}

async function loadPhotoSubcollection(
  parentCollection: 'markers' | 'cables',
  parentId: string,
): Promise<PhotoAttachment[]> {
  const db = getFirestoreDb();
  const snap = await getDocs(
    collection(db, parentCollection, parentId, 'photos'),
  );
  return snap.docs
    .map((d) => {
      const data = d.data();
      return {
        id: String(data.id ?? d.id),
        name: String(data.name ?? 'photo.jpg'),
        dataUrl: String(data.dataUrl ?? ''),
        createdAt: String(data.createdAt ?? ''),
      };
    })
    .filter((p) => p.dataUrl.length > 0);
}

export async function saveMarkerToFirebase(marker: SurveyMarker): Promise<void> {
  const db = getFirestoreDb();
  await setDoc(doc(db, 'markers', marker.id), {
    id: marker.id,
    title: marker.title,
    description: marker.description ?? '',
    lat: marker.lat,
    lng: marker.lng,
    categoryId: marker.categoryId,
    color: marker.color,
    tags: marker.tags ?? [],
    status: marker.status,
    surveyor: marker.surveyor ?? '',
    customFields: marker.customFields ?? [],
    photoCount: marker.photos.length,
    createdAt: marker.createdAt,
    updatedAt: marker.updatedAt,
  });
  await syncPhotoSubcollection('markers', marker.id, marker.photos);
}

export async function deleteMarkerFromFirebase(id: string): Promise<void> {
  const db = getFirestoreDb();
  const photosSnap = await getDocs(collection(db, 'markers', id, 'photos'));
  await Promise.all(photosSnap.docs.map((d) => deleteDoc(d.ref)));
  await deleteDoc(doc(db, 'markers', id));
}

export async function saveCableToFirebase(cable: CableTag): Promise<void> {
  const db = getFirestoreDb();
  await setDoc(doc(db, 'cables', cable.id), {
    id: cable.id,
    title: cable.title,
    categoryId: cable.categoryId,
    color: cable.color,
    length: cable.length ?? '',
    startPoint: cable.startPoint ?? '',
    endPoint: cable.endPoint ?? '',
    location: cable.location ?? '',
    lat: cable.lat,
    lng: cable.lng,
    status: cable.status,
    surveyor: cable.surveyor ?? '',
    tags: cable.tags ?? [],
    description: cable.description ?? '',
    photoCount: cable.photos.length,
    createdAt: cable.createdAt,
    updatedAt: cable.updatedAt,
  });
  await syncPhotoSubcollection('cables', cable.id, cable.photos);
}

export async function deleteCableFromFirebase(id: string): Promise<void> {
  const db = getFirestoreDb();
  const photosSnap = await getDocs(collection(db, 'cables', id, 'photos'));
  await Promise.all(photosSnap.docs.map((d) => deleteDoc(d.ref)));
  await deleteDoc(doc(db, 'cables', id));
}

export async function saveClusterToFirebase(
  cluster: ClusterBoundary,
): Promise<void> {
  const db = getFirestoreDb();
  await setDoc(doc(db, 'clusters', cluster.id), {
    id: cluster.id,
    name: cluster.name,
    code: cluster.code ?? '',
    color: cluster.color,
    fillOpacity: cluster.fillOpacity ?? 0.22,
    points: cluster.points.map((p) => ({ lat: p.lat, lng: p.lng })),
    homepass: cluster.homepass ?? '',
    status: cluster.status,
    surveyor: cluster.surveyor ?? '',
    tags: cluster.tags ?? [],
    description: cluster.description ?? '',
    createdAt: cluster.createdAt,
    updatedAt: cluster.updatedAt,
  });
}

export async function deleteClusterFromFirebase(id: string): Promise<void> {
  const db = getFirestoreDb();
  await deleteDoc(doc(db, 'clusters', id));
}

export async function pushAllToFirebase(
  markers: SurveyMarker[],
  cables: CableTag[],
  clusters: ClusterBoundary[] = [],
): Promise<{ markers: number; cables: number; clusters: number }> {
  await Promise.all([
    ...markers.map((m) => saveMarkerToFirebase(m)),
    ...cables.map((c) => saveCableToFirebase(c)),
    ...clusters.map((cl) => saveClusterToFirebase(cl)),
  ]);
  return {
    markers: markers.length,
    cables: cables.length,
    clusters: clusters.length,
  };
}

export async function pullAllFromFirebase(): Promise<{
  markers: SurveyMarker[];
  cables: CableTag[];
  clusters: ClusterBoundary[];
}> {
  const db = getFirestoreDb();
  const [markersSnap, cablesSnap, clustersSnap] = await Promise.all([
    getDocs(collection(db, 'markers')),
    getDocs(collection(db, 'cables')),
    getDocs(collection(db, 'clusters')),
  ]);

  const markers = await Promise.all(
    markersSnap.docs.map(async (d) => {
      const r = d.data();
      const inlinePhotos = Array.isArray(r.photos)
        ? (r.photos as PhotoAttachment[])
        : [];
      const subPhotos =
        Number(r.photoCount ?? 0) > 0
          ? await loadPhotoSubcollection('markers', d.id)
          : [];
      const photos = subPhotos.length > 0 ? subPhotos : inlinePhotos;

      return {
        id: String(r.id ?? d.id),
        title: String(r.title ?? 'Titik Survey'),
        description: String(r.description ?? ''),
        lat: Number(r.lat),
        lng: Number(r.lng),
        categoryId: String(r.categoryId ?? 'np7m2'),
        color: String(r.color ?? '#2563eb'),
        tags: Array.isArray(r.tags) ? (r.tags as string[]) : [],
        status: (r.status as SurveyMarker['status']) ?? 'pending',
        surveyor: String(r.surveyor ?? ''),
        customFields: Array.isArray(r.customFields)
          ? (r.customFields as SurveyMarker['customFields'])
          : [],
        photos,
        createdAt: String(r.createdAt ?? new Date().toISOString()),
        updatedAt: String(r.updatedAt ?? new Date().toISOString()),
      };
    }),
  );

  const cables = await Promise.all(
    cablesSnap.docs.map(async (d) => {
      const r = d.data();
      const inlinePhotos = Array.isArray(r.photos)
        ? (r.photos as PhotoAttachment[])
        : [];
      const subPhotos =
        Number(r.photoCount ?? 0) > 0
          ? await loadPhotoSubcollection('cables', d.id)
          : [];
      const photos = subPhotos.length > 0 ? subPhotos : inlinePhotos;

      return {
        id: String(r.id ?? d.id),
        title: String(r.title ?? 'Tag Kabel'),
        categoryId: String(r.categoryId ?? 'c24'),
        color: String(r.color ?? '#2563eb'),
        length: String(r.length ?? ''),
        startPoint: String(r.startPoint ?? ''),
        endPoint: String(r.endPoint ?? ''),
        location: String(r.location ?? ''),
        lat: Number(r.lat),
        lng: Number(r.lng),
        status: (r.status as CableTag['status']) ?? 'pending',
        surveyor: String(r.surveyor ?? ''),
        tags: Array.isArray(r.tags) ? (r.tags as string[]) : [],
        description: String(r.description ?? ''),
        photos,
        createdAt: String(r.createdAt ?? new Date().toISOString()),
        updatedAt: String(r.updatedAt ?? new Date().toISOString()),
      };
    }),
  );

  const clusters: ClusterBoundary[] = clustersSnap.docs
    .map((d) => {
      const r = d.data();
      const rawPoints = Array.isArray(r.points) ? r.points : [];
      const points: GeoPoint[] = rawPoints
        .map((p: unknown) => {
          const obj = p as { lat?: unknown; lng?: unknown };
          return { lat: Number(obj?.lat), lng: Number(obj?.lng) };
        })
        .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));

      return {
        id: String(r.id ?? d.id),
        name: String(r.name ?? 'Cluster'),
        code: String(r.code ?? ''),
        color: String(r.color ?? '#7c3aed'),
        fillOpacity: Number(r.fillOpacity) || 0.22,
        points,
        homepass: String(r.homepass ?? ''),
        status: (r.status as ClusterBoundary['status']) ?? 'pending',
        surveyor: String(r.surveyor ?? ''),
        tags: Array.isArray(r.tags) ? (r.tags as string[]) : [],
        description: String(r.description ?? ''),
        createdAt: String(r.createdAt ?? new Date().toISOString()),
        updatedAt: String(r.updatedAt ?? new Date().toISOString()),
      };
    })
    .filter((c) => c.points.length >= 3);

  return {
    markers: markers.filter((m) => Number.isFinite(m.lat) && Number.isFinite(m.lng)),
    cables: cables.filter((c) => Number.isFinite(c.lat) && Number.isFinite(c.lng)),
    clusters,
  };
}
