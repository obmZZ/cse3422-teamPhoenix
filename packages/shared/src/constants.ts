/**
 * Shared, framework-agnostic constants for Qonnect.
 * Keeping labels here means the API and UI describe the same academic
 * workflows with exactly the same language.
 */

export const PRODUCT_NAME = 'Qonnect';
export const PRODUCT_TAGLINE = 'Connect Knowledge. Share Answers.';

export const POST_TYPES = ['question', 'discussion', 'knowledge', 'image'] as const;
export type PostType = (typeof POST_TYPES)[number];

export const POST_TYPE_META: Record<
  PostType,
  { label: string; plural: string; description: string; prompt: string }
> = {
  question: {
    label: 'Question',
    plural: 'Questions',
    description: 'Ask for help and collect structured answers.',
    prompt: 'What are you trying to understand?',
  },
  discussion: {
    label: 'Discussion',
    plural: 'Discussions',
    description: 'Open a thoughtful subject conversation.',
    prompt: 'What should the community discuss?',
  },
  knowledge: {
    label: 'Knowledge',
    plural: 'Knowledge',
    description: 'Share an explanation, study note, or solved problem.',
    prompt: 'What did you learn that others should know?',
  },
  image: {
    label: 'Image',
    plural: 'Images',
    description: 'Share academic pictures, diagrams, or handwritten work.',
    prompt: 'What academic image are you sharing?',
  },
};

export const USER_ROLES = ['student', 'faculty', 'moderator', 'admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const ACCOUNT_STATUSES = [
  'pending_email_verification',
  'pending_student_id_review',
  'active',
  'rejected',
  'suspended',
] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export const ACCOUNT_STATUS_META: Record<
  AccountStatus,
  { label: string; description: string; tone: 'info' | 'warning' | 'success' | 'danger' }
> = {
  pending_email_verification: {
    label: 'Email verification needed',
    description: 'Confirm your UIU email address to continue onboarding.',
    tone: 'info',
  },
  pending_student_id_review: {
    label: 'Student ID under review',
    description:
      'Your email is confirmed. A UIU administrator now needs to approve your student ID.',
    tone: 'warning',
  },
  active: {
    label: 'Verified UIU student',
    description: 'Your account can take part in the Qonnect community.',
    tone: 'success',
  },
  rejected: {
    label: 'Verification unsuccessful',
    description: 'Your student verification was not approved. Contact the Qonnect team.',
    tone: 'danger',
  },
  suspended: {
    label: 'Account suspended',
    description: 'This account is read-only while a moderation issue is reviewed.',
    tone: 'danger',
  },
};

export const FACULTY_STATUSES = ['none', 'pending', 'approved', 'revoked'] as const;
export type FacultyStatus = (typeof FACULTY_STATUSES)[number];

export const EVALUATION_VERDICTS = ['correct', 'incorrect'] as const;
export type EvaluationVerdict = (typeof EVALUATION_VERDICTS)[number];

export const REPORT_TARGET_TYPES = ['post', 'comment', 'answer'] as const;
export type ReportTargetType = (typeof REPORT_TARGET_TYPES)[number];

export const REPORT_REASONS = [
  'spam',
  'harassment',
  'misleading',
  'duplicate',
  'inappropriate',
  'privacy',
  'other',
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  spam: 'Spam or advertising',
  harassment: 'Harassment or hate',
  misleading: 'Unsafe or misleading academic answer',
  duplicate: 'Duplicate content',
  inappropriate: 'Inappropriate content',
  privacy: 'Exposes private information',
  other: 'Something else',
};

export const CONTENT_STATUSES = ['published', 'hidden', 'removed'] as const;
export type ContentStatus = (typeof CONTENT_STATUSES)[number];

export const REPORT_STATUSES = ['open', 'resolved', 'dismissed'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

/** Sorting modes exposed by the feed API. */
export const FEED_SORTS = ['latest', 'popular'] as const;
export type FeedSort = (typeof FEED_SORTS)[number];

/** UI copy is deliberately explicit: upvotes are engagement, not correctness. */
export const UPVOTE_DISCLAIMER = 'Upvotes show community engagement — not academic correctness.';

/** Result page sizes are capped on the server as well as requested by the client. */
export const PAGE_SIZE = 10;
export const MAX_PAGE_SIZE = 30;
/**
 * Hard page ceiling. It keeps offset scans bounded while still allowing a
 * student to reach older community content through the normal pager.
 */
export const MAX_PAGE = 500;

/** Authoritative upload policy shared by the API, browser, and documentation. */
export const MAX_IMAGES_PER_POST = 5;
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

/** Human-friendly relative time thresholds used by the UI. */
export const TRUST_SIGNAL_COPY = {
  upvote: 'Community upvote',
  accepted: 'Accepted by the asker',
  facultyVerified: 'Faculty verified',
  incorrect: 'Marked for correction',
} as const;
