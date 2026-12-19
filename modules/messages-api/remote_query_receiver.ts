import type { MessageReceiver } from './message_receiver.ts'
import type { MessageSenderInput } from './message_sender.ts'
import { _requestReplyReceiver, type ReplySender } from './request_reply.ts'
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

/**
 * Wrap the receiver as a message receiver that sends the reply, or an exception message, to the Return Address
 * with the Correlation Identifier of the request. See {@link ReplySender}.
 *
 * @param receiver - The remote query receiver
 * @param sender - The reply sender, or a function that gives the sender for the return address
 * @returns The message receiver
 */
function toMessageReceiver<
  Query extends RemoteQueryMessage = RemoteQueryMessage,
  Result extends QueryResultMessage = QueryResultMessage,
>(receiver: RemoteQueryReceiver<Query, Result>, sender: ReplySender<Result>): MessageReceiver<Query> {
  return _requestReplyReceiver<Query, Result>(async (message) => await receiver.onQuery(message), sender, {
    code: 'RemoteQueryReceiverError',
    message: 'An error occurred while processing the remote query',
  })
}

export const RemoteQueryReceiver = { toMessageReceiver }
