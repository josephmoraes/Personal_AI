const conversations = new Map();

const MAX_MESSAGES = 20;
const MAX_MESSAGE_LENGTH = 500;


export function addMessage(chatId, message) {
    if (!chatId || !message?.text) {
        return;
    }

    if (!conversations.has(chatId)) {
        conversations.set(chatId, []);
    }

    const history = conversations.get(chatId);

    const text = message.text
        .trim()
        .slice(0, MAX_MESSAGE_LENGTH);

    if (!text) {
        return;
    }

    history.push({
        senderName:
            message.senderName ?? "Desconhecido",

        text
    });


    if (history.length > MAX_MESSAGES) {
        history.splice(
            0,
            history.length - MAX_MESSAGES
        );
    }
}


export function getRecentMessages(chatId) {
    const history =
        conversations.get(chatId) ?? [];

    return [...history];
}