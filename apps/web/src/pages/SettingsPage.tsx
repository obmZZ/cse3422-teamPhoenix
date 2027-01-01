import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import {
  CheckCircle2,
  KeyRound,
  LockKeyhole,
  MailCheck,
  Palette,
  Save,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import {
  changePasswordSchema,
  updateProfileSchema,
  type CurrentUser,
} from '@qonnect/shared';
import { api, ApiError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { useAcademicStructure, usePageTitle } from '../lib/hooks';
import { useToast } from '../components/ToastProvider';
import { Field, PageHeader, SectionLabel, ui } from '../components/ui';
import { ThemeSelector } from '../theme/ThemeSelector';
import styles from './SettingsPage.module.css';

/**
 * Account settings are separated into public identity, academic context, and
 * security. The server remains the authority on handle uniqueness and password
 * rules; this page mirrors the shared schemas for immediate feedback.
 */
export function SettingsPage() {
  usePageTitle('Settings');
  const { user, setUser } = useAuth();
  const structure = useAcademicStructure();
  const { notify } = useToast();
  const [values, setValues] = useState(() => ({
    displayName: user?.displayName ?? '',
    handle: user?.handle ?? '',
    bio: user?.bio ?? '',
    departmentId: user?.department?.id ?? '',
    academicSessionId: user?.academicSession?.id ?? '',
  }));
  const [profileErrors, setProfileErrors] = useState<Record<string, string>>({});
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSaved, setProfileSaved] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [passwordErrors, setPasswordErrors] = useState<Record<string, string>>({});
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSaved, setPasswordSaved] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [revoking, setRevoking] = useState(false);

  // A session refresh can update the user object after this page mounts. Sync
  // the form only when the server identity actually changes; notification
  // counts and other volatile fields must not overwrite unsaved edits.
  const identityUserId = user?.id;
  const identityDisplayName = user?.displayName ?? '';
  const identityHandle = user?.handle ?? '';
  const identityBio = user?.bio ?? '';
  const identityDepartmentId = user?.department?.id ?? '';
  const identitySessionId = user?.academicSession?.id ?? '';

  useEffect(() => {
    if (!identityUserId) return;
    setValues({
      displayName: identityDisplayName,
      handle: identityHandle,
      bio: identityBio,
      departmentId: identityDepartmentId,
      academicSessionId: identitySessionId,
    });
  }, [
    identityUserId,
    identityDisplayName,
    identityHandle,
    identityBio,
    identityDepartmentId,
    identitySessionId,
  ]);

  const sessions = useMemo(
    () => [...(structure.data?.sessions ?? [])].sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent)),
    [structure.data?.sessions],
  );

  if (!user) return null;

  function update<K extends keyof typeof values>(key: K, value: (typeof values)[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    setProfileSaved(false);
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProfileError(null);
    setProfileErrors({});
    setProfileSaved(false);
    const parsed = updateProfileSchema.safeParse({
      displayName: values.displayName,
      handle: values.handle,
      bio: values.bio.trim() || null,
      departmentId: values.departmentId,
      academicSessionId: values.academicSessionId || null,
    });
    if (!parsed.success) {
      const issues: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!issues[key]) issues[key] = issue.message;
      }
      setProfileErrors(issues);
      return;
    }
    setSavingProfile(true);
    try {
      const response = await api.patch<{ user: CurrentUser; message: string }>(
        '/users/me',
        parsed.data,
      );
      setUser(response.user);
      setProfileSaved(true);
      notify('Profile updated', { tone: 'success', message: 'Your public details are current.' });
    } catch (caught) {
      if (caught instanceof ApiError) {
        setProfileError(caught.message);
        setProfileErrors(caught.fields);
      } else {
        setProfileError('Your profile could not be saved. Please try again.');
      }
    } finally {
      setSavingProfile(false);
    }
  }

  async function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordError(null);
    setPasswordErrors({});
    setPasswordSaved(false);
    if (passwords.newPassword !== passwords.confirm) {
      setPasswordErrors({ confirm: 'The new passwords do not match.' });
      return;
    }
    const parsed = changePasswordSchema.safeParse({
      currentPassword: passwords.currentPassword,
      newPassword: passwords.newPassword,
    });
    if (!parsed.success) {
      const issues: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!issues[key]) issues[key] = issue.message;
      }
      setPasswordErrors(issues);
      return;
    }
    setSavingPassword(true);
    try {
      const response = await api.post<{ message: string }>('/users/me/password', parsed.data);
      setPasswordSaved(true);
      setPasswords({ currentPassword: '', newPassword: '', confirm: '' });
      notify('Password changed', { tone: 'success', message: response.message });
    } catch (caught) {
      if (caught instanceof ApiError) {
        setPasswordError(caught.message);
        setPasswordErrors(caught.fields);
      } else {
        setPasswordError('Your password could not be changed. Please try again.');
      }
    } finally {
      setSavingPassword(false);
    }
  }

  async function revokeOtherSessions() {
    setRevoking(true);
    try {
      const response = await api.post<{ message: string }>('/users/me/sessions/revoke');
      notify('Other sessions signed out', { tone: 'success', message: response.message });
    } catch (caught) {
      notify('Session revoke failed', {
        tone: 'error',
        message: caught instanceof ApiError ? caught.message : 'Please try again.',
      });
    } finally {
      setRevoking(false);
    }
  }

  return (
    <div className={styles.page}>
      <PageHeader
        eyebrow="Your account"
        title="Settings"
        lede="Keep your public identity accurate and your account secure. Your email and student ID remain private."
        actions={
          <Link to={`/u/${user.handle}`} className={styles.viewProfile}>
            View public profile
          </Link>
        }
      />

      <div className={styles.layout}>
        <div className={styles.main}>
          <form className={styles.card} onSubmit={(event) => void saveProfile(event)} noValidate>
            <div className={styles.cardHead}>
              <span className={styles.cardIcon} aria-hidden="true">
                <UserRound size={17} />
              </span>
              <div>
                <h2 className={styles.cardTitle}>Public identity</h2>
                <p className={styles.cardLede}>
                  This is what classmates see on your profile, posts, answers,
                  and comments.
                </p>
              </div>
            </div>

            {profileError ? (
              <p className={ui.formError} role="alert">
                {profileError}
              </p>
            ) : null}
            {profileSaved ? (
              <p className={styles.success} role="status">
                <CheckCircle2 size={14} aria-hidden="true" />
                Public identity saved.
              </p>
            ) : null}

            <div className={styles.formGrid}>
              <Field
                label="Display name"
                htmlFor="settings-name"
                error={profileErrors.displayName}
              >
                <input
                  id="settings-name"
                  className={ui.input}
                  value={values.displayName}
                  onChange={(event) => update('displayName', event.target.value)}
                  autoComplete="name"
                  required
                />
              </Field>

              <Field
                label="Handle"
                htmlFor="settings-handle"
                hint="Your public @name. Lowercase letters, numbers, hyphens, and underscores."
                hintBelow
                error={profileErrors.handle}
              >
                <div className={styles.handleWrap}>
                  <span aria-hidden="true">@</span>
                  <input
                    id="settings-handle"
                    className={ui.input}
                    value={values.handle}
                    onChange={(event) => update('handle', event.target.value)}
                    autoComplete="username"
                    spellCheck={false}
                    required
                  />
                </div>
              </Field>
            </div>

            <Field
              label="Academic bio"
              htmlFor="settings-bio"
              hint={`Optional. ${280 - values.bio.length} characters remaining.`}
              error={profileErrors.bio}
            >
              <textarea
                id="settings-bio"
                className={ui.textarea}
                value={values.bio}
                onChange={(event) => update('bio', event.target.value)}
                maxLength={280}
                rows={3}
                placeholder="What do you study? Which subjects do you enjoy explaining?"
              />
            </Field>

            <div className={styles.formGrid}>
              <Field
                label="Department"
                htmlFor="settings-department"
                error={profileErrors.departmentId}
              >
                <select
                  id="settings-department"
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
                htmlFor="settings-session"
                hint="Optional; helps give your older posts context."
                hintBelow
                error={profileErrors.academicSessionId}
              >
                <select
                  id="settings-session"
                  className={ui.select}
                  value={values.academicSessionId}
                  onChange={(event) => update('academicSessionId', event.target.value)}
                >
                  <option value="">Not selected</option>
                  {sessions.map((session) => (
                    <option key={session.id} value={session.id}>
                      {session.name}
                      {session.isCurrent ? ' (current)' : ''}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            {structure.error ? (
              <p className={styles.warning} role="alert">
                The academic structure could not be loaded. {structure.error.message}{' '}
                <button type="button" onClick={structure.reload}>
                  Try again
                </button>
              </p>
            ) : null}

            <div className={styles.cardActions}>
              <button type="submit" className={styles.saveButton} disabled={savingProfile}>
                <Save size={14} aria-hidden="true" />
                {savingProfile ? 'Saving…' : 'Save public details'}
              </button>
            </div>
          </form>

          <section className={styles.card} id="appearance" aria-labelledby="appearance-heading">
            <div className={styles.cardHead}>
              <span className={styles.cardIcon} aria-hidden="true">
                <Palette size={17} />
              </span>
              <div>
                <h2 className={styles.cardTitle} id="appearance-heading">
                  Appearance
                </h2>
                <p className={styles.cardLede}>
                  Choose how Qonnect looks. System follows your device setting
                  and updates automatically when it changes.
                </p>
              </div>
            </div>
            <ThemeSelector />
          </section>

          <form className={styles.card} onSubmit={(event) => void savePassword(event)} noValidate>
            <div className={styles.cardHead}>
              <span className={styles.cardIcon} aria-hidden="true">
                <KeyRound size={17} />
              </span>
              <div>
                <h2 className={styles.cardTitle}>Password</h2>
                <p className={styles.cardLede}>
                  Changing your password signs out every other browser. This
                  session stays active.
                </p>
              </div>
            </div>

            {passwordError ? (
              <p className={ui.formError} role="alert">
                {passwordError}
              </p>
            ) : null}
            {passwordSaved ? (
              <p className={styles.success} role="status">
                <CheckCircle2 size={14} aria-hidden="true" />
                Password changed. Other sessions were signed out.
              </p>
            ) : null}

            <Field
              label="Current password"
              htmlFor="settings-current-password"
              error={passwordErrors.currentPassword}
            >
              <input
                id="settings-current-password"
                className={ui.input}
                type="password"
                value={passwords.currentPassword}
                onChange={(event) =>
                  setPasswords((current) => ({ ...current, currentPassword: event.target.value }))
                }
                autoComplete="current-password"
                required
              />
            </Field>

            <div className={styles.formGrid}>
              <Field
                label="New password"
                htmlFor="settings-new-password"
                hint="8+ characters with upper, lower, and a number."
                hintBelow
                error={passwordErrors.newPassword}
              >
                <input
                  id="settings-new-password"
                  className={ui.input}
                  type="password"
                  value={passwords.newPassword}
                  onChange={(event) =>
                    setPasswords((current) => ({ ...current, newPassword: event.target.value }))
                  }
                  autoComplete="new-password"
                  required
                />
              </Field>
              <Field
                label="Confirm new password"
                htmlFor="settings-confirm-password"
                error={passwordErrors.confirm}
              >
                <input
                  id="settings-confirm-password"
                  className={ui.input}
                  type="password"
                  value={passwords.confirm}
                  onChange={(event) =>
                    setPasswords((current) => ({ ...current, confirm: event.target.value }))
                  }
                  autoComplete="new-password"
                  required
                />
              </Field>
            </div>

            <div className={styles.cardActions}>
              <button type="submit" className={styles.saveButton} disabled={savingPassword}>
                <LockKeyhole size={14} aria-hidden="true" />
                {savingPassword ? 'Updating…' : 'Update password'}
              </button>
            </div>
          </form>

          <section className={styles.card}>
            <div className={styles.cardHead}>
              <span className={styles.cardIcon} aria-hidden="true">
                <ShieldCheck size={17} />
              </span>
              <div>
                <h2 className={styles.cardTitle}>Active sessions</h2>
                <p className={styles.cardLede}>
                  Revoke every Qonnect session except this one if you used a
                  shared or public computer.
                </p>
              </div>
            </div>
            <div className={styles.sessionRow}>
              <div>
                <p className={styles.sessionTitle}>This browser</p>
                <p className={styles.sessionMeta}>Current session, protected by an httpOnly cookie.</p>
              </div>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => void revokeOtherSessions()}
                disabled={revoking}
              >
                {revoking ? 'Revoking…' : 'Sign out other sessions'}
              </button>
            </div>
          </section>
        </div>

        <aside className={styles.aside} aria-label="Account privacy">
          <section className={styles.asideCard}>
            <SectionLabel>Private account record</SectionLabel>
            <dl className={styles.privateDetails}>
              <div>
                <dt>
                  <MailCheck size={12} aria-hidden="true" /> University email
                </dt>
                <dd>{user.email}</dd>
              </div>
              <div>
                <dt>Student ID</dt>
                <dd>{user.studentId ?? 'Not provided'}</dd>
              </div>
              <div>
                <dt>Account status</dt>
                <dd>{user.accountStatus.replaceAll('_', ' ')}</dd>
              </div>
              <div>
                <dt>Faculty status</dt>
                <dd>{user.facultyStatus.replaceAll('_', ' ')}</dd>
              </div>
            </dl>
            <p className={styles.privateNote}>
              These fields are only returned to you and to the administrator who
              reviews verification. They never appear on public profiles.
            </p>
          </section>

          <section className={styles.asideCard}>
            <SectionLabel>Need a hand?</SectionLabel>
            <p className={styles.asideBody}>
              If your student ID needs correcting, or you believe an account
              action was wrong, contact the Qonnect administrator through your
              university channel.
            </p>
            <Link to="/onboarding" className={styles.asideLink}>
              View verification status
            </Link>
          </section>
        </aside>
      </div>
    </div>
  );
}
