import {
    getGroupMemory,
    saveGroupMemory
} from "./persistentMemory.js";

import {
    shouldRemember
} from "./memoryFilter.js";

import {
    extractFacts,
    normalizeFact
} from "./factExtractor.js";


const MAX_MEMORIES_PER_PERSON = 10;

const SINGLE_VALUE_CATEGORIES =
    new Set([
        "name",
        "city",
        "work",
        "study",
        "identity",
        "birthday",
        "birthplace"
    ]);

const CATEGORY_PREFIXES = {
    name: "Nome:",
    city: "Mora em ",
    work: "Trabalha ",
    study: "Estuda ",
    identity: "É ",
    birthday: "Aniversário:",
    birthplace: "Nasceu em "
};


// =========================
// PROCESSA POSSÍVEL MEMÓRIA
// =========================

export function processMemory({
    chatId,
    groupName,
    message
}) {
    if (!chatId || !message) {
        return;
    }

    if (!shouldRemember(message)) {
        return;
    }


    const senderId =
        message.senderId;

    const senderName =
        message.senderName ??
        "Desconhecido";

    const text =
        message.text?.trim();


    if (!senderId) {
        return;
    }

    if (!text) {
        return;
    }

    const extractedFacts =
        extractFacts(text);

    if (!extractedFacts.length) {
        return;
    }


    // =========================
    // CARREGA MEMÓRIA DO GRUPO
    // =========================

    const groupMemory =
        getGroupMemory(chatId) ?? {
            groupName:
                groupName ??
                "Desconhecido",

            people: {}
        };


    if (groupName) {
        groupMemory.groupName =
            groupName;
    }


    if (!groupMemory.people) {
        groupMemory.people = {};
    }


    // =========================
    // MIGRA MEMÓRIA ANTIGA
    // NOME -> ID
    // =========================

    const oldPerson =
        groupMemory.people[
            senderName
        ];

    const currentPerson =
        groupMemory.people[
            senderId
        ];


    if (
        !currentPerson &&
        oldPerson
    ) {
        console.log(
            `🔄 Migrando memória de ${senderName} para ${senderId}`
        );


        groupMemory.people[
            senderId
        ] = {
            name:
                senderName,

            summary:
                Array.isArray(
                    oldPerson.summary
                )
                    ? [
                        ...oldPerson.summary
                    ]
                    : [],

            memories:
                Array.isArray(
                    oldPerson.memories
                )
                    ? [
                        ...oldPerson.memories
                    ]
                    : []
        };


        delete groupMemory.people[
            senderName
        ];


        // Salva imediatamente
        // a migração.

        saveGroupMemory(
            chatId,
            groupMemory
        );
    }


    // =========================
    // GARANTE PESSOA
    // =========================

    if (
        !groupMemory.people[
            senderId
        ]
    ) {
        groupMemory.people[
            senderId
        ] = {
            name:
                senderName,

            summary: [],

            memories: []
        };
    }


    const person =
        groupMemory.people[
            senderId
        ];


    // =========================
    // ATUALIZA NOME
    // =========================

    person.name =
        senderName;


    if (
        !Array.isArray(
            person.summary
        )
    ) {
        person.summary = [];
    }


    if (
        !Array.isArray(
            person.memories
        )
    ) {
        person.memories = [];
    }


    // =========================
    // ADICIONA APENAS FATOS CURTOS
    // =========================

    for (const { category, fact } of extractedFacts) {
        const normalized = normalizeFact(fact);
        const alreadyExists = person.memories.some(
            memory => normalizeFact(memory) === normalized
        );

        if (alreadyExists) {
            continue;
        }

        if (SINGLE_VALUE_CATEGORIES.has(category)) {
            const prefix = CATEGORY_PREFIXES[category];
            person.memories = person.memories.filter(
                memory => !memory.startsWith(prefix)
            );
        }

        person.memories.push(fact);
    }


    // =========================
    // LIMITE DE SEGURANÇA
    // =========================

    if (
        person.memories.length >
        MAX_MEMORIES_PER_PERSON
    ) {
        person.memories =
            person.memories.slice(
                -MAX_MEMORIES_PER_PERSON
            );
    }


    // =========================
    // SALVA
    // =========================

    saveGroupMemory(
        chatId,
        groupMemory
    );
}
