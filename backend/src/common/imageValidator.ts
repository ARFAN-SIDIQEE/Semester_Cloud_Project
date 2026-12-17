import { BadRequestError } from './response.ts';

export type AllowedImageMime = 'image/png' | 'image/jpeg';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_IEND = Buffer.from([0x49, 0x45, 0x4e, 0x44]);

export interface ValidatedImageResult {
  mimeType: AllowedImageMime;
  extension: 'png' | 'jpg';
  sizeBytes: number;
}

export function validateMenuImageBuffer(
  buffer: Buffer,
  declaredMime: string,
  maxBytes: number,
): ValidatedImageResult {
  if (!buffer || buffer.length === 0) {
    throw new BadRequestError('Menu image file is empty', 'EMPTY_FILE');
  }

  if (buffer.length > maxBytes) {
    const maxMb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
    throw new BadRequestError(`Menu image exceeds maximum size of ${maxMb} MB`, 'FILE_TOO_LARGE');
  }

  const normalizedMime = (declaredMime || '').toLowerCase().trim();
  const allowedDeclared =
    normalizedMime === 'image/png' || normalizedMime === 'image/jpeg' || normalizedMime === 'image/jpg';

  if (!allowedDeclared) {
    throw new BadRequestError('Only PNG, JPG, and JPEG images are permitted', 'INVALID_FILE_TYPE');
  }

  // Verify actual binary magic bytes + basic structural integrity
  if (buffer.length >= 24 && buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    const ihdrTag = buffer.subarray(12, 16).toString('ascii');
    const hasIend = buffer.includes(PNG_IEND);
    if (ihdrTag !== 'IHDR' || !hasIend) {
      throw new BadRequestError('Uploaded PNG image is corrupted or incomplete', 'CORRUPTED_IMAGE');
    }
    if (normalizedMime !== 'image/png') {
      throw new BadRequestError('File signature does not match declared MIME type', 'MIME_MISMATCH');
    }
    return {
      mimeType: 'image/png',
      extension: 'png',
      sizeBytes: buffer.length,
    };
  }

  // JPEG magic bytes: FF D8 FF ... and structural marker check (EOI FF D9 or minimum valid segments)
  if (buffer.length >= 12 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    const hasEoi = buffer[buffer.length - 2] === 0xff && buffer[buffer.length - 1] === 0xd9;
    const hasEoiAnywhere = buffer.includes(Buffer.from([0xff, 0xd9]));
    if (!hasEoi && !hasEoiAnywhere) {
      throw new BadRequestError('Uploaded JPEG image is corrupted or truncated', 'CORRUPTED_IMAGE');
    }
    if (normalizedMime !== 'image/jpeg' && normalizedMime !== 'image/jpg') {
      throw new BadRequestError('File signature does not match declared MIME type', 'MIME_MISMATCH');
    }
    return {
      mimeType: 'image/jpeg',
      extension: 'jpg',
      sizeBytes: buffer.length,
    };
  }

  throw new BadRequestError(
    'Invalid or unsupported image signature. Only valid PNG, JPG, and JPEG files are allowed.',
    'INVALID_IMAGE_SIGNATURE',
  );
}
