import {
  type AcknowledgementMessage,
  type DocumentSequenceMessage,
  type DocumentSequenceReceiver,
  type MessageReceiver,
  MessageResult,
  type NotifyMessage,
  type NotifyReceiver,
  type QueryResultMessage,
  type RemoteQueryMessage,
  type RemoteQueryReceiver,
  type ReplySender,
  type RPCMessage,
  type RPCReceiver,
  type RPCResultMessage,
} from '@catalyst-ts/messages-api'
import { requestReplyReceiver } from './request_reply.ts'

/**
 * Wrap the receiver as a message receiver that sends the reply, or an exception message, to the Return Address
 * with the Correlation Identifier of the request. See {@link ReplySender}.
 *
 * @param receiver - The RPC receiver
 * @param sender - The reply sender, or a function that gives the sender for the return address
 * @returns The message receiver
 */
export function createRPCMessageReceiver<
  Request extends RPCMessage = RPCMessage,
  Result extends RPCResultMessage = RPCResultMessage,
>(receiver: RPCReceiver<Request, Result>, sender: ReplySender<Result>): MessageReceiver<Request> {
  return requestReplyReceiver<Request, Result>(async (message) => await receiver.onProcedure(message), sender, {
    code: 'RPCReceiverError',
    message: 'An error occurred while processing the RPC request',
  })
}

/**
 * Wrap the receiver as a message receiver that sends the reply, or an exception message, to the Return Address
 * with the Correlation Identifier of the request. See {@link ReplySender}.
 *
 * @param receiver - The remote query receiver
 * @param sender - The reply sender, or a function that gives the sender for the return address
 * @returns The message receiver
 */
export function createRemoteQueryMessageReceiver<
  Query extends RemoteQueryMessage = RemoteQueryMessage,
  Result extends QueryResultMessage = QueryResultMessage,
>(receiver: RemoteQueryReceiver<Query, Result>, sender: ReplySender<Result>): MessageReceiver<Query> {
  return requestReplyReceiver<Query, Result>(async (message) => await receiver.onQuery(message), sender, {
    code: 'RemoteQueryReceiverError',
    message: 'An error occurred while processing the remote query',
  })
}

/**
 * Wrap the receiver as a message receiver that sends the reply, or an exception message, to the Return Address
 * with the Correlation Identifier of the request. See {@link ReplySender}.
 *
 * @param receiver - The notify receiver
 * @param sender - The reply sender, or a function that gives the sender for the return address
 * @returns The message receiver
 */
export function createNotifyMessageReceiver<
  Notify extends NotifyMessage = NotifyMessage,
  Acknowledgement extends AcknowledgementMessage = AcknowledgementMessage,
>(receiver: NotifyReceiver<Notify, Acknowledgement>, sender: ReplySender<Acknowledgement>): MessageReceiver<Notify> {
  return requestReplyReceiver<Notify, Acknowledgement>(async (message) => await receiver.onNotify(message), sender, {
    code: 'NotifyReceiverError',
    message: 'An error occurred while processing the notification',
  })
}

/**
 * Wraps a document sequence receiver as a message receiver: it calls `onSequenceStart` before the first document,
 * `onDocument` for each document, and `onSequenceEnd` after the last one.
 *
 * @param receiver - The document sequence receiver
 * @returns The message receiver
 */
export function createDocumentSequenceMessageReceiver<
  Message extends DocumentSequenceMessage = DocumentSequenceMessage,
>(receiver: DocumentSequenceReceiver<Message>): MessageReceiver<Message> {
  // Create an anonymous class instance
  return new (class implements MessageReceiver<Message> {
    async onMessage(message: Message): Promise<MessageResult> {
      if (message.attributes?.sequenceIndex === 0 && typeof receiver.onSequenceStart === 'function') {
        try {
          await receiver.onSequenceStart({
            sequenceId: message.attributes?.sequenceId,
            sequenceLength: message.attributes?.sequenceLength,
          })
        } catch (error: unknown) {
          return MessageResult.fromError(error)
        }
      }

      let success: MessageResult
      try {
        success = await receiver.onDocument(message)
      } catch (error: unknown) {
        return MessageResult.fromError(error)
      }

      const isLast =
        message.attributes !== undefined && message.attributes.sequenceIndex === message.attributes.sequenceLength - 1
      if (isLast && typeof receiver.onSequenceEnd === 'function') {
        try {
          await receiver.onSequenceEnd({
            sequenceId: message.attributes?.sequenceId,
            sequenceLength: message.attributes?.sequenceLength,
          })
        } catch (error: unknown) {
          return MessageResult.fromError(error)
        }
      }

      return success
    }
  })()
}
