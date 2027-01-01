import type { EyeState, ReactionMessage, Stroke } from '../types';
import type { AiPersonaId } from './personas';

/**
 * Clean AI provider contract supporting both Phase 2 local heuristics
 * and Phase 3 Gemini multimodal vision snapshots via local secure relay (/api/react).
 */
export interface AIReactionProvider {
  name: string;
  reactToCanvas(input: {
    strokes: Stroke[];
    eye: EyeState;
    snapshotDataUrl?: string;
    compositedDataUrl?: string;
    persona?: AiPersonaId;
    visionModel?: string;
  }): Promise<ReactionMessage>;
}

export function classifySketchShape(strokes: Stroke[]): { shape: string; score: number } {
  if (strokes.length === 0) return { shape: 'Blank Canvas', score: 0 };

  let totalPoints = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let pathLength = 0;
  let sharpTurns = 0;

  for (const stroke of strokes) {
    const pts = stroke.points;
    totalPoints += pts.length;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
      if (i > 0) {
        pathLength += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y);
      }
      if (i >= 2) {
        const ax = pts[i - 1].x - pts[i - 2].x;
        const ay = pts[i - 1].y - pts[i - 2].y;
        const bx = p.x - pts[i - 1].x;
        const by = p.y - pts[i - 1].y;
        const mag = Math.hypot(ax, ay) * Math.hypot(bx, by);
        if (mag > 12) {
          const cos = Math.max(-1, Math.min(1, (ax * bx + ay * by) / mag));
          if (Math.acos(cos) > 1.05) sharpTurns++;
        }
      }
    }
  }

  const width = Math.max(1, maxX - minX);
  const height = Math.max(1, maxY - minY);
  const aspect = width / height;

  if (strokes.length >= 4 && totalPoints > 90) {
    return { shape: 'Multi-Stroke Masterpiece', score: 0.92 };
  }

  if (strokes.length === 1 && strokes[0].points.length > 18) {
    const pts = strokes[0].points;
    const start = pts[0];
    const end = pts[pts.length - 1];
    const closeGap = Math.hypot(end.x - start.x, end.y - start.y);
    const diag = Math.hypot(width, height);
    if (closeGap < diag * 0.34 && aspect > 0.55 && aspect < 1.8) {
      return { shape: 'Portal / Circle', score: 0.88 };
    }
  }

  if (sharpTurns >= 5) {
    return { shape: 'Lightning / Zigzag', score: 0.84 };
  }

  if (aspect > 2.6 || aspect < 0.38) {
    return { shape: 'Energy Slash / Line', score: 0.8 };
  }

  if (pathLength < 90) {
    return { shape: 'Spark / Dot', score: 0.72 };
  }

  return { shape: 'Abstract Doodle', score: 0.76 };
}

const REACTION_BANK: Record<string, string[]> = {
  'Portal / Circle': [
    'Oho! Doctor Strange portal khul gaya kya? Ek aur stroke daalo!',
    'Clean circle bro! Aisa lag raha hai hawa me neon ring bana di.',
    'Nice loop! Live AI button se Gemini connect karke real guess suno!',
  ],
  'Lightning / Zigzag': [
    'Full voltage energy! Yeh lightning strike lag rahi hai!',
    'Sharp zigzag strokes! Haath bilkul steady chal raha hai.',
    'Boss level energy wave draw ki hai tune!',
  ],
  'Energy Slash / Line': [
    'Crisp Jedi slash! Smooth 60 FPS line aa rahi hai.',
    'Ekdam seedha laser beam! Ab ek circle ya star try karo.',
    'Clean stroke! Speed + One Euro Filter mast kaam kar raha hai.',
  ],
  'Multi-Stroke Masterpiece': [
    'Arey waah! Full artwork ban gaya hawa me! Save PNG karke rakho!',
    'Maza aa gaya dekh ke! Gemini Live connect karo — exact artwork pe react karunga.',
    'Next-level air sketching! Palm hold karo clear karne ke liye ya aur add karo.',
  ],
  'Spark / Dot': [
    'Chhota sa spark! Index finger upar karke lamba stroke draw karo.',
  ],
  'Abstract Doodle': [
    'Interesting vibe! Yeh modern art hai ya koi secret symbol?',
    'Smooth strokes bro! Wink maar ke color change karo aur glow badhao.',
    'Mast drawing! Apna doosra haath utha ke brush size bhi control kar sakte ho!',
  ],
};

