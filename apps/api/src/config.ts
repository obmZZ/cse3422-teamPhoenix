import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';
import { MAX_IMAGE_BYTES, MAX_IMAGES_PER_POST } from '@qonnect/shared';
import { decodeOutboxEncryptionKey } from './lib/secrets.js';

/**
 * Find the workspace root from either the monorepo root or an app directory.
 * This lets `npm run dev`, `npm run seed`, and the production server all load
 * the same root `.env` file.
 */
function findProjectRoot(start: string): string {
  let current = path.resolve(start);
  for (let depth = 0; depth < 6; depth += 1) {
    const packagePath = path.join(current, 'package.json');
    if (fs.existsSync(packagePath)) {
      try {
        const pkg = JSON.parse(fs.readFileSync(packagePath, 'utf8')) as { workspaces?: unknown };
        if (pkg.workspaces) return current;
      } catch {
        // Ignore malformed package files while walking upward.
      }
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return path.resolve(start);
}

export const projectRoot = findProjectRoot(process.cwd());
export const apiDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Shell environment wins over dotenv so deployment platforms can inject
// secrets. An app-local .env is loaded first, followed by the root .env.
for (const candidate of [path.join(apiDir, '.env'), path.join(projectRoot, '.env')]) {
  if (fs.existsSync(candidate)) dotenv.config({ path: candidate, override: false });
}

/**
 * Parse an explicitly documented boolean set. Unknown values return `null` so
 * a typo in a security-sensitive flag fails startup instead of becoming false.
 */
export function parseBooleanEnvValue(
  value: string | undefined,
  defaultValue: boolean,
): boolean | null {
  if (value === undefined || value.trim() === '') return defaultValue;
  switch (value.trim().toLowerCase()) {
    case 'true':
    case '1':
    case 'yes':
    case 'on':
      return true;
    case 'false':
    case '0':
    case 'no':
    case 'off':
      return false;
    default:
      return null;
  }
}

const booleanish = (defaultValue: boolean) =>
  z
    .string()
    .optional()
    .transform((value, ctx) => {
      const parsed = parseBooleanEnvValue(value, defaultValue);
      if (parsed === null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Use true/false, 1/0, yes/no, or on/off.',
        });
        return z.NEVER;
      }
      return parsed;
    });

/** Distinguish "unset" from an explicit false for TLS mode validation. */
const optionalBooleanish = z
  .string()
  .optional()
  .transform((value, ctx) => {
    if (value === undefined || value.trim() === '') return undefined;
    const parsed = parseBooleanEnvValue(value, false);
    if (parsed === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Use true/false, 1/0, yes/no, or on/off.',
      });
      return z.NEVER;
    }
    return parsed;
  });

const emailAddress = z.string().trim().email('Enter a valid email address.');

/** Extract the address from either "Name <address>" or a bare address. */
function extractAddress(value: string): string {
  const match = /<([^<>]+)>\s*$/.exec(value);
  return (match?.[1] ?? value).trim();
}

