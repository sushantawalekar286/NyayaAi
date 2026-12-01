import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import User from '../src/models/User.js';
import Case from '../src/models/Case.js';
import Document from '../src/models/Document.js';
import EvidenceItem from '../src/models/EvidenceItem.js';
import TimelineEvent, { TIMELINE_EVENT_TYPES, TIMELINE_SOURCES, DATE_CERTAINTIES } from '../src/models/TimelineEvent.js';
import CaseParty, { CASE_PARTY_ROLES, CASE_PARTY_ENTITY_TYPES, CASE_PARTY_SOURCES } from '../src/models/CaseParty.js';
import CaseIssue, { CASE_ISSUE_CATEGORIES, CASE_ISSUE_STATUSES, CASE_ISSUE_PRIORITIES } from '../src/models/CaseIssue.js';
import CaseIntelligenceReport, { CASE_INTELLIGENCE_REPORT_STATUSES, CASE_INTELLIGENCE_GENERATION_MODES } from '../src/models/CaseIntelligenceReport.js';

const TEST_DB_URI = 'mongodb://localhost:27017/nyaya_ai_case_models_test';

let testUser = null;
let testUser2 = null;
let testCase1 = null;
let testCase2 = null;
let testDocCase1 = null;
let testDocCase2 = null;
let testEvidenceCase1 = null;

