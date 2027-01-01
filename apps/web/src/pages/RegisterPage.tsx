import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { CheckCircle2, Eye, EyeOff } from 'lucide-react';
import { registerSchema } from '@qonnect/shared';
import { api, ApiError } from '../api/client';
import { useAcademicStructure, usePageTitle } from '../lib/hooks';
import { AuthShell } from '../auth/AuthShell';
import { Field, ui } from '../components/ui';
import { EmailDeliveryNote } from '../components/EmailDeliveryNote';
import { maskEmail } from '../lib/format';
import { useCooldown } from '../lib/useCooldown';
import styles from '../auth/AuthForms.module.css';

interface RegisterResponse {
  message: string;
  email: string;
  emailDelivery?: 'queued';
  deliveryId?: string;
  retryAfterSeconds?: number;
  devVerificationUrl?: string;
}

/**
 * Three-step onboarding begins here. The form mirrors the shared schema so
 * users see the same limits the server enforces, without inventing a stricter
 * client-only rule set.
 */
export function RegisterPage() {
  usePageTitle('Create your Qonnect account');
  const navigate = useNavigate();
  const structure = useAcademicStructure();
  const [values, setValues] = useState({
    displayName: '',
    email: '',
    studentId: '',
    password: '',
    confirmPassword: '',
    departmentId: '',
    academicSessionId: '',
    acceptedGuidelines: false,
  });
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<RegisterResponse | null>(null);
  const [resendNote, setResendNote] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const cooldown = useCooldown();

  function update<K extends keyof typeof values>(key: K, value: (typeof values)[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFieldErrors({});

    if (values.password !== values.confirmPassword) {
      setFieldErrors({ confirmPassword: 'The passwords do not match.' });
      return;
    }

    const parsed = registerSchema.safeParse({
      displayName: values.displayName,
      email: values.email,
      studentId: values.studentId,
      password: values.password,
      departmentId: values.departmentId,
      academicSessionId: values.academicSessionId || null,
      acceptedGuidelines: values.acceptedGuidelines,
    });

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
      const response = await api.post<RegisterResponse>('/auth/register', parsed.data);
      setResult(response);
      cooldown.start(response.retryAfterSeconds ?? 60);
    } catch (caught) {
      if (caught instanceof ApiError) {
        setError(caught.message);
        setFieldErrors(caught.fields);
      } else {
        setError('Your registration could not be submitted. Please try again.');
      }
    } finally {
      setPending(false);
    }
  }

  async function resend() {
    if (!result) return;
    setResending(true);
    setResendNote(null);
    try {
      const response = await api.post<{
        message: string;
        retryAfterSeconds?: number;
        devVerificationUrl?: string;
      }>('/auth/resend-verification', { email: result.email });
      setResendNote(response.message);
      cooldown.start(response.retryAfterSeconds ?? 60);
      if (response.devVerificationUrl) {
        setResult((current) =>
          current ? { ...current, devVerificationUrl: response.devVerificationUrl } : current,
        );
      }
    } catch (caught) {
      setResendNote(
        caught instanceof ApiError ? caught.message : 'The email could not be resent yet.',
      );
    } finally {
      setResending(false);
    }
  }

  if (result) {
    return (
      <AuthShell
        eyebrow="Email confirmation"
        title="Check your UIU inbox"
        lede="Your account exists, but it cannot participate until your email and student ID are confirmed."
        footer={
          <>
            Already confirmed? <Link to="/login">Sign in to check your status</Link>
          </>
        }
      >
        <div className={styles.steps} role="group" aria-label="Onboarding progress">
          <span className={`${styles.step} ${styles.stepActive}`}>1 · Account created</span>
          <span className={styles.step}>2 · Email confirmation</span>
          <span className={styles.step}>3 · Student ID review</span>
        </div>

        <div className={styles.successPanel}>
          <span className={styles.successIcon}>
            <CheckCircle2 size={22} aria-hidden="true" />
          </span>
          <p className={styles.successTitle}>Your confirmation email is queued.</p>
          <p className={styles.successBody}>
            We queued a message for <strong>{maskEmail(result.email)}</strong>.{' '}
            Open it to confirm your address; if it has expired, request a fresh
            link below. The account stays unverified until you confirm.
          </p>
          <EmailDeliveryNote deliveryId={result.deliveryId} />
          {result.devVerificationUrl ? (
            <div className={styles.devBox}>
              <strong>Development-only link</strong>
              This one-time link is shown only outside production. Use it to
              confirm the account:{' '}
              <a href={result.devVerificationUrl}>open verification link</a>
            </div>
          ) : null}
        </div>

        {resendNote ? (
          <p className={`${styles.alert} ${styles.alertInfo}`} style={{ marginTop: 16 }} role="status">
            {resendNote}
          </p>
        ) : null}

        <div className={styles.actions} style={{ marginTop: 18 }}>
          <button
            type="button"
            className={styles.buttonSecondary}
            onClick={() => void resend()}
            disabled={resending || cooldown.active}
          >
            {resending
              ? 'Requesting…'
              : cooldown.active
                ? `Resend available in ${cooldown.seconds}s`
                : 'Resend confirmation email'}
          </button>
          <button
            type="button"
            className={styles.buttonPrimary}
            onClick={() => navigate('/verify-email')}
          >
            I have the verification link
          </button>
        </div>

        <p className={styles.hintLine} style={{ marginTop: 16 }}>
          Until your email is confirmed, your account remains read-only. Your
          student ID is never shown on your public profile.
        </p>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      eyebrow="Join the community"
      title="Create your Qonnect account"
      lede="Use your university email and your own student ID. Both checks are required before you can post."
      footer={
        <>
          Already a member? <Link to="/login">Sign in</Link>
        </>
      }
    >
      <div className={styles.steps} role="group" aria-label="Onboarding progress">
        <span className={`${styles.step} ${styles.stepActive}`}>1 · Account</span>
        <span className={styles.step}>2 · Email</span>
        <span className={styles.step}>3 · ID review</span>
      </div>

      <form className={styles.form} onSubmit={(event) => void submit(event)} noValidate>
        {error ? (
          <p className={`${styles.alert} ${styles.alertError}`} role="alert">
            {error}
          </p>
        ) : null}

        <div className={styles.fields}>
          <Field label="Full name" htmlFor="register-name" error={fieldErrors.displayName}>
            <input
              id="register-name"
              className={ui.input}
              value={values.displayName}
              onChange={(event) => update('displayName', event.target.value)}
              autoComplete="name"
              placeholder="Your name as you want it shown"
              required
            />
          </Field>

          <Field
            label="UIU email"
            htmlFor="register-email"
            hint="Only a configured UIU university address can register."
            error={fieldErrors.email}
          >
            <input
              id="register-email"
              className={ui.input}
              type="email"
              value={values.email}
              onChange={(event) => update('email', event.target.value)}
              autoComplete="email"
              placeholder="you@uiu.ac.bd"
              inputMode="email"
              required
            />
          </Field>

          <Field
            label="Student ID"
            htmlFor="register-student-id"
            hint="Used for manual verification only. It is never shown publicly."
            error={fieldErrors.studentId}
          >
            <input
              id="register-student-id"
              className={ui.input}
              value={values.studentId}
              onChange={(event) => update('studentId', event.target.value)}
              autoComplete="off"
              placeholder="Your UIU student ID"
              spellCheck={false}
              required
            />
          </Field>

          <div className={styles.fieldGroup}>
            <div className={styles.row}>
              <Field label="Department" htmlFor="register-department" error={fieldErrors.departmentId}>
                <select
                  id="register-department"
                  className={ui.select}
                  value={values.departmentId}
                  onChange={(event) => update('departmentId', event.target.value)}
                  required
                >
                  <option value="">
                    {structure.loading ? 'Loading departments…' : 'Select department'}
                  </option>
                  {structure.data?.departments.map((department) => (
                    <option key={department.id} value={department.id}>
                      {department.code} — {department.name}
                    </option>
                  ))}
                </select>
              </Field>

              <Field
                label="Academic session"
                htmlFor="register-session"
                error={fieldErrors.academicSessionId}
              >
                <select
                  id="register-session"
                  className={ui.select}
                  value={values.academicSessionId}
                  onChange={(event) => update('academicSessionId', event.target.value)}
                  aria-describedby="register-session-note"
                >
                  <option value="">Not selected</option>
                  {structure.data?.sessions.map((session) => (
                    <option key={session.id} value={session.id}>
                      {session.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <p className={styles.rowHint} id="register-session-note">
              Optional; you can add your academic session later.
            </p>
          </div>

          {structure.error ? (
            <p className={`${styles.alert} ${styles.alertWarning}`} role="alert">
              Departments could not be loaded. {structure.error.message}{' '}
              <button type="button" className={styles.inlineLink} onClick={structure.reload}>
                Try again
              </button>
            </p>
          ) : null}

          <div className={styles.fieldGroup}>
            <div className={styles.row}>
              <Field
                label="Password"
                htmlFor="register-password"
                error={fieldErrors.password}
              >
                <div className={styles.passwordWrap}>
                  <input
                    id="register-password"
                    className={ui.input}
                    type={showPassword ? 'text' : 'password'}
                    value={values.password}
                    onChange={(event) => update('password', event.target.value)}
                    autoComplete="new-password"
                    aria-describedby="register-password-note"
                    required
                  />
                  <button
                    type="button"
                    className={styles.eye}
                    onClick={() => setShowPassword((shown) => !shown)}
                    aria-label={showPassword ? 'Hide passwords' : 'Show passwords'}
                  >
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </Field>

              <Field
                label="Confirm password"
                htmlFor="register-confirm"
                error={fieldErrors.confirmPassword}
              >
                <input
                  id="register-confirm"
                  className={ui.input}
                  type={showPassword ? 'text' : 'password'}
                  value={values.confirmPassword}
                  onChange={(event) => update('confirmPassword', event.target.value)}
                  autoComplete="new-password"
                  aria-describedby="register-password-note"
                  required
                />
              </Field>
            </div>
            <p className={styles.rowHint} id="register-password-note">
              Password must be 8+ characters with an uppercase letter, a lowercase
              letter, and a number.
            </p>
          </div>

          <label className={styles.checkbox} htmlFor="register-guidelines">
            <input
              id="register-guidelines"
              type="checkbox"
              checked={values.acceptedGuidelines}
              onChange={(event) => update('acceptedGuidelines', event.target.checked)}
              required
            />
            <span>
              I will keep academic discussion respectful, credit sources where I
              can, and share only material I am permitted to use.
              {fieldErrors.acceptedGuidelines ? (
                <span className={styles.hintLine} role="alert" style={{ display: 'block', color: 'var(--danger)' }}>
                  {fieldErrors.acceptedGuidelines}
                </span>
              ) : null}
            </span>
          </label>
        </div>

        <div className={styles.actions}>
          <button type="submit" className={styles.buttonPrimary} disabled={pending}>
            {pending ? 'Creating your account…' : 'Create account'}
          </button>
        </div>
        <p className={styles.hintLine}>
          By joining, you agree that upvotes are engagement signals and that
          Qonnect may review submitted content for safety and academic integrity.
        </p>
      </form>
    </AuthShell>
  );
}
