import React, { useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  FileSearch,
  MapPin,
  Scale,
  Shield,
} from 'lucide-react';
import Button from '../../../components/common/Button';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import { analyzeSituationResearch } from '../../../services/situationResearch.service';

const EMPTY_INPUT = {
  situation: '',
  incidentDate: '',
  location: '',
  peopleInvolved: '',
  actionsTaken: '',
  evidenceAvailable: '',
};

function ReportSection({ title, children }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
      <h3 className="text-sm font-bold text-[#14243A]">{title}</h3>
      {children}
    </section>
  );
}

function TextList({ items, emptyText = 'No source-backed items identified.' }) {
  if (!items?.length) {
    return <p className="text-xs text-slate-500">{emptyText}</p>;
  }
  return (
    <ul className="space-y-2 text-xs text-slate-700">
      {items.map((item, index) => (
        <li key={`${index}-${typeof item === 'string' ? item : item.factId || item.description || ''}`}>
          {typeof item === 'string' ? (
            <span>{item}</span>
          ) : (
            <div className="flex flex-wrap items-start gap-2">
              <span className="font-semibold">{item.factId || item.date || ''}</span>
              <span>{item.description || item.name || ''}</span>
              {item.provenance && (
                <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] text-slate-600">
                  {item.provenance.replaceAll('_', ' ')}
                </span>
              )}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

function SourceLabel({ source }) {
  if (!source) return null;
  return (
    <div className="mt-2 break-all text-[10px] text-slate-500">
      <p>
        Source: {source.actCode || source.sourceId || 'corpus'} · {source.chunkId || 'reference unavailable'}
        {source.pageNumber ? ` · page ${source.pageNumber}` : ''}
        {source.verificationStatus ? ` · ${source.verificationStatus.replaceAll('_', ' ')}` : ''}
      </p>
      {source.sourceTextExcerpt && (
        <details className="mt-1">
          <summary className="cursor-pointer font-semibold text-[#315E91]">View retrieved statutory text</summary>
          <p className="mt-1 whitespace-pre-wrap rounded bg-slate-50 p-2 text-slate-700">
            {source.sourceTextExcerpt}
          </p>
        </details>
      )}
    </div>
  );
}

export default function SituationResearchTab() {
  const [form, setForm] = useState(EMPTY_INPUT);
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const updateField = (field) => (event) => {
    setForm((current) => ({ ...current, [field]: event.target.value }));
    setReport(null);
    setError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (form.situation.trim().length < 10) {
      setError('Describe what happened in at least 10 characters.');
      return;
    }

    setLoading(true);
    setError('');
    setReport(null);
    try {
      const payload = Object.fromEntries(
        Object.entries(form).filter(([key, value]) => key === 'situation' || value.trim())
      );
      setReport(await analyzeSituationResearch(payload));
    } catch (requestError) {
      const message =
        requestError?.response?.data?.error?.message ||
        requestError?.response?.data?.detail ||
        'Situation analysis could not be completed. Please retry later.';
      const requestId =
        requestError?.response?.data?.requestId ||
        requestError?.response?.headers?.['x-research-request-id'];
      setError(`${message}${requestId ? ` (Reference: ${requestId})` : ''}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-[#315E91]/20 bg-white p-5 shadow-2xs">
        <div className="mb-4 flex items-start gap-3">
          <div className="rounded-xl bg-blue-50 p-2 text-[#315E91]">
            <FileSearch className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#14243A]">Situation-based case research</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Explain events naturally. The additional details are optional; leave unknowns blank.
              The analysis separates reported allegations from legal possibilities and corpus matches.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="situation-description" className="mb-1 block text-xs font-semibold text-slate-700">
              What happened?
            </label>
            <textarea
              id="situation-description"
              value={form.situation}
              onChange={updateField('situation')}
              disabled={loading}
              maxLength={12000}
              rows={6}
              required
              placeholder="Describe the situation in your own words. Include what you know and what you are unsure about."
              className="w-full resize-y rounded-xl border border-slate-300 p-3 text-sm text-slate-800 focus:border-[#315E91] focus:outline-none"
            />
            <p className="mt-1 text-right text-[10px] text-slate-500">
              {form.situation.length}/12,000
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="situation-date" className="mb-1 flex items-center gap-1 text-xs font-semibold text-slate-700">
                <CalendarDays className="h-3.5 w-3.5" /> When did it happen? (optional)
              </label>
              <input
                id="situation-date"
                value={form.incidentDate}
                onChange={updateField('incidentDate')}
                disabled={loading}
                maxLength={100}
                placeholder="Exact or approximate date"
                className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-[#315E91] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="situation-location" className="mb-1 flex items-center gap-1 text-xs font-semibold text-slate-700">
                <MapPin className="h-3.5 w-3.5" /> Where did it happen? (optional)
              </label>
              <input
                id="situation-location"
                value={form.location}
                onChange={updateField('location')}
                disabled={loading}
                maxLength={500}
                placeholder="City, State, or district"
                className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-[#315E91] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="situation-parties" className="mb-1 block text-xs font-semibold text-slate-700">
                Who was involved? (optional)
              </label>
              <textarea
                id="situation-parties"
                value={form.peopleInvolved}
                onChange={updateField('peopleInvolved')}
                disabled={loading}
                maxLength={3000}
                rows={2}
                placeholder="People, organizations, and their roles if known"
                className="w-full resize-y rounded-xl border border-slate-300 p-2.5 text-xs focus:border-[#315E91] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="situation-actions" className="mb-1 block text-xs font-semibold text-slate-700">
                What actions were taken? (optional)
              </label>
              <textarea
                id="situation-actions"
                value={form.actionsTaken}
                onChange={updateField('actionsTaken')}
                disabled={loading}
                maxLength={3000}
                rows={2}
                placeholder="For example, notices, complaints, arrest, payment, or conversations"
                className="w-full resize-y rounded-xl border border-slate-300 p-2.5 text-xs focus:border-[#315E91] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="situation-evidence" className="mb-1 block text-xs font-semibold text-slate-700">
                What evidence may be available? (optional)
              </label>
              <textarea
                id="situation-evidence"
                value={form.evidenceAvailable}
                onChange={updateField('evidenceAvailable')}
                disabled={loading}
                maxLength={3000}
                rows={2}
                placeholder="For example, messages, receipts, CCTV, witnesses, or documents"
                className="w-full resize-y rounded-xl border border-slate-300 p-2.5 text-xs focus:border-[#315E91] focus:outline-none"
              />
              <p className="mt-1 text-[10px] text-slate-500">
                Uploads are not enabled in this form. Evidence descriptions remain user-reported and are not independently verified.
              </p>
            </div>
          </div>

          {error && (
            <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[10px] leading-relaxed text-slate-500">
              Do not include passwords, account credentials, or unnecessary sensitive personal details.
            </p>
            <Button type="submit" variant="primary" disabled={loading || form.situation.trim().length < 10}>
              {loading ? 'Researching situation…' : 'Analyze situation'}
            </Button>
          </div>
        </form>
      </div>

      {loading && (
        <div className="flex justify-center py-8">
          <LoadingSpinner size="lg" label="Extracting facts and retrieving legal sources…" />
        </div>
      )}

      {report && !loading && (
        <div className="space-y-4" aria-live="polite">
          {report.analysisStatus === 'PARTIAL_NO_LEGAL_CONTEXT' && (
            <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              Fact extraction completed, but no legal source context was retrieved. Prosecution and
              defence analysis were not generated; empty findings do not mean that no legal issue exists.
            </div>
          )}
          {report.analysisStatus === 'PARTIAL_SOURCE_RETRIEVAL' && (
            <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              Some legal-source retrieval failed. Treat this source-limited analysis as incomplete.
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-950">
            <Shield className="h-4 w-4 shrink-0" />
            <span>
              {report.disclaimer} This is not a judicial determination or a substitute for advice from a qualified Indian advocate.
            </span>
          </div>

          <ReportSection title="A. Situation Summary">
            <p className="text-xs leading-relaxed text-slate-700">{report.situationSummary}</p>
          </ReportSection>

          <ReportSection title="B. Extracted Facts and Timeline">
            <div className="space-y-3">
              {report.extractedFacts?.parties?.length > 0 && (
                <div>
                  <h4 className="mb-1 text-[11px] font-bold text-slate-600">Parties and roles</h4>
                  <TextList items={report.extractedFacts.parties} />
                </div>
              )}
              {report.extractedFacts?.timeline?.length > 0 && (
                <div>
                  <h4 className="mb-1 text-[11px] font-bold text-slate-600">Timeline</h4>
                  <TextList items={report.extractedFacts.timeline} />
                </div>
              )}
              {report.extractedFacts?.actions?.length > 0 && (
                <div>
                  <h4 className="mb-1 text-[11px] font-bold text-slate-600">Actions reported or inferred</h4>
                  <TextList items={report.extractedFacts.actions} />
                </div>
              )}
              {report.extractedFacts?.harmOrLoss?.length > 0 && (
                <div>
                  <h4 className="mb-1 text-[11px] font-bold text-slate-600">Harm or loss</h4>
                  <TextList items={report.extractedFacts.harmOrLoss} />
                </div>
              )}
              {report.extractedFacts?.evidence?.length > 0 && (
                <div>
                  <h4 className="mb-1 text-[11px] font-bold text-slate-600">Evidence described by user</h4>
                  <TextList items={report.extractedFacts.evidence} />
                  <p className="mt-1 text-[10px] text-amber-700">Descriptions are not proof that evidence exists or is authentic.</p>
                </div>
              )}
              {report.extractedFacts?.location && (
                <p className="text-xs text-slate-700"><strong>Location:</strong> {report.extractedFacts.location}</p>
              )}
              {report.extractedFacts?.userProvidedDetails && (
                <div className="rounded-lg bg-blue-50 p-3 text-[11px] text-slate-700">
                  <p className="mb-1 font-semibold">Additional details as entered by the user</p>
                  {Object.entries(report.extractedFacts.userProvidedDetails)
                    .filter(([key, value]) => key !== 'provenance' && value)
                    .map(([key, value]) => <p key={key}><strong>{key}:</strong> {value}</p>)}
                  <p className="mt-1 text-[10px] text-amber-700">
                    {report.extractedFacts.userProvidedDetails.provenance.replaceAll('_', ' ')}
                  </p>
                </div>
              )}
            </div>
          </ReportSection>

          <ReportSection title="C. Missing Information and Follow-up Questions">
            <TextList items={report.followUpQuestions} emptyText="No follow-up questions were generated." />
          </ReportSection>

          <ReportSection title="D. Potential Offences and Prosecution Analysis">
            <p className="text-xs leading-relaxed text-slate-600">{report.offenceAnalysisSummary}</p>
            {report.offences?.length ? (
              <div className="space-y-3">
                {report.offences.map((offence, index) => (
                  <article key={`${offence.source?.chunkId || index}`} className="rounded-xl border border-slate-200 p-4">
                    <h4 className="text-xs font-bold text-[#14243A]">
                      {offence.offenceName} — {offence.source?.actName} § {offence.provision?.section}
                    </h4>
                    <p className="mt-1 text-xs text-slate-700">{offence.explanation}</p>
                    <ul className="mt-3 space-y-2 text-xs text-slate-600">
                      {offence.ingredients?.map((ingredient, ingredientIndex) => (
                        <li key={`${ingredient.ingredient}-${ingredientIndex}`}>
                          <strong>Ingredient:</strong> {ingredient.ingredient}
                          <p>Potentially relevant user facts: {ingredient.supportingFactIds?.join(', ') || 'None identified'}</p>
                          {ingredient.missingOrContradictingFacts?.length > 0 && (
                            <p>Missing/contradicting: {ingredient.missingOrContradictingFacts.join('; ')}</p>
                          )}
                        </li>
                      ))}
                    </ul>
                    <p className="mt-2 text-[10px] font-semibold text-amber-700">{offence.status.replaceAll('_', ' ')}</p>
                    {offence.missingOrContradictingFacts?.length > 0 && (
                      <div className="mt-2">
                        <strong className="text-[11px] text-slate-700">Missing or contradictory facts</strong>
                        <TextList items={offence.missingOrContradictingFacts} />
                      </div>
                    )}
                    {offence.evidenceNeeded?.length > 0 && (
                      <div className="mt-2">
                        <strong className="text-[11px] text-slate-700">Evidence to assess</strong>
                        <TextList items={offence.evidenceNeeded} />
                      </div>
                    )}
                    {offence.proceduralRequirements?.length > 0 && (
                      <div className="mt-2">
                        <strong className="text-[11px] text-slate-700">Procedural requirements to verify</strong>
                        <ul className="mt-1 space-y-2 text-xs text-slate-600">
                          {offence.proceduralRequirements.map((requirement, requirementIndex) => (
                            <li key={`${requirement.description}-${requirementIndex}`}>
                              {requirement.description}
                              {requirement.legalBasis?.map((basis) => (
                                <span key={basis.chunkId} className="ml-1 font-semibold text-[#315E91]">
                                  ({basis.actName} § {basis.section}; source {basis.chunkId})
                                </span>
                              ))}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <SourceLabel source={offence.source} />
                  </article>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">No source-backed potential offence was identified. This does not establish that no offence occurred.</p>
            )}
          </ReportSection>

          <ReportSection title="E. Possible Defence Arguments and Legal Safeguards">
            <p className="text-xs leading-relaxed text-slate-600">{report.defenceAnalysisSummary}</p>
            {report.defences?.length ? (
              <div className="space-y-3">
                {report.defences.map((defence, index) => (
                  <article key={`${index}-${defence.argument}`} className="rounded-xl border border-slate-200 p-4">
                    <p className="text-xs leading-relaxed text-slate-700">{defence.argument}</p>
                    {defence.legalBasis?.map((basis) => (
                      <p key={basis.chunkId} className="mt-2 text-xs font-semibold text-[#315E91]">
                        {basis.actName} § {basis.section} — {basis.heading}
                        <SourceLabel source={basis} />
                      </p>
                    ))}
                    <p className="mt-2 text-[10px] font-semibold text-emerald-700">{defence.status.replaceAll('_', ' ')}</p>
                    {defence.applicabilityConditions?.length > 0 && (
                      <div className="mt-2">
                        <strong className="text-[11px] text-slate-700">Conditions</strong>
                        <TextList items={defence.applicabilityConditions} />
                      </div>
                    )}
                    {defence.supportingFactIds?.length > 0 && (
                      <p className="mt-2 text-xs text-slate-600">
                        Supporting user facts: {defence.supportingFactIds.join(', ')}
                      </p>
                    )}
                    {defence.weakeningFacts?.length > 0 && (
                      <div className="mt-2">
                        <strong className="text-[11px] text-slate-700">Facts that may weaken this argument</strong>
                        <TextList items={defence.weakeningFacts} />
                      </div>
                    )}
                    {defence.additionalFactsNeeded?.length > 0 && (
                      <div className="mt-2">
                        <strong className="text-[11px] text-slate-700">Additional facts needed</strong>
                        <TextList items={defence.additionalFactsNeeded} />
                      </div>
                    )}
                    {defence.relatedJudgments?.map((judgment) => (
                      <p key={judgment.chunkId} className="mt-2 text-[10px] text-slate-500">
                        Related retrieved judgment: {judgment.caseName} · {judgment.citation}
                      </p>
                    ))}
                  </article>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">No defence was asserted without a retrieved legal basis or relevant judgment.</p>
            )}
          </ReportSection>

          <ReportSection title="F. Evidence Required">
            <TextList items={report.evidenceRequired} />
          </ReportSection>

          <ReportSection title="G. Relevant Acts, Sections, and Temporal Applicability">
            <div className="space-y-2">
              {report.statutoryReferences?.map((reference) => (
                <div key={reference.chunkId} className="rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
                  <strong>{reference.actName} § {reference.section}</strong>
                  {reference.heading ? ` — ${reference.heading}` : ''}
                  <SourceLabel source={reference} />
                </div>
              ))}
              {report.statutoryApplicability?.transitionProvisions?.map((reference) => (
                <div key={reference.chunkId} className="rounded-lg bg-amber-50 p-3 text-xs text-slate-700">
                  <strong>Transition / savings: {reference.actName} § {reference.section}</strong>
                  <SourceLabel source={reference} />
                </div>
              ))}
              <div className="rounded-lg border border-slate-200 p-3 text-xs text-slate-700">
                <p><strong>Conduct date:</strong> {report.statutoryApplicability?.allegedConductDate || 'Not established'}</p>
                <p><strong>Starting-point substantive code:</strong> {report.statutoryApplicability?.criminalSubstantiveCode}</p>
                <p className="mt-1">{report.statutoryApplicability?.criminalSubstantiveNote}</p>
                <p className="mt-1">{report.statutoryApplicability?.note}</p>
                <p className="mt-2 text-[10px] text-amber-700">
                  Procedure/evidence applicability: {report.statutoryApplicability?.proceduralCodeApplicability}; {report.statutoryApplicability?.evidenceCodeApplicability}
                </p>
              </div>
            </div>
          </ReportSection>

          <ReportSection title="H. Relevant Judgments and Precedents">
            {report.judgments?.length ? (
              <div className="space-y-3">
                {report.judgments.map((judgment) => (
                  <article key={judgment.chunkId} className="rounded-xl border border-slate-200 p-4">
                    <h4 className="text-xs font-bold text-[#14243A]">{judgment.caseName}</h4>
                    <p className="mt-1 text-[11px] text-slate-600">
                      {judgment.court} · {judgment.decisionDate || 'Date unavailable'} · {judgment.citation}
                    </p>
                    <p className="mt-2 text-xs text-slate-700"><strong>Principle:</strong> {judgment.principle}</p>
                    <p className="mt-1 text-xs text-slate-700"><strong>Relevance:</strong> {judgment.relevance}</p>
                    <p className="mt-2 text-[10px] text-amber-700">
                      {judgment.authorityClassification} · {judgment.verificationStatus.replaceAll('_', ' ')}
                    </p>
                    <SourceLabel source={judgment} />
                  </article>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">No relevant judgment was returned from the available corpus. No citation has been inferred.</p>
            )}
          </ReportSection>

          <ReportSection title="I. Contradictions, Uncertainties, and Alternative Interpretations">
            <TextList items={report.extractedFacts?.missingOrContradictoryFacts} emptyText="No contradictions were expressly extracted." />
            <TextList items={report.uncertainties} />
          </ReportSection>

          <ReportSection title="J. Overall Legal Research Summary">
            <div className="flex items-start gap-2 text-xs leading-relaxed text-slate-700">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#315E91]" />
              <p>{report.overallSummary}</p>
            </div>
          </ReportSection>

          <ReportSection title="K. Source References and Verification Status">
            <p className="text-xs leading-relaxed text-slate-600">
              {report.sourcesAndVerification?.disclosure}
            </p>
            <div className="space-y-2">
              {report.sourcesAndVerification?.statutes?.map((source) => (
                <p key={source.chunkId} className="break-all text-[10px] text-slate-600">
                  {source.actName} § {source.section} · {source.sourceId} · {source.chunkId} · {source.verificationStatus}
                </p>
              ))}
              {report.sourcesAndVerification?.judgments?.map((source) => (
                <p key={source.chunkId} className="break-all text-[10px] text-slate-600">
                  {source.caseName} · {source.citation} · {source.sourceId || source.chunkId} · {source.verificationStatus}
                </p>
              ))}
              <p className="text-[10px] text-slate-500">
                Retrieval: {report.sourcesAndVerification?.retrieval?.statuteCount} statutory chunks · {report.sourcesAndVerification?.retrieval?.judgmentCount} judgment chunks · {report.sourcesAndVerification?.retrieval?.judgmentMode}
              </p>
              <p className="text-[10px] text-slate-500">
                Generation stages completed: {report.generation?.completedStages?.join(', ') || 'none reported'} ·
                Qdrant-backed chunks returned: {report.sourcesAndVerification?.retrieval?.qdrantStatuteChunksReturned || 0} statutory,
                {' '}{report.sourcesAndVerification?.retrieval?.qdrantJudgmentChunksReturned || 0} judgment
              </p>
              <p className="text-[10px] text-slate-500">
                Structured citations matched: {report.sourcesAndVerification?.citationVerification?.allStructuredStatutesMatchedRetrievedSource ? 'Yes' : 'No'} · Unsupported model references rejected: {report.sourcesAndVerification?.citationVerification?.unsupportedModelReferencesRejected}
              </p>
              {report.requestId && (
                <p className="break-all text-[10px] text-slate-500">Request ID: {report.requestId}</p>
              )}
            </div>
          </ReportSection>
        </div>
      )}
    </div>
  );
}
