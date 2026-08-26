import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

export function getAllMemory() {
    return loadMemory();
}

const MODULE_DIR = path.dirname(
    fileURLToPath(import.meta.url)
);

const MEMORY_DIR = path.resolve(
    MODULE_DIR,
    "../../data"
);
export const MEMORY_FILE = path.join(
    MEMORY_DIR,
    "memory.json"
);


// =========================
// GARANTE ARQUIVO
// =========================

function ensureMemoryFile() {
    if (!fs.existsSync(MEMORY_DIR)) {
        fs.mkdirSync(MEMORY_DIR, {
            recursive: true
        });
    }

    if (!fs.existsSync(MEMORY_FILE)) {
        fs.writeFileSync(
            MEMORY_FILE,
            JSON.stringify({}, null, 2),
            "utf8"
        );
    }
}


// =========================
// CARREGA MEMÓRIA
// =========================

function loadMemory() {
    ensureMemoryFile();

    try {
        const data =
            fs.readFileSync(
                MEMORY_FILE,
                "utf8"
            );

        return JSON.parse(data);

    } catch (error) {
        console.error(
            "❌ Erro ao carregar memória persistente:",
            error.message
        );

        try {
            if (fs.existsSync(MEMORY_FILE)) {
                fs.copyFileSync(
                    MEMORY_FILE,
                    `${MEMORY_FILE}.corrupt-${Date.now()}`
                );
            }
        } catch (backupError) {
            console.error(
                "❌ Não foi possível preservar a memória corrompida:",
                backupError.message
            );
        }

        return {};
    }
}


// =========================
// SALVA MEMÓRIA
// =========================

function saveMemory(memory) {
    ensureMemoryFile();

    try {
        const temporaryFile =
            `${MEMORY_FILE}.${process.pid}.tmp`;

        fs.writeFileSync(
            temporaryFile,
            JSON.stringify(
                memory,
                null,
                2
            ),
            "utf8"
        );

        fs.renameSync(
            temporaryFile,
            MEMORY_FILE
        );

    } catch (error) {
        console.error(
            "❌ Erro ao salvar memória persistente:",
            error.message
        );
    }
}


// =========================
// BUSCA MEMÓRIA DO GRUPO
// =========================

export function getGroupMemory(chatId) {
    if (!chatId) {
        return null;
    }

    const memory =
        loadMemory();

    return memory[chatId] ?? null;
}


// =========================
// SALVA MEMÓRIA DO GRUPO
// =========================

export function saveGroupMemory(
    chatId,
    groupMemory
) {
    if (!chatId || !groupMemory) {
        return;
    }

    const memory =
        loadMemory();

    memory[chatId] =
        groupMemory;

    saveMemory(memory);
}

export function getPersonMemory(
    chatId,
    senderId,
    senderName = null
) {
    if (!chatId || !senderId) {
        return {
            summary: [],
            memories: []
        };
    }

    const memory =
        loadMemory();

    const group =
        memory?.[chatId];


    // =========================
    // NOVO FORMATO
    // senderId como chave
    // =========================

    let person =
        group?.people?.[senderId];


    // =========================
    // COMPATIBILIDADE
    // COM MEMÓRIA ANTIGA
    // =========================

    if (
        !person &&
        senderName
    ) {
        person =
            group?.people?.[senderName];
    }


    if (!person) {
        return {
            summary: [],
            memories: []
        };
    }


    return {
        summary:
            Array.isArray(person.summary)
                ? [...person.summary]
                : [],

        memories:
            Array.isArray(person.memories)
                ? [...person.memories]
                : []
    };
}

export function getGroupContext(chatId) {
    if (!chatId) {
        return null;
    }

    const memory =
        loadMemory();

    const group =
        memory?.[chatId];

    if (!group) {
        return null;
    }

    return {
        groupName:
            group.groupName ?? null,

        peopleCount:
            Object.keys(
                group.people ?? {}
            ).length
    };
}

export function deletePersonMemory(chatId, senderId, senderName = null) {
    if (!chatId || !senderId) {
        return false;
    }

    const memory = loadMemory();
    const people = memory?.[chatId]?.people;

    if (!people) {
        return false;
    }

    let deleted = false;

    for (const key of [senderId, senderName].filter(Boolean)) {
        if (Object.hasOwn(people, key)) {
            delete people[key];
            deleted = true;
        }
    }

    if (deleted) {
        saveMemory(memory);
    }

    return deleted;
}
