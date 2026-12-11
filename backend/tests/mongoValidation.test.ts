import assert from 'node:assert/strict';
import test from 'node:test';
import {
  detectImageMimeFromMagicBytes,
  extractProtectedPhotoId,
  isAllowedDemoAssetPhotoUrl,
  MAX_PHOTO_BYTES,
  parseAndValidateImageDataUrl,
  validateImageUploadBuffer,
} from '../services/imageValidation';
import {
  mapStoredDocToRoadReport,
  normalizeIssueType,
  normalizeReportStatus,
  workflowStatusToPrimaryStatus,
} from '../../shared/reportNormalize';
import { normalizeReportRequestBody } from '../routes/publicReportsRoutes';
import { MongoAppStore } from '../services/mongoStore';

const VALID_JPEG_BYTES = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
]);
const VALID_PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const VALID_WEBP_BYTES = Buffer.concat([
  Buffer.from('RIFF', 'ascii'),
  Buffer.from([0x24, 0x00, 0x00, 0x00]),
  Buffer.from('WEBP', 'ascii'),
  Buffer.from('VP8 ', 'ascii'),
]);

test('detects real JPEG, PNG, and WebP magic bytes and rejects non-image payloads', () => {
  assert.equal(detectImageMimeFromMagicBytes(VALID_JPEG_BYTES), 'image/jpeg');
  assert.equal(detectImageMimeFromMagicBytes(VALID_PNG_BYTES), 'image/png');
  assert.equal(detectImageMimeFromMagicBytes(VALID_WEBP_BYTES), 'image/webp');
  assert.equal(detectImageMimeFromMagicBytes(Buffer.from('<svg></svg>')), null);
  assert.equal(detectImageMimeFromMagicBytes(Buffer.from('short')), null);
});

test('validateImageUploadBuffer enforces 5 MB limit, valid magic bytes, and matching MIME', () => {
  const jpeg = validateImageUploadBuffer(VALID_JPEG_BYTES, 'image/jpeg');
  assert.equal(jpeg.mimeType, 'image/jpeg');
  assert.equal(jpeg.ext, 'jpg');
  assert.equal(jpeg.sizeBytes, VALID_JPEG_BYTES.length);
  assert.equal(jpeg.sha256.length, 64);

  const png = validateImageUploadBuffer(VALID_PNG_BYTES, 'image/png');
  assert.equal(png.mimeType, 'image/png');
  assert.equal(png.ext, 'png');

  const webp = validateImageUploadBuffer(VALID_WEBP_BYTES, 'image/webp');
  assert.equal(webp.mimeType, 'image/webp');
  assert.equal(webp.ext, 'webp');

  assert.throws(
    () => validateImageUploadBuffer(VALID_PNG_BYTES, 'image/jpeg'),
    /does not match declared type/
  );
  assert.throws(
    () => validateImageUploadBuffer(Buffer.from('<svg><script>alert(1)</script></svg>'), 'image/svg+xml'),
    /Invalid image content/
  );
  assert.throws(
    () => validateImageUploadBuffer(Buffer.alloc(0), 'image/jpeg'),
    /empty/
  );

  const oversized = Buffer.concat([
    VALID_JPEG_BYTES,
    Buffer.alloc(MAX_PHOTO_BYTES + 1 - VALID_JPEG_BYTES.length),
  ]);
  assert.throws(
    () => validateImageUploadBuffer(oversized, 'image/jpeg'),
    /5 MB or smaller/
  );
});

test('parseAndValidateImageDataUrl validates base64 data URLs safely', () => {
  const validDataUrl = `data:image/png;base64,${VALID_PNG_BYTES.toString('base64')}`;
  const parsed = parseAndValidateImageDataUrl(validDataUrl);
  assert.equal(parsed.mimeType, 'image/png');

  const spoofedSvgDataUrl = `data:image/svg+xml;base64,${Buffer.from('<svg/>').toString('base64')}`;
  assert.throws(() => parseAndValidateImageDataUrl(spoofedSvgDataUrl));

  const mismatchedDataUrl = `data:image/jpeg;base64,${VALID_PNG_BYTES.toString('base64')}`;
  assert.throws(() => parseAndValidateImageDataUrl(mismatchedDataUrl));
});

