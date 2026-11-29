export const GENERIC_OFFICE_NAME = 'مكتب المحاماة'

export const OFFICE_BRANDING = {
  office_name: 'آل عبدارازق للمحاماة والأستشارات القانونية',
  office_address: '10 ش. سليم . فيصل . الهرم',
  office_phone: '0237404627',
  office_phone2: '01001451468',
  office_phone3: '01006695346',
  office_email: 'abrazek2@gmail.com'
} as const

export type OfficeBrandingKey = keyof typeof OFFICE_BRANDING

export function isGenericOfficeValue(key: string, value: unknown): boolean {
  const v = String(value ?? '').trim()
  if (!v) return true
  if (key === 'office_name' && (v === GENERIC_OFFICE_NAME || v === 'Law Office')) return true
  return false
}

export function officeBrandingFills(current: Record<string, string | undefined>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [key, branded] of Object.entries(OFFICE_BRANDING)) {
    if (isGenericOfficeValue(key, current[key])) out[key] = branded
  }
  return out
}

export function mergeLookupSeedMaps(...maps: Record<string, readonly string[]>[]): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  for (const map of maps) {
    for (const [kind, values] of Object.entries(map)) {
      const list = out[kind] || []
      const seen = new Set(list.map((v) => v.trim().toLowerCase()))
      for (const raw of values) {
        const value = String(raw || '').trim()
        if (!value) continue
        const key = value.toLowerCase()
        if (seen.has(key)) continue
        seen.add(key)
        list.push(value)
      }
      out[kind] = list
    }
  }
  return out
}
