import { describe, expect, it } from 'vitest'
import { expertHearingSchema, hearingSchema, taskSchema } from '../shared/schemas'
import { OFFICE_BRANDING, officeBrandingFills } from '../shared/officeDefaults'
import { OFFICE_LOOKUP_SEEDS as OFFICE_LISTS } from '../shared/officeLookupSeeds'
import { deriveTaskStatus, WORK_DONE_STAMP, stampIfEmpty, statusFromOutcome } from '../shared/workStatus'
import { WEEKDAY_SHORT_AR, calendarCells, parseTypedDate, shiftCalendarYear } from '../src/lib/datetime'
import { applyCreatedClient } from '../src/lib/caseForm'
import { upcomingAdminFromHearing } from '../shared/hearingUpcoming'
import { DEFAULT_PRINT_STATUS_FILTER, rowMatchesPrintStatus } from '../src/lib/venuePrint'

describe('work status from date', () => {
  it('sets upcoming when a task due date is in the future', () => {
    expect(deriveTaskStatus('2026-11-29', 'overdue', '2026-11-25')).toBe('upcoming')
  })

  it('keeps completed and stamps empty notes', () => {
    expect(deriveTaskStatus('2026-11-20', 'completed', '2026-11-25')).toBe('completed')
    expect(stampIfEmpty('')).toBe(WORK_DONE_STAMP)
  })

  it('keeps postponed even when the due date is in the past', () => {
    expect(deriveTaskStatus('2026-11-20', 'postponed', '2026-11-25')).toBe('postponed')
    expect(statusFromOutcome('تم الإنجاز')).toBe('completed')
    expect(statusFromOutcome('لم ينجز')).toBe('not_done')
    expect(statusFromOutcome('مؤجل')).toBe('postponed')
  })
})

describe('create-and-link extra client', () => {
  it('writes a new client onto the extra slot without replacing the primary', () => {
    const next = applyCreatedClient(
      {
        client_id: 'c-first',
        extra_clients: [{ client_id: '', capacity_first: '', capacity_appeal: '', capacity_cassation: '' }]
      },
      0,
      'c-second'
    )
    expect(next.client_id).toBe('c-first')
    expect((next.extra_clients as { client_id: string }[])[0].client_id).toBe('c-second')
  })
})

describe('year arrows and hearing same-session', () => {
  it('jumps a full year without stepping twelve months', () => {
    expect(shiftCalendarYear(2026, 11, 1)).toEqual({ y: 2027, m: 11 })
  })

  it('creates admin tasks only from upcoming procedures, not same-session text', () => {
    const items = upcomingAdminFromHearing({
      upcoming_procedures: [{ title: 'تصوير', due_date: '2026-12-01' }],
      required_documents: 'تقديم مذكرة',
      next_actions: 'إيداع حافظة'
    })
    expect(items).toEqual([{ id: undefined, title: 'تصوير', due_date: '2026-12-01' }])
    expect(upcomingAdminFromHearing({ required_documents: 'تقديم مذكرة' })).toEqual([])
  })
})

describe('print status filter', () => {
  it('drops completed work unless the completed box is checked', () => {
    const row = { status: 'completed', due_date: '2026-11-01' }
    expect(rowMatchesPrintStatus(row, DEFAULT_PRINT_STATUS_FILTER, '2026-11-29')).toBe(false)
    expect(rowMatchesPrintStatus(row, { ...DEFAULT_PRINT_STATUS_FILTER, completed: true }, '2026-11-29')).toBe(true)
    expect(rowMatchesPrintStatus({ status: 'not_done', due_date: '2026-11-29' }, DEFAULT_PRINT_STATUS_FILTER)).toBe(true)
    expect(rowMatchesPrintStatus({ status: 'postponed' }, DEFAULT_PRINT_STATUS_FILTER)).toBe(true)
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
