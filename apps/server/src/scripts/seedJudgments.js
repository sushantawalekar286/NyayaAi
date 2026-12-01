import mongoose from 'mongoose';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import LegalSource from '../models/LegalSource.js';
import Judgment from '../models/Judgment.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_JUDGMENTS_DIR = path.resolve(
  __dirname,
  '../../../../data/legal-corpus/raw/supreme-court-judgments'
);

const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/nyaya_ai';

export function resolveJudgmentsDir() {
  if (fs.existsSync(DEFAULT_JUDGMENTS_DIR)) {
    return DEFAULT_JUDGMENTS_DIR;
  }
  return path.resolve(process.cwd(), 'data/legal-corpus/raw/supreme-court-judgments');
}

function detectMissingProvenance(data) {
  const missing = [];
  if (!data.sourceUrl) missing.push('sourceUrl');
  if (!data.neutralCitation) missing.push('neutralCitation');
  if (!data.officialCitation) missing.push('officialCitation');
  if (!data.caseNumber) missing.push('caseNumber');
  if (!data.sourcePdf && !data.pdfUrl) missing.push('primaryPdfSource');
  return missing;
}

/**
 * Idempotent, conflict-aware judgment seeding planner.
 * When dryRun=true, performs ZERO writes to MongoDB (read-only queries + in-memory Mongoose validation only).
 */
export async function runJudgmentSeedPlan({ dryRun = true, quiet = false } = {}) {
  const judgmentsDir = resolveJudgmentsDir();
  const report = {
    dryRun,
    judgmentsDir,
    filesDiscovered: 0,
    recordsParsed: 0,
    recordsValidated: 0,
    wouldInsert: 0,
    wouldSkip: 0,
    conflicts: 0,
    inserted: 0,
    skipped: 0,
    validationErrors: [],
    items: [],
  };

  if (!fs.existsSync(judgmentsDir)) {
    if (!quiet) console.warn('[SeedJudgments] Directory not found:', judgmentsDir);
    return report;
  }

  const files = fs.readdirSync(judgmentsDir).filter((f) => f.endsWith('.json')).sort();
  report.filesDiscovered = files.length;
  if (!quiet) console.log(`[SeedJudgments] Discovered ${files.length} judgment JSON files (${dryRun ? 'DRY RUN' : 'APPLY'}).`);

  for (const file of files) {
    const filePath = path.join(judgmentsDir, file);
    const content = fs.readFileSync(filePath, 'utf8');
    const hash = crypto.createHash('sha256').update(content).digest('hex');
    const data = JSON.parse(content);
    report.recordsParsed += 1;

    const missingProvenance = detectMissingProvenance(data);
    // Preserve honest provenance: if primary sourceUrl/PDF verification evidence is absent,
    // default new records to PENDING_VERIFICATION rather than assuming VERIFIED.
    const plannedVerificationStatus =
      data.sourceUrl && (data.sourcePdf || data.pdfUrl)
        ? data.verificationStatus || 'VERIFIED'
        : 'PENDING_VERIFICATION';

    const storageKey = `legal-corpus/judgments/supreme-court/${file}`;
    const existingSource = await LegalSource.findOne({ storageKey }).lean();

    const query = data.neutralCitation
      ? { neutralCitation: String(data.neutralCitation).toUpperCase().trim() }
      : { officialCitation: String(data.officialCitation).trim() };

    const existingJudgment = await Judgment.findOne(query).lean();

    const candidateDoc = {
      sourceId: existingSource?._id || new mongoose.Types.ObjectId(),
      caseName: data.caseName,
      court: data.court,
      neutralCitation: data.neutralCitation || null,
      officialCitation: data.officialCitation,
      caseNumber: data.caseNumber || null,
      judgmentDate: new Date(data.judgmentDate),
      benchMembers: data.benchMembers,
      decisionOutcome: data.decisionOutcome,
      ratioDecidendi: data.ratioDecidendi,
      statutoryProvisionsCited: data.statutoryProvisionsCited || [],
      facts: data.facts,
      issues: data.issues || [],
      courtReasoning: data.courtReasoning,
      precedentsCited: data.precedentsCited || [],
      authoritativeParagraphs: data.authoritativeParagraphs || [],
      precedentClassification: data.precedentClassification || 'binding',
      sourceFile: file,
      sourceHash: hash,
      verificationStatus: plannedVerificationStatus,
    };

    const validationErr = new Judgment(candidateDoc).validateSync();
    if (validationErr) {
      report.validationErrors.push({ file, error: validationErr.message });
      report.items.push({
        file,
        neutralCitation: data.neutralCitation || null,
        officialCitation: data.officialCitation,
        action: 'validation_failed',
        missingProvenance,
        error: validationErr.message,
      });
      continue;
    }
    report.recordsValidated += 1;

    if (!existingJudgment) {
      if (dryRun) {
        report.wouldInsert += 1;
        report.items.push({
          file,
          caseName: data.caseName,
          neutralCitation: data.neutralCitation || null,
          officialCitation: data.officialCitation,
          sourceHash: hash,
          plannedVerificationStatus,
          missingProvenance,
          action: 'would_insert',
        });
      } else {
        let legalSource = existingSource
          ? await LegalSource.findById(existingSource._id)
          : await LegalSource.create({
              sourceTitle: data.sourceTitle || `Supreme Court Judgment - ${data.caseName}`,
              sourceType: data.sourceType || 'Supreme Court Judgment',
              sourceUrl: data.sourceUrl || null,
              issuingAuthority: data.issuingAuthority || 'Supreme Court of India',
              publicationDate: new Date(data.publicationDate || data.judgmentDate),
              documentVersion: '1.0',
              storageKey,
              checksumSha256: hash,
              ingestionStatus: 'indexed',
            });

        candidateDoc.sourceId = legalSource._id;
        await Judgment.create(candidateDoc);
        report.inserted += 1;
        report.items.push({
          file,
          caseName: data.caseName,
          neutralCitation: data.neutralCitation || null,
          officialCitation: data.officialCitation,
          sourceHash: hash,
          plannedVerificationStatus,
          missingProvenance,
          action: 'inserted',
        });
      }
      continue;
    }

    // Existing record found — check for exact duplicate vs conflict (never blindly overwrite)
    const hashMatches = existingJudgment.sourceHash === hash;
    const citationMatches = existingJudgment.officialCitation === data.officialCitation;
    const caseNameMatches = existingJudgment.caseName === data.caseName;

    if (hashMatches && citationMatches && caseNameMatches) {
      if (dryRun) report.wouldSkip += 1;
      else report.skipped += 1;

      report.items.push({
        file,
        caseName: data.caseName,
        neutralCitation: data.neutralCitation || null,
        officialCitation: data.officialCitation,
        existingId: String(existingJudgment._id),
        existingVerificationStatus: existingJudgment.verificationStatus,
        existingSourceLinked: Boolean(existingSource),
        sourceHash: hash,
        missingProvenance,
        action: dryRun ? 'would_skip_duplicate' : 'skipped_duplicate',
      });
    } else {
      report.conflicts += 1;
      report.items.push({
        file,
        caseName: data.caseName,
        neutralCitation: data.neutralCitation || null,
        officialCitation: data.officialCitation,
        existingId: String(existingJudgment._id),
        existingHash: existingJudgment.sourceHash || null,
        incomingHash: hash,
        missingProvenance,
        action: 'conflict_detected',
      });
    }
  }

  return report;
}

