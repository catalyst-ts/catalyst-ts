import type { Filter } from '@catalyst-ts/filters'
import { HttpApiRequest, HttpApiResponse, type RawHttpRequest } from '@catalyst-ts/http-api'
import { getLibraryLogger, LoggingAPI, runWithLogAttributes, Severity } from '@catalyst-ts/logger-api'
import { addTraceContextToMessage, type BasicMessage, MessageResult } from '@catalyst-ts/messages-api'
import { TraceContextAPI } from '@catalyst-ts/trace-context'
import { context, propagation, ROOT_CONTEXT, SpanKind, SpanStatusCode, trace } from '@opentelemetry/api'
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks'
import { CompositePropagator, W3CBaggagePropagator, W3CTraceContextPropagator } from '@opentelemetry/core'
import { InMemoryLogRecordExporter, LoggerProvider, SimpleLogRecordProcessor } from '@opentelemetry/sdk-logs'
import { MeterProvider, MetricReader } from '@opentelemetry/sdk-metrics'
import { InMemorySpanExporter, SimpleSpanProcessor, TracerProvider } from '@opentelemetry/sdk-trace'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { observeHealth } from './health.ts'
import { createOtelHttpFilter } from './http_filter.ts'
import { createOtelLoggerFactoryProvider } from './logger.ts'
import { createOtelReceiver } from './receiver.ts'
import { registerOtel } from './register.ts'

class TestReader extends MetricReader {
  protected override async onForceFlush(): Promise<void> {}
  protected override async onShutdown(): Promise<void> {}
}

const spans = new InMemorySpanExporter()
const tracerProvider = new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter: spans })] })
const tracer = tracerProvider.getTracer('test')
const reader = new TestReader()
const meterProvider = new MeterProvider({ readers: [reader] })
const logRecords = new InMemoryLogRecordExporter()
const loggerProvider = new LoggerProvider({ processors: [new SimpleLogRecordProcessor({ exporter: logRecords })] })

async function metric(name: string) {
  const { resourceMetrics } = await reader.collect()
  return resourceMetrics.scopeMetrics.flatMap((scope) => scope.metrics).find((m) => m.descriptor.name === name)
}

const traceparent = '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01'

function request(path: string, headers: Record<string, string[]> = {}): HttpApiRequest<unknown, unknown> {
  const raw: RawHttpRequest = { method: 'GET', url: `https://api.example.com${path}`, headers }
  return new HttpApiRequest({
    raw,
    matchRoute: (p) =>
      p.startsWith('/orders/') ? { route: '/orders/{id}', path: p, parameters: { id: p.slice(8) } } : undefined,
  })
}

beforeAll(() => {
  context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable())
  propagation.setGlobalPropagator(
    new CompositePropagator({ propagators: [new W3CTraceContextPropagator(), new W3CBaggagePropagator()] }),
  )
})

afterAll(() => {
  context.disable()
  propagation.disable()
})

afterEach(() => {
  spans.reset()
  logRecords.reset()
  TraceContextAPI.disable()
  LoggingAPI.disable()
})

