import type { MessageSenderInput } from './message_sender.ts'
import type { QueryResultMessage, RemoteQueryMessage } from './remote_query_pattern.ts'

/**
 * A technology agnostic controller to receive a remote query on a channel and reply
 * with a query result or exception message.
 *
 * This is the replier of the Messaging Query type of Request-Reply, from Enterprise Integration Patterns.
 *
 * @see https://www.enterpriseintegrationpatterns.com/patterns/messaging/RequestReply.html
 */
export interface RemoteQueryReceiver<
  Query extends RemoteQueryMessage = RemoteQueryMessage,
  Result extends QueryResultMessage = QueryResultMessage,
> {
  /**
   * Receive a remote query and return the query result.
   *
   * @param message
   * @returns
   */
  onQuery: (message: Query) => Promise<MessageSenderInput<Result>>
}
