import test from "node:test";
import assert from "node:assert/strict";

import { validateBotConfig } from "./botConfig.js";

test("aceita uma configuração válida", () => {
    const config = {
        mentionId: "123@lid",
        ownerId: "456@lid",
        allowedGroups: []
    };

    assert.equal(validateBotConfig(config), config);
});

test("rejeita IDs inválidos", () => {
    assert.throws(
        () => validateBotConfig({
            mentionId: "invalido",
            ownerId: "456@lid",
            allowedGroups: []
        }),
        /BOT_MENTION_ID inválido/
    );
});
