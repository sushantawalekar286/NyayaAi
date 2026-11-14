import React, { useState } from 'react';
import {
  FileEdit,
  Download,
  Copy,
  Check,
  Printer,
  Sparkles,
  AlertCircle,
  FileText,
  RotateCcw,
  CheckCircle2,
} from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import Button from '../../components/common/Button';
import Badge from '../../components/common/Badge';
import { MOCK_DRAFTING_TEMPLATES } from '../../data/mockData';

export default function LegalDraftingPage() {
  const [selectedTemplateId, setSelectedTemplateId] = useState(MOCK_DRAFTING_TEMPLATES[0].id);
  const [formData, setFormData] = useState({
    senderName: 'Arvind Kashyap',
    senderAddress: 'B-402, Lotus Boulevard, Sector 100, Noida, UP - 201304',
    recipientName: 'M/s Sunrise Retail Pvt Ltd (Through Director Rajat Mehra)',
    recipientAddress: 'Plot 18, Okhla Industrial Area Phase-III, New Delhi - 110020',
    amountDue: '4,50,000',
    interestRate: '18%',
    transactionDate: '15 January 2024',
    noticePeriodDays: '15',
  });
  const [isCopied, setIsCopied] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);

  const selectedTemplate =
    MOCK_DRAFTING_TEMPLATES.find((t) => t.id === selectedTemplateId) ||
    MOCK_DRAFTING_TEMPLATES[0];

  const handleInputChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleCopyText = () => {
    const draftText = document.getElementById('legalDraftPreview')?.innerText;
    if (draftText) {
      navigator.clipboard.writeText(draftText);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    }
  };

  const handlePrint = () => {
    setIsPrinting(true);
    setTimeout(() => {
      window.print();
      setIsPrinting(false);
    }, 400);
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <PageHeader
        title="Automated Legal Drafting Studio"
        subtitle="Generate formatted statutory notices, consumer dispute pleadings, and bail petitions vetted against Indian legal drafting traditions."
        breadcrumbs={[{ label: 'Legal Drafting' }]}
        badge={<Badge variant="primary" size="sm">Standard Indian Templates</Badge>}
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              icon={isCopied ? Check : Copy}
              onClick={handleCopyText}
            >
              {isCopied ? 'Copied' : 'Copy Text'}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={Printer}
              onClick={handlePrint}
              loading={isPrinting}
            >
              Print / Export PDF
            </Button>
          </div>
        }
      />

      {/* Mandatory Statutory Notice Warning */}
      <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
        <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
        <span>
          <strong>Drafting Notice:</strong> This document draft is generated for preliminary structuring. It must be vetted, verified, and signed by an enrolled Advocate before formal service or court filing.
        </span>
      </div>

      {/* Template Selector Bar */}
      <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs flex items-center gap-2 overflow-x-auto pb-2 sm:pb-4">
        <span className="text-xs font-bold text-slate-400 uppercase tracking-wider shrink-0 mr-2">
          Template:
        </span>
        {MOCK_DRAFTING_TEMPLATES.map((tmpl) => (
          <button
            key={tmpl.id}
            type="button"
            onClick={() => setSelectedTemplateId(tmpl.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
              selectedTemplateId === tmpl.id
                ? 'bg-[#14243A] text-white shadow-xs'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {tmpl.title}
          </button>
        ))}
      </div>

      {/* Two Column Layout: Form Inputs on Left, Real-time Draft on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Form Fields (5 cols) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="p-6 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-4">
            <div>
              <h3 className="text-sm font-bold text-[#14243A]">
                {selectedTemplate.title} - Particulars
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">{selectedTemplate.description}</p>
            </div>

            <div className="space-y-3 pt-2">
              {selectedTemplate.fields.map((f) => (
                <div key={f.name}>
                  <label className="block text-xs font-bold uppercase text-slate-600 tracking-wider mb-1">
                    {f.label}
                  </label>
                  <input
                    type="text"
                    value={formData[f.name] || ''}
                    placeholder={f.placeholder}
                    onChange={(e) => handleInputChange(f.name, e.target.value)}
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 text-slate-900 focus:outline-none focus:border-[#315E91] transition-colors"
                  />
                </div>
              ))}
            </div>

            <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
              <span className="text-slate-400">Live preview updating in real-time</span>
              <button
                type="button"
                onClick={() =>
                  setFormData({
                    senderName: 'Arvind Kashyap',
                    senderAddress: 'B-402, Lotus Boulevard, Sector 100, Noida, UP',
                    recipientName: 'M/s Sunrise Retail Pvt Ltd',
                    recipientAddress: 'Plot 18, Okhla Phase-III, New Delhi',
                    amountDue: '4,50,000',
                    interestRate: '18%',
                    transactionDate: '15 January 2024',
                    noticePeriodDays: '15',
                  })
                }
                className="text-[#315E91] font-semibold hover:underline"
              >
                Reset Sample
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Live Formatted Legal Draft (7 cols) */}
        <div className="lg:col-span-7">
          <div className="rounded-2xl bg-white border border-slate-300 shadow-md p-8 sm:p-12 font-serif text-slate-900 leading-relaxed text-xs sm:text-sm space-y-6">
            <div id="legalDraftPreview" className="space-y-6">
              {/* Draft Header */}
              <div className="text-center space-y-1 pb-4 border-b border-slate-300">
                <span className="text-xs uppercase tracking-widest font-sans font-bold text-slate-500">
                  SPEED POST WITH ACKNOWLEDGEMENT DUE / LEGAL NOTICE
                </span>
                <h3 className="text-lg font-bold uppercase tracking-wider text-black pt-2">
                  LEGAL NOTICE FOR DEMAND OF OUTSTANDING SUMS
                </h3>
                <p className="text-[11px] font-sans text-slate-500">
                  Issued under instructions of Client &bull; Indian Contract Act, 1872
                </p>
              </div>

              {/* Dates & Addressee */}
              <div className="flex justify-between items-start text-xs font-sans">
                <div>
                  <p className="font-bold">TO,</p>
                  <p className="font-bold text-slate-900">{formData.recipientName || '[RECIPIENT FULL NAME]'}</p>
                  <p className="text-slate-600">{formData.recipientAddress || '[RECIPIENT ADDRESS]'}</p>
                </div>
                <div className="text-right">
                  <p className="font-bold">DATE: {new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' })}</p>
                  <p className="text-slate-500">Place: New Delhi</p>
                </div>
              </div>

              {/* Subject */}
              <div className="font-sans font-bold text-xs bg-slate-50 p-2.5 rounded border border-slate-200">
                SUBJECT: LEGAL NOTICE FOR RECOVERY OF PRINCIPAL SUM OF ₹{formData.amountDue || '0'} ALONG WITH ACCRUED INTEREST @ {formData.interestRate || '18%'} P.A.
              </div>

              {/* Body Paragraphs */}
              <div className="space-y-4 text-justify leading-relaxed">
                <p>
                  <strong>SIR / MADAM,</strong>
                </p>
                <p>
                  Under instructions from and on behalf of my client, <strong>{formData.senderName || '[SENDER NAME]'}</strong>, residing at {formData.senderAddress || '[SENDER ADDRESS]'} (hereinafter referred to as "My Client"), I hereby serve upon you this formal statutory Legal Notice as under:
                </p>
                <p>
                  <strong>1.</strong> That My Client entered into commercial business transactions with you on or about <strong>{formData.transactionDate || '[TRANSACTION DATE]'}</strong>, pursuant to which goods/services were duly supplied and accepted without demur or protest.
                </p>
                <p>
                  <strong>2.</strong> That in discharge of your legally enforceable liability, you were obligated to make payment of <strong>₹{formData.amountDue || '[AMOUNT]'}</strong>. However, despite repeated oral reminders, emails, and invoices, you have deliberately failed and neglected to remit the outstanding sum.
                </p>
                <p>
                  <strong>3.</strong> That your failure to clear the legitimate dues constitutes willful default and breach of contract under the Indian Contract Act, 1872, causing acute financial distress and harassment to My Client.
                </p>
                <p>
                  <strong>4.</strong> I, therefore, call upon you through this notice to pay the aforesaid outstanding sum of <strong>₹{formData.amountDue || '[AMOUNT]'}</strong> together with interest calculated @ <strong>{formData.interestRate || '18%'}</strong> per annum, within a period of <strong>{formData.noticePeriodDays || '15'} days</strong> from the receipt of this notice.
                </p>
                <p>
                  <strong>5.</strong> TAKE NOTICE that in the event of your failure to comply with the requisitions of this notice, My Client has given me peremptory instructions to initiate civil suits for recovery under Order XXXVII of the CPC and/or criminal proceedings under the Bharatiya Nyaya Sanhita, 2023 at your sole risk, cost, and consequences.
                </p>
              </div>

              {/* Signature Block */}
              <div className="pt-8 flex justify-between font-sans text-xs">
                <div>
                  <p className="text-slate-500">Copy retained in office for record.</p>
                </div>
                <div className="text-right space-y-1">
                  <p className="font-bold">[ADVOCATE SIGNATURE & SEAL]</p>
                  <p className="font-medium text-slate-800">Advocate, High Court of Delhi</p>
                  <p className="text-slate-500">Enrolment No: D/1482/2016</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
