import "dotenv/config";

import {
    buildPrompt
} from "../promptBuilder.js";
import { BOT_CONFIG } from "../../config/botConfig.js";


const apiKey =
    process.env.OPENROUTER_API_KEY?.trim();


console.log(
    "OpenRouter Key carregada:",
    apiKey ? "SIM ✅" : "NÃO ❌"
);


export const isConfigured = Boolean(apiKey);


export async function generateResponse(data) {

    if (!apiKey) {
        const error = new Error("OpenRouter não configurado.");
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
    // CHAMA O OPENROUTER
    // =========================

    try {

        const response =
            await fetch(
                "https://openrouter.ai/api/v1/chat/completions",
                {
                    method: "POST",

                    signal: AbortSignal.timeout(
                        BOT_CONFIG.requestTimeoutMs
                    ),

                    headers: {
                        "Authorization":
                            `Bearer ${apiKey}`,

                        "Content-Type":
                            "application/json"
                    },

                    body: JSON.stringify({

                        model:
                            "openrouter/free",

                        messages: [
                            {
                                role: "user",
                                content: input
                            }
                        ],

                        max_tokens: 300
                    })
                }
            );


        // =========================
        // ERRO HTTP
        // =========================

        if (!response.ok) {

            const error = new Error(
                `OpenRouter respondeu com HTTP ${response.status}.`
            );


            error.status =
                response.status;


            throw error;
        }


        // =========================
        // RESPOSTA
        // =========================

        const dataResponse =
            await response.json();


        const text =
            dataResponse?.choices?.[0]
                ?.message?.content
                ?.trim();


        if (!text) {

            const error = new Error(
                "O OpenRouter retornou uma resposta vazia."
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
            "❌ Erro ao chamar OpenRouter:"
        );


        console.error(
            `Status: ${status ?? "desconhecido"} - ${
                error?.message ??
                "erro desconhecido"
            }`
        );


        // Erro de rede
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
            "openrouter";


        throw error;
    }
}