function pickRandom<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

export const localHeuristicAI: AIReactionProvider = {
  name: 'Local Smart Engine',
  async reactToCanvas({ strokes, eye, snapshotDataUrl }) {
    const { shape } = classifySketchShape(strokes);
    const lines = REACTION_BANK[shape] ?? REACTION_BANK['Abstract Doodle'];
    let text = pickRandom(lines);

    if (eye.smile > 0.52) {
      text += ' Aur teri smile bhi full confident lag rahi hai! 😄';
    } else if (eye.gaze !== 'CENTER') {
      text += ` (Eyes ${eye.gaze.toLowerCase()} dekh rahi hain!)`;
    }

    return {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text,
      badge: 'LOCAL PREVIEW',
      shapeGuess: shape,
      timestamp: Date.now(),
      snapshotDataUrl,
    };
  },
};

export interface GeminiSnapshotResult extends ReactionMessage {
  suggestedPresetId?: string;
  modelUsed?: string;
  fallbackUsed?: boolean;
}

export async function requestGeminiSnapshotReaction(input: {
  strokes: Stroke[];
  eye: EyeState;
  snapshotDataUrl?: string;
  compositedDataUrl?: string;
  persona: AiPersonaId;
  visionModel?: string;
}): Promise<GeminiSnapshotResult> {
  const { shape } = classifySketchShape(input.strokes);
  const strokesSummary = `${input.strokes.length} strokes, geometric hint: ${shape}`;
  const eyeSummary = `gaze=${input.eye.gaze}, smile=${Math.round(
    input.eye.smile * 100,
  )}%, browRaise=${Math.round(input.eye.browRaise * 100)}%, jawOpen=${Math.round(
    input.eye.jawOpen * 100,
  )}%`;

  const res = await fetch('/api/react', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      imageDataUrl: input.compositedDataUrl || input.snapshotDataUrl,
      strokesSummary,
      eyeSummary,
      persona: input.persona,
      model: input.visionModel,
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const local = await localHeuristicAI.reactToCanvas(input);
    return {
      ...local,
      badge: err.error === 'API_KEY_MISSING' ? 'LOCAL PREVIEW (ADD KEY)' : 'LOCAL FALLBACK',
      fallbackUsed: true,
    };
  }

  const data = (await res.json()) as {
    shapeGuess: string;
    comment: string;
    vibeEmoji?: string;
    suggestedPresetId?: string;
    modelUsed?: string;
  };

  const isFallback = Boolean(data.modelUsed?.startsWith('fallback:'));
  const cleanModel = data.modelUsed?.replace(/^(models\/|fallback:)/, '') ?? 'FLASH';

  return {
    id: `gem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    text: `${data.vibeEmoji ? `${data.vibeEmoji} ` : ''}${data.comment}`,
    badge: isFallback ? `FAILOVER · ${cleanModel}` : `GEMINI · ${cleanModel}`,
    shapeGuess: data.shapeGuess || shape,
    timestamp: Date.now(),
    snapshotDataUrl: input.snapshotDataUrl,
    suggestedPresetId: data.suggestedPresetId,
    modelUsed: data.modelUsed,
    fallbackUsed: isFallback,
  };
}

export function speakReaction(text: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    const clean = text.replace(/[\u{1F300}-\u{1FAFF}]/gu, '').trim();
    if (!clean) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(clean);
    const voices = window.speechSynthesis.getVoices();
    const preferredFemaleNames = /neerja|swara|heera|kalpana|ananya|zira|aria|samantha|victoria|google.*hindi|female/i;
    const femaleIndia =
      voices.find((v) => /hi-in|en-in/i.test(v.lang) && preferredFemaleNames.test(v.name)) ??
      voices.find((v) => preferredFemaleNames.test(v.name)) ??
      voices.find((v) => v.lang.toLowerCase().startsWith('hi-in')) ??
      voices.find((v) => v.lang.toLowerCase().startsWith('en-in')) ??
      voices.find((v) => v.lang.toLowerCase().startsWith('en'));
    if (femaleIndia) {
      utter.voice = femaleIndia;
    }
    utter.rate = 0.96;
    utter.pitch = 1.04;
    utter.volume = 0.88;
    window.speechSynthesis.speak(utter);
  } catch {
    // ignore
  }
}
