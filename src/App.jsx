import { lazy, Suspense } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { RootLayout } from "./components/RootLayout";
import { useAuth } from "./context/AuthContext";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { FullPageLoader, Spinner } from "./components/kit";

// Pages are code-split so the landing/login screens don't download the charting code.
const named = (loader, name) => lazy(() => loader().then((m) => ({ default: m[name] })));
const LandingPage = named(() => import("./pages/LandingPage"), "LandingPage");
const LoginPage = named(() => import("./pages/LoginPage"), "LoginPage");
const RegisterPage = named(() => import("./pages/RegisterPage"), "RegisterPage");
const ForgotPasswordPage = named(() => import("./pages/PasswordResetPages"), "ForgotPasswordPage");
const ResetPasswordPage = named(() => import("./pages/PasswordResetPages"), "ResetPasswordPage");
const MasterTablePage = named(() => import("./pages/MasterTablePage"), "MasterTablePage");
const DetailedViewPage = named(() => import("./pages/DetailedViewPage"), "DetailedViewPage");
const PerformanceVaultPage = named(() => import("./pages/PerformanceVaultPage"), "PerformanceVaultPage");
const ProfilePage = named(() => import("./pages/ProfilePage"), "ProfilePage");
const AdminLogsPage = named(() => import("./pages/AdminLogsPage"), "AdminLogsPage");
const AdminUsersPage = named(() => import("./pages/AdminUsersPage"), "AdminUsersPage");
const PlaybookPage = named(() => import("./pages/PlaybookPage"), "PlaybookPage");
const JournalPage = named(() => import("./pages/JournalPage"), "JournalPage");
const VerifyEmailPage = named(() => import("./pages/VerifyEmailPage"), "VerifyEmailPage");

const PageFallback = () => <div className="flex justify-center py-24"><Spinner /></div>;

function ProtectedRoute({ children }) {
  const { isAuthenticated, isInitializing } = useAuth();
  if (isInitializing) return <FullPageLoader />;
  return isAuthenticated ? children : <Navigate to="/login" replace />;
}

function AdminRoute({ children }) {
  const { isAuthenticated, isInitializing, hasRole } = useAuth();
  if (isInitializing) return <FullPageLoader />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  return hasRole("admin") ? children : <Navigate to="/terminal" replace />;
}

function PublicOnlyRoute({ children }) {
  const { isAuthenticated, isInitializing } = useAuth();
  if (isInitializing) return <FullPageLoader />;
  return !isAuthenticated ? children : <Navigate to="/terminal" replace />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <Suspense fallback={<FullPageLoader />}>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<PublicOnlyRoute><LoginPage /></PublicOnlyRoute>} />
          <Route path="/register" element={<PublicOnlyRoute><RegisterPage /></PublicOnlyRoute>} />
          <Route path="/forgot-password" element={<PublicOnlyRoute><ForgotPasswordPage /></PublicOnlyRoute>} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route element={<ProtectedRoute><RootLayout /></ProtectedRoute>}>
            <Route path="/terminal" element={<Suspense fallback={<PageFallback />}><MasterTablePage /></Suspense>} />
            <Route path="/trade/:id" element={<Suspense fallback={<PageFallback />}><DetailedViewPage /></Suspense>} />
            <Route path="/vault" element={<Suspense fallback={<PageFallback />}><PerformanceVaultPage /></Suspense>} />
            <Route path="/journal" element={<Suspense fallback={<PageFallback />}><JournalPage /></Suspense>} />
            <Route path="/playbook" element={<Suspense fallback={<PageFallback />}><PlaybookPage /></Suspense>} />
            <Route path="/profile" element={<Suspense fallback={<PageFallback />}><ProfilePage /></Suspense>} />
            <Route path="/admin/users" element={<AdminRoute><Suspense fallback={<PageFallback />}><AdminUsersPage /></Suspense></AdminRoute>} />
            <Route path="/admin/logs" element={<AdminRoute><Suspense fallback={<PageFallback />}><AdminLogsPage /></Suspense></AdminRoute>} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}
