import React from 'react';
import { Link } from 'react-router-dom';
import { Scale, ArrowLeft, Home } from 'lucide-react';
import Button from '../components/common/Button';

export default function NotFound() {
  return (
    <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center p-6 text-center">
      <div className="max-w-md w-full bg-white p-8 rounded-3xl border border-slate-200/90 shadow-xl space-y-6">
        <div className="w-16 h-16 rounded-2xl bg-slate-100 text-[#14243A] mx-auto flex items-center justify-center">
          <Scale className="w-8 h-8 text-[#C49A52]" />
        </div>

        <div>
          <span className="text-4xl font-black text-[#14243A] font-mono">404</span>
          <h2 className="text-xl font-bold text-[#14243A] mt-2">Jurisdiction Not Found</h2>
          <p className="text-xs text-slate-500 mt-2 leading-relaxed">
            The requested legal resource, docket number, or page does not exist in this court registry.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <Link to="/dashboard" className="w-full sm:w-auto">
            <Button variant="primary" size="sm" icon={Home} className="w-full">
              Go to Dashboard
            </Button>
          </Link>
          <Link to="/" className="w-full sm:w-auto">
            <Button variant="outline" size="sm" icon={ArrowLeft} className="w-full">
              Public Home
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
