/**
 * Wire types of the Model Context Protocol (MCP), limited to what an MCP server needs to send and receive.
 *
 * https://modelcontextprotocol.io/specification/2026-07-28
 */

/**
 * The modern (stateless) protocol revision. Every request carries its protocol version and client capabilities in
 * `params._meta`.
 */
export const MCP_PROTOCOL_VERSION = '2026-07-28'

/**
 * Legacy protocol revisions, which open with an `initialize` handshake. A stateless server answers them without a
 * session.
 */
export const MCP_LEGACY_PROTOCOL_VERSIONS: readonly string[] = ['2025-11-25']

export const JSONRPC_VERSION = '2.0'

/**
 * JSON-RPC error codes used by MCP.
 */
export const McpErrorCode = {
  ParseError: -32700,
  InvalidRequest: -32600,
  MethodNotFound: -32601,
  InvalidParams: -32602,
  InternalError: -32603,
  /** 2025-11-25 and earlier. 2026-07-28 uses InvalidParams for an unknown resource. */
  LegacyResourceNotFound: -32002,
  HeaderMismatch: -32020,
  MissingRequiredClientCapability: -32021,
  UnsupportedProtocolVersion: -32022,
} as const

export type McpErrorCode = (typeof McpErrorCode)[keyof typeof McpErrorCode]

/**
 * Keys in `params._meta` and `result._meta`.
 */
export const McpMetaKey = {
  ProtocolVersion: 'io.modelcontextprotocol/protocolVersion',
  ClientInfo: 'io.modelcontextprotocol/clientInfo',
  ClientCapabilities: 'io.modelcontextprotocol/clientCapabilities',
  ServerInfo: 'io.modelcontextprotocol/serverInfo',
} as const

/**
 * HTTP headers of the Streamable HTTP transport, in lowercase.
 */
export const McpHeader = {
  ProtocolVersion: 'mcp-protocol-version',
  Method: 'mcp-method',
  Name: 'mcp-name',
  ParamPrefix: 'mcp-param-',
  SessionId: 'mcp-session-id',
} as const

export type McpRequestId = string | number

export type McpMeta = Record<string, unknown>

export interface JsonRpcRequest {
  readonly jsonrpc: typeof JSONRPC_VERSION
  /** Absent for notifications. */
  readonly id?: McpRequestId
  readonly method: string
  readonly params?: Record<string, unknown>
}

export interface JsonRpcErrorObject {
  readonly code: number
  readonly message: string
  readonly data?: unknown
}

export interface JsonRpcResultResponse {
  readonly jsonrpc: typeof JSONRPC_VERSION
  readonly id: McpRequestId
  readonly result: Record<string, unknown>
}

export interface JsonRpcErrorResponse {
  readonly jsonrpc: typeof JSONRPC_VERSION
  /** Absent when the request id could not be read. */
  readonly id?: McpRequestId
  readonly error: JsonRpcErrorObject
}

export type JsonRpcResponse = JsonRpcResultResponse | JsonRpcErrorResponse

export interface McpIcon {
  readonly src: string
  readonly mimeType?: string
  readonly sizes?: readonly string[]
  readonly theme?: 'light' | 'dark'
}

/**
 * The name and version of a client or a server.
 */
export interface McpImplementation {
  readonly name: string
  readonly version: string
  readonly title?: string
  readonly description?: string
  readonly websiteUrl?: string
  readonly icons?: readonly McpIcon[]
}

export type McpRole = 'user' | 'assistant'

export interface McpAnnotations {
  readonly audience?: readonly McpRole[]
  readonly priority?: number
  /** ISO 8601 date-time. */
  readonly lastModified?: string
}

export interface McpTextContent {
  readonly type: 'text'
  readonly text: string
  readonly annotations?: McpAnnotations
  readonly _meta?: McpMeta
}

export interface McpImageContent {
  readonly type: 'image'
  /** Base64 encoded. */
  readonly data: string
  readonly mimeType: string
  readonly annotations?: McpAnnotations
  readonly _meta?: McpMeta
}

export interface McpAudioContent {
  readonly type: 'audio'
  /** Base64 encoded. */
  readonly data: string
  readonly mimeType: string
  readonly annotations?: McpAnnotations
  readonly _meta?: McpMeta
}

export interface McpTextResourceContents {
  readonly uri: string
  readonly mimeType?: string
  readonly text: string
  readonly _meta?: McpMeta
}

export interface McpBlobResourceContents {
  readonly uri: string
  readonly mimeType?: string
  /** Base64 encoded. */
  readonly blob: string
  readonly _meta?: McpMeta
}

export type McpResourceContents = McpTextResourceContents | McpBlobResourceContents

export interface McpResourceLink {
  readonly type: 'resource_link'
  readonly uri: string
  readonly name: string
  readonly title?: string
  readonly description?: string
  readonly mimeType?: string
  readonly size?: number
  readonly annotations?: McpAnnotations
  readonly _meta?: McpMeta
}

export interface McpEmbeddedResource {
  readonly type: 'resource'
  readonly resource: McpResourceContents
  readonly annotations?: McpAnnotations
  readonly _meta?: McpMeta
}

export type McpContentBlock = McpTextContent | McpImageContent | McpAudioContent | McpResourceLink | McpEmbeddedResource

export interface McpPromptMessage {
  readonly role: McpRole
  readonly content: McpContentBlock
}

/**
 * A JSON Schema (2020-12, unless `$schema` names another draft).
 */
export type McpJsonSchema = Record<string, unknown>

export interface McpToolAnnotations {
  readonly title?: string
  readonly readOnlyHint?: boolean
  readonly destructiveHint?: boolean
  readonly idempotentHint?: boolean
  readonly openWorldHint?: boolean
}

export interface McpPromptArgument {
  readonly name: string
  readonly title?: string
  readonly description?: string
  readonly required?: boolean
}

/**
 * Who may cache a result: `public` for any client, `private` for this principal only.
 */
export type McpCacheScope = 'public' | 'private'

/**
 * Client capabilities, declared in each request. Unknown keys are kept.
 */
export interface McpClientCapabilities {
  readonly elicitation?: Record<string, unknown>
  readonly sampling?: Record<string, unknown>
  readonly roots?: Record<string, unknown>
  readonly extensions?: Record<string, Record<string, unknown>>
  readonly experimental?: Record<string, Record<string, unknown>>
  readonly [key: string]: unknown
}

export interface McpServerCapabilities {
  readonly tools?: { readonly listChanged?: boolean }
  readonly resources?: { readonly subscribe?: boolean; readonly listChanged?: boolean }
  readonly prompts?: { readonly listChanged?: boolean }
  readonly completions?: Record<string, unknown>
  readonly extensions?: Record<string, Record<string, unknown>>
  readonly experimental?: Record<string, Record<string, unknown>>
}

/**
 * A request that the server sends to the client in a multi round-trip request (MRTR), for example
 * `{ method: 'elicitation/create', params: {...} }`.
 */
export interface McpInputRequest {
  readonly method: string
  readonly params?: Record<string, unknown>
}

/**
 * The input requests of a multi round-trip request, by a key that the server chooses.
 */
export type McpInputRequests = Record<string, McpInputRequest>

/**
 * The client responses to `McpInputRequests`, with the same keys.
 */
export type McpInputResponses = Record<string, Record<string, unknown>>
