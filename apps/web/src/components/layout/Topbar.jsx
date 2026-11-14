import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  Menu,
  Search,
  Bell,
  Globe,
  User,
  Shield,
  LogOut,
  ChevronDown,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../../features/auth/useAuth';

export default function Topbar({ onMenuClick }) {
  const { user, logout } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState('English');
  const navigate = useNavigate();

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    navigate(`/chat?q=${encodeURIComponent(searchQuery.trim())}`);
    setSearchQuery('');
  };

  const handleLogout = async () => {
    setProfileDropdownOpen(false);
    await logout();
    navigate('/login', { replace: true });
  };

  const notifications = [
    { id: 1, title: 'Session Verified & RBAC Guard Active', time: 'Just now', unread: true },
    { id: 2, title: 'BNS vs IPC Comparative Mapping Ready', time: '1h ago', unread: false },
    { id: 3, title: 'Security: 256-bit Token Rotation Enabled', time: 'System', unread: false },
  ];

  const getInitials = (name) => {
    if (!name) return 'NY';
    return name
      .split(' ')
      .map((n) => n[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();
  };

  const displayName = user?.fullName || 'Legal Scholar';
  const displayRole = user?.role || 'Citizen';
  const displayEmail = user?.email || 'user@nyaya-ai.in';

  return (
    <header className="sticky top-0 z-20 h-16 bg-white border-b border-slate-200/90 px-4 sm:px-6 flex items-center justify-between gap-4">
      {/* Left: Mobile Toggle & Global AI Query */}
      <div className="flex items-center gap-3 flex-1 max-w-xl">
        <button
          type="button"
          onClick={onMenuClick}
          className="lg:hidden p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors"
          aria-label="Open sidebar"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Global Prompt Bar */}
        <form onSubmit={handleSearchSubmit} className="relative w-full hidden sm:block">
          <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
            <Sparkles className="w-4 h-4 text-[#C49A52]" />
          </div>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search BNS sections, Supreme Court citations, or ask legal query..."
            className="w-full pl-10 pr-4 py-2 text-xs rounded-xl bg-slate-50 border border-slate-200 text-slate-800 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#315E91]/20 focus:border-[#315E91] transition-all"
          />
          <kbd className="hidden md:inline-block absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-500 border border-slate-300">
            Enter
          </kbd>
        </form>
      </div>

      {/* Right Actions: Language, Notifications, User Menu */}
      <div className="flex items-center gap-2 sm:gap-3">
        {/* Language Selector */}
        <div className="relative hidden md:block">
          <button
            type="button"
            onClick={() => setSelectedLanguage(selectedLanguage === 'English' ? 'हिन्दी (Hindi)' : 'English')}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-slate-200/70 transition-colors cursor-pointer"
            title="Toggle Language"
          >
            <Globe className="w-3.5 h-3.5 text-[#315E91]" />
            <span>{selectedLanguage}</span>
          </button>
        </div>

        {/* Notifications Dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setNotificationsOpen(!notificationsOpen)}
            className="relative p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
            aria-label="View notifications"
          >
            <Bell className="w-4 h-4" />
            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#C49A52] ring-2 ring-white" />
          </button>

          {notificationsOpen && (
            <div className="absolute right-0 mt-2 w-80 bg-white rounded-2xl shadow-xl border border-slate-200 p-2 z-50 animate-in fade-in zoom-in-95">
              <div className="px-3 py-2 border-b border-slate-100 flex items-center justify-between">
                <span className="text-xs font-bold text-[#14243A]">System Notifications</span>
                <span className="text-[10px] font-semibold text-[#315E91] cursor-pointer hover:underline">
                  Mark all read
                </span>
              </div>
              <div className="divide-y divide-slate-50 max-h-64 overflow-y-auto">
                {notifications.map((n) => (
                  <div key={n.id} className="p-2.5 hover:bg-slate-50 rounded-xl transition-colors cursor-pointer">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-medium text-slate-800 leading-tight">{n.title}</p>
                      {n.unread && <span className="w-1.5 h-1.5 rounded-full bg-[#315E91] shrink-0 mt-1" />}
                    </div>
                    <span className="text-[10px] text-slate-400 mt-1 block">{n.time}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* User Profile Pill Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setProfileDropdownOpen(!profileDropdownOpen)}
            className="flex items-center gap-2.5 p-1 pl-1.5 rounded-full hover:bg-slate-100 transition-colors border border-slate-200/80 cursor-pointer"
          >
            <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-[#14243A] to-[#315E91] text-white flex items-center justify-center text-xs font-bold shrink-0">
              {getInitials(displayName)}
            </div>
            <div className="hidden sm:block text-left text-xs leading-none pr-1">
              <div className="font-semibold text-slate-800">{displayName}</div>
              <div className="text-[10px] text-[#C49A52] font-medium">{displayRole}</div>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 hidden sm:block mr-1" />
          </button>

          {profileDropdownOpen && (
            <div className="absolute right-0 mt-2 w-60 bg-white rounded-2xl shadow-xl border border-slate-200 p-2 z-50">
              <div className="px-3 py-2.5 border-b border-slate-100">
                <p className="text-xs font-bold text-slate-900">{displayName}</p>
                <p className="text-[11px] text-slate-500 truncate font-mono">{displayEmail}</p>
                <div className="mt-1 flex items-center gap-1.5">
                  <span className="text-[10px] px-2 py-0.5 rounded bg-[#C49A52]/15 text-[#8F6A28] font-semibold">
                    {displayRole}
                  </span>
                  {user?.enrollmentNumber && (
                    <span className="text-[10px] text-slate-400 font-mono">
                      {user.enrollmentNumber}
                    </span>
                  )}
                </div>
              </div>
              <div className="py-1">
                <Link
                  to="/profile"
                  onClick={() => setProfileDropdownOpen(false)}
                  className="flex items-center gap-2 px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 hover:text-[#315E91] rounded-lg transition-colors"
                >
                  <User className="w-3.5 h-3.5" />
                  <span>My Profile & Settings</span>
                </Link>
                {user?.role === 'Admin' && (
                  <Link
                    to="/admin"
                    onClick={() => setProfileDropdownOpen(false)}
                    className="flex items-center gap-2 px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 hover:text-[#315E91] rounded-lg transition-colors"
                  >
                    <Shield className="w-3.5 h-3.5" />
                    <span>Admin Console & Users</span>
                  </Link>
                )}
              </div>
              <div className="pt-1 border-t border-slate-100">
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer text-left"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
