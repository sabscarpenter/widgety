// Generates the voice clips of the timer (src/voices/*) from src/voices/phrases.ts.
// Only needed when the phrases change: the clips are saved in the repository.
//
//   docker compose --profile tools up -d voicevox      (VOICEVOX engine on 127.0.0.1:50021)
//   node plugins/timer/scripts/make-voices.mjs
//   docker compose --profile tools stop voicevox
//
// Credit required by VOICEVOX: "VOICEVOX:<character>" (see VOICE_CREDIT in phrases.ts).
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PHRASES } from '../src/voices/phrases.ts';

const VOICEVOX = process.env.VOICEVOX_URL ?? 'http://127.0.0.1:50021';
const OUT = join(import.meta.dirname, '../src/voices');

/** VOICEVOX: 16 kHz mono WAV, a bit more lively than the default. */
async function voicevox(phrase, speakers) {
  const speaker = speakers
    .find((s) => s.name === phrase.voice.speaker)
    ?.styles.find((s) => s.name === phrase.voice.style)?.id;
  if (speaker === undefined) throw new Error(`${phrase.voice.speaker} (${phrase.voice.style}) not found`);
  const query = await fetch(`${VOICEVOX}/audio_query?speaker=${speaker}&text=${encodeURIComponent(phrase.say)}`, {
    method: 'POST',
  }).then((r) => r.json());
  Object.assign(query, {
    speedScale: 1.05,
    intonationScale: 1.25,
    volumeScale: 1.1,
    prePhonemeLength: 0.05,
    postPhonemeLength: 0.15,
    outputSamplingRate: 16000,
    outputStereo: false,
  });
  const response = await fetch(`${VOICEVOX}/synthesis?speaker=${speaker}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(query),
  });
  if (!response.ok) throw new Error(`VOICEVOX ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

const speakers = await fetch(`${VOICEVOX}/speakers`).then((r) => r.json());

for (const phrase of PHRASES) {
  const audio = await voicevox(phrase, speakers);
  await writeFile(join(OUT, phrase.file), audio);
  console.log(`${phrase.file.padEnd(16)} ${(audio.length / 1024).toFixed(0).padStart(4)} KB  ${phrase.text}`);
}
