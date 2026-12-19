import { describe, expect, it } from 'vitest'
import { nextCronTime, parseCron } from './cron.ts'

const at = (iso: string) => new Date(iso)
const next = (cron: string, after: string) => nextCronTime(cron, at(after)).toISOString()

describe('parseCron', () => {
  it('parses values, ranges, steps, lists and names', () => {
    const cron = parseCron('*/15 9-17 1,15 JAN-MAR mon-fri')
    expect([...cron.minutes]).toEqual([0, 15, 30, 45])
    expect([...cron.hours]).toEqual([9, 10, 11, 12, 13, 14, 15, 16, 17])
    expect([...cron.daysOfMonth]).toEqual([1, 15])
    expect([...cron.months]).toEqual([1, 2, 3])
    expect([...cron.daysOfWeek]).toEqual([1, 2, 3, 4, 5])
    expect([...parseCron('5/20 * * * 7').minutes]).toEqual([5, 25, 45])
    expect([...parseCron('0 0 * * 7').daysOfWeek]).toEqual([0])
  })

  it('refuses invalid expressions', () => {
    expect(() => parseCron('* * * *')).toThrow('A cron expression has 5 fields, not 4')
    expect(() => parseCron('60 * * * *')).toThrow("'60' is not a value from 0 to 59")
    expect(() => parseCron('* * 0 * *')).toThrow("'0' is not a value from 1 to 31")
    expect(() => parseCron('*/0 * * * *')).toThrow('invalid step')
    expect(() => parseCron('5-1 * * * *')).toThrow('not a valid range')
    expect(() => parseCron('1,,2 * * * *')).toThrow("'' is not a value")
    expect(() => parseCron('* * * FOO *')).toThrow("'FOO'")
  })
})

describe('nextCronTime', () => {
  it('gives the next matching minute, in UTC', () => {
    expect(next('* * * * *', '2026-12-19T10:00:30Z')).toBe('2026-12-19T10:01:00.000Z')
    expect(next('*/15 * * * *', '2026-12-19T10:00:00Z')).toBe('2026-12-19T10:15:00.000Z')
    expect(next('0 9 * * *', '2026-12-19T10:00:00Z')).toBe('2026-12-20T09:00:00.000Z')
    expect(next('30 2 1 * *', '2026-12-19T10:00:00Z')).toBe('2027-01-01T02:30:00.000Z')
    expect(next('0 0 29 2 *', '2026-12-19T10:00:00Z')).toBe('2028-02-29T00:00:00.000Z')
  })

  it('matches either day when both the day of the month and the day of the week are set', () => {
    // 2026-12-19 is a Saturday; the next Monday is the 21st, before the 25th
    expect(next('0 0 25 * MON', '2026-12-19T10:00:00Z')).toBe('2026-12-21T00:00:00.000Z')
    expect(next('0 0 * * MON', '2026-12-19T10:00:00Z')).toBe('2026-12-21T00:00:00.000Z')
  })

  it('fails when no time matches', () => {
    expect(() => nextCronTime('0 0 31 2 *', at('2026-12-19T10:00:00Z'))).toThrow('No time in the next five years')
  })
})
