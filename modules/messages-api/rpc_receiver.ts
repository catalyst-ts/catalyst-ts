import type { MessageSenderInput } from './message_sender.ts'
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
