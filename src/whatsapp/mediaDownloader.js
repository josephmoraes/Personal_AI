import { downloadContentFromMessage } from "@whiskeysockets/baileys";

export const MAX_MEDIA_BYTES = (Number(process.env.MAX_MEDIA_MB) || 18) * 1024 * 1024;
export const MAX_AUDIO_SECONDS = Number(process.env.MAX_AUDIO_SECONDS) || 30;

function normalizeMimeType(media) {
    const mimeType = media.mimeType
        ?.split(";")[0]
        .trim()
        .toLowerCase();

    return mimeType || {
        image: "image/jpeg",
        audio: "audio/ogg",
        video: "video/mp4",
        document: "application/octet-stream"
    }[media.type];
}

export async function downloadMedia(media, maxBytes = MAX_MEDIA_BYTES) {
    if (!media?.message || !media?.type) {
        return null;
    }

    if (
        media.type === "audio" &&
        media.durationSeconds > MAX_AUDIO_SECONDS
    ) {
        const error = new Error("O áudio excede o limite de duração.");
        error.code = "AUDIO_TOO_LONG";
        throw error;
    }

    if (media.fileLength > maxBytes) {
        const error = new Error("A mídia excede o limite permitido.");
        error.code = "MEDIA_TOO_LARGE";
        throw error;
    }

    const stream = await downloadContentFromMessage(media.message, media.type);
    const chunks = [];
    let totalBytes = 0;

    for await (const chunk of stream) {
        const buffer = Buffer.from(chunk);
        totalBytes += buffer.length;

        if (totalBytes > maxBytes) {
            stream.destroy?.();
            const error = new Error("A mídia excede o limite permitido.");
            error.code = "MEDIA_TOO_LARGE";
            throw error;
        }

        chunks.push(buffer);
    }

    return {
        type: media.type,
        mimeType: normalizeMimeType(media),
        fileName: media.fileName,
        durationSeconds: media.durationSeconds,
        data: Buffer.concat(chunks)
    };
}
