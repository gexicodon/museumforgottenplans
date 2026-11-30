import test from 'node:test'
import assert from 'node:assert/strict'
import Database from 'better-sqlite3'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import net from 'node:net'
import { fileURLToPath } from 'node:url'

const serverFile = fileURLToPath(new URL('../server/index.js', import.meta.url))

async function start(dbPath) {
  const socket = net.createServer().listen(0, '127.0.0.1')
  await once(socket, 'listening')
  const port = socket.address().port
  await new Promise((resolve) => socket.close(resolve))
  const child = spawn(process.execPath, [serverFile], {
    env: { ...process.env, NODE_ENV: 'production', PORT: String(port), DB_PATH: dbPath, ADMIN_USER_IDS: '', ANTHROPIC_API_KEY: '' },
    stdio: 'ignore',
  })
  const base = `http://127.0.0.1:${port}`
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw new Error(`Test server exited: ${child.exitCode}`)
    try {
      if ((await fetch(base + '/api/config')).ok) return { child, base }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  child.kill()
  throw new Error('Test server did not start')
}

async function stop(child) {
  if (child.exitCode === null) {
    const done = once(child, 'exit')
    child.kill()
    await done
  }
}

async function request(base, method, url, body, cookie) {
  const headers = { 'content-type': 'application/json' }
  if (cookie) headers.cookie = cookie
  const response = await fetch(base + url, {
    method,
    headers,
    ...(method === 'GET' ? {} : { body: JSON.stringify(body || {}) }),
  })
  return { status: response.status, data: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] }
}

async function register(base, name, email) {
  return request(base, 'POST', '/api/auth/register', { name, email, password: 'password123' })
}

test('report rejects malformed and nonexistent IDs without hiding a valid idea', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'museum-report-invalid-test-'))
  const dbPath = path.join(dir, 'test.db')
  let instance
  try {
    instance = await start(dbPath)
    const owner = await register(instance.base, 'Report Owner', 'report-owner@example.test')
    const reporter = await register(instance.base, 'Report User', 'report-user@example.test')
    assert.equal(owner.status, 201)
    assert.equal(reporter.status, 201)

    const idea = await request(
      instance.base,
      'POST',
      '/api/ideas',
      { title: 'Report invalid ID', text: 'This idea has enough detail for report validation.', cat: 'Город', anon: true },
      owner.cookie,
    )
    assert.equal(idea.status, 201)

    for (const id of ['0', '-1', '1.5', 'abc', '999999']) {
      const response = await request(instance.base, 'POST', `/api/ideas/${id}/report`, {}, reporter.cookie)
      assert.equal(response.status, 404, `unexpected status for report ID ${id}`)
    }

    assert.equal((await request(instance.base, 'GET', `/api/ideas/${idea.data.id}`)).status, 200)
  } finally {
    if (instance) await stop(instance.child)
    await rm(dir, { recursive: true, force: true })
  }
})

test('report threshold uses distinct accounts and duplicate reports are idempotent', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'museum-report-threshold-test-'))
  const dbPath = path.join(dir, 'test.db')
  let instance
  let db
  try {
    instance = await start(dbPath)
    const owner = await register(instance.base, 'Threshold Owner', 'threshold-owner@example.test')
    const first = await register(instance.base, 'Threshold First', 'threshold-first@example.test')
    const second = await register(instance.base, 'Threshold Second', 'threshold-second@example.test')
    const third = await register(instance.base, 'Threshold Third', 'threshold-third@example.test')
    assert.equal(owner.status, 201)
    assert.equal(first.status, 201)
    assert.equal(second.status, 201)
    assert.equal(third.status, 201)

    const idea = await request(
      instance.base,
      'POST',
      '/api/ideas',
      { title: 'Report threshold', text: 'This idea is used to verify the report threshold atomically.', cat: 'Наука', anon: true },
      owner.cookie,
    )
    assert.equal(idea.status, 201)
    const ideaId = idea.data.id

    assert.equal((await request(instance.base, 'POST', `/api/ideas/${ideaId}/report`, {}, first.cookie)).status, 200)
    assert.equal((await request(instance.base, 'POST', `/api/ideas/${ideaId}/report`, {}, first.cookie)).status, 200)
    assert.equal((await request(instance.base, 'POST', `/api/ideas/${ideaId}/report`, {}, second.cookie)).status, 200)
    assert.equal((await request(instance.base, 'GET', `/api/ideas/${ideaId}`)).status, 200)

    assert.equal((await request(instance.base, 'POST', `/api/ideas/${ideaId}/report`, {}, third.cookie)).status, 200)
    assert.equal((await request(instance.base, 'GET', `/api/ideas/${ideaId}`)).status, 404)
    assert.equal((await request(instance.base, 'POST', `/api/ideas/${ideaId}/report`, {}, owner.cookie)).status, 404)

    db = new Database(dbPath, { readonly: true })
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM reports WHERE idea_id=?').get(ideaId).n, 3)
  } finally {
    if (db) db.close()
    if (instance) await stop(instance.child)
    await rm(dir, { recursive: true, force: true })
  }
})
