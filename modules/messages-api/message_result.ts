import type { ExceptionDetails } from './exception.ts'

/**
 * Indicates the processing status of a message.
 */
export type ProcessingStatus = 'Success' | 'Skipped' | 'Fault' | 'Error'

/**
 * Indicates the processing status of a message.
 */
export const ProcessingStatus = {
  /**
   * Indicates the message was successfully processed. The channel acknowledges (removes) the message.
   */
  Success: 'Success',

  /**
   * Indicates the message was skipped on purpose (usually because it has already been received). The channel
   * acknowledges (removes) the message.
   */
  Skipped: 'Skipped',

  /**
   * Indicates a system failure or technical issue in the receiver's system. The message itself can be correct, so
   * the channel delivers it again later (retry). After the last attempt, it goes to the dead letter channel.
   */
  Fault: 'Fault',

  /**
   * Indicates an error due to incorrect message format, business rule violation, or invalid data. Another attempt
   * gives the same error, so the channel does not retry: the message goes to the dead letter (invalid message)
   * channel at once.
   */
  Error: 'Error',
} as const satisfies Record<string, ProcessingStatus>

/**
 * A result of a message being processed by the receiver.
 */
export interface MessageResult {
  /**
   * The processing status of the message
   */
  readonly status: ProcessingStatus

  /**
   * Additional details about the message processing, such as error codes, messages, etc.
   */
  readonly details?: ExceptionDetails

  /**
   * For a Fault: the number of seconds to wait before the next attempt, for example from the `Retry-After` header of
   * a service that answered 429. It is a hint: a runtime that can delay a single message uses it (Cloudflare Queues),
   * and another runtime retries at its usual time (SQS retries when the visibility timeout ends).
   */
  readonly retryAfter?: number
}

/**
 * What the channel does with a message after a result. See {@link ProcessingStatus}.
 */
export type MessageDisposition = 'Acknowledge' | 'Retry' | 'DeadLetter'

/**
 * What the channel does with a message after a result. See {@link ProcessingStatus}.
 */
export const MessageDisposition = {
  /** Remove the message: it was processed or skipped. */
  Acknowledge: 'Acknowledge',
  /** Deliver the message again later. */
  Retry: 'Retry',
  /** Move the message to the dead letter (invalid message) channel. */
  DeadLetter: 'DeadLetter',
} as const satisfies Record<string, MessageDisposition>

/**
 * An error for a message that cannot be processed because of the message itself: a wrong format, a business rule or
 * invalid data. A receiver throws it to get an Error result, so the message is not retried. Any thrown value with
 * `exceptionType: 'Error'` has the same effect. Other thrown values give a Fault result.
 *
 * @example
 * ```typescript
 * if (order.quantity <= 0) {
 *   throw new InvalidMessageError('Quantity must be positive', { code: 'InvalidQuantity' })
 * }
 * ```
 */
export class InvalidMessageError extends Error {
  override readonly name = 'InvalidMessageError'
  readonly exceptionType = 'Error' as const
  readonly code?: string

  constructor(message: string, options: ErrorOptions & { readonly code?: string } = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause })
    this.code = options.code
  }
}

/** A valid `retryAfter`: a finite number of seconds that is not negative. */
function retryAfterOf(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined
}

/**
 * Convert a thrown value to a message result. A value with `exceptionType: 'Error'` (for example an
 * {@link InvalidMessageError}) gives an Error result; any other value gives a Fault result. A Fault takes the
 * `retryAfter` (seconds) of the thrown value, see {@link MessageResult.retryAfter}.
 *
 * @param error
 * @returns
 */
function fromError(error: unknown): MessageResult {
  if (error === null || error === undefined) {
    return {
      status: ProcessingStatus.Fault,
      details: { message: 'Unknown exception' },
    }
  }

  const _error = error as Record<string, unknown>
  let code: string | undefined

  if (typeof _error === 'object') {
    if ('code' in _error) {
      code = _error.code as string
    } else if ('errorCode' in _error) {
      code = _error.errorCode as string
    }
  }

  let message: string
  if (typeof _error === 'object') {
    if ('message' in _error) {
      message = _error.message as string
    } else if ('name' in _error) {
      message = _error.name as string
    } else {
      message = 'Unknown exception'
    }
  } else {
    message = 'Unknown exception'
  }

  if (_error.exceptionType === 'Error') {
    return { status: ProcessingStatus.Error, details: { code, message } }
  }
  const retryAfter = typeof _error === 'object' ? retryAfterOf(_error.retryAfter) : undefined
  return {
    status: ProcessingStatus.Fault,
    details: { code, message },
    ...(retryAfter === undefined ? {} : { retryAfter }),
  }
}

/**
 * Returns what the channel does with the message after the result.
 */
function dispositionOf(result: MessageResult): MessageDisposition {
  switch (result.status) {
    case ProcessingStatus.Success:
    case ProcessingStatus.Skipped:
      return MessageDisposition.Acknowledge
    case ProcessingStatus.Error:
      return MessageDisposition.DeadLetter
    default:
      return MessageDisposition.Retry
  }
}

const SUCCESS: MessageResult = Object.freeze({ status: ProcessingStatus.Success })

export const MessageResult = {
  fromError,
  dispositionOf,
  /** A Success result. */
  success: (): MessageResult => SUCCESS,
  /** A Skipped result, with an optional reason. */
  skipped: (message?: string): MessageResult =>
    message === undefined
      ? { status: ProcessingStatus.Skipped }
      : { status: ProcessingStatus.Skipped, details: { message } },
  /**
   * A Fault result: the message is retried, after `retryAfter` seconds when the runtime can delay a message (see
   * {@link MessageResult.retryAfter}).
   */
  fault: (details: ExceptionDetails, options: { readonly retryAfter?: number } = {}): MessageResult => {
    const retryAfter = retryAfterOf(options.retryAfter)
    return retryAfter === undefined
      ? { status: ProcessingStatus.Fault, details }
      : { status: ProcessingStatus.Fault, details, retryAfter }
  },
  /** An Error result: the message goes to the dead letter channel. */
  error: (details: ExceptionDetails): MessageResult => ({ status: ProcessingStatus.Error, details }),
}
