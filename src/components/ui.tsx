import React from 'react'
import { useTranslation } from 'react-i18next'
import { cva, type VariantProps } from 'class-variance-authority'
import * as Dialog from '@radix-ui/react-dialog'
import * as TabsPrimitive from '@radix-ui/react-tabs'
import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import { Eye, EyeOff, MoreVertical } from 'lucide-react'
import { cn } from '../lib/utils'
import { DATE_INPUT_MAX, DATE_INPUT_MIN, formatCell } from '../lib/datetime'

const fieldControlClass =
  'flex min-h-9 w-full rounded-md border border-navy-200 bg-white px-3 py-1.5 text-base leading-normal text-navy-900 shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-gold-400 dark:bg-navy-900 dark:border-navy-700 dark:text-navy-50'

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-400 disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        primary: 'bg-navy-800 text-white hover:bg-navy-700',
        gold: 'bg-gold-400 text-navy-950 hover:bg-gold-300 font-semibold',
        ghost: 'hover:bg-navy-50 dark:hover:bg-navy-800 text-navy-800 dark:text-navy-100',
        danger: 'bg-red-600 text-white hover:bg-red-700',
        outline: 'border border-navy-200 bg-white hover:bg-navy-50 text-navy-800 dark:bg-navy-900 dark:border-navy-700 dark:text-navy-50 dark:hover:bg-navy-800'
      },
      size: {
        default: 'h-9 px-3.5 py-2',
        sm: 'h-8 px-2.5 text-xs',
        lg: 'h-10 px-4'
      }
    },
    defaultVariants: { variant: 'primary', size: 'default' }
  }
)

export function Button({
  children,
  variant = 'primary',
  className,
  size,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants>) {
  return (
    <button className={cn(buttonVariants({ variant, size }), className)} {...props}>
      {children}
    </button>
  )
}

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  function Input(props, ref) {
    const dateBounds =
      props.type === 'date'
        ? { min: props.min ?? DATE_INPUT_MIN, max: props.max ?? DATE_INPUT_MAX }
        : {}
    return (
      <input
        {...props}
        {...dateBounds}
        ref={ref}
        className={cn(
          fieldControlClass,
          props.className
        )}
      />
    )
  }
)

export const PasswordInput = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  function PasswordInput({ className, ...props }, ref) {
    const { t } = useTranslation()
    const [show, setShow] = React.useState(false)
    return (
      <div className="relative">
        <Input
          {...props}
          ref={ref}
          type={show ? 'text' : 'password'}
          className={cn('pe-10', className)}
        />
        <button
          type="button"
          tabIndex={-1}
          className="absolute inset-y-0 end-0 flex w-9 items-center justify-center text-navy-500 hover:text-navy-800 dark:text-navy-300 dark:hover:text-navy-50"
          onClick={() => setShow((v) => !v)}
          aria-label={show ? t('users.hidePassword') : t('users.showPassword')}
          title={show ? t('users.hidePassword') : t('users.showPassword')}
        >
          {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
    )
  }
)

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea(props, ref) {
    return (
      <textarea
        {...props}
        ref={ref}
        className={cn(
          'flex min-h-[88px] w-full rounded-md border border-navy-200 bg-white px-3 py-2 text-base leading-normal text-navy-900 shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-gold-400 dark:bg-navy-900 dark:border-navy-700 dark:text-navy-50',
          props.className
        )}
      />
    )
  }
)

export function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={cn(
        fieldControlClass,
        props.className
      )}
    />
  )
}

