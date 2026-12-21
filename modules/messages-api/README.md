# @catalyst-ts/messages-api

Messaging with the [Enterprise Integration Patterns](https://www.enterpriseintegrationpatterns.com): command, event
and document messages, senders and receivers, a dispatcher, request-reply, notify/acknowledge, RPC, batches with
retry and dead letters, and in-memory channels and topics for tests.

## Purpose

- **Owns:** messaging: the message types, senders and receivers, the dispatcher, request-reply, notify/acknowledge, RPC,
  batches with retry and dead letters, and in-memory channels for tests.
- **Follows:** Enterprise Integration Patterns, for the names and the behavior.
- **Not here:** the client of a broker: the runtime adapters map SQS, SNS, EventBridge and Cloudflare Queues to these
  types.

## Install

```sh
npm install @catalyst-ts/messages-api
```

## Example

```ts
import {
  type CommandMessage,
  createInMemoryChannel,
  createInMemoryChannelSender,
  createMessageDispatcher,
  MessageResult,
} from '@catalyst-ts/messages-api'
import type { SecurityPrincipal } from '@catalyst-ts/security-principal'

type PlaceOrder = CommandMessage<{ command: 'PlaceOrder'; parameters: { item: string } }>

const service: SecurityPrincipal = {
  subject: { id: 'orders-service', type: 'System' },
  authentication: { id: 'boot', login: 'boot', method: 'IAM' },
}

const channel = createInMemoryChannel<PlaceOrder>('order-commands', service)
channel.addReceiver(
  createMessageDispatcher<PlaceOrder>().route('order-commands', async (message) => {
    console.log('placing', message.body.parameters.item)
    return MessageResult.success()
  }),
)

await createInMemoryChannelSender(channel).sendMessage({
  body: { command: 'PlaceOrder', parameters: { item: 'book' } },
})
```

## More

This package is part of [catalyst-ts](https://github.com/catalyst-ts/catalyst-ts), runtime-neutral TypeScript
building blocks for services. See the repository for the other packages and the
[roadmap](https://github.com/catalyst-ts/catalyst-ts/blob/main/docs/ROADMAP.md). MIT License.
