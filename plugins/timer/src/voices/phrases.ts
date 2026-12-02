/**
 * What the timer can say when time is up (chosen in the timer, or one at random).
 *
 * - `group` / `label`: where and how the phrase appears in the selector of the timer;
 * - `say`: text read by the voice synthesizer (kana, so the pronunciation is right);
 * - `text`: the phrase in normal writing (for reading the code);
 * - `voice`: VOICEVOX character and style used to make the clip `file` (scripts/make-voices.mjs).
 *
 * Voice: VOICEVOX:四国めたん (style あまあま).
 */
type VoicevoxVoice = { engine: 'voicevox'; speaker: string; style: string };

export interface Phrase {
  id: string;
  group: string;
  label: string;
  file: string;
  say: string;
  text: string;
  voice: VoicevoxVoice;
}

const metan = (style: string): VoicevoxVoice => ({ engine: 'voicevox', speaker: '四国めたん', style });

export const PHRASES: readonly Phrase[] = [
  { id: 'time-up', group: 'CUTE', label: 'TIME UP', file: 'time-up.wav', say: 'じかんだよー！おつかれさま！', text: '時間だよ〜！おつかれさま♪', voice: metan('あまあま') },
  { id: 'great-job', group: 'CUTE', label: 'GREAT JOB', file: 'great-job.wav', say: 'タイムアップ！よく、がんばったね！', text: 'タイムアップ！よくがんばったね！', voice: metan('あまあま') },
  { id: 'break', group: 'CUTE', label: 'BREAK TIME', file: 'break.wav', say: 'ピピピッ！じかんですよー。ちょっと、きゅうけいしよっか！', text: '時間ですよ〜、ちょっと休憩しよっか♪', voice: metan('あまあま') },

];

/** Voice settings of the timer: one phrase, a random one each time, or just the beep. */
export type VoiceChoice = string; // a phrase id, 'random' or 'beep'

export const VOICE_CREDIT = 'VOICEVOX:四国めたん';
