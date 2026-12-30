// Der Editor: Kamera, Werkzeuge, Auswahl, Bearbeiten. React zeigt nur die Bedienelemente darum herum.
import * as Y from 'yjs'
import { make, uid, sortEls, sortFrames, frameAt, descendants, attached, STICKY, isDark, inkOf, TEXTY } from '../../shared/model.mjs'
import { bbox, union, overlap, inside, hit, rot, lineEnds, linePath, midOf, boxOfPts } from '../../shared/geo.mjs'
import { drawEl, scaleTrack } from '../../shared/draw.mjs'
import { tableGeo, cellEl, cellAt, edgeAt, makeTable, addLine, delLine, setEdge, growRow } from '../../shared/table.mjs'
import { fromSpecs } from '../../shared/spec.mjs'
import { newEl, setY, diff } from '../../shared/ytext.mjs'
import { textHeight, naturalWidth, textBox, fitSize, place, clearText, fontCss, LH, plain } from '../../shared/text.mjs'
const ME = 'me', BLUE = '#2F6FDE', AMBER = '#E5A23E'
const layoutH = (q, fs, w) => textHeight(mctx, { ...q, type: 'text', fs, w })
const mctx = document.createElement('canvas').getContext('2d')
const ZOOM = { fine: .05, normal: .1, fast: .19 } // Anteil je Raste: 5 %, 10 %, 20 %
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
export const isTyping = t => t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)

export class Editor {
  constructor({ net, role, me, box, upload, toast, t }) {
    Object.assign(this, { net, role, me, box, upload, toast, t, cam: { x: -200, y: -150, z: .6 }, sel: new Set(), tool: 'select', map: new Map(), ver: 0, subs: new Set(), pending: new Map(), ptrs: new Map(), imgs: new Map(), pdfs: new Map(), guides: [], wheel: localStorage.pb_wheel || 'auto', zoomSpeed: localStorage.pb_zoom || 'fine' })
    this.style = { sticky: { fill: STICKY.yellow }, shape: { k: 'round' }, line: { k: 'curve' }, pen: { sc: '#0E1B2B', sw: 4, hl: false }, emoji: '👍' }
    this.doc = net.doc; this.els = this.doc.getMap('els'); this.meta = this.doc.getMap('meta'); this.votes = this.doc.getMap('votes'); this.dotmap = this.doc.getMap('dots'); this.com = this.doc.getMap('comments'); this.found = []
    this.undoer = new Y.UndoManager(this.els, { captureTimeout: 1e9, trackedOrigins: new Set([ME]) })
    this.els.observeDeep(ev => { for (const e of ev) if (e.target === this.els) for (const k of e.keysChanged) this.refresh(k); else this.refresh(e.path[0]); if (this.editing) this.pull(); this.fresh() })
    const other = () => { this.dirty = true; this.emit() }
    this.meta.observe(other); this.votes.observe(other); this.dotmap.observe(other); this.com.observe(other)
    this.els.forEach((_, k) => this.refresh(k))
    this.cv = document.createElement('canvas'); this.ov = document.createElement('canvas'); this.ov.className = 'overlay'; this.ov.tabIndex = 0; this.ov.setAttribute('aria-label', 'Board'); box.append(this.cv, this.ov)
    const on = (el, n, f, o) => { el.addEventListener(n, f, o); this.off.push(() => el.removeEventListener(n, f, o)) }; this.off = []
    on(this.ov, 'pointerdown', e => this.down(e)); on(this.ov, 'pointermove', e => this.move(e)); on(this.ov, 'pointerup', e => this.up(e)); on(this.ov, 'pointercancel', e => this.up(e, true)); on(this.ov, 'pointerleave', () => { this.hover = null; this.cursorOut = true; this.setAw('cursor', null) })
    on(this.ov, 'dblclick', e => this.dbl(e)); on(box, 'wheel', e => this.onWheel(e), { passive: false }); on(this.ov, 'contextmenu', e => e.preventDefault())
    on(window, 'keydown', e => this.key(e)); on(window, 'keyup', e => { if (e.code === 'Space') { this.space = false; this.cur() } }); on(window, 'blur', () => { this.space = false })
    on(window, 'copy', e => this.copy(e)); on(window, 'cut', e => this.copy(e, true)); on(window, 'paste', e => this.paste(e))
    on(box, 'dragover', e => { e.preventDefault(); if (!this.can) return; e.dataTransfer.dropEffect = 'copy'; if (!this.dropping && !this.block && e.dataTransfer.types.includes('Files')) { this.dropping = true; this.emit() } })
    on(box, 'dragleave', e => { if (!box.contains(e.relatedTarget)) { this.dropping = false; this.emit() } })
    on(window, 'dragover', e => e.preventDefault()); on(window, 'drop', e => e.preventDefault()) // daneben losgelassen: Browser soll die Datei nicht öffnen
    on(box, 'drop', e => { e.preventDefault(); this.dropping = false; this.emit(); if (!this.can) return; const at = this.world(e), d = e.dataTransfer
      if (this.block) { const f = this.block; this.block = null; return f(at) }
      if (d.files.length) return this.addFiles([...d.files], at)
      const u = (d.getData('text/uri-list') || '').split('\n').find(x => /^https?:/.test(x)), z = this.topZ(), w = 320 / this.cam.z; if (u) { this.begin(); const l = make('link', { x: at[0] - w / 2, y: at[1] - w * .13, w, h: w * .27, fs: w * .052, url: u.trim(), z }); this.put([l]); this.home(l.id); this.flush(); this.select([l.id]) } })
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(box); this.resize()
    document.fonts.ready.then(() => this.refont()); this.fontEv = () => this.refont(); document.fonts.addEventListener('loadingdone', this.fontEv)
    for (const f of ['400 20px Figtree', '700 20px Figtree', '600 20px Figtree', '400 20px Caveat', '700 20px Caveat', '400 20px "Source Serif 4"', '700 20px "Source Serif 4"', '400 20px "JetBrains Mono"']) document.fonts.load(f)
    const loop = now => { this.raf = requestAnimationFrame(loop); this.frame(now) }; this.raf = requestAnimationFrame(loop)
  }
  destroy() { cancelAnimationFrame(this.raf); this.endEdit(); this.flush(); this.off.forEach(f => f()); this.ro.disconnect(); document.fonts.removeEventListener('loadingdone', this.fontEv); this.undoer.destroy(); this.cv.remove(); this.ov.remove() }
  refont() { clearText(); this.dirty = true }
  get can() { return this.role !== 'view' }
  get host() { return this.role === 'admin' }

