'use strict'

// Netscapes: desktop wallpapers that are web pages, images, videos or whole applications, drawn on
// the desktop layer behind Explorer's icons, with an editor and a creator in the panel window.

const path = require('node:path')
const fs = require('node:fs')
const { execFile, execFileSync } = require('node:child_process')
const { app, BrowserWindow, dialog, ipcMain, Menu, screen, shell } = require('electron')

const library = require('./library')
const desktop = require('./desktop')

let panel = null
let wallpaperWin = null
let active = null
let application = null

function stateFile() {
  return path.join(app.getPath('userData'), 'state.json')
}

function readState() {
  try {
    return JSON.parse(fs.readFileSync(stateFile(), 'utf8'))
  } catch {
    return {}
  }
}

function writeState(next) {
  try {
    fs.mkdirSync(app.getPath('userData'), { recursive: true })
    fs.writeFileSync(stateFile(), `${JSON.stringify(next, null, 2)}\n`, 'utf8')
  } catch {
    // A wallpaper still shows for this session even when the choice cannot be remembered.
  }
}

function snapshot() {
  return {
    active: active
      ? { id: active.id, title: active.info.title, type: active.info.type, mode: active.mode }
      : null,
  }
}

function tellPanel() {
  if (panel && !panel.isDestroyed()) panel.webContents.send('library:state', snapshot())
}

function panelWindow() {
  panel = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 940,
    minHeight: 620,
    title: 'Netscapes',
    backgroundColor: '#070910',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'panel-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  panel.loadFile(path.join(__dirname, '..', 'src', 'panel', 'index.html'))
  panel.once('ready-to-show', () => panel.show())
  panel.on('closed', () => {
    panel = null
    // The panel is the app: without it there is nothing to change the wallpaper with.
    stopWallpaper()
    app.quit()
  })
  // Links in a wallpaper's description open outside the app, never inside the panel.
  panel.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })
  return panel
}

