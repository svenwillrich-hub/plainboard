import { memo, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, X, Check, Trash2, MessageCircle, RotateCcw, Search, SmilePlus, Hand, CornerDownRight } from 'lucide-react'
import { renderSVG } from 'uqr'
import { api } from './net.js'
import { t, getLang } from './i18n.js'
import { Btn, Pop } from './ui.jsx'
import { BLOCKS, GROUPS, tr } from '../../shared/blocks.mjs'
import { TEMPLATES, build } from '../../shared/templates.mjs'
import { fromSpecs } from '../../shared/spec.mjs'
import { drawEl } from '../../shared/draw.mjs'
import { sortEls } from '../../shared/model.mjs'
import { bbox, union } from '../../shared/geo.mjs'
import { plain } from '../../shared/text.mjs'

/* ---------- Suche ---------- */
export function SearchBar({ ed }) {
  const ref = useRef(), [q, set] = useState(''), n = ed.found.length
  useEffect(() => { ref.current?.focus(); ref.current?.select() }, [ed.searchFocus])
  useEffect(() => { const i = setTimeout(() => ed.search(q), 120); return () => clearTimeout(i) }, [q])
  const close = () => { ed.searching = false; ed.found = []; ed.ov.focus(); ed.emit() }
  return <div className="panel searchbar" role="search"><Search size={17} /><input ref={ref} value={q} onChange={e => set(e.target.value)} placeholder={t('searchBoard')} aria-label={t('searchBoard')} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') close(); if (e.key === 'Enter') { e.preventDefault(); ed.showHit(ed.foundAt + (e.shiftKey ? -1 : 1)) } }} />
    <span className="cnt" aria-live="polite">{q.trim() ? (n ? `${ed.foundAt + 1} / ${n}` : t('noHits')) : ''}</span><Btn label={t('prev')} tip="bottom" disabled={!n} onClick={() => ed.showHit(ed.foundAt - 1)}><ChevronLeft size={17} /></Btn><Btn label={t('next')} tip="bottom" disabled={!n} onClick={() => ed.showHit(ed.foundAt + 1)}><ChevronRight size={17} /></Btn><Btn label={t('close')} tip="bottom" onClick={close}><X size={17} /></Btn></div>
}

