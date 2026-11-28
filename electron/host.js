'use strict'

// The wallpaper host: its own process, holding one bottom-most window per display. The panel is not
// part of it — the panel can close, crash or be restarted and the wallpaper stays exactly where it is.
// Everything the panel needs is a small HTTP surface on loopback.

const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const { app, BrowserWindow, Menu, screen } = require('electron')

const windows = require('./windows')

const PORT = 8790
const MAX_BODY = 64 * 1024

let wallpaper = null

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
    // The wallpaper still shows for this session.
  }
}

function snapshot() {
  return {
    active: wallpaper
      ? { id: wallpaper.id, title: wallpaper.title, type: wallpaper.type }
      : null,
  }
}

// One window covering the primary display: frameless, never focused, never in the taskbar, and the
// pointer passes straight through it so the desktop behind stays usable.
function wallpaperWindow() {
  if (wallpaper && wallpaper.window && !wallpaper.window.isDestroyed()) return wallpaper.window
  const area = screen.getPrimaryDisplay().bounds
  const window = new BrowserWindow({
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
      backgroundThrottling: false,
    },
  })
  // Out of the taskbar and out of Alt+Tab, not just out of the taskbar's list: a shell that draws
  // its own taskbar enumerates the window and would offer the wallpaper as an open program.
  windows.hideFromSwitcher(window)
  window.loadFile(path.join(__dirname, '..', 'src', 'desktop', 'index.html'))
  window.setIgnoreMouseEvents(true)
  return window
}

function show(info) {
  const window = wallpaperWindow()
  const send = () => window.webContents.send('desktop:wallpaper', info)
  if (window.webContents.isLoading()) window.webContents.once('did-finish-load', send)
  else send()
  window.showInactive()
  windows.toBottom(window)
  wallpaper = { ...info, window }
  // The whole wallpaper is remembered, so a host started without the panel can draw it again.
  const remembered = { id: info.id, title: info.title, type: info.type, url: info.url, fit: info.fit }
  writeState({ activeId: info.id, wallpaper: remembered })
  return { ok: true, state: snapshot() }
}

function hide() {
  if (wallpaper && wallpaper.window && !wallpaper.window.isDestroyed()) wallpaper.window.hide()
  wallpaper = null
  writeState({})
  return { ok: true, state: snapshot() }
}

function reply(response, status, body) {
  const text = JSON.stringify(body)
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
  })
  response.end(text)
}

function listen() {
  const server = http.createServer((request, response) => {
    const url = new URL(request.url || '/', 'http://127.0.0.1')
    if (request.method === 'GET' && url.pathname === '/ping') {
      reply(response, 200, { ok: true, pid: process.pid })
      return
    }
    if (request.method === 'GET' && url.pathname === '/state') {
      reply(response, 200, snapshot())
      return
    }
    if (request.method === 'POST' && url.pathname === '/stop') {
      reply(response, 200, hide())
      return
    }
    if (request.method === 'POST' && url.pathname === '/apply') {
      const chunks = []
      let size = 0
      request.on('data', (chunk) => {
        size += chunk.length
        if (size > MAX_BODY) {
          request.destroy()
          return
        }
        chunks.push(chunk)
      })
      request.on('end', () => {
        try {
          const info = JSON.parse(Buffer.concat(chunks).toString('utf8'))
          if (!info || !info.type || !info.id) throw new Error('a wallpaper needs an id and a kind')
          reply(response, 200, show(info))
        } catch (error) {
          reply(response, 400, { ok: false, error: error.message })
        }
      })
      return
    }
    reply(response, 404, { ok: false, error: 'no such route' })
  })
  server.on('error', (error) => {
    // Another host already owns the port; this one has nothing to do.
    if (error.code === 'EADDRINUSE') app.quit()
  })
  server.listen(PORT, '127.0.0.1')
  return server
}

function start() {
  Menu.setApplicationMenu(null)
  // The host is not a window manager: hiding the wallpaper must not end the process.
  app.on('window-all-closed', () => {})
  app.whenReady().then(() => {
    listen()
    const saved = readState()
    if (saved.wallpaper && saved.wallpaper.url) show(saved.wallpaper)
  })
}

module.exports = { start, PORT }
