/**
 * A parsed cron expression with five fields: minute, hour, day of the month, month and day of the week. Times are in
 * UTC, as on Cloudflare Cron Triggers and EventBridge.
 *
 * Each field accepts `*`, a number, a range `a-b`, a step `*\/n` or `a-b/n`, and a list `a,b`. Months accept `JAN` to
 * `DEC`, and days of the week accept `SUN` to `SAT` (0 or 7 is Sunday). When both the day of the month and the day of
 * the week are restricted, a time matches when either matches, as in Unix cron.
 */
export interface CronExpression {
  readonly source: string
  readonly minutes: ReadonlySet<number>
  readonly hours: ReadonlySet<number>
  readonly daysOfMonth: ReadonlySet<number>
  readonly months: ReadonlySet<number>
  readonly daysOfWeek: ReadonlySet<number>
  readonly anyDayOfMonth: boolean
  readonly anyDayOfWeek: boolean
}

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']

function parseField(field: string, min: number, max: number, names: readonly string[] = [], offset = 0): Set<number> {
  const value = (text: string): number => {
    const index = names.indexOf(text.toUpperCase())
    const number = index === -1 ? Number(text) : index + offset
    if (!Number.isInteger(number) || number < min || number > max || text === '') {
      throw new SyntaxError(`'${text}' is not a value from ${min} to ${max}`)
    }
    return number
  }
  const result = new Set<number>()
  for (const part of field.split(',')) {
    const [range, stepText] = part.split('/')
    const step = stepText === undefined ? 1 : Number(stepText)
    if (!Number.isInteger(step) || step < 1) {
      throw new SyntaxError(`'${part}' has an invalid step`)
    }
    let from: number
    let to: number
    if (range === '*') {
      from = min
      to = max
    } else if (range.includes('-')) {
      const [start, end] = range.split('-')
      from = value(start)
      to = value(end)
      if (from > to) {
        throw new SyntaxError(`'${range}' is not a valid range`)
      }
    } else {
      from = value(range)
      to = stepText === undefined ? from : max
    }
    for (let n = from; n <= to; n += step) {
      result.add(n)
    }
  }
  return result
}

/**
 * Parses a cron expression with five fields. See {@link CronExpression}.
 *
 * @throws {SyntaxError} when the expression is not valid
 */
export function parseCron(source: string): CronExpression {
  const fields = source.trim().split(/\s+/)
  if (fields.length !== 5) {
    throw new SyntaxError(`A cron expression has 5 fields, not ${fields.length}: '${source}'`)
  }
  const [minute, hour, dayOfMonth, month, dayOfWeek] = fields
  try {
    const daysOfWeek = parseField(dayOfWeek, 0, 7, DAYS)
    if (daysOfWeek.delete(7)) {
      daysOfWeek.add(0)
    }
    return {
      source,
      minutes: parseField(minute, 0, 59),
      hours: parseField(hour, 0, 23),
      daysOfMonth: parseField(dayOfMonth, 1, 31),
      months: parseField(month, 1, 12, MONTHS, 1),
      daysOfWeek,
      anyDayOfMonth: dayOfMonth === '*',
      anyDayOfWeek: dayOfWeek === '*',
    }
  } catch (error) {
    throw new SyntaxError(`Invalid cron expression '${source}': ${(error as Error).message}`)
  }
}

function dayMatches(cron: CronExpression, date: Date): boolean {
  const dayOfMonth = cron.daysOfMonth.has(date.getUTCDate())
  const dayOfWeek = cron.daysOfWeek.has(date.getUTCDay())
  if (cron.anyDayOfMonth || cron.anyDayOfWeek) {
    return dayOfMonth && dayOfWeek
  }
  return dayOfMonth || dayOfWeek
}

/**
 * Returns the first time after `after` that matches the expression, at the start of a minute.
 *
 * @throws {RangeError} when no time in the next five years matches, for example `0 0 31 2 *`
 */
export function nextCronTime(cron: CronExpression | string, after: Date): Date {
  const expression = typeof cron === 'string' ? parseCron(cron) : cron
  const time = new Date(after.getTime())
  time.setUTCSeconds(0, 0)
  time.setUTCMinutes(time.getUTCMinutes() + 1)
  const limit = after.getTime() + 5 * 366 * 24 * 60 * 60 * 1000
  while (time.getTime() <= limit) {
    if (!expression.months.has(time.getUTCMonth() + 1)) {
      time.setUTCMonth(time.getUTCMonth() + 1, 1)
      time.setUTCHours(0, 0)
    } else if (!dayMatches(expression, time)) {
      time.setUTCDate(time.getUTCDate() + 1)
      time.setUTCHours(0, 0)
    } else if (!expression.hours.has(time.getUTCHours())) {
      time.setUTCHours(time.getUTCHours() + 1, 0)
    } else if (!expression.minutes.has(time.getUTCMinutes())) {
      time.setUTCMinutes(time.getUTCMinutes() + 1)
    } else {
      return time
    }
  }
  throw new RangeError(`No time in the next five years matches '${expression.source}'`)
}
