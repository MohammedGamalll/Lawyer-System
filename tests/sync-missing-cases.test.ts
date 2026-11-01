import { afterEach, describe, expect, it } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'

function sqliteAvailable() {
  try {
    const Database = require('better-sqlite3') as typeof import('better-sqlite3')
    const db = new Database(':memory:')
    db.close()
    return true
  } catch {
    return false
  }
}

describe.skipIf(!sqliteAvailable())('missing case pull/push helpers', () => {
  let dir: string

  afterEach(async () => {
    const { closeDatabase } = await import('../electron/main/db/database')
    closeDatabase()
    if (dir) fs.rmSync(dir, { recursive: true, force: true })
    delete process.env.LAW_DATA_ROOT
  })

  async function boot() {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'law-missing-cases-'))
    process.env.LAW_DATA_ROOT = dir
    process.env.LAW_DB_DRIVER = 'sqlite'
    const { initDatabase, closeDatabase } = await import('../electron/main/db/database')
    closeDatabase()
    return initDatabase(path.join(dir, 't.db'))
  }

  it('matches CS-6765 to a local CS-06765 row', async () => {
    const db = await boot()
    const ts = '2026-01-01T00:00:00.000Z'
    db.prepare(
      `INSERT INTO clients (id, client_number, full_name, client_type, created_at, updated_at)
       VALUES ('cl1', 'CL-1', 'موكل', 'individual', ?, ?)`
    ).run(ts, ts)
    db.prepare(
      `INSERT INTO cases (id, case_number, title, client_id, status, created_at, updated_at)
       VALUES ('local-a', 'CS-06765', 'قضية', 'cl1', 'open', ?, ?)`
    ).run(ts, ts)
    const { findLocalIdByNaturalKey } = await import('../electron/main/sync/adoptRemoteId')
    expect(findLocalIdByNaturalKey('cases', { case_number: 'CS-6765' })).toBe('local-a')
    expect(findLocalIdByNaturalKey('cases', { case_number: '6765' })).toBe('local-a')
  })

  it('inserts a cloud tombstone when the case is missing locally', async () => {
    const db = await boot()
    const ts = '2026-01-01T00:00:00.000Z'
    db.prepare(
      `INSERT INTO clients (id, client_number, full_name, client_type, created_at, updated_at)
       VALUES ('cl1', 'CL-1', 'موكل', 'individual', ?, ?)`
    ).run(ts, ts)
    const { applyRemoteWrite } = await import('../electron/main/sync/applyRemote')
    const ok = applyRemoteWrite(
      'cases',
      {
        id: 'cloud-1',
        case_number: 'CS-06767',
        title: 'محذوفة',
        client_id: 'cl1',
        status: 'open',
        created_at: ts,
        updated_at: '2026-02-01T00:00:00.000Z',
        deleted_at: '2026-02-01T00:00:00.000Z'
      },
      'DELETE'
    )
    expect(ok).toBe(true)
    const row = db.prepare(`SELECT case_number, deleted_at FROM cases WHERE id = 'cloud-1'`).get() as {
      case_number: string
      deleted_at: string
    }
    expect(row.case_number).toBe('CS-06767')
    expect(row.deleted_at).toBe('2026-02-01T00:00:00.000Z')
  })

  it('clears the full-pull flag so the next cycle re-downloads', async () => {
    const db = await boot()
    const { FULL_PULL_FLAG, FULL_PULL_SINCE, needsFullPull, requestFullPull } = await import(
      '../electron/main/sync/pull'
    )
    db.prepare(`INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(
      FULL_PULL_FLAG,
      'done'
    )
    db.prepare(`INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(
      'sync_last_pulled_at',
      '2026-10-01T00:00:00.000Z'
    )
    expect(needsFullPull()).toBe(false)
    requestFullPull()
    expect(needsFullPull()).toBe(true)
    expect(
      (db.prepare(`SELECT value FROM settings WHERE key = 'sync_last_pulled_at'`).get() as { value: string }).value
    ).toBe(FULL_PULL_SINCE)
  })
})