/**
 * Legacy helper used by Phase 7 & Phase 10 integration tests against isolated test DBs.
 */
export async function seedJudgments(quiet = false) {
  const judgmentsDir = resolveJudgmentsDir();
  if (!fs.existsSync(judgmentsDir)) {
    if (!quiet) console.warn('[SeedJudgments] Directory not found:', judgmentsDir);
    return [];
  }

  const files = fs.readdirSync(judgmentsDir).filter((f) => f.endsWith('.json'));
  if (!quiet) console.log(`[SeedJudgments] Found ${files.length} judgment JSON files.`);

  const results = [];

  for (const file of files) {
    const filePath = path.join(judgmentsDir, file);
    const content = fs.readFileSync(filePath, 'utf8');
    const hash = crypto.createHash('sha256').update(content).digest('hex');
    const data = JSON.parse(content);

    const storageKey = `legal-corpus/judgments/supreme-court/${file}`;
    let legalSource = await LegalSource.findOne({ storageKey });

    if (!legalSource) {
      legalSource = await LegalSource.create({
        sourceTitle: data.sourceTitle || `Supreme Court Judgment - ${data.caseName}`,
        sourceType: data.sourceType || 'Supreme Court Judgment',
        sourceUrl: data.sourceUrl || null,
        issuingAuthority: data.issuingAuthority || 'Supreme Court of India',
        publicationDate: new Date(data.publicationDate || data.judgmentDate),
        documentVersion: '1.0',
        storageKey,
        checksumSha256: hash,
        ingestionStatus: 'indexed',
      });
      if (!quiet) console.log(`  + Created LegalSource: ${legalSource.sourceTitle}`);
    } else {
      legalSource.checksumSha256 = hash;
      legalSource.ingestionStatus = 'indexed';
      await legalSource.save();
    }

    const query = data.neutralCitation
      ? { neutralCitation: data.neutralCitation }
      : { officialCitation: data.officialCitation };

    const updateDoc = {
      sourceId: legalSource._id,
      caseName: data.caseName,
      court: data.court,
      neutralCitation: data.neutralCitation || null,
      officialCitation: data.officialCitation,
      caseNumber: data.caseNumber || null,
      judgmentDate: new Date(data.judgmentDate),
      benchMembers: data.benchMembers,
      decisionOutcome: data.decisionOutcome,
      ratioDecidendi: data.ratioDecidendi,
      statutoryProvisionsCited: data.statutoryProvisionsCited || [],
      facts: data.facts,
      issues: data.issues || [],
      courtReasoning: data.courtReasoning,
      precedentsCited: data.precedentsCited || [],
      authoritativeParagraphs: data.authoritativeParagraphs || [],
      precedentClassification: data.precedentClassification || 'binding',
      sourceFile: file,
      sourceHash: hash,
      verificationStatus: data.verificationStatus || 'VERIFIED',
    };

    const judgment = await Judgment.findOneAndUpdate(
      query,
      { $set: updateDoc },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    results.push(judgment);
    if (!quiet) {
      console.log(
        `  ✓ Seeded Judgment: ${judgment.caseName} [${judgment.neutralCitation || judgment.officialCitation}]`
      );
    }
  }

  return results;
}

async function main() {
  const isDryRun = !process.argv.includes('--apply');
  console.log(`[SeedJudgments] Connecting to MongoDB (${isDryRun ? 'DRY-RUN' : 'APPLY'})...`);
  await mongoose.connect(mongoUri);

  const report = await runJudgmentSeedPlan({ dryRun: isDryRun, quiet: false });
  console.log(JSON.stringify(report, null, 2));

  await mongoose.disconnect();
}

if (process.argv[1] && process.argv[1].endsWith('seedJudgments.js')) {
  main().catch((err) => {
    console.error('[SeedJudgments] Failed:', err);
    process.exit(1);
  });
}