describe('createOtelHttpFilter', () => {
  const filter = createOtelHttpFilter({ tracerProvider, meterProvider })

  it('is a filter of @catalyst-ts/filters', () => {
    // A type test: this package declares the shape itself, and this assignment checks that it still fits
    const typed: Filter<HttpApiRequest<unknown, unknown>, HttpApiResponse, unknown> = filter
    expect(typeof typed.around).toBe('function')
  })

  it('starts a server span named with the route, with the parent from the headers', async () => {
    const response = await filter.around(request('/orders/o-1', { Traceparent: [traceparent] }), {}, async () =>
      HttpApiResponse.of({ statusCode: 200, headers: {} }),
    )
    expect(response.statusCode).toBe(200)
    const [span] = spans.getFinishedSpans()
    expect(span.name).toBe('GET /orders/{id}')
    expect(span.kind).toBe(SpanKind.SERVER)
    expect(span.spanContext().traceId).toBe('0af7651916cd43dd8448eb211c80319c')
    expect(span.parentSpanContext?.spanId).toBe('b7ad6b7169203331')
    expect(span.attributes).toMatchObject({
      'http.request.method': 'GET',
      'http.route': '/orders/{id}',
      'url.path': '/orders/o-1',
      'http.response.status_code': 200,
    })
    expect(span.status.code).toBe(SpanStatusCode.UNSET)
    const duration = await metric('http.server.request.duration')
    expect(duration?.dataPoints[0]?.attributes).toMatchObject({ 'http.route': '/orders/{id}' })
  })

  it('marks a 5xx response and an error as failed', async () => {
    await filter.around(request('/orders/o-1'), {}, async () => HttpApiResponse.of({ statusCode: 503, headers: {} }))
    await expect(
      filter.around(request('/orders/o-2'), {}, async () => {
        throw new TypeError('boom')
      }),
    ).rejects.toThrow('boom')
    const [unavailable, failed] = spans.getFinishedSpans()
    expect(unavailable.status.code).toBe(SpanStatusCode.ERROR)
    expect(unavailable.attributes['error.type']).toBe('503')
    expect(failed.status.code).toBe(SpanStatusCode.ERROR)
    expect(failed.attributes['error.type']).toBe('TypeError')
    expect(failed.events[0]?.name).toBe('exception')
  })

  it('names the active server span of auto-instrumentation instead of starting one', async () => {
    const server = tracer.startSpan('GET', { kind: SpanKind.SERVER })
    await context.with(trace.setSpan(ROOT_CONTEXT, server), () =>
      filter.around(request('/orders/o-1'), {}, async () => HttpApiResponse.of({ statusCode: 200, headers: {} })),
    )
    server.end()
    const finished = spans.getFinishedSpans()
    expect(finished).toHaveLength(1)
    expect(finished[0].name).toBe('GET /orders/{id}')
    expect(finished[0].attributes['http.route']).toBe('/orders/{id}')
  })
})

describe('createOtelReceiver', () => {
  const message = (body: number, propagation?: Record<string, string>): BasicMessage<number, unknown> => ({
    messageId: `m-${body}`,
    channel: 'orders',
    principal: undefined,
    sentAt: '2026-12-19T10:00:00Z',
    body,
    ...(propagation === undefined ? {} : { propagation }),
  })

  it('makes a consumer span with the sender as the parent, and marks failures', async () => {
    const receiver = createOtelReceiver<BasicMessage<number, unknown>>(
      async ({ body }) => {
        if (body === 2) {
          return MessageResult.fault({ code: 'Busy', message: 'busy' })
        }
        if (body === 3) {
          throw new Error('boom')
        }
        return MessageResult.success()
      },
      { tracerProvider, meterProvider, system: 'aws_sqs' },
    )
    await receiver.onMessage(message(1, { traceparent }))
    await receiver.onMessage(message(2))
    await expect(receiver.onMessage(message(3))).rejects.toThrow('boom')

    const [ok, fault, thrown] = spans.getFinishedSpans()
    expect(ok.name).toBe('process orders')
    expect(ok.kind).toBe(SpanKind.CONSUMER)
    expect(ok.parentSpanContext?.spanId).toBe('b7ad6b7169203331')
    expect(ok.attributes).toMatchObject({
      'messaging.system': 'aws_sqs',
      'messaging.destination.name': 'orders',
      'messaging.message.id': 'm-1',
      'catalyst.message.status': 'Success',
    })
    expect(fault.status.code).toBe(SpanStatusCode.ERROR)
    expect(fault.attributes['error.type']).toBe('Busy')
    expect(thrown.attributes['catalyst.message.status']).toBe('Fault')
    const duration = await metric('messaging.process.duration')
    // One series for each outcome: the error type of a thrown error is its status
    expect(duration?.dataPoints.map((point) => point.attributes['error.type'] ?? 'none').sort()).toEqual([
      'Busy',
      'Fault',
      'none',
    ])
  })
})

