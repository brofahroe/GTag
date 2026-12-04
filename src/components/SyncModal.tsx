import { useState } from 'react';
import {
  Check,
  Cloud,
  CloudDownload,
  CloudUpload,
  Copy,
  Database,
  HardDrive,
  Server,
  X,
} from 'lucide-react';
import type {
  ClusterBoundary,
  HomePassTag,
  SurveyCategory,
  SurveyFolder,
  SurveyMarker,
  SyncProviderTab,
  SyncSettings,
} from '../types/survey';
import {
  FIREBASE_CONFIG,
  FIRESTORE_RULES_SNIPPET,
  pullAllFromFirebase,
  pushAllToFirebase,
} from '../utils/firebase';
import {
  GOOGLE_APPS_SCRIPT_SNIPPET,
  SUPABASE_SCHEMA_SQL,
  buildSyncPayload,
  loadSyncSettings,
  pullFromGoogleDrive,
  pullFromNextcloud,
  pullFromRestApi,
  pullFromSupabase,
  pushToGoogleDrive,
  pushToNextcloud,
  pushToRestApi,
  pushToSupabase,
  saveSyncSettings,
} from '../utils/sync';

interface SyncModalProps {
  markers: SurveyMarker[];
  homepasses: HomePassTag[];
  clusters: ClusterBoundary[];
  folders: SurveyFolder[];
  categories: SurveyCategory[];
  onMergeRemoteData: (data: {
    markers?: SurveyMarker[];
    homepasses?: HomePassTag[];
    clusters?: ClusterBoundary[];
    folders?: SurveyFolder[];
  }) => Promise<void>;
  onAutoSyncChange?: (enabled: boolean) => void;
  onClose: () => void;
}

