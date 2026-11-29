import { describe, expect, it } from 'vitest'
import { expertHearingSchema, hearingSchema, taskSchema } from '../shared/schemas'
import { OFFICE_BRANDING, officeBrandingFills } from '../shared/officeDefaults'
import { OFFICE_LOOKUP_SEEDS as OFFICE_LISTS } from '../shared/officeLookupSeeds'
import { deriveTaskStatus, WORK_DONE_STAMP, stampIfEmpty } from '../shared/workStatus'
import { WEEKDAY_SHORT_AR, calendarCells, parseTypedDate } from '../src/lib/datetime'

describe('work status from date', () => {
  it('sets upcoming when a task due date is in the future', () => {
    expect(deriveTaskStatus('2026-11-29', 'overdue', '2026-11-25')).toBe('upcoming')
  })

  it('keeps completed and stamps empty notes', () => {
    expect(deriveTaskStatus('2026-11-20', 'completed', '2026-11-25')).toBe('completed')
    expect(stampIfEmpty('')).toBe(WORK_DONE_STAMP)
  })
})

describe('required venue', () => {
  it('rejects hearings, expert hearings, and execution tasks without a venue', () => {
    expect(hearingSchema.safeParse({ case_id: 'c1', hearing_date: '2026-11-28' }).success).toBe(false)
    expect(expertHearingSchema.safeParse({ case_id: 'c1', hearing_date: '2026-11-28' }).success).toBe(false)
    expect(taskSchema.safeParse({ description: 'إعلان', due_date: '2026-11-28', work_kind: 'execution' }).success).toBe(
      false
    )
  })

  it('accepts the same records when venue is set', () => {
    expect(hearingSchema.safeParse({ case_id: 'c1', hearing_date: '2026-11-28', venue: 'الهرم' }).success).toBe(true)
    expect(expertHearingSchema.safeParse({ case_id: 'c1', hearing_date: '2026-11-28', venue: 'الهرم' }).success).toBe(
      true
    )
    expect(
      taskSchema.safeParse({
        description: 'إعلان',
        due_date: '2026-11-28',
        work_kind: 'execution',
        venue: 'الهرم'
      }).success
    ).toBe(true)
  })
})

describe('office source defaults', () => {
  it('fills generic empty office branding from source', () => {
    const fills = officeBrandingFills({ office_name: 'مكتب المحاماة', office_phone: '' })
    expect(fills.office_name).toBe(OFFICE_BRANDING.office_name)
    expect(fills.office_phone).toBe(OFFICE_BRANDING.office_phone)
    expect(OFFICE_LISTS.venue.length).toBeGreaterThan(10)
  })
})

describe('month calendar helpers', () => {
  it('parses typed dates and builds a November 2026 grid', () => {
    expect(parseTypedDate('29/11/2026')).toBe('2026-11-29')
    expect(parseTypedDate('2026-11-29')).toBe('2026-11-29')
    const cells = calendarCells(2026, 11)
    expect(cells.filter((d) => d === 1)).toHaveLength(1)
    expect(cells.filter((d) => d === 30)).toHaveLength(1)
    expect(cells.filter((d) => d != null)).toHaveLength(30)
    expect(WEEKDAY_SHORT_AR).toEqual(['أحد', 'إثن', 'ثلا', 'أرب', 'خميس', 'جمعة', 'سبت'])
  })
})
