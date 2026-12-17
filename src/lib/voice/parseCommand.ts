/**
 * Turns one spoken Tanglish sentence into a list of proposed app actions.
 *
 * Runs entirely on the phone: plain rules, no model, no network. The app only
 * does five things (alarm, task, expense, note — and habits later), so the
 * phrases people use for them are few enough to cover with rules, and a
 * rule never sends a word anywhere or costs anything.
 *
 * Nothing here acts. The result is shown as a confirm card; only what the
 * user approves is created. When unsure, a clause comes back as `unknown`
 * rather than a guess — a wrong alarm is worse than no alarm.
 */
import { localDateStr } from "../dates";

export type VoiceAction =
  /** `label` names what a timed reminder is about; a plain alarm has none. */
  | { type: "alarm"; time: string; date: string; label?: string }
  | { type: "task"; title: string; dueDate?: string }
  | { type: "expense"; amount: number; category: string }
  | { type: "note"; text: string }
  | { type: "unknown"; text: string };

const DAY_WORDS: Record<string, number> = {
  innaiku: 0, innaikku: 0, inniku: 0, inniki: 0, inaiku: 0, today: 0, indru: 0,
  naalaiku: 1, naalaikku: 1, nalaiku: 1, nalaikku: 1, naliku: 1, naalai: 1,
  nalai: 1, naalaike: 1, tomorrow: 1,
  naalanniku: 2, nalanniku: 2, naalannaiku: 2,
};

/** Words between clauses: "…alarm vechiru apram …". Dropped. */
const CONNECTORS = new Set(["apram", "apparam", "aprom", "appuram", "aprm", "then", "and", "also", ","]);

const PM_WORDS = /\b(pm|e+v[ei]ning\w*|saayangalam|sayangalam|saayankalam|night|raathiri|rathiri|iravu|madhiyam|mathiyam|afternoon)\b/;
const AM_WORDS = /\b(am|morning|kaalai|kaalaila|kalai|kalaila|kaalaiyila|kalala|kaalala)\b/;
const ALARM_WORDS = /\b(alarm|ezhuppu|ezhupu|wake)\b/;
const NOTE_TRIGGER = /^(?:(?:idha|itha|this)\s+)?(?:note\s+pannu|note\s+panni\s+vai|ezhudhi\s+vai|ezhuthi\s+vai|note|write\s+down)\b\s*/;
const NOTE_INSIDE = /\b(?:idha|itha|this)?\s*(?:ezhudhi|ezhuthi)\s+vai\b\s*/;
const CURRENCY = /\b(rupees|rupee|rs|ruba|rubaa|rupa|rupaa|roobai|inr)\b|₹/;
const SPEND = /\b(selavu|spent|spend|expense|expenses|pottaen|potten|pottan|kuduthen|kuduthaen)\b/;
/** "remind" as Whisper spells it in a Tanglish sentence ("remain pannavum"). */
const REMIND_WORDS = new Set([
  "remind", "remaind", "remain", "reminder", "remainder", "rimain", "riman", "rimaind", "rimind",
]);
/** Glue words that carry no item of their own: "athai ait pannitu" (add it). */
const GLUE_WORDS = new Set([
  "athai", "adhai", "atha", "adha", "ait", "add", "pannitu", "pannidu", "vanthu", "vandhu",
  "ok", "okay", "sari",
]);
/** Words that only ask to be reminded or to add what was said: "so rimain
 *  pannu" after a thing to do is about that thing, not a new item. */
const isFiller = (w: string) =>
  GLUE_WORDS.has(w) || REMIND_WORDS.has(w) || /^pann/.test(w) || w === "so" || w === "me";
/** A clock time said out loud: "5 oclock", "6 manikku", "7:30 pm". A bare
 *  number is not one, so "1000 rupaa" never becomes a time. */
const SAID_TIME = /\b(\d{1,2})(?:[:.](\d{2}))? ?(?:oclock|manikku|mani|am|pm)\b/;
/** "add milk to shopping list", "shopping list la milk add pannu". */
const SHOPPING_LIST = /\bshopping list\b/;
const SHOPPING_FILLER = new Set([
  "add", "me", "in", "to", "into", "on", "the", "my", "a", "shopping", "list", "la", "le", "il",
  "pannu", "podu", "sethu", "sei", "put", "please",
]);
const REMIND_FILLER = new Set(["for", "about", "at", "to", "ku", "kku", "me", "so", "that", "the"]);

/** "2 naal piraku", "3 naalkkup piraku", "after 2 days", "in 4 days": N days from today. */
const DAYS_LATER =
  /\b(?:(?:after|in) (\d{1,2}) days?|(\d{1,2}) (?:naal\w*|days?) (?:piraku|pirahu|kazhichu|kalichu|kalichi|later|appuram|apram))\b/;

