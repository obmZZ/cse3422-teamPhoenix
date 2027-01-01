import { config } from '../config.js';
import { closeMailTransport, mailMode, verifyMailTransport } from '../lib/mailer.js';

/**
 * SMTP connectivity/authentication diagnostic. Success proves the configured
 * MSA accepted TLS and credentials; it does not prove inbox placement, SPF,
 * DKIM, or DMARC alignment.
 */
async function main(): Promise<void> {
  if (!config.mail.host) {
    console.error(
      'SMTP_HOST is not configured. Production requires authenticated SMTP; development console delivery is not a real SMTP check.',
    );
    process.exitCode = 1;
    return;
  }

  const health = await verifyMailTransport();
  console.info(
    JSON.stringify(
      {
        smtp: {
          mode: mailMode(),
          configured: health.configured,
          tls: config.mail.secure ? 'implicit' : 'starttls-required',
          port: config.mail.port,
          verified: health.ok,
          checkedAt: health.checkedAt,
          errorCode: health.errorCode,
        },
        note:
          'SMTP verification does not test SPF, DKIM, DMARC, provider reputation, or final inbox delivery.',
      },
      null,
      2,
    ),
  );
  if (!health.ok) process.exitCode = 1;
}

main()
  .catch((error) => {
    const code = (error as { code?: string }).code ?? 'MAIL_CHECK_FAILED';
    console.error(`SMTP diagnostic failed (${code}). No credentials were logged.`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeMailTransport();
  });
