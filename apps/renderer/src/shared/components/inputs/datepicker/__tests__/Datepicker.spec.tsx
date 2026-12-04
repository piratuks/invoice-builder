import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import { DateFormat } from '@invoice-builder/contracts';
import i18n from '../../../../../i18n';
import { Datepicker } from '../Datepicker';

const wrapper = ({ children }: { children: ReactNode }) => <I18nextProvider i18n={i18n}>{children}</I18nextProvider>;

describe('Datepicker', () => {
  it('shows the stored instant as a local date, like the invoice PDF', () => {
    const originalTZ = process.env.TZ;
    process.env.TZ = 'America/Los_Angeles';
    try {
      // 30 Nov 17:00 in Los Angeles
      const { container } = render(
        <Datepicker label="Issued" value="2026-12-01T01:00:00.000Z" format={DateFormat.yyyyMMddDash} />,
        {
          wrapper
        }
      );

      expect(container.querySelector('input')?.value).toBe('2026-11-30');
    } finally {
      process.env.TZ = originalTZ;
    }
  });
});
