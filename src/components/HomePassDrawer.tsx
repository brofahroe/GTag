import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Camera,
  Home,
  Plus,
  RefreshCw,
  Save,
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
  type SurveyStatus,
} from '../types/survey';
import { grabHouseNumberFromMap } from '../utils/geocode';

interface HomePassDrawerProps {
  homepass: HomePassTag | null;
  isNew: boolean;
  allKnownTags: string[];
  clusterNames: string[];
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

  const [grabbing, setGrabbing] = useState(isNew);
  const [grabInfo, setGrabInfo] = useState<string | null>(null);
  const userEditedTitleRef = useRef(false);

  useEffect(() => {
    if (!isNew || !homepass) return;
    let cancelled = false;
    async function autoGrab() {
      if (!homepass) return;
      try {
        const res = await grabHouseNumberFromMap(homepass.lat, homepass.lng);
        if (cancelled) return;
        const detectedTitle = res.houseNumber || res.buildingName;
        if (detectedTitle && !userEditedTitleRef.current) {
          setTitle(detectedTitle);
          setHouseNumber(res.houseNumber || detectedTitle);
          setGrabInfo(`No. rumah dari map: "${detectedTitle}"`);
        } else if (res.street) {
          setGrabInfo(
            'No. rumah belum tersedia di OSM untuk titik ini (isi manual / geser pin).',
          );
        } else {
          setGrabInfo('Tidak ditemukan nomor rumah di data map untuk titik ini.');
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

  const handleManualGrab = async () => {
    const parsedLat = Number(lat);
    const parsedLng = Number(lng);
    if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) {
      alert('Koordinat tidak valid.');
      return;
    }
    setGrabbing(true);
    setGrabInfo(null);
    try {
      const res = await grabHouseNumberFromMap(parsedLat, parsedLng);
      const detectedTitle = res.houseNumber || res.buildingName;
      if (detectedTitle) {
        setTitle(detectedTitle);
        setHouseNumber(res.houseNumber || detectedTitle);
        setGrabInfo(`No. rumah diambil dari map: "${detectedTitle}"`);
      } else {
        setGrabInfo(
          'Nomor rumah tidak ditemukan di data OSM pada koordinat ini.',
        );
      }
      if (res.street) setStreet(res.street);
      if (res.fullAddress) setFullAddress(res.fullAddress);
    } finally {
      setGrabbing(false);
    }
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
              {permissions.canEditCoreFields && (
                <button
                  type="button"
                  disabled={grabbing}
                  onClick={() => void handleManualGrab()}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: '#059669',
                    fontSize: 11.5,
                    fontWeight: 700,
                    cursor: grabbing ? 'wait' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: 0,
                  }}
                >
                  <RefreshCw size={12} />
                  {grabbing ? 'Mengambil dari map...' : 'Grab No. Rumah'}
                </button>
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
            {(grabbing || grabInfo) && (
              <div
                style={{
                  marginTop: 5,
                  fontSize: 11,
                  color: grabbing
                    ? '#2563eb'
                    : grabInfo?.startsWith('No. rumah')
                      ? '#047857'
                      : '#64748b',
                  fontWeight: 500,
                }}
              >
                {grabbing ? 'Mencari nomor rumah dari peta OSM...' : grabInfo}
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
