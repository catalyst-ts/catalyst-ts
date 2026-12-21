/**
 * @module messages-controller
 *
 * The runtime-neutral implementation of the message model of `@catalyst-ts/messages-api`, which follows Enterprise
 * Integration Patterns (https://www.enterpriseintegrationpatterns.com).
 *
 * | Enterprise Integration Pattern    | catalyst                                                                  |
 * | --------------------------------- | ------------------------------------------------------------------------- |
 * | Message Dispatcher                | `createMessageDispatcher`                                                 |
 * | Request-Reply (replier)           | `createRPCMessageReceiver`, `createRemoteQueryMessageReceiver`,           |
 * |                                   | `createNotifyMessageReceiver`                                             |
 * | Message Sequence                  | `createDocumentSequenceSender`, `createDocumentSequenceMessageReceiver`   |
 * | Publish-Subscribe Channel         | `createInMemoryTopic`                                                     |
 * | Point-to-Point Channel            | `createInMemoryChannel`, `createInMemoryChannelSender`                    |
 * | Invalid Message Channel           | `processBatch` dead letters                                               |
 *
 * `processBatch` runs a batch through a receiver: each message in its own event scope, with the result of each
 * message, so a channel retries only the failed messages (partial batch failure). The runtime adapters use it.
 */

export * from './batch.ts'
export * from './dispatcher.ts'
export * from './document_sequence_sender.ts'
export * from './in_memory_channel.ts'
export * from './in_memory_topic.ts'
export * from './receivers.ts'
