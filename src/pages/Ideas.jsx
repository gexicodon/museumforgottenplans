import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api, CATS } from '../api.js'
import { EmptyState, ErrorState, fmt, IdeaCard, LoadingState, useApp, useIdeas, useLike } from '../components.jsx'

export function Exhibition() {
  const [ideas, reload, ideasError] = useIdeas()
  const [sp, setSp] = useSearchParams()
  const [cat, setCat] = useState(CATS.includes(sp.get('cat')) ? sp.get('cat') : 'Все')
  const [q, setQ] = useState('')
  const [sort, setSort] = useState('new')
  useEffect(() => {
    setCat(CATS.includes(sp.get('cat')) ? sp.get('cat') : 'Все')
  }, [sp])
  const shown = useMemo(() => {
    let r = (ideas || []).filter((i) => (cat === 'Все' || i.cat === cat) && (i.title + i.text).toLowerCase().includes(q.toLowerCase()))
    if (sort === 'likes') r = [...r].sort((a, b) => b.likes - a.likes)
    if (sort === 'open') r = r.filter((i) => !i.sequels.length)
    if (sort === 'done') r = r.filter((i) => i.sequels.length)
    return r
  }, [ideas, cat, q, sort])
  return (
    <div className="page">
      <h1 className="h">Экспозиция</h1>
      <div className="filters">
        <input placeholder="Поиск по идеям" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Поиск" />
        <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Сортировка">
          <option value="new">Сначала новые</option>
          <option value="likes">Самые жалеемые</option>
          <option value="open">Ждут хозяина</option>
          <option value="done">Нашли продолжение</option>
        </select>
      </div>
      <div className="chips" aria-label="Фильтр по разделам">{['Все', ...CATS].map((c) => <button key={c} type="button" aria-pressed={cat === c} className={cat === c ? 'on' : ''} onClick={() => { setCat(c); setSp(c === 'Все' ? {} : { cat: c }) }}>{c}</button>)}</div>
      {ideasError && <ErrorState message={ideasError} onRetry={reload} />}
      {!ideas && !ideasError && <LoadingState text="Расставляем экспонаты…" />}
      {ideas && <div className="grid">{shown.map((i) => <IdeaCard key={i.id} idea={i} reload={reload} />)}</div>}
      {ideas && !shown.length && (
        <EmptyState
          title="Ничего не найдено"
          action={<Link className="btn alt sm" to="/submit">Сдать свою идею</Link>}
        >
          Сбросьте фильтры или поиск и попробуйте снова.
        </EmptyState>
      )}
    </div>
  )
}

