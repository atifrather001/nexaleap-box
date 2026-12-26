import { useState } from 'react';
import { CircleAlert, FileArchive, KeyRound, LoaderCircle, ShieldCheck } from 'lucide-react';
import type { ExportResult } from '@shared/types';
import { call, messageFrom } from '../lib/api';
import { Modal } from './Modal';

export interface ExportDialogProps {
  savedPasswordCount: number;
  onClose: () => void;
  onExported: (result: Extract<ExportResult, { canceled: false }>) => void;
}

export function ExportDialog({ savedPasswordCount, onClose, onExported }: ExportDialogProps): React.JSX.Element {
  const [includeSecrets, setIncludeSecrets] = useState(false);
  const [usePassphrase, setUsePassphrase] = useState(true);
  const [passphrase, setPassphrase] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const guardClose = (): void => {
    if (!busy) onClose();
  };

  const tryExport = async (): Promise<void> => {
    if (busy) return;
    setError('');
    if (includeSecrets && !usePassphrase) {
      setError('Saved passwords can only be included in an encrypted backup.');
      return;
    }
    if (usePassphrase) {
      if (passphrase.length < 8) {
        setError('Use at least 8 characters for the backup passphrase.');
        return;
      }
      if (passphrase !== confirmation) {
        setError('The passphrase and its confirmation do not match.');
        return;
      }
    }

    setBusy(true);
    try {
      const result = await call(
        window.nexaleap.exportBackup({
          includeSecrets,
          usePassphrase,
          ...(usePassphrase ? { passphrase } : {})
        })
      );
      if (!result.canceled) {
        onExported(result);
        return;
      }
      setBusy(false);
    } catch (caught) {
      setError(messageFrom(caught, 'Could not export the configuration.'));
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Export configuration"
      subtitle="Create a portable .nxbox backup that can be imported on another PC."
      size="md"
      onClose={guardClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={guardClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={() => void tryExport()} disabled={busy}>
            {busy ? <LoaderCircle size={16} className="spin" /> : <FileArchive size={16} />}
            Export backup
          </button>
        </>
      }
    >
      <div className="export-form">
        {error ? (
          <div className="form-alert" role="alert">
            <CircleAlert size={18} />
            <span>{error}</span>
          </div>
        ) : null}

        <div className="export-intro">
          <div className="export-intro-icon">
            <FileArchive size={22} />
          </div>
          <div>
            <strong>Everything you need to move your computer list</strong>
            <p>Saved computers and preferences are included. Sign-in accounts and tokens are never exported.</p>
          </div>
        </div>

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={usePassphrase}
            disabled={includeSecrets}
            onChange={(event) => {
              const checked = event.target.checked;
              setUsePassphrase(checked);
              if (!checked) setIncludeSecrets(false);
            }}
          />
          <span>
            <strong>Encrypt this backup with a passphrase</strong>
            <small>Recommended. The file is protected with scrypt and AES-256-GCM.</small>
          </span>
        </label>

        {usePassphrase ? (
          <div className="passphrase-fields">
            <div className="field">
              <label htmlFor="export-passphrase">Backup passphrase</label>
              <input
                id="export-passphrase"
                className="input"
                type={showPassphrase ? 'text' : 'password'}
                value={passphrase}
                onChange={(event) => setPassphrase(event.target.value)}
                placeholder="At least 8 characters"
                autoComplete="new-password"
                data-autofocus
              />
            </div>
            <div className="field">
              <label htmlFor="export-passphrase-confirm">Confirm passphrase</label>
              <input
                id="export-passphrase-confirm"
                className="input"
                type={showPassphrase ? 'text' : 'password'}
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
                placeholder="Type it again"
                autoComplete="new-password"
              />
            </div>
            <label className="checkbox-row compact">
              <input type="checkbox" checked={showPassphrase} onChange={(event) => setShowPassphrase(event.target.checked)} />
              <span>Show passphrase</span>
            </label>
          </div>
        ) : null}

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={includeSecrets}
            disabled={savedPasswordCount === 0}
            onChange={(event) => {
              const checked = event.target.checked;
              setIncludeSecrets(checked);
              if (checked) setUsePassphrase(true);
            }}
          />
          <span>
            <strong>Include saved VNC passwords ({savedPasswordCount})</strong>
            <small>
              {savedPasswordCount === 0
                ? 'There are no saved passwords on this PC yet. You can add them later in a profile.'
                : 'Only available in an encrypted backup. Anyone with the file and passphrase can read these passwords.'}
            </small>
          </span>
        </label>

        {includeSecrets ? (
          <div className="notice warning">
            <KeyRound size={17} />
            <div>
              <strong>Treat this backup like a password vault</strong>
              <p>
                Keep the file and passphrase separate. RDP passwords are never stored by NexaLeap Box, and cloud sync
                never includes passwords.
              </p>
            </div>
          </div>
        ) : (
          <div className="notice">
            <ShieldCheck size={17} />
            <div>
              <strong>Passwords are left behind</strong>
              <p>
                This export includes profiles and preferences only. You will be asked for a password when connecting on
                the other PC unless you include saved VNC passwords above.
              </p>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
