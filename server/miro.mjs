// Austausch mit Miro über die offizielle REST-Schnittstelle (Token des eigenen Kontos).
import { uid, make, STICKY, frameAt } from '../shared/model.mjs'
import { bbox, union, inside } from '../shared/geo.mjs'
import { tableShapes } from '../shared/table.mjs'
import { textHeight, plain, runs } from '../shared/text.mjs'
import { measure, render } from './render.mjs'
import { q } from './db.mjs'
const API = process.env.MIRO_API || 'https://api.miro.com'
const wait = ms => new Promise(r => setTimeout(r, ms))

export async function call(token, method, path, body, tries = 6) {
  for (let i = 0; ; i++) {
    const form = body instanceof FormData
    const r = await fetch(path.startsWith('http') ? path : API + path, { method, headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', ...(body && !form ? { 'Content-Type': 'application/json' } : {}) }, body: form ? body : body && JSON.stringify(body), signal: AbortSignal.timeout(60e3) })
    if (r.ok) return r.status === 204 ? null : r.json()
    if ((r.status === 429 || r.status >= 500) && i < tries) { await wait(Math.min(30, Number(r.headers.get('retry-after')) || 2 ** i) * 1000); continue }
    const t = await r.text(); let m = t.slice(0, 300); try { const j = JSON.parse(t); m = [j.message, ...(j.context?.fields || []).map(f => `${f.field}: ${f.message}`)].join(' ').slice(0, 400) } catch { }
    throw Object.assign(new Error(`Miro ${r.status}: ${m}`), { status: r.status })
  }
}
export async function pages(token, path) {
  const out = []; let cursor
  do { const j = await call(token, 'GET', `${path}${path.includes('?') ? '&' : '?'}limit=50${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`); out.push(...(j.data || [])); cursor = j.data?.length ? j.cursor : null } while (cursor)
  return out
}
export const boardId = s => decodeURIComponent(/\/board\/([^/?#]+)/.exec(s)?.[1] || String(s).trim())

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
const unent = s => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m))
export function fromHtml(html, link = u => u) {
  let s = String(html || '').replace(/\r?\n/g, ' ')
  s = s.replace(/<li[^>]*>/gi, '\n- ').replace(/<\/(p|div|ul|ol|h\d)>/gi, '\n').replace(/<br\s*\/?>/gi, '\n')
  s = s.replace(/<a\b[^>]*?href="([^"]*)"[^>]*>(.*?)<\/a>/gis, (_, u, t) => { const l = link(unent(u)).replace(/\)/g, '%29'), x = t.replace(/<[^>]+>/g, '').trim(); return x ? `[${x}](${l})` : '' })
  s = s.replace(/<(b|strong)\b[^>]*>(.*?)<\/\1>/gis, (_, _t, x) => x.split('\n').map(l => (l.trim() ? l.replace(/^(\s*(?:- )?)(.*?)(\s*)$/, '$1**$2**$3') : l)).join('\n'))
  s = unent(s.replace(/<[^>]+>/g, '')).replace(/^\n+|\n+$/g, '')
  const o = { text: s }
  if (s && s.split('\n').every(l => !l || /^\*\*[^*]+\*\*$/.test(l))) { o.b = true; o.text = s.replace(/\*\*/g, '') }
  const one = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(o.text); if (one) { o.text = one[1]; o.url = one[2] }
  return o
}
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
export function toHtml(e, link) {
  const ln = l => runs(l, !!e.b).map(r => { let t = esc(r.t); if (r.b) t = `<strong>${t}</strong>`; const u = r.u && link(r.u); return u ? `<a href="${esc(u)}">${t}</a>` : t }).join('')
  let h = (e.text || '').split('\n').map(ln).join('<br />')
  const u = e.url && link(e.url); if (u) h = `<a href="${esc(u)}">${h}</a>`
  return h
}
const FONT = f => (/caveat|permanent_marker|gochi|kalam|bangers|nixie|rock_salt/.test(f) ? 'hand' : /serif|georgia|times|pt_serif|eb_garamond|spectral|playfair|lora|abril/.test(f) && !/sans/.test(f) ? 'serif' : /mono|courier/.test(f) ? 'mono' : undefined)
const SHAPE = { round_rectangle: 'round', rectangle: 'rect', circle: 'circle', rhombus: 'diamond', triangle: 'triangle', pill: 'pill', star: 'star', hexagon: 'hexagon', parallelogram: 'parallelogram', can: 'cylinder', right_arrow: 'arrow', flow_chart_process: 'rect', flow_chart_decision: 'diamond', flow_chart_terminator: 'pill', flow_chart_magnetic_disk: 'cylinder', flow_chart_connector: 'circle', flow_chart_input_output: 'parallelogram', flow_chart_preparation: 'hexagon', wedge_round_rectangle_callout: 'bubble', cloud: 'cloud', trapezoid: 'trapezoid', octagon: 'octagon', cross: 'plus', flow_chart_document: 'doc', pentagon: 'chevron' }
const UNSHAPE = { round: 'round_rectangle', rect: 'rectangle', diamond: 'rhombus', cylinder: 'can', arrow: 'right_arrow', chevron: 'pentagon', bubble: 'wedge_round_rectangle_callout', plus: 'cross', doc: 'flow_chart_document', heart: 'circle' }
const f = (v, d) => { const n = parseFloat(v); return Number.isFinite(n) ? n : d }
const dash = s => ({ dashed: 'dash', dotted: 'dot' }[s])

/** Miro-Daten → Elemente. assets: Map Miro-Id → {asset, w, h, pdf}. Gibt auch zurück, was Miro nicht herausgibt. */
export function fromMiro(items, connectors, { assets = new Map(), board = '' } = {}) {
  const src = new Map(items.map(i => [i.id, i])), ids = new Map(items.map(i => [i.id, uid()])), els = new Map(), skipped = {}, abs = new Map()
  const skip = t => { skipped[t] = (skipped[t] || 0) + 1 }
  const link = u => { const m = /[?&]moveToWidget=(\d+)/.exec(u); return m && ids.has(m[1]) && (!board || u.includes(board) || u.includes(encodeURIComponent(board))) ? '#el=' + ids.get(m[1]) : u }
  const size = i => [f(i.geometry?.width, 100), f(i.geometry?.height, 0)]
  const tl = i => { // linke obere Ecke auf dem Board
    if (abs.has(i.id)) return abs.get(i.id)
    // Skalen meldet Miro abweichend mit der linken oberen Ecke statt der Mitte
    const [w, h] = size(i), k = i.type === 'alignment_scale' ? 0 : .5; let x = f(i.position?.x, 0) - w * k, y = f(i.position?.y, 0) - h * k
    const p = i.position?.relativeTo === 'parent_top_left' && src.get(i.parent?.id)
    if (p && p !== i) { const o = tl(p); x += o[0]; y += o[1] }
    abs.set(i.id, [x, y]); return [x, y]
  }
  const stacks = items.filter(i => i.type === 'widgets_stack'), sorted = [...items].sort((a, b) => (a.id.length - b.id.length) || (a.id < b.id ? -1 : 1))
  // Notizen eines Stapels liefert Miro ohne Bezug bei (0,0), in derselben Reihenfolge wie die Stapel.
  const orphan = sorted.filter(i => i.type === 'sticky_note' && !i.parent && Math.abs(f(i.position?.x, 1)) < .001 && Math.abs(f(i.position?.y, 1)) < .001)
  const pads = stacks.length && orphan.length >= stacks.length ? new Map([...stacks].sort((a, b) => (a.id < b.id ? -1 : 1)).map((s, n) => [s.id, orphan[n]])) : new Map()
  const used = new Set([...pads.values()].map(i => i.id))
  let z = 0
  for (const i of sorted) {
    if (used.has(i.id)) continue
    const [x, y] = tl(i), [w, h] = size(i), s = i.style || {}, d = i.data || {}, base = { id: ids.get(i.id), x, y, w, h: h || 40, z: ++z, r: f(i.geometry?.rotation, 0) || undefined, p: src.get(i.parent?.id)?.type === 'frame' ? ids.get(i.parent.id) : null }
    const al = s.textAlign || undefined, va = s.textAlignVertical || undefined, t = () => fromHtml(d.content, link), ff = FONT(s.fontFamily || ''), put = (type, o) => { const e = make(type, { ...base, ...o }); for (const k in e) if (e[k] === undefined) delete e[k]; els.set(e.id, e); return e }
    switch (i.type) {
      case 'frame': put('frame', { text: plain(d.title), fill: f(s.fillOpacity, 1) === 0 || s.fillColor === 'transparent' ? 'none' : s.fillColor || '#FFFFFF' }); break
      case 'sticky_note': put('sticky', { ...t(), fill: STICKY[s.fillColor] || { dark_green: '#6FB35A', dark_blue: '#5B8DD9' }[s.fillColor] || STICKY.yellow, al, va }); break
      case 'widgets_stack': { const n = pads.get(i.id); put('stack', { fill: STICKY[n?.style?.fillColor] || STICKY.yellow, ...(n ? fromHtml(n.data?.content, link) : {}) }); break }
      case 'text': { const e = put('text', { ...t(), fs: f(s.fontSize, 14), tc: s.color, al: al || 'left', ff, fill: f(s.fillOpacity, 1) > 0 && s.fillColor && s.fillColor !== 'transparent' ? s.fillColor : 'none', op: f(s.fillOpacity, 1) }); if (!h) { e.h = textHeight(measure, e); e.y = y - e.h / 2 } break }
      case 'shape': { const bo = f(s.borderOpacity, 1); put('shape', { ...t(), k: SHAPE[d.shape] || 'rect', fill: f(s.fillOpacity, 1) === 0 || !s.fillColor ? 'none' : s.fillColor, op: f(s.fillOpacity, 1), sc: s.borderColor || '#1a1a1a', sw: bo === 0 ? 0 : f(s.borderWidth, 2), sd: dash(s.borderStyle), fs: f(s.fontSize, 14), tc: s.color, al, va, ff }); break }
      case 'image': case 'document': {
        const a = assets.get(i.id); if (!a) { skip(i.type); break }
        const hh = h || w * (a.h / a.w || 1); a.file ? put('file', { asset: a.asset, w: 420, h: 130, pages: 0, ext: a.ext, size: a.size, name: d.title || a.name }) : put(a.pdf ? 'file' : 'image', { asset: a.asset, h: hh, name: d.title || undefined }); break
      }
      case 'card': case 'app_card': { const e = put('shape', { k: 'round', fill: '#FFFFFF', sc: s.cardTheme || '#2463B8', sw: 2, h: h || 90, fs: 16, al: 'left', ...fromHtml(`<b>${d.title || ''}</b>${d.description ? '<br/>' + d.description : ''}`, link) }); e.b = false; e.text = `**${plain(fromHtml(d.title).text)}**${d.description ? '\n' + fromHtml(d.description).text : ''}`; break }
      case 'embed': case 'preview': if (d.url) put('link', { url: d.url, text: d.title || d.url, h: Math.min(h || 92, 120) }); else skip(i.type); break
      case 'divider': put('shape', { k: 'rect', fill: '#D5DEE8', sw: 0, h: Math.max(2, h) }); break
      case 'alignment_scale': put('scale', { fill: 'none', w: Math.max(w, 300), h: Math.max(h, 90) }); skip('alignment_scale'); break
      default: skip(i.type)
    }
  }
  for (const e of els.values()) if (e.type === 'frame' && !e.p) e.p = frameAt(els, e.x + e.w / 2, e.y + e.h / 2, new Set([e.id]), e.w * e.h)
  // Miro verrät die Ebenen nicht: Große Flächen, die andere Elemente ganz umschließen, wandern dahinter.
  const flat = [...els.values()].filter(e => e.type !== 'frame'), get = id => els.get(id)
  for (const a of flat.filter(e => (e.type === 'shape' && e.fill !== 'none') || e.type === 'image').sort((p, r) => p.w * p.h - r.w * r.h)) {
    const A = bbox(a, get); let m = a.z
    for (const b of flat) if (b !== a && b.z < a.z && b.w * b.h < a.w * a.h * .8 && inside(bbox(b, get), A)) m = Math.min(m, b.z - .5 / (1 + a.w * a.h / 1e6))
    a.z = m
  }
  for (const c of connectors) {
    const s = c.style || {}, a = ids.get(c.startItem?.id), b = ids.get(c.endItem?.id), pc = v => (v ? f(v, 50) / 100 : undefined), cap = v => (!v || v === 'none' ? 'none' : /oval|circle/.test(v) ? 'dot' : 'arrow')
    if (!els.has(a) || !els.has(b)) { skip('connector'); continue }
    const e = make('line', { z: ++z, a, b, ax: pc(c.startItem.position?.x), ay: pc(c.startItem.position?.y), bx: pc(c.endItem.position?.x), by: pc(c.endItem.position?.y), k: { straight: 'straight', elbowed: 'elbow' }[c.shape] || 'curve', sc: s.strokeColor || '#1a1a1a', sw: f(s.strokeWidth, 2), sd: dash(s.strokeStyle), ha: cap(s.startStrokeCap), hb: cap(s.endStrokeCap), text: (c.captions || []).map(x => plain(fromHtml(x.content).text)).join('\n'), fs: f(s.fontSize, 14) })
    for (const k in e) if (e[k] === undefined) delete e[k]
    els.set(e.id, e)
  }
  return { els: [...els.values()], skipped }
}

async function download(token, url) {
  const j = await call(token, 'GET', url.replace('format=preview', 'format=original').replace('redirect=true', 'redirect=false'))
  const r = await fetch(j.url, { signal: AbortSignal.timeout(120e3) }); if (!r.ok) throw new Error('Download ' + r.status)
  return Buffer.from(await r.arrayBuffer())
}
export async function importBoard(token, id, saveAsset, step) {
  id = boardId(id); const p = `/v2/boards/${encodeURIComponent(id)}`
  step('read', 0, 1)
  const b = await call(token, 'GET', p), items = await pages(token, p + '/items'), con = await pages(token, p + '/connectors')
  const media = items.filter(i => i.type === 'image' || i.type === 'document'), assets = new Map(); let n = 0
  for (const i of media) {
    if (!(i.data?.imageUrl || i.data?.documentUrl)) continue
    step('files', n++, media.length)
    try { const a = await saveAsset(await download(token, i.data?.imageUrl || i.data?.documentUrl), i.data?.title); if (a) assets.set(i.id, a) } catch (e) { console.error('[miro]', e.message) }
  }
  return { name: b.name, ...fromMiro(items, con, { assets, board: id }) }
}

const PAL = { gray: '#f5f6f8', light_yellow: '#fff9b1', yellow: '#f5d128', orange: '#ff9d48', light_green: '#d5f692', green: '#c9df56', dark_green: '#93d275', cyan: '#67c6c0', light_pink: '#ffcee0', pink: '#ea94bb', violet: '#be88c7', red: '#f16c7f', light_blue: '#a6ccf5', blue: '#6cd8fa', dark_blue: '#9ea9ff', black: '#000000' }
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
export function stickyName(hex) {
  const own = Object.entries(STICKY).find(([, v]) => v === hex); if (own) return own[0]
  if (!/^#[0-9a-f]{6}$/i.test(hex || '')) return 'light_yellow'
  const a = rgb(hex); return Object.entries(PAL).map(([k, v]) => [k, rgb(v).reduce((s, c, i) => s + (c - a[i]) ** 2, 0)]).sort((x, y) => x[1] - y[1])[0][0]
}
/** Element → Körper für die Miro-Schnittstelle; null, wenn Miro den Typ nicht kennt (dann als Bild). */
export function toMiro(e, link = u => (u.startsWith('#') ? null : u)) {
  const position = { x: e.x + e.w / 2, y: e.y + e.h / 2, origin: 'center' }, content = toHtml(e, link)
  const font = { fontFamily: { hand: 'caveat', serif: 'noto_serif', mono: 'roboto_mono' }[e.ff] || 'noto_sans', fontSize: String(Math.round(Math.max(10, Math.min(288, e.fs || 14)))), textAlign: e.al || 'center', color: e.tc || (e.type === 'text' ? '#1a1a1a' : undefined) }
  const rotation = e.r || undefined
  switch (e.type) {
    case 'sticky': case 'stack': return { type: 'sticky_note', data: { content, shape: e.w > e.h * 1.25 ? 'rectangle' : 'square' }, style: { fillColor: stickyName(e.fill), textAlign: e.al || 'center', textAlignVertical: e.va || 'middle' }, geometry: { width: e.w }, position }
    case 'text': return { type: 'text', data: { content: content || ' ' }, style: { ...font, fillColor: e.fill && e.fill !== 'none' ? e.fill : '#ffffff', fillOpacity: e.fill && e.fill !== 'none' ? '1.0' : '0.0' }, geometry: { width: Math.max(e.w, 20), rotation }, position }
    case 'shape': return { type: 'shape', data: { content, shape: UNSHAPE[e.k] || e.k }, style: { ...font, color: e.tc || undefined, textAlignVertical: e.va || 'middle', fillColor: e.fill !== 'none' ? e.fill : '#ffffff', fillOpacity: String(e.fill === 'none' ? 0 : e.op ?? 1), borderColor: e.sc && e.sc !== 'none' ? e.sc : '#1a1a1a', borderWidth: String(Math.max(1, Math.min(24, e.sw || 1))), borderOpacity: e.sw && e.sc !== 'none' ? '1.0' : '0.0', borderStyle: { dash: 'dashed', dot: 'dotted' }[e.sd] || 'normal' }, geometry: { width: Math.max(8, e.w), height: Math.max(8, e.h), rotation }, position }
    case 'link': return { type: 'embed', data: { url: e.url, mode: 'inline' }, geometry: { width: e.w }, position }
    case 'emoji': return { type: 'text', data: { content: esc(e.text) }, style: { fontSize: String(Math.round(Math.max(10, Math.min(288, e.h * .75)))), textAlign: 'center' }, geometry: { width: e.w * 1.4 }, position }
  }
  return null
}
export async function exportBoard(token, name, map, step, dots) {
  const b = await call(token, 'POST', '/v2/boards', { name: name.slice(0, 60) }), p = `/v2/boards/${encodeURIComponent(b.id)}`
  map = new Map([...map.values()].flatMap(e => (e.type === 'table' ? tableShapes(e) : [e])).map(e => [e.id, e]))
  const mid = new Map(), get = id => map.get(id), all = [...map.values()].sort((a, c) => a.z - c.z), failed = []
  const frames = all.filter(e => e.type === 'frame').sort((a, c) => c.w * c.h - a.w * a.h), lines = all.filter(e => e.type === 'line'), rest = all.filter(e => e.type !== 'frame' && e.type !== 'line')
  let n = 0; const tick = k => step('write', n += k, all.length)
  for (const e of frames) {
    try { const r = await call(token, 'POST', p + '/frames', { data: { title: plain(e.text) || ' ', format: 'custom', type: 'freeform' }, style: { fillColor: e.fill === 'none' ? '#ffffff' : e.fill }, geometry: { width: Math.max(100, e.w), height: Math.max(100, e.h) }, position: { x: e.x + e.w / 2, y: e.y + e.h / 2, origin: 'center' } }); mid.set(e.id, r.id) } catch (x) { failed.push(x.message) } tick(1)
  }
  const place = (e, o) => { // Miro nimmt Kinder nur an, wenn sie ganz im Frame liegen
    const fr = e.p && get(e.p); if (fr && mid.has(fr.id) && inside(bbox(e, get), fr)) { o.parent = { id: mid.get(fr.id) }; o.position = { x: e.x + e.w / 2 - fr.x, y: e.y + e.h / 2 - fr.y, origin: 'center' } } return o
  }
  const EP = { sticky_note: 'sticky_notes', text: 'texts', shape: 'shapes', embed: 'embeds' }
  let batch = []
  const flush = async () => {
    if (!batch.length) return; const now = batch; batch = []
    try { const r = await call(token, 'POST', p + '/items/bulk', now.map(x => x[1])); (r.data || r).forEach((i, k) => mid.set(now[k][0].id, i.id)) } catch (x) {
      if (x.status === 401 || x.status === 403) throw x
      for (const [e, o] of now) { const { type, ...body } = o; try { const r = await call(token, 'POST', `${p}/${EP[type]}`, body); mid.set(e.id, r.id) } catch (y) { failed.push(`${e.type}: ${y.message}`) } }
    }
    tick(now.length)
  }
  for (const e of rest) {
    const o = toMiro(e)
    if (o) { batch.push([e, place(e, o)]); if (batch.length === 20) await flush(); continue }
    await flush() // Reihenfolge = Ebene
    try {
      const fd = new FormData(), B = bbox(e, get); let buf, mime = 'image/png', path = '/images'
      if (e.type === 'image' || e.type === 'file') { const [a] = await q('select data,mime,name from assets where id=$1', [e.asset]); if (!a) throw new Error('file missing'); buf = a.data; mime = a.mime; if (e.type === 'file') path = '/documents' } else buf = await render(new Map([[e.id, e]]), { region: B, pad: e.sw || 2, bg: null, maxW: 1600, maxH: 1600, dots })
      const body = place(e, { position: { x: e.x + e.w / 2, y: e.y + e.h / 2, origin: 'center' }, geometry: { width: Math.max(8, e.w) }, title: e.name || undefined })
      fd.append('data', new Blob([JSON.stringify(body)], { type: 'application/json' })); fd.append('resource', new Blob([buf], { type: mime }), /\.\w+$/.test(e.name || '') ? e.name : (e.name || e.type) + { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/gif': '.gif', 'image/svg+xml': '.svg', 'image/webp': '.webp', 'application/pdf': '.pdf' }[mime])
      const r = await call(token, 'POST', p + path, fd); mid.set(e.id, r.id)
    } catch (x) { failed.push(`${e.type}: ${x.message}`) } tick(1)
  }
  await flush()
  // Links innerhalb des Boards gehen erst, wenn alle Ziele existieren
  const link = u => (u.startsWith('#el=') ? (mid.has(u.slice(4)) ? `https://miro.com/app/board/${b.id}/?moveToWidget=${mid.get(u.slice(4))}` : null) : u)
  for (const e of rest) if (mid.has(e.id) && (e.url?.startsWith('#') || /\]\(#el=/.test(e.text || ''))) {
    const o = toMiro(e, link); if (o?.data?.content) try { await call(token, 'PATCH', `${p}/${EP[o.type]}/${mid.get(e.id)}`, { data: { content: o.data.content } }) } catch (x) { failed.push('link: ' + x.message) }
  }
  for (const e of lines) {
    try {
      const end = async (id, x, y, ax, ay) => { if (id && mid.has(id)) return { id: mid.get(id), ...(ax != null ? { position: { x: Math.round(ax * 100) + '%', y: Math.round(ay * 100) + '%' } } : { snapTo: 'auto' }) }; const r = await call(token, 'POST', p + '/shapes', { data: { shape: 'circle' }, style: { fillOpacity: '0.0', borderOpacity: '0.0' }, geometry: { width: 8, height: 8 }, position: { x, y, origin: 'center' } }); return { id: r.id } }
      const cap = h => ({ arrow: 'filled_triangle', dot: 'filled_oval' }[h] || 'none')
      await call(token, 'POST', p + '/connectors', { startItem: await end(e.a, e.x1, e.y1, e.ax, e.ay), endItem: await end(e.b, e.x2, e.y2, e.bx, e.by), shape: { straight: 'straight', elbow: 'elbowed' }[e.k] || 'curved', style: { strokeColor: e.sc, strokeWidth: String(Math.max(1, Math.min(24, e.sw))), strokeStyle: { dash: 'dashed', dot: 'dotted' }[e.sd] || 'normal', startStrokeCap: cap(e.ha), endStrokeCap: cap(e.hb) }, ...(e.text ? { captions: [{ content: esc(e.text).slice(0, 200) }] } : {}) })
    } catch (x) { failed.push('line: ' + x.message) } tick(1)
  }
  return { url: b.viewLink || `https://miro.com/app/board/${b.id}/`, created: mid.size, failed }
}
export { union }
