/**
 * Shared validation contracts. The same rules run in the browser for instant
 * feedback and on the server as the authoritative check. This avoids the
 * common failure mode where client and server disagree about valid input.
 */
import { z } from 'zod';
import {
  EVALUATION_VERDICTS,
  FEED_SORTS,
  MAX_IMAGE_BYTES,
  MAX_IMAGES_PER_POST,
  MAX_PAGE,
  POST_TYPES,
  REPORT_REASONS,
  REPORT_TARGET_TYPES,
} from './constants.js';

const trimmed = (min: number, max: number, label: string) =>
  z
    .string({ error: `${label} is required.` })
    .trim()
    .min(min, `${label} must be at least ${min} characters.`)
    .max(max, `${label} must be at most ${max} characters.`);

const id = z.string().trim().min(8, 'That selection is not valid.');

/** Strong but not performatively complex password rules. */
const password = z
  .string({ error: 'Password is required.' })
  .min(8, 'Use at least 8 characters.')
  .max(72, 'Password must be 72 characters or fewer.')
  .regex(/[a-z]/, 'Add at least one lowercase letter.')
  .regex(/[A-Z]/, 'Add at least one uppercase letter.')
  .regex(/[0-9]/, 'Add at least one number.');

export const studentIdSchema = z
  .string({ error: 'Student ID is required.' })
  .trim()
  .min(4, 'Student ID looks too short.')
  .max(24, 'Student ID looks too long.')
  .regex(/^[A-Za-z0-9-]+$/, 'Use only letters, numbers, and hyphens.');

export const handleSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'Handle must be at least 3 characters.')
  .max(24, 'Handle must be 24 characters or fewer.')
  .regex(/^[a-z0-9][a-z0-9_-]*$/, 'Use lowercase letters, numbers, hyphens, or underscores.')
  .refine((value) => !['admin', 'moderator', 'qonnect', 'support'].includes(value), {
    message: 'That handle is reserved.',
  });

const tagsSchema = z
  .array(
    z
      .string()
      .trim()
      .min(2, 'Tags need at least 2 characters.')
      .max(24, 'Tags can be at most 24 characters.')
      .regex(/^[a-zA-Z0-9+#.-]+$/, 'Use letters, numbers, +, #, ., or -.'),
  )
  .max(5, 'Add up to 5 tags.')
  .default([])
  .transform((values) => {
    // Normalize and de-duplicate tags so "Database" and "database" do not split
    // a topic into two nearly identical chips.
    return [...new Set(values.map((value) => value.toLowerCase()))];
  });

const imageIdsSchema = z
  .array(id)
  .max(MAX_IMAGES_PER_POST, `You can add up to ${MAX_IMAGES_PER_POST} images.`)
  .default([]);

export const registerSchema = z.object({
  displayName: trimmed(2, 60, 'Full name'),
  email: z
    .string({ error: 'University email is required.' })
    .trim()
    .toLowerCase()
    .email('Enter a valid email address.')
    .max(160),
  studentId: studentIdSchema,
  password,
  departmentId: id,
  academicSessionId: id.optional().nullable(),
  acceptedGuidelines: z.literal(true, {
    message: 'Please agree to the community guidelines.',
  }),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

export const verifyEmailSchema = z.object({
  token: z.string().trim().min(20, 'This verification link is invalid.'),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(20, 'This reset link is invalid.'),
  password,
});

export function minimumPostBodyLength(type: string): number {
  return type === 'image' ? 10 : 20;
}

export const createPostSchema = z
  .object({
    type: z.enum(POST_TYPES),
    title: trimmed(6, 140, 'Title'),
    body: z
      .string({ error: 'Details are required.' })
      .trim()
      .max(12000, 'Details must be 12,000 characters or fewer.'),
    subjectId: id,
    academicSessionId: id.optional().nullable(),
    tags: tagsSchema,
    imageIds: imageIdsSchema,
  })
  .superRefine((value, ctx) => {
    const minBody = minimumPostBodyLength(value.type);
    if (value.body.length < minBody) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['body'],
        message:
          value.type === 'image'
            ? 'Add a short, meaningful caption for the image.'
            : `Add at least ${minBody} characters of academic context.`,
      });
    }
    if (value.type === 'image' && value.imageIds.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['imageIds'],
        message: 'Image posts need at least one image.',
      });
    }
  });

