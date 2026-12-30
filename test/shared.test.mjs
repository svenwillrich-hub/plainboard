import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fromSpecs, toSpec } from '../shared/spec.mjs'
import { fromMiro, toMiro, fromHtml, toHtml, stickyName } from '../server/miro.mjs'
import { build, TEMPLATES } from '../shared/templates.mjs'
import { measure } from '../server/render.mjs'
import { layout, fitSize, textBox, runs } from '../shared/text.mjs'
import { linePath, bbox, inside, hit } from '../shared/geo.mjs'
import { make, sortEls } from '../shared/model.mjs'

test('Schriftschnitte werden auf dem Server unterschieden', () => {
  const w = b => layout(measure, { text: 'Hamburgefonts', b }, 20, 999).w
  assert.ok(w(true) > w(false))
})
test('Text passt immer in die Notiz und bricht keine Wörter, solange es geht', () => {
  for (const text of ['Rechnungsprüfung', 'E-Mails sortieren', 'Ein deutlich längerer Text, der über viele Zeilen läuft und trotzdem ganz lesbar in der Notiz stehen soll.'.repeat(3)]) {
    const e = make('sticky', { text }), fs = fitSize(measure, e), b = textBox(e), l = layout(measure, e, fs, b.w)
    assert.ok(l.h <= b.h + 1); assert.ok(l.w <= b.w + 1); assert.equal(l.broke, false)
  }
})
test('Auszeichnung', () => assert.deepEqual(runs('a **b** [c](https://d.de)', false).map(r => [r.t, !!r.b, r.u]), [['a ', false, undefined], ['b', true, undefined], [' ', false, undefined], ['c', false, 'https://d.de']]))
test('Vorlagen lassen sich in beiden Sprachen bauen, Inhalte liegen im Frame', () => {
  for (const k in TEMPLATES) for (const l of ['en', 'de']) {
    const { els } = fromSpecs(build(k, l), new Map(), measure), m = new Map(els.map(e => [e.id, e])); assert.ok(els.length > 5)
    for (const e of els) if (e.p && e.type !== 'line') assert.ok(inside(bbox(e, i => m.get(i)), { ...m.get(e.p), x: m.get(e.p).x - 1, y: m.get(e.p).y - 1, w: m.get(e.p).w + 2, h: m.get(e.p).h + 2 }), `${k}/${l}: ${e.type} "${e.text}"`)
  }
})
test('MCP-Beschreibung: Bezüge, relative Koordinaten, Fehler', () => {
  const { els, refs } = fromSpecs([{ type: 'frame', ref: 'f', x: 100, y: 100, w: 500, h: 500 }, { type: 'sticky', ref: 's', frame: 'f', x: 10, y: 20 }, { type: 'line', from: 's', to: 'f' }], new Map(), measure)
  const m = new Map(els.map(e => [e.id, e])), s = m.get(refs.s); assert.deepEqual([s.x, s.y, s.p], [110, 120, refs.f]); assert.equal(toSpec(s, m).x, 10)
  assert.throws(() => fromSpecs([{ type: 'sticky', frame: 'x' }], new Map(), measure)); assert.throws(() => fromSpecs([{ type: 'bogus' }], new Map(), measure))
  assert.equal(fromSpecs([{ type: 'shape', url: 'javascript:alert(1)' }], new Map(), measure).els[0].url, undefined)
})
test('Miro-HTML', () => {
  assert.deepEqual(fromHtml('<p><strong>Titel</strong></p>'), { text: 'Titel', b: true })
  assert.equal(fromHtml('⌨️ <b>Neu:</b> Strg&#43;D<br /><br />&#x1f4cb; Text').text, '⌨️ **Neu:** Strg+D\n\n📋 Text')
  assert.deepEqual(fromHtml('<b><a href="https://miro.com/x?a&#61;1">Los</a></b>'), { text: 'Los', b: true, url: 'https://miro.com/x?a=1' })
  assert.equal(toHtml({ text: 'a **b** <c>' }, u => u), 'a <strong>b</strong> &lt;c&gt;')
})
const M = [ // Antwort der Miro-Schnittstelle, nachgebaut
  { id: '10', type: 'frame', data: { title: 'Agenda' }, style: { fillColor: '#ffffff' }, geometry: { width: 2400, height: 1200 }, position: { x: 1200, y: 600, relativeTo: 'canvas_center' } },
  { id: '11', type: 'shape', data: { content: '<b><a href="https://miro.com/app/board/B&#61;/?moveToWidget&#61;13">Los</a></b>', shape: 'round_rectangle' }, style: { fillColor: '#ba81ff', fillOpacity: '1.0', fontFamily: 'caveat', fontSize: '36', borderColor: '#1a1a1a', borderWidth: '2.0', borderOpacity: '0.0', borderStyle: 'dashed', textAlign: 'center', textAlignVertical: 'middle', color: '#190333' }, geometry: { width: 440, height: 120 }, position: { x: 300, y: 200, relativeTo: 'parent_top_left' }, parent: { id: '10' } },
  { id: '12', type: 'widgets_stack', geometry: { width: 336, height: 432 }, position: { x: 632, y: 678, relativeTo: 'parent_top_left' }, parent: { id: '10' } },
  { id: '13', type: 'sticky_note', data: { content: 'Name: …<br />Rolle: …', shape: 'square' }, style: { fillColor: 'light_yellow', textAlign: 'center' }, geometry: { width: 199, height: 228 }, position: { x: 1163.5, y: 696, relativeTo: 'parent_top_left' }, parent: { id: '10' } },
  { id: '14', type: 'sticky_note', data: { content: '' }, style: { fillColor: 'orange' }, geometry: { width: 335, height: 383 }, position: { x: 0, y: 0, relativeTo: 'canvas_center' } },
  { id: '15', type: 'emoji', geometry: { width: 10, height: 10 }, position: { x: 5, y: 5 } }]
