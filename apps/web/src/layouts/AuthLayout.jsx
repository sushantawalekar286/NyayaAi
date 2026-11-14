import React from 'react';
import { Outlet, Link, Navigate } from 'react-router-dom';
import { Scale, ShieldCheck, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../features/auth/useAuth';

export default function AuthLayout() {
  const { isAuthenticated, loading } = useAuth();

  // If already authenticated, redirect to workspace dashboard
  if (!loading && isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <div className="min-h-screen flex bg-[#F7F8FA] text-slate-800">
      {/* Left Column: Brand Showcase (Hidden on Mobile) */}
      <div className="hidden lg:flex lg:w-1/2 bg-[#14243A] text-white p-12 flex-col justify-between relative overflow-hidden">
        {/* Subtle background ornamentation */}
        <div className="absolute -right-20 -bottom-20 w-96 h-96 rounded-full bg-[#315E91]/20 blur-3xl pointer-events-none" />
        <div className="absolute -left-20 -top-20 w-80 h-80 rounded-full bg-[#C49A52]/10 blur-3xl pointer-events-none" />

        {/* Top Header */}
        <div>
          <Link to="/" className="inline-flex items-center gap-3 group">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#1E3452] to-[#315E91] flex items-center justify-center text-white shadow-md border border-slate-700">
              <Scale className="w-5 h-5 text-[#C49A52] stroke-[2.2]" />
            </div>
            <div>
              <span className="text-xl font-bold tracking-tight text-white">NyayaAI</span>
              <p className="text-[10px] text-slate-400 font-medium">Indian Legal Intelligence</p>
            </div>
          </Link>
        </div>

        {/* Center Quote & Value Props */}
        <div className="max-w-md my-auto py-12">
          <span className="text-xs uppercase font-mono tracking-widest text-[#C49A52] font-semibold block mb-3">
            यतो धर्मस्ततो जयः &bull; Where there is righteousness, there is victory
          </span>
          <h2 className="text-3xl font-extrabold tracking-tight text-white leading-tight mb-6">
            Empowering the Indian Legal Ecosystem with Precision AI
          </h2>

          <div className="space-y-4 text-sm text-slate-300">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-[#C49A52] shrink-0 mt-0.5" />
              <span>Comprehensive cross-mapping of Bharatiya Nyaya Sanhita (BNS) & IPC 1860.</span>
            </div>
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-[#C49A52] shrink-0 mt-0.5" />
              <span>Full-text precedent discovery covering 2.5M+ Supreme Court & High Court judgments.</span>
            </div>
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-[#C49A52] shrink-0 mt-0.5" />
              <span>Tailored workflows for Indian Citizens, Law Students, and Enrolled Advocates.</span>
            </div>
          </div>
        </div>

        {/* Bottom Assurance */}
        <div className="pt-6 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#C49A52]" />
            <span>Strict privacy: Client data is never used for public model training.</span>
          </div>
        </div>
      </div>

      {/* Right Column: Form Container */}
      <div className="w-full lg:w-1/2 flex items-center justify-center p-6 sm:p-12 overflow-y-auto">
        <div className="w-full max-w-md">
          {/* Mobile brand link */}
          <div className="lg:hidden mb-8 text-center">
            <Link to="/" className="inline-flex items-center gap-2">
              <div className="w-9 h-9 rounded-xl bg-[#14243A] flex items-center justify-center text-white">
                <Scale className="w-5 h-5 text-[#C49A52]" />
              </div>
              <span className="text-xl font-bold text-[#14243A]">NyayaAI</span>
            </Link>
          </div>

          <Outlet />
        </div>
      </div>
    </div>
  );
}
