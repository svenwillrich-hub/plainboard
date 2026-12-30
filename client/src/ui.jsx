import { useEffect, useRef, useState, useCallback } from 'react'
import { X } from 'lucide-react'
import { t, getLang, setLang } from './i18n.js'
export const Logo = ({ s = 26 }) => <img src="/icon.svg" width={s} height={s} alt="" />
export const Btn = ({ label, on, children, tip = 'top', text, ...p }) => <button type="button" className={`ib${on ? ' on' : ''}${text ? ' wide' : ''}`} aria-label={label} aria-pressed={on === undefined ? undefined : !!on} data-tip={text ? undefined : label} data-side={tip} {...p}>{children}</button>
export function Lang() { const l = getLang(); return <div className="seg" role="group" aria-label={t('language')}>{['en', 'de'].map(x => <button type="button" key={x} className={l === x ? 'on' : ''} aria-pressed={l === x} onClick={() => setLang(x)}>{x.toUpperCase()}</button>)}</div> }
export function Dialog({ title, onClose, children, wide }) {
  const ref = useRef()
  useEffect(() => { const d = ref.current, old = document.activeElement; d.showModal(); return () => { d.close(); old?.focus?.() } }, [])
  return <dialog ref={ref} className={wide ? 'wide' : ''} onCancel={e => { e.preventDefault(); onClose() }} onPointerDown={e => e.target === ref.current && onClose()} onKeyDown={e => e.stopPropagation()}><div className="dlg"><header><h2>{title}</h2><Btn label={t('close')} tip="left" onClick={onClose}><X size={18} /></Btn></header>{children}</div></dialog>
}
/** Aufklappfläche an einem Knopf; schließt bei Klick daneben und Escape. */
export function Pop({ button, children, className = '', side = 'bottom', align = 'center' }) {
  const [open, set] = useState(false), ref = useRef(), close = useCallback(() => set(false), [])
  useEffect(() => { if (!open) return; const f = e => { if (!ref.current?.contains(e.target)) close() }, k = e => { if (e.key === 'Escape') { e.stopPropagation(); close() } }; addEventListener('pointerdown', f, true); addEventListener('keydown', k, true); return () => { removeEventListener('pointerdown', f, true); removeEventListener('keydown', k, true) } }, [open])
  return <span className="popw" ref={ref}>{button({ open, toggle: () => set(o => !o) })}{open && <div className={`panel pop ${side} a-${align} ${className}`}>{typeof children === 'function' ? children(close) : children}</div>}</span>
}
export function CopyField({ label, value, secret }) {
  const [ok, set] = useState(false), [vis, setVis] = useState(!secret)
  const copy = async () => { try { await navigator.clipboard.writeText(value) } catch { const i = document.createElement('textarea'); i.value = value; document.body.append(i); i.select(); document.execCommand('copy'); i.remove() } set(true); setTimeout(() => set(false), 1600) }
  return <div className="field"><label>{label}</label><div className="row"><input readOnly value={vis ? value : '••••••••••••'} aria-label={label} onFocus={e => e.target.select()} />{!vis && <button type="button" className="btn" onClick={() => setVis(true)}>{t('show')}</button>}<button type="button" className="btn pri" onClick={copy}>{ok ? t('copied') : t('copyEl')}</button></div></div>
}
export const download = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000) }
