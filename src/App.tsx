import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  Camera,
  Crosshair,
  Download,
  Filter,
  Layers,
  MapPin,
  Menu,
  MousePointer,
  Navigation,
  Plus,
  Search,
  Settings,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  STATUS_COLORS,
  STATUS_LABELS,
  type BaseMapType,
  type SurveyCategory,
  type SurveyMarker,
  type SurveyStatus,
  type UserLocation,
} from './types/survey';
import {
  bulkSaveMarkers,
  clearAllMarkers,
  deleteCategory,
  deleteMarker,
  getAllCategories,
  getAllMarkers,
  saveCategory,
  saveMarker,
} from './utils/db';
import {
  exportToCSV,
  exportToGeoJSON,
  exportToKML,
  importFromCSV,
  importFromGeoJSON,
  importFromKML,
  triggerDownload,
} from './utils/io';
import { SurveyMap } from './components/SurveyMap';
import { MarkerDrawer } from './components/MarkerDrawer';
import { CategoryModal } from './components/CategoryModal';

function getNextPoleTitle(existingMarkers: SurveyMarker[]): string {
  let maxNum = 0;
  for (const m of existingMarkers) {
    const match = /^NewPole#(\d+)$/i.exec(m.title.trim());
    if (match) {
      const n = Number(match[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  const nextNum = Math.max(maxNum + 1, existingMarkers.length + 1);
  return `NewPole#${nextNum}`;
}

function createEmptyMarker(
  lat: number,
  lng: number,
  categories: SurveyCategory[],
  existingMarkers: SurveyMarker[],
): SurveyMarker {
  const defaultCat = categories[0] ?? {
    id: 'np7m2',
    name: 'NP7m2',
    color: '#2563eb',
  };
  const now = new Date().toISOString();
  return {
    id:
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `mk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: getNextPoleTitle(existingMarkers),
    description: '',
    lat,
    lng,
    categoryId: defaultCat.id,
    color: defaultCat.color,
    tags: [],
    status: 'pending',
    surveyor: '',
    customFields: [],
    photos: [],
    createdAt: now,
    updatedAt: now,
  };
}

export default function App() {
  const [markers, setMarkers] = useState<SurveyMarker[]>([]);
  const [categories, setCategories] = useState<SurveyCategory[]>([]);
  const [loading, setLoading] = useState(true);

  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true,
  );
  const [installPrompt, setInstallPrompt] = useState<{
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
  } | null>(null);
  const [addMode, setAddMode] = useState(false);
  const [baseMap, setBaseMap] = useState<BaseMapType>('osm');
  const [selectedMarkerId, setSelectedMarkerId] = useState<string | null>(null);
  const [draftMarker, setDraftMarker] = useState<SurveyMarker | null>(null);
  const [flyToTarget, setFlyToTarget] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    ts: number;
  } | null>(null);
  const [userLocation, setUserLocation] = useState<UserLocation | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterTag, setFilterTag] = useState<string>('all');

  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const watchIdRef = useRef<number | null>(null);

  const startLocationWatch = useCallback(() => {
    if (!navigator.geolocation || watchIdRef.current !== null) return;
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        setUserLocation({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          timestamp: pos.timestamp || Date.now(),
        });
      },
      () => {
        if (watchIdRef.current !== null) {
          navigator.geolocation.clearWatch(watchIdRef.current);
          watchIdRef.current = null;
        }
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 },
    );
  }, []);

  useEffect(() => {
    startLocationWatch();
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [startLocationWatch]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(
        e as unknown as {
          prompt: () => Promise<void>;
          userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
        },
      );
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  useEffect(() => {
    async function init() {
      const [loadedCats, loadedMarkers] = await Promise.all([
        getAllCategories(),
        getAllMarkers(),
      ]);
      setCategories(loadedCats);
      setMarkers(loadedMarkers);
      setLoading(false);
    }
    void init();
  }, []);

  const allKnownTags = useMemo(() => {
    const set = new Set<string>();
    for (const m of markers) {
      for (const t of m.tags) {
        if (t.trim()) set.add(t.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [markers]);

  const filteredMarkers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return markers.filter((m) => {
      if (filterCategory !== 'all' && m.categoryId !== filterCategory) {
        return false;
      }
      if (filterStatus !== 'all' && m.status !== filterStatus) {
        return false;
      }
      if (filterTag !== 'all' && !m.tags.includes(filterTag)) {
        return false;
      }
      if (!q) return true;
      const inTitle = m.title.toLowerCase().includes(q);
      const inDesc = m.description.toLowerCase().includes(q);
      const inSurveyor = m.surveyor.toLowerCase().includes(q);
      const inTags = m.tags.some((t) => t.toLowerCase().includes(q));
      const inFields = m.customFields.some(
        (f) =>
          f.key.toLowerCase().includes(q) || f.value.toLowerCase().includes(q),
      );
      return inTitle || inDesc || inSurveyor || inTags || inFields;
    });
  }, [markers, searchQuery, filterCategory, filterStatus, filterTag]);

  const activeMarker = useMemo(() => {
    if (draftMarker) return draftMarker;
    if (!selectedMarkerId) return null;
    return markers.find((m) => m.id === selectedMarkerId) ?? null;
  }, [draftMarker, selectedMarkerId, markers]);

  const handleMapClick = (lat: number, lng: number) => {
    if (!addMode) return;
    const newMarker = createEmptyMarker(lat, lng, categories, markers);
    setDraftMarker(newMarker);
    setSelectedMarkerId(null);
    setAddMode(false);
  };

  const handleSelectMarker = (id: string) => {
    setDraftMarker(null);
    setSelectedMarkerId(id);
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setSidebarOpen(false);
    }
    const found = markers.find((m) => m.id === id);
    if (found) {
      setFlyToTarget({ lat: found.lat, lng: found.lng, ts: Date.now() });
    }
  };

  const handleSaveMarker = async (saved: SurveyMarker) => {
    await saveMarker(saved);
    setMarkers((prev) => {
      const exists = prev.some((m) => m.id === saved.id);
      if (exists) {
        return prev.map((m) => (m.id === saved.id ? saved : m));
      }
      return [saved, ...prev];
    });
    setDraftMarker(null);
    setSelectedMarkerId(saved.id);
    showToast(`Titik "${saved.title}" disimpan`);
  };

  const handleDeleteMarker = async (id: string) => {
    await deleteMarker(id);
    setMarkers((prev) => prev.filter((m) => m.id !== id));
    if (selectedMarkerId === id) setSelectedMarkerId(null);
    showToast('Titik dihapus');
  };

  const handleMarkerDragEnd = async (id: string, lat: number, lng: number) => {
    const target = markers.find((m) => m.id === id);
    if (!target) return;
    const updated: SurveyMarker = {
      ...target,
      lat,
      lng,
      updatedAt: new Date().toISOString(),
    };
    await saveMarker(updated);
    setMarkers((prev) => prev.map((m) => (m.id === id ? updated : m)));
    showToast('Posisi titik diperbarui');
  };

  const handleLocateMe = (dropPin: boolean) => {
    if (!navigator.geolocation) {
      showToast('Browser tidak mendukung GPS/Geolocation');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        setUserLocation({
          lat: latitude,
          lng: longitude,
          accuracy,
          timestamp: pos.timestamp || Date.now(),
        });
        startLocationWatch();
        setFlyToTarget({
          lat: latitude,
          lng: longitude,
          zoom: 18,
          ts: Date.now(),
        });
        if (dropPin) {
          setDraftMarker(createEmptyMarker(latitude, longitude, categories, markers));
          setSelectedMarkerId(null);
          setAddMode(false);
        }
      },
      (err) => {
        showToast(`Gagal mendapatkan lokasi GPS: ${err.message}`);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const handleExport = (format: 'geojson' | 'kml' | 'csv') => {
    setShowExportMenu(false);
    const target = filteredMarkers;
    if (target.length === 0) {
      showToast('Tidak ada titik untuk diekspor');
      return;
    }
    const stamp = new Date().toISOString().slice(0, 10);
    if (format === 'geojson') {
      triggerDownload(
        exportToGeoJSON(target, categories),
        `gtag-markers-${stamp}.geojson`,
        'application/geo+json',
      );
    } else if (format === 'kml') {
      triggerDownload(
        exportToKML(target, categories),
        `gtag-markers-${stamp}.kml`,
        'application/vnd.google-earth.kml+xml',
      );
    } else {
      triggerDownload(
        exportToCSV(target, categories),
        `gtag-markers-${stamp}.csv`,
        'text/csv;charset=utf-8',
      );
    }
    showToast(`Berhasil ekspor ${target.length} titik (${format.toUpperCase()})`);
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const lower = file.name.toLowerCase();
      let imported: SurveyMarker[] = [];
      if (lower.endsWith('.geojson') || lower.endsWith('.json')) {
        imported = importFromGeoJSON(text, categories);
      } else if (lower.endsWith('.kml')) {
        imported = importFromKML(text, categories);
      } else if (lower.endsWith('.csv')) {
        imported = importFromCSV(text, categories);
      } else {
        throw new Error('Format file harus .geojson, .json, .kml, atau .csv');
      }

      if (imported.length === 0) {
        showToast('Tidak ada titik Point valid yang ditemukan di file');
        return;
      }

      await bulkSaveMarkers(imported);
      setMarkers((prev) => [...imported, ...prev]);
      setFlyToTarget({
        lat: imported[0].lat,
        lng: imported[0].lng,
        zoom: 14,
        ts: Date.now(),
      });
      showToast(`Berhasil impor ${imported.length} titik dari ${file.name}`);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Gagal mengimpor file');
    } finally {
      e.target.value = '';
    }
  };

  const handleAddCategory = async (cat: SurveyCategory) => {
    await saveCategory(cat);
    setCategories((prev) => [...prev, cat]);
  };

  const handleDeleteCategory = async (id: string) => {
    await deleteCategory(id);
    setCategories((prev) => prev.filter((c) => c.id !== id));
  };

  const handleClearAll = async () => {
    if (markers.length === 0) return;
    if (!confirm(`Hapus semua ${markers.length} titik survey dari penyimpanan lokal?`)) {
      return;
    }
    await clearAllMarkers();
    setMarkers([]);
    setSelectedMarkerId(null);
    setDraftMarker(null);
    showToast('Semua data titik dihapus');
  };

  const catMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );

  return (
    <div className="app-shell">
      {/* Sidebar */}
      {sidebarOpen && (
        <>
          <div
            className="sidebar-backdrop"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="sidebar-panel">
          {/* Header */}
          <div
            style={{
              padding: '14px 16px',
              borderBottom: '1px solid #e2e8f0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              background: '#0f172a',
              color: '#ffffff',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  background: '#2563eb',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <MapPin size={18} color="#ffffff" />
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: 15, lineHeight: 1.2 }}>
                  GTag
                </div>
                <div style={{ fontSize: 11, color: '#94a3b8' }}>
                  Survey &amp; Tagging Lapangan
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              style={{
                background: 'transparent',
                border: 'none',
                color: '#cbd5e1',
                cursor: 'pointer',
                padding: 4,
              }}
              title="Sembunyikan panel"
            >
              <X size={18} />
            </button>
          </div>

          {/* Search & Filters */}
          <div
            style={{
              padding: 12,
              borderBottom: '1px solid #e2e8f0',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              background: '#f8fafc',
            }}
          >
            <div style={{ position: 'relative' }}>
              <Search
                size={15}
                color="#64748b"
                style={{ position: 'absolute', left: 10, top: 10 }}
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari judul, tag, surveyor, atribut..."
                style={{
                  width: '100%',
                  padding: '8px 30px 8px 32px',
                  borderRadius: 8,
                  border: '1px solid #cbd5e1',
                  fontSize: 13,
                  background: '#ffffff',
                }}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  style={{
                    position: 'absolute',
                    right: 8,
                    top: 8,
                    background: 'transparent',
                    border: 'none',
                    cursor: 'pointer',
                    color: '#64748b',
                  }}
                >
                  <X size={15} />
                </button>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              <select
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                style={filterSelectStyle}
              >
                <option value="all">Semua Kategori</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                style={filterSelectStyle}
              >
                <option value="all">Semua Status</option>
                {(Object.keys(STATUS_LABELS) as SurveyStatus[]).map((st) => (
                  <option key={st} value={st}>
                    {STATUS_LABELS[st]}
                  </option>
                ))}
              </select>
            </div>

            {allKnownTags.length > 0 && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  overflowX: 'auto',
                  paddingBottom: 2,
                }}
              >
                <Filter size={13} color="#64748b" style={{ flexShrink: 0 }} />
                <button
                  type="button"
                  onClick={() => setFilterTag('all')}
                  style={tagChipStyle(filterTag === 'all')}
                >
                  Semua Tag
                </button>
                {allKnownTags.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() =>
                      setFilterTag((prev) => (prev === t ? 'all' : t))
                    }
                    style={tagChipStyle(filterTag === t)}
                  >
                    #{t}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Count & Quick Actions */}
          <div
            style={{
              padding: '8px 12px',
              borderBottom: '1px solid #e2e8f0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: 12,
              color: '#475569',
            }}
          >
            <span>
              Menampilkan <strong>{filteredMarkers.length}</strong> dari{' '}
              <strong>{markers.length}</strong> titik
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                onClick={() => setShowCategoryModal(true)}
                style={textActionStyle}
                title="Kelola kategori"
              >
                <Settings size={13} /> Kategori
              </button>
              {markers.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearAll}
                  style={{ ...textActionStyle, color: '#dc2626' }}
                  title="Hapus semua titik"
                >
                  <Trash2 size={13} /> Reset
                </button>
              )}
            </div>
          </div>

          {/* Marker List */}
          <div style={{ flex: 1, overflowY: 'auto', padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {loading ? (
              <div style={emptyStateStyle}>Memuat data survey lokal...</div>
            ) : filteredMarkers.length === 0 ? (
              <div style={emptyStateStyle}>
                <MapPin size={28} color="#94a3b8" style={{ marginBottom: 8 }} />
                <div style={{ fontWeight: 600, color: '#334155', marginBottom: 4 }}>
                  {markers.length === 0
                    ? 'Belum ada titik survey'
                    : 'Tidak ada titik yang cocok'}
                </div>
                <div style={{ fontSize: 12, color: '#64748b' }}>
                  {markers.length === 0
                    ? 'Klik "Tambah Titik" di atas peta lalu klik lokasi di peta, atau impor GeoJSON / KML / CSV.'
                    : 'Ubah kata kunci pencarian atau filter kategori/status/tag.'}
                </div>
              </div>
            ) : (
              filteredMarkers.map((m) => {
                const cat = catMap.get(m.categoryId);
                const isSelected = m.id === selectedMarkerId;
                return (
                  <div
                    key={m.id}
                    onClick={() => handleSelectMarker(m.id)}
                    style={{
                      padding: '10px 12px',
                      borderRadius: 10,
                      border: isSelected
                        ? '1.5px solid #2563eb'
                        : '1px solid #e2e8f0',
                      background: isSelected ? '#eff6ff' : '#ffffff',
                      cursor: 'pointer',
                      transition: 'border-color 0.15s',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        justifyContent: 'space-between',
                        gap: 8,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span
                          style={{
                            width: 11,
                            height: 11,
                            borderRadius: '50%',
                            background: m.color,
                            flexShrink: 0,
                          }}
                        />
                        <span style={{ fontWeight: 600, fontSize: 13.5, color: '#0f172a' }}>
                          {m.title}
                        </span>
                      </div>
                      <span
                        style={{
                          fontSize: 10.5,
                          fontWeight: 600,
                          padding: '2px 7px',
                          borderRadius: 9999,
                          background: `${STATUS_COLORS[m.status]}1a`,
                          color: STATUS_COLORS[m.status],
                          flexShrink: 0,
                        }}
                      >
                        {STATUS_LABELS[m.status]}
                      </span>
                    </div>

                    <div
                      style={{
                        fontSize: 11.5,
                        color: '#64748b',
                        marginTop: 4,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        flexWrap: 'wrap',
                      }}
                    >
                      <span>{cat?.name ?? m.categoryId}</span>
                      <span>•</span>
                      <span>
                        {m.lat.toFixed(5)}, {m.lng.toFixed(5)}
                      </span>
                      {m.photos.length > 0 && (
                        <>
                          <span>•</span>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                            <Camera size={11} /> {m.photos.length}
                          </span>
                        </>
                      )}
                    </div>

                    {m.tags.length > 0 && (
                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          gap: 4,
                          marginTop: 6,
                        }}
                      >
                        {m.tags.map((t) => (
                          <span
                            key={t}
                            style={{
                              fontSize: 11,
                              padding: '1px 6px',
                              borderRadius: 9999,
                              background: '#f1f5f9',
                              color: '#334155',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 3,
                            }}
                          >
                            <Tag size={10} /> {t}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Import / Export Footer */}
          <div
            style={{
              padding: 12,
              borderTop: '1px solid #e2e8f0',
              background: '#f8fafc',
              display: 'flex',
              gap: 8,
              position: 'relative',
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".geojson,.json,.kml,.csv"
              onChange={handleImportFile}
              style={{ display: 'none' }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              style={footerBtnStyle}
            >
              <Upload size={14} /> Impor
            </button>

            <div style={{ flex: 1, position: 'relative' }}>
              <button
                type="button"
                onClick={() => setShowExportMenu((prev) => !prev)}
                style={{
                  ...footerBtnStyle,
                  width: '100%',
                  background: '#0f172a',
                  color: '#ffffff',
                  borderColor: '#0f172a',
                }}
              >
                <Download size={14} /> Ekspor ({filteredMarkers.length})
              </button>

              {showExportMenu && (
                <div
                  style={{
                    position: 'absolute',
                    bottom: '110%',
                    left: 0,
                    right: 0,
                    background: '#ffffff',
                    border: '1px solid #cbd5e1',
                    borderRadius: 8,
                    boxShadow: '0 10px 25px rgba(15,23,42,0.15)',
                    overflow: 'hidden',
                    zIndex: 50,
                  }}
                >
                  <button
                    type="button"
                    onClick={() => handleExport('geojson')}
                    style={exportItemStyle}
                  >
                    GeoJSON (.geojson)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExport('kml')}
                    style={exportItemStyle}
                  >
                    KML (.kml)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExport('csv')}
                    style={exportItemStyle}
                  >
                    CSV (.csv)
                  </button>
                </div>
              )}
            </div>
          </div>
          {installPrompt && (
            <div style={{ padding: '0 12px 12px', background: '#f8fafc' }}>
              <button
                type="button"
                onClick={async () => {
                  await installPrompt.prompt();
                  const choice = await installPrompt.userChoice;
                  if (choice.outcome === 'accepted') setInstallPrompt(null);
                }}
                style={{
                  ...footerBtnStyle,
                  width: '100%',
                  background: '#2563eb',
                  color: '#ffffff',
                  borderColor: '#2563eb',
                }}
              >
                <Download size={14} /> Install Aplikasi (PWA)
              </button>
            </div>
          )}
        </aside>
        </>
      )}

      {/* Map Container */}
      <main style={{ flex: 1, position: 'relative', height: '100%' }}>
        {/* Floating Top Toolbar */}
        <div className="top-toolbar">
          <div className="toolbar-actions">
            {!sidebarOpen && (
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                style={toolbarBtnStyle(false)}
              >
                <Menu size={16} /> Daftar ({markers.length})
              </button>
            )}

            <button
              type="button"
              onClick={() => setAddMode(false)}
              style={toolbarBtnStyle(!addMode)}
              title="Mode Jelajah"
            >
              <MousePointer size={15} />{' '}
              <span className="toolbar-btn-label-hide-mobile">Jelajah</span>
            </button>

            <button
              type="button"
              onClick={() => setAddMode((prev) => !prev)}
              style={toolbarBtnStyle(addMode)}
              title="Tambah Titik (Klik Peta)"
            >
              <Plus size={16} />{' '}
              <span className="toolbar-btn-label-hide-mobile">
                Tambah Titik (Klik Peta)
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleLocateMe(false)}
              style={toolbarBtnStyle(false)}
              title="Pusatkan peta ke lokasi GPS saya"
            >
              <Crosshair size={15} />{' '}
              <span className="toolbar-btn-label-hide-mobile">Lokasi Saya</span>
            </button>

            <button
              type="button"
              onClick={() => handleLocateMe(true)}
              style={toolbarBtnStyle(false)}
              title="Buat titik survey langsung di koordinat GPS saat ini"
            >
              <Navigation size={15} />{' '}
              <span className="toolbar-btn-label-hide-mobile">Tag di GPS</span>
            </button>
          </div>

          {/* Base Map Switcher */}
          <div
            style={{
              pointerEvents: 'auto',
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              background: '#ffffff',
              padding: 4,
              borderRadius: 10,
              boxShadow: '0 2px 10px rgba(15,23,42,0.12)',
              border: '1px solid #e2e8f0',
            }}
          >
            <Layers size={14} color="#64748b" style={{ margin: '0 4px' }} />
            {(
              [
                ['osm', 'Peta'],
                ['satellite', 'Satelit'],
                ['topo', 'Topo'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setBaseMap(key)}
                style={{
                  padding: '5px 10px',
                  borderRadius: 7,
                  border: 'none',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  background: baseMap === key ? '#2563eb' : 'transparent',
                  color: baseMap === key ? '#ffffff' : '#475569',
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Add-mode hint banner */}
        {addMode && (
          <div
            style={{
              position: 'absolute',
              top: 66,
              left: '50%',
              transform: 'translateX(-50%)',
              zIndex: 800,
              background: '#0f172a',
              color: '#ffffff',
              padding: '8px 14px',
              borderRadius: 9999,
              fontSize: 12.5,
              fontWeight: 500,
              boxShadow: '0 4px 16px rgba(15,23,42,0.25)',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <MapPin size={14} color="#60a5fa" />
            Klik di mana saja pada peta untuk menempatkan titik survey baru
            <button
              type="button"
              onClick={() => setAddMode(false)}
              style={{
                background: 'rgba(255,255,255,0.15)',
                border: 'none',
                color: '#ffffff',
                borderRadius: 9999,
                padding: '2px 8px',
                fontSize: 11,
                cursor: 'pointer',
              }}
            >
              Batal
            </button>
          </div>
        )}

        <SurveyMap
          markers={filteredMarkers}
          selectedMarkerId={selectedMarkerId}
          userLocation={userLocation}
          addMode={addMode}
          baseMap={baseMap}
          flyToTarget={flyToTarget}
          onMapClick={handleMapClick}
          onSelectMarker={handleSelectMarker}
          onMarkerDragEnd={handleMarkerDragEnd}
        />

        {/* GPS Accuracy Indicator */}
        {userLocation && (
          <button
            type="button"
            onClick={() =>
              setFlyToTarget({
                lat: userLocation.lat,
                lng: userLocation.lng,
                zoom: 18,
                ts: Date.now(),
              })
            }
            title="Pusatkan ke lokasi GPS aktual"
            style={{
              position: 'absolute',
              left: 10,
              bottom: 'max(38px, calc(env(safe-area-inset-bottom) + 34px))',
              zIndex: 800,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '5px 10px',
              borderRadius: 9999,
              border: '1px solid #e2e8f0',
              background: 'rgba(255,255,255,0.95)',
              color: '#0f172a',
              fontSize: 11.5,
              fontWeight: 600,
              boxShadow: '0 2px 8px rgba(15,23,42,0.14)',
              cursor: 'pointer',
            }}
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                background:
                  userLocation.accuracy <= 15
                    ? '#10b981'
                    : userLocation.accuracy <= 50
                      ? '#f59e0b'
                      : '#ef4444',
              }}
            />
            GPS &plusmn;
            {userLocation.accuracy < 10
              ? userLocation.accuracy.toFixed(1)
              : Math.round(userLocation.accuracy)}{' '}
            m
          </button>
        )}

        {/* Mobile Floating Action Buttons */}
        <div className="mobile-fab">
          <button
            type="button"
            onClick={() => handleLocateMe(true)}
            aria-label="Tag di GPS"
            style={{
              width: 48,
              height: 48,
              borderRadius: '50%',
              border: '1px solid #e2e8f0',
              background: '#ffffff',
              color: '#0f172a',
              boxShadow: '0 4px 14px rgba(15,23,42,0.2)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <Navigation size={20} />
          </button>
          <button
            type="button"
            onClick={() => setAddMode((prev) => !prev)}
            aria-label="Tambah Titik"
            style={{
              width: 54,
              height: 54,
              borderRadius: '50%',
              border: 'none',
              background: addMode ? '#dc2626' : '#2563eb',
              color: '#ffffff',
              boxShadow: '0 6px 18px rgba(37,99,235,0.4)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            {addMode ? <X size={24} /> : <Plus size={24} />}
          </button>
        </div>

        {/* Toast Notification */}
        {toast && (
          <div
            style={{
              position: 'absolute',
              bottom: 24,
              left: '50%',
              transform: 'translateX(-50%)',
              zIndex: 1200,
              background: '#0f172a',
              color: '#ffffff',
              padding: '9px 16px',
              borderRadius: 9999,
              fontSize: 13,
              fontWeight: 500,
              boxShadow: '0 8px 24px rgba(15,23,42,0.25)',
            }}
          >
            {toast}
          </div>
        )}
      </main>

      {/* Right Drawer for Create / Edit Marker */}
      {activeMarker && (
        <MarkerDrawer
          key={activeMarker.id}
          marker={activeMarker}
          isNew={Boolean(draftMarker)}
          categories={categories}
          allKnownTags={allKnownTags}
          onSave={handleSaveMarker}
          onDelete={handleDeleteMarker}
          onClose={() => {
            setDraftMarker(null);
            setSelectedMarkerId(null);
          }}
        />
      )}

      {/* Category Modal */}
      {showCategoryModal && (
        <CategoryModal
          categories={categories}
          onAdd={handleAddCategory}
          onDelete={handleDeleteCategory}
          onClose={() => setShowCategoryModal(false)}
        />
      )}
    </div>
  );
}

const filterSelectStyle: React.CSSProperties = {
  width: '100%',
  padding: '6px 8px',
  borderRadius: 7,
  border: '1px solid #cbd5e1',
  fontSize: 12,
  background: '#ffffff',
  color: '#0f172a',
};

const tagChipStyle = (active: boolean): React.CSSProperties => ({
  flexShrink: 0,
  fontSize: 11.5,
  padding: '3px 9px',
  borderRadius: 9999,
  border: active ? '1px solid #2563eb' : '1px solid #cbd5e1',
  background: active ? '#2563eb' : '#ffffff',
  color: active ? '#ffffff' : '#475569',
  cursor: 'pointer',
  fontWeight: active ? 600 : 500,
});

const textActionStyle: React.CSSProperties = {
  background: 'transparent',
  border: 'none',
  color: '#2563eb',
  cursor: 'pointer',
  fontSize: 12,
  fontWeight: 600,
  display: 'inline-flex',
  alignItems: 'center',
  gap: 3,
  padding: 0,
};

const emptyStateStyle: React.CSSProperties = {
  textAlign: 'center',
  padding: '32px 16px',
  color: '#64748b',
  fontSize: 13,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
};

const footerBtnStyle: React.CSSProperties = {
  flex: 1,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
  padding: '8px 12px',
  borderRadius: 8,
  border: '1px solid #cbd5e1',
  background: '#ffffff',
  color: '#0f172a',
  fontSize: 12.5,
  fontWeight: 600,
  cursor: 'pointer',
};

const exportItemStyle: React.CSSProperties = {
  display: 'block',
  width: '100%',
  textAlign: 'left',
  padding: '9px 12px',
  background: '#ffffff',
  border: 'none',
  borderBottom: '1px solid #f1f5f9',
  fontSize: 12.5,
  cursor: 'pointer',
  color: '#0f172a',
};

const toolbarBtnStyle = (active: boolean): React.CSSProperties => ({
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  padding: '8px 12px',
  borderRadius: 10,
  border: active ? '1px solid #2563eb' : '1px solid #e2e8f0',
  background: active ? '#2563eb' : '#ffffff',
  color: active ? '#ffffff' : '#0f172a',
  fontSize: 12.5,
  fontWeight: 600,
  cursor: 'pointer',
  boxShadow: '0 2px 10px rgba(15,23,42,0.12)',
});
