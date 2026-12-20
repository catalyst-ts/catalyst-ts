import { activeEventScope } from '@catalyst-ts/async-context'
import { describe, expect, it } from 'vitest'

import { runScheduledHandler } from './schedule.ts'

describe('runScheduledHandler', () => {
  it('runs the handler in the event scope of the run', async () => {
    const event = { scheduledTime: new Date('2026-12-20T00:00:00Z'), name: 'nightly' }
    const seen: unknown[] = []
    await runScheduledHandler(
      async (given, context) => {
        seen.push(given, context, activeEventScope())
      },
      event,
      'ctx',
      'run-1',
    )
    expect(seen).toEqual([event, 'ctx', { eventId: 'run-1', trigger: 'schedule' }])
  })

  it('gives each run a new id by default', async () => {
    const ids: (string | undefined)[] = []
    const handler = async (): Promise<void> => {
      ids.push(activeEventScope()?.eventId)
    }
    const event = { scheduledTime: new Date() }
    await runScheduledHandler(handler, event, undefined)
    await runScheduledHandler(handler, event, undefined)
    expect(ids[0]).toMatch(/^[0-9a-f-]{36}$/)
    expect(ids[1]).not.toBe(ids[0])
  })
})
