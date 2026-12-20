import type { MessageAttributes } from '@catalyst-ts/messages-api'

/**
 * The body of a queue message that a {@link createWorkerQueueSender} sends. A Queues message has only a body, with no
 * attributes or headers, so the envelope carries the other fields of the message: the message id, the time it was
 * sent, the attributes (for example `correlationId` and `returnAddress` of a reply) and the `propagation` carrier of
 * the trace context.
 *
 * The `$catalyst` field marks the envelope and gives its version. The queue handler unwraps an envelope, and uses any
 * other body as it is. The principal is not in the envelope: any Worker with a binding to the queue can write one, so
 * the receiver gets the queue as the principal.
 */
export interface WorkerQueueEnvelope<Body = unknown> {
  readonly $catalyst: 1
  readonly messageId: string
  readonly sentAt: string
  readonly attributes?: MessageAttributes
  readonly propagation?: Readonly<Record<string, string>>
  readonly body: Body
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const hasValues = (value: unknown, types: readonly string[]): boolean =>
  isRecord(value) && Object.values(value).every((item) => types.includes(typeof item))

/**
 * Returns true when the body is marked as an envelope (it has a `$catalyst` field), whether it is valid or not.
 */
export function isMarkedEnvelope(body: unknown): body is Record<string, unknown> {
  return isRecord(body) && '$catalyst' in body
}

/**
 * Checks a body that is marked as an envelope.
 *
 * @throws when the version is not known or a field has the wrong type
 */
export function checkEnvelope(body: Record<string, unknown>): WorkerQueueEnvelope {
  if (body.$catalyst !== 1) {
    throw new Error(`Unknown envelope version: '${String(body.$catalyst)}'`)
  }
  if (typeof body.messageId !== 'string' || body.messageId.length === 0) {
    throw new Error('The envelope has no message id')
  }
  if (typeof body.sentAt !== 'string' || Number.isNaN(Date.parse(body.sentAt))) {
    throw new Error('The envelope has no valid sent time')
  }
  if (body.attributes !== undefined && !hasValues(body.attributes, ['string', 'number', 'boolean'])) {
    throw new Error('The attributes of the envelope must be strings, numbers or booleans')
  }
  if (body.propagation !== undefined && !hasValues(body.propagation, ['string'])) {
    throw new Error('The propagation fields of the envelope must be strings')
  }
  if (!('body' in body)) {
    throw new Error('The envelope has no body')
  }
  return body as unknown as WorkerQueueEnvelope
}