function wallpaperWindow() {
  if (wallpaperWin && !wallpaperWin.isDestroyed()) return wallpaperWin
  const area = screen.getPrimaryDisplay().bounds
  wallpaperWin = new BrowserWindow({
    x: area.x,
    y: area.y,
    width: area.width,
    height: area.height,
    frame: false,
    show: false,
    skipTaskbar: true,
    movable: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    focusable: false,
    hasShadow: false,
    backgroundColor: '#04060a',
    webPreferences: {
      preload: path.join(__dirname, 'desktop-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      // The desktop is never the focused window, so Chromium would otherwise stop animating it.
      backgroundThrottling: false,
    },
  })
  wallpaperWin.loadFile(path.join(__dirname, '..', 'src', 'desktop', 'index.html'))
  wallpaperWin.on('closed', () => {
    wallpaperWin = null
  })
  return wallpaperWin
}

// Shows the wallpaper in its window and parents that window to the desktop layer. When the layer
// cannot be reached the window stays an ordinary window over the desktop, the panel is lifted back
// in front of it, and the reason travels back to the panel so it can be said out loud.
function showWallpaper(info) {
  const win = wallpaperWindow()
  const send = () => win.webContents.send('desktop:wallpaper', info)
  if (win.webContents.isLoading()) win.webContents.once('did-finish-load', send)
  else send()
  win.setAlwaysOnTop(false)
  try {
    const result = desktop.attach(desktop.handleOf(win))
    if (result.attached) return { mode: 'desktop', detail: result }
    win.showInactive()
    if (panel && !panel.isDestroyed()) panel.moveTop()
    return { mode: 'window', error: 'the desktop layer did not take the window' }
  } catch (error) {
    win.showInactive()
    if (panel && !panel.isDestroyed()) panel.moveTop()
    return { mode: 'window', error: error.message }
  }
}

function waitForWindow(pid, timeoutMs = 20000) {
  const started = Date.now()
  return new Promise((resolve) => {
    const attempt = () => {
      execFile(
        'powershell.exe',
        ['-NoProfile', '-Command', `(Get-Process -Id ${pid} -ErrorAction SilentlyContinue).MainWindowHandle`],
        (error, stdout) => {
          const handle = Number(String(stdout || '').trim())
          if (!error && Number.isFinite(handle) && handle > 0) {
            resolve(handle)
            return
          }
          if (Date.now() - started > timeoutMs) {
            resolve(0)
            return
          }
          setTimeout(attempt, 500)
        },
      )
    }
    attempt()
  })
}

// An application wallpaper: the program is started, and its own window is moved to the desktop
// layer. Closing the wallpaper closes the program again.
async function launchApplication(info) {
  if (!info.file || !fs.existsSync(info.file)) {
    throw new Error('pick the program this wallpaper should run')
  }
  const child = execFile(info.file, [], { windowsHide: false })
  application = { child, hwnd: 0 }
  child.on('exit', () => {
    if (active && active.id === info.id) {
      active = null
      tellPanel()
    }
  })
  const hwnd = await waitForWindow(child.pid)
  if (!hwnd) {
    stopWallpaper()
    throw new Error('that program never showed a window')
  }
  application.hwnd = hwnd
  try {
    const result = desktop.attach(hwnd)
    return { mode: result.attached ? 'desktop' : 'window', detail: result }
  } catch (error) {
    return { mode: 'window', error: error.message }
  }
}

function stopWallpaper() {
  if (application) {
    try {
      if (application.hwnd) desktop.detach(application.hwnd)
    } catch {
      // the program may already be gone
    }
    try {
      if (application.child && application.child.pid) {
        execFileSync('taskkill', ['/PID', String(application.child.pid), '/T', '/F'], {
          stdio: 'ignore',
        })
      }
    } catch {
      // it closed itself
    }
    application = null
  }
  if (wallpaperWin && !wallpaperWin.isDestroyed()) {
    try {
      desktop.detach(desktop.handleOf(wallpaperWin))
    } catch {
      // a window that was never attached needs no detaching
    }
    wallpaperWin.hide()
  }
  active = null
  writeState({})
  tellPanel()
}

async function applyWallpaper(id) {
  const info = await library.get(id)
  if (!info) throw new Error('that wallpaper is gone')
  if (!info.file) {
    throw new Error(
      info.type === 'image' || info.type === 'video'
        ? `pick a ${info.type} for this wallpaper first`
        : 'this wallpaper has nothing to draw yet',
    )
  }
  stopWallpaper()
  const { mode, error } =
    info.type === 'exe' ? { ...(await launchApplication(info)) } : showWallpaper(info)
  active = { id, info, mode }
  writeState({ activeId: id })
  tellPanel()
  return { ok: true, mode, error: error || '', state: snapshot() }
}

// A file that changed while its wallpaper is on the desktop is reloaded straight away.
function reloadActive(id) {
  if (!active || active.id !== String(id) || !wallpaperWin || wallpaperWin.isDestroyed()) return
  if (active.info.type === 'html') wallpaperWin.webContents.send('desktop:reload')
  else showWallpaper(active.info)
}

function registerIpc() {
  ipcMain.handle('library:list', () => library.list())
  ipcMain.handle('library:state', () => snapshot())
  ipcMain.handle('library:apply', (_event, id) => applyWallpaper(String(id)))
  ipcMain.handle('library:stop', () => {
    stopWallpaper()
    return snapshot()
  })
  ipcMain.handle('library:create', (_event, input) => library.create(input || {}))
  ipcMain.handle('library:remove', async (_event, id) => {
    if (active && active.id === String(id)) stopWallpaper()
    await library.remove(String(id))
    return library.list()
  })
  ipcMain.handle('files:list', (_event, id) => library.files(String(id)))
  ipcMain.handle('files:read', (_event, id, name) => library.read(String(id), String(name)))
  ipcMain.handle('files:write', async (_event, id, name, text) => {
    await library.write(String(id), String(name), text)
    reloadActive(String(id))
    return true
  })
  ipcMain.handle('asset:pick', async (_event, id) => {
    const entry = await library.get(String(id))
    if (!entry) throw new Error('that wallpaper is gone')
    const kinds =
      entry.type === 'video'
        ? [{ name: 'Video', extensions: ['mp4', 'webm', 'm4v', 'mov', 'mkv'] }]
        : [{ name: 'Image', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif'] }]
    const picked = await dialog.showOpenDialog(panel, {
      title: entry.type === 'video' ? 'Choose the video' : 'Choose the image',
      properties: ['openFile'],
      filters: kinds,
    })
    if (picked.canceled || !picked.filePaths[0]) return null
    const updated = await library.importAsset(String(id), picked.filePaths[0])
    reloadActive(String(id))
    return updated
  })
  ipcMain.handle('exe:pick', async (_event, id) => {
    const picked = await dialog.showOpenDialog(panel, {
      title: 'Choose the program to run as a wallpaper',
      properties: ['openFile'],
      filters: [{ name: 'Programs', extensions: ['exe'] }],
    })
    if (picked.canceled || !picked.filePaths[0]) return null
    const updated = await library.setExecutable(String(id), picked.filePaths[0])
    reloadActive(String(id))
    return updated
  })
  ipcMain.handle('desktop:info', () => (active ? active.info : null))
  ipcMain.handle('app:open-folder', (_event, id) => {
    shell.openPath(library.folder(String(id)))
    return true
  })
}

async function resumeLast() {
  const saved = readState()
  if (!saved.activeId) return
  try {
    await applyWallpaper(saved.activeId)
  } catch {
    // The wallpaper may have been deleted or its art removed; the library still lists the rest.
  }
}

app.whenReady().then(async () => {
  // A wallpaper app has no use for the default File/Edit/View menu.
  Menu.setApplicationMenu(null)
  await library.seed()
  registerIpc()
  panelWindow()
  await resumeLast()
})

app.on('before-quit', () => {
  stopWallpaper()
})

app.on('window-all-closed', () => {
  app.quit()
})
