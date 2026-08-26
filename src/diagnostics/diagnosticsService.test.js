import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { MEMORY_FILE } from "../memory/persistentMemory.js";

test("diagnóstico e persistência compartilham um caminho absoluto", () => {
    const testDirectory = path.dirname(fileURLToPath(import.meta.url));
    const expectedPath = path.resolve(
        testDirectory,
        "../../data/memory.json"
    );

    assert.equal(path.isAbsolute(MEMORY_FILE), true);
    assert.equal(MEMORY_FILE, expectedPath);
});
