import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { mapLandmarkX, spawnParticles, type Particle } from './canvasRenderer';
import type { EyeState } from '../types';

export type FaceFilterId = 'crown' | 'shades' | 'lasers' | 'halo' | 'horns' | 'cat' | 'ironman';

export interface ActiveFaceFilter {
  id: FaceFilterId;
  color: string;
  glow: string;
}

export interface FaceFilterOption {
  id: FaceFilterId;
  name: string;
  emoji: string;
  defaultColor: string;
  defaultGlow: string;
}

export const FACE_FILTER_OPTIONS: FaceFilterOption[] = [
  { id: 'crown', name: 'Crown', emoji: '👑', defaultColor: '#ffcf48', defaultGlow: '#ff8a00' },
  { id: 'shades', name: 'Neon Shades', emoji: '🕶️', defaultColor: '#38f8ff', defaultGlow: '#009dff' },
  { id: 'lasers', name: 'Laser Eyes', emoji: '⚡', defaultColor: '#ff3b5c', defaultGlow: '#ff003c' },
  { id: 'halo', name: 'Angel Halo', emoji: '😇', defaultColor: '#fff2a8', defaultGlow: '#ffcf48' },
  { id: 'horns', name: 'Devil Horns', emoji: '😈', defaultColor: '#ff3b5c', defaultGlow: '#ff0055' },
  { id: 'cat', name: 'Cat Ears', emoji: '🐱', defaultColor: '#ff66cc', defaultGlow: '#ff1493' },
  { id: 'ironman', name: 'Cyber HUD', emoji: '🤖', defaultColor: '#38f8ff', defaultGlow: '#00c8ff' },
];

interface HeadPose {
  leftEye: { x: number; y: number };
  rightEye: { x: number; y: number };
  eyeCenter: { x: number; y: number };
  forehead: { x: number; y: number };
  chin: { x: number; y: number };
  nose: { x: number; y: number };
  leftCheek: { x: number; y: number };
  rightCheek: { x: number; y: number };
  leftIris: { x: number; y: number };
  rightIris: { x: number; y: number };
  faceWidth: number;
  faceHeight: number;
  angle: number; // head roll in radians on displayed screen
}

function pt(
  lm: NormalizedLandmark,
  width: number,
  height: number,
  mirror: boolean,
): { x: number; y: number } {
  return { x: mapLandmarkX(lm.x, width, mirror), y: lm.y * height };
}

function extractHeadPose(
  landmarks: NormalizedLandmark[],
  width: number,
  height: number,
  mirror: boolean,
): HeadPose {
  const eA = pt(landmarks[33], width, height, mirror);
  const eB = pt(landmarks[263], width, height, mirror);
  // Ensure leftEye is always visually on the left side of screen
  const leftEye = eA.x <= eB.x ? eA : eB;
  const rightEye = eA.x <= eB.x ? eB : eA;

  const tA = pt(landmarks[234], width, height, mirror);
  const tB = pt(landmarks[454], width, height, mirror);
  const leftTemple = tA.x <= tB.x ? tA : tB;
  const rightTemple = tA.x <= tB.x ? tB : tA;

  const forehead = pt(landmarks[10], width, height, mirror);
  const chin = pt(landmarks[152], width, height, mirror);
  const nose = pt(landmarks[1], width, height, mirror);

  const cA = pt(landmarks[205], width, height, mirror);
  const cB = pt(landmarks[425], width, height, mirror);
  const leftCheek = cA.x <= cB.x ? cA : cB;
  const rightCheek = cA.x <= cB.x ? cB : cA;

  const iA = pt(landmarks[468] ?? landmarks[33], width, height, mirror);
  const iB = pt(landmarks[473] ?? landmarks[263], width, height, mirror);
  const leftIris = iA.x <= iB.x ? iA : iB;
  const rightIris = iA.x <= iB.x ? iB : iA;

  const faceWidth = Math.max(40, Math.hypot(rightTemple.x - leftTemple.x, rightTemple.y - leftTemple.y));
  const faceHeight = Math.max(50, Math.hypot(chin.x - forehead.x, chin.y - forehead.y));
  const angle = Math.atan2(rightEye.y - leftEye.y, rightEye.x - leftEye.x);

  return {
    leftEye,
    rightEye,
    eyeCenter: {
      x: (leftEye.x + rightEye.x) * 0.5,
      y: (leftEye.y + rightEye.y) * 0.5,
    },
    forehead,
    chin,
    nose,
    leftCheek,
    rightCheek,
    leftIris,
    rightIris,
    faceWidth,
    faceHeight,
    angle,
  };
}

