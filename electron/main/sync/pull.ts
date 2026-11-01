import log from 'electron-log'
import { SYNC_TABLES } from '../db/schema'
import { getSetting, setSettingSilent } from '../services/settings'
import { applyRemoteWrite } from './applyRemote'
import { getSupabase } from './client'
import { emitSyncStatus } from './status'
import { withTimeout } from './timeout'
import { dropParentQueue, pkColumn } from './queue'
import { getDb } from '../db/database'
import { notDeleted } from '../db/ids'

export const PULL_PAGE_SIZE = 200
export const PULL_REQUEST_TIMEOUT_MS = 90_000
export const FULL_PULL_SINCE = '1970-01-01T00:00:00.000Z'
export const FULL_PULL_FLAG = 'sync_full_pull_v126'
export const MAX_COUNT_RETRIES = 3
const CHECKPOINT_KEY = 'sync_pull_checkpoint'
const PASS_KEY = 'sync_full_pull_pass'
const TOKEN_KEY = 'sync_full_pull_token'
const COUNT_GATE_TABLES = new Set(['clients', 'cases', 'hearings'])
const ID_PAGE = 1000
const MISSING_CHUNK = 50

export type PullCheckpoint = {
  full: boolean
  since: string
  tableIndex: number
  lastId: string
  offset: number
  maxTs: string
}

export type PullResult = { done: boolean }

type Sb = NonNullable<ReturnType<typeof getSupabase>>

export function pullPageRange(offset: number, pageSize = PULL_PAGE_SIZE): { from: number; to: number } {
  return { from: offset, to: offset + pageSize - 1 }
}

export function lastCursorFromRows(rows: Record<string, unknown>[], pk: string): string {
  if (!rows.length) return ''
  return String(rows[rows.length - 1]?.[pk] ?? '')
}

function localCasesEmpty(): boolean {
  try {
    const row = getDb().prepare(`SELECT COUNT(*) AS c FROM cases WHERE ${notDeleted()}`).get() as { c: number }
    return Number(row?.c || 0) === 0
  } catch {
    return false
  }
}

export function pullSince(stored: string, emptyOffice: boolean): string {
  if (emptyOffice) return FULL_PULL_SINCE
  return stored || FULL_PULL_SINCE
}

export function parseCheckpoint(raw: string): PullCheckpoint | null {
  try {
    const parsed = JSON.parse(raw) as Partial<PullCheckpoint>
    if (!parsed || typeof parsed.tableIndex !== 'number') return null
    return {
      full: Boolean(parsed.full),
      since: String(parsed.since || FULL_PULL_SINCE),
      tableIndex: parsed.tableIndex,
      lastId: typeof parsed.lastId === 'string' ? parsed.lastId : '',
      offset: typeof parsed.offset === 'number' ? parsed.offset : 0,
      maxTs: String(parsed.maxTs || parsed.since || FULL_PULL_SINCE)
    }
  } catch {
    return null
  }
}

export function hasIncompletePull(): boolean {
  return Boolean(parseCheckpoint(getSetting(CHECKPOINT_KEY, '')))
}

export function needsFullPull(): boolean {
  try {
    if (hasIncompletePull()) return true
    return getSetting(FULL_PULL_FLAG, '') !== 'done'
  } catch {
    return true
  }
}

export function requestFullPull(): void {
  setSettingSilent(FULL_PULL_FLAG, '')
  setSettingSilent('sync_full_pull_v125', '')
  setSettingSilent('sync_full_pull_v124', '')
  setSettingSilent('sync_last_pulled_at', FULL_PULL_SINCE)
  setSettingSilent(CHECKPOINT_KEY, '')
  setSettingSilent(PASS_KEY, '')
  setSettingSilent(TOKEN_KEY, String(Date.now()))
}

function saveCheckpoint(cp: PullCheckpoint): void {
  setSettingSilent(CHECKPOINT_KEY, JSON.stringify(cp))
}

function clearCheckpoint(): void {
  setSettingSilent(CHECKPOINT_KEY, '')
}

function tableHasDeletedAt(table: string): boolean {
  try {
    const cols = getDb().prepare(`PRAGMA table_info("${table}")`).all() as { name: string }[]
    return cols.some((c) => c.name === 'deleted_at')
  } catch {
    return false
  }
}

