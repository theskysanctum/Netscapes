# Netscapes

Animated wallpapers for Windows: **web pages, images, videos and whole applications**, drawn on the
desktop layer behind Explorer's icons. It has the editor and the creator built in, so a wallpaper is
something you make in the app rather than a package you download.

## What it does

- **Web wallpapers** — an HTML file drawn full screen: canvas, CSS, SVG, anything the browser can do.
  The shipped ones are Aurora, Starfield, Waves and Quiet clock.
- **Image wallpapers** — a single picture, scaled to fill the screen.
- **Video wallpapers** — a looping, muted video.
- **Application wallpapers** — a program of yours, started with the wallpaper and moved onto the
  desktop layer, so it sits behind the icons like the others.
- **Editor** — opens a wallpaper's own files in the panel, saves with Ctrl+S, and reloads the
  wallpaper on the desktop as you save.
- **Creator** — makes a new wallpaper from a template (or a blank canvas), or an empty image, video
  or application wallpaper to point at your own file.

## Running it

```sh
npm install
npm start
```

`npm run dev` does the same with a remote debugging port on 9333.

Electron comes from `devDependencies`, and `koffi` (the FFI to `user32`) from `dependencies`, so
`npm install` is all it needs. Windows 10 or 11, with Explorer as the shell.

## How a wallpaper is drawn

Windows keeps a window called `WorkerW` behind the desktop icons. Netscapes asks `Progman` to spawn
it (`WM_SPAWN_WORKER`), finds the worker that sits beside the icon view, and `SetParent`s its own
window onto it, sized to the display. That is the same approach every desktop-wallpaper tool uses.

If the desktop layer cannot be reached, the wallpaper stays an ordinary frameless window covering the
screen, and the panel says so instead of pretending it worked.

## Wallpaper folders

Everything lives in `%APPDATA%\netscapes\wallpapers\<id>\`:

```
aurora/
  wallpaper.json    what to draw
  index.html        the page, for a web wallpaper
```

`wallpaper.json` looks like this:

```json
{
  "id": "aurora",
  "title": "Aurora",
  "type": "html",
  "file": "index.html",
  "fit": "cover",
  "createdAt": "2026-11-28T00:00:00.000Z"
}
```

`type` is `html`, `image`, `video` or `exe`. For the media kinds `file` names a file in the same
folder; for `exe` it is the full path to the program, which stays wherever it was installed. Because
a wallpaper folder holds its own art, copying the folder copies the whole wallpaper.

The shipped wallpapers are copied into that folder on first run, so they can be edited, renamed or
deleted like your own.

## Limits worth knowing

- **One display.** Wallpapers fill the primary display; per-monitor wallpapers are not in yet.
- **Explorer's desktop layer.** With a different shell the wallpaper falls back to a window.
- **The panel is the app.** Closing it stops the wallpaper and quits, because there is no tray icon.
- **Application wallpapers are experimental.** The program is started fresh and killed when the
  wallpaper stops, so anything it was already doing is not preserved.
- **Wallpapers run local HTML with scripts.** They are frame-loaded from disk with no Node access —
  they cannot reach this app's APIs — but a wallpaper you did not write is still code you are running.
