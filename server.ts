import './backend/index';

/**
 * Normalizes report request body from Android mobile (flat snake_case) or Web (nested location)
 * into CreateReportInput format.
 */
export function normalizeReportRequestBody(
  rawBody: unknown
): Record<string, unknown> {
  const body =
    rawBody && typeof rawBody === 'object'
      ? (rawBody as Record<string, unknown>)
      : {};

  // If rawBody.location is already an object, return rawBody unchanged.
  if (body.location && typeof body.location === 'object') {
    return rawBody as Record<string, unknown>;
  }

  const lat =
    typeof body.latitude === 'number' && Number.isFinite(body.latitude)
      ? body.latitude
      : null;
  const lng =
    typeof body.longitude === 'number' && Number.isFinite(body.longitude)
      ? body.longitude
      : null;

  const address = typeof body.address === 'string' ? body.address : '';
  const landmark = typeof body.landmark === 'string' ? body.landmark : '';
  const city = typeof body.city === 'string' ? body.city : '';
  const district = typeof body.district === 'string' ? body.district : '';
  const state = typeof body.state === 'string' ? body.state : '';

  let source: 'device_gps' | 'manually_selected' | 'address_only' | 'missing';
  if (body.location_source === 'gps' && lat !== null && lng !== null) {
    source = 'device_gps';
  } else if (lat !== null && lng !== null) {
    source = 'manually_selected';
  } else if (address.trim().length >= 4 || landmark.trim().length >= 3) {
    source = 'address_only';
  } else {
    source = 'missing';
  }

  let confidence: 'high' | 'medium' | 'low' | 'uncertain';
  switch (source) {
    case 'device_gps':
      confidence = 'high';
      break;
    case 'manually_selected':
      confidence = 'medium';
      break;
    case 'address_only':
      confidence = 'low';
      break;
    case 'missing':
    default:
      confidence = 'uncertain';
      break;
  }

  return {
    ...body,
    photoUrl: body.photoUrl ?? body.photo_path,
    issueType: body.issueType ?? body.category,
    publicComments: body.publicComments ?? body.description ?? '',
    location: {
      latitude: lat,
      longitude: lng,
      accuracyMeters: null,
      address,
      landmark,
      city,
      district,
      state,
      source,
      confidence,
    },
  };
}
