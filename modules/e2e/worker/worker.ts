/**
 * Phase 1 exit criteria, the Workers half: the entry file of a Worker for the application of `phase1_app.ts`. It is
 * the only file that knows the bindings: it makes the ports of the application from them.
 */
import {
  createWorkerFetchHandler,
  createWorkerQueueHandler,
  createWorkerQueueSender,
  fromEnv,
} from '@catalyst-ts/runtime-cloudflare'
import { COMMANDS, createApp, type Order, type OrderStore, type PlaceOrder } from '../phase1_app.ts'

export interface Env {
  readonly ORDERS: KVNamespace
  readonly COMMANDS: Queue
  readonly DEAD_LETTERS: Queue
  readonly EVENTS: Queue
}

function kvStore(kv: KVNamespace): OrderStore {
  return {
    get: async (id) => (await kv.get<Order>(id, 'json')) ?? undefined,
    put: async (order) => await kv.put(order.id, JSON.stringify(order)),
  }
}

const appOf = (env: Env) =>
  createApp({
    orders: kvStore(env.ORDERS),
    commands: createWorkerQueueSender<PlaceOrder>(env.COMMANDS, { queue: COMMANDS }),
  })

export default {
  fetch: createWorkerFetchHandler(fromEnv((env: Env) => appOf(env).http)),
  queue: createWorkerQueueHandler(
    fromEnv((env: Env) => appOf(env).receiver),
    { deadLetters: (env: Env) => env.DEAD_LETTERS },
  ),
} satisfies ExportedHandler<Env>
