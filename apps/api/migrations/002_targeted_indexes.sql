-- Targeted indexes for the pilot's feed, notification, media-maintenance, and
-- tag-discovery queries. Forward-only and idempotent for safe replays.

-- Stable deep-page ordering for the latest feed.
CREATE INDEX IF NOT EXISTS idx_posts_feed_latest_id
  ON posts (status, created_at DESC, id DESC);

-- Unread notification badge / inbox query.
CREATE INDEX IF NOT EXISTS idx_notifications_unread
  ON notifications (user_id, created_at DESC)
  WHERE is_read = FALSE;

-- Orphan-media cleanup scans unattached rows by age.
CREATE INDEX IF NOT EXISTS idx_media_unattached_created
  ON media (created_at)
  WHERE post_id IS NULL;

-- Tag discovery joins from tag to post.
CREATE INDEX IF NOT EXISTS idx_post_tags_tag
  ON post_tags (tag_id, post_id);

-- "Faculty verified answer exists" badge on feed rows.
CREATE INDEX IF NOT EXISTS idx_answers_post_verified
  ON answers (post_id)
  WHERE status = 'published' AND is_faculty_verified = TRUE;
