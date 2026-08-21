import { app, BrowserWindow, Menu, Tray, ipcMain, nativeImage } from 'electron';
import path from 'node:path';
import started from 'electron-squirrel-startup';
import iconUrl from './assets/icon.png';
import { SessionManager } from './session';

if (started) {
  app.quit();
}

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let quitting = false;

const sessions = new SessionManager((snapshot) => {
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send('session:update', snapshot);
  }
});

function showMainWindow(): void {
  if (mainWindow === null) {
    createWindow();
    return;
  }
  mainWindow.show();
  mainWindow.focus();
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 400,
    height: 640,
    minWidth: 360,
    minHeight: 520,
    autoHideMenuBar: true,
    backgroundColor: '#12101c',
    icon: nativeImage.createFromDataURL(iconUrl),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(
      path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`),
    );
  }

  mainWindow.on('close', (event) => {
    if (!quitting) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function createTray(): void {
  const image = nativeImage.createFromDataURL(iconUrl).resize({ width: 24, height: 24 });
  tray = new Tray(image);
  tray.setToolTip('Focus Router');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Show Focus Router', click: showMainWindow },
      { type: 'separator' },
      {
        label: 'Quit',
        click: () => {
          quitting = true;
          app.quit();
        },
      },
    ]),
  );
}

function registerIpc(): void {
  ipcMain.handle('session:get', () => sessions.getSnapshot());
  ipcMain.handle('session:start', () => sessions.start());
  ipcMain.handle('session:pause', () => sessions.pause());
  ipcMain.handle('session:resume', () => sessions.resume());
  ipcMain.handle('session:reset', () => sessions.reset());
  ipcMain.handle('session:skip', () => sessions.skip());
  ipcMain.handle('session:set-settings', (_event, settings) => sessions.setSettings(settings));
}

app.whenReady().then(() => {
  registerIpc();
  createWindow();
  createTray();
});

app.on('before-quit', () => {
  quitting = true;
});

app.on('window-all-closed', () => {
  // Tray app: keep running unless the user quits explicitly.
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
