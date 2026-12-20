import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BrowserWindow } from 'electron';
import { IpcChannel } from '@invoice-builder/contracts';
import { initAutoUpdaterHandlers } from '../autoUpdater';

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, () => unknown>(),
  listeners: new Map<string, (...args: unknown[]) => void>(),
  checkForUpdates: vi.fn(),
  downloadUpdate: vi.fn(),
  quitAndInstall: vi.fn(),
  disableDifferentialDownload: false,
  autoDownload: true
}));

vi.mock('electron', () => ({
  app: { getVersion: () => '3.2.0' },
  ipcMain: {
    handle: (channel: string, callback: () => unknown) => mocks.handlers.set(channel, callback),
    on: (channel: string, callback: () => unknown) => mocks.handlers.set(channel, callback)
  }
}));
vi.mock('electron-updater', () => ({
  autoUpdater: {
    checkForUpdates: mocks.checkForUpdates,
    downloadUpdate: mocks.downloadUpdate,
    quitAndInstall: mocks.quitAndInstall,
    set autoDownload(value: boolean) {
      mocks.autoDownload = value;
    },
    set disableDifferentialDownload(value: boolean) {
      mocks.disableDifferentialDownload = value;
    },
    on: (event: string, callback: (...args: unknown[]) => void) => mocks.listeners.set(event, callback)
  }
}));

describe('updater IPC', () => {
  const send = vi.fn();
  const isDestroyed = vi.fn(() => false);
  const window = {
    isDestroyed,
    webContents: { send, isDestroyed }
  } as unknown as BrowserWindow;

  beforeEach(() => {
    vi.clearAllMocks();
    isDestroyed.mockReturnValue(false);
    mocks.checkForUpdates.mockResolvedValue(null);
    mocks.downloadUpdate.mockResolvedValue(undefined);
    mocks.autoDownload = true;
    initAutoUpdaterHandlers(window);
  });

  it('checks for a release without downloading and propagates check failures', async () => {
    mocks.checkForUpdates.mockResolvedValueOnce({
      isUpdateAvailable: true,
      updateInfo: { version: '3.2.1' }
    });
    await expect(mocks.handlers.get(IpcChannel.checkForUpdates)!()).resolves.toBe('3.2.1');
    expect(mocks.autoDownload).toBe(false);
    expect(mocks.downloadUpdate).not.toHaveBeenCalled();

    mocks.checkForUpdates.mockRejectedValueOnce(new Error('Manifest checksum mismatch'));
    await expect(mocks.handlers.get(IpcChannel.checkForUpdates)!()).rejects.toThrow('Manifest checksum mismatch');
  });

  it('shares an in-flight startup check with a manual download request', async () => {
    let resolveCheck: ((result: { isUpdateAvailable: boolean; updateInfo: { version: string } }) => void) | undefined;
    mocks.checkForUpdates.mockReturnValueOnce(
      new Promise(resolve => {
        resolveCheck = resolve;
      })
    );

    const startupCheck = mocks.handlers.get(IpcChannel.checkForUpdates)!();
    const manualDownload = mocks.handlers.get(IpcChannel.downloadUpdate)!();
    expect(mocks.checkForUpdates).toHaveBeenCalledOnce();

    resolveCheck?.({ isUpdateAvailable: true, updateInfo: { version: '3.2.1' } });
    await expect(Promise.all([startupCheck, manualDownload])).resolves.toEqual(['3.2.1', true]);
    expect(mocks.downloadUpdate).toHaveBeenCalledOnce();
  });

  it('starts a download only when the Settings action invokes the manual updater', async () => {
    mocks.checkForUpdates.mockResolvedValueOnce({
      isUpdateAvailable: true,
      updateInfo: { version: '3.2.1' }
    });
    await expect(mocks.handlers.get(IpcChannel.downloadUpdate)!()).resolves.toBe(true);
    expect(mocks.checkForUpdates).toHaveBeenCalledOnce();
    expect(mocks.downloadUpdate).toHaveBeenCalledOnce();
    expect(send).toHaveBeenCalledWith(IpcChannel.updateAvailable);
  });

  it('deduplicates concurrent and repeated Settings downloads', async () => {
    let resolveDownload: (() => void) | undefined;
    mocks.checkForUpdates.mockResolvedValue({
      isUpdateAvailable: true,
      updateInfo: { version: '3.2.1' }
    });
    mocks.downloadUpdate.mockReturnValueOnce(
      new Promise<void>(resolve => {
        resolveDownload = resolve;
      })
    );
    const download = mocks.handlers.get(IpcChannel.downloadUpdate)!;

    const firstDownload = download();
    await vi.waitFor(() => expect(mocks.downloadUpdate).toHaveBeenCalledOnce());
    const concurrentDownload = download();
    expect(mocks.downloadUpdate).toHaveBeenCalledOnce();
    resolveDownload?.();
    await expect(Promise.all([firstDownload, concurrentDownload])).resolves.toEqual([true, true]);

    mocks.listeners.get('update-downloaded')!({ version: '3.2.1' });
    await expect(download()).resolves.toBe(true);
    expect(mocks.downloadUpdate).toHaveBeenCalledOnce();
  });

  it('does not download when the manual check finds no release', async () => {
    mocks.checkForUpdates.mockResolvedValueOnce({ isUpdateAvailable: false });
    await expect(mocks.handlers.get(IpcChannel.downloadUpdate)!()).resolves.toBe(false);
    expect(mocks.downloadUpdate).not.toHaveBeenCalled();
    expect(send).toHaveBeenCalledWith(IpcChannel.updateNotAvailable);
  });

  it('forwards errors without exposing internal error details', () => {
    mocks.listeners.get('error')!(new Error('private download URL'));
    expect(send).toHaveBeenCalledWith(IpcChannel.updateError);
    isDestroyed.mockReturnValue(true);
    send.mockClear();
    expect(() => mocks.listeners.get('error')!(new Error('late error'))).not.toThrow();
    expect(send).not.toHaveBeenCalled();
  });

  it('preserves updater events, restart, and version', () => {
    mocks.listeners.get('update-downloaded')!({ version: '3.2.1' });
    mocks.listeners.get('download-progress')!({ percent: 42 });
    expect(send.mock.calls).toEqual([
      [IpcChannel.updateDownloaded, '3.2.1'],
      [IpcChannel.updateProgress, { percent: 42 }]
    ]);
    mocks.handlers.get(IpcChannel.restartApp)!();
    expect(mocks.quitAndInstall).toHaveBeenCalledOnce();
    expect(mocks.handlers.get(IpcChannel.getAppVersion)!()).toBe('3.2.0');
    if (process.platform === 'linux') expect(mocks.disableDifferentialDownload).toBe(true);

    isDestroyed.mockReturnValue(true);
    send.mockClear();
    mocks.listeners.get('update-downloaded')!({ version: '3.2.2' });
    mocks.listeners.get('download-progress')!({ percent: 84 });
    expect(send).not.toHaveBeenCalled();
  });
});
