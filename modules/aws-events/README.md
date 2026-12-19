# @catalyst-ts/aws-events

Maps AWS Lambda events to catalyst requests and messages, and results back to Lambda responses:

- HTTP: API Gateway REST APIs (payload 1.0), HTTP APIs and Function URLs (payload 2.0), and Application Load Balancers,
  to a `RawHttpRequest`, and a `RawHttpResponse` back to the result of each source.
- SQS (with partial batch failures), SNS and EventBridge, to messages of `@catalyst-ts/messages-api`. The trace context
  in the message attributes goes to `propagation`.
- EventBridge scheduled rules and EventBridge Scheduler, to a `ScheduledEvent`.

It has no Lambda runtime code: `@catalyst-ts/runtime-lambda` uses it for the handlers. `@catalyst-ts/aws-events/testing`
builds realistic events for tests.

## Install

```sh
npm install @catalyst-ts/aws-events @types/aws-lambda
```

## Example

```ts
import { fromSqsEvent, toSqsBatchResponse } from '@catalyst-ts/aws-events'
import { sqsEvent } from '@catalyst-ts/aws-events/testing'
import { MessageResult, processBatch } from '@catalyst-ts/messages-api'

const event = sqsEvent('order-commands', [
  { messageId: 'm-1', body: { orderId: 'o-1' } },
  { messageId: 'm-2', body: 'not json' },
])

// A record that is not JSON is invalid; the others are processed
const { messages, invalid } = fromSqsEvent<{ orderId: string }>(event)
const result = await processBatch(messages, async (message) => {
  console.log('placing', message.body.orderId, 'from', message.channel)
  return MessageResult.success()
})

// The partial batch response: SQS delivers the failures again, and its redrive policy moves them to the DLQ
console.log(toSqsBatchResponse(result, { invalid }))
```

## More

This package is part of [catalyst-ts](https://github.com/catalyst-ts/catalyst-ts), runtime-neutral TypeScript
building blocks for services. See the repository for the other packages and the
[roadmap](https://github.com/catalyst-ts/catalyst-ts/blob/main/docs/ROADMAP.md). MIT License.
