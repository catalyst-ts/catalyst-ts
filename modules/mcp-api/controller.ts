import type { SecurityPrincipal } from '@catalyst-ts/security-principal'
import type { McpJsonSchema } from './protocol.ts'
import type { McpPromptRequest, McpResourceRequest, McpToolRequest } from './request.ts'
import type { McpInputRequiredResult, McpPromptResult, McpResourceResult, McpToolResult } from './result.ts'

/**
 * A controller for one MCP tool. The endpoint calls it for `tools/call`.
 *
 * Throw `McpError` for a protocol error. Return `McpToolResult.error(...)` for an error that the model can correct.
 * Any other error is a technical failure.
 */
export interface McpTool<Arguments = Record<string, unknown>, Principal = SecurityPrincipal> {
  callTool: (request: McpToolRequest<Arguments, Principal>) => Promise<McpToolResult | McpInputRequiredResult>
}

/**
 * A controller for one MCP resource or resource template. The endpoint calls it for `resources/read`.
 */
export interface McpResource<Principal = SecurityPrincipal> {
  readResource: (request: McpResourceRequest<Principal>) => Promise<McpResourceResult | McpInputRequiredResult>
}

/**
 * A controller for one MCP prompt. The endpoint calls it for `prompts/get`.
 */
export interface McpPrompt<Principal = SecurityPrincipal> {
  getPrompt: (request: McpPromptRequest<Principal>) => Promise<McpPromptResult | McpInputRequiredResult>
}

/**
 * Validates tool arguments against the input schema of the tool. Implement it with a JSON Schema 2020-12 library,
 * for example Ajv. Do not let it fetch a remote `$ref`.
 */
export interface McpSchemaValidator {
  /**
   * @returns undefined when the value is valid, or else the validation errors
   */
  validate: (schema: McpJsonSchema, value: unknown) => string[] | undefined
}
