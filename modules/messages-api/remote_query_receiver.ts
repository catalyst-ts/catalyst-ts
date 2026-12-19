import type { ExceptionMessage } from './exception.ts'
import type { MessageReceiver } from './message_receiver.ts'
import { MessageResult, ProcessingStatus } from './message_result.ts'
import type { MessageSender, MessageSenderInput } from './message_sender.ts'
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
 * Wrap the receiver and map to the remote query handling methods.
 *
 * @param receiver
 * @returns
 */
function toMessageReceiver<
  Query extends RemoteQueryMessage = RemoteQueryMessage,
  Result extends QueryResultMessage = QueryResultMessage,
>(
  receiver: RemoteQueryReceiver<Query, Result>,
  sender: MessageSender<Result | ExceptionMessage>,
): MessageReceiver<Query> {
  return new (class implements MessageReceiver<Query> {
    async onMessage(message: Query): Promise<MessageResult> {
      let result: MessageResult
      let queryResult: MessageSenderInput<Result> | undefined
      let exception: MessageSenderInput<ExceptionMessage> | undefined

      // Execute the query and get the result
      try {
        queryResult = await receiver.onQuery(message)
        result = { status: ProcessingStatus.Success }
      } catch (error: unknown) {
        exception = {
          body: {
            code: 'RemoteQueryReceiverError',
            message: 'An error occurred while processing the remote query',
          },
        }
        result = MessageResult.fromError(error)
      }

      // Send the query result or exception
      try {
        if (result.status === ProcessingStatus.Success) {
          await sender.sendMessage(queryResult!)
        } else {
          await sender.sendMessage(exception!)
        }
      } catch (error: unknown) {
        result = MessageResult.fromError(error)
      }

      // Return the result
      return result
    }
  })()
}

export const RemoteQueryReceiver = { toMessageReceiver }
