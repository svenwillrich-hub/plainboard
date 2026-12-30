import { Credit } from './Info.jsx'
import { useEffect, useState } from 'react'
import { Plus, MoreHorizontal, Lock, Search, Download, Bot, LogOut, Pencil, Copy, LayoutTemplate, Trash2 } from 'lucide-react'
import { NAME } from '../../shared/brand.mjs'
import { api } from './net.js'
import { t, getLang } from './i18n.js'
import { Btn, CopyField, Dialog, Lang, Logo, Pop } from './ui.jsx'
import { MiroImport } from './Miro.jsx'
const when = d => { const s = (Date.now() - new Date(d)) / 1000, f = new Intl.RelativeTimeFormat(getLang(), { numeric: 'auto' }); return s < 60 ? f.format(0, 'minute') : s < 3600 ? f.format(-Math.floor(s / 60), 'minute') : s < 86400 ? f.format(-Math.floor(s / 3600), 'hour') : s < 6e5 ? f.format(-Math.floor(s / 86400), 'day') : new Date(d).toLocaleDateString(getLang(), { day: 'numeric', month: 'short', year: 'numeric' }) }
const go = b => { location.href = '/board/' + b.id }

function NameDialog({ title, value = '', action, onClose, run }) { const [busy, b] = useState(false); return <Dialog title={title} onClose={onClose}><form onSubmit={async e => { e.preventDefault(); b(true); try { await run(new FormData(e.target).get('n').trim() || value || t('newBoard')) } catch { b(false) } }}><div className="field"><label htmlFor="bn">{t('name')}</label><input id="bn" name="n" defaultValue={value} maxLength={120} autoFocus onFocus={e => e.target.select()} /></div><footer><button type="button" className="btn" onClick={onClose}>{t('cancel')}</button><button className="btn pri" disabled={busy}>{action}</button></footer></form></Dialog> }
function Mcp({ onClose }) { const [i, s] = useState(); useEffect(() => { api('/mcp-info').then(s) }, []); return <Dialog title={t('mcp')} onClose={onClose}><p className="lead">{t('mcpHint')}</p>{i && <><CopyField label={t('address')} value={i.url} /><CopyField label={t('key')} value={i.key} secret /></>}</Dialog> }

