import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import {
  Autocomplete,
  Box,
  Dialog,
  DialogContent,
  FormControl,
  FormControlLabel,
  FormHelperText,
  FormLabel,
  Grid,
  Radio,
  RadioGroup,
  TextField,
  Tooltip
} from '@mui/material';
import { memo, useCallback, useEffect, useState, type FC } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from '../../../../i18n';
import { useGetCustomHeadersQuery } from '../../../../shared/api/invoicesApi';
import { AmountInput } from '../../../../shared/components/inputs/amountInput/AmountInput';
import { ModalAppBar } from '../../../../shared/components/layout/modalAppBar/ModalAppBar';
import type { CustomField, CustomFieldMeta, InvoiceType } from '@invoice-builder/contracts';
import { Alignment, DiscountType } from '@invoice-builder/contracts';

import { useForm } from '../../../../shared/hooks/form/useForm';
import type { ItemForm } from '../../../../shared/types/invoice';
import { validators } from '../../../../shared/utils/validatorFunctions';
import { useAppDispatch, useAppSelector } from '../../../../state/configureStore';
import { addToast, disableLoadingCursor, enableLoadingCursor, selectSettings } from '../../../../state/pageSlice';

interface Props {
  isOpen: boolean;
  type: InvoiceType;
  headerOptions: CustomFieldMeta[];
  currQuantity?: string;
  currUnitPrice?: number;
  customField?: CustomField;
  currDiscountType?: DiscountType;
  currDiscountAmount?: number;
  currDiscountPercent?: number;
  onCancel?: () => void;
  onSave?: (data: ItemForm) => void;
}
const EMPTY_CUSTOM_HEADERS: CustomFieldMeta[] = [];

