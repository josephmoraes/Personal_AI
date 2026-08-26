import fs from "fs";

import {
    getAllMemory,
    MEMORY_FILE
} from "../memory/persistentMemory.js";


export function getMemoryDiagnostics(chatId) {
    const fileExists =
        fs.existsSync(MEMORY_FILE);

    if (!fileExists) {
        return {
            active: false,
            fileExists: false,
            peopleCount: 0,
            memoryCount: 0
        };
    }

    try {
        const memory =
            getAllMemory();

        const group =
            memory?.[chatId];

        if (!group) {
            return {
                active: true,
                fileExists: true,
                peopleCount: 0,
                memoryCount: 0
            };
        }

        const people =
            group.people ?? {};

        const peopleCount =
            Object.keys(people).length;

        const memoryCount =
            Object.values(people)
                .reduce(
                    (total, person) => {
                        return (
                            total +
                            (
                                person?.memories
                                    ?.length ?? 0
                            )
                        );
                    },
                    0
                );

        return {
            active: true,
            fileExists: true,
            groupName:
                group.groupName ?? null,
            peopleCount,
            memoryCount
        };

    } catch (error) {
        return {
            active: false,
            fileExists: true,
            error:
                error?.message ??
                "Erro desconhecido"
        };
    }
}
