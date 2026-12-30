// Textumbruch mit einfacher Auszeichnung: **fett**, [Text](Link), „- “ als Aufzählung.
import { FONTS } from './model.mjs'
const RE = /\*\*(.+?)\*\*|\[([^\]\n]+)\]\(([^)\s]+)\)/g
export function runs(line, b) {
  const out = []; let i = 0
  for (const m of line.matchAll(RE)) {
    if (m.index > i) out.push({ t: line.slice(i, m.index), b })
    if (m[1] != null) out.push(...runs(m[1], true)); else out.push(...runs(m[2], b).map(r => ({ ...r, u: m[3] })))
    i = m.index + m[0].length
  }
  if (i < line.length || !out.length) out.push({ t: line.slice(i), b })
  return out
}
export const plain = s => String(s || '').split('\n').map(l => runs(l, false).map(r => r.t).join('')).join('\n')
// Auf dem Server heißt jeder Schnitt wie eine eigene Schrift, weil Skia sonst immer den zuletzt geladenen nimmt.
let fam = (f, w, i) => f
export const setFam = fn => { fam = fn }
export const uiFont = (w, fs) => `${w} ${fs}px "${fam('Figtree', w, false)}", "Noto Color Emoji", "DejaVu Sans", sans-serif`
export const fontCss = (el, fs, b) => `${el.i ? 'italic ' : ''}${b ? 700 : 400} ${fs}px "${fam(FONTS[el.ff] || FONTS.sans, b ? 700 : 400, !!el.i)}", "Noto Color Emoji", "DejaVu Sans", sans-serif`
const seg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter() : null
const glyphs = t => (seg ? Array.from(seg.segment(t), x => x.segment) : [...t])
export const LH = 1.28
let cache = new Map()
export const clearText = () => { cache = new Map() }