export function IdeaPage() {
  const { id } = useParams()
  const { user, toast } = useApp()
  const nav = useNavigate()
  const [idea, setIdea] = useState(null)
  const [missing, setMissing] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [text, setText] = useState('')
  const [anon, setAnon] = useState(true)
  const [curator, setCurator] = useState(null)
  const [curating, setCurating] = useState(false)
  const reload = () => {
    setLoadError('')
    return api.idea(id).then((result) => { setIdea(result); setMissing(false) }).catch((e) => {
      setIdea(null)
      if (e.status === 404) setMissing(true)
      else setLoadError(e.message)
    })
  }
  useEffect(() => { reload() }, [id, user]) // eslint-disable-line
  const like = useLike(idea || { id }, reload)
  const run = (fn, after) => async () => { try { await fn(); after ? after() : await reload() } catch (e) { toast(e.message) } }
  if (missing) return <div className="page"><h1 className="h">Эту идею не нашли</h1><p>Возможно, её удалили или скрыли.</p><Link className="btn" to="/exhibition">К экспозиции</Link></div>
  if (loadError) return <div className="page narrow"><ErrorState title="Экспонат не загрузился" message={loadError} onRetry={reload} /></div>
  if (!idea) return <div className="page narrow"><LoadingState text="Открываем экспонат…" /></div>
  const submit = async (e) => {
    e.preventDefault()
    setSubmitting(true)
    try { await api.take(idea.id, { text, anon }); setText(''); await reload() } catch (er) { toast(er.message) } finally { setSubmitting(false) }
  }
  const done = idea.sequels.length > 0
  const askCurator = async () => {
    if (!user) return nav('/login', { state: { from: '/idea/' + idea.id } })
    setCurating(true)
    try {
      setCurator(await api.curate(idea.id))
    } catch (e) { toast(e.message) }
    setCurating(false)
  }
  return (
    <div className="page narrow">
      <Link to="/exhibition" className="back">← К экспозиции</Link>
      <article className={'card big ' + (done ? 'lit' : 'ghost')}>
        <span className="tag">{idea.cat}</span>
        <h1 className="h">{idea.title}</h1>
        <p className="body">{idea.text}</p>
        <div className="foot">
          <span>{idea.by || 'Аноним'}, {fmt(idea.at)}</span>
          <button className={'like' + (idea.liked ? ' on' : '')} onClick={like} aria-pressed={idea.liked}>♥ Жаль, что не сделано: {idea.likes}</button>
        </div>
      </article>

      <section className="card ghost curator">
        <h2 className="h" style={{ fontSize: '1.15rem', marginBottom: '0.5rem' }}>Агент-куратор</h2>
        <p className="lead sm" style={{ marginBottom: '0.75rem' }}>ИИ смотрит идею, похожие экспонаты и предлагает план воскрешения.</p>
        {!curator && (
          <button className="btn sm" disabled={curating} onClick={askCurator}>
            {curating ? 'Куратор думает…' : 'Спросить куратора'}
          </button>
        )}
        {curator && (
          <div className="curator-out">
            <p><b>Диагноз:</b> {curator.diagnosis}</p>
            <p><b>План воскрешения:</b></p>
            <ol>{(curator.revival_plan || []).map((s, i) => <li key={i}>{s}</li>)}</ol>
            <p><b>Микро-эксперимент:</b> {curator.micro_experiment}</p>
            <p><b>Риск:</b> {curator.risk}</p>
            {curator.suggested_combos?.length > 0 && (
              <>
                <p><b>Возможные сочетания:</b></p>
                <ul>
                  {curator.suggested_combos.map((c, i) => (
                    <li key={i}>
                      {c.with_id ? <Link to={'/idea/' + c.with_id}>{c.title || 'идея #' + c.with_id}</Link> : c.title}
                      {c.why && <> — {c.why}</>}
                    </li>
                  ))}
                </ul>
              </>
            )}
            <button className="btn alt sm" onClick={() => setCurator(null)} style={{ marginTop: '0.5rem' }}>Спросить снова</button>
          </div>
        )}
      </section>

      <p><Link className="btn alt" to={'/architect?idea=' + idea.id}>Составить технический план</Link></p>

      <h2 className="h">Что из этого вышло</h2>
      {!done && <p>Пока никто не забрал эту идею. Станьте первым.</p>}
      {idea.sequels.map((s) => (
        <div className="sequel" key={s.id}>
          <p>{s.text}</p>
          <small>{s.by || 'Аноним'}, {fmt(s.at)}</small>
          {(s.mine || user?.admin) && <button className="link" onClick={run(() => api.delSequel(s.id))}>Удалить</button>}
        </div>
      ))}
      {user ? (
        <form className="form" onSubmit={submit}>
          <h3>Забрать идею и показать результат</h3>
          <label>Что получилось или что вы собираетесь сделать
            <textarea rows={4} maxLength={1500} placeholder="Опишите конкретный шаг, реализацию или результат" value={text} onChange={(e) => setText(e.target.value)} aria-describedby="sequel-counter" />
          </label>
          <p id="sequel-counter" className="muted field-counter">{text.length}/1500</p>
          <label className="check"><input type="checkbox" checked={anon} onChange={(e) => setAnon(e.target.checked)} /> Не показывать моё имя</label>
          <button className="btn" disabled={text.trim().length < 10 || submitting}>{submitting ? 'Добавляю…' : 'Показать результат'}</button>
        </form>
      ) : <p><Link to="/login" state={{ from: '/idea/' + idea.id }}>Войдите</Link>, чтобы забрать идею.</p>}
      <div className="manage">
        {(idea.mine || user?.admin)
          ? <button className="link" onClick={() => confirm('Удалить идею навсегда?') && run(() => api.del(idea.id), () => nav('/exhibition'))()}>Удалить идею</button>
          : user && <button className="link" onClick={() => confirm('Пожаловаться на эту идею?') && run(() => api.report(idea.id), () => toast('Спасибо, жалоба принята'))()}>Пожаловаться</button>}
      </div>
    </div>
  )
}

export function Submit() {
  const { user, toast } = useApp()
  const nav = useNavigate()
  const [f, setF] = useState({ title: '', text: '', cat: CATS[0], anon: true })
  const [busy, setBusy] = useState(false)
  const [textTouched, setTextTouched] = useState(false)
  if (!user) return <Navigate to="/login" state={{ from: '/submit' }} replace />
  const ok = f.title.trim().length > 0 && f.text.trim().length >= 20
  const send = async (e) => {
    e.preventDefault(); setBusy(true)
    try { const { id } = await api.add(f); nav('/idea/' + id) } catch (er) { toast(er.message); setBusy(false) }
  }
  return (
    <div className="page narrow">
      <h1 className="h">Сдать идею на хранение</h1>
      <form className="form" onSubmit={send}>
        <label>Название<input required value={f.title} maxLength={70} onChange={(e) => setF({ ...f, title: e.target.value })} aria-describedby="title-counter" /></label>
        <p id="title-counter" className="muted field-counter">{f.title.length}/70</p>
        <label>Что это было и почему не вышло
          <textarea rows={7} maxLength={1500} value={f.text} onBlur={() => setTextTouched(true)} onChange={(e) => setF({ ...f, text: e.target.value })} aria-describedby={textTouched && f.text.trim().length < 20 ? 'idea-counter idea-error' : 'idea-counter'} aria-invalid={textTouched && f.text.trim().length < 20} />
        </label>
        <p id="idea-counter" className="muted field-counter">{f.text.length}/1500 · минимум 20 символов</p>
        {textTouched && f.text.trim().length < 20 && <p id="idea-error" className="field-error" role="alert">Опишите идею чуть подробнее — минимум 20 символов.</p>}
        <label>Раздел<select value={f.cat} onChange={(e) => setF({ ...f, cat: e.target.value })}>{CATS.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className="check"><input type="checkbox" checked={f.anon} onChange={(e) => setF({ ...f, anon: e.target.checked })} /> Опубликовать анонимно</label>
        <button className="btn big" disabled={!ok || busy}>{busy ? 'Отправляю…' : 'Передать в музей'}</button>
      </form>
    </div>
  )
}
