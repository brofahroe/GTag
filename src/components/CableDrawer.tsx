import { useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Cable,
  Camera,
  MapPin,
  Plus,
  Save,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type { RolePermissions } from '../types/auth';
import {
  DEFAULT_CABLE_CATEGORIES,
  STATUS_LABELS,
  type CableTag,
  type PhotoAttachment,
  type SurveyStatus,
} from '../types/survey';

interface CableDrawerProps {
  cable: CableTag | null;
  isNew: boolean;
  allKnownTags: string[];
  poleTitles: string[];
  permissions: RolePermissions;
  onSave: (cable: CableTag) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

const COLOR_PRESETS = [
  '#2563eb',
  '#0891b2',
  '#059669',
  '#d97706',
  '#dc2626',
  '#9333ea',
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

export function CableDrawer({
  cable,
  isNew,
  allKnownTags,
  poleTitles,
  permissions,
  onSave,
  onDelete,
  onClose,
}: CableDrawerProps) {
  const [title, setTitle] = useState(cable?.title ?? '');
  const [categoryId, setCategoryId] = useState(
    cable?.categoryId ?? DEFAULT_CABLE_CATEGORIES[0].id,
  );
  const [color, setColor] = useState(
    cable?.color ?? DEFAULT_CABLE_CATEGORIES[0].color,
  );
  const [length, setLength] = useState(cable?.length ?? '');
  const [startPoint, setStartPoint] = useState(cable?.startPoint ?? '');
  const [endPoint, setEndPoint] = useState(cable?.endPoint ?? '');
  const [location, setLocation] = useState(cable?.location ?? '');
  const [lat, setLat] = useState(cable ? cable.lat.toFixed(6) : '');
  const [lng, setLng] = useState(cable ? cable.lng.toFixed(6) : '');
  const [status, setStatus] = useState<SurveyStatus>(cable?.status ?? 'pending');
  const [surveyor, setSurveyor] = useState(cable?.surveyor ?? '');
  const [tags, setTags] = useState<string[]>(cable?.tags ?? []);
  const [tagInput, setTagInput] = useState('');
  const [description, setDescription] = useState(cable?.description ?? '');
  const [photos, setPhotos] = useState<PhotoAttachment[]>(cable?.photos ?? []);
  const [previewPhoto, setPreviewPhoto] = useState<PhotoAttachment | null>(null);
  const [uploading, setUploading] = useState(false);

  if (!cable) return null;

  const handleCategoryChange = (newCatId: string) => {
    setCategoryId(newCatId);
    const cat = DEFAULT_CABLE_CATEGORIES.find((c) => c.id === newCatId);
    if (cat) setColor(cat.color);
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

    onSave({
      ...cable,
      title: title.trim() || 'Tag Kabel',
      categoryId,
      color,
      length: length.trim(),
      startPoint: startPoint.trim(),
      endPoint: endPoint.trim(),
      location:
        location.trim() || `${parsedLat.toFixed(6)}, ${parsedLng.toFixed(6)}`,
      lat: parsedLat,
      lng: parsedLng,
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
            <Cable size={18} color={color} />
            <strong style={{ fontSize: 15 }}>
              {isNew ? 'Tag Kabel Baru' : 'Detail Tagging Kabel'}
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
              Verifikasi, Catatan, Tags, dan Foto Aktual.
            </div>
          )}

          <div>
            <label style={labelStyle}>Nama / ID Kabel *</label>
            <input
              type="text"
              required
              disabled={!permissions.canEditCoreFields}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Cable#1 / Feeder-Utara"
              style={inputStyle}
            />
          </div>

          <div>
            <label style={labelStyle}>Kategori Kabel *</label>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {DEFAULT_CABLE_CATEGORIES.map((cat) => {
                const active = categoryId === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    disabled={!permissions.canEditCoreFields}
                    onClick={() => handleCategoryChange(cat.id)}
                    style={{
                      flex: '1 1 auto',
                      minWidth: 56,
                      padding: '8px 10px',
                      borderRadius: 8,
                      border: active
                        ? `2px solid ${cat.color}`
                        : '1px solid #cbd5e1',
                      background: active ? cat.color : '#ffffff',
                      color: active ? '#ffffff' : '#0f172a',
                      fontWeight: 700,
                      fontSize: 12.5,
                      cursor: permissions.canEditCoreFields
                        ? 'pointer'
                        : 'not-allowed',
                      opacity: permissions.canEditCoreFields ? 1 : 0.75,
                    }}
                  >
                    {cat.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label style={labelStyle}>Panjang (meter)</label>
            <div style={{ position: 'relative' }}>
              <input
                type="text"
                inputMode="decimal"
                disabled={!permissions.canEditCoreFields}
                value={length}
                onChange={(e) => setLength(e.target.value)}
                placeholder="Contoh: 150"
                style={{ ...inputStyle, paddingRight: 36 }}
              />
              <span
                style={{
                  position: 'absolute',
                  right: 10,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  fontSize: 12,
                  fontWeight: 600,
                  color: '#64748b',
                }}
              >
                m
              </span>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={labelStyle}>Start</label>
              <input
                type="text"
                list="gtag-pole-suggestions"
                disabled={!permissions.canEditCoreFields}
                value={startPoint}
                onChange={(e) => setStartPoint(e.target.value)}
                placeholder="Titik awal (mis. Pole#1)"
                style={inputStyle}
              />
            </div>
            <div>
              <label style={labelStyle}>End</label>
              <input
                type="text"
                list="gtag-pole-suggestions"
                disabled={!permissions.canEditCoreFields}
                value={endPoint}
                onChange={(e) => setEndPoint(e.target.value)}
                placeholder="Titik akhir (mis. Pole#5)"
                style={inputStyle}
              />
            </div>
          </div>

          {poleTitles.length > 0 && (
            <datalist id="gtag-pole-suggestions">
              {poleTitles.map((pt) => (
                <option key={pt} value={pt} />
              ))}
            </datalist>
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
              <label style={{ ...labelStyle, marginBottom: 0 }}>Lokasi</label>
              {permissions.canEditCoreFields && (
                <button
                  type="button"
                  onClick={() => {
                    const pLat = Number(lat);
                    const pLng = Number(lng);
                    if (Number.isFinite(pLat) && Number.isFinite(pLng)) {
                      setLocation(`${pLat.toFixed(6)}, ${pLng.toFixed(6)}`);
                    }
                  }}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: '#2563eb',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 3,
                    padding: 0,
                  }}
                >
                  <MapPin size={11} /> Isi Koordinat
                </button>
              )}
            </div>
            <input
              type="text"
              disabled={!permissions.canEditCoreFields}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Alamat / patokan / koordinat lokasi..."
              style={inputStyle}
            />
          </div>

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
              Tip: Pin kabel yang dipilih dapat digeser langsung di peta.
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
            <label style={labelStyle}>Warna Penanda</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              {COLOR_PRESETS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: '50%',
                    background: c,
                    border: color === c ? '3px solid #0f172a' : '2px solid #e2e8f0',
                    cursor: 'pointer',
                    padding: 0,
                  }}
                />
              ))}
              <input
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                title="Pilih warna kustom"
                style={{
                  width: 28,
                  height: 26,
                  padding: 0,
                  border: '1px solid #cbd5e1',
                  borderRadius: 6,
                  cursor: 'pointer',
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
            <label style={labelStyle}>Catatan / Deskripsi</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Catatan kondisi tarikan kabel, slack, joint closure..."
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
                Foto Aktual ({photos.length})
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
                background: '#2563eb',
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
              Simpan Kabel
            </button>
            {!isNew && permissions.canDelete && (
              <button
                type="button"
                onClick={() => {
                  if (confirm(`Hapus tag kabel "${cable.title}"?`)) {
                    onDelete(cable.id);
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
                title="Hapus tag kabel"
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
