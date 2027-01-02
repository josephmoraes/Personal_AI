import "dotenv/config";
import Groq from "groq-sdk";
import { buildPrompt } from "../promptBuilder.js";
import { getProviderKey } from "../providerKeys.js";

export const isConfigured = () => Boolean(getProviderKey("GROQ_API_KEY"));
function getClient() {
    const apiKey = getProviderKey("GROQ_API_KEY");
    return apiKey ? new Groq({ apiKey }) : null;
}

export async function listGroqModels() {
    const groq = getClient();
    if (!groq) {
        throw new Error("Groq não configurado.");
    }
    const models =
        await groq.models.list();

    return models.data.map(
        model => model.id
    );
}


export async function generateResponse(data) {
    const groq = getClient();
    if (!groq) {
        const error = new Error("Groq não configurado.");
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
    // CHAMA O GROQ
    // =========================

    try {

        const response =
            await groq.chat.completions.create({

                model:
                    "qwen/qwen3.8-27b",

                messages: [
                    {
                        role: "user",
                        content: input
                    }
                ],

                reasoning_effort: "none",

                temperature: 0.7,
                top_p: 0.8,

                max_tokens: 300
            });


        const text =
            response.choices?.[0]
                ?.message?.content
                ?.trim();


        if (!text) {

            const error = new Error(
                "O Groq retornou uma resposta vazia."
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
            "❌ Erro ao chamar Groq:"
        );

        console.error(
            `Status: ${status ?? "desconhecido"} - ${
                error?.message ?? "erro desconhecido"
            }`
        );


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
            "groq";

        throw error;
    }
}
