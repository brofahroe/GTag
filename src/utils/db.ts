import { openDB, type IDBPDatabase } from 'idb';
import {
  DEFAULT_CATEGORIES,
  type ClusterBoundary,
  type HomePassTag,
  type SurveyCategory,
  type SurveyFolder,
  type SurveyMarker,
} from '../types/survey';

const DB_NAME = 'gtag-db';
const DB_VERSION = 5;

interface GTagDB {
  markers: {
    key: string;
    value: SurveyMarker;
  };
  categories: {
    key: string;
    value: SurveyCategory;
  };
  homepasses: {
    key: string;
    value: HomePassTag;
  };
  clusters: {
    key: string;
    value: ClusterBoundary;
  };
  folders: {
    key: string;
    value: SurveyFolder;
  };
}

let dbPromise: Promise<IDBPDatabase<GTagDB>> | null = null;

function getDB(): Promise<IDBPDatabase<GTagDB>> {
  if (!dbPromise) {
    dbPromise = openDB<GTagDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('markers')) {
          db.createObjectStore('markers', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('categories')) {
          db.createObjectStore('categories', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('homepasses')) {
          db.createObjectStore('homepasses', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('clusters')) {
          db.createObjectStore('clusters', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('folders')) {
          db.createObjectStore('folders', { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

export async function getAllMarkers(): Promise<SurveyMarker[]> {
  const db = await getDB();
  const items = await db.getAll('markers');
  return items.sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  );
}

export async function saveMarker(marker: SurveyMarker): Promise<void> {
  const db = await getDB();
  await db.put('markers', marker);
}

export async function bulkSaveMarkers(markers: SurveyMarker[]): Promise<void> {
  const db = await getDB();
  const tx = db.transaction('markers', 'readwrite');
  for (const m of markers) {
    await tx.store.put(m);
  }
  await tx.done;
}

export async function deleteMarker(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('markers', id);
}

export async function clearAllMarkers(): Promise<void> {
  const db = await getDB();
  await db.clear('markers');
}

const LEGACY_DEFAULT_IDS = new Set([
  'infra',
  'fasum',
  'lingkungan',
  'aset',
  'temuan',
  'lainnya',
]);

export async function getAllCategories(): Promise<SurveyCategory[]> {
  const db = await getDB();
  const existing = await db.getAll('categories');
  const isLegacyOnly =
    existing.length > 0 && existing.every((c) => LEGACY_DEFAULT_IDS.has(c.id));

  if (existing.length === 0 || isLegacyOnly) {
    const tx = db.transaction('categories', 'readwrite');
    if (isLegacyOnly) {
      await tx.store.clear();
    }
    for (const cat of DEFAULT_CATEGORIES) {
      await tx.store.put(cat);
    }
    await tx.done;
    return DEFAULT_CATEGORIES;
  }

  const orderMap = new Map(DEFAULT_CATEGORIES.map((c, idx) => [c.id, idx]));
  return existing.sort((a, b) => {
    const oa = orderMap.get(a.id) ?? Number.MAX_SAFE_INTEGER;
    const ob = orderMap.get(b.id) ?? Number.MAX_SAFE_INTEGER;
    if (oa !== ob) return oa - ob;
    return a.name.localeCompare(b.name);
  });
}

export async function saveCategory(category: SurveyCategory): Promise<void> {
  const db = await getDB();
  await db.put('categories', category);
}

export async function deleteCategory(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('categories', id);
}

export async function getAllClusters(): Promise<ClusterBoundary[]> {
  const db = await getDB();
  const items = await db.getAll('clusters');
  return items.sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  );
}

export async function saveCluster(cluster: ClusterBoundary): Promise<void> {
  const db = await getDB();
  await db.put('clusters', cluster);
}

export async function bulkSaveClusters(clusters: ClusterBoundary[]): Promise<void> {
  const db = await getDB();
  const tx = db.transaction('clusters', 'readwrite');
  for (const c of clusters) {
    await tx.store.put(c);
  }
  await tx.done;
}

export async function deleteCluster(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('clusters', id);
}

export async function clearAllClusters(): Promise<void> {
  const db = await getDB();
  await db.clear('clusters');
}

export async function getAllHomePasses(): Promise<HomePassTag[]> {
  const db = await getDB();
  const items = await db.getAll('homepasses');
  return items.sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  );
}

export async function saveHomePass(hp: HomePassTag): Promise<void> {
  const db = await getDB();
  await db.put('homepasses', hp);
}

export async function bulkSaveHomePasses(items: HomePassTag[]): Promise<void> {
  const db = await getDB();
  const tx = db.transaction('homepasses', 'readwrite');
  for (const hp of items) {
    await tx.store.put(hp);
  }
  await tx.done;
}

export async function deleteHomePass(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('homepasses', id);
}

export async function clearAllHomePasses(): Promise<void> {
  const db = await getDB();
  await db.clear('homepasses');
}

export async function getAllFolders(): Promise<SurveyFolder[]> {
  const db = await getDB();
  const items = await db.getAll('folders');
  return items.sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );
}

export async function saveFolder(folder: SurveyFolder): Promise<void> {
  const db = await getDB();
  await db.put('folders', folder);
}

export async function bulkSaveFolders(folders: SurveyFolder[]): Promise<void> {
  const db = await getDB();
  const tx = db.transaction('folders', 'readwrite');
  for (const f of folders) {
    await tx.store.put(f);
  }
  await tx.done;
}

export async function deleteFolder(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('folders', id);
}
