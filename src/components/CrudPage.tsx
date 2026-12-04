import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { invoke } from '../lib/api'
import { ApiError } from '../lib/api'
import { similarFromError } from '../lib/similarError'
import { useApp } from '../store'
import { Button, Field, Input, Select, Textarea, Modal, PageHeader, PasswordInput, StatusBadge, ConfirmBar, RowMenu } from './ui'
import { DatePicker, DateTimePicker, TimePicker } from './DateTimePicker'
import { EntitySelect } from './EntitySelect'
import { LookupCombo } from './LookupCombo'
import { CaseTypeCombo } from './CaseTypeCombo'
import { formatCell } from '../lib/datetime'
import { formatProgramCode, isManualProgramCode } from '../lib/courtNumber'
import { applyPrintColFilters, compactTableHtml, escPrint, printVal, sendPrint } from '../lib/printKit'

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100, 500, 1000]

function storedListPageSize(channel: string) {
  try {
    const n = Number(localStorage.getItem(`listPageSize:${channel}`))
    if (PAGE_SIZE_OPTIONS.includes(n)) return n
  } catch {
    /* ignore */
  }
  return 10
}
import type { LookupKind } from '../lib/lookups'
import { emailSchema, msg, nationalIdSchema, phoneSchema } from '@shared/schemas'
import { TableVirtuoso } from 'react-virtuoso'
import { useDebouncedValue } from '../lib/useDebouncedValue'
import { getListCache, listCacheKey, setListCache } from '../lib/listCache'
import { SimilarClientModal } from './SimilarClientModal'
import { defaultWidthCh } from '../lib/fieldWidth'
import { hydrateCaseForm } from '../lib/caseForm'
import { statusFromOutcome } from '@shared/workStatus'
import { onDataChanged } from '../lib/bus'

export type SetField = (name: string, value: unknown | ((prev: unknown) => unknown)) => void

export type FieldDef = {
  name: string
  label: string
  type?: 'text' | 'textarea' | 'select' | 'date' | 'time' | 'number' | 'password' | 'datetime-local' | 'combo'
  required?: boolean
  options?: { value: string | number; label: string }[]
  comboKind?: string
  quickAdd?: boolean
  lookup?:
    | 'clients'
    | 'cases'
    | 'lawyers'
    | 'users'
    | 'cashboxes'
    | 'caseTypes'
    | 'expenseCategories'
    | 'roles'
    | 'opponents'
    | 'employees'
    | 'hearings'
    | 'contracts'
  size?: 'sm' | 'xs'
  widthCh?: number
  hidden?: boolean
  hideWhen?: (values: Record<string, unknown>) => boolean
  hint?: string
}

export function schemaFromFields(fields: FieldDef[]) {
  const shape: Record<string, z.ZodTypeAny> = {}
  for (const f of fields) {
    if (f.hidden) continue
    if (f.name === 'national_id') shape[f.name] = nationalIdSchema
    else if (f.name === 'phone' || f.name === 'phone2' || f.name === 'whatsapp' || f.name === 'phone_home' || f.name === 'phone_work') shape[f.name] = phoneSchema
    else if (f.name === 'email') shape[f.name] = emailSchema
    else if (f.required && f.type === 'number') shape[f.name] = z.coerce.number({ required_error: msg.required, invalid_type_error: msg.required })
    else if (f.required) shape[f.name] = z.string({ required_error: msg.required }).min(1, msg.required)
    else shape[f.name] = z.any().optional()
  }
  return z.object(shape).passthrough()
}

