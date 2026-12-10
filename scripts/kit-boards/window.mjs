import process from 'node:process';
import { app, BrowserWindow } from 'electron';

const profile = process.env.KIT_BOARDS_PROFILE;
if (profile) app.setPath('userData', profile);
app.on('window-all-closed', () => {
  app.quit();
});
void app.whenReady().then(() => {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    show: false,
    useContentSize: true,
  });
  return window.loadURL('about:blank');
});
