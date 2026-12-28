import { useState, type FormEvent } from 'react';
import {
  CircleAlert,
  CircleCheck,
  Eye,
  EyeOff,
  Laptop,
  LoaderCircle,
  Monitor,
  ShieldCheck,
  Wifi
} from 'lucide-react';
import type { ComputerProfile, ComputerProfileInput, Protocol, StateSnapshot, VncQuality, VncResolution } from '@shared/types';
import {
  OS_LABELS,
  VNC_QUALITY_LABELS,
  VNC_RESOLUTIONS,
  VNC_RESOLUTION_LABELS,
  VNC_QUALITIES,
  defaultPort,
  emptyProfileInput,
  validateProfileDraft
} from '@shared/profiles';
import { call, messageFrom } from '../lib/api';
import { Modal } from './Modal';
import { OsIcon } from './OsIcon';
import { Switch } from './Switch';

const OS_OPTIONS = ['macos', 'windows', 'linux'] as const;

function profileToDraft(profile: ComputerProfile): ComputerProfileInput {
  return {
    id: profile.id,
    name: profile.name,
    os: profile.os,
    protocol: profile.protocol,
    host: profile.host,
    port: profile.port,
    username: profile.username,
    domain: profile.domain,
    notes: profile.notes,
    vnc: { ...profile.vnc },
    rdp: { ...profile.rdp }
  };
}

export interface ProfileDialogProps {
  profile?: ComputerProfile;
  defaultProtocol: Protocol;
  defaultVncQuality: VncQuality;
  savedPasswordIds: string[];
  onClose: () => void;
  onSaved: (snapshot: StateSnapshot, mode: 'created' | 'updated', name: string) => void;
}

