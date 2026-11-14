import React, { useState, useEffect } from 'react';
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
  Globe,
} from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import Button from '../../components/common/Button';
import Card, { CardHeader, CardTitle, CardBody } from '../../components/common/Card';
import Badge from '../../components/common/Badge';
import { MOCK_ADMIN_USERS } from '../../data/mockData';
import { fetchSystemHealth } from '../../services/api';

export default function AdminPage() {
  const [users, setUsers] = useState(MOCK_ADMIN_USERS);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('All');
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

  useEffect(() => {
    loadHealthStatus();
  }, []);

  const filteredUsers = users.filter((u) => {
    const matchesSearch =
      u.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.email.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesRole = roleFilter === 'All' || u.role === roleFilter;
    return matchesSearch && matchesRole;
  });

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <PageHeader
        title="System Administration & Telemetry"
        subtitle="Live multi-service diagnostics, user management, and API gateway health monitoring."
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

      {/* Phase 1 Live Architecture Health Telemetry */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#C49A52]" />
            <h3 className="text-sm font-bold text-[#14243A]">Phase 1 Architecture Status</h3>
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
                <span className="text-xs font-bold text-[#14243A]">MongoDB (Mongoose)</span>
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
            <div className="flex items-center gap-2">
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
                <option value="Lawyer">Lawyers</option>
                <option value="Law Student">Law Students</option>
                <option value="Citizen">Citizens</option>
              </select>
            </div>
          }
        >
          <CardTitle subtitle="Registered accounts across all three user archetypes">
            Registered Platform Users
          </CardTitle>
        </CardHeader>

        <CardBody className="p-0 overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
                <th className="py-3 px-4">User Details</th>
                <th className="py-3 px-4">Role Archetype</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Last Activity</th>
                <th className="py-3 px-4 text-right">Queries Run</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredUsers.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-3.5 px-4">
                    <div className="font-bold text-[#14243A]">{u.name}</div>
                    <div className="text-[11px] text-slate-400">{u.email}</div>
                  </td>
                  <td className="py-3.5 px-4">
                    <Badge variant="primary" size="sm">
                      {u.role}
                    </Badge>
                  </td>
                  <td className="py-3.5 px-4">
                    <Badge
                      variant={
                        u.status === 'Active'
                          ? 'success'
                          : u.status === 'Pending'
                          ? 'warning'
                          : 'danger'
                      }
                      size="sm"
                    >
                      {u.status}
                    </Badge>
                  </td>
                  <td className="py-3.5 px-4 text-slate-500">{u.lastActive}</td>
                  <td className="py-3.5 px-4 text-right font-mono font-semibold text-slate-800">
                    {u.queriesCount}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardBody>
      </Card>
    </div>
  );
}
