import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Patch @capacitor/local-notifications TimedNotificationPublisher.java so
 * repeating reminders (habits, tasks, notes, alarms, nightly) keep waking the
 * phone through Doze on Day 2+.
 *
 * Root cause proven on Samsung SM-A366E (Android 17) via `adb shell dumpsys alarm`:
 * Day 1 is scheduled by LocalNotificationManager with `setExactAndAllowWhileIdle(RTC_WAKEUP)`
 * (`flags=0x5`), but when it fires and TimedNotificationPublisher reschedules Day 2,
 * the upstream plugin hardcodes `alarmManager.setExact(AlarmManager.RTC, ...)` (`flags=0x1` —
 * non-wakeup, deferred by Doze).
 */
const target = resolve(
  process.cwd(),
  "node_modules/@capacitor/local-notifications/android/src/main/java/com/capacitorjs/plugins/localnotifications/TimedNotificationPublisher.java",
);

if (!existsSync(target)) {
  console.log("[patch-local-notifications] Target not found, skipping:", target);
  process.exit(0);
}

const replacements = [
  [
    "alarmManager.set(AlarmManager.RTC, trigger, pendingIntent);",
    "alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger, pendingIntent);",
  ],
  [
    "alarmManager.setExact(AlarmManager.RTC, trigger, pendingIntent);",
    "alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger, pendingIntent);",
  ],
];

let src = readFileSync(target, "utf8");
let changed = false;

for (const [from, to] of replacements) {
  if (src.includes(to)) {
    continue;
  }
  if (!src.includes(from)) {
    console.error(
      `[patch-local-notifications] Expected snippet not found in ${target}:\n  ${from}`,
    );
    process.exit(1);
  }
  src = src.replace(from, to);
  changed = true;
}

if (changed) {
  writeFileSync(target, src, "utf8");
  console.log("[patch-local-notifications] Patched TimedNotificationPublisher.java for RTC_WAKEUP + allowWhileIdle.");
} else {
  console.log("[patch-local-notifications] TimedNotificationPublisher.java already patched.");
}
