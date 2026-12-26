import { randomUUID } from 'node:crypto';
import type { AppState, OAuthProvider } from '@shared/types';
import {
  BACKUP_APP_FOLDER_PATH,
  BACKUP_DRIVE_FILE_NAME
} from '@shared/backup';
import { parseBackupText, serializeBackup, createPortableBackup, type ParsedBackup } from './backup';
import { AppError, errorText } from './errors';
import type { OAuthService } from './oauth';

const FETCH_TIMEOUT_MS = 45_000;

async function cloudFetch(url: string, init: RequestInit, operation: string): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  } catch (error) {
    const isTimeout = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    throw new AppError(
      'CLOUD_FAILED',
      isTimeout
        ? `Cloud ${operation} timed out. Check your internet connection and try again.`
        : `Cloud ${operation} failed: ${errorText(error)}`
    );
  }
  if (!response.ok) {
    const message = await readCloudError(response);
    throw new AppError('CLOUD_FAILED', message || `Cloud ${operation} failed (HTTP ${response.status}).`);
  }
  return response;
}

async function readCloudError(response: Response): Promise<string> {
  try {
    const text = await response.text();
    if (!text) return '';
    try {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      if (typeof parsed.error === 'string') return parsed.error.slice(0, 400);
      const nested = parsed.error as Record<string, unknown> | undefined;
      if (nested && typeof nested.message === 'string') return nested.message.slice(0, 400);
      if (typeof parsed.error_description === 'string') return parsed.error_description.slice(0, 400);
      if (typeof parsed.message === 'string') return parsed.message.slice(0, 400);
    } catch {
      return text.slice(0, 200).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    }
  } catch {
    // Fall through to the status-based message.
  }
  return '';
}

function microsoftBackupUrl(): string {
  const encodedPath = BACKUP_APP_FOLDER_PATH.split('/').map(encodeURIComponent).join('/');
  return `https://graph.microsoft.com/v1.0/me/drive/special/approot:/${encodedPath}:/content`;
}

const GOOGLE_FILES_ENDPOINT = 'https://www.googleapis.com/drive/v3/files';
const GOOGLE_UPLOAD_ENDPOINT = 'https://www.googleapis.com/upload/drive/v3/files';

interface GoogleFile {
  id?: string;
  modifiedTime?: string;
}

async function googleFindBackup(token: string): Promise<GoogleFile | null> {
  const params = new URLSearchParams({
    spaces: 'appDataFolder',
    q: `name = '${BACKUP_DRIVE_FILE_NAME}' and trashed = false`,
    fields: 'files(id,name,modifiedTime)'
  });
  const response = await cloudFetch(
    `${GOOGLE_FILES_ENDPOINT}?${params.toString()}`,
    { headers: { authorization: `Bearer ${token}`, accept: 'application/json' } },
    'lookup'
  );
  const payload = (await response.json()) as { files?: GoogleFile[] };
  const file = payload.files?.find((entry) => typeof entry.id === 'string' && entry.id.length > 0);
  return file ?? null;
}

async function googleDownload(token: string): Promise<string> {
  const file = await googleFindBackup(token);
  if (!file?.id) throw new AppError('CLOUD_FAILED', 'No NexaLeap Box backup exists in your Google account yet. Use “Back up now” first.');
  const response = await cloudFetch(
    `${GOOGLE_FILES_ENDPOINT}/${encodeURIComponent(file.id)}?alt=media`,
    { headers: { authorization: `Bearer ${token}` } },
    'download'
  );
  return response.text();
}

async function googleUpload(token: string, text: string): Promise<void> {
  const file = await googleFindBackup(token);
  if (file?.id) {
    await cloudFetch(
      `${GOOGLE_UPLOAD_ENDPOINT}/${encodeURIComponent(file.id)}?uploadType=media&fields=id,modifiedTime`,
      {
        method: 'PATCH',
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': 'application/json; charset=utf-8'
        },
        body: text
      },
      'backup'
    );
    return;
  }

  const boundary = `nexaleap-box-${randomUUID()}`;
  const metadata = JSON.stringify({
    name: BACKUP_DRIVE_FILE_NAME,
    parents: ['appDataFolder'],
    mimeType: 'application/json'
  });
  const body = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    metadata,
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    text,
    `--${boundary}--`,
    ''
  ].join('\r\n');
  await cloudFetch(
    `${GOOGLE_UPLOAD_ENDPOINT}?uploadType=multipart&fields=id,modifiedTime`,
    {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': `multipart/related; boundary=${boundary}`
      },
      body
    },
    'backup'
  );
}

async function microsoftDownload(token: string): Promise<string> {
  let response: Response;
  try {
    response = await fetch(microsoftBackupUrl(), {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
    });
  } catch (error) {
    const isTimeout = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    throw new AppError(
      'CLOUD_FAILED',
      isTimeout
        ? 'Cloud download timed out. Check your internet connection and try again.'
        : `Could not reach Microsoft OneDrive: ${errorText(error)}`
    );
  }
  // An absent app-folder file is a normal first-run state, not a transport error.
  if (response.status === 404) {
    throw new AppError('CLOUD_FAILED', 'No NexaLeap Box backup exists in your Microsoft account yet. Use “Back up now” first.');
  }
  if (!response.ok) {
    throw new AppError('CLOUD_FAILED', (await readCloudError(response)) || `Microsoft OneDrive download failed (HTTP ${response.status}).`);
  }
  return response.text();
}

async function microsoftUpload(token: string, text: string): Promise<void> {
  await cloudFetch(
    microsoftBackupUrl(),
    {
      method: 'PUT',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json; charset=utf-8'
      },
      body: text
    },
    'backup'
  );
}

export interface CloudBackupResult {
  provider: OAuthProvider;
  fileName: string;
  exportedAt: string;
}

/**
 * Cloud sync deliberately stores profiles and preferences only. VNC passwords
 * and OAuth tokens are never uploaded. Microsoft uses the OneDrive app folder;
 * Google uses the hidden Drive appDataFolder.
 */
export class CloudService {
  constructor(private readonly oauth: OAuthService) {}

  async backup(provider: OAuthProvider, state: AppState, appVersion: string): Promise<CloudBackupResult> {
    const { token } = await this.oauth.getValidAccessToken(provider);
    const backup = createPortableBackup({
      state,
      savedPasswords: {},
      includeSecrets: false,
      appVersion
    });
    const text = serializeBackup(backup);
    if (provider === 'microsoft') await microsoftUpload(token, text);
    else await googleUpload(token, text);
    return { provider, fileName: 'backup.nxbox', exportedAt: backup.exportedAt };
  }

  async restore(provider: OAuthProvider): Promise<ParsedBackup> {
    const { token } = await this.oauth.getValidAccessToken(provider);
    const text = provider === 'microsoft' ? await microsoftDownload(token) : await googleDownload(token);
    const parsed = parseBackupText(text);
    if (parsed.encrypted) {
      throw new AppError('CLOUD_FAILED', 'The cloud backup is encrypted and cannot be restored automatically.');
    }
    return parsed;
  }
}
