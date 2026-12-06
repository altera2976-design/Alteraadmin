import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Admin403 from '../admin/components/Admin403';

/**
 * Protects separated Employee / Staff / Manager workspace routes.
 * Ensures Super Admin or Admin users are routed to their own consoles while
 * non-admin staff stay isolated inside /staff-portal, /manager-portal, and /employee/*.
 */
export default function StaffProtectedRoute({ children, permissionKey = null }) {
  const { user, isAuthenticated, loading, isSuperAdmin } = useAuth();

  if (loading) {
    return (
      <div className="loading-center" style={{ minHeight: '100vh' }}>
        <div className="spinner" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  const role = String(user?.role || 'EMPLOYEE').toUpperCase();
  if (isSuperAdmin || role === 'SUPER_ADMIN') {
    return <Navigate to="/super-admin/dashboard" replace />;
  }

  if ((role === 'ADMIN' || role.includes('ADMIN')) && user?.isAdminPanelEnabled === true) {
    return <Navigate to="/admin/dashboard" replace />;
  }

  if (user?.status && user.status !== 'ACTIVE') {
    return (
      <Admin403 message="Your account is currently inactive. Please contact your administrator." />
    );
  }

  if (permissionKey) {
    const appPerms = user?.employeeAppPermissions || {};
    if (appPerms[permissionKey] === false) {
      return (
        <Admin403
          message={`Access to ${permissionKey} is disabled for your account.`}
        />
      );
    }
  }

  return children;
}
