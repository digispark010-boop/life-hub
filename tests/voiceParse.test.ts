import { describe, expect, it } from "vitest";
import { parseVoiceCommand } from "../src/lib/voice/parseCommand";

/**
 * Inputs are written the way Android speech-to-text hands them over for
 * Tanglish: lowercase-ish, little or no punctuation, spelling that wanders
 * (naalaiku / nalaiku / naliku). Saturday 2026-11-28, 10:00.
 */
const NOW = new Date(2026, 10, 28, 10, 0);
const TODAY = "2026-11-28";
const TOMORROW = "2026-11-29";
const parse = (s: string) => parseVoiceCommand(s, NOW);

describe("alarms", () => {
  it("naliku 8 o clock alarm vechiru", () => {
    expect(parse("naliku 8 o clock alarm vechiru")).toEqual([
      { type: "alarm", time: "08:00", date: TOMORROW },
    ]);
  });

  it.each([
    ["naalaiku kaalaila 6 30 ku alarm", "06:30"],
    ["nalaiku 6:30 am alarm vei", "06:30"],
    ["tomorrow 5 manikku alarm", "05:00"],
    ["naalai kaalai 7 mani ku ezhuppu", "07:00"],
  ])("%s → %s tomorrow", (input, time) => {
    expect(parse(input)).toEqual([{ type: "alarm", time, date: TOMORROW }]);
  });

  it("evening / night words move the hour past noon", () => {
    expect(parse("saayangalam 6 manikku alarm")).toEqual([
      { type: "alarm", time: "18:00", date: TODAY },
    ]);
    expect(parse("night 10 ku alarm")).toEqual([
      { type: "alarm", time: "22:00", date: TODAY },
    ]);
  });

  it("an alarm with no day word is the next time that clock time comes round", () => {
    // 10:00 now, so 8:00 has passed today → tomorrow; 11:00 is still today.
    expect(parse("8 manikku alarm")[0]).toMatchObject({ date: TOMORROW });
    expect(parse("11 manikku alarm")[0]).toMatchObject({ date: TODAY });
  });

  it("an alarm without a time is not guessed", () => {
    expect(parse("naliku alarm vechiru")).toEqual([
      { type: "unknown", text: "naliku alarm vechiru" },
    ]);
  });
});

describe("tasks", () => {
  it("splits a run-on list on Tanglish verb endings", () => {
    expect(
      parse("naliku client ku invoice anuppanum bank ku call pannanum"),
    ).toEqual([
      { type: "task", title: "Client ku invoice anuppanum", dueDate: TOMORROW },
      { type: "task", title: "Bank ku call pannanum", dueDate: TOMORROW },
    ]);
  });

  it("the full example: alarm, then the day's work", () => {
    expect(
      parse(
        "naliku 8 o clock alarm vechiru apram naliku work la presentation ready pannanum amma ku medicine vaanganum",
      ),
    ).toEqual([
      { type: "alarm", time: "08:00", date: TOMORROW },
      { type: "task", title: "Presentation ready pannanum", dueDate: TOMORROW },
      { type: "task", title: "Amma ku medicine vaanganum", dueDate: TOMORROW },
    ]);
  });

  it("a day word carries forward to the tasks after it", () => {
    expect(parse("innaiku gym poganum and evening mail check pannanum")).toEqual([
      { type: "task", title: "Gym poganum", dueDate: TODAY },
      { type: "task", title: "Evening mail check pannanum", dueDate: TODAY },
    ]);
  });

  it("an English 'remind me to' is a task too", () => {
    expect(parse("remind me to pay electricity bill tomorrow")).toEqual([
      { type: "task", title: "Pay electricity bill", dueDate: TOMORROW },
    ]);
  });
});

describe("expenses", () => {
  it.each([
    ["200 rupees saapadu ku selavu", 200, "Food"],
    ["food 150 rs", 150, "Food"],
    ["petrol ku 500 pottaen", 500, "Transport"],
    ["spent 1200 on groceries", 1200, "Groceries"],
    ["auto ku 80 rupees", 80, "Transport"],
  ])("%s", (input, amount, category) => {
    expect(parse(input)).toEqual([{ type: "expense", amount, category }]);
  });

  it("keeps an unknown category word as the category rather than guessing", () => {
    expect(parse("300 rupees haircut")).toEqual([
      { type: "expense", amount: 300, category: "Haircut" },
    ]);
  });
});

