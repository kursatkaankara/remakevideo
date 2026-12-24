/** Messages between the app and the speech process. */
export type SpeechRequest =
  | { id: number; op: 'synth'; model: string; text: string; language: string; speaker: number; speed: number; out: string }
  | { id: number; op: 'transcribe'; model: string; vad: string; wav: string; language: string | null }

export type SpeechReply =
  | { id: number; progress: number }
  | { id: number; ok: true; value: unknown }
  | { id: number; ok: false; error: string }
