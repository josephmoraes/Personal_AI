const groups = new Map();

export async function getGroupName(socket, chatId) {
    if (!chatId?.endsWith("@g.us")) {
        return null;
    }

    if (groups.has(chatId)) {
        return groups.get(chatId);
    }

    try {
        const metadata =
            await socket.groupMetadata(chatId);

        const name =
            metadata.subject ?? "Grupo desconhecido";

        groups.set(chatId, name);

        return name;
    } catch (error) {
        console.error(
            "Erro ao buscar nome do grupo:",
            error
        );

        return "Grupo desconhecido";
    }
}