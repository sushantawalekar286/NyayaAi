import React, { useState } from 'react';
import {
  User,
  Mail,
  Phone,
  Shield,
  Scale,
  Globe,
  Bell,
  CheckCircle2,
  Lock,
  Save,
} from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import Button from '../../components/common/Button';
import Card, { CardHeader, CardTitle, CardBody, CardFooter } from '../../components/common/Card';
import Badge from '../../components/common/Badge';
import { MOCK_USER } from '../../data/mockData';

export default function ProfilePage() {
  const [profile, setProfile] = useState(MOCK_USER);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [activeTab, setActiveTab] = useState('general');

  const handleSave = (e) => {
    e.preventDefault();
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 2500);
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto animate-in fade-in duration-200">
      <PageHeader
        title="Account Profile & Legal Credentials"
        subtitle="Manage your Bar Council affiliation, role settings, security preferences, and language interface."
        breadcrumbs={[{ label: 'Profile' }]}
        badge={<Badge variant="gold" size="sm">{profile.role}</Badge>}
      />

      {savedSuccess && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>Profile preferences updated successfully!</span>
        </div>
      )}

      {/* Profile Header Summary */}
      <div className="p-6 rounded-2xl bg-white border border-slate-200 shadow-2xs flex flex-col sm:flex-row items-center gap-5">
        <div className="w-20 h-20 rounded-2xl bg-gradient-to-tr from-[#14243A] to-[#315E91] text-white flex items-center justify-center text-2xl font-black shrink-0 shadow-md">
          RS
        </div>

        <div className="flex-1 text-center sm:text-left space-y-1">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
            <h2 className="text-xl font-bold text-[#14243A]">{profile.name}</h2>
            <Badge variant="primary" size="sm">
              Enrolled Advocate
            </Badge>
          </div>
          <p className="text-xs text-slate-500 font-mono">{profile.enrollmentNumber}</p>
          <p className="text-xs text-slate-600">{profile.courtAffiliation}</p>
        </div>

        <div className="text-right text-xs text-slate-400 font-medium">
          Member since {profile.joinedDate}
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
                  value={profile.name}
                  onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300 text-slate-800 focus:outline-none focus:border-[#315E91]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 tracking-wider mb-1">
                  Registered Email
                </label>
                <input
                  type="email"
                  value={profile.email}
                  onChange={(e) => setProfile({ ...profile, email: e.target.value })}
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300 text-slate-800 focus:outline-none focus:border-[#315E91]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 tracking-wider mb-1">
                  Contact Phone Number
                </label>
                <input
                  type="text"
                  value={profile.phone}
                  onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300 text-slate-800 focus:outline-none focus:border-[#315E91]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 tracking-wider mb-1">
                  Primary Role Mode
                </label>
                <select
                  value={profile.role}
                  onChange={(e) => setProfile({ ...profile, role: e.target.value })}
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300 text-slate-800 focus:outline-none focus:border-[#315E91]"
                >
                  <option value="Lawyer">Enrolled Advocate (Full Practitioner Suite)</option>
                  <option value="Law Student">Law Student (Judiciary Academy & Moots)</option>
                  <option value="Citizen">Citizen (Simplified Rights & Assistance)</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold uppercase text-slate-600 tracking-wider mb-1">
                  Bar Council Enrolment & High Court Jurisdiction
                </label>
                <input
                  type="text"
                  value={profile.courtAffiliation}
                  onChange={(e) => setProfile({ ...profile, courtAffiliation: e.target.value })}
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300 text-slate-800 focus:outline-none focus:border-[#315E91]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 tracking-wider mb-1">
                  Preferred Language
                </label>
                <select
                  value={profile.preferredLanguage}
                  onChange={(e) => setProfile({ ...profile, preferredLanguage: e.target.value })}
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300 text-slate-800 focus:outline-none focus:border-[#315E91]"
                >
                  <option value="English">English (Official Court Language)</option>
                  <option value="Hindi">हिन्दी (Hindi)</option>
                  <option value="Marathi">मराठी (Marathi)</option>
                </select>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-3">
              <Button type="submit" variant="primary" size="sm" icon={Save}>
                Save Preferences
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
