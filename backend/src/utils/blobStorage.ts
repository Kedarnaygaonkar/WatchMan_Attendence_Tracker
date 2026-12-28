import { put, del } from '@vercel/blob';
import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { config } from '../config';
import { AppError } from '../middleware/errorHandler';

const ALLOWED_IMAGE_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB

function hasBlobCredentials(): boolean {
  return Boolean(
    process.env.BLOB_READ_WRITE_TOKEN ||
    (process.env.VERCEL_OIDC_TOKEN && process.env.BLOB_STORE_ID)
  );
}

/**
 * Uploads a Buffer to Vercel Blob (public store) and returns the CDN URL.
 * Falls back to local disk uploads/ directory only if Blob credentials are absent.
 */
export async function uploadImageBuffer(
  buffer: Buffer,
  folder: string,
  prefix: string,
  mimeType = 'image/jpeg'
): Promise<string> {
  if (buffer.byteLength > MAX_IMAGE_BYTES) {
    throw new AppError('Image exceeds maximum allowed size of 4MB', 400);
  }

  const ext = ALLOWED_IMAGE_MIME[mimeType.toLowerCase()] || 'jpg';
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || 'img';
  const pathname = `${folder}/${safePrefix}-${Date.now()}-${uuidv4().slice(0, 8)}.${ext}`;

  if (hasBlobCredentials()) {
    const blob = await put(pathname, buffer, {
      access: 'public',
      contentType: mimeType,
      addRandomSuffix: false,
    });
    return blob.url;
  }

  // Local dev fallback if no Blob credentials configured
  const uploadDir = path.resolve(config.uploads.dir);
  fs.mkdirSync(uploadDir, { recursive: true });
  const filename = `${safePrefix}-${uuidv4()}.${ext}`;
  fs.writeFileSync(path.join(uploadDir, filename), buffer);
  return `/uploads/${filename}`;
}

/**
 * Accepts either a base64 data URL (`data:image/...;base64,...`) or an existing URL.
 * If it is a base64 image, decodes and uploads it to Vercel Blob and returns the CDN URL.
 */
export async function uploadBase64Image(
  input: string | undefined | null,
  folder: string,
  prefix: string
): Promise<string | undefined> {
  if (!input || typeof input !== 'string') return undefined;
  const trimmed = input.trim();
  if (!trimmed) return undefined;

  // Already a remote URL or local /uploads path
  if (!trimmed.startsWith('data:image/')) {
    return trimmed;
  }

  const match = /^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/.exec(trimmed);
  if (!match) {
    return trimmed;
  }

  const mimeType = match[1].toLowerCase();
  if (!ALLOWED_IMAGE_MIME[mimeType]) {
    throw new AppError(`Unsupported image format: ${mimeType}`, 400);
  }

  const buffer = Buffer.from(match[2], 'base64');
  return uploadImageBuffer(buffer, folder, prefix, mimeType);
}

/**
 * Best-effort cleanup of a newly uploaded Blob URL (e.g. if a concurrent race DB insert fails).
 */
export function deleteBlobSafe(url: string | undefined | null): void {
  if (!url || !url.includes('blob.vercel-storage.com') || !hasBlobCredentials()) return;
  void del(url).catch(() => {});
}
