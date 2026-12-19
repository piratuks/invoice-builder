import { act, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import { Provider } from 'react-redux';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '../../i18n';
import { store } from '../../state/configureStore';
import {
  selectNewVersion,
  selectUpdateMessage,
  setNewVersion,
  setUpdateMessage,
  setVersion
} from '../../state/pageSlice';
import { Updater } from '../Updater';

const updaterMocks = vi.hoisted(() => ({
  onUpdateError: undefined as (() => void) | undefined,
  unsubscribeError: vi.fn(),
  onUpdateDownloaded: undefined as ((version: string) => void) | undefined,
  restartApp: vi.fn()
}));

vi.mock('../../shared/api/restApi', () => ({
  getApi: () => ({
    onUpdateError: (callback: () => void) => {
      updaterMocks.onUpdateError = callback;
      return updaterMocks.unsubscribeError;
    },
    onUpdateAvailable: () => () => {},
    onUpdateNotAvailable: () => () => {},
    onUpdateProgress: () => () => {},
    onUpdateDownloaded: (callback: (version: string) => void) => {
      updaterMocks.onUpdateDownloaded = callback;
      return () => {};
    },
    restartApp: updaterMocks.restartApp
  })
}));

const wrapper = ({ children }: { children: ReactNode }) => (
  <Provider store={store}>
    <I18nextProvider i18n={i18n}>{children}</I18nextProvider>
  </Provider>
);

describe('Updater', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    updaterMocks.restartApp.mockClear();
    updaterMocks.onUpdateDownloaded = undefined;
    store.dispatch(setVersion('2.10.0'));
    store.dispatch(setNewVersion(undefined));
    store.dispatch(setUpdateMessage(undefined));
  });

  it('shows a localized failure, clears pending installation, and unsubscribes', () => {
    const { unmount } = render(<Updater />, { wrapper });
    act(() => updaterMocks.onUpdateDownloaded?.('3.2.1'));
    act(() => updaterMocks.onUpdateError?.());
    expect(selectUpdateMessage(store.getState())).toBe(i18n.t('common.updateError'));
    expect(selectNewVersion(store.getState())).toBeUndefined();
    expect(
      screen.queryByText(
        i18n.t('settingsMenuItems.updateConfirmText', { currentVersion: '2.10.0', newVersion: '3.2.1' })
      )
    ).not.toBeInTheDocument();
    unmount();
    expect(updaterMocks.unsubscribeError).toHaveBeenCalledOnce();
  });

  it('shows the database upgrade warning for version 3.0.2', async () => {
    render(<Updater />, { wrapper });

    act(() => updaterMocks.onUpdateDownloaded?.('3.0.2'));

    expect(await screen.findByText(i18n.t('settingsMenuItems.updateDatabaseWarning'))).toBeInTheDocument();
    expect(
      screen.getByText(i18n.t('settingsMenuItems.updateConfirmText', { currentVersion: '2.10.0', newVersion: '3.0.2' }))
    ).toBeInTheDocument();
  });

  it('does not show the database upgrade warning for later releases', async () => {
    render(<Updater />, { wrapper });

    act(() => updaterMocks.onUpdateDownloaded?.('3.0.3'));

    expect(
      await screen.findByText(
        i18n.t('settingsMenuItems.updateConfirmText', { currentVersion: '2.10.0', newVersion: '3.0.3' })
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(i18n.t('settingsMenuItems.updateDatabaseWarning'))).not.toBeInTheDocument();
  });

  it('keeps the download-complete restart confirmation independent of startup notice dismissal', () => {
    render(<Updater />, { wrapper });
    act(() => updaterMocks.onUpdateDownloaded?.('3.2.1'));

    expect(
      screen.getByText(i18n.t('settingsMenuItems.updateConfirmText', { currentVersion: '2.10.0', newVersion: '3.2.1' }))
    ).toBeInTheDocument();
    act(() => screen.getByRole('button', { name: i18n.t('common.confirm') }).click());
    expect(updaterMocks.restartApp).toHaveBeenCalledOnce();
  });
});
