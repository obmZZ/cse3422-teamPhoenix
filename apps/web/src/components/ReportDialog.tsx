import { useId, useState, type FormEvent } from 'react';
import { REPORT_REASONS, reportSchema, type ReportReason, type ReportTargetType } from '@qonnect/shared';
import { api, ApiError } from '../api/client';
import { useToast } from './ToastProvider';
import { Modal } from './Modal';
import { useAuth } from '../auth/AuthContext';
import styles from './ReportDialog.module.css';

interface ReportDialogProps {
  targetType: ReportTargetType;
  targetId: string;
  onClose: () => void;
}

/**
 * Reporting is available only to active participants; the server repeats every
 * check. The dialog never promises an outcome it cannot guarantee.
 */
export function ReportDialog({ targetType, targetId, onClose }: ReportDialogProps) {
  const { user } = useAuth();
  const { notify } = useToast();
  const reasonId = useId();
  const detailsId = useId();
  const [reason, setReason] = useState<ReportReason>('spam');
  const [details, setDetails] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFieldError(null);

    const parsed = reportSchema.safeParse({
      targetType,
      targetId,
      reason,
      details: details.trim() || undefined,
    });
    if (!parsed.success) {
      setFieldError(parsed.error.issues[0]?.message ?? 'Review the report details.');
      return;
    }

    setPending(true);
    try {
      await api.post('/reports', parsed.data);
      notify('Report received', {
        tone: 'success',
        message: 'A moderator will review this content. Thank you for helping the community.',
      });
      onClose();
    } catch (caught) {
      if (caught instanceof ApiError) {
        setError(caught.message);
        if (caught.fields.details) setFieldError(caught.fields.details);
      } else {
        setError('The report could not be sent. Please try again.');
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal
      title="Report this content"
      description="Reports are private. A moderator will review the content against the community guidelines."
      onClose={onClose}
      width="sm"
    >
      <form onSubmit={(event) => void submit(event)} className={styles.form}>
        {!user?.permissions.canParticipate ? (
          <p className={styles.notice}>
            Only active, verified members can submit reports. You can still browse the community.
          </p>
        ) : null}

        <div className={styles.field}>
          <label htmlFor={reasonId} className={styles.label}>
            What is the concern?
          </label>
          <select
            id={reasonId}
            className={styles.select}
            value={reason}
            onChange={(event) => setReason(event.target.value as ReportReason)}
          >
            {REPORT_REASONS.map((value) => (
              <option key={value} value={value}>
                {
                  {
                    spam: 'Spam or advertising',
                    harassment: 'Harassment or hate',
                    misleading: 'Unsafe or misleading academic answer',
                    duplicate: 'Duplicate content',
                    inappropriate: 'Inappropriate content',
                    privacy: 'Exposes private information',
                    other: 'Something else',
                  }[value]
                }
              </option>
            ))}
          </select>
        </div>

        <div className={styles.field}>
          <label htmlFor={detailsId} className={styles.label}>
            Details {reason === 'other' ? '(required)' : '(optional)'}
          </label>
          <textarea
            id={detailsId}
            className={styles.textarea}
            value={details}
            onChange={(event) => setDetails(event.target.value)}
            maxLength={800}
            placeholder="Give the moderator enough context to understand the issue."
            aria-describedby={fieldError ? `${detailsId}-error` : undefined}
          />
          <span className={styles.counter}>{details.length} / 800</span>
          {fieldError ? (
            <p className={styles.fieldError} id={`${detailsId}-error`} role="alert">
              {fieldError}
            </p>
          ) : null}
        </div>

        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}

        <div className={styles.actions}>
          <button type="button" className={styles.cancel} onClick={onClose}>
            Cancel
          </button>
          <button
            type="submit"
            className={styles.submit}
            disabled={pending || !user?.permissions.canParticipate}
          >
            {pending ? 'Sending…' : 'Submit report'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
