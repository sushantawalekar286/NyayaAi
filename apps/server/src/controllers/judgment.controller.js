import mongoose from 'mongoose';
import Judgment from '../models/Judgment.js';
import LegalSource from '../models/LegalSource.js';
import {
  searchJudgmentsSemantic,
  findPrecedentsSemantic,
  getJudgmentSummaryFromAi,
} from '../services/ai.service.js';

/**
 * Historical Predecessor Statutory Cross-Mapping Registry
 * Connects modern statutory enactments (BNS, BNSS, BSA) with colonial predecessor codes (IPC, CrPC, IEA).
 */
const STATUTE_CROSS_MAP = {
  BNSS: {
    '35': { act: 'CrPC 1973', section: '41', note: 'Arrest by police without warrant' },
    '35(3)': { act: 'CrPC 1973', section: '41A', note: 'Notice of appearance before police officer' },
    '187': { act: 'CrPC 1973', section: '167', note: 'Procedure when investigation cannot be completed in 24 hours (police custody)' },
    '479': { act: 'CrPC 1973', section: '436A', note: 'Maximum period for which an undertrial prisoner can be detained' },
    '482': { act: 'CrPC 1973', section: '438', note: 'Direction for grant of bail to person apprehending arrest (Anticipatory Bail)' },
    '483': { act: 'CrPC 1973', section: '439', note: 'Special powers of High Court or Court of Session regarding bail' },
  },
  BNS: {
    '103': { act: 'IPC 1860', section: '302', note: 'Punishment for murder' },
    '103(1)': { act: 'IPC 1860', section: '302', note: 'Punishment for murder' },
    '103(2)': { act: 'IPC 1860', section: '302', note: 'Murder by mob lynching / hate violence' },
    '64': { act: 'IPC 1860', section: '376', note: 'Punishment for rape' },
    '115': { act: 'IPC 1860', section: '323', note: 'Voluntarily causing hurt' },
    '303': { act: 'IPC 1860', section: '379', note: 'Punishment for theft' },
  },
  BSA: {
    '63': { act: 'IEA 1872', section: '65B', note: 'Admissibility of electronic records' },
    '24': { act: 'IEA 1872', section: '27', note: 'How much of information received from accused may be proved (Discovery memo)' },
  },
};

/**
 * Reverse mapping: predecessor to modern code
 */
const REVERSE_CROSS_MAP = {
  CRPC: {
    '41': { act: 'BNSS 2023', section: '35' },
    '41A': { act: 'BNSS 2023', section: '35(3)' },
    '167': { act: 'BNSS 2023', section: '187' },
    '436A': { act: 'BNSS 2023', section: '479' },
    '438': { act: 'BNSS 2023', section: '482' },
    '439': { act: 'BNSS 2023', section: '483' },
  },
  IPC: {
    '302': { act: 'BNS 2023', section: '103' },
    '376': { act: 'BNS 2023', section: '64' },
    '323': { act: 'BNS 2023', section: '115' },
    '379': { act: 'BNS 2023', section: '303' },
    '377': { act: 'BNS 2023', section: 'Unconstitutional / Decriminalized per Navtej Johar' },
  },
  IEA: {
    '65B': { act: 'BSA 2023', section: '63' },
    '27': { act: 'BSA 2023', section: '24' },
  },
};

/**
 * Search Judgments (Lexical & Filtered)
 * GET /api/v1/judgments/search
 */
