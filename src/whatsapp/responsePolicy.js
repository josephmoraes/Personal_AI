export function shouldRespondToMessage(message, config) {
    if (!message || !config) {
        return false;
    }

    if (message.isGroup) {
        return message.mentionedJids.includes(config.mentionId);
    }

    if (config.privateMode === "off" || message.privateBlocked) {
        return false;
    }

    if (message.privateOwner || message.senderId === config.ownerId) {
        return true;
    }

    if (config.privateMode === "all") {
        return true;
    }

    return config.privateMode === "authorized" && Boolean(message.privateAllowed);
}

export function shouldHandleAccountScope(message, scope) {
    if (!message || !["groups", "private"].includes(scope)) {
        return false;
    }

    return scope === "groups" ? message.isGroup : !message.isGroup;
}
