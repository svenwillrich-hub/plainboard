// Text liegt als Y.Text im Dokument: Zwei Leute können gleichzeitig in derselben Notiz schreiben, ohne sich zu überschreiben.
import * as Y from 'yjs'
/** Kleinster Unterschied zweier Texte: ab Stelle i werden del Zeichen durch ins ersetzt. */
export function diff(a, b) {
  let i = 0, n = Math.min(a.length, b.length); while (i < n && a[i] === b[i]) i++
  let e = 0; while (e < n - i && a[a.length - 1 - e] === b[b.length - 1 - e]) e++
  // Emojis bestehen aus zwei Einheiten: nie dazwischen schneiden
  if (i > 0 && /[\uD800-\uDBFF]/.test(a[i - 1] || b[i - 1])) i--
  if (e > 0 && /[\uDC00-\uDFFF]/.test(a[a.length - e] || '')) e--
  return { i, del: a.length - i - e, ins: b.slice(i, b.length - e) }
}
const rich = k => k === 'text' || k.startsWith('c_') // c_ = Tabellenzelle
export const toY = (k, v) => (rich(k) ? new Y.Text(String(v ?? '')) : v)
export function setY(m, k, v) {
  const c = m.get(k)
  if (c instanceof Y.Text && v == null) { m.delete(k); return }
  if (rich(k) && c instanceof Y.Text) { const { i, del, ins } = diff(c.toString(), String(v ?? '')); if (del) c.delete(i, del); if (ins) c.insert(i, ins); return }
  if (v === undefined || v === null) { if (c !== undefined) m.delete(k) } else if (c !== v) m.set(k, toY(k, v))
}
export function newEl(p) { const m = new Y.Map(); for (const k in p) if (p[k] !== undefined && p[k] !== null) m.set(k, toY(k, p[k])); return m }
