import { Menu, Tray, nativeImage } from 'electron';
import { APP_NAME } from '@shared/constants/app';
import { appLogger } from '../services/logging/logger';

export interface TrayServiceOptions {
  iconPath: string;
  onOpenWindow: () => void;
  onRequestExit: () => void;
}

/** Manages the desktop system tray icon and Open/Exit context menu. */
export class TrayService {
  private tray: Tray | null = null;

  constructor(private readonly options: TrayServiceOptions) {}

  initialize(): void {
    if (this.tray && !this.tray.isDestroyed()) {
      return;
    }

    const image = nativeImage.createFromPath(this.options.iconPath);
    if (image.isEmpty()) {
      appLogger.warn('APPLICATION', 'Tray icon image could not be loaded or is empty', {
        iconPath: this.options.iconPath
      });
    }

    const tray = new Tray(image);
    tray.setToolTip(APP_NAME);

    const contextMenu = Menu.buildFromTemplate([
      {
        label: 'Open',
        click: () => {
          this.options.onOpenWindow();
        }
      },
      { type: 'separator' },
      {
        label: 'Exit',
        click: () => {
          this.options.onRequestExit();
        }
      }
    ]);

    tray.setContextMenu(contextMenu);
    tray.on('click', () => {
      this.options.onOpenWindow();
    });
    tray.on('double-click', () => {
      this.options.onOpenWindow();
    });

    this.tray = tray;
    appLogger.info('APPLICATION', 'System tray initialized', {
      iconPath: this.options.iconPath
    });
  }

  isInitialized(): boolean {
    return this.tray !== null && !this.tray.isDestroyed();
  }

  destroy(): void {
    if (!this.tray) {
      return;
    }

    if (!this.tray.isDestroyed()) {
      this.tray.destroy();
    }
    this.tray = null;
    appLogger.info('APPLICATION', 'System tray destroyed');
  }
}
