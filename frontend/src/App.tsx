import { QueryClientProvider } from '@tanstack/react-query';
import { UserRound } from 'lucide-react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '@/auth/AuthProvider';
import { ErrorBoundary } from '@/auth/ErrorBoundary';
import { ProtectedRoute } from '@/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { ToastProvider, TooltipProvider } from '@/components/ui';
import { queryClient } from '@/lib/queryClient';
import { AssetCreatePage } from '@/pages/AssetCreatePage';
import { AssetDetailPage } from '@/pages/AssetDetailPage';
import { AssetsPage } from '@/pages/AssetsPage';
import { ComponentKitPage } from '@/pages/ComponentKitPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { EmployeesPage } from '@/pages/EmployeesPage';
import { ForbiddenPage } from '@/pages/ForbiddenPage';
import { LoginPage } from '@/pages/LoginPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { ShellPlaceholderPage } from '@/pages/ShellPlaceholderPage';
import { SubscriptionCreatePage } from '@/pages/SubscriptionCreatePage';
import { SubscriptionDetailPage } from '@/pages/SubscriptionDetailPage';
import { SubscriptionsPage } from '@/pages/SubscriptionsPage';
import { BudgetsPage } from '@/pages/BudgetsPage';
import { RecommendationsPage } from '@/pages/RecommendationsPage';
import { RemindersPage } from '@/pages/RemindersPage';
import { UsersPage } from '@/pages/UsersPage';

export function AppRoutes() {
  return (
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
