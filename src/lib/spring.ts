/**
 * A tiny interruptible spring, using Apple's two designer-friendly parameters:
 * damping ratio (1 = no overshoot) and response (seconds, how snappy).
 * It always starts from the current on-screen value and carries velocity,
 * so a sheet can be grabbed mid-flight and thrown again without a jump.
 */
export type SpringOpts = { damping?: number; response?: number; velocity?: number };

export class Spring {
  value: number;
  velocity = 0;
  private target: number;
  private raf = 0;
  private last = 0;
  private done?: () => void;

  constructor(initial: number, private onUpdate: (v: number) => void) {
    this.value = initial;
    this.target = initial;
  }

  /** Animate to `target` from wherever the value is now. */
  to(target: number, opts: SpringOpts = {}, done?: () => void) {
    const { damping = 1, response = 0.35 } = opts;
    if (opts.velocity !== undefined) this.velocity = opts.velocity;
    this.target = target;
    this.done = done;
    if (reducedMotion()) {
      this.set(target);
      this.done?.();
      return;
    }
    const k = (2 * Math.PI / response) ** 2; // stiffness for unit mass
    const c = (4 * Math.PI * damping) / response; // damping coefficient
    cancelAnimationFrame(this.raf);
    this.last = performance.now();
    const step = (now: number) => {
      // Fixed sub-steps keep the integration stable on slow frames.
      let dt = Math.min(0.064, (now - this.last) / 1000);
      this.last = now;
      while (dt > 0) {
        const h = Math.min(dt, 1 / 240);
        const a = -k * (this.value - this.target) - c * this.velocity;
        this.velocity += a * h;
        this.value += this.velocity * h;
        dt -= h;
      }
      if (Math.abs(this.velocity) < 2 && Math.abs(this.value - this.target) < 0.4) {
        this.value = this.target;
        this.velocity = 0;
        this.onUpdate(this.value);
        const d = this.done;
        this.done = undefined;
        d?.();
        return;
      }
      this.onUpdate(this.value);
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }

  /** Jump without animating (e.g. while a finger is dragging). */
  set(v: number) {
    cancelAnimationFrame(this.raf);
    this.done = undefined;
    this.value = v;
    this.onUpdate(v);
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.done = undefined;
  }
}

/** Where a flick would come to rest (Apple's scroll-deceleration projection). */
export function project(velocity: number, rate = 0.998) {
  return ((velocity / 1000) * rate) / (1 - rate);
}

/** Progressive resistance past an edge instead of a hard stop. */
export function rubberband(overshoot: number, dimension: number, c = 0.55) {
  return (overshoot * dimension * c) / (dimension + c * Math.abs(overshoot));
}

export function reducedMotion() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}
