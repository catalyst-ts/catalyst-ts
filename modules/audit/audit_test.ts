import { inspect } from 'node:util'

import { runInEventScope } from '@catalyst-ts/async-context'
import { createFilterChain, type Filter } from '@catalyst-ts/filters'
import { TraceContextAPI } from '@catalyst-ts/trace-context'
import { describe, expect, it } from 'vitest'

import { activeAuditRecord, addAuditDetail } from './active.ts'
import { AuditableError, auditDetailOf } from './auditable_error.ts'
import { type AuditSink, createBufferedAuditor, createInMemoryAuditSink, createJsonLineAuditSink } from './auditor.ts'
import { createAuditFilter } from './filter.ts'

let tick = 0
const now = () => new Date(Date.UTC(2026, 0, 1, 0, 0, tick++))

describe('AuditableError', () => {
  it('keeps the audit detail out of the logs', () => {
    const error = new AuditableError('Transfer refused', { code: 'LimitExceeded', auditDetail: { account: 'A-1' } })
    expect(error.name).toBe('AuditableError')
    expect(error.getAuditDetail()).toEqual({ account: 'A-1' })
    expect(JSON.stringify(error)).not.toContain('A-1')
    expect(JSON.stringify({ ...error })).not.toContain('A-1')
    expect(inspect(error)).not.toContain('A-1')
    expect(auditDetailOf(error)).toEqual({ account: 'A-1' })
    expect(auditDetailOf(new Error('x'))).toBeUndefined()
    expect(auditDetailOf(undefined)).toBeUndefined()
  })
})

describe('BufferedAuditor', () => {
  it('adds the active trace ids to a record, unless the caller gives them', async () => {
    const sink = createInMemoryAuditSink()
    const auditor = createBufferedAuditor({ sink, trigger: 'http' })
    TraceContextAPI.setGlobalProvider({
      active: () => ({ traceId: '0af7651916cd43dd8448eb211c80319c', spanId: 'b7ad6b7169203331', traceFlags: 1 }),
    })
    try {
      auditor.start({ requestId: 'r1' }).end({ status: 'Success' })
      auditor.start({ requestId: 'r2', traceId: 'own' }).end({ status: 'Success' })
    } finally {
      TraceContextAPI.disable()
    }
    auditor.start({ requestId: 'r3' }).end({ status: 'Success' })
    await auditor.flush()

    expect(sink.entries.map(({ requestId, traceId, spanId }) => ({ requestId, traceId, spanId }))).toEqual([
      { requestId: 'r1', traceId: '0af7651916cd43dd8448eb211c80319c', spanId: 'b7ad6b7169203331' },
      { requestId: 'r2', traceId: 'own', spanId: undefined },
      { requestId: 'r3', traceId: undefined, spanId: undefined },
    ])
  })

  it('keeps the records of concurrent operations apart, and writes them on flush', async () => {
    tick = 0
    const sink = createInMemoryAuditSink()
    const auditor = createBufferedAuditor({ sink, trigger: 'http', resource: { 'service.name': 'orders' }, now })

    const a = auditor.start({ requestId: 'r1', principal: 'User:ann' })
    const b = auditor.start({ requestId: 'r2' })
    a.detail({ orderId: 'o1' })
    b.end({ status: 'Error' })
    a.end({ status: 'Success', result: { created: 1 } })
    auditor.append({ requestId: 'r3', start: 'x', details: [] })
    expect(auditor.size).toBe(3)
    expect(sink.entries).toEqual([])

    await auditor.flush()
    expect(auditor.size).toBe(0)
    expect(sink.entries).toEqual([
      {
        requestId: 'r2',
        status: 'Error',
        start: '2026-01-01T00:00:01.000Z',
        end: '2026-01-01T00:00:03.000Z',
        details: [],
        trigger: 'http',
        resource: { 'service.name': 'orders' },
      },
      {
        requestId: 'r1',
        principal: 'User:ann',
        status: 'Success',
        result: { created: 1 },
        start: '2026-01-01T00:00:00.000Z',
        end: '2026-01-01T00:00:04.000Z',
        details: [{ orderId: 'o1', timestamp: '2026-01-01T00:00:02.000Z' }],
        trigger: 'http',
        resource: { 'service.name': 'orders' },
      },
      { requestId: 'r3', start: 'x', details: [], trigger: 'http', resource: { 'service.name': 'orders' } },
    ])
    expect(() => a.end({ status: 'Success' })).toThrow("Audit record 'r1' has ended")
    expect(() => a.detail({})).toThrow("Audit record 'r1' has ended")
  })

  it('keeps the records when a write fails, and flushes when the buffer is full', async () => {
    let fail = true
    const written: string[] = []
    const sink: AuditSink = {
      write: async (entries) => {
        if (fail) throw new Error('store down')
        written.push(...entries.map((e) => e.requestId))
      },
    }
    const auditor = createBufferedAuditor({ sink, trigger: 'queue', maxBuffer: 2 })
    auditor.start({ requestId: 'r1' }).end({ status: 'Success' })
    await expect(auditor.flush()).rejects.toThrow('store down')
    expect(auditor.size).toBe(1)

    fail = false
    auditor.start({ requestId: 'r2' }).end({ status: 'Success' })
    await auditor.flush()
    expect(written).toEqual(['r1', 'r2'])
    expect(() => createBufferedAuditor({ sink, trigger: 'x', maxBuffer: 0 })).toThrow("Invalid audit buffer size: '0'")
  })

  it('writes JSON lines', async () => {
    const lines: string[] = []
    const auditor = createBufferedAuditor({
      sink: createJsonLineAuditSink((line) => void lines.push(line)),
      trigger: 'cli',
    })
    auditor.start({ requestId: 'r1' }).end({ status: 'Success' })
    await auditor.flush()
    expect(JSON.parse(lines[0]).audit).toMatchObject({ requestId: 'r1', trigger: 'cli', status: 'Success' })
  })
})

