const contacts = new Map();

export function registerContact(id, name) {
    if (!id || !name) {
        return;
    }

    contacts.set(id, name);
}

export function getContactName(id) {
    return contacts.get(id) ?? null;
}

export function replaceMentionIdsWithNames(text, mentionedJids = []) {
    if (!text) {
        return "";
    }

    let result = text;

    for (const jid of mentionedJids) {
        const name = getContactName(jid);

        if (!name) {
            continue;
        }

        const mentionId = `@${jid.split("@")[0]}`;

        result = result.replaceAll(
            mentionId,
            `@${name}`
        );
    }

    return result;
}