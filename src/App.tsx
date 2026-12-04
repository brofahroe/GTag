import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  Camera,
  Check,
  Cloud,
  Crosshair,
  Download,
  Filter,
  Folder,
  FolderPlus,
  Home,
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
  HOMEPASS_TYPE_COLORS,
  HOMEPASS_TYPE_LABELS,
  STATUS_COLORS,
  STATUS_LABELS,
  type ActiveTab,
  type BaseMapType,
  type ClusterBoundary,
  type GeoPoint,
  type HomePassTag,
  type HomePassType,
  type SurveyCategory,
  type SurveyFolder,
  type SurveyMarker,
  type SurveyStatus,
  type UserLocation,
} from './types/survey';
import {
  bulkSaveClusters,
  bulkSaveFolders,
  bulkSaveHomePasses,
  bulkSaveMarkers,
  clearAllClusters,
  clearAllHomePasses,
  clearAllMarkers,
  deleteCategory,
  deleteCluster,
  deleteFolder,
  deleteHomePass,
  deleteMarker,
  getAllCategories,
  getAllClusters,
  getAllFolders,
  getAllHomePasses,
  getAllMarkers,
  saveCategory,
  saveCluster,
  saveFolder,
  saveHomePass,
  saveMarker,
} from './utils/db';
import {
  exportClustersToCSV,
  exportClustersToGeoJSON,
  exportClustersToKML,
  exportHomePassesToCSV,
  exportHomePassesToGeoJSON,
  exportHomePassesToKML,
  exportToCSV,
  exportToGeoJSON,
  exportToKML,
  importClustersFromGeoJSON,
  importClustersFromKML,
  importHomePassesFromCSV,
  importHomePassesFromGeoJSON,
  importHomePassesFromKML,
  importFromCSV,
  importFromGeoJSON,
  importFromKML,
  triggerDownload,
} from './utils/io';
import {
  deleteClusterFromFirebase,
  deleteFolderFromFirebase,
  deleteHomePassFromFirebase,
  deleteMarkerFromFirebase,
  pullAllFromFirebase,
  saveClusterToFirebase,
  saveFolderToFirebase,
  saveHomePassToFirebase,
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
import { HomePassDrawer } from './components/HomePassDrawer';
import { ClusterDrawer } from './components/ClusterDrawer';
import { CategoryModal } from './components/CategoryModal';
import { FolderModal } from './components/FolderModal';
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
  folderId?: string,
  ownerUid?: string,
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
    folderId,
    ownerUid,
    customFields: [],
    photos: [],
    createdAt: now,
    updatedAt: now,
  };
}

