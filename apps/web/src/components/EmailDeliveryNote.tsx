import { useEffect, useState } from 'react';
import { CheckCircle2, CircleAlert, Mail, RefreshCw } from 'lucide-react';
import { api } from '../api/client';
import type { DeliveryStatus } from '../types/email';
import styles from './EmailDeliveryNote.module.css';

/**
 * Polls the opaque delivery event created at registration. It reports relay
 * state only: "accepted" means the mail server took the message, never that it
 * has reached the recipient's inbox.
 */
export function EmailDeliveryNote({ deliveryId }: { deliveryId?: string }) {
  const [delivery, setDelivery] = useState<DeliveryStatus | null>(null);
  const [pollError, setPollError] = useState(false);

  useEffect(() => {
    if (!deliveryId) return undefined;
    let active = true;
    let timer: number | undefined;

    async function poll() {
      try {
        const response = await api.get<{ delivery: DeliveryStatus }>(
          `/auth/email-delivery/${encodeURIComponent(deliveryId!)}`,
        );
        if (!active) return;
        setDelivery(response.delivery);
        setPollError(false);
        if (['accepted', 'failed', 'cancelled'].includes(response.delivery.status)) return;
      } catch {
        if (active) setPollError(true);
      }
      if (active) timer = window.setTimeout(poll, 8000);
    }

    void poll();
    return () => {
      active = false;
      if (timer) window.clearTimeout(timer);
    };
  }, [deliveryId]);

  if (!deliveryId) return null;

  const status = delivery?.status;
  const copy = (() => {
    if (pollError) {
      return {
        icon: CircleAlert,
        tone: 'warning' as const,
        title: 'Delivery status is temporarily unavailable.',
        body: 'Your confirmation email is queued. Refresh this page or check your inbox shortly.',
      };
    }
    switch (status) {
      case 'accepted':
        return {
          icon: CheckCircle2,
          tone: 'success' as const,
          title: 'Accepted by the mail relay.',
          body: 'Check your inbox and spam or promotions folders. Relay acceptance does not guarantee final inbox placement.',
        };
      case 'failed':
        return {
          icon: CircleAlert,
          tone: 'danger' as const,
          title: 'The email could not be submitted.',
          body: 'The account is still unverified. Wait a moment and request a fresh confirmation email.',
        };
      case 'cancelled':
        return {
          icon: CircleAlert,
          tone: 'danger' as const,
          title: 'This link is no longer active.',
          body: 'Request a fresh confirmation email below to continue.',
        };
      case 'sending':
        return {
          icon: RefreshCw,
          tone: 'info' as const,
          title: 'Sending through the mail relay…',
          body: 'This page updates automatically. You can close it and check your inbox.',
        };
      case 'retrying':
        return {
          icon: RefreshCw,
          tone: 'warning' as const,
          title: 'The mail service is retrying.',
          body: 'A temporary provider issue delayed the message. Delivery is retried automatically with backoff.',
        };
      case 'queued':
        return {
          icon: Mail,
          tone: 'info' as const,
          title: 'Verification email queued.',
          body: 'The message is waiting for the delivery worker. Keep this page open for a live status.',
        };
      default:
        return {
          icon: Mail,
          tone: 'info' as const,
          title: 'Checking delivery status…',
          body: 'Your confirmation email has been queued durably.',
        };
    }
  })();

  const Icon = copy.icon;
  return (
    <div className={`${styles.note} ${styles[copy.tone]}`} role="status" aria-live="polite">
      <span className={styles.icon} aria-hidden="true">
        <Icon size={16} className={status === 'sending' ? styles.spin : undefined} />
      </span>
      <div>
        <p className={styles.title}>{copy.title}</p>
        <p className={styles.body}>{copy.body}</p>
        {delivery && delivery.attempts > 0 ? (
          <p className={styles.meta}>
            Attempt {delivery.attempts}
            {delivery.retryAfterSeconds
              ? ` · next try in about ${Math.max(1, Math.round(delivery.retryAfterSeconds / 60))} min`
              : ''}
          </p>
        ) : null}
      </div>
    </div>
  );
}
