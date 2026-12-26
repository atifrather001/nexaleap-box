import { afterEach, describe, expect, it, vi } from 'vitest';
import { CloudService } from '../src/main/cloud';
import type { OAuthService } from '../src/main/oauth';
import { createPortableBackup, serializeBackup } from '../src/main/backup';
import { AppError } from '../src/main/errors';
import { BACKUP_APP_FOLDER_PATH, BACKUP_DRIVE_FILE_NAME } from '@shared/backup';
import type { AppState, OAuthProvider } from '@shared/types';
import { FIXED_NOW, makeProfile, makeState } from './helpers';

const TOKEN = 'test-access-token';
const fakeOAuth = {
  getValidAccessToken: async (_provider: OAuthProvider) => ({
    token: TOKEN,
    session: {
      accessToken: TOKEN,
      refreshToken: 'refresh',
      expiresAt: Date.UTC(2030, 0, 1),
      name: 'Test Person',
      email: 'person@example.test'
    },
    config: {
      googleClientId: 'google-client-id',
      microsoftClientId: 'microsoft-client-id',
      microsoftTenant: 'common'
    }
  })
} as unknown as OAuthService;

function cloudState(): AppState {
  return makeState(
    [
      makeProfile({ id: 'mac-1', name: 'Studio Mac mini', host: 'mac-mini.local' }),
      makeProfile({ id: 'pc-1', name: 'Office PC', protocol: 'rdp', os: 'windows', host: 'pc.example.test', port: 3389 })
    ],
    { theme: 'terracotta' }
  );
}

function backupText(state: AppState): string {
  return serializeBackup(
    createPortableBackup({
      state,
      savedPasswords: {},
      includeSecrets: false,
      appVersion: '0.1.0',
      now: FIXED_NOW
    })
  );
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), { status, headers: { 'content-type': 'application/json' } });
}

async function expectCloudError(action: () => Promise<unknown>, code: string): Promise<void> {
  try {
    await action();
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe(code);
    return;
  }
  throw new Error(`Expected AppError with code ${code}`);
}

describe('CloudService', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('uploads a profiles-and-preferences backup to the Microsoft OneDrive app folder', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(input), init });
      return jsonResponse({ id: 'drive-item' });
    });
    vi.stubGlobal('fetch', fetchMock);

    const service = new CloudService(fakeOAuth);
    const result = await service.backup('microsoft', cloudState(), '0.1.0');

    expect(result).toMatchObject({ provider: 'microsoft', fileName: 'backup.nxbox' });
    expect(calls).toHaveLength(1);
    const encodedPath = BACKUP_APP_FOLDER_PATH.split('/').join('/');
    expect(calls[0].url).toBe(`https://graph.microsoft.com/v1.0/me/drive/special/approot:/${encodedPath}:/content`);
    expect(calls[0].init?.method).toBe('PUT');
    expect((calls[0].init?.headers as Record<string, string>).authorization).toBe(`Bearer ${TOKEN}`);

    const uploaded = JSON.parse(String(calls[0].init?.body)) as Record<string, unknown>;
    expect(uploaded).toMatchObject({
      format: 'nexaleap-box-backup',
      encrypted: false,
      includesSecrets: false
    });
    const payload = uploaded.payload as { profiles: unknown[]; settings: { theme: string } };
    expect(payload.profiles).toHaveLength(2);
    expect(payload.settings.theme).toBe('terracotta');
  });

  it('creates a Google Drive appDataFolder backup when none exists', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init });
      if (url.includes('/upload/drive/v3/files')) return jsonResponse({ id: 'new-file' });
      return jsonResponse({ files: [] });
    });
    vi.stubGlobal('fetch', fetchMock);

    const service = new CloudService(fakeOAuth);
    await service.backup('google', cloudState(), '0.1.0');

    expect(calls).toHaveLength(2);
    const listUrl = new URL(calls[0].url);
    expect(listUrl.pathname).toBe('/drive/v3/files');
    expect(listUrl.searchParams.get('spaces')).toBe('appDataFolder');
    expect(listUrl.searchParams.get('q')).toContain(BACKUP_DRIVE_FILE_NAME);

    const uploadUrl = new URL(calls[1].url);
    expect(uploadUrl.pathname).toBe('/upload/drive/v3/files');
    expect(uploadUrl.searchParams.get('uploadType')).toBe('multipart');
    expect(calls[1].init?.method).toBe('POST');
    const body = String(calls[1].init?.body);
    expect(body).toContain('"parents":["appDataFolder"]');
    expect(body).toContain(`"name":"${BACKUP_DRIVE_FILE_NAME}"`);
    expect(body).toContain('nexaleap-box-backup');
    expect((calls[1].init?.headers as Record<string, string>).authorization).toBe(`Bearer ${TOKEN}`);
  });

  it('updates an existing Google Drive backup file', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init });
      if (url.includes('/upload/drive/v3/files')) return jsonResponse({ id: 'existing-file' });
      return jsonResponse({ files: [{ id: 'existing-file', modifiedTime: '2026-01-01T00:00:00.000Z' }] });
    });
    vi.stubGlobal('fetch', fetchMock);

    const service = new CloudService(fakeOAuth);
    await service.backup('google', cloudState(), '0.1.0');

    expect(calls[1].url).toContain('/upload/drive/v3/files/existing-file?uploadType=media');
    expect(calls[1].init?.method).toBe('PATCH');
    expect(String(calls[1].init?.body)).toContain('nexaleap-box-backup');
  });

  it('downloads and parses a backup from Google Drive', async () => {
    const state = cloudState();
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('alt=media')) return new Response(backupText(state), { status: 200 });
      return jsonResponse({ files: [{ id: 'backup-1' }] });
    });
    vi.stubGlobal('fetch', fetchMock);

    const service = new CloudService(fakeOAuth);
    const restored = await service.restore('google');
    expect(restored.encrypted).toBe(false);
    expect(restored.payload.profiles.map((profile) => profile.id)).toEqual(['mac-1', 'pc-1']);
    expect(restored.payload.settings.theme).toBe('terracotta');
  });

  it('downloads a backup from the Microsoft app folder and reports a missing backup', async () => {
    const state = cloudState();
    let response = new Response(backupText(state), { status: 200 });
    const fetchMock = vi.fn(async () => response);
    vi.stubGlobal('fetch', fetchMock);

    const service = new CloudService(fakeOAuth);
    const restored = await service.restore('microsoft');
    expect(restored.payload.profiles).toHaveLength(2);

    response = new Response('', { status: 404 });
    await expectCloudError(() => service.restore('microsoft'), 'CLOUD_FAILED');
  });

  it('surfaces authentication and provider failures as AppErrors', async () => {
    const unauthorized = {
      getValidAccessToken: async (): Promise<never> => {
        throw new AppError('NOT_SIGNED_IN', 'Sign in first.');
      }
    } as unknown as OAuthService;
    const service = new CloudService(unauthorized);
    await expectCloudError(() => service.backup('google', cloudState(), '0.1.0'), 'NOT_SIGNED_IN');

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ error: { message: 'Access denied by tenant policy' } }, 403))
    );
    const denied = new CloudService(fakeOAuth);
    await expectCloudError(() => denied.backup('microsoft', cloudState(), '0.1.0'), 'CLOUD_FAILED');
  });
});
