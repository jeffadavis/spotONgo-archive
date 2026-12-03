// Bridge between the spotONgo page and the desktop app. The page checks for window.spotongoDesktop
// and uses it for Open and Save; in a plain browser it is absent and nothing changes.
'use strict';
const {contextBridge, ipcRenderer} = require('electron');
contextBridge.exposeInMainWorld('spotongoDesktop', {
  platform: process.platform,
  openDialog: () => ipcRenderer.invoke('open-dialog'),
  saveDialog: name => ipcRenderer.invoke('save-dialog', String(name || '')),
  writeFile: (p, text) => ipcRenderer.invoke('write-file', String(p), String(text)),
  onOpenFile: cb => { ipcRenderer.removeAllListeners('open-file'); ipcRenderer.on('open-file', (e, f) => cb(f)); ipcRenderer.send('open-ready'); }
});
