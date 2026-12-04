import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Camera,
  ExternalLink,
  Home,
  KeyRound,
  Plus,
  RefreshCw,
  Save,
  ScanText,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type { RolePermissions } from '../types/auth';
import {
  HOMEPASS_TYPE_COLORS,
  HOMEPASS_TYPE_LABELS,
  STATUS_LABELS,
  type HomePassTag,
  type HomePassType,
  type PhotoAttachment,
  type SurveyFolder,
  type SurveyStatus,
} from '../types/survey';
import {
  GEOCODE_PROVIDER_LABELS,
  buildGoogleMapsUrl,
  countConfiguredApiKeys,
  grabHouseNumberFromMap,
  loadGeocodeApiKeys,
  loadGeocodeProvider,
  saveGeocodeApiKeys,
  saveGeocodeProvider,
  suggestHouseNumbersFromNeighbors,
  type GeocodeApiKeys,
  type GeocodeProvider,
  type HouseNumberCandidate,
} from '../utils/geocode';
import { scanHouseNumberPlaque } from '../utils/ocr';

interface HomePassDrawerProps {
  homepass: HomePassTag | null;
  isNew: boolean;
  allKnownTags: string[];
  clusterNames: string[];
  folders: SurveyFolder[];
  existingHomePasses: HomePassTag[];
  permissions: RolePermissions;
  onSave: (hp: HomePassTag) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

const COLOR_PRESETS = [
  '#059669',
  '#2563eb',
  '#0891b2',
  '#7c3aed',
  '#d97706',
  '#dc2626',
  '#db2777',
  '#475569',
];

async function compressImage(file: File): Promise<PhotoAttachment> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('File bukan gambar yang valid.'));
      img.onload = () => {
        const maxDim = 1200;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas tidak tersedia.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        resolve({
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          name: file.name,
          dataUrl,
          createdAt: new Date().toISOString(),
        });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function HomePassDrawer({
  homepass,
  isNew,
  allKnownTags,
  clusterNames,
  folders,
  existingHomePasses,
  permissions,
  onSave,
  onDelete,
  onClose,
}: HomePassDrawerProps) {
  const [title, setTitle] = useState(homepass?.title ?? '');
  const [houseNumber, setHouseNumber] = useState(homepass?.houseNumber ?? '');
  const [street, setStreet] = useState(homepass?.street ?? '');
  const [fullAddress, setFullAddress] = useState(homepass?.fullAddress ?? '');
  const [buildingType, setBuildingType] = useState<HomePassType>(
    homepass?.buildingType ?? 'rumah',
  );
  const [color, setColor] = useState(
    homepass?.color ?? HOMEPASS_TYPE_COLORS.rumah,
  );
  const [lat, setLat] = useState(homepass ? homepass.lat.toFixed(6) : '');
  const [lng, setLng] = useState(homepass ? homepass.lng.toFixed(6) : '');
  const [clusterName, setClusterName] = useState(homepass?.clusterName ?? '');
  const [fatCode, setFatCode] = useState(homepass?.fatCode ?? '');
  const [folderId, setFolderId] = useState(homepass?.folderId ?? '');
  const [status, setStatus] = useState<SurveyStatus>(
    homepass?.status ?? 'pending',
  );
  const [surveyor, setSurveyor] = useState(homepass?.surveyor ?? '');
  const [tags, setTags] = useState<string[]>(homepass?.tags ?? []);
  const [tagInput, setTagInput] = useState('');
  const [description, setDescription] = useState(homepass?.description ?? '');
  const [photos, setPhotos] = useState<PhotoAttachment[]>(homepass?.photos ?? []);
  const [previewPhoto, setPreviewPhoto] = useState<PhotoAttachment | null>(null);
  const [uploading, setUploading] = useState(false);

  const [provider, setProvider] = useState<GeocodeProvider>(() =>
    loadGeocodeProvider(),
  );
  const [apiKeys, setApiKeys] = useState<GeocodeApiKeys>(() =>
    loadGeocodeApiKeys(),
  );
  const [showApiKeyBox, setShowApiKeyBox] = useState(false);
  const [grabbing, setGrabbing] = useState(isNew);
  const [scanningOcr, setScanningOcr] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [grabInfo, setGrabInfo] = useState<{
    tone: 'ok' | 'warn' | 'err';
    text: string;
  } | null>(null);
  const [candidates, setCandidates] = useState<HouseNumberCandidate[]>([]);
  const userEditedTitleRef = useRef(false);

  const configuredKeyCount = countConfiguredApiKeys(apiKeys);

  const updateApiKey = (field: keyof GeocodeApiKeys, val: string) => {
    setApiKeys((prev) => {
      const next = { ...prev, [field]: val.trim() };
      saveGeocodeApiKeys(next);
      return next;
    });
  };

  const neighborSuggestions = useMemo(() => {
    const parsedLat = Number(lat);
    const parsedLng = Number(lng);
    if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) return [];
    return suggestHouseNumbersFromNeighbors(
      parsedLat,
      parsedLng,
      existingHomePasses,
      homepass?.id,
    );
  }, [lat, lng, existingHomePasses, homepass?.id]);

  useEffect(() => {
    if (!isNew || !homepass) return;
    let cancelled = false;
    async function autoGrab() {
      if (!homepass) return;
      try {
        const currentProvider = loadGeocodeProvider();
        const currentKeys = loadGeocodeApiKeys();
        const res = await grabHouseNumberFromMap(
          homepass.lat,
          homepass.lng,
          currentProvider,
          currentKeys,
        );
        if (cancelled) return;
        setCandidates(res.candidates);
        const detectedTitle = res.houseNumber || res.buildingName;
        if (res.error) {
          setGrabInfo({ tone: 'err', text: res.error });
        } else if (detectedTitle && !userEditedTitleRef.current) {
          setTitle(detectedTitle);
          setHouseNumber(res.houseNumber || detectedTitle);
          setGrabInfo({
            tone: 'ok',
            text: `No. rumah dari ${res.sourceLabel}: "${detectedTitle}"`,
          });
        } else {
          setGrabInfo({
            tone: 'warn',
            text: 'No. rumah tidak ditemukan di peta — coba sumber lain, Scan Plang (OCR), saran tetangga, atau isi manual.',
          });
        }
        if (res.street) setStreet((prev) => prev || res.street);
        if (res.fullAddress) setFullAddress((prev) => prev || res.fullAddress);
      } finally {
        if (!cancelled) setGrabbing(false);
      }
    }
    void autoGrab();
    return () => {
      cancelled = true;
    };
  }, [isNew, homepass]);

  if (!homepass) return null;

  const handleManualGrab = async (selectedProvider: GeocodeProvider = provider) => {
    const parsedLat = Number(lat);
    const parsedLng = Number(lng);
    if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) {
      alert('Koordinat tidak valid.');
      return;
    }
    setGrabbing(true);
    setGrabInfo(null);
    try {
      const res = await grabHouseNumberFromMap(
        parsedLat,
        parsedLng,
        selectedProvider,
        apiKeys,
      );
      setCandidates(res.candidates);
      const detectedTitle = res.houseNumber || res.buildingName;
      if (res.error) {
        setGrabInfo({ tone: 'err', text: res.error });
      } else if (detectedTitle) {
        setTitle(detectedTitle);
        setHouseNumber(res.houseNumber || detectedTitle);
        setGrabInfo({
          tone: 'ok',
          text: `Diambil dari ${res.sourceLabel}: "${detectedTitle}"`,
        });
      } else {
        setGrabInfo({
          tone: 'warn',
          text: `Nomor rumah tidak ditemukan lewat ${GEOCODE_PROVIDER_LABELS[selectedProvider]}.`,
        });
      }
      if (res.street) setStreet(res.street);
      if (res.fullAddress) setFullAddress(res.fullAddress);
    } finally {
      setGrabbing(false);
    }
  };

  const handleScanPlaqueOcr = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanningOcr(true);
    setOcrProgress(0);
    setGrabInfo(null);
    try {
      const [ocrResult, compressed] = await Promise.all([
        scanHouseNumberPlaque(file, (pct) => setOcrProgress(pct)),
        compressImage(file).catch(() => null),
      ]);

      if (compressed) {
        setPhotos((prev) => [...prev, compressed]);
      }

      if (ocrResult.candidates.length > 0) {
        const ocrCands: HouseNumberCandidate[] = ocrResult.candidates.map(
          (val) => ({
            label: val,
            houseNumber: val,
            street: '',
            fullAddress: '',
            source: 'ocr',
            sourceLabel: 'OCR',
          }),
        );
        setCandidates((prev) => {
          const seen = new Set(ocrCands.map((c) => c.label.toLowerCase()));
          return [
            ...ocrCands,
            ...prev.filter((p) => !seen.has(p.label.toLowerCase())),
          ];
        });
        userEditedTitleRef.current = true;
        setTitle(ocrResult.bestMatch);
        setHouseNumber(ocrResult.bestMatch);
        setGrabInfo({
          tone: 'ok',
          text: `OCR membaca plang: "${ocrResult.bestMatch}" (+ foto dilampirkan)`,
        });
      } else {
        setGrabInfo({
          tone: 'warn',
          text: ocrResult.rawText
            ? `OCR tidak mendeteksi pola nomor rumah (teks terbaca: "${ocrResult.rawText.slice(0, 40)}").`
            : 'Teks plang tidak terbaca — pastikan foto terang & fokus ke nomor rumah.',
        });
      }
    } catch (err) {
      setGrabInfo({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Gagal menjalankan scan OCR.',
      });
    } finally {
      setScanningOcr(false);
      setOcrProgress(0);
      e.target.value = '';
    }
  };

  const applyCandidate = (cand: HouseNumberCandidate) => {
    userEditedTitleRef.current = true;
    setTitle(cand.label);
    setHouseNumber(cand.houseNumber || cand.label);
    if (cand.street) setStreet(cand.street);
    if (cand.fullAddress) setFullAddress(cand.fullAddress);
    setGrabInfo({
      tone: 'ok',
      text: `Dipilih dari ${cand.sourceLabel}: "${cand.label}"`,
    });
  };

  const handleTypeChange = (nextType: HomePassType) => {
    setBuildingType(nextType);
    setColor(HOMEPASS_TYPE_COLORS[nextType]);
  };

  const addTag = (raw: string) => {
    const cleaned = raw.trim().replace(/^#/, '');
    if (cleaned && !tags.includes(cleaned)) {
      setTags((prev) => [...prev, cleaned]);
    }
    setTagInput('');
  };

  const removeTag = (t: string) => {
    setTags((prev) => prev.filter((item) => item !== t));
  };

  const handlePhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      const processed: PhotoAttachment[] = [];
      for (const file of Array.from(files)) {
        processed.push(await compressImage(file));
      }
      setPhotos((prev) => [...prev, ...processed]);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Gagal mengunggah foto');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const parsedLat = Number(lat);
    const parsedLng = Number(lng);
    if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) {
      alert('Koordinat tidak valid.');
      return;
    }

    const pendingTag = tagInput.trim().replace(/^#/, '');
    const finalTags =
      pendingTag && !tags.includes(pendingTag) ? [...tags, pendingTag] : tags;

    const cleanTitle = title.trim() || 'HomePass';
    onSave({
      ...homepass,
      title: cleanTitle,
      houseNumber: houseNumber.trim() || cleanTitle,
      street: street.trim(),
      fullAddress: fullAddress.trim(),
      buildingType,
      color,
      lat: parsedLat,
      lng: parsedLng,
      clusterName: clusterName.trim(),
      fatCode: fatCode.trim(),
      folderId: folderId || undefined,
      status,
      surveyor: surveyor.trim(),
      tags: finalTags,
      description: description.trim(),
      photos,
      updatedAt: new Date().toISOString(),
    });
  };

  const suggestedTags = allKnownTags
    .filter((t) => !tags.includes(t))
    .slice(0, 8);

  return (
    <>
      <aside className="marker-drawer">
        <div
          style={{
            padding: '14px 16px',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: '#f8fafc',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Home size={18} color={color} />
            <strong style={{ fontSize: 15 }}>
              {isNew ? 'Tag HomePass Baru' : 'Detail Tag HomePass'}
            </strong>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            style={{
              background: 'transparent',
              border: 'none',
              cursor: 'pointer',
              padding: 4,
              borderRadius: 6,
              color: '#64748b',
            }}
          >
            <X size={18} />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: 16,
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          {!permissions.canEditCoreFields && (
            <div
              style={{
                padding: '8px 10px',
                borderRadius: 8,
                background: '#ecfeff',
                border: '1px solid #a5f3fc',
                color: '#155e75',
                fontSize: 11.5,
                lineHeight: 1.4,
              }}
            >
              <strong>Mode Permit:</strong> Anda dapat memperbarui Status
              Verifikasi, Catatan, Tags, dan Foto dokumentasi.
            </div>
          )}

          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 4,
              }}
            >
              <label style={{ ...labelStyle, marginBottom: 0 }}>
                No. Rumah / Judul Titik *
              </label>
              {Number.isFinite(Number(lat)) && Number.isFinite(Number(lng)) && (
                <a
                  href={buildGoogleMapsUrl(Number(lat), Number(lng))}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    color: '#2563eb',
                    fontSize: 11,
                    fontWeight: 600,
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 3,
                  }}
                >
                  Cek Google Maps <ExternalLink size={11} />
                </a>
              )}
            </div>
            <input
              type="text"
              required
              disabled={!permissions.canEditCoreFields}
              value={title}
              onChange={(e) => {
                userEditedTitleRef.current = true;
                setTitle(e.target.value);
                setHouseNumber(e.target.value);
              }}
              placeholder="Contoh: 12A / Blok B-5"
              style={inputStyle}
            />

            {/* Multi-Provider Grab Bar */}
            {permissions.canEditCoreFields && (
              <div
                style={{
                  marginTop: 7,
                  padding: 8,
                  borderRadius: 8,
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
                  <select
                    value={provider}
                    onChange={(e) => {
                      const next = e.target.value as GeocodeProvider;
                      setProvider(next);
                      saveGeocodeProvider(next);
                      if (
                        (next === 'tomtom' && !apiKeys.tomtom) ||
                        (next === 'geoapify' && !apiKeys.geoapify) ||
                        (next === 'locationiq' && !apiKeys.locationiq) ||
                        (next === 'opencage' && !apiKeys.opencage) ||
                        (next === 'google' && !apiKeys.google)
                      ) {
                        setShowApiKeyBox(true);
                      }
                    }}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      padding: '6px 8px',
                      borderRadius: 7,
                      border: '1px solid #cbd5e1',
                      fontSize: 11.5,
                      background: '#ffffff',
                      color: '#0f172a',
                      fontWeight: 600,
                    }}
                  >
                    {(
                      Object.keys(GEOCODE_PROVIDER_LABELS) as GeocodeProvider[]
                    ).map((p) => (
                      <option key={p} value={p}>
                        {GEOCODE_PROVIDER_LABELS[p]}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={grabbing || scanningOcr}
                    onClick={() => void handleManualGrab(provider)}
                    style={{
                      padding: '6px 10px',
                      borderRadius: 7,
                      border: 'none',
                      background: '#059669',
                      color: '#ffffff',
                      fontSize: 11.5,
                      fontWeight: 700,
                      cursor: grabbing ? 'wait' : 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      flexShrink: 0,
                    }}
                  >
                    <RefreshCw size={12} />
                    {grabbing ? 'Cari...' : 'Grab'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowApiKeyBox((prev) => !prev)}
                    title="Atur Free API Keys (TomTom, Geoapify, LocationIQ, OpenCage, Google)"
                    style={{
                      padding: '6px 7px',
                      borderRadius: 7,
                      border: '1px solid #cbd5e1',
                      background: showApiKeyBox ? '#eff6ff' : '#ffffff',
                      color: configuredKeyCount > 0 ? '#059669' : '#64748b',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 3,
                      fontSize: 11,
                      fontWeight: 700,
                    }}
                  >
                    <KeyRound size={13} />
                    {configuredKeyCount > 0 && <span>{configuredKeyCount}</span>}
                  </button>
                </div>

                {/* Camera / Plaque OCR Button */}
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    padding: '7px 10px',
                    borderRadius: 7,
                    border: '1px dashed #2563eb',
                    background: '#eff6ff',
                    color: '#1d4ed8',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: scanningOcr ? 'wait' : 'pointer',
                    opacity: scanningOcr ? 0.75 : 1,
                  }}
                >
                  <ScanText size={14} />
                  {scanningOcr
                    ? `Membaca Plang (OCR)... ${ocrProgress}%`
                    : 'Scan Nomor Rumah via Kamera (OCR Gratis)'}
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    disabled={scanningOcr}
                    onChange={(e) => void handleScanPlaqueOcr(e)}
                    style={{ display: 'none' }}
                  />
                </label>

                {showApiKeyBox && (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                      padding: 8,
                      borderRadius: 7,
                      background: '#ffffff',
                      border: '1px solid #cbd5e1',
                    }}
                  >
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#0f172a' }}>
                      Free API Keys (Tersimpan Lokal di Browser)
                    </div>
                    <input
                      type="password"
                      value={apiKeys.tomtom}
                      onChange={(e) => updateApiKey('tomtom', e.target.value)}
                      placeholder="TomTom API Key (2.500/hari gratis — developer.tomtom.com)"
                      style={{ ...inputStyle, padding: '6px 8px', fontSize: 11.5 }}
                    />
                    <input
                      type="password"
                      value={apiKeys.geoapify}
                      onChange={(e) => updateApiKey('geoapify', e.target.value)}
                      placeholder="Geoapify API Key (3.000/hari gratis — geoapify.com)"
                      style={{ ...inputStyle, padding: '6px 8px', fontSize: 11.5 }}
                    />
                    <input
                      type="password"
                      value={apiKeys.locationiq}
                      onChange={(e) => updateApiKey('locationiq', e.target.value)}
                      placeholder="LocationIQ API Key (5.000/hari gratis — locationiq.com)"
                      style={{ ...inputStyle, padding: '6px 8px', fontSize: 11.5 }}
                    />
                    <input
                      type="password"
                      value={apiKeys.opencage}
                      onChange={(e) => updateApiKey('opencage', e.target.value)}
                      placeholder="OpenCage API Key (2.500/hari gratis — opencagedata.com)"
                      style={{ ...inputStyle, padding: '6px 8px', fontSize: 11.5 }}
                    />
                    <input
                      type="password"
                      value={apiKeys.google}
                      onChange={(e) => updateApiKey('google', e.target.value)}
                      placeholder="Google Maps Geocoding API Key (opsional)"
                      style={{ ...inputStyle, padding: '6px 8px', fontSize: 11.5 }}
                    />
                    <div style={{ fontSize: 10.5, color: '#64748b' }}>
                      Mode <strong>Auto</strong> otomatis menggabungkan ArcGIS, OSM,
                      dan semua sumber yang API Key-nya sudah diisi di atas.
                    </div>
                  </div>
                )}

                {(grabbing || scanningOcr || grabInfo) && (
                  <div
                    style={{
                      fontSize: 11,
                      color:
                        grabbing || scanningOcr
                          ? '#2563eb'
                          : grabInfo?.tone === 'ok'
                            ? '#047857'
                            : grabInfo?.tone === 'err'
                              ? '#b91c1c'
                              : '#64748b',
                      fontWeight: 500,
                    }}
                  >
                    {scanningOcr
                      ? `Memproses OCR plang nomor rumah (${ocrProgress}%)...`
                      : grabbing
                        ? `Mencari nomor rumah (${GEOCODE_PROVIDER_LABELS[provider]})...`
                        : grabInfo?.text}
                  </div>
                )}

                {/* Candidate Chips from Multiple Map Providers */}
                {candidates.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                    <span
                      style={{
                        fontSize: 10.5,
                        color: '#64748b',
                        alignSelf: 'center',
                        marginRight: 2,
                      }}
                    >
                      Hasil Map:
                    </span>
                    {candidates.map((cand) => (
                      <button
                        key={`${cand.source}-${cand.label}`}
                        type="button"
                        onClick={() => applyCandidate(cand)}
                        style={{
                          fontSize: 11,
                          padding: '2px 8px',
                          borderRadius: 9999,
                          border: '1px solid #a7f3d0',
                          background: '#ecfdf5',
                          color: '#047857',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {cand.sourceLabel}: {cand.label}
                      </button>
                    ))}
                  </div>
                )}

                {/* Neighbor Auto-Increment Suggestions */}
                {neighborSuggestions.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                    <span
                      style={{
                        fontSize: 10.5,
                        color: '#64748b',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 3,
                        marginRight: 2,
                      }}
                    >
                      <Sparkles size={11} color="#d97706" />
                      Tetangga ({neighborSuggestions[0].fromTitle},{' '}
                      {neighborSuggestions[0].distanceMeters}m):
                    </span>
                    {neighborSuggestions.map((s) => (
                      <button
                        key={s.value}
                        type="button"
                        onClick={() => {
                          userEditedTitleRef.current = true;
                          setTitle(s.value);
                          setHouseNumber(s.value);
                          setGrabInfo({
                            tone: 'ok',
                            text: `Diisi dari prediksi tetangga "${s.fromTitle}" (${s.deltaLabel})`,
                          });
                        }}
                        style={{
                          fontSize: 11,
                          padding: '2px 8px',
                          borderRadius: 9999,
                          border: '1px solid #fde68a',
                          background: '#fffbeb',
                          color: '#b45309',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {s.value}{' '}
                        <span style={{ fontWeight: 500, opacity: 0.8 }}>
                          ({s.deltaLabel})
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div>
            <label style={labelStyle}>Jenis Bangunan</label>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {(Object.keys(HOMEPASS_TYPE_LABELS) as HomePassType[]).map((t) => {
                const active = buildingType === t;
                const c = HOMEPASS_TYPE_COLORS[t];
                return (
                  <button
                    key={t}
                    type="button"
                    disabled={!permissions.canEditCoreFields}
                    onClick={() => handleTypeChange(t)}
                    style={{
                      padding: '6px 10px',
                      borderRadius: 8,
                      border: active ? `2px solid ${c}` : '1px solid #cbd5e1',
                      background: active ? c : '#ffffff',
                      color: active ? '#ffffff' : '#0f172a',
                      fontWeight: 600,
                      fontSize: 12,
                      cursor: permissions.canEditCoreFields
                        ? 'pointer'
                        : 'not-allowed',
                      opacity: permissions.canEditCoreFields ? 1 : 0.75,
                    }}
                  >
                    {HOMEPASS_TYPE_LABELS[t]}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label style={labelStyle}>Nama Jalan / Blok</label>
            <input
              type="text"
              disabled={!permissions.canEditCoreFields}
              value={street}
              onChange={(e) => setStreet(e.target.value)}
              placeholder="Otomatis dari map atau isi manual..."
              style={inputStyle}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={labelStyle}>Cluster</label>
              <input
                type="text"
                list="gtag-cluster-suggestions"
                disabled={!permissions.canEditCoreFields}
                value={clusterName}
                onChange={(e) => setClusterName(e.target.value)}
                placeholder="Auto-deteksi boundary"
                style={inputStyle}
              />
            </div>
            <div>
              <label style={labelStyle}>FAT / ODP Terdekat</label>
              <input
                type="text"
                disabled={!permissions.canEditCoreFields}
                value={fatCode}
                onChange={(e) => setFatCode(e.target.value)}
                placeholder="Contoh: FAT-01"
                style={inputStyle}
              />
            </div>
          </div>

          {clusterNames.length > 0 && (
            <datalist id="gtag-cluster-suggestions">
              {clusterNames.map((cn) => (
                <option key={cn} value={cn} />
              ))}
            </datalist>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={labelStyle}>Latitude</label>
              <input
                type="number"
                step="any"
                disabled={!permissions.canEditCoreFields}
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                style={inputStyle}
              />
            </div>
            <div>
              <label style={labelStyle}>Longitude</label>
              <input
                type="number"
                step="any"
                disabled={!permissions.canEditCoreFields}
                value={lng}
                onChange={(e) => setLng(e.target.value)}
                style={inputStyle}
              />
            </div>
          </div>

          {!isNew && permissions.canDragPin && (
            <div style={{ fontSize: 11, color: '#64748b', marginTop: -8 }}>
              Tip: Geser pin HomePass langsung di peta lalu klik "Grab No. Rumah" jika ingin memperbarui nomor rumah.
            </div>
          )}

          <div>
            <label style={labelStyle}>Folder</label>
            <select
              disabled={!permissions.canEditCoreFields}
              value={folderId}
              onChange={(e) => setFolderId(e.target.value)}
              style={inputStyle}
            >
              <option value="">Tanpa Folder</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                  {f.ownerName ? ` (${f.ownerName})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={labelStyle}>Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as SurveyStatus)}
                style={inputStyle}
              >
                {Object.entries(STATUS_LABELS).map(([k, label]) => {
                  const locked =
                    !permissions.canUpdatePermitStatus &&
                    (k === 'verified' || k === 'archived') &&
                    status !== k;
                  return (
                    <option key={k} value={k} disabled={locked}>
                      {label}
                    </option>
                  );
                })}
              </select>
            </div>
            <div>
              <label style={labelStyle}>Petugas / Surveyor</label>
              <input
                type="text"
                disabled={!permissions.canEditCoreFields}
                value={surveyor}
                onChange={(e) => setSurveyor(e.target.value)}
                placeholder="Nama petugas"
                style={inputStyle}
              />
            </div>
          </div>

          <div>
            <label style={labelStyle}>Warna Pin</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              {COLOR_PRESETS.map((c) => (
                <button
                  key={c}
                  type="button"
                  disabled={!permissions.canEditCoreFields}
                  onClick={() => setColor(c)}
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: '50%',
                    background: c,
                    border: color === c ? '3px solid #0f172a' : '2px solid #e2e8f0',
                    cursor: permissions.canEditCoreFields ? 'pointer' : 'not-allowed',
                    padding: 0,
                  }}
                />
              ))}
              <input
                type="color"
                disabled={!permissions.canEditCoreFields}
                value={color}
                onChange={(e) => setColor(e.target.value)}
                title="Pilih warna kustom"
                style={{
                  width: 28,
                  height: 26,
                  padding: 0,
                  border: '1px solid #cbd5e1',
                  borderRadius: 6,
                  cursor: permissions.canEditCoreFields ? 'pointer' : 'not-allowed',
                }}
              />
            </div>
          </div>

          <div>
            <label style={labelStyle}>Tags</label>
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ',') {
                    e.preventDefault();
                    addTag(tagInput);
                  }
                }}
                placeholder="Ketik tag lalu Enter..."
                style={{ ...inputStyle, flex: 1 }}
              />
              <button
                type="button"
                onClick={() => addTag(tagInput)}
                style={secondaryBtnStyle}
              >
                <Plus size={15} />
              </button>
            </div>
            {tags.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                {tags.map((t) => (
                  <span
                    key={t}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      background: '#eff6ff',
                      color: '#1d4ed8',
                      border: '1px solid #bfdbfe',
                      padding: '2px 8px',
                      borderRadius: 9999,
                      fontSize: 12,
                      fontWeight: 500,
                    }}
                  >
                    <Tag size={11} />
                    {t}
                    <button
                      type="button"
                      onClick={() => removeTag(t)}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        cursor: 'pointer',
                        color: '#1d4ed8',
                        padding: 0,
                        display: 'flex',
                      }}
                    >
                      <X size={12} />
                    </button>
                  </span>
                ))}
              </div>
            )}
            {suggestedTags.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
                <span style={{ fontSize: 11, color: '#64748b', marginRight: 4 }}>
                  Saran:
                </span>
                {suggestedTags.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => addTag(t)}
                    style={{
                      fontSize: 11,
                      padding: '1px 7px',
                      borderRadius: 9999,
                      border: '1px dashed #cbd5e1',
                      background: '#f8fafc',
                      color: '#475569',
                      cursor: 'pointer',
                    }}
                  >
                    +{t}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <label style={labelStyle}>Catatan / Alamat Detail</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={
                fullAddress || 'Catatan kondisi rumah, pagar, jalur dropcore...'
              }
              style={{ ...inputStyle, resize: 'vertical' }}
            />
          </div>

          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 6,
              }}
            >
              <label style={{ ...labelStyle, marginBottom: 0 }}>
                Foto Dokumentasi ({photos.length})
              </label>
              <label
                style={{
                  fontSize: 12,
                  color: '#2563eb',
                  cursor: 'pointer',
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <Camera size={14} />
                {uploading ? 'Memproses...' : 'Ambil / Unggah Foto'}
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handlePhotoUpload}
                  style={{ display: 'none' }}
                />
              </label>
            </div>
            {photos.length > 0 && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, 1fr)',
                  gap: 8,
                }}
              >
                {photos.map((p) => (
                  <div
                    key={p.id}
                    style={{
                      position: 'relative',
                      borderRadius: 8,
                      overflow: 'hidden',
                      border: '1px solid #e2e8f0',
                      aspectRatio: '1',
                    }}
                  >
                    <img
                      src={p.dataUrl}
                      alt={p.name}
                      onClick={() => setPreviewPhoto(p)}
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        cursor: 'pointer',
                      }}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setPhotos((prev) => prev.filter((item) => item.id !== p.id))
                      }
                      style={{
                        position: 'absolute',
                        top: 4,
                        right: 4,
                        width: 20,
                        height: 20,
                        borderRadius: '50%',
                        border: 'none',
                        background: 'rgba(15,23,42,0.75)',
                        color: '#ffffff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                      }}
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div
            style={{
              display: 'flex',
              gap: 8,
              paddingTop: 8,
              borderTop: '1px solid #e2e8f0',
              marginTop: 'auto',
            }}
          >
            <button
              type="submit"
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                background: '#059669',
                color: '#ffffff',
                border: 'none',
                borderRadius: 8,
                padding: '12px 14px',
                minHeight: 44,
                fontWeight: 600,
                fontSize: 14,
                cursor: 'pointer',
              }}
            >
              <Save size={15} />
              Simpan HomePass
            </button>
            {!isNew && permissions.canDelete && (
              <button
                type="button"
                onClick={() => {
                  if (confirm(`Hapus HomePass "${homepass.title}"?`)) {
                    onDelete(homepass.id);
                  }
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: '#fef2f2',
                  color: '#dc2626',
                  border: '1px solid #fecaca',
                  borderRadius: 8,
                  padding: '10px 12px',
                  cursor: 'pointer',
                }}
                title="Hapus HomePass"
              >
                <Trash2 size={15} />
              </button>
            )}
          </div>
        </form>
      </aside>

      {previewPhoto && (
        <div
          onClick={() => setPreviewPhoto(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15,23,42,0.85)',
            zIndex: 2000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
          }}
        >
          <img
            src={previewPhoto.dataUrl}
            alt={previewPhoto.name}
            style={{
              maxWidth: '90vw',
              maxHeight: '90vh',
              borderRadius: 10,
              boxShadow: '0 20px 50px rgba(0,0,0,0.5)',
            }}
          />
        </div>
      )}
    </>
  );
}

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

const secondaryBtnStyle: React.CSSProperties = {
  padding: '8px 10px',
  borderRadius: 8,
  border: '1px solid #cbd5e1',
  background: '#f8fafc',
  color: '#334155',
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
};
