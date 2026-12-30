import { Component, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/figtree/400.css'; import '@fontsource/figtree/400-italic.css'; import '@fontsource/figtree/600.css'; import '@fontsource/figtree/700.css'
import '@fontsource/source-serif-4/400.css'; import '@fontsource/source-serif-4/700.css'; import '@fontsource/caveat/400.css'; import '@fontsource/caveat/700.css'; import '@fontsource/jetbrains-mono/400.css'; import '@fontsource/jetbrains-mono/700.css'
import './styles.css'
import { NAME } from '../../shared/brand.mjs'
import { api } from './net.js'
import { t, useLang, funName } from './i18n.js'
import { Lang, Logo } from './ui.jsx'
import Home from './Home.jsx'
import Board from './Board.jsx'
import { uid } from '../../shared/model.mjs'
document.title = NAME
export const COLORS = ['#2463B8', '#C43D35', '#3B7D22', '#6B45C6', '#B0317A', '#0F7F86', '#A0650F', '#D9622B', '#1D3550', '#5B7C1E']
export const me = () => { let m; try { m = JSON.parse(localStorage.pb_me) } catch { } if (!m?.id) { const n = Math.floor(Math.random() * 168); m = { id: uid(12), n, name: '', color: COLORS[n % COLORS.length] }; localStorage.pb_me = JSON.stringify(m) } return m }
export const saveMe = p => { const m = { ...me(), ...p }; localStorage.pb_me = JSON.stringify(m); return m }

/** Link zur Datenschutzerklärung, wenn der Betreiber eine hinterlegt hat (PRIVACY_URL). */
function Privacy() { const [u, set] = useState(''); useEffect(() => { api('/me').then(r => set(r.privacy || ''), () => { }) }, []); return /^https?:/.test(u) ? <p className="hint"><a href={u} target="_blank" rel="noreferrer">{t('privacy')}</a></p> : null }
function Login({ done }) {
  const [err, set] = useState(''), [busy, setB] = useState(false)
  const go = async e => { e.preventDefault(); setB(true); try { await api('/login', 'POST', { password: new FormData(e.target).get('password') }); done() } catch (x) { set(t(x.status === 429 ? 'tooMany' : x.status === 401 ? 'wrongPw' : 'error')); setB(false) } }
  return <main className="gate"><div className="corner"><Lang /></div><form className="card" onSubmit={go}><div className="brand"><Logo s={34} /><b>{NAME}</b></div><h1>{t('loginTitle')}</h1><div className="field"><label htmlFor="pw">{t('password')}</label><input id="pw" name="password" type="password" autoComplete="current-password" autoFocus required /></div>{err && <p className="err" role="alert">{err}</p>}<button className="btn pri big" disabled={busy}>{t('login')}</button><p className="hint">{t('loginHint')}</p><Privacy /></form></main>
}
/** Nur unsere eigene Antwort zählt: Startet der Server gerade neu, meldet der Proxy davor auch 404. */
const missing = e => e.status === 404 && e.message === 'not_found'
function Join({ where }) { // where: {key} oder {board}
  const [s, set] = useState({ load: true }), [err, setErr] = useState(''), m = me(), store = 'pb_t_' + (where.key || where.board)
  const ask = async password => api('/join', 'POST', { ...where, password, ticket: localStorage[store] || undefined })
  const enter = (r, name) => { if (name !== undefined) saveMe({ name: name.trim().slice(0, 40), known: true }); if (r.role !== 'admin') localStorage[store] = r.ticket; set({ in: r }) }
  const patient = async n => { try { return await ask() } catch (e) { if (missing(e) || !n) throw e; await new Promise(r => setTimeout(r, 1500)); return patient(n - 1) } }
  useEffect(() => { patient(6).then(r => (r.need ? set({ r }) : r.role === 'admin' || m.known ? enter(r) : set({ r })), e => set({ bad: missing(e) ? 'notFound' : 'error' })) }, [])
  if (s.in) return <Board info={s.in} where={where} again={async () => { const r = await api('/join', 'POST', { ...where, ticket: localStorage[store] || undefined }).catch(e => { if (missing(e)) throw Object.assign(e, { fatal: 'kicked' }); throw e }); if (r.need) throw Object.assign(new Error('pw'), { fatal: 'kicked' }); return r.ticket }} />
  if (s.load) return <main className="gate"><p className="hint">{t('loading')}</p></main>
  if (s.bad) return <main className="gate"><div className="card"><div className="brand"><Logo s={34} /><b>{NAME}</b></div><p>{t(s.bad)}</p></div></main>
  const go = async e => { e.preventDefault(); const f = new FormData(e.target); try { const r = s.r.need ? await ask(f.get('password')) : s.r; if (r.need) return setErr(t('wrongPw')); enter(r, f.get('name') || '') } catch (x) { setErr(t(x.status === 429 ? 'tooMany' : 'error')) } }
  return <main className="gate"><div className="corner"><Lang /></div><form className="card" onSubmit={go}><div className="brand"><Logo s={34} /><b>{NAME}</b></div><h1>{s.r.name}</h1><p className="lead">{t('joinHint')}</p>
    <div className="field"><label htmlFor="nm">{t('yourName')}</label><input id="nm" name="name" maxLength={40} defaultValue={m.name} placeholder={funName(m.n)} autoFocus={!s.r.need} autoComplete="nickname" /></div>
    {s.r.need && <div className="field"><label htmlFor="pw">{t('needPw')}</label><input id="pw" name="password" type="password" required autoFocus /></div>}{err && <p className="err" role="alert">{err}</p>}<button className="btn pri big">{t('join')}</button><Privacy /></form></main>
}
function App() {
  useLang(); const [admin, set] = useState(null), p = location.pathname, g = /^\/b\/([\w-]+)/.exec(p), b = /^\/board\/(\w+)/.exec(p)
  useEffect(() => { if (!g) api('/me').then(r => set(r.admin), () => set(false)) }, [])
  if (g) return <Join where={{ key: g[1] }} />
  if (admin === null) return <main className="gate"><p className="hint">{t('loading')}</p></main>
  if (!admin) return <Login done={() => set(true)} />
  return b ? <Join where={{ board: b[1] }} /> : <Home out={() => api('/logout', 'POST').then(() => set(false))} />
}
/** Fällt die Oberfläche aus, bleibt die Seite bedienbar statt weiß. */
class Guard extends Component { state = {}; static getDerivedStateFromError(e) { return { e } } componentDidCatch(e) { console.error(e) } render() { return this.state.e ? <main className="gate"><div className="card"><div className="brand"><Logo s={34} /><b>{NAME}</b></div><h1>{t('crash')}</h1><p className="lead">{t('crashText')}</p><button className="btn pri big" onClick={() => location.reload()}>{t('reload')}</button></div></main> : this.props.children } }
createRoot(document.getElementById('root')).render(<Guard><App /></Guard>)
