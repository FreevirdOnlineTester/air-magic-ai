import { drawStrokeOnContext, spawnParticles, type Particle, type Shockwave } from '../canvas/canvasRenderer';
import { generateShapeStrokes, resolveColorPreset } from '../canvas/shapeGenerator';
import type { HandGesture, Stroke } from '../types';

export type GravityMode = 'earth' | 'zero' | 'anti';

export interface PhysicsBody {
  id: string;
  localPts: Array<{ x: number; y: number }>;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  angVel: number;
  radius: number;
  mass: number;
  color: string;
  glow: string;
  style: Stroke['style'];
  size: number;
  restitution: number;
  grabbed: boolean;
}

export interface HandForceInput {
  x: number;
  y: number;
  vx: number;
  vy: number;
  gesture: HandGesture;
}

export interface BlackHoleState {
  active: boolean;
  x: number;
  y: number;
  radius: number;
  phase: number;
  prevDistance: number;
}

export const GRAVITY_ACCEL: Record<GravityMode, number> = {
  earth: 980,
  zero: 0,
  anti: -460,
};

export function createBodyFromStroke(stroke: Stroke): PhysicsBody | null {
  if (stroke.points.length < 2) return null;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let sumX = 0;
  let sumY = 0;
  for (const p of stroke.points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
    sumX += p.x;
    sumY += p.y;
  }
  const cx = sumX / stroke.points.length;
  const cy = sumY / stroke.points.length;
  const localPts = stroke.points.map((p) => ({ x: p.x - cx, y: p.y - cy }));

  let maxR = 16;
  for (const p of localPts) {
    const d = Math.hypot(p.x, p.y);
    if (d > maxR) maxR = d;
  }
  // Keep collision radius friendly & responsive
  const radius = Math.max(22, Math.min(115, maxR * 0.88));
  const mass = Math.max(1, radius / 36);

  return {
    id: `phys-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    localPts,
    x: cx,
    y: cy,
    vx: (Math.random() - 0.5) * 90,
    vy: -40 - Math.random() * 80,
    angle: 0,
    angVel: (Math.random() - 0.5) * 1.4,
    radius,
    mass,
    color: stroke.color,
    glow: stroke.glow,
    style: stroke.style,
    size: stroke.size,
    restitution: 0.78,
    grabbed: false,
  };
}

export function spawnPhysicsPreset(
  shape: string,
  colorHint: string | undefined,
  width: number,
  height: number,
  xNorm?: number,
  yNorm?: number,
): PhysicsBody | null {
  const preset = resolveColorPreset(colorHint);
  const x = xNorm ?? 0.2 + Math.random() * 0.6;
  const y = yNorm ?? 0.14 + Math.random() * 0.22;
  const gen = generateShapeStrokes(
    {
      shape,
      color: preset.id === 'custom' ? preset.color : preset.id,
      size: 'small',
      x,
      y,
    },
    width,
    height,
    preset,
  );
  // Combine all strokes of a multi-stroke preset into one solid physics body
  const mergedPts = gen.strokes.flatMap((s) => s.points);
  if (mergedPts.length < 2) return null;
  const merged: Stroke = {
    id: `sp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    points: mergedPts,
    color: gen.preset.color,
    glow: gen.preset.glow,
    style: gen.preset.style,
    size: 7,
  };
  const body = createBodyFromStroke(merged);
  if (body) {
    body.vx = (Math.random() - 0.5) * 260;
    body.vy = -80 - Math.random() * 140;
    body.angVel = (Math.random() - 0.5) * 3.5;
  }
  return body;
}

export function triggerSupernova(
  bodies: PhysicsBody[],
  cx: number,
  cy: number,
  particles: Particle[],
  shockwaves: Shockwave[],
  strength = 1050,
): void {
  for (const b of bodies) {
    const dx = b.x - cx;
    const dy = b.y - cy;
    const dist = Math.max(24, Math.hypot(dx, dy));
    const nx = dx / dist;
    const ny = dy / dist;
    const falloff = Math.max(0.35, 1 - dist / 950);
    b.vx += nx * strength * falloff;
    b.vy += ny * strength * falloff - 160;
    b.angVel += (Math.random() - 0.5) * 14;
  }
  shockwaves.push({
    x: cx,
    y: cy,
    radius: 18,
    maxRadius: 460,
    alpha: 0.95,
    color: '#ffcf48',
    lineWidth: 7,
  });
  shockwaves.push({
    x: cx,
    y: cy,
    radius: 10,
    maxRadius: 340,
    alpha: 0.9,
    color: '#ff52c2',
    lineWidth: 4,
  });
  spawnParticles(particles, cx, cy, '#ffcf48', 36, 11);
  spawnParticles(particles, cx, cy, '#38f8ff', 28, 9);
}

