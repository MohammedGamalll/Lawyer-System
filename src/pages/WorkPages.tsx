import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CrudPage, FieldDef } from '../components/CrudPage'
import { HearingFormExtras } from '../components/HearingFormExtras'
import { TaskFormExtras } from '../components/TaskFormExtras'
import { VenuePrintBar } from '../components/VenuePrintBar'
import { Button, Select } from '../components/ui'
import { composeWhatsAppShare, openWhatsAppShare } from '../lib/whatsappShare'
import { LookupCombo } from '../components/LookupCombo'
import { DatePicker } from '../components/DateTimePicker'
import { invoke } from '../lib/api'
import { useApp } from '../store'
import { expertHearingSchema, hearingSchema, taskSchema } from '@shared/schemas'
import { formatCell } from '../lib/datetime'
import { formatProgramCode, formatCourtNumber, isManualProgramCode, degreeNumberLines } from '../lib/courtNumber'
import { CourtNumberText } from '../components/CourtNumberText'
import { RecordDetailsModal } from '../components/RecordDetailsModal'
import { ExpertFormExtras } from '../components/ExpertFormExtras'
import {
  applyPrintColFilters,
  executionTasksRollTableHtml,
  expertRollTableHtml,
  hearingRollTableHtml,
  sendPrint,
  sheetRollOpts,
  taskRollTableHtml
} from '../lib/printKit'

const st = (t: (k: string) => string, arr: readonly string[]) => arr.map((v) => ({ value: v, label: t(`status.${v}`) }))

function f(t: (k: string) => string, name: string, extra: Partial<FieldDef> = {}): FieldDef {
  return { name, label: t(`fields.${name}`), ...extra }
}

export function partiesText(r: Record<string, unknown>) {
  return [r.client_name, r.opponent_name].map((v) => String(v || '').trim()).filter(Boolean).join(' / ') || '—'
}

export function typeSubject(r: Record<string, unknown>) {
  return [r.case_type_name || r.case_type, r.case_title || r.case_subject || r.title]
    .map((v) => String(v || '').trim())
    .filter(Boolean)
    .join(' — ') || '—'
}

function hearingCourtText(r: Record<string, unknown>) {
  return [r.court || r.court_name, r.circuit || r.circuit_number]
    .map((v) => String(v || '').trim())
    .filter(Boolean)
    .join(' — ') || '—'
}

function degreeNumbersText(row: Record<string, unknown>, t: (k: string) => string) {
  const lines = degreeNumberLines(row)
  if (!lines.length) return '—'
  return lines.map((line) => `${t(`fields.${line.key}`)}: ${line.value}`).join(' — ')
}

function actionText(r: Record<string, unknown>) {
  return String(r.required_action || r.description || r.title || r.next_actions || r.current_admin_action || '').trim() || '—'
}

function hasrText(r: Record<string, unknown>) {
  const kind = String(r.police_report_kind || '').trim()
  const no = String(r.police_report_no || '').trim()
  return [kind, no].filter(Boolean).join(' — ') || '—'
}

function DegreeNumbers({
  row,
  t
}: {
  row: Record<string, unknown>
  t: (k: string) => string
}) {
  const lines = degreeNumberLines(row)
  if (!lines.length) return <span>—</span>
  return (
    <div className="leading-tight">
      {lines.map((line) => (
        <div key={line.key}>
          {t(`fields.${line.key}`)}: {line.value}
        </div>
      ))}
    </div>
  )
}

function useRowDetails() {
  const [state, setState] = useState<{ row: Record<string, unknown>; edit: () => void } | null>(null)
  return {
    row: state?.row ?? null,
    open: (row: Record<string, unknown>, edit: () => void) => setState({ row, edit }),
    close: () => setState(null),
    edit: () => {
      const fn = state?.edit
      setState(null)
      fn?.()
    }
  }
}

