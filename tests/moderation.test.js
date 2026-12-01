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
import { MODERATION_MESSAGE } from '../server/moderation.js'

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
    if (child.exitCode !== null) throw new Error(`Test server exited: ${child.exitCode}`)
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

test('server moderation blocks profane ideas and sequels but accepts ordinary text', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'museum-moderation-test-'))
  const dbPath = path.join(dir, 'test.db')
  let instance
  let db
  try {
    instance = await start(dbPath)
    const user = await request(instance.base, 'POST', '/api/auth/register', {
      name: 'Moderation User',
      email: 'moderation-user@example.test',
      password: 'password123',
    })
    assert.equal(user.status, 201)

    for (const [title, text] of [
      ['Blocked body', 'Эта СУКА не должна пройти серверную проверку.'],
      ['Separated letters', 'Эта С.У.К.А не должна пройти серверную проверку.'],
      ['Repeated letters', 'Эта сууука не должна пройти серверную проверку.'],
      ['CУКA', 'В тексте нет запрещённых слов, но название должно быть отклонено.'],
    ]) {
      const response = await request(instance.base, 'POST', '/api/ideas', {
        title,
        text,
        cat: 'Город',
        anon: true,
      }, user.cookie)
      assert.equal(response.status, 400)
      assert.equal(response.data.error, MODERATION_MESSAGE)
    }

    const accepted = await request(instance.base, 'POST', '/api/ideas', {
      title: 'Страхование имущества',
      text: 'Пожалуйста, страхуй имущество заранее, чтобы защитить дом.',
      cat: 'Город',
      anon: true,
    }, user.cookie)
    assert.equal(accepted.status, 201)

    const rejectedSequel = await request(
      instance.base,
      'POST',
      `/api/ideas/${accepted.data.id}/sequels`,
      { text: 'СУКА, эта запись не должна сохраниться.' },
      user.cookie,
    )
    assert.equal(rejectedSequel.status, 400)
    assert.equal(rejectedSequel.data.error, MODERATION_MESSAGE)

    db = new Database(dbPath, { readonly: true })
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM ideas WHERE user_id=?').get(user.data.user.id).n, 1)
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sequels WHERE user_id=?').get(user.data.user.id).n, 0)
  } finally {
    if (db) db.close()
    if (instance) await stop(instance.child)
    await rm(dir, { recursive: true, force: true })
  }
})