function extractDisplayName(value: string): string | null {
  const match = /^\s*([^<>]*)<[^<>]+>\s*$/.exec(value);
  return match?.[1]?.trim().replace(/^["']|["']$/g, '') || null;
}

/** Strip control characters before using an operator-provided display name. */
function sanitizeDisplayName(value: string | undefined): string {
  const cleaned = Array.from(value ?? 'Qonnect')
    .filter((character) => {
      const code = character.codePointAt(0) ?? 0;
      return code >= 32 && code !== 127;
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return cleaned || 'Qonnect';
}

interface ResolvedSmtpTls {
  secure: boolean;
  requireTls: boolean;
}

/**
 * Reject unsafe or contradictory SMTP TLS combinations. Port 465 is implicit
 * TLS; port 587 is authenticated STARTTLS. Alternate submission ports are
 * accepted only when encryption is explicitly required.
 */
export function resolveSmtpTls(
  port: number,
  secure: boolean,
  requireTls: boolean | undefined,
): ResolvedSmtpTls {
  if (port === 465) {
    if (!secure) {
      throw new Error('SMTP port 465 requires SMTP_SECURE=true (implicit TLS).');
    }
    if (requireTls === true) {
      throw new Error('SMTP port 465 uses implicit TLS; do not enable SMTP_REQUIRE_TLS.');
    }
    return { secure: true, requireTls: false };
  }

  if (port === 587) {
    if (secure) {
      throw new Error('SMTP port 587 uses STARTTLS; set SMTP_SECURE=false.');
    }
    if (requireTls === false) {
      throw new Error('SMTP port 587 requires SMTP_REQUIRE_TLS=true.');
    }
    return { secure: false, requireTls: true };
  }

  if (requireTls === true) return { secure: false, requireTls: true };
  if (secure) return { secure: true, requireTls: false };
  throw new Error(
    'Encrypted SMTP submission is required. Set SMTP_SECURE=true or SMTP_REQUIRE_TLS=true.',
  );
}


export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    WEB_ORIGIN: z.string().url().default('http://localhost:5173'),
    API_PUBLIC_ORIGIN: z.string().url().default('http://localhost:4000'),
    CORS_ORIGINS: z.string().optional().default(''),
    DATABASE_URL: z.string().optional(),
    DATABASE_SSL_CA: z.string().optional(),
    PGLITE_DATA_DIR: z.string().optional(),
    UPLOAD_DIR: z.string().optional(),
    UIU_EMAIL_DOMAINS: z.string().default('uiu.ac.bd'),
    SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
    BCRYPT_ROUNDS: z.coerce.number().int().min(8).max(15).default(12),
    MAX_IMAGES_PER_POST: z.coerce
      .number()
      .int()
      .min(1)
      .max(MAX_IMAGES_PER_POST)
      .default(MAX_IMAGES_PER_POST),
    MAX_IMAGE_BYTES: z.coerce
      .number()
      .int()
      .min(1024)
      .max(MAX_IMAGE_BYTES)
      .default(MAX_IMAGE_BYTES),
    EXPOSE_DEV_EMAIL_LINKS: booleanish(process.env.NODE_ENV !== 'production'),
    AUTO_MIGRATE: booleanish(process.env.NODE_ENV !== 'production'),
    AUTO_SEED: booleanish(process.env.NODE_ENV === 'development'),
    DISABLE_RATE_LIMIT: booleanish(process.env.NODE_ENV === 'test'),
    TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
    SEED_PASSWORD: z.string().min(8).default('QonnectDemo!24'),
    APP_BASE_URL: z.string().url().optional(),
    SMTP_HOST: z.string().optional(),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
    SMTP_SECURE: booleanish(false),
    SMTP_REQUIRE_TLS: optionalBooleanish,
    SMTP_USER: z.string().optional(),
    SMTP_PASS: z.string().optional(),
    SMTP_USERNAME: z.string().optional(),
    SMTP_PASSWORD: z.string().optional(),
    MAIL_FROM: z.string().default('Qonnect <no-reply@qonnect.local>'),
    MAIL_FROM_NAME: z.string().optional(),
    MAIL_FROM_ADDRESS: z.string().optional(),
    MAIL_REPLY_TO: z.string().optional(),
    MAIL_ENVELOPE_FROM: z.string().optional(),
    EMAIL_VERIFICATION_TOKEN_TTL_MINUTES: z.coerce
      .number()
      .int()
      .min(5)
      .max(10_080)
      .default(1440),
    EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS: z.coerce
      .number()
      .int()
      .min(0)
      .max(3600)
      .default(60),
    EMAIL_VERIFICATION_MAX_SENDS_PER_HOUR: z.coerce.number().int().min(1).max(20).default(5),
    EMAIL_OUTBOX_ENCRYPTION_KEY: z.string().optional(),
    EMAIL_OUTBOX_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(20).default(6),
    EMAIL_OUTBOX_WORKER_ENABLED: booleanish(true),
    EMAIL_OUTBOX_INTERVAL_MS: z.coerce.number().int().min(500).max(300_000).default(15_000),
    EMAIL_OUTBOX_BATCH_SIZE: z.coerce.number().int().min(1).max(100).default(10),
    EMAIL_OUTBOX_LOCK_SECONDS: z.coerce.number().int().min(30).max(900).default(120),
    EMAIL_OUTBOX_BACKOFF_BASE_SECONDS: z.coerce.number().int().min(5).max(3600).default(30),
    EMAIL_OUTBOX_BACKOFF_MAX_SECONDS: z.coerce.number().int().min(30).max(86_400).default(3600),
  })
  .superRefine((value, ctx) => {
    const smtpUsername = value.SMTP_USERNAME?.trim() || value.SMTP_USER?.trim();
    const smtpPassword = value.SMTP_PASSWORD || value.SMTP_PASS;
    const appBaseUrl = (value.APP_BASE_URL?.trim() || value.WEB_ORIGIN).replace(/\/$/, '');
    const hasSmtp = Boolean(value.SMTP_HOST?.trim());

    if ((smtpUsername && !smtpPassword) || (!smtpUsername && smtpPassword)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['SMTP_USERNAME'],
        message: 'SMTP username and password must be supplied together.',
      });
    }

    const configuredKey = value.EMAIL_OUTBOX_ENCRYPTION_KEY?.trim();
    if (configuredKey && !decodeOutboxEncryptionKey(configuredKey)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['EMAIL_OUTBOX_ENCRYPTION_KEY'],
        message: 'Use a 32-byte key encoded as 64 hex characters or base64.',
      });
    }

    if (hasSmtp) {
      try {
        resolveSmtpTls(
          value.SMTP_PORT,
          value.SMTP_SECURE,
          value.SMTP_REQUIRE_TLS,
        );
      } catch (error) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['SMTP_PORT'],
          message: error instanceof Error ? error.message : 'SMTP TLS configuration is invalid.',
        });
      }
      if (value.SMTP_PORT === 25) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['SMTP_PORT'],
          message:
            'Port 25 is not an authenticated submission port. Use your provider\'s MSA port such as 587, 465, or 2525.',
        });
      }
    }

    if (value.MAIL_REPLY_TO && !emailAddress.safeParse(value.MAIL_REPLY_TO).success) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['MAIL_REPLY_TO'],
        message: 'Enter a valid Reply-To email address.',
      });
    }
    if (
      value.MAIL_ENVELOPE_FROM &&
      !emailAddress.safeParse(value.MAIL_ENVELOPE_FROM).success
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['MAIL_ENVELOPE_FROM'],
        message: 'Enter a valid envelope sender email address.',
      });
    }

    if (value.NODE_ENV === 'production') {
      if (!value.DATABASE_URL?.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['DATABASE_URL'],
          message:
            'DATABASE_URL is required in production. Embedded PGlite is restricted to development and tests.',
        });
      }
      if (value.EXPOSE_DEV_EMAIL_LINKS) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['EXPOSE_DEV_EMAIL_LINKS'],
          message: 'Development email links must be disabled in production.',
        });
      }
      if (value.DISABLE_RATE_LIMIT) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['DISABLE_RATE_LIMIT'],
          message: 'Rate limiting must not be disabled in production.',
        });
      }

      if (!appBaseUrl.startsWith('https://')) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['APP_BASE_URL'],
          message: 'APP_BASE_URL (or WEB_ORIGIN) must be an absolute HTTPS URL in production.',
        });
      }
      if (!hasSmtp) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['SMTP_HOST'],
          message: 'SMTP_HOST is required in production; console or mock delivery is not allowed.',
        });
      }
      if (!smtpUsername || !smtpPassword) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['SMTP_USERNAME'],
          message: 'Authenticated SMTP credentials are required in production.',
        });
      }
      if (!configuredKey) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['EMAIL_OUTBOX_ENCRYPTION_KEY'],
          message: 'A secret-managed 32-byte outbox encryption key is required in production.',
        });
      }
      if (!value.EMAIL_OUTBOX_WORKER_ENABLED) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['EMAIL_OUTBOX_WORKER_ENABLED'],
          message:
            'The in-process outbox worker must be enabled in production; no external worker is configured.',
        });
      }
      if (!value.MAIL_FROM_ADDRESS?.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['MAIL_FROM_ADDRESS'],
          message: 'MAIL_FROM_ADDRESS is required in production.',
        });
      } else if (!emailAddress.safeParse(value.MAIL_FROM_ADDRESS).success) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['MAIL_FROM_ADDRESS'],
          message: 'Enter a valid verified sender address.',
        });
      }
    }
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  // Configuration errors need to be loud at boot but must not print secrets.
  console.error('Invalid Qonnect environment configuration:');
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const env = parsed.data;
const normalizeDomains = (value: string) =>
  value
    .split(',')
    .map((domain) => domain.trim().toLowerCase().replace(/^@/, ''))
    .filter(Boolean);

