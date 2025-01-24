import { BasicMessage } from './basic-message'

export type SendMessageInput<Message = BasicMessage> = Omit<Message, 'messageId' | 'channel' | 'principal' | 'sentAt'>
export type SendMessageOptions = Record<string, string | boolean | number>

export interface MessageChannelSender<Message = BasicMessage, Options = SendMessageOptions> {
  sendMessage: (message: SendMessageInput<Message>, options?: Options) => Promise<void>
  sendMessageBatch: (messages: SendMessageInput<Message>[], options?: Options) => Promise<void>
}

// export interface MessageChannelReceiver<Message = BasicMessage> {
//   onMessage: (message: Promise<Message>) => Promise<void>
// }
