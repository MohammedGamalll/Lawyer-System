import { padProgramDigits, stripInternalPrefix } from './courtNumber'

export const DATE_PICKER_MIN_YEAR = 1940
export const DATE_PICKER_MAX_YEAR = 2050
export const DATE_INPUT_MAX = '2050-12-31'
export const DATE_INPUT_MIN = '1940-01-01'

const DATE_KEYS = new Set([
  'date',
  'birth_date',
  'hire_date',
  'filing_date',
  'received_date',
  'hearing_date',
  'previous_hearing_date',
  'next_hearing_date',
  'start_date',
  'due_date',
  'end_date',
  'issue_date',
  'expiry_date',
  'consultation_date',
  'payment_date',
  'expense_date',
  'invoice_date'
])

const DATETIME_KEYS = new Set(['remind_at', 'created_at', 'updated_at', 'last_login_at', 'locked_until'])

const AR_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر'
]

const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function parseDateParts(value?: string | null): { y: number; m: number; d: number } | null {
  if (!value) return null
  const s = String(value).trim()
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return null
  const y = Number(m[1])
  const mo = Number(m[2])
  const d = Number(m[3])
  if (!y || mo < 1 || mo > 12 || d < 1 || d > 31) return null
  return { y, m: mo, d }
}

export function parseTimeParts(value?: string | null): { h: number; min: number } | null {
  if (!value) return null
  const s = String(value).trim()
  const iso = s.match(/T(\d{2}):(\d{2})/)
  const plain = s.match(/^(\d{1,2}):(\d{2})/)
  const m = iso || plain
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  if (h < 0 || h > 23 || min < 0 || min > 59) return null
  return { h, min }
}

