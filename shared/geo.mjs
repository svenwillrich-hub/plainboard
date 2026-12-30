export const rot = (x, y, cx, cy, deg) => {
  if (!deg) return [x, y]
  const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), dx = x - cx, dy = y - cy
  return [cx + dx * c - dy * s, cy + dx * s + dy * c]
}
const center = e => [e.x + e.w / 2, e.y + e.h / 2]
function anchor(e, ax, ay, other) {
  const [cx, cy] = center(e)
  let nx = 0, ny = 0
  if (ax == null) {
    let [ox, oy] = rot(other[0], other[1], cx, cy, -(e.r || 0))
    const dx = (ox - cx) / (e.w / 2 || 1), dy = (oy - cy) / (e.h / 2 || 1)
    if (Math.abs(dx) >= Math.abs(dy)) { ax = dx > 0 ? 1 : 0; ay = .5; nx = dx > 0 ? 1 : -1 } else { ax = .5; ay = dy > 0 ? 1 : 0; ny = dy > 0 ? 1 : -1 }
  } else {
    const d = [[ax, -1, 0], [1 - ax, 1, 0], [ay, 0, -1], [1 - ay, 0, 1]].sort((a, b) => a[0] - b[0])[0]
    if (d[0] < .25) { nx = d[1]; ny = d[2] }
  }
  const [x, y] = rot(e.x + e.w * ax, e.y + e.h * ay, cx, cy, e.r)
  const [mx, my] = rot(nx, ny, 0, 0, e.r)
  return { x, y, nx: Math.round(mx), ny: Math.round(my) }
}
export function lineEnds(l, get) {
  const A = l.a && get(l.a), B = l.b && get(l.b)
  const pa = A && A.type !== 'line' ? center(A) : [l.x1, l.y1], pb = B && B.type !== 'line' ? center(B) : [l.x2, l.y2]
  const a = A && A.type !== 'line' ? anchor(A, l.ax, l.ay, pb) : { x: l.x1, y: l.y1, nx: 0, ny: 0 }
  const b = B && B.type !== 'line' ? anchor(B, l.bx, l.by, pa) : { x: l.x2, y: l.y2, nx: 0, ny: 0 }
  const dx = b.x - a.x, dy = b.y - a.y, hor = Math.abs(dx) >= Math.abs(dy)
  if (!a.nx && !a.ny) hor ? a.nx = Math.sign(dx) || 1 : a.ny = Math.sign(dy) || 1
  if (!b.nx && !b.ny) hor ? b.nx = -Math.sign(dx) || -1 : b.ny = -Math.sign(dy) || -1
  return { a, b }
}
/** Verlauf als Punktliste, dazu bei Kurven die beiden Kontrollpunkte. */
export function linePath(l, get) {
  const { a, b } = lineEnds(l, get)
  if (l.k === 'straight') return { pts: [[a.x, a.y], [b.x, b.y]] }
  if (l.k === 'elbow') {
    const d = 24, p = [a.x + a.nx * d, a.y + a.ny * d], q = [b.x + b.nx * d, b.y + b.ny * d]
    let m
    if (a.nx && b.nx) m = (q[0] - p[0]) * a.nx > 0 && a.nx !== b.nx ? [[(p[0] + q[0]) / 2, p[1]], [(p[0] + q[0]) / 2, q[1]]] : [p, [p[0], (p[1] + q[1]) / 2], [q[0], (p[1] + q[1]) / 2], q]
    else if (a.ny && b.ny) m = (q[1] - p[1]) * a.ny > 0 && a.ny !== b.ny ? [[p[0], (p[1] + q[1]) / 2], [q[0], (p[1] + q[1]) / 2]] : [p, [(p[0] + q[0]) / 2, p[1]], [(p[0] + q[0]) / 2, q[1]], q]
    else m = [p, a.nx ? [q[0], p[1]] : [p[0], q[1]], q]
    return { pts: [[a.x, a.y], ...m, [b.x, b.y]] }
  }
  const d = Math.max(30, Math.hypot(b.x - a.x, b.y - a.y) * .4)
  const c1 = [a.x + a.nx * d, a.y + a.ny * d], c2 = [b.x + b.nx * d, b.y + b.ny * d], pts = []
  for (let i = 0; i <= 24; i++) {
    const t = i / 24, u = 1 - t, k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]
    pts.push([k[0] * a.x + k[1] * c1[0] + k[2] * c2[0] + k[3] * b.x, k[0] * a.y + k[1] * c1[1] + k[2] * c2[1] + k[3] * b.y])
  }
  return { pts, c1, c2 }
}
export function midOf(pts) {
  let L = 0; const s = []
  for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); s.push(d); L += d }
  let r = L / 2
  for (let i = 0; i < s.length; i++) { if (r <= s[i]) { const t = s[i] ? r / s[i] : 0; return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t] } r -= s[i] }
  return pts[pts.length - 1]
}
export function boxOfPts(pts, m = 0) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const [x, y] of pts) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y }
  return { x: x0 - m, y: y0 - m, w: x1 - x0 + 2 * m, h: y1 - y0 + 2 * m }
}
export function bbox(e, get) {
  if (e.type === 'line') return boxOfPts(linePath(e, get).pts, e.sw)
  if (!e.r) return { x: e.x, y: e.y, w: e.w, h: e.h }
  const c = center(e)
  return boxOfPts([[e.x, e.y], [e.x + e.w, e.y], [e.x + e.w, e.y + e.h], [e.x, e.y + e.h]].map(p => rot(p[0], p[1], c[0], c[1], e.r)))
}
export function union(bs) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const b of bs) { x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h) }
  return bs.length ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null
}
export const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
export const inside = (a, b) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h
export function distPts(pts, x, y) {
  let m = Infinity
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i], dx = bx - ax, dy = by - ay
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
    m = Math.min(m, Math.hypot(x - ax - t * dx, y - ay - t * dy))
  }
  return pts.length === 1 ? Math.hypot(x - pts[0][0], y - pts[0][1]) : m
}
export function penPts(e) {
  const o = [], p = e.pts || []
  for (let i = 0; i + 1 < p.length; i += 2) o.push([e.x + p[i] * e.w, e.y + p[i + 1] * e.h])
  return o
}
export function hit(e, x, y, tol, get) {
  if (e.type === 'line') return distPts(linePath(e, get).pts, x, y) <= tol + e.sw / 2
  const [px, py] = rot(x, y, e.x + e.w / 2, e.y + e.h / 2, -(e.r || 0))
  if (e.type === 'pen') return distPts(penPts(e), px, py) <= tol + e.sw / 2
  if (px < e.x || py < e.y || px > e.x + e.w || py > e.y + e.h) return false
  if (e.type === 'shape') {
    const u = (px - e.x) / e.w * 2 - 1, v = (py - e.y) / e.h * 2 - 1
    if (e.k === 'circle') return u * u + v * v <= 1
    if (e.k === 'diamond') return Math.abs(u) + Math.abs(v) <= 1
    if (e.k === 'triangle') return Math.abs(u) <= (v + 1) / 2
  }
  return true
}
