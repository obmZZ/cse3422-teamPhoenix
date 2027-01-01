import { useCallback, useEffect, useState } from 'react';

/**
 * Small client-side cooldown that mirrors the server's resend window. The
 * server remains authoritative; this only prevents unnecessary requests and
 * gives the user a clear countdown.
 */
export function useCooldown() {
  const [deadline, setDeadline] = useState<number | null>(null);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (!deadline) {
      setSeconds(0);
      return undefined;
    }
    const update = () => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setSeconds(remaining);
      if (remaining === 0) setDeadline(null);
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [deadline]);

  const start = useCallback((secondsToWait: number) => {
    const safe = Math.max(0, Math.ceil(secondsToWait));
    setDeadline(safe > 0 ? Date.now() + safe * 1000 : null);
  }, []);

  return { seconds, active: seconds > 0, start };
}
