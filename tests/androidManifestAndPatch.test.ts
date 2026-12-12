import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();

describe("Android release guards", () => {
  it("omits the unused INTERNET permission from AndroidManifest.xml", () => {
    const manifest = readFileSync(
      resolve(root, "android/app/src/main/AndroidManifest.xml"),
      "utf8",
    );
    expect(manifest).not.toContain('android:name="android.permission.INTERNET"');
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