export function layout(ctx, el, fs, maxW) {
  const text = el.text || '', key = `${el.ff}|${el.b ? 1 : 0}${el.i ? 1 : 0}|${fs}|${Math.round(maxW * 10)}|${text}`
  const c = cache.get(key); if (c) return c
  const lines = []; let W = 0, broke = false, cur = null, font = ''
  const meas = (t, b) => { const f = fontCss(el, fs, b); if (f !== font) { ctx.font = f; font = f } return ctx.measureText(t).width }
  const push = () => { cur.w = cur.runs.reduce((m, r) => Math.max(m, r.x + r.w), 0); W = Math.max(W, cur.w); lines.push(cur) }
  for (let src of text.split('\n')) {
    let ind = 0, x = 0
    const bl = /^(\s*)[-•]\s+/.exec(src)
    cur = { runs: [] }
    if (bl) { ind = fs * (1 + bl[1].length * .4); cur.runs.push({ t: '•', x: ind - fs * .75, w: fs * .5 }); src = src.slice(bl[0].length); x = ind }
    for (const r of runs(src, !!el.b)) for (const word of r.t.match(/\s+|\S+/g) || []) {
      let w = meas(word, r.b), t = word
      const sp = /^\s/.test(word)
      if (x + w > maxW + .5 && x > ind && !sp) { push(); cur = { runs: [] }; x = ind }
      for (let ch; !sp && w > maxW - ind + .5 && (ch = glyphs(t)).length > 1;) { // zu langes Wort: Zeichen für Zeichen trennen, nie mitten im Emoji
        broke = true
        let n = ch.length - 1
        while (n > 1 && meas(ch.slice(0, n).join(''), r.b) > maxW - ind) n--
        const head = ch.slice(0, n).join('')
        cur.runs.push({ t: head, x, w: meas(head, r.b), b: r.b, u: r.u }); push(); cur = { runs: [] }; x = ind
        t = ch.slice(n).join(''); w = meas(t, r.b)
      }
      const last = cur.runs[cur.runs.length - 1]
      if (last && last.t !== '•' && last.b === r.b && last.u === r.u) { last.t += t; last.w = x + w - last.x } else if (!(sp && x === ind && lines.length && cur.runs.length === 0)) cur.runs.push({ t, x, w, b: r.b, u: r.u })
      else w = 0
      x += w
    }
    push()
  }
  const res = { lines, w: W, h: lines.length * fs * LH, broke }
  if (cache.size > 6000) cache = new Map()
  cache.set(key, res)
  return res
}
/** Textfeld eines Elements (ohne Drehung). */
export function textBox(el) {
  const p = el.type === 'text' ? 0 : Math.min(el.w, el.h) * (el.type === 'sticky' || el.type === 'stack' ? .09 : .08)
  if (el.type === 'cell') { const q = Math.min(el.fs * .55, el.w * .1), r = Math.min(el.fs * .35, el.h * .12); return { x: el.x + q, y: el.y + r, w: Math.max(4, el.w - 2 * q), h: Math.max(4, el.h - 2 * r) } }
  let x = el.x + p, y = el.y + p, w = el.w - 2 * p, h = el.h - 2 * p
  if (el.type === 'shape') {
    const k = { circle: .13, diamond: .24, triangle: .24, hexagon: .1, star: .28, parallelogram: .13, chevron: .16, cloud: .12, heart: .16, trapezoid: .12, plus: .06, octagon: .05 }[el.k] || 0
    x += el.w * k; w -= 2 * el.w * k
    if (el.k === 'triangle') { y += el.h * .4; h -= el.h * .4 } else if (el.k === 'diamond' || el.k === 'star') { y += el.h * .2; h -= el.h * .4 } else if (el.k === 'cylinder') { y += el.h * .16; h -= el.h * .16 } else if (el.k === 'bubble' || el.k === 'doc') h -= el.h * .16; else if (el.k === 'cloud' || el.k === 'heart') { y += el.h * .14; h -= el.h * .3 } else if (el.k === 'circle') { y += el.h * .08; h -= el.h * .16 }
  }
  if (el.type === 'stack') h -= el.h * .1
  if (el.type === 'scale') h = el.h * .42
  if (el.type === 'link') { x = el.x + el.h * .95; w = el.w - el.h * .95 - 14; y = el.y + 8; h = el.h * .62 - 8 }
  return { x, y, w: Math.max(4, w), h: Math.max(4, h) }
}
/** Schriftgröße, bei der der Text sicher ins Feld passt. */
export function fitSize(ctx, el) {
  if (el.type === 'text' || el.type === 'table') return el.fs
  const b = textBox(el), max = el.fs || Math.min(b.w, b.h) * .2
  const ok = s => { const l = layout(ctx, el, s, b.w); return l.h <= b.h + 1 && !l.broke }
  if (ok(max)) return max
  let lo = Math.max(1, max * .12), hi = max
  for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; ok(m) ? lo = m : hi = m }
  return Math.floor(lo * 10) / 10
}
export const textHeight = (ctx, el) => Math.max(el.fs * LH, layout(ctx, el, el.fs, el.w).h)
export function naturalWidth(ctx, el) { return Math.ceil(layout(ctx, el, el.fs, 1e6).w) + 2 }
/** Position aller Textläufe in Board-Koordinaten (für Zeichnen und Link-Klicks). */
export function place(ctx, el) {
  const b = textBox(el), fs = fitSize(ctx, el), l = layout(ctx, el, fs, b.w)
  const y = b.y + (el.va === 'top' ? 0 : el.va === 'bottom' ? b.h - l.h : (b.h - l.h) / 2), out = []
  l.lines.forEach((ln, i) => {
    const x = b.x + (el.al === 'center' ? (b.w - ln.w) / 2 : el.al === 'right' ? b.w - ln.w : 0)
    for (const r of ln.runs) out.push({ ...r, x: x + r.x, y: y + i * fs * LH, h: fs * LH })
  })
  return { fs, items: out }
}
