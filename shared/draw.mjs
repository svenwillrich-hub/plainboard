// Zeichnet Elemente auf einen 2D-Kontext. Derselbe Code für Browser, Export und Server (Vorschaubilder, MCP).
import { inkOf, isDark } from './model.mjs'
import { linePath, midOf, penPts } from './geo.mjs'
import { tableGeo, cellEl } from './table.mjs'
import { place, fontCss, uiFont, LH } from './text.mjs'

export function shapePath(c, e) {
  const { x, y, w, h } = e
  c.beginPath()
  const poly = p => { p.forEach(([u, v], i) => c[i ? 'lineTo' : 'moveTo'](x + u * w, y + v * h)); c.closePath() }
  switch (e.k) {
    case 'rect': c.rect(x, y, w, h); break
    case 'circle': c.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, 7); break
    case 'pill': c.roundRect(x, y, w, h, Math.min(w, h) / 2); break
    case 'diamond': poly([[.5, 0], [1, .5], [.5, 1], [0, .5]]); break
    case 'triangle': poly([[.5, 0], [1, 1], [0, 1]]); break
    case 'hexagon': poly([[.2, 0], [.8, 0], [1, .5], [.8, 1], [.2, 1], [0, .5]]); break
    case 'parallelogram': poly([[.2, 0], [1, 0], [.8, 1], [0, 1]]); break
    case 'arrow': poly([[0, .22], [.62, .22], [.62, 0], [1, .5], [.62, 1], [.62, .78], [0, .78]]); break
    case 'star': poly(Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? .2 : .5; return [.5 + r * Math.cos(a), .5 + r * Math.sin(a)] })); break
    case 'cylinder': {
      const r = h * .11
      c.moveTo(x, y + r); c.ellipse(x + w / 2, y + r, w / 2, r, 0, Math.PI, 0); c.lineTo(x + w, y + h - r)
      c.ellipse(x + w / 2, y + h - r, w / 2, r, 0, 0, Math.PI); c.closePath(); break
    }
    case 'chevron': { const d = Math.min(.3 * w, h * .4) / w; poly([[0, 0], [1 - d, 0], [1, .5], [1 - d, 1], [0, 1], [d, .5]]); break }
    case 'trapezoid': { const d = Math.min(.25, h * .55 / w); poly([[d, 0], [1 - d, 0], [1, 1], [0, 1]]); break }
    case 'octagon': poly([[.28, 0], [.72, 0], [1, .28], [1, .72], [.72, 1], [.28, 1], [0, .72], [0, .28]]); break
    case 'plus': poly([[.32, 0], [.68, 0], [.68, .32], [1, .32], [1, .68], [.68, .68], [.68, 1], [.32, 1], [.32, .68], [0, .68], [0, .32], [.32, .32]]); break
    case 'bubble': { const b = y + h * .82, r = Math.min(w, h) * .12; c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r); c.lineTo(x + w, b - r); c.quadraticCurveTo(x + w, b, x + w - r, b); c.lineTo(x + w * .42, b); c.lineTo(x + w * .2, y + h); c.lineTo(x + w * .24, b); c.lineTo(x + r, b); c.quadraticCurveTo(x, b, x, b - r); c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath(); break }
    case 'doc': c.moveTo(x, y); c.lineTo(x + w, y); c.lineTo(x + w, y + h * .86); c.bezierCurveTo(x + w * .7, y + h * .68, x + w * .35, y + h * 1.12, x, y + h * .9); c.closePath(); break
    case 'cloud': { const B = [[.22, .82, .02, .84, -.03, .52, .14, .46], [.06, .2, .3, .1, .38, .24], [.46, -.02, .76, .02, .76, .26], [.96, .22, 1.06, .52, .9, .6], [.98, .84, .76, .92, .68, .8], [.6, .98, .32, .98, .22, .82]]; c.moveTo(x + B[0][0] * w, y + B[0][1] * h); B.forEach((q, i) => { const p = i ? q : q.slice(2); c.bezierCurveTo(x + p[0] * w, y + p[1] * h, x + p[2] * w, y + p[3] * h, x + p[4] * w, y + p[5] * h) }); c.closePath(); break }
    case 'heart': c.moveTo(x + w * .5, y + h * .96); c.bezierCurveTo(x - w * .18, y + h * .5, x + w * .08, y - h * .14, x + w * .5, y + h * .22); c.bezierCurveTo(x + w * .92, y - h * .14, x + w * 1.18, y + h * .5, x + w * .5, y + h * .96); c.closePath(); break
    default: c.roundRect(x, y, w, h, Math.min(w, h, 160) * .12)
  }
}
function dash(c, e) { c.setLineDash(e.sd === 'dash' ? [e.sw * 3 + 2, e.sw * 2 + 3] : e.sd === 'dot' ? [.1, e.sw * 2 + 2] : []); c.lineCap = e.sd === 'dot' ? 'round' : 'butt' }

