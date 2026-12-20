import { activeEventScope } from '@catalyst-ts/async-context'
import { getLibraryLogger } from '@catalyst-ts/logger-api'
import { TraceContextAPI } from '@catalyst-ts/trace-context'

import type { AuditDetail, AuditEnd, AuditEntry, AuditResource, AuditStart, TimedAuditDetail } from './entry.ts'

const logger = getLibraryLogger('@catalyst-ts/audit')

/**
 * Stores audit records, for example in a log stream, a queue or a database.
 */
export interface AuditSink {
  write(entries: readonly AuditEntry[]): Promise<void>
}

/**
 * One audit record that is open: add details while the operation runs, then end it once.
 */
export interface AuditRecord {
  detail(detail: AuditDetail): void
  end(end: AuditEnd): void
}

/**
 * Makes audit records. Each `start()` gives its own record, so concurrent operations do not mix their details.
 */
export interface Auditor {
  /** Opens a record for an operation. */
  start(start: AuditStart): AuditRecord
  /** Adds a complete record, for example for an operation without a request. */
  append(entry: Omit<AuditEntry, 'trigger' | 'resource'>): void
  /** Writes the ended records to the sink. Records that are still open stay open. */
  flush(): Promise<void>
}

/**
 * Options for {@link BufferedAuditor}.
 */
export interface BufferedAuditorOptions {
  /** Where the records go. */
  readonly sink: AuditSink
  /** What starts the operations of this service, for example `http` or `queue`. */
  readonly trigger: string
  /** The attributes that name the service. */
  readonly resource?: AuditResource
  /** Gives the current time. The default is `new Date()`. */
  readonly now?: () => Date
  /**
   * The largest number of ended records in the buffer. When it is full, `end()` starts a flush. The default is 100.
   */
  readonly maxBuffer?: number
}

/**
 * An {@link Auditor} that keeps the ended records in memory, from {@link createBufferedAuditor}.
 */
export interface BufferedAuditor extends Auditor {
  /** The number of ended records that are not written yet. */
  readonly size: number
}

/**
 * Returns an {@link Auditor} that keeps the ended records in memory and writes them to the sink in one call on
 * `flush()`. In a function, flush at the end of each invocation (the audit filter does this); in a server, flush when
 * the buffer is full and at shutdown.
 *
 * When a flush fails, the records stay in the buffer for the next flush, and the error is thrown.
 *
 * @param options - The sink, the trigger and the buffer size
 * @returns The auditor
 * @throws {Error} If the buffer size is not valid
 */
export function createBufferedAuditor(options: BufferedAuditorOptions): BufferedAuditor {
  return new Buffered(options)
}

class Buffered implements BufferedAuditor {
  readonly #options: BufferedAuditorOptions
  readonly #now: () => Date
  readonly #maxBuffer: number
  #entries: AuditEntry[] = []
  #flushing: Promise<void> | undefined

  constructor(options: BufferedAuditorOptions) {
    const maxBuffer = options.maxBuffer ?? 100
    if (!Number.isSafeInteger(maxBuffer) || maxBuffer < 1) {
      throw new Error(`Invalid audit buffer size: '${maxBuffer}'`)
    }
    this.#options = options
    this.#now = options.now ?? (() => new Date())
    this.#maxBuffer = maxBuffer
  }

  /** The number of ended records that are not written yet. */
  get size(): number {
    return this.#entries.length
  }

  start(given: AuditStart): AuditRecord {
    const begin = this.#time()
    const active = given.traceId === undefined ? TraceContextAPI.active() : undefined
    const correlationId = given.correlationId ?? activeEventScope()?.correlationId
    const start: AuditStart = {
      ...given,
      ...(active === undefined ? {} : { traceId: active.traceId, spanId: active.spanId }),
      ...(correlationId === undefined ? {} : { correlationId }),
    }
    const details: TimedAuditDetail[] = []
    let ended = false
    return {
      detail: (detail: AuditDetail): void => {
        if (ended) {
          throw new Error(`Audit record '${start.requestId}' has ended`)
        }
        details.push(Object.freeze({ ...detail, timestamp: this.#time() }))
      },
      end: (end: AuditEnd): void => {
        if (ended) {
          throw new Error(`Audit record '${start.requestId}' has ended`)
        }
        ended = true
        this.#push({ ...start, ...end, start: begin, end: this.#time(), details })
      },
    }
  }

  append(entry: Omit<AuditEntry, 'trigger' | 'resource'>): void {
    this.#push(entry)
  }

  async flush(): Promise<void> {
    // One flush at a time, so a record is not written twice
    while (this.#flushing !== undefined) {
      await this.#flushing
    }
    if (this.#entries.length === 0) {
      return
    }
    const entries = this.#entries
    this.#entries = []
    this.#flushing = (async () => {
      try {
        await this.#options.sink.write(entries)
      } catch (error: unknown) {
        this.#entries = [...entries, ...this.#entries]
        throw error
      } finally {
        this.#flushing = undefined
      }
    })()
    await this.#flushing
  }

  #push(entry: Omit<AuditEntry, 'trigger' | 'resource'>): void {
    this.#entries.push(
      Object.freeze({ ...entry, trigger: this.#options.trigger, resource: this.#options.resource ?? {} }),
    )
    if (this.#entries.length >= this.#maxBuffer && this.#flushing === undefined) {
      this.flush().catch((error: unknown) => {
        logger.error('Failed to write audit records', { error, count: this.#entries.length })
      })
    }
  }

  #time(): string {
    return this.#now().toISOString()
  }
}

/**
 * An {@link AuditSink} that keeps the records in memory, from {@link createInMemoryAuditSink}.
 */
export interface InMemoryAuditSink extends AuditSink {
  /** The records that were written, in order. */
  readonly entries: AuditEntry[]
}

/**
 * Returns an {@link AuditSink} that keeps the records in memory, for tests.
 */
export function createInMemoryAuditSink(): InMemoryAuditSink {
  const entries: AuditEntry[] = []
  return {
    entries,
    async write(written: readonly AuditEntry[]): Promise<void> {
      entries.push(...written)
    },
  }
}

/**
 * An {@link AuditSink} that writes each record as one JSON line, for example to standard output where a log
 * collector sends it to the audit store.
 */
export function createJsonLineAuditSink(write: (line: string) => void | Promise<void>): AuditSink {
  return {
    async write(entries: readonly AuditEntry[]): Promise<void> {
      for (const entry of entries) {
        await write(JSON.stringify({ audit: entry }))
      }
    },
  }
}
