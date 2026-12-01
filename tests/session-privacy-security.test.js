import test from 'node:test'
import assert from 'node:assert/strict'
import Database from 'better-sqlite3'
import { createHash } from 'node:crypto'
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
    env: { ...process.env, NODE_ENV: 'production', PORT: String(port), DB_PATH: dbPath, ADMIN_USER_IDS: '' },
    stdio: 'ignore',
  })
  const base = `http://127.0.0.1:${port}`
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw new Error('Test server exited before becoming ready')
    try {
      if ((await fetch(base + '/api/auth/me')).ok) return { child, base }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  child.kill()
  throw new Error('Test server did not start')
}

async function stop(child) {
  if (child.exitCode === null) {
    const ended = once(child, 'exit')
    child.kill()
    await ended
  }
}

async function request(base, method, url, { body, cookie, forwardedProto } = {}) {
  const headers = {}
  if (body !== undefined) headers['content-type'] = 'application/json'
  if (cookie) headers.cookie = cookie
  if (forwardedProto) headers['x-forwarded-proto'] = forwardedProto
  const response = await fetch(base + url, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  })
  return {
    status: response.status,
    body: await response.json(),
    setCookie: response.headers.get('set-cookie'),
  }
}

async function withServer(run) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'museum-session-privacy-test-'))
  const dbPath = path.join(dir, 'test.db')
  let instance
  try {
    instance = await start(dbPath)
    await run({ ...instance, dbPath })
  } finally {
    if (instance) await stop(instance.child)
    await rm(dir, { recursive: true, force: true })
  }
}

async function register(base, name = 'Privacy Tester') {
  return request(base, 'POST', '/api/auth/register', {
    body: {
      name,
      email: `${name.toLowerCase().replaceAll(' ', '-')}@example.test`,
      password: 'password123',
    },
  })
}

function cookieValue(setCookie) {
  assert.ok(setCookie, 'response should set a session cookie')
  const match = setCookie.match(/^sid=([a-f0-9]{64});/)
  assert.ok(match, 'session cookie should contain a 256-bit hex token')
  return match[1]
}

function assertNoFields(value, forbiddenFields) {
  if (!value || typeof value !== 'object') return
  for (const [key, nested] of Object.entries(value)) {
    assert.ok(!forbiddenFields.includes(key.toLowerCase()), `unexpected private field: ${key}`)
    assertNoFields(nested, forbiddenFields)
  }
}

test('logout invalidates the previously issued session', async () => {
  await withServer(async ({ base }) => {
    const registration = await register(base)
    assert.equal(registration.status, 201)
    const cookie = registration.setCookie.split(';')[0]

    const logout = await request(base, 'POST', '/api/auth/logout', { body: {}, cookie })
    assert.equal(logout.status, 200)
    assert.match(logout.setCookie, /(?:^|;\s*)Max-Age=0(?:;|$)/i)
    assert.match(logout.setCookie, /(?:^|;\s*)Path=\/(?:;|$)/i)

    const me = await request(base, 'GET', '/api/auth/me', { cookie })
    assert.equal(me.status, 200)
    assert.equal(me.body.user, null)
    assert.equal((await request(base, 'GET', '/api/profile', { cookie })).status, 401)
  })
})

test('expired sessions do not authorize API requests', async () => {
  await withServer(async ({ base, dbPath }) => {
    const registration = await register(base)
    assert.equal(registration.status, 201)
    const token = cookieValue(registration.setCookie)
    const sessionId = createHash('sha256').update(token).digest('hex')

    const db = new Database(dbPath)
    try {
      const result = db.prepare('UPDATE sessions SET exp=? WHERE id=?').run(Date.now() - 1, sessionId)
      assert.equal(result.changes, 1, 'test must expire the session created in its temporary database')
    } finally {
      db.close()
    }

    const cookie = registration.setCookie.split(';')[0]
    const me = await request(base, 'GET', '/api/auth/me', { cookie })
    assert.equal(me.body.user, null)
    assert.equal((await request(base, 'GET', '/api/profile', { cookie })).status, 401)
  })
})

