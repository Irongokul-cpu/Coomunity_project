import crypto from 'node:crypto';

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB

export type AllowedImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

export interface ValidatedImageBuffer {
  buffer: Buffer;
  mimeType: AllowedImageMime;
  ext: 'jpg' | 'png' | 'webp';
  sizeBytes: number;
  sha256: string;
}

/**
 * Inspects leading magic bytes of an image buffer to verify actual binary format
 * (JPEG, PNG, or WebP) rather than trusting client-declared Content-Type alone.
 */
export function detectImageMimeFromMagicBytes(
  buffer: Buffer
): AllowedImageMime | null {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WebP: "RIFF" <4 bytes> "WEBP"
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }

  return null;
}

export function normalizeDeclaredImageMime(
  rawMime: string | undefined | null
): AllowedImageMime | null {
  if (!rawMime) return null;
  const cleaned = rawMime.split(';')[0].trim().toLowerCase();
  if (cleaned === 'image/jpeg' || cleaned === 'image/jpg') return 'image/jpeg';
  if (cleaned === 'image/png') return 'image/png';
  if (cleaned === 'image/webp') return 'image/webp';
  return null;
}

export function validateImageUploadBuffer(
  buffer: Buffer,
  declaredMime?: string | null
): ValidatedImageBuffer {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('Uploaded photo file is empty.');
  }

  if (buffer.length > MAX_PHOTO_BYTES) {
    throw new Error('Photo must be 5 MB or smaller.');
  }

  const detectedMime = detectImageMimeFromMagicBytes(buffer);
  if (!detectedMime) {
    throw new Error(
      'Invalid image content. Please upload a real JPEG, PNG, or WebP photograph.'
    );
  }

  if (declaredMime) {
    const normalizedDeclared = normalizeDeclaredImageMime(declaredMime);
    if (!normalizedDeclared) {
      throw new Error(
        'Unsupported image MIME type. Only JPEG, PNG, and WebP are permitted.'
      );
    }
    if (normalizedDeclared !== detectedMime) {
      throw new Error(
        `Image file signature (${detectedMime}) does not match declared type (${normalizedDeclared}).`
      );
    }
  }

  const ext =
    detectedMime === 'image/png'
      ? 'png'
      : detectedMime === 'image/webp'
        ? 'webp'
        : 'jpg';

  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');

  return {
    buffer,
    mimeType: detectedMime,
    ext,
    sizeBytes: buffer.length,
    sha256,
  };
}

export function parseAndValidateImageDataUrl(
  dataUrl: string
): ValidatedImageBuffer {
  if (typeof dataUrl !== 'string') {
    throw new Error('Invalid image payload.');
  }
  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(
    dataUrl.trim()
  );
  if (!match) {
    throw new Error(
      'Invalid image format. Please upload a JPEG, PNG, or WebP photo.'
    );
  }
  const declaredMime = match[1];
  const buffer = Buffer.from(match[2], 'base64');
  return validateImageUploadBuffer(buffer, declaredMime);
}

/**
 * Extracts a GridFS 24-hex ObjectId from a protected API photo reference
 * (`/api/photos/:id`, `/api/uploads/:id`, or bare 24-hex ObjectId).
 */
export function extractProtectedPhotoId(photoRef: string): string | null {
  if (typeof photoRef !== 'string') return null;
  const trimmed = photoRef.trim();
  if (!trimmed) return null;

  if (/^[a-f0-9]{24}$/i.test(trimmed)) {
    return trimmed.toLowerCase();
  }

  let pathname = trimmed;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    try {
      pathname = new URL(trimmed).pathname;
    } catch {
      return null;
    }
  }

  const match = /^\/api\/(?:photos|uploads)\/([a-f0-9]{24})$/i.exec(pathname);
  return match ? match[1].toLowerCase() : null;
}

export function isAllowedDemoAssetPhotoUrl(photoRef: string): boolean {
  return (
    typeof photoRef === 'string' &&
    /^\/(?:frontend|src)\/assets\/images\/[a-zA-Z0-9._-]+\.(?:jpg|jpeg|png|webp)$/i.test(
      photoRef.trim()
    )
  );
}
