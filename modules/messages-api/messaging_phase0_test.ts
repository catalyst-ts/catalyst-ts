import type { SecurityPrincipal } from '@catalyst-ts/security-principal'
import { describe, expect, it } from 'vitest'

import type { BasicMessage } from './basic_message.ts'
import { processBatch } from './batch.ts'
import { createMessageDispatcher } from './dispatcher.ts'
import type { EventMessage } from './event_message.ts'
import type { ExceptionMessage } from './exception.ts'
import type { MessageReceiver } from './message_receiver.ts'
import { InvalidMessageError, MessageDisposition, MessageResult, ProcessingStatus } from './message_result.ts'
import { checkSenderOptions, type MessageSender, type MessageSenderInput } from './message_sender.ts'
import { NotifyReceiver } from './notify_receiver.ts'
import { createInMemoryTopic } from './publisher.ts'
import { RemoteQueryReceiver } from './remote_query_receiver.ts'
import type { RPCMessage, RPCResultMessage } from './rpc_pattern.ts'
import { RPCReceiver } from './rpc_receiver.ts'

const principal: SecurityPrincipal = {
  subject: { id: 'component:default/test', type: 'System' },
  authentication: { id: 'test', login: 'test', method: 'IAM' },
}

function message<Body>(
  body: Body,
  attributes?: Record<string, string>,
  id: string = crypto.randomUUID(),
): BasicMessage<Body> {
  return { messageId: id, channel: 'orders', principal, sentAt: new Date().toISOString(), body, attributes }
}

type Sent = MessageSenderInput<BasicMessage<unknown, unknown>>[]

function recordingSender(sent: Sent, fail = false): MessageSender<any> {
  return {
    sendMessage: async (input: any) => {
      if (fail) throw new Error('send failed')
      sent.push(input)
      return {
        messageId: 'reply',
        channel: 'replies',
        principal,
        sentAt: '',
        attributes: undefined,
        traceContext: undefined,
        propagation: undefined,
      }
    },
    sendMessageBatch: async () => ({ results: [] }),
  }
}

describe('MessageResult semantics', () => {
  it('classifies thrown values', () => {
    expect(MessageResult.fromError(new InvalidMessageError('bad quantity', { code: 'InvalidQuantity' }))).toEqual({
      status: ProcessingStatus.Error,
      details: { code: 'InvalidQuantity', message: 'bad quantity' },
    })
    expect(MessageResult.fromError({ exceptionType: 'Error', message: 'invalid' }).status).toBe('Error')
    expect(MessageResult.fromError(new Error('timeout')).status).toBe('Fault')
  })

  it('maps each status to a disposition', () => {
    expect(MessageResult.dispositionOf(MessageResult.success())).toBe(MessageDisposition.Acknowledge)
    expect(MessageResult.dispositionOf(MessageResult.skipped('duplicate'))).toBe(MessageDisposition.Acknowledge)
    expect(MessageResult.dispositionOf(MessageResult.fault({ message: 'x' }))).toBe(MessageDisposition.Retry)
    expect(MessageResult.dispositionOf(MessageResult.error({ message: 'x' }))).toBe(MessageDisposition.DeadLetter)
    expect(MessageResult.skipped('duplicate')).toEqual({ status: 'Skipped', details: { message: 'duplicate' } })
  })
})

