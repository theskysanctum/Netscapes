'use strict'

const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('netscapes', {
  prefs: () => ipcRenderer.invoke('prefs:get'),
  setPrefs: (patch) => ipcRenderer.invoke('prefs:set', patch),
  list: () => ipcRenderer.invoke('library:list'),
  catalog: () => ipcRenderer.invoke('catalog:list'),
  install: (id) => ipcRenderer.invoke('catalog:install', id),
  state: () => ipcRenderer.invoke('library:state'),
  apply: (id) => ipcRenderer.invoke('library:apply', id),
  stop: () => ipcRenderer.invoke('library:stop'),
  create: (input) => ipcRenderer.invoke('library:create', input),
  remove: (id) => ipcRenderer.invoke('library:remove', id),
  files: (id) => ipcRenderer.invoke('files:list', id),
  read: (id, name) => ipcRenderer.invoke('files:read', id, name),
  write: (id, name, text) => ipcRenderer.invoke('files:write', id, name, text),
  pickAsset: (id) => ipcRenderer.invoke('asset:pick', id),
  pickExe: (id) => ipcRenderer.invoke('exe:pick', id),
  openFolder: (id) => ipcRenderer.invoke('app:open-folder', id),
  onState: (callback) => ipcRenderer.on('library:state', (_event, state) => callback(state)),
})
