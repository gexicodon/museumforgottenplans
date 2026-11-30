import { useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { api } from '../api.js'
import { EmptyState, ErrorState, fmt, IdeaCard, LoadingState, useApp } from '../components.jsx'

export function Auth({ mode }) {
  const reg = mode === 'register'
  const { user, setUser, toast } = useApp()
  const nav = useNavigate()
  const from = useLocation().state?.from || '/'
  const [f, setF] = useState({ name: '', email: '', password: '' })
  const [busy, setBusy] = useState(false)
  const [touched, setTouched] = useState(false)
  if (user) return <Navigate to={from} replace />
  const send = async (e) => {
    e.preventDefault(); setBusy(true)
    try { const r = await (reg ? api.register(f) : api.login(f)); setUser(r.user); nav(from, { replace: true }) } catch (er) { toast(er.message); setBusy(false) }
  }
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  return (
    <div className="page narrow">
      <h1 className="h">{reg ? 'Создать аккаунт' : 'Вход'}</h1>
      <form className="form" onSubmit={send}>
        {reg && <label>Имя на сайте<input required value={f.name} onBlur={() => setTouched(true)} onChange={set('name')} autoComplete="username" maxLength={24} aria-invalid={touched && f.name.trim().length < 2} /></label>}
        {touched && reg && f.name.length > 0 && f.name.trim().length < 2 && <p className="field-error" role="alert">Имя должно содержать минимум 2 символа.</p>}
        <label>Почта<input required type="email" value={f.email} onBlur={() => setTouched(true)} onChange={set('email')} autoComplete="email" /></label>
        <label>Пароль{reg && ' (от 8 символов)'}<input required type="password" minLength={reg ? 8 : undefined} value={f.password} onBlur={() => setTouched(true)} onChange={set('password')} autoComplete={reg ? 'new-password' : 'current-password'} aria-invalid={touched && reg && f.password.length > 0 && f.password.length < 8} /></label>
        {touched && reg && f.password.length > 0 && f.password.length < 8 && <p className="field-error" role="alert">Пароль должен содержать минимум 8 символов.</p>}
        <button className="btn big" disabled={busy}>{busy ? 'Минутку…' : reg ? 'Зарегистрироваться' : 'Войти'}</button>
        <p className="muted">{reg ? 'Уже есть аккаунт?' : 'Ещё нет аккаунта?'} <Link to={reg ? '/login' : '/register'} state={{ from }}>{reg ? 'Войти' : 'Создать'}</Link></p>
        {reg && <p className="muted">Имя видно, только если вы сами отключите анонимность у идеи или записи.</p>}
      </form>
    </div>
  )
}

export function Profile() {
  const { user } = useApp()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const load = () => {
    setError('')
    setData(null)
    setLoading(true)
    return api.profile()
      .then((result) => { setData(result); return result })
      .catch((e) => { setData(null); setError(e.message); return null })
      .finally(() => setLoading(false))
  }
  useEffect(() => { if (user) load() }, [user]) // eslint-disable-line
  if (!user) return <Navigate to="/login" state={{ from: '/profile' }} replace />
  return (
    <div className="page">
      <h1 className="h">{user.name}</h1>
      {user.admin && <p className="tag">Модератор</p>}
      {loading && !error && <LoadingState text="Открываем профиль…" />}
      {error && <ErrorState message={error} onRetry={load} />}
      {data && (
        <>
          <h2 className="h">Мои идеи на хранении</h2>
          {!data.ideas.length && <EmptyState title="На хранении пока пусто" action={<Link className="btn sm" to="/submit">Сдать первую идею</Link>} />}
          <div className="grid">{data.ideas.map((i) => <IdeaCard key={i.id} idea={i} reload={load} />)}</div>
          <h2 className="h">Идеи, которые я забрал</h2>
          {!data.taken.length && <EmptyState title="Вы пока ничего не забрали" action={<Link className="btn sm" to="/exhibition">Выбрать в экспозиции</Link>} />}
          <ul className="taken">{data.taken.map((t) => (
            <li key={t.id}><Link to={'/idea/' + t.idea_id}>{t.title}</Link><p>{t.text}</p><small>{fmt(t.at)}</small></li>
          ))}</ul>
        </>
      )}
    </div>
  )
}
