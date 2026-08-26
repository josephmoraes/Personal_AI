import { BOT_CONFIG } from "../config/botConfig.js";

export function removeBotMention(text) {
    if (!text) {
        return "";
    }

    const mention = `@${BOT_CONFIG.mentionId.split("@")[0]}`;

    return text
        .replace(mention, "")
        .trim();
}