export function HearingsPage({ embeddedCaseId }: { embeddedCaseId?: string } = {}) {
  const { t, i18n } = useTranslation()
  const { setPage, toast, pageMeta, goBack } = useApp()
  const details = useRowDetails()
  const [view, setView] = useState(() => String(pageMeta.view || 'all'))
  const [rangeFrom, setRangeFrom] = useState('')
  const [rangeTo, setRangeTo] = useState('')
  const [rangeVenue, setRangeVenue] = useState('')
  const caseId = String(embeddedCaseId || pageMeta.case_id || '')
  useEffect(() => {
    if (pageMeta.view) setView(String(pageMeta.view))
  }, [pageMeta.view])
  const listFilters = useMemo(() => {
    const next: Record<string, unknown> = {}
    if (caseId) next.case_id = caseId
    if (!caseId && view !== 'all' && view !== 'range') next.view = view
    if (!caseId && view === 'range') {
      if (rangeFrom && rangeTo) {
        next.date_from = rangeFrom
        next.date_to = rangeTo
      } else {
        next.range_empty = 1
      }
      if (rangeVenue.trim()) next.venue = rangeVenue.trim()
    }
    return next
  }, [caseId, view, rangeFrom, rangeTo, rangeVenue])
  const fromCase = Boolean(caseId)
  const columns = useMemo(() => {
    const full = [
      {
        key: 'case_number',
        label: t('fields.program_code'),
        keepText: true,
        widthCh: 12,
        cellTitle: (r: Record<string, unknown>) => formatProgramCode(r) || '—',
        render: (r: Record<string, unknown>) => (
          <span className={isManualProgramCode(r) ? 'font-bold text-red-600' : ''}>{formatProgramCode(r) || '—'}</span>
        ),
        onCellClick: (r: Record<string, unknown>) => r.case_id && setPage('caseProfile', { id: r.case_id })
      },
      { key: 'hearing_date', label: t('fields.hearing_date') },
      {
        key: 'hearing_court',
        label: t('fields.hearingCourt'),
        cellTitle: (r: Record<string, unknown>) => hearingCourtText(r),
        render: (r: Record<string, unknown>) => hearingCourtText(r)
      },
      {
        key: 'court_numbers',
        label: t('fields.court_number'),
        cellTitle: (r: Record<string, unknown>) => degreeNumbersText(r, t),
        render: (r: Record<string, unknown>) => <DegreeNumbers row={r} t={t} />
      },
      {
        key: 'caseTypeAndSubject',
        label: t('fields.caseTypeAndSubject'),
        cellTitle: (r: Record<string, unknown>) => typeSubject(r),
        render: (r: Record<string, unknown>) => typeSubject(r)
      },
      {
        key: 'parties',
        label: t('fields.parties'),
        cellTitle: (r: Record<string, unknown>) => partiesText(r),
        render: (r: Record<string, unknown>) => partiesText(r)
      },
      { key: 'previous_decision', label: t('fields.previous_decision') },
      { key: 'court_decision', label: t('fields.court_decision') },
      { key: 'status', label: t('fields.status'), status: true },
      {
        key: 'next_actions',
        label: t('printKit.requiredAction'),
        cellTitle: (r: Record<string, unknown>) => actionText(r),
        render: (r: Record<string, unknown>) => actionText(r)
      }
    ]
    if (!embeddedCaseId) return full.filter((c) => c.key !== 'next_actions' && c.key !== 'status')
    const keep = new Set(['hearing_date', 'previous_decision', 'court_decision', 'next_actions', 'status'])
    return full.filter((c) => keep.has(c.key))
  }, [embeddedCaseId, setPage, t])

  return (
    <>
    <CrudPage
      title={fromCase ? t('caseForm.courtHearings') : t('nav.hearings')}
      listChannel="hearings:list"
      createChannel="hearings:create"
      updateChannel="hearings:update"
      removeChannel="hearings:remove"
      createPerm="hearings.create"
      updatePerm="hearings.update"
      deletePerm="hearings.delete"
      schema={hearingSchema}
      compactForm
      embedded={Boolean(embeddedCaseId)}
      defaults={{
        case_id: caseId || undefined,
        upcoming_procedures: []
      }}
      formPrefix={(form, setField) => <HearingFormExtras form={form} setField={setField} />}
      columns={columns}
      fields={[
        f(t, 'case_id', { lookup: 'cases', required: true }),
        f(t, 'lawyer_id', { lookup: 'lawyers' }),
        f(t, 'status', { type: 'combo', comboKind: 'hearing_status' }),
        f(t, 'previous_decision', { type: 'combo', comboKind: 'hearing_decision' }),
        f(t, 'result', { hint: t('fields.resultHint') }),
        f(t, 'court_decision', { type: 'textarea', comboKind: 'hearing_decision' }),
        f(t, 'postponement_reason'),
        f(t, 'what_happened', { type: 'textarea' }),
        f(t, 'required_documents', { type: 'textarea', label: t('fields.same_session_action') }),
        f(t, 'next_actions', { hidden: true }),
        f(t, 'notes', { type: 'textarea' })
      ]}
      listFilters={Object.keys(listFilters).length ? listFilters : undefined}
          extraActions={
            !fromCase ? (
              <div className="flex w-full flex-wrap items-end gap-2">
                {(['all', 'mine', 'overdue', 'today', 'tomorrow', 'week', 'upcoming', 'range'] as const).map((v) => (
                  <Button key={v} variant={view === v ? 'primary' : 'outline'} onClick={() => setView(v)}>
                    {t(`hearingsViews.${v}`)}
                  </Button>
                ))}
                {view === 'range' ? (
                  <>
                    <DatePicker value={rangeFrom} onChange={setRangeFrom} />
                    <DatePicker value={rangeTo} onChange={setRangeTo} />
                    <div className="w-[10rem]">
                      <LookupCombo kind="venue" value={rangeVenue} onChange={setRangeVenue} />
                    </div>
                  </>
                ) : null}
                <div className="ms-auto">
                  <VenuePrintBar toast={toast} />
                </div>
              </div>
            ) : fromCase && !embeddedCaseId ? (
              <Button variant="outline" onClick={() => goBack()}>
                {t('back')}
              </Button>
            ) : undefined
          }
      onPrint={async (ctx) => {
        const res = await invoke<{ rows: Record<string, unknown>[]; total: number }>('hearings:list', {
          page: 1,
          pageSize: 1000,
          print: true,
          filters: listFilters,
          columnFilters: ctx.colFilters,
          sortBy: 'hearing_date',
          sortDir: 'asc'
        })
        const fetched = res.rows || []
        const rows = applyPrintColFilters(fetched, ctx.colFilters, i18n.language, t)
        const roll = hearingRollTableHtml(rows, t, i18n.language, await sheetRollOpts({ emptyLabel: t('noData') }))
        await sendPrint('report', roll.sheetTitle, roll.html, 'hearingsRoll')
        if ((res.total || 0) > fetched.length) toast(t('printListCapped', { count: fetched.length }))
      }}
      onRowOpen={details.open}
      rowActions={(r) => (
        <button
          type="button"
          className="w-full px-3 py-2 text-start text-sm hover:bg-navy-50 dark:hover:bg-navy-800"
          onClick={() => {
            const text = composeWhatsAppShare(r, t, i18n.language)
            void openWhatsAppShare(text).catch((e) => toast((e as Error).message, 'err'))
          }}
        >
          {t('shareWhatsApp')}
        </button>
      )}
    />
    <RecordDetailsModal
      open={Boolean(details.row)}
      title={t('details')}
      onClose={details.close}
      onEdit={details.edit}
      items={
        details.row
          ? [
              { label: t('fields.program_code'), value: formatProgramCode(details.row) },
              { label: t('fields.court_number'), value: <DegreeNumbers row={details.row} t={t} /> },
              { label: t('fields.parties'), value: partiesText(details.row) },
              { label: t('fields.caseTypeAndSubject'), value: typeSubject(details.row) },
              { label: t('fields.hearingCourt'), value: hearingCourtText(details.row) },
              { label: t('fields.circuit'), value: String(details.row.circuit || details.row.circuit_number || '') },
              { label: t('fields.hall'), value: String(details.row.hall || '') },
              { label: t('fields.floor'), value: String(details.row.floor || '') },
              { label: t('fields.action_status'), value: formatCell('status', details.row.current_admin_status, i18n.language, t) },
              { label: t('fields.status'), value: formatCell('status', details.row.status, i18n.language, t) },
              { label: t('fields.hearing_date'), value: formatCell('hearing_date', details.row.hearing_date, i18n.language, t) },
              { label: t('fields.hearing_time'), value: formatCell('hearing_time', details.row.hearing_time, i18n.language, t) },
              { label: t('fields.hearing_type'), value: String(details.row.hearing_type || '') },
              { label: t('fields.previous_decision'), value: String(details.row.previous_decision || '') },
              { label: t('fields.court_decision'), value: String(details.row.court_decision || '') },
              { label: t('fields.result'), value: String(details.row.result || '') },
              { label: t('fields.postponement_reason'), value: String(details.row.postponement_reason || '') },
              { label: t('fields.what_happened'), value: String(details.row.what_happened || '') },
              { label: t('fields.notes'), value: String(details.row.notes || '') }
            ]
          : []
      }
    />
    </>
  )
}

