# @catalyst-ts/mcp-api

Types and helpers for [Model Context Protocol](https://modelcontextprotocol.io) servers: tool, resource and prompt
definitions and controllers, results, errors, URI templates and header parameters. It is transport-neutral.

## Purpose

- **Owns:** the types and helpers of a Model Context Protocol server: tool, resource and prompt definitions and
  controllers, results, errors and URI templates.
- **Follows:** the Model Context Protocol specification.
- **Not here:** a transport or an endpoint: these come in Phase 2 (see the roadmap).

## Install

```sh
npm install @catalyst-ts/mcp-api
```

## Example

```ts
import { defineMcpTool, type McpTool, McpToolResult } from '@catalyst-ts/mcp-api'

export const lookupOrder = defineMcpTool('lookup_order', {
  title: 'Look up an order',
  description: 'Gives the status of an order',
  inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
})

export const lookupOrderTool: McpTool<{ id: string }> = {
  callTool: async (request) => McpToolResult.json({ id: request.arguments.id, status: 'placed' }),
}

console.log(lookupOrder.name, lookupOrder.definition.inputSchema)
```

## More

This package is part of [catalyst-ts](https://github.com/catalyst-ts/catalyst-ts), runtime-neutral TypeScript
building blocks for services. See the repository for the other packages and the
[roadmap](https://github.com/catalyst-ts/catalyst-ts/blob/main/docs/ROADMAP.md). MIT License.