function getNextHomePassTitle(existingHomePasses: HomePassTag[]): string {
  let maxNum = 0;
  for (const hp of existingHomePasses) {
    const match = /^HP#(\d+)$/i.exec(hp.title.trim());
    if (match) {
      const n = Number(match[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  const nextNum = Math.max(maxNum + 1, existingHomePasses.length + 1);
  return `HP#${nextNum}`;
}

function createEmptyHomePass(
  lat: number,
  lng: number,
  existingHomePasses: HomePassTag[],
  clusters: ClusterBoundary[],
  defaultSurveyor = '',
  folderId?: string,
  ownerUid?: string,
): HomePassTag {
  const containingCluster = clusters.find((cl) =>
    isPointInPolygon({ lat, lng }, cl.points),
  );
  const now = new Date().toISOString();
  return {
    id:
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `hp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: getNextHomePassTitle(existingHomePasses),
    houseNumber: '',
    street: '',
    fullAddress: '',
    buildingType: 'rumah',
    color: HOMEPASS_TYPE_COLORS.rumah,
    lat,
    lng,
    clusterName: containingCluster
      ? containingCluster.code || containingCluster.name
      : '',
    fatCode: '',
    status: 'pending',
    surveyor: defaultSurveyor,
    folderId,
    ownerUid,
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
  folderId?: string,
  ownerUid?: string,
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
    folderId,
    ownerUid,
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
  const defaultPersonalFolderId = `folder_${userProfile.uid}_default`;
  const canViewAllFolders = userProfile.role !== 'surveyor';

  const [activeTab, setActiveTab] = useState<ActiveTab>('markers');
  const [markers, setMarkers] = useState<SurveyMarker[]>([]);
  const [homepasses, setHomepasses] = useState<HomePassTag[]>([]);
  const [clusters, setClusters] = useState<ClusterBoundary[]>([]);
  const [folders, setFolders] = useState<SurveyFolder[]>([]);
  const [activeFolderId, setActiveFolderId] = useState<string>(() =>
    userProfile.role === 'surveyor' ? `folder_${userProfile.uid}_default` : 'all',
  );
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
  const [selectedHomePassId, setSelectedHomePassId] = useState<string | null>(
    null,
  );
  const [draftHomePass, setDraftHomePass] = useState<HomePassTag | null>(null);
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
  const [filterHomePassType, setFilterHomePassType] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterTag, setFilterTag] = useState<string>('all');

  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [showFolderModal, setShowFolderModal] = useState(false);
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
      const [
        loadedCats,
        loadedMarkers,
        loadedHomePasses,
        loadedClusters,
        loadedFoldersRaw,
      ] = await Promise.all([
        getAllCategories(),
        getAllMarkers(),
        getAllHomePasses(),
        getAllClusters(),
        getAllFolders(),
      ]);
      if (cancelled) return;

      // Ensure the signed-in user always has their own personal default folder
      let loadedFolders = loadedFoldersRaw;
      const hasOwnDefault = loadedFolders.some(
        (f) => f.id === defaultPersonalFolderId,
      );
      if (!hasOwnDefault) {
        const now = new Date().toISOString();
        const personalFolder: SurveyFolder = {
          id: defaultPersonalFolderId,
          name: `Folder ${userProfile.displayName || userProfile.email}`,
          ownerUid: userProfile.uid,
          ownerName: userProfile.displayName || userProfile.email,
          ownerEmail: userProfile.email,
          color: '#2563eb',
          createdAt: now,
          updatedAt: now,
        };
        await saveFolder(personalFolder);
        loadedFolders = [personalFolder, ...loadedFolders];
        if (loadSyncSettings().firebaseAutoSync && navigator.onLine) {
          void saveFolderToFirebase(personalFolder).catch(() => undefined);
        }
      }

      if (cancelled) return;
      setCategories(loadedCats);
      setMarkers(loadedMarkers);
      setHomepasses(loadedHomePasses);
      setClusters(loadedClusters);
      setFolders(loadedFolders);
      setLoading(false);

      if (loadSyncSettings().firebaseAutoSync && navigator.onLine) {
        try {
          const remote = await pullAllFromFirebase();
          if (cancelled) return;

          if (remote.folders.length > 0) {
            const mergedMap = new Map(loadedFolders.map((f) => [f.id, f]));
            const toPersist: SurveyFolder[] = [];
            for (const rf of remote.folders) {
              const local = mergedMap.get(rf.id);
              if (
                !local ||
                new Date(rf.updatedAt).getTime() >=
                  new Date(local.updatedAt).getTime()
              ) {
                mergedMap.set(rf.id, rf);
                toPersist.push(rf);
              }
            }
            if (toPersist.length > 0) {
              await bulkSaveFolders(toPersist);
              if (!cancelled) {
                setFolders(
                  Array.from(mergedMap.values()).sort(
                    (a, b) =>
                      new Date(a.createdAt).getTime() -
                      new Date(b.createdAt).getTime(),
                  ),
                );
              }
            }
          }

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

          if (remote.homepasses.length > 0) {
            const mergedMap = new Map(loadedHomePasses.map((hp) => [hp.id, hp]));
            const toPersist: HomePassTag[] = [];
            for (const rhp of remote.homepasses) {
              const local = mergedMap.get(rhp.id);
              if (
                !local ||
                new Date(rhp.updatedAt).getTime() >=
                  new Date(local.updatedAt).getTime()
              ) {
                mergedMap.set(rhp.id, rhp);
                toPersist.push(rhp);
              }
            }
            if (toPersist.length > 0) {
              await bulkSaveHomePasses(toPersist);
              if (!cancelled) {
                setHomepasses(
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
  }, [
    defaultPersonalFolderId,
    userProfile.displayName,
    userProfile.email,
    userProfile.uid,
  ]);

  const visibleFolders = useMemo(() => {
    if (canViewAllFolders) return folders;
    return folders.filter((f) => f.ownerUid === userProfile.uid);
  }, [folders, canViewAllFolders, userProfile.uid]);

  const ownFolderIds = useMemo(
    () =>
      new Set(
        folders
          .filter((f) => f.ownerUid === userProfile.uid)
          .map((f) => f.id),
      ),
    [folders, userProfile.uid],
  );

  const folderMap = useMemo(
    () => new Map(folders.map((f) => [f.id, f])),
    [folders],
  );

  const targetCreateFolderId =
    activeFolderId !== 'all' ? activeFolderId : defaultPersonalFolderId;

  const matchesFolder = useCallback(
    (item: { folderId?: string; ownerUid?: string }) => {
      if (activeFolderId !== 'all') {
        return item.folderId === activeFolderId;
      }
      if (canViewAllFolders) return true;
      return (
        !item.folderId ||
        ownFolderIds.has(item.folderId) ||
        item.ownerUid === userProfile.uid
      );
    },
    [activeFolderId, canViewAllFolders, ownFolderIds, userProfile.uid],
  );

  const allKnownTags = useMemo(() => {
    const set = new Set<string>();
    for (const m of markers) {
      for (const t of m.tags) {
        if (t.trim()) set.add(t.trim());
      }
    }
    for (const hp of homepasses) {
      for (const t of hp.tags) {
        if (t.trim()) set.add(t.trim());
      }
    }
    for (const cl of clusters) {
      for (const t of cl.tags) {
        if (t.trim()) set.add(t.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [markers, homepasses, clusters]);

  const clusterNames = useMemo(
    () =>
      Array.from(
        new Set(
          clusters.map((cl) => (cl.code || cl.name).trim()).filter(Boolean),
        ),
      ),
    [clusters],
  );

  const filteredMarkers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return markers.filter((m) => {
      if (!matchesFolder(m)) return false;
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
  }, [markers, matchesFolder, searchQuery, filterCategory, filterStatus, filterTag]);

  const filteredHomePasses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return homepasses.filter((hp) => {
      if (!matchesFolder(hp)) return false;
      if (
        filterHomePassType !== 'all' &&
        hp.buildingType !== filterHomePassType
      ) {
        return false;
      }
      if (filterStatus !== 'all' && hp.status !== filterStatus) {
        return false;
      }
      if (filterTag !== 'all' && !hp.tags.includes(filterTag)) {
        return false;
      }
      if (!q) return true;
      return (
        hp.title.toLowerCase().includes(q) ||
        hp.houseNumber.toLowerCase().includes(q) ||
        hp.street.toLowerCase().includes(q) ||
        hp.fullAddress.toLowerCase().includes(q) ||
        hp.clusterName.toLowerCase().includes(q) ||
        hp.fatCode.toLowerCase().includes(q) ||
        hp.surveyor.toLowerCase().includes(q) ||
        hp.description.toLowerCase().includes(q) ||
        hp.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [
    homepasses,
    matchesFolder,
    searchQuery,
    filterHomePassType,
    filterStatus,
    filterTag,
  ]);

  const filteredClusters = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return clusters.filter((cl) => {
      if (!matchesFolder(cl)) return false;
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
  }, [clusters, matchesFolder, searchQuery, filterStatus, filterTag]);

  const activeMarker = useMemo(() => {
    if (draftMarker) return draftMarker;
    if (!selectedMarkerId) return null;
    return markers.find((m) => m.id === selectedMarkerId) ?? null;
  }, [draftMarker, selectedMarkerId, markers]);

  const activeHomePass = useMemo(() => {
    if (draftHomePass) return draftHomePass;
    if (!selectedHomePassId) return null;
    return homepasses.find((hp) => hp.id === selectedHomePassId) ?? null;
  }, [draftHomePass, selectedHomePassId, homepasses]);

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
    if (activeTab === 'homepasses') {
      const newHp = createEmptyHomePass(
        lat,
        lng,
        homepasses,
        clusters,
        defaultSurveyorName,
        targetCreateFolderId,
        userProfile.uid,
      );
      setDraftHomePass(newHp);
      setSelectedHomePassId(null);
      setDraftMarker(null);
      setSelectedMarkerId(null);
      setDraftCluster(null);
      setSelectedClusterId(null);
      setAddMode(false);
      return;
    }
    const newMarker = createEmptyMarker(
      lat,
      lng,
      categories,
      markers,
      defaultSurveyorName,
      targetCreateFolderId,
      userProfile.uid,
    );
    setDraftMarker(newMarker);
    setSelectedMarkerId(null);
    setDraftHomePass(null);
    setSelectedHomePassId(null);
    setDraftCluster(null);
    setSelectedClusterId(null);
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
      targetCreateFolderId,
      userProfile.uid,
    );
    setDraftCluster(newCluster);
    setSelectedClusterId(null);
    setDraftMarker(null);
    setSelectedMarkerId(null);
    setDraftHomePass(null);
    setSelectedHomePassId(null);
    setDrawingClusterPoints([]);
    setAddMode(false);
  };

  const handleSelectMarker = (id: string) => {
    setActiveTab('markers');
    setDraftMarker(null);
    setDraftHomePass(null);
    setSelectedHomePassId(null);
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

  const handleSelectHomePass = (id: string) => {
    setActiveTab('homepasses');
    setDraftHomePass(null);
    setDraftMarker(null);
    setSelectedMarkerId(null);
    setDraftCluster(null);
    setSelectedClusterId(null);
    setSelectedHomePassId(id);
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setSidebarOpen(false);
    }
    const found = homepasses.find((hp) => hp.id === id);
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
    setDraftHomePass(null);
    setSelectedHomePassId(null);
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

  const handleSaveHomePass = async (saved: HomePassTag) => {
    try {
      await saveHomePass(saved);
      setHomepasses((prev) => {
        const exists = prev.some((hp) => hp.id === saved.id);
        if (exists) {
          return prev.map((hp) => (hp.id === saved.id ? saved : hp));
        }
        return [saved, ...prev];
      });
      setDraftHomePass(null);
      setSelectedHomePassId(null);
      showToast(`HomePass "${saved.title}" disimpan`);
      if (firebaseAutoSync) {
        void saveHomePassToFirebase(saved).catch(() => undefined);
      }
    } catch (err) {
      showToast(
        err instanceof Error
          ? `Gagal menyimpan HomePass: ${err.message}`
          : 'Gagal menyimpan HomePass',
      );
    }
  };

  const handleDeleteHomePass = async (id: string) => {
    await deleteHomePass(id);
    setHomepasses((prev) => prev.filter((hp) => hp.id !== id));
    if (selectedHomePassId === id) setSelectedHomePassId(null);
    showToast('Tag HomePass dihapus');
    if (firebaseAutoSync) {
      void deleteHomePassFromFirebase(id).catch(() => undefined);
    }
  };

  const handleHomePassDragEnd = async (id: string, lat: number, lng: number) => {
    const target = homepasses.find((hp) => hp.id === id);
    if (!target) return;
    const containingCluster = clusters.find((cl) =>
      isPointInPolygon({ lat, lng }, cl.points),
    );
    const updated: HomePassTag = {
      ...target,
      lat,
      lng,
      clusterName: containingCluster
        ? containingCluster.code || containingCluster.name
        : target.clusterName,
      updatedAt: new Date().toISOString(),
    };
    await saveHomePass(updated);
    setHomepasses((prev) => prev.map((hp) => (hp.id === id ? updated : hp)));
    showToast('Posisi HomePass diperbarui');
    if (firebaseAutoSync) {
      void saveHomePassToFirebase(updated).catch(() => undefined);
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
          } else if (activeTab === 'homepasses') {
            setDraftHomePass(
              createEmptyHomePass(
                latitude,
                longitude,
                homepasses,
                clusters,
                defaultSurveyorName,
                targetCreateFolderId,
                userProfile.uid,
              ),
            );
            setSelectedHomePassId(null);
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
                targetCreateFolderId,
                userProfile.uid,
              ),
            );
            setSelectedMarkerId(null);
            setDraftHomePass(null);
            setSelectedHomePassId(null);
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

    if (activeTab === 'homepasses') {
      const target = filteredHomePasses;
      if (target.length === 0) {
        showToast('Tidak ada HomePass untuk diekspor');
        return;
      }
      if (format === 'geojson') {
        triggerDownload(
          exportHomePassesToGeoJSON(target),
          `gtag-homepass-${stamp}.geojson`,
          'application/geo+json',
        );
      } else if (format === 'kml') {
        triggerDownload(
          exportHomePassesToKML(target),
          `gtag-homepass-${stamp}.kml`,
          'application/vnd.google-earth.kml+xml',
        );
      } else {
        triggerDownload(
          exportHomePassesToCSV(target),
          `gtag-homepass-${stamp}.csv`,
          'text/csv;charset=utf-8',
        );
      }
      showToast(
        `Berhasil ekspor ${target.length} HomePass (${format.toUpperCase()})`,
      );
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

        const taggedImported = imported.map((cl) => ({
          ...cl,
          folderId: targetCreateFolderId,
          ownerUid: userProfile.uid,
        }));
        await bulkSaveClusters(taggedImported);
        setClusters((prev) => [...taggedImported, ...prev]);
        hasCenteredOnInitialLocationRef.current = true;
        setFitBoundsTarget({ points: taggedImported[0].points, ts: Date.now() });
        showToast(
          `Berhasil impor ${taggedImported.length} boundary cluster dari ${file.name}`,
        );
        return;
      }

      if (activeTab === 'homepasses') {
        let imported: HomePassTag[] = [];
        if (lower.endsWith('.geojson') || lower.endsWith('.json')) {
          imported = importHomePassesFromGeoJSON(text);
        } else if (lower.endsWith('.kml')) {
          imported = importHomePassesFromKML(text);
        } else if (lower.endsWith('.csv')) {
          imported = importHomePassesFromCSV(text);
        } else {
          throw new Error('Format file harus .geojson, .json, .kml, atau .csv');
        }

        if (imported.length === 0) {
          showToast('Tidak ada data HomePass valid yang ditemukan di file');
          return;
        }

        const taggedImported = imported.map((hp) => ({
          ...hp,
          folderId: targetCreateFolderId,
          ownerUid: userProfile.uid,
        }));
        await bulkSaveHomePasses(taggedImported);
        setHomepasses((prev) => [...taggedImported, ...prev]);
        hasCenteredOnInitialLocationRef.current = true;
        setFlyToTarget({
          lat: taggedImported[0].lat,
          lng: taggedImported[0].lng,
          zoom: 18,
          ts: Date.now(),
        });
        showToast(
          `Berhasil impor ${taggedImported.length} HomePass dari ${file.name}`,
        );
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

      const taggedImported = imported.map((m) => ({
        ...m,
        folderId: targetCreateFolderId,
        ownerUid: userProfile.uid,
      }));
      await bulkSaveMarkers(taggedImported);
      setMarkers((prev) => [...taggedImported, ...prev]);
      hasCenteredOnInitialLocationRef.current = true;
      setFlyToTarget({
        lat: taggedImported[0].lat,
        lng: taggedImported[0].lng,
        zoom: 14,
        ts: Date.now(),
      });
      showToast(
        `Berhasil impor ${taggedImported.length} titik dari ${file.name}`,
      );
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

    if (activeTab === 'homepasses') {
      if (homepasses.length === 0) return;
      if (
        !confirm(
          `Hapus semua ${homepasses.length} tag HomePass dari penyimpanan lokal?`,
        )
      ) {
        return;
      }
      await clearAllHomePasses();
      setHomepasses([]);
      setSelectedHomePassId(null);
      setDraftHomePass(null);
      showToast('Semua data HomePass dihapus');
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

  const handleCreateFolder = async (name: string, color: string) => {
    const now = new Date().toISOString();
    const newFolder: SurveyFolder = {
      id:
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? `folder_${crypto.randomUUID()}`
          : `folder_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name,
      ownerUid: userProfile.uid,
      ownerName: userProfile.displayName || userProfile.email,
      ownerEmail: userProfile.email,
      color,
      createdAt: now,
      updatedAt: now,
    };
    await saveFolder(newFolder);
    setFolders((prev) => [...prev, newFolder]);
    setActiveFolderId(newFolder.id);
    showToast(`Folder "${newFolder.name}" dibuat`);
    if (firebaseAutoSync) {
      void saveFolderToFirebase(newFolder).catch(() => undefined);
    }
  };

  const handleRenameFolder = async (folderId: string, name: string) => {
    const target = folders.find((f) => f.id === folderId);
    if (!target) return;
    const updated: SurveyFolder = {
      ...target,
      name,
      updatedAt: new Date().toISOString(),
    };
    await saveFolder(updated);
    setFolders((prev) => prev.map((f) => (f.id === folderId ? updated : f)));
    showToast(`Folder diubah menjadi "${name}"`);
    if (firebaseAutoSync) {
      void saveFolderToFirebase(updated).catch(() => undefined);
    }
  };

  const handleDeleteFolder = async (folderId: string) => {
    const target = folders.find((f) => f.id === folderId);
    if (!target) return;
    const fallbackFolderId = `folder_${target.ownerUid}_default`;

    await deleteFolder(folderId);
    setFolders((prev) => prev.filter((f) => f.id !== folderId));
    if (activeFolderId === folderId) {
      setActiveFolderId(
        canViewAllFolders ? 'all' : defaultPersonalFolderId,
      );
    }

    const updatedMarkers = markers
      .filter((m) => m.folderId === folderId)
      .map((m) => ({ ...m, folderId: fallbackFolderId }));
    if (updatedMarkers.length > 0) {
      await bulkSaveMarkers(updatedMarkers);
      setMarkers((prev) =>
        prev.map((m) =>
          m.folderId === folderId ? { ...m, folderId: fallbackFolderId } : m,
        ),
      );
      if (firebaseAutoSync) {
        updatedMarkers.forEach((m) => {
          void saveMarkerToFirebase(m).catch(() => undefined);
        });
      }
    }

    const updatedHomePasses = homepasses
      .filter((hp) => hp.folderId === folderId)
      .map((hp) => ({ ...hp, folderId: fallbackFolderId }));
    if (updatedHomePasses.length > 0) {
      await bulkSaveHomePasses(updatedHomePasses);
      setHomepasses((prev) =>
        prev.map((hp) =>
          hp.folderId === folderId ? { ...hp, folderId: fallbackFolderId } : hp,
        ),
      );
      if (firebaseAutoSync) {
        updatedHomePasses.forEach((hp) => {
          void saveHomePassToFirebase(hp).catch(() => undefined);
        });
      }
    }

    const updatedClusters = clusters
      .filter((cl) => cl.folderId === folderId)
      .map((cl) => ({ ...cl, folderId: fallbackFolderId }));
    if (updatedClusters.length > 0) {
      await bulkSaveClusters(updatedClusters);
      setClusters((prev) =>
        prev.map((cl) =>
          cl.folderId === folderId ? { ...cl, folderId: fallbackFolderId } : cl,
        ),
      );
      if (firebaseAutoSync) {
        updatedClusters.forEach((cl) => {
          void saveClusterToFirebase(cl).catch(() => undefined);
        });
      }
    }

    showToast(`Folder "${target.name}" dihapus`);
    if (firebaseAutoSync) {
      void deleteFolderFromFirebase(folderId).catch(() => undefined);
    }
  };

  const handleMergeRemoteData = async (remote: {
    markers?: SurveyMarker[];
    homepasses?: HomePassTag[];
    clusters?: ClusterBoundary[];
    folders?: SurveyFolder[];
  }) => {
    if (Array.isArray(remote.folders) && remote.folders.length > 0) {
      await bulkSaveFolders(remote.folders);
      setFolders((prev) => {
        const merged = new Map(prev.map((f) => [f.id, f]));
        for (const f of remote.folders ?? []) {
          merged.set(f.id, f);
        }
        return Array.from(merged.values()).sort(
          (a, b) =>
            new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
        );
      });
    }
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
    if (Array.isArray(remote.homepasses) && remote.homepasses.length > 0) {
      await bulkSaveHomePasses(remote.homepasses);
      setHomepasses((prev) => {
        const merged = new Map(prev.map((hp) => [hp.id, hp]));
        for (const hp of remote.homepasses ?? []) {
          merged.set(hp.id, hp);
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

          {/* Folder Selector Bar */}
          <div
            style={{
              padding: '8px 10px',
              background: '#ffffff',
              borderBottom: '1px solid #e2e8f0',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Folder
              size={15}
              color={folderMap.get(activeFolderId)?.color ?? '#2563eb'}
              fill={`${folderMap.get(activeFolderId)?.color ?? '#2563eb'}26`}
              style={{ flexShrink: 0 }}
            />
            <select
              value={activeFolderId}
              onChange={(e) => setActiveFolderId(e.target.value)}
              style={{
                flex: 1,
                minWidth: 0,
                padding: '6px 8px',
                borderRadius: 7,
                border: '1px solid #cbd5e1',
                fontSize: 12,
                fontWeight: 600,
                background: '#f8fafc',
                color: '#0f172a',
              }}
            >
              <option value="all">
                {canViewAllFolders ? 'Semua Folder Surveyor' : 'Semua Folder Saya'}
              </option>
              {visibleFolders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                  {canViewAllFolders && f.ownerName
                    ? ` — ${f.ownerName}`
                    : ''}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setShowFolderModal(true)}
              title="Buat & kelola folder survey"
              style={{
                padding: '6px 8px',
                borderRadius: 7,
                border: '1px solid #bfdbfe',
                background: '#eff6ff',
                color: '#1d4ed8',
                fontSize: 11.5,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                flexShrink: 0,
              }}
            >
              <FolderPlus size={13} /> Folder
            </button>
          </div>

          {/* Primary Tabs: Titik / Pole vs HomePass vs Cluster */}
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
                padding: '7px 5px',
                borderRadius: 8,
                border:
                  activeTab === 'markers'
                    ? '1px solid #2563eb'
                    : '1px solid transparent',
                background: activeTab === 'markers' ? '#ffffff' : 'transparent',
                color: activeTab === 'markers' ? '#2563eb' : '#475569',
                fontWeight: 700,
                fontSize: 11.5,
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
                setActiveTab('homepasses');
                setDrawingClusterPoints([]);
                setShowExportMenu(false);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 4,
                padding: '7px 5px',
                borderRadius: 8,
                border:
                  activeTab === 'homepasses'
                    ? '1px solid #059669'
                    : '1px solid transparent',
                background:
                  activeTab === 'homepasses' ? '#ffffff' : 'transparent',
                color: activeTab === 'homepasses' ? '#059669' : '#475569',
                fontWeight: 700,
                fontSize: 11.5,
                cursor: 'pointer',
                boxShadow:
                  activeTab === 'homepasses'
                    ? '0 1px 3px rgba(15,23,42,0.08)'
                    : 'none',
              }}
            >
              <Home size={13} /> HP ({homepasses.length})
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
                padding: '7px 5px',
                borderRadius: 8,
                border:
                  activeTab === 'clusters'
                    ? '1px solid #7c3aed'
                    : '1px solid transparent',
                background: activeTab === 'clusters' ? '#ffffff' : 'transparent',
                color: activeTab === 'clusters' ? '#7c3aed' : '#475569',
                fontWeight: 700,
                fontSize: 11.5,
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
                    : activeTab === 'homepasses'
                      ? 'Cari no. rumah, jalan, cluster, FAT...'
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
              {activeTab === 'homepasses' ? (
                <select
                  value={filterHomePassType}
                  onChange={(e) => setFilterHomePassType(e.target.value)}
                  style={filterSelectStyle}
                >
                  <option value="all">Semua Bangunan</option>
                  {(Object.keys(HOMEPASS_TYPE_LABELS) as HomePassType[]).map(
                    (t) => (
                      <option key={t} value={t}>
                        {HOMEPASS_TYPE_LABELS[t]}
                      </option>
                    ),
                  )}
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
            ) : activeTab === 'homepasses' ? (
              <span>
                Menampilkan <strong>{filteredHomePasses.length}</strong> dari{' '}
                <strong>{homepasses.length}</strong> HomePass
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
                  : activeTab === 'homepasses'
                    ? homepasses.length > 0
                    : markers.length > 0) && (
                <button
                  type="button"
                  onClick={handleClearAll}
                  style={{ ...textActionStyle, color: '#dc2626' }}
                  title={
                    activeTab === 'clusters'
                      ? 'Hapus semua boundary cluster'
                      : activeTab === 'homepasses'
                        ? 'Hapus semua HomePass'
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
                  const insideHomePasses = homepasses.filter((hp) =>
                    isPointInPolygon({ lat: hp.lat, lng: hp.lng }, cl.points),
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
                          {insideMarkers} Titik, {insideHomePasses} HP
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
            ) : activeTab === 'homepasses' ? (
              filteredHomePasses.length === 0 ? (
                <div style={emptyStateStyle}>
                  <Home size={28} color="#94a3b8" style={{ marginBottom: 8 }} />
                  <div style={{ fontWeight: 600, color: '#334155', marginBottom: 4 }}>
                    {homepasses.length === 0
                      ? 'Belum ada tag HomePass'
                      : 'Tidak ada HomePass yang cocok'}
                  </div>
                  <div style={{ fontSize: 12, color: '#64748b' }}>
                    {homepasses.length === 0
                      ? 'Klik "Tag HomePass" lalu klik rumah di peta — nomor rumah otomatis diambil dari peta sebagai judul titik.'
                      : 'Ubah kata kunci pencarian atau filter bangunan/status/tag.'}
                  </div>
                </div>
              ) : (
                filteredHomePasses.map((hp) => {
                  const isSelected = hp.id === selectedHomePassId;
                  return (
                    <div
                      key={hp.id}
                      onClick={() => handleSelectHomePass(hp.id)}
                      style={{
                        padding: '10px 12px',
                        borderRadius: 10,
                        border: isSelected
                          ? '1.5px solid #059669'
                          : '1px solid #e2e8f0',
                        background: isSelected ? '#ecfdf5' : '#ffffff',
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
                              width: 22,
                              height: 22,
                              borderRadius: 6,
                              background: hp.color,
                              color: '#ffffff',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                          >
                            <Home size={12} />
                          </span>
                          <span
                            style={{
                              fontWeight: 700,
                              fontSize: 13.5,
                              color: '#0f172a',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {hp.title}
                          </span>
                        </div>
                        <span
                          style={{
                            fontSize: 10.5,
                            fontWeight: 600,
                            padding: '2px 7px',
                            borderRadius: 9999,
                            background: `${STATUS_COLORS[hp.status]}1a`,
                            color: STATUS_COLORS[hp.status],
                            flexShrink: 0,
                          }}
                        >
                          {STATUS_LABELS[hp.status]}
                        </span>
                      </div>

                      <div
                        style={{
                          fontSize: 11.5,
                          color: '#64748b',
                          marginTop: 5,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          flexWrap: 'wrap',
                        }}
                      >
                        <span>{HOMEPASS_TYPE_LABELS[hp.buildingType]}</span>
                        {hp.street && (
                          <>
                            <span>•</span>
                            <span
                              style={{
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                                maxWidth: 165,
                              }}
                            >
                              {hp.street}
                            </span>
                          </>
                        )}
                        {hp.clusterName && (
                          <>
                            <span>•</span>
                            <span style={{ color: '#7c3aed', fontWeight: 600 }}>
                              {hp.clusterName}
                            </span>
                          </>
                        )}
                        {hp.photos.length > 0 && (
                          <>
                            <span>•</span>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                              <Camera size={11} /> {hp.photos.length}
                            </span>
                          </>
                        )}
                      </div>

                      {hp.tags.length > 0 && (
                        <div
                          style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            gap: 4,
                            marginTop: 6,
                          }}
                        >
                          {hp.tags.map((t) => (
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
                  : activeTab === 'homepasses'
                    ? filteredHomePasses.length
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
                {markers.length + homepasses.length + clusters.length})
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
                    : activeTab === 'homepasses'
                      ? 'Tag HomePass (Klik Rumah di Peta)'
                      : 'Tambah Titik (Klik Peta)'
                }
              >
                {activeTab === 'clusters' ? (
                  <Pentagon size={15} />
                ) : activeTab === 'homepasses' ? (
                  <Home size={15} />
                ) : (
                  <Plus size={16} />
                )}{' '}
                <span className="toolbar-btn-label-hide-mobile">
                  {activeTab === 'clusters'
                    ? 'Gambar Cluster'
                    : activeTab === 'homepasses'
                      ? 'Tag HomePass'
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
                    : activeTab === 'homepasses'
                      ? 'Tag HomePass di koordinat GPS saat ini (otomatis grab nomor rumah)'
                      : 'Buat titik survey langsung di koordinat GPS saat ini'
                }
              >
                <Navigation size={15} />{' '}
                <span className="toolbar-btn-label-hide-mobile">
                  {activeTab === 'clusters'
                    ? 'Titik Cluster di GPS'
                    : activeTab === 'homepasses'
                      ? 'Tag HP di GPS'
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
            ) : activeTab === 'homepasses' ? (
              <>
                <Home size={14} color="#34d399" />
                Klik rumah di peta untuk tag HomePass (nomor rumah otomatis diambil)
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
          homepasses={filteredHomePasses}
          clusters={filteredClusters}
          drawingClusterPoints={drawingClusterPoints}
          selectedMarkerId={selectedMarkerId}
          selectedHomePassId={selectedHomePassId}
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
          onSelectHomePass={handleSelectHomePass}
          onHomePassDragEnd={handleHomePassDragEnd}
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
          folders={visibleFolders}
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

      {/* Right Drawer for Create / Edit HomePass */}
      {activeHomePass && (
        <HomePassDrawer
          key={activeHomePass.id}
          homepass={activeHomePass}
          isNew={Boolean(draftHomePass)}
          allKnownTags={allKnownTags}
          clusterNames={clusterNames}
          folders={visibleFolders}
          existingHomePasses={homepasses}
          permissions={permissions}
          onSave={handleSaveHomePass}
          onDelete={handleDeleteHomePass}
          onClose={() => {
            setDraftHomePass(null);
            setSelectedHomePassId(null);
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
          homepasses={homepasses}
          folders={visibleFolders}
          permissions={permissions}
          onSave={handleSaveCluster}
          onDelete={handleDeleteCluster}
          onClose={() => {
            setDraftCluster(null);
            setSelectedClusterId(null);
          }}
        />
      )}

      {/* Folder Management Modal */}
      {showFolderModal && (
        <FolderModal
          folders={visibleFolders}
          activeFolderId={activeFolderId}
          currentUser={userProfile}
          canCreateFolder={permissions.canCreate || permissions.canManageUsers}
          canManageAllFolders={canViewAllFolders}
          markers={markers}
          homepasses={homepasses}
          clusters={clusters}
          onSelectFolder={setActiveFolderId}
          onCreateFolder={handleCreateFolder}
          onRenameFolder={handleRenameFolder}
          onDeleteFolder={handleDeleteFolder}
          onClose={() => setShowFolderModal(false)}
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
          homepasses={homepasses}
          clusters={clusters}
          folders={folders}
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
