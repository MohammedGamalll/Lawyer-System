import { getDb } from '../db/database'
import { nowIso, todayIso, addDays } from '../utils/time'
import { audit } from './audit'
import { newId, asId, asIdOrNull, notDeleted } from '../db/ids'
import { recordLocalChange, softDelete } from '../sync/queue'
import { createReminder } from './reminders'
import type { AuthedUser } from '../ipc/helpers'
import type { ListQuery } from '@shared/types'
import { hearingSchema, parseSchema } from '@shared/schemas'
import { deriveHearingStatus, stampIfEmpty } from '@shared/workStatus'
import { rememberLookup } from './lookups'
import { createTask } from './schedule'
import { clampPageSize, pageKind, applyColumnFilters, orderBySql, programCodeSortSql, courtNumberSortSql } from '../db/queryLimits'
import { casePrintJoinSql, casePrintSelectSql, caseScreenSelectSql, enrichPrintRows } from './printCaseFields'
import { carryHearingDecisionText, parsePostponedDate } from '@shared/hearingText'
import { isHearingDoneStatus } from './alertVisibility'

const HEARING_TABLE_COLS = new Set([
  'hearing_date',
  'previous_decision',
  'court_decision',
  'status',
  'venue',
  'hearing_type'
])

function hearingListJoins() {
  return `${casePrintJoinSql('h.case_id')}
       LEFT JOIN clients cl ON cl.id = cs.client_id AND ${notDeleted('cl')}
       LEFT JOIN lawyers l ON l.id = h.lawyer_id AND ${notDeleted('l')}`
}

function hearingWhereNeedsJoin(query: ListQuery, f: Record<string, unknown>) {
  if (query.search) return true
  if (f.venue) return true
  if (query.sortBy && !HEARING_TABLE_COLS.has(String(query.sortBy))) return true
  const cols = query.columnFilters || {}
  for (const [key, raw] of Object.entries(cols)) {
    if (!String(raw ?? '').trim()) continue
    if (!HEARING_TABLE_COLS.has(key)) return true
  }
  return false
}

function previousDecisionSql() {
  return `COALESCE(
                NULLIF(TRIM(h.previous_decision), ''),
                (SELECT COALESCE(NULLIF(TRIM(p.court_decision), ''), NULLIF(TRIM(p.postponement_reason), ''))
                 FROM hearings p
                 WHERE p.case_id = h.case_id AND ${notDeleted('p')} AND p.id != h.id
                   AND (p.hearing_date < h.hearing_date OR (p.hearing_date = h.hearing_date AND p.created_at < h.created_at))
                 ORDER BY p.hearing_date DESC, p.created_at DESC LIMIT 1)
              ) as previous_decision`
}

