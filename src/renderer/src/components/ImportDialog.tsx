import { useEffect, useState } from 'react';
import { CircleAlert, FileArchive, KeyRound, LoaderCircle, LockKeyhole } from 'lucide-react';
import type { BackupSummary, ImportMode, ImportResult, ImportSelection, StateSnapshot } from '@shared/types';
import { call, DesktopError, messageFrom } from '../lib/api';
import { formatDateTime, pluralize } from '../lib/format';
import { Modal } from './Modal';

export interface ImportDialogProps {
  selection: ImportSelection;
  onClose: () => void;
  onApplied: (snapshot: StateSnapshot, result: ImportResult) => void;
}

export function ImportDialog({ selection, onClose, onApplied }: ImportDialogProps): React.JSX.Element {
  const [summary, setSummary] = useState<BackupSummary | null>(null);
  const [passphrase, setPassphrase] = useState('');
  const [mode, setMode] = useState<ImportMode>('merge');
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(!selection.encrypted);
  const [error, setError] = useState('');

  useEffect(() => {
    if (selection.encrypted) return;
    let active = true;
    setChecking(true);
    call(window.nexaleap.inspectImport(selection.token))
      .then((result) => {
        if (active) setSummary(result);
      })
      .catch((caught) => {
        if (active) setError(messageFrom(caught, 'This backup could not be read.'));
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [selection.encrypted, selection.token]);

  const guardClose = (): void => {
    if (!busy) onClose();
  };

  const unlock = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await call(window.nexaleap.inspectImport(selection.token, passphrase));
      setSummary(result);
    } catch (caught) {
      setError(
        caught instanceof DesktopError && caught.code === 'BACKUP_FAILED'
          ? 'That passphrase is incorrect, or the backup is damaged.'
          : messageFrom(caught, 'Could not unlock this backup.')
      );
    } finally {
      setBusy(false);
    }
  };

  const apply = async (): Promise<void> => {
    if (busy || !summary) return;
    setBusy(true);
    setError('');
    try {
      const result = await call(window.nexaleap.applyImport(selection.token, mode));
      onApplied(result.snapshot, result);
      return;
    } catch (caught) {
      setError(messageFrom(caught, 'Could not import this backup.'));
    }
    setBusy(false);
  };

  const footer = summary ? (
    <>
      <button type="button" className="btn btn-ghost" onClick={guardClose} disabled={busy}>
        Cancel
      </button>
      <button type="button" className="btn btn-primary" onClick={() => void apply()} disabled={busy}>
        {busy ? <LoaderCircle size={16} className="spin" /> : <FileArchive size={16} />}
        {busy ? 'Importing…' : summary.profileCount === 0 ? 'Import preferences' : `Import ${pluralize(summary.profileCount, 'computer')}`}
      </button>
    </>
  ) : (
    <>
      <button type="button" className="btn btn-ghost" onClick={guardClose} disabled={busy || checking}>
        Cancel
      </button>
      {selection.encrypted ? (
        <button type="button" className="btn btn-primary" onClick={() => void unlock()} disabled={busy || !passphrase}>
          {busy ? <LoaderCircle size={16} className="spin" /> : <LockKeyhole size={16} />}
          Unlock backup
        </button>
      ) : (
        <span className="import-checking">
          <LoaderCircle size={16} className="spin" /> Checking backup…
        </span>
      )}
    </>
  );

  return (
    <Modal
      title="Import configuration"
      subtitle="Bring your saved computers and preferences to this PC."
      size="lg"
      onClose={guardClose}
      footer={footer}
    >
      <div className="import-body">
        {error ? (
          <div className="form-alert" role="alert">
            <CircleAlert size={18} />
            <span>{error}</span>
          </div>
        ) : null}

        {!summary ? (
          <div className="import-unlock">
            <div className="import-lock-icon">
              <LockKeyhole size={28} />
            </div>
            <h3>{selection.fileName}</h3>
            {selection.encrypted ? (
              <>
                <p>
                  This backup is encrypted. Enter the passphrase that was used when it was exported. The passphrase is
                  never stored in the file.
                </p>
                <div className="field import-passphrase-field">
                  <label htmlFor="import-passphrase">Backup passphrase</label>
                  <input
                    id="import-passphrase"
                    data-autofocus
                    className="input"
                    type="password"
                    value={passphrase}
                    onChange={(event) => setPassphrase(event.target.value)}
                    placeholder="Enter backup passphrase"
                    autoComplete="off"
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        void unlock();
                      }
                    }}
                  />
                </div>
              </>
            ) : (
              <p>{checking ? 'Checking this backup…' : 'This backup is not encrypted.'}</p>
            )}
          </div>
        ) : (
          <>
            <div className="import-file-card">
              <div className="export-intro-icon">
                <FileArchive size={22} />
              </div>
              <div className="import-file-copy">
                <strong>{summary.fileName}</strong>
                <span>
                  Exported {formatDateTime(summary.exportedAt)} · NexaLeap Box {summary.appVersion}
                </span>
                <div className="badge-row">
                  <span className={`status-badge ${summary.encrypted ? 'is-encrypted' : ''}`}>
                    {summary.encrypted ? <LockKeyhole size={12} /> : null}
                    {summary.encrypted ? 'Encrypted' : 'Not encrypted'}
                  </span>
                  {summary.includesSecrets ? (
                    <span className="status-badge is-secret">
                      <KeyRound size={12} /> Saved passwords included
                    </span>
                  ) : (
                    <span className="status-badge">No passwords</span>
                  )}
                </div>
              </div>
            </div>

            <div className="import-summary-section">
              <div className="section-heading-row">
                <h3>Computers in this backup</h3>
                <span>{summary.profileCount === 0 ? 'None' : pluralize(summary.profileCount, 'computer')}</span>
              </div>
              {summary.profiles.length > 0 ? (
                <div className="import-profile-list">
                  {summary.profiles.map((profile, index) => (
                    <div className="import-profile-row" key={`${profile.name}-${profile.host}-${index}`}>
                      <div>
                        <strong>{profile.name}</strong>
                        <span>
                          {profile.host}:{profile.port}
                        </span>
                      </div>
                      <div className="import-profile-tags">
                        {profile.hasSecret ? (
                          <span className="status-badge is-secret">
                            <KeyRound size={11} /> Password
                          </span>
                        ) : null}
                        <span className="status-badge">{profile.protocol === 'vnc' ? 'VNC' : 'RDP'}</span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="muted-text">This backup contains preferences only.</p>
              )}
            </div>

            <div className="import-summary-section">
              <div className="section-heading-row">
                <h3>How should it be imported?</h3>
              </div>
              <div className="radio-card-list">
                <label className={`radio-card ${mode === 'merge' ? 'is-active' : ''}`}>
                  <input
                    type="radio"
                    name="import-mode"
                    value="merge"
                    checked={mode === 'merge'}
                    onChange={() => setMode('merge')}
                  />
                  <span className="radio-mark" aria-hidden="true" />
                  <span>
                    <strong>Merge with this PC (recommended)</strong>
                    <small>
                      Update computers with matching IDs, add the rest, and keep computers that are only on this PC.
                      Preferences from the backup are applied. Passwords saved here are kept unless the backup supplies
                      a new one.
                    </small>
                  </span>
                </label>
                <label className={`radio-card ${mode === 'replace' ? 'is-active' : ''}`}>
                  <input
                    type="radio"
                    name="import-mode"
                    value="replace"
                    checked={mode === 'replace'}
                    onChange={() => setMode('replace')}
                  />
                  <span className="radio-mark" aria-hidden="true" />
                  <span>
                    <strong>Replace everything on this PC</strong>
                    <small>
                      Remove all saved computers and preferences here, then restore the backup exactly as it was
                      exported. Saved passwords in this vault are replaced by the backup&apos;s passwords
                      {summary.includesSecrets ? '' : ' (none in this backup)'}.
                    </small>
                  </span>
                </label>
              </div>
            </div>

            <div className="notice">
              <LockKeyhole size={17} />
              <div>
                <strong>The backup stays local</strong>
                <p>
                  NexaLeap Box reads the file you selected and applies it directly. Nothing from an import is uploaded
                  anywhere. RDP passwords are not part of any backup.
                </p>
              </div>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
