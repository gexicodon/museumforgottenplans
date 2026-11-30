import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api.js'
import { EmptyState, ErrorState, LoadingState, useApp } from '../components.jsx'

export function Halls() {
  const { user, toast } = useApp()
  const [halls, setHalls] = useState(null)
  const [ai, setAi] = useState(false)
  const [busy, setBusy] = useState(-1)
  const [error, setError] = useState('')
  const [configError, setConfigError] = useState('')
  const load = () => {
    setError('')
    setHalls(null)
    return api.halls()
      .then((result) => { setHalls(result); return result })
      .catch((e) => { setHalls(null); setError(e.message); return null })
  }
  const loadConfig = () => {
    setConfigError('')
    return api.config()
      .then((c) => { setAi(c.ai); return c })
      .catch((e) => { setConfigError(e.message); return null })
  }
  useEffect(() => { load(); loadConfig() }, [])
  const name = async (g, idx) => {
    setBusy(idx)
    try { const r = await api.nameHall(g.ids); setHalls((hs) => hs.map((x, i) => (i === idx ? { ...x, ai: r } : x))) } catch (e) { toast(e.message) }
    setBusy(-1)
  }
  return (
    <div className="page narrow">
      <h1 className="h">Залы сходств</h1>
      <p className="lead sm">Музей группирует идеи, которые говорят об одном и том же.{ai ? ' Claude называет зал и предлагает, как слить идеи в один проект.' : ''}</p>
      {configError && <ErrorState title="Не удалось проверить возможности ИИ" message={configError} onRetry={loadConfig} />}
      {error && <ErrorState message={error} onRetry={load} />}
      {!halls && !error && <LoadingState text="Ищем сходства…" />}
      {halls && !halls.length && <EmptyState title="Пока слишком мало похожих идей">Новые совпадения появятся по мере пополнения экспозиции.</EmptyState>}
      {halls?.map((g, idx) => (
        <section className="card ghost hall" key={g.ids.join('-')}>
          <h3>{g.ai?.title || `Зал ${idx + 1}`}</h3>
          <ul>{g.ideas.map((i) => <li key={i.id}><Link to={'/idea/' + i.id}>{i.title}</Link></li>)}</ul>
          {g.ai && <p className="out">{g.ai.merge}</p>}
          {ai && !g.ai && (user
            ? <button className="btn sm" disabled={busy === idx} onClick={() => name(g, idx)}>{busy === idx ? 'Думаю…' : 'Назвать зал и объединить идеи'}</button>
            : <p><Link to="/login">Войдите</Link>, чтобы Claude назвал зал.</p>)}
        </section>
      ))}
    </div>
  )
}

export function Mix() {
  const { user, toast } = useApp()
  const nav = useNavigate()
  const [state, setState] = useState(null)
  const [busy, setBusy] = useState(false)
  const spin = async () => {
    if (!user) return nav('/login', { state: { from: '/mix' } })
    setBusy(true); setState(null)
    try { const { a, b } = await api.pair(); setState({ a, b, res: await api.combine(a.id, b.id) }) } catch (e) { toast(e.message); setBusy(false); return }
    setBusy(false)
  }
  const save = async () => {
    const { a, res } = state
    try { const { id } = await api.add({ title: res.title.slice(0, 70), text: `${res.pitch} Первый шаг: ${res.first_step}`, cat: a.cat, anon: true }); nav('/idea/' + id) } catch (e) { toast(e.message) }
  }
  return (
    <div className="page narrow">
      <h1 className="h">Неожиданные сочетания</h1>
      <p className="lead sm">Музей берёт две идеи из разных разделов и ставит их рядом. Иногда из этого выходит новый проект.</p>
      <button className="btn big" onClick={spin} disabled={busy}>{busy ? 'Думаю…' : 'Столкнуть две идеи'}</button>
      {state && (
        <section className="card lit combo">
          <div className="pairs"><span>{state.a.title}</span><b>+</b><span>{state.b.title}</span></div>
          <h3>{state.res.title}</h3>
          <p>{state.res.pitch}</p>
          <p><b>Первый шаг:</b> {state.res.first_step}</p>
          <button className="btn alt sm" onClick={save}>Сдать сочетание как новую идею</button>
        </section>
      )}
    </div>
  )
}
