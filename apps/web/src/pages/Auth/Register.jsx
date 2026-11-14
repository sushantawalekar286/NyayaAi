import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { User, Mail, Lock, ArrowRight, ShieldCheck, AlertCircle } from 'lucide-react';
import Button from '../../components/common/Button';
import Input from '../../components/common/Input';
import Select from '../../components/common/Select';
import { useAuth } from '../../features/auth/useAuth';

export default function Register() {
  const navigate = useNavigate();
  const { register } = useAuth();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('Lawyer');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [loading, setLoading] = useState(false);

  const validate = () => {
    const errs = {};
    if (!fullName.trim()) errs.fullName = 'Full name is required';
    if (!email.trim()) {
      errs.email = 'Email address is required';
    } else if (!/\S+@\S+\.\S+/.test(email)) {
      errs.email = 'Please enter a valid email address';
    }
    if (!password) {
      errs.password = 'Password is required';
    } else if (password.length < 8) {
      errs.password = 'Password must be at least 8 characters';
    } else if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
      errs.password = 'Must contain at least 1 uppercase, 1 lowercase letter, and 1 number';
    }
    if (password !== confirmPassword) {
      errs.confirmPassword = 'Passwords do not match';
    }
    if (!acceptTerms) {
      errs.acceptTerms = 'You must accept the terms of service and legal disclaimer';
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setServerError('');
    if (!validate()) return;

    try {
      setLoading(true);
      await register({
        fullName,
        email,
        role,
        password,
        confirmPassword,
        acceptTerms,
      });
      navigate('/dashboard', { replace: true });
    } catch (err) {
      const msg = err.response?.data?.error?.message || err.message || 'Registration failed. Please check your details.';
      setServerError(msg);
    } finally {
      setLoading(false);
    }
  };

  const roleOptions = [
    { value: 'Citizen', label: 'Citizen / Litigant (Public Rights & FIR Guidance)' },
    { value: 'Law Student', label: 'Law Student / Academic Scholar (LL.B / LL.M / Judiciary Prep)' },
    { value: 'Lawyer', label: 'Enrolled Advocate / Legal Practitioner / Law Firm' },
  ];

  return (
    <div className="bg-white p-8 rounded-3xl border border-slate-200/90 shadow-xl shadow-slate-200/40">
      <div className="mb-6">
        <h2 className="text-2xl font-black text-[#14243A] tracking-tight">Create Account</h2>
        <p className="text-xs text-slate-500 mt-1">
          Join NyayaAI to access Indian statutory cross-mapping & precedent discovery
        </p>
      </div>

      {serverError && (
        <div className="mb-5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{serverError}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3.5">
        <Input
          label="Full Name"
          id="fullName"
          placeholder="e.g., Adv. Ananya Deshmukh"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          error={errors.fullName}
          icon={User}
          required
        />

        <Input
          label="Email Address"
          id="email"
          type="email"
          placeholder="ananya@delhibar.org"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={errors.email}
          icon={Mail}
          required
        />

        <Select
          label="Primary User Role"
          id="role"
          value={role}
          onChange={(e) => setRole(e.target.value)}
          options={roleOptions}
          helper="Tailors your dashboard default features and reference templates"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            label="Password"
            id="password"
            type="password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={errors.password}
            icon={Lock}
            helper="Min 8 chars, 1 uppercase, 1 lowercase, 1 number"
            required
          />

          <Input
            label="Confirm Password"
            id="confirmPassword"
            type="password"
            placeholder="••••••••"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            error={errors.confirmPassword}
            icon={Lock}
            required
          />
        </div>

        <div className="pt-1">
          <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={acceptTerms}
              onChange={(e) => setAcceptTerms(e.target.checked)}
              className="w-4 h-4 rounded text-[#315E91] focus:ring-[#315E91] border-slate-300 mt-0.5"
            />
            <span>
              I accept the <span className="font-semibold text-[#315E91]">Terms of Use</span> and understand that NyayaAI provides AI research assistance, not certified advocate representation.
            </span>
          </label>
          {errors.acceptTerms && (
            <p className="mt-1 text-xs text-rose-600 font-medium">{errors.acceptTerms}</p>
          )}
        </div>

        <Button
          type="submit"
          variant="primary"
          className="w-full mt-2"
          loading={loading}
          icon={ArrowRight}
          iconPosition="right"
        >
          Create My Account
        </Button>
      </form>

      <div className="mt-6 pt-5 border-t border-slate-100 text-center text-xs text-slate-500">
        Already registered?{' '}
        <Link to="/login" className="font-bold text-[#315E91] hover:underline">
          Sign In
        </Link>
      </div>

      <div className="mt-4 flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
        <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
        <span>256-bit SSL encrypted &bull; Bar Council compliant</span>
      </div>
    </div>
  );
}
