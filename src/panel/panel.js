'use strict'

// The panel: the library of wallpapers, the editor for a wallpaper's own files, and the creator.

const api = window.netscapes

const cardsEl = document.getElementById('cards')
const emptyEl = document.getElementById('library-empty')
const statusEl = document.getElementById('status')
const messageEl = document.getElementById('message')
const stopButton = document.getElementById('stop')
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

const KIND_LABEL = { html: 'Web', image: 'Image', video: 'Video', exe: 'Application' }
const KIND_NOTE = {
  html: 'One HTML file: canvas, CSS, anything the web can draw.',
  image: 'A single picture, scaled to fill the screen.',
  video: 'A looping video, muted so it never makes a sound.',
  exe: 'A program started with the wallpaper, whose own window sits on the desktop.',
}

let wallpapers = []
let snapshot = { active: null }
let editing = null
let dirty = false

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
  if (snapshot.active) {
    const place = snapshot.active.mode === 'desktop' ? 'on the desktop layer' : 'in a window'
    statusEl.textContent = `Showing ${snapshot.active.title} ${place}`
    stopButton.disabled = false
  } else {
    statusEl.textContent = 'Nothing showing'
    stopButton.disabled = true
  }
}

function preview(entry) {
  const box = document.createElement('div')
  box.className = 'card-preview'
  if (entry.url && entry.type === 'image') {
    const image = document.createElement('img')
    image.src = entry.url
    image.alt = ''
    box.append(image)
  } else if (entry.url && entry.type === 'video') {
    const video = document.createElement('video')
    video.src = entry.url
    video.muted = true
    video.loop = true
    video.autoplay = true
    video.playsInline = true
    box.append(video)
  } else {
    const swatch = document.createElement('div')
    swatch.className = 'swatch'
    swatch.textContent = String(entry.title || '?').slice(0, 2)
    box.append(swatch)
  }
  const badge = document.createElement('span')
  badge.className = 'badge'
  badge.textContent = KIND_LABEL[entry.type] || entry.type
  box.append(badge)
  return box
}

function button(label, className, onClick) {
  const element = document.createElement('button')
  element.type = 'button'
  element.className = className
  element.textContent = label
  element.addEventListener('click', onClick)
  return element
}

function card(entry) {
  const element = document.createElement('article')
  element.className = 'card'
  element.dataset.active = String(Boolean(snapshot.active && snapshot.active.id === entry.id))
  element.append(preview(entry))

  const body = document.createElement('div')
  body.className = 'card-body'
  const title = document.createElement('h3')
  title.className = 'card-title'
  title.textContent = entry.title
  body.append(title)

  const note = document.createElement('p')
  note.className = 'card-note'
  note.textContent =
    entry.type === 'exe'
      ? entry.file
        ? 'Runs its own program'
        : 'No program chosen yet'
      : entry.file
        ? KIND_NOTE[entry.type]
        : `No ${entry.type === 'video' ? 'video' : 'image'} chosen yet`
  body.append(note)

  const actions = document.createElement('div')
  actions.className = 'card-actions'
  actions.append(
    button('Show it', 'primary', async () => {
      try {
        const result = await api.apply(entry.id)
        say(
          result.mode === 'desktop'
            ? `${entry.title} is on the desktop, behind the icons.`
            : `${entry.title} is showing in a window — the desktop layer was not reachable (${result.error || 'no reason given'}).`,
          result.mode === 'desktop' ? 'info' : 'error',
        )
      } catch (error) {
        say(String(error.message || error), 'error')
      }
    }),
  )
  if (!entry.file && (entry.type === 'image' || entry.type === 'video')) {
    actions.append(
      button(entry.type === 'video' ? 'Choose video' : 'Choose image', 'secondary', () => pickAsset(entry)),
    )
  }
  if (entry.type === 'exe') {
    actions.append(button('Choose program', 'secondary', () => pickExe(entry)))
  }
  if (entry.type === 'html' || entry.file) {
    actions.append(button('Edit', 'secondary', () => openEditor(entry)))
  }
  actions.append(
    button('Delete', 'ghost', async () => {
      if (!window.confirm(`Delete "${entry.title}"? Its folder is removed.`)) return
      await api.remove(entry.id)
      if (editing && editing.id === entry.id) closeEditor()
      await refresh()
      say(`Deleted ${entry.title}.`)
    }),
  )
  body.append(actions)
  element.append(body)
  return element
}

