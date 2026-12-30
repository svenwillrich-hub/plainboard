// Ersatzweg für Netze, die WebSockets sperren: Der Browser fragt laufend nach (Long Polling).
// Eine Pipe verhält sich für den Raum wie ein WebSocket. Geht unterwegs etwas verloren, verbindet
// sich der Browser neu und gleicht alles ab; deshalb gibt es hier keine Bestätigungen.
import { randomBytes } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { packFrames, readFrames } from '../shared/frames.mjs'

export const pipes = new Map()
const WAIT = 20e3, IDLE = 45e3, MAX = 60e6
export class Pipe extends EventEmitter {
  constructor() { super(); this.id = randomBytes(18).toString('base64url'); this.readyState = 1; this.out = []; this.size = 0; this.seen = Date.now(); pipes.set(this.id, this) }
  send(b) { if (this.readyState !== 1) return; b = Buffer.from(b); this.out.push(b); this.size += b.length; if (this.size > MAX) return this.close(1009); this.wake?.() }
  close(code = 1000) { if (this.readyState !== 1) return; this.readyState = 3; this.code = code; this.wake?.(); this.emit('close'); setTimeout(() => pipes.delete(this.id), 5e3).unref() }
  push(buf) { this.seen = Date.now(); for (const f of readFrames(buf)) this.emit('message', f) }
  /** Wartet kurz auf Neues und liefert alles Angesammelte. */
  async pull(req) {
    this.seen = Date.now(); this.wake?.()
    if (!this.out.length && this.readyState === 1) await new Promise(ok => { const t = setTimeout(ok, WAIT), fin = () => { clearTimeout(t); ok() }; this.wake = fin; req.once('close', fin) })
    this.wake = null; this.seen = Date.now(); const l = this.out; this.out = []; this.size = 0; return packFrames(l)
  }
}
setInterval(() => { for (const p of pipes.values()) if (Date.now() - p.seen > IDLE) p.close(1001) }, 10e3).unref()
