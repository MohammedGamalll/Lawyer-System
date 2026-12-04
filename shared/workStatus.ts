import { cairoTodayIso } from './cairoDate'

export const WORK_DONE_STAMP = 'تم الإنجاز'
export const TASK_OUTCOME_NOT_DONE = 'لم ينجز'
export const TASK_OUTCOME_POSTPONED = 'مؤجل'

export const TASK_OUTCOME_SEEDS = [
  WORK_DONE_STAMP,
  TASK_OUTCOME_POSTPONED,
  TASK_OUTCOME_NOT_DONE,
  'تحدد له',
  'متابعة السكرتير بعد شهر'
] as const

const TASK_OUTCOME_STATUS: Record<string, string> = {
  [WORK_DONE_STAMP]: 'completed',
  [TASK_OUTCOME_NOT_DONE]: 'not_done',
  [TASK_OUTCOME_POSTPONED]: 'postponed'
}

export function statusFromOutcome(notes: unknown): string | undefined {
  const key = String(notes ?? '').trim()
  return TASK_OUTCOME_STATUS[key]
}

const TASK_CLOSED = new Set(['completed', 'cancelled', 'postponed'])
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
