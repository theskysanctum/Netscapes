'use strict'

// The wallpaper is the lowest window on the desktop: nothing is parented, nothing is embedded. It is
// pushed to the bottom of the Z order and never activated, so every other window — the panel, folders,
// games — paints over it, and it comes back into view when they are gone.

const koffi = require('koffi')

const HWND_BOTTOM = 1
const SWP_NOSIZE = 0x0001
const SWP_NOMOVE = 0x0002
const SWP_NOACTIVATE = 0x0010

let api = null

function load() {
  if (api) return api
  const user32 = koffi.load('user32.dll')
  api = {
    setWindowPos: user32.func(
      'bool SetWindowPos(uint64 hWnd, uint64 after, int32 x, int32 y, int32 cx, int32 cy, uint32 flags)',
    ),
    getWindow: user32.func('uint64 GetWindow(uint64 hWnd, uint32 command)'),
    isWindow: user32.func('bool IsWindow(uint64 hWnd)'),
  }
  return api
}

// Electron hands out the native handle as a pointer-sized buffer.
function handleOf(window) {
  if (!window || window.isDestroyed()) return 0
  const buffer = window.getNativeWindowHandle()
  if (buffer.length >= 8) return Number(buffer.readBigUInt64LE(0))
  return Number(buffer.readUInt32LE(0))
}

// Done again after every show, because showing a window can lift it above the wallpaper.
function toBottom(window) {
  const handle = handleOf(window)
  if (!handle) return false
  try {
    return load().setWindowPos(handle, HWND_BOTTOM, 0, 0, 0, 0, SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE)
  } catch {
    return false
  }
}

module.exports = { toBottom, handleOf }
