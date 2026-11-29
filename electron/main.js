'use strict'

// Netscapes' panel. It owns the library, the editor and the creator, and nothing else: the wallpaper
// lives in the host process (electron/host.js), which it starts on demand and then talks to over
// loopback. Closing the panel leaves the wallpaper running, which is the point of splitting them.

const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')
const { spawn } = require('node:child_process')
const { app, BrowserWindow, dialog, ipcMain, Menu, shell } = require('electron')

const library = require('./library')
const { PORT } = require('./host')
const windows = require('./windows')

let panel = null

// --- The panel's own preferences: the accent colour, and nothing else yet -------------------------

const DEFAULT_ACCENT = '#7dd3fc'

function prefsFile() {
  return path.join(app.getPath('userData'), 'prefs.json')
}

function readPrefs() {
  try {
    return JSON.parse(fs.readFileSync(prefsFile(), 'utf8'))
  } catch {
    return {}
  }
}

function cleanPrefs(input) {
  const accent = String((input && input.accent) || '')
  return { accent: /^#[0-9a-f]{6}$/i.test(accent) ? accent.toLowerCase() : DEFAULT_ACCENT }
}

function savePrefs(patch) {
  const next = cleanPrefs({ ...readPrefs(), ...(patch || {}) })
  try {
    fs.mkdirSync(app.getPath('userData'), { recursive: true })
    fs.writeFileSync(prefsFile(), `${JSON.stringify(next, null, 2)}\n`, 'utf8')
  } catch {
    // the accent still applies for this session
  }
  return next
}

// --- The host, over loopback -----------------------------------------------------------------------

function request(method, route, body, timeoutMs = 1500) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : ''
    const call = http.request(
      {
        host: '127.0.0.1',
        port: PORT,
        path: route,
        method,
        timeout: timeoutMs,
        headers: payload
          ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
          : {},
      },
      (response) => {
        const chunks = []
        response.on('data', (chunk) => chunks.push(chunk))
        response.on('end', () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
          } catch (error) {
            reject(error)
          }
        })
      },
    )
    call.on('timeout', () => call.destroy(new Error('the wallpaper host did not answer')))
    call.on('error', reject)
    if (payload) call.write(payload)
    call.end()
  })
}

async function hostRunning() {
  try {
    const pong = await request('GET', '/ping', null, 700)
    return Boolean(pong && pong.ok)
  } catch {
    return false
  }
}

// Starting the host is the panel's only job on the desktop: it outlives this process on purpose.
async function ensureHost() {
  if (await hostRunning()) return true
  const child = spawn(process.execPath, [app.getAppPath(), '--host'], {
    detached: true,
    stdio: 'ignore',
    windowsHide: false,
  })
  child.unref()
  for (let attempt = 0; attempt < 40; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 250))
    if (await hostRunning()) return true
  }
  return false
}

async function hostState() {
  try {
    return await request('GET', '/state')
  } catch {
    return { active: null }
  }
}

async function showOnDesktop(entry) {
  if (!(await ensureHost())) throw new Error('the wallpaper host would not start')
  return request('POST', '/apply', {
    id: entry.id,
    title: entry.title,
    type: entry.type,
    url: entry.url,
    fit: entry.fit || 'cover',
  })
}

async function snapshot() {
  const state = await hostState()
  return { active: state.active || null }
}

async function tellPanel() {
  if (!panel || panel.isDestroyed()) return
  panel.webContents.send('library:state', await snapshot())
}

// --- The panel window ------------------------------------------------------------------------------

function panelWindow() {
  panel = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 940,
    minHeight: 620,
    title: 'Netscapes',
    backgroundColor: '#070910',
    show: false,
    // The panel is Netscapes' own settings window, not a program the desktop should offer beside
    // the others, so it stays off the taskbar the way the wallpaper does.
    skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, 'panel-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  // skipTaskbar only hides it from the Windows taskbar's own list. A shell that draws its own —
  // NetShell's bar — enumerates windows instead, so the panel needs the tool-window style too.
  // It keeps activation, because this is the window the user works in.
  windows.hideFromSwitcher(panel, { keepFocus: true })
  panel.loadFile(path.join(__dirname, '..', 'src', 'panel', 'index.html'))
  panel.once('ready-to-show', () => panel.show())
  panel.on('closed', () => {
    panel = null
    // The wallpaper is the host's, so the panel simply goes away.
    app.quit()
  })
  panel.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })
  return panel
}

