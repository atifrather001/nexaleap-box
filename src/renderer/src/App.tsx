import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  BootstrapData,
  ComputerProfile,
  ExportResult,
  ImportSelection,
  StateSnapshot
} from '@shared/types';
import { call, messageFrom } from './lib/api';
import { applyTheme } from './theme';
import type { SettingsTab, ToastTone } from './ui';
import { AboutDialog } from './components/AboutDialog';
import { ConfirmDialog } from './components/ConfirmDialog';
import { ExportDialog } from './components/ExportDialog';
import { HomeView } from './components/HomeView';
import { ImportDialog } from './components/ImportDialog';
import { LicensesDialog } from './components/LicensesDialog';
import { Logo } from './components/Logo';
import { ProfileDialog } from './components/ProfileDialog';
import { SettingsView } from './components/SettingsView';
import { Toast, type ToastData } from './components/Toast';
import { TopBar } from './components/TopBar';
import { UpdateDialog } from './components/UpdateDialog';
import { VncSessionView } from './components/VncSessionView';

type AppView = { name: 'home' } | { name: 'settings'; tab: SettingsTab } | { name: 'session'; profileId: string };

type ModalState =
  | { type: 'profile'; profile?: ComputerProfile }
  | { type: 'about' }
  | { type: 'licenses' }
  | { type: 'updates' }
  | { type: 'export' }
  | { type: 'import'; selection: ImportSelection }
  | { type: 'delete'; profile: ComputerProfile };

