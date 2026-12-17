import { useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { Mic, Square } from "lucide-react";
import { Button } from "../../components/Button";
import { inputClass } from "../../components/inputStyles";
import {
  AlertIcon,
  CheckSquareIcon,
  ClockIcon,
  NoteIcon,
  WalletIcon,
  XIcon,
} from "../../components/Icons";
import { parseVoiceCommand, type VoiceAction } from "../../lib/voice/parseCommand";
import { applyVoiceActions } from "../../lib/voice/applyActions";
import { listenOnce, voiceAvailable } from "../../lib/voice/listen";
import { canRecord, MAX_SECONDS, startRecording, type Recording } from "../../lib/voice/record";
import { serverVoiceConfigured, transcribeOnServer } from "../../lib/voice/transcribe";
import { sortOnServer } from "../../lib/voice/sortOnServer";
import { toast } from "../../lib/toast";

const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function dayLabel(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  const today = new Date();
  const diff = Math.round(
    (date.getTime() - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) /
      86400000,
  );
  if (diff === 0) return "today";
  if (diff === 1) return "tomorrow";
  return `${DAY[date.getDay()]} ${d} ${date.toLocaleString("en-IN", { month: "short" })}`;
}

function clock(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  const h12 = h % 12 || 12;
  return `${h12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

function describe(a: VoiceAction): { Icon: (p: { size?: number }) => React.ReactElement; text: string } {
  switch (a.type) {
    case "alarm":
      return {
        Icon: ClockIcon,
        text: a.label
          ? `Remind ${dayLabel(a.date)} at ${clock(a.time)} · ${a.label}`
          : `Alarm ${dayLabel(a.date)} at ${clock(a.time)}`,
      };
    case "task":
      return { Icon: CheckSquareIcon, text: a.dueDate ? `${a.title} · ${dayLabel(a.dueDate)}` : a.title };
    case "expense":
      return { Icon: WalletIcon, text: `₹${a.amount.toLocaleString("en-IN")} · ${a.category}` };
    case "note":
      return { Icon: NoteIcon, text: a.text };
    default:
      return { Icon: AlertIcon, text: `Didn't catch: “${a.text}”` };
  }
}

/**
 * Say (or type) one sentence → see what the app understood → confirm.
 * Nothing is created until "Add" is pressed, and each line can be dropped
 * first. Lines it didn't understand are shown, never acted on.
 */
