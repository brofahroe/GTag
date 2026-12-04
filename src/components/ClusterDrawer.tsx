import { useMemo, useState, type FormEvent } from 'react';
import { Pentagon, Plus, Save, Tag, Trash2, X } from 'lucide-react';
import type { RolePermissions } from '../types/auth';
import {
  STATUS_LABELS,
  type ClusterBoundary,
  type HomePassTag,
  type SurveyFolder,
  type SurveyMarker,
  type SurveyStatus,
} from '../types/survey';
import {
  computePolygonAreaSqMeters,
  computePolygonPerimeterMeters,
  formatArea,
  formatDistance,
  isPointInPolygon,
} from '../utils/geometry';

interface ClusterDrawerProps {
  cluster: ClusterBoundary | null;
  isNew: boolean;
  allKnownTags: string[];
  markers: SurveyMarker[];
  homepasses: HomePassTag[];
  folders: SurveyFolder[];
  permissions: RolePermissions;
  onSave: (cluster: ClusterBoundary) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

const CLUSTER_COLORS = [
  '#7c3aed',
  '#2563eb',
  '#0891b2',
  '#059669',
  '#16a34a',
  '#d97706',
  '#dc2626',
  '#db2777',
  '#475569',
];

export function ClusterDrawer({
  cluster,
  isNew,
  allKnownTags,
  markers,
  homepasses,
  folders,
  permissions,
  onSave,
  onDelete,
  onClose,
}: ClusterDrawerProps) {
  const [name, setName] = useState(cluster?.name ?? '');
  const [code, setCode] = useState(cluster?.code ?? '');
  const [homepass, setHomepass] = useState(cluster?.homepass ?? '');
  const [color, setColor] = useState(cluster?.color ?? '#7c3aed');
  const [fillOpacity, setFillOpacity] = useState(cluster?.fillOpacity ?? 0.22);
  const [folderId, setFolderId] = useState(cluster?.folderId ?? '');
  const [status, setStatus] = useState<SurveyStatus>(cluster?.status ?? 'pending');
  const [surveyor, setSurveyor] = useState(cluster?.surveyor ?? '');
  const [tags, setTags] = useState<string[]>(cluster?.tags ?? []);
  const [tagInput, setTagInput] = useState('');
  const [description, setDescription] = useState(cluster?.description ?? '');

  const stats = useMemo(() => {
    if (!cluster) {
      return { area: 0, perimeter: 0, insideMarkers: 0, insideHomePasses: 0 };
    }
    const area = computePolygonAreaSqMeters(cluster.points);
    const perimeter = computePolygonPerimeterMeters(cluster.points);
    const insideMarkers = markers.filter((m) =>
      isPointInPolygon({ lat: m.lat, lng: m.lng }, cluster.points),
    ).length;
    const insideHomePasses = homepasses.filter((hp) =>
      isPointInPolygon({ lat: hp.lat, lng: hp.lng }, cluster.points),
    ).length;
    return { area, perimeter, insideMarkers, insideHomePasses };
  }, [cluster, markers, homepasses]);

  if (!cluster) return null;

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

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (cluster.points.length < 3) {
      alert('Poligon cluster minimal membutuhkan 3 titik sudut.');
      return;
    }

    const pendingTag = tagInput.trim().replace(/^#/, '');
    const finalTags =
      pendingTag && !tags.includes(pendingTag) ? [...tags, pendingTag] : tags;

    onSave({
      ...cluster,
      name: name.trim() || 'Cluster',
      code: code.trim(),
      homepass: homepass.trim(),
      color,
      fillOpacity,
      folderId: folderId || undefined,
      status,
      surveyor: surveyor.trim(),
      tags: finalTags,
      description: description.trim(),
      updatedAt: new Date().toISOString(),
    });
  };

  const suggestedTags = allKnownTags
    .filter((t) => !tags.includes(t))
    .slice(0, 8);

  return (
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
          <Pentagon size={18} color={color} />
          <strong style={{ fontSize: 15 }}>
            {isNew ? 'Boundary Cluster Baru' : 'Detail Boundary Cluster'}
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
            Verifikasi, Catatan, dan Tags cluster ini.
          </div>
        )}

        {/* Geometry & Contents Summary */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 8,
            padding: 10,
            borderRadius: 10,
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
          }}
        >
          <div>
            <div style={{ fontSize: 10.5, color: '#64748b', fontWeight: 600 }}>
              LUAS AREA
            </div>
            <div style={{ fontSize: 14, fontWeight: 700, color: '#0f172a' }}>
              {formatArea(stats.area)}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 10.5, color: '#64748b', fontWeight: 600 }}>
              KELILING ({cluster.points.length} titik)
            </div>
            <div style={{ fontSize: 14, fontWeight: 700, color: '#0f172a' }}>
              {formatDistance(stats.perimeter)}
            </div>
          </div>
          <div style={{ gridColumn: '1 / -1', fontSize: 11.5, color: '#475569' }}>
            Di dalam boundary: <strong>{stats.insideMarkers} Titik</strong> •{' '}
            <strong>{stats.insideHomePasses} HomePass</strong>
          </div>
        </div>

        {!isNew && permissions.canDragPin && (
          <div style={{ fontSize: 11, color: '#64748b', marginTop: -8 }}>
            Tip: Geser titik sudut putih di peta untuk mengubah bentuk poligon.
          </div>
        )}

        <div>
          <label style={labelStyle}>Nama Cluster *</label>
          <input
            type="text"
            required
            disabled={!permissions.canEditCoreFields}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Contoh: Cluster#1 / Blok A RW 05"
            style={inputStyle}
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div>
            <label style={labelStyle}>Kode Cluster / FDT</label>
            <input
              type="text"
              disabled={!permissions.canEditCoreFields}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Contoh: CL-01"
              style={inputStyle}
            />
          </div>
          <div>
            <label style={labelStyle}>Homepass (HP)</label>
            <input
              type="text"
              inputMode="numeric"
              disabled={!permissions.canEditCoreFields}
              value={homepass}
              onChange={(e) => setHomepass(e.target.value)}
              placeholder="Contoh: 120"
              style={inputStyle}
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
          <label style={labelStyle}>Warna Poligon</label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {CLUSTER_COLORS.map((c) => (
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
          <label style={labelStyle}>
            Transparansi Area ({Math.round(fillOpacity * 100)}%)
          </label>
          <input
            type="range"
            min={0.05}
            max={0.65}
            step={0.05}
            disabled={!permissions.canEditCoreFields}
            value={fillOpacity}
            onChange={(e) => setFillOpacity(Number(e.target.value))}
            style={{ width: '100%' }}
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
          <label style={labelStyle}>Catatan / Deskripsi</label>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Catatan batas wilayah, perizinan RT/RW, estimasi potensi..."
            style={{ ...inputStyle, resize: 'vertical' }}
          />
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
            Simpan Cluster
          </button>
          {!isNew && permissions.canDelete && (
            <button
              type="button"
              onClick={() => {
                if (confirm(`Hapus boundary cluster "${cluster.name}"?`)) {
                  onDelete(cluster.id);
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
              title="Hapus cluster"
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>
      </form>
    </aside>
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
