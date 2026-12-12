import type { HeaderBlock } from '@invoice-builder/contracts';
import { Text, View } from '@react-pdf/renderer';
import { memo, type FC } from 'react';
import type { InvoiceAdd } from '@invoice-builder/contracts';

import { DEFAULT_FONT_SIZES, FONT_SIZES, PDF_STYLES } from './constant.js';

interface Props {
  invoiceForm?: InvoiceAdd;
  textAlign?: HeaderBlock['textAlign'];
}
const BusinessInfoComponent: FC<Props> = ({ invoiceForm, textAlign }) => {
  const business = invoiceForm?.invoiceBusinessSnapshot;
  const algerianIdentifiers = [
    ['RC', business?.businessCommercialRegisterNumber],
    ['NIF', business?.businessTaxIdentificationNumber],
    ['NIS', business?.businessStatisticalIdentificationNumber],
    ['AI', business?.businessTaxArticleNumber],
    ['N° d’immatriculation', business?.businessAutoEntrepreneurRegistrationNumber]
  ].filter((entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1].trim() !== '');

  return (
    <View
      style={[PDF_STYLES.gap4, textAlign ? { width: '100%', alignItems: 'stretch', textAlign } : PDF_STYLES.alignStart]}
    >
      <Text
        style={[
          PDF_STYLES.business,
          { fontSize: FONT_SIZES[invoiceForm?.invoiceCustomization?.fontSize ?? DEFAULT_FONT_SIZES].business }
        ]}
      >
        {invoiceForm?.invoiceBusinessSnapshot?.businessName}
      </Text>
      {invoiceForm?.invoiceBusinessSnapshot?.businessRole && (
        <Text
          style={[
            PDF_STYLES.businessText,
            { fontSize: FONT_SIZES[invoiceForm?.invoiceCustomization?.fontSize ?? DEFAULT_FONT_SIZES].businessText }
          ]}
        >
          {invoiceForm?.invoiceBusinessSnapshot?.businessRole}
        </Text>
      )}
      {invoiceForm?.invoiceBusinessSnapshot?.businessAddress && (
        <Text
          style={[
            PDF_STYLES.businessText,
            {
              fontSize: FONT_SIZES[invoiceForm?.invoiceCustomization?.fontSize ?? DEFAULT_FONT_SIZES].businessText
            }
          ]}
        >
          {invoiceForm?.invoiceBusinessSnapshot?.businessAddress}
        </Text>
      )}
      {invoiceForm?.invoiceBusinessSnapshot?.businessEmail && (
        <Text
          style={[
            PDF_STYLES.businessText,
            {
              fontSize: FONT_SIZES[invoiceForm?.invoiceCustomization?.fontSize ?? DEFAULT_FONT_SIZES].businessText
            }
          ]}
        >
          {invoiceForm?.invoiceBusinessSnapshot?.businessEmail}
        </Text>
      )}
      {invoiceForm?.invoiceBusinessSnapshot?.businessPhone && (
        <Text
          style={[
            PDF_STYLES.businessText,
            {
              fontSize: FONT_SIZES[invoiceForm?.invoiceCustomization?.fontSize ?? DEFAULT_FONT_SIZES].businessText
            }
          ]}
        >
          {invoiceForm?.invoiceBusinessSnapshot?.businessPhone}
        </Text>
      )}
      {invoiceForm?.invoiceBusinessSnapshot?.businessCode && (
        <Text
          style={[
            PDF_STYLES.businessText,
            {
              fontSize: FONT_SIZES[invoiceForm?.invoiceCustomization?.fontSize ?? DEFAULT_FONT_SIZES].businessText
            }
          ]}
        >
          {invoiceForm?.invoiceBusinessSnapshot?.businessCode}
        </Text>
      )}
      {invoiceForm?.invoiceBusinessSnapshot?.businessVatCode && (
        <Text
          style={[
            PDF_STYLES.businessText,
            {
              fontSize: FONT_SIZES[invoiceForm?.invoiceCustomization?.fontSize ?? DEFAULT_FONT_SIZES].businessText
            }
          ]}
        >
          {invoiceForm?.invoiceBusinessSnapshot?.businessVatCode}
        </Text>
      )}
      {algerianIdentifiers.map(([label, value]) => (
        <Text
          key={label}
          style={[
            PDF_STYLES.businessText,
            {
              fontSize: FONT_SIZES[invoiceForm?.invoiceCustomization?.fontSize ?? DEFAULT_FONT_SIZES].businessText
            }
          ]}
        >
          {label}: {value}
        </Text>
      ))}
      {invoiceForm?.invoiceBusinessSnapshot?.businessAdditional && (
        <Text
          style={[
            PDF_STYLES.businessText,
            {
              fontSize: FONT_SIZES[invoiceForm?.invoiceCustomization?.fontSize ?? DEFAULT_FONT_SIZES].businessText
            }
          ]}
        >
          {invoiceForm?.invoiceBusinessSnapshot?.businessAdditional}
        </Text>
      )}
    </View>
  );
};
export const BusinessInfo = memo(BusinessInfoComponent);
