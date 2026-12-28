import { put, del } from '@vercel/blob';
import crypto from 'crypto';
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
const EMPTY_SHA256 = crypto.createHash('sha256').update('').digest('hex');

interface CloudinaryConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

function getCloudinaryConfig(): CloudinaryConfig | null {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  if (cloudName && apiKey && apiSecret) return { cloudName, apiKey, apiSecret };

  const cldUrl = process.env.CLOUDINARY_URL?.trim();
  if (cldUrl) {
    const match = /^cloudinary:\/\/([^:]+):([^@]+)@([^/\s]+)$/.exec(cldUrl);
    if (match) return { apiKey: match[1], apiSecret: match[2], cloudName: match[3] };
  }
  return null;
}

interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  publicUrl: string;
}

function getR2Config(): R2Config | null {
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  const bucket = process.env.R2_BUCKET_NAME?.trim();
  const publicUrl = process.env.R2_PUBLIC_URL?.trim()?.replace(/\/+$/, '');

  if (!accountId || !accessKeyId || !secretAccessKey || !bucket || !publicUrl) {
    return null;
  }
  return { accountId, accessKeyId, secretAccessKey, bucket, publicUrl };
}

function hasBlobCredentials(): boolean {
  return Boolean(
    process.env.BLOB_READ_WRITE_TOKEN ||
    (process.env.VERCEL_OIDC_TOKEN && process.env.BLOB_STORE_ID)
  );
}

function hmacSha256(key: crypto.BinaryLike, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function signR2Request(method: 'PUT' | 'DELETE', key: string, payloadHash: string, r2: R2Config) {
  const host = `${r2.accountId}.r2.cloudflarestorage.com`;
  const encodedPath = `/${[r2.bucket, ...key.split('/')].map(encodeURIComponent).join('/')}`;
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const credentialScope = `${dateStamp}/auto/s3/aws4_request`;

  const canonicalHeaders =
    `host:${host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';

  const canonicalRequest = [method, encodedPath, '', canonicalHeaders, signedHeaders, payloadHash].join('\n');
  const canonicalHash = crypto.createHash('sha256').update(canonicalRequest, 'utf8').digest('hex');
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, credentialScope, canonicalHash].join('\n');

  const kDate = hmacSha256(`AWS4${r2.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, 'auto');
  const kService = hmacSha256(kRegion, 's3');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');

  return {
    url: `https://${host}${encodedPath}`,
    headers: {
      Host: host,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
      Authorization: `AWS4-HMAC-SHA256 Credential=${r2.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    },
  };
}

async function uploadToR2(buffer: Buffer, key: string, mimeType: string, r2: R2Config): Promise<string> {
  const payloadHash = crypto.createHash('sha256').update(buffer).digest('hex');
  const signed = signR2Request('PUT', key, payloadHash, r2);
  const res = await fetch(signed.url, {
    method: 'PUT',
    headers: {
      ...signed.headers,
      'Content-Type': mimeType,
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
    body: new Uint8Array(buffer),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new AppError(`Cloudflare R2 upload failed (${res.status}): ${errText.slice(0, 120)}`, 502);
  }
  return `${r2.publicUrl}/${key}`;
}

async function deleteFromR2(key: string, r2: R2Config): Promise<void> {
  const signed = signR2Request('DELETE', key, EMPTY_SHA256, r2);
  await fetch(signed.url, { method: 'DELETE', headers: signed.headers });
}

function signCloudinary(params: Record<string, string>, apiSecret: string): string {
  const toSign = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return crypto.createHash('sha1').update(`${toSign}${apiSecret}`, 'utf8').digest('hex');
}

async function uploadToCloudinary(
  buffer: Buffer,
  publicId: string,
  mimeType: string,
  cld: CloudinaryConfig
): Promise<string> {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = signCloudinary({ public_id: publicId, timestamp }, cld.apiSecret);

  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(buffer)], { type: mimeType }), 'upload');
  form.append('api_key', cld.apiKey);
  form.append('public_id', publicId);
  form.append('timestamp', timestamp);
  form.append('signature', signature);

  const res = await fetch(`https://api.cloudinary.com/v1_1/${cld.cloudName}/image/upload`, {
    method: 'POST',
    body: form,
  });
  const body = (await res.json().catch(() => null)) as { secure_url?: string; error?: { message?: string } } | null;
  if (!res.ok || !body?.secure_url) {
    throw new AppError(`Cloudinary upload failed (${res.status}): ${body?.error?.message || 'unknown error'}`, 502);
  }
  return body.secure_url;
}

async function deleteFromCloudinary(url: string, cld: CloudinaryConfig): Promise<void> {
  const marker = `/${cld.cloudName}/image/upload/`;
  const idx = url.indexOf(marker);
  if (idx === -1) return;
  const remainder = url.slice(idx + marker.length).replace(/^v\d+\//, '');
  const publicId = decodeURIComponent(remainder.replace(/\.[a-zA-Z0-9]+$/, ''));
  if (!publicId) return;

  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = signCloudinary({ invalidate: 'true', public_id: publicId, timestamp }, cld.apiSecret);

  const params = new URLSearchParams({
    public_id: publicId,
    timestamp,
    invalidate: 'true',
    api_key: cld.apiKey,
    signature,
  });
  await fetch(`https://api.cloudinary.com/v1_1/${cld.cloudName}/image/destroy`, {
    method: 'POST',
    body: params,
  });
}

/**
 * Uploads a Buffer to Cloudinary (primary) or Cloudflare R2, falling back to Vercel Blob
 * if neither is configured yet, or local disk uploads/ in local dev.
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
  const stem = `${folder}/${safePrefix}-${Date.now()}-${uuidv4().slice(0, 8)}`;
  const pathname = `${stem}.${ext}`;

  const cld = getCloudinaryConfig();
  if (cld) {
    return uploadToCloudinary(buffer, stem, mimeType, cld);
  }

  const r2 = getR2Config();
  if (r2) {
    return uploadToR2(buffer, pathname, mimeType, r2);
  }

  if (hasBlobCredentials()) {
    const blob = await put(pathname, buffer, {
      access: 'public',
      contentType: mimeType,
      addRandomSuffix: false,
    });
    return blob.url;
  }

  // Local dev fallback if no cloud object storage credentials configured
  const uploadDir = path.resolve(config.uploads.dir);
  fs.mkdirSync(uploadDir, { recursive: true });
  const filename = `${safePrefix}-${uuidv4()}.${ext}`;
  fs.writeFileSync(path.join(uploadDir, filename), buffer);
  return `/uploads/${filename}`;
}

/**
 * Accepts either a base64 data URL (`data:image/...;base64,...`) or an existing URL.
 * If it is a base64 image, decodes and uploads it to cloud object storage and returns the CDN URL.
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
 * Best-effort cleanup of a newly uploaded cloud URL (R2 or Vercel Blob)
 * when a concurrent check-in/check-out race loses to another request.
 */
export function deleteBlobSafe(url: string | undefined | null): void {
  if (!url) return;
  const cld = getCloudinaryConfig();
  if (cld && url.includes(`res.cloudinary.com/${cld.cloudName}/`)) {
    void deleteFromCloudinary(url, cld).catch(() => {});
    return;
  }
  const r2 = getR2Config();
  if (r2 && url.startsWith(`${r2.publicUrl}/`)) {
    const key = decodeURIComponent(url.slice(r2.publicUrl.length + 1));
    void deleteFromR2(key, r2).catch(() => {});
    return;
  }
  if (url.includes('blob.vercel-storage.com') && hasBlobCredentials()) {
    void del(url).catch(() => {});
  }
}