export function listHearings(query: ListQuery = {}, userId?: string) {
  const db = getDb()
  const page = query.page ?? 1
  const kind = pageKind(query)
  const pageSize = clampPageSize(query.pageSize, kind)
  const isPrint = kind === 'print'
  const params: unknown[] = []
  let where = `WHERE ${notDeleted('h')}`
  if (query.search) {
    where += ` AND (cs.title LIKE ? OR cs.case_number LIKE ? OR cl.full_name LIKE ? OR h.expert_name LIKE ?)`
    const s = `%${query.search}%`
    params.push(s, s, s, s)
  }
  const f = query.filters ?? {}
  const cairoToday = todayIso()
  if (f.range_empty) {
    return { rows: [], total: 0, page, pageSize }
  }
  if (f.status) {
    where += ' AND h.status = ?'
    params.push(f.status)
  }
  if (f.date_from) {
    where += ' AND h.hearing_date >= ?'
    params.push(f.date_from)
  }
  if (f.date_to) {
    where += ' AND h.hearing_date <= ?'
    params.push(f.date_to)
  }
  if (f.case_id) {
    where += ' AND h.case_id = ?'
    params.push(f.case_id)
  }
  if (f.venue) {
    const s = `%${String(f.venue).trim()}%`
    if (f.hearing_kind === 'expert') {
      where += ` AND (IFNULL(h.venue,'') LIKE ? OR IFNULL(h.expert_name,'') LIKE ? OR IFNULL(cs.court,'') LIKE ? OR IFNULL(cs.session_place,'') LIKE ?)`
      params.push(s, s, s, s)
    } else {
      where += ` AND (IFNULL(h.venue,'') LIKE ? OR IFNULL(cs.court,'') LIKE ? OR IFNULL(cs.session_place,'') LIKE ?)`
      params.push(s, s, s)
    }
  }
  if (f.hearing_kind === 'expert') {
    where += ` AND (h.hearing_type LIKE '%خبير%' OR h.hearing_type LIKE '%expert%')`
  } else {
    where += ` AND NOT (IFNULL(h.hearing_type,'') LIKE '%خبير%' OR IFNULL(h.hearing_type,'') LIKE '%expert%')`
  }
  if (f.view === 'today') {
    where += ` AND h.hearing_date = ? AND h.status = 'upcoming'`
    params.push(cairoToday)
  }
  if (f.view === 'tomorrow') {
    where += ` AND h.hearing_date = ? AND h.status = 'upcoming'`
    params.push(addDays(cairoToday, 1))
  }
  if (f.view === 'week') {
    where += ` AND h.hearing_date BETWEEN ? AND ? AND h.status = 'upcoming'`
    params.push(cairoToday, addDays(cairoToday, 7))
  }
  if (f.view === 'upcoming') {
    where += ` AND h.hearing_date > ? AND h.status = 'upcoming'`
    params.push(cairoToday)
  }
  if (f.view === 'overdue') {
    where += ` AND h.hearing_date < ? AND h.status = 'upcoming'`
    params.push(cairoToday)
  }
  if (f.view === 'mine' && userId) {
    where += ` AND (h.lawyer_id = ? OR h.lawyer_id IN (SELECT id FROM lawyers WHERE user_id = ? AND ${notDeleted()}))`
    params.push(userId, userId)
  }
  where = applyColumnFilters(where, params, query.columnFilters, {
    case_number: 'cs.case_number',
    hearing_date: 'h.hearing_date',
    hearing_court: `(IFNULL(cs.court,'') || IFNULL(cs.circuit,'') || IFNULL(h.venue,''))`,
    court_numbers: `(IFNULL(cs.first_instance_number,'') || IFNULL(cs.office_case_number,'') || IFNULL(cs.appeal_number,'') || IFNULL(cs.cassation_number,'') || IFNULL(cs.case_year,''))`,
    caseTypeAndSubject: `(IFNULL(ct.name_ar,'') || IFNULL(cs.title,'') || IFNULL(cs.category,''))`,
    parties: `(IFNULL(cl.full_name,'') || IFNULL(cs.opponent_name,''))`,
    previous_decision: 'h.previous_decision',
    court_decision: 'h.court_decision',
    status: 'h.status',
    venue: 'h.venue',
    hearing_type: 'h.hearing_type',
    client_name: 'cl.full_name',
    lawyer_name: 'l.full_name'
  })
  const fromSql = hearingWhereNeedsJoin(query, f) ? `FROM hearings h ${hearingListJoins()}` : 'FROM hearings h'
  const total = (db.prepare(`SELECT COUNT(*) as c ${fromSql} ${where}`).get(...params) as { c: number }).c
  const order = orderBySql(
    query.sortBy,
    query.sortDir,
    {
      case_number: programCodeSortSql('cs.case_number'),
      hearing_date: 'h.hearing_date',
      hearing_court: `(IFNULL(cs.court,'') || IFNULL(cs.circuit,'') || IFNULL(h.venue,'')) COLLATE NOCASE`,
      court_numbers: courtNumberSortSql('cs'),
      caseTypeAndSubject: `(IFNULL(ct.name_ar,'') || IFNULL(cs.title,'') || IFNULL(cs.category,'')) COLLATE NOCASE`,
      parties: `(IFNULL(cl.full_name,'') || IFNULL(cs.opponent_name,'')) COLLATE NOCASE`,
      previous_decision: 'h.previous_decision COLLATE NOCASE',
      court_decision: 'h.court_decision COLLATE NOCASE',
      hearing_type: 'h.hearing_type COLLATE NOCASE',
      venue: 'h.venue COLLATE NOCASE',
      status: 'h.status',
      client_name: 'cl.full_name COLLATE NOCASE',
      lawyer_name: 'l.full_name COLLATE NOCASE'
    },
    'h.hearing_date DESC, h.hearing_time DESC'
  )
  const idRows = db
    .prepare(`SELECT h.id ${fromSql} ${where} ORDER BY ${order} LIMIT ? OFFSET ?`)
    .all(...params, pageSize, (page - 1) * pageSize) as { id: string }[]
  if (!idRows.length) return { rows: [], total, page, pageSize }
  const ids = idRows.map((r) => r.id)
  const placeholders = ids.map(() => '?').join(',')
  const caseSelect = isPrint ? casePrintSelectSql('cs') : caseScreenSelectSql('cs')
  const prevHearingDate = isPrint
    ? `,
              (SELECT h2.hearing_date FROM hearings h2
                WHERE h2.case_id = h.case_id AND ${notDeleted('h2')}
                  AND h2.hearing_date < h.hearing_date
                ORDER BY h2.hearing_date DESC LIMIT 1) as previous_hearing_date`
    : ''
  const adminSelect = f.case_id
    ? `,
              (SELECT t.description FROM tasks t
                WHERE t.hearing_id = h.id AND ${notDeleted('t')} AND IFNULL(t.work_kind, 'admin') = 'admin'
                  AND t.status NOT IN ('completed', 'cancelled')
                ORDER BY t.due_date IS NULL, t.due_date ASC, t.created_at DESC LIMIT 1) as current_admin_action`
    : ', h.next_actions as current_admin_action'
  const rows = db
    .prepare(
      `SELECT h.id, h.case_id, h.hearing_date, h.hearing_time, h.hearing_type,
              ${previousDecisionSql()}, h.court_decision,
              h.hall, h.floor, h.venue, h.expert_name, h.expert_office, h.status, h.result, h.lawyer_id,
              h.what_happened, h.next_actions, h.notes, cs.client_id,
              ${caseSelect},
              cl.full_name as client_name,
              l.full_name as lawyer_name
              ${prevHearingDate}
              ${adminSelect}
       FROM hearings h
       ${hearingListJoins()}
       WHERE h.id IN (${placeholders})`
    )
    .all(...ids) as Record<string, unknown>[]
  const byId = new Map(rows.map((row) => [String(row.id), row]))
  const ordered = ids.map((id) => byId.get(id)).filter((row): row is Record<string, unknown> => Boolean(row))
  const cleaned = ordered.map((row) => ({
    ...row,
    previous_decision: carryHearingDecisionText(row.previous_decision, String(row.hearing_date || ''))
  }))
  return { rows: enrichPrintRows(cleaned), total, page, pageSize }
}

