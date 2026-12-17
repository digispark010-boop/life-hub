import { describe, expect, it } from "vitest";
import { cleanActions } from "../src/lib/voice/cleanActions";

/**
 * What the sorting server sends back is checked before the confirm card
 * shows it. The first case is the server's real answer for the owner's
 * sentence (n8n test run, 2026-12-17).
 */
describe("items from the sorting server", () => {
  it("keeps well-formed items as they are", () => {
    const fromServer = [
      { type: "task", title: "Give 1000 rupees to Koppal" },
      { type: "expense", amount: 500, category: "Transport" },
      { type: "task", title: "Register Google Search Console", dueDate: "2026-12-19" },
      { type: "alarm", time: "06:00", date: "2026-12-18" },
    ];
    expect(cleanActions(fromServer)).toEqual(fromServer);
  });

  it("drops items the app couldn't create", () => {
    expect(
      cleanActions([
        { type: "alarm", time: "25:00", date: "2026-12-18" },
        { type: "alarm", time: "06:00", date: "2026-02-30" },
        { type: "task", title: "   " },
        { type: "expense", amount: -5, category: "Food" },
        { type: "expense", amount: "abc", category: "Food" },
        { type: "delete_everything" },
        null,
        "alarm",
      ]),
    ).toEqual([]);
  });

  it("tidies what it can instead of dropping it", () => {
    expect(
      cleanActions([
        { type: "alarm", time: "6:00", date: "2026-12-18" },
        { type: "task", title: "Pay rent", dueDate: "next week" },
        { type: "expense", amount: "250", category: "" },
      ]),
    ).toEqual([
      { type: "alarm", time: "06:00", date: "2026-12-18" },
      { type: "task", title: "Pay rent" },
      { type: "expense", amount: 250, category: "Other" },
    ]);
  });

  it("never takes extra fields along", () => {
    expect(
      cleanActions([{ type: "note", text: "Idea", id: 7, createdAt: "x", extra: { a: 1 } }]),
    ).toEqual([{ type: "note", text: "Idea" }]);
  });

  it("caps the number of items and the length of text", () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ type: "note", text: `n${i}` }));
    expect(cleanActions(many)).toHaveLength(10);
    const [long] = cleanActions([{ type: "task", title: "x".repeat(1000) }]);
    expect(long.type === "task" && long.title.length).toBe(200);
  });

  it("anything that isn't a list gives nothing", () => {
    expect(cleanActions(undefined)).toEqual([]);
    expect(cleanActions({ type: "task", title: "a" })).toEqual([]);
  });

  it("keeps a reminder's name on its alarm, trimmed and cut to 60 letters", () => {
    expect(
      cleanActions([
        { type: "alarm", time: "17:00", date: "2026-12-18", label: "  Doomsday ticket  " },
        { type: "alarm", time: "06:00", date: "2026-12-18", label: "   " },
        { type: "alarm", time: "07:00", date: "2026-12-18", label: "x".repeat(80) },
      ]),
    ).toEqual([
      { type: "alarm", time: "17:00", date: "2026-12-18", label: "Doomsday ticket" },
      { type: "alarm", time: "06:00", date: "2026-12-18" },
      { type: "alarm", time: "07:00", date: "2026-12-18", label: "x".repeat(60) },
    ]);
  });
});