describe("notes", () => {
  it("'note' / 'ezhudhi vai' saves the rest as a note", () => {
    expect(parse("note business idea clinic ku whatsapp bot")).toEqual([
      { type: "note", text: "Business idea clinic ku whatsapp bot" },
    ]);
    expect(parse("idha ezhudhi vai shop open time 9 mani")).toEqual([
      { type: "note", text: "Shop open time 9 mani" },
    ]);
  });
});

describe("edge cases speech-to-text produces", () => {
  it("'7 30' with nothing after it is 7:30, not 7:00", () => {
    expect(parse("nalaiku 7 30 alarm")).toEqual([
      { type: "alarm", time: "07:30", date: TOMORROW },
    ]);
  });

  it("thousands with a comma stay one number", () => {
    expect(parse("rent 12,000 rupees")).toEqual([
      { type: "expense", amount: 12000, category: "Rent" },
    ]);
  });

  it("₹ stuck to the number", () => {
    expect(parse("₹50 tea")).toEqual([{ type: "expense", amount: 50, category: "Food" }]);
  });

  it("a number inside a task doesn't turn it into an expense", () => {
    expect(parse("remind me to call amma at 5")).toEqual([
      { type: "task", title: "Call amma at 5" },
    ]);
  });

  it("a note keeps its 'and'", () => {
    expect(parse("note call amma and buy milk")).toEqual([
      { type: "note", text: "Call amma and buy milk" },
    ]);
  });

  it("an impossible time is refused, not wrapped", () => {
    expect(parse("naliku 27 manikku alarm")[0].type).toBe("unknown");
  });
});

describe("typos and loose spelling (owner's real phone input)", () => {
  it("naliku 8 tu maniku alram veii — typed on the phone, 2026-11-29", () => {
    expect(parse("naliku 8 tu maniku alram veii")).toEqual([
      { type: "alarm", time: "08:00", date: TOMORROW },
    ]);
  });

  it.each([
    "nalliku 8 manikku alarm",
    "naalaikki 8 manikku alaram",
    "Naliku 8 Mani ku Alarm vechiru",
    "naliku 8 manikki allarm",
  ])("%s", (input) => {
    expect(parse(input)).toEqual([{ type: "alarm", time: "08:00", date: TOMORROW }]);
  });

  it("naalaiku 8tu maniku alarm vechiru — number glued to a word (phone, 2026-11-29)", () => {
    expect(parse("naalaiku 8tu maniku alarm vechiru")).toEqual([
      { type: "alarm", time: "08:00", date: TOMORROW },
    ]);
  });

  it("naalaikum — what Google heard for 'naalaiku'", () => {
    expect(parse("naalaikum 8 manikku alarm")).toEqual([
      { type: "alarm", time: "08:00", date: TOMORROW },
    ]);
  });

  it("doesn't stretch short words into keywords", () => {
    // "alam" / "nalla" are real words; they must not become alarm / tomorrow.
    expect(parse("nalla alam")[0].type).toBe("unknown");
  });
});

describe("safety", () => {
  it("returns nothing for empty speech", () => {
    expect(parse("   ")).toEqual([]);
  });

  it("never invents an action from noise", () => {
    expect(parse("hmm okay")).toEqual([{ type: "unknown", text: "hmm okay" }]);
  });
});

