export function upcomingAdminFromHearing(
  data: Record<string, unknown>,
  dueFallback = ''
): { id?: string; title: string; due_date: string }[] {
  const items: { id?: string; title: string; due_date: string }[] = []
  const upcoming = data.upcoming_procedures as
    | { id?: string; title?: string; description?: string; due_date?: string }[]
    | undefined
  if (!Array.isArray(upcoming)) return items
  for (const p of upcoming) {
    const title = String(p?.title ?? p?.description ?? '').trim()
    if (title.length < 2) continue
    items.push({
      id: String(p?.id || '').trim() || undefined,
      title,
      due_date: String(p.due_date || '').trim() || dueFallback
    })
  }
  return items
}
