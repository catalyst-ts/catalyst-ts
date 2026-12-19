import { describe, expect, expectTypeOf, it } from 'vitest'
import type { McpPrompt, McpResource, McpTool } from './controller.ts'
import type { McpRequest, McpToolRequest } from './request.ts'
import { McpPromptResult, McpResourceResult, McpToolResult } from './result.ts'

interface Principal {
  readonly id: string
}

const base = {
  id: 1,
  meta: {},
  protocolVersion: '2026-07-28',
  legacy: false,
  clientCapabilities: {},
  principal: { id: 'u1' },
  receivedAt: new Date(),
}

class Greet implements McpTool<{ name: string }, Principal> {
  async callTool(request: McpToolRequest<{ name: string }, Principal>) {
    return McpToolResult.text(`Hello ${request.arguments.name} from ${request.principal?.id}`)
  }
}

const person: McpResource<Principal> = {
  readResource: async (request) => McpResourceResult.json(request.uri, { id: request.uriParameters.id }),
}

const summarize: McpPrompt<Principal> = {
  getPrompt: async (request) => McpPromptResult.userText(`Summarize ${request.arguments.topic}`),
}

describe('MCP controllers', () => {
  it('handle typed requests', async () => {
    const tool = await new Greet().callTool({
      ...base,
      kind: 'tool',
      method: 'tools/call',
      name: 'greet',
      arguments: { name: 'Ada' },
    })
    expect(tool).toEqual(McpToolResult.text('Hello Ada from u1'))

    const resource = await person.readResource({
      ...base,
      kind: 'resource',
      method: 'resources/read',
      uri: 'people://42',
      uriTemplate: 'people://{id}',
      uriParameters: { id: '42' },
    })
    expect(resource).toEqual(McpResourceResult.json('people://42', { id: '42' }))

    const prompt = await summarize.getPrompt({
      ...base,
      kind: 'prompt',
      method: 'prompts/get',
      name: 'summarize',
      arguments: { topic: 'MCP' },
    })
    expect(prompt).toEqual(McpPromptResult.userText('Summarize MCP'))
  })

  it('narrow a request by kind', () => {
    const name = (request: McpRequest) => (request.kind === 'resource' ? request.uri : request.name)
    expectTypeOf(name).returns.toEqualTypeOf<string>()
  })

  it('reject a controller with other argument types', () => {
    const callTool = async (_request: McpToolRequest<{ id: number }>) => McpToolResult.text('')
    // @ts-expect-error the arguments of the request and the controller differ
    const _bad: McpTool<{ name: string }> = { callTool }
    expect(_bad).toBeDefined()
  })
})
