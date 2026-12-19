import { type McpClientCapabilities, McpErrorCode } from './protocol.ts'

export interface McpErrorParams {
  /**
   * The JSON-RPC error code, see `McpErrorCode`.
   */
  readonly code: number

  /**
   * The message for the client. Do not put sensitive data in it.
   */
  readonly message: string

  /**
   * More data for the client.
   */
  readonly data?: unknown

  /**
   * The HTTP status code, for HTTP transports. The default is 200.
   */
  readonly statusCode?: number

  readonly cause?: unknown
}

/**
 * A protocol error, which the endpoint returns as a JSON-RPC error response.
 *
 * When the model can correct the error (invalid input, a failed business rule), a tool should return
 * `McpToolResult.error(...)` instead: the client shows that result to the model.
 */
export class McpError extends Error {
  readonly code: number
  readonly data?: unknown
  readonly statusCode: number

  constructor(params: McpErrorParams) {
    super(params.message, params.cause === undefined ? undefined : { cause: params.cause })
    this.name = 'McpError'
    this.code = params.code
    this.data = params.data
    this.statusCode = params.statusCode ?? 200
  }

  static invalidParams(message: string, data?: unknown): McpError {
    return new McpError({ code: McpErrorCode.InvalidParams, message, data })
  }

  static internalError(message = 'Internal error', data?: unknown): McpError {
    return new McpError({ code: McpErrorCode.InternalError, message, data })
  }

  static methodNotFound(method: string): McpError {
    return new McpError({
      code: McpErrorCode.MethodNotFound,
      message: `Method not found: '${method}'`,
      statusCode: 404,
    })
  }

  /**
   * Throw this when a request needs a capability (for example elicitation) that the client did not declare in the
   * request.
   */
  static missingClientCapability(requiredCapabilities: McpClientCapabilities): McpError {
    return new McpError({
      code: McpErrorCode.MissingRequiredClientCapability,
      message: 'Missing required client capability',
      data: { requiredCapabilities },
      statusCode: 400,
    })
  }
}
