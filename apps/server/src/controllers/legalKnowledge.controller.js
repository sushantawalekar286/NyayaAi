import LegalSource from '../models/LegalSource.js';
import LegalProvision from '../models/LegalProvision.js';
import Judgment from '../models/Judgment.js';

/**
 * Public/Authenticated Legal Knowledge Controller
 * Exposes canonical read-only statutory provisions and sources under /api/v1/legal/
 */

/**
 * List Legal Sources
 * GET /api/v1/legal/sources
 */
export const listLegalSources = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;

    const filter = {};
    if (req.query.sourceType) filter.sourceType = req.query.sourceType;
    if (req.query.search) {
      filter.sourceTitle = { $regex: req.query.search, $options: 'i' };
    }

    const [sources, total] = await Promise.all([
      LegalSource.find(filter)
        .select('sourceTitle sourceType issuingAuthority publicationDate documentVersion totalChunks ingestionStatus')
        .sort({ publicationDate: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      LegalSource.countDocuments(filter),
    ]);

    res.status(200).json({
      success: true,
      data: {
        sources,
        pagination: {
          page,
          limit,
          total,
          pages: Math.ceil(total / limit),
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get Legal Source by ID
 * GET /api/v1/legal/sources/:id
 */
export const getLegalSourceById = async (req, res, next) => {
  try {
    const source = await LegalSource.findById(req.params.id).lean();
    if (!source) {
      return res.status(404).json({
        success: false,
        message: 'Legal source not found',
      });
    }

    res.status(200).json({
      success: true,
      data: { source },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * List Statutory Provisions
 * GET /api/v1/legal/provisions
 */
export const listLegalProvisions = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;

    const filter = {};
    if (req.query.actShortCode) filter.actShortCode = req.query.actShortCode.toUpperCase();
    if (req.query.sectionNumber) filter.sectionNumber = req.query.sectionNumber;
    if (req.query.isCurrent !== undefined) filter.isCurrent = req.query.isCurrent === 'true';

    if (req.query.search) {
      filter.$or = [
        { provisionTitle: { $regex: req.query.search, $options: 'i' } },
        { sectionNumber: req.query.search },
        { provisionText: { $regex: req.query.search, $options: 'i' } },
      ];
    }

    const [provisions, total] = await Promise.all([
      LegalProvision.find(filter)
        .sort({ actShortCode: 1, sectionNumber: 1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      LegalProvision.countDocuments(filter),
    ]);

    res.status(200).json({
      success: true,
      data: {
        provisions,
        pagination: {
          page,
          limit,
          total,
          pages: Math.ceil(total / limit),
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get Provision by ID
 * GET /api/v1/legal/provisions/:id
 */
export const getLegalProvisionById = async (req, res, next) => {
  try {
    const provision = await LegalProvision.findById(req.params.id)
      .populate('sourceId', 'sourceTitle issuingAuthority publicationDate')
      .lean();

    if (!provision) {
      return res.status(404).json({
        success: false,
        message: 'Legal provision not found',
      });
    }

    res.status(200).json({
      success: true,
      data: { provision },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * List Judgments
 * GET /api/v1/legal/judgments
 */
export const listJudgments = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;

    const filter = {};
    if (req.query.court) filter.court = req.query.court;
    if (req.query.neutralCitation) filter.neutralCitation = req.query.neutralCitation.toUpperCase();

    if (req.query.search) {
      filter.$or = [
        { caseName: { $regex: req.query.search, $options: 'i' } },
        { officialCitation: { $regex: req.query.search, $options: 'i' } },
        { ratioDecidendi: { $regex: req.query.search, $options: 'i' } },
      ];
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
          pages: Math.ceil(total / limit),
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get Judgment by ID
 * GET /api/v1/legal/judgments/:id
 */
export const getJudgmentById = async (req, res, next) => {
  try {
    const judgment = await Judgment.findById(req.params.id).lean();
    if (!judgment) {
      return res.status(404).json({
        success: false,
        message: 'Judgment not found',
      });
    }

    res.status(200).json({
      success: true,
      data: { judgment },
    });
  } catch (error) {
    next(error);
  }
};
