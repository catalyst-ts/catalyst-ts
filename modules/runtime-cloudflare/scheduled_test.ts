import type { ScheduledEvent } from '@catalyst-ts/runtime'
import { describe, expect, it } from 'vitest'
import { createWorkerScheduledHandler, type WorkerScheduledInvocation } from './scheduled.ts'

describe('createWorkerScheduledHandler', () => {
  it('gives the scheduled time, the cron expression and the bindings', async () => {
    const runs: { event: ScheduledEvent; name: string }[] = []
    const scheduled = createWorkerScheduledHandler<{ NAME: string }>(
      async (event, invocation: WorkerScheduledInvocation<{ NAME: string }>) => {
        runs.push({ event, name: invocation.env.NAME })
      },
    )
    const controller = {
      scheduledTime: Date.parse('2026-12-19T03:00:00Z'),
      cron: '0 3 * * *',
      noRetry: () => undefined,
    }
    await scheduled(controller, { NAME: 'cleanup' }, { waitUntil: () => undefined })
    expect(runs).toEqual([
      { event: { scheduledTime: new Date('2026-12-19T03:00:00Z'), cron: '0 3 * * *' }, name: 'cleanup' },
    ])
  })

  it('fails the run when the task fails', async () => {
    const scheduled = createWorkerScheduledHandler(async () => {
      throw new Error('boom')
    })
    await expect(
      scheduled({ scheduledTime: 0, cron: '* * * * *' }, {}, { waitUntil: () => undefined }),
    ).rejects.toThrow('boom')
  })
})
