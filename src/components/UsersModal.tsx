import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Shield, Users, X } from 'lucide-react';
import {
  ROLE_COLORS,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  type RolePermissions,
  type UserProfile,
  type UserRole,
} from '../types/auth';
import { listAllUserProfiles, updateUserRole } from '../utils/auth';

interface UsersModalProps {
  currentUser: UserProfile;
  permissions: RolePermissions;
  onCurrentUserRoleUpdated: (newRole: UserRole) => void;
  onClose: () => void;
}

const ALL_ROLES: UserRole[] = ['surveyor', 'permit', 'manager', 'admin'];

export function UsersModal({
  currentUser,
  permissions,
  onCurrentUserRoleUpdated,
  onClose,
}: UsersModalProps) {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingUid, setUpdatingUid] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setStatusMsg(null);
    try {
      const list = await listAllUserProfiles();
      setUsers(list);
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text:
          err instanceof Error
            ? `Gagal memuat daftar pengguna: ${err.message}`
            : 'Gagal memuat daftar pengguna.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function fetchInitial() {
      try {
        const list = await listAllUserProfiles();
        if (!cancelled) setUsers(list);
      } catch (err) {
        if (!cancelled) {
          setStatusMsg({
            type: 'error',
            text:
              err instanceof Error
                ? `Gagal memuat daftar pengguna: ${err.message}`
                : 'Gagal memuat daftar pengguna.',
          });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void fetchInitial();
    return () => {
      cancelled = true;
    };
  }, []);

  const adminCount = users.filter((u) => u.role === 'admin').length;

  const handleRoleChange = async (target: UserProfile, newRole: UserRole) => {
    if (target.role === newRole) return;

    if (
      target.uid === currentUser.uid &&
      target.role === 'admin' &&
      newRole !== 'admin' &&
      adminCount <= 1
    ) {
      setStatusMsg({
        type: 'error',
        text: 'Tidak dapat menurunkan role Admin terakhir. Tetapkan Admin lain terlebih dahulu.',
      });
      return;
    }

    setUpdatingUid(target.uid);
    setStatusMsg(null);
    try {
      await updateUserRole(target.uid, newRole);
      setUsers((prev) =>
        prev.map((u) => (u.uid === target.uid ? { ...u, role: newRole } : u)),
      );
      if (target.uid === currentUser.uid) {
        onCurrentUserRoleUpdated(newRole);
      }
      setStatusMsg({
        type: 'success',
        text: `Role "${target.displayName}" diperbarui menjadi ${ROLE_LABELS[newRole]}.`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text:
          err instanceof Error
            ? `Gagal mengubah role: ${err.message}`
            : 'Gagal mengubah role pengguna.',
      });
    } finally {
      setUpdatingUid(null);
    }
  };

  const assignableRoles: UserRole[] = permissions.canAssignAdminOrManager
    ? ALL_ROLES
    : ['surveyor', 'permit'];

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
          maxWidth: 560,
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
            <Users size={18} color="#a78bfa" />
            <div>
              <div style={{ fontWeight: 700, fontSize: 15 }}>
                Manajemen Pengguna &amp; Role
              </div>
              <div style={{ fontSize: 11, color: '#94a3b8' }}>
                Role Anda: {ROLE_LABELS[currentUser.role]} • Total {users.length}{' '}
                pengguna
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              onClick={() => void loadUsers()}
              title="Muat ulang daftar pengguna"
              style={{
                background: 'rgba(255,255,255,0.1)',
                border: 'none',
                color: '#e2e8f0',
                cursor: 'pointer',
                padding: 6,
                borderRadius: 7,
                display: 'flex',
              }}
            >
              <RefreshCw size={15} />
            </button>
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
          {statusMsg && (
            <div
              style={{
                padding: '9px 12px',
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

          {loading ? (
            <div
              style={{
                textAlign: 'center',
                padding: '28px 12px',
                color: '#64748b',
                fontSize: 13,
              }}
            >
              Memuat daftar pengguna dari Firebase...
            </div>
          ) : users.length === 0 ? (
            <div
              style={{
                textAlign: 'center',
                padding: '24px 12px',
                color: '#64748b',
                fontSize: 13,
              }}
            >
              Belum ada pengguna terdaftar di koleksi Firestore <code>users</code>.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {users.map((u) => {
                const isSelf = u.uid === currentUser.uid;
                const lockedForManager =
                  !permissions.canAssignAdminOrManager &&
                  (u.role === 'admin' || u.role === 'manager');

                return (
                  <div
                    key={u.uid}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      padding: '10px 12px',
                      borderRadius: 10,
                      border: isSelf
                        ? '1.5px solid #2563eb'
                        : '1px solid #e2e8f0',
                      background: isSelf ? '#eff6ff' : '#f8fafc',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        minWidth: 0,
                      }}
                    >
                      {u.photoURL ? (
                        <img
                          src={u.photoURL}
                          alt={u.displayName}
                          referrerPolicy="no-referrer"
                          style={{
                            width: 34,
                            height: 34,
                            borderRadius: '50%',
                            objectFit: 'cover',
                            flexShrink: 0,
                          }}
                        />
                      ) : (
                        <div
                          style={{
                            width: 34,
                            height: 34,
                            borderRadius: '50%',
                            background: ROLE_COLORS[u.role],
                            color: '#ffffff',
                            fontWeight: 700,
                            fontSize: 13,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          {u.displayName.slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            fontWeight: 600,
                            fontSize: 13,
                            color: '#0f172a',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {u.displayName}{' '}
                          {isSelf && (
                            <span
                              style={{
                                fontSize: 10.5,
                                color: '#2563eb',
                                fontWeight: 700,
                              }}
                            >
                              (Anda)
                            </span>
                          )}
                        </div>
                        <div
                          style={{
                            fontSize: 11.5,
                            color: '#64748b',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {u.email}
                        </div>
                      </div>
                    </div>

                    {lockedForManager ? (
                      <span
                        style={{
                          fontSize: 11.5,
                          fontWeight: 700,
                          padding: '4px 10px',
                          borderRadius: 9999,
                          background: `${ROLE_COLORS[u.role]}1a`,
                          color: ROLE_COLORS[u.role],
                          flexShrink: 0,
                        }}
                      >
                        {ROLE_LABELS[u.role]}
                      </span>
                    ) : (
                      <select
                        value={u.role}
                        disabled={updatingUid === u.uid}
                        onChange={(e) =>
                          void handleRoleChange(u, e.target.value as UserRole)
                        }
                        style={{
                          padding: '6px 8px',
                          borderRadius: 8,
                          border: `1.5px solid ${ROLE_COLORS[u.role]}`,
                          background: '#ffffff',
                          color: ROLE_COLORS[u.role],
                          fontWeight: 700,
                          fontSize: 12,
                          cursor: 'pointer',
                          flexShrink: 0,
                        }}
                      >
                        {assignableRoles.map((r) => (
                          <option key={r} value={r}>
                            {ROLE_LABELS[r]}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Role Guide */}
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 10,
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12,
                fontWeight: 700,
                color: '#0f172a',
              }}
            >
              <Shield size={13} color="#2563eb" /> Hak Akses per Role
            </div>
            {ALL_ROLES.map((r) => (
              <div
                key={r}
                style={{ fontSize: 11.5, color: '#475569', lineHeight: 1.4 }}
              >
                <strong style={{ color: ROLE_COLORS[r] }}>
                  {ROLE_LABELS[r]}:
                </strong>{' '}
                {ROLE_DESCRIPTIONS[r]}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