describe("Tanglish as Whisper writes it (owner's phone, 2026-12-17)", () => {
  // Thursday 2026-12-17, 22:56. One recorded message, four things in it.
  const at = new Date(2026, 11, 17, 22, 56);
  const heard =
    "koppal 1000 rupaa kaasthu tharavum athai ait pannitu, then expenses 500 rupees for travel and " +
    "Google search consolel register pannirukka vaelaippaiththai athai vanthu 2 naalkkup piraku " +
    "remain pannavum naalaikku akkaalala 6 manikku azhairum vaissirum";

  it("sorts all four: money to give, travel spend, reminder in 2 days, 6 AM alarm", () => {
    expect(parseVoiceCommand(heard, at)).toEqual([
      { type: "task", title: "Koppal 1000 rupaa kaasthu tharavum" },
      { type: "expense", amount: 500, category: "Transport" },
      {
        type: "task",
        title: "Google search consolel register pannirukka vaelaippaiththai",
        dueDate: "2026-12-19",
      },
      { type: "alarm", time: "06:00", date: "2026-12-18" },
    ]);
  });

  it("money still to give is a task; money spent is an expense", () => {
    expect(parse("amma ku 2000 rupaa anuppanum")).toEqual([
      { type: "task", title: "Amma ku 2000 rupaa anuppanum" },
    ]);
    expect(parse("2000 rupaa selavu shopping")).toEqual([
      { type: "expense", amount: 2000, category: "Shopping" },
    ]);
  });

  it.each([
    ["3 naal piraku bank ku call pannavum", "2026-12-01"],
    ["remind me to renew insurance in 5 days", "2026-12-03"],
    ["after 2 days gas booking pannanum", "2026-11-30"],
  ])("%s → due %s", (input, dueDate) => {
    expect(parse(input)[0]).toMatchObject({ type: "task", dueDate });
  });

  it.each(["alaram", "alarum", "azhairum", "azharam"])("'%s' is alarm", (word) => {
    expect(parse(`naalaikku 6 manikku ${word} vaissirum`)).toEqual([
      { type: "alarm", time: "06:00", date: TOMORROW },
    ]);
  });

  it("glue words alone make no line", () => {
    expect(parse("bank ku call pannanum athai ait pannitu")).toEqual([
      { type: "task", title: "Bank ku call pannanum" },
    ]);
  });
});

describe("reminders with a time, shopping list, commas (owner's phone, 2026-12-17 night)", () => {
  const NIGHT = new Date(2026, 11, 17, 23, 11);
  const night = (s: string) => parseVoiceCommand(s, NIGHT);

  it("English: shopping list, a 5 o'clock reminder and a 6 AM alarm", () => {
    expect(
      night(
        "Add me milk in shopping list and remind me 5 o'clock for doomsday ticket tomorrow and put alarm for 6 o'clock morning tomorrow.",
      ),
    ).toEqual([
      { type: "task", title: "Buy milk" },
      { type: "alarm", time: "17:00", date: "2026-12-18", label: "Doomsday ticket" },
      { type: "alarm", time: "06:00", date: "2026-12-18" },
    ]);
  });

  it("Tanglish as Whisper wrote it: money to give, 6 AM alarm, ticket reminder at 5", () => {
    expect(
      night(
        "varuvan naalaikku 8000 paa tharanuno, so rimain pannu, antu naalaik kalala 6 manikku azhama messiru, naalaikku eeviningk mstaey thikket pukpaananuno rimain pannu, 5 okkilaaka rimain pannu",
      ),
    ).toEqual([
      { type: "task", title: "Varuvan 8000 paa tharanuno", dueDate: "2026-12-18" },
      { type: "alarm", time: "06:00", date: "2026-12-18" },
      { type: "alarm", time: "17:00", date: "2026-12-18", label: "Mstaey thikket pukpaananuno" },
    ]);
  });

  it("a reminder hour with a morning word stays AM", () => {
    expect(night("naalaikku kaalaila 6 manikku gym remind pannu")).toEqual([
      { type: "alarm", time: "06:00", date: "2026-12-18", label: "Gym" },
    ]);
  });

  it("a reminder with no clock time is still a task", () => {
    expect(night("remind me to pay electricity bill tomorrow")).toEqual([
      { type: "task", title: "Pay electricity bill", dueDate: "2026-12-18" },
    ]);
  });

  it("a day said alone before a comma carries on", () => {
    expect(night("naalaikku, 8 manikku alarm")).toEqual([
      { type: "alarm", time: "08:00", date: "2026-12-18" },
    ]);
  });

  it("a note keeps its commas", () => {
    expect(night("note call amma, buy milk")).toEqual([
      { type: "note", text: "Call amma, buy milk" },
    ]);
  });
});
