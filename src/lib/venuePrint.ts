import { cairoTodayIso } from '@shared/cairoDate'

export type PrintStatusFilter = {
  not_done: boolean
  postponed: boolean
  overdue: boolean
  upcoming: boolean
  completed: boolean
}

export const DEFAULT_PRINT_STATUS_FILTER: PrintStatusFilter = {
  not_done: true,
  postponed: true,
  overdue: true,
  upcoming: true,
  completed: false
}

export function rowMatchesPrintStatus(
  row: Record<string, unknown>,
  filter: PrintStatusFilter,
  today = cairoTodayIso()
): boolean {
  const st = String(row.status || '').trim()
  if (st === 'cancelled') return false
  if (st === 'completed' || st === 'done') return filter.completed
  if (st === 'postponed') return filter.postponed
  if (st === 'overdue') return filter.overdue
  if (st === 'upcoming') return filter.upcoming
  if (st === 'not_done' || st === 'new' || st === 'in_progress') return filter.not_done
  const day = String(row.hearing_date || row.due_date || '').slice(0, 10)
  if (day && day > today) return filter.upcoming
  if (day && day < today) return filter.overdue
  return filter.not_done
}

export function uniqueVenues(values: string[]): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const raw of values) {
    const v = String(raw || '').trim()
    if (!v) continue
    const key = v.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(v)
    if (out.length >= 3) break
  }
  return out
}

export function mergePrintRows(groups: Record<string, unknown>[][]): Record<string, unknown>[] {
  const seen = new Set<string>()
  const out: Record<string, unknown>[] = []
  for (const rows of groups) {
    for (const row of rows) {
      const id = String(row.id || '')
      if (id) {
        if (seen.has(id)) continue
        seen.add(id)
      }
      out.push(row)
    }
  }
  return out
}

export function venueSheetLabel(venues: string[], range = '') {
  const names = uniqueVenues(venues)
  const head = names.join(' — ')
  return range ? `${head} (${range})` : head
}
