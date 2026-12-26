import { useState } from 'react';
import { ArrowLeft, Cable, Cloud, FileArchive, Info, Palette } from 'lucide-react';
import type { AppSettings, BootstrapData, StateSnapshot } from '@shared/types';
import { call, messageFrom } from '../lib/api';
import type { SettingsTab, ToastTone } from '../ui';
import { AccountSettings } from './AccountSettings';
import { AppearanceSettings } from './AppearanceSettings';
import { BackupSettings } from './BackupSettings';
import { ConnectionSettings } from './ConnectionSettings';
import { Logo } from './Logo';

const TABS: Array<{ id: SettingsTab; label: string; icon: React.JSX.Element }> = [
  { id: 'appearance', label: 'Appearance', icon: <Palette size={17} /> },
  { id: 'account', label: 'Account & sync', icon: <Cloud size={17} /> },
  { id: 'connections', label: 'Connections', icon: <Cable size={17} /> },
  { id: 'backup', label: 'Backup & portability', icon: <FileArchive size={17} /> }
];

export interface SettingsViewProps {
  bootstrap: BootstrapData;
  initialTab: SettingsTab;
  onSnapshot: (snapshot: StateSnapshot) => void;
  onRefreshBootstrap: () => Promise<void>;
  onBack: () => void;
  onAbout: () => void;
  onImport: () => void;
  onExport: () => void;
  onToast: (tone: ToastTone, message: string) => void;
}

export function SettingsView({
  bootstrap,
  initialTab,
  onSnapshot,
  onRefreshBootstrap,
  onBack,
  onAbout,
  onImport,
  onExport,
  onToast
}: SettingsViewProps): React.JSX.Element {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const { settings } = bootstrap.state;

  const updateSettings = async (patch: Partial<AppSettings>): Promise<boolean> => {
    try {
      const snapshot = await call(window.nexaleap.updateSettings(patch));
      onSnapshot(snapshot);
      return true;
    } catch (error) {
      onToast('error', messageFrom(error, 'Could not save that preference.'));
      return false;
    }
  };

  return (
    <div className="settings-page">
      <header className="settings-header">
        <div className="settings-title-group">
          <div className="eyebrow">
            <Logo size={22} decorative />
            NexaLeap Box
          </div>
          <h1>Settings</h1>
          <p>Make NexaLeap Box feel at home on this PC. Preferences save automatically.</p>
        </div>
        <div className="settings-header-actions">
          <button type="button" className="btn btn-secondary" onClick={onBack}>
            <ArrowLeft size={16} />
            Back to computers
          </button>
          <button type="button" className="btn btn-ghost" onClick={onAbout}>
            <Info size={16} />
            About
          </button>
        </div>
      </header>

      <nav className="settings-tabs" aria-label="Settings sections">
        {TABS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            className={`settings-tab ${tab === entry.id ? 'is-active' : ''}`}
            aria-current={tab === entry.id ? 'page' : undefined}
            onClick={() => setTab(entry.id)}
          >
            {entry.icon}
            <span>{entry.label}</span>
          </button>
        ))}
      </nav>

      <div className="settings-content">
        {tab === 'appearance' ? (
          <AppearanceSettings
            currentThemeId={settings.theme}
            onThemeChange={(themeId) => updateSettings({ theme: themeId })}
          />
        ) : null}

        {tab === 'account' ? (
          <AccountSettings
            bootstrap={bootstrap}
            onSnapshot={onSnapshot}
            onRefreshBootstrap={onRefreshBootstrap}
            onToast={onToast}
          />
        ) : null}

        {tab === 'connections' ? (
          <ConnectionSettings
            settings={settings}
            profileCount={bootstrap.state.profiles.length}
            onUpdateSettings={updateSettings}
          />
        ) : null}

        {tab === 'backup' ? (
          <BackupSettings
            bootstrap={bootstrap}
            onExport={onExport}
            onImport={onImport}
            onOpenAccount={() => setTab('account')}
          />
        ) : null}
      </div>

      <footer className="settings-footer-card">
        <div className="settings-footer-brand">
          <Logo size={32} decorative />
          <div>
            <strong>NexaLeap Box {bootstrap.version}</strong>
            <span>Free and open source by NexaSecure Cloud and AI</span>
          </div>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onAbout}>
          <Info size={15} />
          About &amp; licences
        </button>
      </footer>
    </div>
  );
}