describe('request-reply receivers', () => {
  const rpc = (attributes?: Record<string, string>) =>
    message({ procedure: 'add', parameters: { a: 1, b: 2 } }, attributes) as unknown as RPCMessage

  it('sends the reply with the correlation id of the request', async () => {
    const sent: Sent = []
    const receiver = RPCReceiver.toMessageReceiver(
      {
        onProcedure: async (request) => ({
          body: { result: (request.body.parameters.a as number) + (request.body.parameters.b as number) },
          attributes: { schemaVersion: '1' },
        }),
      },
      recordingSender(sent),
    )
    const result = await receiver.onMessage(rpc({ correlationId: 'c-1', returnAddress: 'replies' }))

    expect(result).toEqual({ status: 'Success' })
    expect(sent).toEqual([{ body: { result: 3 }, attributes: { schemaVersion: '1', correlationId: 'c-1' } }])
  })

  it('uses the message id when the request has no correlation id', async () => {
    const sent: Sent = []
    const receiver = NotifyReceiver.toMessageReceiver(
      { onNotify: async () => ({ body: {} as any }) },
      recordingSender(sent),
    )
    const request = message({}, undefined, 'm-1') as any
    await receiver.onMessage(request)
    expect(sent[0].attributes).toEqual({ correlationId: 'm-1' })
  })

  it('sends an exception with the exception type: Error for an invalid request, Fault for a failure', async () => {
    const sent: Sent = []
    const failing = (error: unknown) =>
      RemoteQueryReceiver.toMessageReceiver(
        {
          onQuery: async () => {
            throw error
          },
        },
        recordingSender(sent),
      )

    expect((await failing(new InvalidMessageError('bad')).onMessage(rpc({ correlationId: 'c-2' }) as any)).status).toBe(
      'Error',
    )
    expect((await failing(new Error('down')).onMessage(rpc({ correlationId: 'c-3' }) as any)).status).toBe('Fault')
    expect(sent).toEqual([
      {
        body: { code: 'RemoteQueryReceiverError', message: 'An error occurred while processing the remote query' },
        attributes: { correlationId: 'c-2', exceptionType: 'Error' },
      },
      {
        body: { code: 'RemoteQueryReceiverError', message: 'An error occurred while processing the remote query' },
        attributes: { correlationId: 'c-3', exceptionType: 'Fault' },
      },
    ])
  })

  it('sends to the return address of the request', async () => {
    const sentTo: string[] = []
    const replySender = (returnAddress: string): MessageSender<RPCResultMessage | ExceptionMessage> => {
      sentTo.push(returnAddress)
      return recordingSender([])
    }
    const receiver = RPCReceiver.toMessageReceiver({ onProcedure: async () => ({ body: { result: 1 } }) }, replySender)

    expect((await receiver.onMessage(rpc({ correlationId: 'c', returnAddress: 'reply-queue-7' }))).status).toBe(
      'Success',
    )
    expect(sentTo).toEqual(['reply-queue-7'])

    const missing = await receiver.onMessage(rpc({ correlationId: 'c' }))
    expect(missing).toEqual({
      status: 'Error',
      details: { code: 'MissingReturnAddress', message: 'The request has no return address' },
    })
  })

  it('gives a Fault when the reply cannot be sent', async () => {
    const receiver = RPCReceiver.toMessageReceiver(
      { onProcedure: async () => ({ body: { result: 1 } }) },
      recordingSender([], true),
    )
    expect(await receiver.onMessage(rpc({ correlationId: 'c' }))).toEqual({
      status: 'Fault',
      details: { code: undefined, message: 'send failed' },
    })
  })
})

describe('processBatch', () => {
  const receiver: MessageReceiver<BasicMessage<string>> = {
    onMessage: async (m) => {
      switch (m.body) {
        case 'fault':
          throw new Error('timeout')
        case 'invalid':
          throw new InvalidMessageError('bad data')
        case 'duplicate':
          return MessageResult.skipped()
        default:
          return MessageResult.success()
      }
    },
  }
  const batch = ['ok', 'fault', 'invalid', 'duplicate', 'ok'].map((body, i) => message(body, undefined, `m${i}`))

  it('reports a partial batch failure', async () => {
    const result = await processBatch(batch, receiver, { concurrency: 3 })
    expect(result.items.map((item) => item.disposition)).toEqual([
      'Acknowledge',
      'Retry',
      'DeadLetter',
      'Acknowledge',
      'Acknowledge',
    ])
    expect(result.retryMessageIds).toEqual(['m1'])
    expect(result.deadLetters.map((item) => item.message.messageId)).toEqual(['m2'])
  })

  it('in an ordered batch, retries the messages after the first fault without processing them', async () => {
    const seen: string[] = []
    const result = await processBatch(
      batch,
      {
        onMessage: async (m) => {
          seen.push(m.messageId)
          return await receiver.onMessage(m)
        },
      },
      { ordered: true },
    )
    expect(seen).toEqual(['m0', 'm1'])
    expect(result.retryMessageIds).toEqual(['m1', 'm2', 'm3', 'm4'])
    expect(result.items[2].result.details?.code).toBe('NotProcessed')
  })

  it('sends dead letters to the handler, and retries them when the handler fails', async () => {
    const handled: string[] = []
    const ok = await processBatch(batch, receiver, {
      onDeadLetter: async (item) => void handled.push(item.message.messageId),
    })
    expect(handled).toEqual(['m2'])
    expect(ok.deadLetters).toHaveLength(1)

    const failed = await processBatch(batch, receiver, {
      onDeadLetter: async () => {
        throw new Error('dlq down')
      },
    })
    expect(failed.retryMessageIds).toEqual(['m1', 'm2'])
    expect(failed.deadLetters).toEqual([])
  })

  it('rejects an invalid concurrency', async () => {
    await expect(processBatch(batch, receiver, { concurrency: 0 })).rejects.toThrow("Invalid concurrency: '0'")
  })
})