export function TasksPage({
  embeddedCaseId,
  embeddedClientId,
  embeddedWorkKind
}: {
  embeddedCaseId?: string
  embeddedClientId?: string
  embeddedWorkKind?: string
} = {}) {
  const { t, i18n } = useTranslation()
  const { setPage, pageMeta, goBack, toast } = useApp()
  const [view, setView] = useState(() => String(pageMeta.view || 'all'))
  const [lawyerId, setLawyerId] = useState('')
  const [lawyers, setLawyers] = useState<{ id: string; user_id: string | null; full_name: string }[]>([])
  const caseId = String(embeddedCaseId || pageMeta.case_id || '')
  const workKind = String(embeddedWorkKind || pageMeta.work_kind || '')
  const fromCase = Boolean(caseId)
  useEffect(() => {
    if (pageMeta.view) setView(String(pageMeta.view))
  }, [pageMeta.view])
  useEffect(() => {
    invoke<{ rows: typeof lawyers }>('lawyers:list', { pageSize: 200 })
      .then((r) => setLawyers(r.rows))
      .catch(() => undefined)
  }, [])
  const filters: Record<string, unknown> = {}
  if (caseId) filters.case_id = caseId
  if (workKind) filters.work_kind = workKind
  if (!fromCase) {
    if (view === 'byLawyer' && lawyerId) filters.assignee_id = lawyerId
    else if (view !== 'all' && view !== 'byLawyer') filters.view = view
  }
  const comboKind = workKind === 'execution' ? 'execution_action' : 'admin_action'
  const title = workKind === 'execution' ? t('caseForm.executionWork') : fromCase ? t('caseForm.adminWork') : t('nav.tasks')
  const details = useRowDetails()

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {!fromCase ? (
        <div className="mb-3 flex flex-wrap gap-2">
          {(['all', 'mine', 'overdue', 'today', 'upcoming', 'byLawyer'] as const).map((v) => (
            <Button key={v} variant={view === v ? 'primary' : 'outline'} onClick={() => setView(v)}>
              {t(`tasksViews.${v}`)}
            </Button>
          ))}
          {view === 'byLawyer' && (
            <Select value={lawyerId} onChange={(e) => setLawyerId(e.target.value)} className="max-w-xs">
              <option value="">—</option>
              {lawyers.map((l) => (
                <option key={l.id} value={l.user_id || l.id}>
                  {l.full_name}
                </option>
              ))}
            </Select>
          )}
        </div>
      ) : null}
      <CrudPage
        title={title}
        listChannel="tasks:list"
        createChannel="tasks:create"
        updateChannel="tasks:update"
        removeChannel="tasks:remove"
        createPerm="tasks.manage"
        updatePerm="tasks.manage"
        deletePerm="tasks.manage"
        schema={taskSchema}
        embedded={Boolean(embeddedCaseId)}
        listFilters={filters}
        defaults={{
          case_id: caseId || pageMeta.case_id,
          client_id: embeddedClientId || pageMeta.client_id,
          work_kind: workKind || 'admin',
          status: 'not_done',
          hearing_id: pageMeta.hearing_id,
          execution_kind: workKind === 'execution' ? 'مدني' : undefined
        }}
        formExtra={(form, setField) => (
          <TaskFormExtras
            form={form}
            setField={setField}
            workKind={workKind || 'admin'}
            allowAdHoc={!fromCase && workKind !== 'execution'}
          />
        )}
        formExtraAfter={workKind === 'execution' ? 'case_id' : 'status'}
        extraActions={
          <>
            {fromCase && !embeddedCaseId ? (
              <Button variant="outline" onClick={() => goBack()}>
                {t('back')}
              </Button>
            ) : null}
            <VenuePrintBar toast={toast} />
          </>
        }
        columns={(() => {
          const execFull = [
            {
              key: 'case_number',
              label: t('fields.program_code'),
              keepText: true,
              widthCh: 12,
              cellTitle: (r: Record<string, unknown>) => formatProgramCode(r) || '—',
              render: (r: Record<string, unknown>) => (
                <span className={isManualProgramCode(r) ? 'font-bold text-red-600' : ''}>
                  {formatProgramCode(r) || '—'}
                </span>
              ),
              onCellClick: (r: Record<string, unknown>) => r.case_id && setPage('caseProfile', { id: r.case_id })
            },
            { key: 'status', label: t('fields.status'), status: true },
            {
              key: 'office_case_number',
              label: t('fields.court_number'),
              cellTitle: (r: Record<string, unknown>) => formatCourtNumber(r),
              render: (r: Record<string, unknown>) => <CourtNumberText row={r} />
            },
            {
              key: 'opponent_name',
              label: t('fields.opponent_name'),
              cellTitle: (r: Record<string, unknown>) => String(r.opponent_name || '').trim() || '—',
              render: (r: Record<string, unknown>) => String(r.opponent_name || '').trim() || '—'
            },
            {
              key: 'description',
              label: t('fields.execution_action'),
              cellTitle: (r: Record<string, unknown>) => actionText(r),
              render: (r: Record<string, unknown>) => actionText(r)
            },
            { key: 'execution_kind', label: t('fields.execution_kind') },
            { key: 'police_station', label: t('fields.police_station') },
            {
              key: 'hasr',
              label: `${t('fields.police_report_kind')} / ${t('fields.police_report_no')}`,
              cellTitle: (r: Record<string, unknown>) => hasrText(r),
              render: (r: Record<string, unknown>) => hasrText(r)
            },
            { key: 'due_date', label: t('fields.due_date') },
            { key: 'venue', label: t('fields.venue') },
            { key: 'assignee_name', label: t('fields.assignee_name') }
          ]
          const adminFull = [
            {
              key: 'case_number',
              label: t('fields.program_code'),
              keepText: true,
              widthCh: 12,
              cellTitle: (r: Record<string, unknown>) => formatProgramCode(r) || '—',
              render: (r: Record<string, unknown>) => (
                <span className={isManualProgramCode(r) ? 'font-bold text-red-600' : ''}>
                  {formatProgramCode(r) || '—'}
                </span>
              ),
              onCellClick: (r: Record<string, unknown>) => r.case_id && setPage('caseProfile', { id: r.case_id })
            },
            { key: 'status', label: t('fields.status'), status: true },
            {
              key: 'office_case_number',
              label: t('fields.court_number'),
              cellTitle: (r: Record<string, unknown>) => formatCourtNumber(r),
              render: (r: Record<string, unknown>) => <CourtNumberText row={r} />
            },
            {
              key: 'parties',
              label: t('fields.parties'),
              cellTitle: (r: Record<string, unknown>) => partiesText(r),
              render: (r: Record<string, unknown>) => partiesText(r)
            },
            {
              key: 'description',
              label: t('printKit.requiredAction'),
              cellTitle: (r: Record<string, unknown>) => actionText(r),
              render: (r: Record<string, unknown>) => actionText(r)
            },
            { key: 'due_date', label: t('fields.due_date') },
            { key: 'venue', label: t('fields.venue') },
            {
              key: 'notes',
              label: t('printKit.whatWasDone'),
              cellTitle: (r: Record<string, unknown>) => String(r.notes || '').trim() || '—',
              render: (r: Record<string, unknown>) => String(r.notes || '').trim() || '—'
            }
          ]
          const full = workKind === 'execution' ? execFull : adminFull
          if (!embeddedCaseId) return full
          const keep = new Set(['due_date', 'description', 'status', 'venue', 'notes'])
          return full.filter((c) => keep.has(c.key))
        })()}
        fields={[
          f(t, 'case_id', { lookup: 'cases', hideWhen: (v) => Boolean(v.ad_hoc) }),
          f(t, 'status', { type: 'combo', comboKind: 'task_status' }),
          f(t, 'title', { hidden: true }),
          f(t, 'description', {
            type: 'textarea',
            comboKind,
            required: workKind !== 'execution',
            hidden: workKind === 'execution',
            label: t('printKit.requiredAction')
          }),
          f(t, 'due_date', { type: 'date', required: true, hidden: workKind === 'execution' }),
          f(t, 'venue', {
            type: 'combo',
            comboKind: 'venue',
            required: true,
            hidden: workKind === 'execution'
          }),
          f(t, 'assignee_id', { lookup: 'users', label: t('fields.lawyer_id') }),
          f(t, 'client_id', { lookup: 'clients', hideWhen: (v) => Boolean(v.ad_hoc) || workKind === 'execution' }),
          f(t, 'priority', { type: 'select', options: st(t, ['low', 'medium', 'high']) }),
          f(t, 'notes', {
            type: 'textarea',
            comboKind: 'task_outcome',
            label: t('printKit.whatWasDone'),
            hidden: workKind === 'execution'
          })
        ]}
        onRowOpen={details.open}
        onPrint={async (ctx) => {
          const res = await invoke<{ rows: Record<string, unknown>[]; total: number }>('tasks:list', {
            page: 1,
            pageSize: 1000,
            print: true,
            filters,
            columnFilters: ctx.colFilters,
            sortBy: 'due_date',
            sortDir: 'asc'
          })
          const fetched = res.rows || []
          const rows = applyPrintColFilters(fetched, ctx.colFilters, i18n.language, t)
          const rollOpts = await sheetRollOpts({ emptyLabel: t('noData') })
          const roll =
            workKind === 'execution'
              ? executionTasksRollTableHtml(rows, t, i18n.language, rollOpts)
              : taskRollTableHtml(rows, t, i18n.language, rollOpts)
          await sendPrint('report', roll.sheetTitle, roll.html, 'hearingsRoll')
          if ((res.total || 0) > fetched.length) toast(t('printListCapped', { count: fetched.length }))
        }}
      />
      <RecordDetailsModal
        open={Boolean(details.row)}
        title={t('details')}
        onClose={details.close}
        onEdit={details.edit}
        items={
          details.row
            ? [
                { label: t('fields.case_number'), value: String(details.row.case_number || details.row.case_title || '') },
                { label: t('fields.court_number'), value: <CourtNumberText row={details.row} /> },
                { label: t('fields.client_id'), value: String(details.row.client_name || '') },
                { label: t('fields.status'), value: formatCell('status', details.row.status, i18n.language, t) },
                {
                  label: workKind === 'execution' ? t('fields.execution_action') : t('printKit.requiredAction'),
                  value: String(details.row.description || details.row.title || '')
                },
                { label: t('fields.due_date'), value: formatCell('due_date', details.row.due_date, i18n.language, t) },
                { label: t('fields.venue'), value: String(details.row.venue || '') },
                { label: t('fields.assignee_name'), value: String(details.row.assignee_name || '') },
                { label: t('fields.priority'), value: formatCell('priority', details.row.priority, i18n.language, t) },
                { label: t('fields.execution_kind'), value: String(details.row.execution_kind || '') },
                { label: t('fields.opponent_name'), value: String(details.row.opponent_name || '') },
                { label: t('printKit.whatWasDone'), value: String(details.row.notes || '') }
              ]
            : []
        }
      />
    </div>
  )
}

