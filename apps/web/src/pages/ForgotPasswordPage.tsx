import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { MailCheck } from 'lucide-react';
import { forgotPasswordSchema } from '@qonnect/shared';
import { api, ApiError } from '../api/client';
import { usePageTitle } from '../lib/hooks';
import { AuthShell } from '../auth/AuthShell';
import { Field, ui } from '../components/ui';
import styles from '../auth/AuthForms.module.css';

/**
 * Password reset requests always receive the same public response, whether or
 * not the address exists. Development mode exposes the generated link when
 * SMTP is unavailable.
 */
export function ForgotPasswordPage() {
  usePageTitle('Reset your password');
  const [email, setEmail] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [success, setSuccess] = useState<{ message: string; devResetUrl?: string } | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldError(null);
    setGeneralError(null);
    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setFieldError(parsed.error.issues[0]?.message ?? 'Enter a valid email.');
      return;
    }
    setPending(true);
    try {
      const response = await api.post<{ message: string; devResetUrl?: string }>(
        '/auth/forgot-password',
        parsed.data,
      );
      setSuccess(response);
    } catch (caught) {
      setGeneralError(
        caught instanceof ApiError
          ? caught.message
          : 'The request could not be sent. Please try again.',
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthShell
      eyebrow="Account recovery"
      title="Reset your password"
      lede="Enter the UIU email on your account. If it exists, we will queue a time-limited reset link."
      footer={
        <>
          Remembered it? <Link to="/login">Return to sign in</Link>
        </>
      }
    >
      {success ? (
        <>
          <div className={styles.successPanel}>
            <span className={styles.successIcon}>
              <MailCheck size={22} aria-hidden="true" />
            </span>
            <p className={styles.successTitle}>Reset request received.</p>
            <p className={styles.successBody}>{success.message}</p>
            {success.devResetUrl ? (
              <div className={styles.devBox}>
                <strong>Development-only link</strong>
                This link is returned only because development email links are
                enabled.{' '}
                <a href={success.devResetUrl}>Open the password reset link</a>
              </div>
            ) : null}
          </div>
          <div className={styles.actions} style={{ marginTop: 18 }}>
            <Link to="/login" className={styles.buttonSecondary}>
              Back to sign in
            </Link>
          </div>
        </>
      ) : (
        <form className={styles.form} onSubmit={(event) => void submit(event)} noValidate>
          {generalError ? (
            <p className={`${styles.alert} ${styles.alertError}`} role="alert">
              {generalError}
            </p>
          ) : null}
          <Field label="UIU email" htmlFor="forgot-email" error={fieldError ?? undefined}>
            <input
              id="forgot-email"
              className={ui.input}
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              placeholder="you@uiu.ac.bd"
              inputMode="email"
              required
            />
          </Field>
          <div className={styles.actions}>
            <button type="submit" className={styles.buttonPrimary} disabled={pending}>
              {pending ? 'Queueing reset link…' : 'Send reset link'}
            </button>
          </div>
          <p className={styles.hintLine}>
            For your safety, this page does not reveal whether an address is
            registered. Reset links expire after one hour.
          </p>
        </form>
      )}
    </AuthShell>
  );
}