function drawCrown(
  ctx: CanvasRenderingContext2D,
  pose: HeadPose,
  color: string,
  glow: string,
  nowMs: number,
): void {
  const w = pose.faceWidth * 0.92;
  const h = w * 0.44;
  ctx.save();
  ctx.translate(pose.forehead.x, pose.forehead.y);
  ctx.rotate(pose.angle);
  ctx.translate(0, -pose.faceHeight * 0.16);

  // Subtle floating shimmer
  const bob = Math.sin(nowMs * 0.004) * 3;
  ctx.translate(0, bob);

  const grad = ctx.createLinearGradient(0, -h, 0, 0);
  grad.addColorStop(0, '#fff7bd');
  grad.addColorStop(0.45, color);
  grad.addColorStop(1, glow);

  ctx.shadowColor = glow;
  ctx.shadowBlur = 24;
  ctx.fillStyle = `${color}38`;
  ctx.strokeStyle = grad;
  ctx.lineWidth = Math.max(3, w * 0.028);
  ctx.lineJoin = 'round';

  ctx.beginPath();
  ctx.moveTo(-w * 0.5, 0);
  ctx.lineTo(-w * 0.55, -h * 0.72);
  ctx.lineTo(-w * 0.26, -h * 0.34);
  ctx.lineTo(0, -h);
  ctx.lineTo(w * 0.26, -h * 0.34);
  ctx.lineTo(w * 0.55, -h * 0.72);
  ctx.lineTo(w * 0.5, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Base royal band
  ctx.lineWidth = Math.max(4, w * 0.036);
  ctx.beginPath();
  ctx.moveTo(-w * 0.5, 0);
  ctx.quadraticCurveTo(0, h * 0.14, w * 0.5, 0);
  ctx.stroke();

  // Glowing jewels at each crown peak
  const gems = [
    { x: -w * 0.55, y: -h * 0.72, c: '#38f8ff', r: w * 0.042 },
    { x: 0, y: -h, c: '#ff52c2', r: w * 0.056 },
    { x: w * 0.55, y: -h * 0.72, c: '#38f8ff', r: w * 0.042 },
  ];
  for (const gem of gems) {
    ctx.fillStyle = gem.c;
    ctx.shadowColor = gem.c;
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.arc(gem.x, gem.y, gem.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(gem.x - gem.r * 0.25, gem.y - gem.r * 0.25, gem.r * 0.35, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawShades(
  ctx: CanvasRenderingContext2D,
  pose: HeadPose,
  color: string,
  glow: string,
  nowMs: number,
): void {
  const eyeSpan = Math.hypot(pose.rightEye.x - pose.leftEye.x, pose.rightEye.y - pose.leftEye.y);
  const lensW = eyeSpan * 0.66;
  const lensH = lensW * 0.52;
  const gap = eyeSpan * 0.16;

  ctx.save();
  ctx.translate(pose.eyeCenter.x, pose.eyeCenter.y);
  ctx.rotate(pose.angle);

  // Dark translucent tinted visor lenses
  const sheen = ((nowMs * 0.06) % 240) - 60;
  const drawLens = (xCenter: number, flipX: number) => {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(xCenter - lensW * 0.5 * flipX, -lensH * 0.42);
    ctx.lineTo(xCenter + lensW * 0.54 * flipX, -lensH * 0.46);
    ctx.lineTo(xCenter + lensW * 0.42 * flipX, lensH * 0.44);
    ctx.quadraticCurveTo(xCenter, lensH * 0.56, xCenter - lensW * 0.44 * flipX, lensH * 0.34);
    ctx.closePath();

    const fill = ctx.createLinearGradient(xCenter - lensW * 0.5, -lensH * 0.5, xCenter + lensW * 0.5, lensH * 0.5);
    fill.addColorStop(0, 'rgba(6, 12, 26, 0.88)');
    fill.addColorStop(0.55, `${glow}66`);
    fill.addColorStop(1, 'rgba(6, 12, 26, 0.92)');
    ctx.fillStyle = fill;
    ctx.shadowColor = glow;
    ctx.shadowBlur = 18;
    ctx.fill();

    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(2.5, eyeSpan * 0.036);
    ctx.stroke();

    // Animated diagonal reflective sheen
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.lineWidth = lensW * 0.16;
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.moveTo(xCenter - lensW + sheen, -lensH);
    ctx.lineTo(xCenter - lensW * 0.2 + sheen, lensH);
    ctx.stroke();
    ctx.restore();
    ctx.restore();
  };

  drawLens(-(gap * 0.5 + lensW * 0.48), 1);
  drawLens(gap * 0.5 + lensW * 0.48, -1);

  // Glowing bridge bar
  ctx.strokeStyle = color;
  ctx.shadowColor = glow;
  ctx.shadowBlur = 14;
  ctx.lineWidth = Math.max(3, eyeSpan * 0.04);
  ctx.beginPath();
  ctx.moveTo(-gap * 0.72, -lensH * 0.26);
  ctx.lineTo(gap * 0.72, -lensH * 0.26);
  ctx.stroke();

  // Outer arms
  ctx.lineWidth = Math.max(2.2, eyeSpan * 0.03);
  ctx.beginPath();
  ctx.moveTo(-(gap * 0.5 + lensW), -lensH * 0.34);
  ctx.lineTo(-(gap * 0.5 + lensW * 1.25), -lensH * 0.2);
  ctx.moveTo(gap * 0.5 + lensW, -lensH * 0.34);
  ctx.lineTo(gap * 0.5 + lensW * 1.25, -lensH * 0.2);
  ctx.stroke();

  ctx.restore();
}

function drawLasers(
  ctx: CanvasRenderingContext2D,
  pose: HeadPose,
  eye: EyeState | null,
  color: string,
  glow: string,
  width: number,
  height: number,
  nowMs: number,
  particles: Particle[],
  enableParticles: boolean,
): void {
  const pulse = 0.85 + Math.sin(nowMs * 0.03) * 0.18;
  const targetX = width * 0.5 + (eye?.gazeX ?? 0) * width * 0.65;
  const targetY = height * 0.56 + (eye?.gazeY ?? 0.1) * height * 0.55;
  const beamLen = Math.hypot(width, height) * 1.1;

  ctx.save();
  for (const iris of [pose.leftIris, pose.rightIris]) {
    const dx = targetX - iris.x;
    const dy = targetY - iris.y;
    const mag = Math.max(1, Math.hypot(dx, dy));
    const ex = iris.x + (dx / mag) * beamLen;
    const ey = iris.y + (dy / mag) * beamLen;

    // Outer plasma glow
    ctx.strokeStyle = glow;
    ctx.shadowColor = glow;
    ctx.shadowBlur = 32;
    ctx.lineWidth = 22 * pulse;
    ctx.globalAlpha = 0.52;
    ctx.beginPath();
    ctx.moveTo(iris.x, iris.y);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    // Mid laser core
    ctx.globalAlpha = 0.92;
    ctx.strokeStyle = color;
    ctx.lineWidth = 9 * pulse;
    ctx.beginPath();
    ctx.moveTo(iris.x, iris.y);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    // White-hot core beam
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3.6 * pulse;
    ctx.beginPath();
    ctx.moveTo(iris.x, iris.y);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    // Eye flare orb
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = color;
    ctx.shadowBlur = 24;
    ctx.beginPath();
    ctx.arc(iris.x, iris.y, 11 * pulse, 0, Math.PI * 2);
    ctx.fill();

    if (enableParticles && Math.random() < 0.45) {
      spawnParticles(particles, iris.x, iris.y, color, 1, 3.8);
    }
  }
  ctx.restore();
}

function drawHalo(
  ctx: CanvasRenderingContext2D,
  pose: HeadPose,
  color: string,
  glow: string,
  nowMs: number,
): void {
  const rx = pose.faceWidth * 0.48;
  const ry = rx * 0.25;
  const bob = Math.sin(nowMs * 0.0045) * 6;

  ctx.save();
  ctx.translate(pose.forehead.x, pose.forehead.y);
  ctx.rotate(pose.angle);
  ctx.translate(0, -pose.faceHeight * 0.4 + bob);

  // Soft outer aura ring
  ctx.strokeStyle = glow;
  ctx.shadowColor = glow;
  ctx.shadowBlur = 32;
  ctx.lineWidth = 10;
  ctx.globalAlpha = 0.65;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Bright inner ring
  ctx.globalAlpha = 1;
  ctx.strokeStyle = '#fff9d6';
  ctx.shadowColor = color;
  ctx.shadowBlur = 16;
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Orbiting light motes
  for (let i = 0; i < 4; i++) {
    const a = nowMs * 0.002 + (i * Math.PI) / 2;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(Math.cos(a) * rx, Math.sin(a) * ry, 2.8, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawHorns(
  ctx: CanvasRenderingContext2D,
  pose: HeadPose,
  color: string,
  glow: string,
): void {
  const spread = pose.faceWidth * 0.34;
  const h = pose.faceWidth * 0.46;

  ctx.save();
  ctx.translate(pose.forehead.x, pose.forehead.y);
  ctx.rotate(pose.angle);
  ctx.translate(0, -pose.faceHeight * 0.14);

  const drawOne = (dir: -1 | 1) => {
    const grad = ctx.createLinearGradient(0, 0, dir * spread * 0.6, -h);
    grad.addColorStop(0, '#440014');
    grad.addColorStop(0.45, glow);
    grad.addColorStop(1, color);

    ctx.fillStyle = grad;
    ctx.shadowColor = glow;
    ctx.shadowBlur = 22;
    ctx.strokeStyle = '#ffd1dc';
    ctx.lineWidth = 2;

    ctx.beginPath();
    ctx.moveTo(dir * (spread - h * 0.24), 4);
    ctx.quadraticCurveTo(dir * (spread + h * 0.12), -h * 0.4, dir * (spread + h * 0.56), -h);
    ctx.quadraticCurveTo(dir * (spread + h * 0.44), -h * 0.25, dir * (spread + h * 0.18), 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  };

  drawOne(-1);
  drawOne(1);
  ctx.restore();
}

function drawCatFilter(
  ctx: CanvasRenderingContext2D,
  pose: HeadPose,
  color: string,
  glow: string,
): void {
  const spread = pose.faceWidth * 0.32;
  const earH = pose.faceWidth * 0.38;
  const earW = earH * 0.78;

  ctx.save();
  ctx.translate(pose.forehead.x, pose.forehead.y);
  ctx.rotate(pose.angle);
  ctx.translate(0, -pose.faceHeight * 0.14);

  ctx.shadowColor = glow;
  ctx.shadowBlur = 20;
  ctx.lineWidth = 3.2;
  ctx.lineJoin = 'round';

  for (const dir of [-1, 1] as const) {
    ctx.strokeStyle = color;
    ctx.fillStyle = 'rgba(10, 8, 22, 0.42)';
    ctx.beginPath();
    ctx.moveTo(dir * (spread - earW * 0.5), 4);
    ctx.lineTo(dir * (spread + earW * 0.18), -earH);
    ctx.lineTo(dir * (spread + earW * 0.62), 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner glowing pink triangle
    ctx.fillStyle = `${color}55`;
    ctx.beginPath();
    ctx.moveTo(dir * (spread - earW * 0.25), -2);
    ctx.lineTo(dir * (spread + earW * 0.16), -earH * 0.66);
    ctx.lineTo(dir * (spread + earW * 0.36), 2);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Glowing whiskers on cheeks + nose dot
  ctx.save();
  ctx.strokeStyle = color;
  ctx.shadowColor = glow;
  ctx.shadowBlur = 12;
  ctx.lineWidth = 2.4;
  const wLen = pose.faceWidth * 0.32;
  for (const side of [
    { cheek: pose.leftCheek, dir: -1 },
    { cheek: pose.rightCheek, dir: 1 },
  ]) {
    for (const dy of [-0.18, 0, 0.18]) {
      ctx.beginPath();
      ctx.moveTo(side.cheek.x, side.cheek.y);
      ctx.lineTo(side.cheek.x + side.dir * wLen, side.cheek.y + dy * wLen);
      ctx.stroke();
    }
  }
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(pose.nose.x, pose.nose.y, Math.max(5, pose.faceWidth * 0.045), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawCyberHud(
  ctx: CanvasRenderingContext2D,
  pose: HeadPose,
  color: string,
  glow: string,
  nowMs: number,
): void {
  const r = pose.faceWidth * 0.21;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.shadowColor = glow;
  ctx.shadowBlur = 16;

  // Spinning arc-reactor target rings around both eyes
  for (const [idx, eye] of [pose.leftEye, pose.rightEye].entries()) {
    ctx.save();
    ctx.translate(eye.x, eye.y);
    ctx.rotate((idx === 0 ? 1 : -1) * nowMs * 0.0022);
    ctx.lineWidth = 2;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.68, 0, Math.PI * 1.4);
    ctx.stroke();
    ctx.restore();
  }

  // Holographic cheek visor outline
  ctx.save();
  ctx.translate(pose.eyeCenter.x, pose.eyeCenter.y);
  ctx.rotate(pose.angle);
  const hw = pose.faceWidth * 0.54;
  ctx.lineWidth = 2;
  ctx.globalAlpha = 0.72;
  ctx.beginPath();
  ctx.moveTo(-hw, -pose.faceHeight * 0.14);
  ctx.lineTo(-hw * 0.92, pose.faceHeight * 0.34);
  ctx.lineTo(-hw * 0.32, pose.faceHeight * 0.56);
  ctx.lineTo(hw * 0.32, pose.faceHeight * 0.56);
  ctx.lineTo(hw * 0.92, pose.faceHeight * 0.34);
  ctx.lineTo(hw, -pose.faceHeight * 0.14);
  ctx.stroke();

  // Brow telemetry line
  ctx.font = '600 10px "JetBrains Mono", monospace';
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.fillText('AURA-7 // LOCKED', 0, -pose.faceHeight * 0.28);
  ctx.restore();

  ctx.restore();
}

export function drawFaceFilters(
  ctx: CanvasRenderingContext2D,
  landmarks: NormalizedLandmark[],
  filters: ActiveFaceFilter[],
  eye: EyeState | null,
  width: number,
  height: number,
  mirror: boolean,
  nowMs: number,
  particles: Particle[],
  enableParticles: boolean,
): void {
  if (!landmarks || landmarks.length < 478 || filters.length === 0) return;
  const pose = extractHeadPose(landmarks, width, height, mirror);

  for (const f of filters) {
    switch (f.id) {
      case 'crown':
        drawCrown(ctx, pose, f.color, f.glow, nowMs);
        break;
      case 'shades':
        drawShades(ctx, pose, f.color, f.glow, nowMs);
        break;
      case 'lasers':
        drawLasers(ctx, pose, eye, f.color, f.glow, width, height, nowMs, particles, enableParticles);
        break;
      case 'halo':
        drawHalo(ctx, pose, f.color, f.glow, nowMs);
        break;
      case 'horns':
        drawHorns(ctx, pose, f.color, f.glow);
        break;
      case 'cat':
        drawCatFilter(ctx, pose, f.color, f.glow);
        break;
      case 'ironman':
        drawCyberHud(ctx, pose, f.color, f.glow, nowMs);
        break;
    }
  }
}
