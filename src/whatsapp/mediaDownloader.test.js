import test from "node:test";
import assert from "node:assert/strict";

import {
    downloadMedia,
    MAX_AUDIO_SECONDS
} from "./mediaDownloader.js";

test("recusa áudio com mais de 30 segundos antes do download", async () => {
    await assert.rejects(
        downloadMedia({
            type: "audio",
            durationSeconds: MAX_AUDIO_SECONDS + 1,
            message: {
                mediaKey: Buffer.from("não deve ser usado")
            }
        }),
        error => error.code === "AUDIO_TOO_LONG"
    );
});
