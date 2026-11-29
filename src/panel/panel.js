'use strict'

// The panel: the library, the editor, the creator, and the accent picker that repaints all three.

const api = window.netscapes
const theme = window.Netscapes

const cardsEl = document.getElementById('cards')
const catalogEl = document.getElementById('catalog')
const catalogCardsEl = document.getElementById('catalog-cards')
const emptyEl = document.getElementById('library-empty')
const statusEl = document.getElementById('status')
const messageEl = document.getElementById('message')
const stopButton = document.getElementById('stop')
const accentsEl = document.getElementById('accents')
const tabs = [...document.querySelectorAll('.tab')]
const views = {
  library: document.getElementById('view-library'),
  editor: document.getElementById('view-editor'),
  create: document.getElementById('view-create'),
}

const editorEl = document.getElementById('editor')
const editorEmpty = document.getElementById('editor-empty')
const editorTitle = document.getElementById('editor-title')
const editorKind = document.getElementById('editor-kind')
const editorFile = document.getElementById('editor-file')
const editorText = document.getElementById('editor-text')
const editorSave = document.getElementById('editor-save')
const editorApply = document.getElementById('editor-apply')
const editorFolder = document.getElementById('editor-folder')
const assetBox = document.getElementById('editor-asset')
const assetNote = document.getElementById('asset-note')
const assetPick = document.getElementById('asset-pick')
const assetPath = document.getElementById('asset-path')

const createForm = document.getElementById('create-form')
const createTitle = document.getElementById('create-title')
const createType = document.getElementById('create-type')
const createTemplate = document.getElementById('create-template')
const templateField = document.getElementById('template-field')
const createNote = document.getElementById('create-note')

const KINDS = {
  html: {
    label: 'Web',
    icon: 'i-code',
    note: 'One HTML file: canvas, CSS, anything the web can draw.',
  },
  image: { label: 'Image', icon: 'i-image', note: 'A single picture, scaled to fill the screen.' },
  video: { label: 'Video', icon: 'i-video', note: 'A looping video, muted so it never makes a sound.' },
  exe: { label: 'Application', icon: 'i-app', note: 'A program started with the wallpaper.' },
}

let prefs = { accent: theme.DEFAULT_ACCENT }
let wallpapers = []
let catalogEntries = []
let snapshot = { active: null }
let editing = null
let dirty = false

