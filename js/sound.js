// Film sound design, synthesised live with Web Audio. Nothing here has a note, chord, scale or beat: every layer is
// shaped noise.
//   opening   cave rumble, moving air, breathing inside the helmet
//   swing in  a heavy swing of air as we come round to him
//   the glass through the glass: a rush, then close, muffled, inside the helmet with his breath
//   white     one short rush of air into the white, then silence
const rand = (a, b) => a + Math.random() * (b - a);
const step = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };

export class Score {
  constructor() { this.on = false; this.last = 0; this.vel = 0; this.breathAt = 0; this.swell = 1; this.swellTo = 1; }

  async toggle(want = !this.on) {
    this.on = want;
    if (want && !this.ctx) this.build();
    if (want) await this.ctx.resume();
    if (this.ctx) this.master.gain.setTargetAtTime(want ? 1 : 0, this.ctx.currentTime, want ? .6 : .15);
    return this.on;
  }

  build(ctx) {
    const c = this.ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    this.master = c.createGain(); this.master.gain.value = 0;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -12; comp.ratio.value = 6; comp.attack.value = .004; comp.release.value = .28;
    const trim = c.createGain(); trim.gain.value = .42; this.master.connect(comp).connect(trim).connect(c.destination);

    // noise sources: white for air and debris, brown for weight. Stereo, and long enough that no loop is heard
    const noise = (sec, brown) => { const b = c.createBuffer(2, sec * c.sampleRate, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let y = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (brown) { y = (y + .02 * w) / 1.02; d[i] = y * 3.4; } else d[i] = w; } const f = 2000; for (let i = 0; i < f; i++) { const k = i / f; d[i] = d[i] * k + d[d.length - f + i] * (1 - k); } } return b; };
    this.white = noise(7); this.brown = noise(11, true);

