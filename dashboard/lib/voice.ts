export type VoicePreferences = { voiceURI: string; rate: number; pitch: number; continuous: boolean; engine: "bridge" | "browser" };
export const defaultVoicePreferences: VoicePreferences = { voiceURI: "", rate: 0.95, pitch: 1, continuous: true, engine: "bridge" };
export const voiceStorageKey = "personal-ai-voice-v1";

export function readVoicePreferences(raw: string | null): VoicePreferences {
  if (!raw) return { ...defaultVoicePreferences };
  try {
    const value = JSON.parse(raw) as Partial<VoicePreferences>;
    const clamp = (n: unknown, fallback: number, min: number, max: number) =>
      typeof n === "number" && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
    return {
      voiceURI: typeof value.voiceURI === "string" ? value.voiceURI : "",
      rate: clamp(value.rate, defaultVoicePreferences.rate, .7, 1.3), pitch: clamp(value.pitch, defaultVoicePreferences.pitch, .8, 1.2),
      continuous: typeof value.continuous === "boolean" ? value.continuous : true,
      engine: value.engine === "browser" ? "browser" : "bridge",
    };
  } catch { return { ...defaultVoicePreferences }; }
}

type VoiceInfo = { voiceURI: string; name: string; lang: string; localService: boolean; default: boolean };
export function rankPortugueseVoices<T extends VoiceInfo>(voices: T[]): T[] {
  const score = (voice: T) => {
    const lang = voice.lang.toLowerCase().replace("_", "-");
    return (lang === "pt-br" ? 100 : lang.startsWith("pt") ? 50 : 0)
      + (voice.localService ? 12 : 0) + (/natural|neural|online|enhanced|premium/i.test(voice.name) ? 8 : 0)
      + (voice.default ? 1 : 0);
  };
  return voices.filter(v => /^pt(?:[-_]|$)/i.test(v.lang)).sort((a, b) => score(b) - score(a));
}

export function microphoneLevel(samples: Uint8Array): number {
  if (!samples.length) return 0;
  let sum = 0;
  for (const sample of samples) { const value = (sample - 128) / 128; sum += value * value; }
  return Math.sqrt(sum / samples.length);
}

export function splitSpeechText(text: string, limit = 220): string[] {
  const sentences = text.trim().split(/(?<=[.!?])\s+/u).filter(Boolean);
  const parts: string[] = [];
  let current = "";
  for (const sentence of sentences) {
    const words = sentence.trim().split(/\s+/);
    for (const word of words) {
      if (current && current.length + word.length + 1 > limit) { parts.push(current); current = ""; }
      current += (current ? " " : "") + word;
    }
  }
  if (current) parts.push(current);
  return parts;
}
