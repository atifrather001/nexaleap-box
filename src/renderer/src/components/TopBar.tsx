import { FolderOpen, Info, Plus, Settings as SettingsIcon, UserRound } from 'lucide-react';
import type { AccountInfo } from '@shared/types';
import { initials } from '../lib/format';
import { Logo } from './Logo';

export interface TopBarProps {
  account: AccountInfo | null;
  settingsOpen: boolean;
  onHome: () => void;
  onOpenSettings: () => void;
  onAccount: () => void;
  onAdd: () => void;
  onImport: () => void;
  onAbout: () => void;
}

export function TopBar({
  account,
  settingsOpen,
  onHome,
  onOpenSettings,
  onAccount,
  onAdd,
  onImport,
  onAbout
}: TopBarProps): React.JSX.Element {
  return (
    <header className="top-bar">
      <div className="top-bar-left">
        <button
          type="button"
          className={`icon-button gear-button ${settingsOpen ? 'is-active' : ''}`}
          aria-label="Settings"
          aria-pressed={settingsOpen}
          title="Settings (the gear at the top left)"
          onClick={onOpenSettings}
        >
          <SettingsIcon size={19} />
        </button>
        <button type="button" className="brand" onClick={onHome} title="NexaLeap Box home">
          <Logo size={38} decorative />
          <span className="brand-text">
            <strong>NexaLeap Box</strong>
            <span>by NexaSecure Cloud and AI</span>
          </span>
        </button>
      </div>

      <div className="top-bar-actions">
        <button type="button" className="btn btn-ghost btn-sm top-bar-import" onClick={onImport} title="Import a saved configuration">
          <FolderOpen size={16} />
          <span>Import</span>
        </button>
        <button
          type="button"
          className={`account-chip ${account ? 'is-signed-in' : ''}`}
          onClick={onAccount}
          title={account ? `Signed in as ${account.name || account.email} — open account and sync settings` : 'Sign in for optional cloud sync'}
        >
          {account ? (
            <>
              <span className="account-avatar">{initials(account.name, account.email)}</span>
              <span className="account-chip-text">
                <small>{account.provider === 'google' ? 'Google' : 'Microsoft'}</small>
                <strong>{account.name || account.email || 'Signed in'}</strong>
              </span>
            </>
          ) : (
            <>
              <UserRound size={16} />
              <span>Sign in</span>
            </>
          )}
        </button>
        <button type="button" className="btn btn-primary btn-sm" onClick={onAdd}>
          <Plus size={17} />
          Add computer
        </button>
        <button type="button" className="icon-button" aria-label="About NexaLeap Box" title="About" onClick={onAbout}>
          <Info size={19} />
        </button>
      </div>
    </header>
  );
}