export default function App(): React.JSX.Element {
  const [bootstrap, setBootstrap] = useState<BootstrapData | null>(null);
  const [bootError, setBootError] = useState('');
  const [view, setView] = useState<AppView>({ name: 'home' });
  const [modal, setModal] = useState<ModalState | null>(null);
  const [toast, setToast] = useState<ToastData | null>(null);
  const [launchingProfileId, setLaunchingProfileId] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);
  const pickingImport = useRef(false);

  const showToast = useCallback((tone: ToastTone, message: string): void => {
    setToast({ id: Date.now(), tone, message });
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => {
      setToast(null);
      toastTimer.current = null;
    }, 4800);
  }, []);

  const applySnapshot = useCallback((snapshot: StateSnapshot): void => {
    setBootstrap((previous) => (previous ? { ...previous, ...snapshot } : previous));
  }, []);

  const refreshBootstrap = useCallback(async (): Promise<void> => {
    try {
      const data = await call(window.nexaleap.getBootstrap());
      setBootstrap(data);
    } catch (error) {
      console.warn('Could not refresh app metadata.', error);
    }
  }, []);

  useEffect(() => {
    let active = true;
    call(window.nexaleap.getBootstrap())
      .then((data) => {
        if (active) setBootstrap(data);
      })
      .catch((error) => {
        if (active) setBootError(messageFrom(error, 'NexaLeap Box could not load its settings.'));
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    };
  }, []);

  const themeId = bootstrap?.state.settings.theme;
  useEffect(() => {
    if (themeId) applyTheme(themeId);
  }, [themeId]);

  const selectedProfile =
    view.name === 'session' && bootstrap
      ? bootstrap.state.profiles.find((profile) => profile.id === view.profileId)
      : undefined;

  useEffect(() => {
    if (view.name === 'session' && bootstrap && !selectedProfile) {
      setView({ name: 'home' });
    }
  }, [bootstrap, selectedProfile, view.name]);

  if (!bootstrap) {
    return (
      <div className="boot-shell">
        <div className="boot-glow" aria-hidden="true" />
        <div className="boot-card">
          <Logo size={96} />
          <h1>NexaLeap Box</h1>
          {bootError ? (
            <>
              <p className="boot-error">{bootError}</p>
              <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
                Try again
              </button>
            </>
          ) : (
            <>
              <p>Opening your workspace…</p>
              <div className="boot-progress" aria-hidden="true">
                <span />
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  const { settings } = bootstrap.state;

  const addComputer = (): void => setModal({ type: 'profile' });

  const openSettings = (tab: SettingsTab = 'appearance'): void => {
    setView({ name: 'settings', tab });
  };

  const handleSettingsButton = (): void => {
    if (view.name === 'settings') setView({ name: 'home' });
    else openSettings('appearance');
  };

  const handleAccountButton = (): void => openSettings('account');

  const pickImport = async (): Promise<void> => {
    if (pickingImport.current) return;
    pickingImport.current = true;
    try {
      const selection = await call(window.nexaleap.selectImportFile());
      if (selection) setModal({ type: 'import', selection });
    } catch (error) {
      showToast('error', messageFrom(error, 'Could not open that backup.'));
    } finally {
      pickingImport.current = false;
    }
  };

  const connectTo = async (profile: ComputerProfile): Promise<void> => {
    if (profile.protocol === 'vnc') {
      setView({ name: 'session', profileId: profile.id });
      return;
    }
    if (launchingProfileId) return;
    setLaunchingProfileId(profile.id);
    try {
      const result = await call(window.nexaleap.launchRdp(profile.id));
      applySnapshot(result.snapshot);
      showToast('success', `Windows Remote Desktop is opening for ${profile.name}.`);
    } catch (error) {
      showToast('error', messageFrom(error, 'Could not open Windows Remote Desktop.'));
    } finally {
      setLaunchingProfileId(null);
    }
  };

  const deleteProfileNow = async (profile: ComputerProfile): Promise<void> => {
    const snapshot = await call(window.nexaleap.deleteProfile(profile.id));
    applySnapshot(snapshot);
    setModal(null);
    showToast('success', `${profile.name} was removed from this PC.`);
  };

  const requestDelete = (profile: ComputerProfile): void => {
    if (settings.confirmBeforeDelete) {
      setModal({ type: 'delete', profile });
      return;
    }
    void deleteProfileNow(profile).catch((error) => showToast('error', messageFrom(error, 'Could not remove that computer.')));
  };

  if (view.name === 'session' && selectedProfile) {
    return (
      <>
        <VncSessionView
          key={selectedProfile.id}
          profile={selectedProfile}
          settings={settings}
          secureStorageAvailable={bootstrap.secureStorageAvailable}
          onBack={() => setView({ name: 'home' })}
          onSnapshot={applySnapshot}
          onToast={showToast}
        />
        <Toast toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  return (
    <div className="app-shell">
      <div className="app-backdrop" aria-hidden="true" />
      <TopBar
        account={bootstrap.account}
        settingsOpen={view.name === 'settings'}
        onHome={() => setView({ name: 'home' })}
        onOpenSettings={handleSettingsButton}
        onAccount={handleAccountButton}
        onAdd={addComputer}
        onImport={() => void pickImport()}
        onAbout={() => setModal({ type: 'about' })}
      />

      <main className="app-main">
        {view.name === 'settings' ? (
          <SettingsView
            key={view.tab}
            bootstrap={bootstrap}
            initialTab={view.tab}
            onSnapshot={applySnapshot}
            onRefreshBootstrap={refreshBootstrap}
            onBack={() => setView({ name: 'home' })}
            onAbout={() => setModal({ type: 'about' })}
            onImport={() => void pickImport()}
            onExport={() => setModal({ type: 'export' })}
            onToast={showToast}
          />
        ) : (
          <HomeView
            bootstrap={bootstrap}
            onAdd={addComputer}
            onImport={() => void pickImport()}
            onConnect={(profile) => void connectTo(profile)}
            onEdit={(profile) => setModal({ type: 'profile', profile })}
            onDelete={requestDelete}
            launchingProfileId={launchingProfileId}
          />
        )}
      </main>

      {modal?.type === 'profile' ? (
        <ProfileDialog
          profile={modal.profile}
          defaultProtocol={settings.defaultProtocol}
          defaultVncQuality={settings.defaultVncQuality}
          savedPasswordIds={bootstrap.savedPasswordIds}
          onClose={() => setModal(null)}
          onSaved={(snapshot, mode, name) => {
            applySnapshot(snapshot);
            setModal(null);
            showToast('success', mode === 'created' ? `${name} saved. You can connect whenever you are ready.` : `${name} updated.`);
          }}
        />
      ) : null}

      {modal?.type === 'about' ? (
        <AboutDialog
          bootstrap={bootstrap}
          onClose={() => setModal(null)}
          onShowLicenses={() => setModal({ type: 'licenses' })}
          onCheckForUpdates={() => setModal({ type: 'updates' })}
        />
      ) : null}

      {modal?.type === 'updates' ? (
        <UpdateDialog version={bootstrap.version} releasesUrl={bootstrap.releasesUrl} onClose={() => setModal(null)} />
      ) : null}

      {modal?.type === 'licenses' ? <LicensesDialog bootstrap={bootstrap} onClose={() => setModal(null)} /> : null}

      {modal?.type === 'export' ? (
        <ExportDialog
          savedPasswordCount={bootstrap.savedPasswordIds.length}
          onClose={() => setModal(null)}
          onExported={(result: Extract<ExportResult, { canceled: false }>) => {
            setModal(null);
            showToast('success', `Configuration exported${result.encrypted ? ' (encrypted)' : ''} to ${result.filePath ?? 'your selected file'}.`);
          }}
        />
      ) : null}

      {modal?.type === 'import' ? (
        <ImportDialog
          selection={modal.selection}
          onClose={() => setModal(null)}
          onApplied={(snapshot) => {
            applySnapshot(snapshot);
            setModal(null);
            void refreshBootstrap();
            showToast('success', 'Configuration imported. Your computers and preferences are ready.');
          }}
        />
      ) : null}

      {modal?.type === 'delete' ? (
        <ConfirmDialog
          title={`Delete ${modal.profile.name}?`}
          confirmLabel="Delete computer"
          danger
          onClose={() => setModal(null)}
          onConfirm={() => deleteProfileNow(modal.profile)}
        >
          <p>
            <strong>{modal.profile.name}</strong> will be removed from this PC, along with any saved password for it.
          </p>
          <p>The remote computer itself is not changed. You can add it again at any time.</p>
        </ConfirmDialog>
      ) : null}

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
