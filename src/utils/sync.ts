import type {
  CableTag,
  ClusterBoundary,
  SurveyCategory,
  SurveyMarker,
  SyncPayload,
  SyncSettings,
} from '../types/survey';

const SYNC_SETTINGS_KEY = 'gtag-sync-settings';

export const SUPABASE_SCHEMA_SQL = `-- Jalankan SQL ini di Supabase SQL Editor untuk menyiapkan tabel GTag
create table if not exists public.gtag_markers (
  id text primary key,
  title text not null,
  description text default '',
  lat double precision not null,
  lng double precision not null,
  category_id text not null,
  color text not null,
  tags jsonb default '[]'::jsonb,
  status text default 'pending',
  surveyor text default '',
  custom_fields jsonb default '[]'::jsonb,
  photos jsonb default '[]'::jsonb,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists public.gtag_cables (
  id text primary key,
  title text not null,
  category_id text not null,
  color text not null,
  length text default '',
  start_point text default '',
  end_point text default '',
  location text default '',
  lat double precision not null,
  lng double precision not null,
  status text default 'pending',
  surveyor text default '',
  tags jsonb default '[]'::jsonb,
  description text default '',
  photos jsonb default '[]'::jsonb,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Contoh policy akses cepat (sesuaikan untuk produksi dengan Supabase Auth)
alter table public.gtag_markers enable row level security;
alter table public.gtag_cables enable row level security;

drop policy if exists "Allow anon access gtag_markers" on public.gtag_markers;
create policy "Allow anon access gtag_markers"
  on public.gtag_markers for all using (true) with check (true);

drop policy if exists "Allow anon access gtag_cables" on public.gtag_cables;
create policy "Allow anon access gtag_cables"
  on public.gtag_cables for all using (true) with check (true);`;

export const GOOGLE_APPS_SCRIPT_SNIPPET = `// Deploy sebagai Web App (Execute as: Me, Who has access: Anyone)
const FILE_NAME = 'gtag-backup.json';

function doGet() {
  const files = DriveApp.getFilesByName(FILE_NAME);
  if (!files.hasNext()) {
    return ContentService.createTextOutput(JSON.stringify({ markers: [], cables: [] }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  const content = files.next().getBlob().getDataAsString();
  return ContentService.createTextOutput(content)
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  const body = e.postData.contents;
  const files = DriveApp.getFilesByName(FILE_NAME);
  if (files.hasNext()) {
    files.next().setContent(body);
  } else {
    DriveApp.createFile(FILE_NAME, body, MimeType.PLAIN_TEXT);
  }
  return ContentService.createTextOutput(JSON.stringify({ ok: true }))
    .setMimeType(ContentService.MimeType.JSON);
}`;

export function getDefaultSyncSettings(): SyncSettings {
  const env = import.meta.env;
  return {
    databaseMode: 'firebase',
    firebaseAutoSync: true,
    supabaseUrl: String(env.VITE_SUPABASE_URL ?? ''),
    supabaseAnonKey: String(env.VITE_SUPABASE_ANON_KEY ?? ''),
    restEndpoint: String(env.VITE_API_ENDPOINT ?? ''),
    restAuthToken: String(env.VITE_API_TOKEN ?? ''),
    nextcloudUrl: String(env.VITE_NEXTCLOUD_URL ?? ''),
    nextcloudUsername: String(env.VITE_NEXTCLOUD_USERNAME ?? ''),
    nextcloudPassword: '',
    nextcloudPath: 'GTag/gtag-backup.json',
    gdriveMode: 'oauth',
    gdriveClientId: String(env.VITE_GOOGLE_CLIENT_ID ?? ''),
    gdriveFileName: 'gtag-backup.json',
    gdriveAppsScriptUrl: String(env.VITE_GDRIVE_SCRIPT_URL ?? ''),
  };
}

