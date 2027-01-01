import {
  BookOpen,
  HelpCircle,
  Image as ImageIcon,
  MessagesSquare,
  type LucideIcon,
} from 'lucide-react';
import { POST_TYPE_META, type PostType } from '@qonnect/shared';
import styles from './PostTypeTag.module.css';

const TYPE_ICON: Record<PostType, LucideIcon> = {
  question: HelpCircle,
  discussion: MessagesSquare,
  knowledge: BookOpen,
  image: ImageIcon,
};

/**
 * A quiet type label. The tint changes slightly per type, but the icon and
 * words do the real work so the feed never becomes a rainbow of badges.
 */
export function PostTypeTag({ type, large = false }: { type: PostType; large?: boolean }) {
  const Icon = TYPE_ICON[type];
  return (
    <span className={`${styles.tag} ${styles[type]} ${large ? styles.large : ''}`}>
      <Icon size={large ? 14 : 12} strokeWidth={1.9} aria-hidden="true" />
      {POST_TYPE_META[type].label}
    </span>
  );
}

export { TYPE_ICON as POST_TYPE_ICON };
