export function isMemoryDiagnosticQuestion(
    text
) {
    if (!text) {
        return false;
    }

    const normalized =
        text.toLowerCase();

    const mentionsMemory =
        normalized.includes("memória") ||
        normalized.includes("memoria");

    const diagnosticTerms = [
        "salvando",
        "salvar",
        "registrando",
        "registrar",
        "funcionando",
        "guardando",
        "guardar",
        "quantas",
        "quantos",
        "lembra",
        "lembrando"
    ];

    return (
        mentionsMemory &&
        diagnosticTerms.some(
            term =>
                normalized.includes(term)
        )
    );
}

// =========================
// DIAGNÓSTICO DE IA
// =========================

export function getAIDiagnosticCommand(
    text
) {
    if (!text) {
        return null;
    }

    const normalized =
        text
            .toLowerCase()
            .trim();

    // Testa todas as IAs
    if (
        normalized.includes("testar ia") ||
        normalized.includes("testar ias")
    ) {
        return "all";
    }

    if (
        normalized.includes("testar fallback")
    ) {
        return "fallback";
    }

    // Gemini
    if (
        normalized.includes("testar gemini")
    ) {
        return "gemini";
    }

    // Groq
    if (
        normalized.includes("testar groq")
    ) {
        return "groq";
    }

    // OpenRouter
    if (
        normalized.includes("testar openrouter") ||
        normalized.includes("testar open router")
    ) {
        return "openrouter";
    }

    // Listar modelos Groq
    if (
        normalized.includes("modelos groq") ||
        normalized.includes("listar modelos groq")
    ) {
        return "groq_models";
    }

    return null;
}
