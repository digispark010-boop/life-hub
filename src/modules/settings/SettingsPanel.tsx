import { useRef, useState } from "react";
import { TimeField } from "../../components/DateTimeField";
import { motion } from "framer-motion";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../../db/db";
import {
  countRecords,
  exportBackup,
  exportOutcomeMessage,
  restoreBackupPayload,
  validateBackupPayload,
} from "../../lib/backup";
import { toast } from "../../lib/toast";
import { useDarkMode } from "../../lib/theme";
import { BodyProfileForm } from "../health/BodyProfileForm";
import { ReminderSoundPicker } from "../alarms/ReminderSoundPicker";
import { setFastingEnabled } from "../health/healthActions";
import {
  lastResyncFailures,
  resyncNativeReminders,
} from "../../lib/reminderSync";
import { CloseButton } from "../../components/IconButton";
import {
  BellIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  DownloadIcon,
  MoonIcon,
  NoteIcon,
  SunIcon,
  SunriseIcon,
  UploadIcon,
} from "../../components/Icons";
import {
  openExactAlarmSetting,
  reminderDiagnostics,
  scheduleTestInOneMinute,
  type ReminderDiagnostics,
} from "../../lib/notify";
import { TextButton } from "../../components/TextButton";

/**
 * Everything that used to live in the header, plus body basics.
 *
 * A full-screen panel rather than a Dashboard card because Import REPLACES
 * ALL DATA — a destructive action shouldn't sit one mis-tap away on the
 * screen you open twenty times a day. And not an 8th tab: seven already
 * leave ~64px each, an eighth truncates the labels.
 *
 * No exit animation: content is static, but the rule that matters here is
 * that an AnimatePresence whose subtree ever gains a looping animation
 * strands an invisible tap-blocking layer (see AlarmOverlay).
 */

/** A tappable row. Fixed min-height so every target clears Android's 48dp. */
function Row({
  icon,
  label,
  hint,
  onClick,
  trailing,
  danger,
}: {
  icon: React.ReactNode;
  label: string;
  hint?: string;
  onClick?: () => void;
  trailing?: React.ReactNode;
  danger?: boolean;
}) {
  const inner = (
    <>
      <span className="flex w-6 flex-shrink-0 justify-center text-slate-500 dark:text-slate-400">
        {icon}
      </span>
      <span className="min-w-0 flex-1 text-left">
        <span
          className={`block text-sm font-medium ${
            danger
              ? "text-red-500"
              : "text-slate-800 dark:text-slate-100"
          }`}
        >
          {label}
        </span>
        {hint && (
          <span className="block text-xs text-slate-500 dark:text-slate-400">{hint}</span>
        )}
      </span>
      {trailing}
    </>
  );

  const cls =
    "flex min-h-[52px] w-full items-center gap-3 rounded-2xl px-3 py-2 text-left transition-colors";

  return onClick ? (
    <motion.button whileTap={{ scale: 0.985 }} onClick={onClick} className={`${cls} hover:bg-slate-100 dark:hover:bg-slate-700/50`}>
      {inner}
    </motion.button>
  ) : (
    <div className={cls}>{inner}</div>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="mb-1.5 px-3 text-caption font-semibold text-slate-500 dark:text-slate-400">
        {title}
      </div>
      <div className="glass rounded-3xl border border-white/60 bg-white/80 p-1.5 shadow-e2 dark:border-white/5 dark:bg-slate-800/60 dark:shadow-e2-dark">
        {children}
      </div>
    </div>
  );
}

