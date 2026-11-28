'use strict'

// Draws one wallpaper: an image, a looping video, or a web page in a frame. Application wallpapers
// are their own program windows, so this page only names them.

const stage = document.getElementById('stage')
let current = null

function note(text) {
  const element = document.createElement('p')
  element.className = 'note'
  element.textContent = text
  stage.append(element)
}

function render(info) {
  current = info || null
  stage.textContent = ''
  if (!info) {
    note('No wallpaper is showing.')
    return
  }
  if (info.type === 'image') {
    const image = document.createElement('img')
    image.src = info.url
    image.alt = info.title
    stage.append(image)
    return
  }
  if (info.type === 'video') {
    const video = document.createElement('video')
    video.src = info.url
    video.loop = true
    video.muted = true
    video.autoplay = true
    video.playsInline = true
    stage.append(video)
    video.play().catch(() => {
      // A video that cannot autoplay still shows its first frame.
    })
    return
  }
  if (info.type === 'html') {
    const frame = document.createElement('iframe')
    frame.src = info.url
    frame.allow = 'autoplay'
    stage.append(frame)
    return
  }
  note(`${info.title} runs as its own program.`)
}

// A saved edit is picked up without swapping windows: the frame is reloaded from disk.
function reload() {
  if (!current || current.type !== 'html') return
  const frame = stage.querySelector('iframe')
  if (frame) frame.src = `${current.url}?v=${Date.now()}`
}

if (window.netscapesDesktop) {
  window.netscapesDesktop.onWallpaper(render)
  window.netscapesDesktop.onReload(reload)
  window.netscapesDesktop.info().then(render)
} else {
  note('Netscapes: the wallpaper bridge is missing.')
}