export const searchJudgments = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;

    const filter = {};

    // 1. Court filter
    if (req.query.court) {
      filter.court = req.query.court;
    }

    // 2. Precedent classification filter
    if (req.query.classification) {
      filter.precedentClassification = req.query.classification.toLowerCase();
    }

    // 3. Year range filter
    if (req.query.yearFrom || req.query.yearTo) {
      filter.judgmentDate = {};
      if (req.query.yearFrom) {
        filter.judgmentDate.$gte = new Date(`${req.query.yearFrom}-01-01T00:00:00.000Z`);
      }
      if (req.query.yearTo) {
        filter.judgmentDate.$lte = new Date(`${req.query.yearTo}-12-31T23:59:59.999Z`);
      }
    }

    // 4. Case Name filter
    if (req.query.caseName) {
      filter.caseName = { $regex: req.query.caseName, $options: 'i' };
    }

    // 5. Bench / Judge member filter
    if (req.query.bench) {
      filter.benchMembers = { $regex: req.query.bench, $options: 'i' };
    }

    // 6. Case number filter
    if (req.query.caseNumber) {
      filter.caseNumber = { $regex: req.query.caseNumber, $options: 'i' };
    }

    // 7. Citation filter (neutral or official)
    if (req.query.citation) {
      const cit = req.query.citation.trim();
      filter.$or = [
        { neutralCitation: { $regex: cit, $options: 'i' } },
        { officialCitation: { $regex: cit, $options: 'i' } },
      ];
    }

    // 8. Act and Section filter
    if (req.query.act || req.query.section) {
      const actTerm = req.query.act ? req.query.act.trim() : '';
      const secTerm = req.query.section ? req.query.section.trim() : '';
      filter.statutoryProvisionsCited = {
        $regex: `${actTerm}.*${secTerm}`,
        $options: 'i',
      };
    }

    // 9. Free-text query (q)
    if (req.query.q) {
      const queryText = req.query.q.trim();
      const textConditions = [
        { caseName: { $regex: queryText, $options: 'i' } },
        { ratioDecidendi: { $regex: queryText, $options: 'i' } },
        { facts: { $regex: queryText, $options: 'i' } },
        { courtReasoning: { $regex: queryText, $options: 'i' } },
        { statutoryProvisionsCited: { $regex: queryText, $options: 'i' } },
      ];

      if (filter.$or) {
        filter.$and = [{ $or: filter.$or }, { $or: textConditions }];
        delete filter.$or;
      } else {
        filter.$or = textConditions;
      }
    }

    const [judgments, total] = await Promise.all([
      Judgment.find(filter)
        .sort({ judgmentDate: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Judgment.countDocuments(filter),
    ]);

    res.status(200).json({
      success: true,
      data: {
        judgments,
        pagination: {
          page,
          limit,
          total,
          pages: Math.ceil(total / limit) || 1,
        },
      },
      message: 'Judgments retrieved successfully',
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get Structured Judgment Summary / Headnote
 * GET /api/v1/judgments/:id/summary
 */
export const getJudgmentSummary = async (req, res, next) => {
  try {
    const { id } = req.params;
    let judgment = null;

    if (mongoose.Types.ObjectId.isValid(id)) {
      judgment = await Judgment.findById(id).lean();
    }
    if (!judgment) {
      judgment = await Judgment.findOne({
        $or: [
          { neutralCitation: id.toUpperCase().trim() },
          { officialCitation: id.trim() },
        ],
      }).lean();
    }

    if (!judgment) {
      // Also try AI service by identifier in case it is in raw corpus JSON
      try {
        const aiSummary = await getJudgmentSummaryFromAi({ judgmentId: id });
        if (aiSummary && aiSummary.success && aiSummary.data) {
          return res.status(200).json({
            success: true,
            data: { summary: aiSummary.data },
            message: 'Judgment summary generated successfully',
          });
        }
      } catch (err) {
        // Fall through to 404
      }

      return res.status(404).json({
        success: false,
        error: {
          code: 'NOT_FOUND',
          message: 'Judgment record not found',
        },
      });
    }

    // Try AI service for executive headnote enhancement if available
    let enhancedHeadnote = null;
    try {
      const aiSummary = await getJudgmentSummaryFromAi({
        judgmentId: String(judgment._id),
        judgmentData: judgment,
      });
      if (aiSummary?.data?.executiveHeadnote) {
        enhancedHeadnote = aiSummary.data.executiveHeadnote;
      }
    } catch (aiErr) {
      // Non-fatal, use deterministic headnote
    }

    const summary = {
      judgmentId: judgment._id,
      caseName: judgment.caseName,
      court: judgment.court,
      neutralCitation: judgment.neutralCitation,
      officialCitation: judgment.officialCitation,
      citation: judgment.neutralCitation || judgment.officialCitation,
      judgmentDate: judgment.judgmentDate,
      benchMembers: judgment.benchMembers || [],
      benchStrength: judgment.benchMembers ? judgment.benchMembers.length : 1,
      precedentClassification: judgment.precedentClassification,
      facts: judgment.facts,
      issues: judgment.issues || [],
      submissions: judgment.arguments || {
        petitioner: 'Submissions on behalf of petitioner / appellant as per judicial record.',
        respondent: 'Submissions on behalf of respondent / state as per judicial record.',
      },
      courtReasoning: judgment.courtReasoning,
      ratioDecidendi: judgment.ratioDecidendi,
      decisionOutcome: judgment.decisionOutcome,
      statutesCited: judgment.statutoryProvisionsCited || [],
      precedentsApplied: (judgment.precedentsCited || []).map((p) => ({
        caseName: p.caseName,
        citation: p.citation,
        treatment: p.treatment || 'referred',
        relevanceNote: p.relevanceNote || '',
      })),
      authoritativeParagraphs: judgment.authoritativeParagraphs || [],
      executiveHeadnote: enhancedHeadnote || `${judgment.caseName} (${judgment.neutralCitation || judgment.officialCitation}), decided by the ${judgment.court}. Held: ${judgment.ratioDecidendi}`,
      summaryType: 'HEADNOTE_STRUCTURED_SUMMARY',
    };

    return res.status(200).json({
      success: true,
      data: { summary },
      message: 'Judgment summary retrieved successfully',
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get Judgment by ID
 * GET /api/v1/judgments/:id
 */
export const getJudgmentById = async (req, res, next) => {
  try {
    const judgment = await Judgment.findById(req.params.id)
      .populate('sourceId', 'sourceTitle issuingAuthority publicationDate storageKey checksumSha256')
      .lean();

    if (!judgment) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'NOT_FOUND',
          message: 'Judgment record not found',
        },
      });
    }

    res.status(200).json({
      success: true,
      data: { judgment },
      message: 'Judgment retrieved successfully',
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Statute-to-Case Linking
 * GET /api/v1/judgments/by-statute
 */
export const getJudgmentsByStatute = async (req, res, next) => {
  try {
    const { act, section } = req.query;

    if (!act || !section) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Both "act" and "section" query parameters are required',
        },
      });
    }

    const actUpper = act.trim().toUpperCase();
    const secClean = section.trim().replace(/^SECTION\s+/i, '').replace(/^SEC\.?\s+/i, '').replace(/^ART\.?\s+/i, '');

    // Identify standard short code
    let standardCode = actUpper;
    if (actUpper.includes('BNSS') || actUpper.includes('BHARATIYA NAGARIK')) standardCode = 'BNSS';
    else if (actUpper.includes('BNS') || actUpper.includes('BHARATIYA NYAYA')) standardCode = 'BNS';
    else if (actUpper.includes('BSA') || actUpper.includes('BHARATIYA SAKSHYA')) standardCode = 'BSA';
    else if (actUpper.includes('CRPC') || actUpper.includes('PROCEDURE')) standardCode = 'CRPC';
    else if (actUpper.includes('IPC') || actUpper.includes('PENAL')) standardCode = 'IPC';
    else if (actUpper.includes('IEA') || actUpper.includes('EVIDENCE')) standardCode = 'IEA';
    else if (actUpper.includes('COI') || actUpper.includes('CONSTITUTION')) standardCode = 'COI';

    // Find cross mapping
    let historicalEquivalent = null;
    let crossTerms = [`${act}.*${secClean}`];

    if (STATUTE_CROSS_MAP[standardCode] && STATUTE_CROSS_MAP[standardCode][secClean]) {
      const eq = STATUTE_CROSS_MAP[standardCode][secClean];
      historicalEquivalent = `${eq.act}: Section ${eq.section} (${eq.note})`;
      crossTerms.push(`${eq.act}.*${eq.section}`);
    } else if (REVERSE_CROSS_MAP[standardCode] && REVERSE_CROSS_MAP[standardCode][secClean]) {
      const eq = REVERSE_CROSS_MAP[standardCode][secClean];
      historicalEquivalent = `${eq.act}: Section ${eq.section}`;
      crossTerms.push(`${eq.act}.*${eq.section}`);
    }

    const regexOr = crossTerms.map((term) => ({
      statutoryProvisionsCited: { $regex: term, $options: 'i' },
    }));

    const judgments = await Judgment.find({ $or: regexOr })
      .sort({ judgmentDate: -1 })
      .lean();

    const formattedPrecedents = judgments.map((j) => {
      const isHistorical = j.statutoryProvisionsCited.some((p) =>
        p.toLowerCase().includes('ipc') || p.toLowerCase().includes('crpc') || p.toLowerCase().includes('1872')
      );

      let relationship = 'Direct statutory interpretation of provision';
      if (historicalEquivalent && isHistorical) {
        relationship = `Interprets predecessor statutory provision (${historicalEquivalent}). Precedent remains authoritative under doctrine of statutory continuity.`;
      }

      return {
        judgmentId: j._id,
        caseName: j.caseName,
        court: j.court,
        neutralCitation: j.neutralCitation,
        officialCitation: j.officialCitation,
        judgmentDate: j.judgmentDate,
        benchStrength: j.benchMembers ? j.benchMembers.length : 1,
        classification: j.precedentClassification,
        relationship,
        ratioDecidendi: j.ratioDecidendi,
        statutoryProvisionsCited: j.statutoryProvisionsCited,
        authoritativeParagraphs: j.authoritativeParagraphs || [],
      };
    });

    res.status(200).json({
      success: true,
      data: {
        targetStatute: {
          act,
          section: secClean,
          standardCode,
          historicalEquivalent,
        },
        precedents: formattedPrecedents,
        totalFound: formattedPrecedents.length,
      },
      message: 'Statute-linked precedents retrieved successfully',
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Side-by-Side Judgment Comparison
 * POST /api/v1/judgments/compare
 */
export const compareJudgments = async (req, res, next) => {
  try {
    const { judgmentId1, judgmentId2, issueContext } = req.body;

    if (!judgmentId1 || !judgmentId2) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Both judgmentId1 and judgmentId2 are required for comparison',
        },
      });
    }

    const [j1, j2] = await Promise.all([
      Judgment.findById(judgmentId1).lean(),
      Judgment.findById(judgmentId2).lean(),
    ]);

    if (!j1 || !j2) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'NOT_FOUND',
          message: `One or both judgments could not be found (${!j1 ? judgmentId1 : judgmentId2})`,
        },
      });
    }

    const bench1Count = j1.benchMembers ? j1.benchMembers.length : 0;
    const bench2Count = j2.benchMembers ? j2.benchMembers.length : 0;

    // Determine precedent hierarchy and overruling relationship
    let hierarchyEffect = 'Judgments of equal or coordinate bench authority; factual distinction applies.';
    let governingAuthority = `${j1.caseName} and ${j2.caseName}`;

    // Check if one overruled the other explicitly in precedentsCited
    const j1OverruledJ2 = (j1.precedentsCited || []).some(
      (p) => p.caseName.toLowerCase().includes(j2.caseName.split(' ')[0].toLowerCase()) && p.treatment === 'overruled'
    );
    const j2OverruledJ1 = (j2.precedentsCited || []).some(
      (p) => p.caseName.toLowerCase().includes(j1.caseName.split(' ')[0].toLowerCase()) && p.treatment === 'overruled'
    );

    if (j1OverruledJ2 || (j1.precedentClassification === 'binding' && j2.precedentClassification === 'overruled')) {
      hierarchyEffect = `${j1.caseName} (${bench1Count}-Judge Bench) is the prevailing binding law under Article 141; ${j2.caseName} (${bench2Count}-Judge Bench) has been overruled and lacks precedential authority.`;
      governingAuthority = `${j1.caseName} [${j1.neutralCitation || j1.officialCitation}]`;
    } else if (j2OverruledJ1 || (j2.precedentClassification === 'binding' && j1.precedentClassification === 'overruled')) {
      hierarchyEffect = `${j2.caseName} (${bench2Count}-Judge Bench) is the prevailing binding law under Article 141; ${j1.caseName} (${bench1Count}-Judge Bench) has been overruled and lacks precedential authority.`;
      governingAuthority = `${j2.caseName} [${j2.neutralCitation || j2.officialCitation}]`;
    } else if (bench1Count > bench2Count) {
      hierarchyEffect = `Larger bench ruling (${bench1Count}-Judge Bench in ${j1.caseName}) takes precedence over smaller bench (${bench2Count}-Judge Bench in ${j2.caseName}) on conflicting points of law.`;
      governingAuthority = `${j1.caseName} [${j1.neutralCitation || j1.officialCitation}]`;
    } else if (bench2Count > bench1Count) {
      hierarchyEffect = `Larger bench ruling (${bench2Count}-Judge Bench in ${j2.caseName}) takes precedence over smaller bench (${bench1Count}-Judge Bench in ${j1.caseName}) on conflicting points of law.`;
      governingAuthority = `${j2.caseName} [${j2.neutralCitation || j2.officialCitation}]`;
    }

    res.status(200).json({
      success: true,
      data: {
        issueContext: issueContext || 'Comparative judicial authority and precedent status',
        comparisonMatrix: {
          judgment1: {
            id: j1._id,
            caseName: j1.caseName,
            court: j1.court,
            neutralCitation: j1.neutralCitation,
            officialCitation: j1.officialCitation,
            judgmentDate: j1.judgmentDate,
            benchMembers: j1.benchMembers,
            benchStrength: bench1Count,
            status: j1.precedentClassification,
            decisionOutcome: j1.decisionOutcome,
            ratioDecidendi: j1.ratioDecidendi,
            facts: j1.facts,
            statutesCited: j1.statutoryProvisionsCited,
            precedentsCited: j1.precedentsCited || [],
          },
          judgment2: {
            id: j2._id,
            caseName: j2.caseName,
            court: j2.court,
            neutralCitation: j2.neutralCitation,
            officialCitation: j2.officialCitation,
            judgmentDate: j2.judgmentDate,
            benchMembers: j2.benchMembers,
            benchStrength: bench2Count,
            status: j2.precedentClassification,
            decisionOutcome: j2.decisionOutcome,
            ratioDecidendi: j2.ratioDecidendi,
            facts: j2.facts,
            statutesCited: j2.statutoryProvisionsCited,
            precedentsCited: j2.precedentsCited || [],
          },
          comparativeAnalysis: {
            hierarchyEffect,
            governingAuthority,
            benchStrengthComparison: `${bench1Count} Judges vs ${bench2Count} Judges`,
            temporalRelation: new Date(j1.judgmentDate) > new Date(j2.judgmentDate)
              ? `${j1.caseName} is subsequent in time (${new Date(j1.judgmentDate).getFullYear()} vs ${new Date(j2.judgmentDate).getFullYear()})`
              : `${j2.caseName} is subsequent in time (${new Date(j2.judgmentDate).getFullYear()} vs ${new Date(j1.judgmentDate).getFullYear()})`,
          },
        },
      },
      message: 'Judgment comparison generated successfully',
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Semantic Vector Judgment Search
 * POST /api/v1/judgments/semantic-search
 */
export const semanticSearchJudgments = async (req, res, next) => {
  try {
    const { query, court, classification, limit } = req.body;

    if (!query || query.trim().length < 2) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'A valid search query (at least 2 characters) is required',
        },
      });
    }

    try {
      const aiResponse = await searchJudgmentsSemantic({
        query: query.trim(),
        court,
        classification,
        limit: Math.min(50, Math.max(1, parseInt(limit, 10) || 10)),
      });

      return res.status(200).json({
        success: true,
        data: aiResponse,
        message: 'Semantic search completed successfully',
      });
    } catch (aiError) {
      // Fall back gracefully to MongoDB lexical text search if AI service is offline
      const terms = query
        .split(/\s+/)
        .map((w) => w.replace(/[^a-zA-Z0-9]/g, ''))
        .filter((w) => w.length >= 3 && !['what', 'about', 'under', 'with', 'from', 'right', 'this', 'that'].includes(w.toLowerCase()));

      const orConditions = [
        { caseName: { $regex: query, $options: 'i' } },
        { ratioDecidendi: { $regex: query, $options: 'i' } },
      ];

      for (const t of terms) {
        orConditions.push({ caseName: { $regex: t, $options: 'i' } });
        orConditions.push({ ratioDecidendi: { $regex: t, $options: 'i' } });
        orConditions.push({ statutoryProvisionsCited: { $regex: t, $options: 'i' } });
      }

      const filter = { $or: orConditions };
      if (court) filter.court = court;
      if (classification) filter.precedentClassification = classification;

      const fallbackJudgments = await Judgment.find(filter)
        .sort({ judgmentDate: -1 })
        .limit(10)
        .lean();

      return res.status(200).json({
        success: true,
        data: {
          retrievalMode: 'LEXICAL_FALLBACK',
          statusMessage: 'AI service offline; returning lexical matches from primary database',
          results: fallbackJudgments.map((j) => ({
            chunkId: `chunk_${(j.neutralCitation || j.officialCitation).replace(/[^a-zA-Z0-9]/g, '_')}_ratio`,
            caseName: j.caseName,
            court: j.court,
            neutralCitation: j.neutralCitation,
            officialCitation: j.officialCitation,
            judgmentDate: j.judgmentDate,
            paraNumber: 0,
            chunkText: `RATIO DECIDENDI: ${j.ratioDecidendi}`,
            statutoryProvisions: j.statutoryProvisionsCited,
            precedentClassification: j.precedentClassification,
            score: 0.75,
            retrievalMethod: 'primary_db_lexical_fallback',
            verificationStatus: 'VERIFIED',
          })),
          count: fallbackJudgments.length,
        },
        message: 'Lexical fallback search completed successfully',
      });
    }
  } catch (error) {
    next(error);
  }
};

