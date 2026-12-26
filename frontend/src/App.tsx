import React, { Component, lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'react-hot-toast';
import { useAuthStore } from './stores/authStore';

// Auth & Layout (lightweight, kept eager)
import LoginPage from './pages/auth/LoginPage';
import AgencyLayout from './pages/agency/AgencyLayout';

// Automatic recovery when a new Vercel deployment invalidates old lazy JS chunks
function lazyWithRetry<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>
) {
  return lazy(async () => {
    try {
      const mod = await factory();
      sessionStorage.removeItem('chunk_reload_retried');
      return mod;
    } catch (err) {
      if (!sessionStorage.getItem('chunk_reload_retried')) {
        sessionStorage.setItem('chunk_reload_retried', '1');
        window.location.reload();
        return new Promise<never>(() => {});
      }
      throw err;
    }
  });
}

class AppErrorBoundary extends Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Unexpected error' };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6 text-center">
          <div className="max-w-md bg-white border border-slate-200 rounded-2xl p-6 shadow-md space-y-3">
            <h2 className="text-lg font-bold text-slate-900">Something went wrong</h2>
            <p className="text-xs text-slate-600">{this.state.message}</p>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// Route-level code splitting so mobile QR scans & initial load stay fast
const ScanPage = lazyWithRetry(() => import('./pages/scan/ScanPage'));
const SupervisorScanPage = lazyWithRetry(() => import('./pages/scan/SupervisorScanPage'));
const AgencyDashboard = lazyWithRetry(() => import('./pages/agency/AgencyDashboard'));
const AgenciesPage = lazyWithRetry(() => import('./pages/agency/AgenciesPage'));
const SocietiesPage = lazyWithRetry(() => import('./pages/agency/SocietiesPage'));
const WatchmenPage = lazyWithRetry(() => import('./pages/agency/WatchmenPage'));
const SupervisorsPage = lazyWithRetry(() => import('./pages/agency/SupervisorsPage'));
const ShiftsPage = lazyWithRetry(() => import('./pages/agency/ShiftsPage'));
const AssignmentsPage = lazyWithRetry(() => import('./pages/agency/AssignmentsPage'));
const AttendancePage = lazyWithRetry(() => import('./pages/agency/AttendancePage'));
const ReplacementsPage = lazyWithRetry(() => import('./pages/agency/ReplacementsPage'));
const ReportsPage = lazyWithRetry(() => import('./pages/agency/ReportsPage'));
const GatesPage = lazyWithRetry(() => import('./pages/agency/GatesPage'));
const DeliveryPage = lazyWithRetry(() => import('./pages/agency/DeliveryPage'));
const ExpensesPage = lazyWithRetry(() => import('./pages/agency/ExpensesPage'));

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
      retry: 2,
      retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 4000),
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
    <AppErrorBoundary>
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
    </AppErrorBoundary>
  );
}
