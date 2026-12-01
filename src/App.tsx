import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  Cable,
  Camera,
  Check,
  Cloud,
  Crosshair,
  Download,
  Filter,
  Layers,
  LogOut,
  MapPin,
  Menu,
  MousePointer,
  Navigation,
  Pentagon,
  Plus,
  Search,
  Settings,
  Tag,
  Trash2,
  Undo2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  ROLE_COLORS,
  ROLE_LABELS,
  getRolePermissions,
  type UserProfile,
  type UserRole,
} from './types/auth';
import {
  DEFAULT_CABLE_CATEGORIES,
  STATUS_COLORS,
  STATUS_LABELS,
  type ActiveTab,
  type BaseMapType,
  type CableTag,
  type ClusterBoundary,
  type GeoPoint,
  type SurveyCategory,
  type SurveyMarker,
  type SurveyStatus,
  type UserLocation,
} from './types/survey';
import {
  bulkSaveCables,
  bulkSaveClusters,
  bulkSaveMarkers,
  clearAllCables,
  clearAllClusters,
  clearAllMarkers,
  deleteCable,
  deleteCategory,
  deleteCluster,
  deleteMarker,
  getAllCables,
  getAllCategories,
  getAllClusters,
  getAllMarkers,
  saveCable,
  saveCategory,
  saveCluster,
  saveMarker,
} from './utils/db';
import {
  exportCablesToCSV,
  exportCablesToGeoJSON,
  exportCablesToKML,
  exportClustersToCSV,
  exportClustersToGeoJSON,
  exportClustersToKML,
  exportToCSV,
  exportToGeoJSON,
  exportToKML,
  importCablesFromCSV,
  importCablesFromGeoJSON,
  importCablesFromKML,
  importClustersFromGeoJSON,
  importClustersFromKML,
  importFromCSV,
  importFromGeoJSON,
  importFromKML,
  triggerDownload,
} from './utils/io';
import {
  deleteCableFromFirebase,
  deleteClusterFromFirebase,
  deleteMarkerFromFirebase,
  pullAllFromFirebase,
  saveCableToFirebase,
  saveClusterToFirebase,
  saveMarkerToFirebase,
} from './utils/firebase';
import {
  computePolygonAreaSqMeters,
  formatArea,
  isPointInPolygon,
} from './utils/geometry';
import {
  consumeGoogleRedirect,
  ensureUserProfile,
  loadCachedUserProfile,
  logoutUser,
  saveCachedUserProfile,
  subscribeAuthState,
} from './utils/auth';
import { loadSyncSettings } from './utils/sync';
import { SurveyMap } from './components/SurveyMap';
import { MarkerDrawer } from './components/MarkerDrawer';
import { CableDrawer } from './components/CableDrawer';
import { ClusterDrawer } from './components/ClusterDrawer';
import { CategoryModal } from './components/CategoryModal';
import { SyncModal } from './components/SyncModal';
import { LoginScreen } from './components/LoginScreen';
import { UsersModal } from './components/UsersModal';

const LAST_LOCATION_STORAGE_KEY = 'gtag-last-location';

function loadLastKnownCenter(): [number, number] | undefined {
  try {
    const raw = localStorage.getItem(LAST_LOCATION_STORAGE_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as { lat?: unknown; lng?: unknown };
    const lat = Number(parsed.lat);
    const lng = Number(parsed.lng);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      return [lat, lng];
    }
  } catch {
    // Ignore storage errors
  }
  return undefined;
}

function saveLastKnownCenter(lat: number, lng: number): void {
  try {
    localStorage.setItem(
      LAST_LOCATION_STORAGE_KEY,
      JSON.stringify({ lat, lng }),
    );
  } catch {
    // Ignore storage errors
  }
}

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
  defaultSurveyor = '',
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
    surveyor: defaultSurveyor,
    customFields: [],
    photos: [],
    createdAt: now,
    updatedAt: now,
  };
}

