import { describe, beforeEach, it, expect, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import { Provider } from 'react-redux';
import i18n from '../../i18n';
import { store } from '../../state/configureStore';
import { selectToasts } from '../../state/pageSlice';
import { UpdateAvailableNotice } from '../UpdateAvailableNotice';

const noticeMocks = vi.hoisted(() => ({
  checkForUpdates: vi.fn(),
  webMode: false
}));

vi.mock('../../shared/api/restApi', () => ({
  getApi: () => ({ checkForUpdates: noticeMocks.checkForUpdates }),
  isWebMode: () => noticeMocks.webMode
}));

const wrapper = ({ children }: { children: ReactNode }) => (
  <Provider store={store}>
    <I18nextProvider i18n={i18n}>{children}</I18nextProvider>
  </Provider>
);

describe('UpdateAvailableNotice', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    noticeMocks.checkForUpdates.mockResolvedValue(undefined);
    noticeMocks.webMode = false;
    localStorage.clear();
    for (const toast of selectToasts(store.getState()))
      store.dispatch({ type: 'pageSlice/removeToast', payload: toast.id });
  });

  it('checks once after the database is ready, independently of Updater', async () => {
    const { rerender } = render(<UpdateAvailableNotice dbReady={false} />, { wrapper });
    expect(noticeMocks.checkForUpdates).not.toHaveBeenCalled();

    rerender(<UpdateAvailableNotice dbReady />);
    expect(noticeMocks.checkForUpdates).toHaveBeenCalledOnce();

    rerender(<UpdateAvailableNotice dbReady={false} />);
    rerender(<UpdateAvailableNotice dbReady />);
    expect(noticeMocks.checkForUpdates).toHaveBeenCalledOnce();
  });

  it('remembers dismissed releases and still notifies for a newer release', async () => {
    noticeMocks.checkForUpdates.mockResolvedValueOnce('3.2.1');
    const firstRender = render(<UpdateAvailableNotice dbReady />, { wrapper });
    expect(
      await screen.findByText(i18n.t('settingsMenuItems.updateAvailableText', { newVersion: '3.2.1' }))
    ).toBeInTheDocument();

    act(() => screen.getByRole('button', { name: i18n.t('settingsMenuItems.updateAvailableDismiss') }).click());
    expect(localStorage.getItem('invoice-builder-dismissed-update:3.2.1')).toBe('true');

    firstRender.unmount();
    noticeMocks.checkForUpdates.mockResolvedValueOnce('3.2.1');
    const sameVersion = render(<UpdateAvailableNotice dbReady />, { wrapper });
    await waitFor(() => expect(noticeMocks.checkForUpdates).toHaveBeenCalledTimes(2));
    expect(screen.queryByText(i18n.t('settingsMenuItems.updateAvailableText', { newVersion: '3.2.1' }))).toBeNull();
    sameVersion.unmount();

    noticeMocks.checkForUpdates.mockResolvedValueOnce('3.2.2');
    render(<UpdateAvailableNotice dbReady />, { wrapper });
    expect(
      await screen.findByText(i18n.t('settingsMenuItems.updateAvailableText', { newVersion: '3.2.2' }))
    ).toBeInTheDocument();
  });

  it('uses the administrator-managed notice for web deployments', async () => {
    noticeMocks.webMode = true;
    noticeMocks.checkForUpdates.mockResolvedValueOnce('3.2.1');
    render(<UpdateAvailableNotice dbReady />, { wrapper });

    expect(
      await screen.findByText(i18n.t('settingsMenuItems.updateAvailableWebText', { newVersion: '3.2.1' }))
    ).toBeInTheDocument();
  });

  it('reports check failures without coupling to updater state', async () => {
    noticeMocks.checkForUpdates.mockRejectedValueOnce(new Error('offline'));
    render(<UpdateAvailableNotice dbReady />, { wrapper });

    await waitFor(() => {
      expect(selectToasts(store.getState()).at(-1)?.message).toBe(i18n.t('common.updateError'));
    });

    expect(selectToasts(store.getState()).at(-1)?.severity).toBe('error');
  });
});
