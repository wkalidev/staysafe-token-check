import { GrammyError, HttpError, type Api } from "grammy";
import { annotateSpan, reportError } from "@/lib/observability/spans";
import type { ScoutChannel } from "./run";

// The scout's Telegram channel. The bot must be an administrator of the channel with permission to post
// and to edit messages (Telegram requires "edit" to pin in a channel). Each brief is pinned: the pinned
// message is how a retry, on any server instance, sees that today's brief is already out.

export function telegramErrorKind(err: unknown): string {
  if (err instanceof GrammyError) return `telegram_${err.error_code}`;
  if (err instanceof HttpError) return "telegram_network";
  return "unexpected";
}

export function createTelegramChannel(api: Api, chatId: string): ScoutChannel {
  return {
    async alreadyPosted(marker) {
      const chat = await api.getChat(chatId);
      const pinned = chat.pinned_message;
      return pinned !== undefined && "text" in pinned && typeof pinned.text === "string" && pinned.text.includes(marker);
    },
    async post(text) {
      const message = await api.sendMessage(chatId, text, {
        parse_mode: "MarkdownV2",
        link_preview_options: { is_disabled: true },
      });
      try {
        await api.pinChatMessage(chatId, message.message_id, { disable_notification: true });
      } catch (err) {
        // Posted but not pinned: a retry today could post again. Logged by kind so the missing right shows.
        console.error("[scout] could not pin the brief", { kind: telegramErrorKind(err) });
        annotateSpan({ "staysafe.brief.pinned": false });
        reportError("scout.pin", telegramErrorKind(err), "warning");
      }
    },
  };
}
