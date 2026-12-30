// Tabelle: cols/rows sind Listen {i: Kennung, w|h: Anteil}, Zellen stehen einzeln unter c_<Zeile>_<Spalte> (Text) und b_… (Farbe).
// So können mehrere Leute gleichzeitig verschiedene Zellen bearbeiten, Zeilen verschieben und löschen.
import { uid, make, isDark } from './model.mjs'
import { rot } from './geo.mjs'
export const ck = (r, c) => `c_${r}_${c}`
export function tableGeo(e) {
  const go = (l, k, at, size) => { const s = l.reduce((n, x) => n + x[k], 0) || 1; let p = at; return l.map(x => { const d = x[k] / s * size, o = { i: x.i, p, d }; p += d; return o }) }
  return { cols: go(e.cols || [], 'w', e.x, e.w), rows: go(e.rows || [], 'h', e.y, e.h) }
}
/** Zelle als Pseudo-Element, damit Textumbruch und Zeichnen dieselben sind wie überall. */
export function cellEl(e, ri, ci, G = tableGeo(e)) {
  const r = G.rows[ri], c = G.cols[ci]; if (!r || !c) return null
  const k = ck(r.i, c.i), head = (e.hr && ri === 0) || (e.hc && ci === 0), fill = e['b' + k.slice(1)] || (head ? e.hf || '#1D3550' : e.fill)
  return { id: e.id + '|' + k, key: k, type: 'cell', ri, ci, x: c.p, y: r.p, w: c.d, h: r.d, text: e[k] || '', fs: e.fs, ff: e.ff, b: e.b || head, i: e.i, u: e.u, al: e.al || 'left', va: 'middle', fill, tc: head && !e['b' + k.slice(1)] ? undefined : e.tc && !isDark(fill) ? e.tc : undefined }
}
export function cellAt(e, x, y) {
  const [px, py] = rot(x, y, e.x + e.w / 2, e.y + e.h / 2, -(e.r || 0)), G = tableGeo(e), f = (l, v) => l.findIndex(o => v >= o.p && v <= o.p + o.d)
  const ri = f(G.rows, py), ci = f(G.cols, px); return ri < 0 || ci < 0 ? null : { ri, ci }
}
/** Linie zwischen zwei Spalten oder Zeilen in der Nähe des Punkts. */
export function edgeAt(e, x, y, tol) {
  const [px, py] = rot(x, y, e.x + e.w / 2, e.y + e.h / 2, -(e.r || 0)), G = tableGeo(e); if (px < e.x || py < e.y || px > e.x + e.w || py > e.y + e.h) return null
  for (let i = 0; i < G.cols.length - 1; i++) if (Math.abs(px - G.cols[i].p - G.cols[i].d) < tol) return { k: 'cols', i }
  for (let i = 0; i < G.rows.length - 1; i++) if (Math.abs(py - G.rows[i].p - G.rows[i].d) < tol) return { k: 'rows', i }
  return null
}
export function makeTable(data, o = {}) {
  const n = Math.max(1, ...data.map(r => r.length)), cols = Array.from({ length: n }, () => ({ i: uid(4), w: 160 })), rows = data.map(() => ({ i: uid(4), h: 56 }))
  const e = make('table', { w: n * 160, h: rows.length * 56, cols, rows, ...o })
  data.forEach((r, ri) => r.forEach((v, ci) => { if (v !== '' && v != null) e[ck(rows[ri].i, cols[ci].i)] = String(v) })); return e
}
const real = e => { const G = tableGeo(e); return { cols: G.cols.map(c => ({ i: c.i, w: c.d })), rows: G.rows.map(r => ({ i: r.i, h: r.d })) } }
export function addLine(e, kind, at) {
  const R = real(e), k = kind === 'cols' ? 'w' : 'h', l = R[kind], ref = l[Math.min(l.length - 1, Math.max(0, at - 1))]; l.splice(at, 0, { i: uid(4), [k]: ref[k] })
  return { ...R, [k]: e[k] + ref[k] }
}
export function delLine(e, kind, at) {
  const R = real(e), k = kind === 'cols' ? 'w' : 'h', [x] = R[kind].splice(at, 1), p = { ...R, [k]: e[k] - x[k] }
  for (const q in e) if (/^[cb]_/.test(q) && q.split('_')[kind === 'cols' ? 2 : 1] === x.i) p[q] = null
  return p
}
export function setEdge(e, kind, i, delta) {
  const R = real(e), k = kind === 'cols' ? 'w' : 'h', l = R[kind], d = Math.max(16 - l[i][k], Math.min(l[i + 1][k] - 16, delta)); l[i][k] += d; l[i + 1][k] -= d; return R
}
export function growRow(e, ri, h) { const R = real(e), d = h - R.rows[ri].h; if (d <= .5) return null; R.rows[ri].h = h; return { ...R, h: e.h + d } }
export const tableData = e => (e.rows || []).map(r => (e.cols || []).map(c => e[ck(r.i, c.i)] || ''))
/** Tabelle in einzelne Rechtecke zerlegt (Miro kennt über die Schnittstelle keine Tabellen). */
export function tableShapes(e) { const G = tableGeo(e), o = []; e.rows.forEach((_, ri) => e.cols.forEach((_, ci) => { const c = cellEl(e, ri, ci, G); o.push(make('shape', { id: `${e.id}_${ri}_${ci}`, x: c.x, y: c.y, w: c.w, h: c.h, z: e.z, p: e.p, k: 'rect', fill: c.fill, sc: '#A9BACC', sw: 1, text: c.text, fs: e.fs, al: c.al, b: c.b, tc: c.tc || (isDark(c.fill) ? '#FFFFFF' : '#0E1B2B') })) })); return o }
