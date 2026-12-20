import { sharedContextVariable } from '@catalyst-ts/async-context'
import { getLibraryLogger } from '@catalyst-ts/logger-api'

import type { AuditRecord } from './auditor.ts'
import type { AuditDetail } from './entry.ts'

const logger = getLibraryLogger('@catalyst-ts/audit')

const active = sharedContextVariable<AuditRecord>('@catalyst-ts/audit.record')

/**
 * Runs a function with the record as the active audit record, so code in the function can add details with
 * {@link addAuditDetail}. The audit filter calls it for each event.
 *
 * @param record - The open record
 * @param fn - The function
 * @returns The result of the function
 */
export function runWithAuditRecord<R>(record: AuditRecord, fn: () => R): R {
  return active.run(record, fn)
}

/**
 * Returns the active audit record, or undefined outside an audited event.
 */
export function activeAuditRecord(): AuditRecord | undefined {
  return active.get()
}

/**
 * Adds a detail to the active audit record, from anywhere in the handler, for example the ids of the changed records.
 * The audit filter starts and ends the record. Use it for facts that belong in the audit record and not in the logs.
 *
 * @example
 * ```typescript
 * await orders.cancel(ids)
 * addAuditDetail({ cancelled: ids })
 * ```
 *
 * @param detail - The facts
 * @returns False when there is no active record, or when the record has ended (for example in work that continues
 *   after the event): then the detail is not added, and a warning goes to the log
 */
export function addAuditDetail(detail: AuditDetail): boolean {
  const record = active.get()
  if (record === undefined) {
    logger.warn('No active audit record: the audit detail is not added')
    return false
  }
  try {
    record.detail(detail)
    return true
  } catch (error: unknown) {
    logger.warn('The audit detail is not added', { error })
    return false
  }
}
