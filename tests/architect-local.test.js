import test from 'node:test'
import assert from 'node:assert/strict'
import { architectAgent } from '../server/architect-agent.js'

const toolNames = [
  'analyze_feasibility',
  'suggest_tech_stack',
  'break_into_tasks',
  'estimate_effort',
  'generate_mvp_plan',
]

function assertConsistentPlan(plan, hoursPerWeek) {
  assert.equal(plan.mode, 'local')
  assert.equal(plan.toolHistory.length, 5)
  assert.ok(plan.toolHistory.every((entry) => entry.source === 'local' && entry.status === 'success'))
  assert.deepEqual(
    [...new Set(plan.toolHistory.map((entry) => entry.name))].sort(),
    [...toolNames].sort(),
  )

  const stages = plan.tasks.stages
  const minHours = stages.reduce((total, stage) => total + stage.minHours, 0)
  const maxHours = stages.reduce((total, stage) => total + stage.maxHours, 0)
  assert.equal(plan.effort.minHours, minHours)
  assert.equal(plan.effort.maxHours, maxHours)
  assert.equal(plan.effort.minWeeks, +(minHours / hoursPerWeek).toFixed(1))
  assert.equal(plan.effort.maxWeeks, +(maxHours / hoursPerWeek).toFixed(1))
}

const mapBrief = {
  idea: { title: 'Карта звуков', text: 'Карта аудиозаписей исчезающих мест', category: 'Искусство' },
  skills: 'Начинаю изучать Python',
  hoursPerWeek: 4,
  budget: 0,
  outcome: 'Послушать записи на карте',
}
const businessBrief = {
  idea: { title: 'Подписка на ремонт вещей', text: 'Онлайн-заявки, платежи и ИИ-подбор мастера', category: 'Бизнес' },
  skills: 'JavaScript, React',
  hoursPerWeek: 10,
  budget: 60000,
  outcome: 'Пользователь оформляет заявку',
}

test('local planning is deterministic for the same brief', async () => {
  const first = await architectAgent(mapBrief)
  const second = await architectAgent(mapBrief)

  assert.deepEqual(second, first)
  assertConsistentPlan(first, mapBrief.hoursPerWeek)
})

test('different briefs change detected modules, stages and recommendations', async () => {
  const mapPlan = await architectAgent(mapBrief)
  const businessPlan = await architectAgent(businessBrief)

  assertConsistentPlan(mapPlan, mapBrief.hoursPerWeek)
  assertConsistentPlan(businessPlan, businessBrief.hoursPerWeek)
  assert.equal(mapPlan.feasibility.signals.map, true)
  assert.equal(mapPlan.feasibility.signals.audio, true)
  assert.equal(businessPlan.feasibility.signals.payments, true)
  assert.equal(businessPlan.feasibility.signals.ai, true)
  assert.notDeepEqual(mapPlan.tasks.stages, businessPlan.tasks.stages)
  assert.notDeepEqual(mapPlan.technology.stack, businessPlan.technology.stack)
  assert.notDeepEqual(mapPlan.feasibility.risks, businessPlan.feasibility.risks)
})

test('limited budget changes recommendations and effort for the same project', async () => {
  const fundedBrief = {
    idea: { title: 'Помощник для подписки', text: 'Платежи и ИИ-подбор рекомендаций', category: 'Бизнес' },
    skills: 'JavaScript',
    hoursPerWeek: 10,
    budget: 60000,
    outcome: 'Пользователь получает одну рекомендацию',
  }
  const constrainedBrief = { ...fundedBrief, budget: 0 }
  const funded = await architectAgent(fundedBrief)
  const constrained = await architectAgent(constrainedBrief)

  assertConsistentPlan(funded, fundedBrief.hoursPerWeek)
  assertConsistentPlan(constrained, constrainedBrief.hoursPerWeek)
  assert.notDeepEqual(constrained.technology.stack, funded.technology.stack)
  assert.notDeepEqual(constrained.tasks.stages, funded.tasks.stages)
  assert.ok(constrained.effort.maxHours < funded.effort.maxHours)
})

test('invalid briefs are rejected before planning', async () => {
  await assert.rejects(() => architectAgent({ ...mapBrief, hoursPerWeek: 0 }))
  await assert.rejects(() => architectAgent({ ...mapBrief, budget: -1 }))
  await assert.rejects(() => architectAgent({ ...mapBrief, skills: '   ' }))
  await assert.rejects(() => architectAgent({ ...mapBrief, unexpected: true }))
})
