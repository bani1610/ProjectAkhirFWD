import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Landing from './landing/Landing';
import Login from './pages/auth/Login';
import ChangePassword from './pages/auth/ChangePassword';
import ProtectedRoute from './components/ProtectedRoute';

import TenantLayout from './components/tenant/TenantLayout';
import TenantDashboardPage from './pages/tenant/TenantDashboardPage';
import TenantRoomPage from './pages/tenant/TenantRoomPage';
import TenantBillsPage from './pages/tenant/TenantBillsPage';
import TenantComplaintsPage from './pages/tenant/TenantComplaintsPage';
import TenantProfilePage from './pages/tenant/TenantProfilePage';

import OwnerLayout from './components/owner/OwnerLayout';
import OwnerDashboardPage from './pages/owner/OwnerDashboardPage';
import OwnerRoomsPage from './pages/owner/OwnerRoomsPage';
import OwnerFacilitiesPage from './pages/owner/OwnerFacilitiesPage';
import OwnerTenantsPage from './pages/owner/OwnerTenantsPage';
import OwnerBillsPage from './pages/owner/OwnerBillsPage';
import OwnerComplaintsPage from './pages/owner/OwnerComplaintsPage';
import OwnerReportsPage from './pages/owner/OwnerReportsPage';
import OwnerSettingsPage from './pages/owner/OwnerSettingsPage';

// Guard per role (dipakai di dalam ProtectedRoute)
import RoleRoute from './components/RoleRoute';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Landing />} />

        <Route path="login" element={<Login />} />
        <Route path="change-password" element={<ChangePassword />} />

        <Route
          path="/penghuni"
          element={
            <ProtectedRoute>
              <RoleRoute allow="tenant">
                <TenantLayout />
              </RoleRoute>
            </ProtectedRoute>
          }
        >
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<TenantDashboardPage />} />
          <Route path="kamar" element={<TenantRoomPage />} />
          <Route path="tagihan" element={<TenantBillsPage />} />
          <Route path="keluhan" element={<TenantComplaintsPage />} />
          <Route path="profil" element={<TenantProfilePage />} />
        </Route>

        <Route
          path="/owner"
          element={
            <ProtectedRoute>
              <RoleRoute allow="owner">
                <OwnerLayout />
              </RoleRoute>
            </ProtectedRoute>
          }
        >
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<OwnerDashboardPage />} />
          <Route path="kamar" element={<OwnerRoomsPage />} />
          <Route path="fasilitas" element={<OwnerFacilitiesPage />} />
          <Route path="penghuni" element={<OwnerTenantsPage />} />
          <Route path="tagihan" element={<OwnerBillsPage />} />
          <Route path="keluhan" element={<OwnerComplaintsPage />} />
          <Route path="laporan" element={<OwnerReportsPage />} />
          <Route path="pengaturan" element={<OwnerSettingsPage />} />
        </Route>

        {/* Alamat tidak dikenal kembali ke landing; harus paling bawah. */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}