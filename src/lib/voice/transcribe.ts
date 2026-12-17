/**
 * Sends a recorded message to the owner's own n8n server, which asks
 * Groq's free Whisper model (whisper-large-v3) for the text.
 *
 * The Groq key stays on that server. The app only carries a voice key
 * for the server's Basic Auth, set at build time from the VOICE_KEY GitHub
 * secret; without it, the app uses the phone's own listener instead.
 *
 * The model may write Tamil words in Tamil script, so the text is turned
 * into Tanglish letters before the parser reads it.
 */
import { Capacitor, CapacitorHttp } from "@capacitor/core";
import { tamilToLatin } from "./tamilToLatin";

const DEFAULT_URL = "https://n8n.ragulkumarai.com/webhook/life-mentor-voice";
const VOICE_URL: string = import.meta.env.VITE_VOICE_URL || DEFAULT_URL;
const VOICE_KEY: string = import.meta.env.VITE_VOICE_KEY || "";

export function serverVoiceConfigured(): boolean {
  return VOICE_KEY.length > 0;
}

export function readBody(raw: unknown): Record<string, unknown> | null {
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
}

/** POSTs JSON to the owner's voice server with the voice key. */
export async function postToVoiceServer(
  url: string,
  data: Record<string, unknown>,
  readTimeout = 90000,
): Promise<{ status: number; raw: unknown }> {
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Basic ${btoa(`lifementor:${VOICE_KEY}`)}`,
  };
  if (Capacitor.isNativePlatform()) {
    // Native HTTP: no browser CORS rules between the app and the server.
    const res = await CapacitorHttp.post({ url, headers, data, connectTimeout: 15000, readTimeout });
    return { status: res.status, raw: res.data };
  }
  const res = await fetch(url, { method: "POST", headers, body: JSON.stringify(data) });
  return { status: res.status, raw: await res.text() };
}

/** Resolves with the heard text in Latin letters ("" if nothing was said). */
export async function transcribeOnServer(base64Wav: string): Promise<string> {
  const { status, raw } = await postToVoiceServer(VOICE_URL, { audio: base64Wav, format: "wav" });

  const body = readBody(raw);
  if (status >= 200 && status < 300 && typeof body?.text === "string") {
    return tamilToLatin(body.text.trim());
  }
  if (status === 401 || status === 403) throw new Error("the voice key was not accepted");
  if (status === 404) throw new Error("the voice server is switched off");
  const detail = typeof body?.error === "string" ? `: ${body.error}` : "";
  throw new Error(`voice server answered ${status}${detail}`);
}
