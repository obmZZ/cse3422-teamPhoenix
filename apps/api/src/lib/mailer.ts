import nodemailer, { type SendMailOptions, type Transporter } from 'nodemailer';
import { config } from '../config.js';
import type { EmailEventType, EmailPayload } from './emailTypes.js';
import { renderEmailForEvent } from './emailTemplates.js';

/**
 * The only place SMTP is configured. Development may use a console sink when
 * no host is set; production fails configuration validation and never falls
 * back to a mock transport. Message bodies and token-bearing URLs are never
 * sent to the application logger in production.
 */
let transporter: Transporter | null = null;

export type MailMode = 'smtp' | 'development-console';

export interface MailHealth {
  ok: boolean;
  mode: MailMode;
  configured: boolean;
  checkedAt: string;
  errorCode: string | null;
}

let cachedHealth: MailHealth | null = null;
let healthCheckedAtMs = 0;
const HEALTH_CACHE_MS = 60_000;

export function mailMode(): MailMode {
  return config.mail.host ? 'smtp' : 'development-console';
}

export interface SmtpTransportInput {
  host: string;
  port: number;
  secure: boolean;
  requireTls: boolean;
  user: string | null;
  pass: string | null;
}

/**
 * Pure transport configuration so tests can prove the TLS/mode contract
 * without opening a socket. Port/TLS mismatches are rejected earlier by the
 * environment schema; this function only translates validated values.
 */
export function buildSmtpTransportOptions(input: SmtpTransportInput) {
  return {
    host: input.host,
    port: input.port,
    secure: input.secure,
    requireTLS: input.requireTls,
    auth:
      input.user && input.pass
        ? { user: input.user, pass: input.pass }
        : undefined,
    tls: {
      minVersion: 'TLSv1.2' as const,
      rejectUnauthorized: true,
    },
    connectionTimeout: 15_000,
    greetingTimeout: 10_000,
    socketTimeout: 30_000,
    pool: true,
    maxConnections: 2,
    maxMessages: 100,
    logger: false,
    debug: false,
  };
}

function getTransporter(): Transporter | null {
  if (!config.mail.host) return null;
  if (transporter) return transporter;

  transporter = nodemailer.createTransport(
    buildSmtpTransportOptions({
      host: config.mail.host,
      port: config.mail.port,
      secure: config.mail.secure,
      requireTls: config.mail.requireTls,
      user: config.mail.user,
      pass: config.mail.pass,
    }),
  );
  return transporter;
}

/** Mask an address so ordinary logs do not contain full recipient identities. */
export function maskRecipient(email: string): string {
  const [local = '', domain = ''] = email.split('@');
  const visible = local.slice(0, 1);
  return `${visible}${'*'.repeat(Math.max(1, Math.min(6, local.length - 1)))}@${domain}`;
}

export function safeMailErrorCode(error: unknown): string {
  const code = (error as { code?: string } | null)?.code;
  if (typeof code === 'string' && /^[A-Z0-9_-]{2,40}$/i.test(code)) return code;
  const responseCode = (error as { responseCode?: number } | null)?.responseCode;
  if (typeof responseCode === 'number') return `SMTP_${responseCode}`;
  return 'MAIL_DELIVERY_FAILED';
}

/**
 * Connectivity + authentication diagnostic. It deliberately says nothing
 * about inbox placement, SPF, DKIM, or DMARC; those are separate checks.
 */
export async function verifyMailTransport(): Promise<MailHealth> {
  const checkedAt = new Date().toISOString();
  if (!config.mail.host) {
    const result: MailHealth = {
      ok: !config.isProduction,
      mode: 'development-console',
      configured: false,
      checkedAt,
      errorCode: config.isProduction ? 'MAIL_NOT_CONFIGURED' : null,
    };
    cachedHealth = result;
    healthCheckedAtMs = Date.now();
    return result;
  }

  try {
    await getTransporter()?.verify();
    const result: MailHealth = {
      ok: true,
      mode: 'smtp',
      configured: true,
      checkedAt,
      errorCode: null,
    };
    cachedHealth = result;
    healthCheckedAtMs = Date.now();
    return result;
  } catch (error) {
    const result: MailHealth = {
      ok: false,
      mode: 'smtp',
      configured: true,
      checkedAt,
      errorCode: safeMailErrorCode(error),
    };
    cachedHealth = result;
    healthCheckedAtMs = Date.now();
    return result;
  }
}