export function loadSyncSettings(): SyncSettings {
  const defaults = getDefaultSyncSettings();
  try {
    const raw = localStorage.getItem(SYNC_SETTINGS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<SyncSettings>;
    return { ...defaults, ...parsed };
  } catch {
    return defaults;
  }
}

export function saveSyncSettings(settings: SyncSettings): void {
  try {
    localStorage.setItem(SYNC_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}

function trimTrailingSlash(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

// ============================================================================
// 1. SUPABASE (Database Online Terpusat)
// ============================================================================

interface SupabaseMarkerRow {
  id: string;
  title: string;
  description: string;
  lat: number;
  lng: number;
  category_id: string;
  color: string;
  tags: string[];
  status: SurveyMarker['status'];
  surveyor: string;
  custom_fields: SurveyMarker['customFields'];
  photos: SurveyMarker['photos'];
  created_at: string;
  updated_at: string;
}

interface SupabaseCableRow {
  id: string;
  title: string;
  category_id: string;
  color: string;
  length: string;
  start_point: string;
  end_point: string;
  location: string;
  lat: number;
  lng: number;
  status: CableTag['status'];
  surveyor: string;
  tags: string[];
  description: string;
  photos: CableTag['photos'];
  created_at: string;
  updated_at: string;
}

function getSupabaseHeaders(anonKey: string): Record<string, string> {
  return {
    apikey: anonKey,
    Authorization: `Bearer ${anonKey}`,
    'Content-Type': 'application/json',
  };
}

export async function pushToSupabase(
  settings: SyncSettings,
  payload: SyncPayload,
): Promise<{ markers: number; cables: number }> {
  const baseUrl = trimTrailingSlash(settings.supabaseUrl);
  const key = settings.supabaseAnonKey.trim();
  if (!baseUrl || !key) {
    throw new Error('Supabase URL dan Anon Key wajib diisi.');
  }

  const headers = {
    ...getSupabaseHeaders(key),
    Prefer: 'resolution=merge-duplicates,return=minimal',
  };

  if (payload.markers.length > 0) {
    const markerRows: SupabaseMarkerRow[] = payload.markers.map((m) => ({
      id: m.id,
      title: m.title,
      description: m.description,
      lat: m.lat,
      lng: m.lng,
      category_id: m.categoryId,
      color: m.color,
      tags: m.tags,
      status: m.status,
      surveyor: m.surveyor,
      custom_fields: m.customFields,
      photos: m.photos,
      created_at: m.createdAt,
      updated_at: m.updatedAt,
    }));

    const res = await fetch(`${baseUrl}/rest/v1/gtag_markers`, {
      method: 'POST',
      headers,
      body: JSON.stringify(markerRows),
    });
    if (!res.ok) {
      const msg = await res.text();
      throw new Error(`Gagal simpan Titik ke Supabase (${res.status}): ${msg}`);
    }
  }

  if (payload.cables.length > 0) {
    const cableRows: SupabaseCableRow[] = payload.cables.map((c) => ({
      id: c.id,
      title: c.title,
      category_id: c.categoryId,
      color: c.color,
      length: c.length,
      start_point: c.startPoint,
      end_point: c.endPoint,
      location: c.location,
      lat: c.lat,
      lng: c.lng,
      status: c.status,
      surveyor: c.surveyor,
      tags: c.tags,
      description: c.description,
      photos: c.photos,
      created_at: c.createdAt,
      updated_at: c.updatedAt,
    }));

    const res = await fetch(`${baseUrl}/rest/v1/gtag_cables`, {
      method: 'POST',
      headers,
      body: JSON.stringify(cableRows),
    });
    if (!res.ok) {
      const msg = await res.text();
      throw new Error(`Gagal simpan Kabel ke Supabase (${res.status}): ${msg}`);
    }
  }

  return { markers: payload.markers.length, cables: payload.cables.length };
}

export async function pullFromSupabase(
  settings: SyncSettings,
): Promise<{ markers: SurveyMarker[]; cables: CableTag[] }> {
  const baseUrl = trimTrailingSlash(settings.supabaseUrl);
  const key = settings.supabaseAnonKey.trim();
  if (!baseUrl || !key) {
    throw new Error('Supabase URL dan Anon Key wajib diisi.');
  }

  const headers = getSupabaseHeaders(key);
  const [mRes, cRes] = await Promise.all([
    fetch(`${baseUrl}/rest/v1/gtag_markers?select=*&order=updated_at.desc`, {
      headers,
    }),
    fetch(`${baseUrl}/rest/v1/gtag_cables?select=*&order=updated_at.desc`, {
      headers,
    }),
  ]);

  if (!mRes.ok) {
    throw new Error(`Gagal muat gtag_markers (${mRes.status}): ${await mRes.text()}`);
  }
  if (!cRes.ok) {
    throw new Error(`Gagal muat gtag_cables (${cRes.status}): ${await cRes.text()}`);
  }

  const mRows = (await mRes.json()) as SupabaseMarkerRow[];
  const cRows = (await cRes.json()) as SupabaseCableRow[];

  const markers: SurveyMarker[] = mRows.map((r) => ({
    id: r.id,
    title: r.title,
    description: r.description ?? '',
    lat: Number(r.lat),
    lng: Number(r.lng),
    categoryId: r.category_id,
    color: r.color || '#2563eb',
    tags: Array.isArray(r.tags) ? r.tags : [],
    status: r.status || 'pending',
    surveyor: r.surveyor ?? '',
    customFields: Array.isArray(r.custom_fields) ? r.custom_fields : [],
    photos: Array.isArray(r.photos) ? r.photos : [],
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));

  const cables: CableTag[] = cRows.map((r) => ({
    id: r.id,
    title: r.title,
    categoryId: r.category_id,
    color: r.color || '#2563eb',
    length: r.length ?? '',
    startPoint: r.start_point ?? '',
    endPoint: r.end_point ?? '',
    location: r.location ?? '',
    lat: Number(r.lat),
    lng: Number(r.lng),
    status: r.status || 'pending',
    surveyor: r.surveyor ?? '',
    tags: Array.isArray(r.tags) ? r.tags : [],
    description: r.description ?? '',
    photos: Array.isArray(r.photos) ? r.photos : [],
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));

  return { markers, cables };
}

// ============================================================================
// 2. CUSTOM REST API (Database Online Custom)
// ============================================================================

export async function pushToRestApi(
  settings: SyncSettings,
  payload: SyncPayload,
): Promise<void> {
  const endpoint = settings.restEndpoint.trim();
  if (!endpoint) throw new Error('URL Endpoint REST API wajib diisi.');

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (settings.restAuthToken.trim()) {
    headers.Authorization = settings.restAuthToken.trim().startsWith('Bearer ')
      ? settings.restAuthToken.trim()
      : `Bearer ${settings.restAuthToken.trim()}`;
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`REST API menolak upload (${res.status}): ${await res.text()}`);
  }
}

export async function pullFromRestApi(
  settings: SyncSettings,
): Promise<Partial<SyncPayload>> {
  const endpoint = settings.restEndpoint.trim();
  if (!endpoint) throw new Error('URL Endpoint REST API wajib diisi.');

  const headers: Record<string, string> = {};
  if (settings.restAuthToken.trim()) {
    headers.Authorization = settings.restAuthToken.trim().startsWith('Bearer ')
      ? settings.restAuthToken.trim()
      : `Bearer ${settings.restAuthToken.trim()}`;
  }

  const res = await fetch(endpoint, { method: 'GET', headers });
  if (!res.ok) {
    throw new Error(`Gagal ambil data dari REST API (${res.status}): ${await res.text()}`);
  }
  return (await res.json()) as Partial<SyncPayload>;
}

// ============================================================================
// 3. NEXTCLOUD (WebDAV)
// ============================================================================

function buildNextcloudUrls(settings: SyncSettings): {
  folderUrl: string | null;
  fileUrl: string;
  authHeader: string;
} {
  const base = trimTrailingSlash(settings.nextcloudUrl);
  const user = settings.nextcloudUsername.trim();
  const pass = settings.nextcloudPassword;
  if (!base || !user || !pass) {
    throw new Error('URL Nextcloud, Username, dan App Password wajib diisi.');
  }

  const cleanPath = (settings.nextcloudPath.trim() || 'GTag/gtag-backup.json').replace(
    /^\/+/,
    '',
  );
  const davRoot = `${base}/remote.php/dav/files/${encodeURIComponent(user)}`;
  const segments = cleanPath.split('/').filter(Boolean);
  const encodedFilePath = segments.map(encodeURIComponent).join('/');
  const folderUrl =
    segments.length > 1
      ? `${davRoot}/${segments.slice(0, -1).map(encodeURIComponent).join('/')}`
      : null;

  const authHeader = `Basic ${btoa(unescape(encodeURIComponent(`${user}:${pass}`)))}`;
  return {
    folderUrl,
    fileUrl: `${davRoot}/${encodedFilePath}`,
    authHeader,
  };
}

export async function pushToNextcloud(
  settings: SyncSettings,
  payload: SyncPayload,
): Promise<void> {
  const { folderUrl, fileUrl, authHeader } = buildNextcloudUrls(settings);

  if (folderUrl) {
    // Ensure folder exists (405 Method Not Allowed means folder already exists)
    await fetch(folderUrl, {
      method: 'MKCOL',
      headers: { Authorization: authHeader },
    }).catch(() => undefined);
  }

  const res = await fetch(fileUrl, {
    method: 'PUT',
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload, null, 2),
  });

  if (!res.ok) {
    throw new Error(
      `Gagal upload ke Nextcloud (${res.status}). Pastikan App Password benar dan CORS server Nextcloud mengizinkan origin aplikasi ini.`,
    );
  }
}

export async function pullFromNextcloud(
  settings: SyncSettings,
): Promise<Partial<SyncPayload>> {
  const { fileUrl, authHeader } = buildNextcloudUrls(settings);
  const res = await fetch(fileUrl, {
    method: 'GET',
    headers: { Authorization: authHeader },
  });
  if (!res.ok) {
    throw new Error(`Gagal muat dari Nextcloud (${res.status}): ${res.statusText}`);
  }
  return (await res.json()) as Partial<SyncPayload>;
}

// ============================================================================
// 4. GOOGLE DRIVE (OAuth 2.0 GIS atau Apps Script Web App)
// ============================================================================

interface GoogleTokenResponse {
  access_token?: string;
  error?: string;
  error_description?: string;
}

interface GoogleIdentityGlobal {
  accounts?: {
    oauth2?: {
      initTokenClient: (config: {
        client_id: string;
        scope: string;
        callback: (resp: GoogleTokenResponse) => void;
      }) => { requestAccessToken: (opts?: { prompt?: string }) => void };
    };
  };
}

let gisLoadPromise: Promise<void> | null = null;

function loadGoogleIdentityScript(): Promise<void> {
  const win = window as unknown as { google?: GoogleIdentityGlobal };
  if (win.google?.accounts?.oauth2) return Promise.resolve();
  if (!gisLoadPromise) {
    gisLoadPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () =>
        reject(new Error('Gagal memuat Google Identity Services (cek koneksi internet).'));
      document.head.appendChild(script);
    });
  }
  return gisLoadPromise;
}

async function requestGoogleDriveToken(clientId: string): Promise<string> {
  await loadGoogleIdentityScript();
  const win = window as unknown as { google?: GoogleIdentityGlobal };
  const oauth2 = win.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error('Google OAuth tidak tersedia di browser ini.');
  }

  return new Promise((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: 'https://www.googleapis.com/auth/drive.file',
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(
            new Error(resp.error_description || resp.error || 'Login Google dibatalkan.'),
          );
          return;
        }
        resolve(resp.access_token);
      },
    });
    client.requestAccessToken({ prompt: '' });
  });
}

