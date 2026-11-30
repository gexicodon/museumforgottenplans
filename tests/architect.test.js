import test from 'node:test'
import assert from 'node:assert/strict'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { createArchitectServer } from '../server/architect-mcp.js'
import { architectAgent } from '../server/architect-agent.js'

const brief = {
  idea: { title: 'Карта звуков', text: 'Карта записей звуков исчезающих мест', category: 'Искусство' },
  skills: 'Python',
  hoursPerWeek: 5,
  budget: 0,
  outcome: 'Послушать записи на карте',
}
const toolNames = [
  'analyze_feasibility',
  'suggest_tech_stack',
  'break_into_tasks',
  'estimate_effort',
  'generate_mvp_plan',
]

test('MCP exposes five validated tools with structured JSON results', async () => {
  const server = createArchitectServer()
  const client = new Client({ name: 'test', version: '1' })
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()

  try {
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)])
    const names = (await client.listTools()).tools.map((tool) => tool.name)
    assert.equal(names.length, 5)
    assert.deepEqual([...names].sort(), [...toolNames].sort())

    for (const name of names) {
      const result = await client.callTool({ name, arguments: brief })
      assert.equal(result.isError, undefined, name)
      assert.equal(result.content[0].type, 'text', name)
      assert.doesNotThrow(() => JSON.parse(result.content[0].text), name)
    }

    const invalid = await client.callTool({
      name: 'estimate_effort',
      arguments: { ...brief, hoursPerWeek: 0 },
    })
    assert.equal(invalid.isError, true)
  } finally {
    await client.close()
    await server.close()
  }
})

test('local Architect executes all five MCP tools successfully', async () => {
  const plan = await architectAgent(brief)

  assert.equal(plan.mode, 'local')
  assert.equal(plan.toolHistory.length, 5)
  assert.deepEqual(
    [...new Set(plan.toolHistory.map((entry) => entry.name))].sort(),
    [...toolNames].sort(),
  )
  assert.ok(plan.toolHistory.every((entry) => entry.source === 'local'))
  assert.ok(plan.toolHistory.every((entry) => entry.status === 'success'))
  assert.deepEqual(
    [...new Set(plan.toolsUsed)].sort(),
    [...toolNames].sort(),
  )
})
