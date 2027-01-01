import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { CheckCircle2, CircleAlert } from 'lucide-react';
import type { CurrentUser } from '@qonnect/shared';
import { api, ApiError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { usePageTitle } from '../lib/hooks';
import { AuthShell } from '../auth/AuthShell';
import { Field, ui } from '../components/ui';
import { useCooldown } from '../lib/useCooldown';
import styles from '../auth/AuthForms.module.css';

type VerifyState = 'idle' | 'ready' | 'working' | 'success' | 'error';

/**
 * Verification links arrive by email with a single-use token. Loading this
 * page never spends the token: the visitor must choose “Confirm email”, which
 * issues the explicit POST. That keeps mail scanners and link previews from
 * consuming a link before the recipient opens it.
 */
export function VerifyEmailPage() {
  usePageTitle('Confirm your email');
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { setUser } = useAuth();
  const initialToken = params.get('token') ?? '';
  const [token, setToken] = useState(initialToken);
  const [state, setState] = useState<VerifyState>(initialToken ? 'ready' : 'idle');
  const [message, setMessage] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [resendNote, setResendNote] = useState<string | null>(null);
  const [devUrl, setDevUrl] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const cooldown = useCooldown();

  async function verify(value: string) {
    if (!value.trim()) {
      setState('error');
      setMessage('Paste the verification token from your email to continue.');
      return;
    }
    setState('working');
    setMessage(null);
    setErrorCode(null);
    try {
      const response = await api.post<{ message: string; user: CurrentUser }>('/auth/verify-email', {
        token: value.trim(),
      });
      setUser(response.user);
      setMessage(response.message);
      setState('success');
      // Remove the single-use token from the address bar and history entry.
      if (initialToken) navigate('/verify-email', { replace: true });
    } catch (caught) {
      setErrorCode(caught instanceof ApiError ? caught.code : null);
      setMessage(
        caught instanceof ApiError
          ? caught.message
          : 'The verification could not be completed. Please try again.',
      );
      setState('error');
    }
  }

  async function resend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResending(true);
    setResendNote(null);
    setDevUrl(null);
    try {
      const response = await api.post<{
        message: string;
        retryAfterSeconds?: number;
        devVerificationUrl?: string;
      }>('/auth/resend-verification', { email });
      setResendNote(response.message);
      if (response.devVerificationUrl) setDevUrl(response.devVerificationUrl);
      cooldown.start(response.retryAfterSeconds ?? 60);
    } catch (caught) {
      setResendNote(
        caught instanceof ApiError ? caught.message : 'A new email could not be queued yet.',
      );
    } finally {
      setResending(false);
    }
  }

  return (
    <AuthShell
      eyebrow="Email confirmation"
      title={state === 'success' ? 'Email confirmed' : 'Confirm your university email'}
      lede={
        state === 'success'
          ? 'Your email is verified. The next step is a manual review of your student ID.'
          : 'Open the time-limited link in your UIU inbox, then confirm below. Pasting the token also works.'
      }
      footer={
        <>
          Need to sign in instead? <Link to="/login">Go to sign in</Link>
        </>
      }
    >
      {state === 'success' ? (
        <>
          <div className={styles.successPanel}>
            <span className={styles.successIcon}>
              <CheckCircle2 size={22} aria-hidden="true" />
            </span>
            <p className={styles.successTitle}>Your email is now on record.</p>
            <p className={styles.successBody}>{message}</p>
            <div className={styles.devBox}>
              <strong>What happens next</strong>
              A UIU administrator reviews the student ID you submitted. You can
              sign in at any time to follow the status.
            </div>
          </div>
          <div className={styles.actions} style={{ marginTop: 18 }}>
            <Link to="/onboarding" className={styles.buttonPrimary}>
              Continue to your status
            </Link>
            <Link to="/feed" className={styles.buttonSecondary}>
              Browse while you wait
            </Link>
          </div>
        </>
      ) : (
        <>
          {state === 'ready' ? (
            <p className={`${styles.alert} ${styles.alertInfo}`} role="status">
              Your verification link is ready. Confirming is a deliberate step so
              automated link previews cannot use it first.
            </p>
          ) : null}

          {state === 'working' ? (
            <p className={`${styles.alert} ${styles.alertInfo}`} role="status">
              Confirming your link…
            </p>
          ) : null}

          {state === 'error' && message ? (
            <div className={`${styles.alert} ${styles.alertError}`} role="alert">
              <p style={{ fontWeight: 650 }}>
                <CircleAlert
                  size={14}
                  aria-hidden="true"
                  style={{ verticalAlign: '-2px', marginRight: 5 }}
                />
                {errorCode === 'TOKEN_EXPIRED'
                  ? 'This link has expired.'
                  : errorCode === 'TOKEN_ALREADY_USED'
                    ? 'This link was already used.'
                    : 'We could not confirm this link.'}
              </p>
              <p style={{ marginTop: 4 }}>{message}</p>
              {errorCode === 'TOKEN_ALREADY_USED' &&
              message.includes('already confirmed') ? (
                <p style={{ marginTop: 6 }}>
                  <Link to="/login">Sign in to your account</Link>
                </p>
              ) : null}
            </div>
          ) : null}

          <form
            onSubmit={(event) => {
              event.preventDefault();
              void verify(token);
            }}
            className={styles.form}
            noValidate
          >
            <div className={styles.fields}>
              <Field
                label="Verification token"
                htmlFor="verify-token"
                hint="Paste the token portion of the link, not the whole message."
              >
                <input
                  id="verify-token"
                  className={ui.input}
                  value={token}
                  onChange={(event) => {
                    setToken(event.target.value);
                    setErrorCode(null);
                    if (state === 'error' || state === 'ready') setState('idle');
                  }}
                  autoComplete="one-time-code"
                  spellCheck={false}
                />
              </Field>
            </div>
            <div className={styles.actions}>
              <button
                type="submit"
                className={styles.buttonPrimary}
                disabled={state === 'working' || !token.trim()}
              >
                {state === 'working' ? 'Confirming…' : 'Confirm email'}
              </button>
            </div>
          </form>

          <div className={`${styles.alert} ${styles.alertWarning}`} style={{ marginTop: 20 }}>
            If the email has not arrived, check your spam folder or request a new
            message below. Links expire after 24 hours and only the newest link
            works.
          </div>

          <form
            onSubmit={(event) => void resend(event)}
            className={styles.form}
            style={{ marginTop: 18 }}
          >
            <Field label="UIU email" htmlFor="verify-email">
              <input
                id="verify-email"
                className={ui.input}
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@uiu.ac.bd"
                autoComplete="email"
                required
              />
            </Field>
            <div className={styles.actions}>
              <button
                type="submit"
                className={styles.buttonSecondary}
                disabled={resending || cooldown.active}
              >
                {resending
                  ? 'Requesting a new link…'
                  : cooldown.active
                    ? `Resend available in ${cooldown.seconds}s`
                    : 'Resend confirmation email'}
              </button>
            </div>
          </form>

          {resendNote ? (
            <p
              className={`${styles.alert} ${styles.alertInfo}`}
              role="status"
              style={{ marginTop: 14 }}
            >
              {resendNote}
            </p>
          ) : null}
          {devUrl ? (
            <div className={styles.devBox}>
              <strong>Development-only link</strong>
              This link is returned only because development email links are
              enabled. <a href={devUrl}>Open the fresh verification link</a>
            </div>
          ) : null}
        </>
      )}
    </AuthShell>
  );
}
