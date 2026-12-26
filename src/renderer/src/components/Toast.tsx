import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import type { ToastTone } from '../ui';

export interface ToastData {
  id: number;
  tone: ToastTone;
  message: string;
}

export interface ToastProps {
  toast: ToastData | null;
  onDismiss: () => void;
}

export function Toast({ toast, onDismiss }: ToastProps): React.JSX.Element | null {
  if (!toast) return null;
  const Icon = toast.tone === 'success' ? CircleCheck : toast.tone === 'error' ? CircleAlert : Info;
  return (
    <div className={`toast toast-${toast.tone}`} role={toast.tone === 'error' ? 'alert' : 'status'} aria-live="polite" key={toast.id}>
      <span className="toast-icon">
        <Icon size={18} />
      </span>
      <span className="toast-message">{toast.message}</span>
      <button type="button" className="toast-close" aria-label="Dismiss notification" onClick={onDismiss}>
        <X size={15} />
      </button>
    </div>
  );
}