test('session cookies have the expected security and scope attributes', async () => {
  await withServer(async ({ base }) => {
    const registration = await request(base, 'POST', '/api/auth/register', {
      body: {
        name: 'Cookie Tester',
        email: 'cookie-tester@example.test',
        password: 'password123',
      },
      forwardedProto: 'https',
    })
    assert.equal(registration.status, 201)
    cookieValue(registration.setCookie)
    assert.match(registration.setCookie, /(?:^|;\s*)HttpOnly(?:;|$)/i)
    assert.match(registration.setCookie, /(?:^|;\s*)SameSite=Lax(?:;|$)/i)
    assert.match(registration.setCookie, /(?:^|;\s*)Path=\/(?:;|$)/i)
    assert.match(registration.setCookie, /(?:^|;\s*)Max-Age=2592000(?:;|$)/i)
    assert.match(registration.setCookie, /(?:^|;\s*)Secure(?:;|$)/i)
    assert.doesNotMatch(registration.setCookie, /(?:^|;\s*)Domain=/i)
  })
})

test('public API responses omit private account and session fields', async () => {
  await withServer(async ({ base }) => {
    const registration = await register(base, 'Public Author')
    assert.equal(registration.status, 201)
    const cookie = registration.setCookie.split(';')[0]
    const idea = await request(base, 'POST', '/api/ideas', {
      body: {
        title: 'Public API privacy',
        text: 'This idea is long enough to pass the server validation.',
        cat: 'Город',
        anon: false,
      },
      cookie,
    })
    assert.equal(idea.status, 201)

    const sequel = await request(base, 'POST', `/api/ideas/${idea.body.id}/sequels`, {
      body: {
        text: 'A public sequel with enough detail.',
        anon: false,
      },
      cookie,
    })
    assert.equal(sequel.status, 201)

    const forbiddenPublicFields = ['email', 'pass', 'password', 'sid', 'session', 'user_id', 'role', 'admin']
    const list = await request(base, 'GET', '/api/ideas')
    const item = list.body.find((entry) => entry.id === idea.body.id)
    assert.ok(item)
    assert.equal(item.by, 'Public Author')
    assertNoFields(item, forbiddenPublicFields)

    const detail = await request(base, 'GET', `/api/ideas/${idea.body.id}`)
    assert.equal(detail.status, 200)
    assert.equal(detail.body.sequels[0].by, 'Public Author')
    assertNoFields(detail.body, forbiddenPublicFields)

    const me = await request(base, 'GET', '/api/auth/me', { cookie })
    assert.equal(me.body.user.name, 'Public Author')
    assertNoFields(me.body.user, ['email', 'pass', 'password', 'sid', 'session'])
  })
})

test('anonymous idea authors are not disclosed by public endpoints', async () => {
  await withServer(async ({ base, dbPath }) => {
    const registration = await register(base, 'Anonymous Author')
    assert.equal(registration.status, 201)
    const userId = registration.body.user.id
    const cookie = registration.setCookie.split(';')[0]
    const idea = await request(base, 'POST', '/api/ideas', {
      body: {
        title: 'Anonymous API privacy',
        text: 'This anonymous idea has enough detail for publication.',
        cat: 'Искусство',
        anon: true,
      },
      cookie,
    })
    assert.equal(idea.status, 201)

    const db = new Database(dbPath, { readonly: true })
    try {
      const stored = db.prepare('SELECT user_id,anon FROM ideas WHERE id=?').get(idea.body.id)
      assert.equal(stored.user_id, userId)
      assert.equal(stored.anon, 1)
    } finally {
      db.close()
    }

    const list = await request(base, 'GET', '/api/ideas')
    const item = list.body.find((entry) => entry.id === idea.body.id)
    assert.ok(item)
    assert.equal(item.by, null)
    assertNoFields(item, ['email', 'pass', 'password', 'sid', 'session', 'user_id', 'author'])

    const detail = await request(base, 'GET', `/api/ideas/${idea.body.id}`)
    assert.equal(detail.status, 200)
    assert.equal(detail.body.by, null)
    assertNoFields(detail.body, ['email', 'pass', 'password', 'sid', 'session', 'user_id', 'author'])
  })
})
