import { Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle } from '@mui/material';
import { useEffect, useRef, useState, type FC } from 'react';
import { useTranslation } from 'react-i18next';
import { getApi, isWebMode } from '../shared/api/restApi';
import { useAppDispatch } from '../state/configureStore';
import { addToast } from '../state/pageSlice';

interface Props {
  dbReady: boolean;
}

const dismissedUpdateKey = (version: string) => `invoice-builder-dismissed-update:${version}`;

export const UpdateAvailableNotice: FC<Props> = ({ dbReady }) => {
  const dispatch = useAppDispatch();
  const { t } = useTranslation();
  const [availableVersion, setAvailableVersion] = useState<string>();
  const automaticCheckStarted = useRef(false);
  const isWebDeployment = isWebMode();

  useEffect(() => {
    if (!dbReady || automaticCheckStarted.current) return;

    automaticCheckStarted.current = true;
    void getApi()
      .checkForUpdates()
      .then(releaseVersion => {
        if (releaseVersion && localStorage.getItem(dismissedUpdateKey(releaseVersion)) !== 'true') {
          setAvailableVersion(releaseVersion);
        }
      })
      .catch(() => {
        dispatch(addToast({ message: t('common.updateError'), severity: 'error' }));
      });
  }, [dbReady, dispatch, t]);

  const handleClose = () => {
    if (availableVersion) localStorage.setItem(dismissedUpdateKey(availableVersion), 'true');
    setAvailableVersion(undefined);
  };

  return (
    <Dialog open={Boolean(availableVersion)} onClose={handleClose} aria-labelledby="update-available-title">
      <DialogTitle id="update-available-title">{t('settingsMenuItems.updateAvailableTitle')}</DialogTitle>
      <DialogContent>
        <DialogContentText>
          {t(isWebDeployment ? 'settingsMenuItems.updateAvailableWebText' : 'settingsMenuItems.updateAvailableText', {
            newVersion: availableVersion
          })}
        </DialogContentText>
      </DialogContent>
      <DialogActions>
        <Button onClick={handleClose} autoFocus>
          {t('settingsMenuItems.updateAvailableDismiss')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
