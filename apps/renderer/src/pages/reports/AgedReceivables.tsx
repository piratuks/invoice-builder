import {
  Box,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableFooter,
  TableHead,
  TableRow,
  Typography,
  useTheme
} from '@mui/material';
import { memo, useId, type FC } from 'react';
import { useTranslation } from 'react-i18next';
import { formatAmount, formatDate } from '@invoice-builder/pdf/formatFunctions';
import type { AgedReceivables as AgedReceivablesData, ReceivablesByAge } from '../../shared/types/invoice';
import { useAppSelector } from '../../state/configureStore';
import { selectSettings } from '../../state/pageSlice';

interface Props {
  currencyCode: string;
  asOf: Date;
  data?: AgedReceivablesData;
}

const COLUMNS: { key: keyof ReceivablesByAge; label: string }[] = [
  { key: 'notYetDue', label: 'reports.notYetDue' },
  { key: 'days1To30', label: 'reports.days1To30' },
  { key: 'days31To60', label: 'reports.days31To60' },
  { key: 'days61To90', label: 'reports.days61To90' },
  { key: 'daysOver90', label: 'reports.daysOver90' },
  { key: 'noDueDate', label: 'reports.noDueDate' },
  { key: 'total', label: 'common.total' }
];

const AgedReceivablesComponent: FC<Props> = ({ currencyCode, asOf, data }) => {
  const theme = useTheme();
  const { t } = useTranslation();
  const storeSettings = useAppSelector(selectSettings);
  const titleId = useId();
  const infoId = useId();

  const renderAmounts = (amounts: ReceivablesByAge, isTotalRow = false) =>
    COLUMNS.map(({ key }) => (
      <TableCell
        key={key}
        align="right"
        sx={{
          whiteSpace: 'nowrap',
          fontSize: 'body2.fontSize',
          fontWeight: isTotalRow || key === 'total' ? 700 : undefined,
          color: amounts[key] === 0 ? theme.palette.text.secondary : theme.palette.text.primary
        }}
      >
        {formatAmount(amounts[key], storeSettings?.amountFormat)}
      </TableCell>
    ));

  return (
    <Box sx={{ mt: 2, mb: 2 }}>
      <Typography id={titleId} variant="h6" color={theme.palette.text.primary}>
        {t('reports.agedReceivables')}
      </Typography>
      {storeSettings && (
        <Typography id={infoId} variant="body2" color={theme.palette.text.secondary} sx={{ mb: 1 }}>
          {t('reports.agedReceivablesInfo', { date: formatDate(asOf, storeSettings.dateFormat) })}
        </Typography>
      )}
      {!data && <Typography variant="body1">{t('reports.nothingOwed', { currency: currencyCode })}</Typography>}
      {data && (
        // Focusable so that a keyboard can scroll the table sideways on a narrow window.
        <TableContainer component={Paper} variant="outlined" role="region" aria-labelledby={titleId} tabIndex={0}>
          <Table size="small" aria-labelledby={titleId} aria-describedby={storeSettings ? infoId : undefined}>
            <TableHead>
              <TableRow>
                <TableCell>{t('common.client')}</TableCell>
                {COLUMNS.map(({ key, label }) => (
                  <TableCell key={key} align="right">
                    {t(label)}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {data.clients.map(client => (
                <TableRow key={client.clientId}>
                  <TableCell component="th" scope="row">
                    {client.clientName}
                  </TableCell>
                  {renderAmounts(client)}
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell
                  component="th"
                  scope="row"
                  sx={{ fontSize: 'body2.fontSize', fontWeight: 700, color: theme.palette.text.primary }}
                >
                  {t('common.total')}
                </TableCell>
                {renderAmounts(data.totals, true)}
              </TableRow>
            </TableFooter>
          </Table>
        </TableContainer>
      )}
    </Box>
  );
};
export const AgedReceivables = memo(AgedReceivablesComponent);
