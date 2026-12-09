import { app, BrowserWindow } from 'electron';
import { join } from 'node:path';
import { APP_NAME } from '@shared/constants/app';

export interface MainWindowOptions {
  iconPath?: string;
  startMinimized?: boolean;
  shouldHideOnClose?: () => boolean;
  onHiddenToTray?: () => void;
}

function configureContentSecurityPolicy(window: BrowserWindow): void {
  const rendererDevUrl = process.env['ELECTRON_RENDERER_URL'];
  const isDev = !app.isPackaged && Boolean(rendererDevUrl);

  const cspDirectives = isDev
    ? [
        "default-src 'self'",
        `script-src 'self' 'unsafe-inline' ${rendererDevUrl}`,
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data:",
        `connect-src 'self' ${rendererDevUrl} ws://localhost:* ws://127.0.0.1:*`
      ]
    : [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data:",
        "connect-src 'self'"
      ];

  const cspHeader = cspDirectives.join('; ');

  window.webContents.session.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [cspHeader]
      }
    });
  });
}

/** Creates the primary application window with mandatory Electron isolation and close-to-tray support. */
export function createMainWindow(options: MainWindowOptions = {}): BrowserWindow {
  const mainWindow = new BrowserWindow({
    title: APP_NAME,
    width: 1120,
    height: 720,
    minWidth: 960,
    minHeight: 600,
    show: false,
    autoHideMenuBar: true,
    ...(options.iconPath ? { icon: options.iconPath } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  configureContentSecurityPolicy(mainWindow);

  mainWindow.once('ready-to-show', () => {
    if (!options.startMinimized) {
      mainWindow.show();
    }
  });

  mainWindow.on('close', (event) => {
    if (options.shouldHideOnClose?.()) {
      event.preventDefault();
      mainWindow.hide();
      options.onHiddenToTray?.();
    }
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  const rendererDevUrl = process.env['ELECTRON_RENDERER_URL'];
  if (!app.isPackaged && rendererDevUrl) {
    void mainWindow.loadURL(rendererDevUrl);
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'));
  }

  return mainWindow;
}

/** Restores and focuses an existing BrowserWindow when available. */
export function focusWindow(window: BrowserWindow | null): void {
  if (!window || window.isDestroyed()) {
    return;
  }

  if (window.isMinimized()) {
    window.restore();
  }

  if (!window.isVisible()) {
    window.show();
  }

  window.focus();
}
