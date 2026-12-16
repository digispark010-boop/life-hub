/**
 * Records the whole message with the WebView's own microphone access, until
 * the owner taps stop (or 60 seconds pass). Unlike the phone's speech popup,
 * nothing here stops at a pause.
 *
 * Capacitor's WebView asks Android for the microphone the first time, using
 * the RECORD_AUDIO permission already in the manifest. No extra package.
 */
import { bytesToBase64, downsample, encodeWav, peak, SPEECH_RATE } from "./wav";

export const MAX_SECONDS = 60;

export interface Recording {
  /** Stops and returns the message as base64 WAV (16 kHz mono). */
  stop(): Promise<{ base64: string; seconds: number; loud: boolean }>;
  /** Stops and throws the audio away. */
  cancel(): void;
}

export function canRecord(): boolean {
  return typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
}

export async function startRecording(onLimit?: () => void): Promise<Recording> {
  if (!canRecord()) throw new Error("This phone can't record inside the app.");
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
  });
  const ctx = new AudioContext();
  await ctx.resume();
  const rate = ctx.sampleRate;
  const source = ctx.createMediaStreamSource(stream);
  // ScriptProcessorNode is old but works in every Android WebView without
  // loading a worklet file. It writes silence to its output.
  const proc = ctx.createScriptProcessor(4096, 1, 1);
  const chunks: Float32Array[] = [];
  let total = 0;
  const max = rate * MAX_SECONDS;
  let limitHit = false;

  proc.onaudioprocess = (e) => {
    if (total >= max) return;
    const data = new Float32Array(e.inputBuffer.getChannelData(0));
    chunks.push(data);
    total += data.length;
    if (total >= max && !limitHit) {
      limitHit = true;
      onLimit?.();
    }
  };
  source.connect(proc);
  proc.connect(ctx.destination);

  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    proc.onaudioprocess = null;
    proc.disconnect();
    source.disconnect();
    stream.getTracks().forEach((t) => t.stop());
    void ctx.close();
  };

  return {
    async stop() {
      release();
      const all = new Float32Array(total);
      let at = 0;
      for (const c of chunks) {
        all.set(c, at);
        at += c.length;
      }
      const small = downsample(all, rate);
      const outRate = rate > SPEECH_RATE ? SPEECH_RATE : rate;
      return {
        base64: bytesToBase64(encodeWav(small, outRate)),
        seconds: total / rate,
        loud: peak(small) > 0.02,
      };
    },
    cancel: release,
  };
}
