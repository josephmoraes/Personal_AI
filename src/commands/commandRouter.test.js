import test from "node:test";
import assert from "node:assert/strict";

import { executeCommand } from "./commandRouter.js";

test("impede usuário comum de apagar a própria memória", async () => {
    const result = await executeCommand({
        text: "apagar minha memória",
        chatId: "grupo@g.us",
        senderId: "pessoa@lid",
        senderName: "Pessoa",
        groupName: "Grupo",
        isOwner: false
    });

    assert.deepEqual(result, {
        handled: true,
        response: "🔒 Este comando é exclusivo do proprietário."
    });
});
