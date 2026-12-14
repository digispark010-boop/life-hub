import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

/**
 * Automated Google Play pre-submission policy & security pre-flight check.
 * Adapted from Google Play policy checks (devsemih/appstore-review-skill)
 * and Android security hygiene checks (muellerberndt/android_app_security_checklist).
 */
const root = process.cwd();
const failures = [];
const passes = [];

function check(label, ok, detail = "") {
  if (ok) {
    passes.push(label);
  } else {
    failures.push(`${label}${detail ? ` — ${detail}` : ""}`);
  }
}

function readUtf8(relPath) {
  return readFileSync(resolve(root, relPath), "utf8");
}

function walkFiles(dir, exts) {
  const results = [];
  if (!existsSync(dir)) return results;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

// 1. Target SDK >= 35 (Google Play 2025/2026 hard gate)
const varsGradle = readUtf8("android/variables.gradle");
const targetMatch = varsGradle.match(/targetSdkVersion\s*=\s*(\d+)/);
const targetSdk = targetMatch ? Number(targetMatch[1]) : 0;
check("targetSdkVersion >= 35", targetSdk >= 35, `found ${targetSdk}`);

// 2. AndroidManifest.xml permission & security hygiene
const manifest = readUtf8("android/app/src/main/AndroidManifest.xml");
const forbiddenPerms = [
  "android.permission.INTERNET",
  "android.permission.READ_SMS",
  "android.permission.SEND_SMS",
  "android.permission.READ_CALL_LOG",
  "android.permission.MANAGE_EXTERNAL_STORAGE",
  "android.permission.QUERY_ALL_PACKAGES",
  "android.permission.ACCESS_FINE_LOCATION",
  "android.permission.ACCESS_BACKGROUND_LOCATION",
  "com.google.android.gms.permission.AD_ID",
];
for (const perm of forbiddenPerms) {
  check(`Manifest omits ${perm}`, !manifest.includes(`android:name="${perm}"`));
}
check(
  'Manifest omits android:debuggable="true"',
  !manifest.includes('android:debuggable="true"'),
);
check(
  'Manifest omits android:usesCleartextTraffic="true"',
  !manifest.includes('android:usesCleartextTraffic="true"'),
);

// 3. Privacy policy: public page + in-app link (required by Google Play)
const privacyUrl = "https://digispark010-boop.github.io/life-hub/privacy.html";
check("public/privacy.html exists", existsSync(resolve(root, "public/privacy.html")));
const srcFiles = walkFiles(resolve(root, "src"), [".ts", ".tsx"]);
const hasInAppPrivacy = srcFiles.some((f) => readFileSync(f, "utf8").includes(privacyUrl));
check("In-app Privacy Policy HTTPS link present in src/", hasInAppPrivacy, privacyUrl);

// 4. No placeholder text or TEMP-VERIFY markers in src/
const badMarkers = ["TEMP-VERIFY", "Lorem ipsum", "lorem ipsum"];
for (const marker of badMarkers) {
  const hit = srcFiles.find((f) => readFileSync(f, "utf8").includes(marker));
  check(`No "${marker}" in src/`, !hit, hit ?? "");
}

// 5. No third-party tracking/ad SDKs in package.json (matches Data Safety = No collection)
const pkg = JSON.parse(readUtf8("package.json"));
const allDeps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
const bannedSdks = [
  "firebase",
  "sentry",
  "amplitude",
  "mixpanel",
  "appsflyer",
  "admob",
  "facebook",
];
const foundTracker = allDeps.find((dep) =>
  bannedSdks.some((s) => dep.toLowerCase().includes(s)),
);
check("No analytics/ad/crash SDKs in package.json", !foundTracker, foundTracker ?? "");

// 6. Store assets present
check(
  "Store feature graphic exists (docs/store/feature-graphic.png)",
  existsSync(resolve(root, "docs/store/feature-graphic.png")),
);

// 7. TimedNotificationPublisher Doze-wakeup patch applied (if node_modules installed)
const pubPath = resolve(
  root,
  "node_modules/@capacitor/local-notifications/android/src/main/java/com/capacitorjs/plugins/localnotifications/TimedNotificationPublisher.java",
);
if (existsSync(pubPath)) {
  const pubSrc = readFileSync(pubPath, "utf8");
  check(
    "TimedNotificationPublisher Doze-wakeup patch applied",
    pubSrc.includes("setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP"),
  );
}

console.log(`[play-preflight] ${passes.length} checks passed.`);
if (failures.length > 0) {
  console.error(`[play-preflight] ${failures.length} check(s) FAILED:`);
  for (const f of failures) {
    console.error(`  - ${f}`);
  }
  process.exit(1);
}
console.log("[play-preflight] ALL CHECKS PASSED — ready for Play Store.");
