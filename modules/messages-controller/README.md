# @catalyst-ts/messages-controller

The runtime-neutral implementation of the message model of `@catalyst-ts/messages-api`: a message dispatcher, batch
processing with partial failures and dead letters, the request-reply receivers (RPC, remote query, notify), document
sequences, and in-memory channels and topics for tests.

## Purpose

- **Owns:** the message dispatcher, `processBatch` (results, retries, dead letters and the principal of each message),
  the request-reply and sequence receivers, the document sequence sender, and the in-memory channels and topics.
- **Follows:** Enterprise Integration Patterns: Message Dispatcher, Request-Reply, Message Sequence, Invalid Message
  Channel.
- **Not here:** the message model (`messages-api`), and the client of a broker: the runtime adapters run
  `processBatch` for SQS, SNS, EventBridge and Cloudflare Queues.

## Install

```sh
npm install @catalyst-ts/messages-controller
```

## Example

```ts
import { type CommandMessage, MessageResult } from '@catalyst-ts/messages-api'
import {
  createInMemoryChannel,
  createInMemoryChannelSender,
  createMessageDispatcher,
} from '@catalyst-ts/messages-controller'
import type { SecurityPrincipal } from '@catalyst-ts/principal-api'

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