function text(c, e, env) {
  if (!e.text || env.editing === e.id) return
  const { fs, items } = place(c, e), ink = inkOf(e)
  if (fs * env.z < 2.6) { // zu klein zum Lesen: Balken statt Buchstaben, bleibt auch bei großen Boards flüssig
    c.globalAlpha *= .3; c.fillStyle = ink
    for (const r of items) if (r.t.trim()) c.fillRect(r.x, r.y + r.h * .35, r.w, r.h * .35)
    return
  }
  c.textBaseline = 'middle'; c.textAlign = 'left'
  let f = ''
  for (const r of items) {
    const n = fontCss(e, fs, r.b); if (n !== f) c.font = f = n
    c.fillStyle = r.u && !isDark(e.fill) && !e.tc ? '#2463B8' : ink
    c.fillText(r.t, r.x, r.y + r.h / 2)
    if (e.u || r.u) c.fillRect(r.x, r.y + r.h * .84, r.w, Math.max(1, fs * .06))
  }
}
function head(c, kind, tip, from, sw, col) {
  if (!kind || kind === 'none') return
  const a = Math.atan2(tip[1] - from[1], tip[0] - from[0]), s = 7 + sw * 3
  c.save(); c.translate(tip[0], tip[1]); c.rotate(a); c.fillStyle = c.strokeStyle = col; c.setLineDash([])
  c.beginPath()
  if (kind === 'dot') { c.arc(0, 0, s * .4, 0, 7); c.fill() } else { c.moveTo(0, 0); c.lineTo(-s, -s * .5); c.lineTo(-s, s * .5); c.closePath(); c.fill() }
  c.restore()
}
function line(c, e, env) {
  const p = linePath(e, env.get), n = p.pts.length
  c.strokeStyle = e.sc; c.lineWidth = e.sw; dash(c, e); c.lineJoin = 'round'
  const pull = (kind, tip, from) => { if (!kind || kind !== 'arrow') return tip; const d = Math.hypot(tip[0] - from[0], tip[1] - from[1]) || 1, s = Math.min(d * .9, (7 + e.sw * 3) * .8); return [tip[0] + (from[0] - tip[0]) / d * s, tip[1] + (from[1] - tip[1]) / d * s] }
  const pts = p.pts.map(q => q), A = pull(e.ha, pts[0], pts[1]), B = pull(e.hb, pts[n - 1], pts[n - 2])
  c.beginPath(); c.moveTo(A[0], A[1])
  if (e.k === 'elbow') { for (let i = 1; i < n - 1; i++) c.arcTo(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], Math.min(10, Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) / 2, Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]) / 2)) } else for (let i = 1; i < n - 1; i++) c.lineTo(pts[i][0], pts[i][1])
  c.lineTo(B[0], B[1]); c.stroke(); c.setLineDash([])
  head(c, e.ha, pts[0], pts[1], e.sw, e.sc); head(c, e.hb, pts[n - 1], pts[n - 2], e.sw, e.sc)
  if (e.text && env.editing !== e.id) {
    const m = midOf(pts), ls = e.text.split('\n'); c.font = fontCss(e, e.fs, e.b); c.textAlign = 'center'; c.textBaseline = 'middle'
    const w = Math.max(...ls.map(t => c.measureText(t).width)) + e.fs * .8, h = ls.length * e.fs * LH + 4
    c.fillStyle = env.bg || '#F6F8FA'; c.globalAlpha = .92; c.beginPath(); c.roundRect(m[0] - w / 2, m[1] - h / 2, w, h, 6); c.fill(); c.globalAlpha = 1
    c.fillStyle = e.tc || e.sc; ls.forEach((t, i) => c.fillText(t, m[0], m[1] - h / 2 + 2 + (i + .5) * e.fs * LH))
  }
}
const cover = (c, e, label) => {
  c.fillStyle = '#E4E8ED'; c.fillRect(e.x, e.y, e.w, e.h)
  if (label) { c.fillStyle = '#5D6B7A'; c.textAlign = 'center'; c.textBaseline = 'middle'; const fs = Math.min(e.w / 16, 28); c.font = uiFont(600, fs); c.fillText(label, e.x + e.w / 2, e.y + e.h / 2, e.w * .9) }
}
export const scaleTrack = e => ({ x0: e.x + e.w * .07, x1: e.x + e.w * .93, y: e.y + e.h * .64 })

