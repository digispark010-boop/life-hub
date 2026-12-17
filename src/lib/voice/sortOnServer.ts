/**
 * Asks the owner's n8n server to sort the heard sentence into app items.
 *
 * Speech-to-text spells Tanglish loosely ("remain pannavum", "azhairum
 * vaissirum"), more loosely than phone rules can follow. The server passes
 * the sentence to a free Groq chat model and sends back the same item
 * shapes the phone's own parser makes. The Groq key stays on the server.
 *
 * Nothing here acts. What comes back is checked field by field, anything
 * that doesn't fit is dropped, and the items are still shown on the confirm
 * card for a tap. When the server can't be reached or sends nothing usable,
 * the caller falls back to the phone's own rules.
 */
import { localDateStr, localTimeStr } from "../dates";
import { cleanActions } from "./cleanActions";
import type { VoiceAction } from "./parseCommand";
import { postToVoiceServer, readBody } from "./transcribe";

const DEFAULT_SORT_URL = "https://n8n.ragulkumarai.com/webhook/life-mentor-sort";
const SORT_URL: string = import.meta.env.VITE_VOICE_SORT_URL || DEFAULT_SORT_URL;

/** Resolves with the sorted items. Throws when the server can't help, so
 *  the caller can use the phone's rules instead. */
export async function sortOnServer(text: string, now = new Date()): Promise<VoiceAction[]> {
  const { status, raw } = await postToVoiceServer(
    SORT_URL,
    { text: text.slice(0, 2000), today: localDateStr(now), now: localTimeStr(now) },
    30000,
  );
  if (status < 200 || status >= 300) throw new Error(`sorting server answered ${status}`);
  const body = readBody(raw);
  const actions = cleanActions(body?.actions);
  // Nothing it could use: let the phone's rules have a go instead.
  if (!actions.some((a) => a.type !== "unknown")) throw new Error("sorting server sent no items");
  return actions;
}
