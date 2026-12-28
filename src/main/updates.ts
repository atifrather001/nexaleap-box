import { createHash, randomUUID } from 'node:crypto';
import { createWriteStream, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { REPOSITORY_URL, type UpdateCheckResult } from '@shared/types';
import { AppError } from './errors';

const LATEST_RELEASE_URL = REPOSITORY_URL.replace('https://github.com/', 'https://api.github.com/repos/') + '/releases/latest';
const DOWNLOAD_PREFIX = `${REPOSITORY_URL}/releases/download/`;
const INSTALLER_NAME = /^NexaLeap-Box-[\w.-]+-x64\.exe$/;
const MAX_INSTALLER_BYTES = 1024 * 1024 * 1024;
const CHECK_TIMEOUT_MS = 20_000;
const PROGRESS_INTERVAL_MS = 150;

interface Installer {
  name: string;
  url: string;
  size: number;
  sha256: string;
}

export interface UpdateServiceOptions {
  version: string;
  /** Emptied before each download. */
  directory: string;
  fetch: (url: string, init: { headers?: Record<string, string>; signal: AbortSignal }) => Promise<Response>;
  /** Start the installer and close the app so that it can be replaced. */
  runInstaller: (file: string) => Promise<void>;
  onProgress: (percent: number) => void;
}

function versionParts(value: string): number[] | null {
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(value.trim());
  return match ? match.slice(1).map(Number) : null;
}

/** True only when both versions are plain x.y.z and the candidate is higher. */
export function isNewerVersion(candidate: string, current: string): boolean {
  const next = versionParts(candidate);
  const now = versionParts(current);
  if (!next || !now) return false;
  const index = next.findIndex((part, position) => part !== now[position]);
  return index >= 0 && next[index] > now[index];
}

/** Accept only this repository's installer, with the checksum GitHub publishes for it. */
export function findInstaller(release: unknown): Installer | null {
  const assets = (release as { assets?: unknown } | null)?.assets;
  if (!Array.isArray(assets)) return null;
  for (const asset of assets as Array<Record<string, unknown>>) {
    const { name, size, digest, browser_download_url: url } = asset ?? {};
    const sha256 = typeof digest === 'string' ? /^sha256:([0-9a-f]{64})$/i.exec(digest)?.[1] : undefined;
    if (typeof name !== 'string' || !INSTALLER_NAME.test(name) || !sha256) continue;
    if (typeof url !== 'string' || !url.startsWith(DOWNLOAD_PREFIX)) continue;
    if (typeof size !== 'number' || size <= 0 || size > MAX_INSTALLER_BYTES) continue;
    return { name, url, size, sha256: sha256.toLowerCase() };
  }
  return null;
}

/** Contacts GitHub only when asked to by the person using the app. */
export class UpdateService {
  private installer: Installer | null = null;
  private download: AbortController | null = null;

  constructor(private readonly options: UpdateServiceOptions) {}

  async check(): Promise<UpdateCheckResult> {
    this.installer = null;
    let release: { tag_name?: unknown };
    try {
      const response = await this.options.fetch(LATEST_RELEASE_URL, {
        headers: { Accept: 'application/vnd.github+json' },
        signal: AbortSignal.timeout(CHECK_TIMEOUT_MS)
      });
      if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
      release = (await response.json()) as { tag_name?: unknown };
    } catch (error) {
      console.warn('[updates] Check failed.', error instanceof Error ? error.message : error);
      throw new AppError('UPDATE_FAILED', 'Could not reach GitHub to check for updates. Check your internet connection and try again.');
    }

    const latestVersion = typeof release?.tag_name === 'string' ? release.tag_name.replace(/^v/, '') : '';
    if (!versionParts(latestVersion)) throw new AppError('UPDATE_FAILED', 'GitHub returned a release this app could not read.');
    if (!isNewerVersion(latestVersion, this.options.version)) return { status: 'current', latestVersion };
    this.installer = findInstaller(release);
    return { status: this.installer ? 'available' : 'preparing', latestVersion };
  }

  async install(): Promise<{ started: boolean }> {
    const { installer } = this;
    if (!installer) throw new AppError('UPDATE_FAILED', 'Check for updates again before installing.');
    if (this.download) throw new AppError('UPDATE_FAILED', 'The update is already downloading.');
    const download = new AbortController();
    this.download = download;
    const { directory } = this.options;
    try {
      rmSync(directory, { recursive: true, force: true });
      // A fresh folder name keeps other programs from preparing files in it.
      const folder = path.join(directory, randomUUID());
      mkdirSync(folder, { recursive: true });
      const file = path.join(folder, installer.name);
      await this.save(installer, file, download.signal);
      if (download.signal.aborted) return { started: false };
      await this.options.runInstaller(file);
      return { started: true };
    } catch (error) {
      rmSync(directory, { recursive: true, force: true });
      if (download.signal.aborted) return { started: false };
      if (error instanceof AppError) throw error;
      console.warn('[updates] Install failed.', error instanceof Error ? error.message : error);
      throw new AppError('UPDATE_FAILED', 'The update could not be downloaded. Check your internet connection and try again.');
    } finally {
      this.download = null;
    }
  }

  cancel(): { canceled: boolean } {
    const canceled = this.download !== null;
    this.download?.abort();
    return { canceled };
  }

  private async save(installer: Installer, file: string, signal: AbortSignal): Promise<void> {
    const response = await this.options.fetch(installer.url, { signal });
    if (!response.ok || !response.body) throw new Error(`GitHub answered ${response.status}`);
    const hash = createHash('sha256');
    let received = 0;
    let reportedAt = 0;
    const inspect = new Transform({
      transform: (chunk: Buffer, _encoding, done) => {
        received += chunk.length;
        if (received > installer.size) {
          done(new Error('The download is larger than expected.'));
          return;
        }
        hash.update(chunk);
        if (Date.now() - reportedAt >= PROGRESS_INTERVAL_MS) {
          reportedAt = Date.now();
          this.options.onProgress(Math.floor((received / installer.size) * 100));
        }
        done(null, chunk);
      }
    });
    await pipeline(Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]), inspect, createWriteStream(file), { signal });
    if (received !== installer.size || hash.digest('hex') !== installer.sha256) {
      throw new AppError('UPDATE_FAILED', 'The downloaded update did not match the one published on GitHub, so it was deleted. Try again.');
    }
  }
}
