'use strict'

const { DatabaseSync } = require('node:sqlite')
const { mkdirSync } = require('node:fs')
const fs = require('node:fs/promises')
const path = require('node:path')
const { randomUUID } = require('node:crypto')
const { readZip, writeZip, makeBundle, statOrNull } = require('./bundles.cjs')

function createStore(root) {
  const packs = path.join(root, 'bundles')
  mkdirSync(packs, { recursive: true })
  const db = new DatabaseSync(path.join(root, 'skill-dock.sqlite'))
  db.exec(
    'PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;' +
    'CREATE TABLE IF NOT EXISTS settings (id TEXT PRIMARY KEY, value TEXT NOT NULL);' +
    'CREATE TABLE IF NOT EXISTS bundles (id TEXT PRIMARY KEY, data TEXT NOT NULL);' +
    'CREATE TABLE IF NOT EXISTS library (id TEXT PRIMARY KEY, name TEXT NOT NULL, hash TEXT NOT NULL REFERENCES bundles(id), data TEXT NOT NULL);' +
    'CREATE INDEX IF NOT EXISTS library_name ON library(name);' +
    'CREATE TABLE IF NOT EXISTS installs (id TEXT PRIMARY KEY, data TEXT NOT NULL);' +
    'CREATE TABLE IF NOT EXISTS operations (id TEXT PRIMARY KEY, data TEXT NOT NULL);' +
    'CREATE TABLE IF NOT EXISTS catalog_cache (id TEXT PRIMARY KEY, saved INTEGER NOT NULL, data TEXT NOT NULL);' +
    'CREATE TABLE IF NOT EXISTS skill_activity (id TEXT PRIMARY KEY, data TEXT NOT NULL, favorite_at INTEGER NOT NULL, viewed_at INTEGER NOT NULL);' +
    'CREATE TABLE IF NOT EXISTS git_repos (id TEXT PRIMARY KEY, data TEXT NOT NULL, secret TEXT);' +
    'CREATE TABLE IF NOT EXISTS git_install_events (id TEXT PRIMARY KEY, repo_id TEXT NOT NULL, skill_id TEXT NOT NULL);' +
    'CREATE INDEX IF NOT EXISTS git_install_skill ON git_install_events(repo_id, skill_id);'
  )
  const statements = {
    getSetting: db.prepare('SELECT value FROM settings WHERE id=?'),
    setSetting: db.prepare('INSERT INTO settings VALUES(?,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value'),
    getBundle: db.prepare('SELECT data FROM bundles WHERE id=?'),
    putBundle: db.prepare('INSERT OR IGNORE INTO bundles VALUES(?,?)'),
    getLibrary: db.prepare('SELECT data FROM library WHERE id=?'),
    byName: db.prepare('SELECT data FROM library WHERE name=? ORDER BY rowid'),
    listLibrary: db.prepare('SELECT data FROM library ORDER BY rowid'),
    saveLibrary: db.prepare('INSERT INTO library VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET hash=excluded.hash,data=excluded.data'),
    getInstall: db.prepare('SELECT data FROM installs WHERE id=?'),
    listInstalls: db.prepare('SELECT data FROM installs'),
    putInstall: db.prepare('INSERT INTO installs VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data'),
    deleteInstall: db.prepare('DELETE FROM installs WHERE id=?'),
    listOps: db.prepare('SELECT data FROM operations'),
    putOp: db.prepare('INSERT INTO operations VALUES(?,?)'),
    deleteOp: db.prepare('DELETE FROM operations WHERE id=?'),
    getCache: db.prepare('SELECT saved,data FROM catalog_cache WHERE id=?'),
    getCachedSkill: db.prepare(`
      SELECT item.value AS data
      FROM catalog_cache AS cache, json_each(
        CASE json_type(cache.data) WHEN 'array' THEN cache.data ELSE json_extract(cache.data, '$.items') END
      ) AS item
      WHERE (cache.id GLOB 'page:*' OR cache.id GLOB 'list:*') AND json_extract(item.value, '$.id') = ?
      ORDER BY cache.saved DESC LIMIT 1
    `),
    putCache: db.prepare('INSERT INTO catalog_cache VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET saved=excluded.saved,data=excluded.data'),
    trimCache: db.prepare('DELETE FROM catalog_cache WHERE saved < ? OR id IN (SELECT id FROM catalog_cache ORDER BY saved DESC LIMIT -1 OFFSET 180)'),
    getActivity: db.prepare('SELECT data FROM skill_activity WHERE id=?'),
    favoriteSkills: db.prepare('SELECT data FROM skill_activity WHERE favorite_at > 0 ORDER BY favorite_at DESC, rowid DESC'),
    recentSkills: db.prepare('SELECT data FROM skill_activity WHERE viewed_at > 0 ORDER BY viewed_at DESC, rowid DESC LIMIT 30'),
    setFavorite: db.prepare('INSERT INTO skill_activity VALUES(?,?,?,0) ON CONFLICT(id) DO UPDATE SET data=excluded.data,favorite_at=excluded.favorite_at'),
    recordView: db.prepare('INSERT INTO skill_activity VALUES(?,?,0,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,viewed_at=excluded.viewed_at'),
    trimActivity: db.prepare('DELETE FROM skill_activity WHERE favorite_at=0 AND id NOT IN (SELECT id FROM skill_activity WHERE viewed_at>0 ORDER BY viewed_at DESC, rowid DESC LIMIT 30)'),
    gitRows: db.prepare('SELECT data, secret FROM git_repos ORDER BY rowid'),
    getGit: db.prepare('SELECT data, secret FROM git_repos WHERE id=?'),
    saveGit: db.prepare('INSERT INTO git_repos VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,secret=excluded.secret'),
    deleteGit: db.prepare('DELETE FROM git_repos WHERE id=?'),
    addGitInstall: db.prepare('INSERT OR IGNORE INTO git_install_events VALUES(?,?,?)'),
    gitCounts: db.prepare('SELECT repo_id, skill_id, count(*) AS count FROM git_install_events GROUP BY repo_id, skill_id'),
  }
  const parse = row => row ? JSON.parse(row.data) : null
  const parseGit = row => row ? { ...parse(row), secret: row.secret } : null
  const all = statement => statement.all().map(parse)
  const archivePath = hash => path.join(packs, hash + '.zip')
  const inFlight = new Map()
  function transact(fn) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
  async function saveBundle(bundle) {
    const { files, ...data } = bundle
    if (inFlight.has(bundle.hash)) return inFlight.get(bundle.hash)
    const task = (async () => {
      const target = archivePath(bundle.hash)
      if (!(await statOrNull(target))) {
        const temporary = path.join(packs, randomUUID() + '.tmp')
        try {
          await writeZip(files, temporary)
          await fs.rename(temporary, target)
        } finally {
          await fs.rm(temporary, { force: true }).catch(() => {})
        }
      }
      statements.putBundle.run(bundle.hash, JSON.stringify(data))
      return data
    })()
    inFlight.set(bundle.hash, task)
    try { return await task } finally { inFlight.delete(bundle.hash) }
  }
  async function loadBundle(hash) {
    if (!/^[a-f0-9]{64}$/.test(hash) || !statements.getBundle.get(hash)) throw new Error('本地技能包不存在。')
    const bundle = makeBundle(await readZip(await fs.readFile(archivePath(hash))))
    if (bundle.hash !== hash) throw new Error('本地技能包校验失败，请重新导入。')
    return bundle
  }

  return {
    get(id) { const row = statements.getSetting.get(id); return row ? JSON.parse(row.value) : null },
    set(id, value) { statements.setSetting.run(id, JSON.stringify(value)) },
    checkpoint: () => db.exec('PRAGMA wal_checkpoint(FULL)'),
    getBundle: hash => parse(statements.getBundle.get(hash)),
    saveBundle, loadBundle,
    library: () => all(statements.listLibrary),
    getLibrary: id => parse(statements.getLibrary.get(id)),
    byName: name => statements.byName.all(name).map(parse),
    saveLibrary: entry => statements.saveLibrary.run(entry.id, entry.name, entry.hash, JSON.stringify(entry)),
    transact,
    installs: () => all(statements.listInstalls),
    getInstall: id => parse(statements.getInstall.get(id)),
    removeInstall: id => statements.deleteInstall.run(id),
    operations: () => all(statements.listOps),
    begin: entry => statements.putOp.run(entry.id, JSON.stringify(entry)),
    abort: id => statements.deleteOp.run(id),
    finish(operation, install) {
      transact(() => {
        if (install) {
          statements.putInstall.run(install.id, JSON.stringify(install))
          const locator = install.item.locator
          if (operation.countNewGitInstall && locator?.kind === 'connected-git') {
            statements.addGitInstall.run(operation.id, locator.repoId, install.item.id)
          }
        } else statements.deleteInstall.run(operation.installId)
        statements.deleteOp.run(operation.id)
      })
    },
    gitRepos: () => statements.gitRows.all().map(parseGit),
    getGitRepo: id => parseGit(statements.getGit.get(id)),
    saveGitRepo(row) {
      const { secret, ...data } = row
      statements.saveGit.run(row.id, JSON.stringify(data), secret || null)
    },
    removeGitRepo: id => statements.deleteGit.run(id),
    gitCounts: () => statements.gitCounts.all(),
    activitySkill: id => parse(statements.getActivity.get(id)),
    favorites: () => all(statements.favoriteSkills),
    recentlyViewed: () => all(statements.recentSkills),
    setFavorite(item, enabled) {
      transact(() => {
        statements.setFavorite.run(item.id, JSON.stringify(item), enabled ? Date.now() : 0)
        statements.trimActivity.run()
      })
      return all(statements.favoriteSkills)
    },
    recordView(item) {
      transact(() => {
        statements.recordView.run(item.id, JSON.stringify(item), Date.now())
        statements.trimActivity.run()
      })
      return all(statements.recentSkills)
    },
    cache(key) {
      const row = statements.getCache.get(key)
      return row ? { saved: row.saved, items: JSON.parse(row.data) } : null
    },
    cachedSkill: id => parse(statements.getCachedSkill.get(id)),
    putCache(key, items) {
      const now = Date.now()
      statements.putCache.run(key, now, JSON.stringify(items))
      statements.trimCache.run(now - 30 * 24 * 3600 * 1000)
    },
    close: () => db.close(),
  }
}

module.exports = { createStore }
