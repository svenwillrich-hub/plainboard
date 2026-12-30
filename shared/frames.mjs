/** Mehrere binäre Nachrichten in einem Paket (Ersatzweg ohne WebSocket): je 4 Byte Länge, dann Inhalt. */
export function packFrames(list) {
  const out = new Uint8Array(list.reduce((n, b) => n + 4 + b.length, 0)), v = new DataView(out.buffer); let i = 0
  for (const b of list) { v.setUint32(i, b.length); out.set(b, i + 4); i += 4 + b.length } return out
}
export function* readFrames(buf) {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength); let i = 0
  while (i < buf.length) { if (i + 4 > buf.length) throw new Error('frame'); const n = v.getUint32(i); if (i + 4 + n > buf.length) throw new Error('frame'); yield buf.subarray(i + 4, i + 4 + n); i += 4 + n }
}
