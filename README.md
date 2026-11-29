# Netscapes

A Wallpaper Engine replacement for Windows: web pages, images, videos and applications drawn on the
lowest window of the desktop, with a library, an editor and a creator in one panel.

The editor and the creator are built in, so a wallpaper is something you make in the app rather than
a package you download.

## What it does

- **Web wallpapers** — an HTML file drawn full screen: canvas, CSS, SVG, anything the browser can do.
  The catalog ships four — Aurora, Starfield, Waves and Quiet clock — and one is copied into your
  library only when you add it from the Library tab.
- **Image wallpapers** — a single picture, scaled to fill the screen.
- **Video wallpapers** — a looping, muted video.
- **Application wallpapers** — a program of yours, started with the wallpaper.
- **Editor** — opens a wallpaper's own files in the panel, saves with Ctrl+S, and redraws the
  wallpaper as you save.
- **Creator** — makes a new wallpaper from a template (or a blank canvas), or an empty image, video
  or application wallpaper to point at your own file.

## Look and theme

The panel is themed the way NetShell and NetConnect are: **dark surfaces, white line icons, and one
accent colour expanded into six shades**. The accent picker sits in the header; picking a different
accent repaints the tabs, buttons, badges, focus rings, hover glows and the empty desktop at once, and
the choice is saved to `%APPDATA%\netscapes\prefs.json`, so the next launch opens in it.

`src/theme.js` derives the palette from the one hex colour, and everything else reads the variables
it sets:

| Token | What it is |
| --- | --- |
| `--accent`, `--accent-secondary`, `--accent-line` | the accent, 52% of the way to black, 85% |
| `--accent-ink` | soft white or near black, whichever reads on the accent |
| `--shade-100` … `--shade-600` | the six shades: three lifted with soft white, the accent itself, two sunk into black |
| `--bg`, `--surface`, `--surface-2`, `--surface-3` | near black through lifted grey |
| `--ink`, `--ink-dim`, `--ink-mute` | soft white through grey |
| `--font`, `--mono` | the UI and code stacks |

The six accents offered are ice `#7dd3fc`, violet `#a78bfa`, mint `#34d399`, amber `#fbbf24`, rose
`#fb7185` and azure `#60a5fa`. Icons are an inline SVG sprite drawn with `currentColor`, so they are
white on dark surfaces and take the accent's ink on a primary button without a second asset.

## Two processes, on purpose

```
netscapes --host     the wallpaper host: one bottom-most window per display, and a loopback API
netscapes            the panel: library, editor, creator, and a client of that API
```

The panel starts the host if it is not already running (`POST /apply`, `POST /stop`, `GET /state` on
`127.0.0.1:8790`). Closing the panel quits only the panel — **the wallpaper stays up**, because it is
the host's window and the host is detached from the panel. Running the panel again reconnects to the
host that is already there.

That split is also what makes the editor honest: saving a file tells the host to redraw from the new
file, and the panel does not have to hold a window on the desktop to do it.

## How a wallpaper is drawn

The host's window is frameless, unfocusable, out of the taskbar, and pushed to the bottom of the
Z order with `SetWindowPos(HWND_BOTTOM)`. Nothing is parented into Explorer and nothing is embedded,
so it behaves the same under any shell: every other window paints over it, and it shows again when
they are gone. The pointer passes through it (`setIgnoreMouseEvents`), so whatever is behind stays
clickable.

## Wallpaper folders

Everything lives in `%APPDATA%\netscapes\wallpapers\<id>\`:

```
aurora/
  wallpaper.json    what to draw
  index.html        the page, for a web wallpaper
```

`wallpaper.json`:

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
folder; for `exe` it is the full path to the program. Because a wallpaper folder holds its own art,
copying the folder copies the whole wallpaper.

The catalog's wallpapers are not installed on first run: each is copied into that folder when you
add it from the Library tab, and the rest stay out of your disk until you ask for them. Once there
they are ordinary folders, edited, renamed or deleted like your own.

## Running it

```sh
npm install
npm start
```

`npm run dev` does the same with a remote debugging port on 9333.

Electron comes from `devDependencies`, and `koffi` (the FFI to `user32`) from `dependencies`.

## Limits worth knowing

- **One display.** The host draws on the primary display; per-monitor wallpapers are not in yet.
- **It is a window, not the desktop wallpaper.** Windows' own wallpaper draw is untouched, so this
  window is visible whenever nothing else covers the screen, and hidden behind anything that does.
- **Application wallpapers are experimental.** The program is started and stopped with the wallpaper;
  it is not moved onto the lowest window like the web, image and video kinds.
- **Wallpapers run local HTML with scripts.** They are frame-loaded from disk with no Node access —
  they cannot reach the app's APIs — but a wallpaper you did not write is still code you are running.
