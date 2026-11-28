'use strict'

// Puts a window on the desktop layer: the one Explorer draws behind its icons. That layer is a
// WorkerW window, found the way every wallpaper tool finds it — ask Progman to spawn it, then take
// the WorkerW that sits beside the one holding SHELLDLL_DefView (the icon view).

const koffi = require('koffi')
const { screen } = require('electron')

const WM_SPAWN_WORKER = 0x052c
const SMTO_NORMAL = 0
const HWND_BOTTOM = 1
const SWP_NOACTIVATE = 0x0010
const SWP_FRAMECHANGED = 0x0020
const SWP_SHOWWINDOW = 0x0040

let api = null

function load() {
  if (api) return api
  const user32 = koffi.load('user32.dll')
  api = {
    find: user32.func('uint64 FindWindowW(str16 className, str16 windowName)'),
    findEx: user32.func(
      'uint64 FindWindowExW(uint64 parent, uint64 after, str16 className, str16 windowName)',
    ),
    sendTimeout: user32.func(
      'uint64 SendMessageTimeoutW(uint64 hWnd, uint32 message, uint64 wParam, uint64 lParam, uint32 flags, uint32 timeout, void *result)',
    ),
    setParent: user32.func('uint64 SetParent(uint64 child, uint64 parent)'),
    setWindowPos: user32.func(
      'bool SetWindowPos(uint64 hWnd, uint64 after, int32 x, int32 y, int32 cx, int32 cy, uint32 flags)',
    ),
    showWindow: user32.func('bool ShowWindow(uint64 hWnd, int32 command)'),
    isWindow: user32.func('bool IsWindow(uint64 hWnd)'),
    parent: user32.func('uint64 GetParent(uint64 hWnd)'),
    ancestor: user32.func('uint64 GetAncestor(uint64 hWnd, uint32 flags)'),
  }
  return api
}

// The windows handle from Electron's getNativeWindowHandle(), which is a pointer-sized buffer.
function handleOf(window) {
  if (!window || window.isDestroyed()) return 0
  const buffer = window.getNativeWindowHandle()
  if (buffer.length >= 8) return Number(buffer.readBigUInt64LE(0))
  return Number(buffer.readUInt32LE(0))
}

// Progman spawns the worker on request; on some builds the message takes 0xD, on others 0. Both are
// harmless, and the search below works out whether anything appeared.
function spawnWorkers() {
  const { find, sendTimeout } = load()
  const progman = Number(find('Progman', null)) || 0
  if (!progman) return 0
  sendTimeout(progman, WM_SPAWN_WORKER, 0, 0, SMTO_NORMAL, 1000, null)
  sendTimeout(progman, WM_SPAWN_WORKER, 0xd, 0, SMTO_NORMAL, 1000, null)
  return progman
}

// The window the wallpaper belongs to: the WorkerW that follows the one holding the icon view. The
// icon view itself is never used, or the wallpaper would cover the icons. Only a shell that actually
// draws a desktop with icons has this pair — with another shell (NetShell, or Explorer not running)
// there is nothing to parent into, and the caller falls back to an ordinary window.
function workerWindow() {
  const { find, findEx } = load()
  spawnWorkers()
  let walker = 0
  for (let seen = 0; seen < 32; seen += 1) {
    walker = Number(findEx(0, walker, 'WorkerW', null)) || 0
    if (!walker) break
    if (Number(findEx(walker, 0, 'SHELLDLL_DefView', null))) {
      return Number(findEx(0, walker, 'WorkerW', null)) || 0
    }
  }
  return 0
}

function displayBounds() {
  const display = screen.getPrimaryDisplay()
  const scale = display.scaleFactor || 1
  return {
    x: Math.round(display.bounds.x * scale),
    y: Math.round(display.bounds.y * scale),
    width: Math.round(display.bounds.width * scale),
    height: Math.round(display.bounds.height * scale),
  }
}

// Parents a window to the desktop layer and sizes it to the display. Throws with a sentence when
// there is no window to parent into, so the caller can fall back to an ordinary window.
function attach(hWnd, bounds) {
  const handle = Number(hWnd) || 0
  if (!handle) throw new Error('the window has no handle yet')
  const windows = load()
  const worker = workerWindow()
  if (!worker) {
    throw new Error('this shell has no Explorer desktop layer to draw behind (no icon view was found)')
  }
  if (!windows.isWindow(handle)) throw new Error('the window is gone')

  windows.setParent(handle, worker)
  const area = bounds || displayBounds()
  windows.setWindowPos(
    handle,
    HWND_BOTTOM,
    area.x,
    area.y,
    area.width,
    area.height,
    SWP_NOACTIVATE | SWP_FRAMECHANGED | SWP_SHOWWINDOW,
  )
  windows.showWindow(handle, 5)
  // GetParent answers with the owner for a top-level window, so the real parent is asked for.
  return { ok: true, worker: String(worker), attached: Number(windows.ancestor(handle, 1)) === worker }
}

// Hands a window back to the normal desktop, for a wallpaper that is being swapped out.
function detach(hWnd) {
  const handle = Number(hWnd) || 0
  if (!handle) return { ok: false }
  try {
    const windows = load()
    if (windows.isWindow(handle)) windows.setParent(handle, 0)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: error.message }
  }
}

module.exports = { attach, detach, handleOf, displayBounds, workerWindow }
