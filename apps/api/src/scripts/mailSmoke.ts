import { config } from '../config.js';
import { closeMailTransport, sendStagingSmokeEmail, verifyMailTransport } from '../lib/mailer.js';

const EMAIL_PATTERN = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

/**
 * Controlled staging smoke test. The recipient comes only from an operator
 * environment variable, never from a public endpoint or arbitrary CLI input.
 * This sends through the same authenticated SMTP submission path as real mail.
 */
async function main(): Promise<void> {
  const to = process.env.MAIL_SMOKE_TO?.trim() ?? '';
  if (!EMAIL_PATTERN.test(to)) {
    throw new Error('Set MAIL_SMOKE_TO to the project-owner-controlled test mailbox.');
  }
  if (!config.mail.host) {
    throw new Error('SMTP_HOST is not configured; refusing to claim a smoke test was sent.');
  }
  if (process.env.MAIL_SMOKE_ALLOW_PRODUCTION !== 'true' && config.isProduction) {
    throw new Error(
      'Refusing to send a production smoke test. Set MAIL_SMOKE_ALLOW_PRODUCTION=true only for a controlled staging acceptance run.',
    );
  }

  const health = await verifyMailTransport();
  if (!health.ok) {
    throw new Error(`SMTP authentication/connectivity failed (${health.errorCode}).`);
  }

  const result = await sendStagingSmokeEmail(to);
  console.info(
    JSON.stringify(
      {
        submitted: true,
        mode: result.mode,
        providerResponseCode: result.providerResponseCode,
        recipient: to.replace(/^[^@]+/, '***'),
        note:
          'Authenticated submission accepted by the configured relay. Inbox placement and SPF/DKIM/DMARC must be checked separately in the delivered message headers.',
      },
      null,
      2,
    ),
  );
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : 'SMTP smoke test failed.');
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeMailTransport();
  });