function getNextCableTitle(existingCables: CableTag[]): string {
  let maxNum = 0;
  for (const c of existingCables) {
    const match = /^Cable#(\d+)$/i.exec(c.title.trim());
    if (match) {
      const n = Number(match[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  const nextNum = Math.max(maxNum + 1, existingCables.length + 1);
  return `Cable#${nextNum}`;
}

function createEmptyCable(
  lat: number,
  lng: number,
  existingCables: CableTag[],
  defaultSurveyor = '',
): CableTag {
  const defaultCat = DEFAULT_CABLE_CATEGORIES[0];
  const now = new Date().toISOString();
  return {
    id:
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `cb_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: getNextCableTitle(existingCables),
    categoryId: defaultCat.id,
    color: defaultCat.color,
    length: '',
    startPoint: '',
    endPoint: '',
    location: `${lat.toFixed(6)}, ${lng.toFixed(6)}`,
    lat,
    lng,
    status: 'pending',
    surveyor: defaultSurveyor,
    tags: [],
    description: '',
    photos: [],
    createdAt: now,
    updatedAt: now,
  };
}

function getNextClusterName(existingClusters: ClusterBoundary[]): string {
  let maxNum = 0;
  for (const c of existingClusters) {
    const match = /^Cluster#(\d+)$/i.exec(c.name.trim());
    if (match) {
      const n = Number(match[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  const nextNum = Math.max(maxNum + 1, existingClusters.length + 1);
  return `Cluster#${nextNum}`;
}

function createEmptyCluster(
  points: GeoPoint[],
  existingClusters: ClusterBoundary[],
  defaultSurveyor = '',
): ClusterBoundary {
  const palette = ['#7c3aed', '#2563eb', '#0891b2', '#059669', '#d97706', '#dc2626'];
  const color = palette[existingClusters.length % palette.length];
  const nextNum = existingClusters.length + 1;
  const now = new Date().toISOString();
  return {
    id:
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `cl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: getNextClusterName(existingClusters),
    code: `CL-${String(nextNum).padStart(2, '0')}`,
    color,
    fillOpacity: 0.22,
    points,
    homepass: '',
    status: 'pending',
    surveyor: defaultSurveyor,
    tags: [],
    description: '',
    createdAt: now,
    updatedAt: now,
  };
}

export default function App() {
  const [authLoading, setAuthLoading] = useState(true);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);

  useEffect(() => {
    void consumeGoogleRedirect();
    const unsubscribe = subscribeAuthState((firebaseUser) => {
      if (!firebaseUser) {
        setUserProfile(null);
        setAuthLoading(false);
        return;
      }

      const cached = loadCachedUserProfile(firebaseUser.uid);
      if (cached) {
        setUserProfile(cached);
        setAuthLoading(false);
      }

      void ensureUserProfile(firebaseUser)
        .then((profile) => {
          setUserProfile(profile);
          setAuthLoading(false);
        })
        .catch(() => {
          setAuthLoading(false);
        });
    });

    return () => unsubscribe();
  }, []);

  if (authLoading) {
    return (
      <div
        style={{
          minHeight: '100dvh',
          width: '100vw',
          background: '#0f172a',
          color: '#ffffff',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 12,
          fontSize: 14,
          fontWeight: 500,
        }}
      >
        <div
          style={{
            width: 48,
            height: 48,
            borderRadius: 14,
            background: '#2563eb',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <MapPin size={26} color="#ffffff" />
        </div>
        <div>Memeriksa sesi login GTag...</div>
      </div>
    );
  }

  if (!userProfile) {
    return <LoginScreen />;
  }

  return (
    <AuthenticatedApp
      userProfile={userProfile}
      onProfileRoleChange={(newRole) => {
        setUserProfile((prev) => {
          if (!prev) return prev;
          const updated = { ...prev, role: newRole };
          saveCachedUserProfile(updated);
          return updated;
        });
      }}
      onLogout={() => {
        void logoutUser();
      }}
    />
  );
}

interface AuthenticatedAppProps {
  userProfile: UserProfile;
  onProfileRoleChange: (role: UserRole) => void;
  onLogout: () => void;
}

function AuthenticatedApp({
  userProfile,
  onProfileRoleChange,
  onLogout,
}: AuthenticatedAppProps) {
  const permissions = useMemo(
    () => getRolePermissions(userProfile.role),
    [userProfile.role],
  );
  const defaultSurveyorName = userProfile.displayName || userProfile.email;

  const [activeTab, setActiveTab] = useState<ActiveTab>('markers');
  const [markers, setMarkers] = useState<SurveyMarker[]>([]);
  const [cables, setCables] = useState<CableTag[]>([]);
  const [clusters, setClusters] = useState<ClusterBoundary[]>([]);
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
  const [selectedCableId, setSelectedCableId] = useState<string | null>(null);
  const [draftCable, setDraftCable] = useState<CableTag | null>(null);
  const [selectedClusterId, setSelectedClusterId] = useState<string | null>(null);
  const [draftCluster, setDraftCluster] = useState<ClusterBoundary | null>(null);
  const [drawingClusterPoints, setDrawingClusterPoints] = useState<GeoPoint[]>([]);
  const [flyToTarget, setFlyToTarget] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    instant?: boolean;
    ts: number;
  } | null>(null);
  const [fitBoundsTarget, setFitBoundsTarget] = useState<{
    points: GeoPoint[];
    ts: number;
  } | null>(null);
  const [userLocation, setUserLocation] = useState<UserLocation | null>(null);
  const [initialCenter] = useState<[number, number] | undefined>(() =>
    loadLastKnownCenter(),
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [filterCableCategory, setFilterCableCategory] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterTag, setFilterTag] = useState<string>('all');

  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [showSyncModal, setShowSyncModal] = useState(false);
  const [showUsersModal, setShowUsersModal] = useState(false);
  const [firebaseAutoSync, setFirebaseAutoSync] = useState(
    () => loadSyncSettings().firebaseAutoSync,
  );
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const hasCenteredOnInitialLocationRef = useRef(false);

  const startLocationWatch = useCallback(() => {
    if (!navigator.geolocation || watchIdRef.current !== null) return;
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        setUserLocation({
          lat: latitude,
          lng: longitude,
          accuracy,
          timestamp: pos.timestamp || Date.now(),
        });
        saveLastKnownCenter(latitude, longitude);
        if (!hasCenteredOnInitialLocationRef.current) {
          hasCenteredOnInitialLocationRef.current = true;
          setFlyToTarget({
            lat: latitude,
            lng: longitude,
            zoom: 18,
            instant: true,
            ts: Date.now(),
          });
        }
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
    let cancelled = false;
    async function init() {
      const [loadedCats, loadedMarkers, loadedCables, loadedClusters] =
        await Promise.all([
          getAllCategories(),
          getAllMarkers(),
          getAllCables(),
          getAllClusters(),
        ]);
      if (cancelled) return;
      setCategories(loadedCats);
      setMarkers(loadedMarkers);
      setCables(loadedCables);
      setClusters(loadedClusters);
      setLoading(false);

      if (loadSyncSettings().firebaseAutoSync && navigator.onLine) {
        try {
          const remote = await pullAllFromFirebase();
          if (cancelled) return;

          if (remote.markers.length > 0) {
            const mergedMap = new Map(loadedMarkers.map((m) => [m.id, m]));
            const toPersist: SurveyMarker[] = [];
            for (const rm of remote.markers) {
              const local = mergedMap.get(rm.id);
              if (
                !local ||
                new Date(rm.updatedAt).getTime() >=
                  new Date(local.updatedAt).getTime()
              ) {
                mergedMap.set(rm.id, rm);
                toPersist.push(rm);
              }
            }
            if (toPersist.length > 0) {
              await bulkSaveMarkers(toPersist);
              if (!cancelled) {
                setMarkers(
                  Array.from(mergedMap.values()).sort(
                    (a, b) =>
                      new Date(b.updatedAt).getTime() -
                      new Date(a.updatedAt).getTime(),
                  ),
                );
              }
            }
          }

          if (remote.cables.length > 0) {
            const mergedMap = new Map(loadedCables.map((c) => [c.id, c]));
            const toPersist: CableTag[] = [];
            for (const rc of remote.cables) {
              const local = mergedMap.get(rc.id);
              if (
                !local ||
                new Date(rc.updatedAt).getTime() >=
                  new Date(local.updatedAt).getTime()
              ) {
                mergedMap.set(rc.id, rc);
                toPersist.push(rc);
              }
            }
            if (toPersist.length > 0) {
              await bulkSaveCables(toPersist);
              if (!cancelled) {
                setCables(
                  Array.from(mergedMap.values()).sort(
                    (a, b) =>
                      new Date(b.updatedAt).getTime() -
                      new Date(a.updatedAt).getTime(),
                  ),
                );
              }
            }
          }

          if (remote.clusters.length > 0) {
            const mergedMap = new Map(loadedClusters.map((c) => [c.id, c]));
            const toPersist: ClusterBoundary[] = [];
            for (const rcl of remote.clusters) {
              const local = mergedMap.get(rcl.id);
              if (
                !local ||
                new Date(rcl.updatedAt).getTime() >=
                  new Date(local.updatedAt).getTime()
              ) {
                mergedMap.set(rcl.id, rcl);
                toPersist.push(rcl);
              }
            }
            if (toPersist.length > 0) {
              await bulkSaveClusters(toPersist);
              if (!cancelled) {
                setClusters(
                  Array.from(mergedMap.values()).sort(
                    (a, b) =>
                      new Date(b.updatedAt).getTime() -
                      new Date(a.updatedAt).getTime(),
                  ),
                );
              }
            }
          }
        } catch {
          // Offline or Firestore not yet enabled — keep local IndexedDB data
        }
      }
    }
    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  const allKnownTags = useMemo(() => {
    const set = new Set<string>();
    for (const m of markers) {
      for (const t of m.tags) {
        if (t.trim()) set.add(t.trim());
      }
    }
    for (const c of cables) {
      for (const t of c.tags) {
        if (t.trim()) set.add(t.trim());
      }
    }
    for (const cl of clusters) {
      for (const t of cl.tags) {
        if (t.trim()) set.add(t.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [markers, cables, clusters]);

  const poleTitles = useMemo(
    () =>
      Array.from(new Set(markers.map((m) => m.title.trim()).filter(Boolean))),
    [markers],
  );

  const cableCatMap = useMemo(
    () => new Map(DEFAULT_CABLE_CATEGORIES.map((c) => [c.id, c])),
    [],
  );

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

  const filteredCables = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return cables.filter((c) => {
      if (filterCableCategory !== 'all' && c.categoryId !== filterCableCategory) {
        return false;
      }
      if (filterStatus !== 'all' && c.status !== filterStatus) {
        return false;
      }
      if (filterTag !== 'all' && !c.tags.includes(filterTag)) {
        return false;
      }
      if (!q) return true;
      const catName = cableCatMap.get(c.categoryId)?.name ?? c.categoryId;
      return (
        c.title.toLowerCase().includes(q) ||
        catName.toLowerCase().includes(q) ||
        c.length.toLowerCase().includes(q) ||
        c.startPoint.toLowerCase().includes(q) ||
        c.endPoint.toLowerCase().includes(q) ||
        c.location.toLowerCase().includes(q) ||
        c.surveyor.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [
    cables,
    cableCatMap,
    searchQuery,
    filterCableCategory,
    filterStatus,
    filterTag,
  ]);

  const filteredClusters = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return clusters.filter((cl) => {
      if (filterStatus !== 'all' && cl.status !== filterStatus) {
        return false;
      }
      if (filterTag !== 'all' && !cl.tags.includes(filterTag)) {
        return false;
      }
      if (!q) return true;
      return (
        cl.name.toLowerCase().includes(q) ||
        cl.code.toLowerCase().includes(q) ||
        cl.homepass.toLowerCase().includes(q) ||
        cl.surveyor.toLowerCase().includes(q) ||
        cl.description.toLowerCase().includes(q) ||
        cl.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [clusters, searchQuery, filterStatus, filterTag]);

  const activeMarker = useMemo(() => {
    if (draftMarker) return draftMarker;
    if (!selectedMarkerId) return null;
    return markers.find((m) => m.id === selectedMarkerId) ?? null;
  }, [draftMarker, selectedMarkerId, markers]);

  const activeCable = useMemo(() => {
    if (draftCable) return draftCable;
    if (!selectedCableId) return null;
    return cables.find((c) => c.id === selectedCableId) ?? null;
  }, [draftCable, selectedCableId, cables]);

  const activeCluster = useMemo(() => {
    if (draftCluster) return draftCluster;
    if (!selectedClusterId) return null;
    return clusters.find((c) => c.id === selectedClusterId) ?? null;
  }, [draftCluster, selectedClusterId, clusters]);

  const handleMapClick = (lat: number, lng: number) => {
    if (!addMode || !permissions.canCreate) return;
    if (activeTab === 'clusters') {
      setDrawingClusterPoints((prev) => [...prev, { lat, lng }]);
      return;
    }
    if (activeTab === 'cables') {
      const newCable = createEmptyCable(lat, lng, cables, defaultSurveyorName);
      setDraftCable(newCable);
      setSelectedCableId(null);
      setDraftMarker(null);
      setSelectedMarkerId(null);
      setDraftCluster(null);
      setSelectedClusterId(null);
    } else {
      const newMarker = createEmptyMarker(
        lat,
        lng,
        categories,
        markers,
        defaultSurveyorName,
      );
      setDraftMarker(newMarker);
      setSelectedMarkerId(null);
      setDraftCable(null);
      setSelectedCableId(null);
      setDraftCluster(null);
      setSelectedClusterId(null);
    }
    setAddMode(false);
  };

  const handleFinishClusterDrawing = () => {
    if (drawingClusterPoints.length < 3) {
      showToast('Klik minimal 3 titik di peta untuk membentuk poligon cluster');
      return;
    }
    const newCluster = createEmptyCluster(
      drawingClusterPoints,
      clusters,
      defaultSurveyorName,
    );
    setDraftCluster(newCluster);
    setSelectedClusterId(null);
    setDraftMarker(null);
    setSelectedMarkerId(null);
    setDraftCable(null);
    setSelectedCableId(null);
    setDrawingClusterPoints([]);
    setAddMode(false);
  };

  const handleSelectMarker = (id: string) => {
    setActiveTab('markers');
    setDraftMarker(null);
    setDraftCable(null);
    setSelectedCableId(null);
    setDraftCluster(null);
    setSelectedClusterId(null);
    setSelectedMarkerId(id);
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setSidebarOpen(false);
    }
    const found = markers.find((m) => m.id === id);
    if (found) {
      hasCenteredOnInitialLocationRef.current = true;
      setFlyToTarget({ lat: found.lat, lng: found.lng, ts: Date.now() });
    }
  };

  const handleSelectCable = (id: string) => {
    setActiveTab('cables');
    setDraftCable(null);
    setDraftMarker(null);
    setSelectedMarkerId(null);
    setDraftCluster(null);
    setSelectedClusterId(null);
    setSelectedCableId(id);
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setSidebarOpen(false);
    }
    const found = cables.find((c) => c.id === id);
    if (found) {
      hasCenteredOnInitialLocationRef.current = true;
      setFlyToTarget({ lat: found.lat, lng: found.lng, ts: Date.now() });
    }
  };

  const handleSelectCluster = (id: string) => {
    setActiveTab('clusters');
    setDraftCluster(null);
    setDraftMarker(null);
    setSelectedMarkerId(null);
    setDraftCable(null);
    setSelectedCableId(null);
    setSelectedClusterId(id);
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setSidebarOpen(false);
    }
    const found = clusters.find((c) => c.id === id);
    if (found && found.points.length > 0) {
      hasCenteredOnInitialLocationRef.current = true;
      setFitBoundsTarget({ points: found.points, ts: Date.now() });
    }
  };

  const handleSaveMarker = async (saved: SurveyMarker) => {
    try {
      await saveMarker(saved);
      setMarkers((prev) => {
        const exists = prev.some((m) => m.id === saved.id);
        if (exists) {
          return prev.map((m) => (m.id === saved.id ? saved : m));
        }
        return [saved, ...prev];
      });
      setDraftMarker(null);
      setSelectedMarkerId(null);
      showToast(`Titik "${saved.title}" disimpan`);
      if (firebaseAutoSync) {
        void saveMarkerToFirebase(saved).catch(() => undefined);
      }
    } catch (err) {
      showToast(
        err instanceof Error ? `Gagal menyimpan titik: ${err.message}` : 'Gagal menyimpan titik',
      );
    }
  };

  const handleDeleteMarker = async (id: string) => {
    await deleteMarker(id);
    setMarkers((prev) => prev.filter((m) => m.id !== id));
    if (selectedMarkerId === id) setSelectedMarkerId(null);
    showToast('Titik dihapus');
    if (firebaseAutoSync) {
      void deleteMarkerFromFirebase(id).catch(() => undefined);
    }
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
    if (firebaseAutoSync) {
      void saveMarkerToFirebase(updated).catch(() => undefined);
    }
  };

  const handleSaveCable = async (saved: CableTag) => {
    try {
      await saveCable(saved);
      setCables((prev) => {
        const exists = prev.some((c) => c.id === saved.id);
        if (exists) {
          return prev.map((c) => (c.id === saved.id ? saved : c));
        }
        return [saved, ...prev];
      });
      setDraftCable(null);
      setSelectedCableId(null);
      showToast(`Tag kabel "${saved.title}" disimpan`);
      if (firebaseAutoSync) {
        void saveCableToFirebase(saved).catch(() => undefined);
      }
    } catch (err) {
      showToast(
        err instanceof Error ? `Gagal menyimpan kabel: ${err.message}` : 'Gagal menyimpan kabel',
      );
    }
  };

  const handleDeleteCable = async (id: string) => {
    await deleteCable(id);
    setCables((prev) => prev.filter((c) => c.id !== id));
    if (selectedCableId === id) setSelectedCableId(null);
    showToast('Tag kabel dihapus');
    if (firebaseAutoSync) {
      void deleteCableFromFirebase(id).catch(() => undefined);
    }
  };

  const handleCableDragEnd = async (id: string, lat: number, lng: number) => {
    const target = cables.find((c) => c.id === id);
    if (!target) return;
    const looksLikeCoords = /^-?\d+\.\d+,\s*-?\d+\.\d+$/.test(
      target.location.trim(),
    );
    const updated: CableTag = {
      ...target,
      lat,
      lng,
      location:
        !target.location.trim() || looksLikeCoords
          ? `${lat.toFixed(6)}, ${lng.toFixed(6)}`
          : target.location,
      updatedAt: new Date().toISOString(),
    };
    await saveCable(updated);
    setCables((prev) => prev.map((c) => (c.id === id ? updated : c)));
    showToast('Posisi tag kabel diperbarui');
    if (firebaseAutoSync) {
      void saveCableToFirebase(updated).catch(() => undefined);
    }
  };

  const handleSaveCluster = async (saved: ClusterBoundary) => {
    try {
      await saveCluster(saved);
      setClusters((prev) => {
        const exists = prev.some((c) => c.id === saved.id);
        if (exists) {
          return prev.map((c) => (c.id === saved.id ? saved : c));
        }
        return [saved, ...prev];
      });
      setDraftCluster(null);
      setSelectedClusterId(null);
      showToast(`Cluster "${saved.name}" disimpan`);
      if (firebaseAutoSync) {
        void saveClusterToFirebase(saved).catch(() => undefined);
      }
    } catch (err) {
      showToast(
        err instanceof Error
          ? `Gagal menyimpan cluster: ${err.message}`
          : 'Gagal menyimpan cluster',
      );
    }
  };

  const handleDeleteCluster = async (id: string) => {
    await deleteCluster(id);
    setClusters((prev) => prev.filter((c) => c.id !== id));
    if (selectedClusterId === id) setSelectedClusterId(null);
    showToast('Boundary cluster dihapus');
    if (firebaseAutoSync) {
      void deleteClusterFromFirebase(id).catch(() => undefined);
    }
  };

  const handleClusterVertexDragEnd = async (
    clusterId: string,
    vertexIndex: number,
    lat: number,
    lng: number,
  ) => {
    const target = clusters.find((c) => c.id === clusterId);
    if (!target || vertexIndex < 0 || vertexIndex >= target.points.length) {
      return;
    }
    const updated: ClusterBoundary = {
      ...target,
      points: target.points.map((pt, idx) =>
        idx === vertexIndex ? { lat, lng } : pt,
      ),
      updatedAt: new Date().toISOString(),
    };
    await saveCluster(updated);
    setClusters((prev) => prev.map((c) => (c.id === clusterId ? updated : c)));
    showToast('Batas poligon cluster diperbarui');
    if (firebaseAutoSync) {
      void saveClusterToFirebase(updated).catch(() => undefined);
    }
  };

  const handleLocateMe = (dropPin: boolean) => {
    if (!navigator.geolocation) {
      showToast('Browser tidak mendukung GPS/Geolocation');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        hasCenteredOnInitialLocationRef.current = true;
        saveLastKnownCenter(latitude, longitude);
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
        if (dropPin && permissions.canCreate) {
          if (activeTab === 'clusters') {
            setAddMode(true);
            setDrawingClusterPoints((prev) => [
              ...prev,
              { lat: latitude, lng: longitude },
            ]);
            showToast('Titik GPS ditambahkan ke poligon cluster');
          } else if (activeTab === 'cables') {
            setDraftCable(
              createEmptyCable(latitude, longitude, cables, defaultSurveyorName),
            );
            setSelectedCableId(null);
            setDraftMarker(null);
            setSelectedMarkerId(null);
            setDraftCluster(null);
            setSelectedClusterId(null);
            setAddMode(false);
          } else {
            setDraftMarker(
              createEmptyMarker(
                latitude,
                longitude,
                categories,
                markers,
                defaultSurveyorName,
              ),
            );
            setSelectedMarkerId(null);
            setDraftCable(null);
            setSelectedCableId(null);
            setDraftCluster(null);
            setSelectedClusterId(null);
            setAddMode(false);
          }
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
    const stamp = new Date().toISOString().slice(0, 10);

    if (activeTab === 'clusters') {
      const target = filteredClusters;
      if (target.length === 0) {
        showToast('Tidak ada boundary cluster untuk diekspor');
        return;
      }
      if (format === 'geojson') {
        triggerDownload(
          exportClustersToGeoJSON(target),
          `gtag-clusters-${stamp}.geojson`,
          'application/geo+json',
        );
      } else if (format === 'kml') {
        triggerDownload(
          exportClustersToKML(target),
          `gtag-clusters-${stamp}.kml`,
          'application/vnd.google-earth.kml+xml',
        );
      } else {
        triggerDownload(
          exportClustersToCSV(target),
          `gtag-clusters-${stamp}.csv`,
          'text/csv;charset=utf-8',
        );
      }
      showToast(
        `Berhasil ekspor ${target.length} boundary cluster (${format.toUpperCase()})`,
      );
      return;
    }

    if (activeTab === 'cables') {
      const target = filteredCables;
      if (target.length === 0) {
        showToast('Tidak ada tag kabel untuk diekspor');
        return;
      }
      if (format === 'geojson') {
        triggerDownload(
          exportCablesToGeoJSON(target),
          `gtag-cables-${stamp}.geojson`,
          'application/geo+json',
        );
      } else if (format === 'kml') {
        triggerDownload(
          exportCablesToKML(target),
          `gtag-cables-${stamp}.kml`,
          'application/vnd.google-earth.kml+xml',
        );
      } else {
        triggerDownload(
          exportCablesToCSV(target),
          `gtag-cables-${stamp}.csv`,
          'text/csv;charset=utf-8',
        );
      }
      showToast(`Berhasil ekspor ${target.length} tag kabel (${format.toUpperCase()})`);
      return;
    }

    const target = filteredMarkers;
    if (target.length === 0) {
      showToast('Tidak ada titik untuk diekspor');
      return;
    }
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

      if (activeTab === 'clusters') {
        let imported: ClusterBoundary[] = [];
        if (lower.endsWith('.geojson') || lower.endsWith('.json')) {
          imported = importClustersFromGeoJSON(text);
        } else if (lower.endsWith('.kml')) {
          imported = importClustersFromKML(text);
        } else {
          throw new Error('Impor boundary cluster mendukung format .geojson, .json, atau .kml');
        }

        if (imported.length === 0) {
          showToast('Tidak ada poligon cluster valid yang ditemukan di file');
          return;
        }

        await bulkSaveClusters(imported);
        setClusters((prev) => [...imported, ...prev]);
        hasCenteredOnInitialLocationRef.current = true;
        setFitBoundsTarget({ points: imported[0].points, ts: Date.now() });
        showToast(
          `Berhasil impor ${imported.length} boundary cluster dari ${file.name}`,
        );
        return;
      }

      if (activeTab === 'cables') {
        let imported: CableTag[] = [];
        if (lower.endsWith('.geojson') || lower.endsWith('.json')) {
          imported = importCablesFromGeoJSON(text);
        } else if (lower.endsWith('.kml')) {
          imported = importCablesFromKML(text);
        } else if (lower.endsWith('.csv')) {
          imported = importCablesFromCSV(text);
        } else {
          throw new Error('Format file harus .geojson, .json, .kml, atau .csv');
        }

        if (imported.length === 0) {
          showToast('Tidak ada data kabel valid yang ditemukan di file');
          return;
        }

        await bulkSaveCables(imported);
        setCables((prev) => [...imported, ...prev]);
        hasCenteredOnInitialLocationRef.current = true;
        setFlyToTarget({
          lat: imported[0].lat,
          lng: imported[0].lng,
          zoom: 16,
          ts: Date.now(),
        });
        showToast(`Berhasil impor ${imported.length} tag kabel dari ${file.name}`);
        return;
      }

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
      hasCenteredOnInitialLocationRef.current = true;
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
    if (activeTab === 'clusters') {
      if (clusters.length === 0) return;
      if (
        !confirm(
          `Hapus semua ${clusters.length} boundary cluster dari penyimpanan lokal?`,
        )
      ) {
        return;
      }
      await clearAllClusters();
      setClusters([]);
      setSelectedClusterId(null);
      setDraftCluster(null);
      setDrawingClusterPoints([]);
      showToast('Semua data boundary cluster dihapus');
      return;
    }

    if (activeTab === 'cables') {
      if (cables.length === 0) return;
      if (!confirm(`Hapus semua ${cables.length} tag kabel dari penyimpanan lokal?`)) {
        return;
      }
      await clearAllCables();
      setCables([]);
      setSelectedCableId(null);
      setDraftCable(null);
      showToast('Semua data tag kabel dihapus');
      return;
    }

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

  const handleMergeRemoteData = async (remote: {
    markers?: SurveyMarker[];
    cables?: CableTag[];
    clusters?: ClusterBoundary[];
  }) => {
    if (Array.isArray(remote.markers) && remote.markers.length > 0) {
      await bulkSaveMarkers(remote.markers);
      setMarkers((prev) => {
        const merged = new Map(prev.map((m) => [m.id, m]));
        for (const m of remote.markers ?? []) {
          merged.set(m.id, m);
        }
        return Array.from(merged.values()).sort(
          (a, b) =>
            new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
        );
      });
    }
    if (Array.isArray(remote.cables) && remote.cables.length > 0) {
      await bulkSaveCables(remote.cables);
      setCables((prev) => {
        const merged = new Map(prev.map((c) => [c.id, c]));
        for (const c of remote.cables ?? []) {
          merged.set(c.id, c);
        }
        return Array.from(merged.values()).sort(
          (a, b) =>
            new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
        );
      });
    }
    if (Array.isArray(remote.clusters) && remote.clusters.length > 0) {
      await bulkSaveClusters(remote.clusters);
      setClusters((prev) => {
        const merged = new Map(prev.map((cl) => [cl.id, cl]));
        for (const cl of remote.clusters ?? []) {
          merged.set(cl.id, cl);
        }
        return Array.from(merged.values()).sort(
          (a, b) =>
            new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
        );
      });
    }
    showToast('Sinkronisasi data selesai');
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
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <button
                type="button"
                onClick={() => setShowSyncModal(true)}
                style={{
                  background: 'rgba(37,99,235,0.22)',
                  border: '1px solid rgba(96,165,250,0.45)',
                  color: '#93c5fd',
                  cursor: 'pointer',
                  padding: '5px 8px',
                  borderRadius: 7,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  fontSize: 11.5,
                  fontWeight: 600,
                }}
                title="Simpan / Sinkronisasi ke Database, Google Drive, atau Nextcloud"
              >
                <Cloud size={14} /> Sync
              </button>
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
          </div>

          {/* User Profile & Role Strip */}
          <div
            style={{
              padding: '8px 12px',
              background: '#1e293b',
              color: '#f8fafc',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              borderBottom: '1px solid #334155',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                minWidth: 0,
              }}
            >
              {userProfile.photoURL ? (
                <img
                  src={userProfile.photoURL}
                  alt={userProfile.displayName}
                  referrerPolicy="no-referrer"
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: '50%',
                    objectFit: 'cover',
                    border: `2px solid ${ROLE_COLORS[userProfile.role]}`,
                    flexShrink: 0,
                  }}
                />
              ) : (
                <div
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: '50%',
                    background: ROLE_COLORS[userProfile.role],
                    color: '#ffffff',
                    fontSize: 12,
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {userProfile.displayName.slice(0, 1).toUpperCase()}
                </div>
              )}
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {userProfile.displayName}
                </div>
                <span
                  style={{
                    display: 'inline-block',
                    fontSize: 10,
                    fontWeight: 700,
                    padding: '1px 7px',
                    borderRadius: 9999,
                    background: ROLE_COLORS[userProfile.role],
                    color: '#ffffff',
                    marginTop: 1,
                  }}
                >
                  {ROLE_LABELS[userProfile.role]}
                </span>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
              {permissions.canManageUsers && (
                <button
                  type="button"
                  onClick={() => setShowUsersModal(true)}
                  title="Kelola Pengguna & Role"
                  style={{
                    background: 'rgba(167,139,250,0.2)',
                    border: '1px solid rgba(167,139,250,0.45)',
                    color: '#ddd6fe',
                    cursor: 'pointer',
                    padding: '4px 7px',
                    borderRadius: 6,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: 11,
                    fontWeight: 600,
                  }}
                >
                  <Users size={12} /> Role
                </button>
              )}
              <button
                type="button"
                onClick={onLogout}
                title="Keluar dari akun"
                style={{
                  background: 'rgba(239,68,68,0.16)',
                  border: '1px solid rgba(248,113,113,0.4)',
                  color: '#fca5a5',
                  cursor: 'pointer',
                  padding: '4px 6px',
                  borderRadius: 6,
                  display: 'inline-flex',
                  alignItems: 'center',
                }}
              >
                <LogOut size={13} />
              </button>
            </div>
          </div>

          {/* Primary Tabs: Titik / Pole vs Kabel vs Cluster */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr 1fr',
              gap: 5,
              padding: '8px 10px',
              background: '#f1f5f9',
              borderBottom: '1px solid #e2e8f0',
            }}
          >
            <button
              type="button"
              onClick={() => {
                setActiveTab('markers');
                setDrawingClusterPoints([]);
                setShowExportMenu(false);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 4,
                padding: '7px 6px',
                borderRadius: 8,
                border:
                  activeTab === 'markers'
                    ? '1px solid #2563eb'
                    : '1px solid transparent',
                background: activeTab === 'markers' ? '#ffffff' : 'transparent',
                color: activeTab === 'markers' ? '#2563eb' : '#475569',
                fontWeight: 700,
                fontSize: 12,
                cursor: 'pointer',
                boxShadow:
                  activeTab === 'markers'
                    ? '0 1px 3px rgba(15,23,42,0.08)'
                    : 'none',
              }}
            >
              <MapPin size={13} /> Titik ({markers.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('cables');
                setDrawingClusterPoints([]);
                setShowExportMenu(false);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 4,
                padding: '7px 6px',
                borderRadius: 8,
                border:
                  activeTab === 'cables'
                    ? '1px solid #2563eb'
                    : '1px solid transparent',
                background: activeTab === 'cables' ? '#ffffff' : 'transparent',
                color: activeTab === 'cables' ? '#2563eb' : '#475569',
                fontWeight: 700,
                fontSize: 12,
                cursor: 'pointer',
                boxShadow:
                  activeTab === 'cables'
                    ? '0 1px 3px rgba(15,23,42,0.08)'
                    : 'none',
              }}
            >
              <Cable size={13} /> Kabel ({cables.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('clusters');
                setShowExportMenu(false);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 4,
                padding: '7px 6px',
                borderRadius: 8,
                border:
                  activeTab === 'clusters'
                    ? '1px solid #7c3aed'
                    : '1px solid transparent',
                background: activeTab === 'clusters' ? '#ffffff' : 'transparent',
                color: activeTab === 'clusters' ? '#7c3aed' : '#475569',
                fontWeight: 700,
                fontSize: 12,
                cursor: 'pointer',
                boxShadow:
                  activeTab === 'clusters'
                    ? '0 1px 3px rgba(15,23,42,0.08)'
                    : 'none',
              }}
            >
              <Pentagon size={13} /> Cluster ({clusters.length})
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
                placeholder={
                  activeTab === 'clusters'
                    ? 'Cari nama cluster, kode, homepass, tag...'
                    : activeTab === 'cables'
                      ? 'Cari kabel, C24-C144, start, end, lokasi...'
                      : 'Cari judul, tag, surveyor, atribut...'
                }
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

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: activeTab === 'clusters' ? '1fr' : '1fr 1fr',
                gap: 6,
              }}
            >
              {activeTab === 'cables' ? (
                <select
                  value={filterCableCategory}
                  onChange={(e) => setFilterCableCategory(e.target.value)}
                  style={filterSelectStyle}
                >
                  <option value="all">Semua Kabel (C24–C144)</option>
                  {DEFAULT_CABLE_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              ) : activeTab === 'markers' ? (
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
              ) : null}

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
            {activeTab === 'clusters' ? (
              <span>
                Menampilkan <strong>{filteredClusters.length}</strong> dari{' '}
                <strong>{clusters.length}</strong> cluster
              </span>
            ) : activeTab === 'cables' ? (
              <span>
                Menampilkan <strong>{filteredCables.length}</strong> dari{' '}
                <strong>{cables.length}</strong> kabel
              </span>
            ) : (
              <span>
                Menampilkan <strong>{filteredMarkers.length}</strong> dari{' '}
                <strong>{markers.length}</strong> titik
              </span>
            )}
            <div style={{ display: 'flex', gap: 8 }}>
              {activeTab === 'markers' && permissions.canManageCategories && (
                <button
                  type="button"
                  onClick={() => setShowCategoryModal(true)}
                  style={textActionStyle}
                  title="Kelola kategori"
                >
                  <Settings size={13} /> Kategori
                </button>
              )}
              {permissions.canResetAll &&
                (activeTab === 'clusters'
                  ? clusters.length > 0
                  : activeTab === 'cables'
                    ? cables.length > 0
                    : markers.length > 0) && (
                <button
                  type="button"
                  onClick={handleClearAll}
                  style={{ ...textActionStyle, color: '#dc2626' }}
                  title={
                    activeTab === 'clusters'
                      ? 'Hapus semua boundary cluster'
                      : activeTab === 'cables'
                        ? 'Hapus semua tag kabel'
                        : 'Hapus semua titik'
                  }
                >
                  <Trash2 size={13} /> Reset
                </button>
              )}
            </div>
          </div>

          {/* List */}
          <div style={{ flex: 1, overflowY: 'auto', padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {loading ? (
              <div style={emptyStateStyle}>Memuat data survey lokal...</div>
            ) : activeTab === 'clusters' ? (
              filteredClusters.length === 0 ? (
                <div style={emptyStateStyle}>
                  <Pentagon size={28} color="#94a3b8" style={{ marginBottom: 8 }} />
                  <div style={{ fontWeight: 600, color: '#334155', marginBottom: 4 }}>
                    {clusters.length === 0
                      ? 'Belum ada boundary cluster'
                      : 'Tidak ada cluster yang cocok'}
                  </div>
                  <div style={{ fontSize: 12, color: '#64748b' }}>
                    {clusters.length === 0
                      ? 'Klik "Gambar Cluster" di atas peta lalu klik minimal 3 titik batas wilayah untuk membuat poligon boundary.'
                      : 'Ubah kata kunci pencarian atau filter status/tag.'}
                  </div>
                </div>
              ) : (
                filteredClusters.map((cl) => {
                  const isSelected = cl.id === selectedClusterId;
                  const areaStr = formatArea(computePolygonAreaSqMeters(cl.points));
                  const insideMarkers = markers.filter((m) =>
                    isPointInPolygon({ lat: m.lat, lng: m.lng }, cl.points),
                  ).length;
                  const insideCables = cables.filter((c) =>
                    isPointInPolygon({ lat: c.lat, lng: c.lng }, cl.points),
                  ).length;

                  return (
                    <div
                      key={cl.id}
                      onClick={() => handleSelectCluster(cl.id)}
                      style={{
                        padding: '10px 12px',
                        borderRadius: 10,
                        border: isSelected
                          ? `1.5px solid ${cl.color}`
                          : '1px solid #e2e8f0',
                        background: isSelected ? '#f5f3ff' : '#ffffff',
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
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                          <span
                            style={{
                              width: 12,
                              height: 12,
                              borderRadius: 3,
                              background: `${cl.color}40`,
                              border: `2px solid ${cl.color}`,
                              flexShrink: 0,
                            }}
                          />
                          <span
                            style={{
                              fontWeight: 600,
                              fontSize: 13.5,
                              color: '#0f172a',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {cl.name}
                          </span>
                        </div>
                        <span
                          style={{
                            fontSize: 10.5,
                            fontWeight: 600,
                            padding: '2px 7px',
                            borderRadius: 9999,
                            background: `${STATUS_COLORS[cl.status]}1a`,
                            color: STATUS_COLORS[cl.status],
                            flexShrink: 0,
                          }}
                        >
                          {STATUS_LABELS[cl.status]}
                        </span>
                      </div>

                      <div
                        style={{
                          fontSize: 11.5,
                          color: '#334155',
                          marginTop: 5,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          flexWrap: 'wrap',
                          fontWeight: 500,
                        }}
                      >
                        {cl.code && (
                          <span
                            style={{
                              background: '#f1f5f9',
                              padding: '1px 6px',
                              borderRadius: 5,
                              fontWeight: 700,
                              color: '#0f172a',
                            }}
                          >
                            {cl.code}
                          </span>
                        )}
                        <span>{areaStr}</span>
                        {cl.homepass && (
                          <>
                            <span>•</span>
                            <span>{cl.homepass} HP</span>
                          </>
                        )}
                      </div>

                      <div
                        style={{
                          fontSize: 11.5,
                          color: '#64748b',
                          marginTop: 4,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          flexWrap: 'wrap',
                        }}
                      >
                        <span>{cl.points.length} titik sudut</span>
                        <span>•</span>
                        <span>
                          {insideMarkers} Titik, {insideCables} Kabel
                        </span>
                      </div>

                      {cl.tags.length > 0 && (
                        <div
                          style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            gap: 4,
                            marginTop: 6,
                          }}
                        >
                          {cl.tags.map((t) => (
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
              )
            ) : activeTab === 'cables' ? (
              filteredCables.length === 0 ? (
                <div style={emptyStateStyle}>
                  <Cable size={28} color="#94a3b8" style={{ marginBottom: 8 }} />
                  <div style={{ fontWeight: 600, color: '#334155', marginBottom: 4 }}>
                    {cables.length === 0
                      ? 'Belum ada tag kabel'
                      : 'Tidak ada tag kabel yang cocok'}
                  </div>
                  <div style={{ fontSize: 12, color: '#64748b' }}>
                    {cables.length === 0
                      ? 'Klik "Tambah Kabel" di atas peta lalu klik lokasi di peta, atau gunakan "Tag Kabel di GPS".'
                      : 'Ubah kata kunci pencarian atau filter kategori/status/tag.'}
                  </div>
                </div>
              ) : (
                filteredCables.map((c) => {
                  const cat = cableCatMap.get(c.categoryId);
                  const isSelected = c.id === selectedCableId;
                  return (
                    <div
                      key={c.id}
                      onClick={() => handleSelectCable(c.id)}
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
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                          <span
                            style={{
                              fontSize: 10.5,
                              fontWeight: 800,
                              padding: '2px 6px',
                              borderRadius: 6,
                              background: c.color,
                              color: '#ffffff',
                              flexShrink: 0,
                            }}
                          >
                            {cat?.name ?? c.categoryId.toUpperCase()}
                          </span>
                          <span
                            style={{
                              fontWeight: 600,
                              fontSize: 13.5,
                              color: '#0f172a',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {c.title}
                          </span>
                        </div>
                        <span
                          style={{
                            fontSize: 10.5,
                            fontWeight: 600,
                            padding: '2px 7px',
                            borderRadius: 9999,
                            background: `${STATUS_COLORS[c.status]}1a`,
                            color: STATUS_COLORS[c.status],
                            flexShrink: 0,
                          }}
                        >
                          {STATUS_LABELS[c.status]}
                        </span>
                      </div>

                      {(c.length || c.startPoint || c.endPoint) && (
                        <div
                          style={{
                            fontSize: 12,
                            color: '#334155',
                            marginTop: 5,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            flexWrap: 'wrap',
                            fontWeight: 500,
                          }}
                        >
                          {c.length && (
                            <span
                              style={{
                                background: '#f1f5f9',
                                padding: '1px 6px',
                                borderRadius: 5,
                                fontWeight: 700,
                                color: '#0f172a',
                              }}
                            >
                              {c.length} m
                            </span>
                          )}
                          {(c.startPoint || c.endPoint) && (
                            <span>
                              {c.startPoint || '—'} &rarr; {c.endPoint || '—'}
                            </span>
                          )}
                        </div>
                      )}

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
                        <span
                          style={{
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            maxWidth: 210,
                          }}
                        >
                          {c.location || `${c.lat.toFixed(5)}, ${c.lng.toFixed(5)}`}
                        </span>
                        {c.photos.length > 0 && (
                          <>
                            <span>•</span>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                              <Camera size={11} /> {c.photos.length}
                            </span>
                          </>
                        )}
                      </div>

                      {c.tags.length > 0 && (
                        <div
                          style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            gap: 4,
                            marginTop: 6,
                          }}
                        >
                          {c.tags.map((t) => (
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
              )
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
            {permissions.canImport && (
              <>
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
              </>
            )}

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
                <Download size={14} /> Ekspor (
                {activeTab === 'clusters'
                  ? filteredClusters.length
                  : activeTab === 'cables'
                    ? filteredCables.length
                    : filteredMarkers.length}
                )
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
                <Menu size={16} /> Daftar (
                {markers.length + cables.length + clusters.length})
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setAddMode(false);
                setDrawingClusterPoints([]);
              }}
              style={toolbarBtnStyle(!addMode)}
              title="Mode Jelajah"
            >
              <MousePointer size={15} />{' '}
              <span className="toolbar-btn-label-hide-mobile">Jelajah</span>
            </button>

            {permissions.canCreate && (
              <button
                type="button"
                onClick={() => {
                  setAddMode((prev) => {
                    if (prev) setDrawingClusterPoints([]);
                    return !prev;
                  });
                }}
                style={toolbarBtnStyle(addMode)}
                title={
                  activeTab === 'clusters'
                    ? 'Gambar Poligon Cluster (Klik Peta)'
                    : activeTab === 'cables'
                      ? 'Tambah Kabel (Klik Peta)'
                      : 'Tambah Titik (Klik Peta)'
                }
              >
                {activeTab === 'clusters' ? (
                  <Pentagon size={15} />
                ) : (
                  <Plus size={16} />
                )}{' '}
                <span className="toolbar-btn-label-hide-mobile">
                  {activeTab === 'clusters'
                    ? 'Gambar Cluster'
                    : activeTab === 'cables'
                      ? 'Tambah Kabel (Klik Peta)'
                      : 'Tambah Titik (Klik Peta)'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handleLocateMe(false)}
              style={toolbarBtnStyle(false)}
              title="Pusatkan peta ke lokasi GPS saya"
            >
              <Crosshair size={15} />{' '}
              <span className="toolbar-btn-label-hide-mobile">Lokasi Saya</span>
            </button>

            {permissions.canCreate && (
              <button
                type="button"
                onClick={() => handleLocateMe(true)}
                style={toolbarBtnStyle(false)}
                title={
                  activeTab === 'clusters'
                    ? 'Tambahkan posisi GPS saat ini sebagai titik sudut poligon cluster'
                    : activeTab === 'cables'
                      ? 'Buat tag kabel langsung di koordinat GPS saat ini'
                      : 'Buat titik survey langsung di koordinat GPS saat ini'
                }
              >
                <Navigation size={15} />{' '}
                <span className="toolbar-btn-label-hide-mobile">
                  {activeTab === 'clusters'
                    ? 'Titik Cluster di GPS'
                    : activeTab === 'cables'
                      ? 'Tag Kabel di GPS'
                      : 'Tag di GPS'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowSyncModal(true)}
              style={toolbarBtnStyle(false)}
              title="Simpan / Sinkronisasi ke Database, Google Drive, atau Nextcloud"
            >
              <Cloud size={15} />{' '}
              <span className="toolbar-btn-label-hide-mobile">Cloud / DB</span>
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
        {addMode && permissions.canCreate && (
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
              maxWidth: '92vw',
              flexWrap: 'wrap',
              justifyContent: 'center',
            }}
          >
            {activeTab === 'clusters' ? (
              <>
                <Pentagon size={14} color="#a78bfa" />
                <span>
                  {drawingClusterPoints.length === 0
                    ? 'Klik peta untuk menandai sudut poligon cluster (min. 3 titik)'
                    : `Poligon Cluster: ${drawingClusterPoints.length} titik${
                        drawingClusterPoints.length >= 3
                          ? ` • ${formatArea(computePolygonAreaSqMeters(drawingClusterPoints))}`
                          : ''
                      }`}
                </span>
                {drawingClusterPoints.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setDrawingClusterPoints((prev) => prev.slice(0, -1))
                    }
                    style={{
                      background: 'rgba(255,255,255,0.16)',
                      border: 'none',
                      color: '#ffffff',
                      borderRadius: 9999,
                      padding: '3px 9px',
                      fontSize: 11.5,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    <Undo2 size={12} /> Undo
                  </button>
                )}
                {drawingClusterPoints.length >= 3 && (
                  <button
                    type="button"
                    onClick={handleFinishClusterDrawing}
                    style={{
                      background: '#10b981',
                      border: 'none',
                      color: '#ffffff',
                      borderRadius: 9999,
                      padding: '3px 10px',
                      fontSize: 11.5,
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    <Check size={12} /> Selesai
                  </button>
                )}
              </>
            ) : activeTab === 'cables' ? (
              <>
                <Cable size={14} color="#60a5fa" />
                Klik di mana saja pada peta untuk menempatkan tag kabel baru
              </>
            ) : (
              <>
                <MapPin size={14} color="#60a5fa" />
                Klik di mana saja pada peta untuk menempatkan titik survey baru
              </>
            )}
            <button
              type="button"
              onClick={() => {
                setAddMode(false);
                setDrawingClusterPoints([]);
              }}
              style={{
                background: 'rgba(255,255,255,0.15)',
                border: 'none',
                color: '#ffffff',
                borderRadius: 9999,
                padding: '3px 9px',
                fontSize: 11.5,
                cursor: 'pointer',
              }}
            >
              Batal
            </button>
          </div>
        )}

        <SurveyMap
          markers={filteredMarkers}
          cables={filteredCables}
          clusters={filteredClusters}
          drawingClusterPoints={drawingClusterPoints}
          selectedMarkerId={selectedMarkerId}
          selectedCableId={selectedCableId}
          selectedClusterId={selectedClusterId}
          userLocation={userLocation}
          initialCenter={initialCenter}
          addMode={addMode && permissions.canCreate}
          canDragPins={permissions.canDragPin}
          baseMap={baseMap}
          flyToTarget={flyToTarget}
          fitBoundsTarget={fitBoundsTarget}
          onMapClick={handleMapClick}
          onSelectMarker={handleSelectMarker}
          onMarkerDragEnd={handleMarkerDragEnd}
          onSelectCable={handleSelectCable}
          onCableDragEnd={handleCableDragEnd}
          onSelectCluster={handleSelectCluster}
          onClusterVertexDragEnd={handleClusterVertexDragEnd}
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
        {permissions.canCreate && (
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
        )}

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
          permissions={permissions}
          onSave={handleSaveMarker}
          onDelete={handleDeleteMarker}
          onClose={() => {
            setDraftMarker(null);
            setSelectedMarkerId(null);
          }}
        />
      )}

      {/* Right Drawer for Create / Edit Cable */}
      {activeCable && (
        <CableDrawer
          key={activeCable.id}
          cable={activeCable}
          isNew={Boolean(draftCable)}
          allKnownTags={allKnownTags}
          poleTitles={poleTitles}
          permissions={permissions}
          onSave={handleSaveCable}
          onDelete={handleDeleteCable}
          onClose={() => {
            setDraftCable(null);
            setSelectedCableId(null);
          }}
        />
      )}

      {/* Right Drawer for Create / Edit Cluster */}
      {activeCluster && (
        <ClusterDrawer
          key={activeCluster.id}
          cluster={activeCluster}
          isNew={Boolean(draftCluster)}
          allKnownTags={allKnownTags}
          markers={markers}
          cables={cables}
          permissions={permissions}
          onSave={handleSaveCluster}
          onDelete={handleDeleteCluster}
          onClose={() => {
            setDraftCluster(null);
            setSelectedClusterId(null);
          }}
        />
      )}

      {/* Category Modal */}
      {showCategoryModal && permissions.canManageCategories && (
        <CategoryModal
          categories={categories}
          onAdd={handleAddCategory}
          onDelete={handleDeleteCategory}
          onClose={() => setShowCategoryModal(false)}
        />
      )}

      {/* Cloud & Database Sync Modal */}
      {showSyncModal && (
        <SyncModal
          markers={markers}
          cables={cables}
          clusters={clusters}
          categories={categories}
          onMergeRemoteData={handleMergeRemoteData}
          onAutoSyncChange={setFirebaseAutoSync}
          onClose={() => setShowSyncModal(false)}
        />
      )}

      {/* User & Role Management Modal */}
      {showUsersModal && permissions.canManageUsers && (
        <UsersModal
          currentUser={userProfile}
          permissions={permissions}
          onCurrentUserRoleUpdated={onProfileRoleChange}
          onClose={() => setShowUsersModal(false)}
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
