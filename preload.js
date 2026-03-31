const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getInitData: () => ipcRenderer.invoke('get-init-data'),
  speak:  opts => ipcRenderer.invoke('speak', opts),
  stop:   ()   => ipcRenderer.invoke('stop'),
  save:   opts => ipcRenderer.invoke('save', opts),
  readFile: () => ipcRenderer.invoke('read-file'),
});
