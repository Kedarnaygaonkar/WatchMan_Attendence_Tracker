import React, { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'react-hot-toast';
import { useAuthStore } from './stores/authStore';

// Auth & Layout (lightweight, kept eager)
import LoginPage from './pages/auth/LoginPage';
import AgencyLayout from './pages/agency/AgencyLayout';

// Route-level code splitting so mobile QR scans & initial load stay fast
const ScanPage = lazy(() => import('./pages/scan/ScanPage'));
const SupervisorScanPage = lazy(() => import('./pages/scan/SupervisorScanPage'));
const AgencyDashboard = lazy(() => import('./pages/agency/AgencyDashboard'));
const AgenciesPage = lazy(() => import('./pages/agency/AgenciesPage'));
const SocietiesPage = lazy(() => import('./pages/agency/SocietiesPage'));
const WatchmenPage = lazy(() => import('./pages/agency/WatchmenPage'));
const SupervisorsPage = lazy(() => import('./pages/agency/SupervisorsPage'));
const ShiftsPage = lazy(() => import('./pages/agency/ShiftsPage'));
const AssignmentsPage = lazy(() => import('./pages/agency/AssignmentsPage'));
const AttendancePage = lazy(() => import('./pages/agency/AttendancePage'));
const ReplacementsPage = lazy(() => import('./pages/agency/ReplacementsPage'));
const ReportsPage = lazy(() => import('./pages/agency/ReportsPage'));
const GatesPage = lazy(() => import('./pages/agency/GatesPage'));
const DeliveryPage = lazy(() => import('./pages/agency/DeliveryPage'));
const ExpensesPage = lazy(() => import('./pages/agency/ExpensesPage'));

function PageLoader() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center">
      <div className="w-8 h-8 border-4 border-brand-500 border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30 * 1000, // 30 seconds fresh cache - page navigation is INSTANT!
      gcTime: 5 * 60 * 1000, // keep cached data in memory for 5 minutes
      refetchOnWindowFocus: false, // avoid background refetch freezes
      retry: 1,
    },
  },
});

/** Route guard component */
function ProtectedRoute({
  children,
  allowedRoles,
}: {
  children: React.ReactNode;
  allowedRoles: string[];
}) {
  const { isAuthenticated, user } = useAuthStore();

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace />;
  }

  if (!allowedRoles.includes(user.role)) {
    if (user.role === 'agency_admin') {
      return <Navigate to="/admin" replace />;
    }
    return <Navigate to="/agency" replace />;
  }

  return <>{children}</>;
}

/** Auto-redirect based on role after login */
function RoleRedirect() {
  const { user } = useAuthStore();
  if (!user) return <Navigate to="/login" replace />;
  if (user.role === 'agency_admin') return <Navigate to="/admin" replace />;
  return <Navigate to="/agency" replace />;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Suspense fallback={<PageLoader />}>
          <Routes>
          {/* Root redirect */}
          <Route path="/" element={<RoleRedirect />} />

          {/* Login routes */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/admin/login" element={<LoginPage defaultPortal="admin" />} />
          <Route path="/super-admin/login" element={<LoginPage defaultPortal="super_admin" />} />

          {/* PUBLIC QR Scan page — no auth required */}
          <Route path="/scan/:token" element={<ScanPage />} />
          <Route path="/supervisor-scan/:token" element={<SupervisorScanPage />} />

          {/* ── AGENCY ADMIN PORTAL (/admin) ─────────────────────────────────── */}
          <Route
            path="/admin"
            element={
              <ProtectedRoute allowedRoles={['agency_admin']}>
                <AgencyLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<AgencyDashboard />} />
            <Route path="societies" element={<SocietiesPage />} />
            <Route path="watchmen" element={<WatchmenPage />} />
            <Route path="supervisors" element={<SupervisorsPage />} />
            <Route path="shifts" element={<ShiftsPage />} />
            <Route path="assignments" element={<AssignmentsPage />} />
            <Route path="attendance" element={<AttendancePage />} />
            <Route path="replacements" element={<ReplacementsPage />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="delivery" element={<DeliveryPage />} />
            <Route path="expenses" element={<ExpensesPage />} />
            {/* Block Agency Admin from gates / QR code generation or agencies list */}
            <Route path="gates" element={<Navigate to="/admin" replace />} />
            <Route path="agencies" element={<Navigate to="/admin" replace />} />
          </Route>

          {/* ── SUPER ADMIN PORTAL (/agency & /super-admin) ──────────────────── */}
          <Route
            path="/agency"
            element={
              <ProtectedRoute allowedRoles={['super_admin']}>
                <AgencyLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<AgencyDashboard />} />
            <Route path="agencies" element={<AgenciesPage />} />
            <Route path="societies" element={<SocietiesPage />} />
            <Route path="watchmen" element={<WatchmenPage />} />
            <Route path="supervisors" element={<SupervisorsPage />} />
            <Route path="shifts" element={<ShiftsPage />} />
            <Route path="gates" element={<GatesPage />} />
            <Route path="assignments" element={<AssignmentsPage />} />
            <Route path="attendance" element={<AttendancePage />} />
            <Route path="replacements" element={<ReplacementsPage />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="delivery" element={<DeliveryPage />} />
            <Route path="expenses" element={<ExpensesPage />} />
          </Route>

          {/* Alias for super-admin */}
          <Route path="/super-admin" element={<Navigate to="/agency" replace />} />
          <Route path="/super-admin/*" element={<Navigate to="/agency" replace />} />

          {/* 404 */}
          <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>

      <Toaster
        position="top-center"
        toastOptions={{
          style: {
            background: '#1e293b',
            color: '#f1f5f9',
            border: '1px solid #334155',
            borderRadius: '12px',
            fontFamily: 'Inter, sans-serif',
          },
          success: { iconTheme: { primary: '#22c55e', secondary: '#1e293b' } },
          error: { iconTheme: { primary: '#ef4444', secondary: '#1e293b' } },
        }}
      />
    </QueryClientProvider>
  );
}
