import React from 'react';
import { Routes, Route } from 'react-router-dom';

// Layouts
import PublicLayout from '../layouts/PublicLayout';
import AuthLayout from '../layouts/AuthLayout';
import AppLayout from '../layouts/AppLayout';

// Route Guards
import ProtectedRoute from '../features/auth/ProtectedRoute';
import RoleProtectedRoute from '../features/auth/RoleProtectedRoute';

// Public Pages
import LandingPage from '../pages/Landing/LandingPage';
import NotFound from '../pages/NotFound';

// Auth Pages
import Login from '../pages/Auth/Login';
import Register from '../pages/Auth/Register';
import ForgotPassword from '../pages/Auth/ForgotPassword';
import ResetPassword from '../pages/Auth/ResetPassword';

// Application Pages
import DashboardPage from '../pages/Dashboard/DashboardPage';
import ChatPage from '../pages/Chat/ChatPage';
import ResearchPage from '../pages/Research/ResearchPage';
import DocumentsPage from '../pages/Documents/DocumentsPage';
import CaseWorkspacePage from '../pages/CaseWorkspace/CaseWorkspacePage';
import VoiceAssistantPage from '../pages/VoiceAssistant/VoiceAssistantPage';
import CitizenHelpPage from '../pages/CitizenHelp/CitizenHelpPage';
import VirtualCourtroomPage from '../pages/VirtualCourtroom/VirtualCourtroomPage';
import LegalDraftingPage from '../pages/LegalDrafting/LegalDraftingPage';
import AcademyPage from '../pages/Academy/AcademyPage';
import ProfilePage from '../pages/Profile/ProfilePage';
import AdminPage from '../pages/Admin/AdminPage';

export default function AppRoutes() {
  return (
    <Routes>
      {/* Public Landing Pages */}
      <Route element={<PublicLayout />}>
        <Route path="/" element={<LandingPage />} />
      </Route>

      {/* Authentication Pages (Redirects to /dashboard if already logged in) */}
      <Route element={<AuthLayout />}>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
      </Route>

      {/* Protected Application Workspace Pages */}
      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/chat" element={<ChatPage />} />
          <Route path="/research" element={<ResearchPage />} />
          <Route path="/documents" element={<DocumentsPage />} />
          <Route path="/cases" element={<CaseWorkspacePage />} />
          <Route path="/voice" element={<VoiceAssistantPage />} />
          <Route path="/citizen-help" element={<CitizenHelpPage />} />
          <Route path="/courtroom" element={<VirtualCourtroomPage />} />
          <Route path="/drafting" element={<LegalDraftingPage />} />
          <Route path="/academy" element={<AcademyPage />} />
          <Route path="/profile" element={<ProfilePage />} />

          {/* Strictly Admin Protected Route */}
          <Route
            path="/admin"
            element={
              <RoleProtectedRoute allowedRoles={['Admin']}>
                <AdminPage />
              </RoleProtectedRoute>
            }
          />
        </Route>
      </Route>

      {/* Fallback 404 Route */}
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
