import { describe, expect, it } from "vitest";
import { bytesToBase64, downsample, encodeWav, peak } from "../src/lib/voice/wav";
import { hasTamilScript, tamilToLatin } from "../src/lib/voice/tamilToLatin";
import { parseVoiceCommand } from "../src/lib/voice/parseCommand";

describe("WAV encoding for the voice server", () => {
  it("averages 48 kHz down to 16 kHz", () => {
    const input = new Float32Array(48000).fill(0.25);
    const out = downsample(input, 48000);
    expect(out.length).toBe(16000);
    expect(out[100]).toBeCloseTo(0.25);
  });

  it("never upsamples", () => {
    const input = new Float32Array(800);
    expect(downsample(input, 8000)).toBe(input);
  });

  it("writes a 16-bit mono WAV header", () => {
    const wav = encodeWav(new Float32Array(16000), 16000);
    const view = new DataView(wav.buffer);
    expect(String.fromCharCode(...wav.subarray(0, 4))).toBe("RIFF");
    expect(String.fromCharCode(...wav.subarray(8, 12))).toBe("WAVE");
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(16000);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getUint32(40, true)).toBe(32000);
    expect(wav.length).toBe(44 + 32000);
  });

  it("clips loud samples instead of wrapping", () => {
    const wav = encodeWav(Float32Array.from([2, -2]), 16000);
    const view = new DataView(wav.buffer);
    expect(view.getInt16(44, true)).toBe(0x7fff);
    expect(view.getInt16(46, true)).toBe(-0x8000);
  });

  it("base64-encodes long recordings without overflowing the stack", () => {
    const bytes = new Uint8Array(300000).fill(65);
    expect(bytesToBase64(bytes).startsWith("QUFB")).toBe(true);
  });

  it("reports the loudest sample", () => {
    expect(peak(Float32Array.from([0.1, -0.6, 0.3]))).toBeCloseTo(0.6);
  });
});

describe("Tamil script to Tanglish", () => {
  const now = new Date(2026, 11, 17, 0, 30);

  it("leaves Latin text alone", () => {
    expect(hasTamilScript("naalaikku 8 manikku alarm")).toBe(false);
    expect(tamilToLatin("naalaikku 8 manikku alarm")).toBe("naalaikku 8 manikku alarm");
  });

  it("spells words the way the parser expects", () => {
    expect(tamilToLatin("நாளைக்கு காலை எட்டு மணிக்கு அலாரம் வை")).toBe(
      "naalaikku kaalai 8 manikku alarm vai",
    );
  });

  it("keeps English words in a mixed line", () => {
    expect(tamilToLatin("bank ku call பண்ணணும்")).toBe("bank ku call pannanum");
  });

  it("keeps punctuation next to a word", () => {
    expect(tamilToLatin("ஒன்பது மணி, சரி")).toBe("9 mani, sari");
  });

  it("feeds the parser: alarm, task and expense", () => {
    expect(parseVoiceCommand(tamilToLatin("நாளைக்கு காலை எட்டு மணிக்கு அலாரம் வை"), now)).toEqual([
      { type: "alarm", time: "08:00", date: "2026-12-18" },
    ]);
    expect(parseVoiceCommand(tamilToLatin("சாயங்காலம் ஏழு மணிக்கு alarm"), now)).toEqual([
      { type: "alarm", time: "19:00", date: "2026-12-17" },
    ]);
    expect(parseVoiceCommand(tamilToLatin("நூறு ரூபாய் petrol"), now)).toEqual([
      { type: "expense", amount: 100, category: "Transport" },
    ]);
  });
});
