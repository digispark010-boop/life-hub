import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();

describe("Android release guards", () => {
  // voice-commands test build only: INTERNET is needed to reach the owner's
  // voice server. main keeps it out (see scripts/play-preflight.mjs), and this
  // test must go back to "omits INTERNET" if voice reaches main without a
  // privacy-policy update.
  it("asks for INTERNET only together with the voice recorder permission", () => {
    const manifest = readFileSync(
      resolve(root, "android/app/src/main/AndroidManifest.xml"),
      "utf8",
    );
    expect(manifest).toContain('android:name="android.permission.INTERNET"');
    expect(manifest).toContain('android:name="android.permission.RECORD_AUDIO"');
  });

  it("patches TimedNotificationPublisher.java so Day-2+ repeats wake through Doze", () => {
    const publisher = readFileSync(
      resolve(
        root,
        "node_modules/@capacitor/local-notifications/android/src/main/java/com/capacitorjs/plugins/localnotifications/TimedNotificationPublisher.java",
      ),
      "utf8",
    );
    expect(publisher).toContain(
      "alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger, pendingIntent);",
    );
    expect(publisher).toContain(
      "alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger, pendingIntent);",
    );
    expect(publisher).not.toContain("alarmManager.setExact(AlarmManager.RTC,");
  });
});
