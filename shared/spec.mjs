// Einfache Beschreibung <-> Elemente. Genutzt von MCP und Vorlagen.
// Koordinaten: linke obere Ecke; mit "frame" relativ zur linken oberen Ecke dieses Frames.
import { make, TYPES, SHAPES, STICKY, frameAt } from './model.mjs'
import { makeTable, tableData } from './table.mjs'
import { textHeight, naturalWidth } from './text.mjs'
const ALIAS = { sticky_note: 'sticky', note: 'sticky', connector: 'line', arrow: 'line', shape: 'shape', button: 'shape' }
const KIND = { round_rectangle: 'round', rectangle: 'rect', ellipse: 'circle' }
const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-1e7, Math.min(1e7, v)) : d)
const str = (v, n = 20000) => String(v ?? '').slice(0, n)
const HEX = /^#[0-9a-f]{3}([0-9a-f]{3})?$/i
const color = (v, sticky) => (v === 'none' || v === 'transparent' ? 'none' : HEX.test(v) ? v.length === 4 ? '#' + v.slice(1).replace(/./g, '$&$&') : v : STICKY[v] || (sticky ? STICKY.yellow : undefined))
const MAP = { text: 'text', url: 'url', low_label: 'lo', high_label: 'hi', asset: 'asset', name: 'name' }

