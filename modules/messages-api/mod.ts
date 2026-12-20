/**
 * @module messages-api
 *
 * Technology-neutral messaging types that follow the patterns of Enterprise Integration Patterns (Gregor Hohpe and
 * Bobby Woolf, https://www.enterpriseintegrationpatterns.com). The names in this module use the names in the book.
 *
 * | Enterprise Integration Pattern    | catalyst                                                           |
 * | --------------------------------- | ------------------------------------------------------------------ |
 * | Command Message                   | `CommandMessage`                                                   |
 * | Document Message                  | `DocumentMessage`                                                  |
 * | Event Message                     | `EventMessage`                                                     |
 * | Request-Reply, Messaging RPC      | `RPCMessage` → `RPCResultMessage`, `RPCReceiver`                   |
 * | Request-Reply, Messaging Query    | `RemoteQueryMessage` → `QueryResultMessage`, `RemoteQueryReceiver` |
 * | Request-Reply, Notify/Acknowledge | `NotifyMessage` → `AcknowledgementMessage`, `NotifyReceiver`       |
 * | Return Address                    | `ReturnAddressAttributes`                                          |
 * | Correlation Identifier            | `CorrelationIdentifierAttributes`                                  |
 * | Message Sequence                  | `MessageSequenceAttributes`, `DocumentSequence`                    |
 * | Message Expiration                | `MessageExpiryAttributes`                                          |
 * | Format Indicator                  | `FormatIndicatorAttributes`                                        |
 * | Claim Check                       | `ClaimCheckStore`                                                  |
 * | Event-Driven Consumer             | `MessageReceiver`                                                  |
 * | Message Dispatcher                | `createMessageDispatcher`                                                |
 * | Publish-Subscribe Channel         | `Publisher`, `createInMemoryTopic`                                       |
 * | Invalid Message Channel           | Error results, `InvalidMessageError`, `processBatch` dead letters  |
 *
 * Results decide what the channel does with a message: Success and Skipped acknowledge it, Fault retries it, and
 * Error sends it to the dead letter (invalid message) channel at once. `processBatch` applies this to a batch and
 * reports the messages to retry (partial batch failure).
 *
 * A request of a Request-Reply type goes to one replier. The replier sends the reply, or an `ExceptionMessage`, to the
 * Return Address, with the Correlation Identifier of the request. To inform many receivers without a reply, send an
 * `EventMessage` on a publish-subscribe channel.
 */

export * from './basic_message.ts'
export * from './batch.ts'
export * from './claim_check_store.ts'
export * from './command_message.ts'
export * from './dispatcher.ts'
export * from './document_message.ts'
export * from './document_sequence.ts'
export * from './document_sequence_receiver.ts'
export * from './document_sequence_sender.ts'
export * from './event_message.ts'
export * from './exception.ts'
export * from './in_memory_channel.ts'
export * from './message_attributes.ts'
export * from './message_receiver.ts'
export * from './message_result.ts'
export * from './message_sender.ts'
export * from './notify_pattern.ts'
export * from './notify_receiver.ts'
export * from './publisher.ts'
export * from './remote_query_pattern.ts'
export * from './remote_query_receiver.ts'
export * from './request_reply.ts'
export * from './rpc_pattern.ts'
export * from './rpc_receiver.ts'
export * from './trace_propagation.ts'
