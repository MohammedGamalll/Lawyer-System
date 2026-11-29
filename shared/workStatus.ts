import { cairoTodayIso } from './cairoDate'

export const WORK_DONE_STAMP = 'تم الإنجاز'

const TASK_CLOSED = new Set(['completed', 'cancelled'])
const HEARING_CLOSED = new Set(['done', 'cancelled', 'judged', 'client_absent', 'lawyer_absent'])

export function deriveTaskStatus(dueDate: unknown, current: unknown, today = cairoTodayIso()): string {
  const status = String(current || 'not_done').trim() || 'not_done'
  if (TASK_CLOSED.has(status)) return status
  const day = String(dueDate || '').slice(0, 10)
  if (!day) return status
  if (day > today) return 'upcoming'
  if (day < today) return 'overdue'
  if (status === 'overdue') return 'not_done'
  return status
}

export function deriveHearingStatus(hearingDate: unknown, current: unknown, today = cairoTodayIso()): string {
  const status = String(current || 'upcoming').trim() || 'upcoming'
  if (HEARING_CLOSED.has(status)) return status
  const day = String(hearingDate || '').slice(0, 10)
  if (day && day > today) return 'upcoming'
  return status
}

export function stampIfEmpty(current: unknown, stamp = WORK_DONE_STAMP): string {
  const v = String(current ?? '').trim()
  return v || stamp
}
