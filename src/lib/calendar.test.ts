import { describe, expect, it } from 'vitest'
import { addDays, calendarDays, costaRicaDay, displayTime, monday, recurringDays, shiftCalendar } from './calendar'

describe('Costa Rican scheduling', () => {
  it('retains the previous civil date before Costa Rican midnight', () => {
    expect(costaRicaDay(new Date('2026-10-04T03:00:00Z'))).toBe('2026-10-03')
  })
  it('builds complete Monday-first calendars across year boundaries', () => {
    const days = calendarDays('2026-01-04', 'month')
    expect(days[0]).toBe('2025-12-29')
    expect(days.at(-1)).toBe('2026-02-01')
    expect(days.length % 7).toBe(0)
    expect(monday('2026-10-04')).toBe('2026-09-28')
  })
  it('never loses the month when advancing from day 31', () => {
    expect(shiftCalendar('2026-01-31', 1, 'month')).toBe('2026-02-01')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })
  it('projects existing weekly sessions without generating stored duplicates', () => {
    expect(recurringDays('2026-09-28', '2026-10-04', 2)).toEqual(['2026-09-29'])
    expect(recurringDays('2026-09-28', '2026-10-31', 5)).toEqual(['2026-10-02', '2026-10-09', '2026-10-16', '2026-10-23', '2026-10-30'])
  })
  it('keeps absent start times absent instead of substituting a call time', () => {
    expect(displayTime(null)).toBe('Hora por confirmar')
    expect(displayTime('08:00')).toBe('8:00 a. m.')
    expect(displayTime('18:50:00')).toBe('6:50 p. m.')
  })
})
