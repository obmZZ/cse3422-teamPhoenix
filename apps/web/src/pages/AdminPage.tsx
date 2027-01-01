import { useEffect, useId, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  ArrowUpRight,
  BadgeCheck,
  BookOpen,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  FileText,
  Flag,
  GraduationCap,
  LayoutDashboard,
  Loader2,
  MessageCircle,
  MessagesSquare,
  RefreshCw,
  ScrollText,
  ShieldCheck,
  UserCheck,
  UsersRound,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  REPORT_REASON_LABELS,
  adminReviewSchema,
  createAcademicSessionSchema,
  createDepartmentSchema,
  createSubjectSchema,
  facultyApprovalSchema,
  grantFacultySchema,
  moderationActionSchema,
  resolveReportSchema,
  type AdminFaculty,
  type AdminStats,
  type AdminStudent,
  type AuditEntry,
  type Department,
  type Report,
  type ReportStatus,
} from '@qonnect/shared';
import { api, ApiError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { useAcademicStructure, usePageTitle } from '../lib/hooks';
import { useApiResource } from '../lib/useApiResource';
import { useToast } from '../components/ToastProvider';
import { Modal } from '../components/Modal';
import { ScrollableTabs } from '../components/ScrollableTabs';
import {
  Badge,
  ErrorState,
  Field,
  PageHeader,
  SectionLabel,
  Skeleton,
  ui,
} from '../components/ui';
import {
  ACCOUNT_STATUS_LABEL,
  CONTENT_STATUS_LABEL,
  formatNumber,
  fullDate,
  timeAgo,
} from '../lib/format';
import styles from './AdminPage.module.css';

type Tab = 'overview' | 'students' | 'faculty' | 'reports' | 'content' | 'academic' | 'audit';
type ContentTarget = 'post' | 'comment' | 'answer';
type ModerationAction = 'hide' | 'restore' | 'remove';

const STUDENT_FILTERS = [
  'pending_student_id_review',
  'pending_email_verification',
  'active',
  'rejected',
  'suspended',
  'all',
] as const;

const REPORT_FILTERS: Array<ReportStatus | 'all'> = ['open', 'resolved', 'dismissed', 'all'];

const CONTENT_TARGETS: ContentTarget[] = ['post', 'comment', 'answer'];

const TARGET_LABEL: Record<ContentTarget, string> = {
  post: 'Post',
  comment: 'Comment',
  answer: 'Answer',
};

const TAB_META: Array<{
  id: Tab;
  label: string;
  icon: LucideIcon;
  adminOnly?: boolean;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'students', label: 'Student review', icon: UserCheck, adminOnly: true },
  { id: 'faculty', label: 'Faculty', icon: BadgeCheck, adminOnly: true },
  { id: 'reports', label: 'Reports', icon: Flag },
  { id: 'content', label: 'Content', icon: ShieldCheck },
  { id: 'academic', label: 'Academic', icon: BookOpen, adminOnly: true },
  { id: 'audit', label: 'Audit log', icon: ScrollText, adminOnly: true },
];

function firstIssue(error: { issues: Array<{ message: string }> }): string {
  return error.issues[0]?.message ?? 'Check the values in this form.';
}

function issueFields(error: { issues: Array<{ path: Array<PropertyKey>; message: string }> }) {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? 'form');
    if (!fields[key]) fields[key] = issue.message;
  }
  return fields;
}

