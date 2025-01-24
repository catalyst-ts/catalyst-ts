import { BasicMessage } from "./basic-message";

export interface MessageChannelSender<
  Message = Omit<BasicMessage, "messageId">,
> {
  sendMessage: (message: Message) => Promise<void>;
}

export interface MessageChannelReceiver<Message = BasicMessage> {
  onMessage: (message: Promise<Message>) => Promise<void>;
}
