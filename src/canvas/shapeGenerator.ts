import { BRUSH_PRESETS, type BrushPreset, type Stroke, type StrokePoint } from '../types';

export interface DrawShapeArgs {
  shape: string;
  label?: string;
  color?: string;
  size?: 'small' | 'medium' | 'large';
  x?: number; // 0.1..0.9
  y?: number; // 0.1..0.9
  points?: Array<{ x: number; y: number }>;
  strokes?: Array<Array<{ x: number; y: number }>>;
}

export function resolveColorPreset(colorHint?: string): BrushPreset {
  if (!colorHint) return BRUSH_PRESETS[0];
  const raw = colorHint.trim();
  const lower = raw.toLowerCase();

  // Direct hex color support (e.g. "#ff6600")
  if (/^#[0-9a-f]{6}$/i.test(raw)) {
    return { id: 'custom', name: raw, color: raw, glow: raw, style: 'neon' };
  }

  const byId = BRUSH_PRESETS.find((p) => p.id === lower);
  if (byId) return byId;

  const map: Array<[string[], string]> = [
    [['red', 'laal', 'crimson', 'blood', 'ruby', 'heart', 'dil'], 'red'],
    [['pink', 'magenta', 'gulabi', 'rose'], 'magenta'],
    [['orange', 'narangi', 'ember', 'peach', 'fire', 'flame'], 'orange'],
    [['gold', 'yellow', 'peela', 'sun', 'amber'], 'gold'],
    [['lime', 'acid', 'chartreuse'], 'lime'],
    [['green', 'hara', 'emerald', 'bio'], 'emerald'],
    [['teal', 'mint', 'aqua', 'turquoise'], 'teal'],
    [['blue', 'neela', 'ice', 'sky', 'cobalt'], 'blue'],
    [['purple', 'violet', 'baingani', 'lavender', 'indigo'], 'violet'],
    [['white', 'safed', 'silver', 'starlight', 'ice white'], 'white'],
    [['rainbow', 'prism', 'multicolor', 'rgb', 'satrangi'], 'prism'],
    [['cyan', 'neon', 'electric'], 'cyan'],
  ];

  for (const [keywords, targetId] of map) {
    if (keywords.some((k) => lower.includes(k))) {
      return BRUSH_PRESETS.find((p) => p.id === targetId) ?? BRUSH_PRESETS[0];
    }
  }
  return BRUSH_PRESETS[0];
}

function makePreset(colorHint?: string): BrushPreset {
  return resolveColorPreset(colorHint);
}

