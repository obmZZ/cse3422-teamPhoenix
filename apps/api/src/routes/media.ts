import { Router, type Request, type Response } from 'express';
import { imageUploadMetaSchema } from '@qonnect/shared';
import { getDb } from '../db/index.js';
import { asyncHandler, ApiError } from '../lib/errors.js';
import { requireParticipant } from '../lib/auth.js';
import { imageUpload, mediaPath, mediaUrls, processImage, removeMediaFiles } from '../lib/images.js';
import { parseBody } from '../lib/validate.js';

export const mediaRouter = Router();

/**
 * Upload one image. The returned media id is attached to a post later, which
 * enables per-file progress and keeps post creation transactional.
 */
mediaRouter.post(
  '/media',
  requireParticipant,
  imageUpload.single('image'),
  asyncHandler(async (req, res) => {
    if (!req.file) throw ApiError.badRequest('Choose an image to upload.');
    const { altText } = parseBody(imageUploadMetaSchema, req.body);
    const processed = await processImage(req.file.buffer, req.file.originalname);

    try {
      const db = await getDb();
      await db.query(
        `INSERT INTO media (
           id, owner_id, storage_key, thumb_key, mime_type,
           width, height, size_bytes, alt_text
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          processed.id,
          req.auth!.user.id,
          processed.storageKey,
          processed.thumbKey,
          processed.mimeType,
          processed.width,
          processed.height,
          processed.sizeBytes,
          altText?.slice(0, 180) ?? '',
        ],
      );
    } catch (error) {
      await removeMediaFiles(processed.storageKey, processed.thumbKey);
      throw error;
    }

    const urls = mediaUrls(processed.id);
    res.status(201).json({
      media: {
        id: processed.id,
        ...urls,
        width: processed.width,
        height: processed.height,
        altText: altText ?? '',
      },
    });
  }),
);

type MediaAccessRow = {
  owner_id: string;
  storage_key: string;
  thumb_key: string;
  post_id: string | null;
  post_status: 'published' | 'hidden' | 'removed' | null;
  post_author_id: string | null;
};

/**
 * Serve media through an authorization check instead of exposing the upload
 * directory. Hidden/removed content is visible only to its owner or moderators.
 */
async function serveMedia(req: Request, res: Response, variant: 'full' | 'thumb'): Promise<void> {
  const db = await getDb();
  const id = req.params.id!;
  if (!id || id.length < 8) throw ApiError.notFound();

  const result = await db.query<MediaAccessRow>(
    `SELECT m.owner_id, m.storage_key, m.thumb_key, m.post_id,
            p.status AS post_status, p.author_id AS post_author_id
     FROM media m
     LEFT JOIN posts p ON p.id = m.post_id
     WHERE m.id = $1
     LIMIT 1`,
    [id],
  );
  const media = result.rows[0];
  if (!media) throw ApiError.notFound();

  const viewer = req.auth?.user ?? null;
  const isPublic = media.post_status === 'published';
  // Unattached uploads stay private to their uploader until a post publishes
  // them. Checking the owner id (not just the linked post) prevents members
  // from browsing another person's unpublished media.
  const isOwner = Boolean(
    viewer && (viewer.id === media.owner_id || viewer.id === media.post_author_id),
  );
  const canModerate = Boolean(viewer?.permissions.canModerate);
  if (!isPublic && !isOwner && !canModerate) throw ApiError.notFound();

  const key = variant === 'thumb' ? media.thumb_key : media.storage_key;
  const absolute = mediaPath(key);
  res.setHeader(
    'Cache-Control',
    isPublic ? 'public, max-age=31536000, immutable' : 'private, no-store',
  );
  res.type('image/webp');
  res.sendFile(absolute, (error) => {
    if (!error || res.headersSent) return;
    // sendFile() may report ENOENT after the desired media headers were staged.
    // Replace them so a missing file is never cached as an immutable WebP.
    for (const header of [
      'Content-Type',
      'Content-Length',
      'Content-Encoding',
      'Accept-Ranges',
      'Last-Modified',
      'ETag',
      'Cache-Control',
    ]) {
      res.removeHeader(header);
    }
    res.setHeader('Cache-Control', 'no-store');
    res.status(404).json({
      error: { code: 'NOT_FOUND', message: 'That image is unavailable.' },
    });
  });
}

mediaRouter.get('/media/:id/thumb', asyncHandler(async (req, res) => serveMedia(req, res, 'thumb')));
mediaRouter.get('/media/:id', asyncHandler(async (req, res) => serveMedia(req, res, 'full')));
