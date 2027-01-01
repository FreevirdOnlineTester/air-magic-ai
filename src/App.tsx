import { useCallback, useEffect, useRef, useState } from 'react';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import {
  Camera,
  Crown,
  Download,
  Eye,
  FlipHorizontal,
  Hand,
  HelpCircle,
  Loader2,
  Mic,
  MicOff,
  Orbit,
  PlusCircle,
  Radio,
  RotateCcw,
  ScanEye,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Type,
  Volume2,
  VolumeX,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import { GeminiLiveClient, type LiveConnectionState, type LiveToolCall } from './ai/geminiLiveClient';
import type {
  AiPersonaId,
  GeminiVoiceName,
  LiveTranscriptItem,
  ServerAiStatus,
} from './ai/personas';
import {
  localHeuristicAI,
  requestGeminiSnapshotReaction,
  speakReaction,
} from './ai/reactionHook';
import { sfx } from './audio/sfx';
import {
  drawEyeOverlay,
  drawFingertipCursor,
  drawFloatingTexts,
  drawHandSkeleton,
  drawKineticCaption,
  drawObjectLabels,
  drawStrokeOnContext,
  mapLandmarkX,
  spawnParticles,
  updateAndDrawParticles,
  updateAndDrawShockwaves,
  type LiveKineticCaption,
  type Particle,
  type Shockwave,
} from './canvas/canvasRenderer';
import {
  alignContourPhase,
  flattenStrokes,
  generateShapeStrokes,
  getStrokeBoundsCenter,
  lerpHexColor,
  MORPH_CYCLE_SHAPES,
  resamplePoints,
  resolveColorPreset,
  type DrawShapeArgs,
} from './canvas/shapeGenerator';
import {
  drawFaceFilters,
  FACE_FILTER_OPTIONS,
  type ActiveFaceFilter,
  type FaceFilterId,
} from './canvas/faceFilters';
import { drawSkyVoiceOrb } from './canvas/voiceOrb';
import { LiveAiDrawer } from './components/LiveAiDrawer';
import {
  createBodyFromStroke,
  drawPhysicsScene,
  spawnPhysicsPreset,
  stepPhysics,
  triggerSupernova,
  type BlackHoleState,
  type GravityMode,
  type HandForceInput,
  type PhysicsBody,
} from './physics/physicsEngine';
import {
  BRUSH_PRESETS,
  type AppSettings,
  type CaptionStyleMode,
  type ExpressionEvent,
  type EyeState,
  type FloatingText,
  type HandGesture,
  type NeonTextStyle,
  type ObjectLabel,
  type ReactionMessage,
  type Stroke,
  type VisionHudState,
  type VoiceOrbMode,
} from './types';
import { analyzeFaceAndEyes, classifyHandGesture, getPinchDistance } from './vision/gestureEngine';
import { PointOneEuroFilter } from './vision/oneEuroFilter';
import { detectFrame, loadVisionModels, type VisionModels } from './vision/visionEngine';

const EMPTY_EYE: EyeState = {
  gaze: 'CENTER',
  gazeX: 0,
  gazeY: 0,
  leftIris: null,
  rightIris: null,
  leftBlink: 0,
  rightBlink: 0,
  smile: 0,
  browRaise: 0,
  jawOpen: 0,
};

const INITIAL_HUD: VisionHudState = {
  fps: 0,
  gesture: 'NONE',
  palmProgress: 0,
  secondHandActive: false,
  brushSize: 8,
  brushIndex: 0,
  eye: EMPTY_EYE,
  lastEvent: null,
  strokeCount: 0,
  handsDetected: 0,
  faceDetected: false,
  modelStatus: 'idle',
  backendMode: null,
};

const DEFAULT_AI_STATUS: ServerAiStatus = {
  configured: false,
  keyHint: '',
  visionModel: 'gemini-flash-lite-latest',
  liveModel: 'gemini-3.8-live',
  persona: 'sky',
  voice: 'Aoede',
  fallbackConfigured: false,
  fallbackKeyHint: '',
  fallbackBaseUrl: '',
  fallbackModel: '',
};

export default function App() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const drawCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const captureCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const modelsRef = useRef<VisionModels | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const liveClientRef = useRef<GeminiLiveClient | null>(null);

  // High-frequency mutable state (never causes React re-render per frame)
  const strokesRef = useRef<Stroke[]>([]);
  const activeStrokeRef = useRef<Stroke | null>(null);
  const autoDrawQueueRef = useRef<Array<{ target: Stroke; current: Stroke; nextIdx: number }>>([]);
  const morphJobRef = useRef<{
    fromPts: Array<{ x: number; y: number }>;
    toPts: Array<{ x: number; y: number }>;
    fromColor: string;
    toColor: string;
    fromGlow: string;
    toGlow: string;
    toStyle: Stroke['style'];
    fromSize: number;
    toSize: number;
    startedAt: number;
    durationMs: number;
    stroke: Stroke;
    lastSparkAt: number;
  } | null>(null);
  const morphCycleIdxRef = useRef(0);
  const particlesRef = useRef<Particle[]>([]);
  const shockwavesRef = useRef<Shockwave[]>([]);
  const objectLabelsRef = useRef<ObjectLabel[]>([]);
  const floatingTextsRef = useRef<FloatingText[]>([]);
  const liveCaptionRef = useRef<LiveKineticCaption | null>(null);
  const micLevelRef = useRef(0);
  const aiLevelRef = useRef(0);
  const aiSpeakingRef = useRef(false);
  const faceFiltersRef = useRef<ActiveFaceFilter[]>([]);
  const lastFaceLandmarksRef = useRef<NormalizedLandmark[] | null>(null);
  const physicsEnabledRef = useRef(false);
  const physicsBodiesRef = useRef<PhysicsBody[]>([]);
  const physicsGrabbedIdRef = useRef<string | null>(null);
  const gravityModeRef = useRef<GravityMode>('earth');
  const blackHoleRef = useRef<BlackHoleState>({
    active: false,
    x: 0,
    y: 0,
    radius: 64,
    phase: 0,
    prevDistance: 0,
  });
  const prevHandPosRef = useRef<Array<{ x: number; y: number; t: number }>>([]);
  const lastPhysicsFrameRef = useRef(performance.now());
  const lastBounceSfxRef = useRef(0);
  const filterRef = useRef(new PointOneEuroFilter(60, 1.35, 0.015, 1.0));
  const lastVideoTimeRef = useRef(-1);
  const frameCountRef = useRef(0);
  const fpsWindowStartRef = useRef(performance.now());
  const hudSyncAtRef = useRef(0);
  const palmHoldStartRef = useRef<number | null>(null);
  const lastDrawEndedAtRef = useRef<number | null>(null);
  const hasReactedForCurrentInkRef = useRef(true);
  const prismHueRef = useRef(190);
  const reactInFlightRef = useRef(false);

  const cooldownRef = useRef({
    wink: 0,
    smile: 0,
    wow: 0,
    peace: 0,
    clear: 0,
  });

  const brushIndexRef = useRef(0);
  const customColorRef = useRef<string | null>(null);
  const brushSizeRef = useRef(8);
  const lastEventRef = useRef<ExpressionEvent | null>(null);
  const eyeStateRef = useRef<EyeState>(EMPTY_EYE);

  const [hud, setHud] = useState<VisionHudState>(INITIAL_HUD);
  const [customColor, setCustomColor] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [reaction, setReaction] = useState<ReactionMessage | null>(null);
  const [reacting, setReacting] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [showTextBar, setShowTextBar] = useState(false);
  const [manualText, setManualText] = useState('');
  const [physicsEnabled, setPhysicsEnabled] = useState(false);
  const [gravityMode, setGravityMode] = useState<GravityMode>('earth');
  const [showGuide, setShowGuide] = useState(false);
  const [showViewMenu, setShowViewMenu] = useState(false);
  const [showFilterMenu, setShowFilterMenu] = useState(false);
  const [activeFilters, setActiveFilters] = useState<ActiveFaceFilter[]>([]);
  const [showAiDrawer, setShowAiDrawer] = useState(false);
  const [aiStatus, setAiStatus] = useState<ServerAiStatus>(DEFAULT_AI_STATUS);
  const [liveState, setLiveState] = useState<LiveConnectionState>('disconnected');
  const [liveDetail, setLiveDetail] = useState('');
  const [aiSpeaking, setAiSpeaking] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [selectedMicId, setSelectedMicId] = useState('');
  const [transcripts, setTranscripts] = useState<LiveTranscriptItem[]>([]);
  const [settings, setSettings] = useState<AppSettings>({
    showSkeleton: true,
    showGazeReticle: true,
    enableEyeTriggers: true,
    enableParticles: true,
    enableSfx: true,
    enableVoice: false,
    autoReact: true,
    mirrorCamera: true,
    captionStyle: 'kinetic',
    orbMode: 'stage',
  });

  const settingsRef = useRef(settings);
  const aiStatusRef = useRef(aiStatus);
  const liveStateRef = useRef(liveState);

  useEffect(() => {
    settingsRef.current = settings;
    sfx.setEnabled(settings.enableSfx);
  }, [settings]);

  useEffect(() => {
    aiStatusRef.current = aiStatus;
  }, [aiStatus]);

  useEffect(() => {
    liveStateRef.current = liveState;
  }, [liveState]);

  // Load server AI status on mount (picks up saved .env key if present)
  useEffect(() => {
    fetch('/api/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: ServerAiStatus | null) => {
        if (data) setAiStatus(data);
      })
      .catch(() => {
        // Offline / preview without API middleware
      });
  }, []);

  // Initialize Gemini Live client once (keep latest tool handler in ref)
  const toolHandlerRef = useRef<(call: LiveToolCall) => { ok: boolean; message: string }>(() => ({
    ok: false,
    message: 'Canvas not ready',
  }));

  useEffect(() => {
    const client = new GeminiLiveClient({
      onStatus: (status, detail) => {
        setLiveState(status);
        setLiveDetail(detail ?? '');
        if (status === 'disconnected' || status === 'error') {
          liveCaptionRef.current = null;
        }
      },
      onTranscript: (item) => {
        setTranscripts((prev) => [...prev.slice(-29), item]);
      },
      onLiveCaption: (text, isFinal) => {
        const now = performance.now();
        const prev = liveCaptionRef.current;
        const wordCountChanged =
          !prev || prev.text.trim().split(/\s+/).length !== text.trim().split(/\s+/).length;
        liveCaptionRef.current = {
          text,
          updatedAt: wordCountChanged ? now : (prev?.updatedAt ?? now),
          isFinal,
          finishedAt: isFinal ? now : null,
        };
      },
      onAiSpeakingChange: (speaking) => {
        aiSpeakingRef.current = speaking;
        setAiSpeaking(speaking);
      },
      onAiLevel: (level) => {
        aiLevelRef.current = level;
      },
      onMicLevel: (level) => {
        micLevelRef.current = level;
        setMicLevel(level);
      },
      onToolCall: (call) => toolHandlerRef.current(call),
    });
    liveClientRef.current = client;
    return () => {
      client.disconnect();
      liveClientRef.current = null;
    };
  }, []);

  const notifyLiveEvent = useCallback((note: string, askReply = false) => {
    if (liveStateRef.current === 'live' && liveClientRef.current?.isConnected()) {
      liveClientRef.current.sendEventNote(note, askReply);
    }
  }, []);

  const emitEvent = useCallback((type: ExpressionEvent['type'], label: string) => {
    lastEventRef.current = { type, label, timestamp: Date.now() };
  }, []);

  const redrawPersistentLayer = useCallback(() => {
    const canvas = drawCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const stroke of strokesRef.current) {
      drawStrokeOnContext(ctx, stroke);
    }
    if (activeStrokeRef.current) {
      drawStrokeOnContext(ctx, activeStrokeRef.current);
    }
  }, []);

  const captureCompositedDataUrl = useCallback(
    (maxW = 640, maxH = 360, quality = 0.68): string | null => {
      const video = videoRef.current;
      const drawCanvas = drawCanvasRef.current;
      if (!drawCanvas) return null;

      if (!captureCanvasRef.current) {
        captureCanvasRef.current = document.createElement('canvas');
      }
      const c = captureCanvasRef.current;
      if (c.width !== maxW || c.height !== maxH) {
        c.width = maxW;
        c.height = maxH;
      }
      const ctx = c.getContext('2d');
      if (!ctx) return null;

      ctx.fillStyle = '#05080f';
      ctx.fillRect(0, 0, maxW, maxH);

      if (video && video.readyState >= 2) {
        ctx.save();
        if (settingsRef.current.mirrorCamera) {
          ctx.translate(maxW, 0);
          ctx.scale(-1, 1);
        }
        ctx.drawImage(video, 0, 0, maxW, maxH);
        ctx.restore();
      }
      ctx.drawImage(drawCanvas, 0, 0, maxW, maxH);
      return c.toDataURL('image/jpeg', quality);
    },
    [],
  );

  const captureSnapshotThumbUrl = useCallback((): string | undefined => {
    const drawCanvas = drawCanvasRef.current;
    if (!drawCanvas || strokesRef.current.length === 0) return undefined;
    const temp = document.createElement('canvas');
    temp.width = 240;
    temp.height = 180;
    const tctx = temp.getContext('2d');
    if (!tctx) return undefined;
    tctx.fillStyle = '#070b14';
    tctx.fillRect(0, 0, temp.width, temp.height);
    tctx.drawImage(drawCanvas, 0, 0, temp.width, temp.height);
    return temp.toDataURL('image/png');
  }, []);

  const triggerClear = useCallback(
    (originX?: number, originY?: number) => {
      const canvas = drawCanvasRef.current;
      const cx = originX ?? (canvas ? canvas.width * 0.5 : 640);
      const cy = originY ?? (canvas ? canvas.height * 0.5 : 360);

      strokesRef.current = [];
      activeStrokeRef.current = null;
      autoDrawQueueRef.current = [];
      morphJobRef.current = null;
      physicsBodiesRef.current = [];
      physicsGrabbedIdRef.current = null;
      objectLabelsRef.current = [];
      floatingTextsRef.current = [];
      hasReactedForCurrentInkRef.current = true;
      lastDrawEndedAtRef.current = null;
      redrawPersistentLayer();

      if (settingsRef.current.enableParticles) {
        shockwavesRef.current.push({
          x: cx,
          y: cy,
          radius: 18,
          maxRadius: Math.max(canvas?.width ?? 900, canvas?.height ?? 600) * 0.72,
          alpha: 0.9,
          color: '#ff4d6d',
          lineWidth: 6,
        });
        spawnParticles(particlesRef.current, cx, cy, '#ff4d6d', 36, 9);
        spawnParticles(particlesRef.current, cx, cy, '#38f8ff', 28, 7);
      }

      sfx.playClearBoom();
      emitEvent('PALM_CLEAR', 'PALM CLEAR! Canvas wiped');
      notifyLiveEvent('User held an open palm and cleared the entire canvas with a shockwave.');
      setReaction(null);
      setHud((prev) => ({ ...prev, strokeCount: 0, lastEvent: lastEventRef.current }));
    },
    [emitEvent, notifyLiveEvent, redrawPersistentLayer],
  );

  const getActiveBrushPreset = useCallback(() => {
    if (customColorRef.current) {
      return {
        id: 'custom',
        name: customColorRef.current,
        color: customColorRef.current,
        glow: customColorRef.current,
        style: 'neon' as const,
      };
    }
    return BRUSH_PRESETS[brushIndexRef.current];
  }, []);

  const enqueueVoiceShape = useCallback(
    (args: DrawShapeArgs): { ok: boolean; message: string } => {
      const canvas = drawCanvasRef.current;
      const width = canvas?.width || window.innerWidth;
      const height = canvas?.height || window.innerHeight;
      const { strokes, preset, displayLabel } = generateShapeStrokes(
        args,
        width,
        height,
        getActiveBrushPreset(),
      );

      for (const s of strokes) {
        if (s.points.length === 0) continue;
        const shell: Stroke = {
          ...s,
          points: [s.points[0]],
        };
        strokesRef.current.push(shell);
        autoDrawQueueRef.current.push({ target: s, current: shell, nextIdx: 1 });
      }

      // Prevent auto-react from echoing right after AI itself drew the shape
      hasReactedForCurrentInkRef.current = true;
      lastDrawEndedAtRef.current = null;

      const idx = BRUSH_PRESETS.findIndex((p) => p.id === preset.id);
      if (idx >= 0) {
        brushIndexRef.current = idx;
      }

      sfx.playBurst();
      emitEvent('WOW_BURST', `AI DREW: ${displayLabel}`);
      setHud((prev) => ({
        ...prev,
        brushIndex: idx >= 0 ? idx : prev.brushIndex,
        strokeCount: strokesRef.current.length,
        lastEvent: lastEventRef.current,
      }));
      return { ok: true, message: `Drew glowing ${displayLabel} (${strokes.length} stroke${strokes.length === 1 ? '' : 's'})` };
    },
    [emitEvent, getActiveBrushPreset],
  );

  const showObjectLabel = useCallback(
    (raw: {
      name?: string;
      category?: string;
      funNote?: string;
      color?: string;
      x?: number;
      y?: number;
    }): { ok: boolean; message: string } => {
      const cleanName = String(raw.name || '').trim();
      if (!cleanName || cleanName.toLowerCase() === 'none') {
        emitEvent('WOW_BURST', 'Camera ke saamne koi object dikhao!');
        return { ok: false, message: 'No clear object detected' };
      }
      const preset = raw.color ? resolveColorPreset(raw.color) : getActiveBrushPreset();
      const nowMs = performance.now();
      const x = typeof raw.x === 'number' ? Math.max(0.14, Math.min(0.86, raw.x)) : 0.5;
      const y = typeof raw.y === 'number' ? Math.max(0.16, Math.min(0.82, raw.y)) : 0.46;

      // Replace previous same-name label so screen stays clean
      objectLabelsRef.current = objectLabelsRef.current.filter(
        (l) => l.name.toLowerCase() !== cleanName.toLowerCase() && l.expiresAt > nowMs,
      );
      objectLabelsRef.current.push({
        id: `obj-${Date.now()}`,
        name: cleanName.slice(0, 32),
        category: raw.category ? String(raw.category).slice(0, 24) : undefined,
        funNote: raw.funNote ? String(raw.funNote).slice(0, 64) : undefined,
        color: preset.color,
        x,
        y,
        createdAt: nowMs,
        expiresAt: nowMs + 7000,
      });

      const canvas = drawCanvasRef.current;
      if (canvas && settingsRef.current.enableParticles) {
        spawnParticles(particlesRef.current, x * canvas.width, y * canvas.height, preset.color, 22, 5.2);
      }
      sfx.playColorSwitch();
      emitEvent('WOW_BURST', `DETECTED: ${cleanName.toUpperCase()}`);
      setHud((prev) => ({ ...prev, lastEvent: lastEventRef.current }));
      return { ok: true, message: `Displayed AR label "${cleanName}" on screen!` };
    },
    [emitEvent],
  );

  const handleScanObject = useCallback(async () => {
    if (scanning) return;
    if (liveStateRef.current === 'live' && liveClientRef.current?.isConnected()) {
      notifyLiveEvent(
        'User clicked Scan Object. Look at what object is in their hand/front of camera and IMMEDIATELY call label_object with its name and (x, y) position!',
        true,
      );
      return;
    }
    if (!aiStatusRef.current.configured && !aiStatusRef.current.fallbackConfigured) {
      setShowAiDrawer(true);
      return;
    }
    const imageDataUrl = captureCompositedDataUrl(640, 360, 0.72);
    if (!imageDataUrl) return;
    setScanning(true);
    try {
      const res = await fetch('/api/scan-object', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageDataUrl, model: aiStatusRef.current.visionModel }),
      });
      if (!res.ok) {
        emitEvent('WOW_BURST', 'Scan failed — check API key');
        return;
      }
      const data = await res.json();
      showObjectLabel(data);
    } catch {
      emitEvent('WOW_BURST', 'Scan failed — server offline');
    } finally {
      setScanning(false);
    }
  }, [captureCompositedDataUrl, emitEvent, notifyLiveEvent, scanning, showObjectLabel]);

  const addFloatingText = useCallback(
    (raw: {
      text?: string;
      color?: string;
      size?: string;
      style?: string;
      x?: number;
      y?: number;
    }): { ok: boolean; message: string } => {
      const clean = String(raw.text || '').trim();
      if (!clean) return { ok: false, message: 'No text provided' };

      const preset = raw.color ? resolveColorPreset(raw.color) : getActiveBrushPreset();
      const sizeKey = String(raw.size || 'large').toLowerCase();
      const fontSize =
        sizeKey === 'small' ? 30 : sizeKey === 'medium' ? 42 : sizeKey === 'hero' ? 72 : 56;
      const validStyles: NeonTextStyle[] = ['neon', 'fire', 'cyber', 'banner'];
      const styleCandidate = String(raw.style || (preset.style === 'fire' ? 'fire' : 'neon')).toLowerCase() as NeonTextStyle;
      const style: NeonTextStyle = validStyles.includes(styleCandidate) ? styleCandidate : 'neon';

      // Auto-stack slightly if multiple texts are written without explicit y
      const existingCount = floatingTextsRef.current.length;
      const defaultY = Math.min(0.76, 0.24 + (existingCount % 4) * 0.14);
      const x = typeof raw.x === 'number' ? Math.max(0.15, Math.min(0.85, raw.x)) : 0.5;
      const y = typeof raw.y === 'number' ? Math.max(0.16, Math.min(0.82, raw.y)) : defaultY;

      floatingTextsRef.current.push({
        id: `txt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        text: clean.slice(0, 120),
        color: preset.color,
        glow: preset.glow,
        fontSize,
        style,
        x,
        y,
        createdAt: performance.now(),
      });
      // Cap so screen stays clean
      if (floatingTextsRef.current.length > 6) {
        floatingTextsRef.current.shift();
      }

      const canvas = drawCanvasRef.current;
      if (canvas && settingsRef.current.enableParticles) {
        spawnParticles(particlesRef.current, x * canvas.width, y * canvas.height, preset.color, 20, 5);
      }
      sfx.playBurst();
      emitEvent('WOW_BURST', `WROTE: "${clean.slice(0, 26)}"`);
      setHud((prev) => ({
        ...prev,
        strokeCount: strokesRef.current.length + floatingTextsRef.current.length,
        lastEvent: lastEventRef.current,
      }));
      return { ok: true, message: `Wrote "${clean}" on screen in glowing ${style} style!` };
    },
    [emitEvent],
  );

  const startMorphShape = useCallback(
    (raw: {
      toShape?: string;
      fromShape?: string;
      color?: string;
      size?: 'small' | 'medium' | 'large';
      durationMs?: number;
    }): { ok: boolean; message: string } => {
      const toShape = String(raw.toShape || 'heart').trim();
      const canvas = drawCanvasRef.current;
      const width = canvas?.width || window.innerWidth;
      const height = canvas?.height || window.innerHeight;
      const N = 104;

      // Capture existing canvas contour (works with hand-drawn strokes OR AI shapes!)
      const existingRaw = flattenStrokes(strokesRef.current);
      const hasExisting = existingRaw.length >= 6;

      let sourcePts: Array<{ x: number; y: number }>;
      let fromColor = getActiveBrushPreset().color;
      let fromGlow = getActiveBrushPreset().glow;
      let fromSize = brushSizeRef.current;
      let center = { x: 0.5, y: 0.46 };

      if (hasExisting) {
        sourcePts = resamplePoints(existingRaw, N);
        const lastStroke = strokesRef.current[strokesRef.current.length - 1];
        fromColor = lastStroke.color;
        fromGlow = lastStroke.glow;
        fromSize = lastStroke.size;
        center = getStrokeBoundsCenter(existingRaw, width, height);
      } else {
        const fromGen = generateShapeStrokes(
          { shape: raw.fromShape || 'circle', size: raw.size || 'large', x: 0.5, y: 0.46 },
          width,
          height,
          getActiveBrushPreset(),
        );
        sourcePts = resamplePoints(flattenStrokes(fromGen.strokes), N);
        fromColor = fromGen.preset.color;
        fromGlow = fromGen.preset.glow;
        fromSize = fromGen.strokes[0]?.size ?? 8;
      }

      const targetPreset = raw.color ? resolveColorPreset(raw.color) : getActiveBrushPreset();
      const targetGen = generateShapeStrokes(
        {
          shape: toShape,
          color: targetPreset.id === 'custom' ? targetPreset.color : targetPreset.id,
          size: raw.size || (hasExisting ? 'large' : 'large'),
          x: center.x,
          y: center.y,
        },
        width,
        height,
        targetPreset,
      );

      const targetPtsRaw = resamplePoints(flattenStrokes(targetGen.strokes), N);
      const alignedToPts = alignContourPhase(sourcePts, targetPtsRaw);

      const liveStroke: Stroke = {
        id: `morph-${Date.now()}`,
        points: sourcePts.map((p, idx) => ({ x: p.x, y: p.y, pressure: 1, hue: (idx * 3.6) % 360 })),
        color: fromColor,
        glow: fromGlow,
        style: targetPreset.style,
        size: fromSize,
      };

      // Replace existing strokes cleanly with the morphing stroke
      autoDrawQueueRef.current = [];
      activeStrokeRef.current = null;
      strokesRef.current = [liveStroke];

      const durationMs = Math.max(450, Math.min(2800, Number(raw.durationMs) || 1150));
      morphJobRef.current = {
        fromPts: sourcePts,
        toPts: alignedToPts,
        fromColor,
        toColor: targetPreset.color,
        fromGlow,
        toGlow: targetPreset.glow,
        toStyle: targetPreset.style,
        fromSize,
        toSize: targetGen.strokes[0]?.size ?? 9,
        startedAt: performance.now(),
        durationMs,
        stroke: liveStroke,
        lastSparkAt: 0,
      };

      const presetIdx = BRUSH_PRESETS.findIndex((p) => p.id === targetPreset.id);
      if (presetIdx >= 0) {
        customColorRef.current = null;
        setCustomColor(null);
        brushIndexRef.current = presetIdx;
      }

      hasReactedForCurrentInkRef.current = true;
      lastDrawEndedAtRef.current = null;
      sfx.playColorSwitch();
      emitEvent('WOW_BURST', `MORPH → ${targetGen.displayLabel.toUpperCase()}`);
      setHud((prev) => ({
        ...prev,
        brushIndex: presetIdx >= 0 ? presetIdx : prev.brushIndex,
        strokeCount: 1,
        lastEvent: lastEventRef.current,
      }));
      return {
        ok: true,
        message: `Morphing smoothly into glowing ${targetGen.displayLabel}!`,
      };
    },
    [emitEvent, getActiveBrushPreset],
  );

  const handleQuickMorph = useCallback(() => {
    const next = MORPH_CYCLE_SHAPES[morphCycleIdxRef.current % MORPH_CYCLE_SHAPES.length];
    morphCycleIdxRef.current++;
    startMorphShape({ toShape: next.shape, color: next.color, size: 'large', durationMs: 1050 });
  }, [startMorphShape]);

  const dropPhysicsShapes = useCallback(
    (shape = 'random', count = 4, colorHint?: string) => {
      const canvas = drawCanvasRef.current;
      const width = canvas?.width || window.innerWidth;
      const height = canvas?.height || window.innerHeight;
      const pool = ['star', 'heart', 'portal', 'diamond', 'circle', 'triangle', 'crown', 'lightning'];
      const colorPool = ['cyan', 'magenta', 'gold', 'emerald', 'violet', 'orange', 'lime', 'prism'];
      const safeCount = Math.max(1, Math.min(8, Math.round(count)));

      for (let i = 0; i < safeCount; i++) {
        const sName =
          shape === 'random' ? pool[Math.floor(Math.random() * pool.length)] : shape;
        const cName = colorHint || colorPool[Math.floor(Math.random() * colorPool.length)];
        const body = spawnPhysicsPreset(sName, cName, width, height);
        if (body) {
          physicsBodiesRef.current.push(body);
        }
      }
      // Cap total physics bodies for silky 60 FPS
      if (physicsBodiesRef.current.length > 26) {
        physicsBodiesRef.current.splice(0, physicsBodiesRef.current.length - 26);
      }
      sfx.playBurst();
      emitEvent('WOW_BURST', `DROPPED ${safeCount} PHYSICS SHAPE${safeCount > 1 ? 'S' : ''}!`);
      setHud((prev) => ({
        ...prev,
        strokeCount: strokesRef.current.length + physicsBodiesRef.current.length,
        lastEvent: lastEventRef.current,
      }));
    },
    [emitEvent],
  );

  const togglePhysicsMode = useCallback(
    (force?: boolean) => {
      const next = force ?? !physicsEnabledRef.current;
      physicsEnabledRef.current = next;
      setPhysicsEnabled(next);
      lastPhysicsFrameRef.current = performance.now();

      if (next) {
        // Convert all current static strokes into live bouncing physics bodies!
        if (strokesRef.current.length > 0) {
          for (const s of strokesRef.current) {
            const b = createBodyFromStroke(s);
            if (b) physicsBodiesRef.current.push(b);
          }
          strokesRef.current = [];
          activeStrokeRef.current = null;
          autoDrawQueueRef.current = [];
          morphJobRef.current = null;
          redrawPersistentLayer();
        }
        // If canvas was blank, auto-drop 4 glowing shapes for instant fun!
        if (physicsBodiesRef.current.length === 0) {
          dropPhysicsShapes('random', 4);
        } else {
          sfx.playBurst();
          emitEvent('WOW_BURST', 'PHYSICS ON! Grab / Push / 2-Hand Vortex');
        }
      } else {
        physicsGrabbedIdRef.current = null;
        blackHoleRef.current.active = false;
        emitEvent('WOW_BURST', 'PHYSICS PAUSED');
      }
      setHud((prev) => ({
        ...prev,
        strokeCount: strokesRef.current.length + physicsBodiesRef.current.length,
        lastEvent: lastEventRef.current,
      }));
    },
    [dropPhysicsShapes, emitEvent, redrawPersistentLayer],
  );

  const handlePhysicsSupernova = useCallback(() => {
    const canvas = drawCanvasRef.current;
    const cx = (canvas?.width || window.innerWidth) * 0.5;
    const cy = (canvas?.height || window.innerHeight) * 0.45;
    triggerSupernova(
      physicsBodiesRef.current,
      cx,
      cy,
      particlesRef.current,
      shockwavesRef.current,
      1150,
    );
    sfx.playClearBoom();
    emitEvent('WOW_BURST', 'SUPERNOVA BLAST!');
  }, [emitEvent]);

  const setGravityPreset = useCallback(
    (mode: GravityMode) => {
      gravityModeRef.current = mode;
      setGravityMode(mode);
      sfx.playColorSwitch();
      const label = mode === 'zero' ? 'ZERO GRAVITY' : mode === 'anti' ? 'ANTI-GRAVITY' : 'EARTH GRAVITY';
      emitEvent('WOW_BURST', label);
    },
    [emitEvent],
  );

  const setFaceFilter = useCallback(
    (filterRaw: string, enabled = true, colorHint?: string): { ok: boolean; message: string } => {
      const key = String(filterRaw || '').toLowerCase().trim();
      if (key === 'all_off' || key === 'off' || key === 'none' || key === 'clear') {
        faceFiltersRef.current = [];
        setActiveFilters([]);
        emitEvent('WOW_BURST', 'AR FILTERS CLEARED');
        return { ok: true, message: 'Removed all AR face filters.' };
      }

      const opt =
        FACE_FILTER_OPTIONS.find((f) => f.id === key) ??
        FACE_FILTER_OPTIONS.find((f) => key.includes(f.id)) ??
        (key.includes('glass') || key.includes('sunglass') || key.includes('goggle')
          ? FACE_FILTER_OPTIONS.find((f) => f.id === 'shades')
          : key.includes('laser')
            ? FACE_FILTER_OPTIONS.find((f) => f.id === 'lasers')
            : key.includes('angel')
              ? FACE_FILTER_OPTIONS.find((f) => f.id === 'halo')
              : key.includes('devil') || key.includes('demon')
                ? FACE_FILTER_OPTIONS.find((f) => f.id === 'horns')
                : key.includes('iron') || key.includes('mask') || key.includes('hud')
                  ? FACE_FILTER_OPTIONS.find((f) => f.id === 'ironman')
                  : key.includes('taj')
                    ? FACE_FILTER_OPTIONS.find((f) => f.id === 'crown')
                    : undefined);

      if (!opt) {
        return { ok: false, message: `Unknown filter: ${filterRaw}` };
      }

      const resolved = colorHint ? resolveColorPreset(colorHint) : null;
      const nextColor = resolved ? resolved.color : opt.defaultColor;
      const nextGlow = resolved ? resolved.glow : opt.defaultGlow;

      const others = faceFiltersRef.current.filter((f) => f.id !== opt.id);
      const updated = enabled
        ? [...others, { id: opt.id as FaceFilterId, color: nextColor, glow: nextGlow }]
        : others;

      faceFiltersRef.current = updated;
      setActiveFilters(updated);
      sfx.playColorSwitch();
      emitEvent('WOW_BURST', enabled ? `${opt.emoji} ${opt.name.toUpperCase()} ON` : `${opt.name.toUpperCase()} OFF`);
      setHud((prev) => ({ ...prev, lastEvent: lastEventRef.current }));
      return {
        ok: true,
        message: enabled
          ? `Equipped ${opt.name} AR filter on user's face!`
          : `Removed ${opt.name} AR filter.`,
      };
    },
    [emitEvent],
  );

  const toggleFaceFilter = useCallback(
    (id: FaceFilterId) => {
      const exists = faceFiltersRef.current.some((f) => f.id === id);
      setFaceFilter(id, !exists);
    },
    [setFaceFilter],
  );

  useEffect(() => {
    toolHandlerRef.current = (call: LiveToolCall) => {
      if (call.name === 'draw_shape') {
        const res = enqueueVoiceShape(call.args as unknown as DrawShapeArgs);
        return res;
      }
      if (call.name === 'set_face_filter') {
        const a = call.args as { filter?: string; enabled?: boolean; color?: string };
        return setFaceFilter(
          a.filter || 'crown',
          a.enabled !== false,
          a.color,
        );
      }
      if (call.name === 'physics_control') {
        const a = call.args as { action?: string; shape?: string; count?: number; color?: string };
        const act = String(a.action || 'enable').toLowerCase();
        if (act === 'enable') {
          togglePhysicsMode(true);
          return { ok: true, message: 'Doctor Strange Physics Mode enabled!' };
        }
        if (act === 'disable') {
          togglePhysicsMode(false);
          return { ok: true, message: 'Physics Mode disabled.' };
        }
        if (act === 'zero_g') {
          if (!physicsEnabledRef.current) togglePhysicsMode(true);
          setGravityPreset('zero');
          return { ok: true, message: 'Zero gravity enabled!' };
        }
        if (act === 'anti_g') {
          if (!physicsEnabledRef.current) togglePhysicsMode(true);
          setGravityPreset('anti');
          return { ok: true, message: 'Anti-gravity enabled!' };
        }
        if (act === 'earth_g') {
          if (!physicsEnabledRef.current) togglePhysicsMode(true);
          setGravityPreset('earth');
          return { ok: true, message: 'Earth gravity restored!' };
        }
        if (act === 'explode') {
          if (!physicsEnabledRef.current) togglePhysicsMode(true);
          handlePhysicsSupernova();
          return { ok: true, message: 'Triggered supernova explosion!' };
        }
        if (act === 'drop_shapes') {
          if (!physicsEnabledRef.current) togglePhysicsMode(true);
          dropPhysicsShapes(a.shape || 'random', Number(a.count) || 4, a.color);
          return { ok: true, message: `Dropped ${Number(a.count) || 4} physics shapes!` };
        }
        return { ok: false, message: `Unknown physics action: ${act}` };
      }
      if (call.name === 'morph_shape') {
        return startMorphShape(call.args as {
          toShape?: string;
          fromShape?: string;
          color?: string;
          size?: 'small' | 'medium' | 'large';
          durationMs?: number;
        });
      }
      if (call.name === 'label_object') {
        return showObjectLabel(call.args as {
          name?: string;
          category?: string;
          funNote?: string;
          color?: string;
          x?: number;
          y?: number;
        });
      }
      if (call.name === 'write_text') {
        return addFloatingText(call.args as {
          text?: string;
          color?: string;
          size?: string;
          style?: string;
          x?: number;
          y?: number;
        });
      }
      if (call.name === 'clear_canvas') {
        triggerClear();
        return { ok: true, message: 'Canvas cleared with shockwave!' };
      }
      return { ok: false, message: `Unknown tool: ${call.name}` };
    };
  }, [
    addFloatingText,
    dropPhysicsShapes,
    enqueueVoiceShape,
    handlePhysicsSupernova,
    setFaceFilter,
    setGravityPreset,
    showObjectLabel,
    startMorphShape,
    togglePhysicsMode,
    triggerClear,
  ]);

  const cycleBrush = useCallback(
    (label: string, eventType: ExpressionEvent['type']) => {
      customColorRef.current = null;
      setCustomColor(null);
      const next = (brushIndexRef.current + 1) % BRUSH_PRESETS.length;
      brushIndexRef.current = next;
      const preset = BRUSH_PRESETS[next];
      sfx.playColorSwitch();
      emitEvent(eventType, `${label} → ${preset.name}`);
      notifyLiveEvent(`User triggered ${label} and switched brush to ${preset.name}.`);
      setHud((prev) => ({ ...prev, brushIndex: next, lastEvent: lastEventRef.current }));
    },
    [emitEvent, notifyLiveEvent],
  );

  const triggerReaction = useCallback(async () => {
    if (strokesRef.current.length === 0 || reactInFlightRef.current) return;

    // When full-duplex Gemini Live voice is active, ask the live AI to speak instead!
    if (liveStateRef.current === 'live' && liveClientRef.current?.isConnected()) {
      notifyLiveEvent(
        `User finished drawing (${strokesRef.current.length} strokes). Gaze: ${eyeStateRef.current.gaze}, Smile: ${Math.round(
          eyeStateRef.current.smile * 100,
        )}%. Look closely at the latest video frame and react right now!`,
        true,
      );
      return;
    }

    reactInFlightRef.current = true;
    setReacting(true);
    const snapshotDataUrl = captureSnapshotThumbUrl();
    const compositedDataUrl = captureCompositedDataUrl(640, 360, 0.72) ?? undefined;

    try {
      const msg =
        aiStatusRef.current.configured || aiStatusRef.current.fallbackConfigured
          ? await requestGeminiSnapshotReaction({
            strokes: strokesRef.current,
            eye: eyeStateRef.current,
            snapshotDataUrl,
            compositedDataUrl,
            persona: aiStatusRef.current.persona,
            visionModel: aiStatusRef.current.visionModel,
          })
        : await localHeuristicAI.reactToCanvas({
            strokes: strokesRef.current,
            eye: eyeStateRef.current,
            snapshotDataUrl,
          });

      setReaction(msg);
      sfx.playReactionPop();
      if (settingsRef.current.enableVoice) {
        speakReaction(msg.text);
      }
      if (
        'suggestedPresetId' in msg &&
        typeof msg.suggestedPresetId === 'string' &&
        msg.suggestedPresetId &&
        !('fallbackUsed' in msg && msg.fallbackUsed)
      ) {
        const idx = BRUSH_PRESETS.findIndex((p) => p.id === msg.suggestedPresetId);
        if (idx >= 0 && idx !== brushIndexRef.current) {
          brushIndexRef.current = idx;
          setHud((prev) => ({ ...prev, brushIndex: idx }));
        }
      }
    } catch {
      const fallback = await localHeuristicAI.reactToCanvas({
        strokes: strokesRef.current,
        eye: eyeStateRef.current,
        snapshotDataUrl,
      });
      setReaction({ ...fallback, badge: 'LOCAL FALLBACK' });
      sfx.playReactionPop();
    } finally {
      reactInFlightRef.current = false;
      setReacting(false);
    }
  }, [captureCompositedDataUrl, captureSnapshotThumbUrl, notifyLiveEvent]);

  const handleSaveAiConfig = useCallback(
    async (patch: {
      apiKey?: string;
      visionModel: string;
      liveModel: string;
      persona: AiPersonaId;
      voice: GeminiVoiceName;
      fallbackBaseUrl?: string;
      fallbackApiKey?: string;
      fallbackModel?: string;
    }): Promise<boolean> => {
      try {
        const res = await fetch('/api/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...patch, persist: true }),
        });
        if (!res.ok) return false;
        const data = (await res.json()) as ServerAiStatus;
        setAiStatus({
          configured: data.configured,
          keyHint: data.keyHint,
          visionModel: data.visionModel,
          liveModel: data.liveModel,
          persona: data.persona,
          voice: data.voice,
          fallbackConfigured: data.fallbackConfigured,
          fallbackKeyHint: data.fallbackKeyHint,
          fallbackBaseUrl: data.fallbackBaseUrl,
          fallbackModel: data.fallbackModel,
        });
        return true;
      } catch {
        return false;
      }
    },
    [],
  );

  const handleClearFallback = useCallback(async () => {
    const res = await fetch('/api/config/fallback-key', { method: 'DELETE' });
    if (res.ok) {
      const data = (await res.json()) as ServerAiStatus;
      setAiStatus((prev) => ({
        ...prev,
        fallbackConfigured: data.fallbackConfigured,
        fallbackKeyHint: data.fallbackKeyHint,
        fallbackBaseUrl: data.fallbackBaseUrl,
        fallbackModel: data.fallbackModel,
      }));
    }
  }, []);

  const handleClearAiKey = useCallback(async () => {
    liveClientRef.current?.disconnect();
    const res = await fetch('/api/config/key', { method: 'DELETE' });
    if (res.ok) {
      setAiStatus((prev) => ({ ...prev, configured: false, keyHint: '' }));
    }
  }, []);

  const handleToggleLive = useCallback(() => {
    const client = liveClientRef.current;
    if (!client) return;
    if (liveStateRef.current === 'live' || liveStateRef.current === 'connecting') {
      client.disconnect();
      return;
    }
    if (!aiStatusRef.current.configured) {
      setShowAiDrawer(true);
      return;
    }
    void client.connect({
      persona: aiStatusRef.current.persona,
      voice: aiStatusRef.current.voice,
      model: aiStatusRef.current.liveModel,
      deviceId: selectedMicId || undefined,
      getCompositedFrame: () => {
        const url = captureCompositedDataUrl(640, 360, 0.62);
        return url ? url.split(',')[1] ?? null : null;
      },
    });
  }, [captureCompositedDataUrl, selectedMicId]);

  const handleToggleMicMute = useCallback(() => {
    setMicMuted((prev) => {
      const next = !prev;
      liveClientRef.current?.setMicMuted(next);
      return next;
    });
  }, []);

  const handleUndo = useCallback(() => {
    if (strokesRef.current.length > 0) {
      strokesRef.current.pop();
      redrawPersistentLayer();
    } else if (floatingTextsRef.current.length > 0) {
      floatingTextsRef.current.pop();
    }
    setHud((prev) => ({
      ...prev,
      strokeCount: strokesRef.current.length + floatingTextsRef.current.length,
    }));
  }, [redrawPersistentLayer]);

  const handleSavePng = useCallback(() => {
    const video = videoRef.current;
    const drawCanvas = drawCanvasRef.current;
    if (!drawCanvas) return;

    const out = document.createElement('canvas');
    out.width = drawCanvas.width;
    out.height = drawCanvas.height;
    const ctx = out.getContext('2d');
    if (!ctx) return;

    if (video && video.readyState >= 2) {
      ctx.save();
      if (settingsRef.current.mirrorCamera) {
        ctx.translate(out.width, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(video, 0, 0, out.width, out.height);
      ctx.restore();
    } else {
      ctx.fillStyle = '#05080f';
      ctx.fillRect(0, 0, out.width, out.height);
    }
    ctx.drawImage(drawCanvas, 0, 0);
    if (lastFaceLandmarksRef.current && faceFiltersRef.current.length > 0) {
      drawFaceFilters(
        ctx,
        lastFaceLandmarksRef.current,
        faceFiltersRef.current,
        eyeStateRef.current,
        out.width,
        out.height,
        settingsRef.current.mirrorCamera,
        performance.now(),
        [],
        false,
      );
    }
    if (physicsBodiesRef.current.length > 0) {
      drawPhysicsScene(ctx, physicsBodiesRef.current, [], blackHoleRef.current, null);
    }
    if (floatingTextsRef.current.length > 0) {
      drawFloatingTexts(ctx, floatingTextsRef.current, out.width, out.height, performance.now());
    }
    if (liveCaptionRef.current && settingsRef.current.captionStyle !== 'off') {
      drawKineticCaption(
        ctx,
        liveCaptionRef.current,
        settingsRef.current.captionStyle,
        out.width,
        out.height,
        getActiveBrushPreset().color,
        performance.now(),
      );
    }

    const a = document.createElement('a');
    a.href = out.toDataURL('image/png');
    a.download = `air-magic-${Date.now()}.png`;
    a.click();
  }, []);

  const syncCanvasSizes = useCallback(() => {
    const video = videoRef.current;
    const drawCanvas = drawCanvasRef.current;
    const fxCanvas = fxCanvasRef.current;
    if (!drawCanvas || !fxCanvas) return;

    const rect = drawCanvas.getBoundingClientRect();
    const width = Math.max(320, Math.round(rect.width || video?.videoWidth || window.innerWidth));
    const height = Math.max(240, Math.round(rect.height || video?.videoHeight || window.innerHeight));

    if (drawCanvas.width !== width || drawCanvas.height !== height) {
      drawCanvas.width = width;
      drawCanvas.height = height;
      redrawPersistentLayer();
    }
    if (fxCanvas.width !== width || fxCanvas.height !== height) {
      fxCanvas.width = width;
      fxCanvas.height = height;
    }
  }, [redrawPersistentLayer]);

  const stopSession = useCallback(() => {
    liveClientRef.current?.disconnect();
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  const startSession = useCallback(async () => {
    setHud((prev) => ({ ...prev, modelStatus: 'loading', errorMessage: undefined }));
    try {
      const [models, stream] = await Promise.all([
        modelsRef.current ? Promise.resolve(modelsRef.current) : loadVisionModels(),
        navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: 1280 },
            height: { ideal: 720 },
            facingMode: 'user',
          },
          audio: false,
        }),
      ]);

      modelsRef.current = models;
      streamRef.current = stream;

      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play();
      }

      syncCanvasSizes();
      setCameraActive(true);
      setHud((prev) => ({
        ...prev,
        modelStatus: 'ready',
        backendMode: models.backend,
      }));
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Camera ya vision model start nahi ho saka. Permissions aur internet check karo.';
      setHud((prev) => ({ ...prev, modelStatus: 'error', errorMessage: msg }));
    }
  }, [syncCanvasSizes]);

  // Main 60 FPS vision + drawing + FX loop
  useEffect(() => {
    if (!cameraActive) return;

    const handleResize = () => syncCanvasSizes();
    window.addEventListener('resize', handleResize);
    syncCanvasSizes();

    const loop = () => {
      const video = videoRef.current;
      const fxCanvas = fxCanvasRef.current;
      const drawCanvas = drawCanvasRef.current;
      const models = modelsRef.current;

      if (!video || !fxCanvas || !drawCanvas || !models) {
        rafRef.current = requestAnimationFrame(loop);
        return;
      }

      const fxCtx = fxCanvas.getContext('2d');
      const drawCtx = drawCanvas.getContext('2d');
      if (!fxCtx || !drawCtx) {
        rafRef.current = requestAnimationFrame(loop);
        return;
      }

      const width = fxCanvas.width;
      const height = fxCanvas.height;
      const now = performance.now();
      const s = settingsRef.current;

      let gesture: HandGesture = 'NONE';
      let palmProgress = 0;
      let handsDetected = 0;
      let secondHandActive = false;
      let faceDetected = false;
      const frameHandForces: HandForceInput[] = [];

      fxCtx.clearRect(0, 0, width, height);

      if (video.readyState >= 2 && video.currentTime !== lastVideoTimeRef.current) {
        lastVideoTimeRef.current = video.currentTime;
        const { hands, face } = detectFrame(models, video, now);

        handsDetected = hands.landmarks.length;
        const activePreset = getActiveBrushPreset();

        // ---- FACE & EYE ANALYSIS ----
        if (face.faceLandmarks && face.faceLandmarks.length > 0) {
          faceDetected = true;
          const lm = face.faceLandmarks[0];
          lastFaceLandmarksRef.current = lm;
          const blendshapes = face.faceBlendshapes?.[0]?.categories;
          const eye = analyzeFaceAndEyes(lm, blendshapes, s.mirrorCamera);
          eyeStateRef.current = eye;

          // Face-locked AR filters & accessories (crown, shades, lasers, halo, horns, cat, cyber HUD)
          if (faceFiltersRef.current.length > 0) {
            drawFaceFilters(
              fxCtx,
              lm,
              faceFiltersRef.current,
              eye,
              width,
              height,
              s.mirrorCamera,
              now,
              particlesRef.current,
              s.enableParticles,
            );
          }

          if (s.showGazeReticle) {
            drawEyeOverlay(fxCtx, eye, width, height, s.mirrorCamera, activePreset.color);
          }

          if (s.enableEyeTriggers) {
            const leftWink = eye.leftBlink > 0.62 && eye.rightBlink < 0.3;
            const rightWink = eye.rightBlink > 0.62 && eye.leftBlink < 0.3;

            if ((leftWink || rightWink) && now - cooldownRef.current.wink > 1300) {
              cooldownRef.current.wink = now;
              cycleBrush(
                leftWink ? 'WINK LEFT' : 'WINK RIGHT',
                leftWink ? 'WINK_LEFT' : 'WINK_RIGHT',
              );
              if (s.enableParticles && eye.leftIris && eye.rightIris) {
                const iris = leftWink ? eye.leftIris : eye.rightIris;
                spawnParticles(
                  particlesRef.current,
                  mapLandmarkX(iris.x, width, s.mirrorCamera),
                  iris.y * height,
                  BRUSH_PRESETS[brushIndexRef.current].color,
                  20,
                  5.5,
                );
              }
            }

            if (eye.smile > 0.68 && now - cooldownRef.current.smile > 4200) {
              cooldownRef.current.smile = now;
              sfx.playBurst();
              emitEvent('SMILE_BURST', 'SMILE DETECTED! Glow burst');
              notifyLiveEvent('User just gave a big smile at the camera!');
              if (s.enableParticles) {
                spawnParticles(particlesRef.current, width * 0.5, height * 0.35, '#ffcf48', 24, 6);
              }
            }

            if (eye.jawOpen > 0.62 && eye.browRaise > 0.32 && now - cooldownRef.current.wow > 3500) {
              cooldownRef.current.wow = now;
              sfx.playBurst();
              emitEvent('WOW_BURST', 'SHOCKWAVE! Epic reaction');
              notifyLiveEvent('User made a huge surprised WOW face!');
              if (s.enableParticles) {
                shockwavesRef.current.push({
                  x: width * 0.5,
                  y: height * 0.42,
                  radius: 24,
                  maxRadius: Math.min(width, height) * 0.46,
                  alpha: 0.85,
                  color: '#38f8ff',
                  lineWidth: 4,
                });
              }
            }
          }
        }

        // ---- HANDS ANALYSIS ----
        if (hands.landmarks.length > 0) {
          const primaryHand = hands.landmarks[0];
          const secondaryHand = hands.landmarks[1];

          // Record hand force points + velocities for Doctor Strange Physics Mode
          hands.landmarks.slice(0, 2).forEach((hl, hIdx) => {
            const hGesture = classifyHandGesture(hl);
            const anchorIdx = hGesture === 'PINCH' ? 8 : 9;
            const hx = mapLandmarkX(hl[anchorIdx].x, width, s.mirrorCamera);
            const hy = hl[anchorIdx].y * height;
            const prev = prevHandPosRef.current[hIdx];
            let vx = 0;
            let vy = 0;
            if (prev && now > prev.t) {
              const dtSec = Math.max(0.008, (now - prev.t) / 1000);
              vx = (hx - prev.x) / dtSec;
              vy = (hy - prev.y) / dtSec;
            }
            prevHandPosRef.current[hIdx] = { x: hx, y: hy, t: now };
            frameHandForces.push({ x: hx, y: hy, vx, vy, gesture: hGesture });
          });

          // Second hand pinch distance smoothly adjusts brush size (only outside Physics Mode)
          if (secondaryHand) {
            secondHandActive = true;
            if (!physicsEnabledRef.current) {
              const pinchRatio = getPinchDistance(secondaryHand);
              const targetSize = Math.round(Math.max(3, Math.min(26, pinchRatio * 22)));
              brushSizeRef.current = Math.round(brushSizeRef.current * 0.78 + targetSize * 0.22);
            }

            if (s.showSkeleton) {
              drawHandSkeleton(fxCtx, secondaryHand, width, height, s.mirrorCamera, '#ffcf48', false);
            }
            const tX = mapLandmarkX(secondaryHand[4].x, width, s.mirrorCamera);
            const tY = secondaryHand[4].y * height;
            const iX = mapLandmarkX(secondaryHand[8].x, width, s.mirrorCamera);
            const iY = secondaryHand[8].y * height;
            fxCtx.save();
            fxCtx.strokeStyle = '#ffcf48aa';
            fxCtx.lineWidth = 2;
            fxCtx.beginPath();
            fxCtx.moveTo(tX, tY);
            fxCtx.lineTo(iX, iY);
            fxCtx.stroke();
            fxCtx.fillStyle = '#ffcf48';
            fxCtx.font = '600 10px "JetBrains Mono", monospace';
            fxCtx.fillText(`${brushSizeRef.current}px`, (tX + iX) * 0.5 + 8, (tY + iY) * 0.5);
            fxCtx.restore();
          }

          if (s.showSkeleton) {
            drawHandSkeleton(fxCtx, primaryHand, width, height, s.mirrorCamera, activePreset.color, true);
          }

          gesture = classifyHandGesture(primaryHand);
          const rawTipX = mapLandmarkX(primaryHand[8].x, width, s.mirrorCamera);
          const rawTipY = primaryHand[8].y * height;
          const smooth = filterRef.current.filter(rawTipX, rawTipY, now);

          if (gesture === 'DRAW') {
            palmHoldStartRef.current = null;
            prismHueRef.current = (prismHueRef.current + 3.2) % 360;

            if (!activeStrokeRef.current) {
              const stroke: Stroke = {
                id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                points: [{ x: smooth.x, y: smooth.y, pressure: 1, hue: prismHueRef.current }],
                color: activePreset.color,
                glow: activePreset.glow,
                style: activePreset.style,
                size: brushSizeRef.current,
              };
              activeStrokeRef.current = stroke;
              strokesRef.current.push(stroke);
            } else {
              const pts = activeStrokeRef.current.points;
              const prev = pts[pts.length - 1];
              const dist = Math.hypot(smooth.x - prev.x, smooth.y - prev.y);
              if (dist >= 2.2) {
                pts.push({ x: smooth.x, y: smooth.y, pressure: 1, hue: prismHueRef.current });
                if (s.enableParticles && dist > 3.2) {
                  const sparkColor =
                    activePreset.style === 'prism'
                      ? `hsl(${prismHueRef.current}, 100%, 68%)`
                      : activePreset.style === 'fire'
                        ? '#ffae00'
                        : activePreset.color;
                  spawnParticles(particlesRef.current, smooth.x, smooth.y, sparkColor, 2, 2.4);
                }
              }
            }
            redrawPersistentLayer();
            hasReactedForCurrentInkRef.current = false;
            lastDrawEndedAtRef.current = null;
          } else {
            if (activeStrokeRef.current) {
              const finished = activeStrokeRef.current;
              activeStrokeRef.current = null;
              // In Physics Mode, freshly drawn air strokes immediately fall alive!
              if (physicsEnabledRef.current && finished.points.length >= 4) {
                const body = createBodyFromStroke(finished);
                if (body) {
                  physicsBodiesRef.current.push(body);
                  if (physicsBodiesRef.current.length > 26) physicsBodiesRef.current.shift();
                  strokesRef.current = strokesRef.current.filter((st) => st.id !== finished.id);
                  redrawPersistentLayer();
                  sfx.playColorSwitch();
                }
              }
              lastDrawEndedAtRef.current = now;
              filterRef.current.reset();
            }

            if (!physicsEnabledRef.current && gesture === 'PEACE' && now - cooldownRef.current.peace > 1250) {
              cooldownRef.current.peace = now;
              cycleBrush('PEACE SIGN', 'PEACE_STYLE');
              if (s.enableParticles) {
                spawnParticles(
                  particlesRef.current,
                  smooth.x,
                  smooth.y,
                  BRUSH_PRESETS[brushIndexRef.current].color,
                  18,
                  5.2,
                );
              }
            }

            // In Physics Mode, Open Palm is Force Push (not canvas wipe!)
            if (!physicsEnabledRef.current && gesture === 'PALM' && now - cooldownRef.current.clear > 1500) {
              if (palmHoldStartRef.current === null) {
                palmHoldStartRef.current = now;
              }
              const elapsed = now - palmHoldStartRef.current;
              palmProgress = Math.min(1, elapsed / 1050);
              if (palmProgress >= 1) {
                palmHoldStartRef.current = null;
                cooldownRef.current.clear = now;
                const palmCenterX = mapLandmarkX(primaryHand[9].x, width, s.mirrorCamera);
                const palmCenterY = primaryHand[9].y * height;
                triggerClear(palmCenterX, palmCenterY);
              }
            } else {
              palmHoldStartRef.current = null;
            }
          }

          const cursorX =
            gesture === 'PALM'
              ? mapLandmarkX(primaryHand[9].x, width, s.mirrorCamera)
              : smooth.x;
          const cursorY = gesture === 'PALM' ? primaryHand[9].y * height : smooth.y;
          drawFingertipCursor(
            fxCtx,
            cursorX,
            cursorY,
            gesture,
            activePreset.color,
            brushSizeRef.current,
            palmProgress,
          );
        } else {
          palmHoldStartRef.current = null;
          if (activeStrokeRef.current) {
            activeStrokeRef.current = null;
            lastDrawEndedAtRef.current = now;
            filterRef.current.reset();
          }
        }

        // ---- AUTO AI REACTION (1.6s after drawing pauses) ----
        if (
          s.autoReact &&
          !hasReactedForCurrentInkRef.current &&
          lastDrawEndedAtRef.current !== null &&
          now - lastDrawEndedAtRef.current > 1600 &&
          strokesRef.current.length > 0
        ) {
          hasReactedForCurrentInkRef.current = true;
          void triggerReaction();
        }

        frameCountRef.current++;
      }

      // Animate AI voice-drawn shapes stroke-by-stroke like a glowing laser pen
      if (autoDrawQueueRef.current.length > 0) {
        const job = autoDrawQueueRef.current[0];
        const step = Math.max(2, Math.ceil(job.target.points.length / 26));
        let lastPt = job.current.points[job.current.points.length - 1];
        for (let k = 0; k < step && job.nextIdx < job.target.points.length; k++) {
          lastPt = job.target.points[job.nextIdx++];
          job.current.points.push(lastPt);
        }
        if (lastPt && settingsRef.current.enableParticles) {
          spawnParticles(particlesRef.current, lastPt.x, lastPt.y, job.target.color, 3, 3.2);
          // Visible moving laser tip cursor
          fxCtx.save();
          fxCtx.fillStyle = '#ffffff';
          fxCtx.shadowColor = job.target.color;
          fxCtx.shadowBlur = 20;
          fxCtx.beginPath();
          fxCtx.arc(lastPt.x, lastPt.y, Math.max(5, job.target.size * 0.7), 0, Math.PI * 2);
          fxCtx.fill();
          fxCtx.restore();
        }
        redrawPersistentLayer();
        if (job.nextIdx >= job.target.points.length) {
          autoDrawQueueRef.current.shift();
          if (physicsEnabledRef.current) {
            const body = createBodyFromStroke(job.current);
            if (body) {
              physicsBodiesRef.current.push(body);
              if (physicsBodiesRef.current.length > 26) physicsBodiesRef.current.shift();
              strokesRef.current = strokesRef.current.filter((st) => st.id !== job.current.id);
              redrawPersistentLayer();
            }
          }
          if (autoDrawQueueRef.current.length === 0 && lastPt && settingsRef.current.enableParticles) {
            shockwavesRef.current.push({
              x: lastPt.x,
              y: lastPt.y,
              radius: 12,
              maxRadius: 120,
              alpha: 0.75,
              color: job.target.color,
              lineWidth: 3,
            });
          }
        }
      }

      // Smooth 60 FPS real-time shape morphing (contour + RGB glow blend + sparks)
      if (morphJobRef.current) {
        const m = morphJobRef.current;
        const rawT = Math.min(1, (now - m.startedAt) / m.durationMs);
        // Smooth easeInOutCubic
        const t = rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 2;

        const pts = m.stroke.points;
        for (let i = 0; i < pts.length; i++) {
          const a = m.fromPts[i];
          const b = m.toPts[i];
          pts[i].x = a.x + (b.x - a.x) * t;
          pts[i].y = a.y + (b.y - a.y) * t;
          pts[i].hue = (i * 3.6 + now * 0.14) % 360;
        }
        m.stroke.color = lerpHexColor(m.fromColor, m.toColor, t);
        m.stroke.glow = lerpHexColor(m.fromGlow, m.toGlow, t);
        m.stroke.size = m.fromSize + (m.toSize - m.fromSize) * t;
        m.stroke.style = m.toStyle;

        if (settingsRef.current.enableParticles && now - m.lastSparkAt > 42) {
          m.lastSparkAt = now;
          for (let k = 0; k < 4; k++) {
            const rp = pts[Math.floor(Math.random() * pts.length)];
            spawnParticles(particlesRef.current, rp.x, rp.y, m.stroke.color, 1, 2.8);
          }
        }
        redrawPersistentLayer();

        if (rawT >= 1) {
          const mid = pts[Math.floor(pts.length * 0.5)];
          if (mid && settingsRef.current.enableParticles) {
            shockwavesRef.current.push({
              x: mid.x,
              y: mid.y,
              radius: 16,
              maxRadius: 150,
              alpha: 0.78,
              color: m.toColor,
              lineWidth: 3.5,
            });
          }
          sfx.playBurst();
          morphJobRef.current = null;
        }
      }

      // Step & draw Doctor Strange Gesture Physics & Gravity Sandbox at 60 FPS
      if (physicsEnabledRef.current) {
        const dt = Math.min(0.033, Math.max(0.008, (now - lastPhysicsFrameRef.current) / 1000));
        lastPhysicsFrameRef.current = now;

        const physRes = stepPhysics({
          bodies: physicsBodiesRef.current,
          hands: frameHandForces,
          blackHole: blackHoleRef.current,
          grabbedId: physicsGrabbedIdRef.current,
          gravityMode: gravityModeRef.current,
          width,
          height,
          dt,
          particles: particlesRef.current,
          shockwaves: shockwavesRef.current,
          enableParticles: settingsRef.current.enableParticles,
          onBounce: () => {
            if (now - lastBounceSfxRef.current > 120) {
              lastBounceSfxRef.current = now;
              sfx.playReactionPop();
            }
          },
          onSupernova: () => {
            sfx.playClearBoom();
            emitEvent('WOW_BURST', 'SUPERNOVA EXPLOSION!');
          },
        });
        physicsGrabbedIdRef.current = physRes.grabbedId;
        drawPhysicsScene(
          fxCtx,
          physicsBodiesRef.current,
          frameHandForces,
          blackHoleRef.current,
          physicsGrabbedIdRef.current,
        );
      }

      // Render persistent glowing neon texts written by voice or manual input
      if (floatingTextsRef.current.length > 0) {
        drawFloatingTexts(fxCtx, floatingTextsRef.current, width, height, now);
      }

      // Draw floating AR object scanner callouts (e.g., PEN, PHONE, BOTTLE)
      objectLabelsRef.current = objectLabelsRef.current.filter((l) => l.expiresAt > now);
      if (objectLabelsRef.current.length > 0) {
        drawObjectLabels(fxCtx, objectLabelsRef.current, width, height, now);
      }

      // Draw OpenAI "Sky" inspired audio-reactive liquid voice orb when Live is active
      if ((liveStateRef.current === 'live' || liveStateRef.current === 'connecting') && s.orbMode !== 'off') {
        const orbR = s.orbMode === 'corner' ? 30 : 48;
        const orbX = s.orbMode === 'corner' ? width - 64 : width * 0.5;
        const orbY = s.orbMode === 'corner' ? height - 118 : height - 142;
        drawSkyVoiceOrb(fxCtx, {
          x: orbX,
          y: orbY,
          baseRadius: orbR,
          mode:
            liveStateRef.current === 'connecting'
              ? 'connecting'
              : aiSpeakingRef.current
                ? 'speaking'
                : 'listening',
          micLevel: micLevelRef.current,
          aiLevel: aiLevelRef.current,
          nowMs: now,
        });
      }

      // Render creative live kinetic voice subtitles synced to Aoede's speech
      if (liveCaptionRef.current && s.captionStyle !== 'off') {
        drawKineticCaption(
          fxCtx,
          liveCaptionRef.current,
          s.captionStyle,
          width,
          height,
          getActiveBrushPreset().color,
          now,
        );
      }

      updateAndDrawShockwaves(fxCtx, shockwavesRef.current);
      updateAndDrawParticles(fxCtx, particlesRef.current);

      if (lastEventRef.current && Date.now() - lastEventRef.current.timestamp > 2400) {
        lastEventRef.current = null;
      }

      if (now - hudSyncAtRef.current > 100) {
        const fpsElapsed = now - fpsWindowStartRef.current;
        const fps =
          fpsElapsed > 500
            ? Math.round((frameCountRef.current * 1000) / fpsElapsed)
            : hud.fps;
        if (fpsElapsed > 500) {
          frameCountRef.current = 0;
          fpsWindowStartRef.current = now;
        }
        hudSyncAtRef.current = now;

        setHud((prev) => ({
          ...prev,
          fps: fps || prev.fps,
          gesture,
          palmProgress,
          secondHandActive,
          brushSize: brushSizeRef.current,
          brushIndex: brushIndexRef.current,
          eye: eyeStateRef.current,
          lastEvent: lastEventRef.current,
          strokeCount: strokesRef.current.length,
          handsDetected,
          faceDetected,
        }));
      }

      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);

    return () => {
      window.removeEventListener('resize', handleResize);
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    cameraActive,
    cycleBrush,
    emitEvent,
    notifyLiveEvent,
    redrawPersistentLayer,
    syncCanvasSizes,
    triggerClear,
    triggerReaction,
  ]);

  useEffect(() => {
    return () => stopSession();
  }, [stopSession]);

  const activeBrush = customColor
    ? { id: 'custom', name: customColor, color: customColor, glow: customColor, style: 'neon' as const }
    : BRUSH_PRESETS[hud.brushIndex];
  const latestAiTranscript = [...transcripts].reverse().find((t) => t.role === 'ai');

  return (
    <div className="studio">
      <video
        ref={videoRef}
        className={`stage-video ${settings.mirrorCamera ? 'mirrored' : ''}`}
        playsInline
        muted
      />
      <canvas ref={drawCanvasRef} className="stage-canvas" />
      <canvas ref={fxCanvasRef} className="stage-canvas" />
      <div className="stage-vignette" />
      <div className="stage-frame-corners" />

      {/* Top HUD */}
      <div className="hud-top">
        <div className="glass-pill brand-cluster">
          <div className="brand-mark">
            <span
              className="brand-dot"
              style={{
                background: liveState === 'live' ? '#ff4d6d' : activeBrush.color,
                boxShadow: `0 0 14px ${liveState === 'live' ? '#ff4d6d' : activeBrush.color}`,
              }}
            />
            <span>AIR MAGIC AI</span>
          </div>
          <div className="hud-divider" />
          <div className="status-pills">
            <span className={`pill ${cameraActive ? 'active' : ''}`}>
              {hud.backendMode ?? 'LOCAL'} · {hud.fps || 0}
            </span>
            <span className={`pill ${hud.handsDetected > 0 ? 'active' : ''}`}>
              <Hand size={11} /> {hud.gesture}
            </span>
            <span className={`pill ${hud.faceDetected ? 'gold' : ''}`}>
              <Eye size={11} /> {hud.eye.gaze}
            </span>
            {liveState === 'live' && (
              <span className="pill live-on">
                {aiSpeaking ? (
                  <span className="wave-bars">
                    <span />
                    <span />
                    <span />
                  </span>
                ) : (
                  <Radio size={11} />
                )}
                {aiSpeaking ? 'SPEAKING' : 'LIVE'}
                <span className="pill-mic-track">
                  <span
                    className="pill-mic-fill"
                    style={{ width: `${Math.round(micLevel * 100)}%` }}
                  />
                </span>
              </span>
            )}
          </div>
        </div>

        <div className="glass-pill">
          <button
            className="icon-btn round"
            onClick={handleUndo}
            disabled={hud.strokeCount === 0}
            title="Undo"
          >
            <RotateCcw size={14} />
          </button>
          <button
            className="icon-btn round danger"
            onClick={() => triggerClear()}
            disabled={hud.strokeCount === 0}
            title="Clear canvas"
          >
            <Trash2 size={14} />
          </button>
          <button
            className="icon-btn round"
            onClick={handleSavePng}
            disabled={!cameraActive}
            title="Save PNG snapshot"
          >
            <Download size={14} />
          </button>

          {cameraActive && (
            <div className="popover-anchor">
              <button
                className={`icon-btn round ${showGuide ? 'active' : ''}`}
                onClick={() => setShowGuide((v) => !v)}
                title="Gestures & Voice Commands"
              >
                <HelpCircle size={15} />
              </button>
              {showGuide && (
                <div className="guide-popover">
                  <div className="guide-title">Gestures, Eyes & Voice</div>
                  <div className="guide-list">
                    <div className="guide-item"><span>☝ Index Up</span><span>DRAW</span></div>
                    <div className="guide-item"><span>🤏 Pinch</span><span>LIFT / GRAB</span></div>
                    <div className="guide-item"><span>✌ Peace</span><span>NEXT COLOR</span></div>
                    <div className="guide-item"><span>🖐 Palm</span><span>CLEAR / PUSH</span></div>
                    <div className="guide-item"><span>✊ Fist</span><span>MAGNET PULL</span></div>
                    <div className="guide-item"><span>🙌 2 Hands</span><span>SIZE / VORTEX</span></div>
                    <div className="guide-item"><span>😉 Wink</span><span>COLOR + FX</span></div>
                    <div className="guide-item"><span>😄 Smile / 😮</span><span>PARTICLES</span></div>
                    <div className="guide-item"><span>🎤 Voice</span><span>DRAW / MORPH</span></div>
                    <div className="guide-item"><span>📦 Object</span><span>AR LABEL</span></div>
                  </div>
                  <div className="meter-row">
                    <div className="meter-label">
                      <span>SMILE</span>
                      <span>{Math.round(hud.eye.smile * 100)}%</span>
                    </div>
                    <div className="meter-track">
                      <div className="meter-fill" style={{ width: `${Math.round(hud.eye.smile * 100)}%` }} />
                    </div>
                  </div>
                  <div className="meter-row">
                    <div className="meter-label">
                      <span>BLINK L/R</span>
                      <span>
                        {Math.round(hud.eye.leftBlink * 100)}/{Math.round(hud.eye.rightBlink * 100)}
                      </span>
                    </div>
                    <div className="meter-track">
                      <div
                        className="meter-fill"
                        style={{
                          width: `${Math.round(Math.max(hud.eye.leftBlink, hud.eye.rightBlink) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          <button
            className={`icon-btn accent ${liveState === 'live' ? 'active' : ''}`}
            onClick={() => setShowAiDrawer(true)}
            title="Gemini Live AI Studio"
          >
            <Sparkles size={13} /> {aiStatus.configured ? 'Live AI' : 'Setup AI'}
          </button>
        </div>
      </div>

      {/* Transient Gesture / Eye Event Toast */}
      {hud.lastEvent && <div className="event-toast">{hud.lastEvent.label}</div>}

      {/* Left Sculpted Brush Palette Capsule */}
      {cameraActive && (
        <div className="hud-left">
          <div className="dock-card">
            <div className="swatch-grid">
              {BRUSH_PRESETS.map((preset, idx) => (
                <button
                  key={preset.id}
                  className={`swatch ${!customColor && hud.brushIndex === idx ? 'selected' : ''}`}
                  title={preset.name}
                  style={{
                    background:
                      preset.style === 'prism'
                        ? 'conic-gradient(#38f8ff, #a87dff, #ff52c2, #ffcf48, #4cff9f, #38f8ff)'
                        : preset.color,
                    boxShadow:
                      !customColor && hud.brushIndex === idx ? `0 0 14px ${preset.glow}` : 'none',
                  }}
                  onClick={() => {
                    customColorRef.current = null;
                    setCustomColor(null);
                    brushIndexRef.current = idx;
                    sfx.playColorSwitch();
                    setHud((prev) => ({ ...prev, brushIndex: idx }));
                  }}
                />
              ))}
            </div>
            <div className="dock-sep" />
            <label className="custom-color-wrap" title="Pick ANY custom color">
              <input
                type="color"
                className="custom-color-input"
                value={customColor ?? activeBrush.color}
                onChange={(e) => {
                  const hex = e.target.value;
                  customColorRef.current = hex;
                  setCustomColor(hex);
                }}
              />
              <span>{customColor ? customColor.toUpperCase() : 'HEX'}</span>
            </label>
            <div className="dock-sep" />
            <div className="size-badge">{hud.brushSize}px</div>
            <input
              type="range"
              className="size-slider"
              min={3}
              max={26}
              value={hud.brushSize}
              onChange={(e) => {
                const v = Number(e.target.value);
                brushSizeRef.current = v;
                setHud((prev) => ({ ...prev, brushSize: v }));
              }}
            />
          </div>
        </div>
      )}

      {/* Bottom Floating Studio Dock */}
      {cameraActive && (
        <div className="hud-bottom">
          {liveState === 'live' && settings.captionStyle === 'off' && latestAiTranscript && (
            <div className="live-caption-bar">
              {aiSpeaking ? (
                <span className="wave-bars" style={{ color: '#38f8ff' }}>
                  <span />
                  <span />
                  <span />
                </span>
              ) : (
                <span className="live-dot live" />
              )}
              <span>{latestAiTranscript.text}</span>
            </div>
          )}

          {reaction && liveState !== 'live' && (
            <div className="reaction-card">
              {reaction.snapshotDataUrl && (
                <img src={reaction.snapshotDataUrl} alt="Doodle preview" className="reaction-thumb" />
              )}
              <div className="reaction-body">
                <div className="reaction-meta">
                  <span>{reaction.badge}</span>
                  <span className="reaction-shape">• {reaction.shapeGuess}</span>
                </div>
                <div className="reaction-text">{reaction.text}</div>
              </div>
              <button className="icon-btn round" onClick={() => setReaction(null)} title="Dismiss">
                <X size={14} />
              </button>
            </div>
          )}

          {showTextBar && (
            <form
              className="neon-text-bar"
              onSubmit={(e) => {
                e.preventDefault();
                if (!manualText.trim()) return;
                addFloatingText({ text: manualText.trim(), style: 'neon', size: 'large' });
                setManualText('');
                setShowTextBar(false);
              }}
            >
              <input
                autoFocus
                className="drawer-input"
                placeholder="Type glowing neon text & press Enter..."
                value={manualText}
                onChange={(e) => setManualText(e.target.value)}
              />
              <button type="submit" className="icon-btn active">Write</button>
              <button type="button" className="icon-btn round" onClick={() => setShowTextBar(false)}>
                <X size={13} />
              </button>
            </form>
          )}

          {physicsEnabled && (
            <div className="sub-dock">
              <button
                className={`toggle-chip ${gravityMode === 'earth' ? 'on' : ''}`}
                onClick={() => setGravityPreset('earth')}
              >
                Earth G
              </button>
              <button
                className={`toggle-chip ${gravityMode === 'zero' ? 'on' : ''}`}
                onClick={() => setGravityPreset('zero')}
              >
                Zero-G
              </button>
              <button
                className={`toggle-chip ${gravityMode === 'anti' ? 'on' : ''}`}
                onClick={() => setGravityPreset('anti')}
              >
                Anti-G
              </button>
              <div className="hud-divider" />
              <button
                className="icon-btn active"
                onClick={() => dropPhysicsShapes('random', 3)}
                title="Drop 3 glowing physics shapes"
              >
                <PlusCircle size={13} /> Drop 3
              </button>
              <button
                className="icon-btn danger"
                onClick={handlePhysicsSupernova}
                title="Trigger supernova blast"
              >
                <Zap size={13} /> Boom
              </button>
            </div>
          )}

          {/* Clean Primary Action Bar */}
          <div className="primary-dock">
            <button
              className={`icon-btn live-cta ${liveState === 'live' ? 'is-live' : ''}`}
              onClick={handleToggleLive}
              title="Start/Stop Gemini Live voice & video duplex"
            >
              {liveState === 'live' && aiSpeaking ? (
                <span className="wave-bars">
                  <span />
                  <span />
                  <span />
                </span>
              ) : (
                <Radio size={13} />
              )}
              <span className="btn-label">{liveState === 'live' ? 'Stop Live' : 'Go Live'}</span>
            </button>

            <div className="hud-divider" />

            <button
              className={`icon-btn ${physicsEnabled ? 'active' : ''}`}
              onClick={() => togglePhysicsMode()}
              title="Doctor Strange Physics & Gravity Sandbox"
            >
              <Orbit size={14} /> <span className="btn-label">Physics</span>
            </button>
            <div className="popover-anchor">
              <button
                className={`icon-btn ${activeFilters.length > 0 || showFilterMenu ? 'active' : ''}`}
                onClick={() => {
                  setShowFilterMenu((v) => !v);
                  setShowViewMenu(false);
                }}
                title="Face-locked AR Filters & Accessories"
              >
                <Crown size={14} />{' '}
                <span className="btn-label">
                  AR{activeFilters.length > 0 ? ` (${activeFilters.length})` : ''}
                </span>
              </button>
              {showFilterMenu && (
                <div className="filter-popover">
                  <div className="guide-title">Face-Locked AR Filters</div>
                  <div className="filter-grid">
                    {FACE_FILTER_OPTIONS.map((opt) => {
                      const on = activeFilters.some((f) => f.id === opt.id);
                      return (
                        <button
                          key={opt.id}
                          className={`filter-tile ${on ? 'on' : ''}`}
                          onClick={() => toggleFaceFilter(opt.id)}
                        >
                          <span className="filter-emoji">{opt.emoji}</span>
                          <span>{opt.name}</span>
                        </button>
                      );
                    })}
                  </div>
                  {activeFilters.length > 0 && (
                    <button
                      className="menu-row"
                      style={{ marginTop: 6, justifyContent: 'center', color: '#ff8ea3' }}
                      onClick={() => setFaceFilter('all_off')}
                    >
                      Remove All Filters
                    </button>
                  )}
                </div>
              )}
            </div>
            <button
              className="icon-btn"
              onClick={handleQuickMorph}
              title="Morph current shape into next neon shape"
            >
              <Shuffle size={13} /> <span className="btn-label">Morph</span>
            </button>
            <button
              className="icon-btn"
              onClick={() => void handleScanObject()}
              disabled={scanning}
              title="Scan object with AR label"
            >
              {scanning ? <Loader2 size={13} className="spin" /> : <ScanEye size={14} />}{' '}
              <span className="btn-label">Scan</span>
            </button>
            <button
              className={`icon-btn ${showTextBar ? 'active' : ''}`}
              onClick={() => setShowTextBar((v) => !v)}
              title="Write glowing neon text"
            >
              <Type size={14} /> <span className="btn-label">Text</span>
            </button>
            <button
              className="icon-btn"
              onClick={() => void triggerReaction()}
              disabled={hud.strokeCount === 0 || reacting}
              title="Get AI reaction on current canvas"
            >
              {reacting ? <Loader2 size={13} className="spin" /> : <Wand2 size={13} />}{' '}
              <span className="btn-label">React</span>
            </button>

            <div className="hud-divider" />

            <div className="popover-anchor">
              <button
                className={`icon-btn round ${showViewMenu ? 'active' : ''}`}
                onClick={() => setShowViewMenu((v) => !v)}
                title="View & audio toggles"
              >
                <SlidersHorizontal size={14} />
              </button>
              {showViewMenu && (
                <div className="view-popover">
                  <button
                    className={`menu-row ${settings.showSkeleton ? 'on' : ''}`}
                    onClick={() => setSettings((s) => ({ ...s, showSkeleton: !s.showSkeleton }))}
                  >
                    <span className="menu-row-left"><Hand size={13} /> Hand Skeleton</span>
                    <span className="menu-state">{settings.showSkeleton ? 'ON' : 'OFF'}</span>
                  </button>
                  <button
                    className={`menu-row ${settings.showGazeReticle ? 'on' : ''}`}
                    onClick={() => setSettings((s) => ({ ...s, showGazeReticle: !s.showGazeReticle }))}
                  >
                    <span className="menu-row-left"><Eye size={13} /> Gaze Reticle</span>
                    <span className="menu-state">{settings.showGazeReticle ? 'ON' : 'OFF'}</span>
                  </button>
                  <button
                    className={`menu-row ${settings.enableSfx ? 'on' : ''}`}
                    onClick={() => setSettings((s) => ({ ...s, enableSfx: !s.enableSfx }))}
                  >
                    <span className="menu-row-left">
                      {settings.enableSfx ? <Volume2 size={13} /> : <VolumeX size={13} />} Sound FX
                    </span>
                    <span className="menu-state">{settings.enableSfx ? 'ON' : 'OFF'}</span>
                  </button>
                  <button
                    className={`menu-row ${settings.enableVoice ? 'on' : ''}`}
                    onClick={() => setSettings((s) => ({ ...s, enableVoice: !s.enableVoice }))}
                  >
                    <span className="menu-row-left">
                      {settings.enableVoice ? <Mic size={13} /> : <MicOff size={13} />} Snapshot TTS
                    </span>
                    <span className="menu-state">{settings.enableVoice ? 'ON' : 'OFF'}</span>
                  </button>
                  <button
                    className={`menu-row ${settings.mirrorCamera ? 'on' : ''}`}
                    onClick={() => setSettings((s) => ({ ...s, mirrorCamera: !s.mirrorCamera }))}
                  >
                    <span className="menu-row-left"><FlipHorizontal size={13} /> Mirror Cam</span>
                    <span className="menu-state">{settings.mirrorCamera ? 'ON' : 'OFF'}</span>
                  </button>
                  <button
                    className={`menu-row ${settings.captionStyle !== 'off' ? 'on' : ''}`}
                    onClick={() => {
                      const order: CaptionStyleMode[] = ['kinetic', 'subtitle', 'typewriter', 'off'];
                      setSettings((s) => ({
                        ...s,
                        captionStyle: order[(order.indexOf(s.captionStyle) + 1) % order.length],
                      }));
                    }}
                  >
                    <span className="menu-row-left"><Type size={13} /> Live Captions</span>
                    <span className="menu-state">{settings.captionStyle.toUpperCase()}</span>
                  </button>
                  <button
                    className={`menu-row ${settings.orbMode !== 'off' ? 'on' : ''}`}
                    onClick={() => {
                      const order: VoiceOrbMode[] = ['stage', 'corner', 'off'];
                      setSettings((s) => ({
                        ...s,
                        orbMode: order[(order.indexOf(s.orbMode) + 1) % order.length],
                      }));
                    }}
                  >
                    <span className="menu-row-left"><Sparkles size={13} /> Sky Voice Orb</span>
                    <span className="menu-state">{settings.orbMode.toUpperCase()}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Cinematic Launch Screen */}
      {!cameraActive && (
        <div className="overlay-center">
          <div className="launch-card">
            <div className="launch-badge">
              <Sparkles size={12} /> 60 FPS VISION · GEMINI LIVE STUDIO
            </div>
            <h1 className="launch-title">
              Draw in the Air.
              <br />
              <span className="title-gradient">Command With AI.</span>
            </h1>
            <p className="launch-sub">
              Hand-tracked neon canvas, real-time shape morphing, Doctor Strange gravity physics,
              AR object scanning, and soft female Gemini Live voice in one clean studio.
            </p>
            <div className="launch-features">
              <div className="feature-box">
                <strong>✨ Air & Morph</strong>
                <span>12 neon colors, custom hex, 21 voice shapes & smooth morphing.</span>
              </div>
              <div className="feature-box">
                <strong>🌀 Physics FX</strong>
                <span>Grab & fling, palm force push, fist pull & 2-hand black hole.</span>
              </div>
              <div className="feature-box">
                <strong>🎙 Live Vision</strong>
                <span>Soft Aoede voice, AR object labels & typewriter neon text.</span>
              </div>
            </div>
            <button
              className="start-btn"
              onClick={() => void startSession()}
              disabled={hud.modelStatus === 'loading'}
            >
              {hud.modelStatus === 'loading' ? (
                <>
                  <Loader2 size={18} className="spin" /> Loading MediaPipe Models...
                </>
              ) : (
                <>
                  <Camera size={18} /> Start Live Camera
                </>
              )}
            </button>
            {hud.errorMessage && <div className="error-box">{hud.errorMessage}</div>}
          </div>
        </div>
      )}

      {/* Gemini Live AI Studio Slide-over Drawer */}
      <LiveAiDrawer
        open={showAiDrawer}
        onClose={() => setShowAiDrawer(false)}
        status={aiStatus}
        liveState={liveState}
        liveDetail={liveDetail}
        aiSpeaking={aiSpeaking}
        micMuted={micMuted}
        micLevel={micLevel}
        selectedMicId={selectedMicId}
        onSelectMic={setSelectedMicId}
        transcripts={transcripts}
        onSaveConfig={handleSaveAiConfig}
        onClearKey={handleClearAiKey}
        onClearFallback={handleClearFallback}
        onToggleLive={handleToggleLive}
        onToggleMicMute={handleToggleMicMute}
      />
    </div>
  );
}
