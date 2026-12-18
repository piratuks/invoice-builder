import { describe, it, expect, vi } from 'vitest';
import type { InvoiceFromData } from '../../../../shared/types/formData';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { Provider } from 'react-redux';
import i18n from '../../../../i18n';
import { DiscountType, InvoiceStatus, InvoiceType } from '@invoice-builder/contracts';

import type { SignatureForm } from '../../../../shared/types/invoice';
import { store } from '../../../../state/configureStore';
import { NotesSelector } from '../NotesSelector';
import { SignatureSelector } from '../SignatureSelector';
import { StatusSelector } from '../StatusSelector';

vi.mock('../Dropdowns/NoteDropdown', () => ({
  NoteDropdown: ({ onClick }: { onClick: (value: string) => void }) => (
    <button type="button" onClick={() => onClick('Updated note')}>
      save-note
    </button>
  )
}));

vi.mock('../Dropdowns/SignatureDropdown', () => ({
  SignatureDropdown: ({ onClick }: { onClick: (value: SignatureForm) => void }) => (
    <button type="button" onClick={() => onClick({ data: undefined, name: 'Signer', type: 'png', size: 1 })}>
      save-signature
    </button>
  )
}));

vi.mock('../../../../shared/components/inputs/uploadImage/UploadImage', () => ({
  UploadImage: ({ onUpload }: { onUpload: (file?: Blob, filename?: string) => void }) => (
    <button type="button" onClick={() => onUpload()}>
      clear-signature
    </button>
  )
}));

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <Provider store={store}>
    <I18nextProvider i18n={i18n}>{children}</I18nextProvider>
  </Provider>
);

const invoice = {
  invoiceType: InvoiceType.invoice,
  status: InvoiceStatus.unpaid,
  taxRate: 0,
  invoiceItems: [],
  invoicePayments: [],
  discountAmountCents: '0',
  shippingFeeCents: '0'
} as unknown as InvoiceFromData;

