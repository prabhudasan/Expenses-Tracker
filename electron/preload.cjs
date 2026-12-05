const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  getDatabasePath: () => ipcRenderer.invoke('db:getPath'),
  saveBackupFileDialog: (content) => ipcRenderer.invoke('dialog:saveBackup', content),
  openBackupFileDialog: () => ipcRenderer.invoke('dialog:openBackup'),
  onMenuExportBackup: (callback) => {
    ipcRenderer.on('menu:exportBackup', () => callback());
  },
  onMenuRestoreBackup: (callback) => {
    ipcRenderer.on('menu:restoreBackup', () => callback());
  },
});
