import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { ThemeProvider } from './contexts/ThemeContext.jsx';
import { ToastProvider } from './contexts/ToastContext.jsx';
import { AuthProvider } from './contexts/AuthContext.jsx';
import { ToastContainer } from './components/common/ToastContainer.jsx';
import { LoadingState } from './components/common/States.jsx';
import { AppLayout } from './layouts/AppLayout.jsx';
import { ProtectedRoute } from './routes/ProtectedRoute.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { NotFoundPage } from './pages/NotFoundPage.jsx';

const DashboardPage = lazy(() => import('./pages/DashboardPage.jsx').then((m) => ({ default: m.DashboardPage })));
const AppsPage = lazy(() => import('./pages/AppsPage.jsx').then((m) => ({ default: m.AppsPage })));
const ProjectsPage = lazy(() => import('./pages/ProjectsPage.jsx').then((m) => ({ default: m.ProjectsPage })));
const ProjectDetailPage = lazy(() => import('./pages/ProjectDetailPage.jsx').then((m) => ({ default: m.ProjectDetailPage })));
const SupabaseIntegrationPage = lazy(() => import('./pages/SupabaseIntegrationPage.jsx').then((m) => ({ default: m.SupabaseIntegrationPage })));
const SchedulerPage = lazy(() => import('./pages/SchedulerPage.jsx').then((m) => ({ default: m.SchedulerPage })));
const MonitoringPage = lazy(() => import('./pages/MonitoringPage.jsx').then((m) => ({ default: m.MonitoringPage })));
const DataActivityPage = lazy(() => import('./pages/DataActivityPage.jsx').then((m) => ({ default: m.DataActivityPage })));
const TableExplorerPage = lazy(() => import('./pages/TableExplorerPage.jsx').then((m) => ({ default: m.TableExplorerPage })));
const ActivityLogsPage = lazy(() => import('./pages/ActivityLogsPage.jsx').then((m) => ({ default: m.ActivityLogsPage })));
const NotificationsPage = lazy(() => import('./pages/NotificationsPage.jsx').then((m) => ({ default: m.NotificationsPage })));
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage.jsx').then((m) => ({ default: m.AnalyticsPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage.jsx').then((m) => ({ default: m.SettingsPage })));

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Suspense fallback={<LoadingState label="Membuka halaman..." />}>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route
                  path="/"
                  element={
                    <ProtectedRoute>
                      <AppLayout />
                    </ProtectedRoute>
                  }
                >
                  <Route index element={<Navigate to="/dashboard" replace />} />
                  <Route path="dashboard" element={<DashboardPage />} />
                  <Route path="apps" element={<AppsPage />} />
                  <Route path="projects" element={<ProjectsPage />} />
                  <Route path="projects/:id" element={<ProjectDetailPage />} />
                  <Route path="integration" element={<SupabaseIntegrationPage />} />
                  <Route path="scheduler" element={<SchedulerPage />} />
                  <Route path="monitoring" element={<MonitoringPage />} />
                  <Route path="data-activity" element={<DataActivityPage />} />
                  <Route path="explorer" element={<TableExplorerPage />} />
                  <Route path="activity-logs" element={<ActivityLogsPage />} />
                  <Route path="notifications" element={<NotificationsPage />} />
                  <Route path="analytics" element={<AnalyticsPage />} />
                  <Route path="settings" element={<SettingsPage />} />
                </Route>
                <Route path="*" element={<NotFoundPage />} />
              </Routes>
            </Suspense>
            <ToastContainer />
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
