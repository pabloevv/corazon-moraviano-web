/** Civil dates in America/Costa_Rica; never depend on the administrator's timezone. */
export const costaRicaDay = (instant = new Date()): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica', year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant)

export function addDays(day: string, amount: number): string {
  const date = new Date(`${day}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + amount)
  return date.toISOString().slice(0, 10)
}

export function monday(day: string): string {
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay()
  return addDays(day, -((weekday + 6) % 7))
}

export function calendarDays(day: string, view: 'month' | 'week' | 'list'): string[] {
  if (view === 'week') return Array.from({ length: 7 }, (_, i) => addDays(monday(day), i))
  const first = `${day.slice(0, 7)}-01`
  const nextMonth = new Date(`${first}T12:00:00Z`)
  nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1)
  const last = addDays(nextMonth.toISOString().slice(0, 10), -1)
  const start = view === 'month' ? monday(first) : first
  const end = view === 'month' ? addDays(monday(last), 6) : last
  const count = Math.round((Date.parse(`${end}T12:00Z`) - Date.parse(`${start}T12:00Z`)) / 86400000) + 1
  return Array.from({ length: count }, (_, i) => addDays(start, i))
}

export function shiftCalendar(day: string, direction: number, view: 'month' | 'week' | 'list'): string {
  if (view === 'week') return addDays(day, direction * 7)
  const date = new Date(`${day.slice(0, 7)}-01T12:00:00Z`)
  date.setUTCMonth(date.getUTCMonth() + direction)
  return date.toISOString().slice(0, 10)
}

export function displayDay(day: string, long = false): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(`${day}T12:00:00Z`))) return 'Fecha por confirmar'
  return new Intl.DateTimeFormat('es-CR', { timeZone: 'UTC', day: '2-digit', month: long ? 'long' : '2-digit', year: 'numeric', ...(long ? { weekday: 'long' as const } : {}) }).format(new Date(`${day}T12:00:00Z`))
}

export function displayTime(time: string | null | undefined): string {
  if (!time || !/^([01]\d|2[0-3]):[0-5]\d(?::00)?$/.test(time)) return 'Hora por confirmar'
  const [hour, minute] = time.split(':').map(Number)
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour >= 12 ? 'p. m.' : 'a. m.'}`
}

export function recurringDays(start: string, end: string, weekday: number): string[] {
  const day = new Date(`${start}T12:00:00Z`).getUTCDay()
  const dates: string[] = []
  for (let date = addDays(start, (weekday - day + 7) % 7); date <= end; date = addDays(date, 7)) dates.push(date)
  return dates
}