describe('invoice form selectors', () => {
  it('routes each note type to its matching callback', async () => {
    const user = userEvent.setup();
    const onCustomer = vi.fn();
    const onThanks = vi.fn();
    const onTerms = vi.fn();
    render(
      <NotesSelector
        data={{ customerNotes: 'Customer', thanksNotes: 'Thanks', termsConditionNotes: 'Terms' }}
        onCustomerNotesChanged={onCustomer}
        onThanksNotesChanged={onThanks}
        onTermsConditionsNotesChanged={onTerms}
      />,
      { wrapper }
    );

    for (const label of ['CUSTOMER NOTE', 'THANK YOU NOTE', 'TERMS & CONDITIONS']) {
      await user.click(screen.getByText(label));
      await user.click(screen.getByRole('button', { name: /save-note/i }));
    }

    expect(onCustomer).toHaveBeenCalledWith('Updated note');
    expect(onThanks).toHaveBeenCalledWith('Updated note');
    expect(onTerms).toHaveBeenCalledWith('Updated note');
  });

  it('updates invoice and archive statuses', async () => {
    const user = userEvent.setup();
    const onStatus = vi.fn();
    const onArchived = vi.fn();
    const { rerender } = render(
      <StatusSelector invoiceForm={invoice} onStatusChanged={onStatus} onArchivedChanged={onArchived} />,
      { wrapper }
    );

    await user.click(screen.getByRole('switch', { name: /mark as closed/i }));
    await user.click(screen.getByRole('switch', { name: /mark as paid/i }));

    expect(onStatus).toHaveBeenCalledWith(InvoiceStatus.closed);

    rerender(
      <StatusSelector
        invoiceForm={{ ...invoice, status: InvoiceStatus.closed }}
        onStatusChanged={onStatus}
        onArchivedChanged={onArchived}
      />
    );
    await user.click(screen.getByRole('switch', { name: /mark as closed/i }));
    await user.click(screen.getByRole('switch', { name: /archived/i }));

    expect(onStatus).toHaveBeenCalledWith(InvoiceStatus.unpaid);
    expect(onArchived).toHaveBeenCalledWith(true);
  });

  describe('status after switching off paid or closed', () => {
    // One item of 100.00 (10000 cents), no tax, discount or shipping.
    const pricedInvoice = (paidCents: number[], extra: Partial<InvoiceFromData> = {}) =>
      ({
        ...invoice,
        invoiceItems: [{ quantity: 1, taxRate: 0, invoiceItemSnapshot: { unitPriceCents: '10000' } }],
        invoicePayments: paidCents.map((amountCents, index) => ({ id: index + 1, amountCents })),
        ...extra
      }) as unknown as InvoiceFromData;

    const switchOff = async (form: InvoiceFromData, switchName: RegExp) => {
      const user = userEvent.setup();
      const onStatus = vi.fn();
      render(<StatusSelector invoiceForm={form} onStatusChanged={onStatus} onArchivedChanged={vi.fn()} />, {
        wrapper
      });
      await user.click(screen.getByRole('switch', { name: switchName }));
      expect(onStatus).toHaveBeenCalledTimes(1);
      return onStatus.mock.calls[0][0] as InvoiceStatus;
    };

    it.each([
      { paid: [], expected: InvoiceStatus.unpaid, why: 'nothing paid, 100.00 due' },
      { paid: [3000], expected: InvoiceStatus.partiallyPaid, why: '30.00 paid, 70.00 due' },
      { paid: [5000], expected: InvoiceStatus.partiallyPaid, why: '50.00 paid, 50.00 due' },
      { paid: [6000], expected: InvoiceStatus.partiallyPaid, why: '60.00 paid, 40.00 due' },
      { paid: [4000, 5000], expected: InvoiceStatus.partiallyPaid, why: '90.00 paid in two parts, 10.00 due' },
      { paid: [9999], expected: InvoiceStatus.partiallyPaid, why: '99.99 paid, 0.01 due' },
      { paid: [10000], expected: InvoiceStatus.paid, why: '100.00 paid, nothing due' },
      { paid: [12000], expected: InvoiceStatus.paid, why: '120.00 paid, overpaid' }
    ])('returns $expected when $why', async ({ paid, expected }) => {
      const form = pricedInvoice(paid, { status: InvoiceStatus.paid });
      expect(await switchOff(form, /mark as paid/i)).toBe(expected);
    });

    it('uses the same rule when a closed invoice is reopened', async () => {
      const form = pricedInvoice([6000], { status: InvoiceStatus.closed });
      expect(await switchOff(form, /mark as closed/i)).toBe(InvoiceStatus.partiallyPaid);
    });

    it('counts a surcharge as part of what is due', async () => {
      // 100.00 item + 20.00 fixed surcharge = 120.00; 100.00 paid leaves 20.00 due.
      const form = pricedInvoice([10000], {
        status: InvoiceStatus.paid,
        surchargeType: DiscountType.fixed,
        surchargeAmountCents: '2000',
        surchargePercent: 0
      });
      expect(await switchOff(form, /mark as paid/i)).toBe(InvoiceStatus.partiallyPaid);
    });

    it('returns open for a quotation whatever was paid', async () => {
      const form = pricedInvoice([6000], { status: InvoiceStatus.closed, invoiceType: InvoiceType.quotation });
      expect(await switchOff(form, /mark as closed/i)).toBe(InvoiceStatus.open);
    });
  });

  it('opens signature editing and clears an existing signature', async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn();
    render(
      <SignatureSelector
        data={{ signatureName: 'Old', signatureType: 'png', signatureData: new Uint8Array([1]) }}
        onEdit={onEdit}
      />,
      {
        wrapper
      }
    );

    await user.click(screen.getByText('SIGNATURE'));
    await user.click(screen.getByRole('button', { name: /save-signature/i }));
    await user.click(screen.getByRole('button', { name: /clear-signature/i }));

    expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ name: 'Signer' }));
    expect(onEdit).toHaveBeenCalledWith({ data: undefined, size: undefined, type: undefined, name: undefined });
  });
});
