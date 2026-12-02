import React, { useState, useEffect, useCallback } from 'react';
import {
  Users,
  Shield,
  Activity,
  Server,
  Cpu,
  Database,
  RefreshCw,
  Search,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Lock,
  UserCheck,
  UserX,
  AlertCircle,
} from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import Button from '../../components/common/Button';
import Card, { CardHeader, CardTitle, CardBody } from '../../components/common/Card';
import Badge from '../../components/common/Badge';
import { fetchSystemHealth } from '../../services/api';
import authService from '../../features/auth/authService';
import { useAuth } from '../../features/auth/useAuth';
import KnowledgeBasePanel from './KnowledgeBasePanel';

export default function AdminPage() {
  const { user: currentAdmin } = useAuth();
  const [users, setUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');

  const [healthLoading, setHealthLoading] = useState(false);
  const [health, setHealth] = useState({
    server: null,
    database: null,
    aiService: null,
    timestamp: null,
  });

  const loadHealthStatus = async () => {
    setHealthLoading(true);
    try {
      const data = await fetchSystemHealth();
      setHealth(data);
    } catch (err) {
      console.error('Failed to load system health:', err);
    } finally {
      setHealthLoading(false);
    }
  };

  const loadUsers = useCallback(async () => {
    setUsersLoading(true);
    setActionError('');
    try {
      const params = {};
      if (searchQuery.trim()) params.search = searchQuery.trim();
      if (roleFilter !== 'All') params.role = roleFilter;
      if (statusFilter !== 'All') params.status = statusFilter;

      const res = await authService.adminListUsers(params);
      if (res?.data?.users) {
        setUsers(res.data.users);
      }
    } catch (err) {
      console.error('Failed to fetch admin users:', err);
      setActionError(err.response?.data?.error?.message || 'Failed to fetch registered users.');
    } finally {
      setUsersLoading(false);
    }
  }, [searchQuery, roleFilter, statusFilter]);

  useEffect(() => {
    loadHealthStatus();
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const handleToggleStatus = async (user) => {
    setActionError('');
    setActionSuccess('');

    if (user.id === currentAdmin?.id && user.isActive) {
      setActionError('Self-Lockout Protection: You cannot deactivate your own administrator account.');
      return;
    }

    try {
      const newStatus = !user.isActive;
      await authService.adminUpdateUserStatus(user.id, newStatus);
      setActionSuccess(`User ${user.email} has been ${newStatus ? 'activated' : 'deactivated'}.`);
      loadUsers();
      setTimeout(() => setActionSuccess(''), 3000);
    } catch (err) {
      setActionError(err.response?.data?.error?.message || 'Failed to update user status.');
    }
  };

  const handleChangeRole = async (user, newRole) => {
    if (newRole === user.role) return;
    setActionError('');
    setActionSuccess('');

    try {
      await authService.adminUpdateUserRole(user.id, newRole);
      setActionSuccess(`User ${user.email} role updated to '${newRole}'.`);
      loadUsers();
      setTimeout(() => setActionSuccess(''), 3000);
    } catch (err) {
      setActionError(err.response?.data?.error?.message || 'Failed to update user role.');
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <PageHeader
        title="System Administration & Telemetry"
        subtitle="Live multi-service diagnostics, MongoDB user management, and RBAC authorization control."
        breadcrumbs={[{ label: 'System Admin' }]}
        badge={<Badge variant="primary" size="sm">Admin Console</Badge>}
        actions={
          <Button
            variant="outline"
            size="sm"
            icon={RefreshCw}
            loading={healthLoading}
            onClick={loadHealthStatus}
          >
            Poll System Health
          </Button>
        }
      />

      {/* Notifications Banner */}
      {actionSuccess && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{actionSuccess}</span>
        </div>
      )}

      {actionError && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Live Architecture Health Telemetry */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#C49A52]" />
            <h3 className="text-sm font-bold text-[#14243A]">Live Architecture Status</h3>
          </div>
          {health.timestamp && (
            <span className="text-xs text-slate-400 font-mono">
              Last probed: {new Date(health.timestamp).toLocaleTimeString()}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Node.js Express Gateway */}
          <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Server className="w-4 h-4 text-[#315E91]" />
                <span className="text-xs font-bold text-[#14243A]">Node Express Gateway</span>
              </div>
              <Badge variant={health.server?.connected ? 'success' : 'danger'} size="sm">
                {health.server?.connected ? '200 Healthy' : 'Offline'}
              </Badge>
            </div>
            <p className="text-[11px] text-slate-500 font-mono">Port 5000 &bull; GET /api/v1/health</p>
            <div className="text-[11px] text-slate-600 bg-slate-50 p-2 rounded border border-slate-100">
              {health.server?.message || 'Probing Node server...'}
            </div>
          </div>

          {/* MongoDB Connection */}
          <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-emerald-600" />
                <span className="text-xs font-bold text-[#14243A]">MongoDB (Database: nyaya_ai)</span>
              </div>
              <Badge
                variant={health.database?.connected ? 'success' : health.database?.configured ? 'warning' : 'default'}
                size="sm"
              >
                {health.database?.connected ? 'Connected' : health.database?.configured ? 'Disconnected' : 'Unconfigured'}
              </Badge>
            </div>
            <p className="text-[11px] text-slate-500 font-mono">GET /api/v1/health/database</p>
            <div className="text-[11px] text-slate-600 bg-slate-50 p-2 rounded border border-slate-100 truncate">
              {health.database?.message || 'Probing database status...'}
            </div>
          </div>

          {/* Python FastAPI Service */}
          <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-purple-600" />
                <span className="text-xs font-bold text-[#14243A]">FastAPI AI Engine</span>
              </div>
              <Badge variant={health.aiService?.connected ? 'success' : 'danger'} size="sm">
                {health.aiService?.connected ? 'Bridge Online' : 'Unavailable'}
              </Badge>
            </div>
            <p className="text-[11px] text-slate-500 font-mono">Port 8000 &bull; Secret Authenticated</p>
            <div className="text-[11px] text-slate-600 bg-slate-50 p-2 rounded border border-slate-100 truncate">
              {health.aiService?.message || 'Probing Python microservice...'}
            </div>
          </div>
        </div>
      </div>

      {/* Users Management Table */}
      <Card>
        <CardHeader
          action={
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Filter users..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white"
                />
              </div>

              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="text-xs rounded-lg border border-slate-200 bg-white p-1.5"
              >
                <option value="All">All Roles</option>
                <option value="Citizen">Citizen</option>
                <option value="Law Student">Law Student</option>
                <option value="Lawyer">Lawyer</option>
                <option value="Admin">Admin</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="text-xs rounded-lg border border-slate-200 bg-white p-1.5"
              >
                <option value="All">All Statuses</option>
                <option value="active">Active Only</option>
                <option value="inactive">Suspended Only</option>
              </select>

              <Button
                variant="outline"
                size="sm"
                icon={RefreshCw}
                loading={usersLoading}
                onClick={loadUsers}
              >
                Refresh
              </Button>
            </div>
          }
        >
          <CardTitle subtitle="Real-time MongoDB users collection (/api/v1/admin/users)">
            Registered Platform Accounts ({users.length})
          </CardTitle>
        </CardHeader>

        <CardBody className="p-0 overflow-x-auto">
          {usersLoading && users.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Loading users from MongoDB...
            </div>
          ) : users.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No registered users matched the filter criteria.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
                  <th className="py-3 px-4">User Details</th>
                  <th className="py-3 px-4">Role Archetype</th>
                  <th className="py-3 px-4">Account Status</th>
                  <th className="py-3 px-4">Enrolment / Affiliation</th>
                  <th className="py-3 px-4">Registered Date</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => {
                  const isCurrent = u.id === currentAdmin?.id;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-[#14243A] flex items-center gap-1.5">
                          <span>{u.fullName}</span>
                          {isCurrent && (
                            <span className="px-1.5 py-0.5 text-[9px] bg-blue-100 text-blue-800 rounded font-semibold">
                              You
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono">{u.email}</div>
                      </td>
                      <td className="py-3.5 px-4">
                        <select
                          value={u.role}
                          onChange={(e) => handleChangeRole(u, e.target.value)}
                          className="text-xs p-1 rounded border border-slate-200 bg-white font-medium text-slate-700"
                        >
                          <option value="Citizen">Citizen</option>
                          <option value="Law Student">Law Student</option>
                          <option value="Lawyer">Lawyer</option>
                          <option value="Admin">Admin</option>
                        </select>
                      </td>
                      <td className="py-3.5 px-4">
                        <Badge variant={u.isActive ? 'success' : 'danger'} size="sm">
                          {u.isActive ? 'Active' : 'Suspended'}
                        </Badge>
                      </td>
                      <td className="py-3.5 px-4 text-slate-500 font-mono text-[11px]">
                        {u.enrollmentNumber || u.institutionName || '—'}
                      </td>
                      <td className="py-3.5 px-4 text-slate-500 text-[11px]">
                        {u.createdAt ? new Date(u.createdAt).toLocaleDateString() : '—'}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <Button
                          variant={u.isActive ? 'outline' : 'primary'}
                          size="sm"
                          icon={u.isActive ? UserX : UserCheck}
                          onClick={() => handleToggleStatus(u)}
                          disabled={isCurrent && u.isActive}
                          title={isCurrent ? 'Cannot deactivate your own account' : ''}
                        >
                          {u.isActive ? 'Suspend' : 'Activate'}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </CardBody>
      </Card>

      {/* Admin Legal Knowledge Base Management */}
      <KnowledgeBasePanel />
    </div>
  );
}