  // ---------- Daten ----------
  subscribe = f => { this.subs.add(f); return () => this.subs.delete(f) }
  snap = () => this.ver
  emit() { this.ver++; this.ovDirty = true; if (!this.emitQ) { this.emitQ = true; const go = () => { if (!this.emitQ) return; this.emitQ = false; this.subs.forEach(f => f()) }; if (document.hidden) setTimeout(go, 60); else { requestAnimationFrame(go); setTimeout(go, 120) } } }
  refresh(id) {
    const m = this.els.get(id)
    if (!m) { this.map.delete(id); this.sel.delete(id); if (this.editing === id) this.endEdit(true) } else this.map.set(id, { ...m.toJSON(), id, ...this.pending.get(id) })
  }
  fresh() { this._sorted = null; this.dirty = true; this.emit() }
  get = id => this.map.get(id)
  get sorted() { return this._sorted ||= sortEls(this.map) }
  get frames() { return sortFrames([...this.map.values()]) }
  begin() { this.flush(); this.undoer.stopCapturing() }
  patch(id, p) {
    const e = this.map.get(id); if (!e || !this.can) return
    this.map.set(id, { ...e, ...p }); this.pending.set(id, { ...this.pending.get(id), ...p }); this.fresh()
    if (!this.ft) this.ft = setTimeout(() => this.flush(), 45)
  }
  flush() {
    clearTimeout(this.ft); this.ft = 0; if (!this.pending.size) return
    const p = this.pending; this.pending = new Map()
    this.doc.transact(() => { for (const [id, o] of p) { const m = this.els.get(id); if (m) for (const k in o) setY(m, k, o[k]) } }, ME)
  }
  put(list) { if (!this.can) return; this.flush(); this.doc.transact(() => { for (const { id, ...p } of list) this.els.set(id, newEl(p)) }, ME) }
  topZ() { let z = 0; for (const e of this.map.values()) if (e.z > z) z = e.z; return z + 1 }
  withKids(ids) { const s = new Set(); for (const i of ids) { s.add(i); if (this.get(i)?.type === 'frame') { const f = this.get(i); descendants(this.map, i).forEach(d => s.add(d)); for (const l of this.map.values()) if (l.type === 'line' && !l.a && !l.b && inside(bbox(l, this.get), f)) s.add(l.id) } } return s }
  /** 1 = gesperrt, 2 = nur Moderation entsperrt, 3 = nur für Gäste gesperrt */
  // Verdecktes Schreiben: neue Notizen sieht nur, wer sie geschrieben hat, bis die Moderation aufdeckt
  get hide() { const h = this.meta.get('hide'); return h?.on ? h : null }
  covered = e => { const h = this.hide; return !!h && e.type === 'sticky' && e.ht === h.id && e.ou !== this.me.id }
  mine() { return { by: this.me.name, ou: this.me.id, ht: this.hide?.id } }
  setHide(on) { const h = this.meta.get('hide'); this.meta.set('hide', on ? { on: true, id: uid(6) } : { ...h, on: false }) }
  lk(e) { return e.lk === 3 ? !this.host : !!e.lk }
  search(text) {
    const nz = v => plain(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), n = nz(text.trim()); this.found = []; this.foundAt = 0
    if (n) for (const e of [...this.sorted].sort((a, b) => (a.y ?? a.y1) - (b.y ?? b.y1) || (a.x ?? a.x1) - (b.x ?? b.x1))) { if (this.covered(e)) continue
      if (e.type === 'table') e.rows.forEach((_, ri) => e.cols.forEach((_, ci) => { const c = cellEl(e, ri, ci); if (c.text && nz(c.text).includes(n)) this.found.push({ id: e.id, cell: true, ri, ci }) }))
      else if (nz([e.text, e.name, e.lo, e.hi, e.type === 'link' ? e.url : ''].filter(Boolean).join(' ')).includes(n)) this.found.push({ id: e.id }) }
    if (this.found.length) this.showHit(0); this.emit(); return this.found.length
  }
  showHit(i) { const n = this.found.length; if (!n) return; this.foundAt = (i + n) % n; const q = this.found[this.foundAt], e = this.get(q.id); if (!e) return; const b = q.cell ? cellEl(e, q.ri, q.ci) : bbox(e, this.get), m = 380 / Math.max(this.cam.z, .35); this.fit({ x: b.x - m / 2, y: b.y - m / 2, w: b.w + m, h: b.h + m }, { max: Math.max(this.cam.z, .9) }); this.emit() }
  // Kommentare
  comment(c) { if (!this.can || !c.text.trim()) return; const id = uid(); this.com.set(id, { ...c, text: c.text.trim().slice(0, 4000), by: this.me.name, uid: this.me.id, color: this.me.color, t: Math.round(this.net.now()) }); return id }
  threads(done) { const o = []; this.com.forEach((c, id) => { if (!c.th && (done || !c.done)) o.push({ id, ...c }) }); return o.sort((a, b) => a.t - b.t) }
  replies(th) { const o = []; this.com.forEach((c, id) => { if (c.th === th) o.push({ id, ...c }) }); return o.sort((a, b) => a.t - b.t) }
  resolve(id, done) { const c = this.com.get(id); if (c) this.com.set(id, { ...c, done }) }
  delComment(id) { this.doc.transact(() => { for (const [k, c] of [...this.com.entries()]) if (c.th === id) this.com.delete(k); this.com.delete(id) }) }
  /** Lage eines Kommentars: hängt am Element, sonst am gemerkten Punkt. */
  comPos(c) { const e = c.el && this.get(c.el); if (!e) return [c.x, c.y]; const b = bbox(e, this.get); return c.fx == null ? [b.x + b.w, b.y] : [b.x + b.w * c.fx, b.y + b.h * c.fy] }
  /** Bausteine und Vorlagen einsetzen: Mitte des Bildschirms, an der Mausstelle oder rechts neben dem Inhalt. */
  insert(list, at) {
    if (!this.can) return; this.endEdit(); this.begin(); const tmp = new Map(list.map(e => [e.id, e])), b = union(list.map(e => bbox(e, i => tmp.get(i)))); if (!b) return
    const big = b.w > 1500 || b.h > 1200, v = this.view(), off = this.inset / this.cam.z; v.x += off; v.w -= off; let x = at ? at[0] - b.w / 2 : v.x + (v.w - b.w) / 2, y = at ? at[1] - b.h / 2 : v.y + (v.h - b.h) / 2
    if (!at && this.map.size) { const box = { x, y, w: b.w, h: b.h }, taken = [...this.map.values()].some(e => (big || e.type !== 'frame') && !(e.lk && e.type === 'shape' && !e.text) && overlap(bbox(e, this.get), box)); if (taken) { const all = union([...this.map.values()].map(e => bbox(e, this.get))); x = all.x + all.w + 120; y = big ? all.y : Math.max(all.y, Math.min(y, all.y + all.h - b.h)) } }
    const ids = this.unpack(list, x - b.x, y - b.y); ids.forEach(i => this.home(i))
    if (!big && ids.length > 1 && !ids.some(i => this.get(i).type === 'frame')) { const g = uid(6); for (const i of ids) if (!['sticky', 'stack', 'scale', 'line'].includes(this.get(i).type)) this.patch(i, { g }) }
    this.flush(); this.setTool('select'); this.select(ids.filter(i => !this.lk(this.get(i)))); const nb = { x, y, w: b.w, h: b.h }; if (!at && (big || !inside(nb, v))) this.fit(nb); return ids
  }
  insertSpecs(specs, at) { return this.insert(fromSpecs(specs, new Map(), mctx).els, at) }
  tableDo(what) {
    const e = this.one(); if (e?.type !== 'table' || this.lk(e)) return; const c = this.cellSel?.id === e.id ? this.cellSel : { ri: e.rows.length - 1, ci: e.cols.length - 1 }; this.endEdit(); this.begin()
    const P = { rowAdd: () => addLine(e, 'rows', c.ri + 1), colAdd: () => addLine(e, 'cols', c.ci + 1), rowDel: () => e.rows.length > 1 && delLine(e, 'rows', c.ri), colDel: () => e.cols.length > 1 && delLine(e, 'cols', c.ci), hr: () => ({ hr: e.hr ? null : true }), hc: () => ({ hc: e.hc ? null : true }) }[what]()
    if (P) { this.patch(e.id, P); this.flush(); const n = this.get(e.id); this.cellSel = { id: e.id, ri: Math.min(c.ri + (what === 'rowAdd' ? 1 : 0), n.rows.length - 1), ci: Math.min(c.ci + (what === 'colAdd' ? 1 : 0), n.cols.length - 1) }; this.emit() }
  }
  cellFill(v) { const e = this.one(), c = this.cellSel, q = e?.type === 'table' && c?.id === e.id && cellEl(e, c.ri, c.ci); this.begin(); if (q) this.patch(e.id, { ['b' + q.key.slice(1)]: v }); else if (e) this.patch(e.id, { fill: v || '#FFFFFF' }); this.flush() }
  openFile(e) { const a = document.createElement('a'); a.href = '/a/' + e.asset + (e.pages === 0 ? '?dl' : ''); if (e.pages) a.target = '_blank'; a.rel = 'noopener'; a.click() }
  /** Alle Seiten eines PDF nebeneinander auslegen. */
  spread(id) {
    const e = this.get(id); if (!e?.pages) return; this.begin(); const n = Math.min(e.pages, 100), cols = Math.min(n, Math.max(3, Math.ceil(Math.sqrt(n * 1.6)))), g = e.w * .06, out = []
    for (let k = 1; k < n; k++) out.push(make('file', { ...e, id: uid(), page: k + 1, lk: undefined, z: this.topZ() + k, x: e.x + (k % cols) * (e.w + g), y: e.y + Math.floor(k / cols) * (e.h + g) }))
    this.patch(id, { page: 1 }); this.put(out); out.forEach(o => this.home(o.id)); this.flush(); this.select([id, ...out.map(o => o.id)]); this.fit(this.selBox())
  }
  mayUnlock(e) { return !(e.lk >= 2) || this.host }
  remove(ids = this.sel) {
    const fixed = i => { const e = this.get(i); return !e || this.lk(e) || (!this.host && e.type === 'frame' && descendants(this.map, i).some(d => this.get(d).lk >= 2)) }, bad = [...ids].filter(fixed), all = this.withKids([...ids].filter(i => !fixed(i))); if (bad.length && !all.size && this.get(bad[0])) this.toast(this.t('hostLocked')); if (!all.size || !this.can) return
    attached(this.map, all).forEach(i => all.add(i)); this.begin(); this.doc.transact(() => { for (const i of all) this.els.delete(i) }, ME); this.sel.clear(); this.emit()
  }
  undo() { this.endEdit(); this.flush(); this.undoer.undo(); this.emit() }
  redo() { this.flush(); this.undoer.redo(); this.emit() }
  home(id) { const e = this.get(id); if (!e || e.type === 'line') return; const p = frameAt(this.map, e.x + e.w / 2, e.y + e.h / 2, this.withKids([id]), e.type === 'frame' ? e.w * e.h : 0); if ((e.p || null) !== p) this.patch(id, { p }) }

  // ---------- Kamera ----------
  resize() {
    const r = this.box.getBoundingClientRect(), d = this.dpr = Math.min(devicePixelRatio || 1, 2); this.W = r.width; this.H = r.height; this.L = r.left; this.T = r.top
    for (const c of [this.cv, this.ov]) { c.width = Math.round(r.width * d); c.height = Math.round(r.height * d); c.style.width = r.width + 'px'; c.style.height = r.height + 'px' }
    this.dirty = true; this.emit()
  }
  screen(x, y) { return [(x - this.cam.x) * this.cam.z, (y - this.cam.y) * this.cam.z] }
  world(e) { return [this.cam.x + (e.clientX - this.L) / this.cam.z, this.cam.y + (e.clientY - this.T) / this.cam.z] }
  setCam(c, user = true) { this.cam = { ...this.cam, ...c }; this.cam.z = clamp(this.cam.z, .02, 6); if (user) { this.anim = null; if (this.follow) { this.follow = null } } this.dirty = true; this.emit(); this.sendView() }
  glide(f, sx, sy) { const from = this.gl ? this.gl.z : this.cam.z; this.anim = null; this.gl = { z: clamp(from * f, .02, 6), sx, sy } }
  zoomAt(f, sx = this.W / 2, sy = this.H / 2) { const z = clamp(this.cam.z * f, .02, 6), wx = this.cam.x + sx / this.cam.z, wy = this.cam.y + sy / this.cam.z; this.setCam({ z, x: wx - sx / z, y: wy - sy / z }) }
  /** Breite einer offenen Seitenleiste links, damit nichts darunter verschwindet. */
  inset = 0
  fit(b, { pad = [84, 60, 104, 60 + this.inset], max = 1.6, quick, keep } = {}) {
    if (!b) return; const w = this.W - pad[1] - pad[3], h = this.H - pad[0] - pad[2], z = clamp(Math.min(w / Math.max(b.w, 1), h / Math.max(b.h, 1)), .02, max)
    const to = { z, x: b.x + b.w / 2 - (pad[3] + w / 2) / z, y: b.y + b.h / 2 - (pad[0] + h / 2) / z }
    if (!keep) this.follow = null
    if (quick || matchMedia('(prefers-reduced-motion: reduce)').matches) { this.anim = null; this.setCam(to, false) } else this.anim = { from: { ...this.cam }, to, t0: performance.now(), ms: 380 }
  }
  fitAll(o) { this.fit(union([...this.map.values()].map(e => bbox(e, this.get))) || { x: 0, y: 0, w: 1600, h: 900 }, o) }
  goto(id) { const e = this.get(id); if (!e) return this.toast(this.t('linkGone')); this.fit(bbox(e, this.get)); history.replaceState(null, '', '#el=' + id) }
  openUrl(u) { if (!u) return; if (u.startsWith('#el=')) this.goto(u.slice(4)); else if (/^(https?:|mailto:)/i.test(u)) window.open(u, '_blank', 'noopener,noreferrer') }
  view() { return { x: this.cam.x, y: this.cam.y, w: this.W / this.cam.z, h: this.H / this.cam.z } }
  setAw(k, v) { this.net.aw.setLocalStateField(k, v) }
  sendView() { if (this.vt) return; this.vt = setTimeout(() => { this.vt = 0; this.setAw('view', this.view()) }, 120) }
  onWheel(e) {
    if (e.target.closest?.('.panel,.scroll')) return
    e.preventDefault(); const k = e.deltaMode === 1 ? 30 : e.deltaMode === 2 ? 400 : 1, sx = e.clientX - this.L, sy = e.clientY - this.T, wd = Math.abs(e.wheelDeltaY || 0)
    const notch = e.deltaX === 0 && (e.deltaMode !== 0 || (Math.abs(e.deltaY) >= 50 && (wd ? wd % 120 === 0 : Number.isInteger(e.deltaY)))) // Raste eines Mausrads, nicht Trackpad
    const mouse = this.wheel === 'zoom' || (this.wheel === 'auto' && notch)
    // Mausrad: feine Schritte je Raste, gleitend. Auf dem Trackpad folgt der Zoom direkt den Fingern.
    if (notch && (e.ctrlKey || e.metaKey || (mouse && !e.shiftKey))) this.glide(Math.exp(-clamp(e.deltaY * k / 100, -1.2, 1.2) * ZOOM[this.zoomSpeed]), sx, sy)
    else if (e.ctrlKey || e.metaKey || (mouse && !e.shiftKey)) this.zoomAt(Math.exp(-clamp(e.deltaY * k, -50, 50) * (e.ctrlKey || e.metaKey ? .01 : .002)), sx, sy)
    else { const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX, dy = e.shiftKey && !e.deltaX ? 0 : e.deltaY; this.setCam({ x: this.cam.x + dx * k / this.cam.z, y: this.cam.y + dy * k / this.cam.z }) }
  }

