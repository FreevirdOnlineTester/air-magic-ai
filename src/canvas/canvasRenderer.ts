import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { CaptionStyleMode, EyeState, FloatingText, HandGesture, ObjectLabel, Stroke } from '../types';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  decay: number;
  color: string;
}

export interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  color: string;
  lineWidth: number;
}

export const HAND_CONNECTIONS: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

export function mapLandmarkX(normX: number, width: number, mirror: boolean): number {
  return (mirror ? 1 - normX : normX) * width;
}

export function drawStrokeOnContext(ctx: CanvasRenderingContext2D, stroke: Stroke): void {
  const pts = stroke.points;
  if (pts.length === 0) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (pts.length === 1) {
    ctx.fillStyle = stroke.style === 'prism' ? `hsl(${pts[0].hue ?? 200}, 100%, 68%)` : stroke.color;
    ctx.shadowColor = stroke.glow;
    ctx.shadowBlur = stroke.size * 2.2;
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, stroke.size * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (stroke.style === 'prism') {
    for (let i = 1; i < pts.length; i++) {
      const p0 = pts[i - 1];
      const p1 = pts[i];
      const hue = p1.hue ?? (i * 4) % 360;
      ctx.strokeStyle = `hsl(${hue}, 100%, 68%)`;
      ctx.shadowColor = `hsl(${hue}, 100%, 55%)`;
      ctx.shadowBlur = stroke.size * 2.2;
      ctx.lineWidth = stroke.size;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    }
    // Crisp white inner core
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = Math.max(1.2, stroke.size * 0.3);
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i].x + pts[i + 1].x) * 0.5;
      const my = (pts[i].y + pts[i + 1].y) * 0.5;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
    ctx.restore();
    return;
  }

  const tracePath = () => {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i].x + pts[i + 1].x) * 0.5;
      const my = (pts[i].y + pts[i + 1].y) * 0.5;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x, last.y);
  };

  if (stroke.style === 'fire') {
    // Outer ember halo
    tracePath();
    ctx.strokeStyle = '#ff4d00';
    ctx.shadowColor = '#ff5a00';
    ctx.shadowBlur = stroke.size * 3.1;
    ctx.lineWidth = stroke.size * 1.35;
    ctx.stroke();

    // Inner molten core
    tracePath();
    ctx.strokeStyle = '#fff0a6';
    ctx.shadowBlur = stroke.size;
    ctx.lineWidth = Math.max(1.5, stroke.size * 0.48);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (stroke.style === 'laser') {
    tracePath();
    ctx.strokeStyle = stroke.glow;
    ctx.shadowColor = stroke.glow;
    ctx.shadowBlur = stroke.size * 2.8;
    ctx.lineWidth = stroke.size * 1.15;
    ctx.stroke();

    tracePath();
    ctx.strokeStyle = '#ecfff6';
    ctx.shadowBlur = 4;
    ctx.lineWidth = Math.max(1.2, stroke.size * 0.36);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Default Neon Glow
  tracePath();
  ctx.strokeStyle = stroke.color;
  ctx.shadowColor = stroke.glow;
  ctx.shadowBlur = stroke.size * 2.6;
  ctx.lineWidth = stroke.size;
  ctx.stroke();

  tracePath();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.shadowBlur = 2;
  ctx.lineWidth = Math.max(1.2, stroke.size * 0.32);
  ctx.stroke();

  ctx.restore();
}

export function drawHandSkeleton(
  ctx: CanvasRenderingContext2D,
  landmarks: NormalizedLandmark[],
  width: number,
  height: number,
  mirror: boolean,
  accent: string,
  isPrimary: boolean,
): void {
  ctx.save();
  ctx.strokeStyle = isPrimary ? `${accent}88` : 'rgba(255, 255, 255, 0.32)';
  ctx.lineWidth = isPrimary ? 2 : 1.5;

  ctx.beginPath();
  for (const [a, b] of HAND_CONNECTIONS) {
    const ax = mapLandmarkX(landmarks[a].x, width, mirror);
    const ay = landmarks[a].y * height;
    const bx = mapLandmarkX(landmarks[b].x, width, mirror);
    const by = landmarks[b].y * height;
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
  }
  ctx.stroke();

  for (let i = 0; i < landmarks.length; i++) {
    const x = mapLandmarkX(landmarks[i].x, width, mirror);
    const y = landmarks[i].y * height;
    const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
    ctx.fillStyle = isTip ? accent : 'rgba(255,255,255,0.65)';
    ctx.beginPath();
    ctx.arc(x, y, isTip ? 4 : 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawFingertipCursor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  gesture: HandGesture,
  color: string,
  size: number,
  palmProgress: number,
): void {
  ctx.save();
  if (gesture === 'DRAW') {
    ctx.shadowColor = color;
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x, y, Math.max(4, size * 0.55), 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(10, size * 1.1), 0, Math.PI * 2);
    ctx.stroke();
  } else if (gesture === 'PINCH') {
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(x, y, 16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (gesture === 'PALM' && palmProgress > 0) {
    const r = 34;
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#ff4d6d';
    ctx.shadowColor = '#ff4d6d';
    ctx.shadowBlur = 14;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, palmProgress));
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '600 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('CLEAR', x, y + 4);
  } else if (gesture === 'PEACE') {
    ctx.strokeStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 12;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 18, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawEyeOverlay(
  ctx: CanvasRenderingContext2D,
  eye: EyeState,
  width: number,
  height: number,
  mirror: boolean,
  accent: string,
): void {
  if (!eye.leftIris || !eye.rightIris) return;
  ctx.save();

  const eyes = [eye.leftIris, eye.rightIris];
  for (const iris of eyes) {
    const x = mapLandmarkX(iris.x, width, mirror);
    const y = iris.y * height;

    ctx.strokeStyle = eye.smile > 0.5 ? '#ffcf48' : accent;
    ctx.shadowColor = eye.smile > 0.5 ? '#ffcf48' : accent;
    ctx.shadowBlur = 12;
    ctx.lineWidth = 1.6;

    // Subtle iris lock ring
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x, y, 2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Projected gaze direction reticle near center of frame
  const targetX = width * 0.5 + eye.gazeX * width * 0.34;
  const targetY = height * 0.45 + eye.gazeY * height * 0.28;
  ctx.strokeStyle = `${accent}77`;
  ctx.lineWidth = 1.25;
  ctx.shadowBlur = 0;

  ctx.beginPath();
  ctx.arc(targetX, targetY, 18, 0, Math.PI * 2);
  ctx.moveTo(targetX - 24, targetY);
  ctx.lineTo(targetX - 11, targetY);
  ctx.moveTo(targetX + 11, targetY);
  ctx.lineTo(targetX + 24, targetY);
  ctx.moveTo(targetX, targetY - 24);
  ctx.lineTo(targetX, targetY - 11);
  ctx.moveTo(targetX, targetY + 11);
  ctx.lineTo(targetX, targetY + 24);
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.font = '500 10px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`GAZE:${eye.gaze}`, targetX, targetY + 34);

  ctx.restore();
}

export function spawnParticles(
  pool: Particle[],
  x: number,
  y: number,
  color: string,
  count: number,
  speed = 4.5,
): void {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const mag = (0.35 + Math.random() * 0.9) * speed;
    pool.push({
      x,
      y,
      vx: Math.cos(angle) * mag,
      vy: Math.sin(angle) * mag - 0.5,
      size: 1.8 + Math.random() * 3.4,
      alpha: 0.95,
      decay: 0.018 + Math.random() * 0.025,
      color,
    });
  }
  // Cap pool size for guaranteed smooth 60 FPS
  if (pool.length > 360) {
    pool.splice(0, pool.length - 360);
  }
}

export function updateAndDrawParticles(ctx: CanvasRenderingContext2D, pool: Particle[]): void {
  ctx.save();
  for (let i = pool.length - 1; i >= 0; i--) {
    const p = pool[i];
    p.x += p.vx;
    p.y += p.vy;
    p.vx *= 0.97;
    p.vy = p.vy * 0.97 + 0.03;
    p.alpha -= p.decay;
    if (p.alpha <= 0) {
      pool.splice(i, 1);
      continue;
    }
    ctx.globalAlpha = p.alpha;
    ctx.fillStyle = p.color;
    ctx.shadowColor = p.color;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawObjectLabels(
  ctx: CanvasRenderingContext2D,
  labels: ObjectLabel[],
  width: number,
  height: number,
  nowMs: number,
): void {
  if (labels.length === 0) return;

  ctx.save();
  for (const label of labels) {
    const age = nowMs - label.createdAt;
    const remaining = label.expiresAt - nowMs;
    if (remaining <= 0) continue;

    // Smooth pop-in & gentle fade-out
    const pop = Math.min(1, age / 220);
    const fadeOut = Math.min(1, remaining / 600);
    const ease = 1 - Math.pow(1 - pop, 3);
    const alpha = Math.min(1, ease) * fadeOut;

    const tx = Math.max(70, Math.min(width - 70, label.x * width));
    const ty = Math.max(80, Math.min(height - 90, label.y * height));
    const boxR = 38 + (1 - ease) * 18;

    ctx.globalAlpha = alpha;
    ctx.strokeStyle = label.color;
    ctx.shadowColor = label.color;
    ctx.shadowBlur = 16;
    ctx.lineWidth = 2.6;

    // 4 AR target corner brackets around object spot
    const br = 13;
    ctx.beginPath();
    // Top-left
    ctx.moveTo(tx - boxR, ty - boxR + br);
    ctx.lineTo(tx - boxR, ty - boxR);
    ctx.lineTo(tx - boxR + br, ty - boxR);
    // Top-right
    ctx.moveTo(tx + boxR - br, ty - boxR);
    ctx.lineTo(tx + boxR, ty - boxR);
    ctx.lineTo(tx + boxR, ty - boxR + br);
    // Bottom-left
    ctx.moveTo(tx - boxR, ty + boxR - br);
    ctx.lineTo(tx - boxR, ty + boxR);
    ctx.lineTo(tx - boxR + br, ty + boxR);
    // Bottom-right
    ctx.moveTo(tx + boxR - br, ty + boxR);
    ctx.lineTo(tx + boxR, ty + boxR);
    ctx.lineTo(tx + boxR, ty + boxR - br);
    ctx.stroke();

    // Small glowing center lock dot
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(tx, ty, 3.5, 0, Math.PI * 2);
    ctx.fill();

    // Measure floating glass callout tag
    const title = label.name.toUpperCase();
    const subParts = [label.category, label.funNote].filter(Boolean).join(' · ');

    ctx.font = '700 22px "Space Grotesk", system-ui, sans-serif';
    const titleW = ctx.measureText(title).width;
    ctx.font = '500 11px "JetBrains Mono", monospace';
    const subW = subParts ? ctx.measureText(subParts).width : 0;

    const cardW = Math.max(128, Math.max(titleW, subW) + 32);
    const cardH = subParts ? 60 : 44;

    // Position tag to right if room, else left of bracket
    const goRight = tx + boxR + 30 + cardW < width - 16;
    const cardX = goRight ? tx + boxR + 28 : Math.max(16, tx - boxR - 28 - cardW);
    const cardY = Math.max(76, Math.min(height - cardH - 80, ty - cardH * 0.65));

    // Leader line connecting bracket -> card
    ctx.beginPath();
    const anchorX = goRight ? tx + boxR : tx - boxR;
    const elbowX = goRight ? cardX - 10 : cardX + cardW + 10;
    ctx.lineWidth = 1.8;
    ctx.moveTo(anchorX, ty - 8);
    ctx.lineTo(elbowX, cardY + cardH * 0.5);
    ctx.lineTo(goRight ? cardX : cardX + cardW, cardY + cardH * 0.5);
    ctx.stroke();

    // Glass card background
    ctx.shadowBlur = 24;
    ctx.fillStyle = 'rgba(7, 12, 24, 0.88)';
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, 12);
    ctx.fill();

    ctx.shadowBlur = 10;
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = label.color;
    ctx.stroke();

    // Left neon accent stripe
    ctx.shadowBlur = 0;
    ctx.fillStyle = label.color;
    ctx.beginPath();
    ctx.roundRect(cardX, cardY + 8, 4, cardH - 16, 4);
    ctx.fill();

    // Bold object name
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 22px "Space Grotesk", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(title, cardX + 16, cardY + (subParts ? 10 : 12));

    if (subParts) {
      ctx.fillStyle = label.color;
      ctx.font = '500 11px "JetBrains Mono", monospace';
      ctx.fillText(subParts, cardX + 16, cardY + 37);
    }
  }
  ctx.restore();
}

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];
  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${current} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }
  return lines;
}

export function drawFloatingTexts(
  ctx: CanvasRenderingContext2D,
  texts: FloatingText[],
  width: number,
  height: number,
  nowMs: number,
): void {
  if (texts.length === 0) return;

  ctx.save();
  for (const item of texts) {
    const age = Math.max(0, nowMs - item.createdAt);
    // Smooth typewriter reveal (~32 chars/sec)
    const charsVisible = Math.min(item.text.length, Math.max(1, Math.floor(age / 32) + 1));
    const shown = item.text.slice(0, charsVisible);
    const isTyping = charsVisible < item.text.length;

    const fontFamily =
      item.style === 'cyber'
        ? '"JetBrains Mono", monospace'
        : '"Space Grotesk", system-ui, sans-serif';
    const fontSize = Math.max(20, Math.min(82, Math.round(item.fontSize * (Math.min(width, 1280) / 1080))));
    ctx.font = `700 ${fontSize}px ${fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const maxWidth = Math.min(width * 0.78, 860);
    const lines = wrapTextLines(ctx, shown, maxWidth);
    const lineHeight = fontSize * 1.18;
    const totalHeight = lines.length * lineHeight;

    let widest = 0;
    for (const line of lines) {
      widest = Math.max(widest, ctx.measureText(line).width);
    }

    const cx = Math.max(widest * 0.5 + 28, Math.min(width - widest * 0.5 - 28, item.x * width));
    const cy = Math.max(totalHeight * 0.5 + 80, Math.min(height - totalHeight * 0.5 - 90, item.y * height));

    if (item.style === 'cyber' || item.style === 'banner') {
      const padX = item.style === 'banner' ? 32 : 22;
      const padY = 14;
      const bx = cx - widest * 0.5 - padX;
      const by = cy - totalHeight * 0.5 - padY;
      const bw = widest + padX * 2;
      const bh = totalHeight + padY * 2;

      ctx.fillStyle =
        item.style === 'banner' ? 'rgba(9, 14, 28, 0.84)' : 'rgba(6, 12, 24, 0.76)';
      ctx.shadowColor = item.glow;
      ctx.shadowBlur = 24;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 14);
      ctx.fill();

      ctx.lineWidth = item.style === 'banner' ? 2.4 : 1.8;
      ctx.strokeStyle = item.color;
      ctx.stroke();
    }

    // Draw each line with heavy neon or fire glow
    lines.forEach((line, idx) => {
      const ly = cy - totalHeight * 0.5 + lineHeight * (idx + 0.5);
      const displayLine = isTyping && idx === lines.length - 1 ? `${line}▌` : line;

      if (item.style === 'fire') {
        ctx.shadowColor = '#ff4d00';
        ctx.shadowBlur = 28;
        ctx.fillStyle = '#ff9900';
        ctx.fillText(displayLine, cx, ly);
        ctx.shadowColor = '#ffcf48';
        ctx.shadowBlur = 12;
        ctx.fillStyle = '#fff3b8';
        ctx.fillText(displayLine, cx, ly);
      } else {
        ctx.shadowColor = item.glow;
        ctx.shadowBlur = 28;
        ctx.fillStyle = item.color;
        ctx.fillText(displayLine, cx, ly);
        ctx.shadowColor = item.color;
        ctx.shadowBlur = 10;
        ctx.fillStyle = '#ffffff';
        ctx.fillText(displayLine, cx, ly);
      }
    });
  }
  ctx.restore();
}

function pickKeywordColor(word: string, defaultAccent: string): { color: string; glow: string } | null {
  const clean = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!clean) return null;
  if (/^(heart|dil|love|pink|pyaar|cute|cat)$/.test(clean)) {
    return { color: '#ff70cf', glow: '#ff007f' };
  }
  if (/^(star|tara|gold|golden|crown|king|royal|taj|halo|angel|perfect|wow)$/.test(clean)) {
    return { color: '#ffdf6b', glow: '#ff9500' };
  }
  if (/^(fire|boom|blast|supernova|laser|horns|devil|danger|red|power)$/.test(clean)) {
    return { color: '#ff6e52', glow: '#ff2600' };
  }
  if (/^(magic|portal|gravity|black|hole|vortex|morph|neon|cyber|glow|glowing|awesome|kamaal|mast)$/.test(clean)) {
    return { color: '#6df8ff', glow: '#7c6bff' };
  }
  if (/^(green|emerald|lime|cool|nice|yes|done|ready)$/.test(clean)) {
    return { color: '#6cffb0', glow: '#00d96f' };
  }
  return { color: defaultAccent, glow: defaultAccent };
}

export interface LiveKineticCaption {
  text: string;
  updatedAt: number;
  isFinal: boolean;
  finishedAt: number | null;
}

/**
 * Renders creative live spoken typography at TOP CENTER of the stage synced to Aoede's voice:
 * - 'kinetic': Holographic editorial display (`Syne` bold + italic serif `Playfair Display` magic keywords,
 *   tapered eyebrow light beam, active-word lift/bounce + underline glow pulse, floating sparkle)
 * - 'subtitle': Frosted cinematic top-center glass strip
 * - 'typewriter': Bracketed laser monospace HUD strip (`▌` blinking cursor)
 */
export function drawKineticCaption(
  ctx: CanvasRenderingContext2D,
  caption: LiveKineticCaption | null,
  style: CaptionStyleMode,
  width: number,
  height: number,
  accent: string,
  nowMs: number,
): void {
  if (!caption || !caption.text.trim() || style === 'off') return;

  // Smooth fade-in & gentle fade-out ~3.4s after speaking finishes
  let alpha = 1;
  if (caption.isFinal && caption.finishedAt !== null) {
    const idleMs = nowMs - caption.finishedAt;
    if (idleMs > 3800) return;
    if (idleMs > 2800) {
      alpha = Math.max(0, 1 - (idleMs - 2800) / 1000);
    }
  }

  const allWords = caption.text.trim().split(/\s+/).filter(Boolean);
  if (allWords.length === 0) return;

  // Rolling window positioned cleanly in the upper-center air space (below top HUD bar)
  const windowSize = style === 'kinetic' ? 10 : 14;
  const visibleWords = allWords.slice(-windowSize);
  const topY = Math.max(96, Math.min(126, Math.round(height * 0.145)));

  ctx.save();
  ctx.globalAlpha = alpha;

  if (style === 'typewriter') {
    const line = `${visibleWords.join(' ')}${caption.isFinal ? '' : ' ▌'}`;
    const fontSize = Math.max(15, Math.min(22, Math.round(width * 0.019)));
    ctx.font = `600 ${fontSize}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tw = Math.min(width - 68, ctx.measureText(line).width + 44);
    const bx = (width - tw) * 0.5;
    const by = topY - 24;

    ctx.fillStyle = 'rgba(5, 9, 20, 0.78)';
    ctx.shadowColor = accent;
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.roundRect(bx, by, tw, 48, 12);
    ctx.fill();

    // Glowing corner ticks
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    const t = 10;
    ctx.beginPath();
    ctx.moveTo(bx, by + t); ctx.lineTo(bx, by); ctx.lineTo(bx + t, by);
    ctx.moveTo(bx + tw - t, by); ctx.lineTo(bx + tw, by); ctx.lineTo(bx + tw, by + t);
    ctx.moveTo(bx, by + 48 - t); ctx.lineTo(bx, by + 48); ctx.lineTo(bx + t, by + 48);
    ctx.moveTo(bx + tw - t, by + 48); ctx.lineTo(bx + tw, by + 48); ctx.lineTo(bx + tw, by + 48 - t);
    ctx.stroke();

    ctx.shadowBlur = 8;
    ctx.fillStyle = '#e8fcff';
    ctx.fillText(line, width * 0.5, topY, width - 92);
    ctx.restore();
    return;
  }

  if (style === 'subtitle') {
    const line = visibleWords.join(' ');
    const fontSize = Math.max(18, Math.min(25, Math.round(width * 0.022)));
    ctx.font = `600 ${fontSize}px "Space Grotesk", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const maxW = Math.min(width - 64, 800);
    const lines = wrapTextLines(ctx, line, maxW - 44);
    const lh = fontSize * 1.28;
    const boxH = lines.length * lh + 22;
    let widest = 0;
    for (const l of lines) widest = Math.max(widest, ctx.measureText(l).width);
    const boxW = Math.min(maxW, widest + 48);
    const boxY = topY - boxH * 0.34;

    ctx.fillStyle = 'rgba(7, 12, 24, 0.72)';
    ctx.strokeStyle = 'rgba(180, 224, 255, 0.28)';
    ctx.lineWidth = 1.2;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 24;
    ctx.beginPath();
    ctx.roundRect((width - boxW) * 0.5, boxY, boxW, boxH, 999);
    ctx.fill();
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.fillStyle = '#f5f9ff';
    lines.forEach((l, i) => {
      ctx.fillText(l, width * 0.5, boxY + 11 + lh * (i + 0.5));
    });
    ctx.restore();
    return;
  }

  // ---- KINETIC EDITORIAL + HOLOGRAPHIC TOP-CENTER STAGE (Default!) ----
  const fontSize = Math.max(24, Math.min(40, Math.round(width * 0.032)));
  const regularFont = `700 ${fontSize}px "Syne", "Space Grotesk", system-ui, sans-serif`;
  const italicFont = `italic 700 ${Math.round(fontSize * 1.1)}px "Playfair Display", Georgia, serif`;
  const maxLineW = Math.min(width * 0.82, 880);

  // Subtle breathing aura projected behind the upper-center title zone
  const auraPulse = 0.85 + Math.sin(nowMs * 0.005) * 0.15;
  const aura = ctx.createRadialGradient(
    width * 0.5,
    topY + 16,
    18,
    width * 0.5,
    topY + 16,
    Math.min(width * 0.42, 420),
  );
  aura.addColorStop(0, `rgba(6, 12, 26, ${0.56 * auraPulse})`);
  aura.addColorStop(0.6, `rgba(6, 12, 26, ${0.26 * auraPulse})`);
  aura.addColorStop(1, 'rgba(6, 12, 26, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.ellipse(width * 0.5, topY + 18, Math.min(width * 0.44, 440), 74, 0, 0, Math.PI * 2);
  ctx.fill();

  // Delicate eyebrow header: ─── ✦ AOEDE · SPEAKING ───
  const eyeY = topY - fontSize * 0.92;
  const tagText = caption.isFinal ? '✦ AOEDE' : '✦ AOEDE · LIVE';
  ctx.font = '600 10px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const tagW = ctx.measureText(tagText).width;

  const lineLen = 58;
  const leftGrad = ctx.createLinearGradient(width * 0.5 - tagW * 0.5 - 12 - lineLen, eyeY, width * 0.5 - tagW * 0.5 - 12, eyeY);
  leftGrad.addColorStop(0, 'rgba(56, 248, 255, 0)');
  leftGrad.addColorStop(1, accent);
  ctx.strokeStyle = leftGrad;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(width * 0.5 - tagW * 0.5 - 12 - lineLen, eyeY);
  ctx.lineTo(width * 0.5 - tagW * 0.5 - 12, eyeY);
  ctx.stroke();

  const rightGrad = ctx.createLinearGradient(width * 0.5 + tagW * 0.5 + 12, eyeY, width * 0.5 + tagW * 0.5 + 12 + lineLen, eyeY);
  rightGrad.addColorStop(0, accent);
  rightGrad.addColorStop(1, 'rgba(56, 248, 255, 0)');
  ctx.strokeStyle = rightGrad;
  ctx.beginPath();
  ctx.moveTo(width * 0.5 + tagW * 0.5 + 12, eyeY);
  ctx.lineTo(width * 0.5 + tagW * 0.5 + 12 + lineLen, eyeY);
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.shadowColor = accent;
  ctx.shadowBlur = 10;
  ctx.fillText(tagText, width * 0.5, eyeY);
  ctx.shadowBlur = 0;

  // Measure each word using mixed Syne / Playfair italic display fonts
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const measured = visibleWords.map((word, idx) => {
    const kw = pickKeywordColor(word, accent);
    const isSpecial = kw !== null && kw.color !== accent;
    const font = isSpecial ? italicFont : regularFont;
    ctx.font = font;
    return { word, w: ctx.measureText(word).width, idx, kw, isSpecial, font };
  });

  ctx.font = regularFont;
  const spaceW = ctx.measureText(' ').width * 1.32;
  const lines: Array<typeof measured> = [[]];
  let curW = 0;

  for (const item of measured) {
    if (lines[lines.length - 1].length > 0 && curW + spaceW + item.w > maxLineW) {
      lines.push([]);
      curW = 0;
    }
    lines[lines.length - 1].push(item);
    curW += (lines[lines.length - 1].length > 1 ? spaceW : 0) + item.w;
  }

  const lineH = fontSize * 1.28;
  const newestIdx = visibleWords.length - 1;
  const wordAge = Math.max(0, nowMs - caption.updatedAt);
  const activeEase = !caption.isFinal && wordAge < 240 ? 1 - Math.pow(wordAge / 240, 2) : 0;

  lines.forEach((line, lIdx) => {
    const totalW = line.reduce((acc, item, i) => acc + item.w + (i > 0 ? spaceW : 0), 0);
    let x = (width - totalW) * 0.5;
    const y = topY + lIdx * lineH;

    for (const item of line) {
      const isActive = item.idx === newestIdx && !caption.isFinal;
      const liftY = isActive ? -activeEase * 5 : 0;
      const scale = isActive ? 1 + activeEase * 0.14 : 1;

      ctx.save();
      ctx.font = item.font;
      ctx.translate(x + item.w * 0.5, y + liftY);
      ctx.scale(scale, scale);

      // Soft dark silhouette stroke for crisp cinematic separation
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(4.5, fontSize * 0.17);
      ctx.strokeStyle = 'rgba(4, 7, 15, 0.76)';
      ctx.shadowBlur = 0;
      ctx.strokeText(item.word, -item.w * 0.5, 0);

      if (isActive || item.isSpecial) {
        const c = item.kw?.color ?? accent;
        const g = item.kw?.glow ?? accent;
        ctx.shadowColor = g;
        ctx.shadowBlur = isActive ? 26 : 18;
        const grad = ctx.createLinearGradient(0, -fontSize * 0.55, 0, fontSize * 0.55);
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.52, c);
        grad.addColorStop(1, g);
        ctx.fillStyle = grad;
        ctx.fillText(item.word, -item.w * 0.5, 0);

        // Glowing underline energy bar under the live active word
        if (isActive) {
          ctx.shadowBlur = 12;
          ctx.fillStyle = c;
          ctx.beginPath();
          ctx.roundRect(-item.w * 0.45, fontSize * 0.48, item.w * 0.9, 3, 2);
          ctx.fill();
        } else {
          // Tiny floating sparkle dot above special italic magic words
          ctx.fillStyle = '#ffffff';
          ctx.shadowColor = c;
          ctx.shadowBlur = 10;
          ctx.beginPath();
          ctx.arc(item.w * 0.42, -fontSize * 0.42, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // Editorial crisp silver-white vertical gradient
        const grad = ctx.createLinearGradient(0, -fontSize * 0.5, 0, fontSize * 0.5);
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(1, '#cfe4ff');
        ctx.shadowColor = 'rgba(56, 248, 255, 0.2)';
        ctx.shadowBlur = 10;
        ctx.fillStyle = grad;
        ctx.fillText(item.word, -item.w * 0.5, 0);
      }

      ctx.restore();
      x += item.w + spaceW;
    }
  });

  ctx.restore();
}

export function updateAndDrawShockwaves(ctx: CanvasRenderingContext2D, waves: Shockwave[]): void {
  ctx.save();
  for (let i = waves.length - 1; i >= 0; i--) {
    const w = waves[i];
    w.radius += (w.maxRadius - w.radius) * 0.14 + 3;
    w.alpha -= 0.032;
    if (w.alpha <= 0 || w.radius >= w.maxRadius) {
      waves.splice(i, 1);
      continue;
    }
    ctx.globalAlpha = w.alpha;
    ctx.strokeStyle = w.color;
    ctx.shadowColor = w.color;
    ctx.shadowBlur = 18;
    ctx.lineWidth = w.lineWidth;
    ctx.beginPath();
    ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}
