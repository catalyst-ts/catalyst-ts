import { describe, expect, it } from 'vitest'
import { McpError } from './error.ts'
import { McpErrorCode } from './protocol.ts'
import { isInputRequired, McpInputRequiredResult, McpPromptResult, McpResourceResult, McpToolResult } from './result.ts'

describe('McpToolResult', () => {
  it('builds text, JSON, content and error results', () => {
    expect(McpToolResult.text('hi')).toEqual({ content: [{ type: 'text', text: 'hi' }] })
    expect(McpToolResult.json({ a: 1 })).toEqual({
      content: [{ type: 'text', text: '{"a":1}' }],
      structuredContent: { a: 1 },
    })
    expect(McpToolResult.of({ type: 'image', data: 'AA==', mimeType: 'image/png' })).toEqual({
      content: [{ type: 'image', data: 'AA==', mimeType: 'image/png' }],
    })
    expect(McpToolResult.error('bad date')).toEqual({ content: [{ type: 'text', text: 'bad date' }], isError: true })
  })
})

describe('McpResourceResult', () => {
  it('builds text, JSON and blob results', () => {
    expect(McpResourceResult.text('a://1', 'x')).toEqual({
      contents: [{ uri: 'a://1', mimeType: 'text/plain', text: 'x' }],
    })
    expect(McpResourceResult.json('a://1', [1])).toEqual({
      contents: [{ uri: 'a://1', mimeType: 'application/json', text: '[1]' }],
    })
    expect(McpResourceResult.blob('a://1', new Uint8Array([0, 255, 104, 105]), 'application/octet-stream')).toEqual({
      contents: [{ uri: 'a://1', mimeType: 'application/octet-stream', blob: 'AP9oaQ==' }],
    })
  })

  it('encodes a large blob', () => {
    const data = new Uint8Array(200_000).map((_, i) => i % 256)
    const blob = (McpResourceResult.blob('a://1', data, 'x/y').contents[0] as { blob: string }).blob
    expect(Buffer.from(blob, 'base64')).toEqual(Buffer.from(data))
  })

  it('accepts a cache hint', () => {
    const result: McpResourceResult = { ...McpResourceResult.text('a://1', 'x'), ttlMs: 60_000, cacheScope: 'public' }
    expect(result.ttlMs).toBe(60_000)
  })
})

describe('McpPromptResult', () => {
  it('builds prompt results', () => {
    expect(McpPromptResult.userText('Summarize')).toEqual({
      messages: [{ role: 'user', content: { type: 'text', text: 'Summarize' } }],
    })
    expect(McpPromptResult.userText('Summarize', 'A summary').description).toBe('A summary')
    expect(McpPromptResult.of().messages).toEqual([])
  })
})

describe('McpInputRequiredResult', () => {
  it('builds an input-required result', () => {
    const result = McpInputRequiredResult.of({
      inputRequests: { confirm: { method: 'elicitation/create', params: { message: 'Sure?' } } },
      requestState: 'opaque',
    })
    expect(result).toEqual({
      resultType: 'input_required',
      inputRequests: { confirm: { method: 'elicitation/create', params: { message: 'Sure?' } } },
      requestState: 'opaque',
    })
    expect(McpInputRequiredResult.of({ requestState: 's' })).toEqual({
      resultType: 'input_required',
      requestState: 's',
    })
  })

  it('needs input requests or request state', () => {
    expect(() => McpInputRequiredResult.of({})).toThrow('needs inputRequests, requestState or both')
  })

  it('is told apart from complete results', () => {
    expect(isInputRequired(McpInputRequiredResult.of({ requestState: 's' }))).toBe(true)
    expect(isInputRequired(McpToolResult.text('x'))).toBe(false)
  })
})

describe('McpError', () => {
  it('builds protocol errors', () => {
    const invalid = McpError.invalidParams('Unknown tool: x', { name: 'x' })
    expect(invalid).toBeInstanceOf(Error)
    expect(invalid.name).toBe('McpError')
    expect(invalid).toMatchObject({ code: McpErrorCode.InvalidParams, message: 'Unknown tool: x', statusCode: 200 })
    expect(invalid.data).toEqual({ name: 'x' })
    expect(McpError.internalError()).toMatchObject({ code: -32603, message: 'Internal error' })
    expect(McpError.methodNotFound('foo/bar')).toMatchObject({
      code: -32601,
      message: "Method not found: 'foo/bar'",
      statusCode: 404,
    })
    expect(McpError.missingClientCapability({ elicitation: {} })).toMatchObject({
      code: -32021,
      statusCode: 400,
      data: { requiredCapabilities: { elicitation: {} } },
    })
  })

  it('keeps the cause', () => {
    const cause = new Error('db down')
    expect(new McpError({ code: -32603, message: 'Internal error', cause }).cause).toBe(cause)
  })
})
