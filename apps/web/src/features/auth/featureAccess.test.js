import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CANONICAL_ROLES,
  FEATURE_ROLES,
  PREVIEW_FEATURES,
  canAccessFeature,
  isPreviewFeature,
} from './featureAccess.js';

const expectedAccess = {
  dashboard: [true, true, true, true],
  profile: [true, true, true, true],
  askLegalAI: [true, true, true, true],
  caseResearch: [true, true, true, true],
  documentAnalysis: [false, true, true, true],
  caseWorkspace: [false, true, true, true],
  voiceToVoice: [true, true, true, true],
  citizenHelp: [true, false, true, true],
  virtualCourtroom: [false, true, true, true],
  legalDrafting: [false, true, true, true],
  lawAcademy: [false, true, false, true],
  adminDashboard: [false, false, false, true],
};

test('frontend feature visibility matches the four-role policy', () => {
  for (const [feature, expectedByRole] of Object.entries(expectedAccess)) {
    assert.ok(FEATURE_ROLES[feature], `Missing feature policy for ${feature}`);

    CANONICAL_ROLES.forEach((role, index) => {
      assert.equal(
        canAccessFeature(role, feature),
        expectedByRole[index],
        `${role} ${expectedByRole[index] ? 'should' : 'should not'} see ${feature}`
      );
    });
  }
});

test('unknown roles and unknown features fail closed', () => {
  assert.equal(canAccessFeature('Unrecognized', 'documentAnalysis'), false);
  assert.equal(canAccessFeature('Citizen', 'notConfigured'), false);
  assert.equal(canAccessFeature('Citizen', 'toString'), false);
  assert.equal(canAccessFeature(null, 'dashboard'), false);
});

test('unfinished UI modules are consistently marked as previews', () => {
  for (const feature of ['citizenHelp', 'virtualCourtroom', 'legalDrafting', 'lawAcademy']) {
    assert.ok(PREVIEW_FEATURES.includes(feature));
    assert.equal(isPreviewFeature(feature), true);
  }
});