async function findGoogleDriveFileId(
  accessToken: string,
  fileName: string,
): Promise<string | null> {
  const escaped = fileName.replace(/'/g, "\\'");
  const q = encodeURIComponent(`name='${escaped}' and trashed=false`);
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,modifiedTime)&orderBy=modifiedTime desc`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );
  if (!res.ok) {
    throw new Error(`Gagal mencari file di Google Drive (${res.status})`);
  }
  const data = (await res.json()) as { files?: Array<{ id: string }> };
  return data.files?.[0]?.id ?? null;
}

export async function pushToGoogleDrive(
  settings: SyncSettings,
  payload: SyncPayload,
): Promise<void> {
  if (settings.gdriveMode === 'apps_script') {
    const url = settings.gdriveAppsScriptUrl.trim();
    if (!url) throw new Error('URL Google Apps Script Web App wajib diisi.');
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      throw new Error(`Gagal upload via Apps Script (${res.status})`);
    }
    return;
  }

  const clientId = settings.gdriveClientId.trim();
  if (!clientId) {
    throw new Error('Google OAuth Client ID wajib diisi.');
  }
  const fileName = settings.gdriveFileName.trim() || 'gtag-backup.json';
  const token = await requestGoogleDriveToken(clientId);
  const existingId = await findGoogleDriveFileId(token, fileName);

  const boundary = '-------gtag_drive_boundary';
  const metadata = existingId
    ? { name: fileName }
    : { name: fileName, mimeType: 'application/json' };
  const multipartBody = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    'Content-Type: application/json',
    '',
    JSON.stringify(payload, null, 2),
    `--${boundary}--`,
  ].join('\r\n');

  const uploadUrl = existingId
    ? `https://www.googleapis.com/upload/drive/v3/files/${existingId}?uploadType=multipart`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';

  const res = await fetch(uploadUrl, {
    method: existingId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: multipartBody,
  });

  if (!res.ok) {
    throw new Error(`Gagal upload ke Google Drive (${res.status}): ${await res.text()}`);
  }
}