export function ExecutionPage() {
  return <TasksPage embeddedWorkKind="execution" />
}

export function ExpertsPage({ embeddedCaseId }: { embeddedCaseId?: string } = {}) {
  const { t, i18n } = useTranslation()
  const { setPage, toast, pageMeta, goBack } = useApp()
  const caseId = String(embeddedCaseId || pageMeta.case_id || '')
  const fromCase = Boolean(caseId)
  const details = useRowDetails()
  const listFilters: Record<string, unknown> = {}
  if (caseId) listFilters.case_id = caseId
  return (
    <>
    <CrudPage
      title={fromCase ? t('caseForm.expertHearings') : t('nav.experts')}
      listChannel="experts:list"
      createChannel="experts:create"
      updateChannel="experts:update"
      removeChannel="experts:remove"
      createPerm="hearings.create"
      updatePerm="hearings.update"
      deletePerm="hearings.delete"
      schema={expertHearingSchema}
      compactForm
      embedded={Boolean(embeddedCaseId)}
      defaults={{ case_id: caseId || undefined, status: 'upcoming' }}
      formPrefix={(form, setField) => <ExpertFormExtras form={form} setField={setField} />}
      columns={(() => {
        const full = [
          {
            key: 'case_number',
            label: t('fields.program_code'),
            keepText: true,
            widthCh: 12,
            cellTitle: (r: Record<string, unknown>) => formatProgramCode(r) || '—',
            render: (r: Record<string, unknown>) => (
              <span className={isManualProgramCode(r) ? 'font-bold text-red-600' : ''}>{formatProgramCode(r) || '—'}</span>
            ),
            onCellClick: (r: Record<string, unknown>) => r.case_id && setPage('caseProfile', { id: r.case_id })
          },
          {
            key: 'office_case_number',
            label: t('fields.court_number'),
            cellTitle: (r: Record<string, unknown>) => formatCourtNumber(r),
            render: (r: Record<string, unknown>) => <CourtNumberText row={r} />
          },
          {
            key: 'parties',
            label: t('fields.parties'),
            cellTitle: (r: Record<string, unknown>) => partiesText(r),
            render: (r: Record<string, unknown>) => partiesText(r)
          },
          { key: 'status', label: t('fields.status'), status: true },
          { key: 'hearing_date', label: t('fields.hearing_date') },
          { key: 'hearing_time', label: t('fields.hearing_time') },
          { key: 'venue', label: t('fields.venue') },
          { key: 'expert_office', label: t('fields.expert_office') },
          { key: 'expert_name', label: t('fields.expert_name') },
          { key: 'floor', label: t('fields.floor') },
          { key: 'hall', label: t('fields.hall') },
          { key: 'previous_action', label: t('fields.previous_action') },
          { key: 'current_action', label: t('fields.current_action') }
        ]
        if (!embeddedCaseId) return full
        const keep = new Set(['hearing_date', 'previous_action', 'current_action', 'status', 'expert_office'])
        return full.filter((c) => keep.has(c.key))
      })()}
      fields={[
        f(t, 'case_id', { lookup: 'cases', required: true }),
        f(t, 'lawyer_id', { lookup: 'lawyers' }),
        f(t, 'status', { type: 'combo', comboKind: 'hearing_status' }),
        f(t, 'previous_action', { type: 'textarea', comboKind: 'hearing_decision' }),
        f(t, 'current_action', { type: 'textarea', comboKind: 'hearing_decision' }),
        f(t, 'notes', { type: 'textarea' })
      ]}
      listFilters={Object.keys(listFilters).length ? listFilters : undefined}
      extraActions={
        <>
          {fromCase && !embeddedCaseId ? (
            <Button variant="outline" onClick={() => goBack()}>
              {t('back')}
            </Button>
          ) : null}
          {!fromCase ? <VenuePrintBar toast={toast} /> : null}
        </>
      }
      onPrint={async (ctx) => {
        const res = await invoke<{ rows: Record<string, unknown>[]; total: number }>('experts:list', {
          page: 1,
          pageSize: 1000,
          print: true,
          filters: listFilters,
          columnFilters: ctx.colFilters,
          sortBy: 'hearing_date',
          sortDir: 'asc'
        })
        const fetched = res.rows || []
        const rows = applyPrintColFilters(fetched, ctx.colFilters, i18n.language, t)
        const roll = expertRollTableHtml(rows, t, i18n.language, { emptyLabel: t('noData') })
        await sendPrint('report', roll.sheetTitle, roll.html, 'hearingsRoll')
        if ((res.total || 0) > fetched.length) toast(t('printListCapped', { count: fetched.length }))
      }}
      onRowOpen={details.open}
    />
    <RecordDetailsModal
      open={Boolean(details.row)}
      title={t('details')}
      onClose={details.close}
      onEdit={details.edit}
      items={
        details.row
          ? [
              { label: t('fields.program_code'), value: formatProgramCode(details.row) },
              { label: t('fields.court_number'), value: <CourtNumberText row={details.row} /> },
              { label: t('fields.parties'), value: partiesText(details.row) },
              { label: t('fields.hearing_date'), value: formatCell('hearing_date', details.row.hearing_date, i18n.language, t) },
              { label: t('fields.hearing_time'), value: formatCell('hearing_time', details.row.hearing_time, i18n.language, t) },
              { label: t('fields.expert_office'), value: String(details.row.expert_office || '') },
              { label: t('fields.expert_name'), value: String(details.row.expert_name || '') },
              { label: t('fields.floor'), value: String(details.row.floor || '') },
              { label: t('fields.hall'), value: String(details.row.hall || '') },
              { label: t('fields.previous_action'), value: String(details.row.previous_action || '') },
              { label: t('fields.current_action'), value: String(details.row.current_action || '') },
              { label: t('fields.status'), value: formatCell('status', details.row.status, i18n.language, t) },
              { label: t('fields.notes'), value: String(details.row.notes || '') }
            ]
          : []
      }
    />
    </>
  )
}
