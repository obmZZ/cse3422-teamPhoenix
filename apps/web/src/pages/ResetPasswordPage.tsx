import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { KeyRound } from 'lucide-react';
import { resetPasswordSchema } from '@qonnect/shared';
import { api, ApiError } from '../api/client';
import { usePageTitle } from '../lib/hooks';
import { AuthShell } from '../auth/AuthShell';
import { Field, ui } from '../components/ui';
import styles from '../auth/AuthForms.module.css';

/** Consume a single-use reset token and set a new, validated password. */
export function ResetPasswordPage() {
  usePageTitle('Choose a new password');
  const [params] = useSearchParams();
  const [token, setToken] = useState(params.get('token') ?? '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFieldErrors({});

    if (password !== confirm) {
      setFieldErrors({ password: 'The passwords do not match.' });
      return;
    }

    const parsed = resetPasswordSchema.safeParse({ token, password });
    if (!parsed.success) {
      const issues: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!issues[key]) issues[key] = issue.message;
      }
      setFieldErrors(issues);
      return;
    }

    setPending(true);
    try {
      await api.post('/auth/reset-password', parsed.data);
      setDone(true);
    } catch (caught) {
      if (caught instanceof ApiError) {
        setError(caught.message);
        setFieldErrors(caught.fields);
      } else {
        setError('The password could not be changed. Please try again.');
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthShell
      eyebrow="Account recovery"
      title={done ? 'Password updated' : 'Choose a new password'}
      lede={
        done
          ? 'Every existing Qonnect session has been signed out. Use your new password to continue.'
          : 'Use at least eight characters, including upper and lower case letters and a number.'
      }
      footer={
        <>
          Back to <Link to="/login">sign in</Link>
        </>
      }
    >
      {done ? (
        <>
          <div className={styles.successPanel}>
            <span className={styles.successIcon}>
              <KeyRound size={22} aria-hidden="true" />
            </span>
            <p className={styles.successTitle}>Your account is protected.</p>
            <p className={styles.successBody}>
              The reset link has been used and cannot be reused. Sign in with your
              new password on this device.
            </p>
          </div>
          <div className={styles.actions} style={{ marginTop: 18 }}>
            <Link to="/login" className={styles.buttonPrimary}>
              Sign in
            </Link>
          </div>
        </>
      ) : (
        <form className={styles.form} onSubmit={(event) => void submit(event)} noValidate>
          {error ? (
            <p className={`${styles.alert} ${styles.alertError}`} role="alert">
              {error}
            </p>
          ) : null}

          {!params.get('token') ? (
            <Field
              label="Reset token"
              htmlFor="reset-token"
              hint="If your email link did not open automatically, paste the token here."
              error={fieldErrors.token}
            >
              <input
                id="reset-token"
                className={ui.input}
                value={token}
                onChange={(event) => setToken(event.target.value)}
                autoComplete="one-time-code"
                spellCheck={false}
                required
              />
            </Field>
          ) : null}

          <Field label="New password" htmlFor="reset-password" error={fieldErrors.password}>
            <input
              id="reset-password"
              className={ui.input}
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
              required
            />
          </Field>

          <Field label="Confirm new password" htmlFor="reset-confirm">
            <input
              id="reset-confirm"
              className={ui.input}
              type="password"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              autoComplete="new-password"
              required
            />
          </Field>

          <div className={styles.actions}>
            <button type="submit" className={styles.buttonPrimary} disabled={pending}>
              {pending ? 'Updating password…' : 'Update password'}
            </button>
          </div>
        </form>
      )}
    </AuthShell>
  );
}
