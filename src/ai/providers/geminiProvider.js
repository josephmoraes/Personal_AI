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

        const response =
            await ai.models.generateContent({
                model: "gemini-3.6-flash",

                contents,

                config: {
                    maxOutputTokens: 300,

                    thinkingConfig: {
                        thinkingLevel: "low"
                    }
                }
            });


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