export function stepPhysics(params: {
  bodies: PhysicsBody[];
  hands: HandForceInput[];
  blackHole: BlackHoleState;
  grabbedId: string | null;
  gravityMode: GravityMode;
  width: number;
  height: number;
  dt: number;
  particles: Particle[];
  shockwaves: Shockwave[];
  enableParticles: boolean;
  onBounce?: () => void;
  onSupernova?: () => void;
}): { grabbedId: string | null; exploded: boolean } {
  const {
    bodies,
    hands,
    blackHole,
    gravityMode,
    width,
    height,
    dt,
    particles,
    shockwaves,
    enableParticles,
  } = params;
  let grabbedId = params.grabbedId;
  let exploded = false;

  const gravity = GRAVITY_ACCEL[gravityMode];
  const floorY = height - 86; // leave clean breathing room above bottom dock
  const ceilY = 66;
  const leftX = 16;
  const rightX = width - 16;

  // ---- TWO-HAND GRAVITY BLACK HOLE ----
  if (hands.length >= 2) {
    const h0 = hands[0];
    const h1 = hands[1];
    const midX = (h0.x + h1.x) * 0.5;
    const midY = (h0.y + h1.y) * 0.5;
    const handDist = Math.hypot(h1.x - h0.x, h1.y - h0.y);

    // Pull hands apart rapidly -> SUPERNOVA EXPLOSION!
    if (blackHole.active && handDist - blackHole.prevDistance > 140 && handDist > 340) {
      triggerSupernova(bodies, midX, midY, particles, shockwaves, 1150);
      exploded = true;
      params.onSupernova?.();
      blackHole.active = false;
      blackHole.prevDistance = handDist;
    } else {
      blackHole.active = true;
      blackHole.x = midX;
      blackHole.y = midY;
      blackHole.radius = Math.max(46, Math.min(130, handDist * 0.28));
      blackHole.phase += dt * 7.5;
      blackHole.prevDistance = handDist;

      for (const b of bodies) {
        if (b.grabbed) continue;
        const dx = midX - b.x;
        const dy = midY - b.y;
        const dist = Math.max(28, Math.hypot(dx, dy));
        const nx = dx / dist;
        const ny = dy / dist;
        // Gravitational pull + tangential vortex swirl!
        const pull = 1750 / Math.pow(dist / 120 + 0.55, 1.05);
        const swirl = 520 / (dist / 120 + 0.8);
        b.vx += (nx * pull - ny * swirl) * dt;
        b.vy += (ny * pull + nx * swirl) * dt;
        b.angVel += 4.2 * dt;
      }

      if (enableParticles && Math.random() < 0.7) {
        const a = Math.random() * Math.PI * 2;
        const r = blackHole.radius * (1.2 + Math.random() * 0.6);
        particles.push({
          x: midX + Math.cos(a) * r,
          y: midY + Math.sin(a) * r,
          vx: -Math.cos(a) * 3.8 - Math.sin(a) * 2.5,
          vy: -Math.sin(a) * 3.8 + Math.cos(a) * 2.5,
          size: 2.2 + Math.random() * 2.2,
          alpha: 0.9,
          decay: 0.035,
          color: Math.random() < 0.5 ? '#a87dff' : '#38f8ff',
        });
      }
    }
  } else {
    blackHole.active = false;
  }

  // ---- SINGLE-HAND GESTURE FORCES (PINCH GRAB / PALM PUSH / FIST PULL) ----
  const primary = hands[0];
  if (primary) {
    if (primary.gesture === 'PINCH') {
      if (!grabbedId) {
        let closest: PhysicsBody | null = null;
        let bestDist = 115;
        for (const b of bodies) {
          const d = Math.hypot(b.x - primary.x, b.y - primary.y);
          if (d < b.radius + 48 && d < bestDist) {
            bestDist = d;
            closest = b;
          }
        }
        if (closest) {
          grabbedId = closest.id;
          closest.grabbed = true;
        }
      }
    } else if (grabbedId) {
      // Release & fling!
      const b = bodies.find((x) => x.id === grabbedId);
      if (b) {
        b.grabbed = false;
        b.vx = Math.max(-1400, Math.min(1400, primary.vx * 0.85));
        b.vy = Math.max(-1400, Math.min(1400, primary.vy * 0.85));
        b.angVel = (primary.vx - primary.vy) * 0.008;
      }
      grabbedId = null;
    }

    for (const b of bodies) {
      if (b.grabbed && b.id === grabbedId) {
        b.x += (primary.x - b.x) * 0.36;
        b.y += (primary.y - b.y) * 0.36;
        b.vx = primary.vx * 0.72;
        b.vy = primary.vy * 0.72;
        b.angVel *= 0.9;
        continue;
      }

      const dx = b.x - primary.x;
      const dy = b.y - primary.y;
      const dist = Math.max(24, Math.hypot(dx, dy));

      if (primary.gesture === 'PALM' && dist < 340) {
        // Doctor Strange force push wave!
        const push = (1 - dist / 340) * 2400;
        b.vx += (dx / dist) * push * dt + primary.vx * 0.08 * dt * 60;
        b.vy += (dy / dist) * push * dt + primary.vy * 0.08 * dt * 60;
        b.angVel += (Math.random() - 0.5) * 6 * dt;
      } else if (primary.gesture === 'FIST' && dist < 440) {
        // Telekinetic magnet pull
        const pull = (1 - dist / 440) * 1800;
        b.vx -= (dx / dist) * pull * dt;
        b.vy -= (dy / dist) * pull * dt;
      }
    }
  } else if (grabbedId) {
    const b = bodies.find((x) => x.id === grabbedId);
    if (b) b.grabbed = false;
    grabbedId = null;
  }

  // ---- INTEGRATE BODIES & WALL BOUNCES ----
  const damping = gravityMode === 'zero' ? 0.996 : 0.992;
  let bouncedThisFrame = false;

  for (const b of bodies) {
    if (b.grabbed) continue;
    b.vy += gravity * dt;
    b.vx *= damping;
    b.vy *= damping;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.angle += b.angVel * dt;
    b.angVel *= 0.992;

    if (b.y + b.radius > floorY) {
      b.y = floorY - b.radius;
      if (Math.abs(b.vy) > 160) {
        bouncedThisFrame = true;
        if (enableParticles) spawnParticles(particles, b.x, floorY, b.color, 4, 3.2);
      }
      b.vy = -b.vy * b.restitution;
      b.vx *= 0.94;
      b.angVel += b.vx * 0.0025;
      if (Math.abs(b.vy) < 42 && gravityMode === 'earth') b.vy = 0;
    } else if (b.y - b.radius < ceilY) {
      b.y = ceilY + b.radius;
      b.vy = -b.vy * b.restitution;
    }

    if (b.x - b.radius < leftX) {
      b.x = leftX + b.radius;
      b.vx = -b.vx * b.restitution;
      if (Math.abs(b.vx) > 180) bouncedThisFrame = true;
    } else if (b.x + b.radius > rightX) {
      b.x = rightX - b.radius;
      b.vx = -b.vx * b.restitution;
      if (Math.abs(b.vx) > 180) bouncedThisFrame = true;
    }
  }

  // ---- BODY-TO-BODY ELASTIC COLLISIONS ----
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i];
      const b = bodies[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minDist = (a.radius + b.radius) * 0.92;
      if (dist > 0.01 && dist < minDist) {
        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = (minDist - dist) * 0.5;
        if (!a.grabbed) {
          a.x -= nx * overlap;
          a.y -= ny * overlap;
        }
        if (!b.grabbed) {
          b.x += nx * overlap;
          b.y += ny * overlap;
        }

        const rvx = b.vx - a.vx;
        const rvy = b.vy - a.vy;
        const velAlongNormal = rvx * nx + rvy * ny;
        if (velAlongNormal < 0) {
          const e = 0.82;
          const jImp = (-(1 + e) * velAlongNormal) / (1 / a.mass + 1 / b.mass);
          if (!a.grabbed) {
            a.vx -= (jImp / a.mass) * nx;
            a.vy -= (jImp / a.mass) * ny;
          }
          if (!b.grabbed) {
            b.vx += (jImp / b.mass) * nx;
            b.vy += (jImp / b.mass) * ny;
          }
          if (Math.abs(velAlongNormal) > 220 && enableParticles) {
            spawnParticles(particles, (a.x + b.x) * 0.5, (a.y + b.y) * 0.5, '#ffffff', 4, 3.6);
            bouncedThisFrame = true;
          }
        }
      }
    }
  }

  if (bouncedThisFrame) {
    params.onBounce?.();
  }

  return { grabbedId, exploded };
}

