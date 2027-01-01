export type HandGesture = 'NONE' | 'DRAW' | 'PINCH' | 'PEACE' | 'PALM' | 'FIST';

export type GazeDirection = 'CENTER' | 'LEFT' | 'RIGHT' | 'UP' | 'DOWN';

export type BrushStyle = 'neon' | 'fire' | 'prism' | 'laser';

export interface BrushPreset {
  id: string;
  name: string;
  color: string;
  glow: string;
  style: BrushStyle;
}

export const BRUSH_PRESETS: BrushPreset[] = [
  { id: 'cyan', name: 'Arc Cyan', color: '#38f8ff', glow: '#00c8ff', style: 'neon' },
  { id: 'blue', name: 'Ice Blue', color: '#6ea8ff', glow: '#2979ff', style: 'laser' },
  { id: 'violet', name: 'Royal Violet', color: '#a87dff', glow: '#6c2bff', style: 'neon' },
  { id: 'magenta', name: 'Pulse Pink', color: '#ff52c2', glow: '#ff007f', style: 'neon' },
  { id: 'red', name: 'Crimson Red', color: '#ff3b5c', glow: '#e6002b', style: 'neon' },
  { id: 'orange', name: 'Ember Orange', color: '#ff8a2b', glow: '#ff4d00', style: 'fire' },
  { id: 'gold', name: 'Solar Gold', color: '#ffcf48', glow: '#ff9100', style: 'fire' },
  { id: 'lime', name: 'Acid Lime', color: '#b8ff3c', glow: '#6eff00', style: 'laser' },
  { id: 'emerald', name: 'Bio Volt', color: '#4cff9f', glow: '#00d96f', style: 'laser' },
  { id: 'teal', name: 'Ocean Mint', color: '#26ffd9', glow: '#00bfa5', style: 'neon' },
  { id: 'white', name: 'Starlight', color: '#f4f8ff', glow: '#9bd0ff', style: 'neon' },
  { id: 'prism', name: 'Prism Flow', color: '#ff6be6', glow: '#5e35ff', style: 'prism' },
];

export interface NormalizedPoint {
  x: number;
  y: number;
  z?: number;
}

export interface StrokePoint {
  x: number;
  y: number;
  pressure: number;
  hue?: number;
}

export interface Stroke {
  id: string;
  points: StrokePoint[];
  color: string;
  glow: string;
  style: BrushStyle;
  size: number;
}

export interface EyeState {
  gaze: GazeDirection;
  gazeX: number; // -1 (left) to +1 (right)
  gazeY: number; // -1 (up) to +1 (down)
  leftIris: NormalizedPoint | null;
  rightIris: NormalizedPoint | null;
  leftBlink: number;
  rightBlink: number;
  smile: number;
  browRaise: number;
  jawOpen: number;
}

export type ExpressionEventType =
  | 'WINK_LEFT'
  | 'WINK_RIGHT'
  | 'BLINK_HOLD'
  | 'SMILE_BURST'
  | 'WOW_BURST'
  | 'PALM_CLEAR'
  | 'PEACE_STYLE'
  | 'TWO_HAND_RESIZE';

export interface ExpressionEvent {
  type: ExpressionEventType;
  label: string;
  timestamp: number;
}

export interface ReactionMessage {
  id: string;
  text: string;
  badge: string;
  shapeGuess: string;
  timestamp: number;
  snapshotDataUrl?: string;
}

export interface ObjectLabel {
  id: string;
  name: string;
  category?: string;
  funNote?: string;
  color: string;
  x: number; // normalized 0..1 on displayed canvas
  y: number; // normalized 0..1 on displayed canvas
  createdAt: number;
  expiresAt: number;
}

export type NeonTextStyle = 'neon' | 'fire' | 'cyber' | 'banner';

export interface FloatingText {
  id: string;
  text: string;
  color: string;
  glow: string;
  fontSize: number;
  style: NeonTextStyle;
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  createdAt: number;
}

export interface VisionHudState {
  fps: number;
  gesture: HandGesture;
  palmProgress: number; // 0..1
  secondHandActive: boolean;
  brushSize: number;
  brushIndex: number;
  eye: EyeState;
  lastEvent: ExpressionEvent | null;
  strokeCount: number;
  handsDetected: number;
  faceDetected: boolean;
  modelStatus: 'idle' | 'loading' | 'ready' | 'error';
  errorMessage?: string;
  backendMode: 'GPU' | 'CPU' | null;
}

export type CaptionStyleMode = 'kinetic' | 'subtitle' | 'typewriter' | 'off';

export type VoiceOrbMode = 'stage' | 'corner' | 'off';

export interface AppSettings {
  showSkeleton: boolean;
  showGazeReticle: boolean;
  enableEyeTriggers: boolean;
  enableParticles: boolean;
  enableSfx: boolean;
  enableVoice: boolean;
  autoReact: boolean;
  mirrorCamera: boolean;
  captionStyle: CaptionStyleMode;
  orbMode: VoiceOrbMode;
}
