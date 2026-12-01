import { useState } from 'react';
import { MapPin, ShieldCheck } from 'lucide-react';
import { ROLE_COLORS, ROLE_LABELS, type UserRole } from '../types/auth';
import { signInWithGoogle } from '../utils/auth';

const ALL_ROLES: UserRole[] = ['surveyor', 'permit', 'manager', 'admin'];

export function LoginScreen() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogleLogin = async () => {
    setLoading(true);
    setError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal masuk dengan akun Google.',
      );
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100dvh',
        width: '100vw',
        background:
          'linear-gradient(145deg, #0f172a 0%, #1e293b 55%, #0f172a 100%)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 410,
          background: '#ffffff',
          borderRadius: 18,
          padding: '30px 26px',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.38)',
          display: 'flex',
          flexDirection: 'column',
          gap: 20,
        }}
      >
        {/* Brand Header */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            gap: 10,
          }}
        >
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: 16,
              background: '#2563eb',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 10px 24px rgba(37, 99, 235, 0.35)',
            }}
          >
            <MapPin size={30} color="#ffffff" />
          </div>
          <div>
            <h1
              style={{
                margin: 0,
                fontSize: 24,
                fontWeight: 800,
                color: '#0f172a',
                letterSpacing: '-0.02em',
              }}
            >
              GTag
            </h1>
            <p
              style={{
                margin: '4px 0 0',
                fontSize: 13,
                color: '#64748b',
              }}
            >
              WebApp Survey &amp; Tagging Peta Lapangan
            </p>
          </div>
        </div>

        {/* Role Badges */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'center',
            flexWrap: 'wrap',
            gap: 6,
          }}
        >
          {ALL_ROLES.map((role) => (
            <span
              key={role}
              style={{
                fontSize: 11,
                fontWeight: 700,
                padding: '3px 9px',
                borderRadius: 9999,
                background: `${ROLE_COLORS[role]}18`,
                color: ROLE_COLORS[role],
                border: `1px solid ${ROLE_COLORS[role]}33`,
              }}
            >
              {ROLE_LABELS[role]}
            </span>
          ))}
        </div>

        {error && (
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 10,
              background: '#fef2f2',
              border: '1px solid #fecaca',
              color: '#b91c1c',
              fontSize: 12.5,
              lineHeight: 1.45,
            }}
          >
            {error}
          </div>
        )}

        {/* Google Sign-In Button */}
        <button
          type="button"
          disabled={loading}
          onClick={handleGoogleLogin}
          style={{
            width: '100%',
            minHeight: 46,
            padding: '11px 16px',
            borderRadius: 10,
            border: '1px solid #cbd5e1',
            background: '#ffffff',
            color: '#0f172a',
            fontSize: 14,
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            cursor: loading ? 'wait' : 'pointer',
            boxShadow: '0 2px 6px rgba(15, 23, 42, 0.06)',
            opacity: loading ? 0.7 : 1,
          }}
        >
          <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
            <path
              fill="#EA4335"
              d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
            />
            <path
              fill="#4285F4"
              d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
            />
            <path
              fill="#FBBC05"
              d="M10.53 28.59a14.5 14.5 0 0 1 0-9.18l-7.98-6.19a24.0 24.0 0 0 0 0 21.56l7.98-6.19z"
            />
            <path
              fill="#34A853"
              d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
            />
          </svg>
          {loading ? 'Menghubungkan ke Google...' : 'Masuk dengan Google'}
        </button>

        {/* Info Footer */}
        <div
          style={{
            padding: '10px 12px',
            borderRadius: 10,
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            fontSize: 11.5,
            color: '#475569',
            lineHeight: 1.5,
            display: 'flex',
            gap: 8,
            alignItems: 'flex-start',
          }}
        >
          <ShieldCheck
            size={16}
            color="#2563eb"
            style={{ flexShrink: 0, marginTop: 1 }}
          />
          <div>
            Autentikasi menggunakan <strong>Firebase Auth (Google OAuth)</strong>.
            Pengguna pertama otomatis menjadi <strong>Admin</strong>; pengguna baru
            berikutnya otomatis mendapat role <strong>Surveyor</strong> dan dapat
            diubah oleh Admin/Manager.
          </div>
        </div>
      </div>
    </div>
  );
}
