import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Lock, ArrowRight, CheckCircle2 } from 'lucide-react';
import Button from '../../components/common/Button';
import Input from '../../components/common/Input';

export default function ResetPassword() {
  const navigate = useNavigate();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  const validate = () => {
    const errs = {};
    if (!newPassword) {
      errs.newPassword = 'New password is required';
    } else if (newPassword.length < 8) {
      errs.newPassword = 'Password must be at least 8 characters';
    }
    if (newPassword !== confirmPassword) {
      errs.confirmPassword = 'Passwords do not match';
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
      setSuccess(true);
      setTimeout(() => navigate('/login'), 1800);
    }, 700);
  };

  return (
    <div className="bg-white p-8 rounded-3xl border border-slate-200/90 shadow-xl shadow-slate-200/40">
      <div className="mb-6">
        <h2 className="text-2xl font-black text-[#14243A] tracking-tight">Set New Password</h2>
        <p className="text-xs text-slate-500 mt-1">
          Create a strong, unique password to secure your legal case workspaces
        </p>
      </div>

      {success ? (
        <div className="p-5 rounded-2xl bg-emerald-50 border border-emerald-200 text-center space-y-2">
          <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
          <h4 className="text-sm font-bold text-emerald-900">Password Updated</h4>
          <p className="text-xs text-emerald-700">
            Your password has been reset successfully. Redirecting you to login...
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="New Password"
            id="newPassword"
            type="password"
            placeholder="••••••••"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            error={errors.newPassword}
            icon={Lock}
            helper="Minimum 8 characters with at least one number"
            required
          />

          <Input
            label="Confirm New Password"
            id="confirmPassword"
            type="password"
            placeholder="••••••••"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            error={errors.confirmPassword}
            icon={Lock}
            required
          />

          <Button
            type="submit"
            variant="primary"
            className="w-full mt-2"
            loading={loading}
            icon={ArrowRight}
            iconPosition="right"
          >
            Update Password
          </Button>
        </form>
      )}

      <div className="mt-6 pt-5 border-t border-slate-100 text-center text-xs text-slate-500">
        Back to{' '}
        <Link to="/login" className="font-bold text-[#315E91] hover:underline">
          Sign In
        </Link>
      </div>
    </div>
  );
}
