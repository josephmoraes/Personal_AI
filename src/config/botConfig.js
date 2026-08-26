import "dotenv/config";

function parseList(value, fallback = []) {
    const items = value
        ?.split(",")
        .map(item => item.trim())
        .filter(Boolean);

    return items?.length ? items : fallback;
}

export const BOT_CONFIG = {
    mentionId:
        process.env.BOT_MENTION_ID?.trim() ||
        "136709127815262@lid",

    assistantName:
        process.env.ASSISTANT_NAME?.trim() || "Assistente do Joseph",

    responsePrefix:
        process.env.RESPONSE_PREFIX?.trim() || "Assistente do Joseph respondendo:",

    aiFailureMessage:
        process.env.AI_FAILURE_MESSAGE?.trim() ||
        "😕 Não consegui responder agora porque as IAs disponíveis falharam. Tente novamente daqui a pouco.",

    aiSwitchMessage:
        process.env.AI_SWITCH_MESSAGE?.trim() ||
        "A inteligência atual não respondeu. Vou tentar outra opção…",

    allowedGroups: parseList(
        process.env.ALLOWED_GROUP_IDS,
        [
        "558288716678-1512007309@g.us", // Batataferson
        "558288350574-1632525568@g.us", // Conselho
        "120363314103396668@g.us", // Project Zomburros

        ]
    ),

    ownerId:
        process.env.BOT_OWNER_ID?.trim() ||
        "205716216393873@lid",

    memoryEnabled:
        process.env.MEMORY_ENABLED !== "false",

    privateMemoryEnabled:
        process.env.PRIVATE_MEMORY_ENABLED === "true",

    privateMemoryAuthorizedOnly:
        process.env.PRIVATE_MEMORY_AUTHORIZED_ONLY === "true",

    rememberAiByConversation:
        process.env.REMEMBER_AI_BY_CONVERSATION !== "false",

    requestTimeoutMs:
        Number(process.env.AI_TIMEOUT_MS) || 30000,

    rateLimitMs:
        Number(process.env.RATE_LIMIT_MS) || 3000,

    privateMode:
        ["off", "owner", "authorized", "all"].includes(process.env.PRIVATE_MODE)
            ? process.env.PRIVATE_MODE
            : "all",

    privateOwnerWaitMs:
        Number(process.env.PRIVATE_OWNER_WAIT_MS) || 60000
};

export function validateBotConfig(config = BOT_CONFIG) {
    const errors = [];

    if (!config.mentionId?.includes("@")) {
        errors.push("BOT_MENTION_ID inválido");
    }

    if (!config.ownerId?.includes("@")) {
        errors.push("BOT_OWNER_ID inválido");
    }

    if (!Array.isArray(config.allowedGroups)) {
        errors.push("ALLOWED_GROUP_IDS inválido");
    }

    if (errors.length) {
        throw new Error(`Configuração inválida: ${errors.join(", ")}`);
    }

    return config;
}
