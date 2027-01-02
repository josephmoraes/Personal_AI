import {
    generateResponse as generateGeminiResponse
} from "../ai/providers/geminiProvider.js";

import {
    generateResponse as generateGroqResponse,
    listGroqModels
} from "../ai/providers/groqProvider.js";

import {
    generateResponse as generateOpenRouterResponse
} from "../ai/providers/openRouterProvider.js";

import {
    generateResponseWithProviders
} from "../ai/aiService.js";
import { providerIsEnabled } from "../ai/providerPreference.js";

const providers = [
    {
        id: "gemini",
        name: "Gemini",
        generate: generateGeminiResponse
    },
    {
        id: "groq",
        name: "Groq",
        generate: generateGroqResponse
    },
    {
        id: "openrouter",
        name: "OpenRouter",
        generate: generateOpenRouterResponse
    }
];


// =========================
// TESTA PROVIDERS
// =========================

export async function testAIProviders(
    target = "all"
) {

    const results = [];


    const testData = {
        prompt:
            "Responda apenas com OK.",

        senderName:
            "Usuário",

        groupName:
            "Diagnóstico",

        recentMessages: [],

        personMemory: {
            summary: [],
            memories: []
        },

        groupMemory: null
    };


    // Decide quais providers
    // serão testados.

    const providersToTest =
        target === "all"
            ? providers
            : providers.filter(
                provider =>
                    provider.id === target
            );


    if (providersToTest.length === 0) {
        throw new Error(
            `Provider desconhecido: ${target}`
        );
    }


    for (
        const provider of providersToTest
    ) {
        if (!providerIsEnabled(provider.id)) {
            results.push({ id: provider.id, name: provider.name, success: false, duration: 0, error: "Provedor desativado." });
            continue;
        }

        const startedAt =
            Date.now();


        try {

            console.log(
                `🧪 Testando ${provider.name}...`
            );


            const response =
                await provider.generate(
                    testData
                );


            const duration =
                Date.now() - startedAt;

            console.log(
                `✅ ${provider.name} respondeu em ${duration}ms`
            );

            console.log(
                `💬 Resposta: ${response}`
            );

            results.push({
                id: provider.id,
                name: provider.name,
                success: true,
                duration,
                response
            });


        } catch (error) {

            const duration =
                Date.now() - startedAt;


            console.error(
                `❌ Teste do ${provider.name} falhou: ${
                    error?.message ??
                    "erro desconhecido"
                }`
            );


            results.push({
                id: provider.id,
                name: provider.name,
                success: false,
                duration,

                error:
                    error?.message ??
                    "Erro desconhecido"
            });
        }
    }


    return results;
}


// =========================
// FORMATA RESULTADO
// =========================

export function formatAIProviderResults(
    results
) {

    const lines = [
        "🧪 Diagnóstico das IAs",
        ""
    ];


    for (const result of results) {

        if (result.success) {

            lines.push(
                `✅ ${result.name}: funcionando`
            );

            lines.push(
                `⏱️ Tempo: ${result.duration}ms`
            );

        } else {

            lines.push(
                `❌ ${result.name}: falhou`
            );

            lines.push(
                `⏱️ Tempo: ${result.duration}ms`
            );

            if (result.error) {

                // Evita mandar erros gigantes
                // da API de IA.

                const shortError =
                    result.error.length > 150
                        ? result.error.slice(
                            0,
                            150
                        ) + "..."
                        : result.error;


                lines.push(
                    `⚠️ Erro: ${shortError}`
                );
            }
        }


        lines.push("");
    }


    return lines
        .join("\n")
        .trim();
}

export async function getGroqModelsDiagnostic() {

    try {

        const models =
            await listGroqModels();

        return [
            "🤖 Modelos disponíveis no Groq:",
            "",
            ...models.map(
                model => `- ${model}`
            )
        ].join("\n");

    } catch (error) {

        return (
            "❌ Não consegui listar os modelos do Groq.\n\n" +
            (error?.message ?? "Erro desconhecido")
        );
    }
}


export async function testAIFallback() {
    const attempts = [];

    const simulatedProviders = [
        {
            name: "Gemini",
            generate: async () => {
                attempts.push("Gemini");
                const error = new Error("Falha simulada");
                error.code = "SIMULATED_FAILURE";
                error.fallbackAllowed = true;
                throw error;
            }
        },
        {
            name: "Groq",
            generate: async () => {
                attempts.push("Groq");
                const error = new Error("Falha simulada");
                error.code = "SIMULATED_FAILURE";
                error.fallbackAllowed = true;
                throw error;
            }
        },
        {
            name: "OpenRouter",
            generate: async () => {
                attempts.push("OpenRouter");
                return "OK";
            }
        }
    ];

    const response = await generateResponseWithProviders(
        {},
        simulatedProviders
    );

    const success =
        response === "OK" &&
        attempts.join(" -> ") ===
            "Gemini -> Groq -> OpenRouter";

    return {
        success,
        attempts
    };
}


export function formatAIFallbackResult(result) {
    return [
        "🧪 Teste do fallback automático",
        "",
        result.success
            ? "✅ Fluxo funcionando"
            : "❌ Fluxo inesperado",
        `Ordem: ${result.attempts.join(" → ")}`,
        "",
        "As falhas foram simuladas; nenhuma API foi consumida."
    ].join("\n");
}
