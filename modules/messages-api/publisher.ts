import type { EventMessage } from './event_message.ts'
import type {
  MessageSenderBatchOutput,
  MessageSenderInput,
  MessageSenderOptions,
  MessageSenderSuccessOutput,
} from './message_sender.ts'

/**
 * Publishes Event Messages to a topic: a Publish-Subscribe Channel that delivers a copy of each event to every
 * subscriber. Use it for fan-out, where the publisher does not know the receivers. Point-to-point messages
 * (commands, requests) use a `MessageSender`.
 *
 * @see https://www.enterpriseintegrationpatterns.com/patterns/messaging/PublishSubscribeChannel.html
 *
 * @template Event - The event message type
 */
export interface Publisher<
  Event extends EventMessage<unknown, unknown> = EventMessage,
  Options = MessageSenderOptions,
> {
  publish(event: MessageSenderInput<Event>, options?: Options): Promise<MessageSenderSuccessOutput<Event>>
  publishBatch(events: MessageSenderInput<Event>[], options?: Options): Promise<MessageSenderBatchOutput<Event>>
}