export function Field({
  label,
  children,
  required,
  error,
  hint
}: {
  label: string
  children: React.ReactNode
  required?: boolean
  error?: string
  hint?: string
}) {
  const box = React.useRef<HTMLDivElement>(null)
  const autoId = React.useId().replace(/:/g, '')
  const [controlId, setControlId] = React.useState(autoId)
  React.useLayoutEffect(() => {
    const root = box.current
    if (!root) return
    const el = root.querySelector<HTMLElement>(
      '[data-open-on-label] input:not([type="hidden"]), [data-open-on-label] button, input:not([type="hidden"]), select, textarea, [data-open-on-label] [tabindex]:not([tabindex="-1"])'
    )
    if (!el) return
    if (!el.id) el.id = autoId
    if (el.id !== controlId) setControlId(el.id)
  })
  const focusControl = () => {
    const host = box.current?.querySelector<HTMLElement>('[data-open-on-label]')
    if (host) {
      host.dispatchEvent(new Event('open-on-label'))
      const inner = host.querySelector<HTMLElement>(
        'input:not([type="hidden"]):not([disabled]),button:not([disabled]),select:not([disabled]),textarea:not([disabled])'
      )
      inner?.focus()
      return
    }
    const el = box.current?.querySelector<HTMLElement>(
      'input:not([type="hidden"]):not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'
    )
    el?.focus()
    const sel = box.current?.querySelector('select') as (HTMLSelectElement & { showPicker?: () => void }) | null
    sel?.showPicker?.()
  }
  return (
    <div ref={box} className="block space-y-1 text-start">
      <label
        htmlFor={controlId}
        className="cursor-pointer text-xs font-semibold text-navy-600 dark:text-navy-200"
        onClick={(e) => {
          e.preventDefault()
          focusControl()
        }}
      >
        {label} {required && <span className="text-red-500">*</span>}
      </label>
      {children}
      {hint ? <span className="block text-[11px] leading-snug text-navy-500">{hint}</span> : null}
      {error && <span className="block text-xs text-red-600">{error}</span>}
    </div>
  )
}

export function Badge({ children, tone = 'navy' }: { children: React.ReactNode; tone?: 'navy' | 'gold' | 'green' | 'red' | 'slate' }) {
  const map = {
    gold: 'bg-gold-100 text-gold-700 dark:bg-gold-900 dark:text-gold-200',
    green: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200',
    red: 'bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-200',
    slate: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
    navy: 'bg-navy-100 text-navy-800 dark:bg-navy-800 dark:text-navy-50'
  }
  return <span className={cn('inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold', map[tone])}>{children}</span>
}

export function Card({ children, className, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'rounded-xl border border-navy-100 bg-white p-4 text-start shadow-card dark:bg-navy-900 dark:border-navy-800',
        className
      )}
      {...rest}
    >
      {children}
    </div>
  )
}

const FloatingLayerContext = React.createContext<HTMLElement | null>(null)

export function useFloatingLayer() {
  return React.useContext(FloatingLayerContext)
}