describe('Phase 9 Step 2: Case Intelligence Data Models & Extended Schemas', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(TEST_DB_URI, { serverSelectionTimeoutMS: 5000 });
    }

    // Clean test collections
    await User.deleteMany({});
    await Case.deleteMany({});
    await Document.deleteMany({});
    await EvidenceItem.deleteMany({});
    await TimelineEvent.deleteMany({});
    await CaseParty.deleteMany({});
    await CaseIssue.deleteMany({});
    await CaseIntelligenceReport.deleteMany({});

    // Create test users
    const passHash = await User.hashPassword('Pass@123456');
    testUser = await User.create({
      fullName: 'Adv. Ananya Roy',
      email: 'ananya.roy@delhibar.org.in',
      passwordHash: passHash,
      role: 'Lawyer',
    });

    testUser2 = await User.create({
      fullName: 'Vikram Malhotra',
      email: 'vikram.m@nyaya.test',
      passwordHash: passHash,
      role: 'Citizen',
    });

    // Create primary case 1
    testCase1 = await Case.create({
      ownerId: testUser._id,
      caseRefNumber: 'NY-2024-DEL-P901',
      title: 'Apex Builders Pvt Ltd v. Delhi Development Authority',
      court: 'High Court of Delhi',
      caseType: 'Commercial Arbitration',
      status: 'Active',
      clientName: 'Apex Builders Pvt Ltd',
      opposingParty: 'Delhi Development Authority',
    });

    // Create secondary case 2 (for cross-case testing)
    testCase2 = await Case.create({
      ownerId: testUser2._id,
      caseRefNumber: 'NY-2024-DEL-P902',
      title: 'State of NCT of Delhi v. Ramesh Kumar',
      court: 'Tis Hazari District Court',
      caseType: 'Criminal',
      status: 'Active',
      clientName: 'State of NCT of Delhi',
      opposingParty: 'Ramesh Kumar',
    });

    // Create test document for Case 1
    testDocCase1 = await Document.create({
      caseId: testCase1._id,
      ownerId: testUser._id,
      fileName: 'Concession_Agreement_2021.pdf',
      fileSizeBytes: 1048576,
      mimeType: 'application/pdf',
      storageKey: 'user-docs/usr_1/case_1/doc_1/Concession_Agreement_2021.pdf',
      sha256Hash: 'a'.repeat(64),
      documentCategory: 'CONTRACT',
    });

    // Create test document for Case 2 (to trigger cross-case violations)
    testDocCase2 = await Document.create({
      caseId: testCase2._id,
      ownerId: testUser2._id,
      fileName: 'FIR_102_2024.pdf',
      fileSizeBytes: 524288,
      mimeType: 'application/pdf',
      storageKey: 'user-docs/usr_2/case_2/doc_2/FIR_102_2024.pdf',
      sha256Hash: 'b'.repeat(64),
      documentCategory: 'FIR',
    });

    // Create test evidence for Case 1
    testEvidenceCase1 = await EvidenceItem.create({
      caseId: testCase1._id,
      documentId: testDocCase1._id,
      exhibitNumber: 'Exhibit C-1',
      title: 'Original Concession Agreement',
      evidenceType: 'Contract',
      admissibilityStatus: 'Admitted',
    });
  });

  after(async () => {
    await User.deleteMany({});
    await Case.deleteMany({});
    await Document.deleteMany({});
    await EvidenceItem.deleteMany({});
    await TimelineEvent.deleteMany({});
    await CaseParty.deleteMany({});
    await CaseIssue.deleteMany({});
    await CaseIntelligenceReport.deleteMany({});
    await mongoose.disconnect();
  });

  // =========================================================================
  // 1. CaseParty Model Tests
  // =========================================================================
  describe('1. CaseParty Model Tests (Collection #26)', () => {
    it('should create a valid manual party record with full attributes', async () => {
      const party = await CaseParty.create({
        caseId: testCase1._id,
        ownerId: testUser._id,
        name: 'Delhi Development Authority',
        role: 'Respondent',
        entityType: 'Government Authority',
        description: 'Statutory planning and land development authority',
        contactInfo: {
          phone: '+91-11-24690000',
          email: 'vc@dda.org.in',
          address: 'Vikas Sadan, INA, New Delhi - 110023',
        },
        representedBy: 'Standing Counsel for DDA',
        source: 'manual',
        isProvenFact: false,
      });

      assert.ok(party._id);
      assert.equal(party.name, 'Delhi Development Authority');
      assert.equal(party.role, 'Respondent');
      assert.equal(party.entityType, 'Government Authority');
      assert.equal(party.source, 'manual');
      assert.equal(party.isVerified, true, 'Manual parties should default to isVerified: true');
    });

    it('should create an AI-extracted party that defaults to unverified', async () => {
      const party = await CaseParty.create({
        caseId: testCase1._id,
        ownerId: testUser._id,
        name: 'Sh. M.K. Bansal (Chief Engineer)',
        role: 'Witness',
        entityType: 'Individual',
        source: 'ai_extracted',
        sourceDocumentId: testDocCase1._id,
        sourcePageNumber: 4,
        sourceExcerpt: 'Chief Engineer Sh. M.K. Bansal certified site inspection on 14.03.2022',
        confidence: 0.92,
        allegationsOrClaims: [
          {
            summary: 'Certified that handover was delayed by 180 days',
            documentId: testDocCase1._id,
            pageNumber: 4,
            isProvenFact: false,
          },
        ],
      });

      assert.ok(party._id);
      assert.equal(party.source, 'ai_extracted');
      assert.equal(party.isVerified, false, 'AI-extracted party must default to isVerified: false');
      assert.equal(party.confidence, 0.92);
      assert.equal(party.associatedClaims.length, 1);
      assert.equal(party.associatedClaims[0].isProvenFact, false, 'Presumption of innocence must be preserved');
    });

    it('should reject party creation without required name', async () => {
      await assert.rejects(
        CaseParty.create({
          caseId: testCase1._id,
          ownerId: testUser._id,
          role: 'Petitioner',
        }),
        /Party name is required/
      );
    });

    it('should reject party creation with unauthorized role', async () => {
      await assert.rejects(
        CaseParty.create({
          caseId: testCase1._id,
          ownerId: testUser._id,
          name: 'Some Person',
          role: 'KingPin', // Invalid role
        }),
        /is not an authorized legal party role/
      );
    });

    it('should reject party creation with unauthorized entityType', async () => {
      await assert.rejects(
        CaseParty.create({
          caseId: testCase1._id,
          ownerId: testUser._id,
          name: 'Some Person',
          role: 'Advocate',
          entityType: 'Extraterrestrial', // Invalid entity type
        }),
        /is not an authorized entity type/
      );
    });

    it('should reject cross-case document reference in CaseParty', async () => {
      await assert.rejects(
        CaseParty.create({
          caseId: testCase1._id, // Belongs to Case 1
          ownerId: testUser._id,
          name: 'Suspect X',
          role: 'Accused',
          source: 'ai_extracted',
          sourceDocumentId: testDocCase2._id, // Belongs to Case 2!
        }),
        /Cross-case reference violation: sourceDocumentId belongs to a different case/
      );
    });
  });

  // =========================================================================
  // 2. CaseIssue Model Tests
  // =========================================================================
  describe('2. CaseIssue Model Tests (Collection #27)', () => {
    it('should create a valid manual legal issue with statutory provisions', async () => {
      const issue = await CaseIssue.create({
        caseId: testCase1._id,
        ownerId: testUser._id,
        title: 'Patent Illegality under Section 34(2A)',
        description: 'Whether the sole arbitrator committed patent illegality by awarding liquidated damages contrary to contract clause 14.',
        issueCategory: 'Substantive Law',
        status: 'Framed',
        priority: 'High',
        source: 'manual',
        legalProvisions: [
          {
            statute: 'Arbitration and Conciliation Act, 1996',
            section: 'Section 34(2A)',
            title: 'Patent Illegality',
            statutoryVersion: 'SPECIAL_ACT',
            applicabilityRationale: 'Award violates terms of contract.',
          },
        ],
        supportingFacts: [
          {
            fact: 'Clause 14 explicitly caps damages at 5% of contract value',
            sourceType: 'document_record',
            documentId: testDocCase1._id,
            pageNumber: 12,
            excerpt: 'Total liquidated damages shall not exceed 5% of contract price.',
          },
        ],
      });

      assert.ok(issue._id);
      assert.equal(issue.title, 'Patent Illegality under Section 34(2A)');
      assert.equal(issue.issueCategory, 'Substantive Law');
      assert.equal(issue.status, 'Framed');
      assert.equal(issue.priority, 'High');
      assert.equal(issue.source, 'manual');
      assert.equal(issue.isVerified, true, 'Manual issues should default to isVerified: true');
      assert.equal(issue.relatedStatutoryProvisions.length, 1);
      assert.equal(issue.relatedStatutoryProvisions[0].statutoryVersion, 'SPECIAL_ACT');
    });

    it('should create an AI-identified issue that defaults to unverified', async () => {
      const issue = await CaseIssue.create({
        caseId: testCase1._id,
        ownerId: testUser._id,
        title: 'Admissibility of Electronic Inspection Reports under BSA 2023',
        description: 'Whether WhatsApp site inspection photographs require certificate under Section 63 BSA.',
        issueCategory: 'Evidentiary Admissibility',
        status: 'Framed',
        source: 'ai_identified',
        relatedEvidenceIds: [testEvidenceCase1._id],
        relatedDocumentIds: [testDocCase1._id],
        uncertaintyNotes: 'Court precedents allow delayed filing of 63 BSA certificate prior to final hearing.',
      });

      assert.ok(issue._id);
      assert.equal(issue.source, 'ai_identified');
      assert.equal(issue.isVerified, false, 'AI-identified issue must default to isVerified: false');
      assert.ok(issue.uncertaintyNotes);
    });

    it('should reject issue creation with unauthorized category', async () => {
      await assert.rejects(
        CaseIssue.create({
          caseId: testCase1._id,
          ownerId: testUser._id,
          title: 'Arbitrary Claim',
          description: 'Description of claim',
          issueCategory: 'Cosmic Justice', // Invalid category
        }),
        /is not a valid legal issue category/
      );
    });

    it('should reject issue creation with unauthorized status', async () => {
      await assert.rejects(
        CaseIssue.create({
          caseId: testCase1._id,
          ownerId: testUser._id,
          title: 'Arbitrary Claim',
          description: 'Description of claim',
          issueCategory: 'Substantive Law',
          status: 'Totally Won', // Invalid status
        }),
        /is not a valid issue status/
      );
    });

    it('should reject cross-case document reference in CaseIssue', async () => {
      await assert.rejects(
        CaseIssue.create({
          caseId: testCase1._id,
          ownerId: testUser._id,
          title: 'Contested FIR Allegation',
          description: 'Cross case doc test',
          issueCategory: 'Procedural Compliance',
          relatedDocumentIds: [testDocCase2._id], // Doc belongs to Case 2!
        }),
        /Cross-case reference violation: relatedDocumentId belongs to a different case/
      );
    });
  });

  // =========================================================================
  // 3. CaseIntelligenceReport Model Tests
  // =========================================================================
  describe('3. CaseIntelligenceReport Model Tests (Collection #28)', () => {
    it('should create a valid report metadata document with versioning', async () => {
      const report = await CaseIntelligenceReport.create({
        caseId: testCase1._id,
        ownerId: testUser._id,
        version: 1,
        status: 'completed',
        generationMode: 'gemini',
        model: 'gemini-1.5-pro',
        storageKey: 'user-cases/usr_1/case_1/case-intelligence-v1.json',
        sourceDocumentIds: [testDocCase1._id],
        summaryOverview: {
          background: 'Commercial arbitration matter challenging arbitral award.',
          caseTheory: 'Respondent committed patent illegality by breaching contract terms.',
          keyStrengths: ['Unambiguous delay certified by Independent Engineer'],
          keyVulnerabilities: ['Delay in issuing statutory force majeure notice'],
          recommendedNextSteps: ['Procure Section 63 BSA certificate for digital logs'],
        },
        contradictionsSummary: [
          {
            topic: 'Site Handover Date Conflict',
            description: 'Contract mentions 12.01.2021; Respondent letter claims 15.03.2021',
            severity: 'high',
            involvedDocumentIds: [testDocCase1._id],
          },
        ],
        missingInformationSummary: [
          {
            item: 'Independent Engineer Certificate #4',
            significance: 'Required to substantiate completion of milestone 2',
            recommendedAction: 'Issue notice to produce under BSA',
          },
        ],
        aiExecutionMetadata: {
          promptTokens: 1250,
          completionTokens: 450,
          executionTimeMs: 3820,
          isFallback: false,
        },
      });

      assert.ok(report._id);
      assert.equal(report.version, 1);
      assert.equal(report.status, 'completed');
      assert.equal(report.generationMode, 'gemini');
      assert.equal(report.sourceDocumentCount, 1);
      assert.equal(report.contradictionCount, 1);
      assert.equal(report.missingInformationCount, 1);
      assert.ok(report.completedAt, 'completed status should auto-populate completedAt');
      assert.equal(report.aiExecutionMetadata.isFallback, false);
    });

    it('should create a deterministic fallback report and flag isFallback: true', async () => {
      const fallbackReport = await CaseIntelligenceReport.create({
        caseId: testCase1._id,
        ownerId: testUser._id,
        version: 2,
        status: 'completed',
        generationMode: 'deterministic_fallback',
        model: 'rule_based_deterministic_fallback',
        storageKey: 'user-cases/usr_1/case_1/case-intelligence-v2-fallback.json',
        sourceDocumentIds: [testDocCase1._id],
        summaryOverview: {
          background: 'Rule-based synthesis generated without live Gemini connection.',
          caseTheory: 'Heuristic analysis of procedural milestone timeline.',
        },
      });

      assert.ok(fallbackReport._id);
      assert.equal(fallbackReport.generationMode, 'deterministic_fallback');
      assert.equal(fallbackReport.aiExecutionMetadata.isFallback, true, 'Fallback mode must set isFallback: true');
    });

    it('should reject report creation with invalid status', async () => {
      await assert.rejects(
        CaseIntelligenceReport.create({
          caseId: testCase1._id,
          ownerId: testUser._id,
          version: 3,
          status: 'halfway_done', // Invalid status
          storageKey: 'some-key.json',
        }),
        /is not a valid report status/
      );
    });

    it('should reject report creation without required storageKey', async () => {
      await assert.rejects(
        CaseIntelligenceReport.create({
          caseId: testCase1._id,
          ownerId: testUser._id,
          version: 3,
          status: 'pending',
        }),
        /Object storage key is required/
      );
    });

    it('should reject cross-case document linkage in CaseIntelligenceReport', async () => {
      await assert.rejects(
        CaseIntelligenceReport.create({
          caseId: testCase1._id,
          ownerId: testUser._id,
          version: 3,
          status: 'processing',
          storageKey: 'key.json',
          sourceDocumentIds: [testDocCase2._id], // Document belongs to Case 2!
        }),
        /Cross-case reference violation: source document belongs to a different case/
      );
    });
  });

  // =========================================================================
  // 4. Extended Case Model Tests
  // =========================================================================
  describe('4. Extended Case Model Tests (Collection #5)', () => {
    it('should assign default intelligenceStatus: "not_generated" to newly created cases', async () => {
      const newCase = await Case.create({
        ownerId: testUser._id,
        caseRefNumber: 'NY-2024-DEL-P903',
        title: 'M/s Horizon Ventures v. Registrar of Companies',
        court: 'NCLT New Delhi Bench',
        caseType: 'Commercial Arbitration',
        clientName: 'M/s Horizon Ventures',
        opposingParty: 'Registrar of Companies',
      });

      assert.ok(newCase._id);
      assert.equal(newCase.intelligenceStatus, 'not_generated');
      assert.equal(newCase.lastAnalyzedAt, null);
      assert.equal(newCase.activeIntelligenceReportId, null);
    });

    it('should allow updating intelligenceStatus to valid lifecycle stages', async () => {
      const caseDoc = await Case.findOne({ caseRefNumber: 'NY-2024-DEL-P903' });
      assert.ok(caseDoc);

      caseDoc.intelligenceStatus = 'processing';
      await caseDoc.save();
      assert.equal(caseDoc.intelligenceStatus, 'processing');

      caseDoc.intelligenceStatus = 'completed';
      caseDoc.lastAnalyzedAt = new Date();
      await caseDoc.save();
      assert.equal(caseDoc.intelligenceStatus, 'completed');
      assert.ok(caseDoc.lastAnalyzedAt);
    });

    it('should reject invalid intelligenceStatus value on Case', async () => {
      const caseDoc = await Case.findOne({ caseRefNumber: 'NY-2024-DEL-P903' });
      caseDoc.intelligenceStatus = 'super_smart'; // Invalid status

      await assert.rejects(
        caseDoc.save(),
        /is not a valid case intelligence status/
      );
    });
  });

  // =========================================================================
  // 5. Extended TimelineEvent Model Tests
  // =========================================================================
  describe('5. Extended TimelineEvent Model Tests (Collection #9)', () => {
    it('should default source to "manual" and isVerified to true for standard event creation', async () => {
      const event = await TimelineEvent.create({
        caseId: testCase1._id,
        eventDate: new Date('2024-04-10'),
        title: 'Notice of Dispute Dispatched',
        description: 'Claimant issued statutory dispute notice under Clause 22.',
        eventType: 'Notice Issued',
      });

      assert.ok(event._id);
      assert.equal(event.source, 'manual');
      assert.equal(event.isVerified, true, 'Manual timeline events must default to isVerified: true');
      assert.equal(event.confidence, 1.0);
      assert.equal(event.dateCertainty, 'exact');
    });

    it('should set isVerified: false by default for ai_extracted timeline events', async () => {
      const aiEvent = await TimelineEvent.create({
        caseId: testCase1._id,
        eventDate: new Date('2024-01-15'),
        title: 'Alleged Handover Failure',
        description: 'Extracted statement alleging failure to provide clear site access.',
        eventType: 'Incident',
        source: 'ai_extracted',
        documentId: testDocCase1._id,
        pageNumber: 3,
        sourceExcerpt: 'On or about 15th January 2021, respondent failed to clear encumbrances...',
        confidence: 0.88,
        dateCertainty: 'approximate',
      });

      assert.ok(aiEvent._id);
      assert.equal(aiEvent.source, 'ai_extracted');
      assert.equal(aiEvent.isVerified, false, 'AI-extracted timeline events must default to isVerified: false');
      assert.equal(aiEvent.dateCertainty, 'approximate');
      assert.equal(aiEvent.confidence, 0.88);
    });

    it('should allow an advocate to verify an AI-extracted timeline event', async () => {
      const event = await TimelineEvent.findOne({ title: 'Alleged Handover Failure' });
      assert.ok(event);
      assert.equal(event.isVerified, false);

      event.isVerified = true;
      event.verifiedBy = testUser._id;
      await event.save();

      assert.equal(event.isVerified, true);
      assert.ok(event.verifiedAt);
      assert.equal(event.verifiedBy.toString(), testUser._id.toString());
    });

    it('should reject invalid timeline event source enum', async () => {
      await assert.rejects(
        TimelineEvent.create({
          caseId: testCase1._id,
          eventDate: new Date(),
          title: 'Meeting',
          description: 'Desc',
          eventType: 'Hearing',
          source: 'rumor_mill', // Invalid source
        }),
        /is not a valid timeline event source/
      );
    });

    it('should reject invalid dateCertainty enum', async () => {
      await assert.rejects(
        TimelineEvent.create({
          caseId: testCase1._id,
          eventDate: new Date(),
          title: 'Meeting',
          description: 'Desc',
          eventType: 'Hearing',
          dateCertainty: 'maybe_tomorrow', // Invalid date certainty
        }),
        /is not a valid date certainty/
      );
    });

    it('should reject cross-case document reference in TimelineEvent', async () => {
      await assert.rejects(
        TimelineEvent.create({
          caseId: testCase1._id,
          eventDate: new Date(),
          title: 'Cross Case Event',
          description: 'Testing cross case doc',
          eventType: 'Pleading Filed',
          documentId: testDocCase2._id, // Belongs to Case 2!
        }),
        /Cross-case reference violation: documentId belongs to a different case/
      );
    });
  });
});
