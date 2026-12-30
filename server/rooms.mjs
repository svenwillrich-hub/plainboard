// Ein Raum je offenem Board: hält das Yjs-Dokument, verteilt Änderungen, speichert.
import * as Y from 'yjs'
import * as sync from 'y-protocols/sync'
import * as aw from 'y-protocols/awareness'
import * as enc from 'lib0/encoding'
import * as dec from 'lib0/decoding'
import { q } from './db.mjs'
import { newEl, setY } from '../shared/ytext.mjs'
const rooms = new Map(), loading = new Map()
const SNAP_MS = 10 * 60e3

class Room {
  constructor(id, buf) {
    this.id = id; this.doc = new Y.Doc(); this.conns = new Map(); this.lastSnap = 0
    if (buf?.length) Y.applyUpdate(this.doc, buf)
    this.els = this.doc.getMap('els'); this.meta = this.doc.getMap('meta')
    this.aw = new aw.Awareness(this.doc); this.aw.setLocalState(null)
    this.doc.on('update', (u, origin) => {
      const e = enc.createEncoder(); enc.writeVarUint(e, 0); sync.writeUpdate(e, u); this.cast(enc.toUint8Array(e), origin)
      this.touch()
    })
    this.aw.on('update', ({ added, updated, removed }, origin) => {
      const ids = added.concat(updated, removed), c = this.conns.get(origin)
      if (c) { added.forEach(i => c.ids.add(i)); removed.forEach(i => c.ids.delete(i)) }
      const e = enc.createEncoder(); enc.writeVarUint(e, 1); enc.writeVarUint8Array(e, aw.encodeAwarenessUpdate(this.aw, ids)); this.cast(enc.toUint8Array(e), origin)
    })
  }
  cast(m, except) { for (const ws of this.conns.keys()) if (ws !== except && ws.readyState === 1) ws.send(m) }
  tell(o) { const e = enc.createEncoder(); enc.writeVarUint(e, 2); enc.writeVarString(e, JSON.stringify(o)); this.cast(enc.toUint8Array(e)) }
  touch() { this.dirty = true; clearTimeout(this.t); if (!this.first) this.first = Date.now(); this.t = setTimeout(() => this.save(), Date.now() - this.first > 5000 ? 0 : 800) }
  save() { return this.saving = (this.saving || Promise.resolve()).then(() => this._save()) }
  async _save() {
    if (!this.dirty || this.gone) return
    clearTimeout(this.t); this.dirty = false; this.first = 0
    try {
      const doc = Buffer.from(Y.encodeStateAsUpdate(this.doc))
      await q('update boards set doc=$2, updated=now() where id=$1', [this.id, doc])
      if (Date.now() - this.lastSnap > SNAP_MS) {
        this.lastSnap = Date.now()
        await q('insert into snapshots(board,doc) values($1,$2)', [this.id, doc])
        await q('delete from snapshots where board=$1 and label is null and id not in (select id from snapshots where board=$1 and label is null order by at desc limit 100)', [this.id])
      }
    } catch (e) { console.error('[save]', this.id, e.message); this.dirty = true; if (!this.gone) this.t = setTimeout(() => this.save(), 3000) }
  }
  all() { const m = new Map(); this.els.forEach((v, k) => m.set(k, { ...v.toJSON(), id: k })); return m }
  put(list) { this.doc.transact(() => { for (const { id, ...p } of list) this.els.set(id, newEl(p)) }, 'server') }
  patch(id, p) { const m = this.els.get(id); if (m) for (const k in p) setY(m, k, p[k]) }
  join(ws, role) {
    this.conns.set(ws, { role, ids: new Set() }); clearTimeout(this.bye); ws.binaryType = 'nodebuffer'
    ws.on('message', d => { try { this.msg(ws, role, new Uint8Array(d)) } catch (e) { console.error('[ws]', e.message); ws.close(1003) } })
    ws.on('close', () => {
      const c = this.conns.get(ws); this.conns.delete(ws)
      aw.removeAwarenessStates(this.aw, [...c.ids], null)
      if (!this.conns.size) this.idle()
    })
    const hello = enc.createEncoder(); enc.writeVarUint(hello, 2); enc.writeVarString(hello, JSON.stringify({ now: Date.now(), role })); ws.send(enc.toUint8Array(hello))
    const e = enc.createEncoder(); enc.writeVarUint(e, 0); sync.writeSyncStep1(e, this.doc); ws.send(enc.toUint8Array(e))
    if (this.aw.states.size) { const a = enc.createEncoder(); enc.writeVarUint(a, 1); enc.writeVarUint8Array(a, aw.encodeAwarenessUpdate(this.aw, [...this.aw.states.keys()])); ws.send(enc.toUint8Array(a)) }
  }
  msg(ws, role, data) {
    const d = dec.createDecoder(data), kind = dec.readVarUint(d)
    if (kind === 0) {
      const e = enc.createEncoder(); enc.writeVarUint(e, 0)
      if (role === 'view') { if (dec.readVarUint(d) !== sync.messageYjsSyncStep1) return; sync.readSyncStep1(d, e, this.doc) } // Nur ansehen: Änderungen werden verworfen
      else sync.readSyncMessage(d, e, this.doc, ws)
      if (enc.length(e) > 1) ws.send(enc.toUint8Array(e))
    } else if (kind === 1) aw.applyAwarenessUpdate(this.aw, dec.readVarUint8Array(d), ws)
  }
  idle() { clearTimeout(this.bye); this.bye = setTimeout(async () => { await this.save(); if (!this.conns.size && !this.dirty) { rooms.delete(this.id); this.aw.destroy(); this.doc.destroy() } }, 60e3) }
}
export async function room(id) {
  if (rooms.has(id)) { const r = rooms.get(id); if (!r.conns.size) r.idle(); return r }
  if (!loading.has(id)) loading.set(id, (async () => {
    const [b] = await q('select doc from boards where id=$1', [id])
    if (!b) return null
    const r = new Room(id, b.doc); rooms.set(id, r); r.idle(); return r
  })().finally(() => loading.delete(id)))
  return loading.get(id)
}
export function drop(id) { const r = rooms.get(id); if (!r) return; r.gone = true; clearTimeout(r.t); clearTimeout(r.bye); rooms.delete(id); for (const ws of r.conns.keys()) ws.close(4004) }
/** Trennt Gäste, z. B. nach neuem Link oder Passwort. */
export function kick(id) { const r = rooms.get(id); if (r) for (const [ws, c] of r.conns) if (c.role !== 'admin') ws.close(4003) }
export const online = id => rooms.get(id)?.conns.size || 0
export const saveAll = () => Promise.all([...rooms.values()].map(r => r.save()))
export async function snapshot(id, label) { const r = await room(id); if (!r) return; await r.save(); return (await q('insert into snapshots(board,label,doc) values($1,$2,$3) returning id', [id, label, Buffer.from(Y.encodeStateAsUpdate(r.doc))]))[0].id }
export async function restore(id, sid) {
  const [s] = await q('select doc from snapshots where id=$1 and board=$2', [sid, id]); if (!s) return false
  await snapshot(id, 'auto:restore')
  const r = await room(id), old = new Y.Doc(); Y.applyUpdate(old, s.doc)
  const list = []; old.getMap('els').forEach((v, k) => list.push({ ...v.toJSON(), id: k })); const keep = new Set(list.map(e => e.id))
  r.doc.transact(() => { for (const k of [...r.els.keys()]) if (!keep.has(k)) r.els.delete(k); r.put(list) }, 'server')
  return true
}
/** Kopie nur der Elemente, ohne Abstimmungen und Timer. */
export function cloneDoc(r) { const d = new Y.Doc(), m = d.getMap('els'); d.transact(() => r.els.forEach((v, k) => m.set(k, v.clone()))); return Buffer.from(Y.encodeStateAsUpdate(d)) }
export function docOf(els) { const d = new Y.Doc(), m = d.getMap('els'); d.transact(() => { for (const { id, ...p } of els) m.set(id, newEl(p)) }); return Buffer.from(Y.encodeStateAsUpdate(d)) }