export async function pullFromGoogleDrive(
  settings: SyncSettings,
): Promise<Partial<SyncPayload>> {
  if (settings.gdriveMode === 'apps_script') {
    const url = settings.gdriveAppsScriptUrl.trim();
    if (!url) throw new Error('URL Google Apps Script Web App wajib diisi.');
    const res = await fetch(url, { method: 'GET' });
    if (!res.ok) {
      throw new Error(`Gagal muat via Apps Script (${res.status})`);
    }
    return (await res.json()) as Partial<SyncPayload>;
  }

  const clientId = settings.gdriveClientId.trim();
  if (!clientId) {
    throw new Error('Google OAuth Client ID wajib diisi.');
  }
  const fileName = settings.gdriveFileName.trim() || 'gtag-backup.json';
  const token = await requestGoogleDriveToken(clientId);
  const existingId = await findGoogleDriveFileId(token, fileName);
  if (!existingId) {
    throw new Error(`File "${fileName}" belum ditemukan di Google Drive.`);
  }

  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${existingId}?alt=media`,
    {
      headers: { Authorization: `Bearer ${token}` },
    },
  );
  if (!res.ok) {
    throw new Error(`Gagal mengunduh file Google Drive (${res.status})`);
  }
  return (await res.json()) as Partial<SyncPayload>;
}

export function buildSyncPayload(
  markers: SurveyMarker[],
  cables: CableTag[],
  categories: SurveyCategory[],
  clusters: ClusterBoundary[] = [],
): SyncPayload {
  return {
    version: 3,
    exportedAt: new Date().toISOString(),
    markers,
    cables,
    clusters,
    categories,
  };
}
