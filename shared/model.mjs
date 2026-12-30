// Datenmodell: jedes Element ist ein flaches Objekt. Läuft im Browser und auf dem Server.
export const STICKY = {
  yellow: '#FFE27A', light_yellow: '#FFF3B8', orange: '#FFBE76', red: '#F58A84', pink: '#F7A8CF', light_pink: '#FBD3E4',
  violet: '#CDB7F6', blue: '#8FBCF5', light_blue: '#C7E0FA', cyan: '#92DDE0', green: '#A6DB8D', light_green: '#DAF0BE',
  gray: '#E4E8ED', black: '#26313F'
}
export const FILLS = ['#FFFFFF', '#EEF2F6', '#D5DEE8', '#A9BACC', '#1D3550', '#0E1B2B', '#FFF3B8', '#FFE27A', '#E5A23E', '#FBD3E4', '#F58A84', '#CDB7F6', '#C7E0FA', '#8FBCF5', '#DAF0BE', '#A6DB8D', '#92DDE0']
export const INKS = ['#0E1B2B', '#5D6B7A', '#FFFFFF', '#A0650F', '#E5A23E', '#C43D35', '#B0317A', '#6B45C6', '#2463B8', '#0F7F86', '#3B7D22']
export const FONTS = { sans: 'Figtree', serif: 'Source Serif 4', hand: 'Caveat', mono: 'JetBrains Mono' }
export const SHAPES = ['round', 'rect', 'circle', 'diamond', 'pill', 'triangle', 'hexagon', 'parallelogram', 'star', 'cylinder', 'arrow', 'chevron', 'bubble', 'cloud', 'doc', 'plus', 'trapezoid', 'octagon', 'heart']
export const TYPES = ['sticky', 'text', 'shape', 'frame', 'line', 'image', 'pen', 'emoji', 'stack', 'scale', 'file', 'link', 'table']
export const TEXTY = new Set(['sticky', 'text', 'shape', 'frame', 'line', 'stack', 'scale', 'link'])

const DEF = {
  sticky: { w: 200, h: 200, fill: STICKY.yellow, text: '', fs: 0, al: 'center', va: 'middle' },
  stack: { w: 200, h: 220, fill: STICKY.yellow, text: '', fs: 0, al: 'center', va: 'middle' },
  text: { w: 240, h: 34, text: '', fs: 24, al: 'left', va: 'top' },
  shape: { w: 200, h: 120, k: 'round', fill: '#FFFFFF', sc: '#0E1B2B', sw: 2, text: '', fs: 20, al: 'center', va: 'middle' },
  frame: { w: 1600, h: 900, fill: '#FFFFFF', text: '' },
  line: { k: 'curve', sc: '#0E1B2B', sw: 2, ha: 'none', hb: 'arrow', text: '', fs: 16, x1: 0, y1: 0, x2: 200, y2: 0 },
  image: { w: 400, h: 300, asset: '' },
  pen: { w: 1, h: 1, pts: [], sc: '#0E1B2B', sw: 4 },
  emoji: { w: 80, h: 80, text: '👍' },
  scale: { w: 700, h: 180, text: '', lo: '', hi: '', fill: '#FFFFFF', fs: 26 },
  file: { w: 595, h: 842, asset: '', name: '', page: 1, pages: 1 },
  table: { w: 640, h: 224, cols: [], rows: [], fill: '#FFFFFF', hr: true, fs: 18, al: 'left' },
  link: { w: 340, h: 92, url: '', text: '', fill: '#FFFFFF', fs: 18, al: 'left', va: 'middle' }
}
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
export function uid(n = 10) {
  const b = crypto.getRandomValues(new Uint8Array(n)); let s = ''
  for (const x of b) s += ABC[x % 62]
  return s
}
export const make = (type, props = {}) => ({ id: uid(), type, x: 0, y: 0, z: 0, ...DEF[type], ...props })
export const defaults = type => DEF[type]

export function isDark(hex) {
  if (!hex || hex[0] !== '#') return false
  const n = parseInt(hex.length === 4 ? hex.slice(1).replace(/./g, '$&$&') : hex.slice(1, 7), 16)
  return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 < 128
}
export const inkOf = el => el.tc || (el.type !== 'text' && el.type !== 'line' && el.fill && (el.op ?? 1) > .5 && isDark(el.fill) ? '#FFFFFF' : '#0E1B2B')

/** Zeichenreihenfolge: Frames (außen vor innen) zuerst, dann alles andere nach z. */
export function sortEls(map) {
  const depth = el => { let d = 0, p = el.p; while (p && d < 12) { const f = map.get(p); if (!f) break; d++; p = f.p } return d }
  const fr = [], rest = []
  for (const e of map.values()) (e.type === 'frame' ? fr : rest).push(e)
  const dc = new Map(fr.map(f => [f.id, depth(f)]))
  fr.sort((a, b) => dc.get(a.id) - dc.get(b.id) || a.z - b.z || (a.id < b.id ? -1 : 1))
  rest.sort((a, b) => a.z - b.z || (a.id < b.id ? -1 : 1))
  return fr.concat(rest)
}
/** Frames in Lesereihenfolge: eigene Reihenfolge (ord), sonst zeilenweise. */
export function sortFrames(els) {
  const f = els.filter(e => e.type === 'frame')
  return f.sort((a, b) => {
    if (a.ord != null || b.ord != null) return (a.ord ?? 1e9) - (b.ord ?? 1e9)
    const same = Math.abs(a.y - b.y) < Math.min(a.h, b.h) / 2
    return same ? a.x - b.x : a.y - b.y
  })
}
/** Oberster Frame, in dem der Punkt liegt. skip = Ids, die nicht infrage kommen. */
export function frameAt(map, x, y, skip, minArea = 0) {
  let best = null, area = Infinity
  for (const f of map.values()) {
    if (f.type !== 'frame' || skip?.has(f.id)) continue
    if (x >= f.x && y >= f.y && x <= f.x + f.w && y <= f.y + f.h && f.w * f.h < area && f.w * f.h > minArea) { best = f.id; area = f.w * f.h }
  }
  return best
}
export function descendants(map, id) {
  const out = [], todo = [id], seen = new Set([id])
  while (todo.length) { const p = todo.pop(); for (const e of map.values()) if (e.p === p && !seen.has(e.id)) { seen.add(e.id); out.push(e.id); todo.push(e.id) } }
  return out
}
/** Pfeile, die an einem der Elemente hängen (werden mit gelöscht). */
export const attached = (map, ids) => [...map.values()].filter(l => l.type === 'line' && !ids.has(l.id) && (ids.has(l.a) || ids.has(l.b))).map(l => l.id)