/* ---------- Kommentare ---------- */
const ini = n => String(n).split(' ').map(x => [...x][0]).join('').slice(0, 2).toUpperCase()
const ago = d => { const s = (Date.now() - d) / 1000, f = new Intl.RelativeTimeFormat(getLang(), { numeric: 'auto', style: 'short' }); return s < 60 ? f.format(0, 'minute') : s < 3600 ? f.format(-Math.floor(s / 60), 'minute') : s < 86400 ? f.format(-Math.floor(s / 3600), 'hour') : new Date(d).toLocaleDateString(getLang(), { day: 'numeric', month: 'short' }) }
function Composer({ onSend, onCancel, label, auto }) {
  const [v, set] = useState(''), send = () => { if (v.trim()) { onSend(v); set('') } }
  return <div className="composer"><textarea value={v} rows={2} autoFocus={auto} placeholder={label} aria-label={label} onChange={e => set(e.target.value)} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } if (e.key === 'Escape') onCancel?.() }} /><button className="btn pri" disabled={!v.trim()} onClick={send}>{t('send')}</button></div>
}
function Entry({ c, ed, root }) {
  return <div className="centry"><i className="ava" style={{ background: c.color }}>{ini(c.by)}</i><div><b>{c.by}</b> <small>{ago(c.t)}</small><p>{c.text}</p></div>{ed.can && (ed.host || c.uid === ed.me.id) && <Btn label={t('del')} tip="left" onClick={() => { ed.delComment(c.id); if (root) ed.openThread = null; ed.emit() }}><Trash2 size={14} /></Btn>}</div>
}
export function Pins({ ed }) {
  const open = ed.openThread, d = ed.draft, W = ed.W, H = ed.H, pos = c => { const [x, y] = ed.comPos(c); return ed.screen(x, y) }
  const place = ([x, y]) => (W < 760 ? { left: 8, right: 8, bottom: 76, width: 'auto' } : { left: Math.min(x + 22, W - 330), top: Math.max(70, Math.min(y - 10, H - 330)) })
  const list = ed.threads(false), cur = open && ed.com.get(open), cp = cur && pos(cur)
  // hat jemand anderes den offenen Kommentar gerade erledigt, schließt er sich
  const wasDone = useRef({}); useEffect(() => { if (!cur) return; if (cur.done && wasDone.current[open] === false) { ed.openThread = null; ed.emit() } wasDone.current[open] = !!cur.done }, [open, cur?.done])
  // liegen mehrere an derselben Stelle, fächern sie auf
  const used = {}
  return <>{list.map(c => { const p = pos(c), k = Math.round(p[0] / 8) + '|' + Math.round(p[1] / 8), n = used[k] = (used[k] ?? -1) + 1; if (p[0] < -30 || p[1] < -30 || p[0] > W + 30 || p[1] > H + 30) return null; const r = ed.replies(c.id).length; return <button key={c.id} className={`pin${open === c.id ? ' on' : ''}`} style={{ left: p[0] + n * 20, top: p[1], background: c.color }} aria-label={`${t('comment')}: ${c.by}, ${c.text.slice(0, 60)}`} onClick={() => { ed.openThread = open === c.id ? null : c.id; ed.draft = null; ed.emit() }}>{ini(c.by)}{r > 0 && <i>{r + 1}</i>}</button> })}
    {d && <><span className="pin new" style={{ left: ed.screen(d.x, d.y)[0], top: ed.screen(d.x, d.y)[1], background: ed.me.color }}>+</span><div className="panel thread" style={place(ed.screen(d.x, d.y))}><Composer auto label={t('commentPh')} onCancel={() => { ed.draft = null; ed.emit() }} onSend={text => { const e = d.el && ed.get(d.el), b = e && bbox(e, ed.get); ed.comment({ el: d.el || undefined, x: d.x, y: d.y, ...(b ? { fx: (d.x - b.x) / (b.w || 1), fy: (d.y - b.y) / (b.h || 1) } : {}), text }); ed.draft = null; ed.emit() }} /><button className="btn ghost" onClick={() => { ed.draft = null; ed.emit() }}>{t('cancel')}</button></div></>}
    {cur && cp[0] > -40 && cp[1] > -40 && cp[0] < W + 40 && cp[1] < H + 40 && <div className="panel thread" style={place(cp)}><header>{ed.can && <button className="btn" onClick={() => { ed.resolve(open, !cur.done); ed.openThread = null; ed.emit() }}>{cur.done ? <RotateCcw size={15} /> : <Check size={15} />}{t(cur.done ? 'reopen' : 'resolve')}</button>}<span className="sp" /><Btn label={t('close')} tip="left" onClick={() => { ed.openThread = null; ed.emit() }}><X size={16} /></Btn></header><div className="scroll tlist"><Entry c={{ id: open, ...cur }} ed={ed} root />{ed.replies(open).map(c => <Entry key={c.id} c={c} ed={ed} />)}</div>{ed.can && <Composer key={open} label={t('reply')} onSend={text => ed.comment({ th: open, text })} />}</div>}</>
}
export function CommentList({ ed }) {
  const [done, set] = useState(false), l = ed.threads(true).filter(c => !!c.done === done).reverse()
  return <><div className="seg wide">{[false, true].map(x => <button key={String(x)} className={done === x ? 'on' : ''} onClick={() => set(x)}>{t(x ? 'resolvedC' : 'openC')}</button>)}</div>{!l.length && <p className="hint">{t(done ? 'noResolved' : 'noComments')}</p>}
    <ul className="clist">{l.map(c => <li key={c.id}><button onClick={() => { const [x, y] = ed.comPos(c), m = 300 / ed.cam.z; ed.fit({ x: x - m, y: y - m, w: 2 * m, h: 2 * m }, { max: Math.max(ed.cam.z, .5) }); ed.openThread = c.id; ed.emit() }}><b>{c.by}</b> <small>{ago(c.t)}</small><p>{c.text}</p>{ed.replies(c.id).length > 0 && <small><CornerDownRight size={12} /> {t('nReplies', ed.replies(c.id).length)}</small>}</button></li>)}</ul></>
}

