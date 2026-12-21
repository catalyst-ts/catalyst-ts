/**
 * Phase 0 exit criteria: an HTTP controller and a message receiver run end to end against an in-memory channel and a plain
 * Request → Response function. Everything is in memory, as in a test of an application.
 */
import { createAuditFilter, createBufferedAuditor, createInMemoryAuditSink } from '@catalyst-ts/audit'
import { createFilterChain, createScopeCleanupFilter, validate } from '@catalyst-ts/filters'
import { HttpApiRequest, type HttpApiResponse, type RawHttpRequest, type RawHttpResponse } from '@catalyst-ts/http-api'
import {
  createCorsFilter,
  createErrorFilter,
  createHealthFilter,
  createHttpDispatcher,
  HttpError,
  problemResponse,
} from '@catalyst-ts/http-controller'
import {
  type CommandMessage,
  type EventMessage,
  InvalidMessageError,
  type MessageReceiver,
  MessageResult,
  type MessageSender,
  type RPCMessage,
  type RPCResultMessage,
} from '@catalyst-ts/messages-api'
import {
  createInMemoryChannel,
  createInMemoryChannelSender,
  createInMemoryTopic,
  createMessageDispatcher,
  createRPCMessageReceiver,
  type InMemoryChannel,
  type InMemoryTopic,
} from '@catalyst-ts/messages-controller'
import {
  createLoginPolicyFilter,
  hasRoles,
  parseJwtPrincipal,
  requireAuthenticated,
  type SecurityPrincipal,
} from '@catalyst-ts/principal-api'
import { createRegistry, defineInjections, Scope } from '@catalyst-ts/registry'
import { aggregateHealth, createConnectionTemplate } from '@catalyst-ts/repository'
import { createInMemoryCrudRepository, type InMemoryCrudRepository } from '@catalyst-ts/repository/testing'
import { defineConfig, type Environment, startup } from '@catalyst-ts/runtime'
import { fakeConfig, loadConfig } from '@catalyst-ts/runtime/testing'
import {
  catalogRoutes,
  createComponentCatalog,
  defineComponent,
  defineMapping,
  registerComponents,
  Stereotype,
} from '@catalyst-ts/stereotypes'
import * as v from 'valibot'
import { afterEach, describe, expect, it } from 'vitest'

// --- The application -------------------------------------------------------------------------------------------

interface Order {
  readonly id: string
  readonly item: string
  readonly quantity: number
  readonly status: 'accepted' | 'placed'
}

type PlaceOrder = CommandMessage<{ command: 'PlaceOrder'; parameters: Order }>
type OrderEvent = EventMessage<{ source: string; eventType: string; details: { orderId: string } }>
type Request = HttpApiRequest<unknown, SecurityPrincipal>

const loadSettings = (env: Environment) => ({
  allowedOrigins: env.array('ALLOWED_ORIGINS'),
  maxQuantity: env.int('MAX_QUANTITY', 100),
})
const settings = defineConfig(loadSettings)

const service: SecurityPrincipal = {
  subject: { id: 'orders-service', type: 'System' },
  authentication: { id: 'boot', login: 'boot', method: 'IAM' },
}

/** An HTTP controller: accepts orders and sends a command; reads orders from the repository. */
class OrderController {
  // Injected by the registry
  declare readonly orders: InMemoryCrudRepository<Order, string>
  declare readonly commands: MessageSender<PlaceOrder>

  async place(request: Request) {
    if (!hasRoles(request.principal, 'orders.write')) {
      throw HttpError.forbidden('You cannot place orders')
    }
    const body = request.body as { item?: unknown; quantity?: unknown }
    if (typeof body?.item !== 'string' || typeof body.quantity !== 'number' || body.quantity < 1) {
      throw HttpError.unprocessable('An order needs an item and a positive quantity', {
        auditDetail: { received: body },
      })
    }
    const order: Order = {
      id: `o-${crypto.randomUUID()}`,
      item: body.item,
      quantity: body.quantity,
      status: 'accepted',
    }
    await this.orders.save(order)
    await this.commands.sendMessage({
      body: { command: 'PlaceOrder', parameters: order },
      attributes: { correlationId: request.correlationId },
    })
    return {
      statusCode: 202,
      headers: { Location: [`/v1/orders/${order.id}`] },
      body: order,
      auditDetail: { orderId: order.id },
    }
  }

