import test from "node:test";
import assert from "node:assert/strict";

import { parseMessage } from "./messageParser.js";

test("extrai texto e autor de mensagem citada", () => {
    const parsed = parseMessage({
        key: {
            id: "message-1",
            remoteJid: "group@g.us",
            participant: "sender@lid",
            fromMe: false
        },
        pushName: "Pessoa",
        message: {
            extendedTextMessage: {
                text: "Minha resposta",
                contextInfo: {
                    participant: "quoted@lid",
                    quotedMessage: {
                        conversation: "Mensagem original"
                    }
                }
            }
        }
    });

    assert.equal(parsed.quotedText, "Mensagem original");
    assert.equal(parsed.quotedSenderId, "quoted@lid");
});

test("encontra áudio em uma mensagem citada", () => {
    const audioMessage = {
        mimetype: "audio/ogg; codecs=opus",
        fileLength: 1234,
        seconds: 25,
        mediaKey: Buffer.from("key"),
        directPath: "/audio"
    };
    const parsed = parseMessage({
        key: {
            id: "message-2",
            remoteJid: "group@g.us",
            participant: "sender@lid",
            fromMe: false
        },
        message: {
            extendedTextMessage: {
                text: "@bot o que foi dito?",
                contextInfo: {
                    mentionedJid: ["bot@lid"],
                    quotedMessage: { audioMessage }
                }
            }
        }
    });

    assert.equal(parsed.media.type, "audio");
    assert.equal(parsed.media.mimeType, "audio/ogg; codecs=opus");
    assert.equal(parsed.media.durationSeconds, 25);
    assert.equal(parsed.media.message, audioMessage);
});

test("encontra imagem na própria mensagem mencionando o bot", () => {
    const parsed = parseMessage({
        key: {
            id: "message-3",
            remoteJid: "group@g.us",
            participant: "sender@lid",
            fromMe: false
        },
        message: {
            imageMessage: {
                caption: "@bot descreva esta foto",
                mimetype: "image/jpeg",
                contextInfo: { mentionedJid: ["bot@lid"] }
            }
        }
    });

    assert.equal(parsed.media.type, "image");
    assert.equal(parsed.media.mimeType, "image/jpeg");
    assert.deepEqual(parsed.mentionedJids, ["bot@lid"]);
});

test("lê legenda de documento", () => {
    const parsed = parseMessage({
        key: {
            id: "message-4",
            remoteJid: "group@g.us",
            participant: "sender@lid",
            fromMe: false
        },
        message: {
            documentMessage: {
                caption: "@bot resuma",
                mimetype: "application/pdf",
                fileName: "arquivo.pdf",
                contextInfo: { mentionedJid: ["bot@lid"] }
            }
        }
    });

    assert.equal(parsed.text, "@bot resuma");
    assert.equal(parsed.media.type, "document");
    assert.equal(parsed.media.fileName, "arquivo.pdf");
});

test("extrai o ID alternativo do contato privado", () => {
    const parsed = parseMessage({
        key: {
            id: "message-5",
            remoteJid: "211115023802575@lid",
            remoteJidAlt: "558299438262@s.whatsapp.net",
            fromMe: false
        },
        message: {
            conversation: "Olá"
        }
    });

    assert.equal(parsed.senderId, "211115023802575@lid");
    assert.equal(parsed.senderAltId, "558299438262@s.whatsapp.net");
});
