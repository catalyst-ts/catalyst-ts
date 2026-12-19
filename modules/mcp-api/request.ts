import type { SecurityPrincipal } from '@catalyst-ts/security-principal'
import type { McpClientCapabilities, McpImplementation, McpInputResponses, McpMeta, McpRequestId } from './protocol.ts'

/**
 * The fields that all MCP requests to a controller have. The request does not depend on a transport: an endpoint
 * maps the HTTP request (or a stdio message) and the JSON-RPC message into it.
 */
export interface McpRequestType<Principal = SecurityPrincipal> {
  /**
   * The JSON-RPC request id.
   */
  readonly id: McpRequestId

  /**
   * The JSON-RPC method, for example `tools/call`.
   */
  readonly method: string

  /**
   * The `params._meta` of the request.
   */
  readonly meta: McpMeta

  /**
   * The protocol version of the request.
   */
  readonly protocolVersion: string

  /**
   * True when the client uses a legacy protocol version, which opens with `initialize`.
   */
  readonly legacy: boolean

  /**
   * The client name and version, as the client reports it. Use it for logs only. Legacy protocol versions do not send
   * it with each request.
   */
  readonly clientInfo?: McpImplementation

  /**
   * The capabilities that the client declared for this request. They are empty for legacy protocol versions, because
   * those declare capabilities once in `initialize` and a stateless server does not keep them.
   */
  readonly clientCapabilities: McpClientCapabilities

  /**
   * The responses to the input requests of an earlier `McpInputRequiredResult`.
   */
  readonly inputResponses?: McpInputResponses

  /**
   * The opaque request state of an earlier `McpInputRequiredResult`, as the client sends it back.
   */
  readonly requestState?: string

  /**
   * The parsed security principal.
   */
  readonly principal?: Principal

  /**
   * The id of the transport request, for example the HTTP request id.
   */
  readonly requestId?: string

  /**
   * The id that correlates this request with other requests and messages.
   */
  readonly correlationId?: string

  /**
   * When the endpoint received the request.
   */
  readonly receivedAt: Date
}

/**
 * A `tools/call` request.
 */
export interface McpToolRequest<Arguments = Record<string, unknown>, Principal = SecurityPrincipal>
  extends McpRequestType<Principal> {
  readonly kind: 'tool'

  /**
   * The tool name.
   */
  readonly name: string

  /**
   * The tool arguments. The endpoint validates them against the input schema of the tool before it calls the
   * controller.
   */
  readonly arguments: Arguments
}

/**
 * A `resources/read` request.
 */
export interface McpResourceRequest<Principal = SecurityPrincipal> extends McpRequestType<Principal> {
  readonly kind: 'resource'

  /**
   * The uri of the resource.
   */
  readonly uri: string

  /**
   * The URI template that matched the uri, or undefined for a resource with a fixed uri.
   */
  readonly uriTemplate?: string

  /**
   * The values of the template variables, for example `{ id: '42' }` for the template `people://{id}` and the uri
   * `people://42`. Empty for a resource with a fixed uri.
   */
  readonly uriParameters: Record<string, string>
}

/**
 * A `prompts/get` request.
 */
export interface McpPromptRequest<Principal = SecurityPrincipal> extends McpRequestType<Principal> {
  readonly kind: 'prompt'

  /**
   * The prompt name.
   */
  readonly name: string

  /**
   * The prompt arguments. The endpoint checks that the required arguments are present before it calls the controller.
   */
  readonly arguments: Record<string, string>
}

/**
 * An MCP request that the endpoint routes to a controller.
 */
export type McpRequest<Principal = SecurityPrincipal> =
  McpToolRequest<Record<string, unknown>, Principal> | McpResourceRequest<Principal> | McpPromptRequest<Principal>
