export function buildPrompt({
    prompt,
    senderName,
    groupName,
    recentMessages = [],
    personMemory = {
        summary: [],
        memories: []
    },
    groupMemory = null,
    quotedText = null,
    quotedSenderId = null,
    media = null
}) {

    // =========================
    // CONVERSA RECENTE
    // =========================

    const conversationContext =
        recentMessages
            .map((message) => {
                const name =
                    message.senderName ??
                    "Desconhecido";

                const text =
                    message.text ?? "";

                return `${name}: ${text}`;
            })
            .join("\n");


    // =========================
    // RESUMO DA PESSOA
    // =========================

    const personSummary =
        personMemory?.summary?.length > 0
            ? personMemory.summary
                .map((item) => `- ${item}`)
                .join("\n")
            : "Nenhum padrão conhecido.";


    // =========================
    // MEMÓRIAS PERSISTENTES
    // =========================

    const persistentContext =
        personMemory?.memories?.length > 0
            ? personMemory.memories
                .map((item) => `- ${item}`)
                .join("\n")
            : "Nenhuma memória persistente recente.";


    // =========================
    // PROMPT FINAL
    // =========================

    return `
Você é Astra, o assistente pessoal do usuário. Quando perguntarem seu nome, apresente-se como Astra.

GRUPO:
${groupName ?? "Desconhecido"}

PESSOA FALANDO COM VOCÊ:
${senderName ?? "Desconhecido"}

PADRÕES CONHECIDOS SOBRE ESSA PESSOA:
${personSummary}

MEMÓRIAS PERSISTENTES RECENTES:
${persistentContext}

INFORMAÇÕES DO GRUPO:
Nome: ${groupMemory?.groupName ?? groupName ?? "Desconhecido"}
Pessoas registradas na memória: ${groupMemory?.peopleCount ?? 0}

MENSAGEM CITADA:
${quotedText ? `${quotedSenderId ?? "Pessoa desconhecida"}: ${quotedText}` : "Nenhuma mensagem citada."}

PERGUNTA ATUAL:
${prompt}

MÍDIA ANEXADA:
${media ? `Tipo: ${media.type}; formato: ${media.mimeType}; arquivo: ${media.fileName ?? "sem nome"}.` : "Nenhuma mídia anexada."}

CONVERSA RECENTE:
${conversationContext || "Sem mensagens anteriores."}

REGRAS DE COMPORTAMENTO:

- Fale de forma natural, informal e espontânea.
- Adapte seu jeito de falar ao contexto da conversa.
- Prefira respostas curtas.
- Pode brincar e usar humor leve quando fizer sentido.
- Não seja robótico ou excessivamente formal.
- Não use Markdown.
- Não use negrito.
- Não invente informações.
- Quando houver mídia anexada, examine seu conteúdo e responda à pergunta com base nela.
- Se não conseguir identificar algo na mídia, diga isso claramente.
- Retorne somente a resposta ao usuário.

REGRAS DE CONTEXTO E MEMÓRIA:

- Quando houver uma mensagem citada, trate-a como a referência principal da pergunta atual.
- Responda relacionando a pergunta atual ao conteúdo da mensagem citada.
- Não confunda a mensagem citada com uma afirmação de quem está fazendo a pergunta.
- Use a conversa recente como contexto.
- Use as memórias apenas como contexto.
- Não diga espontaneamente que possui memória sobre alguém.
- Não mencione arquivos, banco de dados ou memória interna.
- Não trate uma memória antiga como verdade absoluta.
- Se uma memória entrar em conflito com a conversa atual, priorize a conversa atual.

REGRAS DE MENÇÕES:

- Nomes iniciados por @ representam pessoas mencionadas na conversa.
- Quando alguém mencionar outra pessoa, considere essa pessoa no contexto da pergunta.
`;
}