describe('createMessageDispatcher', () => {
  it('routes by channel, resolves unknown routes, and gives an Error for a message with no receiver', async () => {
    const seen: string[] = []
    const record = (name: string): MessageReceiver<BasicMessage> => ({
      onMessage: async () => {
        seen.push(name)
        return MessageResult.success()
      },
    })
    const dispatcher = createMessageDispatcher<BasicMessage>({
      resolve: async (route) => (route === 'late' ? record('late') : undefined),
    })
      .route('orders', record('orders'))
      .route('payments', record('payments'))

    expect(dispatcher.routes()).toEqual(['orders', 'payments'])
    await dispatcher.onMessage({ ...message({}), channel: 'payments' })
    await dispatcher.onMessage({ ...message({}), channel: 'late' })
    expect(await dispatcher.onMessage({ ...message({}), channel: 'unknown' })).toEqual({
      status: 'Error',
      details: { code: 'NoReceiver', message: "No receiver for route: 'unknown'" },
    })
    expect(seen).toEqual(['payments', 'late'])
    expect(() => dispatcher.route('orders', record('again'))).toThrow("Route already has a receiver: 'orders'")
  })

  it('routes by a custom route', async () => {
    const dispatcher = createMessageDispatcher<BasicMessage<{ type: string }>>({ route: (m) => m.body.type }).route(
      'created',
      { onMessage: async () => MessageResult.skipped('seen') },
    )
    expect((await dispatcher.onMessage(message({ type: 'created' }))).status).toBe('Skipped')
  })
})

describe('createInMemoryTopic', () => {
  it('delivers each event to every subscriber, and keeps the results', async () => {
    const topic = createInMemoryTopic<EventMessage>('order-events', principal)
    const a: string[] = []
    const b: string[] = []
    topic.subscribe({
      onMessage: async (e) => {
        a.push(e.body.eventType)
        return MessageResult.success()
      },
    })
    const unsubscribe = topic.subscribe({
      onMessage: async (e) => {
        b.push(e.body.eventType)
        throw new Error('subscriber down')
      },
    })

    const sent = await topic.publish({ body: { source: 'orders', eventType: 'OrderCreated', details: {} } })
    expect(sent.channel).toBe('order-events')
    unsubscribe()
    await topic.publishBatch([{ body: { source: 'orders', eventType: 'OrderPaid', details: {} } }])

    expect(a).toEqual(['OrderCreated', 'OrderPaid'])
    expect(b).toEqual(['OrderCreated'])
    expect(topic.deliveries.map((d) => [d.subscriber, d.result.status])).toEqual([
      [0, 'Success'],
      [1, 'Fault'],
      [0, 'Success'],
    ])
  })
})

describe('checkSenderOptions', () => {
  it('accepts valid options and rejects invalid ones', () => {
    expect(() =>
      checkSenderOptions({ delaySeconds: 900, groupId: 'g', deduplicationId: 'd', custom: true }),
    ).not.toThrow()
    expect(() => checkSenderOptions(undefined)).not.toThrow()
    expect(() => checkSenderOptions({ delaySeconds: 901 })).toThrow("Invalid delay: '901' (allowed: 0 to 900 seconds)")
    expect(() => checkSenderOptions({ delaySeconds: 1.5 })).toThrow("Invalid delay: '1.5'")
    expect(() => checkSenderOptions({ groupId: '' })).toThrow("Invalid groupId: '' (1 to 128 characters)")
  })
})
