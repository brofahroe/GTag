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
  ClusterBoundary,
  GeoPoint,
  HomePassTag,
  PhotoAttachment,
  SurveyFolder,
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

    match /homepasses/{hpId} {
      allow read, write: if isSignedIn();
      match /photos/{photoId} {
        allow read, write: if isSignedIn();
      }
    }

    match /clusters/{clusterId} {
      allow read, write: if isSignedIn();
    }

    match /folders/{folderId} {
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
  parentCollection: 'markers' | 'homepasses',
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
  parentCollection: 'markers' | 'homepasses',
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
    folderId: marker.folderId ?? '',
    ownerUid: marker.ownerUid ?? '',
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

export async function saveHomePassToFirebase(hp: HomePassTag): Promise<void> {
  const db = getFirestoreDb();
  await setDoc(doc(db, 'homepasses', hp.id), {
    id: hp.id,
    title: hp.title,
    houseNumber: hp.houseNumber ?? '',
    street: hp.street ?? '',
    fullAddress: hp.fullAddress ?? '',
    buildingType: hp.buildingType,
    color: hp.color,
    lat: hp.lat,
    lng: hp.lng,
    clusterName: hp.clusterName ?? '',
    fatCode: hp.fatCode ?? '',
    status: hp.status,
    surveyor: hp.surveyor ?? '',
    folderId: hp.folderId ?? '',
    ownerUid: hp.ownerUid ?? '',
    tags: hp.tags ?? [],
    description: hp.description ?? '',
    photoCount: hp.photos.length,
    createdAt: hp.createdAt,
    updatedAt: hp.updatedAt,
  });
  await syncPhotoSubcollection('homepasses', hp.id, hp.photos);
}

export async function deleteHomePassFromFirebase(id: string): Promise<void> {
  const db = getFirestoreDb();
  const photosSnap = await getDocs(collection(db, 'homepasses', id, 'photos'));
  await Promise.all(photosSnap.docs.map((d) => deleteDoc(d.ref)));
  await deleteDoc(doc(db, 'homepasses', id));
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
    folderId: cluster.folderId ?? '',
    ownerUid: cluster.ownerUid ?? '',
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

export async function saveFolderToFirebase(folder: SurveyFolder): Promise<void> {
  const db = getFirestoreDb();
  await setDoc(doc(db, 'folders', folder.id), {
    id: folder.id,
    name: folder.name,
    ownerUid: folder.ownerUid,
    ownerName: folder.ownerName ?? '',
    ownerEmail: folder.ownerEmail ?? '',
    color: folder.color || '#2563eb',
    createdAt: folder.createdAt,
    updatedAt: folder.updatedAt,
  });
}

export async function deleteFolderFromFirebase(id: string): Promise<void> {
  const db = getFirestoreDb();
  await deleteDoc(doc(db, 'folders', id));
}

export async function pushAllToFirebase(
  markers: SurveyMarker[],
  homepasses: HomePassTag[] = [],
  clusters: ClusterBoundary[] = [],
  folders: SurveyFolder[] = [],
): Promise<{
  markers: number;
  homepasses: number;
  clusters: number;
  folders: number;
}> {
  await Promise.all([
    ...folders.map((f) => saveFolderToFirebase(f)),
    ...markers.map((m) => saveMarkerToFirebase(m)),
    ...homepasses.map((hp) => saveHomePassToFirebase(hp)),
    ...clusters.map((cl) => saveClusterToFirebase(cl)),
  ]);
  return {
    markers: markers.length,
    homepasses: homepasses.length,
    clusters: clusters.length,
    folders: folders.length,
  };
}

export async function pullAllFromFirebase(): Promise<{
  markers: SurveyMarker[];
  homepasses: HomePassTag[];
  clusters: ClusterBoundary[];
  folders: SurveyFolder[];
}> {
  const db = getFirestoreDb();
  const [markersSnap, hpSnap, clustersSnap, foldersSnap] = await Promise.all([
    getDocs(collection(db, 'markers')),
    getDocs(collection(db, 'homepasses')),
    getDocs(collection(db, 'clusters')),
    getDocs(collection(db, 'folders')),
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
        folderId: String(r.folderId ?? ''),
        ownerUid: String(r.ownerUid ?? ''),
        customFields: Array.isArray(r.customFields)
          ? (r.customFields as SurveyMarker['customFields'])
          : [],
        photos,
        createdAt: String(r.createdAt ?? new Date().toISOString()),
        updatedAt: String(r.updatedAt ?? new Date().toISOString()),
      };
    }),
  );

  const homepasses = await Promise.all(
    hpSnap.docs.map(async (d) => {
      const r = d.data();
      const inlinePhotos = Array.isArray(r.photos)
        ? (r.photos as PhotoAttachment[])
        : [];
      const subPhotos =
        Number(r.photoCount ?? 0) > 0
          ? await loadPhotoSubcollection('homepasses', d.id)
          : [];
      const photos = subPhotos.length > 0 ? subPhotos : inlinePhotos;

      return {
        id: String(r.id ?? d.id),
        title: String(r.title ?? 'HomePass'),
        houseNumber: String(r.houseNumber ?? ''),
        street: String(r.street ?? ''),
        fullAddress: String(r.fullAddress ?? ''),
        buildingType: (r.buildingType as HomePassTag['buildingType']) ?? 'rumah',
        color: String(r.color ?? '#059669'),
        lat: Number(r.lat),
        lng: Number(r.lng),
        clusterName: String(r.clusterName ?? ''),
        fatCode: String(r.fatCode ?? ''),
        status: (r.status as HomePassTag['status']) ?? 'pending',
        surveyor: String(r.surveyor ?? ''),
        folderId: String(r.folderId ?? ''),
        ownerUid: String(r.ownerUid ?? ''),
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
        folderId: String(r.folderId ?? ''),
        ownerUid: String(r.ownerUid ?? ''),
        tags: Array.isArray(r.tags) ? (r.tags as string[]) : [],
        description: String(r.description ?? ''),
        createdAt: String(r.createdAt ?? new Date().toISOString()),
        updatedAt: String(r.updatedAt ?? new Date().toISOString()),
      };
    })
    .filter((c) => c.points.length >= 3);

  const folders: SurveyFolder[] = foldersSnap.docs.map((d) => {
    const r = d.data();
    return {
      id: String(r.id ?? d.id),
      name: String(r.name ?? 'Folder'),
      ownerUid: String(r.ownerUid ?? ''),
      ownerName: String(r.ownerName ?? ''),
      ownerEmail: String(r.ownerEmail ?? ''),
      color: String(r.color ?? '#2563eb'),
      createdAt: String(r.createdAt ?? new Date().toISOString()),
      updatedAt: String(r.updatedAt ?? new Date().toISOString()),
    };
  });

  return {
    markers: markers.filter((m) => Number.isFinite(m.lat) && Number.isFinite(m.lng)),
    homepasses: homepasses.filter(
      (hp) => Number.isFinite(hp.lat) && Number.isFinite(hp.lng),
    ),
    clusters,
    folders,
  };
}
