import mongoose from 'mongoose';
import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';
import {
  syncLegalSourcesMetadata,
  syncProvisionsFromChunks,
  getCorpusStats,
} from '../services/legalSync.service.js';

dotenv.config();

const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/nyaya_ai';

async function main() {
  console.log('[LegalSync] Connecting to MongoDB:', mongoUri);
  await mongoose.connect(mongoUri);
  console.log('[LegalSync] Connected successfully.');

  // 1. Sync Sources
  const syncedSources = await syncLegalSourcesMetadata();
  console.log(`[LegalSync] Synced ${syncedSources.length} legal sources.`);

  // 2. Sync Provisions from chunks
  const chunksDir = path.resolve(process.cwd(), 'data/legal-corpus/processed/chunks');
  const files = fs.readdirSync(chunksDir).filter((f) => f.endsWith('_chunks.json'));

  for (const cf of files) {
    const sid = cf.replace('_chunks.json', '');
    const matched = syncedSources.find((s) => s.sourceId === sid);
    if (matched) {
      let actShort = 'ACT';
      if (sid.includes('bns_2023')) actShort = 'BNS';
      else if (sid.includes('bnss_2023')) actShort = 'BNSS';
      else if (sid.includes('bsa_2023')) actShort = 'BSA';
      else if (sid.includes('ipc_1860')) actShort = 'IPC';
      else if (sid.includes('crpc_1973')) actShort = 'CRPC';
      else if (sid.includes('cp_act_2019')) actShort = 'CPA';
      else if (sid.includes('constitution')) actShort = 'COI';

      const res = await syncProvisionsFromChunks(
        path.join(chunksDir, cf),
        matched.mongoId,
        actShort,
        matched.title
      );
      console.log(
        `[LegalSync] ${sid} (${actShort}): ${res.provisionsCount} provisions synced (upserted: ${res.upsertedCount}, modified: ${res.modifiedCount}, matched: ${res.matchedCount})`
      );
    }
  }

  const stats = await getCorpusStats();
  console.log('\n=============================================');
  console.log('NyayaAI Legal Corpus Database Synchronization');
  console.log('=============================================');
  console.log(`Legal Sources: ${stats.sourcesCount}`);
  console.log(`Legal Provisions: ${stats.provisionsCount}`);
  console.log('Provisions breakdown by statutory code:');
  for (const item of stats.provisionsByAct) {
    console.log(`  - ${item._id}: ${item.count} provisions`);
  }
  console.log('=============================================\n');

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('[LegalSync] Synchronization failed:', err);
  process.exit(1);
});
