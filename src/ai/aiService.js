import {
    generateResponse as generateGeminiResponse,
    isConfigured as isGeminiConfigured
} from "./providers/geminiProvider.js";

import {
    generateResponse as generateGroqResponse,
    isConfigured as isGroqConfigured
} from "./providers/groqProvider.js";

import {
    generateResponse as generateOpenRouterResponse,
    isConfigured as isOpenRouterConfigured
} from "./providers/openRouterProvider.js";
import { ASSISTANT_CONFIG } from "../config/assistantConfig.js";
import {
    applyProviderOrder,
    getProviderPreference,
    orderProviders,
    providerIsEnabled
} from "./providerPreference.js";
import { recordProviderResult } from "../telemetry/telemetryStore.js";

function withTimeout(promise, timeoutMs, providerName) {
    let timeoutId;

    const timeout = new Promise((_, reject) => {
        timeoutId = setTimeout(() => {
            const error = new Error(
                `${providerName} excedeu o limite de ${timeoutMs}ms.`
            );
            error.code = "AI_TIMEOUT";
            error.fallbackAllowed = true;
            reject(error);
        }, timeoutMs);
    });

    return Promise.race([promise, timeout])
        .finally(() => clearTimeout(timeoutId));
}


const providers = [
    {
        id: "gemini",
        name: "Gemini",
        model: "gemini-3.6-flash",
        generate: generateGeminiResponse,
        configured: isGeminiConfigured,
        supportsMedia: true
    },
    {
        id: "groq",
        name: "Groq",
        model: "qwen/qwen3.8-27b",
        generate: generateGroqResponse,
        configured: isGroqConfigured
    },
    {
        id: "openrouter",
        name: "OpenRouter",
        model: "openrouter/free",
        generate: generateOpenRouterResponse,
        configured: isOpenRouterConfigured
    }
];


export async function generateResponse(data) {

    const configuredProviders =
        providers.filter(provider =>
            provider.configured() &&
            providerIsEnabled(provider.id) &&
            (!data.media || provider.supportsMedia)
        );

    const preference = ASSISTANT_CONFIG.rememberAiByConversation
        ? data.providerPreference ?? getProviderPreference(data.chatId)
        : "automatic";

    return generateResponseWithProviders(
        data,
        orderProviders(applyProviderOrder(configuredProviders), preference)
    );
}


export async function generateResponseWithProviders(
    data,
    providersToUse
) {

    if (!providersToUse?.length) {
        const error = new Error("Nenhum provedor de IA está configurado.");
        error.code = "NO_AI_PROVIDER";
        throw error;
    }

    for (const [index, provider] of providersToUse.entries()) {
        const startedAt = Date.now();
        try {

            console.log(
                `🤖 Tentando ${provider.name}...`
            );


            const response =
                await withTimeout(
                    provider.generate(data),
                    ASSISTANT_CONFIG.requestTimeoutMs,
                    provider.name
                );


            const duration =
                Date.now() - startedAt;


            console.log(
                `✅ ${provider.name} respondeu em ${duration}ms.`
            );

            recordProviderResult({ id: provider.id, name: provider.name, model: provider.model, duration, success: true });
            await data.onProviderResult?.({ provider: provider.id, providerName: provider.name, duration, success: true });


            return response;


        } catch (error) {

            const duration = Date.now() - startedAt;
            recordProviderResult({ id: provider.id, name: provider.name, model: provider.model, duration, success: false, error: error?.message });
            await data.onProviderResult?.({ provider: provider.id, providerName: provider.name, duration, success: false, error: error?.message });

            console.error(
                `❌ ${provider.name} falhou: ${
                    error?.message ??
                    "erro desconhecido"
                }`
            );


            if (!error?.fallbackAllowed) {
                throw error;
            }


            console.log(
                `🔄 ${provider.name} permitiu fallback. Código: ${
                    error?.code ??
                    error?.status ??
                    "SEM_CODIGO"
                }`
            );

            const nextProvider =
                providersToUse[index + 1];

            if (nextProvider && data.onProviderFallback) {
                try {
                    await data.onProviderFallback({
                        failedProvider: provider.name,
                        nextProvider: nextProvider.name
                    });
                } catch (notificationError) {
                    console.error(
                        "⚠️ Não foi possível avisar sobre o fallback:",
                        notificationError?.message ?? notificationError
                    );
                }
            }
        }
    }


    const finalError = new Error(
        "Todas as IAs disponíveis falharam."
    );


    finalError.code =
        "ALL_PROVIDERS_FAILED";


    throw finalError;
}
