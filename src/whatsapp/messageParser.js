function unwrapContent(content) {
    return content?.ephemeralMessage?.message ??
        content?.viewOnceMessage?.message ??
        content?.viewOnceMessageV2?.message ??
        content?.viewOnceMessageV2Extension?.message ??
        content;
}

function getText(content) {
    return content?.conversation ??
        content?.extendedTextMessage?.text ??
        content?.imageMessage?.caption ??
        content?.videoMessage?.caption ??
        content?.documentMessage?.caption ??
        null;
}

function getContextInfo(content) {
    return content?.extendedTextMessage?.contextInfo ??
        content?.imageMessage?.contextInfo ??
        content?.videoMessage?.contextInfo ??
        content?.documentMessage?.contextInfo ??
        null;
}

export function getMediaReference(content) {
    const unwrapped = unwrapContent(content);
    const definitions = [
        ["imageMessage", "image"],
        ["audioMessage", "audio"],
        ["videoMessage", "video"],
        ["documentMessage", "document"]
    ];

    for (const [property, type] of definitions) {
        const mediaMessage = unwrapped?.[property];

        if (mediaMessage) {
            return {
                type,
                mimeType: mediaMessage.mimetype ?? null,
                fileName: mediaMessage.fileName ?? null,
                fileLength: Number(mediaMessage.fileLength ?? 0),
                durationSeconds: Number(mediaMessage.seconds ?? 0),
                message: mediaMessage
            };
        }
    }

    return null;
}

export function parseMessage(message) {
    const content = unwrapContent(message.message);

    if (!content) {
        return null;
    }

    const text = getText(content);
    const contextInfo = getContextInfo(content);
    const quotedContent = unwrapContent(contextInfo?.quotedMessage);
    const mentionedJids = contextInfo?.mentionedJid ?? [];

    if (typeof text !== "string" || !text.trim()) {
        return null;
    }

    return {
        id: message.key.id,
        chatId: message.key.remoteJid,
        senderId: message.key.participant || message.key.remoteJid,
        senderAltId:
            message.key.participantAlt ??
            message.key.remoteJidAlt ??
            null,
        senderName: message.pushName ?? null,
        text,
        quotedText: getText(quotedContent),
        quotedSenderId: contextInfo?.participant ?? null,
        media: getMediaReference(quotedContent) ?? getMediaReference(content),
        mentionedJids,
        fromMe: message.key.fromMe ?? false,
        isGroup: message.key.remoteJid?.endsWith("@g.us") ?? false
    };
}
