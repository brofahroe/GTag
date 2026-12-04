import { useState, type FormEvent } from 'react';
import { Check, Folder, FolderPlus, Pencil, Trash2, X } from 'lucide-react';
import type { UserProfile } from '../types/auth';
import type {
  ClusterBoundary,
  HomePassTag,
  SurveyFolder,
  SurveyMarker,
} from '../types/survey';

interface FolderModalProps {
  folders: SurveyFolder[];
  activeFolderId: string;
  currentUser: UserProfile;
  canCreateFolder: boolean;
  canManageAllFolders: boolean;
  markers: SurveyMarker[];
  homepasses: HomePassTag[];
  clusters: ClusterBoundary[];
  onSelectFolder: (folderId: string) => void;
  onCreateFolder: (name: string, color: string) => Promise<void>;
  onRenameFolder: (folderId: string, name: string) => Promise<void>;
  onDeleteFolder: (folderId: string) => Promise<void>;
  onClose: () => void;
}

const FOLDER_COLORS = [
  '#2563eb',
  '#059669',
  '#7c3aed',
  '#d97706',
  '#dc2626',
  '#0891b2',
  '#db2777',
  '#475569',
];

export function FolderModal({
  folders,
  activeFolderId,
  currentUser,
  canCreateFolder,
  canManageAllFolders,
  markers,
  homepasses,
  clusters,
  onSelectFolder,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onClose,
}: FolderModalProps) {
  const [name, setName] = useState('');
  const [color, setColor] = useState('#2563eb');
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    try {
      await onCreateFolder(name.trim(), color);
      setName('');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveRename = async (folderId: string) => {
    if (!editName.trim()) {
      setEditingId(null);
      return;
    }
    await onRenameFolder(folderId, editName.trim());
    setEditingId(null);
  };

  const countItems = (folderId: string) => ({
    markers: markers.filter((m) => m.folderId === folderId).length,
    homepasses: homepasses.filter((hp) => hp.folderId === folderId).length,
    clusters: clusters.filter((cl) => cl.folderId === folderId).length,
  });

  const isDefaultPersonalFolder = (f: SurveyFolder) =>
    f.id === `folder_${f.ownerUid}_default`;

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
          maxWidth: 480,
          maxHeight: '88dvh',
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
            <Folder size={18} color="#60a5fa" />
            <div>
              <div style={{ fontWeight: 700, fontSize: 15 }}>
                Folder Survey
              </div>
              <div style={{ fontSize: 11, color: '#94a3b8' }}>
                {canManageAllFolders
                  ? 'Semua folder surveyor dapat dilihat & dipilih'
                  : `Folder pribadi milik ${currentUser.displayName}`}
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

        <div
          style={{
            padding: 16,
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          {/* Create New Folder Form */}
          {canCreateFolder && (
            <form
              onSubmit={(e) => void handleSubmit(e)}
              style={{
                padding: 12,
                borderRadius: 10,
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 700, color: '#0f172a' }}>
                Buat Folder Baru
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: Area Kemang / Cluster B..."
                  style={{
                    flex: 1,
                    padding: '8px 10px',
                    borderRadius: 8,
                    border: '1px solid #cbd5e1',
                    fontSize: 13,
                    background: '#ffffff',
                  }}
                />
                <button
                  type="submit"
                  disabled={!name.trim() || saving}
                  style={{
                    background: '#2563eb',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: 8,
                    padding: '0 14px',
                    cursor: !name.trim() || saving ? 'not-allowed' : 'pointer',
                    opacity: !name.trim() || saving ? 0.6 : 1,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    fontWeight: 600,
                    fontSize: 13,
                  }}
                >
                  <FolderPlus size={15} /> Buat
                </button>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: 11, color: '#64748b' }}>Warna:</span>
                {FOLDER_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: '50%',
                      background: c,
                      border:
                        color === c ? '2.5px solid #0f172a' : '2px solid #e2e8f0',
                      cursor: 'pointer',
                      padding: 0,
                    }}
                  />
                ))}
              </div>
            </form>
          )}

          {/* Folder List */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
            {folders.map((f) => {
              const isSelected = activeFolderId === f.id;
              const isOwner = f.ownerUid === currentUser.uid;
              const canEdit = isOwner || canManageAllFolders;
              const counts = countItems(f.id);
              const isEditing = editingId === f.id;

              return (
                <div
                  key={f.id}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: isSelected
                      ? `1.5px solid ${f.color}`
                      : '1px solid #e2e8f0',
                    background: isSelected ? '#eff6ff' : '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <div
                    onClick={() => {
                      if (!isEditing) {
                        onSelectFolder(f.id);
                        onClose();
                      }
                    }}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      cursor: isEditing ? 'default' : 'pointer',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                      }}
                    >
                      <Folder size={16} color={f.color} fill={`${f.color}33`} />
                      {isEditing ? (
                        <input
                          type="text"
                          value={editName}
                          autoFocus
                          onChange={(e) => setEditName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleSaveRename(f.id);
                            } else if (e.key === 'Escape') {
                              setEditingId(null);
                            }
                          }}
                          style={{
                            flex: 1,
                            padding: '4px 8px',
                            borderRadius: 6,
                            border: '1px solid #2563eb',
                            fontSize: 13,
                          }}
                        />
                      ) : (
                        <span
                          style={{
                            fontWeight: 700,
                            fontSize: 13,
                            color: '#0f172a',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {f.name}
                        </span>
                      )}
                      {isSelected && !isEditing && (
                        <span
                          style={{
                            fontSize: 10,
                            fontWeight: 700,
                            padding: '1px 6px',
                            borderRadius: 9999,
                            background: '#2563eb',
                            color: '#ffffff',
                          }}
                        >
                          Aktif
                        </span>
                      )}
                    </div>
                    <div
                      style={{
                        fontSize: 11,
                        color: '#64748b',
                        marginTop: 4,
                        display: 'flex',
                        gap: 6,
                        flexWrap: 'wrap',
                      }}
                    >
                      <span>
                        {counts.markers} Titik • {counts.homepasses} HP •{' '}
                        {counts.clusters} Cluster
                      </span>
                      {f.ownerName && (
                        <>
                          <span>•</span>
                          <span style={{ color: '#334155', fontWeight: 500 }}>
                            {isOwner ? 'Milik Anda' : f.ownerName}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {canEdit && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      {isEditing ? (
                        <button
                          type="button"
                          onClick={() => void handleSaveRename(f.id)}
                          title="Simpan nama"
                          style={{
                            background: '#059669',
                            color: '#ffffff',
                            border: 'none',
                            borderRadius: 6,
                            padding: 5,
                            cursor: 'pointer',
                            display: 'flex',
                          }}
                        >
                          <Check size={14} />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(f.id);
                            setEditName(f.name);
                          }}
                          title="Ubah nama folder"
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: '#64748b',
                            cursor: 'pointer',
                            padding: 5,
                            display: 'flex',
                          }}
                        >
                          <Pencil size={14} />
                        </button>
                      )}
                      {!isDefaultPersonalFolder(f) && (
                        <button
                          type="button"
                          onClick={() => {
                            if (
                              confirm(
                                `Hapus folder "${f.name}"? Data di dalamnya akan tetap tersimpan dan dipindahkan ke folder utama.`,
                              )
                            ) {
                              void onDeleteFolder(f.id);
                            }
                          }}
                          title="Hapus folder"
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: '#ef4444',
                            cursor: 'pointer',
                            padding: 5,
                            display: 'flex',
                          }}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
