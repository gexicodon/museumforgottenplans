import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../api.js'
import { EmptyState, ErrorState, LoadingState, useApp, useIdeas } from '../components.jsx'

export default function Architect() {
  const { user } = useApp(), [ideas, reloadIdeas, ideasError] = useIdeas(), [query] = useSearchParams()
  const [form, setForm] = useState({ ideaId: query.get('idea') || '', skills: '', hoursPerWeek: '', budget: '', outcome: '' })
  const [result, setResult] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const change = (key) => (e) => setForm({ ...form, [key]: e.target.value })
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError(''); setResult(null)
    try { setResult(await api.architect({ ...form, ideaId: Number(form.ideaId), hoursPerWeek: Number(form.hoursPerWeek), budget: Number(form.budget) })) }
    catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  return <div className="page narrow">
    <h1 className="h">Локальный проектный план</h1>
    <p className="lead sm">Преобразуйте идею в первый практический план. Здесь используются детерминированные правила проекта: учитываются навыки, доступное время, бюджет и желаемый результат. Данные не передаются внешней модели или провайдеру.</p>
    <aside className="architect-local-note" aria-label="Как работает локальный расчёт">
      <strong>Как считается план</strong>
      <span>Оценка реализуемости, MVP, технологии, трудозатраты и риски формируются на этом сайте по фиксированным правилам.</span>
    </aside>
    {!user ? <EmptyState title="Нужен аккаунт" action={<Link className="btn sm" to="/login" state={{ from: '/architect' }}>Войти</Link>} /> :
      ideasError ? <ErrorState message={ideasError} onRetry={reloadIdeas} /> :
      !ideas ? <LoadingState text="Готовим экспонаты для планирования…" /> :
      !ideas.length ? <EmptyState title="Нет идей для планирования" action={<Link className="btn sm" to="/submit">Сдать идею</Link>} /> :
      <form className="form" onSubmit={submit}>
      <label>Идея<select required value={form.ideaId} onChange={change('ideaId')}><option value="">Выберите экспонат</option>{ideas?.map((i) => <option key={i.id} value={i.id}>{i.title}</option>)}</select></label>
      <label>Технические навыки<textarea required maxLength={500} rows={3} value={form.skills} onChange={change('skills')} placeholder="Например: начинаю изучать Python" /></label>
      <label>Часов в неделю<input required type="number" min="1" max="168" step="any" value={form.hoursPerWeek} onChange={change('hoursPerWeek')} /></label>
      <label>Бюджет, ₽<input required type="number" min="0" max="100000000" step="any" value={form.budget} onChange={change('budget')} /></label>
      <label>Желаемый результат<textarea required maxLength={500} rows={3} value={form.outcome} onChange={change('outcome')} placeholder="Что должен уметь первый результат?" /></label>
      <button className="btn" disabled={busy || !ideas?.length}>{busy ? 'Составляю план…' : 'Составить план'}</button>
      {error && <p role="alert">{error}</p>}
    </form>}
    {result && <section className="card lit architect-result" aria-live="polite">
      <header className="architect-result-header">
        <div>
          <p className="architect-mode-label">Локальный расчёт</p>
          <h2>План: {result.idea?.title || 'выбранная идея'}</h2>
        </div>
        <button type="button" className="btn sm architect-print" onClick={() => window.print()}>Печать</button>
      </header>
      {result.notice && <p className="architect-notice" role="status">{result.notice}</p>}
      <section className="architect-plan-block architect-first-action" aria-labelledby="first-action-title">
        <h3 id="first-action-title">Первое действие</h3>
        <p>{result.mvp?.firstAction || 'Начните с определения минимального сценария для проверки идеи.'}</p>
      </section>
      <section className="architect-plan-block" aria-labelledby="mvp-title">
        <h3 id="mvp-title">Первая версия (MVP)</h3>
        {result.mvp?.goal && <p>{result.mvp.goal}</p>}
        {result.mvp?.scenario && <p><b>Сценарий проверки:</b> {result.mvp.scenario}</p>}
        {result.mvp?.included?.length > 0 && <><h4>Что включить</h4><ul>{result.mvp.included.map((x, i) => <li key={`${x}-${i}`}>{x}</li>)}</ul></>}
        {result.mvp?.excluded?.length > 0 && <p><b>Пока вне рамок:</b> {result.mvp.excluded.join(', ')}</p>}
      </section>
      {result.tasks?.stages?.length > 0 && <section className="architect-plan-block" aria-labelledby="stages-title">
        <h3 id="stages-title">Этапы с контрольными точками</h3>
        <ol className="architect-stages">
          {result.tasks.stages.map((stage, i) => (
            <li key={stage.name || i} className="architect-stage">
              <div className="architect-stage-heading">
                <h4>{stage.priority ? `${stage.priority}: ` : ''}{stage.name || `Этап ${i + 1}`}</h4>
                {(stage.minHours != null || stage.maxHours != null) && <span>{stage.minHours ?? 0}–{stage.maxHours ?? stage.minHours ?? 0} ч</span>}
              </div>
              {stage.tasks?.length > 0 && <ul>{stage.tasks.map((x, taskIndex) => <li key={`${x}-${taskIndex}`}>{x}</li>)}</ul>}
              {stage.checkpoint ? <p className="architect-checkpoint"><b>Критерий готовности:</b> {stage.checkpoint}</p> : <p className="architect-checkpoint is-implied"><b>Критерий готовности:</b> этап завершён, когда перечисленные задачи проверены вручную.</p>}
            </li>
          ))}
        </ol>
      </section>}
      {result.effort && <section className="architect-plan-block" aria-labelledby="effort-title">
        <h3 id="effort-title">Оценка трудозатрат</h3>
        <p><b>{result.effort.minHours}–{result.effort.maxHours} часов</b>, примерно {result.effort.minWeeks}–{result.effort.maxWeeks} недель.</p>
        {result.effort.basis && <p className="architect-muted">{result.effort.basis}</p>}
      </section>}
      <section className="architect-plan-block" aria-labelledby="assumptions-title">
        <h3 id="assumptions-title">Допущения и реализация</h3>
        {result.feasibility?.complexity && <p><b>Сложность:</b> {result.feasibility.complexity}</p>}
        {result.feasibility?.explanation && <p>{result.feasibility.explanation}</p>}
        {result.feasibility?.assumptions?.length > 0 && <><h4>Допущения</h4><ul>{result.feasibility.assumptions.map((x, i) => <li key={`${x}-${i}`}>{x}</li>)}</ul></>}
        {result.technology?.stack?.length > 0 && <><h4>Технологии</h4><ul>{result.technology.stack.map((x, i) => <li key={`${x.part}-${i}`}><b>{x.part}: {x.technology}.</b> {x.reason}</li>)}</ul></>}
        {result.technology?.budgetNote && <p>{result.technology.budgetNote}</p>}
      </section>
      {result.feasibility?.risks?.length > 0 && <section className="architect-plan-block" aria-labelledby="risks-title">
        <h3 id="risks-title">Риски</h3>
        <ul>{result.feasibility.risks.map((x, i) => <li key={`${x}-${i}`}>{x}</li>)}</ul>
      </section>}
      {result.toolHistory?.length > 0 && <details className="architect-plan-details">
        <summary>Составляющие локального расчёта</summary>
        <ul>{result.toolHistory.map((item, i) => <li key={`${item.name}-${i}`}>{item.name}: {item.status === 'success' ? 'рассчитано' : 'не рассчитано'}</li>)}</ul>
      </details>}
    </section>}
  </div>
}
