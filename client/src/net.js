import * as Y from 'yjs'
import * as sync from 'y-protocols/sync'
import * as aw from 'y-protocols/awareness'
import * as enc from 'lib0/encoding'
import * as dec from 'lib0/decoding'
import { packFrames, readFrames } from '../../shared/frames.mjs'

export async function api(path, method = 'GET', body, headers = {}) {
  const raw = body instanceof Blob
  const r = await fetch('/api' + path, { method, headers: { ...(body && !raw ? { 'content-type': 'application/json' } : {}), ...headers }, body: raw ? body : body && JSON.stringify(body) })
  const j = await r.json().catch(() => ({ error: 'server' }))
  if (!r.ok) throw Object.assign(new Error(j.error || 'server'), { status: r.status })
  return j
}
/** Verhält sich wie ein WebSocket, nutzt aber normale Anfragen: für Netze, die WebSockets sperren. */
class Poll {
  readyState = 0; out = []
  constructor(ticket) { this.start(ticket) }
  async start(ticket) {
    try {
      this.url = '/api/live/' + (await api('/live', 'POST', undefined, { 'x-ticket': ticket })).id; if (this.readyState) return this.bye(); this.readyState = 1; this.onopen?.()
      while (this.readyState === 1) {
        const r = await fetch(this.url, { cache: 'no-store' }); if (!r.ok) throw 0
        for (const f of readFrames(new Uint8Array(await r.arrayBuffer()))) if (this.readyState === 1) this.onmessage?.({ data: f.slice().buffer })
        if (r.headers.has('x-closed')) return this.end(+r.headers.get('x-closed'))
      }
    } catch { this.end(1006) }
  }
  send(b) { this.out.push(b); if (!this.busy) { this.busy = true; setTimeout(() => this.flush(), 40) } }
  async flush() {
    try { while (this.out.length && this.readyState === 1) { const b = packFrames(this.out); this.out = []; const r = await fetch(this.url, { method: 'POST', body: b }); if (!r.ok) throw 0 } } catch { this.end(1006) }
    this.busy = false; if (this.out.length && this.readyState === 1) this.send(this.out.pop())
  }
  end(code) { if (this.readyState === 3) return; this.readyState = 3; this.onclose?.({ code }) }
  bye() { if (this.url) fetch(this.url, { method: 'DELETE', keepalive: true }).catch(() => { }) }
  close() { this.bye(); this.end(1000) }
}
export class Net {
  constructor(getTicket) {
    this.doc = new Y.Doc(); this.aw = new aw.Awareness(this.doc); this.getTicket = getTicket; this.offset = 0; this.status = 'connecting'; this.wait = 500; this.on = {}
    this.doc.on('update', (u, o) => { if (o !== this) this.send(0, e => sync.writeUpdate(e, u)) })
    this.aw.on('update', ({ added, updated, removed }, o) => { if (o === 'local') this.send(1, e => enc.writeVarUint8Array(e, aw.encodeAwarenessUpdate(this.aw, added.concat(updated, removed)))) })
    this.unload = () => aw.removeAwarenessStates(this.aw, [this.doc.clientID], 'local'); this.hide = () => { this.unload(); this.ws?.bye?.() }; addEventListener('pagehide', this.hide)
    this.online = () => { this.wait = 0; if (this.status !== 'online') { clearTimeout(this.t); this.connect() } }; addEventListener('online', this.online)
    this.connect()
  }
  send(k, f) { if (this.ws?.readyState !== 1) return; const e = enc.createEncoder(); enc.writeVarUint(e, k); f(e); this.ws.send(enc.toUint8Array(e)) }
  set(s, why) { if (this.dead) return; this.status = s; this.on.status?.(s, why) }
  async connect() {
    if (this.dead || this.busy) return; this.busy = true
    let t; try { t = await this.getTicket() } catch (e) { this.busy = false; if (e.fatal) return this.set('closed', e.fatal); return this.retry() }
    if (this.dead) return
    const poll = this.poll; let ok = false
    const ws = this.ws = poll ? new Poll(t) : new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?t=${encodeURIComponent(t)}`); ws.binaryType = 'arraybuffer'; this.busy = false
    // Der Server grüßt sofort. Bleibt das aus, lässt das Netz keine WebSockets durch: dann der Ersatzweg.
    const slow = setTimeout(() => { if (!ok && !poll && this.ws === ws) { this.poll = true; this.ws = null; ws.close(); this.connect() } }, 5000)
    ws.onopen = () => { this.wait = 500; this.send(0, e => sync.writeSyncStep1(e, this.doc)); const s = this.aw.getLocalState(); if (s) this.aw.setLocalState({ ...s }) }
    ws.onmessage = ({ data }) => {
      ok = true
      const d = dec.createDecoder(new Uint8Array(data)), k = dec.readVarUint(d)
      if (k === 0) { const e = enc.createEncoder(); enc.writeVarUint(e, 0); const type = sync.readSyncMessage(d, e, this.doc, this); if (enc.length(e) > 1) ws.send(enc.toUint8Array(e)); if (type === 1) { this.synced = true; this.set('online') } }
      else if (k === 1) aw.applyAwarenessUpdate(this.aw, dec.readVarUint8Array(d), this)
      else { const m = JSON.parse(dec.readVarString(d)); if (m.now) this.offset = m.now - Date.now(); this.on.tell?.(m) }
    }
    ws.onclose = ev => { clearTimeout(slow); if (this.ws !== ws) return; this.poll = !poll && !ok; if (this.poll) this.wait = 0; const ids = [...this.aw.states.keys()].filter(i => i !== this.doc.clientID); aw.removeAwarenessStates(this.aw, ids, this); if (ev.code === 4004) return this.set('closed', 'gone'); if (!this.poll) this.set('offline'); this.retry() }
  }
  retry() { if (this.dead) return; this.t = setTimeout(() => this.connect(), this.wait); this.wait = Math.min(8000, (this.wait || 250) * 1.7) }
  now() { return Date.now() + this.offset }
  destroy() { this.unload(); this.dead = true; clearTimeout(this.t); removeEventListener('pagehide', this.hide); removeEventListener('online', this.online); this.ws?.close(); this.aw.destroy(); this.doc.destroy() }
}
