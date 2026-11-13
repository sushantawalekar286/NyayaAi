import React, { useState, useEffect } from 'react';
import {
  Scale,
  Server,
  Cpu,
  Database,
  RefreshCw,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Globe,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { fetchSystemHealth } from '../services/api';

export default function HomePage() {
  const [loading, setLoading] = useState(true);
  const [health, setHealth] = useState({
    server: null,
    database: null,
    aiService: null,
    timestamp: null,
  });

  const loadHealthStatus = async () => {
    setLoading(true);
    try {
      const data = await fetchSystemHealth();
      setHealth(data);
    } catch (err) {
      console.error('Failed to load system health:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHealthStatus();
  }, []);

  const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1';

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between selection:bg-amber-500 selection:text-slate-950">
      {/* Top Navigation Bar */}
      <header className="border-b border-slate-800 bg-slate-900/60 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-gradient-to-br from-amber-500 to-amber-600 rounded-xl shadow-lg shadow-amber-500/20 text-slate-950">
              <Scale className="w-6 h-6 stroke-[2.2]" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
                NyayaAI
                <span className="text-xs px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20 font-medium">
                  Phase 1: Foundation
                </span>
              </h1>
              <p className="text-xs text-slate-400">
                AI-Powered Indian Legal Intelligence Platform
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={loadHealthStatus}
              disabled={loading}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors disabled:opacity-50 cursor-pointer shadow-sm"
              title="Refresh connection status"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{loading ? 'Checking...' : 'Refresh Status'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-12 flex-1 w-full">
        {/* Hero Section */}
        <div className="text-center max-w-3xl mx-auto mb-12">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-800/80 border border-slate-700/80 text-xs text-slate-300 mb-4 shadow-sm">
            <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
            <span>Phase 1 Architecture Verification & Integration</span>
          </div>

          <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white mb-4">
            NyayaAI
          </h2>
          <p className="text-lg sm:text-xl text-amber-400/90 font-medium mb-3">
            AI-Powered Indian Legal Intelligence Platform
          </p>
          <p className="text-sm sm:text-base text-slate-400 leading-relaxed max-w-2xl mx-auto">
            A high-performance intelligence suite designed for Indian citizens, law students, and legal practitioners.
            This dashboard validates the three-tier microservice architecture: React Frontend, Node.js API Gateway, and Python FastAPI AI Engine.
          </p>
        </div>

        {/* Status Dashboard Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-10">
          {/* Card 1: Frontend Client */}
          <div className="p-5 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-xl flex flex-col justify-between hover:border-slate-700 transition">
            <div>
              <div className="flex items-center justify-between mb-4">
                <div className="p-2.5 rounded-xl bg-blue-500/10 text-blue-400 border border-blue-500/20">
                  <Globe className="w-5 h-5" />
                </div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  <CheckCircle2 className="w-3 h-3" />
                  Online
                </span>
              </div>
              <h3 className="text-base font-semibold text-white mb-1">Web Frontend</h3>
              <p className="text-xs text-slate-400 mb-3">React 18 + Vite + Tailwind</p>
              <div className="text-xs text-slate-500 space-y-1">
                <div>Port: <span className="text-slate-300 font-mono">5173</span></div>
                <div>Status: <span className="text-emerald-400">Rendering cleanly</span></div>
              </div>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-800 text-[11px] text-slate-400 font-mono truncate">
              URL: http://localhost:5173
            </div>
          </div>

          {/* Card 2: Node.js Express Backend */}
          <div className="p-5 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-xl flex flex-col justify-between hover:border-slate-700 transition">
            <div>
              <div className="flex items-center justify-between mb-4">
                <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  <Server className="w-5 h-5" />
                </div>
                {health.server?.connected ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                    <CheckCircle2 className="w-3 h-3" />
                    Healthy
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-rose-500/10 text-rose-400 border border-rose-500/20">
                    <XCircle className="w-3 h-3" />
                    Offline
                  </span>
                )}
              </div>
              <h3 className="text-base font-semibold text-white mb-1">Main Backend</h3>
              <p className="text-xs text-slate-400 mb-3">Node.js + Express API Gateway</p>
              <div className="text-xs text-slate-500 space-y-1">
                <div>Port: <span className="text-slate-300 font-mono">5000</span></div>
                <div>
                  Status:{' '}
                  <span className={health.server?.connected ? 'text-emerald-400' : 'text-rose-400'}>
                    {health.server?.connected ? 'Connected' : 'Unavailable'}
                  </span>
                </div>
              </div>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-800 text-[11px] text-slate-400 font-mono truncate">
              API: {apiUrl}/health
            </div>
          </div>

          {/* Card 3: MongoDB Database */}
          <div className="p-5 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-xl flex flex-col justify-between hover:border-slate-700 transition">
            <div>
              <div className="flex items-center justify-between mb-4">
                <div className="p-2.5 rounded-xl bg-green-500/10 text-green-400 border border-green-500/20">
                  <Database className="w-5 h-5" />
                </div>
                {health.database?.connected ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                    <CheckCircle2 className="w-3 h-3" />
                    Connected
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-500/10 text-amber-400 border border-amber-500/20">
                    <AlertTriangle className="w-3 h-3" />
                    {health.database?.configured ? 'Disconnected' : 'Unconfigured'}
                  </span>
                )}
              </div>
              <h3 className="text-base font-semibold text-white mb-1">MongoDB Database</h3>
              <p className="text-xs text-slate-400 mb-3">Mongoose ODM</p>
              <div className="text-xs text-slate-500 space-y-1">
                <div>
                  Configured:{' '}
                  <span className="text-slate-300">
                    {health.database?.configured ? 'Yes (URI set)' : 'No (Optional)'}
                  </span>
                </div>
                <div>
                  State:{' '}
                  <span className={health.database?.connected ? 'text-emerald-400' : 'text-amber-400'}>
                    {health.database?.status || 'disconnected'}
                  </span>
                </div>
              </div>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-800 text-[11px] text-slate-400 font-mono truncate">
              {health.database?.message || 'MongoDB status check'}
            </div>
          </div>

          {/* Card 4: Python AI Service */}
          <div className="p-5 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-xl flex flex-col justify-between hover:border-slate-700 transition">
            <div>
              <div className="flex items-center justify-between mb-4">
                <div className="p-2.5 rounded-xl bg-purple-500/10 text-purple-400 border border-purple-500/20">
                  <Cpu className="w-5 h-5" />
                </div>
                {health.aiService?.connected ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                    <CheckCircle2 className="w-3 h-3" />
                    Healthy
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-rose-500/10 text-rose-400 border border-rose-500/20">
                    <XCircle className="w-3 h-3" />
                    Unavailable
                  </span>
                )}
              </div>
              <h3 className="text-base font-semibold text-white mb-1">AI Engine</h3>
              <p className="text-xs text-slate-400 mb-3">Python FastAPI + Uvicorn</p>
              <div className="text-xs text-slate-500 space-y-1">
                <div>Port: <span className="text-slate-300 font-mono">8000</span></div>
                <div>
                  Bridge:{' '}
                  <span className={health.aiService?.connected ? 'text-emerald-400' : 'text-rose-400'}>
                    {health.aiService?.connected ? 'Connected via Node' : 'Node cannot reach AI'}
                  </span>
                </div>
              </div>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-800 text-[11px] text-slate-400 font-mono truncate">
              {health.aiService?.message || 'Python AI Service'}
            </div>
          </div>
        </div>

        {/* Architecture & Telemetry Card */}
        <div className="p-6 rounded-2xl bg-slate-900/60 border border-slate-800 shadow-xl mb-8">
          <div className="flex items-center justify-between mb-4">
            <h4 className="text-sm font-semibold text-white flex items-center gap-2">
              <Terminal className="w-4 h-4 text-amber-400" />
              Real-time Service Diagnostics & Communication Topology
            </h4>
            {health.timestamp && (
              <span className="text-xs text-slate-500 font-mono">
                Last checked: {new Date(health.timestamp).toLocaleTimeString()}
              </span>
            )}
          </div>

          <div className="bg-slate-950 rounded-xl p-4 border border-slate-800/80 font-mono text-xs text-slate-300 space-y-2 overflow-x-auto">
            <div className="text-slate-500 font-sans text-[11px] uppercase tracking-wider mb-2">
              Communication Pipeline:
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded bg-blue-900/40 text-blue-300 border border-blue-700/50">
                React Web (5173)
              </span>
              <span className="text-slate-500">──(Axios HTTP)──▶</span>
              <span className="px-2 py-0.5 rounded bg-emerald-900/40 text-emerald-300 border border-emerald-700/50">
                Node Express (5000)
              </span>
              <span className="text-slate-500">──(Internal HTTP + Secret)──▶</span>
              <span className="px-2 py-0.5 rounded bg-purple-900/40 text-purple-300 border border-purple-700/50">
                FastAPI AI (8000)
              </span>
            </div>

            <div className="pt-2 text-slate-400 text-[11px] space-y-1">
              <div>
                • <span className="text-slate-300">Node API:</span> {health.server?.message || 'Checking status...'}
              </div>
              <div>
                • <span className="text-slate-300">Database:</span> {health.database?.message || 'Checking status...'}
              </div>
              <div>
                • <span className="text-slate-300">AI Engine:</span> {health.aiService?.message || 'Checking status...'}
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-800/80 bg-slate-900/30 py-6 text-center text-xs text-slate-500">
        <p>NyayaAI &copy; {new Date().getFullYear()} &bull; Indian Legal Intelligence Platform &bull; Phase 1 Foundation</p>
      </footer>
    </div>
  );
}