const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="#${name}"/></svg>`

function escapeHtml(text) {
  return String(text).replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character],
  )
}

function paintTheme() {
  theme.applyTheme(prefs)
  document.body.dataset.showing = String(Boolean(snapshot.active))
  for (const dot of accentsEl.querySelectorAll('.accent-dot')) {
    dot.setAttribute('aria-pressed', String(dot.dataset.accent === prefs.accent))
  }
}

function buildAccents() {
  for (const accent of theme.ACCENTS) {
    const dot = document.createElement('button')
    dot.type = 'button'
    dot.className = 'accent-dot'
    dot.dataset.accent = accent
    dot.style.background = accent
    dot.style.color = accent
    dot.title = accent
    dot.setAttribute('aria-label', `Accent ${accent}`)
    dot.addEventListener('click', async () => {
      prefs = { ...prefs, accent }
      paintTheme()
      try {
        prefs = await api.setPrefs({ accent })
      } catch {
        // the accent still applies for this session
      }
      paintTheme()
    })
    accentsEl.append(dot)
  }
}

function say(text, tone) {
  messageEl.textContent = text || ''
  messageEl.hidden = !text
  messageEl.dataset.tone = tone || 'info'
}

function setView(name) {
  for (const tab of tabs) tab.setAttribute('aria-selected', String(tab.dataset.view === name))
  for (const [key, view] of Object.entries(views)) view.hidden = key !== name
}

function renderStatus() {
  const line = snapshot.active
    ? `Showing ${snapshot.active.title} on the desktop`
    : 'Nothing showing'
  statusEl.innerHTML = `<span class="dot" aria-hidden="true"></span>${escapeHtml(line)}`
  stopButton.disabled = !snapshot.active
}

function previewBody(entry) {
  if (entry.url && entry.type === 'image') {
    return `<img src="${escapeHtml(entry.url)}" alt="" />`
  }
  if (entry.url && entry.type === 'video') {
    return `<video src="${escapeHtml(entry.url)}" muted loop autoplay playsinline></video>`
  }
  return `<div class="swatch">${escapeHtml(String(entry.title).slice(0, 2))}</div>`
}

function cardHtml(entry) {
  const kind = KINDS[entry.type] || KINDS.html
  const active = Boolean(snapshot.active && snapshot.active.id === entry.id)
  const note = entry.type === 'exe'
    ? entry.file
      ? 'Runs its own program'
      : 'No program chosen yet'
    : entry.file
      ? kind.note
      : `No ${entry.type === 'video' ? 'video' : 'image'} chosen yet`

  const id = escapeHtml(entry.id)
  const actions = [`<button class="btn btn-primary" data-action="apply" data-id="${id}">${icon('i-play')}Show it</button>`]
  if (!entry.file && (entry.type === 'image' || entry.type === 'video')) {
    actions.push(
      `<button class="btn btn-icon" data-action="asset" data-id="${id}" title="Choose ${entry.type}" aria-label="Choose ${entry.type}">${icon('i-photo-add')}</button>`,
    )
  }
  if (entry.type === 'exe') {
    actions.push(
      `<button class="btn btn-icon" data-action="exe" data-id="${id}" title="Choose program" aria-label="Choose program">${icon('i-app')}</button>`,
    )
  }
  if (entry.type === 'html' || entry.file) {
    actions.push(`<button class="btn btn-icon" data-action="edit" data-id="${id}" title="Edit" aria-label="Edit">${icon('i-edit')}</button>`)
  }
  actions.push(`<button class="btn btn-icon btn-danger" data-action="delete" data-id="${id}" title="Delete" aria-label="Delete">${icon('i-trash')}</button>`)

  return `
    <article class="card" data-active="${active}" data-id="${escapeHtml(entry.id)}">
      <div class="card-preview">
        ${previewBody(entry)}
        <span class="badge">${icon(kind.icon)}${escapeHtml(kind.label)}</span>
      </div>
      <div class="card-body">
        <h3 class="card-title">${escapeHtml(entry.title)}</h3>
        <p class="card-note">${escapeHtml(note)}</p>
        <div class="card-actions">${actions.join('')}</div>
      </div>
    </article>`
}

function renderCards() {
  cardsEl.innerHTML = wallpapers.map(cardHtml).join('')
  emptyEl.hidden = wallpapers.length > 0
}

// What Netscapes ships with, offered below the library and added one at a time. A scene that is
// already in the library is not offered again, and with nothing left to add the section goes away.
function catalogCardHtml(entry) {
  const kind = KINDS[entry.type] || KINDS.html
  return `
    <article class="card" data-id="${escapeHtml(entry.id)}">
      <div class="card-preview">
        <div class="swatch">${escapeHtml(String(entry.title).slice(0, 2))}</div>
        <span class="badge">${icon(kind.icon)}${escapeHtml(kind.label)}</span>
      </div>
      <div class="card-body">
        <h3 class="card-title">${escapeHtml(entry.title)}</h3>
        <p class="card-note">Ships with Netscapes</p>
        <div class="card-actions">
          <button class="btn btn-primary" data-catalog="${escapeHtml(entry.id)}">${icon('i-create')}Add to library</button>
        </div>
      </div>
    </article>`
}

function renderCatalog() {
  const available = catalogEntries.filter((entry) => !entry.installed)
  catalogEl.hidden = available.length === 0
  catalogCardsEl.innerHTML = available.map(catalogCardHtml).join('')
}

async function refresh() {
  wallpapers = await api.list()
  catalogEntries = await api.catalog()
  snapshot = await api.state()
  renderCards()
  renderCatalog()
  renderStatus()
  paintTheme()
}

async function applyWallpaper(entry) {
  await api.apply(entry.id)
  await refresh()
  say(`${entry.title} is on the desktop.`)
}

async function pickAsset(entry) {
  const updated = await api.pickAsset(entry.id)
  if (!updated) return null
  await refresh()
  if (editing && editing.id === entry.id) await openEditor({ ...entry, ...updated })
  say(`${entry.title} now has its ${entry.type}.`)
  return updated
}

async function pickExecutable(entry) {
  const updated = await api.pickExe(entry.id)
  if (!updated) return null
  await refresh()
  if (editing && editing.id === entry.id) await openEditor({ ...entry, ...updated })
  say(`${entry.title} will run ${updated.file}`)
  return updated
}

catalogCardsEl.addEventListener('click', async (event) => {
  const trigger = event.target.closest('[data-catalog]')
  if (!trigger) return
  try {
    const entry = await api.install(trigger.dataset.catalog)
    await refresh()
    say(`${entry.title} was added to your library.`)
  } catch (error) {
    say(String(error.message || error), 'error')
  }
})

cardsEl.addEventListener('click', async (event) => {
  const trigger = event.target.closest('[data-action]')
  if (!trigger) return
  const entry = wallpapers.find((item) => item.id === trigger.dataset.id)
  if (!entry) return
  try {
    if (trigger.dataset.action === 'apply') await applyWallpaper(entry)
    if (trigger.dataset.action === 'asset') await pickAsset(entry)
    if (trigger.dataset.action === 'exe') await pickExecutable(entry)
    if (trigger.dataset.action === 'edit') await openEditor(entry)
    if (trigger.dataset.action === 'delete') {
      if (!window.confirm(`Delete "${entry.title}"? Its folder is removed.`)) return
      await api.remove(entry.id)
      if (editing && editing.id === entry.id) closeEditor()
      await refresh()
      say(`Deleted ${entry.title}.`)
    }
  } catch (error) {
    say(String(error.message || error), 'error')
  }
})

function markDirty() {
  if (dirty) return
  dirty = true
  editorSave.innerHTML = `${icon('i-save')}Save •`
}

function setSaveLabel(label) {
  editorSave.innerHTML = `${icon('i-save')}${escapeHtml(label)}`
}

async function openEditor(entry) {
  editing = entry
  dirty = false
  setSaveLabel('Save')
  editorTitle.textContent = entry.title
  editorKind.textContent = `${(KINDS[entry.type] || KINDS.html).label} wallpaper`
  editorEmpty.hidden = true
  editorEl.hidden = false
  setView('editor')

  const isText = entry.type === 'html'
  editorText.hidden = !isText
  editorFile.parentElement.hidden = !isText
  assetBox.hidden = isText
  if (!isText) {
    assetNote.textContent =
      entry.type === 'exe'
        ? 'An application wallpaper runs a program of yours, and puts its window at the bottom of the desktop.'
        : `This wallpaper draws a ${entry.type} of yours.`
    assetPick.innerHTML = `${icon('i-photo-add')}${entry.type === 'exe' ? 'Choose program…' : `Choose ${entry.type}…`}`
    assetPath.textContent = entry.file || 'Nothing chosen yet'
    return
  }

  const files = await api.files(entry.id)
  editorFile.innerHTML = ''
  for (const name of files) {
    const option = document.createElement('option')
    option.value = name
    option.textContent = name
    editorFile.append(option)
  }
  const preferred = files.includes(entry.file) ? entry.file : files[0]
  if (preferred) {
    editorFile.value = preferred
    editorText.value = await api.read(entry.id, preferred)
  } else {
    editorText.value = ''
  }
}

function closeEditor() {
  editing = null
  dirty = false
  editorEl.hidden = true
  editorEmpty.hidden = false
}

async function saveFile() {
  if (!editing || editing.type !== 'html' || !editorFile.value) return
  try {
    await api.write(editing.id, editorFile.value, editorText.value)
    dirty = false
    setSaveLabel('Save')
    await refresh()
    say(`Saved ${editorFile.value}.`)
  } catch (error) {
    say(String(error.message || error), 'error')
  }
}

tabs.forEach((tab) => tab.addEventListener('click', () => setView(tab.dataset.view)))

stopButton.addEventListener('click', async () => {
  try {
    await api.stop()
    await refresh()
    say('Wallpaper stopped.')
  } catch (error) {
    say(String(error.message || error), 'error')
  }
})

editorFile.addEventListener('change', async () => {
  if (!editing || !editorFile.value) return
  if (dirty && !window.confirm('Leave the unsaved changes?')) return
  editorText.value = await api.read(editing.id, editorFile.value)
  dirty = false
  setSaveLabel('Save')
})
editorText.addEventListener('input', markDirty)
editorSave.addEventListener('click', saveFile)
editorApply.addEventListener('click', async () => {
  if (!editing) return
  try {
    await api.apply(editing.id)
    await refresh()
    say(`${editing.title} is on the desktop.`)
  } catch (error) {
    say(String(error.message || error), 'error')
  }
})
editorFolder.addEventListener('click', () => editing && api.openFolder(editing.id))
assetPick.addEventListener('click', async () => {
  if (!editing) return
  try {
    if (editing.type === 'exe') await pickExecutable(editing)
    else await pickAsset(editing)
  } catch (error) {
    say(String(error.message || error), 'error')
  }
})

document.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
    event.preventDefault()
    if (!views.editor.hidden) saveFile()
  }
})

function syncCreateFields() {
  const type = createType.value
  templateField.hidden = type !== 'html'
  createNote.textContent = (KINDS[type] || KINDS.html).note
}

createType.addEventListener('change', syncCreateFields)

createForm.addEventListener('submit', async (event) => {
  event.preventDefault()
  const title = createTitle.value.trim() || 'Untitled'
  try {
    const entry = await api.create({
      title,
      type: createType.value,
      template: createType.value === 'html' ? createTemplate.value : '',
    })
    createTitle.value = ''
    await refresh()
    if (entry.type === 'html') {
      await openEditor(entry)
    } else {
      setView('library')
      say(`Created ${entry.title} — press "Choose ${entry.type}" on its card.`)
    }
  } catch (error) {
    say(String(error.message || error), 'error')
  }
})

api.onState(async (next) => {
  snapshot = next
  renderStatus()
  renderCards()
  paintTheme()
})

async function boot() {
  try {
    prefs = { ...prefs, ...(await api.prefs()) }
  } catch {
    // the default accent is fine
  }
  buildAccents()
  paintTheme()
  syncCreateFields()
  try {
    await refresh()
  } catch (error) {
    say(String(error.message || error), 'error')
  }
}

boot()