export default function Home({ out }) {
  const [d, set] = useState(), [q, setQ] = useState(''), [dlg, open] = useState(null), l = getLang() === 'de' ? 'de' : 'en'
  const load = () => api('/boards').then(set, () => location.reload()); useEffect(() => { load(); const i = setInterval(() => document.visibilityState === 'visible' && load(), 15000); return () => clearInterval(i) }, [])
  const close = () => open(null), boards = (d?.boards || []).filter(b => b.name.toLowerCase().includes(q.toLowerCase())), own = (d?.boards || []).filter(b => b.template)
  const start = (name, template) => open(<NameDialog title={t('newBoard')} value={name} action={t('create')} onClose={close} run={async n => go(await api('/boards', 'POST', { name: n, template, lang: l }))} />)
  return <div className="home">
    <header className="hbar"><div className="brand"><Logo /><b>{NAME}</b></div><div className="sp" /><Lang /><button className="btn ghost" onClick={() => open(<Mcp onClose={close} />)}><Bot size={17} />{t('mcp')}</button><Btn label={t('logout')} tip="bottom" onClick={out}><LogOut size={18} /></Btn></header>
    <main className="hmain">
      <section><div className="shead"><h1>{t('fromTemplate')}</h1><button className="btn" onClick={() => open(<MiroImport onClose={() => { close(); load() }} go={go} />)}><Download size={16} />{t('miroImport')}</button></div>
        <div className="tpls"><button className="tpl blank" onClick={() => start('')}><span className="pic"><Plus size={30} /></span><b>{t('blank')}</b></button>
          {(d?.templates || []).map(x => <button key={x.key} className="tpl" onClick={() => start(x[l][0], x.key)}><TplArt k={x.key} /><b>{x[l][0]}</b><small>{x[l][1]}</small></button>)}
          {own.map(b => <button key={b.id} className="tpl" onClick={() => start(b.name, b.id)}><span className="pic"><img src={`/api/boards/${b.id}/thumb?${+new Date(b.updated)}`} alt="" /></span><b>{b.name}</b><small>{t('ownTemplates')}</small></button>)}</div></section>
      <section><div className="shead"><h1>{t('myBoards')}</h1><label className="find"><Search size={16} /><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={t('search')} aria-label={t('search')} /></label></div>
        {d && !boards.length && <p className="empty">{q ? t('noHits') : t('noBoards')}</p>}
        <div className="grid">{boards.map(b => <article key={b.id} className="bcard"><a href={'/board/' + b.id}><img src={`/api/boards/${b.id}/thumb?${+new Date(b.updated)}`} alt="" loading="lazy" /><h3>{b.name}</h3></a><div className="meta">{b.online > 0 && <span className="live">{t('online', b.online)}</span>}<span>{when(b.updated)}</span>{b.pw || b.password ? <Lock size={13} aria-label={t('protected')} /> : null}{b.template && <span className="tag">{t('isTemplate')}</span>}</div>
          <Pop align="end" className="menu" button={p => <Btn label={t('more')} aria-expanded={p.open} onClick={p.toggle}><MoreHorizontal size={18} /></Btn>}>{cl => <>
            <button onClick={() => { cl(); open(<NameDialog title={t('rename')} value={b.name} action={t('save')} onClose={close} run={async name => { await api('/boards/' + b.id, 'PATCH', { name }); close(); load() }} />) }}><Pencil size={16} />{t('rename')}</button>
            <button onClick={async () => { cl(); await api(`/boards/${b.id}/duplicate`, 'POST', { name: t('copyOf', b.name) }); load() }}><Copy size={16} />{t('duplicate')}</button>
            <button onClick={async () => { cl(); await api('/boards/' + b.id, 'PATCH', { template: !b.template }); load() }}><LayoutTemplate size={16} />{t(b.template ? 'noTemplate' : 'asTemplate')}</button>
            <button className="danger" onClick={() => { cl(); open(<Dialog title={t('delBoard')} onClose={close}><p>{t('delBoardText', b.name)}</p><footer><button className="btn" autoFocus onClick={close}>{t('cancel')}</button><button className="btn bad" onClick={async () => { await api('/boards/' + b.id, 'DELETE'); close(); load() }}>{t('del')}</button></footer></Dialog>) }}><Trash2 size={16} />{t('del')}</button></>}</Pop></article>)}</div></section>
    </main><Credit />{dlg}</div>
}
const N = ({ x, y, c, s = 13 }) => <rect x={x} y={y} width={s} height={s} fill={c} />
function TplArt({ k }) {
  const Y = '#FFE27A', B = '#C7E0FA', G = '#A6DB8D', R = '#F7A8CF', K = '#1D3550', C = '#EEF2F6'
  const A = { workshop: <><rect x="14" y="12" width="60" height="38" fill="#fff" /><rect x="14" y="12" width="60" height="10" fill={K} />{[27, 34, 41].map(y => <rect key={y} x="19" y={y} width="50" height="4" fill={C} />)}<rect x="86" y="12" width="60" height="38" fill="#fff" /><N x={92} y={18} c={Y} /><N x={109} y={18} c={Y} /><N x={92} y={34} c={Y} /><rect x="14" y="58" width="60" height="30" fill="#fff" /><N x={20} y={64} c={B} /><N x={37} y={66} c={G} /><rect x="86" y="58" width="60" height="30" fill="#fff" /><N x={92} y={64} c={R} /></>,
    retro: [['#EAF4E2', G], ['#FBE9E7', '#F58A84'], ['#E7F0FB', B], ['#FBF3DF', Y]].map(([a, b], i) => <g key={i}><rect x={12 + i * 35} y="14" width="31" height="72" fill={a} /><N x={16 + i * 35} y={24} c={b} /><N x={24 + i * 35} y={i % 2 ? 58 : 42} c={b} /></g>),
    usecase: <>{[0, 1, 2, 3, 4, 5].map(i => <g key={i}><rect x={14 + (i % 3) * 45} y={12 + Math.floor(i / 3) * 31} width="41" height="27" fill="#fff" /><N x={19 + (i % 3) * 45} y={18 + Math.floor(i / 3) * 31} c={[Y, B, G, '#CDB7F6', '#FFBE76', R][i]} /></g>)}<rect x="14" y="75" width="131" height="13" fill={K} /></>,
    brainstorm: <>{[[20, 18], [40, 26], [24, 44], [48, 50], [30, 68]].map(([x, y], i) => <N key={i} x={x} y={y} c={[Y, R, B, Y, G][i]} s={15} />)}<path d="M92 14v70h56" stroke={K} strokeWidth="2" fill="none" /><N x={100} y={20} c={G} /><N x={126} y={24} c={B} /><N x={104} y={56} c={Y} /></>,
    process: <><g stroke={K} strokeWidth="2" fill="none"><path d="M34 50h14M74 50h12M114 50h14M100 64v12" /></g><rect x="12" y="43" width="22" height="14" rx="7" fill={K} /><rect x="48" y="41" width="26" height="18" rx="3" fill="#fff" stroke={K} /><path d="M100 36l14 14-14 14-14-14z" fill={Y} /><rect x="128" y="41" width="22" height="18" rx="3" fill="#fff" stroke={K} /><rect x="88" y="76" width="24" height="12" rx="3" fill={R} /></> }
  return <span className="pic"><svg viewBox="0 0 160 100" aria-hidden="true">{A[k]}</svg></span>
}