    // the size of the cave: a long, dark, diffuse tail
    const len = Math.floor(c.sampleRate * 5.5), ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < len; i++) { const t = i / len; lp += ((Math.random() * 2 - 1) - lp) * (.55 * Math.pow(1 - t, 2) + .03); d[i] = lp * Math.pow(1 - t, 3) * Math.min(1, i / 900); } }
    this.verb = c.createConvolver(); this.verb.buffer = ir; const vg = c.createGain(); vg.gain.value = 1.3; this.verb.connect(vg).connect(this.master);

    // soft clipping, so blasts have grit instead of purity
    this.grit = c.createWaveShaper(); const cv = new Float32Array(1024); for (let i = 0; i < 1024; i++) cv[i] = Math.tanh((i / 511.5 - 1) * 2.6) / Math.tanh(2.6); this.grit.curve = cv; this.grit.connect(this.master); this.grit.connect(this.verb);

    this.rumble = this.layer(this.brown, 'lowpass', 110, .3, .1);
    this.air = this.layer(this.white, 'bandpass', 480, .35, .5);
    this.grind = this.layer(this.brown, 'bandpass', 210, .45, .6);
    this.roar = this.layer(this.white, 'lowpass', 300, .2, .35);
    this.weight = this.layer(this.brown, 'lowpass', 160, .3, .2);

    // turbulence: slow noise shaking the loudness of the roar and the grind, so neither is ever steady
    for (const [to, depth, rate] of [[this.roar.shake.gain, 2.6, .0011], [this.grind.shake.gain, 4.5, .0016], [this.air.shake.gain, 1.6, .00035]]) {
      const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.brown; s.loop = true; s.playbackRate.value = Math.max(.02, rate * 40); f.type = 'lowpass'; f.frequency.value = 16; g.gain.value = depth; s.connect(f).connect(g).connect(to); s.start(0, rand(0, 8));
    }
  }

  // looping noise -> filter -> shaken gain -> level, with a share sent to the cave
  layer(buf, type, freq, q, wet) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), shake = c.createGain(), g = c.createGain(), w = c.createGain();
    s.buffer = buf; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0; w.gain.value = wet;
    s.connect(f).connect(shake).connect(g); g.connect(this.master); g.connect(w).connect(this.verb); s.start(0, rand(0, 5)); return { f, g, shake };
  }

  // one burst of filtered noise: [from, to] Hz, attack, decay
  burst({ buf = this.white, type = 'bandpass', from = 800, to = from, q = .5, at = 0, a = .01, d = .3, vol = .2, pan = 0, panTo = pan, wet = .5, out = this.master }) {
    const c = this.ctx, t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner(), w = c.createGain();
    s.buffer = buf; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + a + d);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d);
    p.pan.setValueAtTime(pan, t); p.pan.linearRampToValueAtTime(panTo, t + a + d); w.gain.value = wet;
    s.connect(f).connect(g).connect(p); p.connect(out); p.connect(w).connect(this.verb); s.start(t, rand(0, 5)); s.stop(t + a + d + .05);
  }

  // inside the helmet: close, dry, unhurried, and quicker once he starts to fall
  breathe(level, pace) {
    this.burst({ from: 1300, to: 2100, q: .6, a: 1.0 * pace, d: .45 * pace, vol: .085 * level, wet: .05 });
    this.burst({ from: 900, to: 420, q: .5, at: 1.75 * pace, a: .28 * pace, d: 1.25 * pace, vol: .115 * level, wet: .05 });
    this.burst({ from: 3800, to: 2600, q: .4, at: 1.75 * pace, a: .2 * pace, d: .8 * pace, vol: .022 * level, wet: .02 });
  }

  // a stone letting go: a knock, sometimes with grit after it
  stone(level, at = 0) {
    const big = Math.random() < .25, pan = rand(-.8, .8), f = big ? rand(110, 260) : rand(400, 1700);
    this.burst({ buf: big ? this.brown : this.white, from: f, to: f * .55, q: .8, at, a: .003, d: big ? rand(.18, .42) : rand(.03, .11), vol: (big ? .5 : .10) * level, pan, wet: .9 });
    if (big) for (let i = 0; i < 5; i++) this.burst({ type: 'highpass', from: rand(1800, 4200), at: at + rand(.03, .5), a: .002, d: rand(.02, .07), vol: .035 * level, pan: pan + rand(-.2, .2), wet: .7 });
  }

  // something heavy moving past: [seconds] long, from one side to the other
  whoosh(sec, vol, from, to) {
    this.burst({ from: 260, to: 1500, q: .35, a: sec * .55, d: sec * .2, vol: vol * .8, pan: from, panTo: 0, wet: .4 });
    this.burst({ from: 1700, to: 210, q: .35, at: sec * .55, a: sec * .06, d: sec * .75, vol, pan: 0, panTo: to, wet: .6 });
    this.burst({ buf: this.brown, type: 'lowpass', from: 210, to: 50, q: .3, a: sec * .4, d: sec * .9, vol: vol * 2.6, pan: from * .3, panTo: to * .3, wet: .5 });
  }

  // the way out: air drawn in, let go, gone
  exhale() {
    this.burst({ from: 420, to: 5200, q: .3, a: .38, d: .10, vol: .40, wet: .3 });
    this.burst({ type: 'lowpass', from: 6000, to: 160, q: .2, at: .40, a: .03, d: 1.3, vol: .42, wet: .9 });
    this.burst({ buf: this.brown, type: 'lowpass', from: 260, to: 40, q: .3, at: .38, a: .03, d: 1.1, vol: 1.2, wet: .7 });
  }

  update(p, dt) {
    const v = (p - this.last) / Math.max(dt, .001); this.vel += (Math.min(1, Math.abs(v) * 2.2) - this.vel) * Math.min(1, dt * 6);
    if (this.on && this.ctx) {
      const T = this.ctx.currentTime, set = (a, x, k = .14) => a.setTargetAtTime(x, T, k), moving = this.vel, inside = step(.52, .68, p), run = step(.38, .56, p) * (1 - .55 * inside), end = 1 - step(.88, 1, p);
      if (Math.random() < dt * .35) this.swellTo = rand(.55, 1.25); this.swell += (this.swellTo - this.swell) * Math.min(1, dt * .5);   // the cave never holds still
      set(this.rumble.g.gain, (1.15 * this.swell + .6 * moving + .4 * run) * end); set(this.rumble.f.frequency, 105 + 60 * run);
      set(this.air.g.gain, (.115 * this.swell + .06 * moving) * (1 - .7 * inside) * end); set(this.air.f.frequency, 330 + 260 * this.swell + 600 * run);
      set(this.grind.g.gain, step(.03, .2, p) * (1 - step(.3, .42, p)) * .45 * moving * end, .08); set(this.grind.f.frequency, 150 + 240 * moving, .2);
      set(this.roar.g.gain, run * (.03 + .26 * moving) * end); set(this.roar.f.frequency, 260 + 2600 * run * moving * (1 - .7 * inside));
      set(this.weight.g.gain, run * (.12 + .7 * moving) * end); set(this.weight.f.frequency, 90 + 150 * run);

      const calm = 1 - step(.84, .92, p);
      if (calm > .02 && T > this.breathAt) { this.breathe(calm * (1 + .5 * step(.1, .36, p) + .9 * inside), 1); this.breathAt = T + 3.33 + rand(0, .1); }   // same rhythm as his chest, closer once we are near him
      if (Math.random() < dt * (.10 * end * (1 - inside) + 3 * step(.03, .1, p) * (1 - step(.3, .4, p)) * moving)) this.stone(.35 + .65 * moving);
      const over = x => this.last < x && p >= x;
      if (over(.012)) { this.whoosh(1.5, .22, -.7, .5); this.stone(.8, .5); this.stone(.6, .9); }
      if (over(.41)) this.whoosh(1.2, .36, .6, -.6);
      if (over(.86)) this.exhale();
      if (this.last > p && this.last - p < .2 && [.99, .75, .33].some(x => this.last > x && p <= x)) this.whoosh(1.2, .16, .4, -.4);   // going back up
    }
    this.last = p;
  }
}
