import test from 'node:test'
import assert from 'node:assert/strict'
import Database from 'better-sqlite3'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { loadSequelsByIdea, openDatabase } from '../server/database.js'

test('database initialization preserves existing data and is repeatable', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'museum-db-init-'))
  const file = path.join(dir, 'test.db')
  try {
    let db = new Database(file)
    db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY, name TEXT UNIQUE COLLATE NOCASE NOT NULL, email TEXT UNIQUE COLLATE NOCASE NOT NULL, pass TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE ideas(id INTEGER PRIMARY KEY, title TEXT NOT NULL, text TEXT NOT NULL, cat TEXT NOT NULL, user_id INTEGER, anon INTEGER DEFAULT 1, at INTEGER NOT NULL, hidden INTEGER DEFAULT 0);
      INSERT INTO users VALUES(1,'Sample','sample@example.test','synthetic',1);
      INSERT INTO ideas(id,title,text,cat,user_id,at) VALUES(12,'Existing','Text','City',1,1);`)
    db.close()
    for (let i = 0; i < 2; i++) {
      db = openDatabase(file, new Set(['1']))
      assert.equal(db.prepare('SELECT title FROM ideas WHERE id=12').get().title, 'Existing')
      assert.equal(db.prepare('SELECT COUNT(*) n FROM ideas').get().n, 1)
      assert.equal(db.prepare('SELECT role FROM users WHERE id=1').get().role, 'admin')
      assert.equal(db.prepare('SELECT COUNT(*) n FROM role_audit').get().n, 1)
      assert.equal(db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE type='index' AND name='idx_sequels_idea_at'").get().n, 1)
      db.close()
    }
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('failed role initialization rolls back schema change on an isolated database', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'museum-db-rollback-'))
  const file = path.join(dir, 'test.db')
  try {
    assert.throws(() => openDatabase(file, new Set(['999'])), /existing users/)
    const db = new Database(file)
    assert.equal(db.pragma('table_info(users)').some((column) => column.name === 'role'), false)
    assert.equal(db.prepare("SELECT count(*) n FROM sqlite_master WHERE type='table' AND name='role_bootstrap'").get().n, 0)
    db.close()
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('idea-scoped sequel lookup uses its index and preserves the previous result order', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'museum-sequel-query-'))
  const file = path.join(dir, 'test.db')
  let db
  try {
    db = openDatabase(file)
    const insertIdea = db.prepare('INSERT INTO ideas(id,title,text,cat,at) VALUES(?,?,?,?,?)')
    const insertSequel = db.prepare('INSERT INTO sequels(idea_id,text,at) VALUES(?,?,?)')
    const ids = Array.from({ length: 501 }, (_, i) => 1001 + i)
    for (const id of [...ids, 2000]) insertIdea.run(id, `Idea ${id}`, 'Test idea', 'Test', id)
    insertSequel.run(ids[0], 'Later', 20)
    insertSequel.run(ids[0], 'Earlier', 10)
    insertSequel.run(ids[499], 'Before batch boundary', 30)
    insertSequel.run(ids[500], 'After batch boundary', 40)
    insertSequel.run(2000, 'Unrelated sequel', 50)

    const projection = 'SELECT s.id,s.idea_id,s.text,s.at,s.anon,s.user_id,u.name FROM sequels s LEFT JOIN users u ON u.id=s.user_id'
    const previous = db.prepare(`${projection} ORDER BY s.at`).all()
    const requestedIdeas = ids.map((id) => ({ id }))
    const statements = []
    const queryDb = {
      prepare(sql) {
        statements.push(sql)
        return db.prepare(sql)
      },
    }
    const sequelsByIdea = loadSequelsByIdea(queryDb, requestedIdeas)
    assert.equal(statements.length, 2, '501 ideas must be queried in two batches')
    assert.deepEqual(statements.map((sql) => (sql.match(/\?/g) || []).length), [500, 1])
    assert.deepEqual(sequelsByIdea.get(ids[0]), previous.filter((sequel) => sequel.idea_id === ids[0]))
    assert.deepEqual(sequelsByIdea.get(ids[499]), previous.filter((sequel) => sequel.idea_id === ids[499]))
    assert.deepEqual(sequelsByIdea.get(ids[500]), previous.filter((sequel) => sequel.idea_id === ids[500]))
    assert.equal(sequelsByIdea.has(2000), false)
    assert.deepEqual(loadSequelsByIdea(queryDb, []), new Map())
    assert.equal(statements.length, 2, 'empty idea lists must not issue an invalid IN query')

    const previousPlan = db.prepare(`EXPLAIN QUERY PLAN ${projection} ORDER BY s.at`).all()
    const updatedPlan = db.prepare(`EXPLAIN QUERY PLAN ${projection} WHERE s.idea_id IN (?,?) ORDER BY s.idea_id,s.at`).all(ids[0], ids[500])
    assert.ok(previousPlan.some((step) => step.detail.includes('SCAN s')))
    assert.ok(updatedPlan.some((step) => step.detail.includes('SEARCH s USING INDEX idx_sequels_idea_at')))
    assert.ok(!updatedPlan.some((step) => step.detail.includes('USE TEMP B-TREE FOR ORDER BY')))
    console.log('Previous sequel plan:', previousPlan.map((step) => step.detail))
    console.log('Idea-scoped sequel plan:', updatedPlan.map((step) => step.detail))
  } finally {
    if (db) db.close()
    await rm(dir, { recursive: true, force: true })
  }
})