/** Spoken category word → the app's starter category names. */
const CATEGORY_WORDS: Record<string, string> = {
  food: "Food", saapadu: "Food", sapadu: "Food", saapaadu: "Food", lunch: "Food",
  dinner: "Food", breakfast: "Food", tiffin: "Food", hotel: "Food", tea: "Food",
  coffee: "Food", snacks: "Food",
  petrol: "Transport", diesel: "Transport", fuel: "Transport", auto: "Transport",
  bus: "Transport", train: "Transport", uber: "Transport", ola: "Transport",
  cab: "Transport", taxi: "Transport", metro: "Transport", transport: "Transport",
  groceries: "Groceries", grocery: "Groceries", maligai: "Groceries",
  vegetables: "Groceries", milk: "Groceries", paal: "Groceries",
  shopping: "Shopping", dress: "Shopping", clothes: "Shopping", shoes: "Shopping",
  medicine: "Health", hospital: "Health", doctor: "Health", tablet: "Health",
  pharmacy: "Health", health: "Health",
  rent: "Rent", vaadagai: "Rent", travel: "Transport", trip: "Transport",
  recharge: "Subscriptions", netflix: "Subscriptions", subscription: "Subscriptions",
};

/** Words that only carry the sentence, never the category. */
const EXPENSE_FILLER = new Set([
  "ku", "kku", "la", "on", "for", "ah", "a", "the", "i", "naan", "panninen",
  "aachu", "achu", "selavu", "spent", "spend", "pottaen", "potten", "pottan",
  "kuduthen", "kuduthaen", "rupees", "rupee", "rs", "ruba", "rubaa", "rupa", "rupaa",
  "roobai", "inr", "expense", "expenses",
]);

const LEADING_FILLER = [
  "remind me to", "remind me", "i have to", "i need to", "need to", "have to",
  "work la", "velai la", "velaila", "work", "velai", "todo", "tasks", "task",
  "enakku", "enaku", "naan", "to",
];

/** Tanglish "must do" verb: pannanum, anuppanum, vaanganum, poganum…
 *  and the polite "please do" form Whisper writes: tharavum, pannavum. */
const isMustVerb = (w: string) =>
  (w.length > 4 && /(?:anum|aanum|num)$/.test(w) && !/^(minimum|maximum)$/.test(w)) ||
  // "tharanuno", "pukpaananuno": Whisper's "tharanum-nu", "book pannanum-nu".
  (w.length > 6 && /anuno$/.test(w)) ||
  (w.length > 5 && /avum$/.test(w));

/** Whisper's spellings of "alarm" in Tanglish speech: alaram, alarum, azhairum, azhama. */
const ALARM_SPELLING = /^a(?:l|z|zh)a(?:i?r[au]m|ma)$/;

/**
 * Edit distance with adjacent swaps counted as one edit ("alram" → "alarm").
 * Speech-to-text and thumbs both mangle spelling; a keyword one slip away
 * is still that keyword.
 */
function editDistance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
}

/** Keywords worth rescuing from a typo. Short ones are left alone: "alam"
 *  and "nalla" are real words, and one edit away is too close at 4 letters. */
const FUZZY_TARGETS = ["alarm", ...Object.keys(DAY_WORDS).filter((w) => w.length >= 6)];

function canonical(word: string): string {
  if (word.length < 5 || word in DAY_WORDS || /\d/.test(word)) return word;
  if (ALARM_SPELLING.test(word)) return "alarm";
  for (const t of FUZZY_TARGETS) if (editDistance(word, t) <= 1) return t;
  return word;
}

