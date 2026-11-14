import User from '../models/User.js';
import { recordAuditLog } from '../utils/audit.util.js';

/**
 * GET /api/v1/users/me & GET /api/v1/users/profile
 */
export const getProfile = async (req, res) => {
  try {
    return res.status(200).json({
      success: true,
      data: {
        user: req.user.toSafeObject(),
      },
      message: 'User profile retrieved successfully',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to retrieve profile: ' + error.message },
    });
  }
};

/**
 * PATCH /api/v1/users/me & PUT /api/v1/users/profile
 */
export const updateProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({
        success: false,
        error: { code: 'USER_NOT_FOUND', message: 'User not found' },
      });
    }

    const {
      fullName,
      phoneNumber,
      preferredLanguage,
      enrollmentNumber,
      barCouncil,
      courtAffiliations,
      institutionName,
      // Protected fields that must NOT be modified by the user
      role,
      email,
      isActive,
      isVerified,
      password,
      passwordHash,
    } = req.body;

    // Security check: Reject role modification
    if (role !== undefined && role !== user.role) {
      await recordAuditLog({
        req,
        userId: user._id,
        action: 'PRIVILEGE_ESCALATION_ATTEMPT',
        resourceType: 'user',
        resourceId: user._id.toString(),
        metadata: { attemptedRoleChange: { from: user.role, to: role } },
      });

      return res.status(403).json({
        success: false,
        error: {
          code: 'ROLE_MODIFICATION_FORBIDDEN',
          message: 'Users are strictly prohibited from modifying their own role. Contact an administrator.',
        },
      });
    }

    // Security check: Reject email modification through basic profile endpoint
    if (email !== undefined && email.toLowerCase().trim() !== user.email) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'EMAIL_MODIFICATION_FORBIDDEN',
          message: 'Registered email address cannot be changed through standard profile update.',
        },
      });
    }

    // Apply permitted updates
    const updatedFields = [];

    if (fullName !== undefined && fullName.trim()) {
      user.fullName = fullName.trim();
      updatedFields.push('fullName');
    }

    if (phoneNumber !== undefined) {
      user.phoneNumber = phoneNumber ? phoneNumber.trim() : null;
      updatedFields.push('phoneNumber');
    }

    if (preferredLanguage !== undefined && ['en', 'hi', 'mr'].includes(preferredLanguage)) {
      user.preferredLanguage = preferredLanguage;
      updatedFields.push('preferredLanguage');
    }

    if (enrollmentNumber !== undefined) {
      user.enrollmentNumber = enrollmentNumber ? enrollmentNumber.trim() : null;
      updatedFields.push('enrollmentNumber');
    }

    if (barCouncil !== undefined) {
      user.barCouncil = barCouncil ? barCouncil.trim() : null;
      updatedFields.push('barCouncil');
    }

    if (courtAffiliations !== undefined && Array.isArray(courtAffiliations)) {
      user.courtAffiliations = courtAffiliations;
      updatedFields.push('courtAffiliations');
    }

    if (institutionName !== undefined) {
      user.institutionName = institutionName ? institutionName.trim() : null;
      updatedFields.push('institutionName');
    }

    await user.save();

    await recordAuditLog({
      req,
      userId: user._id,
      action: 'USER_PROFILE_UPDATE',
      resourceType: 'user',
      resourceId: user._id.toString(),
      metadata: { updatedFields },
    });

    return res.status(200).json({
      success: true,
      data: {
        user: user.toSafeObject(),
      },
      message: 'Profile updated successfully',
    });
  } catch (error) {
    console.error('[Update Profile Error]', error);
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to update profile: ' + error.message },
    });
  }
};
