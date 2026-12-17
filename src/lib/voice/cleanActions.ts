/**
 * Checks the items the sorting server sends back, field by field, and keeps
 * only what the app can show and create. Kept apart from the network code
 * so it can be tested on its own.
 */
import type { VoiceAction } from "./parseCommand";

const MAX_ITEMS = 10;
const MAX_TEXT = 200;
/** An alarm's name: what a timed reminder is about ("Book Doomsday ticket"). */
const MAX_LABEL = 60;

const isDate = (v: unknown): v is string => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
};

const isTime = (v: unknown): v is string => {
  if (typeof v !== "string" || !/^\d{1,2}:\d{2}$/.test(v)) return false;
  const [h, m] = v.split(":").map(Number);
  return h <= 23 && m <= 59;
};

const shortText = (v: unknown): string | null => {
  if (typeof v !== "string") return null;
  const t = v.replace(/\s+/g, " ").trim().slice(0, MAX_TEXT);
  return t || null;
};

/** Keeps only items the app can show and create, in the app's own shapes. */
export function cleanActions(raw: unknown): VoiceAction[] {
  if (!Array.isArray(raw)) return [];
  const out: VoiceAction[] = [];
  for (const item of raw.slice(0, MAX_ITEMS)) {
    if (!item || typeof item !== "object") continue;
    const a = item as Record<string, unknown>;
    switch (a.type) {
      case "alarm":
        if (isTime(a.time) && isDate(a.date)) {
          const label = shortText(a.label)?.slice(0, MAX_LABEL);
          out.push({
            type: "alarm",
            time: a.time.padStart(5, "0"),
            date: a.date,
            ...(label ? { label } : {}),
          });
        }
        break;
      case "task": {
        const title = shortText(a.title);
        if (title) {
          out.push({ type: "task", title, ...(isDate(a.dueDate) ? { dueDate: a.dueDate } : {}) });
        }
        break;
      }
      case "expense": {
        const amount = typeof a.amount === "string" ? Number(a.amount) : a.amount;
        if (typeof amount === "number" && Number.isFinite(amount) && amount > 0 && amount < 1e8) {
          const category = shortText(a.category)?.slice(0, 40) || "Other";
          out.push({ type: "expense", amount: Math.round(amount * 100) / 100, category });
        }
        break;
      }
      case "note": {
        const text = shortText(a.text);
        if (text) out.push({ type: "note", text });
        break;
      }
      case "unknown": {
        const text = shortText(a.text);
        if (text) out.push({ type: "unknown", text });
        break;
      }
    }
  }
  return out;
}