const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
/** A note keeps its commas as written: "call amma , buy milk" → "call amma, buy milk". */
const tidy = (s: string) => s.replace(/\s+,/g, ",").replace(/^[\s,]+|[\s,]+$/g, "");

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/(\d),(?=\d{3}\b)/g, "$1") // 12,000 → 12000
    .replace(/o['’]?\s?clock/g, "oclock")
    // Whisper's Tanglish "o'clock-aaga": okkilaaka, oclockaaga.
    .replace(/\b(?:okk?ilaa?k\w*|oclock\w+)/g, "oclock")
    // A comma or full stop ends a clause: "…tharanuno, so rimain pannu, …".
    .replace(/[,;]|\.(?!\d)/g, " , ")
    // "8tu", "6mani", "8am": a number glued to a word is two words.
    .replace(/(\d)([a-z])/g, "$1 $2")
    .replace(/₹\s*/g, "₹ ")
    .replace(/[^\w\s:.,₹]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function addDays(now: Date, n: number): string {
  const d = new Date(now);
  d.setDate(d.getDate() + n);
  return localDateStr(d);
}

function dayOffsetIn(words: string[]): number | null {
  for (const w of words) if (w in DAY_WORDS) return DAY_WORDS[w];
  return null;
}

/** Hour and minute from an alarm clause, or null when no time was said. */
function timeIn(clause: string): { h: number; m: number } | null {
  const hm =
    clause.match(/\b(\d{1,2})[:.](\d{2})\b/) ??
    clause.match(/\b(\d{1,2}) ([0-5]\d)\b/); // "7 30" — speech drops the colon
  let h: number;
  let m = 0;
  if (hm) {
    h = Number(hm[1]);
    m = Number(hm[2]);
  } else {
    const single =
      clause.match(/\b(\d{1,2}) ?(?:oclock|manikku|mani|am|pm|ku)\b/) ??
      clause.match(/\b(\d{1,2})\b/);
    if (!single) return null;
    h = Number(single[1]);
  }
  if (h > 23 || m > 59) return null;
  if (PM_WORDS.test(clause) && h < 12) h += 12;
  else if (AM_WORDS.test(clause) && h === 12) h = 0;
  return { h, m };
}

function stripLeading(words: string[]): string[] {
  let out = words;
  for (let changed = true; changed && out.length; ) {
    changed = false;
    const joined = out.join(" ");
    for (const f of LEADING_FILLER) {
      if (joined === f || joined.startsWith(f + " ")) {
        out = out.slice(f.split(" ").length);
        changed = true;
        break;
      }
    }
  }
  return out;
}

/** Drop "athai ait pannitu" / "remain pannavum" from the end of a title. */
function stripTrailing(words: string[]): string[] {
  const out = [...words];
  for (;;) {
    const last = out[out.length - 1];
    if (last === undefined) return out;
    if (GLUE_WORDS.has(last) || REMIND_WORDS.has(last)) {
      out.pop();
    } else if (/^pann/.test(last) && REMIND_WORDS.has(out[out.length - 2] ?? "")) {
      out.splice(-2, 2);
    } else {
      return out;
    }
  }
}

/** Split on connector words, then after each "must do" verb. */
function clausesOf(words: string[]): string[][] {
  const clauses: string[][] = [];
  let cur: string[] = [];
  const flush = () => {
    if (cur.length) clauses.push(cur);
    cur = [];
  };
  for (const w of words) {
    if (CONNECTORS.has(w)) {
      flush();
      continue;
    }
    cur.push(w);
    if (isMustVerb(w)) flush();
  }
  flush();
  return clauses;
}

export function parseVoiceCommand(text: string, now = new Date()): VoiceAction[] {
  const norm = normalize(text);
  if (!norm) return [];

  // A note swallows everything after its trigger, connectors included —
  // "note: call amma and buy milk" is one note, not a note and a task.
  const startNote = norm.match(NOTE_TRIGGER);
  if (startNote) {
    const body = tidy(norm.slice(startNote[0].length));
    return body ? [{ type: "note", text: cap(body) }] : [];
  }
  const inNote = norm.match(NOTE_INSIDE);
  if (inNote && inNote.index !== undefined && inNote.index < 12) {
    const body = tidy(norm.slice(0, inNote.index) + " " + norm.slice(inNote.index + inNote[0].length));
    return body ? [{ type: "note", text: cap(body.replace(/^(idha|itha|this)\s+/, "")) }] : [];
  }

  const actions: VoiceAction[] = [];
  let dayContext: number | null = null;
  let previousClause = "";

  for (const clauseWords of clausesOf(norm.split(" ").map(canonical))) {
    // "athai ait pannitu" (add it) after a must-verb is its own clause of
    // glue words only. It asks for nothing, so it makes no line.
    if (clauseWords.every((w) => GLUE_WORDS.has(w))) continue;
    // "naalaikku," on its own sets the day for what follows.
    if (clauseWords.every((w) => w in DAY_WORDS)) {
      dayContext = DAY_WORDS[clauseWords[0]];
      continue;
    }
    // "so rimain pannu" after a thing to do asks for a reminder of that
    // thing, already on its line, so it makes no line of its own.
    if (clauseWords.every(isFiller)) continue;
    let clause = clauseWords.join(" ");
    let laterBy: number | null = null;
    const later = clause.match(DAYS_LATER);
    if (later) {
      laterBy = Number(later[1] ?? later[2]);
      clause = (clause.slice(0, later.index) + " " + clause.slice(later.index! + later[0].length))
        .replace(/\s+/g, " ")
        .trim();
    }
    const clauseBefore = previousClause;
    previousClause = clause;
    const words = clause.split(" ");
    const said = laterBy ?? dayOffsetIn(words);
    if (said !== null) dayContext = said;
    const content = words.filter((w) => !(w in DAY_WORDS));

    if (ALARM_WORDS.test(clause)) {
      const t = timeIn(content.join(" "));
      if (!t) {
        actions.push({ type: "unknown", text: clause });
        continue;
      }
      const time = `${String(t.h).padStart(2, "0")}:${String(t.m).padStart(2, "0")}`;
      let offset = said ?? dayContext;
      if (offset === null) {
        const passed = t.h * 60 + t.m <= now.getHours() * 60 + now.getMinutes();
        offset = passed ? 1 : 0;
      }
      actions.push({ type: "alarm", time, date: addDays(now, offset) });
      continue;
    }

    // "add milk to shopping list": the app has no shopping list yet, so it's
    // a task to buy it.
    if (SHOPPING_LIST.test(clause)) {
      const item = content.filter((w) => !SHOPPING_FILLER.has(w)).join(" ");
      if (item) {
        actions.push({ type: "task", title: `Buy ${item}` });
        continue;
      }
    }

    const isRemind = /^(?:\w+ )?remind me\b/.test(clause) || content.some((w) => REMIND_WORDS.has(w));

    // A reminder with a clock time is a one-off alarm named after the thing:
    // "remind me 5 oclock for doomsday ticket tomorrow". With nothing but the
    // time ("5 oclock rimain pannu"), it is about the thing just before it.
    const saidTime = isRemind && !SPEND.test(clause) ? content.join(" ").match(SAID_TIME) : null;
    if (saidTime) {
      const rest = content
        .join(" ")
        .replace(saidTime[0], " ")
        .split(" ")
        .filter((w) => w && !isFiller(w) && !AM_WORDS.test(w) && !PM_WORDS.test(w));
      while (rest.length && REMIND_FILLER.has(rest[0])) rest.shift();
      const previous = actions[actions.length - 1];
      const label = rest.length
        ? cap(stripTrailing(stripLeading(rest)).join(" "))
        : previous?.type === "task"
          ? previous.title
          : "";
      if (label) {
        let h = Number(saidTime[1]);
        const m = Number(saidTime[2] ?? 0);
        // "5 oclock" for a reminder is 5 PM; it takes a morning word to mean AM.
        const pm = PM_WORDS.test(clause) || PM_WORDS.test(clauseBefore) || (h >= 1 && h <= 7);
        if (!AM_WORDS.test(clause) && pm && h < 12) h += 12;
        if (h <= 23 && m <= 59) {
          const time = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
          let date: string;
          if (!rest.length && previous?.type === "task") {
            actions.pop();
            date = previous.dueDate ?? addDays(now, dayContext ?? 0);
          } else {
            let offset = said ?? dayContext;
            if (offset === null) {
              const passed = h * 60 + m <= now.getHours() * 60 + now.getMinutes();
              offset = passed ? 1 : 0;
            }
            date = addDays(now, offset);
          }
          actions.push({
            type: "alarm",
            time,
            date,
            label: cap(label.replace(/\b(?:e+v[ei]ning\w*)\b\s*/gi, "").trim()) || label,
          });
          continue;
        }
      }
    }
    // Money still to give or send ("Gopal ku 1000 rupaa tharavum") is a job
    // to do, not money spent; only a spend word makes it an expense.
    const asksToDo = isRemind || content.some(isMustVerb);
    if (asksToDo && !SPEND.test(clause)) {
      const title = stripTrailing(stripLeading(content)).join(" ");
      if (title) {
        actions.push({
          type: "task",
          title: cap(title),
          ...(dayContext !== null ? { dueDate: addDays(now, dayContext) } : {}),
        });
        continue;
      }
    }

    const amount = content.join(" ").match(/(?:₹ )?\b(\d+(?:\.\d+)?)\b/);
    const categoryWord = content.find((w) => w in CATEGORY_WORDS);
    if (amount && (CURRENCY.test(clause) || SPEND.test(clause) || categoryWord)) {
      let category = categoryWord ? CATEGORY_WORDS[categoryWord] : "";
      if (!category) {
        const rest = content.filter(
          (w) => !EXPENSE_FILLER.has(w) && w !== "₹" && !/^\d/.test(w),
        );
        category = rest.map(cap).join(" ") || "Other";
      }
      actions.push({ type: "expense", amount: Number(amount[1]), category });
      continue;
    }

    if (asksToDo) {
      const title = stripTrailing(stripLeading(content)).join(" ");
      if (title) {
        actions.push({
          type: "task",
          title: cap(title),
          ...(dayContext !== null ? { dueDate: addDays(now, dayContext) } : {}),
        });
        continue;
      }
    }

    actions.push({ type: "unknown", text: clause });
  }

  return actions;
}
