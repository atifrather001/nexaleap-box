import { Cable, Monitor, Laptop, ShieldCheck } from 'lucide-react';
import type { AppSettings, PointerSize, Protocol, ScrollSpeed, VncQuality } from '@shared/types';
import { VNC_QUALITIES, VNC_QUALITY_LABELS } from '@shared/profiles';
import { POINTER_SIZE_LABELS, SCROLL_SPEED_LABELS } from '@shared/settings';
import { Switch } from './Switch';

export interface ConnectionSettingsProps {
  settings: AppSettings;
  profileCount: number;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<boolean>;
}

export function ConnectionSettings({ settings, profileCount, onUpdateSettings }: ConnectionSettingsProps): React.JSX.Element {
  return (
    <div className="settings-tab-content">
      <section className="panel">
        <div className="panel-heading">
          <span className="panel-icon">
            <Cable size={19} />
          </span>
          <div>
            <h2>Connection defaults</h2>
            <p>Applied when you add a new computer or open a session. Changes save immediately.</p>
          </div>
        </div>

        <div className="settings-two-col">
          <div className="field">
            <label htmlFor="default-protocol">Default connection type</label>
            <select
              id="default-protocol"
              className="select"
              value={settings.defaultProtocol}
              onChange={(event) => void onUpdateSettings({ defaultProtocol: event.target.value as Protocol })}
            >
              <option value="vnc">VNC / Screen Sharing (recommended for Mac)</option>
              <option value="rdp">RDP (opens Windows Remote Desktop)</option>
            </select>
            <div className="hint">The Add computer form starts with this protocol selected. You can change it per computer.</div>
          </div>
          <div className="field">
            <label htmlFor="default-vnc-quality">Default VNC picture quality</label>
            <select
              id="default-vnc-quality"
              className="select"
              value={settings.defaultVncQuality}
              onChange={(event) => void onUpdateSettings({ defaultVncQuality: event.target.value as VncQuality })}
            >
              {VNC_QUALITIES.map((quality) => (
                <option key={quality} value={quality}>
                  {VNC_QUALITY_LABELS[quality]}
                </option>
              ))}
            </select>
            <div className="hint">New VNC profiles start with this quality. Each saved computer can override it.</div>
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <span className="panel-icon">
            <Laptop size={19} />
          </span>
          <div>
            <h2>Session behaviour</h2>
            <p>Small choices that make remote sessions feel right on this PC.</p>
          </div>
        </div>
        <div className="settings-two-col">
          <div className="field">
            <label htmlFor="mac-scroll-speed">Scrolling speed on Macs</label>
            <select
              id="mac-scroll-speed"
              className="select"
              value={settings.macScrollSpeed}
              onChange={(event) => void onUpdateSettings({ macScrollSpeed: event.target.value as ScrollSpeed })}
            >
              {Object.entries(SCROLL_SPEED_LABELS).map(([speed, label]) => (
                <option key={speed} value={speed}>
                  {label}
                </option>
              ))}
            </select>
            <div className="hint">How far your mouse wheel or touchpad moves a window on the Mac.</div>
          </div>
          <div className="field">
            <label htmlFor="mac-pointer-size">Pointer size on Macs</label>
            <select
              id="mac-pointer-size"
              className="select"
              value={settings.macPointerSize}
              onChange={(event) => void onUpdateSettings({ macPointerSize: event.target.value as PointerSize })}
            >
              {Object.entries(POINTER_SIZE_LABELS).map(([size, label]) => (
                <option key={size} value={size}>
                  {label}
                </option>
              ))}
            </select>
            <div className="hint">How large the arrow and other pointers are drawn while you control a Mac.</div>
          </div>
        </div>
        <div className="toggle-list">
          <div className="toggle-row">
            <div>
              <strong>Fit the remote screen to the window</strong>
              <span>Scale the remote desktop down to fit when it is larger than the session area. Turn off to pan at 1:1.</span>
            </div>
            <Switch
              checked={settings.fitRemoteToWindow}
              onChange={(fitRemoteToWindow) => void onUpdateSettings({ fitRemoteToWindow })}
              label="Fit the remote screen to the window"
            />
          </div>
          <div className="toggle-row">
            <div>
              <strong>Synchronise the clipboard</strong>
              <span>Text you copy in Windows is sent to the Mac you are controlling, and Ctrl+V pastes it there. Text that the remote computer shares is copied to Windows.</span>
            </div>
            <Switch
              checked={settings.clipboardSync}
              onChange={(clipboardSync) => void onUpdateSettings({ clipboardSync })}
              label="Synchronise the clipboard"
            />
          </div>
          <div className="toggle-row">
            <div>
              <strong>Confirm before deleting a computer</strong>
              <span>Ask first before a saved profile and its password are removed from this PC.</span>
            </div>
            <Switch
              checked={settings.confirmBeforeDelete}
              onChange={(confirmBeforeDelete) => void onUpdateSettings({ confirmBeforeDelete })}
              label="Confirm before deleting a computer"
            />
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <span className="panel-icon">
            <Monitor size={19} />
          </span>
          <div>
            <h2>Connection engines</h2>
            <p>NexaLeap Box uses open protocols and the tools Windows already provides.</p>
          </div>
        </div>
        <div className="engine-list">
          <div className="engine-row">
            <div className="engine-mark">
              <Laptop size={18} />
            </div>
            <div>
              <strong>VNC / Screen Sharing</strong>
              <p>Embedded noVNC 1.7 client with support for standard VNC authentication and Apple Remote Desktop (ARD) authentication, used by macOS Screen Sharing. The VNC session is bridged only over loopback inside this PC.</p>
            </div>
            <span className="engine-badge">Built in</span>
          </div>
          <div className="engine-row">
            <div className="engine-mark">
              <Monitor size={18} />
            </div>
            <div>
              <strong>RDP</strong>
              <p>NexaLeap Box writes a temporary .rdp file and launches Windows Remote Desktop (mstsc.exe). Passwords are entered in Windows, never stored by the app.</p>
            </div>
            <span className="engine-badge">Windows tool</span>
          </div>
        </div>
        <div className="notice">
          <ShieldCheck size={17} />
          <div>
            <strong>{profileCount === 0 ? 'No computers saved yet' : `${profileCount} saved computer${profileCount === 1 ? '' : 's'}`}</strong>
            <p>
              VNC encrypts authentication for some methods but the screen stream itself is not encrypted. Use Tailscale, a
              VPN or an SSH tunnel when connecting across an untrusted network. RDP encryption is negotiated by Windows.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
