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
   * Indicates the message was successfully processed.
   */
  Success: 'Success',

  /**
   * Indicates the message was skipped (usually because it has already been received).
   */
  Skipped: 'Skipped',

  /**
   * Indicates a system failure or technical issue in the receiver's system.
   */
  Fault: 'Fault',

  /**
   * Indicates an error due to incorrect message format, business rule violation, or invalid data.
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
}

/**
 * Convert thrown object to a messageResult.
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

  return {
    status: ProcessingStatus.Fault,
    details: { code, message },
  }
}

export const MessageResult = { fromError }
