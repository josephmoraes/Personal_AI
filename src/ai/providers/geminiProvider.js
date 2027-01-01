import "dotenv/config";
import { GoogleGenAI } from "@google/genai";
import { buildPrompt } from "../promptBuilder.js";

const apiKey =
    process.env.GEMINI_API_KEY?.trim();

console.log(
    "Gemini Key carregada:",
    apiKey ? "SIM ✅" : "NÃO ❌"
);

export const isConfigured = Boolean(apiKey);

const ai = apiKey
    ? new GoogleGenAI({ apiKey })
    : null;


export async function generateResponse(data) {

    if (!ai) {
        const error = new Error("Gemini não configurado.");
        error.code = "PROVIDER_NOT_CONFIGURED";
        error.fallbackAllowed = true;
        throw error;
    }

    // =========================
    // MONTA O PROMPT
    // =========================

    const input =
        buildPrompt(data);


    // =========================
    // CHAMA O GEMINI
    // =========================

    try {

        const contents = data.media
            ? [
                { text: input },
                {
                    inlineData: {
                        mimeType: data.media.mimeType,
                        data: data.media.data.toString("base64")
                    }
                }
            ]
            : input;

        const models = data.media
            ? ["gemini-3.8-flash", "gemini-3.6-flash"]
            : ["gemini-3.6-flash"];
        let response;
        for (const model of models) {
            const controller = new AbortController();
            const timer = data.media ? setTimeout(() => controller.abort(), 11000) : null;
            try {
                response = await ai.models.generateContent({
                    model,
                    contents,
                    config: {
                        abortSignal: controller.signal,
                        maxOutputTokens: 600,
                        thinkingConfig: { thinkingLevel: "low" }
                    }
                });
                break;
            } catch (error) {
                const status = error?.status ?? error?.response?.status ?? error?.code;
                if (model === models.at(-1) || (!controller.signal.aborted && ![429, 500, 502, 503, 504].includes(status))) throw error;
            } finally {
                if (timer) clearTimeout(timer);
            }
        }

        const text =
            response.text?.trim();


        if (!text) {

            const error = new Error(
                "O Gemini retornou uma resposta vazia."
            );

            error.code =
                "EMPTY_RESPONSE";

            error.fallbackAllowed =
                true;

            throw error;
        }


        return text;


    } catch (error) {

        const status =
            error?.status ??
            error?.response?.status ??
            error?.code;


        console.error(
            "❌ Erro ao chamar Gemini:"
        );

        console.error(
            `Status: ${status ?? "desconhecido"} - ${
                error?.message ?? "erro desconhecido"
            }`
        );


        // Erros em que outra IA
        // pode assumir automaticamente.

        const isNetworkError =
            error instanceof TypeError;


        if (
            status === 429 ||
            status === 500 ||
            status === 502 ||
            status === 503 ||
            status === 504 ||
            status === "EMPTY_RESPONSE" ||
            isNetworkError
        ) {

            error.fallbackAllowed =
                true;
        }


        error.provider =
            "gemini";

        throw error;
    }
}
