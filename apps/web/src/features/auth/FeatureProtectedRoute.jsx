import React from 'react';
import RoleProtectedRoute from './RoleProtectedRoute';
import { FEATURE_ROLES, isPreviewFeature } from './featureAccess';

export default function FeatureProtectedRoute({ feature, children }) {
  const configuredRoles = FEATURE_ROLES[feature];
  const allowedRoles = Array.isArray(configuredRoles) ? configuredRoles : [];
  const isPreview = isPreviewFeature(feature);

  return (
    <RoleProtectedRoute allowedRoles={allowedRoles}>
      <>
        {isPreview && (
          <div
            role="status"
            className="mx-auto mt-4 max-w-7xl rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900"
          >
            Preview only: this screen uses static or simulated content and has no live service API.
          </div>
        )}
        {children}
      </>
    </RoleProtectedRoute>
  );
}
