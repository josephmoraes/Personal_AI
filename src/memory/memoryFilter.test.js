import test from "node:test";
import assert from "node:assert/strict";

import { shouldRemember } from "./memoryFilter.js";

test("ignora mensagens triviais e comandos administrativos", () => {
    assert.equal(shouldRemember({ text: "bom dia" }), false);
    assert.equal(shouldRemember({ text: "testar gemini" }), false);
});

test("aceita informação útil", () => {
    assert.equal(
        shouldRemember({ text: "Eu trabalho com desenvolvimento web" }),
        true
    );
});
