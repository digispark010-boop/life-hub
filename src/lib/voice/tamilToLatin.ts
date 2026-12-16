/**
 * Tamil script → Tanglish in Latin letters, so the rule-based parser can read
 * what a speech model returns when it writes Tamil words in Tamil script.
 *
 * Plain letter-by-letter rules in the spelling people type on WhatsApp
 * ("நாளைக்கு" → "naalaikku"), plus a few whole-word fixes for words the
 * parser keys on (Tamil number words become digits, "அலாரம்" becomes
 * "alarm"). Latin text and digits pass through unchanged, so a mixed
 * Tamil-English line keeps its English words as they were.
 */
const VOWELS: Record<string, string> = {
  "அ": "a", "ஆ": "aa", "இ": "i", "ஈ": "ee", "உ": "u", "ஊ": "oo",
  "எ": "e", "ஏ": "ae", "ஐ": "ai", "ஒ": "o", "ஓ": "o", "ஔ": "au",
};

const CONSONANTS: Record<string, string> = {
  "க": "k", "ங": "ng", "ச": "s", "ஞ": "nj", "ட": "t", "ண": "n",
  "த": "th", "ந": "n", "ப": "p", "ம": "m", "ய": "y", "ர": "r",
  "ல": "l", "வ": "v", "ழ": "zh", "ள": "l", "ற": "r", "ன": "n",
  "ஜ": "j", "ஷ": "sh", "ஸ": "s", "ஹ": "h",
};

const SIGNS: Record<string, string> = {
  "ா": "aa", "ி": "i", "ீ": "ee", "ு": "u", "ூ": "oo", "ெ": "e",
  "ே": "ae", "ை": "ai", "ொ": "o", "ோ": "o", "ௌ": "au",
};

const PULLI = "்";

/** Whole words, after letter rules, that the parser needs in another form. */
const WORD_FIXES: Record<string, string> = {
  onnu: "1", ondru: "1", onru: "1", rendu: "2", irandu: "2", moonu: "3",
  moondru: "3", moonru: "3", naalu: "4", naangu: "4", anju: "5", ainthu: "5",
  aaru: "6", aezhu: "7", ezhu: "7", ettu: "8", onpathu: "9", onbathu: "9",
  pathu: "10", pathinonnu: "11", pannirendu: "12", panirendu: "12",
  nooru: "100", aayiram: "1000",
  alaaram: "alarm", alaram: "alarm", roopaai: "rupees", roobaai: "rupees",
  rooppaai: "rupees", ruubaai: "rupees", roopaay: "rupees",
  roobaay: "rupees",
  saayangkaalam: "saayangalam", maalai: "evening", raaththiri: "raathiri",
};

const TAMIL = /[஀-௿]/;

function letters(word: string): string {
  let out = "";
  const chars = Array.from(word);
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    if (c in VOWELS) {
      out += VOWELS[c];
    } else if (c in CONSONANTS) {
      const next = chars[i + 1];
      if (next === PULLI) {
        out += CONSONANTS[c];
        i++;
      } else if (next && next in SIGNS) {
        out += CONSONANTS[c] + SIGNS[next];
        i++;
      } else {
        out += CONSONANTS[c] + "a";
      }
    } else if (c === "ஃ") {
      out += "h";
    } else if (c in SIGNS || c === PULLI) {
      // A stray sign with no letter before it: nothing to say.
    } else {
      out += c;
    }
  }
  return out;
}

export function hasTamilScript(text: string): boolean {
  return TAMIL.test(text);
}

export function tamilToLatin(text: string): string {
  if (!hasTamilScript(text)) return text;
  return text
    .split(/(\s+)/)
    .map((part) => {
      if (!TAMIL.test(part)) return part;
      // Keep punctuation stuck to the word ("மணிக்கு," → "manikku,").
      const m = part.match(/^([^஀-௿]*)(.*?)([^஀-௿]*)$/u);
      const [, lead, core, trail] = m ?? ["", "", part, ""];
      const latin = letters(core).toLowerCase();
      return lead + (WORD_FIXES[latin] ?? latin) + trail;
    })
    .join("");
}
