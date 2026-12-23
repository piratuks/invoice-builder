import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import { Provider } from 'react-redux';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '../../i18n';
import { store } from '../../state/configureStore';
import { UserSurveyNotice } from '../UserSurveyNotice';

const noticeMocks = vi.hoisted(() => ({
  openUrl: vi.fn(),
  webMode: false
}));

vi.mock('../../shared/api/restApi', () => ({
  getApi: () => ({ openUrl: noticeMocks.openUrl }),
  isWebMode: () => noticeMocks.webMode
}));

const wrapper = ({ children }: { children: ReactNode }) => (
  <Provider store={store}>
    <I18nextProvider i18n={i18n}>{children}</I18nextProvider>
  </Provider>
);

describe('UserSurveyNotice', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    noticeMocks.webMode = false;
    localStorage.clear();
  });

  it('appears after the database is ready and offers both surveys to everyone', async () => {
    const { rerender } = render(<UserSurveyNotice dbReady={false} />, { wrapper });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    rerender(<UserSurveyNotice dbReady />);

    expect(screen.getByRole('dialog', { name: i18n.t('settingsMenuItems.surveyNoticeTitle') })).toBeInTheDocument();
    expect(
      screen.getByText(
        "We're exploring new functionality, including recurring invoices, email automation and an optional Professional Edition."
      )
    ).toBeInTheDocument();
    expect(screen.getByText('Your feedback will help determine what comes next.')).toBeInTheDocument();
    expect(screen.getByText('The existing Invoice Builder will remain free and open source.')).toBeInTheDocument();
    expect(screen.getByText(i18n.t('settingsMenuItems.surveyNoticeFooter'))).toBeInTheDocument();
    const backdrop = document.querySelector('.MuiBackdrop-root');
    expect(backdrop).not.toBeNull();
    fireEvent.click(backdrop!);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(localStorage.getItem('invoice-builder-dismissed-survey-notice')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: i18n.t('settingsMenuItems.takeSurvey') }));
    fireEvent.click(screen.getByRole('button', { name: i18n.t('settingsMenuItems.explorePro') }));
    expect(noticeMocks.openUrl).toHaveBeenNthCalledWith(1, 'https://tally.so/r/M1OjbA?source=desktop');
    expect(noticeMocks.openUrl).toHaveBeenNthCalledWith(2, 'https://tally.so/r/q5B8bG?source=desktop');

    rerender(<UserSurveyNotice dbReady={false} />);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('marks survey links as web sources in Docker and web deployments', () => {
    noticeMocks.webMode = true;
    render(<UserSurveyNotice dbReady />, { wrapper });

    fireEvent.click(screen.getByRole('button', { name: i18n.t('settingsMenuItems.takeSurvey') }));
    fireEvent.click(screen.getByRole('button', { name: i18n.t('settingsMenuItems.explorePro') }));

    expect(noticeMocks.openUrl).toHaveBeenNthCalledWith(1, 'https://tally.so/r/M1OjbA?source=web');
    expect(noticeMocks.openUrl).toHaveBeenNthCalledWith(2, 'https://tally.so/r/q5B8bG?source=web');
  });

  it('persists dismissal across reloads and database changes', () => {
    const firstRender = render(<UserSurveyNotice dbReady />, { wrapper });
    act(() => screen.getByRole('button', { name: i18n.t('settingsMenuItems.surveyNoticeClose') }).click());

    expect(localStorage.getItem('invoice-builder-dismissed-survey-notice')).toBe('true');
    firstRender.unmount();

    const afterReload = render(<UserSurveyNotice dbReady={false} />, { wrapper });
    afterReload.rerender(<UserSurveyNotice dbReady />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    afterReload.unmount();

    const afterDatabaseChange = render(<UserSurveyNotice dbReady={false} />, { wrapper });
    afterDatabaseChange.rerender(<UserSurveyNotice dbReady />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
