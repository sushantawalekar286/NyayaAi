import React, { useState, useEffect } from 'react';
import { FolderGit2, X, Check, Scale } from 'lucide-react';
import Modal from '../../../components/common/Modal';
import Button from '../../../components/common/Button';
import caseService from '../../../services/case.service';

export default function CaseContextSelector({
  isOpen,
  onClose,
  selectedCaseId,
  onSelectCase,
}) {
  const [cases, setCases] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isOpen) {
      loadCases();
    }
  }, [isOpen]);

  const loadCases = async () => {
    setLoading(true);
    try {
      const res = await caseService.getCases({ limit: 50 });
      setCases(res?.data?.cases || res?.cases || []);
    } catch (err) {
      console.warn('Failed to load cases:', err);
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Link Case Dossier Context"
      subtitle="Ground legal intelligence in verified case pleadings, timeline facts, and case-linked precedents"
    >
      <div className="space-y-4 text-xs">
        <p className="text-slate-600 leading-relaxed">
          Selecting a case workspace allows the assistant to answer questions using your case issues, timeline events, and attached precedents while strictly respecting case permissions.
        </p>

        <div className="space-y-2 max-h-72 overflow-y-auto">
          {/* General / No Case Option */}
          <div
            onClick={() => {
              onSelectCase(null);
              onClose();
            }}
            className={`p-3 rounded-xl border cursor-pointer transition-all flex items-center justify-between ${
              !selectedCaseId
                ? 'bg-blue-50/70 border-[#315E91] text-[#14243A] font-semibold'
                : 'border-slate-200 hover:bg-slate-50 text-slate-700'
            }`}
          >
            <div className="flex items-center gap-2">
              <Scale className="w-4 h-4 text-[#315E91]" />
              <div>
                <span className="block font-bold">General Legal Inquiries</span>
                <span className="text-[11px] text-slate-500 font-normal">
                  No case-specific grounding; applies standard statutory codes.
                </span>
              </div>
            </div>
            {!selectedCaseId && <Check className="w-4 h-4 text-[#315E91]" />}
          </div>

          {loading ? (
            <div className="p-4 text-center text-slate-400">Loading case workspaces...</div>
          ) : (
            cases.map((c) => {
              const isSelected = (c._id || c.id) === selectedCaseId;
              return (
                <div
                  key={c._id || c.id}
                  onClick={() => {
                    onSelectCase(c);
                    onClose();
                  }}
                  className={`p-3 rounded-xl border cursor-pointer transition-all flex items-center justify-between ${
                    isSelected
                      ? 'bg-blue-50/70 border-[#315E91] text-[#14243A] font-semibold'
                      : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <FolderGit2 className="w-4 h-4 text-[#315E91]" />
                    <div>
                      <span className="block font-bold">
                        {c.caseRefNumber ? `[${c.caseRefNumber}] ` : ''}
                        {c.title}
                      </span>
                      <span className="text-[11px] text-slate-500 font-normal">
                        {c.court || 'Court Unspecified'} &bull; {c.caseType || 'Litigation'}
                      </span>
                    </div>
                  </div>
                  {isSelected && <Check className="w-4 h-4 text-[#315E91]" />}
                </div>
              );
            })
          )}
        </div>

        <div className="pt-2 border-t border-slate-100 flex justify-end">
          <Button variant="ghost" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </Modal>
  );
}
