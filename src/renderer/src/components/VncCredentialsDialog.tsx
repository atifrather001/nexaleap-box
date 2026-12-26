import { useState, type FormEvent } from 'react';
import { CircleAlert, Eye, EyeOff, LoaderCircle, ShieldCheck } from 'lucide-react';
import { messageFrom } from '../lib/api';
import { Modal } from './Modal';

export interface VncCredentialValues {
  username: string;
  password: string;
  remember: boolean;
}

export interface VncCredentialsDialogProps {
  profileName: string;
  initialUsername: string;
  mode: 'handshake' | 'retry';
  requiredTypes: string[];
  reason?: string;
  rememberAvailable: boolean;
  onCancel: () => void;
  onSubmit: (values: VncCredentialValues) => Promise<void>;
}

export function VncCredentialsDialog({
  profileName,
  initialUsername,
  mode,
  requiredTypes,
  reason,
  rememberAvailable,
  onCancel,
  onSubmit
}: VncCredentialsDialogProps): React.JSX.Element {
  const [username, setUsername] = useState(initialUsername);
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(rememberAvailable);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const usernameRequested = requiredTypes.includes('username');
  const title = mode === 'handshake' ? `Sign in to ${profileName}` : 'Use different credentials';
  const submitLabel = mode === 'handshake' ? 'Continue' : 'Reconnect';

  const guardClose = (): void => {
    if (!busy) onCancel();
  };

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (busy) return;
    setError('');
    if (usernameRequested && !username.trim()) {
      setError('Enter the username this computer asked for.');
      return;
    }
    if (!password) {
      setError('Enter the Screen Sharing password.');
      return;
    }
    setBusy(true);
    try {
      await onSubmit({ username: username.trim(), password, remember });
    } catch (caught) {
      setError(messageFrom(caught, 'Those credentials could not be used.'));
      setBusy(false);
    }
  };

  return (
    <Modal
      title={title}
      subtitle="Screen Sharing authentication"
      size="sm"
      onClose={guardClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={guardClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" form="vnc-credentials-form" className="btn btn-primary" disabled={busy}>
            {busy ? <LoaderCircle size={16} className="spin" /> : null}
            {busy ? 'Connecting…' : submitLabel}
          </button>
        </>
      }
    >
      <form id="vnc-credentials-form" className="credentials-form" onSubmit={(event) => void submit(event)} noValidate>
        {reason ? (
          <div className="form-alert" role="alert">
            <CircleAlert size={18} />
            <span>{reason}</span>
          </div>
        ) : null}

        <p className="credentials-intro">
          {mode === 'handshake'
            ? 'This computer asked for credentials before showing its screen. For macOS Screen Sharing, use your Mac account. If you enabled a VNC-only password, the username may stay blank.'
            : 'Enter the Mac username and password again. If you tick “Remember”, the saved credentials on this PC will be replaced.'}
        </p>

        <div className="field">
          <label htmlFor="vnc-credentials-username">
            Username {usernameRequested ? <span className="required-mark">required</span> : <span className="optional-mark">optional</span>}
          </label>
          <input
            id="vnc-credentials-username"
            className="input"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            placeholder={usernameRequested ? 'Your Mac username' : 'Not needed for a VNC-only password'}
            autoComplete="username"
            spellCheck={false}
            maxLength={128}
            data-autofocus={usernameRequested && !initialUsername ? '' : undefined}
          />
        </div>

        <div className="field">
          <label htmlFor="vnc-credentials-password">Password</label>
          <div className="input-with-action">
            <input
              id="vnc-credentials-password"
              className="input"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Screen Sharing password"
              autoComplete="current-password"
              maxLength={512}
              spellCheck={false}
              data-autofocus={usernameRequested && !initialUsername ? undefined : ''}
            />
            <button
              type="button"
              className="input-action"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              onClick={() => setShowPassword((visible) => !visible)}
            >
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
        </div>

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={remember}
            onChange={(event) => setRemember(event.target.checked)}
            disabled={!rememberAvailable}
          />
          <span>
            <strong>Remember on this computer</strong>
            <small>
              {rememberAvailable
                ? 'Store the username and password in Windows-protected storage on this PC.'
                : 'Secure storage is unavailable, so credentials cannot be remembered right now.'}
            </small>
          </span>
        </label>

        {error ? (
          <div className="form-alert" role="alert">
            <CircleAlert size={18} />
            <span>{error}</span>
          </div>
        ) : null}

        <div className="credentials-safe-note">
          <ShieldCheck size={15} />
          Credentials are sent only to the VNC server you chose. They are never sent to NexaSecure Cloud and AI.
        </div>
      </form>
    </Modal>
  );
}