export function SyncModal({
  markers,
  homepasses,
  clusters,
  folders,
  categories,
  onMergeRemoteData,
  onAutoSyncChange,
  onClose,
}: SyncModalProps) {
  const [tab, setTab] = useState<SyncProviderTab>('database');
  const [settings, setSettings] = useState<SyncSettings>(() => loadSyncSettings());
  const [busy, setBusy] = useState<'push' | 'pull' | null>(null);
  const [statusMsg, setStatusMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [copiedSnippet, setCopiedSnippet] = useState<string | null>(null);

  const updateField = <K extends keyof SyncSettings>(
    key: K,
    value: SyncSettings[K],
  ) => {
    setSettings((prev) => {
      const next = { ...prev, [key]: value };
      saveSyncSettings(next);
      return next;
    });
  };

  const handleCopy = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSnippet(label);
      setTimeout(() => setCopiedSnippet(null), 2200);
    } catch {
      alert('Gagal menyalin ke clipboard.');
    }
  };

  const handlePush = async () => {
    setBusy('push');
    setStatusMsg(null);
    saveSyncSettings(settings);
    const payload = buildSyncPayload(
      markers,
      categories,
      homepasses,
      clusters,
      folders,
    );
    try {
      if (tab === 'database') {
        if (settings.databaseMode === 'firebase') {
          const count = await pushAllToFirebase(
            markers,
            homepasses,
            clusters,
            folders,
          );
          setStatusMsg({
            type: 'success',
            text: `Berhasil simpan ${count.folders} folder, ${count.markers} titik, ${count.homepasses} HomePass & ${count.clusters} cluster ke Firebase Firestore (${FIREBASE_CONFIG.projectId}).`,
          });
        } else if (settings.databaseMode === 'supabase') {
          const count = await pushToSupabase(settings, payload);
          setStatusMsg({
            type: 'success',
            text: `Berhasil simpan ${count.markers} titik & ${count.clusters} cluster ke Supabase.`,
          });
        } else {
          await pushToRestApi(settings, payload);
          setStatusMsg({
            type: 'success',
            text: `Berhasil kirim ${markers.length} titik, ${homepasses.length} HomePass & ${clusters.length} cluster ke REST API.`,
          });
        }
      } else if (tab === 'nextcloud') {
        await pushToNextcloud(settings, payload);
        setStatusMsg({
          type: 'success',
          text: `Berhasil upload backup (${markers.length} titik, ${homepasses.length} HomePass, ${clusters.length} cluster) ke Nextcloud.`,
        });
      } else {
        await pushToGoogleDrive(settings, payload);
        setStatusMsg({
          type: 'success',
          text: `Berhasil simpan backup (${markers.length} titik, ${homepasses.length} HomePass, ${clusters.length} cluster) ke Google Drive.`,
        });
      }
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan data ke cloud.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handlePull = async () => {
    setBusy('pull');
    setStatusMsg(null);
    saveSyncSettings(settings);
    try {
      let result: {
        markers?: SurveyMarker[];
        homepasses?: HomePassTag[];
        clusters?: ClusterBoundary[];
        folders?: SurveyFolder[];
      };
      if (tab === 'database') {
        result =
          settings.databaseMode === 'firebase'
            ? await pullAllFromFirebase()
            : settings.databaseMode === 'supabase'
              ? await pullFromSupabase(settings)
              : await pullFromRestApi(settings);
      } else if (tab === 'nextcloud') {
        result = await pullFromNextcloud(settings);
      } else {
        result = await pullFromGoogleDrive(settings);
      }

      const mCount = Array.isArray(result.markers) ? result.markers.length : 0;
      const hpCount = Array.isArray(result.homepasses)
        ? result.homepasses.length
        : 0;
      const clCount = Array.isArray(result.clusters) ? result.clusters.length : 0;
      await onMergeRemoteData(result);
      setStatusMsg({
        type: 'success',
        text: `Berhasil sinkronisasi ${mCount} titik, ${hpCount} HomePass & ${clCount} cluster ke penyimpanan lokal.`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal mengambil data dari cloud.',
      });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15,23,42,0.55)',
        zIndex: 2000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 14,
      }}
    >
      <div
        style={{
          background: '#ffffff',
          borderRadius: 14,
          width: '100%',
          maxWidth: 540,
          maxHeight: '90dvh',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 24px 60px rgba(15,23,42,0.28)',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '14px 16px',
            borderBottom: '1px solid #e2e8f0',
            background: '#0f172a',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Cloud size={18} color="#60a5fa" />
            <div>
              <div style={{ fontWeight: 700, fontSize: 15 }}>
                Penyimpanan &amp; Sinkronisasi
              </div>
              <div style={{ fontSize: 11, color: '#94a3b8' }}>
                Lokal: {folders.length} Folder • {markers.length} Titik •{' '}
                {homepasses.length} HP • {clusters.length} Cluster
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#cbd5e1',
              cursor: 'pointer',
              padding: 4,
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Provider Tabs */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: 6,
            padding: 10,
            background: '#f8fafc',
            borderBottom: '1px solid #e2e8f0',
          }}
        >
          <button
            type="button"
            onClick={() => {
              setTab('database');
              setStatusMsg(null);
            }}
            style={providerTabStyle(tab === 'database')}
          >
            <Database size={14} /> Database
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('nextcloud');
              setStatusMsg(null);
            }}
            style={providerTabStyle(tab === 'nextcloud')}
          >
            <Server size={14} /> Nextcloud
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('gdrive');
              setStatusMsg(null);
            }}
            style={providerTabStyle(tab === 'gdrive')}
          >
            <HardDrive size={14} /> Google Drive
          </button>
        </div>

        {/* Body */}
        <div
          style={{
            padding: 16,
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          {tab === 'database' && (
            <>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  onClick={() => updateField('databaseMode', 'firebase')}
                  style={subModeBtnStyle(settings.databaseMode === 'firebase')}
                >
                  Firebase (Firestore)
                </button>
                <button
                  type="button"
                  onClick={() => updateField('databaseMode', 'supabase')}
                  style={subModeBtnStyle(settings.databaseMode === 'supabase')}
                >
                  Supabase
                </button>
                <button
                  type="button"
                  onClick={() => updateField('databaseMode', 'rest')}
                  style={subModeBtnStyle(settings.databaseMode === 'rest')}
                >
                  REST API
                </button>
              </div>

              {settings.databaseMode === 'firebase' ? (
                <>
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: 8,
                      background: '#eff6ff',
                      border: '1px solid #bfdbfe',
                      fontSize: 12.5,
                      color: '#1e3a8a',
                    }}
                  >
                    <div style={{ fontWeight: 700, marginBottom: 4 }}>
                      Firebase Terhubung: <code>{FIREBASE_CONFIG.projectId}</code>
                    </div>
                    <div style={{ fontSize: 11.5, color: '#1d4ed8' }}>
                      Koleksi Firestore: <code>markers</code>, <code>homepasses</code>{' '}
                      &amp; <code>clusters</code> (foto dokumentasi disimpan otomatis di
                      sub-koleksi <code>photos</code> agar tetap aman di paket Spark Gratis).
                    </div>
                  </div>

                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '9px 12px',
                      borderRadius: 8,
                      border: '1px solid #e2e8f0',
                      background: '#ffffff',
                      cursor: 'pointer',
                      fontSize: 12.5,
                      fontWeight: 600,
                      color: '#0f172a',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={settings.firebaseAutoSync}
                      onChange={(e) => {
                        const enabled = e.target.checked;
                        updateField('firebaseAutoSync', enabled);
                        onAutoSyncChange?.(enabled);
                      }}
                    />
                    Auto-Sync otomatis ke Firebase setiap simpan / ubah / hapus
                  </label>

                  <div style={infoBoxStyle}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        marginBottom: 4,
                      }}
                    >
                      <strong>Firestore Security Rules</strong>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy('firestore_rules', FIRESTORE_RULES_SNIPPET)
                        }
                        style={copyBtnStyle}
                      >
                        {copiedSnippet === 'firestore_rules' ? (
                          <>
                            <Check size={12} /> Tersalin
                          </>
                        ) : (
                          <>
                            <Copy size={12} /> Salin Rules
                          </>
                        )}
                      </button>
                    </div>
                    <div style={{ fontSize: 11.5, color: '#475569' }}>
                      Pastikan <strong>Cloud Firestore</strong> sudah dibuat di
                      Firebase Console (<em>Build → Firestore Database → Create database</em>).
                    </div>
                  </div>
                </>
              ) : settings.databaseMode === 'supabase' ? (
                <>
                  <div>
                    <label style={labelStyle}>Supabase Project URL</label>
                    <input
                      type="url"
                      value={settings.supabaseUrl}
                      onChange={(e) => updateField('supabaseUrl', e.target.value)}
                      placeholder="https://xxxxx.supabase.co"
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Supabase Anon / Publishable Key</label>
                    <input
                      type="password"
                      value={settings.supabaseAnonKey}
                      onChange={(e) =>
                        updateField('supabaseAnonKey', e.target.value)
                      }
                      placeholder="eyJhbGciOi..."
                      style={inputStyle}
                    />
                  </div>
                  <div style={infoBoxStyle}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        marginBottom: 4,
                      }}
                    >
                      <strong>Setup Tabel Supabase (`gtag_markers` &amp; `gtag_clusters`)</strong>
                      <button
                        type="button"
                        onClick={() => handleCopy('sql', SUPABASE_SCHEMA_SQL)}
                        style={copyBtnStyle}
                      >
                        {copiedSnippet === 'sql' ? (
                          <>
                            <Check size={12} /> Tersalin
                          </>
                        ) : (
                          <>
                            <Copy size={12} /> Salin SQL
                          </>
                        )}
                      </button>
                    </div>
                    <div style={{ fontSize: 11.5, color: '#475569' }}>
                      Tempel SQL di <em>Supabase Dashboard → SQL Editor</em> untuk
                      membuat tabel Titik &amp; Boundary Cluster.
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label style={labelStyle}>URL Endpoint REST API</label>
                    <input
                      type="url"
                      value={settings.restEndpoint}
                      onChange={(e) => updateField('restEndpoint', e.target.value)}
                      placeholder="https://api.domain-anda.com/gtag/sync"
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Bearer Token / API Key (Opsional)</label>
                    <input
                      type="password"
                      value={settings.restAuthToken}
                      onChange={(e) => updateField('restAuthToken', e.target.value)}
                      placeholder="Token autentikasi..."
                      style={inputStyle}
                    />
                  </div>
                  <div style={infoBoxStyle}>
                    <strong>Format Payload JSON:</strong> <code>POST</code> mengirim{' '}
                    <code>{`{ markers, clusters, categories, exportedAt }`}</code>, dan{' '}
                    <code>GET</code> mengembalikan struktur JSON yang sama.
                  </div>
                </>
              )}
            </>
          )}

          {tab === 'nextcloud' && (
            <>
              <div>
                <label style={labelStyle}>URL Server Nextcloud</label>
                <input
                  type="url"
                  value={settings.nextcloudUrl}
                  onChange={(e) => updateField('nextcloudUrl', e.target.value)}
                  placeholder="https://cloud.domain-anda.com"
                  style={inputStyle}
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label style={labelStyle}>Username</label>
                  <input
                    type="text"
                    value={settings.nextcloudUsername}
                    onChange={(e) =>
                      updateField('nextcloudUsername', e.target.value)
                    }
                    placeholder="username"
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={labelStyle}>App Password</label>
                  <input
                    type="password"
                    value={settings.nextcloudPassword}
                    onChange={(e) =>
                      updateField('nextcloudPassword', e.target.value)
                    }
                    placeholder="xxxxx-xxxxx-xxxxx"
                    style={inputStyle}
                  />
                </div>
              </div>
              <div>
                <label style={labelStyle}>Path File di Nextcloud</label>
                <input
                  type="text"
                  value={settings.nextcloudPath}
                  onChange={(e) => updateField('nextcloudPath', e.target.value)}
                  placeholder="GTag/gtag-backup.json"
                  style={inputStyle}
                />
              </div>
              <div style={infoBoxStyle}>
                Menggunakan <strong>Nextcloud WebDAV</strong> (
                <code>/remote.php/dav/files/USER/...</code>). Buat App Password di{' '}
                <em>Nextcloud → Personal Settings → Security</em>.
              </div>
            </>
          )}

          {tab === 'gdrive' && (
            <>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  onClick={() => updateField('gdriveMode', 'oauth')}
                  style={subModeBtnStyle(settings.gdriveMode === 'oauth')}
                >
                  Google Drive API (OAuth)
                </button>
                <button
                  type="button"
                  onClick={() => updateField('gdriveMode', 'apps_script')}
                  style={subModeBtnStyle(settings.gdriveMode === 'apps_script')}
                >
                  Apps Script Web App
                </button>
              </div>

              {settings.gdriveMode === 'oauth' ? (
                <>
                  <div>
                    <label style={labelStyle}>Google OAuth 2.0 Client ID</label>
                    <input
                      type="text"
                      value={settings.gdriveClientId}
                      onChange={(e) =>
                        updateField('gdriveClientId', e.target.value)
                      }
                      placeholder="1234567890-xxxx.apps.googleusercontent.com"
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Nama File Backup di Drive</label>
                    <input
                      type="text"
                      value={settings.gdriveFileName}
                      onChange={(e) =>
                        updateField('gdriveFileName', e.target.value)
                      }
                      placeholder="gtag-backup.json"
                      style={inputStyle}
                    />
                  </div>
                  <div style={infoBoxStyle}>
                    Aktifkan <strong>Google Drive API</strong> di Google Cloud Console
                    dan tambahkan origin aplikasi ini ke{' '}
                    <em>Authorized JavaScript origins</em>.
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label style={labelStyle}>URL Web App Google Apps Script</label>
                    <input
                      type="url"
                      value={settings.gdriveAppsScriptUrl}
                      onChange={(e) =>
                        updateField('gdriveAppsScriptUrl', e.target.value)
                      }
                      placeholder="https://script.google.com/macros/s/.../exec"
                      style={inputStyle}
                    />
                  </div>
                  <div style={infoBoxStyle}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        marginBottom: 4,
                      }}
                    >
                      <strong>Cara cepat tanpa Google Cloud OAuth</strong>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy('gas', GOOGLE_APPS_SCRIPT_SNIPPET)
                        }
                        style={copyBtnStyle}
                      >
                        {copiedSnippet === 'gas' ? (
                          <>
                            <Check size={12} /> Tersalin
                          </>
                        ) : (
                          <>
                            <Copy size={12} /> Salin Script
                          </>
                        )}
                      </button>
                    </div>
                    <div style={{ fontSize: 11.5, color: '#475569' }}>
                      Tempel di <em>script.google.com</em> lalu pilih{' '}
                      <em>Deploy → New deployment → Web app</em>.
                    </div>
                  </div>
                </>
              )}
            </>
          )}

          {statusMsg && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 8,
                fontSize: 12.5,
                fontWeight: 500,
                background:
                  statusMsg.type === 'success' ? '#ecfdf5' : '#fef2f2',
                color: statusMsg.type === 'success' ? '#047857' : '#b91c1c',
                border:
                  statusMsg.type === 'success'
                    ? '1px solid #a7f3d0'
                    : '1px solid #fecaca',
              }}
            >
              {statusMsg.text}
            </div>
          )}

          {/* Action Buttons */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, paddingTop: 4 }}>
            <button
              type="button"
              disabled={busy !== null}
              onClick={handlePush}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                padding: '11px 12px',
                borderRadius: 8,
                border: 'none',
                background: '#2563eb',
                color: '#ffffff',
                fontWeight: 600,
                fontSize: 13,
                cursor: busy ? 'wait' : 'pointer',
                opacity: busy ? 0.7 : 1,
              }}
            >
              <CloudUpload size={16} />
              {busy === 'push' ? 'Menyimpan...' : 'Simpan ke Cloud'}
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={handlePull}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                padding: '11px 12px',
                borderRadius: 8,
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                color: '#0f172a',
                fontWeight: 600,
                fontSize: 13,
                cursor: busy ? 'wait' : 'pointer',
                opacity: busy ? 0.7 : 1,
              }}
            >
              <CloudDownload size={16} />
              {busy === 'pull' ? 'Memuat...' : 'Muat dari Cloud'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

const providerTabStyle = (active: boolean): React.CSSProperties => ({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 5,
  padding: '8px 10px',
  borderRadius: 8,
  border: active ? '1px solid #2563eb' : '1px solid #e2e8f0',
  background: active ? '#2563eb' : '#ffffff',
  color: active ? '#ffffff' : '#334155',
  fontSize: 12.5,
  fontWeight: 600,
  cursor: 'pointer',
});

const subModeBtnStyle = (active: boolean): React.CSSProperties => ({
  flex: 1,
  padding: '7px 10px',
  borderRadius: 8,
  border: active ? '1.5px solid #0f172a' : '1px solid #cbd5e1',
  background: active ? '#0f172a' : '#f8fafc',
  color: active ? '#ffffff' : '#334155',
  fontSize: 12,
  fontWeight: 600,
  cursor: 'pointer',
});

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: 12,
  fontWeight: 600,
  color: '#334155',
  marginBottom: 4,
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '8px 10px',
  borderRadius: 8,
  border: '1px solid #cbd5e1',
  fontSize: 13,
  outline: 'none',
  background: '#ffffff',
  color: '#0f172a',
};

const infoBoxStyle: React.CSSProperties = {
  padding: '10px 12px',
  borderRadius: 8,
  background: '#f8fafc',
  border: '1px solid #e2e8f0',
  fontSize: 12,
  color: '#334155',
  lineHeight: 1.45,
};

const copyBtnStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  padding: '3px 8px',
  borderRadius: 6,
  border: '1px solid #cbd5e1',
  background: '#ffffff',
  color: '#0f172a',
  fontSize: 11,
  fontWeight: 600,
  cursor: 'pointer',
};
