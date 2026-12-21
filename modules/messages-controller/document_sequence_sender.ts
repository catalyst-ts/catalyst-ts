import type {
  DocumentEnvelope,
  DocumentSequenceMessage,
  DocumentSequenceSender,
  MessageSender,
  MessageSenderBatchOutput,
  MessageSenderOptions,
  SendDocumentSequenceOptions,
} from '@catalyst-ts/messages-api'
import type { SecurityPrincipal } from '@catalyst-ts/principal-api'

/**
 * Returns a sender that sends a document sequence to a channel, with a channel sender.
 *
 * @param sender - The channel sender
 */
export function createDocumentSequenceSender<
  Document = unknown,
  SenderOptions = MessageSenderOptions,
  Principal = SecurityPrincipal,
>(
  sender: MessageSender<DocumentSequenceMessage<DocumentEnvelope<Document>, Principal>, SenderOptions>,
): DocumentSequenceSender<Document, SenderOptions, Principal> {
  return new SequenceSender<Document, SenderOptions, Principal>(sender)
}

class SequenceSender<Document = unknown, SenderOptions = MessageSenderOptions, Principal = SecurityPrincipal>
  implements DocumentSequenceSender<Document, SenderOptions, Principal>
{
  /**
   * Create a new sequence sender by wrapping a channel sender.
   *
   * @param sender
   */
  private readonly sender: MessageSender<DocumentSequenceMessage<DocumentEnvelope<Document>, Principal>, SenderOptions>

  constructor(sender: MessageSender<DocumentSequenceMessage<DocumentEnvelope<Document>, Principal>, SenderOptions>) {
    this.sender = sender
  }

  /**
   * Send a document sequence or a section of a document sequence.
   *
   * @param options
   * @returns
   */
  sendDocumentSequence(
    options: SendDocumentSequenceOptions<Document, SenderOptions>,
  ): Promise<MessageSenderBatchOutput<DocumentSequenceMessage<DocumentEnvelope<Document>, Principal>>> {
    return this.sender.sendMessageBatch(options.sequence.toMessageBatch(options.addAttributes), options.senderOptions)
  }
}
