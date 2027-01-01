export type AiPersonaId = 'sky' | 'roast' | 'hype' | 'jarvis' | 'guesser';

export type GeminiVoiceName = 'Puck' | 'Aoede' | 'Charon' | 'Fenrir' | 'Kore';

export interface PersonaOption {
  id: AiPersonaId;
  name: string;
  emoji: string;
  tagline: string;
}

export const PERSONA_OPTIONS: PersonaOption[] = [
  { id: 'sky', name: 'Sky Soft', emoji: '☁️', tagline: 'Warm, airy OpenAI Sky voice vibe' },
  { id: 'roast', name: 'Hinglish Roast', emoji: '😎', tagline: 'Witty dost vibe + funny commentary' },
  { id: 'hype', name: 'Hype Artist', emoji: '🔥', tagline: 'Full energy art director cheering' },
  { id: 'jarvis', name: 'AURA-7 HUD', emoji: '🤖', tagline: 'Calm sci-fi JARVIS telemetry style' },
  { id: 'guesser', name: 'Sketch Guesser', emoji: '🎯', tagline: 'Fast Pictionary-style doodle guesses' },
];

export const VOICE_OPTIONS: Array<{ id: GeminiVoiceName; note: string }> = [
  { id: 'Aoede', note: 'Soft, warm female (Default)' },
  { id: 'Kore', note: 'Gentle, calm female' },
  { id: 'Puck', note: 'Playful & lively' },
  { id: 'Charon', note: 'Deep & calm' },
  { id: 'Fenrir', note: 'Bold & dramatic' },
];

export interface ServerAiStatus {
  configured: boolean;
  keyHint: string;
  visionModel: string;
  liveModel: string;
  persona: AiPersonaId;
  voice: GeminiVoiceName;
  fallbackConfigured: boolean;
  fallbackKeyHint: string;
  fallbackBaseUrl: string;
  fallbackModel: string;
}

export interface LiveTranscriptItem {
  id: string;
  role: 'user' | 'ai' | 'event';
  text: string;
  timestamp: number;
}
