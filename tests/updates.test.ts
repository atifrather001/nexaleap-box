import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UpdateService, findInstaller, isNewerVersion } from '../src/main/updates';

const BODY = Buffer.from('pretend installer');
const NAME = 'NexaLeap-Box-0.4.0-x64.exe';
const URL = `https://github.com/atifrather001/nexaleap-box/releases/download/v0.4.0/${NAME}`;

function asset(overrides: object = {}): object {
  return {
    name: NAME,
    size: BODY.length,
    digest: `sha256:${createHash('sha256').update(BODY).digest('hex')}`,
    browser_download_url: URL,
    ...overrides
  };
}

let root: string;
let opened: string | null;

beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), 'nexaleap-updates-'));
  opened = null;
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
  vi.restoreAllMocks();
});

function service(release: object, fetchInstaller: (signal: AbortSignal) => Promise<Response> = async () => new Response(BODY)): UpdateService {
  return new UpdateService({
    version: '0.3.0',
    directory: path.join(root, 'update'),
    fetch: async (url, { signal }) => (url === URL ? fetchInstaller(signal) : Response.json(release)),
    runInstaller: async (file) => {
      opened = file;
    },
    onProgress: () => undefined
  });
}

describe('updates', () => {
  it('compares versions by number', () => {
    expect(isNewerVersion('v0.10.0', '0.9.9')).toBe(true);
    expect(isNewerVersion('0.3.0', '0.3.0')).toBe(false);
    expect(isNewerVersion('0.2.9', '0.3.0')).toBe(false);
    expect(isNewerVersion('1.0.0-beta', '0.3.0')).toBe(false);
  });

  it('accepts only this repository\'s installer with a checksum', () => {
    expect(findInstaller({ assets: [asset({ name: 'NexaLeap-Box-0.4.0-x64.zip' }), asset()] })?.name).toBe(NAME);
    expect(findInstaller({ assets: [asset({ digest: null })] })).toBeNull();
    expect(findInstaller({ assets: [asset({ browser_download_url: 'https://example.test/a.exe' })] })).toBeNull();
    expect(findInstaller({ assets: [asset({ name: '..\\NexaLeap-Box-0.4.0-x64.exe' })] })).toBeNull();
    expect(findInstaller({})).toBeNull();
  });

  it('reports the latest version and a release whose installer is still uploading', async () => {
    expect(await service({ tag_name: 'v0.3.0', assets: [] }).check()).toEqual({ status: 'current', latestVersion: '0.3.0' });
    expect(await service({ tag_name: 'v0.4.0', assets: [] }).check()).toEqual({ status: 'preparing', latestVersion: '0.4.0' });
  });

  it('opens an installer that matches its checksum', async () => {
    const updates = service({ tag_name: 'v0.4.0', assets: [asset()] });
    expect((await updates.check()).status).toBe('available');
    expect(await updates.install()).toEqual({ started: true });
    expect(readFileSync(opened!)).toEqual(BODY);
  });

  it('deletes and never opens a download that was changed or cut short', async () => {
    for (const body of [Buffer.from('pretend instaIIer'), BODY.subarray(0, 4)]) {
      const updates = service({ tag_name: 'v0.4.0', assets: [asset()] }, async () => new Response(body));
      await updates.check();
      await expect(updates.install()).rejects.toThrow(/did not match/);
    }
    expect(opened).toBeNull();
    expect(existsSync(path.join(root, 'update'))).toBe(false);
  });

  it('stops quietly when canceled', async () => {
    const updates = service(
      { tag_name: 'v0.4.0', assets: [asset()] },
      (signal) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))))
    );
    await updates.check();
    const installing = updates.install();
    expect(updates.cancel()).toEqual({ canceled: true });
    expect(await installing).toEqual({ started: false });
    expect(opened).toBeNull();
  });
});