  // ---------- Treffer ----------
  at(x, y, { all, skip } = {}) {
    const tol = 7 / this.cam.z, s = this.sorted
    for (let i = s.length - 1; i >= 0; i--) {
      const e = s[i]; if (skip?.has(e.id)) continue
      if (e.type === 'frame') { // Frame: Rand oder Titel; innen nur, wenn ausgewählt (oder all)
        const inn = x >= e.x && x <= e.x + e.w && y >= e.y && y <= e.y + e.h, title = x >= e.x && x <= e.x + Math.min(e.w, 260 / this.cam.z) && y < e.y && y > e.y - 24 / this.cam.z
        const edge = inn && Math.min(x - e.x, e.x + e.w - x, y - e.y, e.y + e.h - y) < tol
        if (title || edge || (inn && (all || this.sel.has(e.id)))) return e
        continue
      }
      if (e.type === 'shape' && e.fill === 'none' && !e.text && !all) { const m = Math.max(tol, e.sw); if (hit(e, x, y, tol, this.get) && (x < e.x + m || y < e.y + m || x > e.x + e.w - m || y > e.y + e.h - m || this.sel.has(e.id))) return e; continue }
      if (hit(e, x, y, tol, this.get)) return e
    }
    return null
  }
  linkAt(e, x, y) {
    if (!e) return null
    if (TEXTY.has(e.type) && e.type !== 'line' && e.type !== 'frame' && e.text?.includes('](')) { const [px, py] = rot(x, y, e.x + e.w / 2, e.y + e.h / 2, -(e.r || 0)); for (const r of place(mctx, e).items) if (r.u && px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) return r.u }
    return e.url || null
  }
  badge(e) { const b = bbox(e, this.get), [x, y] = this.screen(b.x + b.w, b.y); return [x - 2, y + 2] }
  selBox() { return union([...this.sel].map(i => this.get(i)).filter(Boolean).map(e => bbox(e, this.get))) }
  one() { return this.sel.size === 1 ? this.get([...this.sel][0]) : null }
  handles() { // in Bildschirmkoordinaten
    if (!this.sel.size || !this.can || this.editing || [...this.sel].some(i => this.get(i) && this.lk(this.get(i)))) return []
    const e = this.one(), out = []
    if (e?.type === 'line') { const { a, b } = lineEnds(e, this.get); return [{ k: 'a', p: this.screen(a.x, a.y) }, { k: 'b', p: this.screen(b.x, b.y) }] }
    const b = e ? e : this.selBox(); if (!b) return []
    const c = [b.x + b.w / 2, b.y + b.h / 2], P = (u, v, o = 0, q = 0) => { const [x, y] = rot(b.x + b.w * u, b.y + b.h * v, c[0], c[1], e?.r), [sx, sy] = this.screen(x, y), [ox, oy] = rot(o, q, 0, 0, e?.r); return [sx + ox, sy + oy] }
    const big = b.w * this.cam.z > 36 && b.h * this.cam.z > 36
    for (const [k, u, v] of [['nw', 0, 0], ['ne', 1, 0], ['se', 1, 1], ['sw', 0, 1]]) out.push({ k, u, v, p: P(u, v) })
    if (e && big && !['image', 'emoji', 'sticky', 'stack', 'file'].includes(e.type)) for (const [k, u, v] of [['w', 0, .5], ['e', 1, .5], ...(e.type === 'text' ? [] : [['n', .5, 0], ['s', .5, 1]])]) out.push({ k, u, v, p: P(u, v), bar: true })
    if (e && e.type !== 'frame') { out.push({ k: 'rot', p: P(0, 1, -16, 16) }); if (e.type !== 'pen') for (const [k, u, v, o, q] of [['cn', .5, 0, 0, -20], ['ce', 1, .5, 20, 0], ['cs', .5, 1, 0, 20], ['cw', 0, .5, -20, 0]]) out.push({ k, con: true, ax: u, ay: v, p: P(u, v, o, q) }) }
    return out
  }
  handleAt(e) { const x = e.clientX - this.L, y = e.clientY - this.T, r = e.pointerType === 'touch' ? 18 : 9; let best = null, m = r; for (const h of this.handles()) { const d = Math.hypot(h.p[0] - x, h.p[1] - y); if (d < m) { m = d; best = h } } return best }

