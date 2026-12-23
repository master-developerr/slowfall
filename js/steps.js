/* Three scrolls, one unbroken take. A wheel turn, swipe or key press moves the target on by one step and a spring carries
   the camera there, so speed is never cut: scroll again mid-flight and it simply keeps going. At rest it keeps creeping
   forward. The third step ends on the page itself, which then scrolls normally; scrolling up from its top goes back in. */
export class Steps {
  constructor({ stops, seconds, calm = false, changed = () => {} }) {
    Object.assign(this, { stops, seconds: calm ? seconds.map(() => .12) : seconds, changed, creep: calm ? 0 : .045 }); this.at = 0; this.p = 0; this.v = 0; this.still = 0; this.w = 2; this.done = false;
    this.wheel = { last: 0, sum: 0, spent: false, peak: 0 }; this.root = document.documentElement; this.lock(true); this.listen();
  }
  get last() { return this.stops.length - 1; }
  get open() { return this.done; }                                   // the intro is over and the page scrolls by itself
  get moving() { return Math.abs(this.stops[this.at] - this.p) > .06; }
  lock(on) { this.root.classList.toggle('locked', on); }

  go(dir) {
    const to = this.at + dir; if (to < 0 || to > this.last) return;
    this.w = 2.2 / this.seconds[Math.min(this.at, to)]; this.at = to; this.still = 0; this.done = false; this.lock(true); this.changed(to);
  }
  update(dt) {
    if (this.done) return this.p; this.still += dt; const end = this.at === this.last;
    const goal = this.stops[this.at] + (end ? .02 : this.creep * (1 - Math.exp(-this.still / 14)));
    for (let n = Math.ceil(dt / .008), h = dt / n; n--;) { this.v += (this.w * this.w * (goal - this.p) - 2 * this.w * this.v) * h; this.p += this.v * h; }
    this.p = Math.min(1, Math.max(0, this.p)); if (end && this.p > .9995) { this.p = 1; this.v = 0; this.done = true; scrollTo(0, 0); this.lock(false); }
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