async function refresh() {
  wallpapers = await api.list()
  cardsEl.textContent = ''
  emptyEl.hidden = wallpapers.length > 0
  for (const entry of wallpapers) cardsEl.append(card(entry))
  snapshot = await api.state()
  renderStatus()
}

async function pickAsset(entry) {
  try {
    const updated = await api.pickAsset(entry.id)
    if (!updated) return
    await refresh()
    if (editing && editing.id === entry.id) await openEditor({ ...entry, ...updated })
    say(`${entry.title} now has its ${entry.type}.`)
  } catch (error) {
    say(String(error.message || error), 'error')
  }
}

async function pickExe(entry) {
  try {
    const updated = await api.pickExe(entry.id)
    if (!updated) return
    await refresh()
    if (editing && editing.id === entry.id) await openEditor({ ...entry, ...updated })
    say(`${entry.title} will run ${updated.file}`)
  } catch (error) {
    say(String(error.message || error), 'error')
  }
}

function markDirty() {
  if (dirty) return
  dirty = true
  editorSave.textContent = 'Save •'
}

async function openEditor(entry) {
  editing = entry
  dirty = false
  editorSave.textContent = 'Save'
  editorTitle.textContent = entry.title
  editorKind.textContent = `${KIND_LABEL[entry.type]} wallpaper`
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
        ? 'An application wallpaper runs a program of yours, and puts its window on the desktop.'
        : `This wallpaper draws a ${entry.type} of yours.`
    assetPick.textContent = entry.type === 'exe' ? 'Choose program…' : `Choose ${entry.type}…`
    assetPick.onclick = () => (entry.type === 'exe' ? pickExe(entry) : pickAsset(entry))
    assetPath.textContent = entry.file || 'Nothing chosen yet'
    return
  }

  const files = await api.files(entry.id)
  editorFile.textContent = ''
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
    editorSave.textContent = 'Save'
    say(`Saved ${editorFile.value}.`)
  } catch (error) {
    say(String(error.message || error), 'error')
    return
  }
  if (snapshot.active && snapshot.active.id === editing.id) say(`Saved ${editorFile.value} — the desktop reloaded it.`)
  await refresh()
}

tabs.forEach((tab) => tab.addEventListener('click', () => setView(tab.dataset.view)))
stopButton.addEventListener('click', async () => {
  await api.stop()
  await refresh()
  say('Wallpaper stopped.')
})

editorFile.addEventListener('change', async () => {
  if (!editing || !editorFile.value) return
  if (dirty && !window.confirm('Leave the unsaved changes?')) return
  editorText.value = await api.read(editing.id, editorFile.value)
  dirty = false
  editorSave.textContent = 'Save'
})
editorText.addEventListener('input', markDirty)
editorSave.addEventListener('click', saveFile)
editorApply.addEventListener('click', async () => {
  if (!editing) return
  try {
    const result = await api.apply(editing.id)
    await refresh()
    say(result.mode === 'desktop' ? `${editing.title} is on the desktop.` : `${editing.title} is in a window.`)
  } catch (error) {
    say(String(error.message || error), 'error')
  }
})
editorFolder.addEventListener('click', () => editing && api.openFolder(editing.id))

document.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
    event.preventDefault()
    if (!views.editor.hidden) saveFile()
  }
})

function syncCreateFields() {
  const type = createType.value
  templateField.hidden = type !== 'html'
  createNote.textContent = KIND_NOTE[type] || ''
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
      say(`Created ${entry.title}.`)
    } else {
      setView('library')
      say(`Created ${entry.title} — press "Choose ${entry.type}" on its card.`)
    }
  } catch (error) {
    say(String(error.message || error), 'error')
  }
})

api.onState((next) => {
  snapshot = next
  renderStatus()
  for (const element of cardsEl.children) {
    const id = wallpapers.find((entry) => entry.title === element.querySelector('.card-title')?.textContent)?.id
    if (id) element.dataset.active = String(Boolean(snapshot.active && snapshot.active.id === id))
  }
})

syncCreateFields()
refresh().catch((error) => say(String(error.message || error), 'error'))
