import { ApiError } from '../lib/errors.js';
import { newId } from '../lib/ids.js';
import type { DbClient } from '../db/index.js';

/**
 * Replace a post's tags. Tags are global records so the same subject topic can
 * group posts across departments; joining rows are replaced transactionally.
 */
export async function syncPostTags(tx: DbClient, postId: string, tags: string[]): Promise<void> {
  await tx.query('DELETE FROM post_tags WHERE post_id = $1', [postId]);

  for (const tag of tags) {
    const slug = tag.toLowerCase();
    const result = await tx.query<{ id: string }>(
      `INSERT INTO tags (id, slug, label)
       VALUES ($1, $2, $3)
       ON CONFLICT (slug) DO UPDATE SET label = tags.label
       RETURNING id`,
      [newId(), slug, tag],
    );
    const tagId = result.rows[0]?.id;
    if (tagId) {
      await tx.query(
        `INSERT INTO post_tags (post_id, tag_id) VALUES ($1, $2)
         ON CONFLICT (post_id, tag_id) DO NOTHING`,
        [postId, tagId],
      );
    }
  }
}

/**
 * Validate ownership of uploaded media and replace the post's gallery in the
 * requested order. Unattached uploads never become public until a post links
 * them. Removing an image unlinks it without deleting the original file, which
 * allows moderation review and accidental-deletion recovery.
 */
export async function syncPostMedia(
  tx: DbClient,
  postId: string,
  ownerId: string,
  imageIds: string[],
  postTitle: string,
): Promise<void> {
  const uniqueIds = [...new Set(imageIds)];
  if (uniqueIds.length !== imageIds.length) {
    throw ApiError.badRequest('The same image cannot be added twice.');
  }

  if (uniqueIds.length > 0) {
    const placeholders = uniqueIds.map((_, index) => `$${index + 3}`).join(', ');
    const owned = await tx.query<{ id: string }>(
      `SELECT id FROM media
       WHERE id IN (${placeholders})
         AND owner_id = $1
         AND (post_id IS NULL OR post_id = $2)`,
      [ownerId, postId, ...uniqueIds],
    );
    if (owned.rows.length !== uniqueIds.length) {
      throw ApiError.badRequest('One or more images are unavailable. Please upload them again.', {
        imageIds: 'One or more images are unavailable. Please upload them again.',
      });
    }
  }

  // Reset the current gallery, then attach the selected set in display order.
  await tx.query('UPDATE media SET post_id = NULL, sort_order = 0 WHERE post_id = $1', [postId]);

  const fallbackAlt = `Academic image shared in “${postTitle}”`.slice(0, 180);
  for (const [index, mediaId] of uniqueIds.entries()) {
    await tx.query(
      `UPDATE media
       SET post_id = $1, sort_order = $2,
           alt_text = CASE WHEN TRIM(alt_text) = '' THEN $3 ELSE alt_text END
       WHERE id = $4 AND owner_id = $5`,
      [postId, index, fallbackAlt, mediaId, ownerId],
    );
  }
}
