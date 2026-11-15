import mongoose from 'mongoose';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import dotenv from 'dotenv';
import LegalSource from '../models/LegalSource.js';
import Judgment from '../models/Judgment.js';

dotenv.config();

const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/nyaya_ai';

export async function seedJudgments(quiet = false) {
  const judgmentsDir = path.resolve(process.cwd(), 'data/legal-corpus/raw/supreme-court-judgments');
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

    // 1. Upsert LegalSource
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

    // 2. Upsert Judgment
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
  console.log('[SeedJudgments] Connecting to MongoDB:', mongoUri);
  await mongoose.connect(mongoUri);
  console.log('[SeedJudgments] Connected successfully.');

  const results = await seedJudgments();

  console.log('\n=============================================');
  console.log(`Successfully seeded ${results.length} Landmark Judgments`);
  console.log('=============================================\n');

  await mongoose.disconnect();
}

// Run directly if invoked via node
if (process.argv[1] && process.argv[1].endsWith('seedJudgments.js')) {
  main().catch((err) => {
    console.error('[SeedJudgments] Failed:', err);
    process.exit(1);
  });
}