export const updatePostSchema = z.object({
  title: trimmed(6, 140, 'Title'),
  body: z.string().trim().min(1, 'Details are required.').max(12000),
  subjectId: id,
  academicSessionId: id.optional().nullable(),
  tags: tagsSchema,
  imageIds: imageIdsSchema,
});

export const createCommentSchema = z.object({
  body: trimmed(1, 2000, 'Comment'),
});

export const createAnswerSchema = z.object({
  body: trimmed(10, 12000, 'Answer'),
});

export const evaluateAnswerSchema = z
  .object({
    verdict: z.enum(EVALUATION_VERDICTS),
    explanation: z.string().trim().max(1000, 'Explanation must be 1,000 characters or fewer.').optional(),
  })
  .superRefine((value, ctx) => {
    // Academic feedback has to be actionable. Marking an answer incorrect
    // without saying why is not useful to the author or future readers.
    if (value.verdict === 'incorrect' && !value.explanation?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['explanation'],
        message: 'Explain what is incorrect so the answer can be improved.',
      });
    }
  });

export const reportSchema = z
  .object({
    targetType: z.enum(REPORT_TARGET_TYPES),
    targetId: id,
    reason: z.enum(REPORT_REASONS),
    details: z.string().trim().max(800, 'Details must be 800 characters or fewer.').optional(),
  })
  .superRefine((value, ctx) => {
    if (value.reason === 'other' && !value.details?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['details'],
        message: 'Please describe the issue.',
      });
    }
  });

export const updateProfileSchema = z.object({
  displayName: trimmed(2, 60, 'Full name'),
  handle: handleSchema,
  bio: z.string().trim().max(280, 'Bio must be 280 characters or fewer.').optional().nullable(),
  departmentId: id,
  academicSessionId: id.optional().nullable(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required.'),
  newPassword: password,
});

export const feedQuerySchema = z.object({
  sort: z.enum(FEED_SORTS).default('latest'),
  type: z.enum(POST_TYPES).optional(),
  subject: z.string().trim().max(120).optional(),
  department: z.string().trim().max(120).optional(),
  session: z.string().trim().max(120).optional(),
  author: z.string().trim().max(120).optional(),
  q: z.string().trim().max(120).optional(),
  page: z.coerce
    .number()
    .int()
    .min(1)
    .max(MAX_PAGE, `Page must be ${MAX_PAGE} or lower.`)
    .default(1),
  limit: z.coerce.number().int().min(1).max(30).default(10),
});

export const searchQuerySchema = z.object({
  q: z.string().trim().max(120).default(''),
});

export const adminReviewSchema = z.object({
  decision: z.enum(['approve', 'reject']),
  note: z.string().trim().max(500).optional(),
});

export const moderationActionSchema = z.object({
  action: z.enum(['hide', 'restore', 'remove']),
  note: z.string().trim().min(3, 'Add a short moderation note.').max(500),
});

export const resolveReportSchema = z.object({
  status: z.enum(['resolved', 'dismissed']),
  note: z.string().trim().min(3, 'Add a short resolution note.').max(500),
});

export const facultyApprovalSchema = z.object({
  decision: z.enum(['approve', 'revoke']),
  note: z.string().trim().max(500).optional(),
});

export const createDepartmentSchema = z.object({
  name: trimmed(2, 80, 'Department name'),
  code: trimmed(2, 8, 'Department code').transform((value) => value.toUpperCase()),
  description: z.string().trim().max(500).optional().nullable(),
});

export const createAcademicSessionSchema = z.object({
  term: z.enum(['Spring', 'Summer', 'Fall']),
  year: z.coerce.number().int().min(2000).max(2100),
  name: trimmed(3, 60, 'Session name'),
  isCurrent: z.boolean().default(false),
});

export const createSubjectSchema = z.object({
  departmentId: id,
  code: trimmed(2, 20, 'Subject code').transform((value) => value.toUpperCase()),
  name: trimmed(3, 100, 'Subject name'),
  description: z.string().trim().max(800).optional().nullable(),
});

export const imageUploadMetaSchema = z.object({
  altText: z.string().trim().max(180).optional(),
});

export const grantFacultySchema = z.object({
  handle: handleSchema,
  note: z.string().trim().max(500).optional(),
});

/** Guard client-side file selection before the upload request is attempted. */
export function validateImageFile(file: File): string | null {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    return 'Only JPEG, PNG, and WebP images are supported.';
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return 'Each image must be 10 MB or smaller.';
  }
  return null;
}
