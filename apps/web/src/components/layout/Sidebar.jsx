import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Scale,
  LayoutDashboard,
  MessageSquare,
  BookOpen,
  FileText,
  Briefcase,
  Mic,
  ShieldAlert,
  Gavel,
  FileEdit,
  GraduationCap,
  UserCheck,
  Activity,
  ChevronLeft,
  ChevronRight,
  LogOut,
  ExternalLink,
} from 'lucide-react';
import { useAuth } from '../../features/auth/useAuth';
import {
  canAccessFeature,
  isPreviewFeature,
} from '../../features/auth/featureAccess';

export default function Sidebar({ collapsed, setCollapsed, mobileOpen, setMobileOpen }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    setMobileOpen(false);
    await logout();
    navigate('/login', { replace: true });
  };

  const mainNavigation = [
    { name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard, feature: 'dashboard' },
    { name: 'Ask Legal AI', href: '/chat', icon: MessageSquare, badge: 'AI', feature: 'askLegalAI' },
    { name: 'Case Research', href: '/research', icon: BookOpen, feature: 'caseResearch' },
    { name: 'Document Analysis', href: '/documents', icon: FileText, feature: 'documentAnalysis' },
    { name: 'Case Workspace', href: '/cases', icon: Briefcase, feature: 'caseWorkspace' },
    { name: 'Voice Assistant', href: '/voice', icon: Mic, badge: 'Voice', feature: 'voiceToVoice' },
    { name: 'Citizen Help', href: '/citizen-help', icon: ShieldAlert, feature: 'citizenHelp' },
    { name: 'Virtual Courtroom', href: '/courtroom', icon: Gavel, feature: 'virtualCourtroom' },
    { name: 'Legal Drafting', href: '/drafting', icon: FileEdit, feature: 'legalDrafting' },
    { name: 'Law Academy', href: '/academy', icon: GraduationCap, feature: 'lawAcademy' },
  ].filter((item) => canAccessFeature(user?.role, item.feature));

  const adminNavigation = [
    { name: 'My Profile', href: '/profile', icon: UserCheck, feature: 'profile' },
    ...(canAccessFeature(user?.role, 'adminDashboard')
      ? [{ name: 'Admin & Users', href: '/admin', icon: Activity, badge: 'Admin', feature: 'adminDashboard' }]
      : []),
  ].filter((item) => canAccessFeature(user?.role, item.feature));

  const displayName = user?.fullName || 'Legal Scholar';
  const displayRole = user?.role || 'Unknown';

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#14243A] text-slate-300 border-r border-[#1E3452] select-none">
      {/* Brand Header */}
      <div className={`h-16 flex items-center px-4 border-b border-[#1E3452] ${collapsed ? 'justify-center' : 'justify-between'}`}>
        <NavLink to="/dashboard" className="flex items-center gap-3 overflow-hidden">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#1E3452] to-[#315E91] flex items-center justify-center text-white shrink-0 shadow-sm border border-slate-700">
            <Scale className="w-5 h-5 text-[#C49A52] stroke-[2.2]" />
          </div>
          {!collapsed && (
            <div className="leading-tight">
              <span className="text-lg font-black text-white tracking-tight">NyayaAI</span>
              <p className="text-[10px] text-slate-400 font-medium">Indian Legal Intel</p>
            </div>
          )}
        </NavLink>

        {/* Desktop Collapse Toggle */}
        <button
          type="button"
          onClick={() => setCollapsed(!collapsed)}
          className="hidden lg:flex p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#1E3452] transition-colors"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      {/* Role Pill Banner */}
      {!collapsed && (
        <div className="px-4 py-3 bg-[#0E1B2C] border-b border-[#1E3452]/70 flex items-center justify-between">
          <div className="flex items-center gap-2 overflow-hidden">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
            <span className="text-xs font-semibold text-slate-200 truncate">{displayName}</span>
          </div>
          <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-md bg-[#C49A52]/20 text-[#D8B473] border border-[#C49A52]/30 shrink-0">
            {displayRole}
          </span>
        </div>
      )}

      {/* Navigation List */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        <div>
          {!collapsed && (
            <p className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
              Intelligence Core
            </p>
          )}
          <nav className="space-y-1">
            {mainNavigation.map((item) => (
              <NavLink
                key={item.name}
                to={item.href}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
                    isActive
                      ? 'bg-[#315E91] text-white shadow-xs font-semibold'
                      : 'text-slate-400 hover:text-white hover:bg-[#1E3452]/80'
                  } ${collapsed ? 'justify-center px-2' : ''}`
                }
                title={collapsed ? item.name : undefined}
              >
                <item.icon className="w-4 h-4 shrink-0" />
                {!collapsed && <span className="flex-1 truncate">{item.name}</span>}
                {!collapsed && (item.badge || isPreviewFeature(item.feature)) && (
                  <span className="text-[10px] font-semibold px-1.5 py-0.2 rounded-md bg-[#C49A52]/20 text-[#E0C38C] border border-[#C49A52]/30">
                    {item.badge || 'Preview'}
                  </span>
                )}
              </NavLink>
            ))}
          </nav>
        </div>

        <div>
          {!collapsed && (
            <p className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
              Management & System
            </p>
          )}
          <nav className="space-y-1">
            {adminNavigation.map((item) => (
              <NavLink
                key={item.name}
                to={item.href}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
                    isActive
                      ? 'bg-[#315E91] text-white shadow-xs font-semibold'
                      : 'text-slate-400 hover:text-white hover:bg-[#1E3452]/80'
                  } ${collapsed ? 'justify-center px-2' : ''}`
                }
                title={collapsed ? item.name : undefined}
              >
                <item.icon className="w-4 h-4 shrink-0" />
                {!collapsed && <span className="flex-1 truncate">{item.name}</span>}
                {!collapsed && item.badge && (
                  <span className="text-[10px] font-semibold px-1.5 py-0.2 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                    {item.badge}
                  </span>
                )}
              </NavLink>
            ))}
          </nav>
        </div>
      </div>

      {/* Footer / Exit */}
      <div className="p-3 border-t border-[#1E3452] space-y-1">
        <NavLink
          to="/"
          className={`flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-white hover:bg-[#1E3452] transition-colors ${
            collapsed ? 'justify-center px-2' : ''
          }`}
          title="Back to Landing Page"
        >
          <ExternalLink className="w-4 h-4 shrink-0" />
          {!collapsed && <span>Public Landing</span>}
        </NavLink>

        <button
          type="button"
          onClick={handleLogout}
          className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium text-rose-400 hover:text-rose-300 hover:bg-rose-950/30 transition-colors cursor-pointer text-left ${
            collapsed ? 'justify-center px-2' : ''
          }`}
          title="Sign Out"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          {!collapsed && <span>Sign Out</span>}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Persistent Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 transition-all duration-200 ${
          collapsed ? 'w-20' : 'w-64'
        } sticky top-0 h-screen z-30`}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/60 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Mobile Off-Canvas Drawer */}
      <div
        className={`fixed inset-y-0 left-0 z-50 w-72 transform transition-transform duration-200 ease-in-out lg:hidden ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {sidebarContent}
      </div>
    </>
  );
}
