import Database from 'better-sqlite3'
import fs from 'node:fs'
import path from 'node:path'
import { initializeRoles } from './admin.js'

const DAY = 864e5

export function loadSequelsByIdea(db, ideas) {
  const sequelsByIdea = new Map()
  for (let start = 0; start < ideas.length; start += 500) {
    const batch = ideas.slice(start, start + 500)
    const placeholders = batch.map(() => '?').join(',')
    const sequels = db.prepare(`SELECT s.id,s.idea_id,s.text,s.at,s.anon,s.user_id,u.name
      FROM sequels s LEFT JOIN users u ON u.id=s.user_id
      WHERE s.idea_id IN (${placeholders}) ORDER BY s.idea_id,s.at`).all(...batch.map((idea) => idea.id))
    for (const sequel of sequels) {
      const group = sequelsByIdea.get(sequel.idea_id)
      if (group) group.push(sequel)
      else sequelsByIdea.set(sequel.idea_id, [sequel])
    }
  }
  return sequelsByIdea
}

export function openDatabase(dbPath, configuredIds = new Set()) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true })
  const db = new Database(dbPath)
  try {
    db.pragma('journal_mode = WAL')
    db.exec(`
    CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT UNIQUE COLLATE NOCASE NOT NULL, email TEXT UNIQUE COLLATE NOCASE NOT NULL, pass TEXT NOT NULL, at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, exp INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS ideas(id INTEGER PRIMARY KEY, title TEXT NOT NULL, text TEXT NOT NULL, cat TEXT NOT NULL, user_id INTEGER, anon INTEGER DEFAULT 1, at INTEGER NOT NULL, hidden INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS likes(idea_id INTEGER, user_id INTEGER, PRIMARY KEY(idea_id, user_id));
    CREATE TABLE IF NOT EXISTS reports(idea_id INTEGER, user_id INTEGER, PRIMARY KEY(idea_id, user_id));
    CREATE TABLE IF NOT EXISTS sequels(id INTEGER PRIMARY KEY, idea_id INTEGER NOT NULL, user_id INTEGER, anon INTEGER DEFAULT 1, text TEXT NOT NULL, at INTEGER NOT NULL);`)
    db.exec('CREATE INDEX IF NOT EXISTS idx_sequels_idea_at ON sequels(idea_id, at)')

    initializeRoles(db, configuredIds)

    if (!db.prepare('SELECT 1 FROM ideas').get()) {
      const ins = db.prepare('INSERT INTO ideas(title,text,cat,at) VALUES(?,?,?,?)'), now = Date.now()
      ;[
        ['Библиотека соседских навыков', 'Доска в подъезде, где каждый пишет, чему может научить за чашку чая: чинить велосипед, играть на укулеле. Не хватило смелости повесить первую записку.', 'Город'],
        ['Карта звуков исчезающих мест', 'Записывать звук мест, которые скоро снесут: рынок, проходной двор, старый вокзал, и собрать их в звуковую карту.', 'Искусство'],
        ['Тихий поезд', 'Вагон без телефонов и разговоров, только книги, окна и чай. Ночной маршрут между двумя северными городами.', 'Путешествия'],
        ['Абонемент на починку вещей', 'Подписка: раз в месяц мастер забирает сломанную вещь, чинит и возвращает. Против культуры «проще купить новое».', 'Бизнес'],
        ['Городские часы тишины', 'Час в неделю на одном районе отключают музыку из кафе, стройку и рекламные экраны, чтобы люди услышали свою улицу.', 'Город'],
      ].forEach(([t, x, c], i) => ins.run(t, x, c, now - (i + 1) * 9 * DAY))
      db.prepare('INSERT INTO sequels(idea_id,text,at) VALUES(1,?,?)').run('Повесили доску в двух домах. За месяц записалось 17 человек, самый популярный навык — ремонт стиральных машин.', now - 3 * DAY)
    }
    return db
  } catch (error) {
    db.close()
    throw error
  }
}