export function toIsoDate(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

export function calendarCells(year: number, month: number): (number | null)[] {
  const dim = daysInMonth(year, month)
  const first = new Date(year, month - 1, 1).getDay()
  const cells: (number | null)[] = []
  for (let i = 0; i < first; i++) cells.push(null)
  for (let d = 1; d <= dim; d++) cells.push(d)
  while (cells.length % 7) cells.push(null)
  return cells
}

export function parseTypedDate(raw: unknown): string | null {
  const s = String(raw ?? '')
    .trim()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
  if (!s) return null
  const iso = parseDateParts(s)
  if (iso) {
    if (iso.d > daysInMonth(iso.y, iso.m)) return null
    if (iso.y < DATE_PICKER_MIN_YEAR || iso.y > DATE_PICKER_MAX_YEAR) return null
    return toIsoDate(iso.y, iso.m, iso.d)
  }
  const m = s.match(/^(\d{1,2})[/\-.،](\d{1,2})[/\-.،](\d{2,4})$/)
  if (!m) return null
  const day = Number(m[1])
  const month = Number(m[2])
  let year = Number(m[3])
  if (year < 100) year += 2000
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null
  if (year < DATE_PICKER_MIN_YEAR || year > DATE_PICKER_MAX_YEAR) return null
  return toIsoDate(year, month, day)
}

const AR_WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']
const EN_WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const WEEKDAY_SHORT_AR = ['أحد', 'إثن', 'ثلا', 'أرب', 'خميس', 'جمعة', 'سبت']
export const WEEKDAY_SHORT_EN = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']

export function weekdayName(value?: string | null, lang: string = 'ar'): string {
  const p = parseDateParts(value)
  if (!p) return ''
  const dt = new Date(p.y, p.m - 1, p.d)
  if (Number.isNaN(dt.getTime())) return ''
  const names = lang === 'en' ? EN_WEEKDAYS : AR_WEEKDAYS
  return names[dt.getDay()] || ''
}

export function toIsoTime(h: number, min: number): string {
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`
}

export function daysInMonth(y: number, m: number) {
  return new Date(y, m, 0).getDate()
}

export function shiftCalendarMonth(y: number, m: number, delta: number) {
  const d = new Date(y, m - 1 + delta, 1)
  return { y: d.getFullYear(), m: d.getMonth() + 1 }
}

export function shiftCalendarYear(y: number, m: number, delta: number) {
  const next = Math.min(DATE_PICKER_MAX_YEAR, Math.max(DATE_PICKER_MIN_YEAR, y + delta))
  return { y: next, m }
}

export function formatDate(value?: string | null, lang: string = 'ar'): string {
  const p = parseDateParts(value)
  if (!p) return value ? String(value) : '—'
  const dd = String(p.d).padStart(2, '0')
  const mm = String(p.m).padStart(2, '0')
  return `${dd}/${mm}/${p.y}`
}

export function formatTime(value?: string | null, lang: string = 'ar'): string {
  const instant = parseInstant(value)
  if (instant) return formatHour(instant.getHours(), instant.getMinutes(), lang)
  const t = parseTimeParts(value)
  if (!t) {
    if (value && /^\d{2}:\d{2}/.test(String(value))) {
      const [h, min] = String(value).split(':').map(Number)
      return formatHour(h, min, lang)
    }
    return value ? String(value) : '—'
  }
  return formatHour(t.h, t.min, lang)
}

function parseInstant(value?: string | null): Date | null {
  if (!value) return null
  const s = String(value).trim()
  if (!/T\d{2}:\d{2}/.test(s) && !/Z$/.test(s) && !/[+-]\d{2}:\d{2}$/.test(s)) return null
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? null : d
}

function formatLocalDate(d: Date): string {
  const dd = String(d.getDate()).padStart(2, '0')
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  return `${dd}/${mm}/${d.getFullYear()}`
}

function formatHour(h: number, min: number, lang: string) {
  const period = h >= 12
  const h12 = h % 12 || 12
  const mm = String(min).padStart(2, '0')
  if (lang === 'en') return `${h12}:${mm} ${period ? 'PM' : 'AM'}`
  return `${h12}:${mm} ${period ? 'م' : 'ص'}`
}

export function formatDateTime(value?: string | null, lang: string = 'ar'): string {
  if (!value) return '—'
  const instant = parseInstant(value)
  if (instant) return `${formatLocalDate(instant)} ${formatHour(instant.getHours(), instant.getMinutes(), lang)}`
  const date = formatDate(value, lang)
  const hasTime = /T\d{2}:\d{2}/.test(String(value)) || /\d{2}:\d{2}:\d{2}/.test(String(value))
  if (!hasTime) return date
  return `${date} ${formatTime(value, lang)}`
}

export function prettyFileName(name: string, lang: string = 'ar'): string {
  const raw = String(name || '').trim()
  if (!raw) return '—'
  const wa = raw.match(/(\d{4})-(\d{2})-(\d{2})\s+at\s+(\d{1,2})[.:](\d{2})[.:](\d{2})\s*(AM|PM)/i)
  if (wa) {
    let h = Number(wa[4])
    const min = Number(wa[5])
    const ap = wa[7].toUpperCase()
    if (ap === 'PM' && h < 12) h += 12
    if (ap === 'AM' && h === 12) h = 0
    const date = formatDate(`${wa[1]}-${wa[2]}-${wa[3]}`, lang)
    const ext = (raw.match(/\.[a-z0-9]+$/i) || [''])[0]
    return `${date} ${formatHour(h, min, lang)}${ext}`
  }
  return raw.replace(/(\d{4})-(\d{2})-(\d{2})/g, (_, y, m, d) => formatDate(`${y}-${m}-${d}`, lang))
}

export function isDateKey(key: string) {
  return DATE_KEYS.has(key) || key.endsWith('_date')
}

export function isDateTimeKey(key: string) {
  return DATETIME_KEYS.has(key) || key.endsWith('_at')
}

export function isTimeKey(key: string) {
  return key.endsWith('_time') || key === 'time' || key === 'check_in' || key === 'check_out'
}

export function formatCell(key: string, value: unknown, lang: string, translate: (k: string) => string): string {
  if (value === null || value === undefined || value === '') return '—'
  if (key === 'case_number' || key === 'program_code') return padProgramDigits(value) || '—'
  if (key === 'client_number') return stripInternalPrefix(value) || '—'
  if (key === 'file_name' || key === 'file' || key === 'original_name') return prettyFileName(String(value), lang)
  if (isDateTimeKey(key)) return formatDateTime(String(value), lang)
  if (isTimeKey(key) && !isDateKey(key)) return formatTime(String(value), lang)
  if (isDateKey(key)) return formatDate(String(value), lang)
  const raw = String(value)
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
    return /T\d{2}:\d{2}/.test(raw) || /\d{2}:\d{2}:\d{2}/.test(raw) ? formatDateTime(raw, lang) : formatDate(raw, lang)
  }
  if (/\d{4}-\d{2}-\d{2}\s+at\s+/i.test(raw)) return prettyFileName(raw, lang)
  const statusKey = `status.${raw}`
  const status = translate(statusKey)
  if (status && status !== statusKey) return status
  const typeKey = `types.${raw}`
  const typed = translate(typeKey)
  if (typed && typed !== typeKey) return typed
  return raw
}

export const monthNames = (lang: string) => (lang === 'en' ? EN_MONTHS : AR_MONTHS)
