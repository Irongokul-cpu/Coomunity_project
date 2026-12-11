import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDashboardSummary,
  evaluateLocationQuality,
  filterReports,
  findDuplicateCandidates,
  haversineDistanceMeters,
  sortReportsByPriorityAndDate,
  stripInternalStaffData,
  validateNewReportInput,
} from './reportLogic';
import type { RoadReport } from './schema';

const sampleReports: RoadReport[] = [
  {
    id: 'SR-2026-1001',
    reporterId: 'pub-1',
    reporterLabel: 'Resident',
    photoUrl: '/frontend/assets/images/sample.jpg',
    photoCaptureLocation: null,
    issueType: 'pothole',
    severity: 'high',
    publicComments: 'Deep pothole near bus stop',
    location: {
      latitude: 12.9716,
      longitude: 77.5946,
      accuracyMeters: 15,
      address: 'MG Road, Bengaluru',
      landmark: 'Opposite Metro Pillar 42',
      city: 'Bengaluru',
      district: 'Bengaluru Urban',
      state: 'Karnataka',
      source: 'device_gps',
      confidence: 'high',
    },
    createdAt: '2026-12-04T08:00:00.000Z',
    updatedAt: '2026-12-04T09:00:00.000Z',
    status: 'submitted',
    assignedTeam: null,
    internalNotes: [
      {
        id: 'n1',
        author: 'R. Verma',
        role: 'Junior Engineer',
        content: 'Internal crew check needed before asphalt mix dispatch.',
        createdAt: '2026-12-04T09:00:00.000Z',
      },
    ],
    activityHistory: [
      {
        id: 'a1',
        timestamp: '2026-12-04T08:00:00.000Z',
        actor: 'Resident',
        actorRole: 'reporter',
        action: 'Report submitted',
        detail: 'Submitted via mobile app',
        isPublic: true,
      },
      {
        id: 'a2',
        timestamp: '2026-12-04T09:00:00.000Z',
        actor: 'R. Verma',
        actorRole: 'staff',
        action: 'Internal note added',
        detail: 'Private crew check',
        isPublic: false,
      },
    ],
    duplicateCandidateIds: [],
    isDemoSeed: true,
  },
  {
    id: 'SR-2026-1002',
    reporterId: 'pub-2',
    reporterLabel: 'Resident',
    photoUrl: '/frontend/assets/images/sample2.jpg',
    photoCaptureLocation: null,
    issueType: 'waterlogging',
    severity: 'critical',
    publicComments: 'Waist-deep water under flyover',
    location: {
      latitude: null,
      longitude: null,
      accuracyMeters: null,
      address: 'Andheri Subway',
      landmark: 'Near Station West',
      city: 'Mumbai',
      district: 'Mumbai Suburban',
      state: 'Maharashtra',
      source: 'address_only',
      confidence: 'low',
    },
    createdAt: '2026-12-01T08:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    status: 'in_progress',
    assignedTeam: 'BMC Storm Water Drains',
    internalNotes: [],
    activityHistory: [],
    duplicateCandidateIds: ['SR-2026-1009'],
    isDemoSeed: true,
  },
];

test('haversineDistanceMeters computes accurate short distances', () => {
  const d = haversineDistanceMeters(12.9716, 77.5946, 12.9725, 77.5946);
  assert.ok(d >= 95 && d <= 105, `Expected ~100m, got ${d}`);
});

test('findDuplicateCandidates flags nearby similar issues within 250m without merging', () => {
  const matches = findDuplicateCandidates(
    {
      issueType: 'damaged_road',
      location: {
        latitude: 12.9722,
        longitude: 77.5949,
        accuracyMeters: 20,
        address: 'MG Road',
        landmark: '',
        city: 'Bengaluru',
        district: 'Bengaluru Urban',
        state: 'Karnataka',
        source: 'device_gps',
        confidence: 'high',
      },
    },
    sampleReports,
    250
  );
  assert.equal(matches.length, 1);
  assert.equal(matches[0].reportId, 'SR-2026-1001');
});

test('evaluateLocationQuality flags missing coordinates and low confidence', () => {
  const highQuality = evaluateLocationQuality(sampleReports[0].location);
  assert.equal(highQuality.isMissing, false);
  assert.equal(highQuality.isUncertain, false);

  const uncertain = evaluateLocationQuality(sampleReports[1].location);
  assert.equal(uncertain.isUncertain, true);
  assert.ok(uncertain.warnings.length >= 2);
});

test('filterReports filters by state, severity, and search term', () => {
  const mumbaiOnly = filterReports(
    sampleReports,
    { state: 'Maharashtra', severity: 'critical', search: 'andheri' },
    new Date('2026-12-04T12:00:00.000Z').getTime()
  );
  assert.equal(mumbaiOnly.length, 1);
  assert.equal(mumbaiOnly[0].id, 'SR-2026-1002');
});

test('computeDashboardSummary aggregates accurate counts', () => {
  const summary = computeDashboardSummary(sampleReports);
  assert.equal(summary.total, 2);
  assert.equal(summary.newUnreviewed, 1);
  assert.equal(summary.highAndCritical, 2);
  assert.equal(summary.inProgress, 1);
  assert.equal(summary.needsAttentionLocation, 1);
  assert.equal(summary.duplicateFlagged, 1);
});

test('validateNewReportInput enforces required photo, location, and external photo confirmation', () => {
  const missingPhoto = validateNewReportInput({
    reporterId: 'pub-1',
    photoUrl: '',
    issueType: 'pothole',
    severity: 'high',
    publicComments: 'Test',
    location: sampleReports[0].location,
  });
  assert.equal(missingPhoto.success, false);

  const unconfirmedPhotoLoc = validateNewReportInput({
    reporterId: 'pub-1',
    photoUrl: '/img.jpg',
    photoCaptureLocation: {
      latitude: 12.9,
      longitude: 77.5,
      capturedOutsideApp: true,
      confirmedByUser: false,
    },
    issueType: 'pothole',
    severity: 'high',
    publicComments: 'Test',
    location: sampleReports[0].location,
  });
  assert.equal(unconfirmedPhotoLoc.success, false);
});

test('stripInternalStaffData removes internal notes and private activity entries', () => {
  const publicView = stripInternalStaffData(sampleReports[0]);
  assert.equal('internalNotes' in publicView, false);
  assert.equal(publicView.activityHistory.length, 1);
  assert.equal(publicView.activityHistory[0].isPublic, true);
});

test('reportLogic helpers tolerate undefined or non-array reports inputs', () => {
  const unsafeInput = undefined as unknown as typeof sampleReports;
  const summary = computeDashboardSummary(unsafeInput);
  assert.equal(summary.total, 0);
  assert.equal(summary.highAndCritical, 0);

  const filtered = filterReports(unsafeInput, { search: '' });
  assert.deepEqual(filtered, []);

  const sorted = sortReportsByPriorityAndDate(unsafeInput);
  assert.deepEqual(sorted, []);
});

