import { useEffect } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { SystemBars, SystemBarsStyle } from "@capacitor/core";
import { db } from "../db/db";

/**
 * The last theme we applied, mirrored in localStorage for the pre-paint
 * script in index.html. Used as the answer while the database is still
 * loading, instead of a hard-coded default.
 */
function mirroredDarkMode(): boolean {
  try {
    const v = localStorage.getItem("lm-dark");
    if (v !== null) return v === "1";
  } catch {
    /* private mode */
  }
  return true; // matches the app's default and index.html
}

export function useDarkMode(): [boolean, () => void] {
  const settings = useLiveQuery(() => db.appSettings.get(1));
  // `undefined` means the query hasn't answered yet (or there is no row).
  // Every new caller of this hook starts there — Settings mounts its own
  // copy — and it used to fall back to `true` and APPLY it: a light-theme
  // user saw the whole screen flash black for a moment each time Settings
  // opened. While loading, report the last applied value and change nothing.
  const loaded = settings !== undefined;
  const darkMode = settings?.darkMode ?? mirroredDarkMode();

  useEffect(() => {
    if (!loaded) return;
    document.documentElement.classList.toggle("dark", darkMode);
    document.documentElement.style.colorScheme = darkMode ? "dark" : "light";
    // Mirror for the pre-paint script in index.html. Written on every
    // resolution rather than only on toggle, so an Import that rewrites
    // appSettings also corrects the mirror.
    try {
      localStorage.setItem("lm-dark", darkMode ? "1" : "0");
    } catch {
      /* private mode — the app still works, just flashes on cold start */
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    meta?.setAttribute("content", darkMode ? "#0a0810" : "#f6f5f8");
    // The status bar now sits over our own header, so its icons must follow
    // OUR theme rather than Android's night setting. `Dark` means light
    // content on a dark background. No-ops off-device.
    SystemBars.setStyle({
      style: darkMode ? SystemBarsStyle.Dark : SystemBarsStyle.Light,
    }).catch(() => {});
  }, [darkMode, loaded]);

  const toggle = () => {
    db.appSettings.update(1, { darkMode: !darkMode });
  };

  return [darkMode, toggle];
}
