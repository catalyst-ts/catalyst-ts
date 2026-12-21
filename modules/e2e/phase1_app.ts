/**
 * Phase 1 exit criteria: the same application runs unchanged on AWS Lambda and on Cloudflare Workers.
 *
 * This module is the application: an HTTP controller, a command receiver and an event receiver. It imports no runtime
 * package and no platform API. It gets its ports (the order store and the command sender) as arguments, and each
 * runtime makes them from its own configuration: `phase1_lambda_test.ts` for Lambda in Node.js, and `worker/` for
 * Workers in workerd.
 */
import { createFilterChain } from '@catalyst-ts/filters'
import type { HttpApiRequest, HttpApiResponse, RawHttpHandler } from '@catalyst-ts/http-api'
import { createErrorFilter, createHttpDispatcher, createHttpHandler, HttpError } from '@catalyst-ts/http-controller'
import {
  type BasicMessage,
  type CommandMessage,
  InvalidMessageError,
  MessageResult,
  type MessageSender,
} from '@catalyst-ts/messages-api'
import { createMessageDispatcher, type MessageDispatcher } from '@catalyst-ts/messages-controller'
import { Controller, mappedRoutes, mapping } from '@catalyst-ts/stereotypes'
import { TraceContextAPI } from '@catalyst-ts/trace-context'

export interface Order {
  readonly id: string
  readonly item: string
  readonly quantity: number
  readonly status: 'accepted' | 'placed' | 'cancelled'
  /** The trace of the request that placed the order, as the command receiver saw it. */
  readonly traceId?: string
}

/** The port for the orders: a KV namespace on Workers, a map in the Lambda test. */
export interface OrderStore {
  get(id: string): Promise<Order | undefined>
  put(order: Order): Promise<void>
}

export type PlaceOrder = CommandMessage<{ command: 'PlaceOrder'; parameters: Order }>

/** An event from another system: EventBridge on Lambda, a queue on Workers. Both give this body. */
type OrderEvent = BasicMessage<{ source: string; eventType: string; details: { orderId: string } }>

export interface Ports {
  readonly orders: OrderStore
  readonly commands: MessageSender<PlaceOrder>
}

/** The channels: the queue names on both platforms. */
export const COMMANDS = 'order-commands'
export const EVENTS = 'order-events'

/** The largest quantity: a larger one is a business error, so the command goes to the dead letters. */
const MAX_QUANTITY = 100

type Request = HttpApiRequest

@Controller('orders', { path: 'v1' })
class OrderController {
  readonly #ports: Ports

  constructor(ports: Ports) {
    this.#ports = ports
  }

  @mapping('orders', { method: 'POST' })
  async place(request: Request) {
    const body = request.body as { item?: unknown; quantity?: unknown } | undefined
    if (typeof body?.item !== 'string' || typeof body.quantity !== 'number' || body.quantity < 1) {
      throw HttpError.unprocessable('An order needs an item and a positive quantity')
    }
    const order: Order = {
      id: `o-${crypto.randomUUID()}`,
      item: body.item,
      quantity: body.quantity,
      status: 'accepted',
    }
    await this.#ports.orders.put(order)
    await this.#ports.commands.sendMessage({
      body: { command: 'PlaceOrder', parameters: order },
      // The sender takes the trace context of the request from the event (no code here)
      attributes: { correlationId: request.correlationId },
    })
    return { statusCode: 202, headers: { Location: [`/v1/orders/${order.id}`] }, body: order }
  }

  @mapping('orders/{id}', { method: 'GET' })
  async get(request: Request) {
    const order = await this.#ports.orders.get(request.pathParameters.id ?? '')
    if (order === undefined) {
      throw HttpError.notFound(`No order '${request.pathParameters.id}'`)
    }
    return { statusCode: 200, headers: {}, body: order }
  }
}

export interface Application {
  readonly http: RawHttpHandler
  readonly receiver: MessageDispatcher<BasicMessage>
}

/** Makes the application from its ports. */
export function createApp(ports: Ports): Application {
  const controller = new OrderController(ports)
  const dispatcher = createHttpDispatcher().addRoutes(mappedRoutes(OrderController, () => controller))
  const chain = createFilterChain<Request, HttpApiResponse, unknown>()
    .use(createErrorFilter())
    .to(async (request) => await dispatcher.dispatch(request))

  const receiver = createMessageDispatcher<BasicMessage>()
    .route(COMMANDS, async (message) => {
      const { parameters } = (message as PlaceOrder).body
      if (parameters.quantity > MAX_QUANTITY) {
        throw new InvalidMessageError(`Quantity is more than ${MAX_QUANTITY}`, { code: 'QuantityTooLarge' })
      }
      const current = await ports.orders.get(parameters.id)
      if (current?.status === 'placed') {
        return MessageResult.skipped('already placed')
      }
      // The trace context of the sender is active in the receiver (no tracing library needed)
      const traceId = TraceContextAPI.active()?.traceId
      await ports.orders.put({ ...parameters, status: 'placed', ...(traceId === undefined ? {} : { traceId }) })
      return MessageResult.success()
    })
    .route(EVENTS, async (message) => {
      const { eventType, details } = (message as OrderEvent).body
      const order = await ports.orders.get(details.orderId)
      if (eventType !== 'OrderCancelled' || order === undefined) {
        return MessageResult.skipped(`nothing to do for ${eventType}`)
      }
      await ports.orders.put({ ...order, status: 'cancelled' })
      return MessageResult.success()
    })

  return { http: createHttpHandler({ chain, matchRoute: dispatcher.matchRoute }), receiver }
}
