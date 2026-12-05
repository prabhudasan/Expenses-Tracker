const { app, BrowserWindow, ipcMain, dialog, Menu } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow = null;

// Determine userData directory for SQLite database storage
const userDataPath = app.getPath('userData');
const dbDir = path.join(userDataPath, 'database');
const dbFilePath = path.join(dbDir, 'expense_manager.db');

// Ensure database directory exists
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

function resolveAppIcon() {
  const candidates = [
    path.join(__dirname, '../dist/pwa-512x512.png'),
    path.join(__dirname, '../public/pwa-512x512.png'),
  ];
  return candidates.find((p) => fs.existsSync(p));
}

function createWindow() {
  const appIcon = resolveAppIcon();
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 768,
    minWidth: 1024,
    minHeight: 700,
    title: 'Expense Tracker',
    backgroundColor: '#f8fafc',
    autoHideMenuBar: true,
    frame: true,
    resizable: true,
    minimizable: true,
    maximizable: true,
    closable: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
    },
    ...(appIcon ? { icon: appIcon } : {}),
    show: false,
  });

  // Remove the default application and window menu bar completely
  Menu.setApplicationMenu(null);
  if (typeof mainWindow.removeMenu === 'function') {
    mainWindow.removeMenu();
  }
  if (typeof mainWindow.setMenu === 'function') {
    mainWindow.setMenu(null);
  }
  if (typeof mainWindow.setMenuBarVisibility === 'function') {
    mainWindow.setMenuBarVisibility(false);
  }

  // Load production build or development URL
  const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:3000';
  const prodIndex = path.join(__dirname, '../dist/index.html');

  if (process.env.NODE_ENV === 'development' || !app.isPackaged) {
    mainWindow.loadURL(devUrl).catch(() => {
      // If dev server not reached, try fallback to dist
      if (fs.existsSync(prodIndex)) {
        mainWindow.loadFile(prodIndex);
      }
    });
  } else {
    mainWindow.loadFile(prodIndex);
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// IPC Handlers for database operations
ipcMain.handle('db:getPath', async () => {
  return dbFilePath;
});

ipcMain.handle('dialog:saveBackup', async (event, content) => {
  if (!mainWindow) return { canceled: true };
  const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
    title: 'Export Expense Tracker Backup',
    defaultPath: `ExpenseTracker_Backup_${new Date().toISOString().slice(0, 10)}.json`,
    filters: [{ name: 'JSON Backup', extensions: ['json'] }],
  });

  if (!canceled && filePath) {
    fs.writeFileSync(filePath, content, 'utf-8');
    return { canceled: false, filePath };
  }
  return { canceled: true };
});

ipcMain.handle('dialog:openBackup', async () => {
  if (!mainWindow) return { canceled: true };
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
    title: 'Select Expense Tracker Backup to Restore',
    properties: ['openFile'],
    filters: [{ name: 'JSON Backup', extensions: ['json'] }],
  });

  if (!canceled && filePaths.length > 0) {
    const content = fs.readFileSync(filePaths[0], 'utf-8');
    return { canceled: false, content, filePath: filePaths[0] };
  }
  return { canceled: true };
});

app.on('browser-window-created', (_event, win) => {
  if (typeof win.removeMenu === 'function') {
    win.removeMenu();
  }
  if (typeof win.setMenu === 'function') {
    win.setMenu(null);
  }
  if (typeof win.setMenuBarVisibility === 'function') {
    win.setMenuBarVisibility(false);
  }
});

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  createWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
