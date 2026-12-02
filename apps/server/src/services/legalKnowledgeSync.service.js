import fs from 'fs';
import path from 'path';
import readline from 'readline';
import { fileURLToPath } from 'url';
import LegalDataset from '../models/LegalDataset.js';
import SupremeCourtDocument from '../models/SupremeCourtDocument.js';
import IndicLegalQARecord from '../models/IndicLegalQARecord.js';
import { CORPUS_IDS } from '../constants/legalCorpus.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../../../..');

const METADATA_DIR = path.join(REPO_ROOT, 'data', 'legal-corpus', 'metadata');
const PROCESSED_KB_DIR = path.join(REPO_ROOT, 'data', 'legal-corpus', 'processed', 'supreme-court-kb');

const readJsonIfExists = (filePath) => {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch {
    return null;
  }
};

export const syncKnowledgeBaseDatasetsToMongo = async () => {
  const discovery = readJsonIfExists(path.join(METADATA_DIR, 'dataset-discovery-report.json'));
  const licenses = readJsonIfExists(path.join(METADATA_DIR, 'kb-license-config.json'));
  const state = readJsonIfExists(path.join(METADATA_DIR, 'sc-kb-state.json'));

  const scLic = licenses?.datasets?.kaggle_sc_judgments || {};
  const qaLic = licenses?.datasets?.indic_legal_qa || {};
  const scDisc = discovery?.supremeCourtJudgments || {};
  const qaDisc = discovery?.indicLegalQA || {};
  const totals = state?.totals || {};

  const upserts = [
    {
      datasetId: 'kaggle_sc_judgments',
      datasetName: scLic.datasetName || 'Indian Supreme Court Judgments',
      sourceUrl:
        scLic.sourceUrl || 'https://www.kaggle.com/datasets/vangap/indian-supreme-court-judgments',
      licenseId: scLic.licenseId || 'CC BY-NC-SA 4.0',
      attribution:
        scLic.attribution ||
        'Indian Supreme Court Judgments dataset (Kaggle compilation, CC BY-NC-SA 4.0).',
      commercialUseAllowed: false,
      redistributionAllowed: Boolean(scLic.redistributionAllowed),
      deploymentApproved: Boolean(scLic.deploymentApproved),
      approvedBy: scLic.approvedBy || null,
      approvedAt: scLic.approvedAt ? new Date(scLic.approvedAt) : null,
      approvalNotes: scLic.approvalNotes || null,
      corpusId: CORPUS_IDS.ACADEMIC,
      eligibleCorpora: Array.isArray(scLic.eligibleCorpora) ? scLic.eligibleCorpora : [CORPUS_IDS.ACADEMIC],
      licenseStatus: 'NON_COMMERCIAL_ONLY',
      attributionRequired: true,
      shareAlikeRequired: true,
      permissionEvidenceRef: scLic.permissionEvidenceRef || null,
      lastReviewedAt: scLic.approvedAt ? new Date(scLic.approvedAt) : null,
      lastReviewedBy: scLic.approvedBy || null,
      auditHistory: Array.isArray(scLic.auditHistory) ? scLic.auditHistory : [],
      storagePath: scDisc.path || 'archive.zip',
      totalDiscoveredRecords: Number(scDisc.totalPdfCount || totals.discoveredArchivePdfs || 0),
      totalProcessedRecords: Number(totals.trackedDocuments || 0),
      totalIndexedRecords: Number(totals.indexedDocuments || 0),
      totalFailedRecords: Number(totals.failedDocuments || 0),
      totalChunks: Number(totals.totalChunksGenerated || 0),
      totalVectors: Number(totals.totalVectorsIndexed || 0),
      lastDiscoveredAt: discovery?.generatedAt ? new Date(discovery.generatedAt) : null,
      lastIngestionAt: state?.lastBatchCompletedAt ? new Date(state.lastBatchCompletedAt) : null,
      discoverySnapshot: scDisc.found ? scDisc : null,
    },
    {
      datasetId: 'indic_legal_qa',
      datasetName: qaLic.datasetName || 'IndicLegalQA',
      sourceUrl: qaLic.sourceUrl || 'https://huggingface.co/datasets/L-NLProc/IndicLegalQA',
      licenseId: qaLic.licenseId || 'CC BY 4.0',
      attribution:
        qaLic.attribution ||
        'IndicLegalQA Dataset (CC BY 4.0; secondary QA reference, not binding primary authority).',
      commercialUseAllowed: Boolean(qaLic.commercialUseAllowed && qaLic.permissionEvidenceRef),
      redistributionAllowed: Boolean(qaLic.redistributionAllowed),
      deploymentApproved: qaLic.deploymentApproved !== false,
      approvedBy: qaLic.approvedBy || 'system_academic_cc_by_4_0',
      approvedAt: qaLic.approvedAt ? new Date(qaLic.approvedAt) : null,
      approvalNotes: qaLic.approvalNotes || null,
      corpusId: qaLic.permissionEvidenceRef && qaLic.commercialUseAllowed ? CORPUS_IDS.COMMERCIAL : CORPUS_IDS.ACADEMIC,
      eligibleCorpora: Array.isArray(qaLic.eligibleCorpora) ? qaLic.eligibleCorpora : [CORPUS_IDS.ACADEMIC],
      licenseStatus: qaLic.permissionEvidenceRef && qaLic.commercialUseAllowed ? (qaLic.licenseStatus || 'COMMERCIAL_ALLOWED_VERIFIED') : 'REVIEW_REQUIRED',
      attributionRequired: true,
      shareAlikeRequired: false,
      permissionEvidenceRef: qaLic.permissionEvidenceRef || null,
      lastReviewedAt: qaLic.approvedAt ? new Date(qaLic.approvedAt) : null,
      lastReviewedBy: qaLic.approvedBy || null,
      auditHistory: Array.isArray(qaLic.auditHistory) ? qaLic.auditHistory : [],
      storagePath: 'IndicLegalQA Dataset_10K.json;IndicLegalQA Dataset_10K_Revised.json',
      totalDiscoveredRecords: Number(
        qaDisc?.overlapAnalysis?.mergedUniqueCaseQuestionPairs || totals.qaRecordsProcessed || 0
      ),
      totalProcessedRecords: Number(totals.qaRecordsProcessed || 0),
      totalIndexedRecords: Number(totals.qaVectorsIndexed || 0),
      totalFailedRecords: 0,
      totalChunks: Number(totals.qaRecordsProcessed || 0),
      totalVectors: Number(totals.qaVectorsIndexed || 0),
      lastDiscoveredAt: discovery?.generatedAt ? new Date(discovery.generatedAt) : null,
      lastIngestionAt: state?.lastBatchCompletedAt ? new Date(state.lastBatchCompletedAt) : null,
      discoverySnapshot: qaDisc.found ? qaDisc : null,
    },
  ];

  const saved = [];
  for (const ds of upserts) {
    const doc = await LegalDataset.findOneAndUpdate(
      { datasetId: ds.datasetId },
      { $set: ds },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();
    saved.push(doc);
  }
  return saved;
};

export const syncSupremeCourtDocumentsToMongo = async (limit = 5000) => {
  const docsMap = readJsonIfExists(path.join(METADATA_DIR, 'sc-kb-documents.json'));
  if (!docsMap || typeof docsMap !== 'object') {
    return { synced: 0, upserted: 0, modified: 0 };
  }

  const entries = Object.values(docsMap).slice(0, limit);
  if (entries.length === 0) {
    return { synced: 0, upserted: 0, modified: 0 };
  }

  const bulkOps = [];
  for (const item of entries) {
    if (!item?.internalDocumentId) continue;
    const payload = {
      internalDocumentId: item.internalDocumentId,
      sourceDataset: item.sourceDataset || 'kaggle_sc_judgments',
      originalFilename: item.originalFilename || 'unknown.pdf',
      originalPdfPath: item.originalPdfPath || item.originalFilename || 'unknown.pdf',
      pdfSha256: item.pdfSha256 || null,
      fileSizeBytes: Number(item.fileSizeBytes || 0),
      pageCount: Number(item.pageCount || 0),
      caseNumber: item.caseNumber || null,
      diaryNumber: item.diaryNumber || null,
      petitioner: item.petitioner || null,
      respondent: item.respondent || null,
      petitionerAdvocate: item.petitionerAdvocate || null,
      respondentAdvocate: item.respondentAdvocate || null,
      caseName: item.caseName || null,
      benchMembers: Array.isArray(item.benchMembers) ? item.benchMembers : [],
      judges: Array.isArray(item.judges) ? item.judges : [],
      judgmentDate: item.judgmentDate || null,
      judgmentDates: Array.isArray(item.judgmentDates) ? item.judgmentDates : [],
      neutralCitation: item.neutralCitation || null,
      officialCitation: item.officialCitation || null,
      language: item.language || 'ENG',
      detectedLanguage: item.detectedLanguage || item.language || 'ENG',
      court: item.court || 'Supreme Court of India',
      documentType: item.documentType || 'Supreme Court Judgment',
      sourceUrl: item.sourceUrl || null,
      licenseId: item.licenseId || 'CC BY-NC-SA 4.0',
      corpusId: item.corpusId || CORPUS_IDS.ACADEMIC,
      licenseStatus: item.licenseStatus || 'NON_COMMERCIAL_ONLY',
      commercialUseAllowed: Boolean(item.commercialUseAllowed),
      redistributionAllowed: Boolean(item.redistributionAllowed),
      attributionRequired: item.attributionRequired !== false,
      attributionText: item.attributionText || null,
      shareAlikeRequired: item.shareAlikeRequired !== false,
      permissionEvidenceRef: item.permissionEvidenceRef || null,
      sourceMetadataRecords: Array.isArray(item.sourceMetadataRecords)
        ? item.sourceMetadataRecords
        : [],
      orphanPdfWithoutCsvRow: Boolean(item.orphanPdfWithoutCsvRow),
      duplicateStatus: item.duplicateStatus || 'unique',
      duplicateOfDocumentId: item.duplicateOfDocumentId || null,
      extractionStatus: item.extractionStatus || 'pending',
      extractionMethod: item.extractionMethod || 'pypdf_digital',
      ocrStatus: item.ocrStatus || 'digital_text_extracted',
      ocrMetadata: item.ocrMetadata || null,
      ingestionStatus: item.ingestionStatus || 'pending',
      chunkCount: Number(item.chunkCount || 0),
      indexedVectorCount: Number(item.indexedVectorCount || 0),
      retryCount: Number(item.retryCount || 0),
      lastError: item.lastError || null,
      lastProcessedAt: item.updatedAt ? new Date(item.updatedAt) : new Date(),
    };
    bulkOps.push({
      updateOne: {
        filter: { internalDocumentId: payload.internalDocumentId },
        update: { $set: payload },
        upsert: true,
      },
    });
  }

  let upserted = 0;
  let modified = 0;
  for (let i = 0; i < bulkOps.length; i += 500) {
    const res = await SupremeCourtDocument.bulkWrite(bulkOps.slice(i, i + 500), { ordered: false });
    upserted += res.upsertedCount || 0;
    modified += res.modifiedCount || 0;
  }

  return { synced: bulkOps.length, upserted, modified };
};

export const syncIndicLegalQAToMongo = async (limit = 15000) => {
  const qaFile = path.join(PROCESSED_KB_DIR, 'indic_legal_qa_records.jsonl');
  if (!fs.existsSync(qaFile)) {
    return { synced: 0, upserted: 0, modified: 0 };
  }

  const bulkOps = [];
  const rl = readline.createInterface({
    input: fs.createReadStream(qaFile, { encoding: 'utf-8' }),
    crlfDelay: Infinity,
  });

  for await (const line of rl) {
    if (!line.trim()) continue;
    const item = JSON.parse(line);
    if (!item?.qaId) continue;
    bulkOps.push({
      updateOne: {
        filter: { qaId: item.qaId },
        update: {
          $set: {
            qaId: item.qaId,
            sourceDataset: 'indic_legal_qa',
            licenseId: item.licenseId || 'CC BY 4.0',
            datasetVariant: item.datasetVariant || '10K',
            overlapStatus: item.overlapStatus || 'unique_10k',
            caseName: item.caseName || 'Unknown Case',
            judgmentDate: item.judgmentDate || null,
            referencePdf: item.referencePdf || null,
            matchedDocumentId: item.matchedDocumentId || null,
            hasReliableSourceReference: item.hasReliableSourceReference !== false,
            question: item.question,
            answer: item.answer,
            original10kAnswer: item.original10kAnswer || null,
            revisedAnswer: item.revisedAnswer || null,
            verificationStatus:
              item.verificationStatus || 'SECONDARY_QA_REFERENCE_NOT_PRIMARY_AUTHORITY',
            corpusId: item.corpusId || CORPUS_IDS.ACADEMIC,
            licenseStatus: item.licenseStatus || 'REVIEW_REQUIRED',
            commercialUseAllowed: Boolean(item.commercialUseAllowed),
          },
        },
        upsert: true,
      },
    });
    if (bulkOps.length >= limit) break;
  }

  let upserted = 0;
  let modified = 0;
  for (let i = 0; i < bulkOps.length; i += 500) {
    const res = await IndicLegalQARecord.bulkWrite(bulkOps.slice(i, i + 500), { ordered: false });
    upserted += res.upsertedCount || 0;
    modified += res.modifiedCount || 0;
  }

  return { synced: bulkOps.length, upserted, modified };
};

export const getKnowledgeBaseMongoStats = async () => {
  const [datasets, scCounts, qaTotal, corpusDocCounts, commercialApprovedDatasets] = await Promise.all([
    LegalDataset.find({}).lean(),
    SupremeCourtDocument.aggregate([
      { $group: { _id: '$ingestionStatus', count: { $sum: 1 }, chunks: { $sum: '$chunkCount' }, vectors: { $sum: '$indexedVectorCount' } } },
    ]),
    IndicLegalQARecord.countDocuments(),
    SupremeCourtDocument.aggregate([
      {
        $group: {
          _id: { corpusId: '$corpusId', licenseStatus: '$licenseStatus', status: '$ingestionStatus' },
          count: { $sum: 1 },
          chunks: { $sum: '$chunkCount' },
          vectors: { $sum: '$indexedVectorCount' },
        },
      },
    ]),
    LegalDataset.countDocuments({ commercialUseAllowed: true, licenseStatus: { $in: ['COMMERCIAL_ALLOWED_VERIFIED', 'PUBLIC_DOMAIN_VERIFIED'] } }),
  ]);
  return {
    datasets,
    scStatusBreakdown: scCounts,
    indicLegalQACount: qaTotal,
    dualCorpusBreakdown: corpusDocCounts,
    commercialApprovedDatasets,
  };
};
