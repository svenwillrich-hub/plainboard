import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas'
import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { drawEl } from '../shared/draw.mjs'
import { setFam } from '../shared/text.mjs'
import { sortEls } from '../shared/model.mjs'
import { bbox, union, overlap } from '../shared/geo.mjs'
import { q } from './db.mjs'
for (const [dir, fam] of [['figtree', 'Figtree'], ['source-serif-4', 'Source Serif 4'], ['caveat', 'Caveat'], ['jetbrains-mono', 'JetBrains Mono']]) {
  const p = fileURLToPath(new URL(`../node_modules/@fontsource/${dir}/files/`, import.meta.url))
  for (const f of readdirSync(p)) { const m = /-latin-(400|600|700)-(normal|italic)\.woff2$/.exec(f); if (m) GlobalFonts.registerFromPath(p + f, `${fam} ${m[1]}${m[2] === 'italic' ? 'i' : ''}`) }
}
setFam((f, w, i) => { const n = `${f} ${w}`; return i && GlobalFonts.has(n + 'i') ? n + 'i' : n })
export const measure = createCanvas(8, 8).getContext('2d')
/** Zeichnet einen Ausschnitt als Bild. region = Board-Koordinaten, sonst alles. */
export async function render(map, { region, maxW = 1400, maxH = 1100, mime = 'image/png', dots, pad = 40, bg = '#F6F8FA', titles, hidden } = {}) {
  const get = id => map.get(id), els = sortEls(map)
  const b = region || union(els.map(e => bbox(e, get))) || { x: 0, y: 0, w: 1200, h: 800 }
  const r = { x: b.x - pad, y: b.y - pad, w: Math.max(1, b.w + 2 * pad), h: Math.max(1, b.h + 2 * pad) }, z = Math.min(maxW / r.w, maxH / r.h, 3)
  const cv = createCanvas(Math.max(1, Math.round(r.w * z)), Math.max(1, Math.round(r.h * z))), c = cv.getContext('2d')
  const vis = els.filter(e => overlap(bbox(e, get), r)), imgs = new Map()
  for (const id of new Set(vis.filter(e => e.type === 'image' && e.asset).map(e => e.asset))) {
    try { const [a] = await q('select data from assets where id=$1', [id]); if (a) imgs.set(id, await loadImage(a.data)) } catch { }
  }
  if (bg) { c.fillStyle = bg; c.fillRect(0, 0, cv.width, cv.height) }
  c.scale(z, z); c.translate(-r.x, -r.y)
  for (const e of vis) drawEl(c, e, { z, get, img: id => imgs.get(id), dots, titles, hidden })
  return mime === 'image/png' ? cv.encode('png') : cv.encode('jpeg', 82)
}
