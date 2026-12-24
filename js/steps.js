/* One scroll plays one unbroken take. A wheel turn, swipe, key press or tap starts it; from there it runs to the white page
   by itself along a smooth curve, so the speed never jumps. Scrolling back turns it round mid-flight, scrolling on again
   hurries it. It ends on the page itself, which then scrolls normally; scrolling up from its top plays it backwards. */
// [share of the time, how far along]: a swing in, a breath beside the visor, through the glass, the hues, white
const CURVE = [[0, 0], [.25, .29], [.38, .41], [.52, .60], [.76, .82], [.90, .93], [1, 1]];
const TAN = (() => { const n = CURVE.length, d = [], m = []; for (let i = 0; i < n - 1; i++) d.push((CURVE[i + 1][1] - CURVE[i][1]) / (CURVE[i + 1][0] - CURVE[i][0]));
  for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] * .7 : i === n - 1 ? d[n - 2] : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i])); return m; })();
export function along(x) {                                             // monotone cubic: always forwards, no corners
  if (x <= 0) return 0; if (x >= 1) return 1; let i = 0; while (x > CURVE[i + 1][0]) i++;
  const [a, p] = CURVE[i], [b, q] = CURVE[i + 1], h = b - a, t = (x - a) / h, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * p + (t3 - 2 * t2 + t) * h * TAN[i] + (3 * t2 - 2 * t3) * q + (t3 - t2) * h * TAN[i + 1];
}

export class Steps {
  constructor({ seconds, calm = false, changed = () => {} }) {
    Object.assign(this, { seconds: calm ? .2 : seconds, calm, changed }); this.at = 0; this.p = 0; this.v = 0; this.x = 0; this.rate = 0; this.haste = 1; this.done = false;
    this.wheel = { last: 0, sum: 0, spent: false, peak: 0 }; this.root = document.documentElement; this.lock(true); this.listen();
  }
  get open() { return this.done; }                                   // the intro is over and the page scrolls by itself
  get moving() { return this.at ? !this.done : this.x > 0; }
  lock(on) { this.root.classList.toggle('locked', on); }

  go(dir) {
    const to = dir > 0 ? 1 : 0; if (to === this.at) { if (this.moving) this.haste = 1.6; return; }
    this.at = to; this.haste = to ? 1 : 1.5; this.done = false; this.lock(true); this.changed(to);
  }
  update(dt) {
    if (this.done || (!this.at && this.x <= 0)) { this.v = 0; return this.p; }
    const want = (this.at ? 1 : -1) * this.haste; this.rate += (want - this.rate) * (this.calm ? 1 : 1 - Math.exp(-dt / .28));
    this.x = Math.min(1, Math.max(0, this.x + this.rate * dt / this.seconds)); const p = along(this.x); this.v = (p - this.p) / Math.max(dt, .001); this.p = p;
    if (this.x <= 0) this.rate = this.v = 0;
    if (this.at && this.x >= 1) { this.p = 1; this.v = this.rate = 0; this.done = true; scrollTo(0, 0); this.lock(false); }
    return this.p;
  }

  listen() {
    const held = () => !this.open, top = () => scrollY <= 0;
    addEventListener('wheel', e => {
      if (e.ctrlKey) return;                                          // pinch to zoom
      if (!held() && !(top() && e.deltaY < 0)) return; e.preventDefault();
      const w = this.wheel, now = e.timeStamp, d = e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1), size = Math.abs(d);
      // a new gesture is a pause, a change of direction, or a fresh push rising above the glide of the last one
      if (now - w.last > 180 || Math.sign(d) !== Math.sign(w.sum || d) || (w.spent && !this.moving && size > 30 && size > w.peak * 1.6)) { w.sum = 0; w.spent = false; w.peak = 0; }
      w.last = now; w.sum += d; w.peak = w.spent ? w.peak * .92 + size * .08 : size;
      if (!w.spent && Math.abs(w.sum) >= 18) { w.spent = true; this.go(Math.sign(w.sum)); }
    }, { passive: false });

    let y0 = 0, x0 = 0, used = false;
    addEventListener('touchstart', e => { y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; used = e.touches.length > 1; }, { passive: true });
    addEventListener('touchmove', e => {
      const dy = y0 - e.touches[0].clientY, dx = x0 - e.touches[0].clientX;
      if (held()) { if (e.cancelable && e.touches.length === 1) e.preventDefault(); if (!used && Math.abs(dy) > 34 && Math.abs(dy) > Math.abs(dx)) { used = true; this.go(Math.sign(dy)); } }
      else if (top() && !used && dy < -70) { used = true; this.go(-1); }
    }, { passive: false });

    addEventListener('keydown', e => {
      if (e.altKey || e.ctrlKey || e.metaKey || /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(e.target.tagName) && (e.key === ' ' || e.key === 'Enter') || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      const d = { ArrowDown: 1, PageDown: 1, ' ': e.shiftKey ? -1 : 1, End: 1, ArrowUp: -1, PageUp: -1, Home: -1 }[e.key]; if (!d) return;
      if (held() || (top() && d < 0)) { e.preventDefault(); if (!e.repeat) this.go(d); }
    });
  }
}