export function drawPhysicsScene(
  ctx: CanvasRenderingContext2D,
  bodies: PhysicsBody[],
  hands: HandForceInput[],
  blackHole: BlackHoleState,
  grabbedId: string | null,
): void {
  // Draw glowing force auras on active hands
  for (const h of hands) {
    if (h.gesture === 'PALM') {
      ctx.save();
      const grad = ctx.createRadialGradient(h.x, h.y, 12, h.x, h.y, 140);
      grad.addColorStop(0, 'rgba(56, 248, 255, 0.36)');
      grad.addColorStop(0.55, 'rgba(56, 248, 255, 0.12)');
      grad.addColorStop(1, 'rgba(56, 248, 255, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(h.x, h.y, 140, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(56, 248, 255, 0.65)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(h.x, h.y, 44, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if (h.gesture === 'FIST') {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 207, 72, 0.72)';
      ctx.setLineDash([6, 6]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(h.x, h.y, 48, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  // Draw swirling Doctor Strange / Black Hole vortex between both hands
  if (blackHole.active) {
    ctx.save();
    ctx.translate(blackHole.x, blackHole.y);

    // Outer accretion disk glow
    const grad = ctx.createRadialGradient(0, 0, blackHole.radius * 0.25, 0, 0, blackHole.radius * 1.9);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.96)');
    grad.addColorStop(0.32, 'rgba(168, 125, 255, 0.75)');
    grad.addColorStop(0.55, 'rgba(255, 82, 194, 0.42)');
    grad.addColorStop(0.82, 'rgba(56, 248, 255, 0.16)');
    grad.addColorStop(1, 'rgba(56, 248, 255, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, blackHole.radius * 1.9, 0, Math.PI * 2);
    ctx.fill();

    // Rotating sacred-geometry Doctor Strange rings
    ctx.rotate(blackHole.phase);
    ctx.strokeStyle = '#ffcf48';
    ctx.shadowColor = '#ff8a2b';
    ctx.shadowBlur = 18;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, blackHole.radius * 1.05, 0, Math.PI * 2);
    ctx.stroke();

    ctx.setLineDash([12, 8]);
    ctx.strokeStyle = '#38f8ff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, blackHole.radius * 0.78, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Core dark singularity
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#02040a';
    ctx.beginPath();
    ctx.arc(0, 0, blackHole.radius * 0.42, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  // Draw glowing physics bodies
  for (const b of bodies) {
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.angle);

    drawStrokeOnContext(ctx, {
      id: b.id,
      points: b.localPts.map((p, idx) => ({ x: p.x, y: p.y, pressure: 1, hue: (idx * 4) % 360 })),
      color: b.color,
      glow: b.glow,
      style: b.style,
      size: b.size,
    });

    if (b.grabbed || b.id === grabbedId) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, b.radius + 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore();
  }

  // Tractor beam tether line when grabbing a shape with pinch
  if (grabbedId && hands[0]) {
    const b = bodies.find((x) => x.id === grabbedId);
    if (b) {
      ctx.save();
      ctx.strokeStyle = '#38f8ff';
      ctx.shadowColor = '#38f8ff';
      ctx.shadowBlur = 14;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(hands[0].x, hands[0].y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.restore();
    }
  }
}
