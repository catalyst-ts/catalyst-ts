import { describe, expect, it } from 'vitest'

import {
  buildTraceContext,
  formatTraceparent,
  parseTraceContext,
  parseTraceparent,
  traceContextToHeaders,
} from './trace_context.ts'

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
    const traceparent = '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01'

    it('should parse a valid traceparent header', () => {
      expect(parseTraceContext({ traceparent })).toEqual({
        traceId: '0af7651916cd43dd8448eb211c80319c',
        spanId: 'b7ad6b7169203331',
        traceFlags: 1,
        traceState: undefined,
      })
    })

    it('should include the tracestate header', () => {
      const context = parseTraceContext({ traceparent, tracestate: 'congo=t61rcWkgMzE' })
      expect(context?.traceState).toBe('congo=t61rcWkgMzE')
    })

    it('should return undefined when there is no traceparent header', () => {
      expect(parseTraceContext({})).toBeUndefined()
    })

    it('should return undefined for more than one traceparent header', () => {
      expect(parseTraceContext({ traceparent: [traceparent, traceparent] })).toBeUndefined()
    })

    it('should parse headers as lists of values, as a parsed request has them', () => {
      expect(parseTraceContext({ traceparent: [traceparent], tracestate: ['congo=t61rcWkgMzE'] })).toEqual({
        traceId: '0af7651916cd43dd8448eb211c80319c',
        spanId: 'b7ad6b7169203331',
        traceFlags: 1,
        traceState: 'congo=t61rcWkgMzE',
      })
      expect(parseTraceContext({ traceparent: [] })).toBeUndefined()
    })

    it('should join more than one tracestate header with commas', () => {
      const context = parseTraceContext({ traceparent, tracestate: ['congo=t61rcWkgMzE', 'rojo=00f067aa0ba902b7'] })
      expect(context?.traceState).toBe('congo=t61rcWkgMzE,rojo=00f067aa0ba902b7')
      expect(parseTraceContext({ traceparent, tracestate: [] })?.traceState).toBeUndefined()
    })

    it('should return undefined for an all-zero trace id or parent id, or version ff', () => {
      expect(parseTraceContext({ traceparent: `00-${'0'.repeat(32)}-b7ad6b7169203331-01` })).toBeUndefined()
      expect(
        parseTraceContext({ traceparent: `00-0af7651916cd43dd8448eb211c80319c-${'0'.repeat(16)}-01` }),
      ).toBeUndefined()
      expect(
        parseTraceContext({ traceparent: 'ff-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01' }),
      ).toBeUndefined()
    })

    it('should read the known fields of a later version, but not extra fields for version 00', () => {
      const later = parseTraceContext({ traceparent: `cc-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01-what` })
      expect(later?.traceId).toBe('0af7651916cd43dd8448eb211c80319c')
      expect(parseTraceContext({ traceparent: `${traceparent}-what` })).toBeUndefined()
    })

    it('should return undefined for a malformed traceparent header', () => {
      expect(parseTraceContext({ traceparent: '00-xyz-b7ad6b7169203331-01' })).toBeUndefined()
      expect(
        parseTraceContext({ traceparent: '01-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01x' }),
      ).toBeUndefined()
      expect(
        parseTraceContext({ traceparent: '00-0AF7651916CD43DD8448EB211C80319C-b7ad6b7169203331-01' }),
      ).toBeUndefined()
    })
  })

  describe('traceContextToHeaders', () => {
    it('should convert trace context to valid headers', () => {
      const context = {
        traceId: '12345678901234567890123456789012',
        spanId: '1234567890123456',
        traceFlags: 1,
      }

      const headers = traceContextToHeaders(context)

      expect(headers.traceparent).toBeDefined()
      expect(headers.traceparent).toBe('00-12345678901234567890123456789012-1234567890123456-01')
      expect(headers.tracestate).toBeUndefined()
    })

    it('should include tracestate when present', () => {
      const context = {
        traceId: '12345678901234567890123456789012',
        spanId: '1234567890123456',
        traceFlags: 1,
        traceState: 'vendor1=value1,vendor2=value2',
      }

      const headers = traceContextToHeaders(context)

      expect(headers.traceparent).toBeDefined()
      expect(headers.traceparent).toBe('00-12345678901234567890123456789012-1234567890123456-01')
      expect(headers.tracestate).toBeDefined()
      expect(headers.tracestate).toBe('vendor1=value1,vendor2=value2')
    })

    it('should handle different trace flags', () => {
      const context = {
        traceId: '12345678901234567890123456789012',
        spanId: '1234567890123456',
        traceFlags: 0,
      }

      const headers = traceContextToHeaders(context)
      expect(headers.traceparent).toBe('00-12345678901234567890123456789012-1234567890123456-00')
    })

    it('should work with generated trace context', () => {
      const context = buildTraceContext()
      const headers = traceContextToHeaders(context)

      expect(headers.traceparent).toBeDefined()
      expect(headers.traceparent).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/)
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

describe('parseTraceparent and formatTraceparent', () => {
  it('round-trips a traceparent value', () => {
    const value = '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01'
    const context = parseTraceparent(value, 'congo=t61rcWkgMzE')

    expect(context).toEqual({
      traceId: '0af7651916cd43dd8448eb211c80319c',
      spanId: 'b7ad6b7169203331',
      traceFlags: 1,
      traceState: 'congo=t61rcWkgMzE',
    })
    expect(context && formatTraceparent(context)).toBe(value)
    expect(parseTraceparent('not-a-traceparent')).toBeUndefined()
  })
})
