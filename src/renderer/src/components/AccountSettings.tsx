import { useEffect, useState, type FormEvent } from 'react';
import {
  CircleAlert,
  Cloud,
  CloudDownload,
  CloudUpload,
  ExternalLink,
  LoaderCircle,
  LogOut,
  ShieldCheck
} from 'lucide-react';
import type { BootstrapData, OAuthProvider, StateSnapshot } from '@shared/types';
import { MICROSOFT_TENANT_PATTERN, validateOAuthClientId } from '@shared/settings';
import { DesktopError, call, messageFrom } from '../lib/api';
import { formatDateTime, initials, pluralize, timeAgo } from '../lib/format';
import type { ToastTone } from '../ui';
import { ProviderMark } from './BrandMarks';
import { ConfirmDialog } from './ConfirmDialog';
import { OAuthDialog } from './OAuthDialog';

export interface AccountSettingsProps {
  bootstrap: BootstrapData;
  onSnapshot: (snapshot: StateSnapshot) => void;
  onRefreshBootstrap: () => Promise<void>;
  onToast: (tone: ToastTone, message: string) => void;
}

const providerLabel = (provider: OAuthProvider): string => (provider === 'google' ? 'Google' : 'Microsoft');

export function AccountSettings({ bootstrap, onSnapshot, onRefreshBootstrap, onToast }: AccountSettingsProps): React.JSX.Element {
  const { settings } = bootstrap.state;
  const account = bootstrap.account;
  const [oauthProvider, setOAuthProvider] = useState<OAuthProvider | null>(null);
  const [busy, setBusy] = useState<'backup' | 'restore' | 'signout' | null>(null);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [googleId, setGoogleId] = useState(settings.googleClientId || bootstrap.oauth.google.clientId);
  const [microsoftId, setMicrosoftId] = useState(settings.microsoftClientId || bootstrap.oauth.microsoft.clientId);
  const [tenant, setTenant] = useState(
    settings.microsoftTenant && settings.microsoftTenant !== 'common'
      ? settings.microsoftTenant
      : bootstrap.oauth.microsoft.tenant || 'common'
  );
  const [savingConfig, setSavingConfig] = useState(false);
  const [configError, setConfigError] = useState('');
  const [oauthSetupOpen, setOAuthSetupOpen] = useState(
    !bootstrap.oauth.google.configured && !bootstrap.oauth.microsoft.configured
  );

  useEffect(() => {
    setGoogleId(settings.googleClientId || bootstrap.oauth.google.clientId);
    setMicrosoftId(settings.microsoftClientId || bootstrap.oauth.microsoft.clientId);
    setTenant(
      settings.microsoftTenant && settings.microsoftTenant !== 'common'
        ? settings.microsoftTenant
        : bootstrap.oauth.microsoft.tenant || 'common'
    );
  }, [
    bootstrap.oauth.google.clientId,
    bootstrap.oauth.microsoft.clientId,
    bootstrap.oauth.microsoft.tenant,
    settings.googleClientId,
    settings.microsoftClientId,
    settings.microsoftTenant
  ]);

  const googleConfigured = bootstrap.oauth.google.configured;
  const microsoftConfigured = bootstrap.oauth.microsoft.configured;
  const signInDisabled = !bootstrap.secureStorageAvailable || oauthProvider !== null || busy !== null;

  const describeCloudError = async (error: unknown, fallback: string): Promise<string> => {
    if (error instanceof DesktopError && error.code === 'NOT_SIGNED_IN') {
      await onRefreshBootstrap();
    }
    return messageFrom(error, fallback);
  };

  const backup = async (): Promise<void> => {
    if (busy) return;
    setBusy('backup');
    try {
      const result = await call(window.nexaleap.backupToCloud());
      onSnapshot(result.snapshot);
      onToast('success', result.message);
    } catch (error) {
      onToast('error', await describeCloudError(error, 'Cloud backup failed.'));
    } finally {
      setBusy(null);
    }
  };

  const restore = async (): Promise<void> => {
    try {
      const result = await call(window.nexaleap.restoreFromCloud());
      onSnapshot(result.snapshot);
      await onRefreshBootstrap();
      setConfirmRestore(false);
      onToast(
        'success',
        `Restored ${pluralize(result.added + result.replaced, 'computer')} and your preferences from the cloud.`
      );
    } catch (error) {
      if (error instanceof DesktopError && error.code === 'NOT_SIGNED_IN') {
        await onRefreshBootstrap();
        setConfirmRestore(false);
      }
      throw error;
    }
  };

  const signOut = async (): Promise<void> => {
    if (busy) return;
    setBusy('signout');
    try {
      const snapshot = await call(window.nexaleap.signOut());
      onSnapshot(snapshot);
      onToast('info', 'Signed out. Your saved computers are still on this PC.');
    } catch (error) {
      onToast('error', messageFrom(error, 'Could not sign out.'));
    } finally {
      setBusy(null);
    }
  };

  const saveOAuthConfig = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (savingConfig) return;
    setConfigError('');
    const google = googleId.trim();
    const microsoft = microsoftId.trim();
    const cleanTenant = tenant.trim() || 'common';

    if (!validateOAuthClientId(google)) {
      setConfigError('That Google client ID does not look right. It should be 8–256 letters, digits, dots or dashes.');
      return;
    }
    if (!validateOAuthClientId(microsoft)) {
      setConfigError('That Microsoft client ID does not look right. It should be 8–256 letters, digits, dots or dashes.');
      return;
    }
    if (!MICROSOFT_TENANT_PATTERN.test(cleanTenant)) {
      setConfigError('Use common, organizations, consumers, a tenant ID or a verified tenant domain name.');
      return;
    }

    setSavingConfig(true);
    try {
      const snapshot = await call(
        window.nexaleap.updateSettings({
          googleClientId: google,
          microsoftClientId: microsoft,
          microsoftTenant: cleanTenant
        })
      );
      onSnapshot(snapshot);
      await onRefreshBootstrap();
      onToast('success', 'OAuth app IDs saved.');
    } catch (error) {
      setConfigError(messageFrom(error, 'Could not save the OAuth app IDs.'));
    } finally {
      setSavingConfig(false);
    }
  };

  const openLink = (url: string): void => {
    void window.nexaleap.openExternal(url).catch(() => undefined);
  };

  const oauthDocsUrl = `${bootstrap.repositoryUrl}/blob/main/docs/oauth-setup.md`;

  return (
    <div className="settings-tab-content">
      {account ? (
        <>
          <section className="account-hero">
            <div className="account-avatar account-avatar-lg">{initials(account.name, account.email)}</div>
            <div className="account-hero-copy">
              <span className="provider-label">
                <ProviderMark provider={account.provider} size={16} />
                Signed in with {providerLabel(account.provider)}
              </span>
              <h2>{account.name || account.email || 'Signed-in account'}</h2>
              {account.email ? <p>{account.email}</p> : null}
            </div>
            <div className="account-sync-meta">
              <span>Last backup</span>
              <strong>{account.lastSyncAt ? timeAgo(account.lastSyncAt) : 'Not backed up yet'}</strong>
              {account.lastSyncAt ? <small>{formatDateTime(account.lastSyncAt)}</small> : null}
            </div>
          </section>

          <section className="panel">
            <div className="panel-heading">
              <span className="panel-icon">
                <Cloud size={19} />
              </span>
              <div>
                <h2>Cloud backup</h2>
                <p>Your computer list and preferences, ready on your next PC.</p>
              </div>
            </div>
            <p className="panel-text">
              Signing in gives NexaLeap Box its own private app folder in {providerLabel(account.provider)}. Backups are
              manual so you always decide when the cloud copy changes. They contain your profiles and preferences, never
              passwords or sign-in tokens.
            </p>
            <div className="button-row">
              <button type="button" className="btn btn-primary" onClick={() => void backup()} disabled={busy !== null}>
                {busy === 'backup' ? <LoaderCircle size={16} className="spin" /> : <CloudUpload size={17} />}
                {busy === 'backup' ? 'Backing up…' : 'Back up now'}
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => setConfirmRestore(true)} disabled={busy !== null}>
                <CloudDownload size={17} />
                Restore from cloud
              </button>
              <span className="button-row-spacer" />
              <button type="button" className="btn btn-ghost" onClick={() => void signOut()} disabled={busy !== null}>
                {busy === 'signout' ? <LoaderCircle size={16} className="spin" /> : <LogOut size={16} />}
                Sign out
              </button>
            </div>
          </section>
        </>
      ) : (
        <section className="panel signin-panel">
          <div className="panel-heading">
            <span className="panel-icon">
              <Cloud size={19} />
            </span>
            <div>
              <h2>Sign in for portable configurations</h2>
              <p>Optional. Add and edit computers on this PC without signing in.</p>
            </div>
          </div>
          <p className="panel-text">
            Use a Google or Microsoft account to save your computer list and preferences in a private app folder, then
            restore them on another PC. Sign-in is only for configuration backup; remote sessions always connect
            directly to the computer you choose.
          </p>
          <div className="signin-buttons">
            <button
              type="button"
              className="btn btn-secondary signin-button"
              onClick={() => setOAuthProvider('microsoft')}
              disabled={signInDisabled || !microsoftConfigured}
              title={microsoftConfigured ? undefined : 'Add a Microsoft OAuth client ID below first.'}
            >
              <ProviderMark provider="microsoft" size={18} />
              Continue with Microsoft
            </button>
            <button
              type="button"
              className="btn btn-secondary signin-button"
              onClick={() => setOAuthProvider('google')}
              disabled={signInDisabled || !googleConfigured}
              title={googleConfigured ? undefined : 'Add a Google OAuth client ID below first.'}
            >
              <ProviderMark provider="google" size={18} />
              Continue with Google
            </button>
          </div>

          {!googleConfigured && !microsoftConfigured ? (
            <div className="notice warning">
              <CircleAlert size={17} />
              <div>
                <strong>Bring your own OAuth app IDs</strong>
                <p>
                  NexaLeap Box does not ship with a shared OAuth client. Add a free Google and/or Microsoft app client
                  ID below to enable sign-in. Setup takes a few minutes and no client secret is stored in the app.
                </p>
              </div>
            </div>
          ) : null}

          {!bootstrap.secureStorageAvailable ? (
            <div className="notice warning">
              <CircleAlert size={17} />
              <div>
                <strong>Secure storage is unavailable</strong>
                <p>Sign-in tokens cannot be saved on this PC right now. Check your Windows user profile and try again.</p>
              </div>
            </div>
          ) : null}

          <div className="signin-security-note">
            <ShieldCheck size={16} />
            NexaLeap Box never sees your Google or Microsoft password.
          </div>
        </section>
      )}

      <section className="panel">
        <div className="panel-heading">
          <span className="panel-icon">
            <ShieldCheck size={19} />
          </span>
          <div>
            <h2>OAuth app setup</h2>
            <p>Client IDs identify this app to Google and Microsoft. They are not secrets.</p>
          </div>
        </div>

        <details
          className="oauth-setup"
          open={oauthSetupOpen}
          onToggle={(event) => setOAuthSetupOpen(event.currentTarget.open)}
        >
          <summary>
            <span>Configure Google and Microsoft sign-in</span>
            <span className="oauth-setup-status">
              {microsoftConfigured ? 'Microsoft ready' : 'Microsoft not set'}
              {' · '}
              {googleConfigured ? 'Google ready' : 'Google not set'}
            </span>
          </summary>
          <form className="oauth-config-form" onSubmit={(event) => void saveOAuthConfig(event)} noValidate>
            <p className="panel-text">
              Create one OAuth app with each provider you want to use. This repository includes a step-by-step guide. The
              app stores only the client IDs in its local settings; no client secret is used.
            </p>
            {configError ? (
              <div className="form-alert" role="alert">
                <CircleAlert size={18} />
                <span>{configError}</span>
              </div>
            ) : null}
            <div className="field">
              <label htmlFor="oauth-microsoft-id">Microsoft application (client) ID</label>
              <input
                id="oauth-microsoft-id"
                className="input"
                value={microsoftId}
                onChange={(event) => setMicrosoftId(event.target.value)}
                placeholder="e.g. 8f3c1d2a-…"
                spellCheck={false}
                autoComplete="off"
                maxLength={256}
                data-autofocus
              />
              <div className="hint">Azure app registration → Mobile and desktop applications, with public client flows enabled.</div>
            </div>
            <div className="field">
              <label htmlFor="oauth-google-id">Google OAuth client ID</label>
              <input
                id="oauth-google-id"
                className="input"
                value={googleId}
                onChange={(event) => setGoogleId(event.target.value)}
                placeholder="…apps.googleusercontent.com"
                spellCheck={false}
                autoComplete="off"
                maxLength={256}
              />
              <div className="hint">Google Cloud console → Credentials → OAuth client ID → Desktop app.</div>
            </div>
            <div className="field">
              <label htmlFor="oauth-tenant">Microsoft tenant</label>
              <input
                id="oauth-tenant"
                className="input"
                value={tenant}
                onChange={(event) => setTenant(event.target.value)}
                placeholder="common"
                spellCheck={false}
                autoComplete="off"
                maxLength={253}
              />
              <div className="hint">Use common for personal and work accounts, or enter your tenant ID or domain.</div>
            </div>
            <div className="button-row">
              <button type="submit" className="btn btn-primary" disabled={savingConfig}>
                {savingConfig ? <LoaderCircle size={16} className="spin" /> : null}
                Save OAuth app IDs
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => openLink(oauthDocsUrl)}>
                <ExternalLink size={15} />
                Setup guide
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => openLink('https://portal.azure.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade')}
              >
                Azure app registrations
                <ExternalLink size={14} />
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => openLink('https://console.cloud.google.com/apis/credentials')}>
                Google credentials
                <ExternalLink size={14} />
              </button>
            </div>
            <p className="hint">
              Environment variables <code>NEXALEAP_GOOGLE_CLIENT_ID</code>, <code>NEXALEAP_MICROSOFT_CLIENT_ID</code> and{' '}
              <code>NEXALEAP_MICROSOFT_TENANT</code> can also provide defaults at launch. Settings saved here take
              priority.
            </p>
          </form>
        </details>
      </section>

      {oauthProvider ? (
        <OAuthDialog
          provider={oauthProvider}
          onClose={() => setOAuthProvider(null)}
          onSignedIn={(snapshot) => {
            onSnapshot(snapshot);
            void onRefreshBootstrap();
            setOAuthProvider(null);
            onToast('success', `Signed in with ${providerLabel(oauthProvider)}.`);
          }}
        />
      ) : null}

      {confirmRestore ? (
        <ConfirmDialog
          title="Restore from cloud?"
          confirmLabel="Restore configuration"
          onClose={() => setConfirmRestore(false)}
          onConfirm={() => restore()}
        >
          <p>
            This merges the cloud backup into this PC. Computers with matching IDs are updated, other cloud computers
            are added, and computers that exist only on this PC stay. Preferences from the backup are applied.
          </p>
          <p>Passwords saved on this PC are kept. Cloud backups never contain passwords.</p>
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
