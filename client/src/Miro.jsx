import { useEffect, useRef, useState } from 'react'
import { api } from './net.js'
import { t, getLang } from './i18n.js'
import { Dialog } from './ui.jsx'
export function useJob() { const [j, set] = useState(null), r = useRef(true); useEffect(() => () => { r.current = false }, []); return [j, async p => { try { const { job } = await p; for (;;) { const x = await api('/jobs/' + job); if (!r.current) return; set(x); if (x.state !== 'running') return x; await new Promise(f => setTimeout(f, 700)) } } catch (e) { set({ state: 'error', error: e.message }) } }] }
export const Bar = ({ j, label }) => <div className="prog" role="status"><p>{label} …</p><progress max={j.total || 1} value={j.step === 'read' ? undefined : j.done} /></div>
export function MiroImport({ onClose, go }) {
  const [c, setC] = useState(), [list, setL] = useState(), [q, setQ] = useState(''), [err, setE] = useState(''), [job, run] = useJob()
  const fail = e => setE(e.message === 'server' ? t('error') : e.message)
  useEffect(() => { api('/miro').then(r => setC(r.connected), fail) }, [])
  const isLink = /miro\.com\/.*board\//.test(q)
  useEffect(() => { if (!c || isLink) return; const i = setTimeout(() => api('/miro/boards?q=' + encodeURIComponent(q)).then(r => { setL(r.boards); setE('') }, fail), q ? 300 : 0); return () => clearTimeout(i) }, [c, q])
  const r = job?.state === 'done' && job.result
  return <Dialog title={t('miroImport')} onClose={onClose}>
    {err && <p className="err" role="alert">{err}</p>}{job?.state === 'error' && <p className="err" role="alert">{job.error}</p>}
    {c === false && <form onSubmit={async e => { e.preventDefault(); setE(''); try { setC((await api('/miro', 'PUT', { token: new FormData(e.target).get('t') })).connected) } catch (x) { fail(x) } }}><p className="lead">{t('miroHint')}</p><div className="field"><label htmlFor="mt">{t('token')}</label><input id="mt" name="t" type="password" required autoFocus autoComplete="off" /></div><footer><button className="btn pri">{t('connect')}</button></footer></form>}
    {c && !job && <><div className="field"><input type="search" placeholder={t('pasteLink')} aria-label={t('pasteLink')} value={q} onChange={e => setQ(e.target.value)} /></div>{isLink ? <button className="btn pri big" onClick={() => run(api('/miro/import', 'POST', { id: q }))}>{t('importLink')}</button> : <ul className="mlist scroll">{(list || []).map(b => <li key={b.id}><span><b>{b.name}</b><small>{new Date(b.modified).toLocaleDateString(getLang())}</small></span><button className="btn" onClick={() => run(api('/miro/import', 'POST', { id: b.id }))}>{t('import')}</button></li>)}</ul>}<footer><button className="btn ghost" onClick={async () => { await api('/miro', 'PUT', { token: '' }); setC(false); setL() }}>{t('disconnect')}</button></footer></>}
    {job?.state === 'running' && <Bar j={job} label={t('importing')} />}
    {r && <><p className="lead"><b>{r.board.name}</b>: {t('miroDone', r.elements)}</p>{Object.keys(r.not_supported_by_miro).length > 0 && <p className="hint">{t('miroMissing')} {Object.entries(r.not_supported_by_miro).map(([k, n]) => `${n} × ${k.replace(/_/g, ' ')}`).join(', ')}</p>}<footer><button className="btn pri" autoFocus onClick={() => go(r.board)}>{t('open')}</button></footer></>}
  </Dialog>
}
export function MiroExport({ id, onClose }) {
  const [job, run] = useJob(); useEffect(() => { run(api(`/boards/${id}/miro`, 'POST', {})) }, []); const r = job?.state === 'done' && job.result
  return <Dialog title={t('expMiro')} onClose={onClose}>{job?.state === 'error' ? <p className="err" role="alert">{job.error === 'miro_not_connected' ? t('miroNeed') : job.error}</p> : r ? <><p className="lead">{t('miroExported', r.created)}</p>{r.failed.length > 0 && <details><summary>{t('miroFailed', r.failed.length)}</summary><ul className="hint">{[...new Set(r.failed)].slice(0, 10).map(f => <li key={f}>{f}</li>)}</ul></details>}<footer><a className="btn pri" href={r.url} target="_blank" rel="noreferrer">{t('openMiro')}</a></footer></> : <Bar j={job || { step: 'read' }} label={t('exportingM')} />}</Dialog>
}