  async get(request: Request) {
    const order = await this.orders.findById(request.pathParameters.id)
    if (order === undefined) {
      throw HttpError.notFound(`No order '${request.pathParameters.id}'`)
    }
    return { statusCode: 200, headers: {}, body: order }
  }
}

/** A message receiver: places the order, and publishes an event. */
function placeOrderReceiver(
  orders: InMemoryCrudRepository<Order, string>,
  events: InMemoryTopic<OrderEvent>,
): MessageReceiver<PlaceOrder> {
  return {
    async onMessage(message) {
      const order = message.body.parameters
      if (order.quantity > settings().maxQuantity) {
        throw new InvalidMessageError(`Quantity is more than ${settings().maxQuantity}`, { code: 'QuantityTooLarge' })
      }
      if ((await orders.findById(order.id))?.status === 'placed') {
        return MessageResult.skipped('already placed')
      }
      await orders.save({ ...order, status: 'placed' })
      await events.publish({ body: { source: 'orders', eventType: 'OrderPlaced', details: { orderId: order.id } } })
      return MessageResult.success()
    },
  }
}

/** Builds the application once, like a function at cold start. */
function application() {
  const catalog = createComponentCatalog()
  defineComponent(OrderController, {
    stereotype: Stereotype.Controller,
    name: 'orders',
    namespace: 'controller',
    scope: Scope.Event,
    metadata: { path: 'v1' },
    catalog,
  })
  defineMapping(OrderController, 'place', 'orders', { method: 'POST' })
  defineMapping(OrderController, 'get', 'orders/{id}', { method: 'GET' })
  defineInjections(OrderController, { locate: { orders: 'repository/orders', commands: 'sender/order-commands' } })

  const orders = createInMemoryCrudRepository<Order, string>((order) => order.id)
  const commands = createInMemoryChannel<PlaceOrder>('order-commands', service)
  const events = createInMemoryTopic<OrderEvent>('order-events', service)
  const sink = createInMemoryAuditSink()
  let databaseUp = true

  return {
    orders,
    commands,
    events,
    sink,
    setDatabaseUp: (up: boolean) => {
      databaseUp = up
    },
    handler: startup(async () => {
      const registry = createRegistry()
      registry.add({ key: 'repository/orders', scope: Scope.Application, factory: async () => orders })
      registry.add({
        key: 'sender/order-commands',
        scope: Scope.Application,
        factory: async () => createInMemoryChannelSender(commands),
      })
      registry.add({
        key: 'connection/orders-db',
        scope: Scope.Application,
        factory: async () =>
          createConnectionTemplate({
            connect: async () => 'db',
            check: async () => (databaseUp ? undefined : { status: 'ERROR', message: 'down' }),
          }),
      })
      registerComponents(registry, { catalog })

      commands.addReceiver(
        createMessageDispatcher<PlaceOrder>().route('order-commands', placeOrderReceiver(orders, events)),
      )

      const dispatcher = createHttpDispatcher().addRoutes(
        catalogRoutes(registry, { catalog, event: (request: Request) => ({ eventId: request.requestId }) }),
      )

      const chain = createFilterChain<Request, HttpApiResponse, undefined>()
        .use<Request, HttpApiResponse>(createCorsFilter({ origins: settings().allowedOrigins }))
        .use<Request, HttpApiResponse>(createHealthFilter({ check: async () => await aggregateHealth(registry) }))
        .use<Request, HttpApiResponse>(
          createAuditFilter<Request, HttpApiResponse, undefined>({
            auditor: createBufferedAuditor({ sink, trigger: 'http', resource: { 'service.name': 'orders' } }),
            describe: (request) => ({
              requestId: request.requestId,
              correlationId: request.correlationId,
              method: request.method,
              route: request.route,
              principal: request.principal?.subject.id,
            }),
            outcome: (response) => ({ status: response.statusCode < 400 ? 'Success' : 'Error' }),
          }),
        )
        .use<Request, HttpApiResponse>(createErrorFilter())
        .use<Request, HttpApiResponse>(
          createLoginPolicyFilter<Request, HttpApiResponse, undefined>({
            policy: requireAuthenticated,
            principal: (request) => request.principal,
            reject: () => problemResponse({ title: 'Unauthorized', status: 401 }, { 'WWW-Authenticate': 'Bearer' }),
          }),
        )
        .use<Request, HttpApiResponse>(
          createScopeCleanupFilter<Request, HttpApiResponse, undefined>({
            registry,
            registryEvent: (request) => ({ eventId: request.requestId }),
          }),
        )
        .to(async (request) => await dispatcher.dispatch(request))

      return { chain, dispatcher }
    }),
  }
}

