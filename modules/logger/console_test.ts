import { runInEventScope } from '@catalyst-ts/async-context'
import { getLibraryLogger, LoggingAPI, Severity } from '@catalyst-ts/logger-api'
import { TraceContextAPI } from '@catalyst-ts/trace-context'
import { afterEach, describe, expect, it } from 'vitest'
import {
  type ConsoleLike,
  type ConsoleLoggerOptions,
  createConsoleLoggerFactoryProvider,
  registerConsoleLogger,
} from './console.ts'

interface Line {
  readonly method: string
  readonly output: unknown
}

function capture(): { console: ConsoleLike; lines: Line[] } {
  const lines: Line[] = []
  const write = (method: string) => (output: unknown) => {
    lines.push({ method, output })
  }
  return { console: { debug: write('debug'), info: write('info'), warn: write('warn'), error: write('error') }, lines }
}

function setup(options: ConsoleLoggerOptions = {}) {
  const { console, lines } = capture()
  const logger = createConsoleLoggerFactoryProvider({ console, ...options })
    .getLoggerFactory('app')
    .createLogger({ scope: 'orders' })
  const records = () => lines.map((line) => JSON.parse(line.output as string) as Record<string, unknown>)
  return { logger, lines, records }
}

describe('createConsoleLoggerFactoryProvider', () => {
  afterEach(() => {
    LoggingAPI.disable()
  })

  it('writes one JSON line for each record, with the console method of the level', () => {
    const { logger, lines, records } = setup({ level: 'trace' })
    logger.trace('t')
    logger.debug('d')
    logger.info('i', { orderId: 'o-1' })
    logger.warn('w')
    logger.error('e')
    logger.fatal('f')
    expect(lines.map((line) => line.method)).toEqual(['debug', 'debug', 'info', 'warn', 'error', 'error'])
    expect(records().map((record) => record.level)).toEqual(['TRACE', 'DEBUG', 'INFO', 'WARN', 'ERROR', 'FATAL'])
    expect(records()[2]).toEqual({
      timestamp: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      level: 'INFO',
      message: 'i',
      scope: 'orders',
      details: { orderId: 'o-1' },
    })
  })

  it('writes INFO and above by default, and parses the level from a string', () => {
    const { logger, lines } = setup()
    logger.debug('hidden')
    logger.info('shown')
    expect(lines).toHaveLength(1)

    expect(setup({ level: undefined }).logger).toBeDefined()
    const warn = setup({ level: ' WARN ' })
    warn.logger.info('hidden')
    warn.logger.warn('shown')
    expect(warn.lines).toHaveLength(1)
    const error = setup({ level: Severity.ERROR })
    error.logger.warn('hidden')
    expect(error.lines).toHaveLength(0)
    expect(() => setup({ level: 'verbose' })).toThrow("Unknown log level 'verbose'")
  })

  it('writes an error with its name, message, stack, fields and cause', () => {
    const { logger, records } = setup()
    const cause = new TypeError('no connection')
    const error = Object.assign(new Error('Order failed', { cause }), { code: 'E_ORDER' })
    logger.error(error)
    logger.error('Request failed', { requestId: 'r-1', error })
    logger.error('Request failed', error)

    const [first, second, third] = records()
    expect(first).toMatchObject({
      message: 'Order failed',
      error: {
        name: 'Error',
        message: 'Order failed',
        code: 'E_ORDER',
        stack: expect.stringContaining('Order failed'),
        cause: { name: 'TypeError', message: 'no connection' },
      },
    })
    expect(second).toMatchObject({
      message: 'Request failed',
      details: { requestId: 'r-1' },
      error: { code: 'E_ORDER' },
    })
    expect(third).toMatchObject({ message: 'Request failed', error: { message: 'Order failed' } })
    expect(third).not.toHaveProperty('details')
  })

  it('does not throw for a circular value or a bigint', () => {
    const { logger, records } = setup()
    const order: Record<string, unknown> = { id: 'o-1', total: 10n }
    order.self = order
    logger.info('Order', order)
    expect(records()[0]).toMatchObject({ details: { id: 'o-1', total: '10', self: '[Circular]' } })
  })

  it('adds the trace context, the attributes of the event, the logger and the resource', async () => {
    const { console, lines } = capture()
    const logger = createConsoleLoggerFactoryProvider({ console, resource: { 'service.name': 'orders' } })
      .getLoggerFactory('app')
      .createLogger({ attributes: { component: 'api' }, resource: { 'service.version': '1.2.0' } })
    const traceContext = { traceId: '4bf92f3577b34da6a3ce929d0e0e4736', spanId: '00f067aa0ba902b7', traceFlags: 1 }
    await runInEventScope({ eventId: 'r-1', trigger: 'http' }, async () => {
      TraceContextAPI.run(traceContext, () => logger.info('Order placed'))
    })
    expect(JSON.parse(lines[0]?.output as string)).toMatchObject({
      traceId: traceContext.traceId,
      spanId: traceContext.spanId,
      attributes: { component: 'api', 'catalyst.event.id': 'r-1', 'catalyst.event.trigger': 'http' },
      resource: { 'service.name': 'orders', 'service.version': '1.2.0' },
    })
  })

  it('uses the time and the trace context that the caller gives', () => {
    const { logger, records } = setup()
    logger.info('m', undefined, { observedTimestamp: 0, context: { traceId: 't-1', spanId: 's-1' } })
    expect(records()[0]).toMatchObject({ timestamp: '1970-01-01T00:00:00.000Z', traceId: 't-1', spanId: 's-1' })
  })

  it('writes an object in the object format', () => {
    const { console, lines } = capture()
    const logger = createConsoleLoggerFactoryProvider({ console, format: 'object' })
      .getLoggerFactory('app')
      .createLogger()
    logger.warn('Slow', { ms: 1200, error: new Error('timeout') })
    expect(lines[0]).toEqual({
      method: 'warn',
      output: {
        timestamp: expect.any(String),
        level: 'WARN',
        message: 'Slow',
        details: { ms: 1200 },
        error: { name: 'Error', message: 'timeout', stack: expect.any(String) },
      },
    })
  })

  it('leaves out the time and the level with omitTimeAndLevel, but keeps a time that the caller gives', () => {
    const { console, lines } = capture()
    const logger = createConsoleLoggerFactoryProvider({ console, format: 'object', omitTimeAndLevel: true })
      .getLoggerFactory('app')
      .createLogger()
    logger.info('Started')
    logger.info('Imported', undefined, { observedTimestamp: 0 })
    expect(lines.map((line) => line.output)).toEqual([
      { message: 'Started' },
      { timestamp: '1970-01-01T00:00:00.000Z', message: 'Imported' },
    ])
    const json = setup({ omitTimeAndLevel: true })
    json.logger.warn('Slow')
    expect(json.records()).toEqual([{ message: 'Slow', scope: 'orders' }])
    expect(json.lines[0]?.method).toBe('warn')
  })

  it('registers as the global provider, so library loggers write to the console', () => {
    const { console, lines } = capture()
    registerConsoleLogger({ console })
    getLibraryLogger('@catalyst-ts/example').info('Started')
    expect(JSON.parse(lines[0]?.output as string)).toMatchObject({ message: 'Started', scope: '@catalyst-ts/example' })
  })
})