/* ---------- Bibliothek ---------- */
const cache = new Map(), ctx = document.createElement('canvas').getContext('2d')
function Preview({ k, make, frames }) {
  const ref = useRef()
  useEffect(() => { const run = () => { const cv = ref.current; if (!cv) return; const els = make(), m = new Map(els.map(e => [e.id, e])), get = i => m.get(i), b = union(els.map(e => bbox(e, get))), W = 236, H = 150, z = Math.min((W - 20) / b.w, (H - 20) / b.h, .5), c = cv.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W, H); c.setTransform(z, 0, 0, z, (W - b.w * z) / 2 - b.x * z, (H - b.h * z) / 2 - b.y * z); for (const e of sortEls(m)) drawEl(c, e, { z, get, titles: false }) }; run(); const i = setTimeout(run, 600); return () => clearTimeout(i) }, [k])
  return <canvas ref={ref} width={236} height={150} aria-hidden="true" />
}
const items = [...BLOCKS, ...Object.entries(TEMPLATES).map(([key, v]) => ({ key, tpl: true, en: v.en[0], de: v.de[0] }))]
const elsOf = (b, lang) => { const k = lang + (b.tpl ? 't' : '') + b.key; if (!cache.has(k)) cache.set(k, b.tpl ? build(b.key, lang) : b.build(tr(lang))); return fromSpecs(cache.get(k), new Map(), ctx).els }
const Card = memo(function Card({ b, lang, ed, close }) {
  return <button className="lib" draggable onDragStart={e => { e.dataTransfer.setData('text/x-plainboard', b.key); e.dataTransfer.effectAllowed = 'copy'; ed.block = at => ed.insert(elsOf(b, lang), at) }} onDragEnd={() => { ed.block = null }} onClick={() => { ed.insert(elsOf(b, lang)); if (ed.W < 760 || b.tpl) close() }}><Preview k={lang + b.key} make={() => elsOf(b, lang)} /><span>{b[lang]}</span></button>
})
export const Library = memo(function Library({ ed, close }) {
  const lang = getLang() === 'de' ? 'de' : 'en', [tab, setTab] = useState('blocks'), [q, setQ] = useState(''), [own, setOwn] = useState([])
  useEffect(() => { if (ed.host) api('/boards').then(r => setOwn(r.boards.filter(b => b.template && b.id !== ed.boardId)), () => { }) }, [])
  const hit = b => b[lang].toLowerCase().includes(q.toLowerCase())
  const grid = l => <div className="libgrid">{l.map(b => <Card key={(b.tpl ? 't' : '') + b.key} {...{ b, lang, ed, close }} />)}</div>
  return <aside className="panel side library" aria-label={t('library')}><header><h3>{t('library')}</h3><Btn label={t('close')} tip="left" onClick={close}><X size={17} /></Btn></header><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={t('searchLib')} aria-label={t('searchLib')} onKeyDown={e => e.stopPropagation()} />
    {!q && <div className="seg wide"><button className={tab === 'blocks' ? 'on' : ''} onClick={() => setTab('blocks')}>{t('blocks')}</button><button className={tab === 'tpl' ? 'on' : ''} onClick={() => setTab('tpl')}>{t('templates')}</button></div>}
    <div className="scroll libscroll">{q ? (items.some(hit) ? grid(items.filter(hit)) : <p className="hint">{t('noHits')}</p>) : tab === 'blocks' ? GROUPS.map(g => <section key={g}><h4>{t('g_' + g)}</h4>{grid(items.filter(b => b.g === g))}</section>)
      : <>{grid(items.filter(b => b.tpl))}{ed.host && <><h4>{t('ownTemplates')}</h4>{!own.length && <p className="hint">{t('ownHint')}</p>}<div className="libgrid">{own.map(b => <button key={b.id} className="lib" onClick={async () => { try { ed.insert((await api(`/boards/${b.id}/els`)).els); close() } catch { ed.toast(t('error')) } }}><img src={`/api/boards/${b.id}/thumb`} alt="" /><span>{b.name}</span></button>)}</div></>}</>}</div>
    <p className="hint">{t('libHint')}</p></aside>
})

