import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import {
  DATE_PICKER_MAX_YEAR,
  DATE_PICKER_MIN_YEAR,
  WEEKDAY_SHORT_AR,
  WEEKDAY_SHORT_EN,
  calendarCells,
  formatDate,
  parseDateParts,
  parseTimeParts,
  parseTypedDate,
  shiftCalendarMonth,
  shiftCalendarYear,
  toIsoDate,
  toIsoTime,
  weekdayName
} from '../lib/datetime'
import { Button, Input, Select, useFloatingLayer } from './ui'

const MONTHS_AR = [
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
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

function OpenOnLabel({ children, onOpen }: { children: ReactNode; onOpen?: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const n = ref.current
    if (!n) return
    const open = () => {
      onOpen?.()
      const sel = n.querySelector('input, select, button') as HTMLElement | null
      sel?.focus()
    }
    n.addEventListener('open-on-label', open)
    return () => n.removeEventListener('open-on-label', open)
  }, [onOpen])
  return (
    <div ref={ref} data-open-on-label>
      {children}
    </div>
  )
}


export function DatePicker({
  value,
  onChange
}: {
  value?: string | number
  onChange: (iso: string) => void
}) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language === 'en' ? 'en' : 'ar'
  const months = lang === 'en' ? MONTHS_EN : MONTHS_AR
  const now = new Date()
  const parsed = parseDateParts(value ? String(value) : '')
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState(() => (parsed ? formatDate(toIsoDate(parsed.y, parsed.m, parsed.d), lang) : ''))
  const [view, setView] = useState(() => ({
    y: parsed?.y ?? now.getFullYear(),
    m: parsed?.m ?? now.getMonth() + 1
  }))
  const box = useRef<HTMLDivElement>(null)
  const popover = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ top: 0, left: 0 })
  const layer = useFloatingLayer()

  useEffect(() => {
    const next = parseDateParts(value ? String(value) : '')
    setTyped(next ? formatDate(toIsoDate(next.y, next.m, next.d), lang) : '')
    if (next) setView({ y: next.y, m: next.m })
  }, [value, lang])

  useLayoutEffect(() => {
    if (!open || !box.current) return
    const place = () => {
      const r = box.current!.getBoundingClientRect()
      const width = 280
      const height = 320
      let top = r.bottom + 6
      if (top + height > window.innerHeight - 8) top = Math.max(8, r.top - height - 6)
      let left = r.right - width
      if (left < 8) left = 8
      if (left + width > window.innerWidth - 8) left = window.innerWidth - width - 8
      setPos({ top, left })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open, view.y, view.m])

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node
      if (box.current?.contains(t) || popover.current?.contains(t)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [open])

  const years = useMemo(() => {
    const out: number[] = []
    const top = Math.max(DATE_PICKER_MAX_YEAR, parsed?.y || 0, now.getFullYear())
    for (let i = top; i >= DATE_PICKER_MIN_YEAR; i--) out.push(i)
    return out
  }, [now.getFullYear(), parsed?.y])

  const cells = calendarCells(view.y, view.m)
  const selected = parsed ? toIsoDate(parsed.y, parsed.m, parsed.d) : ''
  const todayIso = toIsoDate(now.getFullYear(), now.getMonth() + 1, now.getDate())

  const commit = (iso: string) => {
    onChange(iso)
    setTyped(formatDate(iso, lang))
    setOpen(false)
  }

  const applyTyped = () => {
    const iso = parseTypedDate(typed)
    if (iso) commit(iso)
    else setTyped(parsed ? formatDate(toIsoDate(parsed.y, parsed.m, parsed.d), lang) : '')
  }

  const weekShort = lang === 'en' ? WEEKDAY_SHORT_EN : WEEKDAY_SHORT_AR

  return (
    <OpenOnLabel onOpen={() => setOpen(true)}>
      <div ref={box} className={`relative w-full min-w-0 ${open ? 'z-30' : 'z-0'}`}>
        <Input
          className="relative z-[1] min-h-9 w-full min-w-0 px-2"
          dir="ltr"
          value={typed}
          placeholder="dd/mm/yyyy"
          onChange={(e) => setTyped(e.target.value)}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onPointerDown={() => setOpen(true)}
          onBlur={applyTyped}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              applyTyped()
            }
            if (e.key === 'Escape') setOpen(false)
          }}
        />
        {open
          ? createPortal(
              <div
                ref={popover}
                data-floating-menu
                className="pointer-events-auto fixed z-[80] w-[280px] rounded-md border border-navy-200 bg-white p-2 shadow-lg dark:border-navy-700 dark:bg-navy-900"
                style={{ top: pos.top, left: pos.left }}
                onMouseDown={(e) => {
                  const el = e.target as HTMLElement | null
                  if (el?.closest?.('select, option')) return
                  e.preventDefault()
                }}
                onPointerDown={(e) => {
                  const el = e.target as HTMLElement | null
                  if (el?.closest?.('select, option')) return
                  e.stopPropagation()
                }}
              >
                <div className="mb-2 space-y-1">
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="shrink-0 px-2"
                      onClick={() => setView((v) => shiftCalendarMonth(v.y, v.m, -1))}
                    >
                      ‹
                    </Button>
                    <Select
                      className="min-w-0 flex-1 px-2"
                      value={String(view.m)}
                      onChange={(e) => setView((v) => ({ ...v, m: Number(e.target.value) }))}
                    >
                      {months.map((name, i) => (
                        <option key={name} value={i + 1}>
                          {name}
                        </option>
                      ))}
                    </Select>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="shrink-0 px-2"
                      onClick={() => setView((v) => shiftCalendarMonth(v.y, v.m, 1))}
                    >
                      ›
                    </Button>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="shrink-0 px-2"
                      onClick={() => setView((v) => shiftCalendarYear(v.y, v.m, -1))}
                    >
                      ‹‹
                    </Button>
                    <Select
                      className="min-w-0 flex-1 px-2"
                      value={String(view.y)}
                      onChange={(e) => setView((v) => ({ ...v, y: Number(e.target.value) }))}
                    >
                      {years.map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </Select>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="shrink-0 px-2"
                      onClick={() => setView((v) => shiftCalendarYear(v.y, v.m, 1))}
                    >
                      ››
                    </Button>
                  </div>
                </div>
                <div className="grid grid-cols-7 gap-0.5 text-center text-[11px] font-semibold text-navy-600">
                  {weekShort.map((d) => (
                    <div key={d} className="py-1">
                      {d}
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-0.5">
                  {cells.map((day, i) => {
                    if (!day) return <div key={`e-${i}`} className="h-8" />
                    const iso = toIsoDate(view.y, view.m, day)
                    const isSel = iso === selected
                    const isToday = iso === todayIso
                    return (
                      <button
                        key={iso}
                        type="button"
                        className={`h-8 rounded text-sm ${
                          isSel
                            ? 'bg-navy-800 text-white'
                            : isToday
                              ? 'border border-navy-400 font-semibold'
                              : 'hover:bg-navy-50 dark:hover:bg-navy-800'
                        }`}
                        onClick={() => commit(iso)}
                      >
                        {day}
                      </button>
                    )
                  })}
                </div>
                <div className="mt-2 flex justify-between">
                  <Button type="button" variant="outline" size="sm" onClick={() => commit(todayIso)}>
                    {t('cal.today')}
                  </Button>
                  {!parsed ? null : (
                    <span className="self-center text-xs font-semibold text-navy-700 dark:text-navy-100">
                      {weekdayName(toIsoDate(parsed.y, parsed.m, parsed.d), lang)}
                    </span>
                  )}
                </div>
              </div>,
              layer || document.body
            )
          : null}
      </div>
    </OpenOnLabel>
  )
}

export function TimePicker({
  value,
  onChange
}: {
  value?: string | number
  onChange: (hhmm: string) => void
}) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language === 'en' ? 'en' : 'ar'
  const parsed = parseTimeParts(value ? String(value) : '')
  const empty = !parsed
  const h = parsed?.h ?? 9
  const min = parsed?.min ?? 0
  const isPm = h >= 12
  const h12 = h % 12 || 12

  const set = (hour12: number, minute: number, pm: boolean) => {
    let hh = hour12 % 12
    if (pm) hh += 12
    onChange(toIsoTime(hh, minute))
  }

  return (
    <OpenOnLabel>
      <div className="flex min-w-0 flex-wrap items-center gap-1">
        <Select className="w-[3.4rem] min-w-0 px-1" value={empty ? '' : String(h12)} onChange={(e) => set(Number(e.target.value), min, isPm)}>
          {empty && <option value="">{t('cal.hour')}</option>}
          {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </Select>
        <span className="text-navy-400">:</span>
        <Select className="w-[3.6rem] min-w-0 px-1" value={empty ? '' : String(min)} onChange={(e) => set(h12, Number(e.target.value), isPm)}>
          {empty && <option value="">{t('cal.minute')}</option>}
          {Array.from({ length: 60 }, (_, i) => i).map((n) => (
            <option key={n} value={n}>
              {String(n).padStart(2, '0')}
            </option>
          ))}
        </Select>
        <Select className="w-[4.2rem] min-w-0 px-1" value={empty ? '' : isPm ? 'pm' : 'am'} onChange={(e) => set(h12, min, e.target.value === 'pm')}>
          {empty && <option value="">{t('cal.period')}</option>}
          <option value="am">{lang === 'en' ? 'AM' : 'ص'}</option>
          <option value="pm">{lang === 'en' ? 'PM' : 'م'}</option>
        </Select>
      </div>
    </OpenOnLabel>
  )
}

export function DateTimePicker({
  value,
  onChange
}: {
  value?: string | number
  onChange: (iso: string) => void
}) {
  const raw = value ? String(value) : ''
  const datePart = parseDateParts(raw) ? raw.slice(0, 10) : ''
  const timeParsed = parseTimeParts(raw)
  const timePart = timeParsed ? toIsoTime(timeParsed.h, timeParsed.min) : ''
  const fallbackTime = timePart || '09:00'
  const fallbackDate = datePart || toIsoDate(new Date().getFullYear(), new Date().getMonth() + 1, new Date().getDate())
  return (
    <div className="space-y-2">
      <DatePicker value={datePart} onChange={(d) => onChange(`${d}T${fallbackTime}`)} />
      <TimePicker value={timePart} onChange={(tm) => onChange(`${fallbackDate}T${tm}`)} />
    </div>
  )
}
