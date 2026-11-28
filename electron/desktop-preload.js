'use strict'

const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('netscapesDesktop', {
  info: () => ipcRenderer.invoke('desktop:info'),
  onWallpaper: (callback) => ipcRenderer.on('desktop:wallpaper', (_event, info) => callback(info)),
  onReload: (callback) => ipcRenderer.on('desktop:reload', () => callback()),
})
