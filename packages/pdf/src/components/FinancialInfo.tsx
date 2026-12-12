import type { InvoiceAdd } from '@invoice-builder/contracts';
import { Text, View } from '@react-pdf/renderer';
import { memo, useMemo, type FC } from 'react';
import {
  DiscountType,
  InvoiceItemTaxType,
  InvoiceStatus,
  InvoiceTaxType,
  InvoiceType,
  Language,
  amountInAlgerianFrenchWords
} from '@invoice-builder/contracts';

import { getFinancialData } from '../utils.js';
import type { PdfSettings } from '../types.js';
import { DEFAULT_FONT_SIZES, FONT_SIZES, PDF_STYLES } from './constant.js';

interface PropsLabels {
  subTotalLabel: string;
  discountLabel: string;
  surchargeLabel: string;
  incLabel: string;
  taxLabel: string;
  taxExclusivePerItemLabel: string;
  taxInclusivePerItemLabel: string;
  shippingFeeLabel: string;
  totalLabel: string;
  paidLabel: string;
  balanceDueLabel: string;
}
interface Props {
  invoiceForm?: InvoiceAdd;
  storeSettings?: PdfSettings;
  labels: PropsLabels;
  align?: 'start' | 'center' | 'end';
}
const FinancialInfoComponent: FC<Props> = ({ invoiceForm, storeSettings, labels, align = 'end' }) => {
  const financialTextAlign = {
    textAlign: align === 'start' ? 'left' : align === 'center' ? 'center' : 'right'
  } as const;
  const financialValueAlign = align === 'end' ? PDF_STYLES.alignEnd : PDF_STYLES.alignStart;
  const {
    formattedTotalTaxAmount,
    formattedSubTotalAmount,
    totalAmountFormatted,
    discountAmountFormatted,
    shippingAmountFormatted,
    surchargeAmountFormatted,
    totalAmountPaidFormatted,
    balanceDueFormatted,
    withholdingAmountFormatted,
    fiscalStampAmountFormatted,
    shippingAmount,
    surchargeAmount,
    discountAmount,
    withholdingAmount,
    fiscalStampAmount,
    totalTax,
    totalAmountPaid,
    totalAmount
  } = useMemo(
    () =>
      getFinancialData({
        storeSettings,
        currencySymbol: invoiceForm?.invoiceCurrencySnapshot?.currencySymbol,
        currencyCode: invoiceForm?.invoiceCurrencySnapshot?.currencyCode,
        currencySubunit: invoiceForm?.invoiceCurrencySnapshot?.currencySubunit ?? 0,
        currencyFormat: invoiceForm?.currencyFormat,
        invoiceItems: invoiceForm?.invoiceItems ?? [],
        discountType: invoiceForm?.discountType,
        discountAmount: Number(invoiceForm?.discountAmountCents ?? 0),
        discountPercent: invoiceForm?.discountPercent,
        taxRate: invoiceForm?.taxRate ?? 0,
        shippingAmount: Number(invoiceForm?.shippingFeeCents ?? 0),
        surchargeType: invoiceForm?.surchargeType,
        surchargeAmount: Number(invoiceForm?.surchargeAmountCents ?? 0),
        surchargePercent: invoiceForm?.surchargePercent,
        taxType: invoiceForm?.taxType,
        invoicePayments: invoiceForm?.invoicePayments ?? [],
        withholdingRate: invoiceForm?.withholdingRate,
        fiscalStampEnabled: invoiceForm?.fiscalStampEnabled
      }),
    [storeSettings, invoiceForm]
  );

  const {
    subTotalLabel,
    discountLabel,
    surchargeLabel,
    incLabel,
    taxLabel,
    taxExclusivePerItemLabel,
    taxInclusivePerItemLabel,
    shippingFeeLabel,
    totalLabel,
    paidLabel,
    balanceDueLabel
  } = labels;

  const hasPerItemTaxExclusive = useMemo(
    () => invoiceForm?.invoiceItems?.some(item => item.taxType === InvoiceItemTaxType.exclusive),
    [invoiceForm]
  );

  const hasPerItemTaxInclusive = useMemo(
    () => invoiceForm?.invoiceItems?.some(item => item.taxType === InvoiceItemTaxType.inclusive),
    [invoiceForm]
  );
  const shouldShowAlgerianAmountInWords =
    invoiceForm?.invoiceBusinessSnapshot?.businessCountryCode?.toUpperCase() === 'DZ' &&
    invoiceForm?.invoiceCurrencySnapshot?.currencyCode?.toUpperCase() === 'DZD' &&
    invoiceForm?.language === Language.fr;

  return (
    <View style={PDF_STYLES.w50}>
      {(discountAmount > 0 || Math.abs(totalTax) > 0 || shippingAmount > 0 || surchargeAmount > 0) && (
        <View style={[PDF_STYLES.row, PDF_STYLES.pb5]}>
          <View style={PDF_STYLES.flexGrow} />
          <View style={[PDF_STYLES.row, PDF_STYLES.w100, financialTextAlign]}>
            <View
              style={[
                PDF_STYLES.regularBold,
                PDF_STYLES.w50,
                {
                  fontSize: FONT_SIZES[invoiceForm?.invoiceCustomization?.fontSize ?? DEFAULT_FONT_SIZES].regularBold
                }
              ]}
            >
              <Text>{subTotalLabel}</Text>
            </View>
            <View
              style={[
                PDF_STYLES.regularBold,
                PDF_STYLES.w50,
                financialValueAlign,
                {
                  fontSize: FONT_SIZES[invoiceForm?.invoiceCustomization?.fontSize ?? DEFAULT_FONT_SIZES].regularBold
                }
              ]}
            >
              <Text>{formattedSubTotalAmount}</Text>
            </View>
          </View>
        </View>
      )}

      {discountAmount > 0 && (
        <View style={[PDF_STYLES.row, PDF_STYLES.pb5]}>
          <View style={PDF_STYLES.flexGrow} />
          <View style={[PDF_STYLES.row, PDF_STYLES.w100, financialTextAlign]}>
            <View
              style={[
                PDF_STYLES.regular,
                PDF_STYLES.w50,
                {
                  fontSize: FONT_SIZES[invoiceForm?.invoiceCustomization?.fontSize ?? DEFAULT_FONT_SIZES].regular
                }
              ]}
            >
              <Text>
                {invoiceForm?.discountType === DiscountType.percentage &&
                  `${discountLabel} (${invoiceForm?.discountPercent}%)`}

                {invoiceForm?.discountType !== DiscountType.percentage && discountLabel}
              </Text>
            </View>
            <View
              style={[
                PDF_STYLES.regular,
                PDF_STYLES.w50,
                financialValueAlign,
                {
                  fontSize: FONT_SIZES[invoiceForm?.invoiceCustomization?.fontSize ?? DEFAULT_FONT_SIZES].regular
                }
              ]}
            >
              <Text>{discountAmountFormatted}</Text>
            </View>
          </View>
        </View>
      )}

      {Math.abs(totalTax) > 0 && (
        <View style={[PDF_STYLES.row, PDF_STYLES.pb5]}>
          <View style={PDF_STYLES.flexGrow} />
          <View style={[PDF_STYLES.row, PDF_STYLES.w100, financialTextAlign]}>
            <View
              style={[
                PDF_STYLES.regular,
                PDF_STYLES.w50,
                {
                  fontSize: FONT_SIZES[invoiceForm?.invoiceCustomization?.fontSize ?? DEFAULT_FONT_SIZES].regular
                }
              ]}
            >
              <Text>
                {(invoiceForm?.taxType === InvoiceTaxType.deducted ||
                  invoiceForm?.taxType === InvoiceTaxType.exclusive) &&
                  (invoiceForm.taxName
                    ? `${invoiceForm?.taxName} (${invoiceForm?.taxRate}%)`
                    : `${taxLabel} (${invoiceForm?.taxRate ?? 0}%)`)}
                {invoiceForm?.taxType === InvoiceTaxType.inclusive &&
                  (invoiceForm.taxName
                    ? `${invoiceForm?.taxName} (${incLabel} ${invoiceForm?.taxRate}%)`
                    : `${taxLabel} (${incLabel} ${invoiceForm?.taxRate}%)`)}
                {hasPerItemTaxExclusive && taxExclusivePerItemLabel}
                {hasPerItemTaxInclusive && taxInclusivePerItemLabel}
                {!hasPerItemTaxExclusive &&
                  !hasPerItemTaxInclusive &&
                  !invoiceForm?.taxType &&
                  `${taxLabel} (${invoiceForm?.taxRate ?? 0}%)`}
              </Text>
            </View>
            <View
              style={[
                PDF_STYLES.regular,
                PDF_STYLES.w50,
                financialValueAlign,
                {
                  fontSize: FONT_SIZES[invoiceForm?.invoiceCustomization?.fontSize ?? DEFAULT_FONT_SIZES].regular
                }
              ]}
            >
              <Text>{formattedTotalTaxAmount}</Text>
            </View>
          </View>
        </View>
      )}

      {shippingAmount > 0 && (
        <View style={[PDF_STYLES.row, PDF_STYLES.pb5]}>
          <View style={PDF_STYLES.flexGrow} />
          <View style={[PDF_STYLES.row, PDF_STYLES.w100, financialTextAlign]}>
            <View
              style={[
                PDF_STYLES.regular,
                PDF_STYLES.w50,
                {
                  fontSize: FONT_SIZES[invoiceForm?.invoiceCustomization?.fontSize ?? DEFAULT_FONT_SIZES].regular
                }
              ]}
            >
              <Text>{shippingFeeLabel}</Text>
            </View>
            <View
              style={[
                PDF_STYLES.regular,
                PDF_STYLES.w50,
                financialValueAlign,
                {
                  fontSize: FONT_SIZES[invoiceForm?.invoiceCustomization?.fontSize ?? DEFAULT_FONT_SIZES].regular
                }
              ]}
            >
              <Text>{shippingAmountFormatted}</Text>
            </View>
          </View>
        </View>
      )}

      {surchargeAmount > 0 && (
        <View style={[PDF_STYLES.row, PDF_STYLES.pb5]}>
          <View style={PDF_STYLES.flexGrow} />
          <View style={[PDF_STYLES.row, PDF_STYLES.w100, financialTextAlign]}>
            <View
              style={[
                PDF_STYLES.regular,
                PDF_STYLES.w50,
                {
                  fontSize: FONT_SIZES[invoiceForm?.invoiceCustomization?.fontSize ?? DEFAULT_FONT_SIZES].regular
                }
              ]}
            >
              <Text>
                {invoiceForm?.surchargeType === DiscountType.percentage &&
                  `${surchargeLabel} (${invoiceForm?.surchargePercent}%)`}

                {invoiceForm?.surchargeType !== DiscountType.percentage && surchargeLabel}
              </Text>
            </View>
            <View
              style={[
                PDF_STYLES.regular,
                PDF_STYLES.w50,
                financialValueAlign,
                {
                  fontSize: FONT_SIZES[invoiceForm?.invoiceCustomization?.fontSize ?? DEFAULT_FONT_SIZES].regular
                }
              ]}
            >
              <Text>{surchargeAmountFormatted}</Text>
            </View>
          </View>
        </View>
      )}

      {withholdingAmount > 0 && (
        <View style={[PDF_STYLES.row, PDF_STYLES.pb5]}>
          <View style={PDF_STYLES.flexGrow} />
          <View style={[PDF_STYLES.row, PDF_STYLES.w100, financialTextAlign]}>
            <View style={[PDF_STYLES.regular, PDF_STYLES.w50]}>
              <Text>Retenue à la source</Text>
            </View>
            <View style={[PDF_STYLES.regular, PDF_STYLES.w50, financialValueAlign]}>
              <Text>{withholdingAmountFormatted}</Text>
            </View>
          </View>
        </View>
      )}

      {fiscalStampAmount > 0 && (
        <View style={[PDF_STYLES.row, PDF_STYLES.pb5]}>
          <View style={PDF_STYLES.flexGrow} />
          <View style={[PDF_STYLES.row, PDF_STYLES.w100, financialTextAlign]}>
            <View style={[PDF_STYLES.regular, PDF_STYLES.w50]}>
              <Text>Timbre fiscal</Text>
            </View>
            <View style={[PDF_STYLES.regular, PDF_STYLES.w50, financialValueAlign]}>
              <Text>{fiscalStampAmountFormatted}</Text>
            </View>
          </View>
        </View>
      )}

      {(discountAmount > 0 ||
        Math.abs(totalTax) > 0 ||
        shippingAmount > 0 ||
        surchargeAmount > 0 ||
        withholdingAmount > 0 ||
        fiscalStampAmount > 0) && (
        <View style={[PDF_STYLES.row, PDF_STYLES.pt5, PDF_STYLES.pb5]}>
          <View style={PDF_STYLES.flexGrow} />
          <View style={[PDF_STYLES.border, PDF_STYLES.w100, financialTextAlign]} />
        </View>
      )}

      {(totalAmountPaid > 0 ||
        invoiceForm?.status === InvoiceStatus.paid ||
        invoiceForm?.invoiceType === InvoiceType.quotation) && (
        <View style={[PDF_STYLES.row, PDF_STYLES.pb5]}>
          <View style={PDF_STYLES.flexGrow} />
          <View style={[PDF_STYLES.row, PDF_STYLES.w100, financialTextAlign]}>
            <View
              style={[
                PDF_STYLES.regularBold,
                PDF_STYLES.w50,
                {
                  fontSize: FONT_SIZES[invoiceForm?.invoiceCustomization?.fontSize ?? DEFAULT_FONT_SIZES].regularBold
                }
              ]}
            >
              <Text>{totalLabel}</Text>
            </View>
            <View
              style={[
                PDF_STYLES.regularBold,
                PDF_STYLES.w50,
                financialValueAlign,
                { fontSize: FONT_SIZES[invoiceForm?.invoiceCustomization?.fontSize ?? DEFAULT_FONT_SIZES].regularBold }
              ]}
            >
              <Text>{totalAmountFormatted}</Text>
            </View>
          </View>
        </View>
      )}

      {totalAmountPaid > 0 &&
        invoiceForm?.invoiceType === InvoiceType.invoice &&
        invoiceForm?.status !== InvoiceStatus.paid && (
          <View style={[PDF_STYLES.row, PDF_STYLES.pb5]}>
            <View style={PDF_STYLES.flexGrow} />
            <View style={[PDF_STYLES.row, PDF_STYLES.w100, financialTextAlign]}>
              <View
                style={[
                  PDF_STYLES.regular,
                  PDF_STYLES.w50,
                  { fontSize: FONT_SIZES[invoiceForm?.invoiceCustomization?.fontSize ?? DEFAULT_FONT_SIZES].regular }
                ]}
              >
                <Text>{paidLabel}</Text>
              </View>
              <View
                style={[
                  PDF_STYLES.regular,
                  PDF_STYLES.w50,
                  financialValueAlign,
                  { fontSize: FONT_SIZES[invoiceForm?.invoiceCustomization?.fontSize ?? DEFAULT_FONT_SIZES].regular }
                ]}
              >
                <Text>{totalAmountPaidFormatted}</Text>
              </View>
            </View>
          </View>
        )}

      {invoiceForm?.invoiceType === InvoiceType.invoice && invoiceForm?.status !== InvoiceStatus.paid && (
        <View style={[PDF_STYLES.row, PDF_STYLES.pb5]}>
          <View style={PDF_STYLES.flexGrow} />
          <View style={[PDF_STYLES.row, PDF_STYLES.w100, financialTextAlign]}>
            <View
              style={[
                PDF_STYLES.regularBold,
                PDF_STYLES.w50,
                { fontSize: FONT_SIZES[invoiceForm?.invoiceCustomization?.fontSize ?? DEFAULT_FONT_SIZES].regularBold }
              ]}
            >
              <Text>{balanceDueLabel}</Text>
            </View>
            <View
              style={[
                PDF_STYLES.regularBold,
                PDF_STYLES.w50,
                financialValueAlign,
                {
                  color: invoiceForm?.invoiceCustomization?.color,
                  fontSize: FONT_SIZES[invoiceForm?.invoiceCustomization?.fontSize ?? DEFAULT_FONT_SIZES].regularBold
                }
              ]}
            >
              <Text>{balanceDueFormatted}</Text>
            </View>
          </View>
        </View>
      )}
      {shouldShowAlgerianAmountInWords && (
        <Text style={[PDF_STYLES.regular, { paddingTop: 6 }]}>
          Arrêtée la présente facture à la somme de {amountInAlgerianFrenchWords(totalAmount)}.
        </Text>
      )}
    </View>
  );
};
export const FinancialInfo = memo(FinancialInfoComponent);
