import type { Invoice, Preset, StyleProfileAdd } from '@invoice-builder/contracts';
import {
  FontFamily,
  InvoiceStatus,
  InvoiceType,
  Language,
  PageFormat,
  SizeType,
  TableHeaderStyle,
  TableRowStyle
} from '@invoice-builder/contracts';
import { memo, useCallback, useDeferredValue, useEffect, useRef, useState, useTransition, type FC } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from '../../i18n';
import { useAddStyleProfileMutation } from '../../shared/api/styleProfilesApi';
import type { InvoiceFromData, StyleProfileFromData } from '../../shared/types/formData';

import { InvoiceFormMode } from '../../shared/enums/invoiceFormMode';

import { useFormDirtyCheck } from '../../shared/hooks/form/useFormDirtyCheck';

import { useAppDispatch, useAppSelector } from '../../state/configureStore';
import { DEFAULT_TABLE_FIELD_SORT_ORDERS } from '../../state/constant';
import { addToast, disableLoadingCursor, enableLoadingCursor, selectSettings } from '../../state/pageSlice';
import { InvoiceForm } from './Form/index';
import { InvoicesPreview } from './Preview';

interface Props {
  invoice?: Invoice;
  type: InvoiceType;
  mode: InvoiceFormMode;
  handleChange?: (data: { invoice: InvoiceFromData; isFormValid: boolean; description?: string }) => void;
  handleDelete?: (id: number) => void;
  handleDuplicate?: (id: number, invoiceType: InvoiceType) => void;
  preset?: Preset;
}
const InvoiceFormComponent: FC<Props> = ({
  type,
  mode,
  handleChange = () => {},
  invoice,
  handleDelete = () => {},
  handleDuplicate = () => {},
  preset
}) => {
  const [invoiceForm, setInvoiceForm] = useState<InvoiceFromData | undefined>(undefined);
  const [isFormValid, setIsFormValid] = useState(false);
  const debounceTimerRef = useRef<number | undefined>(undefined);
  const [, startTransition] = useTransition();
  const dispatch = useAppDispatch();
  const storeSettings = useAppSelector(selectSettings);
  const { t } = useTranslation();
  const initialFormRef = useRef<InvoiceFromData | undefined>(undefined);

  const [addStyleProfile, { isLoading: isAddingStyleProfile }] = useAddStyleProfileMutation();

  useEffect(() => {
    if (!isAddingStyleProfile) return;
    dispatch(enableLoadingCursor());
    return () => {
      dispatch(disableLoadingCursor());
    };
  }, [isAddingStyleProfile, dispatch]);

  const checkFormValid = useCallback(() => {
    if (
      invoiceForm?.businessId !== undefined &&
      invoiceForm?.clientId !== undefined &&
      invoiceForm?.currencyId !== undefined &&
      invoiceForm?.layoutId !== undefined &&
      invoiceForm?.issuedAt !== undefined &&
      invoiceForm?.invoiceNumber !== undefined &&
      invoiceForm?.language !== undefined &&
      invoiceForm?.invoiceItems &&
      invoiceForm?.invoiceItems.length > 0
    ) {
      setIsFormValid(true);
    } else {
      setIsFormValid(false);
    }
  }, [invoiceForm]);

  useFormDirtyCheck(invoiceForm, initialFormRef);

  useEffect(() => {
    startTransition(() => {
      const initial = invoice
        ? {
            ...invoice
          }
        : {
            invoiceType: type,
            status: type === InvoiceType.quotation ? InvoiceStatus.open : InvoiceStatus.unpaid,
            taxRate: 0,
            withholdingRate: 0,
            fiscalStampEnabled: false,
            isArchived: false,
            discountAmountCents: '0',
            discountPercent: 0,
            shippingFeeCents: '0',
            surchargeAmountCents: '0',
            surchargePercent: 0,
            invoiceItems: [],
            invoicePayments: [],
            invoiceAttachments: [],
            language: storeSettings?.language ?? Language.fr,
            invoiceCustomization: {
              color: '#006400',
              logoSize: SizeType.medium,
              fontSize: SizeType.medium,
              fontFamily: FontFamily.roboto,
              tableHeaderStyle: TableHeaderStyle.light,
              tableRowStyle: TableRowStyle.classic,
              pageFormat: PageFormat.a4,
              labelUpperCase: false,
              showQuantity: true,
              showUnit: true,
              showRowNo: true,
              showItemDescriptions: false,
              fieldSortOrders: DEFAULT_TABLE_FIELD_SORT_ORDERS,
              pdfTexts: undefined
            }
          };

      initialFormRef.current = initial;
      setInvoiceForm(initial);
    });
  }, [invoice, type, storeSettings?.language, startTransition]);

  const deferredInvoiceForm = useDeferredValue(invoiceForm);

  const handleSaveProfile = useCallback(
    async (data: StyleProfileFromData) => {
      const result = await addStyleProfile(data as StyleProfileAdd);
      if ('error' in result && result.error) {
        const { message, key } = (result.error as { message?: string; key?: string }) ?? {};
        if (message) {
          dispatch(addToast({ message: i18n.exists(message) ? t(message) : message, severity: 'error' }));
        } else if (key) {
          dispatch(addToast({ message: t(key), severity: 'error' }));
        }
        return;
      }
      if ('data' in result && result.data) {
        const newRowStyleProfile = result.data;
        setInvoiceForm(current =>
          current
            ? {
                ...current,
                invoiceStyleProfileSnapshot: {
                  ...current.invoiceStyleProfileSnapshot,
                  styleProfileName: newRowStyleProfile.name
                },
                styleProfilesId: newRowStyleProfile.id
              }
            : current
        );
      }
    },
    [addStyleProfile, dispatch, t]
  );

  useEffect(() => {
    if (!preset) return;
    const presetLayoutSchema = preset.layoutSchema ? preset.layoutSchema : undefined;

    startTransition(() => {
      setInvoiceForm(current => {
        if (!current) return current;

        return {
          ...current,
          businessId: preset.businessId ?? current.businessId,
          invoiceBusinessSnapshot: preset.businessName
            ? {
                ...current?.invoiceBusinessSnapshot,
                parentInvoiceId: current?.id,
                businessName: preset.businessName ?? current.invoiceBusinessSnapshot?.businessName,
                businessAddress: preset.businessAddress ?? current.invoiceBusinessSnapshot?.businessAddress,
                businessRole: preset.businessRole ?? current.invoiceBusinessSnapshot?.businessRole,
                businessShortName: preset.businessShortName! ?? current.invoiceBusinessSnapshot?.businessShortName,
                businessEmail: preset.businessEmail ?? current.invoiceBusinessSnapshot?.businessEmail,
                businessPhone: preset.businessPhone ?? current.invoiceBusinessSnapshot?.businessPhone,
                businessAdditional: preset.businessAdditional ?? current.invoiceBusinessSnapshot?.businessAdditional,
                businessLogo: preset.businessLogo ?? current.invoiceBusinessSnapshot?.businessLogo,
                businessFileSize: preset.businessFileSize ?? current.invoiceBusinessSnapshot?.businessFileSize,
                businessFileType: preset.businessFileType ?? current.invoiceBusinessSnapshot?.businessFileType,
                businessFileName: preset.businessFileName ?? current.invoiceBusinessSnapshot?.businessFileName,
                businessVatCode: preset.businessVatCode ?? current.invoiceBusinessSnapshot?.businessVatCode,
                businessCommercialRegisterNumber:
                  preset.businessCommercialRegisterNumber ??
                  current.invoiceBusinessSnapshot?.businessCommercialRegisterNumber,
                businessTaxIdentificationNumber:
                  preset.businessTaxIdentificationNumber ??
                  current.invoiceBusinessSnapshot?.businessTaxIdentificationNumber,
                businessStatisticalIdentificationNumber:
                  preset.businessStatisticalIdentificationNumber ??
                  current.invoiceBusinessSnapshot?.businessStatisticalIdentificationNumber,
                businessTaxArticleNumber:
                  preset.businessTaxArticleNumber ?? current.invoiceBusinessSnapshot?.businessTaxArticleNumber,
                businessAutoEntrepreneurRegistrationNumber:
                  preset.businessAutoEntrepreneurRegistrationNumber ??
                  current.invoiceBusinessSnapshot?.businessAutoEntrepreneurRegistrationNumber,
                businessCountryCode: preset.businessCountryCode ?? current.invoiceBusinessSnapshot?.businessCountryCode,
                businessCode: preset.businessCode ?? current.invoiceBusinessSnapshot?.businessCode,
                businessPeppolEndpointId:
                  preset.businessPeppolEndpointId ?? current.invoiceBusinessSnapshot?.businessPeppolEndpointId,
                businessPeppolEndpointSchemeId:
                  preset.businessPeppolEndpointSchemeId ??
                  current.invoiceBusinessSnapshot?.businessPeppolEndpointSchemeId
              }
            : undefined,
          clientId: preset.clientId ?? current.clientId,
          invoiceClientSnapshot: preset.clientName
            ? {
                ...current?.invoiceClientSnapshot,
                parentInvoiceId: current?.id,
                clientName: preset.clientName ?? current.invoiceClientSnapshot?.clientName,
                clientAddress: preset.clientAddress ?? current.invoiceClientSnapshot?.clientAddress,
                clientEmail: preset.clientEmail ?? current.invoiceClientSnapshot?.clientEmail,
                clientPhone: preset.clientPhone ?? current.invoiceClientSnapshot?.clientPhone,
                clientCode: preset.clientCode ?? current.invoiceClientSnapshot?.clientCode,
                clientAdditional: preset.clientAdditional ?? current.invoiceClientSnapshot?.clientAdditional,
                clientVatCode: preset.clientVatCode ?? current.invoiceClientSnapshot?.clientVatCode,
                clientCommercialRegisterNumber:
                  preset.clientCommercialRegisterNumber ??
                  current.invoiceClientSnapshot?.clientCommercialRegisterNumber,
                clientTaxIdentificationNumber:
                  preset.clientTaxIdentificationNumber ?? current.invoiceClientSnapshot?.clientTaxIdentificationNumber,
                clientStatisticalIdentificationNumber:
                  preset.clientStatisticalIdentificationNumber ??
                  current.invoiceClientSnapshot?.clientStatisticalIdentificationNumber,
                clientTaxArticleNumber:
                  preset.clientTaxArticleNumber ?? current.invoiceClientSnapshot?.clientTaxArticleNumber,
                clientAutoEntrepreneurRegistrationNumber:
                  preset.clientAutoEntrepreneurRegistrationNumber ??
                  current.invoiceClientSnapshot?.clientAutoEntrepreneurRegistrationNumber,
                clientCountryCode: preset.clientCountryCode ?? current.invoiceClientSnapshot?.clientCountryCode,
                clientPeppolEndpointId:
                  preset.clientPeppolEndpointId ?? current.invoiceClientSnapshot?.clientPeppolEndpointId,
                clientPeppolEndpointSchemeId:
                  preset.clientPeppolEndpointSchemeId ?? current.invoiceClientSnapshot?.clientPeppolEndpointSchemeId,
                clientBuyerReference: preset.clientBuyerReference ?? current.invoiceClientSnapshot?.clientBuyerReference
              }
            : undefined,
          bankId: preset.bankId ?? current.bankId,
          invoiceBankSnapshot: preset.bankLabel
            ? {
                ...current?.invoiceBankSnapshot,
                parentInvoiceId: current?.id,
                name: preset.bankLabel ?? current.invoiceBankSnapshot?.name,
                bankName: preset.bankName ?? current.invoiceBankSnapshot?.bankName,
                accountNumber: preset.accountNumber ?? current.invoiceBankSnapshot?.accountNumber,
                swiftCode: preset.swiftCode ?? current.invoiceBankSnapshot?.swiftCode,
                address: preset.address ?? current.invoiceBankSnapshot?.address,
                branchCode: preset.branchCode ?? current.invoiceBankSnapshot?.branchCode,
                type: preset.type ?? current.invoiceBankSnapshot?.type,
                routingNumber: preset.routingNumber ?? current.invoiceBankSnapshot?.routingNumber,
                sortOrder: preset.sortOrder ?? current.invoiceBankSnapshot?.sortOrder,
                accountHolder: preset.accountHolder ?? current.invoiceBankSnapshot?.accountHolder,
                qrCode: preset.qrCode ?? current.invoiceBankSnapshot?.qrCode,
                qrCodeFileSize: preset.qrCodeFileSize ?? current.invoiceBankSnapshot?.qrCodeFileSize,
                qrCodeFileType: preset.qrCodeFileType ?? current.invoiceBankSnapshot?.qrCodeFileType,
                qrCodeFileName: preset.qrCodeFileName ?? current.invoiceBankSnapshot?.qrCodeFileName
              }
            : undefined,
          currencyFormat: preset.currencyFormat ?? current.currencyFormat,
          currencyId: preset.currencyId ?? current.currencyId,
          invoiceCurrencySnapshot: preset.currencyCode
            ? {
                ...current?.invoiceCurrencySnapshot,
                parentInvoiceId: current.id,
                currencyCode: preset.currencyCode ?? current.invoiceCurrencySnapshot?.currencyCode,
                currencySymbol: preset.currencySymbol! ?? current.invoiceCurrencySnapshot?.currencySymbol,
                currencySubunit: preset.currencySubunit! ?? current.invoiceCurrencySnapshot?.currencySubunit
              }
            : undefined,
          styleProfilesId: preset.styleProfilesId ?? current.styleProfilesId,
          layoutId: preset.layoutId ?? current.layoutId,
          invoiceLayoutSnapshot:
            preset.layoutId !== undefined && presetLayoutSchema
              ? {
                  ...current?.invoiceLayoutSnapshot,
                  parentInvoiceId: current.id,
                  layoutSchema: presetLayoutSchema
                }
              : current.invoiceLayoutSnapshot,
          invoiceStyleProfileSnapshot: preset.styleProfileName
            ? {
                ...current?.invoiceStyleProfileSnapshot,
                parentInvoiceId: current.id,
                styleProfileName: preset.styleProfileName ?? current.invoiceStyleProfileSnapshot?.styleProfileName
              }
            : undefined,
          invoiceCustomization: preset.styleProfileName
            ? {
                ...current?.invoiceCustomization,
                parentInvoiceId: current.id,
                color: preset.styleProfileColor ?? current.invoiceCustomization?.color,
                logoSize: preset.styleProfileLogoSize ?? current.invoiceCustomization?.logoSize,
                fontSize: preset.styleProfileFontSize ?? current.invoiceCustomization?.fontSize,
                fontFamily: preset.styleProfileFontFamily ?? current.invoiceCustomization?.fontFamily,
                tableHeaderStyle: preset.styleProfileTableHeaderStyle ?? current.invoiceCustomization?.tableHeaderStyle,
                tableRowStyle: preset.styleProfileTableRowStyle ?? current.invoiceCustomization?.tableRowStyle,
                pageFormat: preset.styleProfilePageFormat ?? current.invoiceCustomization?.pageFormat,
                labelUpperCase: preset.styleProfileLabelUpperCase ?? current.invoiceCustomization?.labelUpperCase,
                watermarkFileName:
                  preset.styleProfileWatermarkFileName ?? current.invoiceCustomization?.watermarkFileName,
                watermarkFileType:
                  preset.styleProfileWatermarkFileType ?? current.invoiceCustomization?.watermarkFileType,
                watermarkFileSize:
                  preset.styleProfileWatermarkFileSize ?? current.invoiceCustomization?.watermarkFileSize,
                watermarkFileData:
                  preset.styleProfileWatermarkFileData ?? current.invoiceCustomization?.watermarkFileData,
                paidWatermarkFileName:
                  preset.styleProfilePaidWatermarkFileName ?? current.invoiceCustomization?.paidWatermarkFileName,
                paidWatermarkFileType:
                  preset.styleProfilePaidWatermarkFileType ?? current.invoiceCustomization?.paidWatermarkFileType,
                paidWatermarkFileSize:
                  preset.styleProfilePaidWatermarkFileSize ?? current.invoiceCustomization?.paidWatermarkFileSize,
                paidWatermarkFileData:
                  preset.styleProfilePaidWatermarkFileData ?? current.invoiceCustomization?.paidWatermarkFileData,
                showQuantity: preset.styleProfileShowQuantity ?? current.invoiceCustomization?.showQuantity,
                showUnit: preset.styleProfileShowUnit ?? current.invoiceCustomization?.showUnit,
                showRowNo: preset.styleProfileShowRowNo ?? current.invoiceCustomization?.showRowNo,
                showItemDescriptions: preset.styleProfileShowItemDescriptions ?? false,
                fieldSortOrders:
                  preset.styleProfileFieldSortOrders ??
                  current.invoiceCustomization?.fieldSortOrders ??
                  DEFAULT_TABLE_FIELD_SORT_ORDERS,
                pdfTexts: preset.styleProfilePdfTexts ?? current.invoiceCustomization?.pdfTexts
              }
            : undefined,
          customerNotes: preset.customerNotes ?? current.customerNotes,
          thanksNotes: preset.thanksNotes ?? current.thanksNotes,
          termsConditionNotes: preset.termsConditionNotes ?? current.termsConditionNotes,
          language: preset.language ?? current.language,
          signatureData: preset.signatureData ?? current.signatureData,
          signatureSize: preset.signatureSize ?? current.signatureSize,
          signatureType: preset.signatureType ?? current.signatureType,
          signatureName: preset.signatureName ?? current.signatureName
        };
      });
    });
  }, [preset, startTransition]);

  useEffect(() => {
    checkFormValid();
  }, [invoiceForm, checkFormValid]);

  useEffect(() => {
    if (!invoiceForm) return;

    if (debounceTimerRef.current !== undefined) {
      window.clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = window.setTimeout(() => {
      handleChange({
        invoice: invoiceForm,
        isFormValid,
        description: invoiceForm.layoutId == null ? t('common.layoutRequired') : t('common.invalidForm')
      });
    }, 250);

    return () => {
      if (debounceTimerRef.current !== undefined) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, [invoiceForm, isFormValid, t, handleChange]);

  if (mode === InvoiceFormMode.edit) {
    return (
      <InvoiceForm
        type={type}
        setInvoiceForm={setInvoiceForm}
        invoiceForm={deferredInvoiceForm}
        handleDelete={handleDelete}
        handleDuplicate={handleDuplicate}
      />
    );
  }

  return (
    <InvoicesPreview
      setInvoiceForm={setInvoiceForm}
      invoiceForm={deferredInvoiceForm}
      onSaveProfile={handleSaveProfile}
    />
  );
};

export const Form = memo(InvoiceFormComponent);
