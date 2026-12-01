import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from './api.js'

export const AppCtx = createContext(null)
export const useApp = () => useContext(AppCtx)
export const fmt = (t) => new Date(t).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })

export function useIdeas() {
  const { user } = useApp()
  const [ideas, setIdeas] = useState(null)
  const [error, setError] = useState('')
  const requestId = useRef(0)
  const reload = useCallback(async () => {
    const request = ++requestId.current
    setError('')
    try {
      const result = await api.ideas()
      if (request === requestId.current) setIdeas(result)
      return result
    } catch (e) {
      if (request === requestId.current) {
        setIdeas(null)
        setError(e.message)
      }
      return null
    }
  }, [])
  useEffect(() => {
    reload()
    return () => { requestId.current++ }
  }, [reload, user])
  return [ideas, reload, error]
}

export function LoadingState({ text = 'Загружаю…' }) {
  return (
    <div className="state loading-state" role="status" aria-live="polite">
      <span className="loading-mark" aria-hidden="true" />
      <p>{text}</p>
    </div>
  )
}

export function ErrorState({ title = 'Не удалось загрузить', message, onRetry }) {
  return (
    <div className="state error-state" role="alert">
      <h2>{title}</h2>
      {message && <p>{message}</p>}
      {onRetry && <button type="button" className="btn alt sm" onClick={onRetry}>Повторить</button>}
    </div>
  )
}

export function EmptyState({ title, children, action }) {
  return (
    <div className="state empty-state">
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </div>
  )
}

export function useLike(idea, reload) {
  const { user, toast } = useApp(), nav = useNavigate()
  return async () => {
    if (!user) return nav('/login', { state: { from: '/idea/' + idea.id } })
    try { await api.like(idea.id); await reload() } catch (e) { toast(e.message) }
  }
}

export function IdeaCard({ idea, reload }) {
  const like = useLike(idea, reload)
  const done = idea.sequels.length > 0
  return (
    <article className={'card reveal ' + (done ? 'lit' : 'ghost')}>
      <div className="row2"><span className="tag">{idea.cat}</span><span className="inv">№ {String(idea.id).padStart(4, '0')}</span></div>
      <h3><Link to={`/idea/${idea.id}`}>{idea.title}</Link></h3>
      <p className="clamp">{idea.text}</p>
      {done && <p className="out"><b>Что вышло:</b> {idea.sequels[0].text}</p>}
      <div className="foot">
        <span>{idea.by || 'Аноним'}, {fmt(idea.at)}</span>
        <button className={'like' + (idea.liked ? ' on' : '')} onClick={like} aria-pressed={idea.liked} title="Жаль, что не сделано">♥ {idea.likes}</button>
      </div>
    </article>
  )
}

export function useReveal() {
  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const io = !reducedMotion && 'IntersectionObserver' in window
      ? new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target) } }), { threshold: 0.1 })
      : null
    const scan = () => document.querySelectorAll('.reveal:not(.in):not([data-o])').forEach((el) => {
      el.dataset.o = 1
      if (io) io.observe(el)
      else el.classList.add('in')
    })
    scan()
    const mo = new MutationObserver(scan)
    mo.observe(document.body, { childList: true, subtree: true })
    return () => { io?.disconnect(); mo.disconnect() }
  }, [])
}

export function CountUp({ to }) {
  const [n, setN] = useState(0)
  const raf = useRef()
  useEffect(() => {
    const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (motionPreference.matches) {
      setN(to)
      return
    }
    const t0 = performance.now()
    const finish = () => { cancelAnimationFrame(raf.current); setN(to) }
    const tick = (t) => { const k = Math.min(1, (t - t0) / 1200); setN(Math.round(to * (1 - (1 - k) ** 3))); if (k < 1) raf.current = requestAnimationFrame(tick) }
    const onPreferenceChange = (e) => { if (e.matches) finish() }
    motionPreference.addEventListener('change', onPreferenceChange)
    raf.current = requestAnimationFrame(tick)
    return () => {
      motionPreference.removeEventListener('change', onPreferenceChange)
      cancelAnimationFrame(raf.current)
    }
  }, [to])
  return n
}
