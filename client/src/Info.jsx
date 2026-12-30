import { Fragment, useEffect, useState } from 'react'
import { AUTHOR, NAME } from '../../shared/brand.mjs'
import { api } from './net.js'
import { getLang, t, useLang } from './i18n.js'
import { Lang, Logo } from './ui.jsx'

const cache = {}
/** Texte des Betreibers aus dem Ordner site/ (Über mich, Datenschutz). Fehlt einer, fehlt auch sein Link. */
function useSite() { useLang(); const l = getLang(), [, set] = useState(0); useEffect(() => { let on = true; (cache[l] ||= api('/site?lang=' + l).then(r => (cache[l].v = r), () => { delete cache[l] })).then(() => on && set(n => n + 1)); return () => { on = false } }, [l]); return cache[l]?.v }

/** Dauerhafter Hinweis, von wem das Board kommt. */
export function Credit({ className = '' }) {
  const s = useSite(), L = (k, h) => <a href={h} target="_blank" rel="noopener">{t(k)}</a>
  return <footer className={'credit ' + className}><a href={AUTHOR.url} target="_blank" rel="noopener">{t('madeBy', AUTHOR.name)}</a>{(s?.about || s?.privacy) && <span>{s.about && L('about', '/about')}{s.privacy && L('privacy', '/privacy')}</span>}</footer>
}

const inline = s => s.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/).map((x, i) => {
  const l = /^\[([^\]]+)\]\(((?:https?:|mailto:|\/)[^)]*)\)$/.exec(x); if (l) return <a key={i} href={l[2]} {...(/^http/.test(l[2]) ? { target: '_blank', rel: 'noopener' } : {})}>{l[1]}</a>
  return x.startsWith('**') ? <b key={i}>{x.slice(2, -2)}</b> : <Fragment key={i}>{x}</Fragment>
})
/** Kleines Markdown: Überschriften, Absätze, Listen, fett, Links. */
const Md = ({ text }) => text.trim().split(/\n\s*\n/).map((b, i) => { const h = /^(#{1,3}) (.*)$/.exec(b.trim()); if (h) { const H = 'h' + h[1].length; return <H key={i}>{inline(h[2])}</H> } return /^- /.test(b.trim()) ? <ul key={i}>{b.trim().split(/\n/).map((l, j) => <li key={j}>{inline(l.replace(/^- /, ''))}</li>)}</ul> : <p key={i}>{inline(b.trim())}</p> })

export function InfoPage({ page }) {
  const s = useSite(); useEffect(() => { document.title = `${t(page)} · ${NAME}` })
  return <div className="info"><header className="hbar"><a className="brand" href="/"><Logo /><b>{NAME}</b></a><nav>{['about', 'privacy'].map(k => s?.[k] && <a key={k} href={'/' + k} aria-current={k === page ? 'page' : undefined}>{t(k)}</a>)}</nav><div className="sp" /><Lang /></header>
    <main>{!s ? <p className="hint">{t('loading')}</p> : s[page] ? <article>{page === 'about' && s.photo && <img src="/site/photo.webp" alt={AUTHOR.name} width="168" height="168" />}<Md text={s[page]} /></article> : <p>{t('error')}</p>}</main><Credit /></div>
}
