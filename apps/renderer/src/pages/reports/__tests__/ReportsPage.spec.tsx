import { describe, beforeEach, afterEach, it, expect, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import { Provider } from 'react-redux';
import i18n from '../../../i18n';
import type { Invoice } from '@invoice-builder/contracts';
import { AmountFormat, DateFormat, InvoiceStatus, InvoiceType, Language } from '@invoice-builder/contracts';
import { invoicesApi } from '../../../shared/api/invoicesApi';
import { getApi } from '../../../shared/api/restApi';
import { store } from '../../../state/configureStore';
import { setSettings } from '../../../state/pageSlice';
import { ReportsPage } from '../index';

vi.mock('../../../shared/api/restApi', () => ({ getApi: vi.fn(), isWebMode: () => true }));

describe('ReportsPage', () => {
  const mockApi = { getAllInvoices: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
    mockApi.getAllInvoices.mockResolvedValue({ success: true, data: [] });
    vi.mocked(getApi).mockReturnValue(mockApi as never);
  });

  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>
      <I18nextProvider i18n={i18n}>{children}</I18nextProvider>
    </Provider>
  );

  it('retrieves invoices and shows the empty overview state', async () => {
    render(<ReportsPage />, { wrapper });

    await waitFor(() => expect(mockApi.getAllInvoices).toHaveBeenCalled());
    expect(await screen.findByText(i18n.t('reports.title'))).toBeInTheDocument();
    expect(await screen.findByText(i18n.t('reports.noItems'))).toBeInTheDocument();
  });

  describe('aged receivables', () => {
    // Noon on 15 June 2026, so the default period is 17 May to 15 June 2026.
    const today = new Date(2026, 5, 15, 12, 0);

    const invoice = (overrides: Partial<Invoice>): Invoice =>
      ({
        invoiceType: InvoiceType.invoice,
        status: InvoiceStatus.unpaid,
        isArchived: false,
        taxRate: 0,
        discountAmountCents: '0',
        surchargeAmountCents: '0',
        shippingFeeCents: '0',
        invoicePayments: [],
        invoiceItems: [
          {
            itemId: 1,
            quantity: '1',
            taxRate: 0,
            invoiceItemSnapshot: { parentInvoiceItemId: 1, itemName: 'Work', unitPriceCents: '12500' }
          }
        ],
        ...overrides
      }) as Invoice;
    const dollars = { currencyCode: 'USD', currencySymbol: '$', currencySubunit: 100 };
    const euros = { currencyCode: 'EUR', currencySymbol: '€', currencySubunit: 100 };

    const newPaidInDollars = invoice({
      id: 1,
      clientId: 1,
      invoiceClientSnapshot: { clientName: 'Acme' },
      status: InvoiceStatus.paid,
      issuedAt: '2026-06-01',
      paidAt: '2026-06-02',
      currencyId: 1,
      invoiceCurrencySnapshot: dollars
    });
    const oldUnpaidInEuros = invoice({
      id: 2,
      clientId: 2,
      invoiceClientSnapshot: { clientName: 'Slow Payer' },
      issuedAt: '2025-11-01',
      dueDate: '2025-12-01',
      currencyId: 2,
      invoiceCurrencySnapshot: euros
    });

    const renderWith = (invoices: Invoice[]) => {
      mockApi.getAllInvoices.mockResolvedValue({ success: true, data: invoices });
      render(<ReportsPage />, { wrapper });
    };
    const currencySelect = () => screen.getAllByRole('combobox')[1];
    const amountsOf = (row: HTMLElement) =>
      within(row)
        .getAllByRole('cell')
        .map(cell => cell.textContent);

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'], now: today });
      store.dispatch(invoicesApi.util.resetApiState());
      store.dispatch(
        setSettings({
          id: 1,
          language: Language.en,
          amountFormat: AmountFormat.enUS,
          dateFormat: DateFormat.yyyyMMddDash,
          isDarkMode: false,
          shouldIncludeYear: false,
          shouldIncludeMonth: false,
          shouldIncludeBusinessName: false,
          quotesON: true,
          styleProfilesON: false,
          ublON: false,
          xrechnungON: false,
          receiptPrintingOn: false,
          presetsON: false,
          reportsON: true,
          createdAt: '',
          updatedAt: ''
        })
      );
    });

    afterEach(() => {
      cleanup();
      store.dispatch(invoicesApi.util.resetApiState());
      vi.useRealTimers();
    });

    it('shows a currency that only has debts older than the selected period', async () => {
      renderWith([oldUnpaidInEuros]);

      const table = await screen.findByRole('table', { name: 'Aged receivables' });
      expect(
        within(table)
          .getAllByRole('columnheader')
          .map(header => header.textContent)
      ).toEqual([
        'Client',
        'Not yet due',
        '1–30 days late',
        '31–60 days late',
        '61–90 days late',
        'Over 90 days late',
        'No due date',
        'Total'
      ]);
      // 1 December 2025 to 15 June 2026 is 196 days.
      const amounts = ['0.00', '0.00', '0.00', '0.00', '125.00', '0.00', '125.00'];
      const rowOf = (name: string) => within(table).getByRole('rowheader', { name }).closest('tr')!;
      expect(amountsOf(rowOf('Slow Payer'))).toEqual(amounts);
      expect(amountsOf(rowOf('Total'))).toEqual(amounts);
      expect(table).toHaveAccessibleDescription(/as of 2026-06-15/);
      // The period itself is still reported as empty.
      expect(screen.getByText(i18n.t('reports.noItems'))).toBeInTheDocument();
    });

    it('starts with a currency used in the period and keeps the chosen one when the filters change', async () => {
      const user = userEvent.setup();
      renderWith([oldUnpaidInEuros, newPaidInDollars]);

      expect(await screen.findByText('Nothing is owed in USD.')).toBeInTheDocument();
      expect(currencySelect()).toHaveTextContent('USD');

      await user.click(currencySelect());
      await user.click(await screen.findByRole('option', { name: 'EUR' }));
      expect(await screen.findByRole('rowheader', { name: 'Slow Payer' })).toBeInTheDocument();

      await user.click(screen.getAllByRole('combobox')[0]);
      await user.click(await screen.findByRole('option', { name: i18n.t('reports.dateTypePaidAt') }));
      await user.click(screen.getAllByRole('combobox')[2]);
      await user.click(await screen.findByRole('option', { name: i18n.t('reports.thisYear') }));
      expect(currencySelect()).toHaveTextContent('EUR');
      expect(screen.getByRole('rowheader', { name: 'Slow Payer' })).toBeInTheDocument();
    });
  });
});