/** Token → claims, as an identity provider would give after verification. */
const TOKENS: Record<string, Record<string, unknown>> = {
  ann: { sub: 'ann', roles: ['orders.write'] },
  bob: { sub: 'bob', roles: [] },
}

/** The plain Request → Response function: what a platform adapter calls. */
function httpFunction(app: ReturnType<typeof application>) {
  return async (raw: RawHttpRequest): Promise<RawHttpResponse> => {
    const { chain, dispatcher } = await app.handler()
    const request = new HttpApiRequest<unknown, SecurityPrincipal>({
      raw,
      matchRoute: dispatcher.matchRoute,
      parsePrincipal: (headers) => {
        const token = headers.Authorization?.[0]?.replace(/^Bearer /, '')
        const claims = token === undefined ? undefined : TOKENS[token]
        return claims === undefined ? undefined : parseJwtPrincipal(claims, { method: 'OIDC' })
      },
    })
    const response = await chain.execute(request, undefined)
    return { statusCode: response.statusCode, headers: response.headers, rawBody: response.rawBody }
  }
}

// --- The tests -------------------------------------------------------------------------------------------------

let restoreSettings: (() => void) | undefined
afterEach(() => restoreSettings?.())

function setup() {
  // The settings come from a fake environment, not from process.env
  restoreSettings = fakeConfig(
    settings,
    loadConfig(loadSettings, { ALLOWED_ORIGINS: 'https://shop.example.com', MAX_QUANTITY: '50' }),
  )
  const app = application()
  return { app, call: httpFunction(app) }
}

const get = (path: string, headers: Record<string, string[]> = {}): RawHttpRequest => ({
  method: 'GET',
  url: `https://api.example.com${path}`,
  headers,
})

const post = (path: string, body: unknown, token: string): RawHttpRequest => ({
  method: 'POST',
  url: `https://api.example.com${path}`,
  headers: { Authorization: [`Bearer ${token}`], 'Content-Type': ['application/json'], 'X-Correlation-Id': ['flow-1'] },
  body: JSON.stringify(body),
})

const json = (response: RawHttpResponse) => JSON.parse(response.rawBody as string)

