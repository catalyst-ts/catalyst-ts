import { BasicMessage } from './basic-message'

export type SendMessageInput = Omit<BasicMessage, 'messageId'>

export interface MessageChannelSender<Message = SendMessageInput> {
  sendMessage: (message: Message) => Promise<void>
}

export interface MessageChannelReceiver<Message = BasicMessage> {
  onMessage: (message: Promise<Message>) => Promise<void>
}
