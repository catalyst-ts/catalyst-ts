/**
 * Phase 1 exit criteria, the Lambda half: the application of `phase1_app.ts` runs unchanged through the
 * `runtime-lambda` handlers in Node.js, with API Gateway (REST API v1 and HTTP API v2), ALB, SQS and EventBridge
 * events. The Workers half is in `worker/`.
 */
import type {
  MessageSender,
  MessageSenderBatchOutput,
  MessageSenderInput,
  MessageSenderSuccessOutput,
} from '@catalyst-ts/messages-api'
import { addTraceContextToMessage } from '@catalyst-ts/messages-api'
import {
  createLambdaEventBridgeHandler,
  createLambdaHandler,
  createLambdaHttpHandler,
  createLambdaSqsHandler,
} from '@catalyst-ts/runtime-lambda'
import {
  albEvent,
  apiGatewayV1Event,
  apiGatewayV2Event,
  eventBridgeEvent,
  sqsEvent,
} from '@catalyst-ts/runtime-lambda/testing'
import { traceContextToHeaders } from '@catalyst-ts/trace-context'
import { describe, expect, it } from 'vitest'
import { COMMANDS, createApp, EVENTS, type Order, type OrderStore, type PlaceOrder } from './phase1_app.ts'

const TRACEPARENT = '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01'

/** A sender that keeps the messages, as a queue would. A real SQS sender writes the same message attributes. */
class RecordingSender implements MessageSender<PlaceOrder> {
  readonly sent: MessageSenderSuccessOutput<PlaceOrder>[] = []
  readonly bodies: PlaceOrder['body'][] = []

  async sendMessage(input: MessageSenderInput<PlaceOrder>): Promise<MessageSenderSuccessOutput<PlaceOrder>> {
    const traced = addTraceContextToMessage(input)
    const propagation =
      traced.propagation ?? (traced.traceContext === undefined ? undefined : traceContextToHeaders(traced.traceContext))
    const output: MessageSenderSuccessOutput<PlaceOrder> = {
      messageId: crypto.randomUUID(),
      channel: COMMANDS,
      principal: {
        subject: { id: 'orders', type: 'System' },
        authentication: { id: 'orders', login: 'orders', method: 'IAM' },
      },
      sentAt: new Date().toISOString(),
      ...(traced.attributes === undefined ? {} : { attributes: traced.attributes }),
      ...(propagation === undefined ? {} : { propagation }),
    }
    this.sent.push(output)
    this.bodies.push(traced.body)
    return output
  }

  async sendMessageBatch(inputs: MessageSenderInput<PlaceOrder>[]): Promise<MessageSenderBatchOutput<PlaceOrder>> {
    return { results: await Promise.all(inputs.map((input) => this.sendMessage(input))) }
  }

  /** The sent messages as an SQS event: the attributes and the trace fields are SQS message attributes. */
  toSqsEvent() {
    return sqsEvent(
      COMMANDS,
      this.sent.map((output, i) => ({
        messageId: output.messageId,
        body: this.bodies[i],
        attributes: Object.fromEntries(
          Object.entries({ ...output.attributes, ...output.propagation }).map(([name, value]) => [name, String(value)]),
        ),
      })),
    )
  }
}

function lambda() {
  const store = new Map<string, Order>()
  const orders: OrderStore = {
    get: async (id) => store.get(id),
    put: async (order) => void store.set(order.id, order),
  }
  const commands = new RecordingSender()
  const app = createApp({ orders, commands })
  const handler = createLambdaHandler({
    http: createLambdaHttpHandler(app.http),
    sqs: createLambdaSqsHandler(app.receiver),
    eventBridge: createLambdaEventBridgeHandler(app.receiver, { channel: EVENTS }),
  })
  const context = { awsRequestId: 'aws-1', functionName: 'orders' } as Parameters<typeof handler>[1]
  return { store, commands, invoke: (event: unknown) => handler(event, context) }
}

const order = JSON.stringify({ item: 'book', quantity: 2 })
const json = { 'Content-Type': 'application/json' }

describe('Phase 1 on Lambda', () => {
  it('serves the controller through API Gateway v1, API Gateway v2 and ALB', async () => {
    const { invoke } = lambda()

    const v1 = (await invoke(
      apiGatewayV1Event({ method: 'POST', path: '/v1/orders', headers: json, body: order }),
    )) as {
      statusCode: number
      body: string
    }
    expect(v1.statusCode).toBe(202)
    const { id } = JSON.parse(v1.body) as Order

    const v2 = (await invoke(apiGatewayV2Event({ path: `/v1/orders/${id}` }))) as { statusCode: number; body: string }
    expect(v2.statusCode).toBe(200)
    expect(JSON.parse(v2.body)).toMatchObject({ id, item: 'book', status: 'accepted' })

    const alb = (await invoke(albEvent({ path: '/v1/orders/o-none' }))) as { statusCode: number; body: string }
    expect(alb.statusCode).toBe(404)
    expect(JSON.parse(alb.body)).toMatchObject({ status: 404, detail: "No order 'o-none'" })

    // A body that the load balancer sends in base64 comes as bytes
    const binary = (await invoke(
      albEvent({ method: 'POST', path: '/v1/orders', headers: json, body: new TextEncoder().encode(order) }),
    )) as { statusCode: number }
    expect(binary.statusCode).toBe(202)

    const invalid = (await invoke(
      apiGatewayV2Event({ method: 'POST', path: '/v1/orders', headers: json, body: '{"item":"book"}' }),
    )) as { statusCode: number }
    expect(invalid.statusCode).toBe(422)
  })

  it('places the order from the SQS command, with the correlation id and the trace of the request', async () => {
    const { invoke, commands, store } = lambda()
    await invoke(
      apiGatewayV1Event({
        method: 'POST',
        path: '/v1/orders',
        headers: { ...json, traceparent: TRACEPARENT, 'X-Correlation-Id': 'c-1' },
        body: order,
      }),
    )
    expect(commands.sent[0]?.attributes).toEqual({ correlationId: 'c-1' })

    const response = await invoke(commands.toSqsEvent())

    expect(response).toEqual({ batchItemFailures: [] })
    const [placed] = [...store.values()]
    expect(placed).toMatchObject({ status: 'placed', traceId: '4bf92f3577b34da6a3ce929d0e0e4736' })
  })

  it('retries a command with a business error, so the redrive policy moves it to the dead letter queue', async () => {
    const { invoke, commands } = lambda()
    await invoke(
      apiGatewayV2Event({ method: 'POST', path: '/v1/orders', headers: json, body: '{"item":"book","quantity":101}' }),
    )
    const event = commands.toSqsEvent()

    expect(await invoke(event)).toEqual({ batchItemFailures: [{ itemIdentifier: event.Records[0]?.messageId }] })
  })

  it('cancels the order from an EventBridge event', async () => {
    const { invoke, store } = lambda()
    const created = (await invoke(
      apiGatewayV2Event({ method: 'POST', path: '/v1/orders', headers: json, body: order }),
    )) as { body: string }
    const { id } = JSON.parse(created.body) as Order

    await invoke(eventBridgeEvent('payments', 'OrderCancelled', { orderId: id }))

    expect(store.get(id)?.status).toBe('cancelled')
  })
})
