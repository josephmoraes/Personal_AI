import qrcode from "qrcode-terminal";
import path from "path";
import { fileURLToPath } from "url";

import makeWASocket, {
    DisconnectReason,
    useMultiFileAuthState
} from "@whiskeysockets/baileys";

import { parseMessage } from "./messageParser.js";
import { downloadMedia } from "./mediaDownloader.js";
import { BOT_CONFIG } from "../config/botConfig.js";
import { isGroupAllowed } from "../config/groupAccess.js";
import {
    clearPendingContacts,
    isPrivateContactAllowed,
    isPrivateContactBlocked,
    rememberPrivateContact,
} from "../config/privateAccess.js";
import { removeBotMention } from "./messageCleaner.js";
import {
    shouldHandleAccountScope,
    shouldRespondToMessage
} from "./responsePolicy.js";
import { generateResponse } from "../ai/aiService.js";
import { updateConnectionStatus } from "./connectionStatus.js";
import {
    PRIVATE_AI_WARNING_MS,
    classifyPrivateConversation,
    closePrivateConversation,
    getPrivateConversation,
    listPrivateConversations,
    markAiFollowup,
    markAiWarningSent,
    markOwnerActive,
    setPrivateConversation,
    startAiSession
} from "./privateConversationState.js";

import {
    registerContact,
    replaceMentionIdsWithNames
} from "./contactResolver.js";

import {
    addMessage,
    getRecentMessages
} from "../memory/conversationMemory.js";
import { recordMessage } from "../telemetry/telemetryStore.js";

import {
    processMemory
} from "../memory/memoryManager.js";

import {
    isMemoryDiagnosticQuestion,
    getAIDiagnosticCommand
} from "../diagnostics/diagnosticsDetector.js";

import {
    testAIProviders,
    formatAIProviderResults,
    getGroqModelsDiagnostic,
    testAIFallback,
    formatAIFallbackResult
} from "../diagnostics/aiDiagnosticsService.js";

import {
    getMemoryDiagnostics
} from "../diagnostics/diagnosticsService.js";

import {
    getPersonMemory,
    getGroupContext
} from "../memory/persistentMemory.js";

import { getGroupName } from "./groupResolver.js";

import {
    executeCommand
} from "../commands/commandRouter.js";

const MODULE_DIR = path.dirname(
    fileURLToPath(import.meta.url)
);

const processedMessageIds = new Set();
const lastResponseBySender = new Map();
const privateHandoffs = new Map();
const privateSessionTimers = new Map();
const privateResponsesInFlight = new Set();

const affirmativeAnswers = new Set(["sim", "s", "claro", "pode", "pode sim", "ok", "yes"]);
const negativeAnswers = new Set(["nao", "n", "não", "agora nao", "agora não", "no"]);

function normalizeAnswer(text = "") {
    return text.trim().toLocaleLowerCase("pt-BR").replace(/[.!?]+$/g, "");
}

function clearPrivateHandoff(chatId) {
    const handoff = privateHandoffs.get(chatId);
    if (handoff?.timer) clearTimeout(handoff.timer);
    privateHandoffs.delete(chatId);
}

function clearPrivateSessionTimers(chatId) {
    const timers = privateSessionTimers.get(chatId) ?? [];
    for (const timer of timers) clearTimeout(timer);
    privateSessionTimers.delete(chatId);
}

function isDuplicateMessage(messageId) {
    if (!messageId) {
        return false;
    }

    if (processedMessageIds.has(messageId)) {
        return true;
    }

    processedMessageIds.add(messageId);

    if (processedMessageIds.size > 1000) {
        const oldestId = processedMessageIds.values().next().value;
        processedMessageIds.delete(oldestId);
    }

    return false;
}

function isRateLimited(senderId) {
    const now = Date.now();
    const lastResponse = lastResponseBySender.get(senderId) ?? 0;

    if (now - lastResponse < BOT_CONFIG.rateLimitMs) {
        return true;
    }

    lastResponseBySender.set(senderId, now);
    return false;
}


