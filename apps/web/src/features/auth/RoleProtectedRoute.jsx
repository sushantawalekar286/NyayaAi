import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from './AuthContext';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import Card, { CardHeader, CardTitle, CardBody } from '../../components/common/Card';
import Button from '../../components/common/Button';
import { ShieldAlert, ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function RoleProtectedRoute({ allowedRoles = [], children }) {
  const { user, isAuthenticated, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F8FA]">
        <div className="text-center space-y-3">
          <LoadingSpinner size="lg" />
          <p className="text-xs font-semibold text-slate-500">Checking role authorization...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  const userRole = user?.role;
  const isAuthorized =
    Array.isArray(allowedRoles) &&
    allowedRoles.length > 0 &&
    allowedRoles.includes(userRole);

  if (!isAuthorized) {
    return (
      <div className="max-w-xl mx-auto mt-16 p-4">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <CardTitle subtitle="Feature Access Required">
                Access Restricted
              </CardTitle>
            </div>
          </CardHeader>
          <CardBody className="space-y-4">
            <p className="text-xs text-slate-600 leading-relaxed">
              Your active account role is <strong className="font-bold text-[#14243A]">{userRole || 'unknown'}</strong>.
              {allowedRoles.length > 0
                ? ' This feature is available to the following roles:'
                : ' No access policy is configured for this feature.'}
            </p>
            {allowedRoles.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {allowedRoles.map((role) => (
                  <span
                    key={role}
                    className="px-2.5 py-1 text-xs font-semibold rounded-md bg-slate-100 text-slate-700 border border-slate-200"
                  >
                    {role}
                  </span>
                ))}
              </div>
            )}
            <div className="pt-2">
              <Link to="/dashboard">
                <Button variant="primary" size="sm" icon={ArrowLeft}>
                  Return to Dashboard
                </Button>
              </Link>
            </div>
          </CardBody>
        </Card>
      </div>
    );
  }

  return children ? children : <Outlet />;
}
