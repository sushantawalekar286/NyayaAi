import fs from 'fs';
import path from 'path';
import LegalSource from '../models/LegalSource.js';
import LegalProvision from '../models/LegalProvision.js';
import Judgment from '../models/Judgment.js';

/**
 * Legal Knowledge Database Synchronization Service
 *
 * Implements idempotent persistence for legal sources, statutory provisions,
 * and judgments into MongoDB collections: `legal_sources`, `legal_provisions`, `judgments`.
 */

export const syncLegalSourcesMetadata = async (metadataFilePath = 'data/legal-corpus/metadata/legal-sources.json') => {
  const fullPath = path.resolve(process.cwd(), metadataFilePath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Legal sources metadata not found at: ${fullPath}`);
  }

  const raw = fs.readFileSync(fullPath, 'utf-8');
  const meta = JSON.parse(raw);
  const sources = meta.sources || [];

  const syncedSources = [];

  for (const src of sources) {
    const docData = {
      sourceTitle: src.documentTitle,
      sourceType: src.documentType === 'Constitutional Text' ? 'Constitutional Text' : (src.documentType.includes('Act') ? 'Central Act' : 'Central Act'),
      sourceUrl: src.sourceUrl || null,
      issuingAuthority: src.sourceAuthority || 'Government of India',
      publicationDate: new Date(src.publicationDate || '2023-12-25'),
      documentVersion: src.amendmentDate || '1.0',
      storageKey: src.relativeFilePath,
      ingestionStatus: src.ingestionStatus === 'chunked' ? 'chunked' : 'pending',
      totalChunks: src.totalChunks || 0,
    };

    // Upsert by unique storageKey
    const existing = await LegalSource.findOneAndUpdate(
      { storageKey: src.relativeFilePath },
      { $set: docData },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    syncedSources.push({
      sourceId: src.sourceId,
      mongoId: existing._id,
      title: existing.sourceTitle,
      status: existing.ingestionStatus,
    });
  }

  return syncedSources;
};

export const syncProvisionsFromChunks = async (chunksFilePath, mongoSourceId, actShortCode, actName) => {
  const fullPath = path.resolve(process.cwd(), chunksFilePath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Chunks file not found at: ${fullPath}`);
  }

  const raw = fs.readFileSync(fullPath, 'utf-8');
  const data = JSON.parse(raw);
  const chunks = data.chunks || [];

  if (chunks.length === 0) {
    return { provisionsSynced: 0, operations: 0 };
  }

  // Group chunks by sectionNumber to reconstruct full provision if split
  const sectionMap = new Map();

  for (const chunk of chunks) {
    const secNum = chunk.section_number;
    if (!sectionMap.has(secNum)) {
      sectionMap.set(secNum, {
        sourceId: mongoSourceId,
        actName: chunk.act_name || actName,
        actShortCode: chunk.act_short_code || actShortCode,
        sectionNumber: secNum,
        provisionTitle: chunk.section_heading || `Section ${secNum}`,
        provisionText: chunk.chunk_text.replace(/^\[[^\]]+\]\s*Section\s+[0-9A-Z]+[.:]\s*[^\n]+\n/i, ''),
        effectiveFrom: chunk.effective_from ? new Date(chunk.effective_from) : new Date('2024-07-01'),
        effectiveTo: chunk.effective_to ? new Date(chunk.effective_to) : null,
        isCurrent: !chunk.effective_to,
        crossMappedProvision: chunk.cross_mapped_provision || null,
      });
    }
  }

  const bulkOps = [];
  for (const [secNum, prov] of sectionMap.entries()) {
    bulkOps.push({
      updateOne: {
        filter: { actShortCode: prov.actShortCode, sectionNumber: secNum },
        update: {
          $set: prov,
          $setOnInsert: { createdAt: new Date() },
        },
        upsert: true,
        timestamps: false,
      },
    });
  }

  let result = null;
  if (bulkOps.length > 0) {
    result = await LegalProvision.bulkWrite(bulkOps, { ordered: false });
  }

  return {
    provisionsCount: sectionMap.size,
    upsertedCount: result ? (result.upsertedCount || 0) : 0,
    modifiedCount: result ? (result.modifiedCount || 0) : 0,
    matchedCount: result ? (result.matchedCount || 0) : 0,
  };
};

export const getCorpusStats = async () => {
  const [sourcesCount, provisionsCount, judgmentsCount] = await Promise.all([
    LegalSource.countDocuments(),
    LegalProvision.countDocuments(),
    Judgment.countDocuments(),
  ]);

  const provisionsByAct = await LegalProvision.aggregate([
    { $group: { _id: '$actShortCode', count: { $sum: 1 } } },
    { $sort: { count: -1 } },
  ]);

  return {
    sourcesCount,
    provisionsCount,
    judgmentsCount,
    provisionsByAct,
  };
};
