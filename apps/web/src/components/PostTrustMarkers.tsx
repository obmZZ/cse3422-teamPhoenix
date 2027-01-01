import { BadgeCheck, CheckCircle2, CircleDashed } from 'lucide-react';
import type { PostSummary } from '@qonnect/shared';
import { Badge } from './ui';

/**
 * Trust markers are kept visually separate from the engagement row. Upvotes
 * are never rendered as a correctness signal; accepted and faculty-verified
 * states get their own explicit words.
 */
export function PostTrustMarkers({
  post,
}: {
  post: Pick<PostSummary, 'type' | 'isAccepted' | 'hasFacultyVerifiedAnswer' | 'answerCount'>;
}) {
  if (post.type !== 'question') return null;

  return (
    <span className="trustMarkers">
      {post.isAccepted ? (
        <Badge tone="success" title="The person who asked selected an accepted answer">
          <CheckCircle2 size={11} aria-hidden="true" />
          Accepted answer
        </Badge>
      ) : null}
      {post.hasFacultyVerifiedAnswer ? (
        <Badge tone="gold" title="A verified faculty member reviewed an answer">
          <BadgeCheck size={11} aria-hidden="true" />
          Faculty verified
        </Badge>
      ) : null}
      {post.answerCount === 0 ? (
        <Badge tone="neutral">
          <CircleDashed size={11} aria-hidden="true" />
          Unanswered
        </Badge>
      ) : null}
    </span>
  );
}
