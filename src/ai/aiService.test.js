import test from "node:test";
import assert from "node:assert/strict";

import { generateResponseWithProviders } from "./aiService.js";

test("informa quando não há provedor configurado", async () => {
    await assert.rejects(
        generateResponseWithProviders({}, []),
        error => error.code === "NO_AI_PROVIDER"
    );
});

test("usa fallback quando o primeiro provedor permite", async () => {
    const providers = [
        {
            name: "primário",
            async generate() {
                const error = new Error("indisponível");
                error.fallbackAllowed = true;
                throw error;
            }
        },
        {
            name: "reserva",
            async generate() {
                return "OK";
            }
        }
    ];

    assert.equal(
        await generateResponseWithProviders({}, providers),
        "OK"
    );
});

test("avisa quando troca para o próximo provedor", async () => {
    const notifications = [];
    const providers = [
        {
            name: "Gemini",
            async generate() {
                const error = new Error("indisponível");
                error.fallbackAllowed = true;
                throw error;
            }
        },
        {
            name: "Groq",
            async generate() {
                return "Resposta da reserva";
            }
        }
    ];

    const response = await generateResponseWithProviders(
        {
            async onProviderFallback(notification) {
                notifications.push(notification);
            }
        },
        providers
    );

    assert.equal(response, "Resposta da reserva");
    assert.deepEqual(notifications, [
        {
            failedProvider: "Gemini",
            nextProvider: "Groq"
        }
    ]);
});

test("falha no aviso não impede o uso da IA reserva", async () => {
    const providers = [
        {
            name: "Gemini",
            async generate() {
                const error = new Error("indisponível");
                error.fallbackAllowed = true;
                throw error;
            }
        },
        {
            name: "Groq",
            async generate() {
                return "OK";
            }
        }
    ];

    const response = await generateResponseWithProviders(
        {
            async onProviderFallback() {
                throw new Error("WhatsApp indisponível");
            }
        },
        providers
    );

    assert.equal(response, "OK");
});

test("retorna erro final quando todos os provedores falham", async () => {
    const providers = ["Gemini", "Groq"].map(name => ({
        name,
        async generate() {
            const error = new Error("indisponível");
            error.fallbackAllowed = true;
            throw error;
        }
    }));

    await assert.rejects(
        generateResponseWithProviders({}, providers),
        error => error.code === "ALL_PROVIDERS_FAILED"
    );
});