  // ---------- Zeiger ----------
  setTool(t) { this.endEdit(); this.tool = t; if (t !== 'select') this.sel.clear(); this.cur(); this.emit() }
  cur(c) { this.ov.style.cursor = c || (this.space || this.tool === 'hand' ? 'grab' : this.tool === 'select' ? 'default' : this.tool === 'text' ? 'text' : this.tool === 'vote' ? 'pointer' : 'crosshair') }
  select(ids) { this.sel = new Set(ids); this.setAw('sel', [...this.sel].slice(0, 30)); this.emit() }
  groupOf(e) { return e.g ? [...this.map.values()].filter(o => o.g === e.g).map(o => o.id) : [e.id] }
  down(e) {
    this.ov.focus({ preventScroll: true }); this.menu = null; this.openThread = null; this.draft = null
    this.ptrs.set(e.pointerId, e); try { this.ov.setPointerCapture(e.pointerId) } catch { }
    if (this.editing) this.endEdit()
    if (this.ptrs.size === 2) { this.cancel(); const [a, b] = [...this.ptrs.values()]; this.op = { k: 'pinch', d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), m: [(a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2] }; return }
    if (this.ptrs.size > 2) return
    const [x, y] = this.world(e), S = { sx: e.clientX, sy: e.clientY, x, y }
    if (e.button === 1 || e.button === 2 || this.space || this.tool === 'hand' || this.present) { this.op = { k: 'pan', ...S, cam: { ...this.cam }, right: e.button === 2 }; this.cur('grabbing'); return }
    if (e.button !== 0) return
    const T = this.tool
    if (T === 'comment') { const el = this.at(x, y); this.draft = { el: el && el.type !== 'frame' && el.type !== 'line' ? el.id : null, x, y }; this.setTool('select'); return }
    if (T === 'vote') { this.op = { k: 'pan', ...S, cam: { ...this.cam }, vote: true }; return }
    if (this.can && T !== 'select') {
      if (T === 'pen') { this.begin(); this.op = { k: 'pen', pts: [[x, y]] }; return }
      if (T === 'line') { const t = this.at(x, y, { all: true }), a = t && t.type !== 'line' && t.type !== 'frame' ? t : null; this.begin(); const l = make('line', { ...this.style.line, z: this.topZ(), a: a?.id, x1: x, y1: y, x2: x, y2: y }); this.put([l]); this.op = { k: 'end', id: l.id, end: 'b', fresh: true, ...S }; return }
      this.op = { k: 'create', t: T, ...S }; return
    }
    const h = this.handleAt(e)
    if (h) {
      this.begin(); const el = this.one()
      if (h.con) { const l = make('line', { ...this.style.line, z: this.topZ(), a: el.id, ax: h.ax, ay: h.ay, x1: x, y1: y, x2: x, y2: y }); this.op = { k: 'con', l, from: el, h, ...S }; return }
      if (h.k === 'a' || h.k === 'b') { this.op = { k: 'end', id: el.id, end: h.k, ...S }; return }
      if (h.k === 'rot') { this.op = { k: 'rot', id: el.id, r: el.r || 0, c: [el.x + el.w / 2, el.y + el.h / 2], ...S }; return }
      const ids = el?.type === 'frame' ? [el.id] : [...this.withKids(this.sel)]
      this.op = { k: 'size', h, el, box: el ? { ...el } : this.selBox(), start: new Map(ids.map(i => [i, this.get(i)])), ...S }; return
    }
    const hov = this.hover && this.get(this.hover)
    if (hov?.url && !e.shiftKey) { const [bx, by] = this.badge(hov); if (Math.hypot(e.clientX - this.L - bx, e.clientY - this.T - by) < 13) { this.op = { k: 'link', u: hov.url }; return } }
    const el = this.at(x, y)
    if (el?.type === 'scale' && this.can) { const t = scaleTrack(el); if (Math.abs(y - t.y) < el.h * .16 && x > t.x0 - el.h * .1 && x < t.x1 + el.h * .1) { this.op = { k: 'dot', id: el.id }; this.setDot(el, x); return } }
    if (el?.type === 'stack' && this.can && !e.shiftKey && !(this.host && this.sel.has(el.id))) { this.op = { k: 'pull', el, ...S }; return }
    if (!el || this.lk(el) || !this.can) { this.op = { k: 'mar', el, ...S, add: e.shiftKey, prev: e.shiftKey ? new Set(this.sel) : new Set(), touch: e.pointerType === 'touch', cam: { ...this.cam } }; return }
    const was = this.sel.has(el.id)
    if (el.type === 'table' && was) { const g = edgeAt(el, x, y, 5 / this.cam.z); if (g) { this.begin(); this.op = { k: 'edge', g, el, ...S }; return } }
    if (e.shiftKey) { const s = new Set(this.sel); for (const i of this.groupOf(el)) was ? s.delete(i) : s.add(i); this.select(s) } else if (!was) this.select(this.groupOf(el))
    this.op = { k: 'drag', el, was, ...S, shift: e.shiftKey }
  }
  cancel() { if (this.op?.k === 'create' || !this.op) this.op = null; else if (this.op.k === 'end' && this.op.fresh) { this.els.delete(this.op.id) } this.op = null; this.guides = []; this.mar = null }
  startDrag(o, e) {
    this.begin(); let ids = [...this.sel].filter(i => !this.lk(this.get(i)))
    if (e.altKey) { ids = this.dup(ids, 0, 0, true); this.select(ids) }
    const all = this.withKids(ids); o.roots = ids; o.start = new Map([...all].map(i => [i, this.get(i)])); o.box = union(ids.map(i => bbox(this.get(i), this.get)))
    // Alles, woran ausgerichtet werden kann
    const v = this.view(), par = this.get(ids[0])?.p; o.snaps = []
    for (const c of this.map.values()) if (!all.has(c.id) && c.type !== 'line' && c.type !== 'pen' && (c.p === par || c.id === par) && o.snaps.length < 300) { const b = bbox(c, this.get); if (overlap(b, v)) o.snaps.push(b) }
    o.moved = true
  }
  snapMove(o, dx, dy) {
    const b = { ...o.box, x: o.box.x + dx, y: o.box.y + dy }, tol = 6 / this.cam.z; this.guides = []
    const find = (p, l, size) => { let best = tol, d = 0, at = null, S = null; for (const s of o.snaps) for (const q of [s[p], s[p] + s[l] / 2, s[p] + s[l]]) for (const m of [b[p], b[p] + size / 2, b[p] + size]) if (Math.abs(q - m) < best) { best = Math.abs(q - m); d = q - m; at = q; S = s } return [d, at, S] }
    const [ax, gx, sx] = find('x', 'w', b.w), [ay, gy, sy] = find('y', 'h', b.h); b.x += ax; b.y += ay
    if (sx) this.guides.push([gx, Math.min(b.y, sx.y), gx, Math.max(b.y + b.h, sx.y + sx.h)]); if (sy) this.guides.push([Math.min(b.x, sy.x), gy, Math.max(b.x + b.w, sy.x + sy.w), gy])
    return [dx + ax, dy + ay]
  }
  move(e) {
    const [x, y] = this.world(e); this.cursorOut = false; this.mouse = [x, y]
    if (!this.ct && e.pointerType !== 'touch') this.ct = setTimeout(() => { this.ct = 0; if (!this.cursorOut) this.setAw('cursor', { x: this.mouse[0], y: this.mouse[1] }) }, 50)
    if (this.ptrs.has(e.pointerId)) this.ptrs.set(e.pointerId, e)
    const o = this.op
    if (!o) {
      if (this.tool === 'select' && !this.space && !this.present) {
        const h = this.handleAt(e), el = this.at(x, y), id = el?.id || null
        if (id !== this.hover) { this.hover = id; this.ovDirty = true }
        const link = !this.host || (el && this.lk(el)) ? this.linkAt(el, x, y) : el && this.linkAt({ ...el, url: null }, x, y)
        const eg = !h && el?.type === 'table' && this.sel.has(id) && !this.lk(el) && this.can && edgeAt(el, x, y, 5 / this.cam.z)
        this.cur(eg ? (eg.k === 'cols' ? 'col-resize' : 'row-resize') : h ? (h.con || h.k === 'rot' ? (h.k === 'rot' ? 'grab' : 'crosshair') : h.k === 'a' || h.k === 'b' ? 'move' : this.sizeCur(h.k)) : link ? 'pointer' : el?.type === 'stack' && !(this.host && this.sel.has(id)) ? 'grab' : el && !this.lk(el) && this.can ? 'move' : null)
        this.hot = h?.k; this.ovDirty = true
      }
      return
    }
    if (o.k === 'pinch') { if (this.ptrs.size < 2) return; const [a, b] = [...this.ptrs.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), m = [(a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2]; this.setCam({ x: this.cam.x - (m[0] - o.m[0]) / this.cam.z, y: this.cam.y - (m[1] - o.m[1]) / this.cam.z }); this.zoomAt(d / o.d, m[0] - this.L, m[1] - this.T); o.d = d; o.m = m; return }
    const px = e.clientX - o.sx, py = e.clientY - o.sy, far = Math.hypot(px, py) > (e.pointerType === 'touch' ? 8 : 4); if (far) o.far = true
    const dx = x - o.x, dy = y - o.y
    switch (o.k) {
      case 'pan': if (o.far) this.setCam({ x: o.cam.x - px / this.cam.z, y: o.cam.y - py / this.cam.z }); break
      case 'pen': { const l = o.pts[o.pts.length - 1]; for (const c of e.getCoalescedEvents?.() || [e]) { const p = this.world(c); if (Math.hypot(p[0] - l[0], p[1] - l[1]) * this.cam.z > 1.5) o.pts.push(p) } this.dirty = true; break }
      case 'mar':
        if (!o.far) break
        if (o.touch) { this.setCam({ x: o.cam.x - px / this.cam.z, y: o.cam.y - py / this.cam.z }); break }
        this.mar = { x: Math.min(o.x, x), y: Math.min(o.y, y), w: Math.abs(dx), h: Math.abs(dy) }
        { const s = new Set(o.prev); for (const c of this.map.values()) { if (this.lk(c)) continue; const b = bbox(c, this.get); if (c.type === 'frame' || c.type === 'line' ? inside(b, this.mar) : overlap(b, this.mar)) this.groupOf(c).forEach(i => s.add(i)) } this.sel = s; this.emit() } break
      case 'pull': if (o.far) { this.begin(); const w = Math.max(o.el.w, 150), n = make('sticky', { x: x - w / 2, y: y - w / 2, w, h: w, fill: o.el.fill, text: o.el.text, z: this.topZ(), ...this.mine() }); this.put([n]); this.select([n.id]); this.op = { k: 'drag', el: n, x, y, sx: e.clientX, sy: e.clientY, far: true, pulled: true } } break
      case 'drag': {
        if (!o.far || !this.can) break
        if (!o.moved) this.startDrag(o, e)
        let mx = x - o.x, my = y - o.y; if (e.shiftKey && !o.shift) Math.abs(mx) > Math.abs(my) ? my = 0 : mx = 0
        if (!e.ctrlKey && !e.metaKey && o.box) [mx, my] = this.snapMove(o, mx, my); else this.guides = []
        for (const [i, s] of o.start) this.patch(i, s.type === 'line' ? { x1: s.x1 + mx, y1: s.y1 + my, x2: s.x2 + mx, y2: s.y2 + my, ...(s.a && !o.start.has(s.a) && o.roots.length === 1 ? { a: null, ax: null, ay: null, ...this.endXY(s, 'a', mx, my) } : {}), ...(s.b && !o.start.has(s.b) && o.roots.length === 1 ? { b: null, bx: null, by: null, ...this.endXY(s, 'b', mx, my) } : {}) } : { x: s.x + mx, y: s.y + my })
        this.dropFrame = frameAt(this.map, x, y, new Set(o.start.keys())); break
      }
      case 'size': this.resizeTo(o, x, y, e); break
      case 'rot': { let a = o.r + (Math.atan2(y - o.c[1], x - o.c[0]) - Math.atan2(o.y - o.c[1], o.x - o.c[0])) * 180 / Math.PI; a = ((a % 360) + 540) % 360 - 180; const s = Math.round(a / 15) * 15; if (e.shiftKey || Math.abs(a - s) < 2.5) a = s; this.patch(o.id, { r: Math.round(a * 10) / 10 || null }); break }
      case 'con': if (o.far) { this.put([o.l]); this.op = { k: 'end', id: o.l.id, end: 'b', x: o.x, y: o.y, sx: o.sx, sy: o.sy, far: true } } break
      case 'end': {
        const l = this.get(o.id); if (!l) break; const t = this.at(x, y, { all: true, skip: new Set([o.id]) }), other = o.end === 'a' ? l.b : l.a, ok = t && t.type !== 'line' && t.type !== 'frame' && t.id !== other ? t : null
        const n = o.end === 'a' ? '1' : '2'; let q = { [o.end]: ok?.id || null, ['x' + n]: x, ['y' + n]: y, [o.end + 'x']: null, [o.end + 'y']: null }
        if (ok) { // nahe einer Seitenmitte dort andocken, sonst automatisch die beste Seite
          for (const [u, v] of [[.5, 0], [1, .5], [.5, 1], [0, .5]]) { const [hx, hy] = rot(ok.x + ok.w * u, ok.y + ok.h * v, ok.x + ok.w / 2, ok.y + ok.h / 2, ok.r); if (Math.hypot(hx - x, hy - y) * this.cam.z < 16) { q[o.end + 'x'] = u; q[o.end + 'y'] = v } }
        }
        this.target = ok?.id; this.patch(o.id, q); break
      }
      case 'create': if (o.far && !['sticky', 'emoji'].includes(o.t)) { this.mar = { x: Math.min(o.x, x), y: Math.min(o.y, y), w: Math.abs(dx), h: Math.abs(dy), create: true }; if (e.shiftKey) this.mar.w = this.mar.h = Math.max(this.mar.w, this.mar.h); this.ovDirty = true } break
      case 'edge': { const [ax, ay] = rot(dx, dy, 0, 0, -(o.el.r || 0)); this.patch(o.el.id, setEdge(o.el, o.g.k, o.g.i, o.g.k === 'cols' ? ax : ay)); break }
      case 'dot': { const el = this.get(o.id); if (el) this.setDot(el, x); break }
    }
    this.ovDirty = true
  }
  endXY(l, k, mx, my) { const p = lineEnds(l, this.get)[k], n = k === 'a' ? 1 : 2; return { ['x' + n]: p.x + mx, ['y' + n]: p.y + my } }
  sizeCur(k) { return { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize' }[k] }
  resizeTo(o, x, y, e) {
    const b = o.box, r = o.el?.r || 0, c = [b.x + b.w / 2, b.y + b.h / 2], [lx, ly] = rot(x, y, c[0], c[1], -r), { u, v } = o.h, min = 8 / this.cam.z
    let w = u === .5 ? b.w : u ? lx - b.x : b.x + b.w - lx, h = v === .5 ? b.h : v ? ly - b.y : b.y + b.h - ly; w = Math.max(min, w); h = Math.max(min, h)
    const corner = u !== .5 && v !== .5, keep = corner && (e.shiftKey || !o.el || ['sticky', 'stack', 'image', 'emoji', 'file', 'text', 'pen'].includes(o.el.type)); if (keep) { const k = Math.max(w / b.w, h / b.h); w = b.w * k; h = b.h * k }
    // Gegenüberliegende Ecke bleibt stehen, auch bei gedrehten Elementen
    const fx = b.x + b.w * (1 - u), fy = b.y + b.h * (1 - v), nx = u === .5 ? b.x : u ? b.x : b.x + b.w - w, ny = v === .5 ? b.y : v ? b.y : b.y + b.h - h
    if (o.el) {
      let X = nx, Y = ny; if (r) { const A = rot(u === .5 ? c[0] : fx, v === .5 ? c[1] : fy, c[0], c[1], r), nc = [nx + w / 2, ny + h / 2], B = rot(u === .5 ? nc[0] : fx, v === .5 ? nc[1] : fy, nc[0], nc[1], r); X += A[0] - B[0]; Y += A[1] - B[1] }
      const el = o.el, p = { x: X, y: Y, w, h }
      if (el.type === 'text') { if (corner) { p.fs = Math.max(1, Math.round(el.fs * w / b.w * 10) / 10) } p.aw = null; p.h = textHeight(mctx, { ...el, ...p }); if (v === 0 && corner) p.y = b.y + b.h - p.h }
      if (el.type === 'scale' && corner) p.fs = el.fs * h / b.h
      if (el.type === 'table' && corner && e.shiftKey) p.fs = Math.round(el.fs * w / b.w * 10) / 10
      if (el.type === 'pen' && corner) p.sw = Math.max(.5, el.sw * w / b.w)
      if (el.type === 'sticky' && el.fs) p.fs = Math.round(el.fs * w / b.w * 10) / 10
      if (el.type === 'sticky') this.noteSize = w
      this.patch(el.id, p); return
    }
    const k = w / b.w
    for (const [i, s] of o.start) {
      if (s.type === 'line') { this.patch(i, { x1: nx + (s.x1 - b.x) * k, y1: ny + (s.y1 - b.y) * k, x2: nx + (s.x2 - b.x) * k, y2: ny + (s.y2 - b.y) * k }); continue }
      this.patch(i, { x: nx + (s.x - b.x) * k, y: ny + (s.y - b.y) * k, w: s.w * k, h: s.h * k, ...(s.fs ? { fs: Math.round(s.fs * k * 100) / 100 } : {}), ...(s.sw && s.type === 'pen' ? { sw: s.sw * k } : {}) })
    }
  }
  up(e, cancelled) {
    this.ptrs.delete(e.pointerId); const o = this.op; this.op = this.ptrs.size ? this.op : null; if (!o) return
    if (o.k === 'pinch') { if (!this.ptrs.size) this.op = null; return }
    this.op = null; const mar = this.mar; this.mar = null; this.guides = []; this.target = null; this.dropFrame = null; this.cur()
    if (cancelled) { this.flush(); this.dirty = true; return this.emit() }
    const [x, y] = this.world(e)
    switch (o.k) {
      case 'pan':
        if (o.vote && !o.far) this.vote(x, y, e.altKey)
        if (o.right && !o.far && !this.present) { const el = this.at(x, y, { all: true }); if (el && !this.sel.has(el.id)) this.select(this.groupOf(el)); else if (!el) this.select([]); this.menu = { x: e.clientX, y: e.clientY, wx: x, wy: y } } break
      case 'link': this.openUrl(o.u); break
      case 'pen': this.endPen(o.pts); break
      case 'mar':
        if (o.far) { this.setAw('sel', [...this.sel].slice(0, 30)); break }
        { const l = this.linkAt(o.el, x, y); if (l) { this.openUrl(l); break } }
        if (o.el && this.can) { this.select([o.el.id]); break }
        if (o.add) break
        { const f = frameAt(this.map, x, y), had = this.sel.size; this.select(f && !had && !this.lk(this.get(f)) && this.can ? [f] : []) } break
      case 'pull': this.select([o.el.id]); break
      case 'drag': {
        if (!o.far && o.el.type === 'table' && !o.shift) { const c = cellAt(this.get(o.el.id), x, y); if (c) { const p = this.cellSel; if (o.was && p?.id === o.el.id && p.ri === c.ri && p.ci === c.ci) return this.editCell(o.el.id, c.ri, c.ci); this.cellSel = { id: o.el.id, ...c } } break }
        if (!o.far) { const l = this.linkAt(this.host && !e.ctrlKey && !e.metaKey ? { ...o.el, url: null } : o.el, x, y); if (l && !o.shift) { this.openUrl(l); break } if (o.was && !o.shift && this.sel.size > 1) this.select(this.groupOf(o.el)); break }
        if (o.roots) for (const i of o.roots) this.home(i)
        if (o.pulled) { this.flush(); const id = o.el.id; setTimeout(() => this.edit(id, true), 0) } break
      }
      case 'size': if (o.el && o.el.type !== 'frame') this.home(o.el.id); break
      case 'con': if (!o.far) this.sprout(o.from, o.h); break
      case 'end': { const l = this.get(o.id); if (l && o.fresh) { if (Math.hypot(l.x2 - l.x1, l.y2 - l.y1) * this.cam.z < 8 && !l.b) { this.doc.transact(() => this.els.delete(l.id), ME) } else { this.setTool('select'); this.select([l.id]) } } else if (l) this.select([l.id]); break }
      case 'create': this.create(o.t, x, y, mar); break
    }
    this.flush(); this.dirty = true; this.emit()
  }
  dbl(e) {
    if (this.tool !== 'select' || !this.can || this.present) return
    const [x, y] = this.world(e), el = this.at(x, y)
    if (!el || this.lk(el) || (el.type === 'frame' && y >= el.y)) { this.begin(); this.create('text', x, y - 14 / this.cam.z); return }
    if (el.type === 'table') { const c = cellAt(el, x, y); return c && this.editCell(el.id, c.ri, c.ci) }
    if (el.type === 'file' && el.pages === 0) return this.openFile(el)
    if (this.covered(el)) return
    if (el.g) this.select([el.id])
    if (TEXTY.has(el.type)) this.edit(el.id)
  }
  noteW(x, y) {
    const z = this.cam.z, s = this.noteSize, f = x != null && frameAt(this.map, x, y), near = []
    if (f) { for (const e of this.map.values()) if (e.p === f && e.type === 'sticky') near.push(e.w); if (near.length) return near.sort((a, b) => a - b)[near.length >> 1]; const F = this.get(f); if (F.w * z > 260) return Math.round(clamp(Math.min(F.w, F.h * 1.6) * .11, 40, 170 / z) / 5) * 5 || 40 }
    if (s && s * z > 50 && s * z < 320) return s; for (const e of this.map.values()) if (e.type === 'sticky') near.push(e.w)
    if (near.length) { const m = near.sort((a, b) => a - b)[near.length >> 1]; if (m * z > 16 && m * z < 400) return m }
    return Math.round(clamp(170 / z, 40, 4000) / 10) * 10 }
  create(t, x, y, m) {
    if (!this.can) return; this.begin(); const z = this.topZ(), k = 1 / this.cam.z; let e
    const inF = this.get(frameAt(this.map, x, y)), lim = v => (inF && inF.w * this.cam.z > 260 ? Math.min(v, inF.w * .02) : v), fsz = Math.round(clamp(lim(20 * k), 4, 400))
    if (t === 'sticky') { const w = this.noteW(x, y); e = make('sticky', { ...this.style.sticky, x: x - w / 2, y: y - w / 2, w, h: w, z, ...this.mine() }) }
    else if (t === 'stack') { const w = this.noteW(x, y); e = make('stack', { ...this.style.sticky, x: x - w / 2, y: y - w / 2, w, h: w * 1.1, z }) }
    else if (t === 'text') e = make('text', m && m.w * this.cam.z > 20 ? { x: m.x, y: m.y, w: m.w, fs: fsz, z } : { x, y: y - fsz * .6, w: fsz * 8, h: fsz * LH, fs: fsz, z, aw: 1 })
    else if (t === 'shape') { const r = m || { x: x - 80 * k, y: y - 50 * k, w: 160 * k, h: 100 * k }; if (!m && ['circle', 'star', 'diamond'].includes(this.style.shape.k)) { r.w = r.h = 120 * k; r.x = x - 60 * k; r.y = y - 60 * k } e = make('shape', { ...this.style.shape, x: r.x, y: r.y, w: r.w, h: r.h, z, fs: Math.round(clamp(lim(18 * k), 4, 400)), sw: this.style.shape.sw ?? Math.max(1, Math.round(1.5 * k)) }) }
    else if (t === 'frame') { const w = m?.w || 1600, h = m?.h || 900; e = make('frame', { x: m?.x ?? x - w / 2, y: m?.y ?? y - h / 2, w, h, z, text: 'Frame ' + (this.frames.length + 1) }) }
    else if (t === 'emoji') { const s = 70 * k; e = make('emoji', { x: x - s / 2, y: y - s / 2, w: s, h: s, text: this.style.emoji, z }) }
    else if (t === 'table') { const n = 3, w = m?.w || Math.min(480 * k, inF ? inF.w * .5 : 1e9), h = m?.h || w * .35; e = makeTable(Array.from({ length: 4 }, () => Array(n).fill('')), { x: m?.x ?? x - w / 2, y: m?.y ?? y - h / 2, w, h, z, fs: Math.max(4, Math.round(h / 4 * .36)) }) }
    else if (t === 'scale') { const w = m?.w || 640 * k; e = make('scale', { x: m?.x ?? x - w / 2, y: m?.y ?? y - w * .13, w, h: m?.h || w * .26, z, fs: w * .038, text: this.t('scaleQ'), lo: this.t('scaleLo'), hi: this.t('scaleHi') }) }
    else return
    this.put([e]); this.home(e.id)
    if (t === 'frame') for (const c of this.map.values()) if (c.id !== e.id && c.type !== 'line' && (c.p || null) === (this.get(e.id).p || null) && inside(bbox(c, this.get), e)) this.patch(c.id, { p: e.id })
    this.flush(); this.tool = 'select'; this.cur(); this.select([e.id]); if (t === 'table') setTimeout(() => this.editCell(e.id, 0, 0), 0); if (['sticky', 'text', 'shape', 'frame'].includes(t)) setTimeout(() => this.edit(e.id, true), 0)
  }
  sprout(el, h) { // Klick auf einen Anschlusspunkt: gleiches Element daneben, schon verbunden
    const dx = h.ax === 1 ? 1 : h.ax === 0 ? -1 : 0, dy = h.ay === 1 ? 1 : h.ay === 0 ? -1 : 0, g = Math.max(60, Math.min(el.w, el.h) * .5)
    const n = { ...el, id: uid(), text: '', url: undefined, g: undefined, lk: undefined, x: el.x + dx * (el.w + g), y: el.y + dy * (el.h + g), z: this.topZ() }; if (['image', 'file', 'link', 'emoji'].includes(el.type)) n.text = el.text
    this.put([n, make('line', { ...this.style.line, z: n.z + 1, a: el.id, b: n.id, ax: h.ax, ay: h.ay, bx: 1 - h.ax, by: 1 - h.ay })]); this.home(n.id); this.flush(); this.select([n.id]); if (TEXTY.has(n.type)) this.edit(n.id, true)
  }
  endPen(p) {
    if (p.length < 2) p.push([p[0][0] + .5, p[0][1]]); const b = boxOfPts(p); b.w = Math.max(b.w, .5); b.h = Math.max(b.h, .5)
    const out = []; let l = null; for (const q of p) { if (l && Math.hypot(q[0] - l[0], q[1] - l[1]) * this.cam.z < 2) continue; l = q; out.push(Math.round((q[0] - b.x) / b.w * 1e4) / 1e4, Math.round((q[1] - b.y) / b.h * 1e4) / 1e4) }
    const e = make('pen', { ...b, pts: out, sc: this.style.pen.sc, sw: this.style.pen.sw / this.cam.z * (this.style.pen.hl ? 4 : 1), hl: this.style.pen.hl || undefined, z: this.topZ() }); this.put([e]); this.home(e.id)
  }
  setDot(el, x) { const t = scaleTrack(el); this.doc.transact(() => this.dotmap.set(`${el.id}|${this.me.id}`, { v: clamp((x - t.x0) / (t.x1 - t.x0), 0, 1), name: this.me.name, color: this.me.color }), 'dot') }
  dots = id => { const o = []; this.dotmap.forEach((d, k) => { if (k.startsWith(id + '|')) o.push(d) }); return o }
  clearDots(id) { this.doc.transact(() => { for (const k of [...this.dotmap.keys()]) if (k.startsWith(id + '|')) this.dotmap.delete(k) }, 'dot') }

  // ---------- Abstimmen ----------
  get poll() { return this.meta.get('vote') || null }
  tally(mine) { const v = this.poll, c = new Map(); if (v) this.votes.forEach((id, k) => { const [a, u] = k.split('|'); if (a === v.id && (!mine || u === this.me.id)) c.set(id, (c.get(id) || 0) + 1) }); return c }
  left() { const v = this.poll; if (!v?.on) return 0; let n = 0; this.tally(true).forEach(x => { n += x }); return v.per - n }
  startVote(per) { this.endEdit(); this.doc.transact(() => { this.votes.forEach((_, k) => this.votes.delete(k)); this.meta.set('vote', { id: uid(6), on: true, per }) }) }
  stopVote() { this.meta.set('vote', { ...this.poll, on: false }) }
  clearVote() { this.meta.delete('vote') }
  vote(x, y, minus) {
    const v = this.poll; if (!v?.on || !this.can) return
    const mine = this.tally(true)
    for (const id of mine.keys()) { const e = this.get(id); if (!e) continue; const [bx, by] = this.badge(e), [sx, sy] = this.screen(x, y); if (Math.hypot(sx - bx, sy - by) < 15) { minus = true; return this.unvote(id) } }
    const e = this.at(x, y); if (!e || e.type === 'frame' || e.type === 'line' || (this.lk(e) && e.type !== 'sticky')) return
    if (minus) return this.unvote(e.id)
    if (this.left() <= 0) return this.toast(this.t('noVotes'))
    this.votes.set(`${v.id}|${this.me.id}|${uid(5)}`, e.id)
  }
  unvote(id) { for (const [k, i] of this.votes.entries()) { const [a, u] = k.split('|'); if (i === id && a === this.poll.id && u === this.me.id) { this.votes.delete(k); return } } }

  // ---------- Text ----------
  /** Gerade bearbeitetes Textfeld: Element oder Tabellenzelle. */
  tgt() { const e = this.get(this.editing); if (!e || !this.cell) return e; const [, r, c] = this.cell.split('_'); return cellEl(e, e.rows.findIndex(x => x.i === r), e.cols.findIndex(x => x.i === c)) }
  editCell(id, ri, ci, all) { const e = this.get(id), q = e && cellEl(e, ri, ci); if (q) { this.cellSel = { id, ri, ci }; this.edit(id, all, q.key) } }
  edit(id, all, cell) {
    const e = this.get(id); if (!e || !this.can || this.lk(e) || this.covered(e) || (!TEXTY.has(e.type) && !cell)) return
    this.endEdit(); this.begin(); this.select([id]); this.editing = id; this.cell = cell || null; const fld = cell || 'text'
    const ta = this.ta = document.createElement('textarea'); ta.className = 'inline'; ta.value = this.last = e[fld] || ''; ta.spellcheck = false; ta.setAttribute('aria-label', 'Text')
    ta.oninput = () => { if (e.type === 'frame' && ta.value.includes('\n')) ta.value = ta.value.replace(/\n/g, ' '); const v = ta.value; this.last = v; this.doc.transact(() => { const m = this.els.get(id); if (m) setY(m, fld, v) }, ME); if (cell) this.growCell(); const g = cell ? {} : this.grow({ ...this.get(id), text: v }); if (Object.keys(g).length) this.patch(id, g); this.placeTa() }
    ta.onkeydown = k => {
      k.stopPropagation()
      if (k.key === 'Escape' || (k.key === 'Enter' && (k.ctrlKey || k.metaKey || e.type === 'frame'))) { k.preventDefault(); this.endEdit(); this.ov.focus() }
      else if (k.key === 'Tab' && cell) { k.preventDefault(); const T = this.get(id), q = this.tgt(), n = T.cols.length; let i = q.ri * n + q.ci + (k.shiftKey ? -1 : 1); this.endEdit(); if (i < 0) return; if (i >= T.rows.length * n) { this.patch(id, addLine(T, 'rows', T.rows.length)); this.flush() } this.editCell(id, Math.floor(i / n), i % n, true) }
      else if (k.key === 'Tab' && e.type === 'sticky') { k.preventDefault(); const c = this.get(id); this.endEdit(); this.begin(); const g = c.w * .08, n = make('sticky', { ...c, id: uid(), text: '', url: undefined, g: undefined, lk: undefined, x: c.x + (k.shiftKey ? -1 : 1) * (c.w + g), z: this.topZ(), ...this.mine() }); this.put([n]); this.home(n.id); this.edit(n.id) }
      else if ((k.ctrlKey || k.metaKey) && k.key.toLowerCase() === 'b') { k.preventDefault(); const { selectionStart: a, selectionEnd: b, value: v } = ta; if (a === b) this.patch(id, { b: this.get(id).b ? null : true }); else { const on = v.slice(a - 2, a) === '**' && v.slice(b, b + 2) === '**'; ta.setRangeText(on ? v.slice(a, b) : `**${v.slice(a, b)}**`, on ? a - 2 : a, on ? b + 2 : b, 'select'); if (!on) ta.setSelectionRange(a + 2, b + 2); ta.oninput() } this.placeTa() }
    }
    ta.onblur = () => setTimeout(() => { if (this.ta === ta && !document.activeElement?.closest?.('.seltools')) this.endEdit() }, 0)
    this.box.append(ta); this.placeTa(); ta.focus({ preventScroll: true }); all ? ta.select() : ta.setSelectionRange(9e9, 9e9); this.dirty = true; this.emit()
  }
  /** Fremde Eingaben in die offene Notiz übernehmen, Schreibmarke bleibt an ihrer Stelle. */
  pull() {
    const ta = this.ta, v = this.tgt()?.text ?? ''; if (!ta || v === ta.value) return
    const { i, del, ins } = diff(ta.value, v), mv = p => (p <= i ? p : p >= i + del ? p + ins.length - del : i + ins.length), a = mv(ta.selectionStart), b = mv(ta.selectionEnd)
    ta.value = this.last = v; ta.setSelectionRange(a, b); this.placeTa()
  }
  grow(e) { if (e.type !== 'text') return {}; const w = e.aw ? Math.max(e.fs, naturalWidth(mctx, e)) : e.w, n = { ...e, w }; return { w, h: textHeight(mctx, n) } }
  growCell() { const e = this.get(this.editing), q = this.tgt(); if (!q) return; const b = textBox(q), p = growRow(e, q.ri, layoutH(q, e.fs, b.w) + q.h - b.h); if (p) this.patch(e.id, p) }
  placeTa() {
    const e = this.tgt(), ta = this.ta; if (!e || !ta) return; const z = this.cam.z, s = ta.style
    if (e.type === 'frame') { const [x, y] = this.screen(e.x, e.y); Object.assign(s, { left: x + 'px', top: y - 25 + 'px', width: Math.max(160, e.w * z) + 'px', height: '22px', font: '600 13px Figtree', textAlign: 'left', color: '#0E1B2B', lineHeight: '20px', transform: '', background: '#fff' }); return }
    if (e.type === 'line') { const m = midOf(linePath(e, this.get).pts), [x, y] = this.screen(m[0], m[1]); Object.assign(s, { width: '200px', left: x - 100 + 'px', top: y - e.fs * z * .7 + 'px', height: Math.max(1, ta.value.split('\n').length) * e.fs * z * LH + 'px', font: fontCss(e, e.fs * z, e.b), lineHeight: LH, textAlign: 'center', color: e.sc, background: '#fff' }); return }
    const b = textBox(e), fs = fitSize(mctx, e), h = Math.max(fs * LH, textHeight(mctx, { ...e, fs, w: b.w })), y = b.y + (e.va === 'top' || e.type === 'text' ? 0 : e.va === 'bottom' ? b.h - h : (b.h - h) / 2), [sx, sy] = this.screen(b.x, y), c = this.screen(e.x + e.w / 2, e.y + e.h / 2)
    Object.assign(s, { left: sx + 'px', top: sy + 'px', width: b.w * z + (e.aw ? fs * z : 2) + 'px', height: h * z + 2 + 'px', font: fontCss(e, fs * z, e.b), lineHeight: LH, textAlign: e.type === 'scale' ? 'left' : e.al || 'left', color: inkOf(e), transformOrigin: `${c[0] - sx}px ${c[1] - sy}px`, transform: e.r ? `rotate(${e.r}deg)` : '' })
  }
  endEdit(gone) {
    const id = this.editing; if (!id) return; this.editing = null; this.cell = null; const ta = this.ta; this.ta = null; ta?.remove(); this.dirty = true
    const e = this.get(id); if (!gone && e) { this.flush(); if (e.type === 'text' && !e.text?.trim()) { this.doc.transact(() => this.els.delete(id), ME); this.sel.delete(id) } } this.emit()
  }

  // ---------- Aktionen ----------
  setProps(p, ids = this.sel) { this.begin(); for (const i of ids) { const e = this.get(i); if (!e || (this.lk(e) && !('lk' in p))) continue; const q = typeof p === 'function' ? p(e) : { ...p }; if (e.type === 'text' && ('fs' in q || 'b' in q || 'ff' in q || 'i' in q)) Object.assign(q, this.grow({ ...e, ...q })); this.patch(i, q) } this.flush(); if (this.editing) this.placeTa() }
  lock(on, guests) { this.setProps({ lk: on ? (guests ? 3 : this.host ? 2 : 1) : null }); this.emit() }
  /** Alles Vorbereitete für Gäste sperren; Notizen bleiben beweglich. */
  lockPrep(on) { this.endEdit(); this.begin(); for (const e of this.map.values()) if (on ? !e.lk && e.type !== 'sticky' : e.lk === 3) this.patch(e.id, { lk: on ? 3 : null }); this.flush() }
  group() { if (this.sel.size > 1) this.setProps({ g: uid(6) }) }
  ungroup() { this.setProps({ g: null }) }
  order(front) { const s = this.sorted.filter(e => this.sel.has(e.id)); this.begin(); if (front) { let z = this.topZ(); s.forEach(e => this.patch(e.id, { z: z++ })) } else { let z = Math.min(0, ...[...this.map.values()].map(e => e.z)) - s.length; s.forEach(e => this.patch(e.id, { z: z++ })) } this.flush() }
  align(k) {
    const b = this.selBox(), els = [...this.sel].map(this.get).filter(e => e.type !== 'line'); if (els.length < 2) return; this.begin()
    const mv = (e, x, y) => { const dx = x - e.x, dy = y - e.y; for (const i of this.withKids([e.id])) { const c = this.get(i); if (c.type !== 'line') this.patch(i, { x: c.x + dx, y: c.y + dy }) } }
    if (k === 'dx' || k === 'dy') { const p = k[1], l = p === 'x' ? 'w' : 'h', s = els.sort((a, c) => a[p] - c[p]), gap = (b[l] - s.reduce((n, e) => n + e[l], 0)) / (s.length - 1); let at = b[p]; for (const e of s) { p === 'x' ? mv(e, at, e.y) : mv(e, e.x, at); at += e[l] + gap } }
    else if (k === 'grid') { const s = els.sort((a, c) => Math.abs(a.y - c.y) > a.h / 2 ? a.y - c.y : a.x - c.x), n = Math.ceil(Math.sqrt(s.length)), W = Math.max(...s.map(e => e.w)), H = Math.max(...s.map(e => e.h)), g = W * .08; s.forEach((e, i) => mv(e, b.x + (i % n) * (W + g), b.y + Math.floor(i / n) * (H + g))) }
    else for (const e of els) mv(e, k === 'l' ? b.x : k === 'cx' ? b.x + (b.w - e.w) / 2 : k === 'r' ? b.x + b.w - e.w : e.x, k === 't' ? b.y : k === 'cy' ? b.y + (b.h - e.h) / 2 : k === 'b' ? b.y + b.h - e.h : e.y)
    this.flush()
  }
  pack(ids) { const all = this.withKids(ids); for (const l of this.map.values()) if (l.type === 'line' && l.a && l.b && all.has(l.a) && all.has(l.b)) all.add(l.id); return this.sorted.filter(e => all.has(e.id) && !this.covered(e)).map(e => (e.type === 'line' ? { ...e, ...(() => { const p = lineEnds(e, this.get); return { x1: p.a.x, y1: p.a.y, x2: p.b.x, y2: p.b.y } })() } : e)) }
  unpack(list, dx, dy, same) {
    const ids = new Map(list.map(e => [e.id, uid()])), gs = new Map(); let z = this.topZ()
    const out = list.map(e => { const n = { ...e, id: ids.get(e.id), z: z++ }; delete n.ord; if (e.type === 'sticky') Object.assign(n, this.mine()); if (!this.host) delete n.lk; if (!same || !n.p) n.p = ids.get(e.p) || (same ? e.p : undefined); else n.p = ids.get(e.p) || e.p
      if (e.g) { if (!gs.has(e.g)) gs.set(e.g, uid(6)); n.g = gs.get(e.g) } if (e.type === 'line') { n.a = ids.get(e.a) || (same ? e.a : undefined); n.b = ids.get(e.b) || (same ? e.b : undefined); for (const k of ['x1', 'x2']) n[k] += dx; for (const k of ['y1', 'y2']) n[k] += dy } else { n.x += dx; n.y += dy } if (e.url?.startsWith('#el=') && ids.has(e.url.slice(4))) n.url = '#el=' + ids.get(e.url.slice(4)); return n })
    this.put(out); const inn = new Set(out.map(e => e.id)); return out.filter(e => !inn.has(e.p)).map(e => e.id)
  }
  dup(ids, dx, dy) { return this.unpack(this.pack(ids), dx, dy, true) }
  duplicate() { if (!this.sel.size || !this.can) return; this.begin(); const b = this.selBox(), one = this.one(), side = one?.type === 'frame' || one?.type === 'sticky'; const ids = this.dup([...this.sel], side ? b.w + (one.type === 'frame' ? 100 : b.w * .08) : 24 / this.cam.z, side ? 0 : 24 / this.cam.z); ids.forEach(i => this.home(i)); this.flush(); this.select(ids); const nb = this.selBox(), v = this.view(); if (nb && !inside(nb, v)) this.fit(union([b, nb])) }
  copy(e, cut) {
    if (isTyping(document.activeElement) || !this.sel.size) return
    const list = this.pack([...this.sel]), html = `<meta charset="utf-8"><div data-plainboard="${btoa(unescape(encodeURIComponent(JSON.stringify(list))))}">${list.filter(x => x.text).map(x => `<p>${plain(x.text).replace(/[&<]/g, c => (c === '&' ? '&amp;' : '&lt;'))}</p>`).join('')}</div>`
    e.clipboardData.setData('text/html', html); e.clipboardData.setData('text/plain', list.filter(x => x.text).map(x => plain(x.text)).join('\n')); e.preventDefault(); if (cut) this.remove()
  }
  paste(e) {
    if (!this.can || this.present || this.modal) return
    const d = e.clipboardData, files = [...d.files], raw = d.getData('text/plain').replace(/\r/g, ''), html = d.getData('text/html')
    // Bild einfügen klappt auch, während eine Notiz offen ist; Text geht dann normal in die Notiz
    if (isTyping(document.activeElement)) { if (!(this.editing && files.length && !raw)) return; this.endEdit() }
    const at = this.mouse && !this.cursorOut ? this.mouse : [this.cam.x + this.W / 2 / this.cam.z, this.cam.y + this.H / 2 / this.cam.z], m = /data-plainboard="([^"]+)"/.exec(html); e.preventDefault()
    if (m) try { const list = JSON.parse(decodeURIComponent(escape(atob(m[1])))).filter(x => x && typeof x.type === 'string'), b = union(list.map(x => bbox(x, i => list.find(y => y.id === i)))); this.begin(); const ids = this.unpack(list, at[0] - b.x - b.w / 2, at[1] - b.y - b.h / 2); ids.forEach(i => this.home(i)); this.flush(); return this.select(ids) } catch { }
    if (raw.includes('\t')) { // Excel, Google Sheets, Word-Tabellen
      const data = raw.replace(/\n+$/, '').split('\n').slice(0, 200).map(r => r.split('\t').slice(0, 40).map(c => c.trim())), n = Math.max(...data.map(r => r.length)), one = this.one(), c = this.cellSel
      this.begin(); if (one?.type === 'table' && c?.id === one.id) { const p = {}; data.forEach((r, i) => r.forEach((v, j) => { const q = cellEl(one, c.ri + i, c.ci + j); if (q) p[q.key] = v })); this.patch(one.id, p); return this.flush() }
      const k = 1 / this.cam.z, w = Math.min(n * 150, 1100) * k, h = Math.min(data.length * 40, 3000) * k, T = makeTable(data, { x: at[0] - w / 2, y: at[1] - h / 2, w, h, z: this.topZ(), fs: Math.max(2, Math.round(15 * k)) }); this.put([T]); this.home(T.id); this.flush(); return this.select([T.id])
    }
    if (files.length) return this.addFiles(files, at, true)
    const t = d.getData('text/plain').replace(/\r/g, '').trim(); if (!t) return
    this.begin(); const z = this.topZ(), k = 1 / this.cam.z
    if (/^https?:\/\/\S+$/.test(t)) { const w = 320 * k, l = make('link', { x: at[0] - w / 2, y: at[1] - w * .135, w, h: w * .27, fs: w * .052, url: t, z }); this.put([l]); this.home(l.id); this.flush(); return this.select([l.id]) }
    const fs = Math.round(18 * k), el = make('text', { x: at[0], y: at[1], w: 420 * k, fs, text: t.slice(0, 20000), z }); if (naturalWidth(mctx, el) < el.w) { el.aw = 1; el.w = naturalWidth(mctx, el) } el.h = textHeight(mctx, el); this.put([el]); this.home(el.id); this.flush(); this.select([el.id])
    const rows = t.split(/[\n\t]/).map(s => s.trim()).filter(Boolean); if (rows.length > 1 && rows.length <= 200) this.toast(this.t('asNotes', rows.length), { label: this.t('asNotesDo'), run: () => { this.begin(); this.doc.transact(() => this.els.delete(el.id), ME); const w = this.noteW(at[0], at[1]), n = Math.ceil(Math.sqrt(rows.length)), g = w * .08, L = rows.map((text, i) => make('sticky', { ...this.style.sticky, text, ...this.mine(), w, h: w, x: at[0] + (i % n) * (w + g), y: at[1] + Math.floor(i / n) * (w + g), z: z + i })); this.put(L); L.forEach(q => this.home(q.id)); this.flush(); this.select(L.map(q => q.id)) } })
  }
  async addFiles(files, at, center) {
    let [x, y] = at, n = 0; const placed = []
    for (const f of files.slice(0, 40)) {
      this.toast(this.t('uploading', f.name || this.t('image')), null, true)
      try {
        const a = await this.upload(f), k = 1 / this.cam.z, z = this.topZ(), inF = this.get(frameAt(this.map, x, y)), cap = v => (inF && inF.w * this.cam.z > 260 ? Math.min(v, inF.w * .45) : v); let e
        if (a.pdf) { let i = null; try { i = await this.pdfInfo(a.asset) } catch { } const w = cap(420 * k); e = i ? make('file', { asset: a.asset, name: a.name, pages: i.pages, w, h: w * i.h / i.w, x, y, z }) : null }
        if (!e && (a.pdf || a.file)) { const w = cap(340 * k); e = make('file', { asset: a.asset, name: a.name || 'Datei', pages: 0, ext: a.ext, size: a.size, w, h: w * .3, x, y, z }) }
        if (!e) { const w = Math.min(a.w, cap(480 * k)); e = make('image', { asset: a.asset, name: a.name || undefined, x, y, w, h: w * a.h / a.w, z }) }
        if (center && !n) { e.x -= e.w / 2; e.y -= e.h / 2; x = e.x; y = e.y }
        this.begin(); this.put([e]); this.home(e.id); this.flush(); placed.push(e.id); x += e.w + 20 * k; n++; this.toast(null)
      } catch (err) { this.toast(this.t({ too_large: 'tooLarge', blocked: 'badFile', type: 'badFile' }[err.message] || 'uploadFail')) }
    }
    this.setTool('select'); this.select(placed)
  }
  key(e) {
    if (isTyping(e.target) || this.modal) return
    const k = e.key.toLowerCase(), c = e.ctrlKey || e.metaKey
    if (this.present) return
    if (e.code === 'Space') { this.space = true; this.cur(); return e.preventDefault() }
    if (e.key === 'Escape') { if (this.op) this.cancel(); this.menu = null; this.setTool('select'); this.select([]); if (this.follow) this.follow = null; return }
    if (c) {
      if (k === 'f') { e.preventDefault(); this.searching = true; this.searchFocus = Date.now(); return this.emit() }
      const f = { a: () => this.select([...this.map.values()].filter(x => !this.lk(x)).map(x => x.id)), '0': () => this.zoomAt(1 / this.cam.z), '+': () => this.zoomAt(1.25), '=': () => this.zoomAt(1.25), '-': () => this.zoomAt(.8), z: () => (e.shiftKey ? this.redo() : this.undo()), y: () => this.redo(), d: () => this.duplicate(), g: () => (e.shiftKey ? this.ungroup() : this.group()), b: () => this.setProps(x => ({ b: x.b ? null : true })), l: () => { const o = [...this.sel].map(this.get); if (o.length && o.every(x => this.mayUnlock(x))) this.lock(!this.lk(o[0])) } }[k]
      if (f) { e.preventDefault(); if (this.can || 'a0+=-'.includes(k)) f() } return
    }
    if (e.altKey) return
    if (e.shiftKey && (e.code === 'Digit1' || k === '!')) return this.fitAll()
    if (e.shiftKey && (e.code === 'Digit2' || k === '"')) return this.fit(this.selBox())
    if (k === 'v') return this.setTool('select'); if (k === 'h') return this.setTool('hand')
    if (!this.can) return
    const T = { n: 'sticky', t: 'text', s: 'shape', r: 'shape', l: 'line', c: 'line', p: 'pen', f: 'frame', e: 'emoji', g: 'table', k: 'comment' }[k]
    if (T && !e.shiftKey) { e.preventDefault(); return this.setTool(T) }
    if (k === 'delete' || k === 'backspace') { e.preventDefault(); return this.remove() }
    if (k === 'enter' || k === 'f2') { const o = this.one(); if (o) { e.preventDefault(); this.edit(o.id) } return }
    if (k === ']' || k === 'pageup') return this.order(true); if (k === '[' || k === 'pagedown') return this.order(false)
    const d = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k]
    if (d) { e.preventDefault(); const s = (e.shiftKey ? 10 : 1) * Math.max(1, Math.round(1 / this.cam.z)); if (!this.sel.size) return this.setCam({ x: this.cam.x + d[0] * 60 / this.cam.z, y: this.cam.y + d[1] * 60 / this.cam.z }); if (!e.repeat) this.begin(); const r = [...this.sel].filter(i => !this.lk(this.get(i))); for (const i of this.withKids(r)) { const o = this.get(i); this.patch(i, o.type === 'line' ? { x1: o.x1 + d[0] * s, x2: o.x2 + d[0] * s, y1: o.y1 + d[1] * s, y2: o.y2 + d[1] * s } : { x: o.x + d[0] * s, y: o.y + d[1] * s }) } r.forEach(i => this.home(i)) }
  }

