import mongoose from 'mongoose';
import CaseMember, { CASE_MEMBER_ROLES, CASE_PERMISSIONS } from '../models/CaseMember.js';
import User from '../models/User.js';
import Notification from '../models/Notification.js';
import TimelineEvent from '../models/TimelineEvent.js';
import { recordAuditLog } from '../utils/audit.util.js';
import { normalizeEmail } from '../utils/password.util.js';

/**
 * GET /api/v1/cases/:caseId/members
 * List all collaborators attached to a case
 */
export const listMembers = async (req, res) => {
  try {
    const caseDoc = req.case;

    const members = await CaseMember.find({ caseId: caseDoc._id })
      .populate('userId', 'fullName email role enrollmentNumber phoneNumber')
      .populate('invitedBy', 'fullName email')
      .sort({ createdAt: 1 });

    const owner = await User.findById(caseDoc.ownerId).select(
      'fullName email role enrollmentNumber phoneNumber'
    );

    return res.status(200).json({
      success: true,
      data: {
        owner,
        members,
      },
      message: 'Case members retrieved successfully',
    });
  } catch (error) {
    console.error('[List Case Members Error]', error);
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to retrieve members: ' + error.message },
    });
  }
};

/**
 * POST /api/v1/cases/:caseId/members
 * Invite or add an advocate/paralegal to a case
 */
export const addMember = async (req, res) => {
  try {
    const caseDoc = req.case;
    const { email, role = 'associate', permissions } = req.body;

    if (!email || typeof email !== 'string') {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'User email is required to add a member' },
      });
    }

    const normalizedEmail = normalizeEmail(email);
    const targetUser = await User.findOne({ email: normalizedEmail });

    if (!targetUser) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'USER_NOT_FOUND',
          message: `No registered user found with email '${normalizedEmail}'`,
        },
      });
    }

    // Owner cannot be added as a collaborator
    if (caseDoc.ownerId.equals(targetUser._id)) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'ALREADY_OWNER',
          message: 'The specified user is already the primary owner of this case.',
        },
      });
    }

    // Check duplicate membership
    const existingMembership = await CaseMember.findOne({
      caseId: caseDoc._id,
      userId: targetUser._id,
    });

    if (existingMembership && ['Accepted', 'Pending'].includes(existingMembership.status)) {
      return res.status(409).json({
        success: false,
        error: {
          code: 'DUPLICATE_MEMBERSHIP',
          message: `User is already an active collaborator on this case with status '${existingMembership.status}'.`,
        },
      });
    }

    // Validate role
    if (!CASE_MEMBER_ROLES.includes(role)) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_MEMBER_ROLE',
          message: `Invalid role. Allowed: ${CASE_MEMBER_ROLES.join(', ')}`,
        },
      });
    }

    // Default or validated permissions
    let assignedPermissions = permissions;
    if (!assignedPermissions || !Array.isArray(assignedPermissions)) {
      assignedPermissions = ['view_documents', 'view_research'];
    }

    let member;
    if (existingMembership) {
      existingMembership.role = role;
      existingMembership.permissions = assignedPermissions;
      existingMembership.status = 'Accepted';
      existingMembership.invitedBy = req.user._id;
      member = await existingMembership.save();
    } else {
      member = await CaseMember.create({
        caseId: caseDoc._id,
        userId: targetUser._id,
        role,
        permissions: assignedPermissions,
        invitedBy: req.user._id,
        status: 'Accepted',
      });
    }

    // Create In-App Notification for target user
    await Notification.create({
      userId: targetUser._id,
      title: `Case Invitation: ${caseDoc.caseRefNumber}`,
      message: `You were added as a ${role} to ${caseDoc.title} by ${req.user.fullName}.`,
      type: 'case_invite',
      referenceType: 'case',
      referenceId: caseDoc._id,
    });

    // Create Timeline Event
    await TimelineEvent.create({
      caseId: caseDoc._id,
      eventDate: new Date(),
      title: 'Advocate Team Member Added',
      description: `${targetUser.fullName} (${targetUser.email}) joined case counsel as ${role}.`,
      eventType: 'Notice Issued',
    });

    // Audit log
    await recordAuditLog({
      req,
      userId: req.user._id,
      action: 'CASE_MEMBER_ADD',
      resourceType: 'case_member',
      resourceId: member._id.toString(),
      metadata: { targetUserId: targetUser._id.toString(), role, caseId: caseDoc._id.toString() },
    });

    const populatedMember = await CaseMember.findById(member._id).populate(
      'userId',
      'fullName email role enrollmentNumber phoneNumber'
    );

    return res.status(201).json({
      success: true,
      data: {
        member: populatedMember,
      },
      message: 'Case collaborator added successfully',
    });
  } catch (error) {
    console.error('[Add Member Error]', error);
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to add case member: ' + error.message },
    });
  }
};

/**
 * PUT /api/v1/cases/:caseId/members/:memberId
 * Update collaborator role, permissions, or status
 */
export const updateMember = async (req, res) => {
  try {
    const caseDoc = req.case;
    const { memberId } = req.params;
    const { role, permissions, status } = req.body;

    if (!mongoose.Types.ObjectId.isValid(memberId)) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_ID', message: 'Invalid member ID format' },
      });
    }

    const member = await CaseMember.findOne({ _id: memberId, caseId: caseDoc._id });
    if (!member) {
      return res.status(404).json({
        success: false,
        error: { code: 'MEMBER_NOT_FOUND', message: 'Case member record not found' },
      });
    }

    if (role !== undefined && CASE_MEMBER_ROLES.includes(role)) {
      member.role = role;
    }

    if (permissions !== undefined && Array.isArray(permissions)) {
      member.permissions = permissions;
    }

    if (status !== undefined && ['Pending', 'Accepted', 'Declined', 'Revoked'].includes(status)) {
      member.status = status;
    }

    await member.save();

    await recordAuditLog({
      req,
      userId: req.user._id,
      action: 'CASE_MEMBER_UPDATE',
      resourceType: 'case_member',
      resourceId: member._id.toString(),
      metadata: { updatedRole: member.role, updatedStatus: member.status },
    });

    const populated = await CaseMember.findById(member._id).populate(
      'userId',
      'fullName email role enrollmentNumber phoneNumber'
    );

    return res.status(200).json({
      success: true,
      data: {
        member: populated,
      },
      message: 'Case member updated successfully',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to update member: ' + error.message },
    });
  }
};

/**
 * DELETE /api/v1/cases/:caseId/members/:memberId
 * Revoke or remove case collaboration access
 */
export const removeMember = async (req, res) => {
  try {
    const caseDoc = req.case;
    const { memberId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(memberId)) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_ID', message: 'Invalid member ID format' },
      });
    }

    const member = await CaseMember.findOne({ _id: memberId, caseId: caseDoc._id });
    if (!member) {
      return res.status(404).json({
        success: false,
        error: { code: 'MEMBER_NOT_FOUND', message: 'Case member record not found' },
      });
    }

    await CaseMember.deleteOne({ _id: member._id });

    await recordAuditLog({
      req,
      userId: req.user._id,
      action: 'CASE_MEMBER_REMOVE',
      resourceType: 'case_member',
      resourceId: member._id.toString(),
      metadata: { removedUserId: member.userId.toString() },
    });

    return res.status(200).json({
      success: true,
      message: 'Case collaborator removed successfully',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to remove member: ' + error.message },
    });
  }
};