function registerIpc() {
  ipcMain.handle('prefs:get', () => cleanPrefs(readPrefs()))
  ipcMain.handle('prefs:set', (_event, patch) => savePrefs(patch))
  ipcMain.handle('library:list', () => library.list())
  // The catalog is offered, not installed: a scene is copied into the library only when it is asked
  // for.
  ipcMain.handle('catalog:list', () => library.catalog())
  ipcMain.handle('catalog:install', (_event, id) => library.install(String(id)))
  ipcMain.handle('library:state', () => snapshot())
  ipcMain.handle('library:apply', async (_event, id) => {
    const entry = await library.get(String(id))
    if (!entry) throw new Error('that wallpaper is gone')
    if (!entry.file) {
      throw new Error(
        entry.type === 'image' || entry.type === 'video'
          ? `pick a ${entry.type} for this wallpaper first`
          : 'this wallpaper has nothing to draw yet',
      )
    }
    const result = await showOnDesktop(entry)
    if (!result || !result.ok) throw new Error((result && result.error) || 'the wallpaper could not be shown')
    await tellPanel()
    return result.state
  })
  ipcMain.handle('library:stop', async () => {
    try {
      await request('POST', '/stop')
    } catch {
      // Nothing was showing.
    }
    await tellPanel()
    return snapshot()
  })
  ipcMain.handle('library:create', (_event, input) => library.create(input || {}))
  ipcMain.handle('library:remove', async (_event, id) => {
    const state = await hostState()
    if (state.active && state.active.id === String(id)) {
      try {
        await request('POST', '/stop')
      } catch {
        // already gone
      }
    }
    await library.remove(String(id))
    return library.list()
  })
  ipcMain.handle('files:list', (_event, id) => library.files(String(id)))
  ipcMain.handle('files:read', (_event, id, name) => library.read(String(id), String(name)))
  ipcMain.handle('files:write', async (_event, id, name, text) => {
    await library.write(String(id), String(name), text)
    // A wallpaper that is on the desktop is redrawn from the file that just changed.
    const state = await hostState()
    if (state.active && state.active.id === String(id)) {
      const entry = await library.get(String(id))
      if (entry && entry.file) await showOnDesktop(entry)
    }
    return true
  })
  ipcMain.handle('asset:pick', async (_event, id) => {
    const entry = await library.get(String(id))
    if (!entry) throw new Error('that wallpaper is gone')
    const filters =
      entry.type === 'video'
        ? [{ name: 'Video', extensions: ['mp4', 'webm', 'm4v', 'mov', 'mkv'] }]
        : [{ name: 'Image', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif'] }]
    const picked = await dialog.showOpenDialog(panel, {
      title: entry.type === 'video' ? 'Choose the video' : 'Choose the image',
      properties: ['openFile'],
      filters,
    })
    if (picked.canceled || !picked.filePaths[0]) return null
    const updated = await library.importAsset(String(id), picked.filePaths[0])
    const state = await hostState()
    if (state.active && state.active.id === String(id)) await showOnDesktop(updated)
    return updated
  })
  ipcMain.handle('exe:pick', async (_event, id) => {
    const picked = await dialog.showOpenDialog(panel, {
      title: 'Choose the program to run as a wallpaper',
      properties: ['openFile'],
      filters: [{ name: 'Programs', extensions: ['exe'] }],
    })
    if (picked.canceled || !picked.filePaths[0]) return null
    return library.setExecutable(String(id), picked.filePaths[0])
  })
  ipcMain.handle('app:open-folder', (_event, id) => {
    shell.openPath(library.folder(String(id)))
    return true
  })
}

// --- Startup ---------------------------------------------------------------------------------------

if (process.argv.includes('--host')) {
  require('./host').start()
} else if (process.argv.includes('--background')) {
  // Started by NetShell as the launcher opens. The wallpaper host restores whatever was on the
  // desktop, and this process ends without ever creating the panel: no window, no taskbar entry.
  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null)
    await ensureHost()
    app.quit()
  })
} else {
  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null)
    registerIpc()
    await ensureHost()
    panelWindow()
  })

  app.on('window-all-closed', () => {
    app.quit()
  })
}