test('extractProtectedPhotoId and demo sample asset checks enforce canonical references', () => {
  const sampleId = '65f1a2b3c4d5e6f708192a3b';
  assert.equal(extractProtectedPhotoId(`/api/photos/${sampleId}`), sampleId);
  assert.equal(extractProtectedPhotoId(`/api/uploads/${sampleId}`), sampleId);
  assert.equal(
    extractProtectedPhotoId(`https://example.com/api/photos/${sampleId}`),
    sampleId
  );
  assert.equal(extractProtectedPhotoId(sampleId), sampleId);
  assert.equal(extractProtectedPhotoId('/api/photos/not-an-object-id'), null);
  assert.equal(extractProtectedPhotoId('https://evil.example/photo.jpg'), null);

  assert.equal(
    isAllowedDemoAssetPhotoUrl('/frontend/assets/images/road_pothole_bengaluru_1796452625108.jpg'),
    true
  );
  assert.equal(
    isAllowedDemoAssetPhotoUrl('/src/assets/images/road_pothole_bengaluru_1796452625108.jpg'),
    true
  );
  assert.equal(isAllowedDemoAssetPhotoUrl('/frontend/assets/images/../secrets.txt'), false);
});

test('reportNormalize preserves backward-compatible status, issueType, and canonical photo URL', () => {
  assert.equal(normalizeReportStatus('Pending'), 'submitted');
  assert.equal(normalizeReportStatus('In Progress'), 'in_progress');
  assert.equal(normalizeReportStatus('Resolved'), 'resolved');
  assert.equal(normalizeReportStatus('Pending', 'assigned'), 'assigned');

  assert.equal(workflowStatusToPrimaryStatus('submitted'), 'Pending');
  assert.equal(workflowStatusToPrimaryStatus('under_review'), 'Pending');
  assert.equal(workflowStatusToPrimaryStatus('assigned'), 'In Progress');
  assert.equal(workflowStatusToPrimaryStatus('in_progress'), 'In Progress');
  assert.equal(workflowStatusToPrimaryStatus('resolved'), 'Resolved');
  assert.equal(workflowStatusToPrimaryStatus('closed'), 'Resolved');

  assert.equal(normalizeIssueType('Flooded Road / Waterlogging'), 'waterlogging');
  assert.equal(normalizeIssueType('Broken Drain / Manhole'), 'broken_manhole');

  const mapped = mapStoredDocToRoadReport('SR-2026-9901', {
    reportId: 'SR-2026-9901',
    citizenId: 'firebase-uid-123',
    citizenName: 'Meera Nair',
    photoFileId: '65f1a2b3c4d5e6f708192a3b',
    category: 'Pothole',
    severity: 'critical',
    description: 'Deep crater near bus bay',
    status: 'In Progress',
    workflowStatus: 'assigned',
    assignedTeam: 'Bengaluru South Road Maintenance Squad',
    location: {
      latitude: 12.9716,
      longitude: 77.5946,
      address: '100 Feet Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      source: 'device_gps',
      confidence: 'high',
    },
    createdAt: '2026-06-01T10:00:00.000Z',
  });

  assert.equal(mapped.id, 'SR-2026-9901');
  assert.equal(mapped.reporterId, 'firebase-uid-123');
  assert.equal(mapped.photoUrl, '/api/photos/65f1a2b3c4d5e6f708192a3b');
  assert.equal(mapped.issueType, 'pothole');
  assert.equal(mapped.status, 'assigned');
  assert.equal(mapped.assignedTeam, 'Bengaluru South Road Maintenance Squad');
});

