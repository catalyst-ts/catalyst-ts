import { encodeBase64 } from './base64.ts'
import type {
  McpCacheScope,
  McpContentBlock,
  McpInputRequests,
  McpMeta,
  McpPromptMessage,
  McpResourceContents,
} from './protocol.ts'

/**
 * How long, and for whom, a client may cache a result.
 */
export interface McpCacheHint {
  readonly ttlMs: number
  readonly cacheScope: McpCacheScope
}

/**
 * The result of a `tools/call` request.
 */
export interface McpToolResult {
  readonly content: readonly McpContentBlock[]

  /**
   * The structured result, which must match the output schema of the tool when it has one.
   */
  readonly structuredContent?: unknown

  /**
   * True for a tool execution error. The client shows the content to the model, so that the model can correct the
   * call. Protocol errors are thrown as `McpError` instead.
   */
  readonly isError?: boolean

  readonly _meta?: McpMeta
}

/**
 * The result of a `resources/read` request. Without `ttlMs` and `cacheScope`, the endpoint uses its default cache hint.
 */
export interface McpResourceResult extends Partial<McpCacheHint> {
  readonly contents: readonly McpResourceContents[]
  readonly _meta?: McpMeta
}

/**
 * The result of a `prompts/get` request.
 */
export interface McpPromptResult {
  readonly description?: string
  readonly messages: readonly McpPromptMessage[]
  readonly _meta?: McpMeta
}

/**
 * Returned by a tool, a resource or a prompt when it needs input from the client (for example elicitation or
 * sampling) before it can complete. The client sends the request again, with `inputResponses` and the same
 * `requestState`. This is a multi round-trip request (MRTR), which only the modern protocol version supports.
 */
export interface McpInputRequiredResult {
  readonly resultType: 'input_required'
  readonly inputRequests?: McpInputRequests

  /**
   * Opaque state that the client sends back. The client can read it: do not put secrets in it, and do not trust it
   * without a signature or a server-side lookup.
   */
  readonly requestState?: string

  readonly _meta?: McpMeta
}

/**
 * @returns true when the result asks the client for input
 */
export function isInputRequired(result: object): result is McpInputRequiredResult {
  return (result as Partial<McpInputRequiredResult>).resultType === 'input_required'
}

/**
 * Factories for tool results.
 */
export const McpToolResult = {
  /**
   * A result with one text block.
   */
  text(text: string): McpToolResult {
    return { content: [{ type: 'text', text }] }
  },

  /**
   * The value as structured content, plus a JSON text copy for clients that only read the content blocks.
   */
  json(value: unknown): McpToolResult {
    return { content: [{ type: 'text', text: JSON.stringify(value) }], structuredContent: value }
  },

  /**
   * A result with the given content blocks.
   */
  of(...content: McpContentBlock[]): McpToolResult {
    return { content }
  },

  /**
   * A tool execution error, which the client shows to the model so that it can correct the call. Do not put
   * sensitive data in the message.
   */
  error(text: string): McpToolResult {
    return { content: [{ type: 'text', text }], isError: true }
  },
} as const

/**
 * Factories for resource results.
 */
export const McpResourceResult = {
  text(uri: string, text: string, mimeType = 'text/plain'): McpResourceResult {
    return { contents: [{ uri, mimeType, text }] }
  },

  json(uri: string, value: unknown): McpResourceResult {
    return { contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(value) }] }
  },

  blob(uri: string, data: Uint8Array, mimeType: string): McpResourceResult {
    return { contents: [{ uri, mimeType, blob: encodeBase64(data) }] }
  },

  of(...contents: McpResourceContents[]): McpResourceResult {
    return { contents }
  },
} as const

/**
 * Factories for prompt results.
 */
export const McpPromptResult = {
  of(...messages: McpPromptMessage[]): McpPromptResult {
    return { messages }
  },

  /**
   * One user message with the given text.
   */
  userText(text: string, description?: string): McpPromptResult {
    const messages: McpPromptMessage[] = [{ role: 'user', content: { type: 'text', text } }]
    return description === undefined ? { messages } : { description, messages }
  },
} as const

/**
 * Factory for input-required results.
 */
export const McpInputRequiredResult = {
  /**
   * @throws when both `inputRequests` and `requestState` are missing
   */
  of(params: { readonly inputRequests?: McpInputRequests; readonly requestState?: string }): McpInputRequiredResult {
    if (params.inputRequests === undefined && params.requestState === undefined) {
      throw new Error('An input-required result needs inputRequests, requestState or both')
    }
    return {
      resultType: 'input_required',
      ...(params.inputRequests !== undefined ? { inputRequests: params.inputRequests } : {}),
      ...(params.requestState !== undefined ? { requestState: params.requestState } : {}),
    }
  },
} as const
