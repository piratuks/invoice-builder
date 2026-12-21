import CloseIcon from '@mui/icons-material/Close';
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  IconButton,
  Typography
} from '@mui/material';
import { useEffect, useState, type FC } from 'react';
import { useTranslation } from 'react-i18next';
import { getApi, isWebMode } from '../shared/api/restApi';

interface Props {
  dbReady: boolean;
}

const dismissedSurveyNoticeKey = 'invoice-builder-dismissed-survey-notice';
const proSurveyUrl = 'https://tally.so/r/q5B8bG';
const generalSurveyUrl = 'https://tally.so/r/M1OjbA';

export const UserSurveyNotice: FC<Props> = ({ dbReady }) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const surveySource = isWebMode() ? 'web' : 'desktop';

  useEffect(() => {
    if (dbReady && localStorage.getItem(dismissedSurveyNoticeKey) !== 'true') {
      setOpen(true);
    }
  }, [dbReady]);

  const handleClose = () => {
    localStorage.setItem(dismissedSurveyNoticeKey, 'true');
    setOpen(false);
  };

  return (
    <Dialog
      open={dbReady && open}
      onClose={(_event, reason) => {
        if (reason !== 'backdropClick') handleClose();
      }}
      aria-labelledby="user-survey-notice-title"
    >
      <DialogTitle id="user-survey-notice-title" sx={{ position: 'relative', pr: 6 }}>
        {t('settingsMenuItems.surveyNoticeTitle')}
        <IconButton
          aria-label={t('settingsMenuItems.surveyNoticeClose')}
          onClick={handleClose}
          size="small"
          sx={{ position: 'absolute', right: 8, top: 8 }}
        >
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent>
        <DialogContentText sx={{ mb: 2 }}>{t('settingsMenuItems.surveyNoticeText')}</DialogContentText>
        <DialogContentText sx={{ mb: 2 }}>{t('settingsMenuItems.surveyNoticeNext')}</DialogContentText>
        <DialogContentText>
          <strong>{t('settingsMenuItems.surveyNoticeReassurance')}</strong>
        </DialogContentText>
      </DialogContent>
      <DialogActions>
        <Button onClick={() => void getApi().openUrl(`${generalSurveyUrl}?source=${surveySource}`)}>
          {t('settingsMenuItems.takeSurvey')}
        </Button>
        <Button onClick={() => void getApi().openUrl(`${proSurveyUrl}?source=${surveySource}`)}>
          {t('settingsMenuItems.explorePro')}
        </Button>
      </DialogActions>
      <Typography variant="caption" sx={{ display: 'block', px: 3, pb: 2, color: 'text.disabled', textAlign: 'right' }}>
        {t('settingsMenuItems.surveyNoticeFooter')}
      </Typography>
    </Dialog>
  );
};