export function ProfileDialog({
  profile,
  defaultProtocol,
  defaultVncQuality,
  savedPasswordIds,
  onClose,
  onSaved
}: ProfileDialogProps): React.JSX.Element {
  const isEditing = Boolean(profile);
  const hasSavedPassword = Boolean(profile && savedPasswordIds.includes(profile.id));
  const [draft, setDraft] = useState<ComputerProfileInput>(() => {
    if (profile) return profileToDraft(profile);
    return {
      ...emptyProfileInput(defaultProtocol, defaultVncQuality),
      os: defaultProtocol === 'rdp' ? 'windows' : 'macos'
    };
  });
  const [portTouched, setPortTouched] = useState(Boolean(profile));
  const [removeSavedPassword, setRemoveSavedPassword] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [testState, setTestState] = useState<{ status: 'idle' | 'testing' | 'ok' | 'fail'; message: string }>({
    status: 'idle',
    message: ''
  });

  const isVnc = draft.protocol === 'vnc';

  const updateDraft = <K extends keyof ComputerProfileInput>(key: K, value: ComputerProfileInput[K]): void => {
    setDraft((previous) => ({ ...previous, [key]: value }));
  };

  const updateVnc = (patch: Partial<ComputerProfileInput['vnc']>): void => {
    setDraft((previous) => ({ ...previous, vnc: { ...previous.vnc, ...patch } }));
  };

  const updateRdp = (patch: Partial<ComputerProfileInput['rdp']>): void => {
    setDraft((previous) => ({ ...previous, rdp: { ...previous.rdp, ...patch } }));
  };

  const changeProtocol = (protocol: Protocol): void => {
    setDraft((previous) => {
      let port = previous.port;
      if (!portTouched || previous.port === defaultPort(previous.protocol) || previous.port === 0) {
        port = defaultPort(protocol);
      }
      return {
        ...previous,
        protocol,
        port,
        ...(protocol === 'rdp' ? { password: '' } : {})
      };
    });
    if (protocol === 'rdp') {
      setRemoveSavedPassword(false);
      setShowPassword(false);
    }
    setTestState({ status: 'idle', message: '' });
  };

  const guardClose = (): void => {
    if (!saving) onClose();
  };

  const handleTest = async (): Promise<void> => {
    setTestState({ status: 'testing', message: '' });
    try {
      const result = await call(window.nexaleap.testConnection({ host: draft.host, port: Number(draft.port) }));
      setTestState({
        status: result.reachable ? 'ok' : 'fail',
        message: result.message
      });
    } catch (error) {
      setTestState({ status: 'fail', message: messageFrom(error) });
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (saving) return;
    setFormError('');

    const input: ComputerProfileInput = {
      ...draft,
      ...(profile ? { id: profile.id } : {}),
      ...(isVnc && removeSavedPassword ? { removeSavedPassword: true } : {}),
      ...(draft.password ? { password: draft.password } : {})
    };
    const errors = validateProfileDraft(input);
    if (errors.length > 0) {
      setFormError(errors.join(' '));
      return;
    }
    if (isVnc && removeSavedPassword && draft.password) {
      setFormError('Leave the password field blank when removing the saved password.');
      return;
    }
    if (input.protocol === 'rdp' && input.password) {
      setFormError('Leave the password field empty for RDP. Windows Remote Desktop will ask for it securely.');
      return;
    }

    setSaving(true);
    try {
      const result = await call(window.nexaleap.saveProfile(input));
      onSaved(result.snapshot, isEditing ? 'updated' : 'created', input.name.trim());
    } catch (error) {
      setFormError(messageFrom(error, 'Could not save this computer.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={isEditing ? 'Edit computer' : 'Add a computer'}
      subtitle={
        isEditing
          ? 'Update the connection details for this saved computer.'
          : 'Save the details once and connect whenever you need.'
      }
      size="lg"
      onClose={guardClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={guardClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" form="profile-form" className="btn btn-primary" disabled={saving}>
            {saving ? <LoaderCircle size={17} className="spin" /> : <CircleCheck size={17} />}
            {isEditing ? 'Save changes' : 'Save computer'}
          </button>
        </>
      }
    >
      <form id="profile-form" className="profile-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
        {formError ? (
          <div className="form-alert" role="alert">
            <CircleAlert size={18} />
            <span>{formError}</span>
          </div>
        ) : null}

        <section className="form-section">
          <div className="form-section-heading">
            <span className="section-kicker">01</span>
            <div>
              <h3>Computer</h3>
              <p>Give it a name and choose the operating system.</p>
            </div>
          </div>

          <div className="field">
            <label htmlFor="profile-name">Name</label>
            <input
              id="profile-name"
              data-autofocus
              className="input"
              value={draft.name}
              onChange={(event) => updateDraft('name', event.target.value)}
              placeholder="e.g. Studio Mac mini"
              maxLength={80}
              autoComplete="off"
            />
          </div>

          <div className="field">
            <span className="field-label">Operating system</span>
            <div className="segmented os-segmented" role="group" aria-label="Operating system">
              {OS_OPTIONS.map((os) => (
                <button
                  key={os}
                  type="button"
                  className={`segment ${draft.os === os ? 'is-active' : ''}`}
                  aria-pressed={draft.os === os}
                  onClick={() => updateDraft('os', os)}
                >
                  <OsIcon os={os} size={16} />
                  {OS_LABELS[os]}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="form-section">
          <div className="form-section-heading">
            <span className="section-kicker">02</span>
            <div>
              <h3>Connection method</h3>
              <p>Choose how NexaLeap Box should reach this computer.</p>
            </div>
          </div>

          <div className="choice-grid" role="group" aria-label="Connection protocol">
            <button
              type="button"
              className={`choice-card ${draft.protocol === 'vnc' ? 'is-active' : ''}`}
              aria-pressed={draft.protocol === 'vnc'}
              onClick={() => changeProtocol('vnc')}
            >
              <span className="choice-icon">
                <Laptop size={21} />
              </span>
              <span className="choice-copy">
                <strong>VNC / Screen Sharing</strong>
                <span>Embedded client for macOS Screen Sharing and most VNC servers. Recommended for Macs.</span>
              </span>
              <span className="choice-radio" aria-hidden="true" />
            </button>
            <button
              type="button"
              className={`choice-card ${draft.protocol === 'rdp' ? 'is-active' : ''}`}
              aria-pressed={draft.protocol === 'rdp'}
              onClick={() => changeProtocol('rdp')}
            >
              <span className="choice-icon">
                <Monitor size={21} />
              </span>
              <span className="choice-copy">
                <strong>RDP</strong>
                <span>Opens the built-in Windows Remote Desktop client. A Mac needs a third-party RDP server.</span>
              </span>
              <span className="choice-radio" aria-hidden="true" />
            </button>
          </div>
        </section>

        <section className="form-section">
          <div className="form-section-heading">
            <span className="section-kicker">03</span>
            <div>
              <h3>Address and credentials</h3>
              <p>The host can be a local name, IP address or Tailscale address.</p>
            </div>
          </div>

          <div className="host-port-row">
            <div className="field host-field">
              <label htmlFor="profile-host">Hostname or IP address</label>
              <input
                id="profile-host"
                className="input"
                value={draft.host}
                onChange={(event) => {
                  updateDraft('host', event.target.value);
                  setTestState({ status: 'idle', message: '' });
                }}
                placeholder="mac-mini.local"
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                autoComplete="off"
              />
            </div>
            <div className="field port-field">
              <label htmlFor="profile-port">Port</label>
              <input
                id="profile-port"
                className="input"
                inputMode="numeric"
                value={draft.port || ''}
                onChange={(event) => {
                  setPortTouched(true);
                  const next = Number.parseInt(event.target.value.replace(/[^0-9]/g, ''), 10);
                  updateDraft('port', Number.isFinite(next) ? next : 0);
                  setTestState({ status: 'idle', message: '' });
                }}
                placeholder={draft.protocol === 'rdp' ? '3389' : '5900'}
              />
            </div>
            <button
              type="button"
              className="btn btn-secondary test-button"
              onClick={() => void handleTest()}
              disabled={testState.status === 'testing' || !draft.host || !draft.port}
            >
              {testState.status === 'testing' ? <LoaderCircle size={16} className="spin" /> : <Wifi size={16} />}
              Test
            </button>
          </div>

          {testState.status === 'ok' ? (
            <div className="test-result is-success" role="status">
              <CircleCheck size={16} />
              <span>{testState.message}</span>
            </div>
          ) : null}
          {testState.status === 'fail' ? (
            <div className="test-result is-failure" role="status">
              <CircleAlert size={16} />
              <span>{testState.message}</span>
            </div>
          ) : null}

          <div className="field-row two">
            <div className="field">
              <label htmlFor="profile-username">{draft.protocol === 'rdp' ? 'Windows username' : 'Username'}</label>
              <input
                id="profile-username"
                className="input"
                value={draft.username}
                onChange={(event) => updateDraft('username', event.target.value)}
                placeholder={draft.protocol === 'rdp' ? 'Optional' : draft.os === 'macos' ? 'Your Mac username' : 'Optional'}
                maxLength={128}
                autoComplete="off"
                spellCheck={false}
              />
              <div className="hint">
                {draft.protocol === 'rdp'
                  ? 'Optional. Leave blank and Windows Remote Desktop will ask.'
                  : 'macOS Screen Sharing usually asks for this with your Mac password. It is optional for VNC-only passwords.'}
              </div>
            </div>

            {isVnc ? (
              <div className="field">
                <label htmlFor="profile-password">Password</label>
                <div className="input-with-action">
                  <input
                    id="profile-password"
                    className="input"
                    type={showPassword ? 'text' : 'password'}
                    value={draft.password ?? ''}
                    onChange={(event) => {
                      const value = event.target.value;
                      setDraft((previous) => ({ ...previous, password: value }));
                      if (value) setRemoveSavedPassword(false);
                    }}
                    placeholder={hasSavedPassword && !removeSavedPassword ? 'Saved — leave blank to keep' : 'Optional'}
                    maxLength={512}
                    autoComplete="new-password"
                    spellCheck={false}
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
                <div className="hint">
                  {hasSavedPassword
                    ? 'A password is saved securely on this PC. Leave it blank to keep it, type a new one to replace it, or remove it below.'
                    : 'Optional. Leave blank to be asked when you connect. Passwords entered here are kept in Windows-protected storage on this PC.'}
                </div>
                {hasSavedPassword ? (
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={removeSavedPassword}
                      onChange={(event) => {
                        setRemoveSavedPassword(event.target.checked);
                        if (event.target.checked) setDraft((previous) => ({ ...previous, password: '' }));
                      }}
                      disabled={draft.protocol === 'rdp'}
                    />
                    <span>Remove saved password</span>
                  </label>
                ) : null}
              </div>
            ) : (
              <div className="field">
                <label htmlFor="profile-domain">Domain (optional)</label>
                <input
                  id="profile-domain"
                  className="input"
                  value={draft.domain}
                  onChange={(event) => updateDraft('domain', event.target.value)}
                  placeholder="e.g. WORKGROUP"
                  maxLength={128}
                  autoComplete="off"
                  spellCheck={false}
                />
                <div className="hint">NexaLeap Box never stores RDP passwords. Windows Remote Desktop asks for them directly.</div>
              </div>
            )}
          </div>
        </section>

        {isVnc ? (
          <section className="form-section">
            <div className="form-section-heading">
              <span className="section-kicker">04</span>
              <div>
                <h3>Screen Sharing options</h3>
                <p>Fine-tune picture quality and how the remote desktop behaves.</p>
              </div>
            </div>

            <div className="field-row two">
              <div className="field">
                <label htmlFor="profile-quality">Picture quality</label>
                <select
                  id="profile-quality"
                  className="select"
                  value={draft.vnc.quality}
                  onChange={(event) => updateVnc({ quality: event.target.value as VncQuality })}
                >
                  {VNC_QUALITIES.map((quality) => (
                    <option key={quality} value={quality}>
                      {VNC_QUALITY_LABELS[quality]}
                    </option>
                  ))}
                </select>
                <div className="hint">Choose Fastest on a slow link or for video. On a Mac it uses fewer colours to send less data.</div>
              </div>
              {draft.os === 'macos' ? (
                <div className="field">
                  <label htmlFor="profile-resolution">Resolution in NexaLeap</label>
                  <select
                    id="profile-resolution"
                    className="select"
                    value={draft.vnc.resolution}
                    onChange={(event) => updateVnc({ resolution: event.target.value as VncResolution })}
                  >
                    {VNC_RESOLUTIONS.map((resolution) => (
                      <option key={resolution} value={resolution}>
                        {VNC_RESOLUTION_LABELS[resolution]}
                      </option>
                    ))}
                  </select>
                  <div className="hint">Lower is faster. The Mac&rsquo;s own screen keeps its resolution.</div>
                </div>
              ) : null}
              <div className="field">
                <span className="field-label">Defaults</span>
                <div className="static-summary">
                  <span>Port {draft.port || 5900}</span>
                  <span>{draft.os === 'macos' ? 'macOS Screen Sharing' : OS_LABELS[draft.os]}</span>
                </div>
              </div>
            </div>

            <div className="toggle-list">
              <div className="toggle-row">
                <div>
                  <strong>Share an existing session</strong>
                  <span>Keep other people connected instead of taking over the screen.</span>
                </div>
                <Switch
                  checked={draft.vnc.shared}
                  onChange={(shared) => updateVnc({ shared })}
                  label="Share an existing session"
                />
              </div>
              <div className="toggle-row">
                <div>
                  <strong>View only</strong>
                  <span>Watch the remote screen without sending keyboard or mouse input.</span>
                </div>
                <Switch
                  checked={draft.vnc.viewOnly}
                  onChange={(viewOnly) => updateVnc({ viewOnly })}
                  label="View only"
                />
              </div>
            </div>

            <div className="notice">
              <ShieldCheck size={17} />
              <div>
                <strong>On your Mac</strong>
                <p>
                  Open System Settings → General → Sharing → Screen Sharing and turn it on. Enable &ldquo;VNC viewers
                  may control screen with password&rdquo; for a VNC-only password, or use your Mac account. VNC traffic
                  is not encrypted by itself; use Tailscale, a VPN or an SSH tunnel on untrusted networks.
                </p>
              </div>
            </div>
          </section>
        ) : (
          <section className="form-section">
            <div className="form-section-heading">
              <span className="section-kicker">04</span>
              <div>
                <h3>Remote Desktop options</h3>
                <p>These settings are written to a temporary .rdp file for Windows.</p>
              </div>
            </div>

            <div className="notice">
              <ShieldCheck size={17} />
              <div>
                <strong>How RDP works here</strong>
                <p>
                  NexaLeap Box opens Microsoft Remote Desktop (mstsc.exe) for this turned-on PC. Your password is
                  requested by Windows, not stored by NexaLeap Box. macOS has no built-in RDP server — use VNC for Macs.
                </p>
              </div>
            </div>

            <div className="toggle-list">
              <div className="toggle-row">
                <div>
                  <strong>Open full screen</strong>
                  <span>Start the Remote Desktop session using the whole screen.</span>
                </div>
                <Switch
                  checked={draft.rdp.fullScreen}
                  onChange={(fullScreen) => updateRdp({ fullScreen })}
                  label="Open full screen"
                />
              </div>
              <div className="toggle-row">
                <div>
                  <strong>Use all monitors</strong>
                  <span>Span the remote session across every display, if supported by Windows.</span>
                </div>
                <Switch
                  checked={draft.rdp.allMonitors}
                  onChange={(allMonitors) => updateRdp({ allMonitors })}
                  label="Use all monitors"
                />
              </div>
              <div className="toggle-row">
                <div>
                  <strong>Share clipboard</strong>
                  <span>Allow copy and paste between this PC and the remote Windows desktop.</span>
                </div>
                <Switch
                  checked={draft.rdp.clipboard}
                  onChange={(clipboard) => updateRdp({ clipboard })}
                  label="Share clipboard"
                />
              </div>
              <div className="toggle-row">
                <div>
                  <strong>Play remote audio</strong>
                  <span>Bring the remote computer&apos;s sound to this PC.</span>
                </div>
                <Switch
                  checked={draft.rdp.audio}
                  onChange={(audio) => updateRdp({ audio })}
                  label="Play remote audio"
                />
              </div>
            </div>
          </section>
        )}

        <section className="form-section">
          <div className="form-section-heading">
            <span className="section-kicker">05</span>
            <div>
              <h3>Notes</h3>
              <p>Optional context that stays in your local configuration.</p>
            </div>
          </div>
          <div className="field">
            <label htmlFor="profile-notes">Notes (optional)</label>
            <textarea
              id="profile-notes"
              className="textarea"
              value={draft.notes}
              onChange={(event) => updateDraft('notes', event.target.value)}
              placeholder="For example: office Mac mini on Tailscale, or the Windows workstation for accounts."
              maxLength={2000}
              rows={3}
            />
          </div>
        </section>
      </form>
    </Modal>
  );
}
