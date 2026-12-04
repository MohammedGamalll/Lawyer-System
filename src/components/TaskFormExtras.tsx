import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Field, Textarea } from './ui'
import { LookupCombo } from './LookupCombo'
import { DatePicker } from './DateTimePicker'
import { EntitySelect } from './EntitySelect'
import { invoke } from '../lib/api'
import { formatCourtNumber, formatPoliceStation, formatProgramCode } from '../lib/courtNumber'
import { statusFromOutcome } from '@shared/workStatus'
import type { SetField } from './CrudPage'

function applyNotes(setField: SetField, notes: string) {
  setField('notes', notes)
  const status = statusFromOutcome(notes)
  if (status) setField('status', status)
}

function CaseSummary({ form }: { form: Record<string, unknown> }) {
  const { t } = useTranslation()
  const [row, setRow] = useState<Record<string, unknown> | null>(null)
  const caseId = String(form.case_id || '')

  useEffect(() => {
    if (!caseId) {
      setRow(null)
      return
    }
    invoke<Record<string, unknown>>('cases:get', caseId)
      .then(setRow)
      .catch(() => setRow(null))
  }, [caseId])

  if (!caseId || !row) return null
  const opps = (row.opponents as { full_name?: string }[]) || []
  const opponents = [row.opponent_name, ...opps.map((o) => o.full_name)]
    .map((v) => String(v || '').trim())
    .filter(Boolean)
    .filter((v, i, a) => a.indexOf(v) === i)
    .join(' / ')
  const bits = [
    [t('fields.court'), row.court],
    [t('fields.circuit'), row.circuit],
    [t('fields.opponent_name'), opponents],
    [t('fields.court_number'), formatCourtNumber(row)],
    [t('fields.program_code'), formatProgramCode(row)],
    [t('fields.venue'), form.venue || row.session_place]
  ].filter(([, v]) => String(v || '').trim())

  return (
    <div className="mb-2 w-full rounded-md border border-navy-100 bg-navy-50 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800/40">
      <div className="mb-1 text-xs font-bold text-navy-600 dark:text-navy-200">{t('caseForm.caseSummary')}</div>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {bits.map(([label, value]) => (
          <div key={String(label)}>
            <span className="text-navy-500">{label}: </span>
            <span className="font-semibold">{String(value)}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

export function TaskFormExtras({
  form,
  setField,
  workKind,
  allowAdHoc = false
}: {
  form: Record<string, unknown>
  setField: SetField
  workKind: string
  allowAdHoc?: boolean
}) {
  const { t } = useTranslation()
  const [opp, setOpp] = useState({ name: '', address: '', phone: '' })
  const kind = String(form.execution_kind || '')
  const criminal = workKind === 'execution' && /جنائي|criminal/i.test(kind)
  const execution = workKind === 'execution'

  useEffect(() => {
    const caseId = String(form.case_id || '')
    if (!caseId) {
      setOpp({ name: '', address: '', phone: '' })
      return
    }
    invoke<Record<string, unknown>>('cases:get', caseId)
      .then((row) => {
        const clientId = String(row.client_id || '')
        if (clientId) setField('client_id', clientId)
        if (!execution) return
        const opps = (row.opponents as { full_name?: string; address?: string; phone?: string }[]) || []
        const primary = opps[0]
        const name = String(row.opponent_name || primary?.full_name || '')
        const address = String(primary?.address || row.opponent_address || '')
        const phone = String(primary?.phone || row.opponent_phone || '')
        setOpp({ name, address, phone })
        if (!String(form.police_station || '') && row.police_station) {
          setField('police_station', formatPoliceStation(row.police_station))
        }
        if (!String(form.judgment_date || '') && row.judgment_date) {
          setField('judgment_date', String(row.judgment_date))
        }
        if (!String(form.judgment_text || '') && row.judgment_text) {
          setField('judgment_text', String(row.judgment_text))
        }
        if (!String(form.opponent_address || '') && address && !address.includes('****')) setField('opponent_address', address)
        if (!String(form.opponent_phone || '') && phone && !phone.includes('****')) setField('opponent_phone', phone)
      })
      .catch(() => setOpp({ name: '', address: '', phone: '' }))
  }, [form.case_id, workKind])

  const adHocBox = allowAdHoc ? (
    <div className="mb-3 w-full rounded-md border border-navy-200 bg-navy-50 px-3 py-2 dark:border-navy-700 dark:bg-navy-800/40">
      <label className="flex items-center gap-2 text-sm font-semibold">
        <input
          type="checkbox"
          checked={Boolean(form.ad_hoc)}
          onChange={(e) => {
            const on = e.target.checked
            setField('ad_hoc', on)
            if (on) {
              setField('case_id', '')
              setField('client_id', '')
            }
          }}
        />
        {t('fields.ad_hoc')}
      </label>
      <p className="mt-1 text-xs text-navy-500 dark:text-navy-300">{t('fields.ad_hocHint')}</p>
    </div>
  ) : null

  const notesField = (
    <div className="w-full basis-full">
      <Field label={t('printKit.whatWasDone')}>
        <LookupCombo
          kind="task_outcome"
          multiline
          value={String(form.notes || '')}
          onChange={(v) => applyNotes(setField, v)}
        />
      </Field>
    </div>
  )

  if (!execution) {
    return (
      <div className="mb-2 space-y-2">
        {adHocBox}
        <CaseSummary form={form} />
      </div>
    )
  }

  return (
    <div className="mb-2 space-y-2">
      <CaseSummary form={form} />
      <div className="flex flex-wrap items-end gap-2">
        <div className="w-[10rem]">
          <Field label={t('fields.due_date')} required>
            <DatePicker value={String(form.due_date || '')} onChange={(iso) => setField('due_date', iso)} />
          </Field>
        </div>
        <div className="min-w-[12rem] flex-1">
          <Field label={t('fields.venue')} required>
            <LookupCombo kind="venue" value={String(form.venue || '')} onChange={(v) => setField('venue', v)} />
          </Field>
        </div>
        <div className="min-w-[12rem] flex-1">
          <Field label={t('fields.client_id')}>
            <EntitySelect
              kind="clients"
              value={form.client_id as string | number | undefined}
              onChange={(v) => setField('client_id', v === '' ? '' : v)}
            />
          </Field>
        </div>
      </div>
      <Field label={t('fields.execution_kind')}>
        <div className="flex flex-wrap gap-2">
          {(['مدني', 'جنائي'] as const).map((opt) => (
            <Button
              key={opt}
              type="button"
              variant={kind === opt ? 'primary' : 'outline'}
              onClick={() => setField('execution_kind', opt)}
            >
              {opt === 'مدني' ? t('status.civil') : t('status.criminal')}
            </Button>
          ))}
        </div>
      </Field>
      <Field label={t('fields.execution_action')} required>
        <LookupCombo
          kind="execution_action"
          multiline
          value={String(form.description || '')}
          onChange={(v) => setField('description', v)}
        />
      </Field>
      <div className="flex flex-wrap gap-2">
        {criminal ? (
          <>
            <div className="w-[10rem]">
              <Field label={t('fields.police_report_kind')}>
                <LookupCombo
                  kind="police_report_kind"
                  value={String(form.police_report_kind || '')}
                  onChange={(v) => setField('police_report_kind', v)}
                />
              </Field>
            </div>
            <div className="w-[10rem]">
              <Field label={t('fields.police_report_no')}>
                <input
                  className="min-h-9 w-full rounded border px-2 py-1.5 text-base dark:bg-navy-900"
                  dir="ltr"
                  value={String(form.police_report_no || '')}
                  onChange={(e) => setField('police_report_no', e.target.value)}
                />
              </Field>
            </div>
          </>
        ) : null}
        <div className="w-[10rem]">
          <Field label={t('fields.execution_number')}>
            <input
              className="min-h-9 w-full rounded border px-2 py-1.5 text-base dark:bg-navy-900"
              value={String(form.execution_number || '')}
              onChange={(e) => setField('execution_number', e.target.value)}
            />
          </Field>
        </div>
        <div className="w-[12rem]">
          <Field label={t('fields.police_station')}>
            <LookupCombo
              kind="police_station"
              value={String(form.police_station || '')}
              onChange={(v) => setField('police_station', formatPoliceStation(v) || v)}
            />
          </Field>
        </div>
        <div className="w-[12rem]">
          <Field label={t('fields.execution_officer')}>
            <input
              className="min-h-9 w-full rounded border px-2 py-1.5 text-base dark:bg-navy-900"
              value={String(form.execution_officer || '')}
              onChange={(e) => setField('execution_officer', e.target.value)}
            />
          </Field>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <div className="min-w-[12rem] flex-1">
          <Field label={t('fields.opponent_name')}>
            <input className="min-h-9 w-full rounded border px-2 py-1.5 text-base dark:bg-navy-50" readOnly value={opp.name} />
          </Field>
        </div>
        <div className="min-w-[12rem] flex-1">
          <Field label={t('fields.address')}>
            <input
              className="min-h-9 w-full rounded border px-2 py-1.5 text-base dark:bg-navy-900"
              value={String(form.opponent_address || '')}
              onChange={(e) => setField('opponent_address', e.target.value)}
            />
          </Field>
        </div>
        <div className="w-[12rem]">
          <Field label={t('fields.opponent_phone')}>
            <input
              className="min-h-9 w-full rounded border px-2 py-1.5 text-base dark:bg-navy-900"
              dir="ltr"
              value={String(form.opponent_phone || '')}
              onChange={(e) => setField('opponent_phone', e.target.value)}
            />
          </Field>
        </div>
        <div className="w-[12rem]">
          <Field label={t('fields.judgment_date')}>
            <DatePicker value={String(form.judgment_date || '')} onChange={(iso) => setField('judgment_date', iso)} />
          </Field>
        </div>
      </div>
      <Field label={t('fields.judgment_text')}>
        <Textarea
          rows={4}
          value={String(form.judgment_text || '')}
          onChange={(e) => setField('judgment_text', e.target.value)}
        />
      </Field>
      {notesField}
    </div>
  )
}
