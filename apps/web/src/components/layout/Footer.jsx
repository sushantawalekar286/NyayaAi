import React from 'react';
import { Link } from 'react-router-dom';
import { Scale, ShieldCheck, Heart, ExternalLink } from 'lucide-react';

export default function Footer() {
  return (
    <footer className="bg-[#14243A] text-slate-300 border-t border-[#1E3452]">
      {/* Upper Footer */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-8 lg:gap-12">
          {/* Brand Info */}
          <div className="lg:col-span-2">
            <Link to="/" className="flex items-center gap-2.5 mb-4 group">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#1E3452] to-[#315E91] flex items-center justify-center text-white shadow-md">
                <Scale className="w-5 h-5 text-[#C49A52] stroke-[2.2]" />
              </div>
              <span className="text-xl font-bold text-white tracking-tight">NyayaAI</span>
            </Link>
            <p className="text-sm text-slate-400 leading-relaxed mb-6 max-w-sm">
              AI-Powered Indian Legal Intelligence Platform democratizing legal knowledge for citizens, empowering law students, and augmenting legal practitioners.
            </p>
            <div className="flex items-center gap-2 text-xs text-slate-400 bg-[#1E3452]/60 p-3 rounded-xl border border-slate-700 max-w-sm">
              <ShieldCheck className="w-4 h-4 text-[#C49A52] shrink-0" />
              <span>Dedicated to Responsible & Source-Backed Legal AI.</span>
            </div>
          </div>

          {/* Column 1: Core Modules */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#C49A52] mb-4">
              Intelligence Modules
            </h4>
            <ul className="space-y-2.5 text-sm text-slate-400">
              <li><Link to="/chat" className="hover:text-white transition-colors">AI Legal Assistant</Link></li>
              <li><Link to="/research" className="hover:text-white transition-colors">Case Research</Link></li>
              <li><Link to="/documents" className="hover:text-white transition-colors">Document Analysis</Link></li>
              <li><Link to="/drafting" className="hover:text-white transition-colors">Legal Drafting</Link></li>
              <li><Link to="/cases" className="hover:text-white transition-colors">Case Workspace</Link></li>
              <li><Link to="/courtroom" className="hover:text-white transition-colors">Virtual Courtroom</Link></li>
            </ul>
          </div>

          {/* Column 2: Public & Education */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#C49A52] mb-4">
              Portals & Learning
            </h4>
            <ul className="space-y-2.5 text-sm text-slate-400">
              <li><Link to="/citizen-help" className="hover:text-white transition-colors">Citizen Legal Help</Link></li>
              <li><Link to="/voice" className="hover:text-white transition-colors">Multilingual Voice AI</Link></li>
              <li><Link to="/academy" className="hover:text-white transition-colors">Law Student Academy</Link></li>
              <li><a href="https://main.sci.gov.in" target="_blank" rel="noreferrer" className="hover:text-white transition-colors inline-flex items-center gap-1">Supreme Court Portal <ExternalLink className="w-3 h-3 text-slate-500" /></a></li>
              <li><a href="https://nalsa.gov.in" target="_blank" rel="noreferrer" className="hover:text-white transition-colors inline-flex items-center gap-1">NALSA Legal Aid <ExternalLink className="w-3 h-3 text-slate-500" /></a></li>
            </ul>
          </div>

          {/* Column 3: Platform & Trust */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#C49A52] mb-4">
              Platform & Legal
            </h4>
            <ul className="space-y-2.5 text-sm text-slate-400">
              <li><Link to="/login" className="hover:text-white transition-colors">Advocate Sign In</Link></li>
              <li><Link to="/register" className="hover:text-white transition-colors">Join as Law Student</Link></li>
              <li><Link to="/admin" className="hover:text-white transition-colors">System Telemetry</Link></li>
              <li><span className="text-slate-500 cursor-not-allowed">Terms of Service</span></li>
              <li><span className="text-slate-500 cursor-not-allowed">Privacy Policy</span></li>
            </ul>
          </div>
        </div>
      </div>

      {/* Mandatory Legal Disclaimer Banner */}
      <div className="bg-[#0B1521] py-4 px-4 sm:px-6 lg:px-8 border-t border-slate-800 text-[11px] text-slate-400 text-center leading-relaxed">
        <p className="max-w-4xl mx-auto">
          <strong className="text-slate-300">Statutory Notice:</strong> NyayaAI is an artificial intelligence research and information tool designed for academic, educational, and professional workflow support. It does not provide certified legal counsel, nor does it establish an advocate-client relationship. For binding legal advice or formal litigation representation, please consult an enrolled Advocate under the Advocates Act, 1961.
        </p>
      </div>

      {/* Bottom Bar */}
      <div className="bg-[#080F18] py-4 px-4 sm:px-6 lg:px-8 border-t border-slate-900 text-xs text-slate-500 flex flex-col sm:flex-row items-center justify-between gap-3">
        <p>&copy; {new Date().getFullYear()} NyayaAI India &bull; Built with pride for Indian Legal System</p>
        <div className="flex items-center gap-4 text-slate-400">
          <span>Bharatiya Nyaya Sanhita (BNS) Compliant</span>
          <span>&bull;</span>
          <span>v0.2.0 Phase 2</span>
        </div>
      </div>
    </footer>
  );
}