/** Übersetzt gemeinsame Felder; nur gesetzte Felder landen im Ergebnis. */
export function props(s, type) {
  const o = {}
  for (const [a, b] of Object.entries(MAP)) if (s[a] !== undefined) o[b] = str(s[a])
  for (const [a, b] of [['w', 'w'], ['h', 'h']]) if (s[a] !== undefined) o[b] = Math.max(1, num(s[a], 100))
  if (s.shape) o.k = SHAPES.includes(KIND[s.shape] || s.shape) ? KIND[s.shape] || s.shape : 'round'
  if (type === 'line' && s.path) o.k = ['straight', 'curve', 'elbow'].includes(s.path) ? s.path : 'curve'
  if (s.color !== undefined) { const c = color(s.color, type === 'sticky' || type === 'stack'); if (c) o[type === 'line' || type === 'pen' ? 'sc' : 'fill'] = c }
  if (s.border !== undefined) { const c = color(s.border); if (c) { o.sc = c; if (c === 'none') o.sw = 0 } }
  if (s.border_width !== undefined) o.sw = Math.max(0, Math.min(200, num(s.border_width, 2)))
  if (s.text_color !== undefined) { const c = color(s.text_color); if (c && c !== 'none') o.tc = c }
  if (s.font_size !== undefined) o.fs = Math.max(0, Math.min(2000, num(s.font_size, 20)))
  if (['sans', 'serif', 'hand', 'mono'].includes(s.font)) o.ff = s.font
  if (['left', 'center', 'right'].includes(s.align)) o.al = s.align
  if (['top', 'middle', 'bottom'].includes(s.valign)) o.va = s.valign
  for (const [a, b] of [['bold', 'b'], ['italic', 'i'], ['underline', 'u']]) if (s[a] !== undefined) o[b] = !!s[a]
  if (['solid', 'dash', 'dot'].includes(s.dash)) o.sd = s.dash
  if (s.rotation !== undefined) o.r = num(s.rotation, 0) % 360
  if (s.opacity !== undefined) o.op = Math.max(0, Math.min(1, num(s.opacity, 1)))
  if (s.locked !== undefined) o.lk = s.locked ? 2 : 0
  if (s.guest_locked !== undefined && !s.locked) o.lk = s.guest_locked ? 3 : 0
  for (const [a, b] of [['start_head', 'ha'], ['end_head', 'hb']]) if (['none', 'arrow', 'dot'].includes(s[a])) o[b] = s[a]
  if (o.url && !/^(https?:|mailto:|#el=)/i.test(o.url)) delete o.url
  return o
}
/** specs → Elemente. existing: Map der vorhandenen Elemente. ctx zum Ausmessen von Text. */
export function fromSpecs(specs, existing, ctx) {
  const all = new Map(existing), refs = new Map(), out = [], late = []
  let z = 0; for (const e of existing.values()) z = Math.max(z, e.z || 0)
  const find = r => refs.get(r) || (all.has(r) ? r : null)
  for (const [i, s] of specs.entries()) {
    const type = ALIAS[s?.type] || s?.type
    if (!TYPES.includes(type) || ['pen', 'file', 'image'].includes(type)) throw new Error(`Element ${i}: unknown type "${s?.type}". Allowed: ${TYPES.filter(t => !['pen', 'file', 'image'].includes(t)).join(', ')}`)
    if (type === 'table' && (!Array.isArray(s.rows) || !s.rows.length || !s.rows.every(Array.isArray) || s.rows.length > 200 || s.rows[0].length > 40)) throw new Error(`Element ${i}: table needs rows as a list of lists, e.g. [["A","B"],["1","2"]] (max. 200×40)`)
    const e = type === 'table' ? makeTable(s.rows.map(r => r.map(v => str(v, 5000))), { z: ++z, ...props(s, type), hr: !!s.header_row, hc: !!s.header_column }) : make(type, { z: ++z, ...props(s, type) })
    let fx = 0, fy = 0
    if (s.frame) { const f = find(s.frame); if (!f || all.get(f).type !== 'frame') throw new Error(`Element ${i}: frame "${s.frame}" not found. Define frames before their content.`); e.p = f; fx = all.get(f).x; fy = all.get(f).y }
    if (type === 'line') {
      late.push([e, s, i]); e.x1 = fx + num(s.x, 0); e.y1 = fy + num(s.y, 0); e.x2 = fx + num(s.x2, num(s.x, 0) + 200); e.y2 = fy + num(s.y2, num(s.y, 0))
    } else {
      e.x = fx + num(s.x, 0); e.y = fy + num(s.y, 0)
      if (type === 'sticky' && s.w && !s.h) e.h = e.w
      if (type === 'text') { if (!s.w) e.w = Math.min(1200, naturalWidth(ctx, e)); e.h = textHeight(ctx, e) }
      if (!e.p) e.p = frameAt(all, e.x + e.w / 2, e.y + e.h / 2, new Set([e.id]), e.type === 'frame' ? e.w * e.h : 0) || null
    }
    all.set(e.id, e); out.push(e); if (s.ref) refs.set(String(s.ref), e.id)
  }
  for (const [e, s, i] of late) for (const [k, p] of [['from', 'a'], ['to', 'b']]) if (s[k]) {
    const id = find(String(s[k])); if (!id) throw new Error(`Element ${i}: "${k}" refers to unknown element "${s[k]}"`)
    e[p] = id
    const side = { top: [.5, 0], right: [1, .5], bottom: [.5, 1], left: [0, .5] }[s[k + '_side']]; if (side) [e[p === 'a' ? 'ax' : 'bx'], e[p === 'a' ? 'ay' : 'by']] = side
  }
  // Links auf Elemente derselben Lieferung: url "#ref=agenda"
  for (const [i, s] of specs.entries()) if (typeof s.link_to === 'string') { const id = find(s.link_to); if (!id) throw new Error(`Element ${i}: link_to "${s.link_to}" not found`); out[i].url = '#el=' + id }
  return { els: out, refs: Object.fromEntries(refs) }
}
const NAMES = Object.fromEntries(Object.entries(STICKY).map(([k, v]) => [v, k]))
export function toSpec(e, map) {
  const f = e.p && map.get(e.p), r = n => Math.round(n * 10) / 10, o = { id: e.id, type: e.type }
  if (e.text) o.text = e.text
  if (e.type === 'line') { if (e.a) o.from = e.a; if (e.b) o.to = e.b; if (!e.a || !e.b) Object.assign(o, { x: r(e.x1), y: r(e.y1), x2: r(e.x2), y2: r(e.y2) }); o.path = e.k; return o }
  Object.assign(o, { x: r(e.x - (f?.x || 0)), y: r(e.y - (f?.y || 0)), w: r(e.w), h: r(e.h) })
  if (f) o.frame = f.id
  if (e.type === 'shape') o.shape = e.k
  if (e.type === 'table') { o.rows = tableData(e); if (e.hr) o.header_row = true; if (e.hc) o.header_column = true }
  if (e.fill) o.color = NAMES[e.fill] || e.fill
  if (e.url) o.url = e.url
  if (e.fs) o.font_size = e.fs
  if (e.lo) o.low_label = e.lo; if (e.hi) o.high_label = e.hi
  if (e.name) o.name = e.name
  if (e.lk === 3) o.guest_locked = true; else if (e.lk) o.locked = true
  return o
}
