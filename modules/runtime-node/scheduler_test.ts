import type { ScheduledEvent } from '@catalyst-ts/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLocalScheduler } from './scheduler.ts'

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-19T10:00:30Z'))
})
afterEach(() => vi.useRealTimers())

describe('createLocalScheduler', () => {
  it('runs a cron schedule at each matching minute, with the event and the context', async () => {
    const runs: [ScheduledEvent, string][] = []
    const scheduler = createLocalScheduler({ context: 'dev' }).add({
      name: 'cleanup',
      cron: '*/5 * * * *',
      run: async (event, context) => {
        runs.push([event, context])
      },
    })
    scheduler.start()
    await vi.advanceTimersByTimeAsync(11 * 60 * 1000)
    expect(runs.map(([event]) => event.scheduledTime.toISOString())).toEqual([
      '2026-12-19T10:05:00.000Z',
      '2026-12-19T10:10:00.000Z',
    ])
    expect(runs[0]).toEqual([
      { name: 'cleanup', cron: '*/5 * * * *', scheduledTime: new Date('2026-12-19T10:05:00Z') },
      'dev',
    ])
    await scheduler.stop()
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000)
    expect(runs).toHaveLength(2)
  })

  it('runs an interval schedule, skips a run while the last one is running, and goes on after an error', async () => {
    let calls = 0
    let release: () => void = () => undefined
    const scheduler = createLocalScheduler({ context: undefined }).add({
      name: 'poll',
      every: 1000,
      run: async () => {
        calls++
        if (calls === 1) {
          await new Promise<void>((resolve) => {
            release = resolve
          })
        }
        if (calls === 2) {
          throw new Error('poll failed')
        }
      },
    })
    scheduler.start()
    await vi.advanceTimersByTimeAsync(3000)
    expect(calls).toBe(1) // the runs at 2 s and 3 s were skipped
    release()
    await vi.advanceTimersByTimeAsync(2000)
    expect(calls).toBe(3) // the error of run 2 did not stop the schedule
    await scheduler.stop()
  })

  it('runs a schedule now, and checks its input', async () => {
    const run = vi.fn(async () => undefined)
    const scheduler = createLocalScheduler({ context: 1 }).add({ name: 'report', cron: '0 0 * * *', run })
    await scheduler.runNow('report')
    expect(run).toHaveBeenCalledWith(expect.objectContaining({ name: 'report', cron: '0 0 * * *' }), 1)
    await expect(scheduler.runNow('other')).rejects.toThrow("There is no schedule named 'other'")
    expect(() => scheduler.add({ name: 'report', every: 10, run })).toThrow("named 'report' exists already")
    expect(() => scheduler.add({ name: 'bad', cron: '* *', run })).toThrow(SyntaxError)
    expect(() => scheduler.add({ name: 'zero', every: 0, run })).toThrow(RangeError)
  })
})
