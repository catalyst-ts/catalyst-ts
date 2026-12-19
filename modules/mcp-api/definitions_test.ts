import { describe, expect, it } from 'vitest'
import {
  collectHeaderParameters,
  defineMcpPrompt,
  defineMcpResource,
  defineMcpResourceTemplate,
  defineMcpTool,
  isValidMcpName,
} from './definitions.ts'

describe('MCP names', () => {
  it('accepts 1 to 128 characters of letters, digits, underscore, hyphen and period', () => {
    expect(isValidMcpName('get_weather')).toBe(true)
    expect(isValidMcpName('admin.users-list')).toBe(true)
    expect(isValidMcpName('a'.repeat(128))).toBe(true)
    expect(isValidMcpName('')).toBe(false)
    expect(isValidMcpName('a'.repeat(129))).toBe(false)
    expect(isValidMcpName('has space')).toBe(false)
    expect(isValidMcpName('bad/name')).toBe(false)
  })
})

describe('defineMcpTool', () => {
  it('defaults the input schema to an object without properties', () => {
    expect(defineMcpTool('ping')).toEqual({
      name: 'ping',
      definition: { inputSchema: { type: 'object' } },
      headerParameters: [],
    })
  })

  it('keeps the definition and collects the header parameters', () => {
    const metadata = defineMcpTool('search', {
      description: 'Search people',
      inputSchema: { type: 'object', properties: { region: { type: 'string', 'x-mcp-header': 'Region' } } },
      annotations: { readOnlyHint: true },
    })
    expect(metadata.definition.description).toBe('Search people')
    expect(metadata.definition.annotations).toEqual({ readOnlyHint: true })
    expect(metadata.headerParameters).toEqual([{ header: 'Region', path: ['region'], type: 'string' }])
  })

  it('rejects an invalid name or a root schema that is not an object', () => {
    expect(() => defineMcpTool('has space')).toThrow('must be 1 to 128 characters')
    expect(() => defineMcpTool('a'.repeat(129))).toThrow('must be 1 to 128 characters')
    expect(() => defineMcpTool('list', { inputSchema: { type: 'array' } })).toThrow("must have type 'object'")
  })
})

describe('collectHeaderParameters', () => {
  it('finds annotations that properties keys reach', () => {
    const parameters = collectHeaderParameters('t', {
      type: 'object',
      properties: {
        region: { type: 'string', 'x-mcp-header': 'Region' },
        options: { type: 'object', properties: { dryRun: { type: 'boolean', 'x-mcp-header': 'Dry-Run' } } },
        // Values of data keywords are not schemas
        query: { type: 'string', default: { 'x-mcp-header': 'Ignored' } },
      },
    })
    expect(parameters).toEqual([
      { header: 'Region', path: ['region'], type: 'string' },
      { header: 'Dry-Run', path: ['options', 'dryRun'], type: 'boolean' },
    ])
  })

  it('treats a property named like a keyword as a property', () => {
    const parameters = collectHeaderParameters('t', {
      type: 'object',
      properties: { default: { type: 'integer', 'x-mcp-header': 'Default' } },
    })
    expect(parameters).toEqual([{ header: 'Default', path: ['default'], type: 'integer' }])
  })

  it('rejects annotations that break the transport rules', () => {
    const tool = (schema: Record<string, unknown>) => () => collectHeaderParameters('t', { type: 'object', ...schema })
    expect(tool({ 'x-mcp-header': 'Root' })).toThrow("that 'properties' keys reach")
    expect(tool({ properties: { ids: { type: 'array', items: { type: 'string', 'x-mcp-header': 'Id' } } } })).toThrow(
      "that 'properties' keys reach",
    )
    expect(tool({ oneOf: [{ properties: { id: { type: 'string', 'x-mcp-header': 'Id' } } }] })).toThrow(
      "that 'properties' keys reach",
    )
    expect(tool({ properties: { amount: { type: 'number', 'x-mcp-header': 'Amount' } } })).toThrow(
      'string, integer or boolean',
    )
    expect(tool({ properties: { id: { type: 'string', 'x-mcp-header': 'Bad Header' } } })).toThrow(
      'must be an HTTP header token',
    )
    expect(tool({ properties: { id: { type: 'string', 'x-mcp-header': 42 } } })).toThrow('must be an HTTP header token')
    expect(
      tool({
        properties: { a: { type: 'string', 'x-mcp-header': 'Id' }, b: { type: 'string', 'x-mcp-header': 'id' } },
      }),
    ).toThrow('is not unique')
  })
})

describe('defineMcpResource', () => {
  it('keeps a fixed uri', () => {
    expect(defineMcpResource('config://app', { name: 'config' })).toEqual({
      uri: 'config://app',
      definition: { name: 'config' },
    })
  })

  it('rejects an empty uri or a template', () => {
    expect(() => defineMcpResource('', { name: 'empty' })).toThrow('must not be empty')
    expect(() => defineMcpResource('people://{id}', { name: 'person' })).toThrow('use a resource template')
  })
})

describe('defineMcpResourceTemplate', () => {
  it('compiles the matcher', () => {
    const metadata = defineMcpResourceTemplate('people://{id}', { name: 'person' })
    expect(metadata.uriTemplate).toBe('people://{id}')
    expect(metadata.match('people://42')).toEqual({ id: '42' })
  })

  it('rejects a template that is not supported', () => {
    expect(() => defineMcpResourceTemplate('people://{a,b}', { name: 'people' })).toThrow('is not supported')
  })
})

describe('defineMcpPrompt', () => {
  it('keeps the definition', () => {
    const definition = { description: 'Summarize', arguments: [{ name: 'topic', required: true }] }
    expect(defineMcpPrompt('summarize', definition)).toEqual({ name: 'summarize', definition })
  })

  it('rejects an invalid name or duplicate arguments', () => {
    expect(() => defineMcpPrompt('bad/name')).toThrow('must be 1 to 128 characters')
    expect(() => defineMcpPrompt('p', { arguments: [{ name: 'a' }, { name: 'a' }] })).toThrow("duplicate argument 'a'")
  })
})