test('Miro-Import: Lage, Farben, Stapel, Links, Pfeile', () => {
  const { els, skipped } = fromMiro(M, [{ id: '9', startItem: { id: '11' }, endItem: { id: '13', position: { x: '0%', y: '50%' } }, shape: 'elbowed', style: { strokeColor: '#ff0000', strokeWidth: '4.0', endStrokeCap: 'stealth' }, captions: [{ content: '<p>Übergabe</p>' }] }], { board: 'B=' })
  const by = t => els.find(e => e.type === t), f = by('frame'), s = by('shape')
  assert.deepEqual([s.x, s.y, s.w, s.h, s.p, s.ff, s.sw, s.b], [80, 140, 440, 120, f.id, 'hand', 0, true]); assert.equal(s.url, '#el=' + by('sticky').id)
  assert.equal(els.filter(e => e.type === 'sticky').length, 1); assert.equal(by('stack').fill, '#FFBE76')
  assert.deepEqual([by('line').k, by('line').bx, by('line').hb, by('line').text], ['elbow', 0, 'arrow', 'Übergabe']); assert.deepEqual(skipped, { emoji: 1 })
})
test('Miro hin und zurück bleibt gleich', () => {
  const { els } = fromMiro(M, [], { board: 'B=' }), s = els.find(e => e.type === 'shape'), o = toMiro({ ...s, url: undefined })
  assert.deepEqual([o.data.shape, o.style.fillColor, o.style.fontSize, o.style.borderOpacity, o.geometry.width, o.position.x], ['round_rectangle', '#ba81ff', '36', '0.0', 440, 300])
  assert.equal(stickyName(els.find(e => e.type === 'sticky').fill), 'light_yellow')
})
test('Pfeile enden am Rand, auch bei gedrehten Elementen', () => {
  const a = make('shape', { x: 0, y: 0, w: 100, h: 100 }), b = make('shape', { x: 300, y: 0, w: 100, h: 100, r: 90 }), m = new Map([[a.id, a], [b.id, b]])
  for (const k of ['straight', 'curve', 'elbow']) { const p = linePath(make('line', { a: a.id, b: b.id, k }), i => m.get(i)).pts; assert.deepEqual(p[0].map(Math.round), [100, 50]); assert.deepEqual(p.at(-1).map(Math.round), [300, 50]) }
  assert.ok(hit(b, 350, 50, 1, i => m.get(i)))
})
test('Reihenfolge: Frames liegen hinten, innere über äußeren', () => { const o = make('frame', { z: 9 }), i = make('frame', { z: 1, p: o.id }), s = make('sticky', { z: 0 }); assert.deepEqual(sortEls(new Map([s, i, o].map(e => [e.id, e]))).map(e => e.id), [o.id, i.id, s.id]) })
test('Gleichzeitiges Schreiben in derselben Notiz verliert nichts', async () => {
  const Y = await import('yjs'), { newEl, setY, diff } = await import('../shared/ytext.mjs'), a = new Y.Doc(), b = new Y.Doc()
  a.getMap('els').set('n', newEl({ type: 'sticky', text: 'Host' })); Y.applyUpdate(b, Y.encodeStateAsUpdate(a))
  setY(a.getMap('els').get('n'), 'text', 'Host eins'); setY(b.getMap('els').get('n'), 'text', 'Gast Host')
  Y.applyUpdate(a, Y.encodeStateAsUpdate(b)); Y.applyUpdate(b, Y.encodeStateAsUpdate(a))
  assert.equal(a.getMap('els').get('n').toJSON().text, 'Gast Host eins'); assert.equal(b.getMap('els').get('n').toJSON().text, 'Gast Host eins')
  for (const [x, y] of [['👍', '👎'], ['a👍b', 'a👎b'], ['aa', 'aaa'], ['', 'x'], ['abc', '']]) { const d = diff(x, y); assert.equal(x.slice(0, d.i) + d.ins + x.slice(d.i + d.del), y); assert.ok(d.ins.isWellFormed()) }
})
test('Einzelne Zeichen in viel zu schmalen Feldern beenden den Umbruch', () => { for (const text of ['🙂', '👨‍👩‍👧', 'W', '🙂🙂 x']) assert.ok(layout(measure, { text }, 200, 3).lines.length >= 1) })
test('Tabellen: Zellen, Zeilen und Spalten', async () => {
  const { makeTable, addLine, delLine, cellAt, cellEl, tableData, setEdge, growRow, tableShapes } = await import('../shared/table.mjs')
  let t = { ...makeTable([['A', 'B'], ['1', '2']]), x: 10, y: 20 }; assert.deepEqual(cellAt(t, 11, 21), { ri: 0, ci: 0 }); assert.deepEqual(cellAt(t, 10 + t.w - 1, 20 + t.h - 1), { ri: 1, ci: 1 })
  const w = t.w; t = { ...t, ...addLine(t, 'cols', 1) }; assert.deepEqual(tableData(t), [['A', '', 'B'], ['1', '', '2']]); assert.ok(t.w > w)
  t = { ...t, ...delLine(t, 'cols', 0) }; assert.deepEqual(tableData(t).map(r => r.map(x => x || '')), [['', 'B'], ['', '2']])
  const e = setEdge(t, 'cols', 0, 30); assert.equal(Math.round(e.cols[0].w - e.cols[1].w), 60); assert.equal(growRow(t, 0, 10), null); assert.ok(growRow(t, 0, 300).h > t.h); assert.equal(tableShapes(t).length, 4); assert.equal(cellEl(t, 9, 9), null)
})
test('Alle Bausteine lassen sich in beiden Sprachen bauen', async () => { const { BLOCKS, GROUPS, tr } = await import('../shared/blocks.mjs'); for (const b of BLOCKS) for (const l of ['en', 'de']) { assert.ok(GROUPS.includes(b.g)); assert.ok(fromSpecs(b.build(tr(l)), new Map(), measure).els.length, b.key) } })
test('Ersatzweg ohne WebSocket: Pakete packen, lesen, warten', async () => {
  const { packFrames, readFrames } = await import('../shared/frames.mjs'), { Pipe, pipes } = await import('../server/pipe.mjs'), { EventEmitter } = await import('node:events')
  const l = [new Uint8Array([1, 2]), new Uint8Array(0), new Uint8Array(300).fill(7)]; assert.deepEqual([...readFrames(packFrames(l))].map(b => [...b]), l.map(b => [...b])); assert.throws(() => [...readFrames(new Uint8Array([0, 0, 0, 9, 1]))])
  const p = new Pipe(), got = []; p.on('message', d => got.push([...d])); p.push(packFrames([l[0]])); assert.deepEqual(got, [[1, 2]])
  const w = p.pull(new EventEmitter()); p.send(l[0]); assert.deepEqual([...await w], [0, 0, 0, 2, 1, 2]); const x = p.pull(new EventEmitter()); p.close(4004); assert.equal((await x).length, 0); assert.equal(p.code, 4004); pipes.delete(p.id)
})
