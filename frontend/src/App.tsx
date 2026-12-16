import { lazy, Suspense } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { UserRound } from 'lucide-react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '@/auth/AuthProvider';
import { ErrorBoundary } from '@/auth/ErrorBoundary';
import { ProtectedRoute } from '@/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Spinner, ToastProvider, TooltipProvider } from '@/components/ui';
import { queryClient } from '@/lib/queryClient';
import { ForbiddenPage } from '@/pages/ForbiddenPage';

const AssetCreatePage = lazy(() =>
  import('@/pages/AssetCreatePage').then((module) => ({ default: module.AssetCreatePage })),
);
const AssetDetailPage = lazy(() =>
  import('@/pages/AssetDetailPage').then((module) => ({ default: module.AssetDetailPage })),
);
const AssetsPage = lazy(() =>
  import('@/pages/AssetsPage').then((module) => ({ default: module.AssetsPage })),
);
const BudgetsPage = lazy(() =>
  import('@/pages/BudgetsPage').then((module) => ({ default: module.BudgetsPage })),
);
const ComponentKitPage = lazy(() =>
  import('@/pages/ComponentKitPage').then((module) => ({ default: module.ComponentKitPage })),
);
const DashboardPage = lazy(() =>
  import('@/pages/DashboardPage').then((module) => ({ default: module.DashboardPage })),
);
const EmployeesPage = lazy(() =>
  import('@/pages/EmployeesPage').then((module) => ({ default: module.EmployeesPage })),
);
const LoginPage = lazy(() =>
  import('@/pages/LoginPage').then((module) => ({ default: module.LoginPage })),
);
const NotFoundPage = lazy(() =>
  import('@/pages/NotFoundPage').then((module) => ({ default: module.NotFoundPage })),
);
const RecommendationsPage = lazy(() =>
  import('@/pages/RecommendationsPage').then((module) => ({ default: module.RecommendationsPage })),
);
const RemindersPage = lazy(() =>
  import('@/pages/RemindersPage').then((module) => ({ default: module.RemindersPage })),
);
const ShellPlaceholderPage = lazy(() =>
  import('@/pages/ShellPlaceholderPage').then((module) => ({
    default: module.ShellPlaceholderPage,
  })),
);
const SubscriptionCreatePage = lazy(() =>
  import('@/pages/SubscriptionCreatePage').then((module) => ({
    default: module.SubscriptionCreatePage,
  })),
);
const SubscriptionDetailPage = lazy(() =>
  import('@/pages/SubscriptionDetailPage').then((module) => ({
    default: module.SubscriptionDetailPage,
  })),
);
const SubscriptionsPage = lazy(() =>
  import('@/pages/SubscriptionsPage').then((module) => ({ default: module.SubscriptionsPage })),
);
const UsersPage = lazy(() =>
  import('@/pages/UsersPage').then((module) => ({ default: module.UsersPage })),
);

function RouteLoading() {
  return (
    <div role="status" className="flex min-h-screen items-center justify-center bg-canvas px-4">
      <div className="flex items-center gap-2.5 text-table text-secondary">
        <Spinner size="sm" />
        <span>Loading page</span>
      </div>
    </div>
  );
}

export function AppRoutes() {
  return (
    <Suspense fallback={<RouteLoading />}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />

        {import.meta.env.DEV && <Route path="/__kit" element={<ComponentKitPage />} />}

        <Route
          element={
            <ProtectedRoute>
              <AppShell />
            </ProtectedRoute>
          }
        >
          <Route path="/" element={<DashboardPage />} />
          <Route path="/employees" element={<EmployeesPage />} />
          <Route path="/assets" element={<AssetsPage />} />
          <Route
            path="/assets/new"
            element={
              <ProtectedRoute allowedRoles={['admin', 'manager']}>
                <AssetCreatePage />
              </ProtectedRoute>
            }
          />
          <Route path="/assets/:id" element={<AssetDetailPage />} />
          <Route path="/subscriptions" element={<SubscriptionsPage />} />
          <Route
            path="/subscriptions/new"
            element={
              <ProtectedRoute allowedRoles={['admin', 'manager']}>
                <SubscriptionCreatePage />
              </ProtectedRoute>
            }
          />
          <Route path="/subscriptions/:id" element={<SubscriptionDetailPage />} />
          <Route path="/budgets" element={<BudgetsPage />} />
          <Route path="/recommendations" element={<RecommendationsPage />} />
          <Route
            path="/users"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <UsersPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/reminders"
            element={
              <ProtectedRoute allowedRoles={['admin', 'manager']}>
                <RemindersPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings/profile"
            element={
              <ShellPlaceholderPage
                title="Profile Settings"
                description="Account details and password rotation."
                icon={UserRound}
              />
            }
          />
          <Route path="/403" element={<ForbiddenPage />} />
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <ToastProvider>
            <BrowserRouter>
              <AuthProvider>
                <AppRoutes />
              </AuthProvider>
            </BrowserRouter>
          </ToastProvider>
        </TooltipProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
