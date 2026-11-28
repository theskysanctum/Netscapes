'use strict'

// Netscapes' theme, built the way NetShell and NetConnect are: one accent colour, six shades derived
// from it, and a dark surface set of black, grey and soft white. Everything in the app reads these
// variables, so a new accent repaints every surface, badge, button and focus ring at once.

;(function () {
  const DEFAULT_ACCENT = '#7dd3fc'
  // The six accents the picker offers: ice, violet, mint, amber, rose and azure.
  const ACCENTS = ['#7dd3fc', '#a78bfa', '#34d399', '#fbbf24', '#fb7185', '#60a5fa']

  const FONTS = {
    system: "'Segoe UI Variable Text', 'Segoe UI', system-ui, -apple-system, sans-serif",
    mono: "'Cascadia Code', 'Consolas', ui-monospace, monospace",
  }

  const BLACK = [0, 0, 0]
  const WHITE = [255, 255, 255]

  function parts(hex) {
    const match = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''))
    if (!match) return null
    const value = parseInt(match[1], 16)
    return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
  }

  function toHex(rgb) {
    return `#${rgb
      .map((channel) => Math.max(0, Math.min(255, Math.round(channel))).toString(16).padStart(2, '0'))
      .join('')}`
  }

  function mix(from, to, amount) {
    return from.map((channel, index) => channel + (to[index] - channel) * amount)
  }

  function luminance(rgb) {
    return (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255
  }

  window.Netscapes = window.Netscapes || {}
  window.Netscapes.ACCENTS = ACCENTS
  window.Netscapes.DEFAULT_ACCENT = DEFAULT_ACCENT

  window.Netscapes.applyTheme = (prefs) => {
    const rgb = parts((prefs || {}).accent) || parts(DEFAULT_ACCENT)
    const accent = toHex(rgb)
    const root = document.documentElement

    root.style.setProperty('--accent', accent)
    // NetShell's own derivation: a secondary at 52% towards black, an outline at 85%.
    root.style.setProperty('--accent-secondary', toHex(mix(rgb, BLACK, 0.52)))
    root.style.setProperty('--accent-line', toHex(mix(rgb, BLACK, 0.15)))
    root.style.setProperty('--accent-ink', luminance(rgb) > 0.55 ? '#06090f' : '#f7f9ff')
    root.style.setProperty('--accent-glow', `rgba(${rgb.join(', ')}, 0.32)`)

    // Six shades of the one accent: three lifted with soft white, the accent itself, two sunk into black.
    root.style.setProperty('--shade-100', toHex(mix(rgb, WHITE, 0.8)))
    root.style.setProperty('--shade-200', toHex(mix(rgb, WHITE, 0.62)))
    root.style.setProperty('--shade-300', toHex(mix(rgb, WHITE, 0.36)))
    root.style.setProperty('--shade-400', accent)
    root.style.setProperty('--shade-500', toHex(mix(rgb, BLACK, 0.32)))
    root.style.setProperty('--shade-600', toHex(mix(rgb, BLACK, 0.58)))

    root.style.setProperty('--font', FONTS.system)
    root.style.setProperty('--mono', FONTS.mono)
  }
})()
