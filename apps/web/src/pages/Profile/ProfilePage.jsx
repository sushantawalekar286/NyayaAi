import React, { useState, useEffect } from 'react';
import {
  User,
  Mail,
  Phone,
  Shield,
  Scale,
  Globe,
  CheckCircle2,
  AlertCircle,
  Lock,
  Save,
} from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import Button from '../../components/common/Button';
import Card, { CardHeader, CardTitle, CardBody } from '../../components/common/Card';
import Badge from '../../components/common/Badge';
import { useAuth } from '../../features/auth/useAuth';

export default function ProfilePage() {
  const { user, updateProfile } = useAuth();

  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    role: '',
    phoneNumber: '',
    preferredLanguage: 'en',
    enrollmentNumber: '',
    barCouncil: '',
    courtAffiliation: '',
    institutionName: '',
  });

  const [savedSuccess, setSavedSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (user) {
      setFormData({
        fullName: user.fullName || '',
        email: user.email || '',
        role: user.role || 'Citizen',
        phoneNumber: user.phoneNumber || '',
        preferredLanguage: user.preferredLanguage || 'en',
        enrollmentNumber: user.enrollmentNumber || '',
        barCouncil: user.barCouncil || '',
        courtAffiliation: Array.isArray(user.courtAffiliations)
          ? user.courtAffiliations.join(', ')
          : user.courtAffiliation || '',
        institutionName: user.institutionName || '',
      });
    }
  }, [user]);

  const handleSave = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    setSavedSuccess(false);

    try {
      setSaving(true);
      const courtAffiliations = formData.courtAffiliation
        ? formData.courtAffiliation.split(',').map((c) => c.trim()).filter(Boolean)
        : [];

      await updateProfile({
        fullName: formData.fullName,
        phoneNumber: formData.phoneNumber,
        preferredLanguage: formData.preferredLanguage,
        enrollmentNumber: formData.enrollmentNumber,
        barCouncil: formData.barCouncil,
        courtAffiliations,
        institutionName: formData.institutionName,
      });

      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);
    } catch (err) {
      setErrorMessage(
        err.response?.data?.error?.message || err.message || 'Failed to update profile.'
      );
    } finally {
      setSaving(false);
    }
  };

  const getInitials = (name) => {
    if (!name) return 'NY';
    return name
      .split(' ')
      .map((n) => n[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto animate-in fade-in duration-200">
      <PageHeader
        title="Account Profile & Legal Credentials"
        subtitle="Manage your Bar Council affiliation, contact details, and interface language preferences."
        breadcrumbs={[{ label: 'Profile' }]}
        badge={<Badge variant="gold" size="sm">{user?.role || 'Citizen'}</Badge>}
      />

      {savedSuccess && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>Profile preferences updated and saved to MongoDB successfully!</span>
        </div>
      )}

      {errorMessage && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Profile Header Summary */}
      <div className="p-6 rounded-2xl bg-white border border-slate-200 shadow-2xs flex flex-col sm:flex-row items-center gap-5">
        <div className="w-20 h-20 rounded-2xl bg-gradient-to-tr from-[#14243A] to-[#315E91] text-white flex items-center justify-center text-2xl font-black shrink-0 shadow-md">
          {getInitials(user?.fullName)}
        </div>

        <div className="flex-1 text-center sm:text-left space-y-1">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
            <h2 className="text-xl font-bold text-[#14243A]">{user?.fullName || 'Legal Scholar'}</h2>
            <Badge variant="primary" size="sm">
              {user?.role}
            </Badge>
            {user?.isActive && (
              <span className="inline-flex items-center px-2 py-0.5 text-[10px] font-semibold bg-emerald-100 text-emerald-800 rounded-full">
                Active
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 font-mono">
            {user?.enrollmentNumber || user?.email}
          </p>
          {user?.courtAffiliations?.length > 0 && (
            <p className="text-xs text-slate-600">{user.courtAffiliations.join(' &bull; ')}</p>
          )}
        </div>

        <div className="text-right text-xs text-slate-400 font-medium">
          Registered: {user?.createdAt ? new Date(user.createdAt).toLocaleDateString() : 'Active Member'}
        </div>
      </div>

      {/* Main Settings Form */}
      <Card>
        <CardHeader>
          <CardTitle subtitle="Update contact information and practitioner attributes">
            Professional Profile Details
          </CardTitle>
        </CardHeader>

        <CardBody>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 tracking-wider mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  value={formData.fullName}
                  onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300 text-slate-800 focus:outline-none focus:border-[#315E91]"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 tracking-wider mb-1 flex items-center justify-between">
                  <span>Registered Email</span>
                  <span className="text-[10px] text-slate-400 flex items-center gap-1">
                    <Lock className="w-2.5 h-2.5" /> Immutable
                  </span>
                </label>
                <input
                  type="email"
                  value={formData.email}
                  readOnly
                  disabled
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-200 bg-slate-100 text-slate-500 cursor-not-allowed"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 tracking-wider mb-1">
                  Contact Phone Number
                </label>
                <input
                  type="text"
                  placeholder="+919876543210"
                  value={formData.phoneNumber}
                  onChange={(e) => setFormData({ ...formData, phoneNumber: e.target.value })}
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300 text-slate-800 focus:outline-none focus:border-[#315E91]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 tracking-wider mb-1 flex items-center justify-between">
                  <span>Assigned System Role</span>
                  <span className="text-[10px] text-slate-400 flex items-center gap-1">
                    <Lock className="w-2.5 h-2.5" /> Admin Controlled
                  </span>
                </label>
                <input
                  type="text"
                  value={formData.role}
                  readOnly
                  disabled
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-200 bg-slate-100 text-slate-500 font-semibold cursor-not-allowed"
                />
              </div>

              {formData.role === 'Lawyer' && (
                <>
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-600 tracking-wider mb-1">
                      Bar Council Enrolment No.
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. D/1482/2016"
                      value={formData.enrollmentNumber}
                      onChange={(e) => setFormData({ ...formData, enrollmentNumber: e.target.value })}
                      className="w-full text-xs p-2.5 rounded-xl border border-slate-300 text-slate-800 focus:outline-none focus:border-[#315E91]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-600 tracking-wider mb-1">
                      Bar Council Name
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Bar Council of Delhi"
                      value={formData.barCouncil}
                      onChange={(e) => setFormData({ ...formData, barCouncil: e.target.value })}
                      className="w-full text-xs p-2.5 rounded-xl border border-slate-300 text-slate-800 focus:outline-none focus:border-[#315E91]"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold uppercase text-slate-600 tracking-wider mb-1">
                      Court Affiliations (comma-separated)
                    </label>
                    <input
                      type="text"
                      placeholder="High Court of Delhi, Supreme Court of India"
                      value={formData.courtAffiliation}
                      onChange={(e) => setFormData({ ...formData, courtAffiliation: e.target.value })}
                      className="w-full text-xs p-2.5 rounded-xl border border-slate-300 text-slate-800 focus:outline-none focus:border-[#315E91]"
                    />
                  </div>
                </>
              )}

              {formData.role === 'Law Student' && (
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold uppercase text-slate-600 tracking-wider mb-1">
                    Law School / University Name
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. National Law University Delhi"
                    value={formData.institutionName}
                    onChange={(e) => setFormData({ ...formData, institutionName: e.target.value })}
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 text-slate-800 focus:outline-none focus:border-[#315E91]"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 tracking-wider mb-1">
                  Preferred Interface Language
                </label>
                <select
                  value={formData.preferredLanguage}
                  onChange={(e) => setFormData({ ...formData, preferredLanguage: e.target.value })}
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300 text-slate-800 focus:outline-none focus:border-[#315E91]"
                >
                  <option value="en">English (Official Court Language)</option>
                  <option value="hi">हिन्दी (Hindi)</option>
                  <option value="mr">मराठी (Marathi)</option>
                </select>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-3">
              <Button type="submit" variant="primary" size="sm" icon={Save} loading={saving}>
                Save Profile Preferences
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
