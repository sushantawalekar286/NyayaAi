import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Mail, Lock, ArrowRight, ShieldCheck, Sparkles } from 'lucide-react';
import Button from '../../components/common/Button';
import Input from '../../components/common/Input';

export default function Login() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);

  const validate = () => {
    const errs = {};
    if (!email.trim()) {
      errs.email = 'Email address is required';
    } else if (!/\S+@\S+\.\S+/.test(email)) {
      errs.email = 'Please enter a valid email address';
    }
    if (!password) {
      errs.password = 'Password is required';
    } else if (password.length < 6) {
      errs.password = 'Password must be at least 6 characters';
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!validate()) return;

    setLoading(true);
    setTimeout(() => {
      setLoading(false);
      navigate('/dashboard');
    }, 600);
  };

  const handleQuickDemo = (role) => {
    if (role === 'Lawyer') {
      setEmail('r.sharma@delhibar.org.in');
      setPassword('Advocate@2024');
    } else if (role === 'Student') {
      setEmail('ananya.m@nludelhi.ac.in');
      setPassword('LawStudent@2024');
    } else {
      setEmail('kavita.s@gmail.com');
      setPassword('Citizen@2024');
    }
    setErrors({});
  };

  return (
    <div className="bg-white p-8 rounded-3xl border border-slate-200/90 shadow-xl shadow-slate-200/40">
      <div className="mb-6">
        <h2 className="text-2xl font-black text-[#14243A] tracking-tight">Welcome Back</h2>
        <p className="text-xs text-slate-500 mt-1">
          Sign in to access your Indian legal intelligence workspace
        </p>
      </div>

      {/* Quick Demo Pre-fill Pills */}
      <div className="mb-6 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#14243A] mb-2">
          <Sparkles className="w-3.5 h-3.5 text-[#C49A52]" />
          <span>Quick Demo Auto-fill:</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => handleQuickDemo('Lawyer')}
            className="text-[11px] px-2.5 py-1 rounded-md bg-white border border-slate-200 text-slate-700 hover:border-[#315E91] hover:text-[#315E91] font-medium transition-colors cursor-pointer"
          >
            Advocate
          </button>
          <button
            type="button"
            onClick={() => handleQuickDemo('Student')}
            className="text-[11px] px-2.5 py-1 rounded-md bg-white border border-slate-200 text-slate-700 hover:border-[#315E91] hover:text-[#315E91] font-medium transition-colors cursor-pointer"
          >
            Law Student
          </button>
          <button
            type="button"
            onClick={() => handleQuickDemo('Citizen')}
            className="text-[11px] px-2.5 py-1 rounded-md bg-white border border-slate-200 text-slate-700 hover:border-[#315E91] hover:text-[#315E91] font-medium transition-colors cursor-pointer"
          >
            Citizen
          </button>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="Email Address"
          id="email"
          type="email"
          placeholder="name@barassociation.in"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={errors.email}
          icon={Mail}
          required
        />

        <div>
          <Input
            label="Password"
            id="password"
            type="password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={errors.password}
            icon={Lock}
            required
          />
        </div>

        <div className="flex items-center justify-between text-xs pt-1">
          <label className="flex items-center gap-2 cursor-pointer select-none text-slate-600">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="w-4 h-4 rounded text-[#315E91] focus:ring-[#315E91] border-slate-300"
            />
            <span>Remember me for 30 days</span>
          </label>

          <Link
            to="/forgot-password"
            className="font-semibold text-[#315E91] hover:underline"
          >
            Forgot password?
          </Link>
        </div>

        <Button
          type="submit"
          variant="primary"
          className="w-full mt-2"
          loading={loading}
          icon={ArrowRight}
          iconPosition="right"
        >
          Sign In to Workspace
        </Button>
      </form>

      <div className="mt-6 pt-5 border-t border-slate-100 text-center text-xs text-slate-500">
        Don't have an account?{' '}
        <Link to="/register" className="font-bold text-[#315E91] hover:underline">
          Create an account
        </Link>
      </div>

      <div className="mt-4 flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
        <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
        <span>256-bit SSL encrypted &bull; Bar Council compliant</span>
      </div>
    </div>
  );
}
