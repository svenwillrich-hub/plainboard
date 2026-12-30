import http from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { createHmac, randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { brotliCompressSync, gzipSync, constants as Z } from 'node:zlib'
import { WebSocketServer } from 'ws'
import { loadImage } from '@napi-rs/canvas'
import { q, init, getSetting, setSetting, sweepAssets } from './db.mjs'
import { Pipe, pipes } from './pipe.mjs'
import { room, drop, kick, online, saveAll, snapshot, restore, cloneDoc, docOf } from './rooms.mjs'
import { render, measure } from './render.mjs'
import { TEMPLATES, build } from '../shared/templates.mjs'
import { fromSpecs } from '../shared/spec.mjs'
import { uid } from '../shared/model.mjs'
import { NAME } from '../shared/brand.mjs'
import * as miro from './miro.mjs'
import { tools, handle } from './mcp.mjs'

const PORT = +process.env.PORT || 3000, BASE = (process.env.PUBLIC_URL || `http://localhost:${PORT}`).replace(/\/$/, ''), SECURE = BASE.startsWith('https:')
const ADMIN = process.env.ADMIN_PASSWORD || '', MCP_KEY = process.env.MCP_KEY || ''
if (!ADMIN || (SECURE && (ADMIN.length < 12 || MCP_KEY.length < 24))) { console.error('ADMIN_PASSWORD (live: at least 12 characters) and MCP_KEY (live: at least 24) must be set.'); process.exit(1) }
const DIST = fileURLToPath(new URL('../client/dist/', import.meta.url)), SITE = fileURLToPath(new URL('../site/', import.meta.url)), MAX = 40e6
await init()
let SECRET = await getSetting('secret'); if (!SECRET) await setSetting('secret', SECRET = randomBytes(32).toString('hex'))

const mac = s => createHmac('sha256', SECRET).update(s).digest('base64url')
const same = (a, b) => { const x = createHash('sha256').update(String(a)).digest(), y = createHash('sha256').update(String(b)).digest(); return timingSafeEqual(x, y) }
const sign = o => { const p = Buffer.from(JSON.stringify(o)).toString('base64url'); return p + '.' + mac(p) }
const open = t => { const [p, m] = String(t || '').split('.'); if (!p || !m || !same(m, mac(p))) return null; const o = JSON.parse(Buffer.from(p, 'base64url')); return o.exp > Date.now() ? o : null }
const hash = pw => { const s = randomBytes(16).toString('hex'); return s + ':' + scryptSync(pw, s, 32).toString('hex') }
const check = (pw, h) => { const [s, k] = h.split(':'); return same(scryptSync(String(pw || ''), s, 32).toString('hex'), k) }
const DAY = 864e5
const isAdmin = req => { const o = open(/(?:^|;\s*)pb_admin=([^;]+)/.exec(req.headers.cookie || '')?.[1]); return !!o && o.a === mac('admin' + ADMIN) }
const ip = req => (process.env.TRUST_PROXY ? String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() : '') || req.socket.remoteAddress
const tries = new Map(); setInterval(() => tries.clear(), 15 * 60e3).unref()
const limited = (req, k, max) => (tries.get(k + ip(req)) || 0) >= max, fail = (req, k) => tries.set(k + ip(req), (tries.get(k + ip(req)) || 0) + 1)

class E extends Error { constructor(code, msg) { super(msg); this.code = code } }
const read = async (req, max = 2e6) => { const c = []; let n = 0; for await (const b of req) { if ((n += b.length) > max) throw new E(413, 'too_large'); c.push(b) } return Buffer.concat(c) }
const json = async (req, max) => { if (!/json/.test(req.headers['content-type'] || '')) throw new E(415, 'json'); try { return JSON.parse(await read(req, max)) } catch (e) { throw e instanceof E ? e : new E(400, 'json') } }
const key = () => randomBytes(12).toString('base64url')
const row = async id => (await q('select * from boards where id=$1', [id]))[0]
const pub = b => ({ id: b.id, name: b.name, edit_link: `${BASE}/b/${b.edit_key}`, view_link: `${BASE}/b/${b.view_key}`, password: !!b.pw, template: b.template, created: b.created, updated: b.updated, online: online(b.id) })
const cleanName = n => String(n || '').replace(/\s+/g, ' ').trim().slice(0, 120)
const dotsOf = r => { const m = {}; r.doc.getMap('dots').forEach((d, k) => { const id = k.split('|')[0]; (m[id] ||= []).push(d) }); return id => m[id] }

/** Während des verdeckten Schreibens zeigt auch der Server die neuen Notizen nur verdeckt. */
const hiddenOf = r => { const h = r.meta.get('hide'); return e => !!h?.on && e.ht === h.id }

const jobs = new Map()
function job(kind, fn) {
  const id = uid(), j = { id, kind, state: 'running', step: 'read', done: 0, total: 1 }; jobs.set(id, j)
  fn((step, done, total) => Object.assign(j, { step, done, total })).then(r => Object.assign(j, { state: 'done', result: r }), e => { console.error('[job]', e.message); Object.assign(j, { state: 'error', error: e.message }) }).finally(() => setTimeout(() => jobs.delete(id), 3600e3).unref())
  return { job: id }
}
const token = async () => { const t = process.env.MIRO_TOKEN || await getSetting('miro'); if (!t) throw new E(409, 'miro_not_connected'); return t }

function sniff(b) {
  const h = b.subarray(0, 12).toString('latin1')
  if (h.startsWith('\x89PNG')) return 'image/png'; if (h.startsWith('\xff\xd8')) return 'image/jpeg'; if (h.startsWith('GIF8')) return 'image/gif'
  if (h.startsWith('RIFF') && h.slice(8, 12) === 'WEBP') return 'image/webp'; if (h.startsWith('%PDF')) return 'application/pdf'
  if (/^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(b.subarray(0, 2000).toString('utf8'))) return 'image/svg+xml'
}
async function saveAsset(board, buf, name) {
  name = cleanName(name); if (!buf.length) throw new E(400, 'empty')
  let mime = sniff(buf), w = 595, h = 842; const pdf = mime === 'application/pdf'
  if (mime && !pdf) try { const i = await loadImage(buf); w = i.width; h = i.height } catch { mime = null }
  const ext = /\.([a-z0-9]{1,8})$/i.exec(name)?.[1].toLowerCase() || ''
  // Andere Dateien liegen nur zum Herunterladen bereit, Programme und Skripte gar nicht
  if (!mime) { if (/^(exe|msi|bat|cmd|com|scr|pif|ps1|vbs|vbe|js|jse|wsf|wsh|hta|jar|lnk|reg|dll|cpl|msc|sh|apk|app|dmg|iso|html?|xhtml|svg|url)$/.test(ext) || /^MZ/.test(buf.subarray(0, 2).toString('latin1'))) throw new E(415, 'blocked'); mime = 'application/octet-stream' }
  const id = uid(22); await q('insert into assets(id,board,mime,name,data) values($1,$2,$3,$4,$5)', [id, board, mime, name || null, buf]); return { asset: id, w, h, pdf, file: mime === 'application/octet-stream', ext, size: buf.length, name }
}

const api = {
  list: async () => (await q('select id,name,edit_key,view_key,pw,template,created,updated from boards order by updated desc')).map(pub),
  info: async id => { const b = await row(id); return b && pub(b) },
  templates: () => Object.entries(TEMPLATES).map(([key, t]) => ({ key, en: t.en, de: t.de })),
  async create({ name, template, lang = 'en', els }) {
    let doc = null
    if (els) doc = docOf(els)
    else if (template && Object.hasOwn(TEMPLATES, template)) doc = docOf(fromSpecs(build(template, lang), new Map(), measure).els)
    else if (template) { const r = await room(template); if (!r) throw new E(404, 'template'); doc = cloneDoc(r) }
    const id = uid(12); await q('insert into boards(id,name,doc,edit_key,view_key) values($1,$2,$3,$4,$5)', [id, cleanName(name) || 'Board', doc, key(), key()]); return pub(await row(id))
  },
  async update(id, a) {
    if (a.name !== undefined && cleanName(a.name)) { await q('update boards set name=$2 where id=$1', [id, cleanName(a.name)]); (await room(id))?.tell({ name: cleanName(a.name) }) }
    if (typeof a.template === 'boolean') await q('update boards set template=$2 where id=$1', [id, a.template])
    if (a.password !== undefined) { await q('update boards set pw=$2 where id=$1', [id, a.password ? hash(String(a.password).slice(0, 200)) : null]); if (a.password) kick(id) }
    if (a.renew) { await q('update boards set edit_key=$2, view_key=$3 where id=$1', [id, key(), key()]); kick(id) }
    return api.info(id)
  },
  async remove(id) { drop(id); await q('delete from boards where id=$1', [id]); await sweepAssets(id) },
  versions: id => q('select id,at,label from snapshots where board=$1 order by at desc limit 200', [id]),
  dots: dotsOf, hidden: hiddenOf, job: id => jobs.get(id),
  async miroBoards(query) { const j = await miro.call(await token(), 'GET', `/v2/boards?limit=50&sort=last_modified${query ? '&query=' + encodeURIComponent(query) : ''}`); return { boards: (j.data || []).map(b => ({ id: b.id, name: b.name, modified: b.modifiedAt, url: b.viewLink })) } },
  async miroImport(id) { const t = await token(), bid = uid(12); return job('import', async step => { const r = await miro.importBoard(t, id, (b, n) => saveAsset(bid, b, n), step); step('save', 1, 1); const b = await api.create({ name: r.name, els: r.els }); await q('update assets set board=$1 where board=$2', [b.id, bid]); return { board: b, elements: r.els.length, not_supported_by_miro: r.skipped } }) },
  async miroExport(id) { const t = await token(), b = await row(id), r = await room(id); if (!r) throw new E(404, 'board'); return job('export', step => miro.exportBoard(t, b.name, new Map([...r.all()].filter(([, e]) => !hiddenOf(r)(e))), step, dotsOf(r))) }
}
const T = tools(api), thumbs = new Map()

async function route(req, res, url) {
  const p = url.pathname, m = req.method, send = (o, code = 200, h = {}) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store', ...h }); res.end(JSON.stringify(o)) }
  if (p === '/api/health') { await q('select 1'); return send({ ok: true, version: process.env.VERSION || 'local' }) }
  if (p === '/mcp') {
    if (!MCP_KEY || limited(req, 'mcp', 30)) throw new E(401, 'unauthorized')
    if (!same(req.headers.authorization || '', 'Bearer ' + MCP_KEY)) { fail(req, 'mcp'); throw new E(401, 'unauthorized') }
    if (m !== 'POST') { res.writeHead(405, { allow: 'POST' }); return res.end() }
    const b = await json(req, 20e6), r = Array.isArray(b) ? (await Promise.all(b.map(x => handle(T, x)))).filter(Boolean) : await handle(T, b)
    if (!r || (Array.isArray(r) && !r.length)) { res.writeHead(202); return res.end() } return send(r)
  }
  if (p.startsWith('/a/')) {
    const [a] = await q('select mime,data,name from assets where id=$1', [p.slice(3)]); if (!a) throw new E(404, 'not_found')
    res.writeHead(200, { 'content-type': a.mime, ...(a.mime === 'application/octet-stream' || url.searchParams.has('dl') ? { 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(a.name || 'datei').replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16))}` } : {}), 'cache-control': 'private, max-age=31536000, immutable', 'content-security-policy': a.mime === 'application/pdf' ? "frame-ancestors 'self'" : "default-src 'none'; style-src 'unsafe-inline'; sandbox" }); return res.end(a.data)
  }
  if (p === '/site/photo.webp') { const b = await readFile(SITE + 'photo.webp').catch(() => { throw new E(404, 'not_found') }); res.writeHead(200, { 'content-type': 'image/webp', 'cache-control': 'public, max-age=3600' }); return res.end(b) }
  if (!p.startsWith('/api/')) return page(req, res, p)
  // Schreibende Aufrufe nur von der eigenen Seite
  if (m !== 'GET' && req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) throw new E(403, 'origin')
  if (p === '/api/site') { // Texte des Betreibers aus dem Ordner site/, notfalls in der anderen Sprache
    const l = url.searchParams.get('lang') === 'de' ? ['de', 'en'] : ['en', 'de'], text = async k => { for (const x of l) try { return await readFile(SITE + `${k}.${x}.md`, 'utf8') } catch { } }
    return send({ about: await text('about'), privacy: await text('privacy'), photo: await stat(SITE + 'photo.webp').then(() => true, () => false) })
  }
  if (p === '/api/login' && m === 'POST') {
    if (limited(req, 'login', 10)) throw new E(429, 'too_many')
    if (!same((await json(req)).password || '', ADMIN)) { fail(req, 'login'); throw new E(401, 'password') }
    return send({ ok: true }, 200, { 'set-cookie': `pb_admin=${sign({ a: mac('admin' + ADMIN), exp: Date.now() + 90 * DAY })}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${90 * 86400}${SECURE ? '; Secure' : ''}` })
  }
  if (p === '/api/logout' && m === 'POST') return send({ ok: true }, 200, { 'set-cookie': 'pb_admin=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0' })
  if (p === '/api/me') return send({ admin: isAdmin(req) })
  if (p === '/api/join' && m === 'POST') {
    const a = await json(req), admin = isAdmin(req); let b
    if (a.board && admin) b = await row(String(a.board)); else if (a.key) [b] = await q('select * from boards where edit_key=$1 or view_key=$1', [String(a.key)])
    if (!b) throw new E(404, 'not_found')
    const role = admin ? 'admin' : a.key === b.edit_key ? 'edit' : 'view'
    if (b.pw && !admin) {
      if (limited(req, 'pw' + b.id, 15)) throw new E(429, 'too_many')
      const old = open(a.ticket); if (!(old && old.b === b.id && old.pw === mac(b.pw)) && (!a.password || !check(a.password, b.pw))) { if (a.password) fail(req, 'pw' + b.id); return send({ need: 'password', name: b.name, wrong: !!a.password }) }
    }
    return send({ ticket: sign({ b: b.id, r: role, k: role === 'admin' ? 0 : mac(a.key), pw: b.pw ? mac(b.pw) : 0, exp: Date.now() + 30 * DAY }), id: b.id, name: b.name, role })
  }
  if (p === '/api/live' && m === 'POST') {
    const t = await ticket(req.headers['x-ticket']), r = t && await room(t.b); if (!r) throw new E(403, 'forbidden'); if (pipes.size >= 1000) throw new E(503, 'busy')
    const c = new Pipe(); r.join(c, t.r); return send({ id: c.id })
  }
  if (p.startsWith('/api/live/')) {
    const c = pipes.get(p.slice(10)); if (!c) throw new E(410, 'gone')
    if (m === 'DELETE') { c.close(); return send({ ok: true }) }
    if (m === 'POST') { if (c.readyState !== 1) throw new E(410, 'gone'); const b = await read(req, 16e6); try { c.push(b) } catch { throw new E(400, 'frame') } return send({ ok: true }) }
    const b = await c.pull(res); res.writeHead(200, { 'content-type': 'application/octet-stream', 'cache-control': 'no-store', ...(c.readyState !== 1 ? { 'x-closed': c.code } : {}) }); return res.end(b)
  }
  if (p === '/api/asset' && m === 'POST') {
    const t = await ticket(req.headers['x-ticket']); if (!t || t.r === 'view') throw new E(403, 'forbidden'); if (t.r !== 'admin') { if (limited(req, 'up' + t.b, 200)) throw new E(429, 'too_many'); fail(req, 'up' + t.b) }
    return send(await saveAsset(t.b, await read(req, MAX), decodeURIComponent(req.headers['x-name'] || '')))
  }
  if (!isAdmin(req)) throw new E(401, 'login')
  if (p === '/api/boards' && m === 'GET') return send({ boards: await api.list(), templates: api.templates() })
  if (p === '/api/boards' && m === 'POST') return send(await api.create(await json(req)))
  if (p === '/api/mcp-info') return send({ url: BASE + '/mcp', key: MCP_KEY })
  if (p === '/api/miro' && m === 'GET') return send({ connected: !!(process.env.MIRO_TOKEN || await getSetting('miro')) })
  if (p === '/api/miro' && m === 'PUT') { const t = String((await json(req)).token || '').trim(); if (t) await miro.call(t, 'GET', '/v2/boards?limit=1', null, 1); await setSetting('miro', t || null); return send({ connected: !!t }) }
  if (p === '/api/miro/boards') return send(await api.miroBoards(url.searchParams.get('q')))
  if (p === '/api/miro/import' && m === 'POST') return send(await api.miroImport((await json(req)).id))
  if (p.startsWith('/api/jobs/')) { const j = jobs.get(p.slice(10)); if (!j) throw new E(404, 'not_found'); return send(j) }
  const [, , , id, what, sub] = p.split('/')
  if (p.startsWith('/api/boards/') && await row(id)) {
    if (!what && m === 'GET') return send(await api.info(id))
    if (!what && m === 'PATCH') return send(await api.update(id, await json(req)))
    if (!what && m === 'DELETE') { await api.remove(id); return send({ ok: true }) }
    if (what === 'duplicate' && m === 'POST') return send(await api.create({ name: (await json(req)).name, template: id }))
    if (what === 'miro' && m === 'POST') return send(await api.miroExport(id))
    if (what === 'els' && m === 'GET') { const r = await room(id); return send({ els: [...r.all().values()] }) }
    if (what === 'thumb') {
      const tag = `"${(await row(id)).updated.getTime()}"`; if (req.headers['if-none-match'] === tag) { res.writeHead(304); return res.end() }
      let t = thumbs.get(id); if (t?.tag !== tag) { const r = await room(id); t = { tag, img: await render(r.all(), { maxW: 560, maxH: 340, mime: 'image/jpeg', titles: false, dots: dotsOf(r), hidden: hiddenOf(r) }) }; if (thumbs.size > 300) thumbs.clear(); thumbs.set(id, t) }
      res.writeHead(200, { 'content-type': 'image/jpeg', etag: tag, 'cache-control': 'private, no-cache' }); return res.end(t.img)
    }
    if (what === 'versions' && m === 'GET') return send({ versions: await api.versions(id) })
    if (what === 'versions' && m === 'POST' && !sub) return send({ id: await snapshot(id, cleanName((await json(req)).label) || 'Version') })
    if (what === 'versions' && m === 'POST' && /^\d+$/.test(sub)) { if (!await restore(id, sub)) throw new E(404, 'not_found'); return send({ ok: true }) }
  }
  throw new E(404, 'not_found')
}
async function ticket(t) {
  let o = null; try { o = open(t) } catch { } if (!o) return null
  const b = await row(o.b); if (!b) return null
  if (o.r === 'admin') return o
  return o.k === mac(o.r === 'edit' ? b.edit_key : b.view_key) && (!b.pw || o.pw === mac(b.pw)) ? o : null
}
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json' }
const packed = new Map() // komprimierte Fassungen der gebauten Dateien, einmal je Datei berechnet
function pack(f, body, accept) {
  const enc = !/\.(html|js|mjs|css|svg)$/.test(f) ? null : /\bbr\b/.test(accept) ? 'br' : /\bgzip\b/.test(accept) ? 'gzip' : null; if (!enc) return [body]
  const k = enc + f; if (!packed.has(k)) packed.set(k, enc === 'br' ? brotliCompressSync(body, { params: { [Z.BROTLI_PARAM_QUALITY]: 6 } }) : gzipSync(body)); return [packed.get(k), enc]
}
async function page(req, res, p) {
  let f = normalize(join(DIST, decodeURIComponent(p))), body; const asset = p.startsWith('/assets/')
  if (!f.startsWith(DIST)) throw new E(404, 'not_found')
  try { if (p === '/' || !extname(p)) throw 0; body = await readFile(f) } catch { if (asset || extname(p)) throw new E(404, 'not_found'); f = join(DIST, 'index.html'); body = await readFile(f) }
  const [out, enc] = pack(f, body, req.headers['accept-encoding'] || '')
  res.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream', 'cache-control': asset ? 'public, max-age=31536000, immutable' : 'no-cache', vary: 'accept-encoding', ...(enc ? { 'content-encoding': enc } : {}) }); res.end(out)
}
const server = http.createServer(async (req, res) => {
  res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('referrer-policy', 'no-referrer'); res.setHeader('x-robots-tag', 'noindex'); res.setHeader('x-frame-options', 'SAMEORIGIN')
  res.setHeader('content-security-policy', "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ws: wss: blob: data:; worker-src 'self' blob:; object-src 'none'; base-uri 'none'")
  try { await route(req, res, new URL(req.url, 'http://x')) } catch (e) {
    const code = e instanceof E ? e.code : e.status ? 502 : 500; if (code === 500) console.error(e)
    if (!res.headersSent) res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: code === 500 ? 'server' : e.message }))
  }
})
const wss = new WebSocketServer({ noServer: true, maxPayload: 16e6 })
server.on('upgrade', async (req, sock, head) => {
  sock.on('error', () => { })
  try {
    const u = new URL(req.url, 'http://x'), t = await ticket(u.searchParams.get('t'))
    if (u.pathname !== '/ws' || (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host)) return sock.destroy()
    const r = t && await room(t.b)
    wss.handleUpgrade(req, sock, head, ws => { if (!r) return ws.close(t ? 4004 : 4003); ws.alive = true; ws.on('pong', () => { ws.alive = true }); ws.on('error', () => { }); r.join(ws, t.r) })
  } catch (e) { console.error('[upgrade]', e.message); sock.destroy() }
})
setInterval(() => { for (const ws of wss.clients) { if (!ws.alive) ws.terminate(); else { ws.alive = false; ws.ping() } } }, 25e3).unref()
server.listen(PORT, () => console.log(`${NAME}: ${BASE}`))
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, async () => { await saveAll(); process.exit(0) })
