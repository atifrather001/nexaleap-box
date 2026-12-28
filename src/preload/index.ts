import { contextBridge, ipcRenderer } from 'electron';
import type { ApiResult, AppSettings, ComputerProfileInput, ExportOptions, ImportMode, OAuthEvent, OAuthProvider, VncCredentialSaveRequest, VncStartRequest } from '@shared/types';
import type { NexaLeapApi } from '@shared/api';

const invoke = <T>(channel: string, ...args: unknown[]): Promise<ApiResult<T>> =>
  ipcRenderer.invoke(channel, ...args) as Promise<ApiResult<T>>;

const api: NexaLeapApi = {
  getBootstrap: () => invoke('app:bootstrap'),
  saveProfile: (input: ComputerProfileInput) => invoke('profiles:save', input),
  deleteProfile: (profileId: string) => invoke('profiles:delete', profileId),
  markConnected: (profileId: string) => invoke('profiles:mark-connected', profileId),
  updateSettings: (patch: Partial<AppSettings>) => invoke('settings:update', patch),
  testConnection: (payload: { host: string; port: number }) => invoke('network:test', payload),
  startVnc: (request: VncStartRequest) => invoke('vnc:start', request),
  stopVnc: (sessionId: string) => invoke('vnc:stop', sessionId),
  rememberVncCredentials: (request: VncCredentialSaveRequest) => invoke('vnc:remember-credentials', request),
  launchRdp: (profileId: string) => invoke('rdp:launch', profileId),
  openExternal: (url: string) => invoke('shell:open-external', url),
  copyText: (text: string) => invoke('clipboard:write', text),
  readText: () => invoke('clipboard:read'),
  exportBackup: (options: ExportOptions) => invoke('backup:export', options),
  selectImportFile: () => invoke('backup:select-import'),
  inspectImport: (token: string, passphrase?: string) => invoke('backup:inspect-import', token, passphrase),
  applyImport: (token: string, mode: ImportMode) => invoke('backup:apply-import', token, mode),
  signIn: (provider: OAuthProvider) => invoke('oauth:sign-in', provider),
  cancelSignIn: (provider: OAuthProvider) => invoke('oauth:cancel', provider),
  signOut: () => invoke('oauth:sign-out'),
  backupToCloud: () => invoke('cloud:backup'),
  restoreFromCloud: () => invoke('cloud:restore'),
  checkForUpdates: () => invoke('updates:check'),
  installUpdate: () => invoke('updates:install'),
  cancelUpdate: () => invoke('updates:cancel'),
  onUpdateProgress: (callback: (percent: number) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, percent: number): void => callback(percent);
    ipcRenderer.on('updates:progress', listener);
    return () => {
      ipcRenderer.removeListener('updates:progress', listener);
    };
  },
  onOAuthEvent: (callback: (event: OAuthEvent) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: OAuthEvent): void => callback(payload);
    ipcRenderer.on('oauth:event', listener);
    return () => {
      ipcRenderer.removeListener('oauth:event', listener);
    };
  }
};

contextBridge.exposeInMainWorld('nexaleap', api);
