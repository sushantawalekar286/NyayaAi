import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail, ArrowLeft, CheckCircle2, AlertCircle } from 'lucide-react';
import Button from '../../components/common/Button';
import Input from '../../components/common/Input';
import authService from '../../features/auth/authService';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [devInfo, setDevInfo] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email.trim() || !/\S+@\S+\.\S+/.test(email)) {
      setError('Please provide a valid registered email address');
      return;
    }
    setError('');

    try {
      setLoading(true);
      const res = await authService.forgotPassword(email);
      setSubmitted(true);
      if (res?._devOnly) {
        setDevInfo(res._devOnly);
      }
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message || 'Failed to dispatch recovery request');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white p-8 rounded-3xl border border-slate-200/90 shadow-xl shadow-slate-200/40">
      <div className="mb-6">
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-[#315E91] mb-4 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Sign In</span>
        </Link>
        <h2 className="text-2xl font-black text-[#14243A] tracking-tight">Reset Password</h2>
        <p className="text-xs text-slate-500 mt-1">
          Enter your registered email and we will send you secure recovery instructions.
        </p>
      </div>

      {error && (
        <div className="mb-5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {submitted ? (
        <div className="p-5 rounded-2xl bg-emerald-50 border border-emerald-200 text-center space-y-3">
          <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-700 mx-auto flex items-center justify-center">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <h4 className="text-sm font-bold text-emerald-900">Recovery Instructions Dispatched</h4>
          <p className="text-xs text-emerald-700 leading-relaxed">
            If an active account exists for <strong className="font-semibold">{email}</strong>, you will receive password reset instructions shortly.
          </p>

          {devInfo?.token && (
            <div className="mt-3 p-3 bg-white rounded-xl border border-emerald-200 text-left text-xs space-y-1">
              <span className="font-bold text-slate-700 block text-[11px] uppercase tracking-wider">
                Dev Mode Token Generated:
              </span>
              <p className="font-mono text-[11px] text-slate-600 break-all bg-slate-50 p-1.5 rounded">
                {devInfo.token}
              </p>
              <Link to={`/reset-password?token=${devInfo.token}&email=${encodeURIComponent(email)}`}>
                <Button variant="primary" size="sm" className="w-full mt-2">
                  Proceed to Reset Password
                </Button>
              </Link>
            </div>
          )}

          {!devInfo && (
            <div className="pt-2">
              <Link to="/reset-password">
                <Button variant="secondary" size="sm" className="w-full">
                  I have a Reset Token
                </Button>
              </Link>
            </div>
          )}
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="Registered Email Address"
            id="email"
            type="email"
            placeholder="name@lawfirm.in"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={error}
            icon={Mail}
            required
          />

          <Button
            type="submit"
            variant="primary"
            className="w-full"
            loading={loading}
          >
            Send Reset Instructions
          </Button>
        </form>
      )}

      <div className="mt-6 pt-5 border-t border-slate-100 text-center text-xs text-slate-500">
        Remembered your password?{' '}
        <Link to="/login" className="font-bold text-[#315E91] hover:underline">
          Return to login
        </Link>
      </div>
    </div>
  );
}