/** Cached health for readiness checks; a provider outage must not crash-loop. */
export async function getMailHealth(force = false): Promise<MailHealth> {
  if (!force && cachedHealth && Date.now() - healthCheckedAtMs < HEALTH_CACHE_MS) {
    return cachedHealth;
  }
  return verifyMailTransport();
}

interface DeliverResult {
  mode: MailMode;
  providerResponseCode: number | null;
}

async function deliverMessage(message: SendMailOptions): Promise<DeliverResult> {
  const transport = getTransporter();
  if (!transport) {
    if (config.isProduction) {
      const error = new Error('SMTP is not configured.') as Error & { code: string };
      error.code = 'MAIL_NOT_CONFIGURED';
      throw error;
    }
    if (!config.isTest) {
      // Deliberately no message body or token: development links are returned
      // to the local UI/API response instead of being written to logs.
      console.info(
        `[mail:development] ${String(message.subject ?? 'Qonnect email')} -> ${maskRecipient(
          String(message.to ?? ''),
        )}`,
      );
    }
    return { mode: 'development-console', providerResponseCode: null };
  }

  const info = await transport.sendMail(message);
  const responseCode = Number(info.response?.match(/^(\d{3})/)?.[1] ?? 0) || null;
  return { mode: 'smtp', providerResponseCode: responseCode };
}

export function buildVerificationUrl(token: string): string {
  return `${config.appBaseUrl}/verify-email?token=${encodeURIComponent(token)}`;
}

export function buildPasswordResetUrl(token: string): string {
  return `${config.appBaseUrl}/reset-password?token=${encodeURIComponent(token)}`;
}

function messageDomain(): string {
  return config.mail.from.address.split('@')[1] || 'qonnect.local';
}

export async function deliverOutboxEmail(
  record: {
    id: string;
    event_type: EmailEventType;
    recipient: string;
    attempts: number;
  },
  payload: EmailPayload,
): Promise<DeliverResult> {
  const url =
    record.event_type === 'password_reset'
      ? buildPasswordResetUrl(payload.token)
      : buildVerificationUrl(payload.token);
  const rendered = renderEmailForEvent(
    record.event_type,
    {
      displayName: payload.displayName,
      url,
      expiresInMinutes: payload.tokenTtlMinutes,
    },
    payload.kind === 'verify_email' ? payload.variant : 'registration',
  );

  return deliverMessage({
    from: config.mail.from,
    to: record.recipient,
    replyTo: config.mail.replyTo ?? undefined,
    envelope: config.mail.envelopeFrom
      ? { from: config.mail.envelopeFrom, to: record.recipient }
      : undefined,
    subject: rendered.subject,
    text: rendered.text,
    html: rendered.html,
    messageId: `<${record.id}@${messageDomain()}>`,
    headers: {
      'X-Qonnect-Event': record.event_type,
      'X-Qonnect-Outbox-ID': record.id,
    },
  });
}

/** Controlled operator smoke test. Never exposed through the public API. */
export async function sendStagingSmokeEmail(to: string): Promise<DeliverResult> {
  return deliverMessage({
    from: config.mail.from,
    to,
    replyTo: config.mail.replyTo ?? undefined,
    subject: 'Qonnect SMTP smoke test',
    text: [
      'This is a controlled Qonnect SMTP smoke test.',
      '',
      'If you received this message, authenticated SMTP submission from the',
      'configured environment reached the requested mailbox. It does not by',
      'itself prove SPF, DKIM, or DMARC alignment or final inbox placement.',
    ].join('\n'),
    html: `<p>This is a controlled <strong>Qonnect SMTP smoke test</strong>.</p>
<p>If you received this message, authenticated SMTP submission from the configured environment reached the requested mailbox. It does not by itself prove SPF, DKIM, or DMARC alignment or final inbox placement.</p>`,
    headers: { 'X-Qonnect-Diagnostic': 'smtp-smoke-test' },
  });
}

export async function closeMailTransport(): Promise<void> {
  if (transporter) {
    transporter.close();
    transporter = null;
  }
}
