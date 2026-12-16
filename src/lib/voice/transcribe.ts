/**
 * Sends a recorded message to the owner's own n8n server, which asks
 * OpenRouter's free Fish Audio "Transcribe 2 Pro" model for the text.
 *
 * The OpenRouter key stays on that server. The app only carries a voice key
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

function readBody(raw: unknown): { text?: unknown; error?: unknown } | null {
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return raw && typeof raw === "object" ? (raw as { text?: unknown; error?: unknown }) : null;
}

/** Resolves with the heard text in Latin letters ("" if nothing was said). */
export async function transcribeOnServer(base64Wav: string): Promise<string> {
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Basic ${btoa(`lifementor:${VOICE_KEY}`)}`,
  };
  const data = { audio: base64Wav, format: "wav" };

  let status: number;
  let raw: unknown;
  if (Capacitor.isNativePlatform()) {
    // Native HTTP: no browser CORS rules between the app and the server.
    const res = await CapacitorHttp.post({
      url: VOICE_URL,
      headers,
      data,
      connectTimeout: 15000,
      readTimeout: 90000,
    });
    status = res.status;
    raw = res.data;
  } else {
    const res = await fetch(VOICE_URL, { method: "POST", headers, body: JSON.stringify(data) });
    status = res.status;
    raw = await res.text();
  }

  const body = readBody(raw);
  if (status >= 200 && status < 300 && typeof body?.text === "string") {
    return tamilToLatin(body.text.trim());
  }
  if (status === 401 || status === 403) throw new Error("the voice key was not accepted");
  if (status === 404) throw new Error("the voice server is switched off");
  const detail = typeof body?.error === "string" ? `: ${body.error}` : "";
  throw new Error(`voice server answered ${status}${detail}`);
}
