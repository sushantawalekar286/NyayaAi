import React from 'react';
import { Routes, Route } from 'react-router-dom';

// Layouts
import PublicLayout from '../layouts/PublicLayout';
import AuthLayout from '../layouts/AuthLayout';
import AppLayout from '../layouts/AppLayout';

// Route Guards
import ProtectedRoute from '../features/auth/ProtectedRoute';
import FeatureProtectedRoute from '../features/auth/FeatureProtectedRoute';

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
          <Route
            path="/dashboard"
            element={
              <FeatureProtectedRoute feature="dashboard">
                <DashboardPage />
              </FeatureProtectedRoute>
            }
          />
          <Route
            path="/chat"
            element={
              <FeatureProtectedRoute feature="askLegalAI">
                <ChatPage />
              </FeatureProtectedRoute>
            }
          />
          <Route
            path="/research"
            element={
              <FeatureProtectedRoute feature="caseResearch">
                <ResearchPage />
              </FeatureProtectedRoute>
            }
          />
          <Route
            path="/documents"
            element={
              <FeatureProtectedRoute feature="documentAnalysis">
                <DocumentsPage />
              </FeatureProtectedRoute>
            }
          />
          <Route
            path="/cases"
            element={
              <FeatureProtectedRoute feature="caseWorkspace">
                <CaseWorkspacePage />
              </FeatureProtectedRoute>
            }
          />
          <Route
            path="/voice"
            element={
              <FeatureProtectedRoute feature="voiceToVoice">
                <VoiceAssistantPage />
              </FeatureProtectedRoute>
            }
          />
          <Route
            path="/citizen-help"
            element={
              <FeatureProtectedRoute feature="citizenHelp">
                <CitizenHelpPage />
              </FeatureProtectedRoute>
            }
          />
          <Route
            path="/courtroom"
            element={
              <FeatureProtectedRoute feature="virtualCourtroom">
                <VirtualCourtroomPage />
              </FeatureProtectedRoute>
            }
          />
          <Route
            path="/drafting"
            element={
              <FeatureProtectedRoute feature="legalDrafting">
                <LegalDraftingPage />
              </FeatureProtectedRoute>
            }
          />
          <Route
            path="/academy"
            element={
              <FeatureProtectedRoute feature="lawAcademy">
                <AcademyPage />
              </FeatureProtectedRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <FeatureProtectedRoute feature="profile">
                <ProfilePage />
              </FeatureProtectedRoute>
            }
          />

          <Route
            path="/admin"
            element={
              <FeatureProtectedRoute feature="adminDashboard">
                <AdminPage />
              </FeatureProtectedRoute>
            }
          />
        </Route>
      </Route>

      {/* Fallback 404 Route */}
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
