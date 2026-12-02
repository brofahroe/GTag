export type UserRole = 'surveyor' | 'permit' | 'manager' | 'admin';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  role: UserRole;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  surveyor: 'Surveyor',
  permit: 'Permit',
  manager: 'Manager',
  admin: 'Admin',
};

export const ROLE_COLORS: Record<UserRole, string> = {
  surveyor: '#d97706',
  permit: '#0891b2',
  manager: '#2563eb',
  admin: '#7c3aed',
};

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  surveyor: 'Tambah & edit titik/cluster lapangan, tagging GPS, dan foto dokumentasi.',
  permit:
    'Tinjau semua titik/cluster, verifikasi status perizinan, tambah catatan/foto, dan ekspor data.',
  manager:
    'Kelola semua data titik/cluster, kategori, impor/ekspor, sinkronisasi, dan atur role Surveyor/Permit.',
  admin:
    'Akses penuh: kelola semua role pengguna, reset data, kategori, dan pengaturan cloud.',
};

export interface RolePermissions {
  canCreate: boolean;
  canEditCoreFields: boolean;
  canUpdatePermitStatus: boolean;
  canDelete: boolean;
  canDragPin: boolean;
  canManageCategories: boolean;
  canImport: boolean;
  canExport: boolean;
  canResetAll: boolean;
  canManageUsers: boolean;
  canAssignAdminOrManager: boolean;
}

export function getRolePermissions(role: UserRole): RolePermissions {
  switch (role) {
    case 'admin':
      return {
        canCreate: true,
        canEditCoreFields: true,
        canUpdatePermitStatus: true,
        canDelete: true,
        canDragPin: true,
        canManageCategories: true,
        canImport: true,
        canExport: true,
        canResetAll: true,
        canManageUsers: true,
        canAssignAdminOrManager: true,
      };
    case 'manager':
      return {
        canCreate: true,
        canEditCoreFields: true,
        canUpdatePermitStatus: true,
        canDelete: true,
        canDragPin: true,
        canManageCategories: true,
        canImport: true,
        canExport: true,
        canResetAll: false,
        canManageUsers: true,
        canAssignAdminOrManager: false,
      };
    case 'permit':
      return {
        canCreate: false,
        canEditCoreFields: false,
        canUpdatePermitStatus: true,
        canDelete: false,
        canDragPin: false,
        canManageCategories: false,
        canImport: false,
        canExport: true,
        canResetAll: false,
        canManageUsers: false,
        canAssignAdminOrManager: false,
      };
    case 'surveyor':
    default:
      return {
        canCreate: true,
        canEditCoreFields: true,
        canUpdatePermitStatus: false,
        canDelete: false,
        canDragPin: true,
        canManageCategories: false,
        canImport: false,
        canExport: true,
        canResetAll: false,
        canManageUsers: false,
        canAssignAdminOrManager: false,
      };
  }
}
