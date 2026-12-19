import type { AuditDetail } from './entry.ts'

/**
 * Options for {@link AuditableError}.
 */
export interface AuditableErrorOptions extends ErrorOptions {
  /** Facts for the audit record only. A logger that writes the error does not write them. */
  readonly auditDetail?: AuditDetail
  /** A stable code for the error, for example `PaymentDeclined`. */
  readonly code?: string
}

/**
 * An error with two messages: the error message, which goes to the logs, and an audit detail, which goes only to
 * the audit record. The audit detail is in a private field, so `JSON.stringify`, a logger, or a log of the error's
 * fields cannot write it by accident. The audit filter reads it with `getAuditDetail()`.
 *
 * Use it when the audit record needs facts that must not be in the logs, for example the account that a refused
 * transfer was for.
 *
 * @example
 * ```typescript
 * throw new AuditableError('Transfer refused: limit exceeded', {
 *   code: 'LimitExceeded',
 *   auditDetail: { account: transfer.account, amount: transfer.amount, limit },
 * })
 * ```
 */
export class AuditableError extends Error {
  readonly code?: string
  readonly #auditDetail?: AuditDetail

  constructor(message: string, options: AuditableErrorOptions = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause })
    this.name = new.target.name
    this.code = options.code
    this.#auditDetail = options.auditDetail === undefined ? undefined : Object.freeze({ ...options.auditDetail })
  }

  /** Returns the audit detail. */
  getAuditDetail(): AuditDetail | undefined {
    return this.#auditDetail
  }
}

/**
 * Returns the audit detail of a value that has `getAuditDetail()`, for example an {@link AuditableError} or an HTTP
 * response, or undefined.
 */
export function auditDetailOf(value: unknown): AuditDetail | undefined {
  const getter = (value as { getAuditDetail?: unknown } | null | undefined)?.getAuditDetail
  if (typeof getter !== 'function') {
    return undefined
  }
  const detail: unknown = getter.call(value)
  return typeof detail === 'object' && detail !== null ? (detail as AuditDetail) : undefined
}