export function FormFields({
  fields,
  values,
  onChange,
  errors,
  register,
  extra,
  extraAfter,
  compact
}: {
  fields: FieldDef[]
  values: Record<string, unknown>
  onChange: (name: string, value: unknown) => void
  errors?: Record<string, string>
  register?: (name: string) => Record<string, unknown>
  extra?: React.ReactNode
  extraAfter?: string
  compact?: boolean
}) {
  return (
    <div className={compact ? 'flex flex-wrap items-start gap-x-2 gap-y-1' : 'flex flex-wrap items-start gap-x-3 gap-y-2'}>
      {fields.map((f) => {
        if (f.hidden || f.hideWhen?.(values)) return null
        const opts = f.options
        const val = (values[f.name] as string | number | undefined) ?? ''
        const full = f.type === 'textarea'
        const ch = defaultWidthCh({ type: f.type, size: f.size, widthCh: f.widthCh, lookup: f.lookup, name: f.name })
        const err = errors?.[f.name]
        const reg = (register ? register(f.name) : {}) as {
          onChange?: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => void
        }
        return (
          <React.Fragment key={f.name}>
          <div className={full ? 'w-full basis-full' : 'max-w-full'} style={full ? undefined : { width: `${ch}ch` }}>
            <Field label={f.label} required={f.required} error={err} hint={f.hint}>
              {f.comboKind ? (
                <LookupCombo
                  kind={f.comboKind}
                  value={String(val)}
                  multiline={f.type === 'textarea'}
                  onChange={(v) => {
                    onChange(f.name, v)
                    if (f.comboKind === 'task_outcome') {
                      const st = statusFromOutcome(v)
                      if (st) onChange('status', st)
                    }
                  }}
                />
              ) : f.type === 'textarea' ? (
                <Textarea {...reg} value={String(val)} onChange={(e) => { reg.onChange?.(e); onChange(f.name, e.target.value) }} />
              ) : f.lookup === 'caseTypes' ? (
                <CaseTypeCombo value={String(val)} onChange={(v) => onChange(f.name, v)} />
              ) : f.lookup ? (
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <EntitySelect
                      kind={f.lookup as LookupKind}
                      value={val}
                      clientId={f.lookup === 'cases' ? (values.client_id as string | number | undefined) : undefined}
                      onChange={(v) => onChange(f.name, v === '' ? '' : v)}
                    />
                  </div>
                  {f.quickAdd ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="h-9 w-9 shrink-0 px-0 text-lg"
                      title="+"
                      onClick={() => onChange('__quick_client', !values.__quick_client)}
                    >
                      +
                    </Button>
                  ) : null}
                </div>
              ) : f.type === 'select' ? (
                <Select {...reg} value={String(val)} onChange={(e) => { reg.onChange?.(e); onChange(f.name, e.target.value) }}>
                  <option value="">—</option>
                  {(opts ?? []).map((o) => (
                    <option key={String(o.value)} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </Select>
              ) : f.type === 'date' ? (
                <DatePicker value={String(val || '')} onChange={(iso) => onChange(f.name, iso)} />
              ) : f.type === 'time' ? (
                <TimePicker value={String(val || '')} onChange={(hhmm) => onChange(f.name, hhmm)} />
              ) : f.type === 'datetime-local' ? (
                <DateTimePicker value={String(val || '')} onChange={(iso) => onChange(f.name, iso)} />
              ) : f.type === 'password' ? (
                <PasswordInput
                  autoComplete="new-password"
                  {...reg}
                  value={String(val)}
                  onChange={(e) => {
                    reg.onChange?.(e)
                    onChange(f.name, e.target.value)
                  }}
                />
              ) : (
                <Input
                  type={f.type || 'text'}
                  autoComplete="off"
                  {...reg}
                  value={String(val)}
                    onChange={(e) => {
                      reg.onChange?.(e)
                      onChange(f.name, f.type === 'number' ? Number(e.target.value) : e.target.value)
                    }}
                />
              )}
            </Field>
          </div>
          {extraAfter === f.name && extra ? <div className="w-full basis-full">{extra}</div> : null}
          </React.Fragment>
        )
      })}
      {!extraAfter && extra ? <div className="w-full basis-full">{extra}</div> : null}
    </div>
  )
}

export type Column = {
  key: string
  label: string
  status?: boolean
  money?: boolean
  widthCh?: number
  keepText?: boolean
  render?: (row: Record<string, unknown>) => React.ReactNode
  cellTitle?: (row: Record<string, unknown>) => string
  onCellClick?: (row: Record<string, unknown>) => void
}

export function CrudPage({
  title,
  listChannel,
  createChannel,
  updateChannel,
  removeChannel,
  createPerm,
  updatePerm,
  deletePerm,
  columns,
  fields,
  schema,
  createSchema,
  updateSchema,
  extraFilters,
  listFilters,
  onRowOpen,
  extraActions,
  rowActions,
  formExtra,
  formExtraAfter,
  formPrefix,
  formBody,
  afterSave,
  onEditRow,
  defaults,
  idleUntilSearch,
  hideQuickSearch,
  emptyHint,
  compactForm,
  onRowsLoaded,
  pageSize: _pageSizeProp,
  embedded,
  onPrint
}: {
  title: string
  listChannel: string
  createChannel?: string
  updateChannel?: string
  removeChannel?: string
  createPerm?: string
  updatePerm?: string
  deletePerm?: string
  columns: Column[]
  fields: FieldDef[]
  schema?: z.ZodTypeAny
  createSchema?: z.ZodTypeAny
  updateSchema?: z.ZodTypeAny
  extraFilters?: React.ReactNode
  listFilters?: Record<string, unknown>
  onRowOpen?: (row: Record<string, unknown>, edit: () => void) => void
  extraActions?: React.ReactNode
  rowActions?: (row: Record<string, unknown>, reload: () => Promise<void>) => React.ReactNode
  formExtra?: (form: Record<string, unknown>, setField: SetField) => React.ReactNode
  formExtraAfter?: string
  formPrefix?: (form: Record<string, unknown>, setField: SetField) => React.ReactNode
  formBody?: (
    form: Record<string, unknown>,
    setField: SetField,
    errors: Record<string, string>
  ) => React.ReactNode
  afterSave?: (info: { created: boolean; result: unknown; form: Record<string, unknown> }) => void | Promise<void>
  onEditRow?: (row: Record<string, unknown>) => void
  defaults?: Record<string, unknown>
  idleUntilSearch?: boolean
  hideQuickSearch?: boolean
  emptyHint?: string
  compactForm?: boolean
  onRowsLoaded?: (rows: Record<string, unknown>[], total: number) => void
  pageSize?: number
  embedded?: boolean
  onPrint?: (ctx: { colFilters: Record<string, string> }) => void
}) {
  const { t, i18n } = useTranslation()
  const { toast, can, pageMeta, page: appPage, setPage: setAppPage } = useApp()
  const [q, setQ] = useState('')
  const debouncedQ = useDebouncedValue(q, 300)
  const [page, setPage] = useState(1)
  const [printing, setPrinting] = useState(false)
  const [data, setData] = useState<{ rows: Record<string, unknown>[]; total: number; pageSize: number }>({ rows: [], total: 0, pageSize: 20 })
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Record<string, unknown> | null>(null)
  const [form, setForm] = useState<Record<string, unknown>>({})
  const [del, setDel] = useState<Record<string, unknown> | null>(null)
  const [saving, setSaving] = useState(false)
  const [similar, setSimilar] = useState<{ id: string; client_number: string; full_name: string } | null>(null)
  const [pendingPayload, setPendingPayload] = useState<Record<string, unknown> | null>(null)
  const [sortKey, setSortKey] = useState<string | null>(null)
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [colFilters, setColFilters] = useState<Record<string, string>>({})
  const debouncedColFilters = useDebouncedValue(colFilters, 300)
  const [listPageSize, setListPageSize] = useState(() => storedListPageSize(listChannel))
  const tableWrapRef = useRef<HTMLDivElement>(null)
  const [tableHeight, setTableHeight] = useState(embedded ? 360 : 520)
  const skipFilterPageReset = useRef(true)
  const zodSchema = (editing ? updateSchema : createSchema) ?? schema ?? schemaFromFields(fields)
  const rhf = useForm<Record<string, unknown>>({ resolver: zodResolver(zodSchema as never), values: form, mode: 'onBlur' })
  const openRef = useRef(open)
  openRef.current = open
  const staleRef = useRef(false)
  const dataScope = listChannel.split(':')[0] || '*'

  const setField: SetField = (n, v) => {
    setForm((prev) => {
      const nextVal = typeof v === 'function' ? (v as (p: unknown) => unknown)(prev[n]) : v
      rhf.setValue(n as never, nextVal as never, { shouldValidate: false, shouldDirty: true })
      return { ...prev, [n]: nextVal }
    })
  }
  const columnFilters = useMemo(() => {
    const out: Record<string, string> = {}
    for (const [k, v] of Object.entries(debouncedColFilters)) {
      const s = v.trim()
      if (s) out[k] = s
    }
    return out
  }, [debouncedColFilters])
  const hasListFilter =
    Object.values(listFilters || {}).some((v) => String(v ?? '').trim()) || Object.keys(columnFilters).length > 0
  const queryPayload = {
    page,
    pageSize: listPageSize,
    search: debouncedQ,
    filters: listFilters || {},
    columnFilters,
    sortBy: sortKey || undefined,
    sortDir
  }

  const load = async () => {
    if (idleUntilSearch && !debouncedQ.trim() && !hasListFilter) {
      setData({ rows: [], total: 0, pageSize: listPageSize })
      return
    }
    const key = listCacheKey(listChannel, queryPayload)
    const cached = getListCache<{ rows: Record<string, unknown>[]; total: number; pageSize: number }>(key)
    if (cached) {
      setData(cached)
      onRowsLoaded?.(cached.rows, cached.total)
    }
    const res = await invoke<{ rows: Record<string, unknown>[]; total: number; pageSize: number }>(listChannel, queryPayload)
    setListCache(key, res)
    setData(res)
    onRowsLoaded?.(res.rows, res.total)
  }

  const printList = async () => {
    setPrinting(true)
    try {
      const res = await invoke<{ rows: Record<string, unknown>[]; total: number }> (listChannel, {
        page: 1,
        pageSize: 1000,
        print: true,
        search: debouncedQ,
        filters: listFilters || {},
        columnFilters,
        sortBy: sortKey || undefined,
        sortDir
      })
      const fetched = res.rows || []
      const rows = applyPrintColFilters(fetched, colFilters, i18n.language, t)
      const printCols = columns.filter((c) => c.key !== 'document_id')
      const body = compactTableHtml({
        columns: printCols.map((c) => ({ label: c.label })),
        rows: rows.map((r) =>
          printCols.map((c) => escPrint(printVal(c.key, r[c.key], i18n.language, t) || String(r[c.key] ?? '')))
        ),
        notesLabel: t('printKit.notes'),
        emptyLabel: t('noData')
      })
      await sendPrint('report', title, body)
      if ((res.total || 0) > fetched.length) toast(t('printListCapped', { count: fetched.length }))
    } catch (e) {
      toast((e as Error).message, 'err')
    } finally {
      setPrinting(false)
    }
  }

  useLayoutEffect(() => {
    if (embedded) {
      setTableHeight(360)
      return
    }
    const el = tableWrapRef.current
    if (!el) return
    const measure = () => {
      const top = el.getBoundingClientRect().top
      setTableHeight(Math.max(280, Math.floor(window.innerHeight - top - 64)))
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [embedded, hideQuickSearch, title])

  useEffect(() => {
    if (skipFilterPageReset.current) {
      skipFilterPageReset.current = false
      return
    }
    setPage(1)
  }, [JSON.stringify(columnFilters), sortKey, sortDir, JSON.stringify(listFilters)])

  useEffect(() => {
    load().catch((e) => toast(e.message, 'err'))
  }, [page, debouncedQ, listChannel, JSON.stringify(listFilters), JSON.stringify(columnFilters), sortKey, sortDir, idleUntilSearch, listPageSize])

  useEffect(
    () =>
      onDataChanged(() => {
        if (openRef.current) {
          staleRef.current = true
          return
        }
        load().catch(() => undefined)
      }, dataScope),
    [listChannel, page, debouncedQ, JSON.stringify(listFilters), JSON.stringify(columnFilters), sortKey, sortDir, listPageSize, dataScope]
  )

  useEffect(() => {
    if (open || !staleRef.current) return
    staleRef.current = false
    load().catch(() => undefined)
  }, [open])

  useEffect(() => {
    if (!pageMeta.edit_id) return
    const editId = String(pageMeta.edit_id)
    const fromList = data.rows.find((r) => String(r.id) === editId)
    const rest = { ...pageMeta }
    delete rest.edit_id
    setAppPage(appPage, rest, { replace: true })
    if (fromList) {
      startEdit(fromList)
      return
    }
    const getChannel = listChannel.replace(/:list$/, ':get')
    invoke<Record<string, unknown>>(getChannel, editId)
      .then((row) => startEdit(row))
      .catch((e) => toast((e as Error).message, 'err'))
  }, [pageMeta.edit_id])

  useEffect(() => {
    if (!pageMeta.create) return
    const prefill: Record<string, unknown> = {}
    if (pageMeta.case_id) prefill.case_id = pageMeta.case_id
    if (pageMeta.client_id) prefill.client_id = pageMeta.client_id
    if (pageMeta.work_kind) prefill.work_kind = pageMeta.work_kind
    if (pageMeta.hearing_id) prefill.hearing_id = pageMeta.hearing_id
    if (pageMeta.prefill && typeof pageMeta.prefill === 'object') Object.assign(prefill, pageMeta.prefill)
    startCreate(prefill)
    const rest = { ...pageMeta }
    delete rest.create
    setAppPage(appPage, rest, { replace: true })
  }, [pageMeta.create])

  const startCreate = (prefill: Record<string, unknown> = {}) => {
    setEditing(null)
    const next = { ...(defaults || {}), ...prefill }
    setForm(next)
    rhf.reset(next)
    setOpen(true)
  }
  const startEdit = (row: Record<string, unknown>) => {
    void (async () => {
    setEditing(row)
    let next: Record<string, unknown> = { ...row, password: '' }
    delete next.password_hash
    if (listChannel === 'clients:list' && row.id) {
      try {
        const full = await invoke<Record<string, unknown>>('clients:get', row.id)
        next = { ...next, ...full }
        delete next.contacts
        if (next.address2) next.__show_address2 = true
      } catch {
        /* keep list row */
      }
    }
    if (listChannel === 'opponents:list' && row.id) {
      try {
        const full = await invoke<Record<string, unknown>>('opponents:get', row.id)
        const opp = (full.opponent as Record<string, unknown> | undefined) || full
        next = { ...next, ...opp }
        if (next.address2) next.__show_address2 = true
      } catch {
        /* keep list row */
      }
    }
    if (listChannel === 'hearings:list' && row.id) {
      try {
        const full = await invoke<Record<string, unknown>>('hearings:get', row.id)
        next = { ...next, ...full }
      } catch {
        /* keep list row */
      }
    }
    if (listChannel === 'experts:list' && row.id) {
      try {
        const full = await invoke<Record<string, unknown>>('experts:get', row.id)
        next = { ...next, ...full }
      } catch {
        /* keep list row */
      }
    }
    if (listChannel === 'cases:list' && row.id) {
      try {
        const full = await invoke<Record<string, unknown>>('cases:get', row.id)
        next = hydrateCaseForm(next, full)
      } catch {
        /* keep list row */
      }
    }
    setForm(next)
    rhf.reset(next)
    setOpen(true)
    })()
  }
  const save = rhf.handleSubmit(async (values) => {
    setSaving(true)
    const payload: Record<string, unknown> = { ...form, ...(values as Record<string, unknown>) }
    if (Array.isArray(form.upcoming_procedures)) payload.upcoming_procedures = form.upcoming_procedures
    let result: unknown
    try {
      const pwd = String(payload.password ?? form.password ?? '').trim()
      if (pwd) payload.password = pwd
      else delete payload.password
      if (payload.__numbering_mode && !payload.numbering_mode) payload.numbering_mode = payload.__numbering_mode
      for (const k of Object.keys(payload)) {
        if (k.startsWith('__')) delete payload[k]
      }
      if (!editing && createChannel === 'users:create' && !payload.password) {
        toast(t('users.passwordRequired'), 'err')
        setSaving(false)
        return
      }
      if (editing && updateChannel) result = await invoke(updateChannel, editing.id, payload)
      else if (createChannel) result = await invoke(createChannel, payload)
      await afterSave?.({ created: !editing, result, form })
      const extra = result as { followUp?: string; autoHearing?: boolean; autoTasks?: number } | undefined
      if (extra?.autoHearing) toast(t('hearings.autoCreated'))
      if (extra?.autoTasks) toast(t('hearings.autoTasks', { count: extra.autoTasks }))
      if (extra?.followUp) toast(extra.followUp)
      toast(t('savedOk'))
      setOpen(false)
      setSimilar(null)
      setPendingPayload(null)
      await load()
    } catch (e) {
      const err = e as ApiError
      const hit = similarFromError(err)
      if (hit) {
        setSimilar(hit)
        setPendingPayload(payload)
        return
      }
      toast(err.message, 'err')
      if (err.fieldErrors) {
        for (const [k, v] of Object.entries(err.fieldErrors)) {
          rhf.setError(k as never, { message: v })
        }
      }
    } finally {
      setSaving(false)
    }
  })
  const doDelete = async () => {
    if (!del || !removeChannel) return
    try {
      await invoke(removeChannel, del.id)
      toast(t('deletedOk'))
      setDel(null)
      await load()
    } catch (e) {
      toast((e as Error).message, 'err')
    }
  }

  const pages = Math.max(1, Math.ceil(data.total / (data.pageSize || 20)))
  const fieldErrors: Record<string, string> = {}
  for (const [k, v] of Object.entries(rhf.formState.errors)) {
    const msgText = (v as { message?: string })?.message
    if (msgText) fieldErrors[k] = msgText
  }

  const toggleSort = (key: string) => {
    if (sortKey !== key) {
      setSortKey(key)
      setSortDir('asc')
    } else if (sortDir === 'asc') setSortDir('desc')
    else {
      setSortKey(null)
      setSortDir('asc')
    }
  }

  const displayRows = data.rows

  const colStyle = (c: Column): React.CSSProperties | undefined =>
    c.widthCh
      ? {
          width: `${c.widthCh}ch`,
          minWidth: `${c.widthCh}ch`,
          ...(c.keepText ? {} : { maxWidth: `${c.widthCh}ch` })
        }
      : undefined

  const colGroup = (
    <colgroup>
      {columns.map((c) => (
        <col key={c.key} style={colStyle(c)} />
      ))}
      <col style={{ width: '3.5rem' }} />
    </colgroup>
  )

  const rowCells = (row: Record<string, unknown>) => (
    <>
      {columns.map((c) => (
        <td
          key={c.key}
          title={c.cellTitle?.(row) ?? formatCell(c.key, row[c.key], i18n.language, t)}
          style={colStyle(c)}
          className={`${c.keepText ? 'cell-keep' : 'truncate'} px-2 py-1.5 text-start align-middle leading-relaxed text-navy-900 dark:text-white ${c.onCellClick ? 'cursor-pointer underline decoration-navy-300' : ''}`}
          onClick={(e) => {
            if (!c.onCellClick) return
            e.stopPropagation()
            c.onCellClick(row)
          }}
        >
          {c.render ? (
            c.render(row)
          ) : c.status ? (
            <StatusBadge value={String(row[c.key] ?? '')} />
          ) : c.money ? (
            Number(row[c.key] ?? 0).toLocaleString(i18n.language === 'en' ? 'en-EG' : 'ar-EG')
          ) : (
            formatCell(c.key, row[c.key], i18n.language, t)
          )}
        </td>
      ))}
      <td className="w-12 px-1 py-2 text-center align-middle" data-no-row onClick={(e) => e.stopPropagation()}>
        <RowMenu
          items={[
            ...(onRowOpen ? [{ label: t('details'), onClick: () => onRowOpen(row, () => startEdit(row)) }] : []),
            ...(onEditRow || (updateChannel && (!updatePerm || can(updatePerm)))
              ? [{ label: t('edit'), onClick: () => (onEditRow ? onEditRow(row) : startEdit(row)) }]
              : []),
            ...(removeChannel && (!deletePerm || can(deletePerm))
              ? [{ label: t('delete'), onClick: () => setDel(row), danger: true }]
              : [])
          ]}
          extra={rowActions?.(row, load)}
        />
      </td>
    </>
  )

  const headerRows = (
    <>
      <tr>
        {columns.map((c) => (
          <th
            key={c.key}
            style={colStyle(c)}
            className={`${c.keepText ? 'cell-keep' : 'truncate'} px-2 py-1.5 text-start font-semibold`}
          >
            <button type="button" className="inline-flex items-center gap-1" onClick={() => toggleSort(c.key)}>
              {c.label}
              <span className="text-[10px] opacity-80">
                {sortKey === c.key ? (sortDir === 'asc' ? '▲' : '▼') : '⇅'}
              </span>
            </button>
          </th>
        ))}
        <th className="w-12 px-2 py-2 text-center">{t('actions')}</th>
      </tr>
      <tr className="bg-navy-700 col-filter-row">
        {columns.map((c) => (
          <th key={c.key} className="col-filter px-2 py-1.5">
            <input
              className="h-7 w-full min-w-0 rounded border-0 bg-white/95 px-2 text-xs font-normal text-navy-900 outline-none dark:bg-navy-800 dark:text-white"
              placeholder={t('filter')}
              value={colFilters[c.key] || ''}
              onChange={(e) => setColFilters((prev) => ({ ...prev, [c.key]: e.target.value }))}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.stopPropagation()}
            />
          </th>
        ))}
        <th className="col-filter" />
      </tr>
    </>
  )

  const onRowClick = (e: React.MouseEvent, row: Record<string, unknown>) => {
    const el = e.target as HTMLElement
    if (el.closest('button, a, input, textarea, select, [data-no-row]')) return
    if (onRowOpen) onRowOpen(row, () => startEdit(row))
    else if (updateChannel && (!updatePerm || can(updatePerm))) startEdit(row)
    else if (onEditRow) onEditRow(row)
  }

  return (
    <div className={embedded ? '' : 'flex min-h-0 flex-1 flex-col'}>
      {embedded ? (
        <div className="mb-3 flex flex-wrap items-center justify-end gap-2">
          <Button type="button" variant="outline" disabled={printing} onClick={() => (onPrint ? onPrint({ colFilters }) : printList())}>
            {t('print')}
          </Button>
          {createChannel && (!createPerm || can(createPerm)) && (
            <Button variant="gold" onClick={() => startCreate()}>
              {t('add')}
            </Button>
          )}
        </div>
      ) : (
        <PageHeader
          title={title}
          actions={
            <>
              <Button type="button" variant="outline" disabled={printing} onClick={() => (onPrint ? onPrint({ colFilters }) : printList())}>
                {t('print')}
              </Button>
              {createChannel && (!createPerm || can(createPerm)) && (
                <Button variant="gold" onClick={() => startCreate()}>
                  {t('add')}
                </Button>
              )}
            </>
          }
        />
      )}
      {extraActions ? (
        <div className="mb-3 flex flex-wrap items-end gap-x-3 gap-y-2 rounded-lg border border-navy-100 bg-navy-50/60 px-3 py-2 dark:border-navy-800 dark:bg-navy-900/50">
          {extraActions}
        </div>
      ) : null}
      <div className="mb-3 flex flex-wrap gap-2">
        {!hideQuickSearch ? (
          <Input placeholder={t('search')} value={q} onChange={(e) => { setPage(1); setQ(e.target.value) }} className="max-w-sm" />
        ) : null}
        {extraFilters}
      </div>
      <div
        ref={tableWrapRef}
        className="data-table-wrap crud-table-fill flex flex-col overflow-hidden rounded-xl border border-navy-100 bg-white dark:bg-navy-900 dark:border-navy-800"
        style={{ height: tableHeight }}
      >
        <div className="shrink-0">
          <table className="w-full border-collapse text-sm">
            {colGroup}
            <thead className="bg-navy-800 text-white">{headerRows}</thead>
          </table>
        </div>
        <div className="min-h-0 flex-1">
          {displayRows.length === 0 || open ? (
            <div className="px-3 py-10 text-center text-navy-400">
              {open
                ? ''
                : idleUntilSearch && !q.trim() && !hasListFilter
                  ? emptyHint || t('cases.searchFirst')
                  : t('noData')}
            </div>
          ) : (
            <TableVirtuoso
              style={{ height: '100%' }}
              data={displayRows}
              className="border-collapse text-sm"
              itemContent={(_i, row) => rowCells(row)}
              components={{
                Table: ({ children, ...props }) => (
                  <table {...props} className="w-full border-collapse text-sm">
                    {colGroup}
                    {children}
                  </table>
                ),
                TableRow: (props) => {
                  const row = displayRows[props['data-index'] as number]
                  return (
                    <tr
                      {...props}
                      className="cursor-pointer border-t border-navy-50 hover:bg-navy-50/60 dark:border-navy-800 dark:hover:bg-navy-800/60"
                      onClick={(e) => row && onRowClick(e, row)}
                    />
                  )
                }
              }}
            />
          )}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-navy-600 dark:text-navy-200">
        <span>
          {t('page')} {page} {t('of')} {pages} — {t('paginationTotal', { total: data.total })}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1">
            <span>{t('rowsPerPage')}</span>
            <Select
              className="h-8 w-20"
              value={String(listPageSize)}
              onChange={(e) => {
                const n = Number(e.target.value)
                setListPageSize(n)
                setPage(1)
                try {
                  localStorage.setItem(`listPageSize:${listChannel}`, String(n))
                } catch {
                  /* ignore */
                }
              }}
            >
              {PAGE_SIZE_OPTIONS.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </Select>
          </label>
          <Button variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            {t('prev')}
          </Button>
          <Button variant="outline" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
            {t('next')}
          </Button>
        </div>
      </div>

      <Modal open={open} title={editing ? t('edit') : t('add')} onClose={() => setOpen(false)} wide>
        <form onSubmit={save}>
          {listChannel === 'cases:list' ? (
            <div
              className={`mb-3 text-center text-4xl font-black ${
                editing && isManualProgramCode(editing) ? 'text-red-600' : 'text-navy-900 dark:text-white'
              }`}
            >
              {editing ? formatProgramCode(editing) : t('caseForm.autoCode')}
            </div>
          ) : null}
          {formPrefix?.(form, setField)}
          {formBody ? (
            formBody(form, setField, fieldErrors)
          ) : (
          <FormFields
            fields={fields}
            values={form}
            errors={fieldErrors}
            register={rhf.register as never}
            compact={compactForm}
            extraAfter={formExtraAfter}
            extra={formExtra?.(form, setField)}
            onChange={(n, v) => setField(n, v)}
          />
          )}
          <div className="mt-4 flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {t('cancel')}
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? t('saving') : t('save')}
            </Button>
          </div>
        </form>
      </Modal>
      <Modal open={!!del} title={t('delete')} onClose={() => setDel(null)}>
        <p>{t('confirmDelete')}</p>
        <ConfirmBar onCancel={() => setDel(null)} onConfirm={doDelete} />
      </Modal>
      <SimilarClientModal
        open={!!similar}
        name={similar?.full_name}
        code={similar?.client_number}
        saving={saving}
        isEdit={Boolean(editing)}
        canOpenExisting={Boolean(similar?.id)}
        onClose={() => setSimilar(null)}
        onOpenExisting={() => {
          if (!similar?.id) return
          const page = listChannel === 'opponents:list' ? 'opponentProfile' : 'clientProfile'
          useApp.getState().setPage(page, { id: similar.id })
          setSimilar(null)
          setOpen(false)
        }}
        onAddAsNew={async () => {
          if (!pendingPayload) return
          setSaving(true)
          try {
            if (editing && updateChannel) await invoke(updateChannel, editing.id, { ...pendingPayload, force_similar: true })
            else if (createChannel) await invoke(createChannel, { ...pendingPayload, force_similar: true })
            toast(t('savedOk'))
            setSimilar(null)
            setPendingPayload(null)
            setOpen(false)
            await load()
          } catch (e) {
            const hit = similarFromError(e)
            if (hit) return
            toast((e as Error).message, 'err')
          } finally {
            setSaving(false)
          }
        }}
      />
    </div>
  )
}