describe('createAuditFilter', () => {
  it('is a filter of @catalyst-ts/filters', () => {
    // A type test: this package declares the shape itself, and this assignment checks that it still fits
    const filter: Filter<{ id: string }, string, undefined> = createAuditFilter<{ id: string }, string, undefined>({
      auditor: createBufferedAuditor({ sink: createInMemoryAuditSink(), trigger: 'http' }),
      describe: (event) => ({ requestId: event.id }),
    })
    expect(typeof filter.around).toBe('function')
  })

  interface Request {
    readonly id: string
    readonly fail?: unknown
  }
  class Response {
    readonly statusCode: number
    readonly #detail?: Record<string, unknown>
    constructor(statusCode: number, detail?: Record<string, unknown>) {
      this.statusCode = statusCode
      this.#detail = detail
    }
    getAuditDetail() {
      return this.#detail
    }
  }

  const setup = (target?: (request: Request) => Promise<Response>) => {
    const sink = createInMemoryAuditSink()
    const auditor = createBufferedAuditor({ sink, trigger: 'http' })
    const chain = createFilterChain<Request, Response, undefined>()
      .use<Request, Response>(
        createAuditFilter<Request, Response, undefined>({
          auditor,
          describe: (request) => ({ requestId: request.id, route: 'POST /orders' }),
          outcome: (response) => ({ status: response.statusCode < 400 ? 'Success' : 'Error' }),
        }),
      )
      .to(
        target ??
          (async (request) => {
            if (request.fail !== undefined) throw request.fail
            return new Response(201, { orderId: 'o-9' })
          }),
      )
    return { sink, chain }
  }

  it('writes a record with the outcome and the audit detail of the result', async () => {
    const { sink, chain } = setup()
    await chain.execute({ id: 'r1' }, undefined)
    expect(sink.entries).toHaveLength(1)
    expect(sink.entries[0]).toMatchObject({
      requestId: 'r1',
      route: 'POST /orders',
      status: 'Success',
      details: [{ orderId: 'o-9' }],
    })
  })

  it('writes the audit detail of an AuditableError, without its message', async () => {
    const { sink, chain } = setup()
    const error = new AuditableError('limit for account A-1', { code: 'LimitExceeded', auditDetail: { limit: 5 } })
    await expect(chain.execute({ id: 'r2', fail: error }, undefined)).rejects.toBe(error)
    expect(sink.entries[0]).toMatchObject({
      requestId: 'r2',
      status: 'Error',
      result: { error: 'AuditableError', code: 'LimitExceeded' },
      details: [{ limit: 5 }],
    })
    expect(JSON.stringify(sink.entries)).not.toContain('A-1')
  })

  it('makes the record active, so the target adds details while it runs', async () => {
    let late: Promise<boolean> | undefined
    const { sink, chain } = setup(async (request) => {
      expect(addAuditDetail({ step: 'checked' })).toBe(true)
      await new Promise((resolve) => setTimeout(resolve, 1))
      expect(addAuditDetail({ step: 'stored' })).toBe(true)
      // Work that continues after the event cannot add to the ended record
      late = new Promise((resolve) => setTimeout(resolve, 5)).then(() => addAuditDetail({ step: 'late' }))
      return new Response(200, { requestId: request.id })
    })
    const [first, second] = await Promise.all([
      chain.execute({ id: 'r3' }, undefined),
      chain.execute({ id: 'r4' }, undefined),
    ])
    expect([first.statusCode, second.statusCode]).toEqual([200, 200])
    expect(await late).toBe(false)
    expect(activeAuditRecord()).toBeUndefined()
    expect(
      sink.entries.map((entry) => [entry.requestId, entry.details.map((detail) => detail.step ?? detail.requestId)]),
    ).toEqual([
      ['r3', ['checked', 'stored', 'r3']],
      ['r4', ['checked', 'stored', 'r4']],
    ])
  })

  it('adds nothing without an active record', () => {
    expect(addAuditDetail({ step: 'lost' })).toBe(false)
  })

  it('takes the correlation id of the event scope', async () => {
    const { sink, chain } = setup()
    await runInEventScope({ eventId: 'r5', trigger: 'http', correlationId: 'c-5' }, () =>
      chain.execute({ id: 'r5' }, undefined),
    )
    expect(sink.entries[0]).toMatchObject({ requestId: 'r5', correlationId: 'c-5' })
  })
})
