// Configuração do assistente local.
import "dotenv/config";

export const ASSISTANT_CONFIG = {
    rememberAiByConversation: process.env.REMEMBER_AI_BY_CONVERSATION !== "false",
    requestTimeoutMs: Number(process.env.AI_TIMEOUT_MS) || 30000
};