export function localLiveCount(table: string): number {
  try {
    const sql = tableHasDeletedAt(table)
      ? `SELECT COUNT(*) AS c FROM "${table}" WHERE deleted_at IS NULL`
      : `SELECT COUNT(*) AS c FROM "${table}"`
    return Number((getDb().prepare(sql).get() as { c: number }).c || 0)
  } catch {
    return 0
  }
}

export function nextWatermark(maxTs: string, updatedAt: string, applied: boolean): string {
  if (!applied) return maxTs
  const u = String(updatedAt || '')
  return u > maxTs ? u : maxTs
}

export function countGateDecision(
  local: number,
  remote: number | null,
  pass: number,
  maxRetries = MAX_COUNT_RETRIES
): 'ok' | 'retry' | 'block' {
  if (remote == null || local < remote) return pass < maxRetries ? 'retry' : 'block'
  return 'ok'
}

export function missingRemoteIds(remoteIds: string[], localIds: Iterable<string>): string[] {
  const have = new Set([...localIds].map(String))
  return remoteIds.filter((id) => id && !have.has(String(id)))
}

function readPasses(): Record<string, number> {
  const raw = getSetting(PASS_KEY, '')
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw) as unknown
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, number>
  } catch {
    const n = Number(raw)
    if (Number.isFinite(n) && n > 0) return { _: n }
  }
  return {}
}

function writePasses(passes: Record<string, number>): void {
  setSettingSilent(PASS_KEY, JSON.stringify(passes))
}

async function remoteLiveCount(sb: Sb, table: string): Promise<number | null> {
  try {
    let q = sb.from(table).select('*', { count: 'exact', head: true })
    if (tableHasDeletedAt(table)) q = q.is('deleted_at', null)
    const { count, error } = await withTimeout(q, PULL_REQUEST_TIMEOUT_MS)
    if (error) {
      log.warn('pull remote count failed', table, error.message)
      return null
    }
    return count ?? 0
  } catch (err) {
    log.warn('pull remote count failed', table, err)
    return null
  }
}

function applyPulledRows(table: string, rows: Record<string, unknown>[], full: boolean, maxTs: string): string {
  const db = getDb()
  if (full) db.exec('PRAGMA foreign_keys = OFF')
  try {
    for (const row of rows) {
      const applied = applyRemoteWrite(table, row, row.deleted_at ? 'DELETE' : 'UPDATE')
      maxTs = nextWatermark(maxTs, String(row.updated_at || ''), applied)
    }
  } finally {
    if (full) db.exec('PRAGMA foreign_keys = ON')
  }
  return maxTs
}

async function reconcileMissingRows(sb: Sb, table: string, full: boolean, maxTs: string): Promise<string> {
  const pk = pkColumn(table)
  const local = new Set(
    (getDb().prepare(`SELECT "${pk}" AS id FROM "${table}"`).all() as { id: string }[]).map((r) => String(r.id || ''))
  )
  let lastId = ''
  const missing: string[] = []
  for (;;) {
    emitSyncStatus('syncing', `جاري مطابقة ${table}…`)
    let q = sb.from(table).select(pk).order(pk, { ascending: true }).limit(ID_PAGE)
    if (lastId) q = q.gt(pk, lastId)
    const { data, error } = await withTimeout(q, PULL_REQUEST_TIMEOUT_MS)
    if (error) {
      log.warn('pull id reconcile failed', table, error.message)
      break
    }
    const rows = (data || []) as Record<string, unknown>[]
    if (!rows.length) break
    const pageIds = rows.map((r) => String(r[pk] || '')).filter(Boolean)
    missing.push(...missingRemoteIds(pageIds, local))
    lastId = lastCursorFromRows(rows, pk)
    if (rows.length < ID_PAGE) break
  }
  for (let i = 0; i < missing.length; i += MISSING_CHUNK) {
    const chunk = missing.slice(i, i + MISSING_CHUNK)
    emitSyncStatus('syncing', `جاري استكمال ${table} (${i + 1}/${missing.length})`)
    const { data, error } = await withTimeout(sb.from(table).select('*').in(pk, chunk), PULL_REQUEST_TIMEOUT_MS)
    if (error) {
      log.warn('pull missing chunk failed', table, error.message)
      continue
    }
    maxTs = applyPulledRows(table, (data || []) as Record<string, unknown>[], full, maxTs)
  }
  return maxTs
}

