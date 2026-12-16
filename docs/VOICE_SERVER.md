# Voice server (test build)

The voice card can record the whole message and send it to the owner's n8n
server instead of using the phone's speech popup, which stops at the first
pause.

```
phone (records WAV, 16 kHz mono)
  → POST https://n8n.ragulkumarai.com/webhook/life-mentor-voice
      Basic Auth: user "lifementor", password = VOICE_KEY
      body: { "audio": "<base64 wav>", "format": "wav" }
  → n8n workflow "Life Mentor — Voice to text (Fish Audio)"
  → OpenRouter POST /api/v1/audio/transcriptions
      model fish-audio/transcribe-2-pro:free (OpenRouter key stays in n8n)
  ← { "text": "..." }
```

The app turns any Tamil script in the reply into Tanglish letters
(`src/lib/voice/tamilToLatin.ts`) before the parser reads it.

If `VOICE_KEY` is not set when the APK is built, or the server fails, the app
falls back to the phone's own listener.

Note: the key is built into the test APK, which anyone can download from the
public release page, so it only keeps casual callers out. It is not a
secret against someone who unpacks the APK.

Privacy: this sends voice recordings off the phone. The Play build's privacy
policy says the app makes no network requests, so this must not reach the
Play build until the privacy policy and Play data-safety form are updated.
