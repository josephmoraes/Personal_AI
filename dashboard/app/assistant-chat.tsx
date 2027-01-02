"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { readJson } from "../lib/client-json";
import { requestAssistant } from "../lib/assistant-client";
import { defaultVoicePreferences, microphoneLevel, rankPortugueseVoices, readVoicePreferences, splitSpeechText, voiceStorageKey, type VoicePreferences } from "../lib/voice";
import "./voice-experience.css";

type Message = { id?: string; role: string; content: string; createdAt?: string };
type SpeechResult = { isFinal: boolean; 0: { transcript: string } };
type Recognition = {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((event: { resultIndex: number; results: ArrayLike<SpeechResult> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null; onend: (() => void) | null;
  start: () => void; stop: () => void; abort: () => void;
};
type RecognitionConstructor = new () => Recognition;
type SpeechWindow = Window & { SpeechRecognition?: RecognitionConstructor; webkitSpeechRecognition?: RecognitionConstructor };
type VoiceState = "idle" | "listening" | "thinking" | "speaking" | "interrupted" | "error";
const labels: Record<VoiceState, string> = {
  idle: "Pronto para conversar", listening: "Ouvindo você", thinking: "Pensando",
  speaking: "Respondendo", interrupted: "Conversa interrompida", error: "Atenção necessária",
};
const formatTime = (value?: string) => value ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(value)) : "";
const recognitionClass = () => (window as SpeechWindow).SpeechRecognition || (window as SpeechWindow).webkitSpeechRecognition;

export default function AssistantChat({ values, refresh, bridgeAvailable }: { values: Message[]; refresh: () => Promise<void>; bridgeAvailable: boolean }) {
  const [mode, setMode] = useState<"text" | "voice">("text");
  const [draft, setDraft] = useState("");
  const [chat, setChat] = useState<Message[]>(values);
  const [working, setWorking] = useState(false);
  const [state, setState] = useState<VoiceState>("idle");
  const [heard, setHeard] = useState("");
  const [error, setError] = useState("");
  const [prefs, setPrefs] = useState<VoicePreferences>(defaultVoicePreferences);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [browserAvailable, setBrowserAvailable] = useState(false);
  const [ready, setReady] = useState(false);
  const orbRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLElement>(null);
  const settingsRef = useRef<HTMLDetailsElement>(null);
  const threadRef = useRef<HTMLElement>(null);
  const session = useRef(0);
  const busyRef = useRef(false);
  const prefsRef = useRef(prefs);
  const chatRef = useRef(chat);
  const startRef = useRef<() => void>(() => {});
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recognitionRef = useRef<Recognition | null>(null);
  const contextRef = useRef<AudioContext | null>(null);
  const frameRef = useRef<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const serverSignature = useRef("");

  useEffect(() => { prefsRef.current = prefs; }, [prefs]);
  useEffect(() => { chatRef.current = chat; }, [chat]);
  useEffect(() => {
    const signature = JSON.stringify(values.map(v => [v.id, v.content]));
    if (signature !== serverSignature.current) { serverSignature.current = signature; setChat(values); }
  }, [values]);
  useEffect(() => { const thread = threadRef.current; if (thread) thread.scrollTop = thread.scrollHeight; }, [chat, working]);
  useEffect(() => {
    let disposed = false;
    const sessionRef = session;
    const synth = window.speechSynthesis;
    const updateVoices = () => setVoices(synth ? rankPortugueseVoices(synth.getVoices()) : []);
    queueMicrotask(() => {
      if (disposed) return;
      try { setPrefs(readVoicePreferences(localStorage.getItem(voiceStorageKey))); } catch { /* Storage may be unavailable. */ }
      setBrowserAvailable(Boolean(recognitionClass()));
      updateVoices(); synth?.addEventListener("voiceschanged", updateVoices);
      setReady(true);
    });
    return () => {
      disposed = true;
      synth?.removeEventListener("voiceschanged", updateVoices);
      sessionRef.current++;
      abortRef.current?.abort();
      clearCapture();
      synth?.cancel();
    };
  }, []);
  useEffect(() => {
    if (!ready) return;
    prefsRef.current = prefs;
    try { localStorage.setItem(voiceStorageKey, JSON.stringify(prefs)); } catch { /* Storage may be unavailable. */ }
  }, [prefs, ready]);

  function clearCapture() {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    const recorder = recorderRef.current;
    if (recorder) {
      recorder.onstop = null; recorder.ondataavailable = null;
      if (recorder.state === "recording") recorder.stop();
    }
    recorderRef.current = null;
    const recognition = recognitionRef.current;
    if (recognition) {
      recognition.onend = null; recognition.onerror = null; recognition.onresult = null;
      try { recognition.abort(); } catch { /* Already stopped. */ }
    }
    recognitionRef.current = null;
    streamRef.current?.getTracks().forEach(track => track.stop()); streamRef.current = null;
    if (contextRef.current) void contextRef.current.close().catch(() => undefined);
    contextRef.current = null;
    stageRef.current?.style.setProperty("--mic-level", "0");
  }
  function stop(interrupted = true) {
    session.current++;
    abortRef.current?.abort(); abortRef.current = null;
    clearCapture(); window.speechSynthesis?.cancel();
    busyRef.current = false; setWorking(false);
    setState(interrupted ? "interrupted" : "idle"); setHeard(""); setError("");
  }
  function fail(message: string, token: number) {
    if (session.current !== token) return;
    clearCapture(); busyRef.current = false; setWorking(false); setState("error"); setError(message);
  }
  function speak(text: string, token: number) {
    const synth = window.speechSynthesis;
    if (!synth || !text) { fail("A reprodução de voz não está disponível neste dispositivo.", token); return; }
    synth.cancel();
    const settings = prefsRef.current;
    const available = rankPortugueseVoices(synth.getVoices());
    const voice = available.find(v => v.voiceURI === settings.voiceURI) || available[0];
    const parts = splitSpeechText(text);
    let index = 0;
    function next() {
      if (session.current !== token) return;
      if (index >= parts.length) {
        setState("idle");
        if (prefsRef.current.continuous) timerRef.current = setTimeout(() => { if (session.current === token) startRef.current(); }, 450);
        return;
      }
    const utterance = new SpeechSynthesisUtterance(parts[index++]);
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang || "pt-BR"; utterance.rate = settings.rate; utterance.pitch = settings.pitch;
    utterance.onstart = () => { if (session.current === token) setState("speaking"); };
    utterance.onboundary = () => {
      if (session.current !== token) return;
      const orb = orbRef.current;
      if (orb) { orb.classList.remove("speech-beat"); void orb.offsetWidth; orb.classList.add("speech-beat"); }
    };
    utterance.onend = () => {
      if (session.current !== token) return;
      if (index < parts.length) timerRef.current = setTimeout(next, 120);
      else next();
    };
    utterance.onerror = () => { if (session.current === token) fail("Não consegui reproduzir a voz. Confira as vozes instaladas.", token); };
    setState("speaking"); synth.speak(utterance);
    }
    next();
  }
  async function poll(commandId: string, token: number, signal: AbortSignal) {
    if (!commandId) throw new Error("Solicitação sem identificador.");
    for (let attempt = 0; attempt < 30; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 2000));
      if (session.current !== token) throw new Error("Interrompido.");
      const response = await fetch("/api/assistant?commandId=" + encodeURIComponent(commandId), { cache: "no-store", signal });
      const result = await readJson(response);
      if (!response.ok || result.status === "failed") throw new Error(result.error || "A ponte não conseguiu responder.");
      if (result.status === "succeeded") return { reply: result.reply || "", transcript: result.transcript || "" };
    }
    throw new Error("A ponte demorou para responder. Confira se ela está ativa.");
  }
  async function submit(message: string | Blob, voice: boolean, token: number) {
    if (session.current !== token) return;
    busyRef.current = true; setWorking(true); setState("thinking"); setError("");
    const controller = new AbortController(); abortRef.current = controller;
    const history = chatRef.current.slice(-12).map(item => ({ role: item.role, content: item.content }));
    if (typeof message === "string") {
      setChat(current => [...current, { id: "local-" + Date.now(), role: "user", content: message, createdAt: new Date().toISOString() }]);
      setDraft(""); setHeard(message);
    }
    try {
      let body: Record<string, unknown>;
      if (typeof message === "string") body = { message, history };
      else {
        const bytes = new Uint8Array(await message.arrayBuffer());
        let binary = "";
        for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
        body = { audioBase64: btoa(binary), mimeType: message.type || "audio/webm", history };
      }
      if (session.current !== token) return;
      const response = await requestAssistant(body, controller.signal);
      const result = await readJson(response);
      if (!response.ok) throw new Error(result.error || "O assistente não respondeu.");
      const completed = result.queued ? await poll(result.commandId || "", token, controller.signal)
        : { reply: result.reply || "", transcript: result.transcript || "" };
      if (session.current !== token) return;
      const now = new Date().toISOString();
      if (typeof message !== "string") {
        setHeard(completed.transcript || "Mensagem de voz");
        setChat(current => [...current, { role: "user", content: completed.transcript || "Mensagem de voz", createdAt: now }]);
      }
      setChat(current => [...current, { role: "assistant", content: completed.reply, createdAt: now }]);
      busyRef.current = false; setWorking(false);
      if (voice) speak(completed.reply, token); else setState("idle");
      void refresh();
    } catch (e) {
      if (session.current === token) fail(e instanceof Error ? e.message : "Falha ao processar a mensagem.", token);
    } finally {
      if (session.current === token) { busyRef.current = false; setWorking(false); abortRef.current = null; }
    }
  }
  function meter(stream: MediaStream, token: number, onLevel?: (level: number, time: number) => void) {
    try {
      const context = new AudioContext(); contextRef.current = context;
      const analyser = context.createAnalyser(); analyser.fftSize = 1024;
      context.createMediaStreamSource(stream).connect(analyser);
      const samples = new Uint8Array(analyser.fftSize);
      const observe = () => {
        if (session.current !== token) return;
        analyser.getByteTimeDomainData(samples);
        const level = microphoneLevel(samples);
        stageRef.current?.style.setProperty("--mic-level", String(Math.min(1, level * 12)));
        onLevel?.(level, performance.now());
        frameRef.current = requestAnimationFrame(observe);
      };
      frameRef.current = requestAnimationFrame(observe);
    } catch { /* Capture can continue without a visual meter. */ }
  }
  async function startListening() {
    if (busyRef.current) return;
    const token = ++session.current;
    clearCapture(); window.speechSynthesis?.cancel(); setError(""); setHeard("Pode falar…"); setState("listening");
    try {
      const engine = prefsRef.current.engine;
      if (engine === "bridge" && !bridgeAvailable) throw new Error("A transcrição pela IA local está indisponível. Confira o provedor Gemini em Configurações.");
      if (engine === "browser") {
        const Constructor = recognitionClass();
        if (!Constructor) throw new Error("A transcrição do navegador não está disponível.");
        const recognition = new Constructor(); recognitionRef.current = recognition;
        recognition.lang = "pt-BR"; recognition.continuous = false; recognition.interimResults = true;
        let finalText = "", failed = false;
        recognition.onresult = event => {
          let interim = "", final = "";
          for (let i = 0; i < event.results.length; i++) {
            const result = event.results[i];
            if (result.isFinal) final += (final ? " " : "") + result[0].transcript.trim();
            else interim += result[0].transcript;
          }
          finalText = final;
          if (session.current === token) setHeard(finalText || interim || "Pode falar…");
        };
        recognition.onerror = event => {
          failed = true;
          fail(event.error === "not-allowed" ? "Permita o microfone para usar a transcrição." : "A transcrição do navegador falhou: " + event.error + ".", token);
        };
        recognition.onend = () => {
          if (session.current !== token || failed) return;
          clearCapture();
          if (finalText.trim()) void submit(finalText.trim(), true, token);
          else fail("Não detectei fala. Tente novamente.", token);
        };
        recognition.start();
        // The separate stream supplies the visual meter when microphone access is available.
        if (navigator.mediaDevices?.getUserMedia) {
          void navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).then(stream => {
            if (session.current !== token || recognitionRef.current !== recognition) { stream.getTracks().forEach(t => t.stop()); return; }
            streamRef.current = stream; meter(stream, token);
          }).catch(() => undefined);
        }
        timerRef.current = setTimeout(() => { if (session.current === token) recognition.stop(); }, 30000);
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") throw new Error("A captura de áudio não está disponível.");
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      if (session.current !== token) { stream.getTracks().forEach(t => t.stop()); return; }
      streamRef.current = stream;
      const supported = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find(type => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(stream, supported ? { mimeType: supported } : undefined);
      recorderRef.current = recorder;
      const chunks: Blob[] = [];
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = () => {
        if (session.current !== token) return;
        const blob = new Blob(chunks, { type: recorder.mimeType || supported || "audio/webm" });
        clearCapture();
        if (blob.size < 800) { fail("Não detectei áudio. Tente falar mais perto do microfone.", token); return; }
        void submit(blob, true, token);
      };
      recorder.start(250);
      const started = performance.now(); let lastSpeech = 0, noise = .006, count = 0;
      meter(stream, token, (level, now) => {
        if (now - started < 400) { noise = (noise * count + level) / (count + 1); count++; }
        if (level > Math.max(.014, noise * 2.2)) { lastSpeech = now; }
        else if (lastSpeech && now - lastSpeech > 1100 && recorder.state === "recording") {
          setHeard("Processando sua fala…"); recorder.stop();
        } else if (!lastSpeech && now - started > 9000) fail("Não ouvi sua voz. Tente novamente.", token);
      });
      timerRef.current = setTimeout(() => { if (recorder.state === "recording") recorder.stop(); }, 28000);
    } catch (e) {
      fail(e instanceof DOMException && e.name === "NotAllowedError" ? "Permita o uso do microfone para conversar por voz."
        : e instanceof Error ? e.message : "Não consegui acessar o microfone.", token);
    }
  }
  useEffect(() => { startRef.current = () => { void startListening(); }; });
  function changeMode(next: "text" | "voice") { if (next !== mode) { stop(false); setMode(next); } }
  function sendDraft(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || busyRef.current) return;
    const token = ++session.current; void submit(text, false, token);
  }
  function previewVoice() {
    stop(false);
    const token = session.current;
    const synth = window.speechSynthesis;
    if (!synth) { setError("Síntese de voz indisponível."); return; }
    const utterance = new SpeechSynthesisUtterance("Olá. Esta é a voz da Astra.");
    const settings = prefsRef.current, available = rankPortugueseVoices(synth.getVoices());
    utterance.voice = available.find(v => v.voiceURI === settings.voiceURI) || available[0] || null;
    utterance.lang = utterance.voice?.lang || "pt-BR"; utterance.rate = settings.rate; utterance.pitch = settings.pitch;
    setState("speaking");
    utterance.onend = () => { if (session.current === token) setState("idle"); };
    utterance.onerror = () => fail("Não consegui reproduzir a prévia.", token);
    synth.speak(utterance);
  }
  const setPreference = <K extends keyof VoicePreferences>(key: K, value: VoicePreferences[K]) => setPrefs(current => ({ ...current, [key]: value }));

  return <div className="assistant-voice-page">
    <div className="assistant-mode-tabs"><button className={mode === "text" ? "active" : ""} onClick={() => changeMode("text")}>Chat</button>
      <button className={mode === "voice" ? "active" : ""} onClick={() => changeMode("voice")}>Chat Voice</button></div>
    <div className={"assistant-chat-layout " + mode}>
      <section className="assistant-thread" ref={threadRef} aria-live="polite">
        {chat.length ? chat.map((message, index) => <article key={message.id || index} className={message.role === "assistant" ? "assistant-message" : "user-message"}>
          <span>{message.role === "assistant" ? "A" : "JM"}</span><div><strong>{message.role === "assistant" ? "Astra" : "Você"}</strong>
            <p>{message.content}</p><time>{formatTime(message.createdAt)}</time></div></article>)
          : <div className="assistant-welcome"><span>✦</span><h3>Como posso ajudar?</h3><p>Converse por texto ou use o Chat Voice.</p></div>}
        {working && <article className="assistant-message pending"><span>A</span><div><strong>Astra</strong><p><i/><i/><i/></p></div></article>}
      </section>
      {mode === "text" ? <form className="assistant-composer" onSubmit={sendDraft}><textarea value={draft} onChange={e => setDraft(e.target.value)}
        onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (!busyRef.current && draft.trim()) { const token = ++session.current; void submit(draft.trim(), false, token); } } }}
        placeholder="Diga o que você precisa que eu faça…" rows={2}/><button disabled={working || !draft.trim()}>Enviar</button></form>
        : <section className={"voice-stage voice-experience " + state} ref={stageRef}>
          <div className="voice-sphere" ref={orbRef} aria-hidden="true">
            <div className="sphere-halo"/><div className="sphere-ring ring-one"/><div className="sphere-ring ring-two"/>
            <div className="sphere-core"><div className="sphere-shine"/></div>
          </div>
          <strong aria-live="polite">{labels[state]}</strong><p>{heard || "Inicie a conversa para falar com o Astra."}</p>
          <div className="voice-levels" aria-hidden="true"><i/><i/><i/><i/><i/><i/><i/></div>
          {!bridgeAvailable && prefs.engine === "bridge" && <div className="voice-connection-notice">
            <span>Transcrição pela IA local indisponível.</span><button onClick={() => {
              if (settingsRef.current) { settingsRef.current.open = true; settingsRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" }); }
            }}>Configurar transcrição</button></div>}
          {error && <small role="alert">{error}</small>}
          <div className="voice-actions"><button onClick={() => void startListening()} disabled={state === "listening" || state === "thinking" || state === "speaking"}>Iniciar fala</button>
            <button className="stop" onClick={() => stop()} disabled={state === "idle" || state === "interrupted"}>Interromper</button></div>
        </section>}
    </div>
    {mode === "voice" && <details className="voice-settings" ref={settingsRef}><summary>Configurações de voz</summary>
      <div className="voice-settings-grid">
        <label>Voz de resposta<select value={prefs.voiceURI} onChange={e => setPreference("voiceURI", e.target.value)}>
          <option value="">Automática em português</option>{voices.map(v => <option key={v.voiceURI} value={v.voiceURI}>{v.name} · {v.lang}{v.localService ? " · local" : " · online"}</option>)}
        </select></label>
        <label>Ritmo · {prefs.rate.toFixed(2)}<input type="range" min=".7" max="1.3" step=".05" value={prefs.rate} onChange={e => setPreference("rate", Number(e.target.value))}/></label>
        <label>Tom · {prefs.pitch.toFixed(2)}<input type="range" min=".8" max="1.2" step=".05" value={prefs.pitch} onChange={e => setPreference("pitch", Number(e.target.value))}/></label>
        <label>Transcrição<select value={prefs.engine} onChange={e => setPreference("engine", e.target.value as VoicePreferences["engine"])}>
          <option value="bridge">IA local</option><option value="browser" disabled={!browserAvailable}>Navegador {browserAvailable ? "" : "· indisponível"}</option>
        </select></label>
      </div>
      <label className="voice-continuous"><input type="checkbox" checked={prefs.continuous} onChange={e => setPreference("continuous", e.target.checked)}/> Conversa contínua</label>
      <p>A transcrição pelo navegador pode enviar áudio ao serviço de voz do navegador. A transcrição pela IA local exige um provedor Gemini habilitado e configurado. Vozes online também podem usar serviços externos.</p>
      <button className="voice-preview" onClick={previewVoice}>Ouvir prévia</button>
    </details>}
    {mode === "voice" && <div className="voice-privacy">O microfone é ativado ao iniciar a fala. Interromper encerra a captura e a reprodução. Uma ação já enviada pode ter sido executada.</div>}
  </div>;
}