export function VoiceCapture({ onDone }: { onDone: () => void }) {
  const [text, setText] = useState("");
  const [proposed, setProposed] = useState<VoiceAction[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [canListen, setCanListen] = useState(false);
  const [listening, setListening] = useState(false);
  /** What the mic did, shown in the card itself: toasts can sit behind the
   *  sheet, and "no response" on a phone is impossible to diagnose. */
  const [micStatus, setMicStatus] = useState("");
  /** "server": record the whole message and send it to the owner's voice
   *  server. "phone": Android's own listener, which stops at a pause. The
   *  server is tried first; after it fails once, the next tap uses the phone. */
  const [mode, setMode] = useState<"server" | "phone">(() =>
    serverVoiceConfigured() && Capacitor.isNativePlatform() && canRecord() ? "server" : "phone",
  );
  const [phoneListener, setPhoneListener] = useState(false);
  const recordingRef = useRef<Recording | null>(null);
  const [recordingSecs, setRecordingSecs] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    voiceAvailable().then((ok) => {
      if (!alive) return;
      setPhoneListener(ok);
      setCanListen(ok || mode === "server");
    });
    return () => {
      alive = false;
      recordingRef.current?.cancel();
    };
    // Checked once when the card opens; mode only narrows from here.
  }, []);

  const isRecording = recordingSecs !== null;
  useEffect(() => {
    if (!isRecording) return;
    const id = setInterval(() => setRecordingSecs((s) => (s === null ? s : s + 1)), 1000);
    return () => clearInterval(id);
  }, [isRecording]);

  /** Each sort gets a number, so a slow server answer for an older
   *  sentence never replaces the items for the newer one. */
  const sortRun = useRef(0);
  const [sorting, setSorting] = useState(false);

  /** Sorts the sentence into items. The owner's server (a free Groq model)
   *  reads loose Tanglish better than the phone's rules, so it goes first
   *  when the voice key is set; the rules are used when it can't help. */
  const understand = async (sentence = text) => {
    const run = ++sortRun.current;
    if (!serverVoiceConfigured()) {
      setProposed(parseVoiceCommand(sentence));
      return;
    }
    setSorting(true);
    setProposed(null);
    let items: VoiceAction[];
    try {
      items = await sortOnServer(sentence);
    } catch (err) {
      console.error(err);
      items = parseVoiceCommand(sentence);
    }
    if (run !== sortRun.current) return;
    setProposed(items);
    setSorting(false);
  };

  const addHeard = (heard: string, again: string) => {
    const combined = text.trim() ? `${text.trim()} ${heard}` : heard;
    setMicStatus(`Heard: “${heard}” — ${again}`);
    setText(combined);
    void understand(combined);
  };

  const finishRecording = async () => {
    const rec = recordingRef.current;
    if (!rec) return;
    recordingRef.current = null;
    setRecordingSecs(null);
    setListening(true);
    setMicStatus("Turning your voice into text…");
    try {
      const { base64, seconds, loud } = await rec.stop();
      if (seconds < 0.5 || !loud) {
        setMicStatus("Heard nothing. Tap the mic, speak, then tap stop.");
        return;
      }
      const heard = await transcribeOnServer(base64);
      if (!heard) {
        setMicStatus("Couldn't make out any words. Try again a little closer to the phone.");
        return;
      }
      addHeard(heard, "tap the mic again to add more.");
    } catch (err) {
      console.error(err);
      const raw = err instanceof Error ? err.message : String(err);
      if (phoneListener) {
        setMode("phone");
        setMicStatus(`Couldn't turn that into text (${raw || "no detail"}). Tap the mic again to use the phone's listener.`);
      } else {
        setMicStatus(`Couldn't turn that into text (${raw || "no detail"}). You can type it instead.`);
      }
    } finally {
      setListening(false);
    }
  };

  const record = async () => {
    if (recordingRef.current) {
      await finishRecording();
      return;
    }
    try {
      recordingRef.current = await startRecording(() => void finishRecording());
      setRecordingSecs(0);
      setMicStatus("Recording… say everything, then tap stop.");
    } catch (err) {
      console.error(err);
      const raw = err instanceof Error ? err.message : String(err);
      if (phoneListener) setMode("phone");
      setMicStatus(
        /permission|denied|notallowed/i.test(raw)
          ? "Microphone is off for Life Mentor. Turn it on in Settings → Apps."
          : `Couldn't start recording (${raw || "no detail"}).${phoneListener ? " Tap the mic again to use the phone's listener." : ""}`,
      );
    }
  };

  const listen = async () => {
    if (mode === "server") {
      await record();
      return;
    }
    setListening(true);
    setMicStatus("Listening…");
    try {
      const heard = await listenOnce();
      if (!heard) {
        setMicStatus("Heard nothing. Try again a little closer to the phone.");
        return;
      }
      // Add to what's already there instead of replacing it. Google stops
      // listening at the first pause ("naalaikum" and nothing after, on the
      // owner's phone), so a sentence often takes two taps.
      addHeard(heard, "tap the mic again to add more.");
    } catch (err) {
      console.error(err);
      const raw = err instanceof Error ? err.message : String(err);
      setMicStatus(
        /permission/i.test(raw)
          ? "Microphone is off for Life Mentor. Turn it on in Settings → Apps."
          : // Keep the raw code: it is what tells "cancelled" (0) from a
            // recogniser fault, and the owner can read it back to us.
            `Couldn't listen (${raw || "no detail"}). You can type it instead.`,
      );
    } finally {
      setListening(false);
    }
  };

  const actionable = (proposed ?? []).filter((a) => a.type !== "unknown");

  const confirm = async () => {
    setSaving(true);
    try {
      const { created } = await applyVoiceActions(actionable);
      toast(created === 1 ? "Added 1 item." : `Added ${created} items.`);
      setText("");
      setProposed(null);
      onDone();
    } catch (err) {
      console.error(err);
      // Actions are saved one by one, so some may already be in. Say so.
      toast("Couldn't add everything. Check your lists before trying again.", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mb-4 flex flex-col gap-2 border-b border-slate-200/70 pb-4 dark:border-white/5">
      <label className="text-caption font-semibold text-slate-500 dark:text-slate-400" htmlFor="voice-text">
        Say it in one line
      </label>
      <div className="flex gap-2">
        <input
          id="voice-text"
          value={text}
          onChange={(e) => {
            sortRun.current++;
            setSorting(false);
            setText(e.target.value);
            setProposed(null);
          }}
          onKeyDown={(e) => e.key === "Enter" && text.trim() && !sorting && void understand()}
          placeholder="naliku 8 manikku alarm, bank ku call pannanum…"
          className={inputClass}
        />
        {canListen && (
          <button
            type="button"
            onClick={listen}
            disabled={listening}
            aria-label={isRecording ? "Stop recording" : "Speak"}
            className={`grid h-11 w-11 shrink-0 place-items-center rounded-full text-white disabled:opacity-50 ${
              isRecording ? "bg-rose-600" : "bg-teal-600"
            }`}
          >
            {isRecording ? <Square size={18} /> : <Mic size={20} />}
          </button>
        )}
        <Button onClick={() => void understand()} disabled={!text.trim() || sorting}>
          Go
        </Button>
      </div>
      {micStatus && (
        <p role="status" className="text-sm font-medium text-slate-700 dark:text-slate-200">
          {micStatus}
          {isRecording && ` ${recordingSecs}s / ${MAX_SECONDS}s`}
        </p>
      )}
      {canListen && (
        <p className="text-caption text-slate-500 dark:text-slate-400">
          {mode === "server"
            ? "Your recording goes to your own Life Mentor voice server, which uses a speech-to-text service (Whisper, run by Groq) to turn it into text and a free Groq AI model to sort the text into items. The recording isn't kept on the phone."
            : "Your phone's speech service turns voice into text and may go online to do it. Life Mentor only gets the text."}
          {mode === "phone" && serverVoiceConfigured() &&
            " The text is then sorted into items on your own Life Mentor server, using a free Groq AI model."}
        </p>
      )}

      {sorting && (
        <p role="status" className="text-sm text-slate-500 dark:text-slate-400">
          Sorting into alarms, tasks and expenses…
        </p>
      )}

      {proposed && (
        <div className="flex flex-col gap-1.5" aria-live="polite">
          {proposed.length === 0 && (
            <p className="text-sm text-slate-500 dark:text-slate-400">Nothing to add.</p>
          )}
          {proposed.map((a, i) => {
            const { Icon, text: line } = describe(a);
            const unknown = a.type === "unknown";
            return (
              <div
                key={i}
                className={`flex min-h-11 items-center gap-2 rounded-xl px-3 py-2 text-sm ${
                  unknown
                    ? "bg-amber-500/10 text-amber-700 dark:text-amber-300"
                    : "bg-slate-100 text-slate-800 dark:bg-slate-700/50 dark:text-slate-100"
                }`}
              >
                <Icon size={16} />
                <span className="flex-1">{line}</span>
                <button
                  type="button"
                  aria-label={`Remove: ${line}`}
                  onClick={() => setProposed(proposed.filter((_, j) => j !== i))}
                  className="-mr-2 grid h-11 w-11 place-items-center rounded-full text-slate-400 hover:text-slate-600"
                >
                  <XIcon size={16} />
                </button>
              </div>
            );
          })}
          {actionable.length > 0 && (
            <Button onClick={confirm} disabled={saving}>
              {actionable.length === 1 ? "Add 1 item" : `Add ${actionable.length} items`}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
