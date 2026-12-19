import type { MessageReceiver } from './message_receiver.ts'
import type { MessageSenderInput } from './message_sender.ts'
import { _requestReplyReceiver, type ReplySender } from './request_reply.ts'
import type { RPCMessage, RPCResultMessage } from './rpc_pattern.ts'

/**
 * A technology agnostic controller to receive an RPC request on a channel and reply
 * with a result or exception message.
 *
 * This is the replier of the Messaging RPC type of Request-Reply, from Enterprise Integration Patterns.
 *
 * @see https://www.enterpriseintegrationpatterns.com/patterns/messaging/RequestReply.html
 */
export interface RPCReceiver<
  Request extends RPCMessage = RPCMessage,
  Result extends RPCResultMessage = RPCResultMessage,
> {
  /**
   * Receive an RPC request and return the result.
   *
   * @param message The RPC request message containing the procedure to execute
   * @returns A promise that resolves to the RPC result message
   */
  onProcedure: (message: Request) => Promise<MessageSenderInput<Result>>
}

/**
 * Wrap the receiver as a message receiver that sends the reply, or an exception message, to the Return Address
 * with the Correlation Identifier of the request. See {@link ReplySender}.
 *
 * @param receiver - The RPC receiver
 * @param sender - The reply sender, or a function that gives the sender for the return address
 * @returns The message receiver
 */
function toMessageReceiver<Request extends RPCMessage = RPCMessage, Result extends RPCResultMessage = RPCResultMessage>(
  receiver: RPCReceiver<Request, Result>,
  sender: ReplySender<Result>,
): MessageReceiver<Request> {
  return _requestReplyReceiver<Request, Result>(async (message) => await receiver.onProcedure(message), sender, {
    code: 'RPCReceiverError',
    message: 'An error occurred while processing the RPC request',
  })
}

export const RPCReceiver = { toMessageReceiver }