export function getHearing(id: string) {
  const db = getDb()
  const row = db
    .prepare(
      `SELECT h.*, cs.title as case_title, cs.case_number, cs.office_case_number, cs.case_year, cs.court,
              cl.full_name as client_name, ct.name_ar as case_type_name,
              COALESCE(
                NULLIF(TRIM(cs.opponent_name), ''),
                (SELECT ox.full_name FROM case_opponents xo
                 JOIN opponents ox ON ox.id = xo.opponent_id
                 WHERE xo.case_id = cs.id AND ${notDeleted('xo')} AND ${notDeleted('ox')}
                 ORDER BY IFNULL(xo.sort_order, 0) LIMIT 1)
              ) as opponent_name,
              COALESCE(
                NULLIF(TRIM(h.previous_decision), ''),
                (SELECT COALESCE(NULLIF(TRIM(p.court_decision), ''), NULLIF(TRIM(p.postponement_reason), ''))
                 FROM hearings p
                 WHERE p.case_id = h.case_id AND ${notDeleted('p')} AND p.id != h.id
                   AND (p.hearing_date < h.hearing_date OR (p.hearing_date = h.hearing_date AND p.created_at < h.created_at))
                 ORDER BY p.hearing_date DESC, p.created_at DESC LIMIT 1)
              ) as previous_decision
       FROM hearings h
       JOIN cases cs ON cs.id = h.case_id
       JOIN clients cl ON cl.id = cs.client_id
       LEFT JOIN case_types ct ON ct.id = cs.case_type_id AND ${notDeleted('ct')}
       WHERE h.id = ? AND ${notDeleted('h')}`
    )
    .get(id)
  if (!row) throw new Error('الجلسة غير موجودة')
  const upcoming_procedures = db
    .prepare(
      `SELECT t.id, COALESCE(NULLIF(TRIM(t.description), ''), t.title) as title, t.due_date
       FROM tasks t
       WHERE t.hearing_id = ? AND ${notDeleted('t')} AND IFNULL(t.work_kind, 'admin') = 'admin'
         AND t.status NOT IN ('cancelled')
       ORDER BY t.due_date IS NULL, t.due_date ASC, t.created_at ASC`
    )
    .all(id)
  const rec = row as Record<string, unknown>
  return {
    ...rec,
    previous_decision: carryHearingDecisionText(rec.previous_decision, String(rec.hearing_date || '')),
    upcoming_procedures
  }
}