  // ---------- Bilder und PDF ----------
  img = id => { let i = this.imgs.get(id); if (!i) { i = new Image(); i.onload = () => { i.ok = true; this.dirty = true }; i.src = '/a/' + id; this.imgs.set(id, i) } return i.ok ? i : null }
  async pdf(asset) { let p = this.pdfs.get(asset); if (!p) { p = (async () => { const L = await import('pdfjs-dist'), w = await import('pdfjs-dist/build/pdf.worker.min.mjs?url'); L.GlobalWorkerOptions.workerSrc = w.default; return L.getDocument({ url: '/a/' + asset, isEvalSupported: false }).promise })(); this.pdfs.set(asset, p); p.catch(() => this.pdfs.delete(asset)) } return p }
  async pdfInfo(asset) { const d = await this.pdf(asset), v = (await d.getPage(1)).getViewport({ scale: 1 }); return { pages: d.numPages, w: v.width, h: v.height } }
  page = e => {
    const px = e.w * this.cam.z * this.dpr, q = px < 350 ? 350 : px < 900 ? 900 : px < 1800 ? 1800 : 2800, k = `${e.asset}|${e.page}`; const c = (this.pages ||= new Map()), h = c.get(k) || {}; c.set(k, h)
    if ((h.q || 0) < q && !h.busy && !h.bad) { h.busy = true; (async () => { try { const p = await (await this.pdf(e.asset)).getPage(e.page || 1), v = p.getViewport({ scale: 1 }), cv = document.createElement('canvas'), vp = p.getViewport({ scale: q / v.width }); cv.width = q; cv.height = Math.round(vp.height); await p.render({ canvas: cv, canvasContext: cv.getContext('2d'), viewport: vp }).promise; h.cv = cv; h.q = q } catch (x) { h.bad = true } h.busy = false; this.dirty = true })() }
    return h.cv
  }

