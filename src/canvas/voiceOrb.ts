export type OrbVisualMode = 'listening' | 'connecting' | 'speaking';

export interface VoiceOrbParams {
  x: number;
  y: number;
  baseRadius: number;
  mode: OrbVisualMode;
  micLevel: number; // 0..1
  aiLevel: number; // 0..1
  nowMs: number;
}

/**
 * Renders a dreamy, liquid-glass audio-reactive "Sky" Voice Mode orb
 * inspired by ChatGPT's Sky voice sphere:
 * - Soft sky-blue / cloud-white / lavender-cyan internal morphing gradient blobs
 * - Organic harmonic wobbling edge reacting in real time to BOTH mic input & AI voice output
 * - Subtle outer atmospheric glow halo (zero boxy UI borders!)
 */
export function drawSkyVoiceOrb(
  ctx: CanvasRenderingContext2D,
  params: VoiceOrbParams,
): void {
  const { x, y, baseRadius, mode, micLevel, aiLevel, nowMs } = params;
  const t = nowMs * 0.001;

  const targetEnergy =
    mode === 'speaking'
      ? Math.max(0.18, Math.min(1, aiLevel * 1.45))
      : mode === 'connecting'
        ? 0.35
        : Math.max(0.05, Math.min(1, micLevel * 1.25));

  const breathe = Math.sin(t * (mode === 'speaking' ? 3.4 : 1.7)) * (mode === 'speaking' ? 0.06 : 0.035);
  const r = baseRadius * (1 + breathe + targetEnergy * (mode === 'speaking' ? 0.24 : 0.14));

  ctx.save();
  ctx.translate(x, y);

  // Soft outer atmospheric bloom halo
  const halo = ctx.createRadialGradient(0, 0, r * 0.5, 0, 0, r * 2.25);
  if (mode === 'speaking') {
    halo.addColorStop(0, 'rgba(130, 218, 255, 0.42)');
    halo.addColorStop(0.45, 'rgba(104, 185, 255, 0.16)');
    halo.addColorStop(1, 'rgba(104, 185, 255, 0)');
  } else if (mode === 'connecting') {
    halo.addColorStop(0, 'rgba(182, 160, 255, 0.36)');
    halo.addColorStop(0.5, 'rgba(110, 200, 255, 0.12)');
    halo.addColorStop(1, 'rgba(110, 200, 255, 0)');
  } else {
    halo.addColorStop(0, `rgba(140, 224, 255, ${0.2 + micLevel * 0.25})`);
    halo.addColorStop(0.55, `rgba(92, 178, 255, ${0.08 + micLevel * 0.12})`);
    halo.addColorStop(1, 'rgba(92, 178, 255, 0)');
  }
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, r * 2.25, 0, Math.PI * 2);
  ctx.fill();

  // Soft rippling listening/speaking ring waves
  const ringCount = mode === 'speaking' ? 2 : micLevel > 0.1 ? 1 : 0;
  for (let i = 0; i < ringCount; i++) {
    const phase = (t * (mode === 'speaking' ? 1.15 : 0.85) + i * 0.5) % 1;
    const rr = r * (1.06 + phase * 0.65);
    ctx.strokeStyle = `rgba(186, 236, 255, ${(1 - phase) * 0.45})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, rr, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Organic morphing liquid blob contour
  const buildBlobPath = () => {
    const steps = 64;
    const wobbleAmp = mode === 'speaking' ? 0.055 + targetEnergy * 0.075 : 0.02 + targetEnergy * 0.045;
    const freqSpeed = mode === 'speaking' ? 4.2 : mode === 'connecting' ? 2.8 : 1.6;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const w1 = Math.sin(a * 3 + t * freqSpeed) * 0.5;
      const w2 = Math.cos(a * 4 - t * (freqSpeed * 0.78)) * 0.32;
      const w3 = Math.sin(a * 6 + t * (freqSpeed * 1.15)) * 0.18;
      const rad = r * (1 + (w1 + w2 + w3) * wobbleAmp);
      const px = Math.cos(a) * rad;
      const py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  };

  // Base dreamy sky sphere gradient
  buildBlobPath();
  const baseGrad = ctx.createRadialGradient(-r * 0.28, -r * 0.32, r * 0.08, 0, r * 0.12, r * 1.18);
  baseGrad.addColorStop(0, '#ffffff');
  baseGrad.addColorStop(0.28, '#cfefff');
  baseGrad.addColorStop(0.62, '#5cc5ff');
  baseGrad.addColorStop(0.88, '#2b8cff');
  baseGrad.addColorStop(1, '#4f6bff');
  ctx.fillStyle = baseGrad;
  ctx.fill();

  // Clip inside blob for swirling cloud / liquid light layers
  ctx.save();
  buildBlobPath();
  ctx.clip();

  const clouds = [
    { speedX: 1.05, speedY: 0.78, rad: 0.72, color: 'rgba(255, 255, 255, 0.78)', ox: 0.28, oy: -0.26 },
    { speedX: -0.82, speedY: 1.1, rad: 0.68, color: 'rgba(130, 240, 255, 0.68)', ox: -0.32, oy: 0.24 },
    { speedX: 0.64, speedY: -0.94, rad: 0.62, color: 'rgba(192, 168, 255, 0.52)', ox: 0.18, oy: 0.34 },
  ];

  for (let i = 0; i < clouds.length; i++) {
    const c = clouds[i];
    const cx = Math.sin(t * c.speedX + i * 2.1) * r * c.ox * (1 + targetEnergy * 0.45);
    const cy = Math.cos(t * c.speedY + i * 1.4) * r * c.oy * (1 + targetEnergy * 0.45);
    const cr = r * c.rad * (0.95 + targetEnergy * 0.2);
    const g = ctx.createRadialGradient(cx, cy, cr * 0.05, cx, cy, cr);
    g.addColorStop(0, c.color);
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, cr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Soft curved inner specular highlight (Apple / Sky glass shine)
  const spec = ctx.createRadialGradient(-r * 0.3, -r * 0.38, r * 0.04, -r * 0.3, -r * 0.38, r * 0.55);
  spec.addColorStop(0, 'rgba(255, 255, 255, 0.86)');
  spec.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = spec;
  ctx.beginPath();
  ctx.arc(-r * 0.26, -r * 0.32, r * 0.55, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Crisp translucent glass rim
  buildBlobPath();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.52)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.restore();
}
