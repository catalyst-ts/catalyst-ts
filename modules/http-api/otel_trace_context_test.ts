import { expect } from 'jsr:@std/expect'
import { describe, it } from 'jsr:@std/testing/bdd'

import { buildTraceContext, parseTraceContext, traceContextToHeaders } from './otel_trace_context.ts'

describe('OpenTelemetry Trace Context', () => {
  describe('buildTraceContext', () => {
    it('should generate valid trace context with random values', () => {
      const context = buildTraceContext()

      // Verify traceId format (32 hex chars)
      expect(context.traceId).toMatch(/^[0-9a-f]{32}$/)

      // Verify spanId format (16 hex chars)
      expect(context.spanId).toMatch(/^[0-9a-f]{16}$/)

      // Verify default trace flags
      expect(context.traceFlags).toBe(1)

      // Verify traceState is undefined by default
      expect(context.traceState).toBeUndefined()
    })

    it('should use provided values', () => {
      const params = {
        traceId: '12345678901234567890123456789012',
        spanId: '1234567890123456',
        traceFlags: 0,
        traceState: 'vendor1=value1,vendor2=value2',
      }

      const context = buildTraceContext(params)

      expect(context.traceId).toBe(params.traceId)
      expect(context.spanId).toBe(params.spanId)
      expect(context.traceFlags).toBe(params.traceFlags)
      expect(context.traceState).toBe(params.traceState)
    })

    it('should generate unique values for each call', () => {
      const context1 = buildTraceContext()
      const context2 = buildTraceContext()

      expect(context1.traceId).not.toBe(context2.traceId)
      expect(context1.spanId).not.toBe(context2.spanId)
    })

    it('should work with partial parameters', () => {
      const context = buildTraceContext({
        traceId: '12345678901234567890123456789012',
      })

      expect(context.traceId).toBe('12345678901234567890123456789012')
      expect(context.spanId).toMatch(/^[0-9a-f]{16}$/)
      expect(context.traceFlags).toBe(1)
      expect(context.traceState).toBeUndefined()
    })
  })

  describe('parseTraceContext', () => {
    // ... existing parseTraceContext tests ...
  })

  describe('traceContextToHeaders', () => {
    it('should convert trace context to valid headers', () => {
      const context = {
        traceId: '12345678901234567890123456789012',
        spanId: '1234567890123456',
        traceFlags: 1,
      }

      const headers = traceContextToHeaders(context)

      expect(headers['traceparent']).toBeDefined()
      expect(headers['traceparent']).toHaveLength(1)
      expect(headers['traceparent'][0]).toBe('00-12345678901234567890123456789012-1234567890123456-01')
      expect(headers['tracestate']).toBeUndefined()
    })

    it('should include tracestate when present', () => {
      const context = {
        traceId: '12345678901234567890123456789012',
        spanId: '1234567890123456',
        traceFlags: 1,
        traceState: 'vendor1=value1,vendor2=value2',
      }

      const headers = traceContextToHeaders(context)

      expect(headers['traceparent']).toBeDefined()
      expect(headers['traceparent']).toHaveLength(1)
      expect(headers['traceparent'][0]).toBe('00-12345678901234567890123456789012-1234567890123456-01')
      expect(headers['tracestate']).toBeDefined()
      expect(headers['tracestate']).toHaveLength(1)
      expect(headers['tracestate'][0]).toBe('vendor1=value1,vendor2=value2')
    })

    it('should handle different trace flags', () => {
      const context = {
        traceId: '12345678901234567890123456789012',
        spanId: '1234567890123456',
        traceFlags: 0,
      }

      const headers = traceContextToHeaders(context)
      expect(headers['traceparent'][0]).toBe('00-12345678901234567890123456789012-1234567890123456-00')
    })

    it('should work with generated trace context', () => {
      const context = buildTraceContext()
      const headers = traceContextToHeaders(context)

      expect(headers['traceparent']).toBeDefined()
      expect(headers['traceparent']).toHaveLength(1)
      expect(headers['traceparent'][0]).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/)
    })

    it('should create headers that can be parsed back', () => {
      const originalContext = buildTraceContext({
        traceState: 'vendor1=value1',
      })
      const headers = traceContextToHeaders(originalContext)
      const parsedContext = parseTraceContext(headers)

      expect(parsedContext).toBeDefined()
      expect(parsedContext?.traceId).toBe(originalContext.traceId)
      expect(parsedContext?.spanId).toBe(originalContext.spanId)
      expect(parsedContext?.traceFlags).toBe(originalContext.traceFlags)
      expect(parsedContext?.traceState).toBe(originalContext.traceState)
    })
  })
})