/**
 * Precedent Finder & Legal Authority Synthesis
 * POST /api/v1/judgments/precedent-finder
 */
export const findPrecedents = async (req, res, next) => {
  try {
    const { legalIssue, courtFilter, statuteFilter, maxResults } = req.body;

    if (!legalIssue || legalIssue.trim().length < 3) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'A valid legalIssue description (at least 3 characters) is required',
        },
      });
    }

    try {
      const aiResponse = await findPrecedentsSemantic({
        legalIssue: legalIssue.trim(),
        courtFilter,
        statuteFilter,
        maxResults: Math.min(20, Math.max(1, parseInt(maxResults, 10) || 5)),
      });

      return res.status(200).json({
        success: true,
        data: aiResponse,
        message: 'Precedents synthesized successfully',
      });
    } catch (aiError) {
      // Fallback precedent search in MongoDB
      const terms = legalIssue
        .split(/\s+/)
        .map((w) => w.replace(/[^a-zA-Z0-9]/g, ''))
        .filter((w) => w.length >= 3 && !['what', 'about', 'under', 'with', 'from', 'guidelines', 'section'].includes(w.toLowerCase()));

      const orConditions = [
        { caseName: { $regex: legalIssue, $options: 'i' } },
        { ratioDecidendi: { $regex: legalIssue, $options: 'i' } },
      ];

      for (const t of terms) {
        orConditions.push({ caseName: { $regex: t, $options: 'i' } });
        orConditions.push({ ratioDecidendi: { $regex: t, $options: 'i' } });
        orConditions.push({ statutoryProvisionsCited: { $regex: t, $options: 'i' } });
      }

      const filter = { $or: orConditions };
      if (courtFilter) filter.court = courtFilter;

      const fallbackCases = await Judgment.find(filter)
        .sort({ judgmentDate: -1 })
        .limit(5)
        .lean();

      return res.status(200).json({
        success: true,
        data: {
          legalIssue,
          retrievalMode: 'LEXICAL_FALLBACK',
          totalPrecedentsFound: fallbackCases.length,
          precedents: fallbackCases.map((c) => ({
            caseName: c.caseName,
            court: c.court,
            citation: c.neutralCitation || c.officialCitation,
            judgmentDate: c.judgmentDate,
            classification: c.precedentClassification,
            relevanceExplanation: `Matched judicial ratio for query: "${legalIssue}"`,
            ratioDecidendi: c.ratioDecidendi,
            supportingParagraphs: (c.authoritativeParagraphs || []).slice(0, 2),
            statutoryProvisions: c.statutoryProvisionsCited,
            relevanceScore: 0.8,
          })),
        },
        message: 'Precedents retrieved via fallback successfully',
      });
    }
  } catch (error) {
    next(error);
  }
};
