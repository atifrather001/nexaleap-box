import { useState, type ReactNode } from 'react';
import { CircleAlert, LoaderCircle } from 'lucide-react';
import { messageFrom } from '../lib/api';
import { Modal } from './Modal';

export interface ConfirmDialogProps {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
}

export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  cancelLabel = 'Cancel',
  danger = false,
  onClose,
  onConfirm
}: ConfirmDialogProps): React.JSX.Element {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const guardClose = (): void => {
    if (!busy) onClose();
  };

  const confirm = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await onConfirm();
    } catch (caught) {
      setError(messageFrom(caught, 'The action could not be completed.'));
      setBusy(false);
    }
  };

  return (
    <Modal
      title={title}
      size="sm"
      onClose={guardClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={guardClose} disabled={busy}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`}
            onClick={() => void confirm()}
            disabled={busy}
          >
            {busy ? <LoaderCircle size={16} className="spin" /> : null}
            {confirmLabel}
          </button>
        </>
      }
    >
      <div className="confirm-body">
        {error ? (
          <div className="form-alert" role="alert">
            <CircleAlert size={18} />
            <span>{error}</span>
          </div>
        ) : null}
        <div className="confirm-message">{children}</div>
      </div>
    </Modal>
  );
}