function attachHearingReminder(hearingId: string, caseId: string, date: string, time?: string | null) {
  const cs = getDb().prepare(`SELECT title, case_number, client_id FROM cases WHERE id = ? AND ${notDeleted()}`).get(caseId) as {
    title: string
    case_number: string
    client_id: string
  }
  const remindAt = `${date}T${time || '09:00'}:00`
  createReminder({
    reminder_type: 'hearing',
    title: `جلسة القضية ${cs.case_number} — ${cs.title}`,
    remind_at: remindAt,
    notify_before_minutes: 1440,
    case_id: caseId,
    client_id: cs.client_id,
    related_type: 'hearing',
    related_id: hearingId
  })
}

export function createHearing(actor: AuthedUser, data: Record<string, unknown>) {
  data = parseSchema(hearingSchema, data) as Record<string, unknown>
  const caseId = asId(data.case_id)
  if (!caseId) throw new Error('لا يمكن إنشاء جلسة بدون قضية')
  if (!data.hearing_date) throw new Error('تاريخ الجلسة مطلوب')
  const db = getDb()
  const cs = db.prepare(`SELECT id FROM cases WHERE id = ? AND ${notDeleted()}`).get(caseId)
  if (!cs) throw new Error('القضية غير موجودة')
  const ts = nowIso()
  const id = newId()
  db.prepare(
    `INSERT INTO hearings (
        id, case_id, hearing_date, hearing_time, hearing_type, previous_decision, hall, floor, venue, lawyer_id, status, result, court_decision,
        postponement_reason, next_hearing_date, what_happened, required_documents, next_actions, notes, expert_name, expert_office, created_at, updated_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).run(
    id,
    caseId,
    data.hearing_date,
    data.hearing_time ?? null,
    data.hearing_type ?? null,
    data.previous_decision ?? null,
    data.hall ?? null,
    data.floor ?? null,
    data.venue ?? null,
    asIdOrNull(data.lawyer_id),
    data.status ?? 'upcoming',
    data.result ?? null,
    data.court_decision ?? null,
    data.postponement_reason ?? null,
    data.next_hearing_date ?? null,
    data.what_happened ?? null,
    data.required_documents ?? null,
    data.next_actions ?? null,
    data.notes ?? null,
    data.expert_name ?? null,
    data.expert_office ?? null,
    ts,
    ts
  )
  recordLocalChange('hearings', id, 'INSERT')
  rememberLookup('hearing_type', data.hearing_type)
  rememberLookup('hearing_status', data.status)
  rememberLookup('venue', data.venue)
  rememberLookup('hearing_decision', data.previous_decision)
  rememberLookup('hearing_decision', data.court_decision)
  if (!isHearingDoneStatus(data.status)) {
    attachHearingReminder(id, caseId, String(data.hearing_date), data.hearing_time as string | undefined)
  } else {
    clearHearingNotifications(id)
  }
  const blob = [data.court_decision, data.postponement_reason, data.next_hearing_date, data.result, data.notes]
    .map((v) => String(v ?? ''))
    .join(' ')
  const parsedNext =
    normalizeHearingDate(data.next_hearing_date, String(data.hearing_date)) ||
    parsePostponedDate(blob, String(data.hearing_date))
  let autoHearing = false
  if (parsedNext && parsedNext !== String(data.hearing_date)) {
    autoHearing = ensureNextHearing(
      actor,
      caseId,
      parsedNext,
      data.hearing_time as string | undefined,
      {
        lawyer_id: asIdOrNull(data.lawyer_id),
        hearing_type: (data.hearing_type as string) || null,
        venue: (data.venue as string) || null,
        court_decision: String(data.court_decision ?? ''),
        postponement_reason: String(data.postponement_reason ?? data.court_decision ?? '')
      }
    )
  }
  const followUp = judgmentFollowUp(String(data.court_decision ?? data.result ?? blob))
  const autoTasks = migrateAdminFromHearing(actor, caseId, id, data)
  audit(actor, 'create', 'hearings', id, `تم إنشاء جلسة للقضية بتاريخ ${data.hearing_date}`)
  return { id, autoHearing, followUp, autoTasks }
}

export function updateHearing(actor: AuthedUser, id: string, data: Record<string, unknown>) {
  data = parseSchema(hearingSchema, data) as Record<string, unknown>
  const db = getDb()
  const old = db.prepare(`SELECT * FROM hearings WHERE id = ? AND ${notDeleted()}`).get(id) as
    | {
        case_id: string
        lawyer_id: string | null
        hearing_type: string | null
        status: string
        hearing_date: string
        court_decision?: string | null
      }
    | undefined
  if (!old) throw new Error('الجلسة غير موجودة')
  const blob = [data.court_decision, data.postponement_reason, data.next_hearing_date, data.result, data.notes]
    .map((v) => String(v ?? ''))
    .join(' ')
  const parsedNext =
    normalizeHearingDate(data.next_hearing_date, old.hearing_date) || parsePostponedDate(blob, old.hearing_date)
  let status = deriveHearingStatus(data.hearing_date, data.status ?? old.status)
  if (parsedNext && parsedNext !== old.hearing_date) {
    status = 'postponed'
    data.next_hearing_date = parsedNext
  }
  db.prepare(
    `UPDATE hearings SET hearing_date=?, hearing_time=?, hearing_type=?, previous_decision=?, hall=?, floor=?, venue=?, lawyer_id=?, status=?, result=?,
      court_decision=?, postponement_reason=?, next_hearing_date=?, what_happened=?, required_documents=?,
      next_actions=?, notes=?, expert_name=?, expert_office=?, updated_at=? WHERE id=?`
  ).run(
    data.hearing_date,
    data.hearing_time ?? null,
    data.hearing_type ?? null,
    data.previous_decision ?? null,
    data.hall ?? null,
    data.floor ?? null,
    data.venue ?? null,
    asIdOrNull(data.lawyer_id),
    status,
    data.result ?? null,
    data.court_decision ?? null,
    data.postponement_reason ?? null,
    parsedNext || data.next_hearing_date || null,
    data.what_happened ?? null,
    data.required_documents ?? null,
    data.next_actions ?? null,
    data.notes ?? null,
    data.expert_name ?? null,
    data.expert_office ?? null,
    nowIso(),
    id
  )
  recordLocalChange('hearings', id, 'UPDATE')
  rememberLookup('hearing_type', data.hearing_type)
  rememberLookup('hearing_status', data.status)
  rememberLookup('venue', data.venue)
  rememberLookup('hearing_decision', data.previous_decision)
  rememberLookup('hearing_decision', data.court_decision)
  if (isHearingDoneStatus(status)) clearHearingNotifications(id)
  let autoHearing = false
  if (parsedNext && parsedNext !== old.hearing_date) {
    autoHearing = ensureNextHearing(actor, old.case_id, parsedNext, data.hearing_time as string | undefined, {
      lawyer_id: old.lawyer_id,
      hearing_type: (data.hearing_type as string) || old.hearing_type,
      venue: (data.venue as string) || null,
      court_decision: String(data.court_decision ?? old.court_decision ?? ''),
      postponement_reason: String(data.postponement_reason ?? data.court_decision ?? old.court_decision ?? '')
    })
  }
  const followUp = judgmentFollowUp(blob)
  const autoTasks = migrateAdminFromHearing(actor, old.case_id, id, data)
  audit(actor, 'update', 'hearings', id, `تم تعديل الجلسة رقم ${id}`, old, data)
  return { id, autoHearing, followUp, autoTasks }
}

export function postponeHearing(actor: AuthedUser, id: string, nextDate: string, nextTime?: string, reason?: string) {
  const db = getDb()
  const old = db.prepare(`SELECT * FROM hearings WHERE id = ? AND ${notDeleted()}`).get(id) as
    | {
        case_id: string
        lawyer_id: string | null
        hearing_type: string | null
        venue?: string | null
        court_decision?: string | null
      }
    | undefined
  if (!old) throw new Error('الجلسة غير موجودة')
  if (!nextDate) throw new Error('موعد الجلسة الجديدة مطلوب')
  db.prepare(
    `UPDATE hearings SET status='postponed', postponement_reason=?, next_hearing_date=?, updated_at=? WHERE id=?`
  ).run(reason ?? null, nextDate, nowIso(), id)
  recordLocalChange('hearings', id, 'UPDATE')
  const created = ensureNextHearing(actor, old.case_id, nextDate, nextTime, {
    ...old,
    postponement_reason: reason || undefined
  })
  clearHearingNotifications(id)
  audit(actor, 'postpone', 'hearings', id, `تم تأجيل الجلسة وإنشاء جلسة جديدة بتاريخ ${nextDate}`)
  return { autoHearing: Boolean(created) }
}

export function completeHearing(actor: AuthedUser, id: string, notificationId?: string) {
  const db = getDb()
  const old = db
    .prepare(
      `SELECT id, case_id, hearing_date, hearing_type, what_happened FROM hearings WHERE id = ? AND ${notDeleted()}`
    )
    .get(id) as {
    id: string
    case_id: string
    hearing_date: string | null
    hearing_type: string | null
    what_happened?: string | null
  } | undefined
  if (old) {
    db.prepare(`UPDATE hearings SET status='done', what_happened=?, updated_at=? WHERE id=?`).run(
      stampIfEmpty(old.what_happened),
      nowIso(),
      id
    )
    recordLocalChange('hearings', id, 'UPDATE')
    clearHearingNotifications(id)
    completeSiblingHearings(old.case_id, old.hearing_date, old.hearing_type, id)
    audit(actor, 'update', 'hearings', id, 'تم إنهاء الجلسة من التنبيهات')
  } else {
    clearHearingNotifications(id)
    dismissNotification(notificationId)
  }
  return { id }
}

function ensureNextHearing(
  actor: AuthedUser,
  caseId: string,
  nextDate: string,
  nextTime: string | undefined,
  old: {
    lawyer_id: string | null
    hearing_type: string | null
    court_decision?: string | null
    venue?: string | null
    postponement_reason?: string | null
  }
) {
  const exists = getDb()
    .prepare(`SELECT id FROM hearings WHERE case_id = ? AND hearing_date = ? AND ${notDeleted()}`)
    .get(caseId, nextDate) as { id: string } | undefined
  if (exists) return false
  const previousDecision =
    carryHearingDecisionText(old.court_decision, nextDate) ||
    carryHearingDecisionText(old.postponement_reason, nextDate)
  const reason = previousDecision || String(old.postponement_reason || '').trim()
  createHearing(actor, {
    case_id: caseId,
    hearing_date: nextDate,
    hearing_time: nextTime,
    hearing_type: old.hearing_type,
    lawyer_id: old.lawyer_id,
    venue: String(old.venue || '').trim() || '—',
    previous_decision: previousDecision || undefined,
    postponement_reason: reason || undefined,
    status: 'upcoming'
  })
  return true
}

function normalizeHearingDate(raw: unknown, refDate?: string): string {
  const t = String(raw ?? '').trim()
  if (!t) return ''
  if (/^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(0, 10)
  return parsePostponedDate(t, refDate) || ''
}

function hearingAlertWhere(): string {
  return `(related_type = 'hearing' OR type = 'hearing') AND related_id = ? AND ${notDeleted()}`
}

function clearHearingNotifications(hearingId: string): void {
  const id = String(hearingId || '').trim()
  if (!id) return
  const db = getDb()
  const ts = nowIso()
  const rows = db.prepare(`SELECT id FROM notifications WHERE ${hearingAlertWhere()}`).all(id) as { id: string }[]
  if (!rows.length) return
  db.prepare(
    `UPDATE notifications SET deleted_at = ?, is_read = 1, updated_at = ?
     WHERE (related_type = 'hearing' OR type = 'hearing') AND related_id = ? AND deleted_at IS NULL`
  ).run(ts, ts, id)
  for (const r of rows) recordLocalChange('notifications', r.id, 'UPDATE')
}

function dismissNotification(notificationId?: string): void {
  const id = String(notificationId || '').trim()
  if (!id) return
  const db = getDb()
  const row = db.prepare(`SELECT id FROM notifications WHERE id = ? AND ${notDeleted()}`).get(id) as { id: string } | undefined
  if (!row) return
  const ts = nowIso()
  db.prepare(`UPDATE notifications SET deleted_at = ?, is_read = 1, updated_at = ? WHERE id = ? AND deleted_at IS NULL`).run(
    ts,
    ts,
    id
  )
  recordLocalChange('notifications', id, 'UPDATE')
}

function completeSiblingHearings(
  caseId: string,
  hearingDate: string | null,
  hearingType: string | null,
  exceptHearingId: string
): void {
  if (!caseId || !hearingDate) return
  const db = getDb()
  const day = String(hearingDate).slice(0, 10)
  const type = String(hearingType || '').trim()
  const siblings = db
    .prepare(
      `SELECT id FROM hearings
       WHERE case_id = ? AND substr(hearing_date, 1, 10) = ? AND id != ? AND ${notDeleted()}
         AND IFNULL(trim(hearing_type), '') = ?`
    )
    .all(caseId, day, exceptHearingId, type) as { id: string }[]
  const ts = nowIso()
  for (const s of siblings) {
    db.prepare(`UPDATE hearings SET status='done', updated_at=? WHERE id=?`).run(ts, s.id)
    recordLocalChange('hearings', s.id, 'UPDATE')
    clearHearingNotifications(s.id)
  }
}

function migrateAdminFromHearing(actor: AuthedUser, caseId: string, hearingId: string, data: Record<string, unknown>): number {
  const dueFallback =
    normalizeHearingDate(data.next_hearing_date, String(data.hearing_date)) || String(data.hearing_date || '')
  const items: { id?: string; title: string; due_date: string }[] = []
  const upcoming = data.upcoming_procedures as { id?: string; title?: string; description?: string; due_date?: string }[] | undefined
  if (Array.isArray(upcoming)) {
    for (const p of upcoming) {
      const title = String(p?.title ?? p?.description ?? '').trim()
      if (title.length < 2) continue
      items.push({
        id: String(p?.id || '').trim() || undefined,
        title,
        due_date: String(p.due_date || '').trim() || dueFallback
      })
    }
  }
  if (!items.length) {
    const blob = [data.required_documents, data.next_actions]
      .map((v) => String(v ?? '').trim())
      .filter(Boolean)
      .join('\n')
    if (blob) {
      for (const part of blob.split(/\s*[+\n؛;]\s*/).map((s) => s.replace(/\s+/g, ' ').trim())) {
        if (part.length < 4) continue
        if (items.some((x) => x.title === part)) continue
        items.push({ title: part, due_date: dueFallback })
      }
    }
  }
  if (!items.length) return 0
  const db = getDb()
  const cs = db.prepare(`SELECT client_id, title FROM cases WHERE id = ? AND ${notDeleted()}`).get(caseId) as
    | { client_id: string; title: string }
    | undefined
  let n = 0
  for (const item of items) {
    const due = item.due_date || dueFallback
    if (!due) continue
    if (item.id) {
      const owned = db
        .prepare(`SELECT id FROM tasks WHERE id = ? AND hearing_id = ? AND ${notDeleted()}`)
        .get(item.id, hearingId)
      if (owned) continue
    }
    const exists = db
      .prepare(
        `SELECT id FROM tasks WHERE hearing_id = ? AND ${notDeleted()} AND IFNULL(work_kind, 'admin') = 'admin'
           AND (description = ? OR title = ?) LIMIT 1`
      )
      .get(hearingId, item.title, item.title) as { id: string } | undefined
    if (exists) continue
    createTask(actor, {
      title: item.title.slice(0, 80),
      description: item.title,
      venue: String(data.venue || '').trim() || '—',
      case_subject: cs?.title || null,
      due_date: due,
      case_id: caseId,
      client_id: cs?.client_id,
      work_kind: 'admin',
      status: 'not_done',
      hearing_id: hearingId
    })
    n += 1
  }
  return n
}

export { parsePostponedDate }

function judgmentFollowUp(text: string): string | undefined {
  if (/براءة|إدانة|ادانة|حكم نهائي|رفض الدعوى|قبول الطعن/.test(text)) {
    return 'يُستحسن استخراج صورة رسمية من الحكم وإضافتها كعمل إداري.'
  }
  return undefined
}

export function removeHearing(actor: AuthedUser, id: string) {
  softDelete('hearings', id)
  audit(actor, 'delete', 'hearings', id, `تم حذف الجلسة رقم ${id}`)
}