describe('registerOtel', () => {
  it('gives the core the active span, and a carrier with baggage for outgoing messages', async () => {
    const disable = registerOtel({ logs: false })
    const span = tracer.startSpan('work')
    const withBaggage = propagation.setBaggage(
      trace.setSpan(ROOT_CONTEXT, span),
      propagation.createBaggage({ tenant: { value: 't1' } }),
    )
    context.with(withBaggage, () => {
      const active = TraceContextAPI.active()
      expect(active?.spanId).toBe(span.spanContext().spanId)
      const outgoing: { body: number; propagation?: Record<string, string> } = { body: 1 }
      const sent = addTraceContextToMessage(outgoing)
      expect(sent.propagation?.traceparent).toContain(span.spanContext().spanId)
      expect(sent.propagation?.baggage).toBe('tenant=t1')
    })
    span.end()
    disable()
    expect(TraceContextAPI.active()).toBeUndefined()
  })

  it('sends the records of the library loggers to the Logs API, with the active span', () => {
    const disable = registerOtel({ logs: { loggerProvider, level: Severity.INFO } })
    const logger = getLibraryLogger('@catalyst-ts/test')
    const span = tracer.startSpan('work')
    context.with(trace.setSpan(ROOT_CONTEXT, span), () => {
      logger.debug('hidden')
      logger.warn('Order failed', { orderId: 'o-1', error: new Error('boom') })
    })
    span.end()
    disable()
    const records = logRecords.getFinishedLogRecords()
    expect(records).toHaveLength(1)
    expect(records[0].body).toBe('Order failed')
    expect(records[0].severityText).toBe('WARN')
    expect(records[0].attributes).toMatchObject({
      orderId: 'o-1',
      'catalyst.logger.scope': '@catalyst-ts/test',
      'exception.message': 'boom',
    })
    expect(records[0].spanContext?.spanId).toBe(span.spanContext().spanId)
  })
})

describe('createOtelLoggerFactoryProvider', () => {
  it('uses an Error message as the exception, and keeps a non-object detail', () => {
    const logger = createOtelLoggerFactoryProvider({ loggerProvider }).getLoggerFactory('app').createLogger()
    logger.error(new Error('crashed'))
    logger.info('count', 3)
    const [crashed, count] = logRecords.getFinishedLogRecords()
    expect(crashed.body).toBe('crashed')
    expect(crashed.attributes['exception.message']).toBe('crashed')
    expect(count.attributes).toEqual({ details: 3 })
  })

  it('adds the attributes of the current event, and the details win', async () => {
    const logger = createOtelLoggerFactoryProvider({ loggerProvider }).getLoggerFactory('app').createLogger()
    await runWithLogAttributes({ orderId: 'o-1', step: 'outer' }, async () => {
      await new Promise((resolve) => setTimeout(resolve, 1))
      logger.info('placed', { step: 'detail' })
    })
    const [placed] = logRecords.getFinishedLogRecords()
    expect(placed.attributes).toEqual({ orderId: 'o-1', step: 'detail' })
  })
})

describe('observeHealth', () => {
  it('reports 1 for the current state and 0 for the others, and UNKNOWN when the check fails', async () => {
    let healthy = true
    const stop = observeHealth(
      async () => {
        if (!healthy) {
          throw new Error('down')
        }
        return { status: 'DEGRADED' }
      },
      { meterProvider },
    )
    const values = async () =>
      Object.fromEntries(
        ((await metric('catalyst.health.status'))?.dataPoints ?? []).map((point) => [
          point.attributes['catalyst.health.status'],
          point.value,
        ]),
      )
    expect(await values()).toEqual({ OK: 0, DEGRADED: 1, ERROR: 0, UNKNOWN: 0 })
    healthy = false
    expect(await values()).toEqual({ OK: 0, DEGRADED: 0, ERROR: 0, UNKNOWN: 1 })
    stop()
  })
})
