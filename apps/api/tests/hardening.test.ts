import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { envSchema, parseBooleanEnvValue } from '../src/config.js';
import { resolveDatabaseMode, resolvePostgresSsl } from '../src/db/index.js';
import { isMutationOriginAllowed } from '../src/lib/origin.js';
import { mediaPath } from '../src/lib/images.js';

/**
 * Focused hardening tests. These are pure or configuration-level checks so
 * they can prove fail-closed behaviour without opening a production database.
 */
describe('production hardening contracts', () => {
  it('parses only the documented boolean environment values', () => {
    expect(parseBooleanEnvValue(undefined, true)).toBe(true);
    expect(parseBooleanEnvValue('', false)).toBe(false);
    expect(parseBooleanEnvValue(' TRUE ', false)).toBe(true);
    expect(parseBooleanEnvValue('1', false)).toBe(true);
    expect(parseBooleanEnvValue('yes', false)).toBe(true);
    expect(parseBooleanEnvValue('on', false)).toBe(true);
    expect(parseBooleanEnvValue('0', true)).toBe(false);
    expect(parseBooleanEnvValue('no', true)).toBe(false);
    expect(parseBooleanEnvValue('off', true)).toBe(false);
    expect(parseBooleanEnvValue('tru', true)).toBeNull();
    expect(parseBooleanEnvValue('enabled', true)).toBeNull();
  });

  it('requires DATABASE_URL and safe flags in production configuration', () => {
    const base = {
      NODE_ENV: 'production',
      EXPOSE_DEV_EMAIL_LINKS: 'false',
      DISABLE_RATE_LIMIT: 'false',
      AUTO_SEED: 'false',
    };
    const productionMail = {
      APP_BASE_URL: 'https://qonnect.example',
      SMTP_HOST: 'smtp.example-provider.com',
      SMTP_PORT: '587',
      SMTP_SECURE: 'false',
      SMTP_REQUIRE_TLS: 'true',
      SMTP_USERNAME: 'smtp-user',
      SMTP_PASSWORD: 'smtp-password',
      MAIL_FROM_ADDRESS: 'no-reply@qonnect.example',
      EMAIL_OUTBOX_ENCRYPTION_KEY: 'a'.repeat(64),
    };
    const missing = envSchema.safeParse(base);
    expect(missing.success).toBe(false);
    if (!missing.success) {
      expect(missing.error.flatten().fieldErrors.DATABASE_URL?.[0]).toContain('required');
    }

    const valid = envSchema.safeParse({
      ...base,
      DATABASE_URL: 'postgres://qonnect@127.0.0.1:5432/qonnect',
      ...productionMail,
    });
    expect(valid.success).toBe(true);

    const unsafeLinks = envSchema.safeParse({
      ...base,
      DATABASE_URL: 'postgres://qonnect@127.0.0.1:5432/qonnect',
      ...productionMail,
      EXPOSE_DEV_EMAIL_LINKS: 'true',
    });
    expect(unsafeLinks.success).toBe(false);

    const unsafeRateLimit = envSchema.safeParse({
      ...base,
      DATABASE_URL: 'postgres://qonnect@127.0.0.1:5432/qonnect',
      ...productionMail,
      DISABLE_RATE_LIMIT: 'true',
    });
    expect(unsafeRateLimit.success).toBe(false);
  });

  it('fails closed when production mail is unconfigured or TLS is ambiguous', () => {
    const base = {
      NODE_ENV: 'production',
      EXPOSE_DEV_EMAIL_LINKS: 'false',
      DISABLE_RATE_LIMIT: 'false',
      AUTO_SEED: 'false',
      DATABASE_URL: 'postgres://qonnect@127.0.0.1:5432/qonnect',
      APP_BASE_URL: 'https://qonnect.example',
      MAIL_FROM_ADDRESS: 'no-reply@qonnect.example',
      EMAIL_OUTBOX_ENCRYPTION_KEY: 'b'.repeat(64),
    };
    const noSmtp = envSchema.safeParse(base);
    expect(noSmtp.success).toBe(false);
    if (!noSmtp.success) {
      expect(noSmtp.error.flatten().fieldErrors.SMTP_HOST?.[0]).toContain('required');
    }

    const implicitTlsMismatch = envSchema.safeParse({
      ...base,
      SMTP_HOST: 'smtp.example-provider.com',
      SMTP_PORT: '465',
      SMTP_SECURE: 'false',
      SMTP_USERNAME: 'user',
      SMTP_PASSWORD: 'pass',
    });
    expect(implicitTlsMismatch.success).toBe(false);

    const startTlsDowngrade = envSchema.safeParse({
      ...base,
      SMTP_HOST: 'smtp.example-provider.com',
      SMTP_PORT: '587',
      SMTP_SECURE: 'false',
      SMTP_REQUIRE_TLS: 'false',
      SMTP_USERNAME: 'user',
      SMTP_PASSWORD: 'pass',
    });
    expect(startTlsDowngrade.success).toBe(false);

    const missingKey = envSchema.safeParse({
      ...base,
      EMAIL_OUTBOX_ENCRYPTION_KEY: undefined,
      SMTP_HOST: 'smtp.example-provider.com',
      SMTP_PORT: '587',
      SMTP_SECURE: 'false',
      SMTP_REQUIRE_TLS: 'true',
      SMTP_USERNAME: 'user',
      SMTP_PASSWORD: 'pass',
    });
    expect(missingKey.success).toBe(false);
  });

  it('never falls back to PGlite in production', () => {
    expect(resolveDatabaseMode(false, null)).toBe('pglite');
    expect(resolveDatabaseMode(false, 'postgres://local/qonnect')).toBe('postgres');
    expect(() => resolveDatabaseMode(true, null)).toThrow(/DATABASE_URL is required/);
    expect(resolveDatabaseMode(true, 'postgres://managed/qonnect')).toBe('postgres');
  });

  it('verifies PostgreSQL TLS certificates when TLS is requested', () => {
    expect(resolvePostgresSsl('postgres://u@127.0.0.1/qonnect', true)).toBeUndefined();
    expect(resolvePostgresSsl('postgres://u@db/qonnect?sslmode=disable', true)).toBe(false);
    expect(resolvePostgresSsl('postgres://u@db/qonnect?sslmode=require', true)).toEqual({
      rejectUnauthorized: true,
    });
    expect(resolvePostgresSsl('postgres://u@db/qonnect?sslmode=verify-full', true)).toEqual({
      rejectUnauthorized: true,
    });
    expect(resolvePostgresSsl('postgres://u@db/qonnect?ssl=true', true)).toEqual({
      rejectUnauthorized: true,
    });
    expect(resolvePostgresSsl('postgres://u@db/qonnect?sslmode=no-verify', false)).toEqual({
      rejectUnauthorized: false,
    });
    expect(() => resolvePostgresSsl('postgres://u@db/qonnect?sslmode=no-verify', true)).toThrow(
      /not allowed in production/,
    );
  });

  it('enforces the origin policy for cookie-authenticated writes', () => {
    const base = {
      requestOrigin: 'https://qonnect.example',
      allowedOrigins: ['https://staging.qonnect.example'],
      isProduction: true,
      referer: null,
      fetchSite: null,
    };
    expect(isMutationOriginAllowed({ ...base, origin: 'https://qonnect.example' })).toBe(true);
    expect(
      isMutationOriginAllowed({ ...base, origin: 'https://staging.qonnect.example' }),
    ).toBe(true);
    expect(isMutationOriginAllowed({ ...base, origin: 'https://evil.example' })).toBe(false);
    expect(isMutationOriginAllowed({ ...base, origin: null })).toBe(false);
    expect(
      isMutationOriginAllowed({ ...base, origin: 'null', allowedOrigins: [], isProduction: false }),
    ).toBe(false);
    expect(
      isMutationOriginAllowed({
        ...base,
        origin: undefined,
        referer: 'https://qonnect.example/posts/1',
      }),
    ).toBe(true);
    expect(
      isMutationOriginAllowed({
        ...base,
        origin: undefined,
        referer: 'https://evil.example/posts/1',
      }),
    ).toBe(false);
    expect(
      isMutationOriginAllowed({
        ...base,
        origin: undefined,
        fetchSite: 'cross-site',
      }),
    ).toBe(false);
    expect(
      isMutationOriginAllowed({ ...base, origin: undefined, isProduction: false }),
    ).toBe(true);
  });

  it('contains generated media paths inside the upload root', () => {
    const safe = mediaPath('generated.webp');
    expect(path.basename(safe)).toBe('generated.webp');
    expect(path.isAbsolute(safe)).toBe(true);
    expect(() => mediaPath('../../etc/passwd')).toThrow(/Invalid media storage key/);
    expect(() => mediaPath('..\\..\\etc\\passwd')).toThrow(/Invalid media storage key/);
    expect(() => mediaPath('')).toThrow(/Invalid media storage key/);
  });
});