export async function startWhatsApp({
    accountId = "assistant",
    label = "Número do assistente",
    scope = "groups",
    authDirectory = "data/auth",
    canReconnect = () => true,
    onSocket = null
} = {}) {

    const assistantLabel = scope === "private"
        ? "Assistente AI"
        : BOT_CONFIG.assistantName;
    const formatScopedResponse = text => `${assistantLabel} respondendo:\n\n${text}`;

    const botStartedAt =
        Math.floor(Date.now() / 1000);

    const { state, saveCreds } =
        await useMultiFileAuthState(path.resolve(MODULE_DIR, "../..", authDirectory));

    updateConnectionStatus(accountId, {
        label,
        scope,
        state: "connecting",
        startedAt: new Date().toISOString(),
        event: "starting"
    });

    const socket = makeWASocket({
        auth: state,
        syncFullHistory: false
    });
    onSocket?.(socket);

    const finishAiSession = async chatId => {
        const conversation = getPrivateConversation(chatId);
        if (conversation?.phase !== "ai_active") return;
        if (privateResponsesInFlight.has(chatId)) {
            const retryTimer = setTimeout(() => finishAiSession(chatId), 1000);
            privateSessionTimers.set(chatId, [retryTimer]);
            return;
        }
        if (conversation.hadFollowup) {
            try {
                await socket.sendMessage(chatId, {
                    text: formatScopedResponse("Vou precisar sair agora, mas o Joseph deve voltar em breve. Vou deixar a conversa com ele. 😊")
                });
            } catch (error) {
                console.error("⚠️ Não consegui enviar a despedida da AI Pessoal:", error?.message ?? error);
            }
        }
        clearPrivateSessionTimers(chatId);
        closePrivateConversation(chatId);
    };

    const scheduleAiSession = chatId => {
        clearPrivateSessionTimers(chatId);
        const conversation = getPrivateConversation(chatId);
        if (conversation?.phase !== "ai_active") return;
        const now = Date.now();
        const warningAt = Number(conversation.startedAt) + PRIVATE_AI_WARNING_MS;
        const warningTimer = setTimeout(async () => {
            const current = getPrivateConversation(chatId);
            if (current?.phase !== "ai_active" || current.warningSent || !current.hadFollowup) return;
            try {
                await socket.sendMessage(chatId, {
                    text: formatScopedResponse("Vou precisar sair em cerca de um minuto. Posso ajudar com mais alguma coisa?")
                });
                markAiWarningSent(chatId);
            } catch (error) {
                console.error("⚠️ Não consegui enviar o aviso da AI Pessoal:", error?.message ?? error);
            }
        }, Math.max(0, warningAt - now));
        const finishTimer = setTimeout(
            () => finishAiSession(chatId),
            Math.max(0, Number(conversation.expiresAt) - now)
        );
        privateSessionTimers.set(chatId, [warningTimer, finishTimer]);
    };


    // =========================
    // AUTENTICAÇÃO
    // =========================

    socket.ev.on(
        "creds.update",
        saveCreds
    );


    // =========================
    // CONEXÃO
    // =========================

    socket.ev.on(
        "connection.update",
        (update) => {

            const {
                connection,
                lastDisconnect,
                qr
            } = update;


            if (qr) {
                console.log(
                    `Escaneie o QR Code — ${label}:`
                );

                updateConnectionStatus(accountId, {
                    state: "waiting_qr",
                    qrAvailable: true,
                    qr,
                    event: "qr_ready"
                });

                qrcode.generate(
                    qr,
                    {
                        small: true
                    }
                );
            }


            if (connection === "open") {
                console.log(
                    `WhatsApp conectado — ${label}!`
                );

                updateConnectionStatus(accountId, {
                    state: "connected",
                    number: socket.user?.id?.split(":")[0] ?? null,
                    sessionName: socket.user?.name ?? label,
                    qrAvailable: false,
                    qr: null,
                    connectedAt: new Date().toISOString(),
                    disconnectedAt: null,
                    disconnectCode: null,
                    reconnectAttempts: 0,
                    event: "connected"
                });

                if (scope === "private") {
                    for (const [chatId, conversation] of listPrivateConversations()) {
                        if (conversation?.phase === "ai_active") {
                            scheduleAiSession(chatId);
                        }
                    }
                }

            }


            if (connection === "close") {

                const error =
                    lastDisconnect?.error;

                const statusCode =
                    error?.output?.statusCode ??
                    error?.statusCode ??
                    null;


                console.log(
                    "❌ Conexão fechada"
                );

                console.log(
                    "Status code:",
                    statusCode
                );

                updateConnectionStatus(accountId, {
                    state: "disconnected",
                    disconnectedAt: new Date().toISOString(),
                    disconnectCode: statusCode,
                    event: "disconnected"
                });


                const shouldReconnect =
                    statusCode !==
                    DisconnectReason.loggedOut;


                if (shouldReconnect && canReconnect()) {

                    updateConnectionStatus(accountId, {
                        state: "reconnecting",
                        reconnectAttempts: 1,
                        event: "reconnecting"
                    });

                    console.log(
                        "🔄 Tentando reconectar..."
                    );

                    socket.ev.removeAllListeners();


                    setTimeout(() => {
                        if (canReconnect()) {
                            startWhatsApp({ accountId, label, scope, authDirectory, canReconnect, onSocket });
                        }
                    }, 3000);

                } else {

                    console.log(
                        "🚪 WhatsApp informou logout da sessão."
                    );

                    console.log(
                        "Será necessário autenticar novamente."
                    );
                }
            }
        }
    );


    // =========================
    // MENSAGENS
    // =========================

    socket.ev.on(
    "messages.upsert",
    async ({ messages }) => {

        for (let message of messages) {

            const chatId =
                message.key.remoteJid;

            // -------------------------
            // FILTROS INICIAIS
            // -------------------------

            if (!chatId) {
                continue;
            }

            // Ignora Status
            if (chatId === "status@broadcast") {
                continue;
            }

            // Ignora canais
            if (chatId.endsWith("@newsletter")) {
                continue;
            }


            // -------------------------
            // IGNORA MENSAGENS ANTIGAS
            // -------------------------

            const messageTimestamp =
                Number(message.messageTimestamp ?? 0);

            if (
                messageTimestamp &&
                messageTimestamp < botStartedAt
            ) {
                console.log(
                    "⏰ Mensagem anterior à inicialização. Ignorando."
                );

                continue;
            }

            // -------------------------
            // PARSER
            // -------------------------

            let parsedMessage =
                parseMessage(message);

            // continua normalmente...


                if (!parsedMessage) {
                    if (scope === "private" && message.key.fromMe) {
                        clearPrivateHandoff(chatId);
                        clearPrivateSessionTimers(chatId);
                        markOwnerActive(chatId);
                    }
                    continue;
                }

                if (!shouldHandleAccountScope(parsedMessage, scope)) {
                    continue;
                }

                if (scope === "private" && parsedMessage.fromMe) {
                    if (!parsedMessage.text.startsWith(`${assistantLabel} respondendo:`)) {
                        clearPrivateHandoff(chatId);
                        clearPrivateSessionTimers(chatId);
                        markOwnerActive(chatId);
                    }
                    continue;
                }

                if (isDuplicateMessage(parsedMessage.id)) {
                    console.log("♻️ Mensagem duplicada ignorada.");
                    continue;
                }


                // Ignora mensagens enviadas
                // pelo próprio número

                if (parsedMessage.fromMe) {
                    continue;
                }


                // -------------------------
                // GRUPOS PERMITIDOS
                // -------------------------

                if (
                    parsedMessage.isGroup &&
                    !isGroupAllowed(
                        parsedMessage.chatId
                    )
                ) {

                    console.log(
                        "🚫 Grupo não autorizado. Ignorando."
                    );

                    continue;
                }

                if (!parsedMessage.isGroup) {
                    const privateContactIds = [
                        parsedMessage.senderId,
                        parsedMessage.senderAltId
                    ].filter(Boolean);

                    rememberPrivateContact(
                        privateContactIds,
                        parsedMessage.senderName
                    );

                    parsedMessage.privateAllowed =
                        privateContactIds.some(isPrivateContactAllowed);
                    parsedMessage.privateBlocked =
                        privateContactIds.some(isPrivateContactBlocked);
                    parsedMessage.privateOwner =
                        privateContactIds.includes(BOT_CONFIG.ownerId);

                    if (parsedMessage.privateAllowed) {
                        clearPendingContacts(privateContactIds);
                    }

                    if (parsedMessage.privateBlocked) {
                        console.log("🔒 Contato privado bloqueado. Ignorando.");
                        continue;
                    }

                    const conversationMode = classifyPrivateConversation(
                        getPrivateConversation(parsedMessage.chatId)
                    );

                    if (conversationMode === "ai_active") {
                        markAiFollowup(parsedMessage.chatId);
                        scheduleAiSession(parsedMessage.chatId);
                    } else if (conversationMode === "owner_active") {
                        const current = getPrivateConversation(parsedMessage.chatId);
                        setPrivateConversation(parsedMessage.chatId, {
                            ...current,
                            lastActivityAt: Date.now()
                        });
                        continue;
                    } else {
                        if (conversationMode === "expired") {
                            await finishAiSession(parsedMessage.chatId);
                        }

                    const existingHandoff = privateHandoffs.get(parsedMessage.chatId);

                    if (existingHandoff?.phase === "waiting_owner") {
                        existingHandoff.message = message;
                        existingHandoff.parsedMessage = parsedMessage;
                        continue;
                    }

                    if (existingHandoff?.phase === "waiting_consent") {
                        const answer = normalizeAnswer(parsedMessage.text);

                        if (affirmativeAnswers.has(answer)) {
                            message = existingHandoff.message;
                            parsedMessage = existingHandoff.parsedMessage;
                            clearPrivateHandoff(parsedMessage.chatId);
                            startAiSession(parsedMessage.chatId);
                            scheduleAiSession(parsedMessage.chatId);
                        } else if (negativeAnswers.has(answer)) {
                            clearPrivateHandoff(parsedMessage.chatId);
                            markOwnerActive(parsedMessage.chatId);
                            try {
                                await socket.sendMessage(BOT_CONFIG.ownerId, {
                                    text:
                                        `📩 ${parsedMessage.senderName || "Um contato"} tentou falar com você.\n\n` +
                                        `Mensagem: ${existingHandoff.parsedMessage.text}`
                                });
                            } catch (error) {
                                console.error("⚠️ Não consegui notificar o Joseph:", error?.message ?? error);
                            }
                            await socket.sendMessage(parsedMessage.chatId, {
                                text: formatScopedResponse("Tudo bem. Vou avisar o Joseph e aguardar ele responder.")
                            });
                            continue;
                        } else {
                            await socket.sendMessage(parsedMessage.chatId, {
                                text: formatScopedResponse("Só para confirmar: responda *sim* se quiser minha ajuda ou *não* se preferir aguardar o Joseph.")
                            });
                            continue;
                        }
                    } else {
                        const pendingChatId = parsedMessage.chatId;
                        const handoff = {
                            phase: "waiting_owner",
                            message,
                            parsedMessage,
                            timer: null
                        };
                        handoff.timer = setTimeout(async () => {
                            if (privateHandoffs.get(pendingChatId) !== handoff) return;
                            handoff.phase = "waiting_consent";
                            handoff.timer = null;
                            try {
                                await socket.sendMessage(pendingChatId, {
                                    text: formatScopedResponse("O Joseph está ocupado agora. Posso tentar resolver isso para você?")
                                });
                            } catch (error) {
                                console.error("⚠️ Não consegui oferecer atendimento privado:", error?.message ?? error);
                                clearPrivateHandoff(pendingChatId);
                            }
                        }, BOT_CONFIG.privateOwnerWaitMs);
                        privateHandoffs.set(pendingChatId, handoff);
                        continue;
                    }
                    }
                }


                // -------------------------
                // CONTATOS
                // -------------------------

                registerContact(
                    parsedMessage.senderId,
                    parsedMessage.senderName
                );


                // Lê o histórico antes
                // de registrar a mensagem atual.

                const recentMessages =
                    getRecentMessages(
                        parsedMessage.chatId
                    );


                addMessage(
                    parsedMessage.chatId,
                    parsedMessage
                );


                console.log(
                    "Mensagem processada:"
                );

                console.log({
                    ...parsedMessage,
                    media: parsedMessage.media
                        ? {
                            type: parsedMessage.media.type,
                            mimeType: parsedMessage.media.mimeType,
                            fileName: parsedMessage.media.fileName,
                            fileLength: parsedMessage.media.fileLength,
                            durationSeconds: parsedMessage.media.durationSeconds
                        }
                        : null
                });


                // -------------------------
                // NOME DO GRUPO
                // -------------------------

                let groupName = null;


                if (
                    parsedMessage.isGroup
                ) {

                    groupName =
                        await getGroupName(
                            socket,
                            parsedMessage.chatId
                        );


                    // -------------------------
                    // MEMÓRIA
                    // -------------------------

                    if (BOT_CONFIG.memoryEnabled) {
                        processMemory({
                        chatId:
                            parsedMessage.chatId,

                        groupName,

                        message:
                            parsedMessage
                        });
                    }
                } else {
                    groupName = "Conversa privada";

                    if (
                        BOT_CONFIG.memoryEnabled &&
                        BOT_CONFIG.privateMemoryEnabled &&
                        (!BOT_CONFIG.privateMemoryAuthorizedOnly || parsedMessage.privateAllowed)
                    ) {
                        processMemory({
                            chatId: parsedMessage.chatId,
                            groupName,
                            message: parsedMessage
                        });
                    }
                }

                recordMessage({
                    chatId: parsedMessage.chatId,
                    kind: parsedMessage.isGroup ? "group" : "private",
                    name: parsedMessage.isGroup ? groupName : parsedMessage.senderName,
                    direction: "incoming",
                    senderName: parsedMessage.senderName,
                    text: parsedMessage.text,
                    aiResponded: false
                });


                // -------------------------
                // IA SÓ RESPONDE
                // QUANDO FOR MENCIONADA
                // -------------------------

                if (
                    !isBotMentioned(
                        parsedMessage
                    )
                ) {
                    continue;
                }


                console.log(
                    "🤖 FUI MARCADO!"
                );


                // -------------------------
                // NOME DO GRUPO
                // -------------------------

                console.log(
                    `📱 Grupo: ${groupName}`
                );


                // -------------------------
                // LIMPEZA DO PROMPT
                // -------------------------

                const cleanPrompt =
                    removeBotMention(
                        parsedMessage.text
                    );


                const prompt =
                    replaceMentionIdsWithNames(
                        cleanPrompt,
                        parsedMessage.mentionedJids
                    );


                console.log(
                    "💬 Prompt para IA:"
                );

                console.log(
                    prompt
                );

                // =========================
                // COMANDOS CENTRALIZADOS
                // =========================

                try {
                    const commandResult = await executeCommand({
                        text: prompt,
                        chatId: parsedMessage.chatId,
                        senderId: parsedMessage.senderId,
                        senderName: parsedMessage.senderName,
                        groupName,
                        isOwner:
                            parsedMessage.senderId ===
                            BOT_CONFIG.ownerId
                    });

                    if (commandResult.handled) {
                        await socket.sendMessage(
                            parsedMessage.chatId,
                            {
                                text:
                                    `${assistantLabel} respondendo:\n\n` +
                                    commandResult.response
                            },
                            { quoted: message }
                        );

                        continue;
                    }
                } catch (error) {
                    console.error("❌ Erro ao executar comando:", error?.message ?? error);

                    await socket.sendMessage(
                        parsedMessage.chatId,
                        {
                            text: formatScopedResponse(
                                "❌ Não consegui executar esse comando agora."
                            )
                        }
                    );

                    continue;
                }

                if (isRateLimited(parsedMessage.senderId)) {
                    console.log("⏳ Limite de frequência aplicado.");
                    continue;
                }

                // =========================
                // DIAGNÓSTICO DE IA
                // =========================

                const aiDiagnosticCommand =
                    getAIDiagnosticCommand(prompt);


                if (aiDiagnosticCommand) {

                    // -------------------------
                    // CONTROLE DE ACESSO
                    // -------------------------

                    if (
                        parsedMessage.senderId !==
                        BOT_CONFIG.ownerId
                    ) {

                        await socket.sendMessage(
                            parsedMessage.chatId,
                            {
                                text:
                                    formatScopedResponse(
                                        "🔒 Acesso negado. Só o Joseph pode executar diagnósticos das IAs."
                                    )
                            }
                        );

                        continue;
                    }


                    // -------------------------
                    // EXECUTA TESTE
                    // -------------------------

                    try {

                        await socket.sendMessage(
                            parsedMessage.chatId,
                            {
                                text:
                                    `${assistantLabel} respondendo:\n\n` +
                                    "🧪 Iniciando diagnóstico das IAs..."
                            }
                        );

                        if (aiDiagnosticCommand === "groq_models") {

                            const response =
                                await getGroqModelsDiagnostic();

                            await socket.sendMessage(
                                parsedMessage.chatId,
                                {
                                    text:
                                        `${assistantLabel} respondendo:\n\n` +
                                        response
                                }
                            );

                            continue;
                        }

                        if (aiDiagnosticCommand === "fallback") {
                            const result =
                                await testAIFallback();

                            await socket.sendMessage(
                                parsedMessage.chatId,
                                {
                                    text:
                                        `${assistantLabel} respondendo:\n\n` +
                                        formatAIFallbackResult(result)
                                }
                            );

                            continue;
                        }

                        const results =
                            await testAIProviders(
                                aiDiagnosticCommand
                            );


                        const diagnosticResponse =
                            formatAIProviderResults(
                                results
                            );


                        await socket.sendMessage(
                            parsedMessage.chatId,
                            {
                                text:
                                    `${assistantLabel} respondendo:\n\n` +
                                    diagnosticResponse
                            }
                        );


                    } catch (error) {

                        console.error(
                            "❌ Erro no diagnóstico das IAs:"
                        );

                        console.error(
                            error?.message ??
                            error
                        );


                        await socket.sendMessage(
                            parsedMessage.chatId,
                            {
                                text:
                                    `${assistantLabel} respondendo:\n\n` +
                                    "❌ Não consegui concluir o diagnóstico das IAs."
                            }
                        );
                    }


                    continue;
                }


                // =========================
                // DIAGNÓSTICO DE MEMÓRIA
                // =========================

                if (
                    isMemoryDiagnosticQuestion(
                        prompt
                    )
                ) {


                    // -------------------------
                    // CONTROLE DE ACESSO
                    // -------------------------

                    if (
                        parsedMessage.senderId !==
                        BOT_CONFIG.ownerId
                    ) {

                        await socket.sendMessage(
                            parsedMessage.chatId,
                            {
                                text:
                                    formatScopedResponse(
                                        "🔒 Acesso negado. Só o Joseph pode consultar meu diagnóstico interno."
                                    )
                            }
                        );

                        continue;
                    }


                    const diagnostics =
                        getMemoryDiagnostics(
                            parsedMessage.chatId
                        );


                    let diagnosticResponse;


                    if (
                        !diagnostics.active
                    ) {

                        diagnosticResponse =
                            "❌ A memória persistente não está funcionando corretamente.";


                        if (
                            diagnostics.error
                        ) {

                            diagnosticResponse +=
                                `\nErro: ${diagnostics.error}`;
                        }

                    } else {

                        diagnosticResponse =
                            `✅ Memória persistente ativa.\n` +
                            `Grupo: ${
                                diagnostics.groupName ??
                                groupName ??
                                "Desconhecido"
                            }\n` +
                            `Pessoas registradas: ${
                                diagnostics.peopleCount
                            }\n` +
                            `Memórias salvas: ${
                                diagnostics.memoryCount
                            }`;
                    }


                    await socket.sendMessage(
                        parsedMessage.chatId,
                        {
                            text:
                                `${assistantLabel} respondendo:\n\n` +
                                diagnosticResponse
                        }
                    );


                    continue;
                }


                // =========================
                // MEMÓRIA PARA IA
                // =========================

                const personMemory =
                    getPersonMemory(
                        parsedMessage.chatId,
                        parsedMessage.senderId,
                        parsedMessage.senderName
                    );

                const groupMemory =
                    getGroupContext(
                        parsedMessage.chatId
                    );


                // =========================
                // AI SERVICE
                // =========================

                let aiResponse;
                let providerUsed = null;

                const tracksPrivateResponse =
                    scope === "private" &&
                    classifyPrivateConversation(getPrivateConversation(parsedMessage.chatId)) === "ai_active";
                if (tracksPrivateResponse) {
                    privateResponsesInFlight.add(parsedMessage.chatId);
                }


                try {

                    const media = parsedMessage.media
                        ? await downloadMedia(parsedMessage.media)
                        : null;

                    aiResponse =
                        await generateResponse({
                            chatId:
                                parsedMessage.chatId,

                            prompt,

                            senderName:
                                parsedMessage.senderName,

                            groupName,

                            recentMessages,

                            personMemory,

                            groupMemory,

                            quotedText:
                                parsedMessage.quotedText,

                            quotedSenderId:
                                parsedMessage.quotedSenderId,

                            media,

                            onProviderResult: result => {
                                if (result.success) providerUsed = result.provider;
                            },

                            onProviderFallback:
                                async ({
                                    failedProvider,
                                    nextProvider
                                }) => {
                                    await socket.sendMessage(
                                        parsedMessage.chatId,
                                        {
                                            text:
                                                formatScopedResponse(
                                                    `⚠️ A ${failedProvider} não conseguiu responder agora. ` +
                                                    `Vou tentar pela ${nextProvider}...`
                                                )
                                        },
                                        { quoted: message }
                                    );
                                }
                        });


                } catch (error) {

                    console.error(
                        "❌ Não foi possível gerar resposta da IA:"
                    );

                    console.error(
                        error?.message ??
                        error
                    );

                    const friendlyError =
                        error?.code === "AUDIO_TOO_LONG"
                            ? "😕 Só consigo analisar áudios de até 30 segundos. Envie um áudio mais curto."
                            : error?.code === "MEDIA_TOO_LARGE"
                            ? "😕 Essa mídia é grande demais para eu analisar. Envie um arquivo de até 18 MB."
                            : error?.code === "NO_AI_PROVIDER" && parsedMessage.media
                                ? "😕 Para analisar mídias, preciso que o Gemini esteja configurado."
                                : BOT_CONFIG.aiFailureMessage;

                    await socket.sendMessage(
                        parsedMessage.chatId,
                        {
                            text: formatScopedResponse(friendlyError)
                        },
                        { quoted: message }
                    );

                    recordMessage({
                        chatId: parsedMessage.chatId,
                        kind: parsedMessage.isGroup ? "group" : "private",
                        name: parsedMessage.isGroup ? groupName : parsedMessage.senderName,
                        direction: "outgoing",
                        senderName: assistantLabel,
                        text: friendlyError,
                        aiResponded: false
                    });

                    continue;
                } finally {
                    if (tracksPrivateResponse) {
                        privateResponsesInFlight.delete(parsedMessage.chatId);
                    }
                }


                console.log(
                    "🧠 Resposta da IA:"
                );

                console.log(
                    aiResponse
                );


                // =========================
                // ENVIA RESPOSTA
                // =========================

                await socket.sendMessage(
                    parsedMessage.chatId,
                    {
                        text:
                            `${assistantLabel} respondendo:\n\n` +
                            aiResponse
                    },
                    { quoted: message }
                );

                recordMessage({
                    chatId: parsedMessage.chatId,
                    kind: parsedMessage.isGroup ? "group" : "private",
                    name: parsedMessage.isGroup ? groupName : parsedMessage.senderName,
                    direction: "outgoing",
                    senderName: assistantLabel,
                    text: aiResponse,
                    provider: providerUsed,
                    aiResponded: true
                });
            }
        }
    );


    return socket;
}


// =========================
// FUNÇÕES AUXILIARES
// =========================


export function isBotMentioned(
    message
) {
    return shouldRespondToMessage(
        message,
        BOT_CONFIG
    );
}

