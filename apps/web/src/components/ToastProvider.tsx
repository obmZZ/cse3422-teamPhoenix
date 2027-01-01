import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { CheckCircle2, Info, TriangleAlert, X } from 'lucide-react';
import styles from './ToastProvider.module.css';

type Tone = 'info' | 'success' | 'error';
interface ToastItem {
  id: number;
  tone: Tone;
  title: string;
  message?: string;
}

interface ToastContextValue {
  notify: (title: string, options?: { tone?: Tone; message?: string }) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

/** Accessible transient feedback. Each toast is announced politely. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(0);

  const dismiss = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback<ToastContextValue['notify']>(
    (title, options = {}) => {
      nextId.current += 1;
      const id = nextId.current;
      const tone = options.tone ?? 'info';
      setItems((current) => [...current.slice(-3), { id, tone, title, message: options.message }]);
      window.setTimeout(() => dismiss(id), tone === 'error' ? 7000 : 4500);
    },
    [dismiss],
  );

  const value = useMemo(() => ({ notify }), [notify]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className={styles.region} aria-live="polite">
        {items.map((item) => (
          <div key={item.id} className={`${styles.toast} ${styles[item.tone]}`} role="status">
            <span className={styles.icon} aria-hidden="true">
              {item.tone === 'success' ? (
                <CheckCircle2 size={18} />
              ) : item.tone === 'error' ? (
                <TriangleAlert size={18} />
              ) : (
                <Info size={18} />
              )}
            </span>
            <div className={styles.copy}>
              <p className={styles.title}>{item.title}</p>
              {item.message ? <p className={styles.message}>{item.message}</p> : null}
            </div>
            <button
              type="button"
              className={styles.close}
              onClick={() => dismiss(item.id)}
              aria-label="Dismiss notification"
            >
              <X size={15} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used inside ToastProvider');
  return context;
}