test('normalizeReportRequestBody normalizes flat Android payload and preserves nested web payload', () => {
  // 1. Android flat snake_case payload with GPS coordinates
  const androidRaw = {
    photo_path: '/api/photos/65f1a2b3c4d5e6f708192a3b',
    category: 'pothole',
    description: 'Crater near bus stop',
    location_source: 'gps',
    latitude: 12.9716,
    longitude: 77.5946,
    city: 'Bengaluru',
    state: 'Karnataka',
  };
  const androidNormalized = normalizeReportRequestBody(androidRaw);
  assert.equal(androidNormalized.photoUrl, '/api/photos/65f1a2b3c4d5e6f708192a3b');
  assert.equal(androidNormalized.issueType, 'pothole');
  assert.equal(androidNormalized.publicComments, 'Crater near bus stop');
  assert.deepEqual(androidNormalized.location, {
    latitude: 12.9716,
    longitude: 77.5946,
    accuracyMeters: null,
    address: '',
    landmark: '',
    city: 'Bengaluru',
    district: '',
    state: 'Karnataka',
    source: 'device_gps',
    confidence: 'high',
  });

  // 2. Android manual location with coordinates -> 'manually_selected' / 'medium'
  const manualRaw = {
    photo_path: '/api/photos/65f1a2b3c4d5e6f708192a3b',
    category: 'waterlogging',
    location_source: 'manual',
    latitude: 28.6139,
    longitude: 77.2090,
  };
  const manualNormalized = normalizeReportRequestBody(manualRaw);
  assert.equal((manualNormalized.location as { source: string }).source, 'manually_selected');
  assert.equal((manualNormalized.location as { confidence: string }).confidence, 'medium');

  // 3. Address-only fallback (>= 4 chars address or >= 3 chars landmark) -> 'address_only' / 'low'
  const addressRaw = {
    photo_path: '/api/photos/65f1a2b3c4d5e6f708192a3b',
    category: 'road_obstruction',
    address: 'Ring Road',
    city: 'Pune',
    state: 'Maharashtra',
  };
  const addressNormalized = normalizeReportRequestBody(addressRaw);
  assert.equal((addressNormalized.location as { source: string }).source, 'address_only');
  assert.equal((addressNormalized.location as { confidence: string }).confidence, 'low');

  const landmarkRaw = {
    photo_path: '/api/photos/65f1a2b3c4d5e6f708192a3b',
    category: 'broken_manhole',
    landmark: 'Bus Depot',
  };
  const landmarkNormalized = normalizeReportRequestBody(landmarkRaw);
  assert.equal((landmarkNormalized.location as { source: string }).source, 'address_only');
  assert.equal((landmarkNormalized.location as { confidence: string }).confidence, 'low');

  // 4. Missing location (no coordinates and short/missing address/landmark) -> 'missing' / 'uncertain'
  const missingRaw = {
    photo_path: '/api/photos/65f1a2b3c4d5e6f708192a3b',
    category: 'damaged_road',
  };
  const missingNormalized = normalizeReportRequestBody(missingRaw);
  assert.equal((missingNormalized.location as { source: string }).source, 'missing');
  assert.equal((missingNormalized.location as { confidence: string }).confidence, 'uncertain');

  // 5. Web app nested location payload is preserved unchanged
  const webRaw = {
    photoUrl: '/api/photos/65f1a2b3c4d5e6f708192a3b',
    issueType: 'waterlogging',
    publicComments: 'Heavy rain flooding',
    location: {
      latitude: 19.076,
      longitude: 72.8777,
      source: 'device_gps',
      confidence: 'high',
      city: 'Mumbai',
    },
  };
  const webNormalized = normalizeReportRequestBody(webRaw);
  assert.equal(webNormalized, webRaw);

  // 6. Null/undefined/empty input defaults safely to missing / uncertain
  const emptyNormalized = normalizeReportRequestBody(null);
  assert.equal(typeof emptyNormalized.location, 'object');
  assert.equal((emptyNormalized.location as { source: string }).source, 'missing');
  assert.equal((emptyNormalized.location as { confidence: string }).confidence, 'uncertain');
});

test('deleteReportAsStaff rejects invalid report IDs strictly', async () => {
  const store = new MongoAppStore();
  await assert.rejects(
    async () => {
      await store.deleteReportAsStaff('bad report id with spaces!', {
        id: 'staff-1',
        role: 'staff',
        identifier: 'staff@pwd.gov.in',
        displayName: 'Officer Nair',
        isAdmin: true,
      });
    },
    /Invalid report ID/
  );
});

