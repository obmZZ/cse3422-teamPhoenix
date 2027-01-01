import fs from 'node:fs/promises';
import path from 'node:path';
import sharp, { type Metadata } from 'sharp';
import multer from 'multer';
import { config } from '../config.js';
import { ApiError } from './errors.js';
import { newId } from './ids.js';

let storageReady: Promise<void> | null = null;

/**
 * Create the upload directory before the API reports itself ready. Startup
 * fails loudly if storage cannot be prepared instead of accepting uploads that
 * can never be written.
 */
export async function initImageStorage(): Promise<void> {
  if (!storageReady) {
    storageReady = fs
      .mkdir(config.uploadDir, { recursive: true })
      .then(() => undefined)
      .catch((error: unknown) => {
        storageReady = null;
        throw error;
      });
  }
  await storageReady;
}

/**
 * Memory upload with a hard file-size cap and tight multipart field limits.
 * The content is validated and re-encoded by Sharp before it becomes a file.
 */
export const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxImageBytes, files: 1, fields: 2, fieldSize: 2048, parts: 4 },
});

export interface ProcessedImage {
  id: string;
  storageKey: string;
  thumbKey: string;
  mimeType: 'image/webp';
  width: number;
  height: number;
  sizeBytes: number;
}

const ACCEPTED_FORMATS = new Set(['jpeg', 'png', 'webp']);
const MAX_CONCURRENT_IMAGE_JOBS = 2;

let activeJobs = 0;
const jobQueue: Array<() => void> = [];

/** Bound Sharp memory use instead of letting every request decode at once. */
async function acquireImageSlot(): Promise<void> {
  if (activeJobs < MAX_CONCURRENT_IMAGE_JOBS) {
    activeJobs += 1;
    return;
  }
  await new Promise<void>((resolve) => {
    jobQueue.push(() => {
      activeJobs += 1;
      resolve();
    });
  });
}

function releaseImageSlot(): void {
  activeJobs = Math.max(0, activeJobs - 1);
  const next = jobQueue.shift();
  if (next) next();
}

/** Resolve a generated key inside the configured upload root. */
export function mediaPath(key: string): string {
  const trimmed = key.trim();
  if (
    !trimmed ||
    trimmed === '.' ||
    trimmed === '..' ||
    trimmed.includes('/') ||
    trimmed.includes('\\') ||
    trimmed.includes('\0')
  ) {
    throw new Error('Invalid media storage key.');
  }
  const root = path.resolve(config.uploadDir);
  const resolved = path.resolve(root, trimmed);
  const rootWithSep = root.endsWith(path.sep) ? root : `${root}${path.sep}`;
  if (!resolved.startsWith(rootWithSep)) {
    throw new Error('Resolved media path escapes configured upload directory.');
  }
  return resolved;
}

/**
 * Verify the actual image signature, strip metadata (including GPS EXIF),
 * normalize orientation, re-encode to WebP, and create a thumbnail.
 */
export async function processImage(buffer: Buffer, originalName: string): Promise<ProcessedImage> {
  await acquireImageSlot();
  try {
    return await processImageWithSlot(buffer, originalName);
  } finally {
    releaseImageSlot();
  }
}

async function processImageWithSlot(
  buffer: Buffer,
  originalName: string,
): Promise<ProcessedImage> {
  let metadata: Metadata;
  try {
    metadata = await sharp(buffer, { limitInputPixels: 50_000_000 }).metadata();
  } catch {
    throw ApiError.badRequest('That file is not a readable image.');
  }

  if (!metadata.format || !ACCEPTED_FORMATS.has(metadata.format)) {
    throw ApiError.badRequest('Only JPEG, PNG, and WebP images are accepted.');
  }

  await initImageStorage();

  const id = newId();
  const pipeline = sharp(buffer, { limitInputPixels: 50_000_000 }).rotate();

  const [main, thumb] = await Promise.all([
    pipeline
      .clone()
      .resize(2400, 2400, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 84, effort: 4 })
      .toBuffer(),
    pipeline
      .clone()
      .resize(900, 900, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 78, effort: 3 })
      .toBuffer(),
  ]);

  // Read dimensions from the re-encoded image so the gallery reserves the
  // correct aspect ratio before the file finishes downloading.
  const rendered = await sharp(main).metadata();
  const storageKey = `${id}.webp`;
  const thumbKey = `${id}-thumb.webp`;
  const outputs = [
    { path: mediaPath(storageKey), data: main },
    { path: mediaPath(thumbKey), data: thumb },
  ];

  // Wait for both writes before deciding the outcome. If either fails, remove
  // every output from this upload so no unattached half-image is left behind.
  const writes = await Promise.allSettled(
    outputs.map((output) => fs.writeFile(output.path, output.data)),
  );
  const failed = writes.find((write) => write.status === 'rejected');
  if (failed) {
    await removeMediaFiles(storageKey, thumbKey);
    throw failed.reason;
  }

  // The original filename is intentionally not written to disk or exposed.
  void originalName;

  return {
    id,
    storageKey,
    thumbKey,
    mimeType: 'image/webp',
    width: rendered.width ?? 1600,
    height: rendered.height ?? 1200,
    sizeBytes: main.byteLength,
  };
}

/** Best-effort cleanup used after a failed write or database insert. */
export async function removeMediaFiles(storageKey: string, thumbKey: string): Promise<void> {
  const remove = (key: string) =>
    fs.unlink(mediaPath(key)).catch((error: unknown) => {
      // A failed batch may never have written one of the variants. Missing
      // files are already clean; only real I/O failures deserve a warning.
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw error;
    });
  const results = await Promise.allSettled([remove(storageKey), remove(thumbKey)]);
  const failures = results.filter((result) => result.status === 'rejected').length;
  if (failures > 0) {
    // Generated names are random and contain no user content. Log only the
    // count so an operator knows a manual storage sweep may be needed.
    console.warn(`Media cleanup left ${failures} generated file(s) in the upload directory.`);
  }
}

export function mediaUrls(id: string): { url: string; thumbUrl: string } {
  return {
    url: `/api/v1/media/${id}`,
    thumbUrl: `/api/v1/media/${id}/thumb`,
  };
}
