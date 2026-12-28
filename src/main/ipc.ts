import { ipcMain } from 'electron';
import type { AppSettings, ComputerProfileInput, ExportOptions, ImportMode, OAuthProvider, VncCredentialSaveRequest, VncStartRequest } from '@shared/types';
import type { AppController } from './controller';
import { asAppError } from './errors';

type Handler = (...args: never[]) => unknown;

function register<T extends Handler>(channel: string, handler: T): void {
  ipcMain.handle(channel, async (_event, ...args: Parameters<T>) => {
    try {
      const data = await handler(...(args as never[]));
      return { ok: true, data };
    } catch (error) {
      const appError = asAppError(error, 'INTERNAL_ERROR', 'NexaLeap Box could not complete that action.');
      if (appError.code === 'INTERNAL_ERROR') console.error(`[ipc] ${channel} failed`, error);
      return { ok: false, error: { code: appError.code, message: appError.message } };
    }
  });
}

/** Register every renderer-callable operation. Names are intentionally explicit. */
export function registerIpc(controller: AppController): void {
  register('app:bootstrap', () => controller.getBootstrap());
  register('profiles:save', (input: ComputerProfileInput) => controller.saveProfile(input));
  register('profiles:delete', (profileId: string) => controller.deleteProfile(profileId));
  register('profiles:mark-connected', (profileId: string) => controller.markConnected(profileId));
  register('settings:update', (patch: Partial<AppSettings>) => controller.updateSettings(patch));
  register('network:test', (payload: { host: string; port: number }) => controller.testConnection(payload));
  register('vnc:start', (request: VncStartRequest) => controller.startVnc(request));
  register('vnc:stop', (sessionId: string) => controller.stopVnc(sessionId));
  register('vnc:remember-credentials', (request: VncCredentialSaveRequest) => controller.rememberVncCredentials(request));
  register('rdp:launch', (profileId: string) => controller.launchRdp(profileId));
  register('shell:open-external', (url: string) => controller.openExternal(url));
  register('clipboard:write', (text: string) => controller.copyText(text));
  register('clipboard:read', () => controller.readText());
  register('backup:export', (options: ExportOptions) => controller.exportBackup(options));
  register('backup:select-import', () => controller.selectImportFile());
  register('backup:inspect-import', (token: string, passphrase?: string) => controller.inspectImport(token, passphrase));
  register('backup:apply-import', (token: string, mode: ImportMode) => controller.applyImport(token, mode));
  register('oauth:sign-in', (provider: OAuthProvider) => controller.signIn(provider));
  register('oauth:cancel', (provider: OAuthProvider) => controller.cancelSignIn(provider));
  register('oauth:sign-out', () => controller.signOut());
  register('cloud:backup', () => controller.backupToCloud());
  register('cloud:restore', () => controller.restoreFromCloud());
  register('updates:check', () => controller.updates.check());
  register('updates:install', () => controller.updates.install());
  register('updates:cancel', () => controller.updates.cancel());
}
