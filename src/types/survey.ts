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