export function drawEl(c, e, env) {
  c.save()
  if (e.r && e.type !== 'line') { c.translate(e.x + e.w / 2, e.y + e.h / 2); c.rotate(e.r * Math.PI / 180); c.translate(-e.x - e.w / 2, -e.y - e.h / 2) }
  const op = e.op ?? 1
  switch (e.type) {
    case 'frame': {
      if (e.fill !== 'none') { c.fillStyle = e.fill; c.fillRect(e.x, e.y, e.w, e.h) }
      c.strokeStyle = '#D5DEE8'; c.lineWidth = Math.min(1 / env.z, e.w / 200); c.strokeRect(e.x, e.y, e.w, e.h)
      if (env.titles !== false && env.editing !== e.id && e.text && e.w * env.z > 40) {
        const fs = 13 / env.z; c.font = uiFont(600, fs); c.fillStyle = '#5D6B7A'; c.textBaseline = 'alphabetic'; c.textAlign = 'left'
        let t = e.text; if (c.measureText(t).width > e.w) { while (t.length > 1 && c.measureText(t + '…').width > e.w) t = t.slice(0, -1); t += '…' }
        c.fillText(t, e.x, e.y - 6 / env.z)
      }
      break
    }
    case 'sticky':
      c.fillStyle = 'rgba(14,27,43,.07)'; c.fillRect(e.x + e.w * .015, e.y + e.h * .02, e.w * .97, e.h)
      c.fillStyle = e.fill; c.fillRect(e.x, e.y, e.w, e.h)
      if (env.hidden?.(e)) { c.fillStyle = 'rgba(14,27,43,.16)'; for (const [i, k] of [.6, .72, .44].entries()) { c.beginPath(); c.roundRect(e.x + e.w * (1 - k) / 2, e.y + e.h * (.34 + i * .13), e.w * k, e.h * .055, e.h * .03); c.fill() } } else text(c, e, env)
      break
    case 'stack': {
      const h = e.h * .9
      for (const i of [2, 1, 0]) { c.fillStyle = e.fill; c.fillRect(e.x + e.w * .025 * i, e.y + e.h * .05 * i, e.w * (1 - .05 * i), h); c.strokeStyle = 'rgba(14,27,43,.16)'; c.lineWidth = Math.max(1, e.w * .005); c.strokeRect(e.x + e.w * .025 * i, e.y + e.h * .05 * i, e.w * (1 - .05 * i), h) }
      if (e.text) text(c, e, env)
      else { c.strokeStyle = isDark(e.fill) ? '#fff' : 'rgba(14,27,43,.45)'; c.lineWidth = e.w * .018; c.lineCap = 'round'; const x = e.x + e.w / 2, y = e.y + h / 2, s = e.w * .09; c.beginPath(); c.moveTo(x - s, y); c.lineTo(x + s, y); c.moveTo(x, y - s); c.lineTo(x, y + s); c.stroke() }
      break
    }
    case 'text':
      if (e.fill && e.fill !== 'none') { c.globalAlpha = op; c.fillStyle = e.fill; c.fillRect(e.x - 6, e.y - 3, e.w + 12, e.h + 6); c.globalAlpha = 1 }
      text(c, e, env); break
    case 'shape':
      shapePath(c, e)
      if (e.fill !== 'none') { c.globalAlpha = op; c.fillStyle = e.fill; c.fill(); c.globalAlpha = 1 }
      if (e.sw && e.sc !== 'none') { c.strokeStyle = e.sc; c.lineWidth = e.sw; c.lineJoin = 'round'; dash(c, e); c.stroke(); c.setLineDash([]) }
      if (e.k === 'cylinder' && e.sw && e.sc !== 'none') { c.beginPath(); c.ellipse(e.x + e.w / 2, e.y + e.h * .11, e.w / 2, e.h * .11, 0, 0, Math.PI); c.stroke() }
      text(c, e, env); break
    case 'line': line(c, e, env); break
    case 'image': { const im = env.img?.(e.asset, e); im ? c.drawImage(im, e.x, e.y, e.w, e.h) : cover(c, e, ''); break }
    case 'table': {
      const T = tableGeo(e), hair = Math.max(1, Math.min(e.w, e.h) / 400)
      for (let r = 0; r < T.rows.length; r++) for (let k = 0; k < T.cols.length; k++) { const q = cellEl(e, r, k, T); if (q.fill !== 'none') { c.fillStyle = q.fill; c.fillRect(q.x, q.y, q.w, q.h) } if (q.text) text(c, q, { ...env, editing: env.editing === e.id && env.cell === q.key ? q.id : null }) }
      c.strokeStyle = '#A9BACC'; c.lineWidth = hair; c.beginPath(); for (const k of T.cols.slice(1)) { c.moveTo(k.p, e.y); c.lineTo(k.p, e.y + e.h) } for (const r of T.rows.slice(1)) { c.moveTo(e.x, r.p); c.lineTo(e.x + e.w, r.p) } c.rect(e.x, e.y, e.w, e.h); c.stroke(); break
    }
    case 'file': {
      if (e.pages === 0) { // beliebige Datei: Karte mit Endung, Name und Größe
        const s = e.h; c.fillStyle = '#fff'; c.beginPath(); c.roundRect(e.x, e.y, e.w, e.h, s * .1); c.fill(); c.strokeStyle = '#D5DEE8'; c.lineWidth = s * .015; c.stroke()
        const X = e.x + s * .2, Y0 = e.y + s * .16, W = s * .52, H = s * .68, f = W * .28; c.fillStyle = ({ doc: '#2463B8', docx: '#2463B8', xls: '#3B7D22', xlsx: '#3B7D22', csv: '#3B7D22', ppt: '#D9622B', pptx: '#D9622B', zip: '#A0650F' })[e.ext] || '#1D3550'
        c.beginPath(); c.moveTo(X, Y0); c.lineTo(X + W - f, Y0); c.lineTo(X + W, Y0 + f); c.lineTo(X + W, Y0 + H); c.lineTo(X, Y0 + H); c.closePath(); c.fill(); c.fillStyle = 'rgba(255,255,255,.45)'; c.beginPath(); c.moveTo(X + W - f, Y0); c.lineTo(X + W, Y0 + f); c.lineTo(X + W - f, Y0 + f); c.closePath(); c.fill()
        c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = uiFont(700, W * .28); c.fillText((e.ext || '?').toUpperCase().slice(0, 4), X + W / 2, Y0 + H * .66, W * .86)
        text(c, { ...e, type: 'cell', id: e.id, x: e.x + s * .86, y: e.y + s * .12, w: e.w - s * .98, h: s * .52, text: e.name, fs: s * .17, al: 'left', va: 'middle', b: true, fill: '#fff' }, env)
        c.font = uiFont(400, s * .13); c.fillStyle = '#5D6B7A'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(e.size > 1e6 ? (e.size / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round((e.size || 0) / 1e3)) + ' KB', e.x + s * .92, e.y + s * .76); break
      }
      const im = env.page?.(e); c.fillStyle = '#fff'; c.fillRect(e.x, e.y, e.w, e.h)
      im ? c.drawImage(im, e.x, e.y, e.w, e.h) : cover(c, e, e.name || 'PDF')
      c.strokeStyle = '#D5DEE8'; c.lineWidth = Math.max(1, e.w / 600); c.strokeRect(e.x, e.y, e.w, e.h); break
    }
    case 'pen': {
      const p = penPts(e); if (!p.length) break
      c.strokeStyle = e.sc; c.lineWidth = e.sw; c.lineCap = c.lineJoin = 'round'; if (e.hl) { c.globalAlpha = .38; c.globalCompositeOperation = 'multiply' }
      c.beginPath(); c.moveTo(p[0][0], p[0][1])
      for (let i = 1; i < p.length - 1; i++) c.quadraticCurveTo(p[i][0], p[i][1], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2)
      const l = p[p.length - 1]; c.lineTo(l[0], l[1] + (p.length === 1 ? .1 : 0)); c.stroke(); break
    }
    case 'emoji': { const s = Math.min(e.w, e.h) * .8; c.font = `${s}px "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji"`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#000'; c.fillText(e.text, e.x + e.w / 2, e.y + e.h * .55); break }
    case 'link': {
      c.fillStyle = e.fill; c.beginPath(); c.roundRect(e.x, e.y, e.w, e.h, 10); c.fill(); c.strokeStyle = '#D5DEE8'; c.lineWidth = 1.5; c.stroke()
      const s = e.h * .56, bx = e.x + e.h * .2, by = e.y + e.h * .22
      c.fillStyle = '#1D3550'; c.beginPath(); c.roundRect(bx, by, s, s, s * .2); c.fill()
      c.strokeStyle = '#E5A23E'; c.lineWidth = s * .08; c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.moveTo(bx + s * .32, by + s * .68); c.lineTo(bx + s * .68, by + s * .32); c.moveTo(bx + s * .4, by + s * .32); c.lineTo(bx + s * .68, by + s * .32); c.lineTo(bx + s * .68, by + s * .6); c.stroke()
      text(c, { ...e, text: e.text || e.url }, env)
      let host = e.url; try { host = new URL(e.url).host } catch { }
      const f = e.h * .15; c.font = uiFont(400, f); c.fillStyle = '#5D6B7A'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(host, e.x + e.h * .95, e.y + e.h * .77, e.w - e.h * 1.1); break
    }
    case 'scale': {
      if (e.fill !== 'none') { c.fillStyle = e.fill; c.beginPath(); c.roundRect(e.x, e.y, e.w, e.h, e.h * .08); c.fill() }
      text(c, { ...e, al: 'left', va: 'middle' }, env)
      const t = scaleTrack(e), ink = inkOf(e), r = e.h * .075
      c.strokeStyle = isDark(e.fill) ? '#4F6D8E' : '#A9BACC'; c.lineWidth = e.h * .03; c.lineCap = 'round'; c.beginPath(); c.moveTo(t.x0, t.y); c.lineTo(t.x1, t.y); c.stroke()
      const fs = Math.min(e.h * .1, e.w * .035); c.font = uiFont(400, fs); c.fillStyle = ink; c.textBaseline = 'middle'
      c.textAlign = 'left'; c.fillText(e.lo || '', t.x0, e.y + e.h * .87, e.w * .42); c.textAlign = 'right'; c.fillText(e.hi || '', t.x1, e.y + e.h * .87, e.w * .42)
      const ds = env.dots?.(e.id) || []
      for (const d of ds) { c.fillStyle = d.color; c.strokeStyle = '#fff'; c.lineWidth = r * .25; c.beginPath(); c.arc(t.x0 + (t.x1 - t.x0) * d.v, t.y, r, 0, 7); c.fill(); c.stroke() }
      if (ds.length > 1) { const m = t.x0 + (t.x1 - t.x0) * ds.reduce((a, d) => a + d.v, 0) / ds.length; c.fillStyle = ink; c.beginPath(); c.moveTo(m, t.y - r * 1.4); c.lineTo(m - r * .8, t.y - r * 2.6); c.lineTo(m + r * .8, t.y - r * 2.6); c.fill() }
      break
    }
  }
  c.restore()
}
