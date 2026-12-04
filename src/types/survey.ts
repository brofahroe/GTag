export type SurveyStatus = 'pending' | 'verified' | 'issue' | 'archived';

export interface SurveyCategory {
  id: string;
  name: string;
  color: string;
}

export interface CustomField {
  key: string;
  value: string;
}

export interface PhotoAttachment {
  id: string;
  name: string;
  dataUrl: string;
  createdAt: string;
}

export interface SurveyFolder {
  id: string;
  name: string;
  ownerUid: string;
  ownerName: string;
  ownerEmail: string;
  color: string;
  createdAt: string;
  updatedAt: string;
}

export interface SurveyMarker {
  id: string;
  title: string;
  description: string;
  lat: number;
  lng: number;
  categoryId: string;
  color: string;
  tags: string[];
  status: SurveyStatus;
  surveyor: string;
  folderId?: string;
  ownerUid?: string;
  customFields: CustomField[];
  photos: PhotoAttachment[];
  createdAt: string;
  updatedAt: string;
}

export type BaseMapType = 'osm' | 'satellite' | 'topo';

export interface UserLocation {
  lat: number;
  lng: number;
  accuracy: number;
  timestamp: number;
}

export type ActiveTab = 'markers' | 'homepasses' | 'clusters';

export type HomePassType =
  | 'rumah'
  | 'ruko'
  | 'kantor'
  | 'apartemen'
  | 'kos'
  | 'lainnya';

export const HOMEPASS_TYPE_LABELS: Record<HomePassType, string> = {
  rumah: 'Rumah',
  ruko: 'Ruko / Toko',
  kantor: 'Kantor',
  apartemen: 'Apartemen',
  kos: 'Kos / Kontrakan',
  lainnya: 'Lainnya',
};

export const HOMEPASS_TYPE_COLORS: Record<HomePassType, string> = {
  rumah: '#059669',
  ruko: '#2563eb',
  kantor: '#7c3aed',
  apartemen: '#0891b2',
  kos: '#d97706',
  lainnya: '#475569',
};

export interface HomePassTag {
  id: string;
  title: string;
  houseNumber: string;
  street: string;
  fullAddress: string;
  buildingType: HomePassType;
  color: string;
  lat: number;
  lng: number;
  clusterName: string;
  fatCode: string;
  status: SurveyStatus;
  surveyor: string;
  folderId?: string;
  ownerUid?: string;
  tags: string[];
  description: string;
  photos: PhotoAttachment[];
  createdAt: string;
  updatedAt: string;
}

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface ClusterBoundary {
  id: string;
  name: string;
  code: string;
  color: string;
  fillOpacity: number;
  points: GeoPoint[];
  homepass: string;
  status: SurveyStatus;
  surveyor: string;
  folderId?: string;
  ownerUid?: string;
  tags: string[];
  description: string;
  createdAt: string;
  updatedAt: string;
}

export type SyncProviderTab = 'database' | 'nextcloud' | 'gdrive';

export interface SyncSettings {
  databaseMode: 'firebase' | 'supabase' | 'rest';
  firebaseAutoSync: boolean;
  supabaseUrl: string;
  supabaseAnonKey: string;
  restEndpoint: string;
  restAuthToken: string;
  nextcloudUrl: string;
  nextcloudUsername: string;
  nextcloudPassword: string;
  nextcloudPath: string;
  gdriveMode: 'oauth' | 'apps_script';
  gdriveClientId: string;
  gdriveFileName: string;
  gdriveAppsScriptUrl: string;
}

export interface SyncPayload {
  version: number;
  exportedAt: string;
  folders?: SurveyFolder[];
  markers: SurveyMarker[];
  homepasses?: HomePassTag[];
  clusters?: ClusterBoundary[];
  categories: SurveyCategory[];
}

export const STATUS_LABELS: Record<SurveyStatus, string> = {
  pending: 'Perlu Verifikasi',
  verified: 'Terverifikasi',
  issue: 'Temuan / Kendala',
  archived: 'Arsip',
};

export const STATUS_COLORS: Record<SurveyStatus, string> = {
  pending: '#f59e0b',
  verified: '#10b981',
  issue: '#ef4444',
  archived: '#64748b',
};

export const DEFAULT_CATEGORIES: SurveyCategory[] = [
  { id: 'np7m2', name: 'NP7m2', color: '#2563eb' },
  { id: 'np7m3', name: 'NP7m3', color: '#0891b2' },
  { id: 'np7m4', name: 'NP7M4', color: '#059669' },
  { id: 'np9m', name: 'NP9M', color: '#7c3aed' },
  { id: 'exmti', name: 'EXMTI', color: '#d97706' },
  { id: 'extmr', name: 'EXTMR', color: '#dc2626' },
  { id: 'exln', name: 'EXLN', color: '#db2777' },
  { id: 'extel', name: 'EXTEL', color: '#475569' },
];