  // ---------- Zeichnen ----------
  env(z) { return { z, get: this.get, img: this.img, page: this.page, dots: this.dots, editing: this.editing, cell: this.cell, hidden: this.covered } }
  frame(now) {
    const dt = Math.min(60, now - (this.lastT || now)); this.lastT = now
    if (this.anim) this.gl = null
    if (this.gl) { const g = this.gl, r = g.z / this.cam.z, q = Math.abs(Math.log(r)) < .002; if (matchMedia('(prefers-reduced-motion: reduce)').matches || q) { this.gl = null; this.zoomAt(r, g.sx, g.sy) } else this.zoomAt(Math.exp(Math.log(r) * (1 - Math.exp(-Math.max(dt, 8) / 55))), g.sx, g.sy) }
    if (this.anim) { const a = this.anim, t = Math.min(1, (now - a.t0) / a.ms), k = 1 - (1 - t) ** 3, lz = a.from.z * (a.to.z / a.from.z) ** k, f = Math.abs(a.to.z - a.from.z) < 1e-6 ? k : (1 / lz - 1 / a.from.z) / (1 / a.to.z - 1 / a.from.z); this.cam = { z: lz, x: a.from.x + (a.to.x - a.from.x) * f, y: a.from.y + (a.to.y - a.from.y) * f }; if (t >= 1) { this.anim = null; this.cam = { ...a.to } } this.dirty = true; this.sendView(); this.emit() }
    if (this.dirty) { this.dirty = false; this.paint(); this.ovDirty = true; if (this.editing) this.placeTa() }
    if (this.ovDirty) { this.ovDirty = false; this.paintOver() }
  }
  paint() {
    const c = this.cv.getContext('2d'), { x, y, z } = this.cam, d = this.dpr; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.cv.width, this.cv.height)
    let g = 40; while (g * z < 22) g *= 4; const gs = g * z; this.box.style.backgroundSize = `${gs}px ${gs}px`; this.box.style.backgroundPosition = `${-x * z}px ${-y * z}px`
    c.setTransform(d * z, 0, 0, d * z, -x * z * d, -y * z * d); const v = this.view(), m = 30 / z, V = { x: v.x - m, y: v.y - m, w: v.w + 2 * m, h: v.h + 2 * m }, env = this.env(z)
    for (const e of this.sorted) { const b = e.type === 'line' || e.r ? bbox(e, this.get) : e; if (!overlap(b, V)) continue; if (e.type !== 'frame' && Math.max(b.w, b.h) * z < 1.2) continue; drawEl(c, e, env) }
    if (this.op?.k === 'pen') { const p = this.op.pts, s = this.style.pen; c.strokeStyle = s.sc; c.lineWidth = s.sw / z * (s.hl ? 4 : 1); c.lineCap = c.lineJoin = 'round'; if (s.hl) c.globalAlpha = .38; c.beginPath(); p.forEach((q, i) => c[i ? 'lineTo' : 'moveTo'](q[0], q[1])); c.stroke(); c.globalAlpha = 1 }
  }
  paintOver() {
    const c = this.ov.getContext('2d'), d = this.dpr, z = this.cam.z; c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, this.W, this.H)
    if (this.present) { const f = this.get(this.present); if (f) { const [x, y] = this.screen(f.x, f.y), w = f.w * z, h = f.h * z; c.fillStyle = '#0E1B2B'; c.beginPath(); c.rect(0, 0, this.W, this.H); c.rect(x, y, w, h); c.fill('evenodd') } return this.cursors(c) }
    const outline = (e, col, w = 1.5, pad = 0) => { if (e.type === 'line') { const p = linePath(e, this.get).pts; c.strokeStyle = col; c.globalAlpha = .35; c.lineWidth = Math.max(4, e.sw * z + 4); c.beginPath(); p.forEach((q, i) => { const s = this.screen(q[0], q[1]); c[i ? 'lineTo' : 'moveTo'](s[0], s[1]) }); c.stroke(); c.globalAlpha = 1; return } const cc = [e.x + e.w / 2, e.y + e.h / 2]; c.strokeStyle = col; c.lineWidth = w; c.beginPath(); [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v], i) => { const q = rot(e.x + e.w * u + (u ? pad : -pad), e.y + e.h * v + (v ? pad : -pad), cc[0], cc[1], e.r), s = this.screen(q[0], q[1]); c[i ? 'lineTo' : 'moveTo'](s[0], s[1]) }); c.closePath(); c.stroke() }
    for (const s of this.others()) for (const i of s.sel || []) { const e = this.get(i); if (e && !this.sel.has(i)) outline(e, s.user.color) }
    if (this.dropFrame && this.op?.k === 'drag' && this.get(this.dropFrame)) outline(this.get(this.dropFrame), AMBER, 2)
    if (this.target && this.get(this.target)) outline(this.get(this.target), BLUE, 2.5)
    for (const i of this.sel) { const e = this.get(i); if (e) outline(e, this.lk(e) ? '#5D6B7A' : BLUE) }
    for (const [i, q] of this.found.entries()) { const e = this.get(q.id), o = e && (q.cell ? cellEl(e, q.ri, q.ci) : e); if (o) outline(o, i === this.foundAt ? '#C43D35' : AMBER, i === this.foundAt ? 3.5 : 2.5, 3 / z) }
    { const c = this.cellSel, e = c && this.sel.has(c.id) && this.sel.size === 1 && this.get(c.id), q = e && e.type === 'table' && !this.editing && cellEl(e, c.ri, c.ci); if (q && !e.r) outline(q, BLUE, 2.5) }
    if (this.sel.size > 1) { const b = this.selBox(); if (b) outline({ ...b }, BLUE, 1) }
    if (!this.op || this.op.k === 'size') for (const h of this.handles()) { const [x, y] = h.p, hot = this.hot === h.k; c.lineWidth = 1.5; c.strokeStyle = BLUE; c.fillStyle = h.con ? (hot ? BLUE : 'rgba(47,111,222,.45)') : '#fff'
      if (h.bar && !h.con) continue
      c.beginPath(); if (h.k === 'rot') { c.arc(x, y, 5.5, .3, 5.2); c.stroke(); continue } if (h.con) { c.arc(x, y, hot ? 7 : 4.5, 0, 7); c.fill(); if (hot) { c.strokeStyle = '#fff'; c.beginPath(); c.moveTo(x - 3, y); c.lineTo(x + 3, y); c.moveTo(x, y - 3); c.lineTo(x, y + 3); c.stroke() } continue }
      h.k === 'a' || h.k === 'b' ? c.arc(x, y, 6, 0, 7) : c.roundRect(x - 4.5, y - 4.5, 9, 9, 2); c.fill(); c.stroke() }
    c.strokeStyle = '#D6457E'; c.lineWidth = 1; for (const g of this.guides) { const a = this.screen(g[0], g[1]), b = this.screen(g[2], g[3]); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke() }
    if (this.mar) { const [x, y] = this.screen(this.mar.x, this.mar.y); c.fillStyle = 'rgba(47,111,222,.09)'; c.strokeStyle = BLUE; c.lineWidth = 1; c.beginPath(); c.rect(x, y, this.mar.w * z, this.mar.h * z); c.fill(); c.stroke() }
    const h = this.hover && this.get(this.hover); if (h?.url && !this.op && !this.editing) { const [x, y] = this.badge(h); c.fillStyle = '#1D3550'; c.beginPath(); c.arc(x, y, 11, 0, 7); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 1.8; c.lineCap = 'round'; c.beginPath(); c.moveTo(x - 3.5, y + 3.5); c.lineTo(x + 3.5, y - 3.5); c.moveTo(x - 1.5, y - 3.5); c.lineTo(x + 3.5, y - 3.5); c.lineTo(x + 3.5, y + 1.5); c.stroke(); c.lineCap = 'butt' }
    const v = this.poll; if (v) { const t = this.tally(v.on); for (const [i, n] of t) { const e = this.get(i); if (!e) continue; const [x, y] = this.badge(e); c.fillStyle = v.on ? AMBER : '#1D3550'; c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.arc(x, y, 13, 0, 7); c.fill(); c.stroke(); c.fillStyle = v.on ? '#0E1B2B' : '#fff'; c.font = '700 13px Figtree'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(n, x, y + .5) } }
    this.cursors(c)
  }
  others() { const o = []; this.net.aw.states.forEach((s, i) => { if (i !== this.doc.clientID && s.user) o.push({ cid: i, ...s }) }); return o }
  cursors(c) {
    for (const s of this.others()) { if (!s.cursor) continue; const [x, y] = this.screen(s.cursor.x, s.cursor.y); if (x < -20 || y < -20 || x > this.W || y > this.H) continue
      c.fillStyle = s.user.color; c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 4.5, y + 16); c.lineTo(x + 8, y + 9.5); c.lineTo(x + 15, y + 7.5); c.closePath(); c.fill(); c.stroke()
      c.font = '600 12px Figtree'; const n = String(s.user.name).slice(0, 24), w = c.measureText(n).width + 14; c.beginPath(); c.roundRect(x + 12, y + 14, w, 21, 6); c.fill(); c.fillStyle = isDark(s.user.color) ? '#fff' : '#0E1B2B'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(n, x + 19, y + 25) }
  }
  /** Bild eines Ausschnitts, für den Export. */
  async shot(region, { max = 6000, scale = 2, only, pad = 0, bg = '#FFFFFF' } = {}) {
    const r = { x: region.x - pad, y: region.y - pad, w: region.w + 2 * pad, h: region.h + 2 * pad }, z = Math.min(scale, max / r.w, max / r.h), cv = document.createElement('canvas'); cv.width = Math.round(r.w * z); cv.height = Math.round(r.h * z)
    const els = this.sorted.filter(e => (!only || only.has(e.id)) && overlap(bbox(e, this.get), r)), pg = new Map()
    await Promise.all(els.filter(e => e.type === 'image').map(e => { this.img(e.asset); return this.imgs.get(e.asset)?.decode().catch(() => { }) }))
    for (const e of els.filter(e => e.type === 'file' && e.pages > 0)) try { const p = await (await this.pdf(e.asset)).getPage(e.page || 1), v = p.getViewport({ scale: 1 }), vp = p.getViewport({ scale: Math.min(e.w * z, 3000) / v.width }), k = document.createElement('canvas'); k.width = vp.width; k.height = vp.height; await p.render({ canvas: k, canvasContext: k.getContext('2d'), viewport: vp }).promise; pg.set(e.id, k) } catch { }
    const c = cv.getContext('2d'); if (bg) { c.fillStyle = bg; c.fillRect(0, 0, cv.width, cv.height) } c.scale(z, z); c.translate(-r.x, -r.y)
    for (const e of els) drawEl(c, e, { z, get: this.get, img: i => { const m = this.imgs.get(i); return m?.naturalWidth ? m : null }, page: e => pg.get(e.id), dots: this.dots, titles: !!pad, bg, hidden: this.covered })
    return cv
  }
}
