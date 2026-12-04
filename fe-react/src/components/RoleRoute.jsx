import { Navigate } from 'react-router-dom';
import { getCurrentUser, isAuthenticated } from '../services/auth';

// Beranda tiap role. Dipakai untuk mengarahkan user yang nyasar ke area role lain.
const HOME_BY_ROLE = {
    owner: '/owner/dashboard',
    tenant: '/penghuni/dashboard',
};

/**
 * Guard rute per role. Dipasang DI DALAM ProtectedRoute (yang cek sudah login atau belum):
 *
 *   <ProtectedRoute>
 *     <RoleRoute allow="owner">
 *       <OwnerLayout />
 *     </RoleRoute>
 *   </ProtectedRoute>
 *
 * Aturan:
 *  - Belum login / data user hilang   -> /login
 *  - Wajib ganti password (akun baru) -> /change-password
 *  - Role tidak sesuai `allow`        -> dialihkan ke beranda role-nya sendiri
 *    (mis. owner yang buka /penghuni/... dilempar ke /owner/dashboard)
 *  - Lolos semua                      -> tampilkan children
 *
 * allow: satu role ("owner" / "tenant") atau array, mis. ["owner", "tenant"].
 *
 * Catatan: ini pengaman tampilan saja. Keamanan data tetap di backend (middleware role + Policy).
 */
export default function RoleRoute({ allow, children }) {
    if (!isAuthenticated()) {
        return <Navigate to="/login" replace />;
    }

    const user = getCurrentUser();
    if (!user?.role) {
        return <Navigate to="/login" replace />;
    }

    if (user.must_change_password) {
        return <Navigate to="/change-password" replace />;
    }

    const allowed = Array.isArray(allow) ? allow : [allow];
    if (!allowed.includes(user.role)) {
        return <Navigate to={HOME_BY_ROLE[user.role] ?? '/'} replace />;
    }

    return children;
}