describe('Phase 0 end to end', () => {
  it('places an order over HTTP, processes the command message, and reads the result', async () => {
    const { app, call } = setup()
    const seen: string[] = []
    app.events.subscribe({
      onMessage: async (event) => {
        seen.push(event.body.eventType)
        return MessageResult.success()
      },
    })

    const placed = await call(post('/v1/orders', { item: 'book', quantity: 2 }, 'ann'))
    expect(placed.statusCode).toBe(202)
    const { id } = json(placed)
    expect(placed.headers.Location).toEqual([`/v1/orders/${id}`])

    // The command went through the channel to the receiver, which placed the order and published an event
    expect(seen).toEqual(['OrderPlaced'])
    const read = await call(get(`/v1/orders/${id}`, { Authorization: ['Bearer bob'] }))
    expect(read.statusCode).toBe(200)
    expect(json(read)).toMatchObject({ id, item: 'book', quantity: 2, status: 'placed' })

    // Each request has an audit record with the principal, the outcome and the audit detail
    expect(app.sink.entries.map((e) => [e.method, e.route, e.principal, e.status])).toEqual([
      ['POST', '/v1/orders', 'ann', 'Success'],
      ['GET', '/v1/orders/{id}', 'bob', 'Success'],
    ])
    expect(app.sink.entries[0]).toMatchObject({ correlationId: 'flow-1', details: [{ orderId: id }] })
  })

  it('sends errors as problem details, and audits them', async () => {
    const { app, call } = setup()

    const anonymous = await call(get('/v1/orders/o-1'))
    expect(anonymous.statusCode).toBe(401)
    expect(anonymous.headers['WWW-Authenticate']).toEqual(['Bearer'])

    const forbidden = await call(post('/v1/orders', { item: 'book', quantity: 1 }, 'bob'))
    expect(forbidden.statusCode).toBe(403)
    expect(forbidden.headers['Content-Type']).toEqual(['application/problem+json'])

    const invalid = await call(post('/v1/orders', { item: 'book', quantity: 0 }, 'ann'))
    expect(json(invalid)).toMatchObject({ title: 'Unprocessable Content', status: 422 })

    const missing = await call(get('/v1/orders/none', { Authorization: ['Bearer ann'] }))
    expect(missing.statusCode).toBe(404)

    const wrongMethod = await call({ ...get('/v1/orders/o-1', { Authorization: ['Bearer ann'] }), method: 'DELETE' })
    expect(wrongMethod.statusCode).toBe(405)
    expect(wrongMethod.headers.Allow).toEqual(['GET, HEAD, OPTIONS'])

    const audit = app.sink.entries.find((entry) => entry.status === 'Error' && entry.details.length > 0)
    expect(audit?.details[0]).toMatchObject({ received: { item: 'book', quantity: 0 } })
  })

  it('sends an invalid command to the dead letters without a retry', async () => {
    const { app, call } = setup()
    const placed = await call(post('/v1/orders', { item: 'piano', quantity: 60 }, 'ann'))
    expect(placed.statusCode).toBe(202)

    expect(app.commands.deadLetters).toHaveLength(1)
    expect(app.commands.deadLetters[0]).toMatchObject({
      attempts: 1,
      result: { status: 'Error', details: { code: 'QuantityTooLarge' } },
    })
    expect((await app.orders.findById(json(placed).id))?.status).toBe('accepted')
  })

  it('gives an Error result for a message that does not match its schema, so it is not retried', async () => {
    const schema = v.object({ orderId: v.string() })
    const error = await validate(schema, { orderId: 42 }).catch((e: unknown) => e)
    expect(MessageResult.fromError(error)).toMatchObject({
      status: 'Error',
      details: { code: 'SchemaValidation', message: expect.stringMatching(/^Invalid value: orderId: /) },
    })
  })

  it('answers CORS preflight and health checks before authentication', async () => {
    const { app, call } = setup()
    const preflight = await call({
      ...get('/v1/orders'),
      method: 'OPTIONS',
      headers: { Origin: ['https://shop.example.com'], 'Access-Control-Request-Method': ['POST'] },
    })
    expect(preflight.statusCode).toBe(204)
    expect(preflight.headers['Access-Control-Allow-Origin']).toEqual(['https://shop.example.com'])

    const healthy = await call(get('/health'))
    expect(healthy.statusCode).toBe(200)
    expect(json(healthy)).toMatchObject({ status: 'OK', dependencies: [{ key: 'connection/orders-db', status: 'OK' }] })

    app.setDatabaseUp(false)
    expect((await call(get('/health'))).statusCode).toBe(503)
  })

  it('answers a Messaging RPC request on the return address with the correlation id', async () => {
    const { app } = setup()
    await app.orders.save({ id: 'o-7', item: 'pen', quantity: 3, status: 'placed' })

    type StatusRequest = RPCMessage<{ procedure: 'orderStatus'; parameters: { id: string } }>
    const requests = createInMemoryChannel<StatusRequest>('order-rpc', service)
    const replyChannels = new Map<string, InMemoryChannel<RPCResultMessage>>([
      ['replies-a', createInMemoryChannel<RPCResultMessage>('replies-a', service)],
    ])
    const replies: RPCResultMessage[] = []
    replyChannels.get('replies-a')?.addReceiver({
      onMessage: async (m) => {
        replies.push(m)
        return MessageResult.success()
      },
    })

    requests.addReceiver(
      createRPCMessageReceiver<StatusRequest, RPCResultMessage>(
        {
          onProcedure: async (request) => {
            const order = await app.orders.findById(request.body.parameters.id)
            if (order === undefined) throw new InvalidMessageError('No such order')
            return { body: { result: order.status } }
          },
        },
        (returnAddress) => createInMemoryChannelSender(replyChannels.get(returnAddress) as InMemoryChannel<any>),
      ),
    )

    await createInMemoryChannelSender(requests).sendMessage({
      body: { procedure: 'orderStatus', parameters: { id: 'o-7' } },
      attributes: { correlationId: 'ask-1', returnAddress: 'replies-a' },
    })
    expect(replies).toHaveLength(1)
    expect(replies[0].body).toEqual({ result: 'placed' })
    expect(replies[0].attributes?.correlationId).toBe('ask-1')
  })
})
