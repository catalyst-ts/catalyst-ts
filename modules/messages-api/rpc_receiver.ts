import type { ExceptionMessage } from './exception.ts'
import type { MessageReceiver } from './message_receiver.ts'
import { MessageResult, ProcessingStatus } from './message_result.ts'
import type { MessageSender, MessageSenderInput } from './message_sender.ts'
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
 * Wrap the receiver and map to the RPC handling methods.
 *
 * @param receiver
 * @returns
 */
function toMessageReceiver<Request extends RPCMessage = RPCMessage, Result extends RPCResultMessage = RPCResultMessage>(
  receiver: RPCReceiver<Request, Result>,
  sender: MessageSender<Result | ExceptionMessage>,
): MessageReceiver<Request> {
  return new (class implements MessageReceiver<Request> {
    async onMessage(message: Request): Promise<MessageResult> {
      let result: MessageResult
      let rpcResult: MessageSenderInput<Result> | undefined
      let exception: MessageSenderInput<ExceptionMessage> | undefined

      // Execute the RPC and get the result
      try {
        rpcResult = await receiver.onProcedure(message)
        result = { status: ProcessingStatus.Success }
      } catch (error: unknown) {
        exception = {
          body: {
            code: 'RPCReceiverError',
            message: 'An error occurred while processing the RPC request',
          },
        }
        result = MessageResult.fromError(error)
      }

      // Send the RPC result or exception
      try {
        if (result.status === ProcessingStatus.Success) {
          await sender.sendMessage(rpcResult!)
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

export const RPCReceiver = { toMessageReceiver }
