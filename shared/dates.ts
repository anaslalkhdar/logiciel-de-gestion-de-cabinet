export function toDateOnly(date: Date | null | undefined): string | null {
  if (!date) {
    return null
  }

  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function formatDate(value: string | null | undefined): string {
  if (!value) {
    return '—'
  }

  const [year, month, day] = value.slice(0, 10).split('-').map(Number)
  if (!year || !month || !day) {
    return '—'
  }

  return new Intl.DateTimeFormat('fr-FR').format(new Date(year, month - 1, day))
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('fr-FR').format(value)
}

export function ageYears(value: string | null | undefined): number | null {
  if (!value) {
    return null
  }

  const [year, month, day] = value.slice(0, 10).split('-').map(Number)
  if (!year || !month || !day) {
    return null
  }

  const today = new Date()
  let age = today.getFullYear() - year
  const monthDelta = today.getMonth() + 1 - month
  if (monthDelta < 0 || (monthDelta === 0 && today.getDate() < day)) {
    age -= 1
  }

  return age >= 0 ? age : null
}

export function todayDateOnly(): string {
  return toDateOnly(new Date()) ?? ''
}

export function startOfMonthDateOnly(date = new Date()): string {
  return toDateOnly(new Date(date.getFullYear(), date.getMonth(), 1)) ?? ''
}

export function parseDateOnly(value: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) {
    throw new Error('Date invalide.')
  }

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(year, month - 1, day)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    throw new Error('Date invalide.')
  }

  return date
}

export function addDays(value: string, amount: number): string {
  const date = parseDateOnly(value)
  date.setDate(date.getDate() + amount)
  return toDateOnly(date) ?? value
}

export function eachDay(from: string, to: string): string[] {
  const days: string[] = []
  let cursor = from
  while (cursor <= to) {
    days.push(cursor)
    cursor = addDays(cursor, 1)
    if (days.length > 400) {
      break
    }
  }
  return days
}

export function monthLabel(value: string): string {
  const date = parseDateOnly(`${value.slice(0, 7)}-01`)
  return new Intl.DateTimeFormat('fr-FR', { month: 'short', year: 'numeric' }).format(date)
}

export function recentMonths(count: number, from = new Date()): { key: string; label: string }[] {
  const months: { key: string; label: string }[] = []
  for (let index = count - 1; index >= 0; index -= 1) {
    const date = new Date(from.getFullYear(), from.getMonth() - index, 1)
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
    months.push({
      key,
      label: new Intl.DateTimeFormat('fr-FR', { month: 'short' }).format(date),
    })
  }
  return months
}

export function dayLabel(value: string): string {
  return formatDate(value)
}