/** Human label for audit action identifiers such as `student.verification_approve`. */
function actionLabel(action: string): string {
  return action
    .replace(/[._]/g, ' ')
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

/* ── Note dialog ──────────────────────────────────────────────────────────── */

interface NoteDialogProps {
  title: string;
  description: string;
  confirmLabel: string;
  pendingLabel?: string;
  tone?: 'primary' | 'danger';
  noteLabel?: string;
  hint?: string;
  requireNote?: boolean;
  onClose: () => void;
  onConfirm: (note: string) => Promise<void>;
}

/**
 * One consistent note dialog for every review decision. Moderator notes are
 * written to notifications and the audit trail, so the UI asks for them in the
 * same place the server requires them.
 */
function NoteDialog({
  title,
  description,
  confirmLabel,
  pendingLabel = 'Working…',
  tone = 'primary',
  noteLabel = 'Note',
  hint,
  requireNote = false,
  onClose,
  onConfirm,
}: NoteDialogProps) {
  const formId = useId();
  const noteId = useId();
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (requireNote && note.trim().length < 3) {
      setError('Add a short note before continuing.');
      return;
    }
    setPending(true);
    try {
      await onConfirm(note.trim());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'That action could not be completed.');
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal
      title={title}
      description={description}
      onClose={onClose}
      width="sm"
      footer={
        <>
          <button type="button" className={styles.dialogCancel} onClick={onClose} disabled={pending}>
            Cancel
          </button>
          <button
            type="submit"
            form={formId}
            className={tone === 'danger' ? styles.dialogDanger : styles.dialogConfirm}
            disabled={pending}
          >
            {pending ? pendingLabel : confirmLabel}
          </button>
        </>
      }
    >
      <form id={formId} className={styles.dialogForm} onSubmit={(event) => void submit(event)}>
        <label htmlFor={noteId} className={styles.dialogLabel}>
          {noteLabel}
          {requireNote ? <span aria-hidden="true"> *</span> : null}
        </label>
        <textarea
          id={noteId}
          className={styles.dialogTextarea}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          rows={4}
          maxLength={500}
          placeholder="Write the context the member or the next reviewer will need."
          required={requireNote}
        />
        {hint ? <p className={styles.dialogHint}>{hint}</p> : null}
        {error ? (
          <p className={styles.dialogError} role="alert">
            {error}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}

/* ── Faculty nomination ──────────────────────────────────────────────────── */

function FacultyNomination({ onCreated }: { onCreated: () => void }) {
  const { notify } = useToast();
  const [handle, setHandle] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setErrors({});
    const parsed = grantFacultySchema.safeParse({
      handle: handle.trim().replace(/^@/, ''),
      note: note.trim() || undefined,
    });
    if (!parsed.success) {
      setErrors(issueFields(parsed.error));
      return;
    }
    setPending(true);
    try {
      const response = await api.post<{ message: string }>('/admin/faculty/grant', parsed.data);
      notify('Faculty nominee recorded', { tone: 'success', message: response.message });
      setHandle('');
      setNote('');
      onCreated();
    } catch (caught) {
      if (caught instanceof ApiError) {
        setError(caught.message);
        setErrors(caught.fields);
      } else {
        setError('The nomination could not be created. Please try again.');
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <form className={styles.formCard} onSubmit={(event) => void submit(event)} noValidate>
      <div className={styles.formHead}>
        <div>
          <h2 className={styles.formTitle}>Nominate a faculty account</h2>
          <p className={styles.formLede}>
            Nominating changes the member&apos;s role to faculty with pending
            status. A second administrator then approves or revokes the account.
          </p>
        </div>
      </div>
      {error ? (
        <p className={ui.formError} role="alert">
          {error}
        </p>
      ) : null}
      <div className={styles.formGrid}>
        <Field label="Member handle" htmlFor="faculty-handle" error={errors.handle}>
          <input
            id="faculty-handle"
            className={ui.input}
            value={handle}
            onChange={(event) => setHandle(event.target.value)}
            placeholder="e.g. srahman"
            autoComplete="off"
            required
          />
        </Field>
        <Field
          label="Nomination note"
          htmlFor="faculty-note"
          hint="Optional context for the second reviewer."
          error={errors.note}
        >
          <input
            id="faculty-note"
            className={ui.input}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={500}
            placeholder="Department, courses taught, or verification source"
          />
        </Field>
      </div>
      <div className={styles.formActions}>
        <button type="submit" className={styles.primaryButton} disabled={pending}>
          {pending ? <Loader2 size={14} className={styles.spinning} /> : <UserCheck size={14} />}
          {pending ? 'Nominating…' : 'Nominate for review'}
        </button>
      </div>
    </form>
  );
}

/* ── Academic forms ──────────────────────────────────────────────────────── */

function DepartmentForm({ onCreated }: { onCreated: () => void }) {
  const { notify } = useToast();
  const [values, setValues] = useState({ name: '', code: '', description: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setErrors({});
    const parsed = createDepartmentSchema.safeParse({
      name: values.name,
      code: values.code,
      description: values.description.trim() || null,
    });
    if (!parsed.success) {
      setErrors(issueFields(parsed.error));
      return;
    }
    setPending(true);
    try {
      const response = await api.post<{ message: string }>('/admin/departments', parsed.data);
      notify('Department created', { tone: 'success', message: response.message });
      setValues({ name: '', code: '', description: '' });
      onCreated();
    } catch (caught) {
      if (caught instanceof ApiError) {
        setError(caught.message);
        setErrors(caught.fields);
      } else {
        setError('The department could not be created.');
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <form className={styles.formCard} onSubmit={(event) => void submit(event)} noValidate>
      <div className={styles.formHead}>
        <span className={styles.formIcon} aria-hidden="true">
          <Building2 size={16} />
        </span>
        <div>
          <h2 className={styles.formTitle}>Add a department</h2>
          <p className={styles.formLede}>The academic home for subjects and members.</p>
        </div>
      </div>
      {error ? (
        <p className={ui.formError} role="alert">
          {error}
        </p>
      ) : null}
      <div className={styles.formGrid}>
        <Field label="Department name" htmlFor="department-name" error={errors.name}>
          <input
            id="department-name"
            className={ui.input}
            value={values.name}
            onChange={(event) => setValues((current) => ({ ...current, name: event.target.value }))}
            required
          />
        </Field>
        <Field label="Code" htmlFor="department-code" error={errors.code}>
          <input
            id="department-code"
            className={ui.input}
            value={values.code}
            onChange={(event) => setValues((current) => ({ ...current, code: event.target.value }))}
            placeholder="e.g. CSE"
            maxLength={8}
            required
          />
        </Field>
      </div>
      <Field
        label="Description"
        htmlFor="department-description"
        hint="Optional, up to 500 characters."
        error={errors.description}
      >
        <textarea
          id="department-description"
          className={ui.textarea}
          value={values.description}
          onChange={(event) =>
            setValues((current) => ({ ...current, description: event.target.value }))
          }
          maxLength={500}
          rows={2}
        />
      </Field>
      <div className={styles.formActions}>
        <button type="submit" className={styles.primaryButton} disabled={pending}>
          {pending ? 'Creating…' : 'Create department'}
        </button>
      </div>
    </form>
  );
}

function SessionForm({ onCreated }: { onCreated: () => void }) {
  const { notify } = useToast();
  const [values, setValues] = useState({
    name: '',
    term: 'Spring' as 'Spring' | 'Summer' | 'Fall',
    year: String(new Date().getFullYear()),
    isCurrent: false,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setErrors({});
    const parsed = createAcademicSessionSchema.safeParse(values);
    if (!parsed.success) {
      setErrors(issueFields(parsed.error));
      return;
    }
    setPending(true);
    try {
      const response = await api.post<{ message: string }>('/admin/sessions', parsed.data);
      notify('Session created', { tone: 'success', message: response.message });
      setValues((current) => ({ ...current, name: '' }));
      onCreated();
    } catch (caught) {
      if (caught instanceof ApiError) {
        setError(caught.message);
        setErrors(caught.fields);
      } else {
        setError('The academic session could not be created.');
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <form className={styles.formCard} onSubmit={(event) => void submit(event)} noValidate>
      <div className={styles.formHead}>
        <span className={styles.formIcon} aria-hidden="true">
          <CalendarDays size={16} />
        </span>
        <div>
          <h2 className={styles.formTitle}>Add an academic session</h2>
          <p className={styles.formLede}>Only one session can be marked current.</p>
        </div>
      </div>
      {error ? (
        <p className={ui.formError} role="alert">
          {error}
        </p>
      ) : null}
      <div className={styles.formGrid}>
        <Field label="Session name" htmlFor="session-name" error={errors.name}>
          <input
            id="session-name"
            className={ui.input}
            value={values.name}
            onChange={(event) => setValues((current) => ({ ...current, name: event.target.value }))}
            placeholder="e.g. Spring 2026"
            required
          />
        </Field>
        <Field label="Term" htmlFor="session-term" error={errors.term}>
          <select
            id="session-term"
            className={ui.select}
            value={values.term}
            onChange={(event) =>
              setValues((current) => ({
                ...current,
                term: event.target.value as 'Spring' | 'Summer' | 'Fall',
              }))
            }
          >
            <option value="Spring">Spring</option>
            <option value="Summer">Summer</option>
            <option value="Fall">Fall</option>
          </select>
        </Field>
        <Field label="Year" htmlFor="session-year" error={errors.year}>
          <input
            id="session-year"
            className={ui.input}
            type="number"
            min={2000}
            max={2100}
            value={values.year}
            onChange={(event) => setValues((current) => ({ ...current, year: event.target.value }))}
            required
          />
        </Field>
        <label className={styles.checkbox}>
          <input
            type="checkbox"
            checked={values.isCurrent}
            onChange={(event) =>
              setValues((current) => ({ ...current, isCurrent: event.target.checked }))
            }
          />
          Mark as the current session
        </label>
      </div>
      <div className={styles.formActions}>
        <button type="submit" className={styles.primaryButton} disabled={pending}>
          {pending ? 'Creating…' : 'Create session'}
        </button>
      </div>
    </form>
  );
}

function SubjectForm({
  departments,
  onCreated,
}: {
  departments: Department[];
  onCreated: () => void;
}) {
  const { notify } = useToast();
  const [values, setValues] = useState({
    departmentId: '',
    code: '',
    name: '',
    description: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setErrors({});
    const parsed = createSubjectSchema.safeParse({
      departmentId: values.departmentId,
      code: values.code,
      name: values.name,
      description: values.description.trim() || null,
    });
    if (!parsed.success) {
      setErrors(issueFields(parsed.error));
      return;
    }
    setPending(true);
    try {
      const response = await api.post<{ message: string }>('/admin/subjects', parsed.data);
      notify('Subject created', { tone: 'success', message: response.message });
      setValues((current) => ({ ...current, code: '', name: '', description: '' }));
      onCreated();
    } catch (caught) {
      if (caught instanceof ApiError) {
        setError(caught.message);
        setErrors(caught.fields);
      } else {
        setError('The subject could not be created.');
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <form className={styles.formCard} onSubmit={(event) => void submit(event)} noValidate>
      <div className={styles.formHead}>
        <span className={styles.formIcon} aria-hidden="true">
          <GraduationCap size={16} />
        </span>
        <div>
          <h2 className={styles.formTitle}>Add a subject</h2>
          <p className={styles.formLede}>
            Subjects create the course rooms where posts are filed.
          </p>
        </div>
      </div>
      {error ? (
        <p className={ui.formError} role="alert">
          {error}
        </p>
      ) : null}
      <div className={styles.formGrid}>
        <Field label="Department" htmlFor="subject-department" error={errors.departmentId}>
          <select
            id="subject-department"
            className={ui.select}
            value={values.departmentId}
            onChange={(event) =>
              setValues((current) => ({ ...current, departmentId: event.target.value }))
            }
            required
          >
            <option value="">Choose a department</option>
            {departments.map((department) => (
              <option key={department.id} value={department.id}>
                {department.code} — {department.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Subject code" htmlFor="subject-code" error={errors.code}>
          <input
            id="subject-code"
            className={ui.input}
            value={values.code}
            onChange={(event) => setValues((current) => ({ ...current, code: event.target.value }))}
            placeholder="e.g. CSE 2215"
            maxLength={20}
            required
          />
        </Field>
      </div>
      <Field label="Subject name" htmlFor="subject-name" error={errors.name}>
        <input
          id="subject-name"
          className={ui.input}
          value={values.name}
          onChange={(event) => setValues((current) => ({ ...current, name: event.target.value }))}
          maxLength={100}
          required
        />
      </Field>
      <Field
        label="Description"
        htmlFor="subject-description"
        hint="Optional course summary, up to 800 characters."
        error={errors.description}
      >
        <textarea
          id="subject-description"
          className={ui.textarea}
          value={values.description}
          onChange={(event) =>
            setValues((current) => ({ ...current, description: event.target.value }))
          }
          maxLength={800}
          rows={2}
        />
      </Field>
      <div className={styles.formActions}>
        <button type="submit" className={styles.primaryButton} disabled={pending}>
          {pending ? 'Creating…' : 'Create subject'}
        </button>
      </div>
    </form>
  );
}

/* ── Main page ───────────────────────────────────────────────────────────── */

/**
 * The moderation and administration desk. It intentionally combines queues,
 * academic setup, and the audit trail in one place because they are one
 * workflow: verify the member, keep content trustworthy, record what changed.
 */
export function AdminPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  usePageTitle('Administration');
  const [params, setParams] = useSearchParams();
  const isAdmin = user?.permissions.canAdminister ?? false;
  const availableTabs = TAB_META.filter((item) => !item.adminOnly || isAdmin);
  const requested = params.get('tab');
  const tab: Tab = availableTabs.some((item) => item.id === requested)
    ? (requested as Tab)
    : 'overview';

  const [studentStatus, setStudentStatus] =
    useState<(typeof STUDENT_FILTERS)[number]>('pending_student_id_review');
  const [reportStatus, setReportStatus] = useState<ReportStatus | 'all'>('open');

  const stats = useApiResource<{ stats: AdminStats }>('/admin/stats');
  const students = useApiResource<{ students: AdminStudent[] }>(
    tab === 'students' && isAdmin ? `/admin/students?status=${studentStatus}` : null,
  );
  const faculty = useApiResource<{ faculty: AdminFaculty[] }>(
    tab === 'faculty' && isAdmin ? '/admin/faculty' : null,
  );
  const reports = useApiResource<{ reports: Report[] }>(
    tab === 'reports' ? `/admin/reports?status=${reportStatus}` : null,
  );
  const allReports = useApiResource<{ reports: Report[] }>(
    tab === 'content' ? '/admin/reports?status=all' : null,
  );
  const audit = useApiResource<{ entries: AuditEntry[] }>(
    tab === 'audit' && isAdmin ? '/admin/audit' : null,
  );
  const structure = useAcademicStructure();

  const [studentAction, setStudentAction] = useState<{
    student: AdminStudent;
    decision: 'approve' | 'reject';
  } | null>(null);
  const [facultyAction, setFacultyAction] = useState<{
    faculty: AdminFaculty;
    decision: 'approve' | 'revoke';
  } | null>(null);
  const [reportAction, setReportAction] = useState<{
    report: Report;
    status: 'resolved' | 'dismissed';
  } | null>(null);

  const initialType = CONTENT_TARGETS.includes(params.get('type') as ContentTarget)
    ? (params.get('type') as ContentTarget)
    : 'post';
  const [contentType, setContentType] = useState<ContentTarget>(initialType);
  const [contentId, setContentId] = useState(params.get('id') ?? '');
  const [contentAction, setContentAction] = useState<ModerationAction>('hide');
  const [contentNote, setContentNote] = useState('');
  const [contentError, setContentError] = useState<string | null>(null);
  const [contentPending, setContentPending] = useState(false);

  // A report can send the moderator into the content panel with a target id.
  // Mirror those URL parameters into the form without remounting the page.
  useEffect(() => {
    const type = params.get('type');
    const id = params.get('id');
    if (type && CONTENT_TARGETS.includes(type as ContentTarget)) {
      setContentType(type as ContentTarget);
    }
    if (id) setContentId(id);
  }, [params]);

  const currentStat = stats.data?.stats;
  const matchingReport = allReports.data?.reports.find(
    (report) => report.targetType === contentType && report.targetId === contentId.trim(),
  );

  function setTab(next: Tab) {
    const nextParams = new URLSearchParams(params);
    nextParams.set('tab', next);
    if (next !== 'content') {
      nextParams.delete('type');
      nextParams.delete('id');
    }
    setParams(nextParams, { replace: true });
  }

  function refreshActive() {
    stats.reload();
    if (tab === 'students') students.reload();
    if (tab === 'faculty') faculty.reload();
    if (tab === 'reports') reports.reload();
    if (tab === 'content') allReports.reload();
    if (tab === 'academic') structure.reload();
    if (tab === 'audit') audit.reload();
  }

  async function submitStudentReview(note: string) {
    if (!studentAction) return;
    const parsed = adminReviewSchema.safeParse({
      decision: studentAction.decision,
      note: note || undefined,
    });
    if (!parsed.success) throw new Error(firstIssue(parsed.error));
    const response = await api.post<{ message: string }>(
      `/admin/students/${studentAction.student.id}/review`,
      parsed.data,
    );
    notify('Student review saved', { tone: 'success', message: response.message });
    setStudentAction(null);
    students.reload();
    stats.reload();
  }

  async function submitFacultyReview(note: string) {
    if (!facultyAction) return;
    const parsed = facultyApprovalSchema.safeParse({
      decision: facultyAction.decision,
      note: note || undefined,
    });
    if (!parsed.success) throw new Error(firstIssue(parsed.error));
    const response = await api.post<{ message: string }>(
      `/admin/faculty/${facultyAction.faculty.id}/review`,
      parsed.data,
    );
    notify('Faculty review saved', { tone: 'success', message: response.message });
    setFacultyAction(null);
    faculty.reload();
    stats.reload();
  }

  async function submitReportResolution(note: string) {
    if (!reportAction) return;
    const parsed = resolveReportSchema.safeParse({ status: reportAction.status, note });
    if (!parsed.success) throw new Error(firstIssue(parsed.error));
    const response = await api.post<{ message: string }>(
      `/admin/reports/${reportAction.report.id}/resolve`,
      parsed.data,
    );
    notify('Report reviewed', { tone: 'success', message: response.message });
    setReportAction(null);
    reports.reload();
    stats.reload();
  }

  async function submitModeration(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setContentError(null);
    if (!contentId.trim()) {
      setContentError('Enter the content ID from a report or post link.');
      return;
    }
    const parsed = moderationActionSchema.safeParse({
      action: contentAction,
      note: contentNote,
    });
    if (!parsed.success) {
      setContentError(firstIssue(parsed.error));
      return;
    }
    setContentPending(true);
    try {
      const response = await api.post<{ message: string }>(
        `/admin/content/${contentType}/${encodeURIComponent(contentId.trim())}`,
        parsed.data,
      );
      notify('Content action recorded', { tone: 'success', message: response.message });
      setContentNote('');
      stats.reload();
      allReports.reload();
    } catch (caught) {
      setContentError(
        caught instanceof ApiError ? caught.message : 'The moderation action could not be saved.',
      );
    } finally {
      setContentPending(false);
    }
  }

  function reviewFromReport(report: Report) {
    const next = new URLSearchParams(params);
    next.set('tab', 'content');
    next.set('type', report.targetType);
    next.set('id', report.targetId);
    setParams(next, { replace: true });
  }

  const statCards: Array<{
    key: keyof AdminStats;
    label: string;
    note: string;
    icon: LucideIcon;
    adminOnly?: boolean;
  }> = [
    { key: 'students', label: 'Active members', note: 'Verified UIU accounts', icon: UsersRound },
    { key: 'posts', label: 'Published posts', note: 'Across every subject', icon: FileText },
    { key: 'answers', label: 'Published answers', note: 'Structured explanations', icon: MessagesSquare },
    { key: 'comments', label: 'Comments', note: 'Conversation on posts', icon: MessageCircle },
    {
      key: 'pendingStudents',
      label: 'ID reviews waiting',
      note: 'Administrator queue',
      icon: UserCheck,
      adminOnly: true,
    },
    { key: 'openReports', label: 'Open reports', note: 'Awaiting a moderator', icon: Flag },
    { key: 'faculty', label: 'Approved faculty', note: 'Can verify answers', icon: BadgeCheck, adminOnly: true },
  ];

  return (
    <div className={styles.page}>
      <PageHeader
        eyebrow={isAdmin ? 'Administration' : 'Moderation'}
        title={isAdmin ? 'Keep the archive trustworthy.' : 'Protect the conversation.'}
        lede={
          isAdmin
            ? 'Verify members, approve faculty, maintain the academic structure, and review moderation decisions—all recorded in one audit trail.'
            : 'Review reports and remove content that breaks the community guidelines. Every decision is written to the audit trail.'
        }
        actions={
          <button type="button" className={styles.refresh} onClick={refreshActive}>
            <RefreshCw size={14} aria-hidden="true" />
            Refresh data
          </button>
        }
      />

      <ScrollableTabs className={styles.tabs} ariaLabel="Administration sections">
        {availableTabs.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              className={tab === item.id ? styles.tabActive : styles.tab}
              onClick={() => setTab(item.id)}
              aria-current={tab === item.id ? 'page' : undefined}
            >
              <Icon size={14} strokeWidth={1.9} aria-hidden="true" />
              {item.label}
            </button>
          );
        })}
      </ScrollableTabs>

      {/* Overview --------------------------------------------------------- */}
      {tab === 'overview' ? (
        <div className={styles.panel}>
          {stats.loading ? (
            <div className={styles.statGrid}>
              {Array.from({ length: 6 }).map((_, index) => (
                <Skeleton key={index} height={112} />
              ))}
            </div>
          ) : null}
          {!stats.loading && stats.error ? (
            <ErrorState message={stats.error.message} onRetry={stats.reload} />
          ) : null}

          {currentStat ? (
            <>
              <div className={styles.statGrid}>
                {statCards
                  .filter((card) => !card.adminOnly || isAdmin)
                  .map((card) => {
                    const Icon = card.icon;
                    return (
                      <article key={card.key} className={styles.statCard}>
                        <span className={styles.statIcon} aria-hidden="true">
                          <Icon size={16} />
                        </span>
                        <p className={styles.statNumber}>
                          {formatNumber(currentStat[card.key])}
                        </p>
                        <p className={styles.statLabel}>{card.label}</p>
                        <p className={styles.statNote}>{card.note}</p>
                      </article>
                    );
                  })}
              </div>

              <div className={styles.queueGrid}>
                {isAdmin ? (
                  <section className={styles.queueCard}>
                    <p className={styles.queueEyebrow}>Review queue</p>
                    <h2 className={styles.queueTitle}>
                      {currentStat.pendingStudents === 0
                        ? 'No student IDs are waiting.'
                        : `${formatNumber(currentStat.pendingStudents)} student ${
                            currentStat.pendingStudents === 1 ? 'ID needs' : 'IDs need'
                          } review.`}
                    </h2>
                    <p className={styles.queueBody}>
                      Compare each submitted student ID with the university record
                      before activating participation.
                    </p>
                    <button type="button" className={styles.queueLink} onClick={() => setTab('students')}>
                      Open student review <ArrowUpRight size={13} aria-hidden="true" />
                    </button>
                  </section>
                ) : null}

                <section className={styles.queueCard}>
                  <p className={styles.queueEyebrow}>Moderation queue</p>
                  <h2 className={styles.queueTitle}>
                    {currentStat.openReports === 0
                      ? 'No open reports right now.'
                      : `${formatNumber(currentStat.openReports)} open ${
                          currentStat.openReports === 1 ? 'report' : 'reports'
                        } to review.`}
                  </h2>
                  <p className={styles.queueBody}>
                    Reports are private. Resolve or dismiss each one with a note;
                    the reporter receives the decision.
                  </p>
                  <button type="button" className={styles.queueLink} onClick={() => setTab('reports')}>
                    Open reports <ArrowUpRight size={13} aria-hidden="true" />
                  </button>
                </section>

                <section className={`${styles.queueCard} ${styles.queueNote}`}>
                  <p className={styles.queueEyebrow}>Operating rule</p>
                  <h2 className={styles.queueTitle}>Signals stay separate.</h2>
                  <p className={styles.queueBody}>
                    Upvotes measure engagement. Accepting an answer is the asker&apos;s
                    decision. Faculty verification is an academic review. No one
                    signal substitutes for another.
                  </p>
                  <Link to="/feed" className={styles.queueLink}>
                    View the public feed <ArrowUpRight size={13} aria-hidden="true" />
                  </Link>
                </section>
              </div>
            </>
          ) : null}
        </div>
      ) : null}

      {/* Student review --------------------------------------------------- */}
      {tab === 'students' ? (
        <div className={styles.panel}>
          <section className={styles.sectionCard}>
            <div className={styles.sectionHead}>
              <div>
                <h2 className={styles.sectionTitle}>Student verification</h2>
                <p className={styles.sectionLede}>
                  Student IDs are private account data. They are shown here only
                  for administrator review and never appear on public profiles.
                </p>
              </div>
              <label className={styles.selectLabel}>
                Account status
                <select
                  value={studentStatus}
                  onChange={(event) =>
                    setStudentStatus(event.target.value as (typeof STUDENT_FILTERS)[number])
                  }
                  className={styles.select}
                >
                  {STUDENT_FILTERS.map((status) => (
                    <option key={status} value={status}>
                      {status === 'all' ? 'All accounts' : ACCOUNT_STATUS_LABEL[status]}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {students.loading ? <Skeleton height={260} /> : null}
            {!students.loading && students.error ? (
              <ErrorState message={students.error.message} onRetry={students.reload} />
            ) : null}
            {!students.loading && !students.error && students.data?.students.length === 0 ? (
              <p className={styles.empty}>No accounts match this status.</p>
            ) : null}
            {students.data && students.data.students.length > 0 ? (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">Member</th>
                      <th scope="col">University email</th>
                      <th scope="col">Student ID</th>
                      <th scope="col">Department</th>
                      <th scope="col">Status</th>
                      <th scope="col">Joined</th>
                      <th scope="col">
                        <span className="srOnly">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {students.data.students.map((student) => (
                      <tr key={student.id}>
                        <td>
                          <Link to={`/u/${student.handle}`} className={styles.memberLink}>
                            {student.displayName}
                          </Link>
                          <span className={styles.memberHandle}>@{student.handle}</span>
                        </td>
                        <td className={styles.email}>{student.email}</td>
                        <td>
                          <code className={styles.studentId}>{student.studentId}</code>
                        </td>
                        <td>{student.department ?? '—'}</td>
                        <td>
                          <Badge
                            tone={
                              student.accountStatus === 'active'
                                ? 'success'
                                : student.accountStatus === 'pending_student_id_review'
                                  ? 'warning'
                                  : student.accountStatus === 'pending_email_verification'
                                    ? 'accent'
                                    : 'danger'
                            }
                          >
                            {ACCOUNT_STATUS_LABEL[student.accountStatus]}
                          </Badge>
                        </td>
                        <td className={styles.date}>{fullDate(student.createdAt)}</td>
                        <td>
                          {student.accountStatus === 'pending_student_id_review' ? (
                            <div className={styles.rowActions}>
                              <button
                                type="button"
                                className={styles.smallPrimary}
                                onClick={() =>
                                  setStudentAction({ student, decision: 'approve' })
                                }
                              >
                                <Check size={13} aria-hidden="true" />
                                Approve
                              </button>
                              <button
                                type="button"
                                className={styles.smallDanger}
                                onClick={() =>
                                  setStudentAction({ student, decision: 'reject' })
                                }
                              >
                                <X size={13} aria-hidden="true" />
                                Reject
                              </button>
                            </div>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </section>
        </div>
      ) : null}

      {/* Faculty ----------------------------------------------------------- */}
      {tab === 'faculty' ? (
        <div className={styles.panel}>
          <FacultyNomination
            onCreated={() => {
              faculty.reload();
              stats.reload();
            }}
          />

          <section className={styles.sectionCard}>
            <div className={styles.sectionHead}>
              <div>
                <h2 className={styles.sectionTitle}>Faculty accounts</h2>
                <p className={styles.sectionLede}>
                  Approved faculty can verify answers. Approval requires a
                  nomination by one administrator and a decision by another.
                </p>
              </div>
            </div>

            {faculty.loading ? <Skeleton height={260} /> : null}
            {!faculty.loading && faculty.error ? (
              <ErrorState message={faculty.error.message} onRetry={faculty.reload} />
            ) : null}
            {!faculty.loading && !faculty.error && faculty.data?.faculty.length === 0 ? (
              <p className={styles.empty}>No faculty accounts have been nominated yet.</p>
            ) : null}
            {faculty.data && faculty.data.faculty.length > 0 ? (
              <ul className={styles.facultyList}>
                {faculty.data.faculty.map((member) => (
                  <li key={member.id} className={styles.facultyRow}>
                    <div className={styles.facultyIdentity}>
                      <Link to={`/u/${member.handle}`} className={styles.memberLink}>
                        {member.displayName}
                      </Link>
                      <span className={styles.memberHandle}>
                        @{member.handle}
                        {member.department ? ` · ${member.department}` : ''}
                      </span>
                    </div>
                    <div className={styles.facultyMeta}>
                      <Badge
                        tone={
                          member.facultyStatus === 'approved'
                            ? 'success'
                            : member.facultyStatus === 'pending'
                              ? 'warning'
                              : 'danger'
                        }
                      >
                        {member.facultyStatus}
                      </Badge>
                      {member.lastReviewNote ? (
                        <span className={styles.reviewNote}>
                          Last note: {member.lastReviewNote}
                        </span>
                      ) : null}
                    </div>
                    <div className={styles.rowActions}>
                      {member.facultyStatus === 'pending' ? (
                        <button
                          type="button"
                          className={styles.smallPrimary}
                          onClick={() =>
                            setFacultyAction({ faculty: member, decision: 'approve' })
                          }
                        >
                          <Check size={13} aria-hidden="true" />
                          Approve
                        </button>
                      ) : null}
                      {member.facultyStatus === 'approved' ? (
                        <button
                          type="button"
                          className={styles.smallDanger}
                          onClick={() =>
                            setFacultyAction({ faculty: member, decision: 'revoke' })
                          }
                        >
                          <X size={13} aria-hidden="true" />
                          Revoke
                        </button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        </div>
      ) : null}

      {/* Reports ---------------------------------------------------------- */}
      {tab === 'reports' ? (
        <div className={styles.panel}>
          <section className={styles.sectionCard}>
            <div className={styles.sectionHead}>
              <div>
                <h2 className={styles.sectionTitle}>Reports queue</h2>
                <p className={styles.sectionLede}>
                  A report is a request for human review, not a verdict. Read the
                  content in context before deciding.
                </p>
              </div>
              <div className={styles.filterRow} role="group" aria-label="Report status">
                {REPORT_FILTERS.map((status) => (
                  <button
                    key={status}
                    type="button"
                    className={reportStatus === status ? styles.filterActive : styles.filter}
                    onClick={() => setReportStatus(status)}
                    aria-pressed={reportStatus === status}
                  >
                    {status === 'all' ? 'All' : status}
                  </button>
                ))}
              </div>
            </div>

            {reports.loading ? <Skeleton height={300} /> : null}
            {!reports.loading && reports.error ? (
              <ErrorState message={reports.error.message} onRetry={reports.reload} />
            ) : null}
            {!reports.loading && !reports.error && reports.data?.reports.length === 0 ? (
              <p className={styles.empty}>
                No {reportStatus === 'all' ? '' : reportStatus} reports in the queue.
              </p>
            ) : null}

            {reports.data && reports.data.reports.length > 0 ? (
              <ul className={styles.reportList}>
                {reports.data.reports.map((report) => (
                  <li key={report.id} className={styles.reportCard}>
                    <div className={styles.reportHead}>
                      <div className={styles.reportReason}>
                        <Flag size={14} aria-hidden="true" />
                        {REPORT_REASON_LABELS[report.reason]}
                      </div>
                      <div className={styles.reportBadges}>
                        <Badge tone="neutral">{TARGET_LABEL[report.targetType]}</Badge>
                        {report.targetStatus ? (
                          <Badge tone={report.targetStatus === 'published' ? 'success' : 'danger'}>
                            {CONTENT_STATUS_LABEL[report.targetStatus]}
                          </Badge>
                        ) : null}
                        <Badge
                          tone={
                            report.status === 'open'
                              ? 'warning'
                              : report.status === 'resolved'
                                ? 'success'
                                : 'neutral'
                          }
                        >
                          {report.status}
                        </Badge>
                      </div>
                    </div>

                    <blockquote className={styles.reportPreview}>
                      {report.targetPreview}
                    </blockquote>
                    {report.details ? (
                      <p className={styles.reportDetails}>
                        <strong>Reporter context:</strong> {report.details}
                      </p>
                    ) : null}

                    <div className={styles.reportMeta}>
                      <span>
                        Reported by{' '}
                        <Link to={`/u/${report.reporter.handle}`}>
                          @{report.reporter.handle}
                        </Link>{' '}
                        · {timeAgo(report.createdAt)}
                      </span>
                      {report.postId ? (
                        <Link to={`/posts/${report.postId}`} className={styles.reportPostLink}>
                          Open post <ArrowUpRight size={12} aria-hidden="true" />
                        </Link>
                      ) : null}
                    </div>

                    {report.status === 'open' ? (
                      <div className={styles.reportActions}>
                        <button
                          type="button"
                          className={styles.secondaryButton}
                          onClick={() => reviewFromReport(report)}
                        >
                          <ShieldCheck size={13} aria-hidden="true" />
                          Review content
                        </button>
                        <button
                          type="button"
                          className={styles.smallPrimary}
                          onClick={() => setReportAction({ report, status: 'resolved' })}
                        >
                          <CheckCircle2 size={13} aria-hidden="true" />
                          Resolve
                        </button>
                        <button
                          type="button"
                          className={styles.smallDanger}
                          onClick={() => setReportAction({ report, status: 'dismissed' })}
                        >
                          Dismiss
                        </button>
                      </div>
                    ) : (
                      <div className={styles.resolution}>
                        <p>
                          <CheckCircle2 size={12} aria-hidden="true" />
                          {report.reviewedBy
                            ? `Reviewed by @${report.reviewedBy.handle}`
                            : 'Reviewed'}
                          {report.reviewedAt ? ` · ${fullDate(report.reviewedAt)}` : ''}
                        </p>
                        {report.resolutionNote ? <p>{report.resolutionNote}</p> : null}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        </div>
      ) : null}

      {/* Content ---------------------------------------------------------- */}
      {tab === 'content' ? (
        <div className={styles.panel}>
          <div className={styles.contentGrid}>
            <form className={styles.formCard} onSubmit={(event) => void submitModeration(event)} noValidate>
              <div className={styles.formHead}>
                <span className={styles.formIcon} aria-hidden="true">
                  <ShieldCheck size={16} />
                </span>
                <div>
                  <h2 className={styles.formTitle}>Moderate a specific item</h2>
                  <p className={styles.formLede}>
                    Content IDs come from a report or a post URL. Hiding makes an
                    item unreadable pending review; removal is final until
                    restored by another moderator.
                  </p>
                </div>
              </div>

              {contentError ? (
                <p className={ui.formError} role="alert">
                  {contentError}
                </p>
              ) : null}

              <div className={styles.formGrid}>
                <Field label="Content type" htmlFor="content-type">
                  <select
                    id="content-type"
                    className={ui.select}
                    value={contentType}
                    onChange={(event) => setContentType(event.target.value as ContentTarget)}
                  >
                    {CONTENT_TARGETS.map((target) => (
                      <option key={target} value={target}>
                        {TARGET_LABEL[target]}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field
                  label="Content ID"
                  htmlFor="content-id"
                  hint="Paste the UUID from the report or post link."
                >
                  <input
                    id="content-id"
                    className={ui.input}
                    value={contentId}
                    onChange={(event) => setContentId(event.target.value)}
                    placeholder="00000000-0000-0000-0000-000000000000"
                    spellCheck={false}
                    required
                  />
                </Field>
              </div>

              <fieldset className={styles.actionFieldset}>
                <legend className={styles.actionLegend}>Action</legend>
                <div className={styles.actionChoices}>
                  {(
                    [
                      { value: 'hide', label: 'Hide', note: 'Unreadable pending review' },
                      { value: 'remove', label: 'Remove', note: 'Withdraw from the archive' },
                      { value: 'restore', label: 'Restore', note: 'Return to published' },
                    ] as Array<{ value: ModerationAction; label: string; note: string }>
                  ).map((action) => (
                    <button
                      key={action.value}
                      type="button"
                      className={
                        contentAction === action.value
                          ? styles.actionChoiceActive
                          : styles.actionChoice
                      }
                      onClick={() => setContentAction(action.value)}
                      aria-pressed={contentAction === action.value}
                    >
                      <strong>{action.label}</strong>
                      <span>{action.note}</span>
                    </button>
                  ))}
                </div>
              </fieldset>

              <Field
                label="Moderation note"
                htmlFor="content-note"
                hint="Required. This note reaches the author and the audit trail."
              >
                <textarea
                  id="content-note"
                  className={ui.textarea}
                  value={contentNote}
                  onChange={(event) => setContentNote(event.target.value)}
                  maxLength={500}
                  rows={3}
                  placeholder="Name the rule or issue and the expected correction."
                  required
                />
              </Field>

              <div className={styles.formActions}>
                <button type="submit" className={styles.primaryButton} disabled={contentPending}>
                  {contentPending ? (
                    <Loader2 size={14} className={styles.spinning} />
                  ) : (
                    <ShieldCheck size={14} />
                  )}
                  {contentPending ? 'Applying…' : `Apply ${contentAction}`}
                </button>
              </div>
            </form>

            <aside className={styles.contentAside}>
              <section className={styles.asideCard}>
                <SectionLabel>Target context</SectionLabel>
                {contentId.trim() ? (
                  <>
                    <p className={styles.targetType}>
                      {TARGET_LABEL[contentType]} · <code>{contentId.trim()}</code>
                    </p>
                    {matchingReport ? (
                      <>
                        <p className={styles.targetPreview}>“{matchingReport.targetPreview}”</p>
                        <dl className={styles.targetFacts}>
                          <div>
                            <dt>Report</dt>
                            <dd>{REPORT_REASON_LABELS[matchingReport.reason]}</dd>
                          </div>
                          <div>
                            <dt>Report status</dt>
                            <dd>{matchingReport.status}</dd>
                          </div>
                          <div>
                            <dt>Content status</dt>
                            <dd>{matchingReport.targetStatus ?? 'unknown'}</dd>
                          </div>
                        </dl>
                        {matchingReport.postId ? (
                          <Link
                            to={`/posts/${matchingReport.postId}`}
                            className={styles.asideLink}
                          >
                            Open the post <ArrowUpRight size={12} aria-hidden="true" />
                          </Link>
                        ) : null}
                      </>
                    ) : contentType === 'post' && contentId.trim() ? (
                      <Link to={`/posts/${contentId.trim()}`} className={styles.asideLink}>
                        Try opening the post <ArrowUpRight size={12} aria-hidden="true" />
                      </Link>
                    ) : (
                      <p className={styles.asideBody}>
                        No matching report was found. Check the ID carefully before
                        acting; every action is logged against your account.
                      </p>
                    )}
                  </>
                ) : (
                  <p className={styles.asideBody}>
                    Choose a report&apos;s “Review content” action, or paste an ID to
                    load whatever context is available.
                  </p>
                )}
              </section>

              <section className={`${styles.asideCard} ${styles.asideWarning}`}>
                <p className={styles.asideWarningTitle}>Before you act</p>
                <p>
                  Hide when the issue needs a second look. Remove when the
                  content clearly violates the guidelines. Restore only when the
                  original concern has been resolved.
                </p>
              </section>
            </aside>
          </div>
        </div>
      ) : null}

      {/* Academic --------------------------------------------------------- */}
      {tab === 'academic' ? (
        <div className={styles.panel}>
          <div className={styles.academicSummary}>
            <div>
              <span>{structure.data?.departments.length ?? 0}</span>
              <p>Departments</p>
            </div>
            <div>
              <span>{structure.data?.subjects.length ?? 0}</span>
              <p>Subjects</p>
            </div>
            <div>
              <span>{structure.data?.sessions.length ?? 0}</span>
              <p>Sessions</p>
            </div>
            <p className={styles.academicNote}>
              New records appear immediately in the composer, filters, and public
              academic hub. Existing subjects keep their posts and URLs.
            </p>
          </div>

          {structure.loading ? (
            <div className={styles.academicGrid}>
              <Skeleton height={360} />
              <Skeleton height={360} />
              <Skeleton height={360} />
            </div>
          ) : null}
          {!structure.loading && structure.error ? (
            <ErrorState message={structure.error.message} onRetry={structure.reload} />
          ) : null}
          {structure.data ? (
            <div className={styles.academicGrid}>
              <DepartmentForm onCreated={structure.reload} />
              <SessionForm onCreated={structure.reload} />
              <SubjectForm
                departments={structure.data.departments}
                onCreated={structure.reload}
              />
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Audit ------------------------------------------------------------ */}
      {tab === 'audit' ? (
        <div className={styles.panel}>
          <section className={styles.sectionCard}>
            <div className={styles.sectionHead}>
              <div>
                <h2 className={styles.sectionTitle}>Audit trail</h2>
                <p className={styles.sectionLede}>
                  The latest 100 administrative and moderation events, newest
                  first. Metadata preserves the values that changed at the time.
                </p>
              </div>
            </div>

            {audit.loading ? <Skeleton height={320} /> : null}
            {!audit.loading && audit.error ? (
              <ErrorState message={audit.error.message} onRetry={audit.reload} />
            ) : null}
            {!audit.loading && !audit.error && audit.data?.entries.length === 0 ? (
              <p className={styles.empty}>No audit events have been recorded yet.</p>
            ) : null}

            {audit.data && audit.data.entries.length > 0 ? (
              <ol className={styles.auditList}>
                {audit.data.entries.map((entry) => (
                  <li key={entry.id} className={styles.auditRow}>
                    <div className={styles.auditTime}>
                      <time dateTime={entry.createdAt}>{timeAgo(entry.createdAt)}</time>
                      <span>{fullDate(entry.createdAt)}</span>
                    </div>
                    <div className={styles.auditBody}>
                      <p className={styles.auditAction}>{actionLabel(entry.action)}</p>
                      <p className={styles.auditMeta}>
                        {entry.actor ? (
                          <Link to={`/u/${entry.actor.handle}`}>@{entry.actor.handle}</Link>
                        ) : (
                          'System'
                        )}
                        {' · '}
                        {entry.entityType}
                        {entry.entityId ? ` · ${entry.entityId.slice(0, 8)}…` : ''}
                      </p>
                      {entry.metadata ? (
                        <details className={styles.auditDetails}>
                          <summary>Metadata</summary>
                          <pre>{JSON.stringify(entry.metadata, null, 2)}</pre>
                        </details>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ol>
            ) : null}
          </section>
        </div>
      ) : null}

      {/* Dialogs ---------------------------------------------------------- */}
      {studentAction ? (
        <NoteDialog
          title={
            studentAction.decision === 'approve'
              ? `Approve ${studentAction.student.displayName}?`
              : `Reject ${studentAction.student.displayName}?`
          }
          description={
            studentAction.decision === 'approve'
              ? `Confirm that student ID ${studentAction.student.studentId} matches the university record. This activates the account immediately.`
              : 'The account will remain unable to participate. The member receives your note, so explain what needs correction.'
          }
          confirmLabel={studentAction.decision === 'approve' ? 'Approve student' : 'Reject student'}
          pendingLabel="Saving…"
          tone={studentAction.decision === 'approve' ? 'primary' : 'danger'}
          noteLabel={studentAction.decision === 'approve' ? 'Review note (optional)' : 'Reason for rejection'}
          hint={
            studentAction.decision === 'approve'
              ? 'Recorded in the audit trail with the account decision.'
              : 'The member needs a clear, respectful explanation.'
          }
          requireNote={studentAction.decision === 'reject'}
          onClose={() => setStudentAction(null)}
          onConfirm={submitStudentReview}
        />
      ) : null}

      {facultyAction ? (
        <NoteDialog
          title={
            facultyAction.decision === 'approve'
              ? `Approve ${facultyAction.faculty.displayName} as faculty?`
              : `Revoke faculty access for ${facultyAction.faculty.displayName}?`
          }
          description={
            facultyAction.decision === 'approve'
              ? 'Faculty accounts can verify answers and carry the Faculty badge. This decision is written to the audit trail.'
              : 'The member returns to a student role and loses answer verification. Their existing verified answers remain part of the record.'
          }
          confirmLabel={
            facultyAction.decision === 'approve' ? 'Approve faculty' : 'Revoke access'
          }
          pendingLabel="Saving…"
          tone={facultyAction.decision === 'approve' ? 'primary' : 'danger'}
          noteLabel="Decision note (optional)"
          hint="Shared with the member in their notifications."
          onClose={() => setFacultyAction(null)}
          onConfirm={submitFacultyReview}
        />
      ) : null}

      {reportAction ? (
        <NoteDialog
          title={
            reportAction.status === 'resolved'
              ? 'Resolve this report'
              : 'Dismiss this report'
          }
          description={
            reportAction.status === 'resolved'
              ? 'Use this when the report was valid or the content needed action. The reporter and the audit trail receive your note.'
              : 'Use this when the content does not break the guidelines. The reporter receives the decision and your note.'
          }
          confirmLabel={reportAction.status === 'resolved' ? 'Resolve report' : 'Dismiss report'}
          pendingLabel="Saving…"
          tone={reportAction.status === 'resolved' ? 'primary' : 'danger'}
          noteLabel="Resolution note"
          hint="Required. Be specific enough to explain the decision later."
          requireNote
          onClose={() => setReportAction(null)}
          onConfirm={submitReportResolution}
        />
      ) : null}
    </div>
  );
}
