'use strict'

// The wallpaper library. Every wallpaper is a folder under the app's user data: a wallpaper.json
// that says what to draw, and whatever that needs beside it — an index.html, an image, a video.
// Application wallpapers keep their exe path there instead, since the program stays where it was
// installed.

const fs = require('node:fs')
const fsp = require('node:fs/promises')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { app } = require('electron')
const templates = require('./templates')

const TYPES = new Set(['html', 'image', 'video', 'exe'])
const ASSETS = {
  image: ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.avif'],
  video: ['.mp4', '.webm', '.m4v', '.mov', '.mkv'],
}

function root() {
  return path.join(app.getPath('userData'), 'wallpapers')
}

function folderOf(id) {
  return path.join(root(), String(id))
}

function manifestOf(id) {
  return path.join(folderOf(id), 'wallpaper.json')
}

function slug(title) {
  const base =
    String(title || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'wallpaper'
  let id = base
  let next = 2
  while (fs.existsSync(folderOf(id))) {
    id = `${base}-${next}`
    next += 1
  }
  return id
}

function urlOf(entry) {
  if (!entry || !entry.file) return ''
  if (entry.type === 'exe') return entry.file
  return pathToFileURL(path.join(folderOf(entry.id), entry.file)).href
}

async function writeManifest(id, entry) {
  await fsp.writeFile(manifestOf(id), `${JSON.stringify(entry, null, 2)}\n`, 'utf8')
}

async function readManifest(id) {
  try {
    return JSON.parse(await fsp.readFile(manifestOf(id), 'utf8'))
  } catch {
    return null
  }
}

// The catalog is what Netscapes ships with. Nothing from it is copied into the library on its own:
// each scene arrives when it is asked for, and one the user never wanted is not sitting on their
// disk. A scene already in the library reads as installed, so it is not offered twice.
async function catalog() {
  await fsp.mkdir(root(), { recursive: true })
  return Object.entries(templates.BUILT_IN)
    .map(([id, entry]) => ({
      id,
      title: entry.title,
      type: 'html',
      installed: fs.existsSync(manifestOf(id)),
    }))
    .sort((a, b) => String(a.title).localeCompare(String(b.title)))
}

// One catalog scene, downloaded into the library on request.
async function install(id) {
  const key = String(id || '')
  const shipped = templates.BUILT_IN[key]
  if (!shipped) throw new Error('that wallpaper is not in the catalog')
  if (fs.existsSync(manifestOf(key))) throw new Error('that wallpaper is already in your library')
  await fsp.mkdir(folderOf(key), { recursive: true })
  await fsp.writeFile(path.join(folderOf(key), 'index.html'), shipped.html, 'utf8')
  const entry = {
    id: key,
    title: shipped.title,
    type: 'html',
    file: 'index.html',
    fit: 'cover',
    createdAt: new Date().toISOString(),
  }
  await writeManifest(key, entry)
  return { ...entry, url: urlOf(entry) }
}

async function list() {
  await fsp.mkdir(root(), { recursive: true })
  const entries = []
  for (const name of await fsp.readdir(root())) {
    if (name.startsWith('.')) continue
    const stat = await fsp.stat(path.join(root(), name)).catch(() => null)
    if (!stat || !stat.isDirectory()) continue
    const entry = await readManifest(name)
    if (!entry) continue
    entries.push({ ...entry, id: name, url: urlOf({ ...entry, id: name }) })
  }
  entries.sort((a, b) => String(a.title).localeCompare(String(b.title)))
  return entries
}

async function get(id) {
  const entry = await readManifest(id)
  return entry ? { ...entry, id, url: urlOf({ ...entry, id }) } : null
}

async function create({ title = 'Untitled', type = 'html', template = 'blank' } = {}) {
  const kind = TYPES.has(type) ? type : 'html'
  const id = slug(title)
  await fsp.mkdir(folderOf(id), { recursive: true })
  const entry = {
    id,
    title: String(title).trim() || 'Untitled',
    type: kind,
    file: '',
    fit: 'cover',
    createdAt: new Date().toISOString(),
  }
  if (kind === 'html') {
    const chosen = templates.CREATOR[template] || templates.CREATOR.blank
    entry.file = 'index.html'
    await fsp.writeFile(path.join(folderOf(id), 'index.html'), chosen.html, 'utf8')
  }
  await writeManifest(id, entry)
  return { ...entry, url: urlOf(entry) }
}

async function update(id, patch) {
  const entry = await readManifest(id)
  if (!entry) throw new Error('no such wallpaper')
  const next = { ...entry, ...patch, id: String(id) }
  await writeManifest(id, next)
  return { ...next, url: urlOf(next) }
}

async function remove(id) {
  await fsp.rm(folderOf(id), { recursive: true, force: true })
}

async function files(id) {
  const names = await fsp.readdir(folderOf(id)).catch(() => [])
  return names.filter((name) => !name.startsWith('.') && name !== 'wallpaper.json').sort()
}

// Only a plain file name inside the wallpaper's own folder is ever opened: a name with a path in it
// is refused rather than quietly flattened to its last part.
function safeName(name) {
  const raw = String(name || '')
  if (!raw || raw.startsWith('.') || /[\\/]/.test(raw) || raw.includes('..')) {
    throw new Error('that file cannot be edited')
  }
  return raw
}

async function readText(id, name) {
  return fsp.readFile(path.join(folderOf(id), safeName(name)), 'utf8')
}

async function writeText(id, name, text) {
  await fsp.writeFile(path.join(folderOf(id), safeName(name)), String(text ?? ''), 'utf8')
  return true
}

// An image or a video lives beside its wallpaper, so the wallpaper folder is the whole thing and
// moving it cannot lose its art.
async function importAsset(id, source) {
  const entry = await readManifest(id)
  if (!entry) throw new Error('no such wallpaper')
  const allowed = ASSETS[entry.type]
  if (!allowed) throw new Error('this wallpaper does not take art from a file')
  const extension = path.extname(source).toLowerCase()
  if (!allowed.includes(extension)) {
    throw new Error(`a ${entry.type} wallpaper needs ${allowed.join(', ')}`)
  }
  const name = `asset${extension}`
  await fsp.copyFile(source, path.join(folderOf(id), name))
  return update(id, { file: name })
}

async function setExecutable(id, target) {
  const entry = await readManifest(id)
  if (!entry) throw new Error('no such wallpaper')
  if (!/\.exe$/i.test(String(target))) throw new Error('an application wallpaper needs an .exe')
  if (!fs.existsSync(target)) throw new Error('that file is not there')
  return update(id, { file: target })
}

module.exports = {
  catalog,
  install,
  list,
  get,
  create,
  update,
  remove,
  files,
  read: readText,
  write: writeText,
  importAsset,
  setExecutable,
  folder: folderOf,
  TYPES,
}