function toStroke(
  pts: Array<{ x: number; y: number }>,
  preset: BrushPreset,
  brushSize: number,
  hueOffset = 0,
): Stroke {
  const points: StrokePoint[] = pts.map((p, idx) => ({
    x: p.x,
    y: p.y,
    pressure: 1,
    hue: (hueOffset + idx * 4.5) % 360,
  }));
  return {
    id: `ai-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    points,
    color: preset.color,
    glow: preset.glow,
    style: preset.style,
    size: brushSize,
  };
}

function polygon(cx: number, cy: number, r: number, sides: number, rotation = -Math.PI / 2): Array<{ x: number; y: number }> {
  const pts: Array<{ x: number; y: number }> = [];
  const stepsPerSide = 8;
  for (let i = 0; i < sides; i++) {
    const a0 = rotation + (i * Math.PI * 2) / sides;
    const a1 = rotation + ((i + 1) * Math.PI * 2) / sides;
    const x0 = cx + Math.cos(a0) * r;
    const y0 = cy + Math.sin(a0) * r;
    const x1 = cx + Math.cos(a1) * r;
    const y1 = cy + Math.sin(a1) * r;
    for (let s = 0; s < stepsPerSide; s++) {
      const t = s / stepsPerSide;
      pts.push({ x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t });
    }
  }
  pts.push({ ...pts[0] });
  return pts;
}

function circlePts(cx: number, cy: number, rx: number, ry = rx, count = 64, startAngle = 0, arc = Math.PI * 2): Array<{ x: number; y: number }> {
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i <= count; i++) {
    const a = startAngle + (i / count) * arc;
    pts.push({ x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry });
  }
  return pts;
}

function linePts(x0: number, y0: number, x1: number, y1: number, steps = 10): Array<{ x: number; y: number }> {
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    pts.push({ x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t });
  }
  return pts;
}

/**
 * Generates smooth glowing vector Stroke[] for voice-commanded shapes
 * (presets + custom AI-supplied normalized polyline coordinates).
 */
export function generateShapeStrokes(
  args: DrawShapeArgs,
  width: number,
  height: number,
  fallbackColorPreset?: BrushPreset,
): { strokes: Stroke[]; preset: BrushPreset; displayLabel: string } {
  const shapeKey = String(args.shape || 'circle').toLowerCase().trim();
  const preset = args.color ? makePreset(args.color) : fallbackColorPreset ?? makePreset(shapeKey);

  const cx = Math.max(0.14, Math.min(0.86, typeof args.x === 'number' ? args.x : 0.5)) * width;
  const cy = Math.max(0.16, Math.min(0.82, typeof args.y === 'number' ? args.y : 0.46)) * height;
  const baseMin = Math.min(width, height);
  const sizeScale = args.size === 'small' ? 0.14 : args.size === 'large' ? 0.28 : 0.21;
  const r = baseMin * sizeScale;
  const brushSize = args.size === 'small' ? 6 : args.size === 'large' ? 10 : 8;

  // Custom AI-generated multi-stroke or single-stroke polyline (0..1 coords)
  if (Array.isArray(args.strokes) && args.strokes.length > 0) {
    const mapped = args.strokes
      .filter((s) => Array.isArray(s) && s.length >= 2)
      .map((s, idx) =>
        toStroke(
          s.map((p) => ({
            x: Math.max(0.05, Math.min(0.95, Number(p.x))) * width,
            y: Math.max(0.06, Math.min(0.94, Number(p.y))) * height,
          })),
          preset,
          brushSize,
          idx * 45,
        ),
      );
    if (mapped.length > 0) {
      return { strokes: mapped, preset, displayLabel: args.label || args.shape };
    }
  }

  if (Array.isArray(args.points) && args.points.length >= 3) {
    const mapped = args.points.map((p) => ({
      x: Math.max(0.05, Math.min(0.95, Number(p.x))) * width,
      y: Math.max(0.06, Math.min(0.94, Number(p.y))) * height,
    }));
    return {
      strokes: [toStroke(mapped, preset, brushSize)],
      preset,
      displayLabel: args.label || args.shape,
    };
  }

  const rawStrokes: Array<Array<{ x: number; y: number }>> = [];

  if (shapeKey.includes('heart') || shapeKey.includes('dil')) {
    const pts: Array<{ x: number; y: number }> = [];
    const n = 72;
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * Math.PI * 2;
      const hx = 16 * Math.pow(Math.sin(t), 3);
      const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
      pts.push({ x: cx + (hx / 16) * r, y: cy + (hy / 16) * r });
    }
    rawStrokes.push(pts);
  } else if (shapeKey.includes('star') || shapeKey.includes('tara')) {
    const pts: Array<{ x: number; y: number }> = [];
    const spikes = 5;
    const outer = r;
    const inner = r * 0.43;
    const verts: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < spikes * 2; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / spikes;
      const rad = i % 2 === 0 ? outer : inner;
      verts.push({ x: cx + Math.cos(a) * rad, y: cy + Math.sin(a) * rad });
    }
    verts.push(verts[0]);
    for (let i = 0; i < verts.length - 1; i++) {
      pts.push(...linePts(verts[i].x, verts[i].y, verts[i + 1].x, verts[i + 1].y, 6));
    }
    rawStrokes.push(pts);
  } else if (shapeKey.includes('triangle') || shapeKey.includes('trikon')) {
    rawStrokes.push(polygon(cx, cy + r * 0.1, r, 3));
  } else if (shapeKey.includes('rect')) {
    const rw = r * 1.35;
    const rh = r * 0.85;
    rawStrokes.push([
      ...linePts(cx - rw, cy - rh, cx + rw, cy - rh, 10),
      ...linePts(cx + rw, cy - rh, cx + rw, cy + rh, 8),
      ...linePts(cx + rw, cy + rh, cx - rw, cy + rh, 10),
      ...linePts(cx - rw, cy + rh, cx - rw, cy - rh, 8),
    ]);
  } else if (shapeKey.includes('square') || shapeKey.includes('box') || shapeKey.includes('chokor')) {
    rawStrokes.push(polygon(cx, cy, r * 1.1, 4, -Math.PI / 4));
  } else if (shapeKey.includes('diamond')) {
    rawStrokes.push(polygon(cx, cy, r * 1.05, 4, -Math.PI / 2));
  } else if (shapeKey.includes('pentagon')) {
    rawStrokes.push(polygon(cx, cy, r, 5));
  } else if (shapeKey.includes('hexagon')) {
    rawStrokes.push(polygon(cx, cy, r, 6, 0));
  } else if (shapeKey.includes('lightning') || shapeKey.includes('bolt') || shapeKey.includes('bijli')) {
    const pts = [
      { x: cx + r * 0.15, y: cy - r * 1.1 },
      { x: cx - r * 0.45, y: cy - r * 0.05 },
      { x: cx + r * 0.08, y: cy - r * 0.05 },
      { x: cx - r * 0.25, y: cy + r * 1.1 },
      { x: cx + r * 0.5, y: cy - r * 0.2 },
      { x: cx - r * 0.02, y: cy - r * 0.2 },
      { x: cx + r * 0.15, y: cy - r * 1.1 },
    ];
    const dense: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < pts.length - 1; i++) {
      dense.push(...linePts(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, 6));
    }
    rawStrokes.push(dense);
  } else if (shapeKey.includes('arrow') || shapeKey.includes('teer')) {
    rawStrokes.push(linePts(cx - r * 1.1, cy, cx + r * 0.9, cy, 18));
    rawStrokes.push([
      ...linePts(cx + r * 0.35, cy - r * 0.45, cx + r * 0.95, cy, 8),
      ...linePts(cx + r * 0.95, cy, cx + r * 0.35, cy + r * 0.45, 8),
    ]);
  } else if (shapeKey.includes('spiral')) {
    const pts: Array<{ x: number; y: number }> = [];
    const n = 96;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const a = t * Math.PI * 2 * 3.5;
      const rad = t * r * 1.05;
      pts.push({ x: cx + Math.cos(a) * rad, y: cy + Math.sin(a) * rad });
    }
    rawStrokes.push(pts);
  } else if (shapeKey.includes('infinity')) {
    const pts: Array<{ x: number; y: number }> = [];
    const n = 80;
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * Math.PI * 2;
      const denom = 1 + Math.sin(t) * Math.sin(t);
      pts.push({
        x: cx + (r * 1.25 * Math.cos(t)) / denom,
        y: cy + (r * 0.9 * Math.sin(t) * Math.cos(t)) / denom,
      });
    }
    rawStrokes.push(pts);
  } else if (shapeKey.includes('sun') || shapeKey.includes('suraj')) {
    rawStrokes.push(circlePts(cx, cy, r * 0.5, r * 0.5, 42));
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      rawStrokes.push(
        linePts(cx + Math.cos(a) * r * 0.68, cy + Math.sin(a) * r * 0.68, cx + Math.cos(a) * r * 1.08, cy + Math.sin(a) * r * 1.08, 4),
      );
    }
  } else if (shapeKey.includes('moon') || shapeKey.includes('chand')) {
    const outer = circlePts(cx, cy, r * 0.9, r * 0.9, 36, -Math.PI * 0.35, Math.PI * 1.45);
    const inner = circlePts(cx + r * 0.35, cy - r * 0.12, r * 0.72, r * 0.72, 32, Math.PI * 1.05, -Math.PI * 1.3);
    rawStrokes.push([...outer, ...inner]);
  } else if (shapeKey.includes('cloud') || shapeKey.includes('badal')) {
    rawStrokes.push([
      ...circlePts(cx - r * 0.52, cy + r * 0.1, r * 0.38, r * 0.35, 16, Math.PI * 0.65, Math.PI * 1.15),
      ...circlePts(cx - r * 0.05, cy - r * 0.18, r * 0.45, r * 0.42, 18, Math.PI * 1.05, Math.PI * 1.0),
      ...circlePts(cx + r * 0.5, cy + r * 0.08, r * 0.38, r * 0.36, 16, -Math.PI * 0.3, Math.PI * 0.95),
      ...linePts(cx + r * 0.62, cy + r * 0.42, cx - r * 0.62, cy + r * 0.42, 12),
    ]);
  } else if (shapeKey.includes('house') || shapeKey.includes('ghar')) {
    const hw = r * 0.72;
    const topY = cy - r * 0.15;
    const botY = cy + r * 0.78;
    // Roof
    rawStrokes.push([
      ...linePts(cx - hw * 1.2, topY, cx, cy - r * 0.9, 12),
      ...linePts(cx, cy - r * 0.9, cx + hw * 1.2, topY, 12),
    ]);
    // Walls
    rawStrokes.push([
      ...linePts(cx - hw, topY, cx - hw, botY, 10),
      ...linePts(cx - hw, botY, cx + hw, botY, 12),
      ...linePts(cx + hw, botY, cx + hw, topY, 10),
    ]);
    // Door
    rawStrokes.push([
      ...linePts(cx - r * 0.2, botY, cx - r * 0.2, cy + r * 0.25, 6),
      ...linePts(cx - r * 0.2, cy + r * 0.25, cx + r * 0.2, cy + r * 0.25, 6),
      ...linePts(cx + r * 0.2, cy + r * 0.25, cx + r * 0.2, botY, 6),
    ]);
  } else if (shapeKey.includes('flower') || shapeKey.includes('phool')) {
    const pts: Array<{ x: number; y: number }> = [];
    const n = 96;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      const rad = r * (0.45 + 0.55 * Math.abs(Math.cos(a * 3)));
      pts.push({ x: cx + Math.cos(a) * rad, y: cy + Math.sin(a) * rad });
    }
    rawStrokes.push(pts);
    rawStrokes.push(circlePts(cx, cy, r * 0.2, r * 0.2, 24));
  } else if (shapeKey.includes('crown') || shapeKey.includes('taj')) {
    const pts = [
      { x: cx - r * 0.9, y: cy + r * 0.5 },
      { x: cx - r * 0.95, y: cy - r * 0.45 },
      { x: cx - r * 0.4, y: cy + r * 0.05 },
      { x: cx, y: cy - r * 0.65 },
      { x: cx + r * 0.4, y: cy + r * 0.05 },
      { x: cx + r * 0.95, y: cy - r * 0.45 },
      { x: cx + r * 0.9, y: cy + r * 0.5 },
      { x: cx - r * 0.9, y: cy + r * 0.5 },
    ];
    const dense: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < pts.length - 1; i++) {
      dense.push(...linePts(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, 7));
    }
    rawStrokes.push(dense);
  } else if (shapeKey.includes('smile') || shapeKey.includes('emoji') || shapeKey.includes('happy')) {
    rawStrokes.push(circlePts(cx, cy, r * 0.9, r * 0.9, 52));
    rawStrokes.push(circlePts(cx - r * 0.32, cy - r * 0.22, r * 0.09, r * 0.09, 14));
    rawStrokes.push(circlePts(cx + r * 0.32, cy - r * 0.22, r * 0.09, r * 0.09, 14));
    rawStrokes.push(circlePts(cx, cy - r * 0.02, r * 0.52, r * 0.48, 28, Math.PI * 0.18, Math.PI * 0.64));
  } else if (shapeKey.includes('portal')) {
    rawStrokes.push(circlePts(cx, cy, r * 1.05, r * 1.05, 58));
    rawStrokes.push(circlePts(cx, cy, r * 0.78, r * 0.78, 48, 0.4));
    rawStrokes.push(polygon(cx, cy, r * 0.74, 3));
    rawStrokes.push(polygon(cx, cy, r * 0.74, 3, Math.PI / 2));
  } else {
    // Default crisp circle / ring
    rawStrokes.push(circlePts(cx, cy, r, r, 60));
  }

  const strokes = rawStrokes.map((pts, idx) => toStroke(pts, preset, brushSize, idx * 60));
  const prettyLabel = args.label || shapeKey.charAt(0).toUpperCase() + shapeKey.slice(1);
  return { strokes, preset, displayLabel: prettyLabel };
}

/**
 * Resamples any polyline into exactly `targetCount` evenly-spaced points
 * so two completely different shapes (even hand-drawn!) can morph smoothly.
 */
export function resamplePoints(
  pts: Array<{ x: number; y: number }>,
  targetCount = 96,
): Array<{ x: number; y: number }> {
  if (pts.length === 0) return [];
  if (pts.length === 1) return Array.from({ length: targetCount }, () => ({ ...pts[0] }));

  const cum: number[] = [0];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    cum.push(total);
  }
  if (total < 0.001) return Array.from({ length: targetCount }, () => ({ ...pts[0] }));

  const out: Array<{ x: number; y: number }> = [];
  let seg = 0;
  for (let i = 0; i < targetCount; i++) {
    const targetDist = (i / (targetCount - 1)) * total;
    while (seg < cum.length - 2 && cum[seg + 1] < targetDist) {
      seg++;
    }
    const segLen = Math.max(0.0001, cum[seg + 1] - cum[seg]);
    const t = (targetDist - cum[seg]) / segLen;
    out.push({
      x: pts[seg].x + (pts[seg + 1].x - pts[seg].x) * t,
      y: pts[seg].y + (pts[seg + 1].y - pts[seg].y) * t,
    });
  }
  return out;
}

/**
 * Rotates target contour start index so point-to-point morphing
 * minimizes twisting/crossing between closed shapes.
 */
export function alignContourPhase(
  fromPts: Array<{ x: number; y: number }>,
  toPts: Array<{ x: number; y: number }>,
): Array<{ x: number; y: number }> {
  const n = fromPts.length;
  if (n !== toPts.length || n < 6) return toPts;

  let bestShift = 0;
  let bestScore = Infinity;
  const step = Math.max(1, Math.floor(n / 24));

  for (let shift = 0; shift < n; shift += step) {
    let score = 0;
    for (let i = 0; i < n; i += step) {
      const a = fromPts[i];
      const b = toPts[(i + shift) % n];
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      score += dx * dx + dy * dy;
    }
    if (score < bestScore) {
      bestScore = score;
      bestShift = shift;
    }
  }

  if (bestShift === 0) return toPts;
  return [...toPts.slice(bestShift), ...toPts.slice(0, bestShift)];
}

export function flattenStrokes(strokes: Stroke[]): Array<{ x: number; y: number }> {
  const merged: Array<{ x: number; y: number }> = [];
  for (const s of strokes) {
    for (const p of s.points) {
      merged.push({ x: p.x, y: p.y });
    }
  }
  return merged;
}

export function getStrokeBoundsCenter(
  pts: Array<{ x: number; y: number }>,
  width: number,
  height: number,
): { x: number; y: number } {
  if (pts.length === 0) return { x: 0.5, y: 0.46 };
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return {
    x: Math.max(0.18, Math.min(0.82, ((minX + maxX) * 0.5) / Math.max(1, width))),
    y: Math.max(0.2, Math.min(0.8, ((minY + maxY) * 0.5) / Math.max(1, height))),
  };
}

export function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [56, 248, 255];
  const n = parseInt(clean, 16);
  if (Number.isNaN(n)) return [56, 248, 255];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function lerpHexColor(fromHex: string, toHex: string, t: number): string {
  const [r1, g1, b1] = parseHexRgb(fromHex);
  const [r2, g2, b2] = parseHexRgb(toHex);
  const r = Math.round(r1 + (r2 - r1) * t);
  const g = Math.round(g1 + (g2 - g1) * t);
  const b = Math.round(b1 + (b2 - b1) * t);
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

export const MORPH_CYCLE_SHAPES = [
  { shape: 'heart', color: 'magenta' },
  { shape: 'star', color: 'gold' },
  { shape: 'infinity', color: 'cyan' },
  { shape: 'flower', color: 'violet' },
  { shape: 'crown', color: 'orange' },
  { shape: 'diamond', color: 'emerald' },
  { shape: 'circle', color: 'blue' },
];
