import { Box, Grid, SwipeableDrawer, TextField, useMediaQuery, useTheme } from '@mui/material';
import { memo, useEffect, useState, type FC } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from '../../../../i18n';
import { useLazyGetNextSequenceQuery } from '../../../../shared/api/invoicesApi';
import { Datepicker } from '../../../../shared/components/inputs/datepicker/Datepicker';
import { PageHeader } from '../../../../shared/components/layout/pageHeader/PageHeader';
import { InvoiceType } from '@invoice-builder/contracts';

import { useForm } from '../../../../shared/hooks/form/useForm';
import type { InvoiceInfo } from '../../../../shared/types/invoice';
import { validators } from '../../../../shared/utils/validatorFunctions';
import { useAppDispatch, useAppSelector } from '../../../../state/configureStore';
import { addToast, disableLoadingCursor, enableLoadingCursor, selectSettings } from '../../../../state/pageSlice';

interface Props {
  isOpen: boolean;
  information: InvoiceInfo;
  onClose?: () => void;
  onOpen?: () => void;
  onClick?: (data: InvoiceInfo) => void;
}

export const shouldAutoFillInvoiceNumber = (
  currentInvoiceNumber: string | undefined,
  nextSequence: string | undefined
): nextSequence is string => {
  return (
    nextSequence != undefined &&
    (currentInvoiceNumber == undefined || currentInvoiceNumber === '') &&
    currentInvoiceNumber !== nextSequence
  );
};

