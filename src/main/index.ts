import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, Menu, net, session, shell } from 'electron';
import { APP_ID, APP_NAME, type OAuthEvent } from '@shared/types';
import { getTheme } from '@shared/themes';
import { AppController } from './controller';
import { AppError } from './errors';
import { registerIpc } from './ipc';
import { cleanupOldRdpFiles } from './rdp';

app.setName(APP_NAME);

const requestedUserData = process.env.NEXALEAP_USER_DATA;
if (requestedUserData) {
  const resolved = path.resolve(requestedUserData);
  mkdirSync(resolved, { recursive: true });
  app.setPath('userData', resolved);
}

let mainWindow: BrowserWindow | null = null;
let controller: AppController | null = null;

function openExternalSafely(url: string): void {
  if (!url.startsWith('https://')) return;
  void shell.openExternal(url).catch((error) => {
    console.warn('[main] Could not open external URL.', error instanceof Error ? error.message : error);
  });
}

function sendOAuthEvent(event: OAuthEvent): void {
  const target = mainWindow;
  if (!target || target.isDestroyed()) return;
  target.webContents.send('oauth:event', event);
}

async function runInstaller(file: string): Promise<void> {
  const problem = await shell.openPath(file);
  if (problem) throw new AppError('UPDATE_FAILED', 'Windows could not open the installer. Try again, or download it from GitHub.');
  // Let the window show that the installer is opening before the app closes.
  setTimeout(() => app.quit(), 1500);
}

function configurePermissions(): void {
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
}

async function createWindow(appController: AppController): Promise<BrowserWindow> {
  const theme = getTheme(appController.store.getState().settings.theme);
  const iconPath = path.join(__dirname, '../../build/icon.png');
  const window = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 1024,
    minHeight: 660,
    show: false,
    backgroundColor: theme.tokens.bg,
    title: APP_NAME,
    icon: app.isPackaged ? undefined : iconPath,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
      devTools: !app.isPackaged
    }
  });

  mainWindow = window;
  const devUrl = !app.isPackaged ? process.env.ELECTRON_RENDERER_URL : undefined;
  const allowedDevOrigin = devUrl ? new URL(devUrl).origin : null;

  window.once('ready-to-show', () => window.show());
  window.on('closed', () => {
    if (mainWindow === window) mainWindow = null;
    appController.vncProxy.closeAll();
    appController.oauth.cancelAll();
  });

  window.webContents.setWindowOpenHandler(({ url }) => {
    openExternalSafely(url);
    return { action: 'deny' };
  });

  window.webContents.on('will-navigate', (event, url) => {
    const allowed = allowedDevOrigin
      ? (() => {
          try {
            return new URL(url).origin === allowedDevOrigin;
          } catch {
            return false;
          }
        })()
      : url.startsWith('file://');
    if (!allowed) {
      event.preventDefault();
      openExternalSafely(url);
    }
  });

  window.webContents.on('will-attach-webview', (event) => event.preventDefault());

  if (!app.isPackaged) {
    window.webContents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown') return;
      const key = input.key.toLowerCase();
      if (key === 'f12') {
        event.preventDefault();
        window.webContents.toggleDevTools();
      } else if (input.control && key === 'r') {
        event.preventDefault();
        window.webContents.reload();
      }
    });
  }

  if (devUrl) await window.loadURL(devUrl);
  else await window.loadFile(path.join(__dirname, '../renderer/index.html'));

  return window;
}

function installMenu(): void {
  Menu.setApplicationMenu(null);
}

function setupAppEvents(): void {
  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-attach-webview', (event) => event.preventDefault());
  });

  app.on('before-quit', () => {
    controller?.dispose();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });

  app.whenReady().then(async () => {
    if (process.platform === 'win32') app.setAppUserModelId(APP_ID);
    cleanupOldRdpFiles();
    configurePermissions();
    installMenu();

    controller = new AppController({
      userDataDirectory: app.getPath('userData'),
      version: app.getVersion(),
      sendOAuthEvent,
      openExternal: (url) => shell.openExternal(url),
      updates: {
        directory: path.join(app.getPath('temp'), 'nexaleap-box-update'),
        fetch: (url, init) => net.fetch(url, init),
        runInstaller,
        onProgress: (percent) => {
          if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('updates:progress', percent);
        }
      }
    });
    registerIpc(controller);
    setupAppEvents();
    await createWindow(controller);

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0 && controller) {
        void createWindow(controller);
      }
    });
  }).catch((error) => {
    console.error('[main] Failed to start NexaLeap Box.', error);
    app.quit();
  });
}
