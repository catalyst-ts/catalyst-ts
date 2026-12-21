# @catalyst-ts/messages-api

The message model of the [Enterprise Integration Patterns](https://www.enterpriseintegrationpatterns.com): command,
event and document messages, request-reply (RPC, remote query, notify/acknowledge), message sequences, the message
attributes, the results of a receiver, and the interfaces of senders, receivers and publishers.

## Purpose

- **Owns:** the message model: the message types and attributes, the results of a receiver, the interfaces of
  senders, receivers, publishers and the request-reply receivers, and the trace context of a message.
- **Follows:** Enterprise Integration Patterns, for the names and the behavior.
- **Not here:** the implementation: the dispatcher, batch processing, the request-reply receivers and the in-memory
  channels are in `@catalyst-ts/messages-controller`. The client of a broker: the runtime adapters map SQS, SNS,
  EventBridge and Cloudflare Queues to these types.

## Install

```sh
npm install @catalyst-ts/messages-api
```

## Example

```ts
import {
  type CommandMessage,
  InvalidMessageError,
  type MessageReceiver,
  MessageResult,
} from '@catalyst-ts/messages-api'

type PlaceOrder = CommandMessage<{ command: 'PlaceOrder'; parameters: { item: string } }>

// A receiver gives a result: Success acknowledges the message, Fault retries it, and Error sends it to the dead letters
export const placeOrder: MessageReceiver<PlaceOrder> = {
  onMessage: async (message) => {
    if (message.body.parameters.item === '') {
      throw new InvalidMessageError('The order has no item')
    }
    return MessageResult.success()
  },
}
```

See `@catalyst-ts/messages-controller` for the dispatcher, the batch processing and the in-memory channels.

## More

This package is part of [catalyst-ts](https://github.com/catalyst-ts/catalyst-ts), runtime-neutral TypeScript
building blocks for services. See the repository for the other packages and the
[roadmap](https://github.com/catalyst-ts/catalyst-ts/blob/main/docs/ROADMAP.md). MIT License.
