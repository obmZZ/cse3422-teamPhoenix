import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ArrowRight } from 'lucide-react';
import { loginSchema } from '@qonnect/shared';
import { ApiError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { useToast } from '../components/ToastProvider';
import { Field, ui } from '../components/ui';
import { usePageTitle } from '../lib/hooks';
import { AuthShell } from '../auth/AuthShell';
import styles from '../auth/AuthForms.module.css';

/** Safe post-login redirect: only same-site paths are honoured. */
function safeNext(value: string | null): string {
  if (!value || !value.startsWith('/')) return '';
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (char === '\\' || code < 32 || code === 127) return '';
  }
  try {
    const base = 'https://qonnect.local';
    const url = new URL(value, base);
    if (url.origin !== base) return '';
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return '';
  }
}

export function LoginPage() {
  usePageTitle('Sign in');
  const { login } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFieldErrors({});
    const parsed = loginSchema.safeParse({ email, password });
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
      const user = await login(parsed.data.email, parsed.data.password);
      notify('Welcome back', { tone: 'success', message: `Signed in as ${user.displayName}.` });
      if (user.accountStatus !== 'active') navigate('/onboarding', { replace: true });
      else navigate(next || '/feed', { replace: true });
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Sign-in could not be completed. Please try again.',
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthShell
      eyebrow="Welcome back"
      title="Sign in to Qonnect"
      lede="Return to your feed, your answers, and the subjects you follow."
      footer={
        <>
          New to Qonnect? <Link to="/register">Create your Qonnect account</Link>
        </>
      }
    >
      <form className={styles.form} onSubmit={(event) => void submit(event)} noValidate>
        {error ? (
          <p className={`${styles.alert} ${styles.alertError}`} role="alert">
            {error}
          </p>
        ) : null}

        <div className={styles.fields}>
          <Field label="UIU email" htmlFor="login-email" error={fieldErrors.email}>
            <input
              id="login-email"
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

          <Field label="Password" htmlFor="login-password" error={fieldErrors.password}>
            <div className={styles.passwordWrap}>
              <input
                id="login-password"
                className={ui.input}
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                required
              />
            </div>
          </Field>
        </div>

        <div className={styles.metaRow}>
          <Link to="/forgot-password">Forgot your password?</Link>
        </div>

        <div className={styles.actions}>
          <button type="submit" className={styles.buttonPrimary} disabled={pending}>
            {pending ? 'Signing in…' : 'Sign in'}
            {!pending ? <ArrowRight size={15} aria-hidden="true" /> : null}
          </button>
        </div>
      </form>

      <div className={`${styles.alert} ${styles.alertInfo}`} style={{ marginTop: 20 }}>
        Qonnect is for UIU students. If your account is awaiting email or student ID
        review, you can still sign in to see your status.
      </div>
    </AuthShell>
  );
}
