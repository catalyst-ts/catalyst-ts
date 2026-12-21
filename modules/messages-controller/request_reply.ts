import {
  type BasicMessage,
  type ExceptionDetails,
  type ExceptionMessage,
  ExceptionType,
  type MessageReceiver,
  MessageResult,
  type MessageSender,
  type MessageSenderInput,
  ProcessingStatus,
  type ReplySender,
} from '@catalyst-ts/messages-api'

type RequestAttributes = { readonly correlationId?: string; readonly returnAddress?: string }

/**
 * The common part of the RPC, query and notify receivers: run the handler, then send the reply or an exception
 * message to the Return Address, with the Correlation Identifier of the request.
 *
 * - The reply gets `correlationId` from the request (or the message id when the request has none).
 * - When the handler throws, the exception message gets the `exceptionType` of the result: Error for an invalid
 *   request (no retry), Fault for a technical failure (the request is retried, so a later reply with the same
 *   correlation id can follow).
 * - When the sender is a function and the request has no Return Address, no reply is sent and the result is Error.
 * - When sending the reply fails, the result is Fault, so the request is retried.
 */
export function requestReplyReceiver<
  Request extends BasicMessage<unknown, unknown>,
  Reply extends BasicMessage<unknown, unknown>,
>(
  handle: (message: Request) => Promise<MessageSenderInput<Reply>>,
  replySender: ReplySender<Reply>,
  exception: { readonly code: string; readonly message: string },
): MessageReceiver<Request> {
  return {
    async onMessage(message: Request): Promise<MessageResult> {
      const attributes = (message.attributes ?? {}) as RequestAttributes
      const correlationId = attributes.correlationId ?? message.messageId

      let sender: MessageSender<Reply | ExceptionMessage>
      if (typeof replySender === 'function') {
        if (attributes.returnAddress === undefined) {
          return MessageResult.error({ code: 'MissingReturnAddress', message: 'The request has no return address' })
        }
        sender = replySender(attributes.returnAddress)
      } else {
        sender = replySender
      }

      let result: MessageResult
      let reply: MessageSenderInput<Reply | ExceptionMessage>
      try {
        const value = await handle(message)
        reply = {
          ...value,
          attributes: { ...(value.attributes as object), correlationId },
        }
        result = MessageResult.success()
      } catch (error: unknown) {
        result = MessageResult.fromError(error)
        const exceptionReply: MessageSenderInput<ExceptionMessage<ExceptionDetails, unknown>> = {
          body: { code: exception.code, message: exception.message },
          attributes: {
            correlationId,
            exceptionType: result.status === ProcessingStatus.Error ? ExceptionType.Error : ExceptionType.Fault,
          },
        }
        reply = exceptionReply as MessageSenderInput<Reply | ExceptionMessage>
      }

      try {
        await sender.sendMessage(reply)
      } catch (error: unknown) {
        const failed = MessageResult.fromError(error)
        return { status: ProcessingStatus.Fault, details: failed.details }
      }
      return result
    },
  }
}