const ItemMetadataSetterComponent: FC<Props> = ({
  isOpen,
  type,
  headerOptions,
  currQuantity,
  currUnitPrice,
  customField,
  currDiscountType,
  currDiscountAmount,
  currDiscountPercent,
  onCancel = () => {},
  onSave = () => {}
}) => {
  const { t } = useTranslation();
  const storeSettings = useAppSelector(selectSettings);
  const [isFormValid, setIsFormValid] = useState(true);
  const { form, setForm, update } = useForm<ItemForm>({
    quantity: Number(currQuantity ?? 1),
    header: customField?.header ?? undefined,
    value: customField?.value ?? undefined,
    sortOrder: customField?.sortOrder ?? undefined,
    alignment: customField?.alignment ?? undefined,
    unitPrice: Number(currUnitPrice ?? 0),
    discountType: currDiscountType,
    discountAmount: currDiscountAmount ?? 0,
    discountPercent: currDiscountPercent ?? 0
  });
  const discountTypeOptions = [
    { label: t('invoices.none'), value: undefined },
    { label: t('invoices.fixed'), value: DiscountType.fixed },
    { label: t('invoices.percentage'), value: DiscountType.percentage }
  ];
  const [errors, setErrors] = useState({
    quantity: false,
    unitPrice: false,
    header: false,
    sortOrder: false,
    value: false,
    alignment: false
  });
  const [touched, setTouched] = useState({
    header: false,
    sortOrder: false,
    value: false,
    alignment: false
  });

  const dispatch = useAppDispatch();
  const [customHeaders, setCustomHeaders] = useState<CustomFieldMeta[]>([]);
  const {
    data: retrievedHeaderData,
    isLoading: isHeadersLoading,
    isFetching: isHeadersFetching,
    isError: isHeadersError,
    error: headersError
  } = useGetCustomHeadersQuery(type, { skip: !isOpen });
  const retrievedHeaders = retrievedHeaderData ?? EMPTY_CUSTOM_HEADERS;

  useEffect(() => {
    const unique = [...new Map([...headerOptions, ...retrievedHeaders].map(h => [h.header, h])).values()];
    setCustomHeaders(unique);
  }, [headerOptions, retrievedHeaders]);

  useEffect(() => {
    if (!isHeadersError) return;
    const { message, key } = (headersError as { message?: string; key?: string }) ?? {};
    if (message) {
      dispatch(addToast({ message: i18n.exists(message) ? t(message) : message, severity: 'error' }));
    } else if (key) {
      dispatch(addToast({ message: t(key), severity: 'error' }));
    }
  }, [dispatch, headersError, isHeadersError, t]);

  useEffect(() => {
    if (!isHeadersLoading && !isHeadersFetching) return;
    dispatch(enableLoadingCursor());
    return () => {
      dispatch(disableLoadingCursor());
    };
  }, [dispatch, isHeadersFetching, isHeadersLoading]);

  const isAnyMetadataPresent = useCallback(() => {
    return (
      (form.header !== undefined && form.header !== '') ||
      (form.value !== undefined && form.value !== '') ||
      form.sortOrder !== undefined ||
      form.alignment !== undefined
    );
  }, [form]);

  const validateField = (field: keyof typeof errors, value: string) => {
    if (!validators.required(value) && (field === 'quantity' || field === 'unitPrice')) {
      setErrors(e => ({ ...e, [field]: true }));
    } else {
      setErrors(e => ({ ...e, [field]: false }));
    }
  };

  useEffect(() => {
    const metadataRequired = isAnyMetadataPresent();

    if (!metadataRequired) {
      setErrors(e => ({ ...e, header: false, value: false, sortOrder: false, alignment: false }));
      return;
    }

    const headerStr = form.header ?? '';
    const valueStr = form.value ?? '';
    const sortOrderStr = form.sortOrder != undefined ? String(form.sortOrder) : '';
    const alignmentStr = form.alignment ?? '';

    setErrors(e => ({
      ...e,
      header: touched.header ? !validators.required(headerStr) : false,
      value: touched.value ? !validators.required(valueStr) : false,
      sortOrder: touched.sortOrder ? !validators.required(sortOrderStr) : false,
      alignment: touched.alignment ? !validators.required(alignmentStr) : false
    }));
  }, [isAnyMetadataPresent, form, touched]);

  useEffect(() => {
    const valid = (() => {
      if (form.quantity === undefined) return false;
      if (form.unitPrice === undefined) return false;
      if (form.discountType === DiscountType.fixed && form.discountAmount === undefined) return false;
      if (form.discountType === DiscountType.percentage && form.discountPercent === undefined) return false;

      const header = form.header;
      const value = form.value;
      const sortOrder = form.sortOrder;
      const alignment = form.alignment;

      const bothEmpty =
        (header === undefined || header === '') &&
        (value === undefined || value === '') &&
        sortOrder === undefined &&
        alignment === undefined;

      const bothFilled =
        typeof header === 'string' &&
        header.trim() !== '' &&
        typeof value === 'string' &&
        value.trim() !== '' &&
        sortOrder != undefined &&
        alignment != undefined;

      return bothEmpty || bothFilled;
    })();

    setIsFormValid(valid);
  }, [form]);

  useEffect(() => {
    if (isOpen)
      setForm({
        quantity: Number(currQuantity ?? 1),
        header: customField?.header ?? undefined,
        value: customField?.value ?? undefined,
        sortOrder: customField?.sortOrder ?? undefined,
        alignment: customField?.alignment ?? undefined,
        unitPrice: Number(currUnitPrice ?? 0),
        discountType: currDiscountType,
        discountAmount: currDiscountAmount ?? 0,
        discountPercent: currDiscountPercent ?? 0
      });
  }, [
    currDiscountAmount,
    currDiscountPercent,
    currDiscountType,
    currQuantity,
    currUnitPrice,
    customField,
    isOpen,
    setForm
  ]);

  useEffect(() => {
    if (isOpen) {
      setTouched({ header: false, sortOrder: false, value: false, alignment: false });
      setErrors(e => ({ ...e, header: false, value: false, sortOrder: false, alignment: false }));
    }
  }, [isOpen]);

  return (
    <Dialog open={isOpen} onClose={onCancel}>
      <ModalAppBar
        title={t('invoices.addItem')}
        description={t('common.fieldRequired')}
        isFormValid={isFormValid}
        formData={form}
        onClose={onCancel}
        onSave={data => {
          onSave(data as ItemForm);
          setErrors({
            unitPrice: false,
            quantity: false,
            header: false,
            sortOrder: false,
            value: false,
            alignment: false
          });
        }}
      />
      <DialogContent sx={{ minWidth: '300px' }}>
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, md: 6 }}>
            <AmountInput
              required={true}
              label={t('invoices.quantity')}
              value={form.quantity}
              error={errors.quantity}
              helperText={errors.quantity ? t('common.fieldRequired') : ''}
              decimalScale={3}
              onChange={e => {
                update('quantity', e);
                validateField('quantity', e != undefined ? e.toString() : '');
              }}
            />
          </Grid>
          {storeSettings && (
            <Grid size={{ xs: 12, md: 6 }}>
              <AmountInput
                required={true}
                amountFormat={storeSettings?.amountFormat}
                label={t('common.amount')}
                value={form.unitPrice}
                error={errors.unitPrice}
                helperText={errors.unitPrice ? t('common.fieldRequired') : ''}
                onChange={e => {
                  update('unitPrice', e);
                  validateField('unitPrice', (e ?? '').toString());
                }}
              />
            </Grid>
          )}
          <Grid size={{ xs: 12, md: 6 }}>
            <Autocomplete
              fullWidth
              options={discountTypeOptions}
              getOptionLabel={option => option.label}
              disableClearable={true}
              value={discountTypeOptions.find(opt => opt.value === form.discountType) ?? discountTypeOptions[0]}
              onChange={(_e, newValue) => {
                update('discountType', newValue.value);
                update('discountAmount', 0);
                update('discountPercent', 0);
              }}
              renderInput={params => <TextField {...params} label={t('invoices.discount')} />}
              freeSolo={false}
            />
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            {form.discountType === DiscountType.fixed && (
              <AmountInput
                required={true}
                amountFormat={storeSettings?.amountFormat}
                label={t('invoices.fixed')}
                value={form.discountAmount}
                error={form.discountAmount === undefined}
                helperText={form.discountAmount === undefined ? t('common.fieldRequired') : ''}
                onChange={e => update('discountAmount', e)}
              />
            )}
            {form.discountType === DiscountType.percentage && (
              <AmountInput
                required={true}
                max={100}
                decimalScale={2}
                label={t('invoices.percentage')}
                value={form.discountPercent}
                error={form.discountPercent === undefined}
                helperText={form.discountPercent === undefined ? t('common.fieldRequired') : ''}
                onChange={e => update('discountPercent', e)}
              />
            )}
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <Autocomplete
              freeSolo
              options={customHeaders.map(item => item.header)}
              value={form.header ?? ''}
              renderInput={params => (
                <TextField
                  {...params}
                  error={errors.header}
                  helperText={errors.header ? t('common.fieldRequired') : ''}
                  placeholder={t('invoices.customFieldHeaderPlaceholder')}
                  label={
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                      {t('invoices.customFieldHeader')}
                      {isAnyMetadataPresent() && ' *'}
                      <Tooltip title={t('invoices.customFieldHeaderTooltip')}>
                        <InfoOutlinedIcon fontSize="small" sx={{ color: 'action.active', cursor: 'pointer' }} />
                      </Tooltip>
                    </Box>
                  }
                  variant="outlined"
                />
              )}
              onChange={(_e, newValue) => {
                update('header', newValue ?? '');
                setTouched(s => ({ ...s, header: true }));

                const specific = customHeaders.find(item => item.header === newValue);
                if (specific) {
                  update('sortOrder', specific.sortOrder);
                  update('alignment', specific.alignment);
                  setTouched(s => ({ ...s, alignment: true, sortOrder: true }));
                }
              }}
            />
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <TextField
              label={t('invoices.customFieldValue')}
              fullWidth
              value={form.value ?? ''}
              error={errors.value}
              helperText={errors.value ? t('common.fieldRequired') : ''}
              required={isAnyMetadataPresent()}
              onChange={e => {
                update('value', e.target.value);
                setTouched(s => ({ ...s, value: true }));
              }}
            />
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <AmountInput
              required={isAnyMetadataPresent()}
              label={t('invoices.sortOrder')}
              value={form.sortOrder}
              error={errors.sortOrder}
              helperText={errors.sortOrder ? t('common.fieldRequired') : ''}
              onChange={e => {
                update('sortOrder', e);
                setTouched(s => ({ ...s, sortOrder: true }));
              }}
            />
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <FormControl component="fieldset" error={errors.alignment}>
              <FormLabel component="legend" required={isAnyMetadataPresent()}>
                {t('invoices.customFieldAlignment')}
              </FormLabel>
              <RadioGroup
                row
                value={form.alignment ?? ''}
                onChange={(_e, newValue) => {
                  if (form.alignment === newValue) {
                    update('alignment', undefined);
                  } else {
                    update('alignment', newValue as Alignment);
                  }
                  setTouched(s => ({ ...s, alignment: true }));
                }}
              >
                <FormControlLabel
                  onClick={e => {
                    e.preventDefault();
                    if (form.alignment === Alignment.left) update('alignment', undefined);
                    else update('alignment', Alignment.left);
                    setTouched(s => ({ ...s, alignment: true }));
                  }}
                  value={Alignment.left}
                  control={<Radio />}
                  label={Alignment.left}
                />
                <FormControlLabel
                  onClick={e => {
                    e.preventDefault();
                    if (form.alignment === Alignment.center) update('alignment', undefined);
                    else update('alignment', Alignment.center);
                    setTouched(s => ({ ...s, alignment: true }));
                  }}
                  value={Alignment.center}
                  control={<Radio />}
                  label={Alignment.center}
                />
                <FormControlLabel
                  onClick={e => {
                    e.preventDefault();
                    if (form.alignment === Alignment.right) update('alignment', undefined);
                    else update('alignment', Alignment.right);
                    setTouched(s => ({ ...s, alignment: true }));
                  }}
                  value={Alignment.right}
                  control={<Radio />}
                  label={Alignment.right}
                />
              </RadioGroup>
              <FormHelperText>{errors.alignment ? t('common.fieldRequired') : ''}</FormHelperText>
            </FormControl>
          </Grid>
        </Grid>
      </DialogContent>
    </Dialog>
  );
};
export const ItemMetadataSetter = memo(ItemMetadataSetterComponent);
