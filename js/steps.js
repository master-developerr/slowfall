/* Three scrolls, three moves. One wheel turn, swipe or key press plays one step; the third ends on the page itself,
   which then scrolls normally. Scrolling up from the top of the page plays the steps backwards. */
export class Steps {
  constructor({ stops, seconds, calm = false, changed = () => {} }) {
    Object.assign(this, { stops, seconds: calm ? seconds.map(() => .35) : seconds, changed }); this.at = 0; this.p = 0; this.run = null; this.next = 0;
    this.wheel = { last: 0, sum: 0, spent: false, peak: 0 }; this.root = document.documentElement; this.lock(true); this.listen();
  }
  get last() { return this.stops.length - 1; }
  get open() { return this.at === this.last && !this.run; }          // the intro is over and the page scrolls by itself
  lock(on) { this.root.classList.toggle('locked', on); }

  go(dir) {
    if (this.run) { if (this.run.k > .5) this.next = dir; return; }  // a flick made near the end of a move is remembered
    const to = this.at + dir; if (to < 0 || to > this.last) return;
    this.lock(true); this.run = { from: this.p, to: this.stops[to], s: this.seconds[Math.min(this.at, to)], k: 0, at: to }; this.changed(to);
  }
  update(dt) {
    const r = this.run; if (!r) return this.p;
    r.k = Math.min(1, r.k + dt / r.s); const x = r.k, e = r.at === this.last ? x * x * (2 - x) : x < .5 ? 4 * x * x * x : 1 - Math.pow(2 - 2 * x, 3) / 2;
    this.p = r.from + (r.to - r.from) * e;
    if (r.k === 1) { this.p = r.to; this.at = r.at; this.run = null; const n = this.next; this.next = 0; if (this.at === this.last) { scrollTo(0, 0); this.lock(false); } else if (n) this.go(n); }
    return this.p;
  }

  listen() {
    const held = () => !this.open, top = () => scrollY <= 0;
    addEventListener('wheel', e => {
      if (e.ctrlKey) return;                                          // pinch to zoom
      if (!held() && !(top() && e.deltaY < 0)) return; e.preventDefault();
      const w = this.wheel, now = e.timeStamp, d = e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1), size = Math.abs(d);
      // a new gesture is a pause, a change of direction, or a fresh push rising above the glide of the last one
      if (now - w.last > 180 || Math.sign(d) !== Math.sign(w.sum || d) || (w.spent && !this.run && size > 30 && size > w.peak * 1.6)) { w.sum = 0; w.spent = false; w.peak = 0; }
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
