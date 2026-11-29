import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Field } from './ui'
import { LookupCombo } from './LookupCombo'
import { DatePicker, TimePicker } from './DateTimePicker'
import type { SetField } from './CrudPage'
import { invoke } from '../lib/api'

export function ExpertFormExtras({
  form,
  setField
}: {
  form: Record<string, unknown>
  setField: SetField
}) {
  const { t } = useTranslation()
  const [office, setOffice] = useState(String(form.expert_office || ''))
  const [name, setName] = useState(String(form.expert_name || ''))

  useEffect(() => {
    setOffice(String(form.expert_office || ''))
  }, [form.expert_office])
  useEffect(() => {
    setName(String(form.expert_name || ''))
  }, [form.expert_name])
  useEffect(() => {
    const id = window.setTimeout(() => setField('expert_office', office), 200)
    return () => window.clearTimeout(id)
  }, [office])
  useEffect(() => {
    const id = window.setTimeout(() => setField('expert_name', name), 200)
    return () => window.clearTimeout(id)
  }, [name])

  useEffect(() => {
    const caseId = String(form.case_id || '')
    if (!caseId) return
    invoke<Record<string, unknown>>('cases:get', caseId)
      .then((row) => {
        const opps = (row.opponents as { full_name?: string }[]) || []
        setField('client_name', String(row.client_name || ''))
        setField('opponent_name', String(row.opponent_name || opps[0]?.full_name || ''))
        setField('hearing_court', String(row.court || ''))
      })
      .catch(() => undefined)
  }, [form.case_id])

  return (
    <div className="mb-2 space-y-2">
      {form.client_name || form.opponent_name || form.hearing_court ? (
        <div className="rounded-md border border-navy-100 px-2 py-1.5 text-sm dark:border-navy-700">
          {form.client_name || form.opponent_name ? (
            <div>
              <span className="font-semibold">{t('fields.parties')}: </span>
              {[form.client_name, form.opponent_name].filter(Boolean).join(' / ') || '—'}
            </div>
          ) : null}
          {form.hearing_court ? (
            <div>
              <span className="font-semibold">{t('fields.hearingCourt')}: </span>
              {String(form.hearing_court)}
            </div>
          ) : null}
        </div>
      ) : null}
      <div className="flex flex-wrap items-end gap-2">
        <div className="w-[9.5rem]">
          <Field label={t('fields.hearing_date')} required>
            <DatePicker value={String(form.hearing_date || '')} onChange={(iso) => setField('hearing_date', iso)} />
          </Field>
        </div>
        <div className="w-[12.5rem]">
          <Field label={t('fields.hearing_time')}>
            <TimePicker value={String(form.hearing_time || '')} onChange={(hhmm) => setField('hearing_time', hhmm)} />
          </Field>
        </div>
        <div className="w-[8rem]">
          <Field label={t('fields.venue')} required>
            <LookupCombo kind="venue" value={String(form.venue || '')} onChange={(v) => setField('venue', v)} />
          </Field>
        </div>
        <div className="w-[12rem]">
          <Field label={t('fields.expert_office')}>
            <input
              className="min-h-9 w-full rounded border px-2 py-1.5 text-base dark:bg-navy-900"
              value={office}
              onChange={(e) => setOffice(e.target.value)}
              onBlur={() => setField('expert_office', office)}
            />
          </Field>
        </div>
        <div className="w-[12rem]">
          <Field label={t('fields.expert_name')}>
            <input
              className="min-h-9 w-full rounded border px-2 py-1.5 text-base dark:bg-navy-900"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => setField('expert_name', name)}
            />
          </Field>
        </div>
        <div className="w-[6rem]">
          <Field label={t('fields.floor')}>
            <input
              className="min-h-9 w-full rounded border px-2 py-1.5 text-base dark:bg-navy-900"
              value={String(form.floor || '')}
              onChange={(e) => setField('floor', e.target.value)}
            />
          </Field>
        </div>
        <div className="w-[6rem]">
          <Field label={t('fields.hall')}>
            <input
              className="min-h-9 w-full rounded border px-2 py-1.5 text-base dark:bg-navy-900"
              value={String(form.hall || '')}
              onChange={(e) => setField('hall', e.target.value)}
            />
          </Field>
        </div>
      </div>
    </div>
  )
}