const rawOrigins = [env.WEB_ORIGIN, env.API_PUBLIC_ORIGIN, ...env.CORS_ORIGINS.split(',')]
  .map((origin) => origin.trim())
  .filter(Boolean);

const appBaseUrl = (env.APP_BASE_URL?.trim() || env.WEB_ORIGIN).replace(/\/$/, '');
const smtpUsername = env.SMTP_USERNAME?.trim() || env.SMTP_USER?.trim() || null;
const smtpPassword = env.SMTP_PASSWORD || env.SMTP_PASS || null;
const mailFromAddress =
  env.MAIL_FROM_ADDRESS?.trim() || extractAddress(env.MAIL_FROM) || 'no-reply@qonnect.local';
const mailFromName = sanitizeDisplayName(
  env.MAIL_FROM_NAME || extractDisplayName(env.MAIL_FROM) || 'Qonnect',
);
const smtpHasHost = Boolean(env.SMTP_HOST?.trim());
const smtpTls = smtpHasHost
  ? resolveSmtpTls(env.SMTP_PORT, env.SMTP_SECURE, env.SMTP_REQUIRE_TLS)
  : { secure: false, requireTls: true };

export const config = {
  env: env.NODE_ENV,
  isProduction: env.NODE_ENV === 'production',
  isTest: env.NODE_ENV === 'test',
  port: env.PORT,
  webOrigin: env.WEB_ORIGIN.replace(/\/$/, ''),
  appBaseUrl,
  apiPublicOrigin: env.API_PUBLIC_ORIGIN.replace(/\/$/, ''),
  corsOrigins: [...new Set(rawOrigins.map((origin) => origin.replace(/\/$/, '')))],
  databaseUrl: env.DATABASE_URL?.trim() || null,
  databaseSslCa: env.DATABASE_SSL_CA ? path.resolve(projectRoot, env.DATABASE_SSL_CA) : null,
  pgliteDataDir: path.resolve(projectRoot, env.PGLITE_DATA_DIR || 'data/pglite'),
  uploadDir: path.resolve(projectRoot, env.UPLOAD_DIR || 'uploads'),
  migrationsDir: path.join(apiDir, 'migrations'),
  webDistDir: path.join(projectRoot, 'apps', 'web', 'dist'),
  projectRoot,
  emailDomains: normalizeDomains(env.UIU_EMAIL_DOMAINS),
  sessionTtlDays: env.SESSION_TTL_DAYS,
  bcryptRounds: env.BCRYPT_ROUNDS,
  maxImagesPerPost: env.MAX_IMAGES_PER_POST,
  maxImageBytes: env.MAX_IMAGE_BYTES,
  exposeDevEmailLinks: env.EXPOSE_DEV_EMAIL_LINKS,
  autoMigrate: env.AUTO_MIGRATE,
  autoSeed: env.AUTO_SEED,
  disableRateLimit: env.DISABLE_RATE_LIMIT,
  trustProxy: env.TRUST_PROXY,
  seedPassword: env.SEED_PASSWORD,
  cookieName: 'qonnect_session',
  verification: {
    tokenTtlMinutes: env.EMAIL_VERIFICATION_TOKEN_TTL_MINUTES,
    tokenTtlMs: env.EMAIL_VERIFICATION_TOKEN_TTL_MINUTES * 60 * 1000,
    resetTokenTtlMinutes: 60,
    resetTokenTtlMs: 60 * 60 * 1000,
    resendCooldownSeconds: env.EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS,
    maxSendsPerHour: env.EMAIL_VERIFICATION_MAX_SENDS_PER_HOUR,
  },
  outbox: {
    enabled: env.EMAIL_OUTBOX_WORKER_ENABLED,
    encryptionKey: env.EMAIL_OUTBOX_ENCRYPTION_KEY?.trim() || null,
    maxAttempts: env.EMAIL_OUTBOX_MAX_ATTEMPTS,
    intervalMs: env.EMAIL_OUTBOX_INTERVAL_MS,
    batchSize: env.EMAIL_OUTBOX_BATCH_SIZE,
    lockSeconds: env.EMAIL_OUTBOX_LOCK_SECONDS,
    backoffBaseSeconds: env.EMAIL_OUTBOX_BACKOFF_BASE_SECONDS,
    backoffMaxSeconds: env.EMAIL_OUTBOX_BACKOFF_MAX_SECONDS,
  },
  mail: {
    host: env.SMTP_HOST?.trim() || null,
    port: env.SMTP_PORT,
    secure: smtpTls.secure,
    requireTls: smtpTls.requireTls,
    user: smtpUsername,
    pass: smtpPassword,
    from: { name: mailFromName, address: mailFromAddress },
    replyTo: env.MAIL_REPLY_TO?.trim() || null,
    envelopeFrom: env.MAIL_ENVELOPE_FROM?.trim() || null,
  },
} as const;

/** UIU launch-domain check. The allowlist lives in configuration, never code. */
export function isAllowedUniversityEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  return config.emailDomains.some((domain) => normalized.endsWith(`@${domain}`));
}