export async function pullChanges(): Promise<PullResult> {
  const sb = getSupabase()
  if (!sb) return { done: true }
  const stored = getSetting('sync_last_pulled_at', FULL_PULL_SINCE)
  const empty = localCasesEmpty()
  const needFull = empty || getSetting(FULL_PULL_FLAG, '') !== 'done'
  const existing = parseCheckpoint(getSetting(CHECKPOINT_KEY, ''))
  const full = existing?.full ?? needFull
  const since = existing?.since ?? (full ? FULL_PULL_SINCE : pullSince(stored, empty))
  let maxTs = existing?.maxTs || since
  let startTable = existing?.tableIndex || 0
  let startLastId = existing?.lastId || ''
  let startOffset = existing?.offset || 0
  let gateBlocked = false
  const passes = readPasses()

  const pullToken = getSetting(TOKEN_KEY, '')
  if (full) dropParentQueue()

  for (let i = startTable; i < SYNC_TABLES.length; i += 1) {
    const table = SYNC_TABLES[i]
    const pk = pkColumn(table)
    let lastId = i === startTable ? startLastId : ''
    let offset = i === startTable ? startOffset : 0
    for (;;) {
      emitSyncStatus(
        'syncing',
        `جاري سحب ${table} (${i + 1}/${SYNC_TABLES.length}) · ${full ? lastId || '1' : String(offset + 1)}`
      )
      saveCheckpoint({ full, since, tableIndex: i, lastId, offset, maxTs })
      let rows: Record<string, unknown>[] = []
      let lastErr = ''
      for (let attempt = 1; attempt <= 3; attempt += 1) {
        try {
          let q = full
            ? sb.from(table).select('*').order(pk, { ascending: true }).limit(PULL_PAGE_SIZE)
            : sb
                .from(table)
                .select('*')
                .gt('updated_at', since)
                .order('updated_at', { ascending: true })
                .order(pk, { ascending: true })
                .range(offset, offset + PULL_PAGE_SIZE - 1)
          if (full && lastId) q = q.gt(pk, lastId)
          const { data, error } = await withTimeout(q, PULL_REQUEST_TIMEOUT_MS)
          if (error) throw new Error(error.message)
          rows = (data || []) as Record<string, unknown>[]
          lastErr = ''
          break
        } catch (err) {
          lastErr = String((err as Error).message || err)
          log.warn('pull page retry', table, full ? lastId : offset, attempt, lastErr)
          if (attempt === 3) {
            saveCheckpoint({ full, since, tableIndex: i, lastId, offset, maxTs })
            log.warn('pull paused at checkpoint', table, full ? lastId : offset, lastErr)
            return { done: false }
          }
        }
      }
      try {
        maxTs = applyPulledRows(table, rows, full, maxTs)
      } catch (err) {
        log.warn('pull apply failed', table, err)
      }
      if (rows.length < PULL_PAGE_SIZE) break
      if (full) lastId = lastCursorFromRows(rows, pk)
      else offset += PULL_PAGE_SIZE
    }

    if (full && COUNT_GATE_TABLES.has(table)) {
      try {
        maxTs = await reconcileMissingRows(sb, table, full, maxTs)
      } catch (err) {
        log.warn('pull reconcile failed', table, err)
      }
      const remote = await remoteLiveCount(sb, table)
      const local = localLiveCount(table)
      const pass = Number(passes[table] || 0) + 1
      const decision = countGateDecision(local, remote, pass)
      if (decision !== 'ok') {
        passes[table] = pass
        writePasses(passes)
        log.warn('pull count mismatch', table, { local, remote, pass, decision })
        saveCheckpoint({ full, since, tableIndex: i, lastId: '', offset: 0, maxTs })
        if (decision === 'retry') return { done: false }
        gateBlocked = true
      } else {
        passes[table] = 0
        writePasses(passes)
      }
    }
    startLastId = ''
    startOffset = 0
  }
  if (gateBlocked) {
    saveCheckpoint({ full, since, tableIndex: 0, lastId: '', offset: 0, maxTs })
    return { done: false }
  }
  if (getSetting(TOKEN_KEY, '') !== pullToken) {
    saveCheckpoint({ full: true, since: FULL_PULL_SINCE, tableIndex: 0, lastId: '', offset: 0, maxTs })
    return { done: false }
  }
  clearCheckpoint()
  setSettingSilent('sync_last_pulled_at', maxTs)
  setSettingSilent(FULL_PULL_FLAG, 'done')
  setSettingSilent(PASS_KEY, '')
  setSettingSilent('sync_full_pull_v125', 'done')
  setSettingSilent('sync_full_pull_v124', 'done')
  return { done: true }
}
