import type { EmailEventType } from './emailTypes.js';

/**
 * Transactional email templates use table-based layout and inline-safe styles
 * for broad client support. Dynamic values are escaped; no student ID,
 * password, or private profile data is ever included.
 */
export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const map: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#039;',
    };
    return map[character] ?? character;
  });
}

function safeName(value: string): string {
  return value.replace(/\s+/g, ' ').trim() || 'there';
}

function expiryCopy(minutes: number): string {
  if (minutes % 1440 === 0) {
    const days = minutes / 1440;
    return days === 1 ? '24 hours' : `${days} days`;
  }
  if (minutes % 60 === 0) {
    const hours = minutes / 60;
    return hours === 1 ? '1 hour' : `${hours} hours`;
  }
  return `${minutes} minutes`;
}

function emailShell({
  preheader,
  eyebrow,
  heading,
  body,
  footerNote,
}: {
  preheader: string;
  eyebrow: string;
  heading: string;
  body: string;
  footerNote: string;
}): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="x-apple-disable-message-reformatting" />
  <title>${escapeHtml(heading)}</title>
  <style>
    @media only screen and (max-width: 620px) {
      .q-shell { padding: 20px 12px !important; }
      .q-card { padding: 24px 20px !important; }
      .q-heading { font-size: 24px !important; }
      .q-button { display: block !important; width: auto !important; text-align: center !important; }
      .q-url { font-size: 11px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background:#f4f1ea;color:#1d232b;-webkit-text-size-adjust:100%;">
  <div style="display:none;font-size:1px;color:#f4f1ea;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;">
    ${escapeHtml(preheader)}
  </div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f4f1ea;">
    <tr>
      <td align="center" class="q-shell" style="padding:36px 20px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:580px;">
          <tr>
            <td style="padding:0 2px 20px;">
              <div style="font-family:Georgia,'Times New Roman',serif;font-size:27px;line-height:1.1;font-weight:700;letter-spacing:-0.6px;color:#1d232b;">
                Qonnect<span style="color:#f68b1f;">.</span>
              </div>
              <div style="margin-top:7px;font-family:Arial,Helvetica,sans-serif;font-size:10px;line-height:1.5;letter-spacing:1.8px;text-transform:uppercase;color:#5f6662;">
                UIU academic commons
              </div>
            </td>
          </tr>
          <tr>
            <td class="q-card" style="background:#fffdf8;border:1px solid #e1dcd1;border-radius:8px;padding:34px 32px;font-family:Arial,Helvetica,sans-serif;">
              <div style="font-size:10px;line-height:1.5;letter-spacing:1.6px;text-transform:uppercase;color:#994d33;font-weight:700;">
                ${escapeHtml(eyebrow)}
              </div>
              <h1 class="q-heading" style="margin:10px 0 0;font-family:Georgia,'Times New Roman',serif;font-size:29px;line-height:1.2;font-weight:600;letter-spacing:-0.4px;color:#1d232b;">
                ${escapeHtml(heading)}
              </h1>
              ${body}
            </td>
          </tr>
          <tr>
            <td style="padding:20px 4px 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.7;color:#5c635f;">
              <p style="margin:0 0 8px;">${footerNote}</p>
              <p style="margin:0;color:#5c635f;">
                Qonnect is an independent academic community for United International University students.
                Qonnect will never ask for your password by email.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function actionBody({
  lead,
  buttonLabel,
  url,
  expiry,
  ignore,
}: {
  lead: string;
  buttonLabel: string;
  url: string;
  expiry: string;
  ignore: string;
}): string {
  const safeUrl = escapeHtml(url);
  return `<p style="margin:18px 0 0;font-size:15px;line-height:1.7;color:#3b434c;">${lead}</p>
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:26px 0 0;">
                <tr>
                  <td style="border-radius:5px;background:#ad4708;">
                    <a class="q-button" href="${safeUrl}" style="display:inline-block;padding:13px 22px;border:1px solid #ad4708;border-radius:5px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.2;font-weight:700;color:#fffdf8;text-decoration:none;">
                      ${escapeHtml(buttonLabel)}
                    </a>
                  </td>
                </tr>
              </table>
              <p style="margin:22px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:1.6;color:#5c635f;">
                Button not working? Copy this link into your browser:
              </p>
              <p class="q-url" style="margin:5px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:#ad4708;word-break:break-all;">
                <a href="${safeUrl}" style="color:#ad4708;text-decoration:underline;">${safeUrl}</a>
              </p>
              <p style="margin:22px 0 0;padding-top:18px;border-top:1px solid #e1dcd1;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.7;color:#5f6662;">
                ${escapeHtml(expiry)} ${escapeHtml(ignore)}
              </p>`;
}

export interface VerificationTemplateInput {
  displayName: string;
  url: string;
  expiresInMinutes: number;
  variant: 'registration' | 'resend';
}

export function renderVerificationEmail({
  displayName,
  url,
  expiresInMinutes,
  variant,
}: VerificationTemplateInput): RenderedEmail {
  const name = safeName(displayName);
  const expiry = expiryCopy(expiresInMinutes);
  const subject =
    variant === 'resend' ? 'Your new Qonnect verification link' : 'Confirm your Qonnect email';
  const text = `Hi ${name},

Confirm your UIU email to continue joining Qonnect:
${url}

This link expires in ${expiry}. If you did not create a Qonnect account, you can ignore this email.

Never share this link. Qonnect will never ask for your password by email.`;

  const body = actionBody({
    lead: `Hi ${escapeHtml(name)}, confirm your UIU email address to continue joining the Qonnect academic commons.`,
    buttonLabel: 'Confirm email',
    url,
    expiry: `This link expires in ${expiry}.`,
    ignore: 'If you did not register for Qonnect, you can ignore this email.',
  });

  return {
    subject,
    text,
    html: emailShell({
      preheader: `Confirm your UIU email to finish joining Qonnect. This link expires in ${expiry}.`,
      eyebrow: variant === 'resend' ? 'Fresh verification link' : 'Email confirmation',
      heading: variant === 'resend' ? 'Your new verification link' : 'Confirm your university email',
      body,
      footerNote:
        'You are receiving this message because a Qonnect account was created with this address.',
    }),
  };
}

export interface PasswordResetTemplateInput {
  displayName: string;
  url: string;
  expiresInMinutes: number;
}

export function renderPasswordResetEmail({
  displayName,
  url,
  expiresInMinutes,
}: PasswordResetTemplateInput): RenderedEmail {
  const name = safeName(displayName);
  const expiry = expiryCopy(expiresInMinutes);
  const text = `Hi ${name},

Reset your Qonnect password (this link expires in ${expiry}):
${url}

If you did not request this reset, you can ignore this email. Your password will not change unless the link is used.

Never share this link. Qonnect will never ask for your password by email.`;

  const body = actionBody({
    lead: `Hi ${escapeHtml(name)}, use the button below to choose a new password.`,
    buttonLabel: 'Choose a new password',
    url,
    expiry: `This link expires in ${expiry}.`,
    ignore: 'If you did not request this reset, no action is needed.',
  });

  return {
    subject: 'Reset your Qonnect password',
    text,
    html: emailShell({
      preheader: `Reset your Qonnect password. This link expires in ${expiry}.`,
      eyebrow: 'Account recovery',
      heading: 'Choose a new password',
      body,
      footerNote:
        'You are receiving this message because a password reset was requested for this address.',
    }),
  };
}

export function renderEmailForEvent(
  eventType: EmailEventType,
  input: VerificationTemplateInput | PasswordResetTemplateInput,
  variant: 'registration' | 'resend' = 'registration',
): RenderedEmail {
  if (eventType === 'password_reset') {
    const reset = input as PasswordResetTemplateInput;
    return renderPasswordResetEmail(reset);
  }
  const verification = input as VerificationTemplateInput;
  return renderVerificationEmail({ ...verification, variant });
}