/* ---------- Reaktionen und Handheben ---------- */
const RE = ['👍', '❤️', '😂', '👏', '🎉', '🤔', '😮', '👎']
export function React_({ ed }) {
  const me = ed.net.aw.getLocalState() || {}, up = me.hand && me.hand > (ed.meta.get('lower') || 0)
  return <Pop align="end" className="rpop" button={p => <Btn label={t('react')} tip="bottom" on={p.open || up} onClick={p.toggle}>{up ? <Hand size={18} /> : <SmilePlus size={18} />}</Btn>}>{cl => <><div className="emo">{RE.map(e => <button key={e} aria-label={e} onClick={() => ed.setAw('react', { e, n: Date.now() + Math.random() })}>{e}</button>)}</div><button className={`btn${up ? ' pri' : ''}`} onClick={() => { ed.setAw('hand', up ? null : Math.round(ed.net.now())); ed.emit(); cl() }}><Hand size={16} />{t(up ? 'handDown' : 'handUp')}</button></>}</Pop>
}
export const raised = ed => { const low = ed.meta.get('lower') || 0; return ed.others().filter(s => s.hand && s.hand > low).sort((a, b) => a.hand - b.hand) }
export function Floats({ ed, say }) {
  const [l, set] = useState([]), last = useRef(new Map()), hands = useRef(new Set()), start = useRef(Date.now())
  useEffect(() => {
    const aw = ed.net.aw, f = () => {
      aw.getStates().forEach((s, i) => {
        const r = s.react; if (r && last.current.get(i) !== r.n) { const first = !last.current.has(i) && i !== ed.doc.clientID && Date.now() - start.current < 3000; last.current.set(i, r.n)
          if (!first && RE.includes(r.e)) { const p = s.cursor && ed.screen(s.cursor.x, s.cursor.y), vis = p && p[0] > 20 && p[1] > 90 && p[0] < ed.W - 20 && p[1] < ed.H - 60 && i !== ed.doc.clientID, id = Math.random(); set(o => [...o.slice(-30), { id, e: r.e, name: i === ed.doc.clientID ? '' : s.user?.name, x: vis ? p[0] : ed.W / 2 + (Math.random() - .5) * 260, y: vis ? p[1] : ed.H - 130 }]); setTimeout(() => set(o => o.filter(q => q.id !== id)), 2600) } }
      })
      const now = new Set(raised(ed).map(s => s.user.id + s.hand)); if (ed.host && Date.now() - start.current > 2500) for (const s of raised(ed)) if (!hands.current.has(s.user.id + s.hand)) say(`✋ ${t('handOf', s.user.name)}`); hands.current = now
    }
    aw.on('change', f); return () => aw.off('change', f)
  }, [])
  return <div className="floats" aria-hidden="true">{l.map(q => <span key={q.id} style={{ left: q.x, top: q.y }}>{q.e}{q.name && <small>{q.name}</small>}</span>)}</div>
}

/* ---------- QR-Code ---------- */
export const Qr = ({ value, big }) => <div className={`qr${big ? ' big' : ''}`} role="img" aria-label={t('qr')} dangerouslySetInnerHTML={{ __html: renderSVG(value, { border: 1, whiteColor: '#fff', blackColor: '#0E1B2B' }) }} />