export function SettingsPanel({ onClose }: { onClose: () => void }) {
  const settings = useLiveQuery(() => db.appSettings.get(1), []);
  const [darkMode, toggleDark] = useDarkMode();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [diag, setDiag] = useState<ReminderDiagnostics | null>(null);
  const [showPrivacy, setShowPrivacy] = useState(false);
  // undefined (pre-existing installs) and `true` both mean on — see db.ts.
  const nightOn = settings?.nightReminderEnabled !== false;

  const toggleNightReminder = async () => {
    await db.appSettings.update(1, { nightReminderEnabled: !nightOn });
    await resyncNativeReminders();
  };

  const setNightReminderTime = async (time: string) => {
    await db.appSettings.update(1, { nightReminderTime: time });
    await resyncNativeReminders();
  };

  const lastBackup = settings?.lastBackupAt
    ? new Date(settings.lastBackupAt).toLocaleDateString()
    : "Never";

  const handleExport = async () => {
    try {
      // Shared with the home-screen nudge so the two can never word it
      // differently again — see exportOutcomeMessage.
      toast(exportOutcomeMessage(await exportBackup()));
    } catch (err) {
      console.error(err);
      toast("Export failed.", "error");
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      let parsed: unknown;
      try {
        parsed = JSON.parse(await file.text());
      } catch {
        throw new Error("That file isn't valid JSON.");
      }
      const payload = validateBackupPayload(parsed);
      const total = countRecords(payload);
      if (
        !confirm(
          `Replace ALL current data with ${total} records from this backup?`,
        )
      )
        return;
      await restoreBackupPayload(payload);
      toast("Backup restored.");
    } catch (err) {
      console.error(err);
      toast(err instanceof Error ? err.message : "Import failed.", "error");
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
      className="fixed inset-0 z-40 overflow-y-auto bg-slate-50 dark:bg-slate-900"
    >
      <div
        className="mx-auto flex max-w-md flex-col gap-5 p-4"
        style={{
          paddingTop: "calc(var(--sat) + 1rem)",
          paddingBottom: "calc(var(--sab) + 2rem)",
        }}
      >
        <div className="flex items-center justify-between">
          <h1 className="text-title text-slate-900 dark:text-white">
            Settings
          </h1>
          <CloseButton onClose={onClose} label="Close settings" />
        </div>

        <Section title="About you">
          <div className="p-2">
            {/* Reused in place from the health module rather than moved —
                moving it would invert the dependency (settings → health
                domain logic) for no benefit. */}
            <BodyProfileForm profile={settings?.bodyProfile} />
          </div>
        </Section>

        <Section title="Appearance">
          <Row
            icon={darkMode ? <MoonIcon size={16} /> : <SunIcon size={16} />}
            label="Dark mode"
            hint={darkMode ? "On" : "Off"}
            onClick={toggleDark}
            trailing={
              <span
                className={`relative h-6 w-11 flex-shrink-0 rounded-full transition-colors ${
                  darkMode ? "bg-cyan-500" : "bg-slate-300 dark:bg-slate-600"
                }`}
              >
                <motion.span
                  layout
                  transition={{ type: "spring", stiffness: 500, damping: 32 }}
                  className="absolute top-0.5 h-5 w-5 rounded-full bg-white shadow"
                  style={{ left: darkMode ? 22 : 2 }}
                />
              </span>
            }
          />
        </Section>

        <Section title="Reminders">
          <div className="p-2">
            <ReminderSoundPicker />
          </div>
          <Row
            icon={<SunriseIcon size={16} />}
            label="Night reminder"
            hint={
              nightOn
                ? `Plan tomorrow — ${settings?.nightReminderTime ?? "21:00"}`
                : "Off"
            }
            onClick={toggleNightReminder}
            trailing={
              <span
                className={`relative h-6 w-11 flex-shrink-0 rounded-full transition-colors ${
                  nightOn ? "bg-cyan-500" : "bg-slate-300 dark:bg-slate-600"
                }`}
              >
                <motion.span
                  layout
                  transition={{ type: "spring", stiffness: 500, damping: 32 }}
                  className="absolute top-0.5 h-5 w-5 rounded-full bg-white shadow"
                  style={{ left: nightOn ? 22 : 2 }}
                />
              </span>
            }
          />
          {nightOn && (
            <div className="px-3 pb-2">
              <TimeField
                label="Remind me at"
                value={settings?.nightReminderTime ?? "21:00"}
                onCommit={setNightReminderTime}
              />
            </div>
          )}
          <Row
            icon={<MoonIcon size={16} />}
            label="Track fasts"
            hint={
              settings?.fastingEnabled
                ? "Shown in Health"
                : "Hidden — turn on if you keep fasts"
            }
            onClick={() => setFastingEnabled(!settings?.fastingEnabled)}
            trailing={
              <span
                className={`relative h-6 w-11 flex-shrink-0 rounded-full transition-colors ${
                  settings?.fastingEnabled
                    ? "bg-cyan-500"
                    : "bg-slate-300 dark:bg-slate-600"
                }`}
              >
                <motion.span
                  layout
                  transition={{ type: "spring", stiffness: 500, damping: 32 }}
                  className="absolute top-0.5 h-5 w-5 rounded-full bg-white shadow"
                  style={{ left: settings?.fastingEnabled ? 22 : 2 }}
                />
              </span>
            }
          />
        </Section>

        {/*
          A reminder that does not arrive fails silently in three different
          ways — permission refused, channel missing so Android drops the
          post, or nothing scheduled at all — and none of them show up
          anywhere on the phone. This asks the OS what it is actually holding
          and prints the answer, so the failure can be named rather than
          guessed at from "it didn't go off".
        */}
        <Section title="Reminders">
          <Row
            icon={<BellIcon size={16} on />}
            label="Check reminder delivery"
            hint="Asks Android what it has actually scheduled"
            onClick={async () => {
              setDiag(await reminderDiagnostics());
            }}
          />
          <Row
            icon={<BellIcon size={16} />}
            label="Test in 1 minute"
            hint="Then press Home — don't swipe the app away — and wait"
            onClick={async () => {
              try {
                const at = await scheduleTestInOneMinute();
                toast(
                  `Test set for ${at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}. Press Home and wait.`,
                );
              } catch (err) {
                toast(
                  `Couldn't schedule the test: ${err instanceof Error ? err.message : String(err)}`,
                  "error",
                );
              }
            }}
          />
          {diag && (
            <div className="px-3 pb-3 text-caption text-slate-600 dark:text-slate-300">
              <p>Build: {diag.native ? "native app" : "browser"}</p>
              <p>Permission: {diag.permission}</p>
              {/* Without exact alarms the plugin quietly schedules an
                  inexact one, which Android may deliver very late — the
                  reminder is "scheduled" yet never seems to arrive. */}
              <p
                className={
                  diag.exactAlarms === "denied"
                    ? "font-semibold text-rose-600 dark:text-rose-400"
                    : ""
                }
              >
                Exact alarms:{" "}
                {diag.exactAlarms === "granted"
                  ? "allowed"
                  : diag.exactAlarms === "denied"
                    ? "NOT allowed — reminders can arrive late or not at all"
                    : "unknown"}
              </p>
              {diag.exactAlarms === "denied" && (
                <TextButton
                  className="-ml-3"
                  onClick={async () => {
                    await openExactAlarmSetting();
                    toast("Turn on “Allow setting alarms and reminders”, then come back and check again.");
                  }}
                >
                  Allow exact alarms
                </TextButton>
              )}
              <p>
                Channels:{" "}
                {diag.channels.length === 0
                  ? "none created"
                  : diag.channels
                      .map((c) => `${c.id} ${c.ok ? "ok" : `FAILED ${c.error}`}`)
                      .join(", ")}
              </p>
              <p>
                Scheduled: {diag.pendingError ?? `${diag.pending.length} queued`}
              </p>
              {diag.pending.map((p) => (
                <p key={p.id} className="pl-2">
                  #{p.id} {p.at} — {p.title}
                </p>
              ))}
              {/* Each reminder now fails alone at launch instead of silently
                  taking every later one down with it — and this is where
                  those individual failures become visible. */}
              {lastResyncFailures().length > 0 && (
                <>
                  <p className="font-semibold text-rose-600 dark:text-rose-400">
                    Failed at last launch:
                  </p>
                  {lastResyncFailures().map((f, i) => (
                    <p key={i} className="pl-2">
                      {f.what} — {f.error}
                    </p>
                  ))}
                </>
              )}
            </div>
          )}
        </Section>

        <Section title="Your data">
          <Row
            icon={<DownloadIcon size={16} />}
            label="Export a backup"
            hint={`Last backup: ${lastBackup}`}
            onClick={handleExport}
          />
          <Row
            icon={<UploadIcon size={16} />}
            label="Restore from a backup"
            hint="Replaces everything currently in the app"
            onClick={() => fileInputRef.current?.click()}
            danger
          />
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleImport}
            className="hidden"
          />
          <Row
            icon={<NoteIcon size={16} />}
            label="Privacy policy"
            hint="No account, no servers, no ads or tracking"
            onClick={() => setShowPrivacy((v) => !v)}
            trailing={
              showPrivacy ? (
                <ChevronDownIcon size={16} className="text-slate-500 dark:text-slate-400" />
              ) : (
                <ChevronRightIcon size={16} className="text-slate-500 dark:text-slate-400" />
              )
            }
          />
          {showPrivacy && (
            <div className="space-y-2 px-3 pb-3 text-caption text-slate-600 dark:text-slate-300">
              <p>
                Life Mentor stores your habits, tasks, notes, goals, alarms,
                money records, and health entries locally on your device. The
                app has no account, no ads, no analytics, and makes no network
                requests.
              </p>
              <p>
                If Android Google Backup is enabled in your phone settings,
                Android may back up app data to your own encrypted Google
                account. We never receive any of it.
              </p>
              <p>
                Full policy:{" "}
                <a
                  href="https://digispark010-boop.github.io/life-hub/privacy.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline text-cyan-600 dark:text-cyan-400"
                >
                  digispark010-boop.github.io/life-hub/privacy.html
                </a>
              </p>
            </div>
          )}
        </Section>

        <p className="px-3 text-center text-xs text-slate-500 dark:text-slate-400">
          Everything stays on this device. We never receive any of it.
        </p>
      </div>
    </motion.div>
  );
}
