export const BOT_COMMANDS = [
    {
        id: "commands:list",
        usage: "comandos",
        aliases: ["listar comandos", "ajuda"],
        description: "Lista todos os comandos disponíveis.",
        ownerOnly: false
    },
    {
        id: "ai:all",
        usage: "testar ia",
        aliases: ["testar ias"],
        description: "Testa todos os provedores de IA.",
        ownerOnly: true
    },
    {
        id: "ai:gemini",
        usage: "testar gemini",
        aliases: [],
        description: "Testa o provedor Gemini.",
        ownerOnly: true
    },
    {
        id: "ai:groq",
        usage: "testar groq",
        aliases: [],
        description: "Testa o provedor Groq.",
        ownerOnly: true
    },
    {
        id: "ai:openrouter",
        usage: "testar openrouter",
        aliases: ["testar open router"],
        description: "Testa o provedor OpenRouter.",
        ownerOnly: true
    },
    {
        id: "ai:fallback",
        usage: "testar fallback",
        aliases: [],
        description: "Testa a sequência de fallback das IAs.",
        ownerOnly: true
    },
    {
        id: "ai:groq_models",
        usage: "listar modelos groq",
        aliases: ["modelos groq"],
        description: "Lista os modelos disponíveis no Groq.",
        ownerOnly: true
    },
    {
        id: "memory:status",
        usage: "a memória está funcionando?",
        aliases: [],
        description: "Exibe o diagnóstico da memória persistente.",
        ownerOnly: true
    },
    {
        id: "memory:view",
        usage: "minha memória",
        aliases: ["o que você lembra de mim"],
        description: "Mostra as informações salvas sobre você.",
        ownerOnly: false
    },
    {
        id: "memory:delete",
        usage: "apagar minha memória",
        aliases: ["esquecer de mim"],
        description: "Apaga as informações do proprietário na memória persistente.",
        ownerOnly: true
    },
    {
        id: "provider:gemini",
        usage: "usar gemini",
        aliases: [],
        description: "Prioriza Gemini nesta conversa, mantendo o fallback.",
        ownerOnly: true
    },
    {
        id: "provider:groq",
        usage: "usar groq",
        aliases: [],
        description: "Prioriza Groq nesta conversa, mantendo o fallback.",
        ownerOnly: true
    },
    {
        id: "provider:openrouter",
        usage: "usar openrouter",
        aliases: ["usar open router"],
        description: "Prioriza OpenRouter nesta conversa, mantendo o fallback.",
        ownerOnly: true
    },
    {
        id: "provider:automatic",
        usage: "usar ia automática",
        aliases: ["usar ia automatica"],
        description: "Restaura a ordem automática das IAs.",
        ownerOnly: true
    },
    {
        id: "provider:status",
        usage: "qual ia está ativa?",
        aliases: ["qual ia esta ativa"],
        description: "Mostra a IA priorizada nesta conversa.",
        ownerOnly: true
    },
    {
        id: "groups:list",
        usage: "listar grupos autorizados",
        aliases: ["grupos autorizados"],
        description: "Lista os IDs dos grupos autorizados.",
        ownerOnly: true
    },
    {
        id: "groups:add",
        usage: "autorizar grupo <id>",
        aliases: [],
        description: "Autoriza um grupo pelo ID informado.",
        ownerOnly: true
    },
    {
        id: "groups:remove",
        usage: "remover este grupo",
        aliases: [],
        description: "Remove o grupo atual da lista de autorizados.",
        ownerOnly: true
    },
    {
        id: "contacts:list",
        usage: "listar contatos privados",
        aliases: ["contatos privados"],
        description: "Lista contatos autorizados, bloqueados e pendentes.",
        ownerOnly: true
    },
    {
        id: "contacts:add",
        usage: "autorizar contato <id>",
        aliases: [],
        description: "Autoriza um contato a conversar com o bot no privado.",
        ownerOnly: true
    },
    {
        id: "contacts:block",
        usage: "bloquear contato <id>",
        aliases: [],
        description: "Bloqueia um contato no privado.",
        ownerOnly: true
    },
    {
        id: "contacts:remove",
        usage: "remover contato <id>",
        aliases: [],
        description: "Revoga a autorização de um contato privado.",
        ownerOnly: true
    }
];

function normalizeCommand(text) {
    return text
        ?.normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[?!.,;:]+/g, " ")
        .replace(/\s+/g, " ")
        .trim() ?? "";
}

export function isCommandListRequest(text) {
    const normalized = normalizeCommand(text);

    return [
        "comandos",
        "/comandos",
        "listar comandos",
        "liste os comandos",
        "mostrar comandos",
        "mostre os comandos",
        "quais os comandos",
        "quais sao os comandos",
        "ajuda",
        "/ajuda",
        "help",
        "/help"
    ].includes(normalized);
}

export function detectCommand(text) {
    const normalized = normalizeCommand(text);

    if (isCommandListRequest(text)) {
        return BOT_COMMANDS.find(command => command.id === "commands:list");
    }

    if (normalized.startsWith("autorizar grupo ")) {
        return BOT_COMMANDS.find(command => command.id === "groups:add");
    }

    const dynamicContactCommands = {
        "autorizar contato ": "contacts:add",
        "bloquear contato ": "contacts:block",
        "remover contato ": "contacts:remove"
    };

    for (const [prefix, commandId] of Object.entries(dynamicContactCommands)) {
        if (normalized.startsWith(prefix)) {
            return BOT_COMMANDS.find(command => command.id === commandId);
        }
    }

    return BOT_COMMANDS.find(command =>
        [command.usage, ...command.aliases]
            .map(normalizeCommand)
            .includes(normalized)
    ) ?? null;
}

export function formatCommandList({ isOwner = false } = {}) {
    const visibleCommands = BOT_COMMANDS.filter(
        command => isOwner || !command.ownerOnly
    );

    const lines = visibleCommands.map(command => {
        const restriction = command.ownerOnly
            ? " 🔒"
            : "";

        const aliases = command.aliases.length
            ? `\n   Também aceita: ${command.aliases.join(", ")}`
            : "";

        return `• ${command.usage}${restriction}\n   ${command.description}${aliases}`;
    });

    const ownerNote = isOwner
        ? "\n\n🔒 Comando exclusivo do proprietário."
        : "\n\nAlguns comandos administrativos são visíveis apenas para o proprietário.";

    return `📋 *Comandos do bot*\n\n${lines.join("\n\n")}${ownerNote}`;
}
