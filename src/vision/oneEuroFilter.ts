/**
 * One Euro Filter (1€ Filter) by Géry Casiez et al.
 * Dynamically balances low-speed smoothness (anti-jitter) with
 * high-speed responsiveness (low lag) — ideal for air drawing.
 */
class LowPassFilter {
  private y = 0;
  private initialized = false;
  private alpha = 1;

  constructor(alpha: number) {
    this.setAlpha(alpha);
  }

  setAlpha(alpha: number): void {
    this.alpha = Math.min(1, Math.max(0.0001, alpha));
  }

  filter(value: number, alpha?: number): number {
    if (alpha !== undefined) {
      this.setAlpha(alpha);
    }
    if (!this.initialized) {
      this.y = value;
      this.initialized = true;
    } else {
      this.y = this.alpha * value + (1 - this.alpha) * this.y;
    }
    return this.y;
  }

  reset(): void {
    this.initialized = false;
    this.y = 0;
  }
}

export class OneEuroFilter {
  private freq: number;
  private minCutoff: number;
  private beta: number;
  private dCutoff: number;
  private xPrev: number | null = null;
  private tPrev: number | null = null;
  private xFilter: LowPassFilter;
  private dxFilter: LowPassFilter;

  constructor(freq = 60, minCutoff = 1.35, beta = 0.012, dCutoff = 1.0) {
    this.freq = freq;
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.xFilter = new LowPassFilter(this.computeAlpha(minCutoff));
    this.dxFilter = new LowPassFilter(this.computeAlpha(dCutoff));
  }

  private computeAlpha(cutoff: number): number {
    const te = 1 / Math.max(1, this.freq);
    const tau = 1 / (2 * Math.PI * Math.max(0.001, cutoff));
    return 1 / (1 + tau / te);
  }

  filter(value: number, timestampMs?: number): number {
    if (this.tPrev !== null && timestampMs !== undefined) {
      const dt = (timestampMs - this.tPrev) / 1000;
      if (dt > 0.001 && dt < 0.5) {
        this.freq = 1 / dt;
      }
    }
    if (timestampMs !== undefined) {
      this.tPrev = timestampMs;
    }

    const dx = this.xPrev === null ? 0 : (value - this.xPrev) * this.freq;
    const edx = this.dxFilter.filter(dx, this.computeAlpha(this.dCutoff));
    const cutoff = this.minCutoff + this.beta * Math.abs(edx);
    const filtered = this.xFilter.filter(value, this.computeAlpha(cutoff));
    this.xPrev = value;
    return filtered;
  }

  reset(): void {
    this.xPrev = null;
    this.tPrev = null;
    this.xFilter.reset();
    this.dxFilter.reset();
  }
}

export class PointOneEuroFilter {
  private fx: OneEuroFilter;
  private fy: OneEuroFilter;

  constructor(freq = 60, minCutoff = 1.35, beta = 0.012, dCutoff = 1.0) {
    this.fx = new OneEuroFilter(freq, minCutoff, beta, dCutoff);
    this.fy = new OneEuroFilter(freq, minCutoff, beta, dCutoff);
  }

  filter(x: number, y: number, timestampMs: number): { x: number; y: number } {
    return {
      x: this.fx.filter(x, timestampMs),
      y: this.fy.filter(y, timestampMs),
    };
  }

  reset(): void {
    this.fx.reset();
    this.fy.reset();
  }
}