const InvoiceInformationDropdownComponent: FC<Props> = ({ isOpen, onClose, onOpen, onClick, information }) => {
  const { t } = useTranslation();
  const storeSettings = useAppSelector(selectSettings);
  const theme = useTheme();
  const isDesktop = useMediaQuery(theme.breakpoints.up('md'));
  const { form, setForm, update } = useForm<InvoiceInfo>({
    issuedAt: information?.issuedAt ?? new Date().toISOString(),
    invoiceNumber: information?.invoiceNumber ?? '',
    useSuggestedInvoiceNumber: information?.useSuggestedInvoiceNumber,
    orderNumber: information?.orderNumber ?? '',
    dueDate: information?.dueDate ?? '',
    invoicePrefix: information.id ? (information?.invoicePrefix ?? '') : (storeSettings?.invoicePrefix ?? ''),
    invoiceSuffix: information.id ? (information?.invoiceSuffix ?? '') : (storeSettings?.invoiceSuffix ?? '')
  });
  const [errors, setErrors] = useState({
    issuedAt: false,
    invoiceNumber: false
  });
  const [isFormValid, setIsFormValid] = useState(false);
  const dispatch = useAppDispatch();

  const [retrieveSequence, { isFetching: isSequenceFetching }] = useLazyGetNextSequenceQuery();

  const validateField = (field: keyof typeof errors, value: string) => {
    if (!validators.required(value) && (field === 'invoiceNumber' || field === 'issuedAt')) {
      setErrors(e => ({ ...e, [field]: true }));
    } else {
      setErrors(e => ({ ...e, [field]: false }));
    }
  };

  useEffect(() => {
    if (form.invoiceNumber == undefined || form.invoiceNumber === '') {
      void retrieveSequence({
        businessId: information.businessId ?? -1,
        clientId: information.clientId ?? -1,
        invoiceType: information.invoiceType ?? InvoiceType.invoice
      })
        .unwrap()
        .then(data => {
          const nextSequence = data?.formattedSequence;
          setForm(currentForm => {
            if (!shouldAutoFillInvoiceNumber(currentForm.invoiceNumber, nextSequence)) return currentForm;
            setErrors(e => ({ ...e, invoiceNumber: false }));
            return { ...currentForm, invoiceNumber: nextSequence, useSuggestedInvoiceNumber: !information.id };
          });
        })
        .catch(error => {
          const { message, key } = (error as { message?: string; key?: string }) ?? {};
          if (message) {
            dispatch(addToast({ message: i18n.exists(message) ? t(message) : message, severity: 'error' }));
          } else if (key) {
            dispatch(addToast({ message: t(key), severity: 'error' }));
          }
        });
    }

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [information.businessId, information.clientId]);

  useEffect(() => {
    if (!isSequenceFetching) return;
    dispatch(enableLoadingCursor());
    return () => {
      dispatch(disableLoadingCursor());
    };
  }, [dispatch, isSequenceFetching]);

  useEffect(() => {
    setForm({
      issuedAt: information?.issuedAt ?? new Date().toISOString(),
      invoiceNumber: information?.invoiceNumber ?? '',
      useSuggestedInvoiceNumber: information?.useSuggestedInvoiceNumber,
      orderNumber: information?.orderNumber ?? '',
      dueDate: information?.dueDate,
      invoicePrefix: information.id ? (information?.invoicePrefix ?? '') : (storeSettings?.invoicePrefix ?? ''),
      invoiceSuffix: information.id ? (information?.invoiceSuffix ?? '') : (storeSettings?.invoiceSuffix ?? '')
    });
  }, [information, setForm, storeSettings]);

  useEffect(() => {
    const valid =
      typeof form.issuedAt !== 'undefined' &&
      form.issuedAt?.trim() !== '' &&
      !errors.issuedAt &&
      form.invoiceNumber?.trim() !== '' &&
      !errors.invoiceNumber;

    setIsFormValid(valid);
  }, [form, errors]);

  return (
    <>
      <SwipeableDrawer
        anchor="bottom"
        open={isOpen}
        onClose={() => onClose?.()}
        onOpen={() => onOpen?.()}
        slotProps={{
          paper: {
            sx: {
              maxWidth: isDesktop ? '40%' : '100%',
              height: isDesktop ? '50%' : '80%',
              mx: 'auto',
              borderTopLeftRadius: 16,
              borderTopRightRadius: 16,
              borderBottomLeftRadius: 0,
              borderBottomRightRadius: 0,
              p: 3
            }
          }
        }}
      >
        <Box sx={{ mb: 2 }}>
          <PageHeader
            title={
              information.invoiceType === InvoiceType.quotation ? t('invoices.quoteInfo') : t('invoices.invoiceInfo')
            }
            showBack={false}
            showSave={true}
            formData={form}
            isFormValid={isFormValid}
            onSave={data => {
              onClick?.(data as InvoiceInfo);
            }}
          />
        </Box>

        <Grid container spacing={2}>
          <Grid size={{ xs: 12, md: 4 }}>
            <TextField
              label={
                information.invoiceType === InvoiceType.quotation ? t('common.quotePrefix') : t('common.invoicePrefix')
              }
              fullWidth
              value={form.invoicePrefix}
              onChange={e => {
                update('invoicePrefix', e.target.value);
              }}
            />
          </Grid>
          <Grid size={{ xs: 12, md: 4 }}>
            <TextField
              label={
                information.invoiceType === InvoiceType.quotation ? t('common.quoteNumber') : t('common.invoiceNumber')
              }
              fullWidth
              required
              value={form.invoiceNumber}
              error={errors.invoiceNumber}
              helperText={errors.invoiceNumber ? t('common.fieldRequired') : ''}
              onChange={e => {
                const invoiceNumber = e.target.value;
                setForm(prev => ({ ...prev, invoiceNumber, useSuggestedInvoiceNumber: false }));
                validateField('invoiceNumber', e.target.value);
              }}
            />
          </Grid>
          <Grid size={{ xs: 12, md: 4 }}>
            <TextField
              label={
                information.invoiceType === InvoiceType.quotation ? t('common.quoteSuffix') : t('common.invoiceSuffix')
              }
              fullWidth
              value={form.invoiceSuffix}
              onChange={e => {
                update('invoiceSuffix', e.target.value);
              }}
            />
          </Grid>

          {storeSettings && (
            <Grid size={{ xs: 12, md: 6 }}>
              <Datepicker
                label={`${t('common.issuedAt')}`}
                error={errors.issuedAt}
                required={true}
                value={form.issuedAt}
                format={storeSettings.dateFormat}
                onChange={value => {
                  update('issuedAt', value);
                  validateField('issuedAt', value ?? '');
                }}
              />
            </Grid>
          )}
          {storeSettings && (
            <Grid size={{ xs: 12, md: 6 }}>
              <Datepicker
                label={`${t('common.dueDate')}`}
                value={form.dueDate}
                format={storeSettings.dateFormat}
                onChange={value => {
                  update('dueDate', value);
                }}
              />
            </Grid>
          )}
          <Grid size={{ xs: 12 }}>
            <TextField
              label={t('common.orderNumber')}
              fullWidth
              value={form.orderNumber ?? ''}
              helperText={storeSettings?.ublON || storeSettings?.xrechnungON ? t('common.orderNumberHelper') : ''}
              onChange={e => {
                update('orderNumber', e.target.value);
              }}
            />
          </Grid>
        </Grid>
      </SwipeableDrawer>
    </>
  );
};

export const InvoiceInformationDropdown = memo(InvoiceInformationDropdownComponent);
