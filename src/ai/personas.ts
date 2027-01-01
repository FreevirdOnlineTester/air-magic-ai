export type AiPersonaId = 'roast' | 'hype' | 'jarvis' | 'guesser';

export type GeminiVoiceName = 'Puck' | 'Aoede' | 'Charon' | 'Fenrir' | 'Kore';

export interface PersonaOption {
  id: AiPersonaId;
  name: string;
  emoji: string;
  tagline: string;
}

export const PERSONA_OPTIONS: PersonaOption[] = [
  { id: 'roast', name: 'Hinglish Roast', emoji: '😎', tagline: 'Witty dost vibe + funny commentary' },
  { id: 'hype', name: 'Hype Artist', emoji: '🔥', tagline: 'Full energy art director cheering' },
  { id: 'jarvis', name: 'AURA-7 HUD', emoji: '🤖', tagline: 'Calm sci-fi JARVIS telemetry style' },
  { id: 'guesser', name: 'Sketch Guesser', emoji: '🎯', tagline: 'Fast Pictionary-style doodle guesses' },
];

export const VOICE_OPTIONS: Array<{ id: GeminiVoiceName; note: string }> = [
  { id: 'Puck', note: 'Playful & lively' },
  { id: 'Aoede', note: 'Warm & expressive' },
  { id: 'Charon', note: 'Deep & calm' },
  { id: 'Fenrir', note: 'Bold & dramatic' },
  { id: 'Kore', note: 'Crisp & bright' },
];

export interface ServerAiStatus {
  configured: boolean;
  keyHint: string;
  visionModel: string;
  liveModel: string;
  persona: AiPersonaId;
  voice: GeminiVoiceName;
}

export interface LiveTranscriptItem {
  id: string;
  role: 'user' | 'ai' | 'event';
  text: string;
  timestamp: number;
}
