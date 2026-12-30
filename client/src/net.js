import * as Y from 'yjs'
import * as sync from 'y-protocols/sync'
import * as aw from 'y-protocols/awareness'
import * as enc from 'lib0/encoding'
import * as dec from 'lib0/decoding'

export async function api(path, method = 'GET', body, headers = {}) {
  const raw = body instanceof Blob
  const r = await fetch('/api' + path, { method, headers: { ...(body && !raw ? { 'content-type': 'application/json' } : {}), ...headers }, body: raw ? body : body && JSON.stringify(body) })
  const j = await r.json().catch(() => ({ error: 'server' }))
  if (!r.ok) throw Object.assign(new Error(j.error || 'server'), { status: r.status })
  return j
}
export class Net {
  constructor(getTicket) {
    this.doc = new Y.Doc(); this.aw = new aw.Awareness(this.doc); this.getTicket = getTicket; this.offset = 0; this.status = 'connecting'; this.wait = 500; this.on = {}
    this.doc.on('update', (u, o) => { if (o !== this) this.send(0, e => sync.writeUpdate(e, u)) })
    this.aw.on('update', ({ added, updated, removed }, o) => { if (o === 'local') this.send(1, e => enc.writeVarUint8Array(e, aw.encodeAwarenessUpdate(this.aw, added.concat(updated, removed)))) })
    this.unload = () => aw.removeAwarenessStates(this.aw, [this.doc.clientID], 'local'); addEventListener('pagehide', this.unload)
    this.online = () => { this.wait = 0; if (this.status !== 'online') { clearTimeout(this.t); this.connect() } }; addEventListener('online', this.online)
    this.connect()
  }
  send(k, f) { if (this.ws?.readyState !== 1) return; const e = enc.createEncoder(); enc.writeVarUint(e, k); f(e); this.ws.send(enc.toUint8Array(e)) }
  set(s, why) { if (this.dead) return; this.status = s; this.on.status?.(s, why) }
  async connect() {
    if (this.dead || this.busy) return; this.busy = true
    let t; try { t = await this.getTicket() } catch (e) { this.busy = false; if (e.fatal) return this.set('closed', e.fatal); return this.retry() }
    if (this.dead) return
    const ws = this.ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?t=${encodeURIComponent(t)}`); ws.binaryType = 'arraybuffer'; this.busy = false
    ws.onopen = () => { this.wait = 500; this.send(0, e => sync.writeSyncStep1(e, this.doc)); const s = this.aw.getLocalState(); if (s) this.aw.setLocalState({ ...s }) }
    ws.onmessage = ({ data }) => {
      const d = dec.createDecoder(new Uint8Array(data)), k = dec.readVarUint(d)
      if (k === 0) { const e = enc.createEncoder(); enc.writeVarUint(e, 0); const type = sync.readSyncMessage(d, e, this.doc, this); if (enc.length(e) > 1) ws.send(enc.toUint8Array(e)); if (type === 1) { this.synced = true; this.set('online') } }
      else if (k === 1) aw.applyAwarenessUpdate(this.aw, dec.readVarUint8Array(d), this)
      else { const m = JSON.parse(dec.readVarString(d)); if (m.now) this.offset = m.now - Date.now(); this.on.tell?.(m) }
    }
    ws.onclose = ev => { if (this.ws !== ws) return; const ids = [...this.aw.states.keys()].filter(i => i !== this.doc.clientID); aw.removeAwarenessStates(this.aw, ids, this); if (ev.code === 4004) return this.set('closed', 'gone'); this.set('offline'); this.retry() }
  }
  retry() { if (this.dead) return; this.t = setTimeout(() => this.connect(), this.wait); this.wait = Math.min(8000, (this.wait || 250) * 1.7) }
  now() { return Date.now() + this.offset }
  destroy() { this.unload(); this.dead = true; clearTimeout(this.t); removeEventListener('pagehide', this.unload); removeEventListener('online', this.online); this.ws?.close(); this.aw.destroy(); this.doc.destroy() }
}
