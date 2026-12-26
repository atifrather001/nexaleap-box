import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ComputerProfile } from '@shared/types';
import { buildRdpFileContent } from '@shared/rdp';
import { AppError } from './errors';

const RDP_FILE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const RDP_FILE_CLEANUP_DELAY_MS = 15 * 60 * 1000;

export function rdpTempDirectory(): string {
  return path.join(os.tmpdir(), 'nexaleap-box', 'rdp');
}

export function windowsRemoteDesktopPath(): string {
  const root = process.env.SystemRoot || process.env.windir || 'C:\\Windows';
  return path.join(root, 'System32', 'mstsc.exe');
}

export function cleanupOldRdpFiles(now = Date.now()): void {
  const directory = rdpTempDirectory();
  if (!existsSync(directory)) return;
  try {
    for (const entry of readdirSync(directory)) {
      if (!entry.endsWith('.rdp')) continue;
      const filePath = path.join(directory, entry);
      try {
        if (now - statSync(filePath).mtimeMs > RDP_FILE_MAX_AGE_MS) rmSync(filePath, { force: true });
      } catch {
        // A stale temporary file should never block startup.
      }
    }
  } catch {
    // Best effort cleanup.
  }
}

export interface RdpLaunchResult {
  launched: true;
  executable: string;
}

/**
 * Write a per-session .rdp file and let Windows Remote Desktop handle the
 * connection. Passwords are never placed in the file; mstsc prompts for them.
 */
export async function launchWindowsRdp(profile: ComputerProfile): Promise<RdpLaunchResult> {
  if (profile.protocol !== 'rdp') {
    throw new AppError('RDP_FAILED', 'This profile is not configured for RDP.');
  }
  const executable = windowsRemoteDesktopPath();
  if (!existsSync(executable)) {
    throw new AppError(
      'RDP_FAILED',
      'Windows Remote Desktop (mstsc.exe) was not found. RDP needs the Microsoft Remote Desktop client, which is included with Windows.'
    );
  }

  const directory = rdpTempDirectory();
  mkdirSync(directory, { recursive: true });
  const fileName = `${profile.id.replace(/[^A-Za-z0-9_-]/g, '_')}-${Date.now()}.rdp`;
  const filePath = path.join(directory, fileName);
  writeFileSync(filePath, buildRdpFileContent(profile), 'utf8');

  const child = spawn(executable, [filePath], {
    detached: true,
    stdio: 'ignore',
    windowsHide: false
  });

  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      child.removeListener('error', onError);
      resolve();
    }, 1500);
    const onError = (error: Error): void => {
      clearTimeout(timer);
      reject(new AppError('RDP_FAILED', `Could not start Windows Remote Desktop: ${error.message}`));
    };
    child.once('error', onError);
    child.once('spawn', () => {
      clearTimeout(timer);
      child.removeListener('error', onError);
      resolve();
    });
  }).catch((error) => {
    try {
      rmSync(filePath, { force: true });
    } catch {
      // Ignore cleanup errors and preserve the original launch error.
    }
    throw error;
  });

  child.unref();
  const cleanupTimer = setTimeout(() => {
    try {
      rmSync(filePath, { force: true });
    } catch {
      // The next startup cleanup will handle it.
    }
  }, RDP_FILE_CLEANUP_DELAY_MS);
  cleanupTimer.unref?.();

  return { launched: true, executable };
}
