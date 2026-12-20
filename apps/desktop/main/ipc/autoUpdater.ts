import { IpcChannel } from '@invoice-builder/contracts';
import type { ProgressInfo } from '@invoice-builder/contracts';
import { app, BrowserWindow, ipcMain } from 'electron';
import { autoUpdater } from 'electron-updater';

export const initAutoUpdaterHandlers = (mainWindow: BrowserWindow) => {
  // Repacked AppImages have zsync metadata but no electron-builder embedded blockmap.
  if (process.platform === 'linux') {
    autoUpdater.disableDifferentialDownload = true;
  }
  // Startup checks must only look up releases. Downloads are explicitly started from Settings.
  autoUpdater.autoDownload = false;

  let checkPromise: ReturnType<typeof autoUpdater.checkForUpdates> | undefined;
  const checkForUpdates = () => {
    if (!checkPromise) {
      checkPromise = autoUpdater.checkForUpdates().finally(() => {
        checkPromise = undefined;
      });
    }
    return checkPromise;
  };
  let downloadPromise: ReturnType<typeof autoUpdater.downloadUpdate> | undefined;
  let downloadedVersion: string | undefined;

  const sendToRenderer = (channel: string, payload?: string | ProgressInfo) => {
    if (!mainWindow.isDestroyed() && !mainWindow.webContents.isDestroyed()) {
      if (payload === undefined) mainWindow.webContents.send(channel);
      else mainWindow.webContents.send(channel, payload);
    }
  };

  ipcMain.on(IpcChannel.restartApp, () => {
    autoUpdater.quitAndInstall();
  });
  ipcMain.handle(IpcChannel.getAppVersion, () => {
    return app.getVersion();
  });
  ipcMain.handle(IpcChannel.checkForUpdates, async () => {
    const result = await checkForUpdates();
    return result?.isUpdateAvailable ? result.updateInfo.version : undefined;
  });
  ipcMain.handle(IpcChannel.downloadUpdate, async () => {
    if (downloadedVersion) {
      sendToRenderer(IpcChannel.updateDownloaded, downloadedVersion);
      return true;
    }

    if (downloadPromise) {
      await downloadPromise;
      return true;
    }

    const result = await checkForUpdates();
    if (!result?.isUpdateAvailable) {
      sendToRenderer(IpcChannel.updateNotAvailable);
      return false;
    }

    sendToRenderer(IpcChannel.updateAvailable);
    if (!downloadPromise) {
      downloadPromise = autoUpdater.downloadUpdate().finally(() => {
        downloadPromise = undefined;
      });
    }
    await downloadPromise;
    return true;
  });
  autoUpdater.on('error', () => {
    sendToRenderer(IpcChannel.updateError);
  });
  autoUpdater.on('update-downloaded', info => {
    downloadedVersion = info.version;
    sendToRenderer(IpcChannel.updateDownloaded, info.version);
  });
  autoUpdater.on('download-progress', progress => {
    sendToRenderer(IpcChannel.updateProgress, progress);
  });
};
