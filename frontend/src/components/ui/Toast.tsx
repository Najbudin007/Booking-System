import { useEffect } from 'react';
import './Toast.css';

const visibleMs = 7000;

export type ToastMessage = {
  id: number;
  tone: 'success' | 'error';
  title: string;
  message: string;
  action?: { label: string; onClick: () => void };
};

type Props = {
  toast: ToastMessage;
  onClose: () => void;
};

export function Toast({ toast, onClose }: Props) {
  // The parent gives every toast a new key and a stable onClose, so the timer starts once per message.
  useEffect(() => {
    const timer = setTimeout(onClose, visibleMs);
    return () => clearTimeout(timer);
  }, [onClose]);

  function runAction() {
    toast.action?.onClick();
    onClose();
  }

  return (
    <div className={`toast toast-${toast.tone}`} role={toast.tone === 'error' ? 'alert' : 'status'}>
      <span className="toast-icon" aria-hidden="true">
        {toast.tone === 'success' ? (
          <svg viewBox="0 0 20 20">
            <path d="M5 10.5 8.5 14 15 6.5" fill="none" stroke="currentColor" strokeWidth="2" />
          </svg>
        ) : (
          <svg viewBox="0 0 20 20">
            <path d="M10 5.5v6M10 14v.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        )}
      </span>
      <div className="toast-body">
        <p className="toast-title">{toast.title}</p>
        <p className="toast-message">{toast.message}</p>
        {toast.action && (
          <button type="button" className="toast-action" onClick={runAction}>
            {toast.action.label}
          </button>
        )}
      </div>
      <button type="button" className="toast-close" onClick={onClose} aria-label="Close message">
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M6 6l8 8M14 6l-8 8" fill="none" stroke="currentColor" strokeWidth="1.75" />
        </svg>
      </button>
    </div>
  );
}
