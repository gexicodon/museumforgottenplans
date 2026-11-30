import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { briefSchema, createArchitectServer, outputSchemas } from './architect-mcp.js'

function validateEffort(plan, brief) {
  const stages = plan.tasks.stages
  const minHours = stages.reduce((total, stage) => total + stage.minHours, 0)
  const maxHours = stages.reduce((total, stage) => total + stage.maxHours, 0)
  const roundedWeeks = (hours) => +(hours / brief.hoursPerWeek).toFixed(1)
  if (stages.some((stage) => stage.minHours > stage.maxHours) ||
      plan.effort.minHours !== minHours || plan.effort.maxHours !== maxHours ||
      plan.effort.minWeeks !== roundedWeeks(minHours) ||
      plan.effort.maxWeeks !== roundedWeeks(maxHours)) {
    throw new Error('Итоговая оценка не совпадает с этапами')
  }
  return plan
}

export async function architectAgent(input) {
  const brief = briefSchema.parse(input)
  const server = createArchitectServer()
  const client = new Client({ name: 'architect-agent', version: '2.0.0' })
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  const history = []

  try {
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)])
    const available = (await client.listTools()).tools
    const allowed = new Map(available.map((tool) => [tool.name, tool]))

    async function callTool(name) {
      if (!allowed.has(name)) throw new Error('Неизвестный инструмент')
      const entry = { name, source: 'local', status: 'error' }
      history.push(entry)
      const result = await client.callTool({ name, arguments: brief })
      if (result.isError || result.content?.[0]?.type !== 'text') throw new Error('Ошибка MCP-инструмента')
      const value = outputSchemas[name].parse(JSON.parse(result.content[0].text))
      entry.status = 'success'
      return value
    }

    const results = {}
    for (const name of [
      'analyze_feasibility',
      'generate_mvp_plan',
      'suggest_tech_stack',
      'break_into_tasks',
      'estimate_effort',
    ]) {
      results[name] = await callTool(name)
    }

    const plan = validateEffort({
      feasibility: results.analyze_feasibility,
      mvp: results.generate_mvp_plan,
      technology: results.suggest_tech_stack,
      tasks: results.break_into_tasks,
      effort: results.estimate_effort,
    }, brief)

    return {
      mode: 'local',
      notice: 'План составлен локально по детерминированным правилам; все этапы и оценки можно проверить.',
      idea: { title: brief.idea.title, text: brief.idea.text },
      ...plan,
      toolsUsed: history.filter((entry) => entry.status === 'success').map((entry) => entry.name),
      toolHistory: history,
    }
  } finally {
    await client.close()
    await server.close()
  }
}
