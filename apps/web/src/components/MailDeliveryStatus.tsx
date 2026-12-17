// Live email delivery status from the server (SMTPLite send → SSE/status polling → sent/failed).
// Polls /api/rpc/getMailDeliveryStatus until the provider reaches a terminal state.
import { useEffect, useState } from 'react';
import { api } from '../lib/api.ts';
import { t } from '../features/shell/i18n.ts';
import './MailDeliveryStatus.css';

export interface MailDeliveryStatusData {
  mailId: string;
  providerId: string | null;
  status: string;
  localStatus: string;
  providerStatus: string | null;
  error: string | null;
  from: string | null;
  attempts: number | null;
  events: { status: string; at?: string; time?: string; error?: string }[];
  terminal: boolean;
  createdTime: number;
  updatedTime: number | null;
  sentTime: number | null;
}

/** Poll one message's live delivery status until sent/failed. */
export function useMailDeliveryStatus(mailId: string | null | undefined): MailDeliveryStatusData | null {
  const [state, setState] = useState<MailDeliveryStatusData | null>(null);

  useEffect(() => {
    setState(null);
    if (!mailId) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const poll = async () => {
      try {
        const res = await api<MailDeliveryStatusData>('getMailDeliveryStatus', { mailId });
        if (stopped) return;
        setState(res);
        if (!res.terminal) {
          timer = setTimeout(() => void poll(), 1500);
        }
      } catch (e: any) {
        if (stopped) return;
        const status = typeof e?.status === 'number' ? e.status : 0;
        // Missing/inaccessible mail status won't resolve by retrying; transient/network errors do.
        if (status >= 400 && status < 500 && status !== 408 && status !== 429) return;
        timer = setTimeout(() => void poll(), 2500);
      }
    };

    void poll();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [mailId]);

  return state;
}

/** Small inline status line showing pending/sending/sent/failed (with the provider error). */
export function MailDeliveryStatus({ mailId, className = '' }: { mailId: string | null | undefined; className?: string }) {
  const st = useMailDeliveryStatus(mailId);
  if (!mailId) return null;
  const status = st?.status ?? 'pending';
  if (status === 'sent' || status === 'stored') {
    return (
      <div className={`nc-mail-status sent ${className}`} role="status">
        {t('lp.mail.delivered', 'Email delivered.')}
      </div>
    );
  }
  if (status === 'failed') {
    const reason = st?.error || t('lp.mail.delivery_failed_unknown', 'SMTPLite could not deliver this email.');
    return (
      <div className={`nc-mail-status failed ${className}`} role="alert">
        {t('lp.mail.delivery_failed', 'Email could not be delivered: {reason}', { reason })}
      </div>
    );
  }
  const label = status === 'sending'
    ? t('lp.mail.sending', 'Sending email…')
    : t('lp.mail.pending', 'Waiting for SMTPLite to deliver…');
  return (
    <div className={`nc-mail-status pending ${className}`} role="status">
      {label}{st?.providerStatus && st.providerStatus !== status ? ` (${st.providerStatus})` : ''}
    </div>
  );
}