export function Modal({
  open,
  title,
  onClose,
  children,
  wide,
  locked
}: {
  open: boolean
  title: string
  onClose: () => void
  children: React.ReactNode
  wide?: boolean
  locked?: boolean
}) {
  const { i18n } = useTranslation()
  const dir = i18n.language === 'en' ? 'ltr' : 'rtl'
  const [layer, setLayer] = React.useState<HTMLElement | null>(null)
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(v) => {
        if (!v && !locked) onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-navy-950/50" />
        <Dialog.Content
          dir={dir}
          onPointerDownOutside={(e) => {
            if (locked) e.preventDefault()
            const t = e.target as HTMLElement | null
            if (t?.closest?.('[data-floating-menu]')) e.preventDefault()
          }}
          onEscapeKeyDown={(e) => {
            if (locked) e.preventDefault()
          }}
          onFocusOutside={(e) => {
            const t = e.target as HTMLElement | null
            if (t?.closest?.('[data-floating-menu]')) e.preventDefault()
          }}
          onInteractOutside={(e) => {
            if (locked) e.preventDefault()
            const t = e.target as HTMLElement | null
            if (t?.closest?.('[data-floating-menu]')) e.preventDefault()
          }}
          className={cn(
            'fixed inset-x-0 top-[4vh] z-50 mx-auto flex max-h-[92vh] w-[min(520px,94vw)] flex-col overflow-visible rounded-xl border bg-white p-5 text-start text-navy-900 shadow-xl dark:border-navy-700 dark:bg-navy-900 dark:text-navy-50',
            wide && 'w-[min(1100px,96vw)]'
          )}
        >
          <FloatingLayerContext.Provider value={layer}>
            <div className="mb-4 flex shrink-0 items-center justify-between">
              <Dialog.Title className="text-lg font-bold text-navy-900 dark:text-white">{title}</Dialog.Title>
              {locked ? null : <Dialog.Close className="text-navy-400 hover:text-navy-800">✕</Dialog.Close>}
            </div>
            <div className="min-h-0 flex-1 overflow-auto">{children}</div>
          </FloatingLayerContext.Provider>
          <div
            ref={setLayer}
            className="pointer-events-none absolute start-0 top-0 z-[80] h-0 w-0 overflow-visible"
          />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

export function StatusBadge({ value }: { value?: string | null }) {
  const { t } = useTranslation()
  if (!value) return null
  const tone =
    value === 'closed' || value === 'completed' || value === 'paid' || value === 'active' || value === 'done'
      ? 'green'
      : value === 'overdue' || value === 'cancelled'
        ? 'red'
        : value === 'not_done'
          ? 'gold'
        : value === 'postponed' || value === 'upcoming'
          ? 'gold'
          : 'navy'
  return <Badge tone={tone}>{t(`status.${value}`, { defaultValue: t(`types.${value}`, { defaultValue: value }) })}</Badge>
}

export function PageHeader({ title, actions }: { title: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 text-start">
      <h1 className="text-2xl font-extrabold text-navy-900 dark:text-white">{title}</h1>
      {actions ? <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">{actions}</div> : null}
    </div>
  )
}

export function ConfirmBar({
  onConfirm,
  onCancel,
  className
}: {
  onConfirm: () => void
  onCancel: () => void
  className?: string
}) {
  const { t } = useTranslation()
  return (
    <div className={cn('mt-2 flex justify-end gap-2', className)}>
      <Button variant="outline" onClick={onCancel}>
        {t('cancel')}
      </Button>
      <Button variant="danger" onClick={onConfirm}>
        {t('delete')}
      </Button>
    </div>
  )
}

export function InfoGrid({ items }: { items: { label: string; value: React.ReactNode }[] }) {
  const { i18n } = useTranslation()
  const dir = i18n.language === 'en' ? 'ltr' : 'rtl'
  return (
    <div dir={dir} className="overflow-hidden rounded-lg border border-navy-100 text-start dark:border-navy-800">
      {items.map((it, i) => (
        <div key={i} className="flex border-b border-navy-50 last:border-b-0 dark:border-navy-800">
          <div className="w-44 shrink-0 bg-navy-50 px-3 py-2 text-start text-sm font-semibold text-navy-600 dark:bg-navy-800 dark:text-navy-200">
            {it.label}
          </div>
          <div className="min-w-0 flex-1 px-3 py-2 text-start text-sm leading-relaxed">{it.value || '—'}</div>
        </div>
      ))}
    </div>
  )
}

export function MiniTable({
  rows,
  keys,
  labels,
  onRowClick,
  maxRows = 80
}: {
  rows?: object[]
  keys: string[]
  labels?: string[]
  onRowClick?: (row: Record<string, unknown>) => void
  maxRows?: number
}) {
  const { t, i18n } = useTranslation()
  if (!rows?.length) return <div className="text-sm text-navy-400">{t('noData')}</div>
  const shown = rows.length > maxRows ? rows.slice(0, maxRows) : rows
  const cell = 'whitespace-nowrap px-3 py-2 text-start align-middle leading-relaxed text-navy-900 dark:text-white'
  return (
    <div dir={i18n.language === 'en' ? 'ltr' : 'rtl'} className="data-table-wrap mt-2 overflow-x-auto rounded-lg border border-navy-100 text-start dark:border-navy-800">
      <table className="border-collapse text-sm">
        <thead>
          <tr>
            {keys.map((k, i) => (
              <th
                key={`h-${k}`}
                className={cn(cell, 'border-b border-navy-100 bg-navy-50 font-semibold text-navy-600 dark:border-navy-800 dark:bg-navy-800 dark:text-navy-200')}
              >
                {labels?.[i] || t(`fields.${k}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map((r, ri) => {
            const rec = r as Record<string, unknown>
            return (
              <tr
                key={String(rec.id ?? ri)}
                className={cn(onRowClick && 'cursor-pointer hover:bg-navy-50 dark:hover:bg-navy-800')}
                onClick={() => onRowClick?.(rec)}
              >
                {keys.map((k) => (
                  <td key={k} className={cn(cell, 'border-b border-navy-50 dark:border-navy-800')}>
                    {k === 'status' ? (
                      <StatusBadge value={String(rec[k] ?? '')} />
                    ) : (
                      formatCell(k, rec[k], i18n.language, t)
                    )}
                  </td>
                ))}
              </tr>
            )
          })}
        </tbody>
      </table>
      {rows.length > shown.length ? (
        <div className="px-3 py-2 text-xs text-navy-500">
          {shown.length} / {rows.length}
        </div>
      ) : null}
    </div>
  )
}

export function RowMenu({
  items,
  extra
}: {
  items: { label: string; onClick: () => void; danger?: boolean }[]
  extra?: React.ReactNode
}) {
  const { t } = useTranslation()
  const extras = React.Children.toArray(extra).filter(Boolean)
  if (!items.length && extras.length === 0) return null
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-navy-800 hover:bg-navy-50 dark:text-white dark:hover:bg-navy-800"
          aria-label={t('moreActions')}
        >
          <MoreVertical size={18} />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          className="z-[80] min-w-[190px] rounded-xl border border-navy-100 bg-white p-1 text-start shadow-xl dark:border-navy-700 dark:bg-navy-900"
        >
          {items.map((it) => (
            <DropdownMenu.Item
              key={it.label}
              className={cn(
                'cursor-pointer rounded-md px-3 py-2 text-start text-sm outline-none hover:bg-navy-50 dark:text-white dark:hover:bg-navy-800',
                it.danger && 'text-red-600 dark:text-red-400'
              )}
              onSelect={it.onClick}
            >
              {it.label}
            </DropdownMenu.Item>
          ))}
          {extras.length > 0 && (
            <div className="flex flex-col border-t border-navy-100 pt-1 dark:border-navy-800 [&>button]:h-auto [&>button]:w-full [&>button]:justify-start [&>button]:rounded-md [&>button]:px-3 [&>button]:py-2">
              {extra}
            </div>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

export function UiTabs({
  tabs,
  value,
  onValueChange
}: {
  tabs: { id: string; label: string; body: React.ReactNode }[]
  value?: string
  onValueChange?: (v: string) => void
}) {
  const { i18n } = useTranslation()
  const [active, setActive] = React.useState(value || tabs[0]?.id)
  React.useEffect(() => {
    if (value) setActive(value)
  }, [value])
  return (
    <TabsPrimitive.Root
      dir={i18n.language === 'en' ? 'ltr' : 'rtl'}
      value={active}
      onValueChange={(v) => {
        setActive(v)
        onValueChange?.(v)
      }}
      className="text-start"
    >
      <TabsPrimitive.List className="mb-3 flex flex-wrap gap-1 rounded-lg bg-navy-50 p-1 dark:bg-navy-800">
        {tabs.map((t) => (
          <TabsPrimitive.Trigger
            key={t.id}
            value={t.id}
            className="rounded-md px-3 py-1.5 text-sm text-navy-700 data-[state=active]:bg-white data-[state=active]:font-semibold data-[state=active]:shadow-sm dark:text-navy-100 dark:data-[state=active]:bg-navy-900 dark:data-[state=active]:text-white"
          >
            {t.label}
          </TabsPrimitive.Trigger>
        ))}
      </TabsPrimitive.List>
      {tabs.map((t) => (
        <TabsPrimitive.Content key={t.id} value={t.id}>
          {active === t.id ? t.body : null}
        </TabsPrimitive.Content>
      ))}
    </TabsPrimitive.Root>
  )
}
