import {
    detectCommand,
    formatCommandList
} from "./commandRegistry.js";

import {
    testAIProviders,
    formatAIProviderResults,
    getGroqModelsDiagnostic,
    testAIFallback,
    formatAIFallbackResult
} from "../diagnostics/aiDiagnosticsService.js";

import { getMemoryDiagnostics } from "../diagnostics/diagnosticsService.js";
import {
    deletePersonMemory,
    getPersonMemory
} from "../memory/persistentMemory.js";
import {
    getProviderPreference,
    setProviderPreference
} from "../ai/providerPreference.js";
import {
    addAllowedGroup,
    listAllowedGroups,
    removeAllowedGroup
} from "../config/groupAccess.js";
import {
    authorizePrivateContact,
    blockPrivateContact,
    listPrivateContacts,
    removePrivateContact
} from "../config/privateAccess.js";

const AI_TARGETS = {
    "ai:all": "all",
    "ai:gemini": "gemini",
    "ai:groq": "groq",
    "ai:openrouter": "openrouter"
};

export async function executeCommand({
    text,
    chatId,
    senderId,
    senderName,
    groupName,
    isOwner
}) {
    const command = detectCommand(text);

    if (!command) {
        return { handled: false };
    }

    if (command.ownerOnly && !isOwner) {
        return {
            handled: true,
            response: "🔒 Este comando é exclusivo do proprietário."
        };
    }

    if (command.id === "commands:list") {
        return {
            handled: true,
            response: formatCommandList({ isOwner })
        };
    }

    if (AI_TARGETS[command.id]) {
        const results = await testAIProviders(AI_TARGETS[command.id]);
        return {
            handled: true,
            response: formatAIProviderResults(results)
        };
    }

    if (command.id === "ai:groq_models") {
        return { handled: true, response: await getGroqModelsDiagnostic() };
    }

    if (command.id === "ai:fallback") {
        return {
            handled: true,
            response: formatAIFallbackResult(await testAIFallback())
        };
    }

    if (command.id === "memory:status") {
        const diagnostics = getMemoryDiagnostics(chatId);
        const response = diagnostics.active
            ? [
                "✅ Memória persistente ativa.",
                `Grupo: ${diagnostics.groupName ?? groupName ?? "Desconhecido"}`,
                `Pessoas registradas: ${diagnostics.peopleCount}`,
                `Memórias salvas: ${diagnostics.memoryCount}`
            ].join("\n")
            : `❌ Memória indisponível.${diagnostics.error ? `\nErro: ${diagnostics.error}` : ""}`;

        return { handled: true, response };
    }

    if (command.id === "memory:view") {
        const memory = getPersonMemory(chatId, senderId, senderName);
        const items = [...memory.summary, ...memory.memories];

        return {
            handled: true,
            response: items.length
                ? `🧠 Isto é o que lembro sobre você:\n\n${items.map(item => `• ${item}`).join("\n")}`
                : "🧠 Não tenho nenhuma informação salva sobre você."
        };
    }

    if (command.id === "memory:delete") {
        const deleted = deletePersonMemory(chatId, senderId, senderName);
        return {
            handled: true,
            response: deleted
                ? "✅ Apaguei as informações que estavam salvas sobre você."
                : "✅ Eu não tinha informações salvas sobre você."
        };
    }

    if (command.id.startsWith("provider:")) {
        const preference = command.id.split(":")[1];

        if (preference === "status") {
            const active = getProviderPreference(chatId);
            return {
                handled: true,
                response: active === "automatic"
                    ? "🤖 Ordem automática ativa: Gemini → Groq → OpenRouter."
                    : `🤖 ${active} está priorizada; as demais continuam como fallback.`
            };
        }

        setProviderPreference(chatId, preference);
        return {
            handled: true,
            response: preference === "automatic"
                ? "✅ Ordem automática das IAs restaurada."
                : `✅ ${preference} será a primeira IA tentada nesta conversa.`
        };
    }

    if (command.id === "groups:list") {
        const groups = listAllowedGroups();
        return {
            handled: true,
            response: groups.length
                ? `📱 Grupos autorizados:\n\n${groups.map(id => `• ${id}`).join("\n")}`
                : "📱 Nenhum grupo está autorizado."
        };
    }

    if (command.id === "groups:add") {
        const groupId = text.trim().split(/\s+/).at(-1);
        return {
            handled: true,
            response: addAllowedGroup(groupId)
                ? `✅ Grupo autorizado: ${groupId}`
                : "❌ ID inválido. O ID precisa terminar com @g.us."
        };
    }

    if (command.id === "groups:remove") {
        if (!chatId?.endsWith("@g.us")) {
            return {
                handled: true,
                response: "❌ Use este comando dentro do grupo que deseja remover."
            };
        }

        return {
            handled: true,
            response: removeAllowedGroup(chatId)
                ? "✅ Este grupo foi removido da lista de autorizados."
                : "ℹ️ Este grupo já não estava autorizado."
        };
    }

    if (command.id === "contacts:list") {
        const contacts = listPrivateContacts();
        const format = (title, items) => [
            title,
            items.length
                ? items.map(contact =>
                    `• ${contact.name ?? "Sem nome"} — ${contact.id}`
                ).join("\n")
                : "• Nenhum"
        ].join("\n");

        return {
            handled: true,
            response: [
                format("✅ Autorizados", contacts.allowed),
                format("⏳ Pendentes", contacts.pending),
                format("🚫 Bloqueados", contacts.blocked)
            ].join("\n\n")
        };
    }

    if (command.id.startsWith("contacts:")) {
        const contactId = text.trim().split(/\s+/).at(-1);

        if (command.id === "contacts:add") {
            return {
                handled: true,
                response: authorizePrivateContact(contactId)
                    ? `✅ Contato autorizado: ${contactId}`
                    : "❌ ID inválido. Use um ID terminado em @lid ou @s.whatsapp.net."
            };
        }

        if (command.id === "contacts:block") {
            return {
                handled: true,
                response: blockPrivateContact(contactId)
                    ? `🚫 Contato bloqueado: ${contactId}`
                    : "❌ Não foi possível bloquear esse ID."
            };
        }

        return {
            handled: true,
            response: removePrivateContact(contactId)
                ? `✅ Autorização removida: ${contactId}`
                : "ℹ️ Esse contato não estava autorizado."
        };
    }

    return { handled: false };
}
