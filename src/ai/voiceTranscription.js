import Groq from "groq-sdk";
import { getProviderKey } from "./providerKeys.js";

export async function transcribeWithGroq(bytes, mimeType) {
    const apiKey = getProviderKey("GROQ_API_KEY");
    if (!apiKey) throw new Error("Groq não configurado.");
    const types = { "audio/webm": "webm", "audio/mp4": "mp4", "audio/wav": "wav", "audio/ogg": "ogg" };
    const extension = types[mimeType];
    if (!extension) throw new Error("Formato de áudio não suportado.");
    const file = new File([bytes], `fala.${extension}`, { type: mimeType });
    const groq = new Groq({ apiKey });
    const result = await groq.audio.transcriptions.create({
        file, model: "whisper-large-v3-turbo", language: "pt", response_format: "json"
    }, { timeout: 12000, maxRetries: 0 });
    const transcript = result.text?.trim();
    if (!transcript) throw new Error("Não foi possível transcrever o áudio.");
    return transcript;
}
