import { useState, type ChangeEvent, type FormEvent } from 'react';
import {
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
  STATUS_LABELS,
  type CustomField,
  type PhotoAttachment,
  type SurveyCategory,
  type SurveyFolder,
  type SurveyMarker,
  type SurveyStatus,
} from '../types/survey';

interface MarkerDrawerProps {
  marker: SurveyMarker | null;
  isNew: boolean;
  categories: SurveyCategory[];
  folders: SurveyFolder[];
  allKnownTags: string[];
  permissions: RolePermissions;
  onSave: (marker: SurveyMarker) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

const COLOR_PRESETS = [
  '#2563eb',
  '#059669',
  '#16a34a',
  '#d97706',
  '#dc2626',
  '#9333ea',
  '#db2777',
  '#0891b2',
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

export function MarkerDrawer({
  marker,
  isNew,
  categories,
  folders,
  allKnownTags,
  permissions,
  onSave,
  onDelete,
  onClose,
}: MarkerDrawerProps) {
  const [title, setTitle] = useState(marker?.title ?? '');
  const [description, setDescription] = useState(marker?.description ?? '');
  const [lat, setLat] = useState(marker ? marker.lat.toFixed(6) : '');
  const [lng, setLng] = useState(marker ? marker.lng.toFixed(6) : '');
  const [categoryId, setCategoryId] = useState(marker?.categoryId ?? '');
  const [folderId, setFolderId] = useState(marker?.folderId ?? '');
  const [color, setColor] = useState(marker?.color ?? '#2563eb');
  const [status, setStatus] = useState<SurveyStatus>(marker?.status ?? 'pending');
  const [surveyor, setSurveyor] = useState(marker?.surveyor ?? '');
  const [tags, setTags] = useState<string[]>(marker?.tags ?? []);
  const [tagInput, setTagInput] = useState('');
  const [customFields, setCustomFields] = useState<CustomField[]>(
    marker?.customFields ?? [],
  );
  const [photos, setPhotos] = useState<PhotoAttachment[]>(marker?.photos ?? []);
  const [previewPhoto, setPreviewPhoto] = useState<PhotoAttachment | null>(null);
  const [uploading, setUploading] = useState(false);

  if (!marker) return null;

  const handleCategoryChange = (newCatId: string) => {
    setCategoryId(newCatId);
    const cat = categories.find((c) => c.id === newCatId);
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
      ...marker,
      title: title.trim() || 'Titik Survey',
      description: description.trim(),
      lat: parsedLat,
      lng: parsedLng,
      categoryId,
      folderId: folderId || undefined,
      color,
      status,
      surveyor: surveyor.trim(),
      tags: finalTags,
      customFields: customFields.filter((f) => f.key.trim() !== ''),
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
            <MapPin size={18} color={color} />
            <strong style={{ fontSize: 15 }}>
              {isNew ? 'Titik Survey Baru' : 'Detail & Tagging Titik'}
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
            <label style={labelStyle}>Judul / Nama Titik *</label>
            <input
              type="text"
              required
              disabled={!permissions.canEditCoreFields}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: NewPole#1"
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
              Tip: Pin yang sedang dipilih dapat digeser langsung di peta.
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={labelStyle}>Kategori</label>
              <select
                disabled={!permissions.canEditCoreFields}
                value={categoryId}
                onChange={(e) => handleCategoryChange(e.target.value)}
                style={inputStyle}
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label style={labelStyle}>Status Survey</label>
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
          </div>

          <div>
            <label style={labelStyle}>Warna Pin</label>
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

          <div>
            <label style={labelStyle}>Petugas / Surveyor</label>
            <input
              type="text"
              value={surveyor}
              onChange={(e) => setSurveyor(e.target.value)}
              placeholder="Nama petugas lapangan"
              style={inputStyle}
            />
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
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 6,
              }}
            >
              <label style={{ ...labelStyle, marginBottom: 0 }}>
                Atribut Survey Kustom
              </label>
              <button
                type="button"
                onClick={() =>
                  setCustomFields((prev) => [...prev, { key: '', value: '' }])
                }
                style={{
                  fontSize: 12,
                  color: '#2563eb',
                  background: 'transparent',
                  border: 'none',
                  cursor: 'pointer',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 3,
                }}
              >
                <Plus size={13} /> Tambah Field
              </button>
            </div>
            {customFields.length === 0 ? (
              <div style={{ fontSize: 12, color: '#94a3b8' }}>
                Belum ada atribut tambahan (misal: Kondisi, Tinggi, Kapasitas).
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {customFields.map((field, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr auto',
                      gap: 6,
                      alignItems: 'center',
                    }}
                  >
                    <input
                      type="text"
                      placeholder="Nama field"
                      value={field.key}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCustomFields((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, key: val } : item,
                          ),
                        );
                      }}
                      style={inputStyle}
                    />
                    <input
                      type="text"
                      placeholder="Nilai"
                      value={field.value}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCustomFields((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, value: val } : item,
                          ),
                        );
                      }}
                      style={inputStyle}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setCustomFields((prev) =>
                          prev.filter((_, i) => i !== idx),
                        )
                      }
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: '#ef4444',
                        cursor: 'pointer',
                        padding: 4,
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <label style={labelStyle}>Catatan / Deskripsi</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Deskripsi kondisi lapangan, temuan, atau tindak lanjut..."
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
                {uploading ? 'Memproses...' : 'Unggah Foto'}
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
              Simpan Titik
            </button>
            {!isNew && permissions.canDelete && (
              <button
                type="button"
                onClick={() => {
                  if (confirm(`Hapus titik "${marker.title}"?`)) {
                    onDelete(marker.id);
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
                title="Hapus titik"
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
