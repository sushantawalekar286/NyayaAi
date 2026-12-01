import React from 'react';
import { ShieldAlert } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import SituationResearchTab from './components/SituationResearchTab';

export default function ResearchPage() {
  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <PageHeader
        title="Situation-Based Case Research"
        subtitle="Describe your legal situation to understand possible laws, prosecution arguments, defence arguments, relevant judgments, and available legal considerations."
        breadcrumbs={[{ label: 'Case Research' }]}
      />

      <div className="flex items-start gap-3 rounded-xl border border-amber-200/90 bg-amber-50/80 p-4 text-xs text-amber-950">
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#C49A52]" />
        <p className="leading-relaxed text-amber-900">
          This is preliminary legal research assistance, not a judicial determination or a
          substitute for advice from a qualified Indian advocate. Verify applicable law and
          sources independently.
        </p>
      </div>

      <SituationResearchTab />
    </div>
  );
}
