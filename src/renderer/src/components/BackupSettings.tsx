import { Cloud, FileArchive, FolderOpen, KeyRound, ShieldCheck } from 'lucide-react';
import type { BootstrapData } from '@shared/types';
import { getTheme } from '@shared/themes';
import { pluralize } from '../lib/format';

export interface BackupSettingsProps {
  bootstrap: BootstrapData;
  onExport: () => void;
  onImport: () => void;
  onOpenAccount: () => void;
}

export function BackupSettings({ bootstrap, onExport, onImport, onOpenAccount }: BackupSettingsProps): React.JSX.Element {
  const profileCount = bootstrap.state.profiles.length;
  const passwordCount = bootstrap.savedPasswordIds.length;
  const theme = getTheme(bootstrap.state.settings.theme);

  return (
    <div className="settings-tab-content">
      <section className="panel">
        <div className="panel-heading">
          <span className="panel-icon">
            <FileArchive size={19} />
          </span>
          <div>
            <h2>Portable configuration</h2>
            <p>Move your computer list and preferences to another PC with a single file.</p>
          </div>
        </div>
        <p className="panel-text">
          An exported <code>.nxbox</code> file can be imported on any PC running NexaLeap Box. Encrypted backups protect
          their contents with your passphrase, so the same file is safe to keep in a password manager or on a private
          drive.
        </p>
        <div className="backup-stats">
          <span>
            <strong>{profileCount}</strong> saved computer{profileCount === 1 ? '' : 's'}
          </span>
          <span>
            <strong>{passwordCount}</strong> saved password{passwordCount === 1 ? '' : 's'}
          </span>
          <span>
            <strong>{theme.name}</strong> theme
          </span>
        </div>
        <div className="button-row backup-actions">
          <button type="button" className="btn btn-primary" onClick={onExport}>
            <FileArchive size={17} />
            Export configuration
          </button>
          <button type="button" className="btn btn-secondary" onClick={onImport}>
            <FolderOpen size={17} />
            Import configuration
          </button>
          <span className="button-row-spacer" />
          <button type="button" className="btn btn-ghost" onClick={onOpenAccount}>
            <Cloud size={16} />
            Cloud sync options
          </button>
        </div>
      </section>

      <div className="settings-two-col">
        <section className="panel">
          <div className="panel-heading compact">
            <span className="panel-icon">
              <ShieldCheck size={18} />
            </span>
            <div>
              <h2>What is included</h2>
              <p>Everything needed to rebuild this computer list.</p>
            </div>
          </div>
          <ul className="check-list">
            <li>Saved computer profiles: names, hosts, ports, usernames and options.</li>
            <li>Preferences: colour theme, connection defaults, clipboard and delete confirmations.</li>
            <li>Your OAuth app IDs and Microsoft tenant, if configured.</li>
            <li>
              Optional: saved VNC passwords, but <strong>only</strong> in a backup encrypted with a passphrase.
            </li>
          </ul>
        </section>

        <section className="panel">
          <div className="panel-heading compact">
            <span className="panel-icon">
              <KeyRound size={18} />
            </span>
            <div>
              <h2>What is never included</h2>
              <p>Keep these out of every backup on purpose.</p>
            </div>
          </div>
          <ul className="check-list">
            <li>Google and Microsoft access or refresh tokens.</li>
            <li>RDP passwords — Windows Remote Desktop asks for them directly.</li>
            <li>Any remote screen content, clipboard history or session data.</li>
            <li>Any telemetry or usage information. NexaLeap Box has no analytics.</li>
          </ul>
        </section>
      </div>

      <section className="panel cloud-hint-panel">
        <div className="panel-heading compact">
          <span className="panel-icon">
            <Cloud size={18} />
          </span>
          <div>
            <h2>Using more than one PC?</h2>
            <p>Cloud sync keeps the list current without carrying a file around.</p>
          </div>
        </div>
        <p className="panel-text">
          Sign in with Google or Microsoft and use <strong>Back up now</strong> in Account &amp; sync. Cloud backups
          store profiles and preferences only, and every restored profile still connects directly to its computer.
        </p>
        <div className="backup-footnote">
          {bootstrap.account
            ? `Signed in with ${bootstrap.account.provider === 'google' ? 'Google' : 'Microsoft'}${bootstrap.account.email ? ` as ${bootstrap.account.email}` : ''}.`
            : 'You are not signed in. Sign-in is optional.'}{' '}
          <span>{pluralize(bootstrap.savedPasswordIds.length, 'password')} remain local to this PC.</span>
        </div>
      </section>

      <div className="notice">
        <ShieldCheck size={17} />
        <div>
          <strong>Keep the passphrase separate from the backup</strong>
          <p>
            An encrypted backup without its passphrase cannot be recovered by NexaSecure Cloud and AI or by anyone else.
            Store the passphrase in a password manager you trust.
          </p>
        </div>
      </div>
    </div>
  );
}
